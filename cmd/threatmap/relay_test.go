// SPDX-FileCopyrightText: 2026 raffe1234
// SPDX-License-Identifier: AGPL-3.0-or-later

package main

import (
	"bytes"
	"context"
	"net"
	"net/netip"
	"strings"
	"testing"
	"time"
)

func TestRelayConfig(t *testing.T) {
	sender := netip.MustParseAddr("192.0.2.1")
	local := []netip.Addr{netip.MustParseAddr("192.0.2.10"), netip.MustParseAddr("2001:db8::10")}
	env := map[string]string{"THREATMAP_IP": "192.0.2.11", "SYSLOG_RELAY_TARGETS": "bad"}
	get := func(k string) string { return env[k] }
	if v, err := relayConfig(get, []firewallConfig{{sender: sender}}, 1514, local); err != nil || len(v) != 0 {
		t.Fatal(v, err)
	}
	env["SYSLOG_RELAY_ENABLED"] = "true"
	for _, bad := range []string{"", "host:514", "192.0.2.2:0", "192.0.2.2:65536", "192.0.2.1:9999", "[::ffff:192.0.2.1]:514", "192.0.2.10:1514", "192.0.2.11:514", "[2001:db8::10]:1514", "[::1]:1514", "127.0.0.2:514", "0.0.0.0:514", "224.0.0.1:514", "255.255.255.255:514", "[ff02::1]:514", "192.0.2.2:514,[::ffff:192.0.2.2]:514", strings.Repeat("192.0.2.2:514,", 4) + "192.0.2.3:514"} {
		env["SYSLOG_RELAY_TARGETS"] = bad
		if _, err := relayConfig(get, []firewallConfig{{sender: sender}}, 1514, local); err == nil {
			t.Errorf("accepted %q", bad)
		}
	}
	env["SYSLOG_RELAY_TARGETS"] = "192.0.2.2:514, [2001:db8::2]:514"
	if v, err := relayConfig(get, []firewallConfig{{sender: sender}}, 1514, local); err != nil || len(v) != 2 {
		t.Fatal(v, err)
	}
	env["SYSLOG_RELAY_ENABLED"] = "invalid"
	if _, err := relayConfig(get, []firewallConfig{{sender: sender}}, 1514, local); err == nil {
		t.Fatal("accepted invalid boolean")
	}
}

func relayListener(t *testing.T) *net.UDPConn {
	t.Helper()
	c, err := net.ListenUDP("udp4", &net.UDPAddr{IP: net.IPv4(127, 0, 0, 1)})
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { c.Close() })
	return c
}

func TestRelayRawFanoutAndSourcePolicy(t *testing.T) {
	a, b := relayListener(t), relayListener(t)
	r := startRelay([]netip.AddrPort{a.LocalAddr().(*net.UDPAddr).AddrPort(), b.LocalAddr().(*net.UDPAddr).AddrPort()})
	s := &store{relay: r}
	demo := newDemoStore()
	demo.relay = r // even accidental wiring cannot forward demo
	allowed := netip.MustParseAddr("192.0.2.1")
	acceptTestSyslog(s, allowed, netip.MustParseAddr("192.0.2.2"), []byte("rejected"), "red0")
	acceptTestSyslog(s, allowed, allowed, make([]byte, maxSyslogBytes+1), "red0")
	acceptTestSyslog(demo, allowed, allowed, []byte("synthetic"), "red0")
	messages := [][]byte{[]byte(testDrop), []byte("<13>Jan  1 00:00:00 firewall dns: \x00\xff\t \r\n"), bytes.Repeat([]byte{0xab}, maxSyslogBytes)}
	for _, msg := range messages {
		buf := bytes.Clone(msg)
		acceptTestSyslog(s, allowed, allowed, buf, "red0")
		clear(buf)
	}
	r.close()
	for _, c := range []*net.UDPConn{a, b} {
		c.SetReadDeadline(time.Now().Add(time.Second))
		buf := make([]byte, maxSyslogBytes+1)
		for _, want := range messages {
			n, _, err := c.ReadFromUDP(buf)
			if err != nil || !bytes.Equal(buf[:n], want) {
				t.Fatalf("raw datagram mismatch len=%d: %v", n, err)
			}
		}
		c.SetReadDeadline(time.Now().Add(20 * time.Millisecond))
		if _, _, err := c.ReadFromUDP(buf); err == nil {
			t.Fatal("unexpected datagram")
		}
	}
	if s.received != 3 || s.total != 1 || demo.received != 0 {
		t.Fatalf("received=%d matched=%d demo=%d", s.received, s.total, demo.received)
	}
	for _, v := range r.status().Targets {
		if v.Enqueued != 3 || v.Sent != 3 || v.Pending != 0 || v.SendErrors != 0 || v.LastSuccess == "" {
			t.Fatal(v)
		}
	}
	if sourceSettings(demo, false).Relay != nil || sourceSettings(s, true).Relay == nil || sourceSettings(&store{}, true).Relay.Enabled {
		t.Fatal("incorrect settings isolation")
	}
}

