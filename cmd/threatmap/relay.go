// SPDX-FileCopyrightText: 2026 raffe1234
// SPDX-License-Identifier: AGPL-3.0-or-later

package main

import (
	"context"
	"fmt"
	"log"
	"net"
	"net/netip"
	"strings"
	"sync"
	"sync/atomic"
	"time"
)

const (
	maxSyslogBytes    = 8192
	relayMaxTargets   = 4
	relayQueueSize    = 128
	relayRate         = 500 // accepted datagrams per second, shared across targets
	relayBurst        = 128
	relayWriteTimeout = 200 * time.Millisecond
	relayDrainTimeout = 2 * time.Second
)

// Literal addresses avoid DNS rebinding and resolution on the receive path.
// Every configured firewall has one explicitly trusted transport sender.
func relayConfig(get func(string) string, firewalls []firewallConfig, port int, local []netip.Addr) ([]netip.AddrPort, error) {
	enabled, err := demoConfig(get("SYSLOG_RELAY_ENABLED"))
	if err != nil {
		return nil, fmt.Errorf("SYSLOG_RELAY_ENABLED must be true or false")
	}
	if !enabled {
		return nil, nil
	}
	if v := get("THREATMAP_IP"); v != "" {
		ip, err := netip.ParseAddr(v)
		if err != nil || ip.Zone() != "" || ip.IsUnspecified() {
			return nil, fmt.Errorf("THREATMAP_IP must be a literal host address for relay loop protection")
		}
		local = append(append([]netip.Addr(nil), local...), ip.Unmap())
	}
	parts := strings.Split(get("SYSLOG_RELAY_TARGETS"), ",")
	if len(parts) > relayMaxTargets {
		return nil, fmt.Errorf("SYSLOG_RELAY_TARGETS allows at most %d targets", relayMaxTargets)
	}
	seen := make(map[netip.AddrPort]bool)
	targets := make([]netip.AddrPort, 0, len(parts))
	for _, p := range parts {
		a, err := netip.ParseAddrPort(strings.TrimSpace(p))
		if err != nil || a.Port() == 0 || a.Addr().Zone() != "" {
			return nil, fmt.Errorf("SYSLOG_RELAY_TARGETS requires literal IP:port (bracket IPv6)")
		}
		ip := a.Addr().Unmap()
		a = netip.AddrPortFrom(ip, a.Port())
		if !ip.IsGlobalUnicast() && !ip.IsLoopback() {
			return nil, fmt.Errorf("relay target must be unicast and must not be the configured sender")
		}
		for _, fw := range firewalls {
			if ip == fw.sender.Unmap() {
				return nil, fmt.Errorf("relay target must not be a configured sender")
			}
		}
		if a.Port() == uint16(port) || a.Port() == 514 {
			if ip.IsLoopback() {
				return nil, fmt.Errorf("relay target would loop to a local syslog port")
			}
			for _, l := range local {
				if ip == l.Unmap().WithZone("") {
					return nil, fmt.Errorf("relay target would loop to a local syslog port")
				}
			}
		}
		if seen[a] {
			return nil, fmt.Errorf("duplicate syslog relay target")
		}
		seen[a] = true
		targets = append(targets, a)
	}
	return targets, nil
}

func localRelayAddresses() ([]netip.Addr, error) {
	addrs, err := net.InterfaceAddrs()
	if err != nil {
		return nil, err
	}
	var ips []netip.Addr
	for _, a := range addrs {
		p, err := netip.ParsePrefix(a.String())
		if err != nil {
			return nil, fmt.Errorf("cannot inspect local interface address: %w", err)
		}
		ips = append(ips, p.Addr())
	}
	return ips, nil
}

type relayTarget struct {
	addr                                                             netip.AddrPort
	queue                                                            chan []byte
	enqueued, sent, sendErrors, queueDrops, rateDrops, shutdownDrops atomic.Uint64
	lastAttempt, lastSuccess                                         atomic.Int64
	failed                                                           atomic.Bool
	lastError                                                        atomic.Uint32
}

type syslogRelay struct {
	targets []*relayTarget
	cancel  context.CancelFunc
	wg      sync.WaitGroup
	// Only the UDP receiver calls offer; the producer stops before close.
	tokens float64
	last   time.Time
}

type relayDial func(netip.AddrPort) (net.Conn, error)

func dialRelay(addr netip.AddrPort) (net.Conn, error) {
	c, err := net.DialUDP("udp", nil, net.UDPAddrFromAddrPort(addr))
	if err != nil {
		return nil, err
	}
	return c, nil
}

func startRelay(addrs []netip.AddrPort) *syslogRelay {
	return startRelayWithDial(addrs, dialRelay)
}

func startRelayWithDial(addrs []netip.AddrPort, dial relayDial) *syslogRelay {
	if len(addrs) == 0 {
		return nil
	}
	ctx, cancel := context.WithCancel(context.Background())
	r := &syslogRelay{cancel: cancel, tokens: relayBurst, last: time.Now()}
	for _, a := range addrs {
		t := &relayTarget{addr: a, queue: make(chan []byte, relayQueueSize)}
		r.targets = append(r.targets, t)
		r.wg.Add(1)
		go func() { defer r.wg.Done(); t.run(ctx, dial) }()
	}
	return r
}