func TestRelayQueueIsolationRateAndShutdown(t *testing.T) {
	// A deliberately stalled queue cannot block the receiver or a healthy target.
	c := relayListener(t)
	r := startRelay([]netip.AddrPort{c.LocalAddr().(*net.UDPAddr).AddrPort()})
	stalled := &relayTarget{queue: make(chan []byte, relayQueueSize)}
	for i := 0; i < relayQueueSize; i++ {
		stalled.queue <- []byte("pending")
	}
	r.targets = append(r.targets, stalled)
	s := &store{relay: r}
	sender := netip.MustParseAddr("192.0.2.1")
	acceptTestSyslog(s, sender, sender, []byte(testDrop), "red0")
	if stalled.queueDrops.Load() != 1 || s.total != 1 {
		t.Fatal("stalled target interfered with live")
	}
	r.tokens = 0
	r.last = time.Now().Add(time.Second) // deterministic exhausted budget
	r.offer([]byte("rate limited"))
	if stalled.rateDrops.Load() != 1 || r.targets[0].rateDrops.Load() != 1 {
		t.Fatal("rate drop not counted")
	}
	r.targets = r.targets[:1]
	r.close()
	c.SetReadDeadline(time.Now().Add(time.Second))
	buf := make([]byte, maxSyslogBytes)
	if n, _, err := c.ReadFromUDP(buf); err != nil || string(buf[:n]) != testDrop {
		t.Fatal(n, err)
	}
	// A canceled drain accounts for every queued packet without attempting a send.
	close(stalled.queue)
	ctx, cancel := context.WithCancel(context.Background())
	cancel()
	stalled.run(ctx, dialRelay)
	if stalled.shutdownDrops.Load() != relayQueueSize {
		t.Fatal(stalled.shutdownDrops.Load())
	}
}

func TestRelayFailedDestinationDoesNotBlockOthers(t *testing.T) {
	c := relayListener(t)
	// A pipe with no reader deterministically forces the write deadline.
	bad := netip.MustParseAddrPort("127.0.0.1:0")
	writer, reader := net.Pipe()
	defer reader.Close()
	r := startRelayWithDial([]netip.AddrPort{bad, c.LocalAddr().(*net.UDPAddr).AddrPort()}, func(addr netip.AddrPort) (net.Conn, error) {
		if addr == bad {
			return writer, nil
		}
		return dialRelay(addr)
	})
	r.offer([]byte("one"))
	r.offer([]byte("two"))
	r.close()
	statuses := r.status().Targets
	if statuses[0].SendErrors != 2 || !statuses[0].Failed || statuses[0].LastError != "UDP write failed or timed out" || statuses[1].Sent != 2 || statuses[1].SendErrors != 0 {
		t.Fatal(statuses)
	}
}

func TestRelayIPv6(t *testing.T) {
	c, err := net.ListenUDP("udp6", &net.UDPAddr{IP: net.IPv6loopback})
	if err != nil {
		t.Skipf("IPv6 loopback unavailable: %v", err)
	}
	defer c.Close()
	r := startRelay([]netip.AddrPort{c.LocalAddr().(*net.UDPAddr).AddrPort()})
	r.offer([]byte("IPv6 syslog"))
	r.close()
	c.SetReadDeadline(time.Now().Add(time.Second))
	buf := make([]byte, 64)
	n, _, err := c.ReadFromUDP(buf)
	if err != nil || string(buf[:n]) != "IPv6 syslog" {
		t.Fatal(n, err)
	}
}