func (r *syslogRelay) offer(data []byte) {
	if r == nil || len(data) > maxSyslogBytes {
		return
	}
	now := time.Now()
	r.tokens = min(float64(relayBurst), r.tokens+max(0, now.Sub(r.last).Seconds())*relayRate)
	r.last = now
	if r.tokens < 1 {
		for _, t := range r.targets {
			t.rateDrops.Add(1)
		}
		return
	}
	r.tokens--
	// One immutable copy, shared by queues. Never retain the receiver buffer.
	var payload []byte
	for _, t := range r.targets {
		if len(t.queue) == cap(t.queue) {
			t.queueDrops.Add(1)
			continue
		}
		if payload == nil {
			payload = make([]byte, len(data))
			copy(payload, data)
		}
		t.enqueued.Add(1)
		t.queue <- payload // single producer; only consumers can free slots
	}
}

func (t *relayTarget) run(ctx context.Context, dial relayDial) {
	var conn net.Conn
	defer func() {
		if conn != nil {
			conn.Close()
		}
	}()
	var retryAt time.Time
	for data := range t.queue {
		if ctx.Err() != nil {
			t.shutdownDrops.Add(1)
			continue
		}
		now := time.Now()
		if conn == nil && now.Before(retryAt) {
			t.sendErrors.Add(1)
			continue
		}
		t.lastAttempt.Store(now.UnixMilli())
		var err error
		var stage uint32
		if conn == nil {
			stage = 1
			conn, err = dial(t.addr)
		}
		if err == nil {
			stage = 2
			err = conn.SetWriteDeadline(now.Add(relayWriteTimeout))
		}
		if err == nil {
			stage = 3
			var n int
			n, err = conn.Write(data)
			if err == nil && n != len(data) {
				err = fmt.Errorf("short UDP write")
			}
		}
		if err != nil {
			t.sendErrors.Add(1)
			t.lastError.Store(stage)
			t.failed.Store(true)
			if conn != nil {
				conn.Close()
				conn = nil
			}
			retryAt = time.Now().Add(time.Second)
			continue
		}
		t.sent.Add(1)
		t.lastSuccess.Store(time.Now().UnixMilli())
		t.failed.Store(false)
	}
}

func (r *syslogRelay) close() {
	if r == nil {
		return
	}
	for _, t := range r.targets {
		close(t.queue)
	}
	timer := time.AfterFunc(relayDrainTimeout, r.cancel)
	r.wg.Wait()
	timer.Stop()
	r.cancel()
	for i, t := range r.targets {
		log.Printf("Syslog relay target %d: sent=%d errors=%d queue_drops=%d rate_drops=%d shutdown_drops=%d", i+1, t.sent.Load(), t.sendErrors.Load(), t.queueDrops.Load(), t.rateDrops.Load(), t.shutdownDrops.Load())
	}
}

type relayTargetStatus struct {
	Destination   string `json:"destination"`
	Enqueued      uint64 `json:"enqueued"`
	Sent          uint64 `json:"sent"`
	SendErrors    uint64 `json:"send_errors"`
	QueueDrops    uint64 `json:"queue_drops"`
	RateDrops     uint64 `json:"rate_drops"`
	ShutdownDrops uint64 `json:"shutdown_drops"`
	Pending       int    `json:"pending"`
	Failed        bool   `json:"send_error"`
	LastAttempt   string `json:"last_attempt,omitempty"`
	LastSuccess   string `json:"last_success,omitempty"`
	LastError     string `json:"last_error,omitempty"`
}
type relayStatus struct {
	Enabled bool                `json:"enabled"`
	Targets []relayTargetStatus `json:"targets,omitempty"`
}

func relayTime(ms int64) string {
	if ms == 0 {
		return ""
	}
	return time.UnixMilli(ms).UTC().Format(time.RFC3339Nano)
}
func relayError(code uint32) string {
	switch code {
	case 1:
		return "UDP connect failed"
	case 2:
		return "UDP deadline setup failed"
	case 3:
		return "UDP write failed or timed out"
	default:
		return ""
	}
}
func (r *syslogRelay) status() *relayStatus {
	s := &relayStatus{Enabled: r != nil}
	if r == nil {
		return s
	}
	for _, t := range r.targets {
		s.Targets = append(s.Targets, relayTargetStatus{Destination: t.addr.String(), Enqueued: t.enqueued.Load(), Sent: t.sent.Load(), SendErrors: t.sendErrors.Load(), QueueDrops: t.queueDrops.Load(), RateDrops: t.rateDrops.Load(), ShutdownDrops: t.shutdownDrops.Load(), Pending: len(t.queue), Failed: t.failed.Load(), LastAttempt: relayTime(t.lastAttempt.Load()), LastSuccess: relayTime(t.lastSuccess.Load()), LastError: relayError(t.lastError.Load())})
	}
	return s
}

// Keep transport policy and raw forwarding before parsing in one testable path.
func acceptSyslog(s *store, firewalls []firewallConfig, sender netip.Addr, data []byte) {
	if s == nil || s.demo != nil {
		return
	}
	// Size rejection retains the existing precedence over sender validation.
	if len(data) > maxSyslogBytes {
		s.recordUDPRejection(sender, true)
		return
	}
	sender = sender.Unmap()
	for _, fw := range firewalls {
		if fw.sender.IsValid() && sender == fw.sender {
			s.relay.offer(data)
			s.add(string(data), fw)
			return
		}
	}
	if s.receiver.AcceptAny && sender.IsValid() {
		// Never forward unconfigured traffic: permissive reception must not
		// bypass existing relay loop-protection and sender selection.
		if len(firewalls) == 1 {
			s.addReceived(string(data), firewalls[0], sender)
		} else {
			fw := firewallConfig{}
			if len(firewalls) > 0 {
				fw.wan = firewalls[0].wan
				for _, cfg := range firewalls[1:] {
					if cfg.wan != fw.wan {
						fw.wan = ""
						break
					}
				}
			}
			s.addReceived(string(data), fw, sender)
		}
		return
	}
	s.recordUDPRejection(sender, false)
}
