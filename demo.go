// SPDX-FileCopyrightText: 2026 raffe1234
// SPDX-License-Identifier: AGPL-3.0-or-later

package main

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"math/rand"
	"net/http"
	"net/netip"
	"strconv"
	"time"
)

// Demo state and the synthetic ring share store.mu. A demo store never
// receives UDP input or uses the GeoIP database.
type demoState struct {
	Paused     bool   `json:"paused"`
	Speed      string `json:"speed"`
	Country    string `json:"country"`
	Generation uint64 `json:"generation"`
}

type demoCountry struct {
	code, name, prefix string
	asn                uint32
}

// RFC 5737 and RFC 3849 documentation addresses, RFC 6996 private-use ASNs.
// Countries and organizations are entirely fictional associations.
var demoCountries = []demoCountry{
	{"US", "United States", "192.0.2.0/28", 64512},
	{"DE", "Germany", "192.0.2.16/28", 64513},
	{"BR", "Brazil", "198.51.100.0/28", 64514},
	{"JP", "Japan", "198.51.100.16/28", 64515},
	{"AU", "Australia", "203.0.113.0/28", 64516},
	{"ZA", "South Africa", "203.0.113.16/28", 64517},
	{"FR", "France", "2001:db8:1::/64", 64518},
	{"PL", "Poland", "2001:db8:2::/64", 64519},
}

func demoConfig(value string) (bool, error) {
	if value == "" {
		return false, nil
	}
	enabled, err := strconv.ParseBool(value)
	if err != nil {
		return false, fmt.Errorf("DEMO_MODE must be true or false")
	}
	return enabled, nil
}

func newDemoStore() *store {
	return &store{demo: &demoState{Speed: "normal"}, dnsPrivacy: dnsPrivacy{Domain: true, Client: true}}
}

func demoRate(speed string) (time.Duration, int) {
	switch speed {
	case "slow":
		return 3 * time.Second, 1
	case "fast":
		return 200 * time.Millisecond, 1
	case "burst":
		return 200 * time.Millisecond, 5
	default:
		return time.Second, 1
	}
}

func (s *store) runDemo(ctx context.Context) {
	rng := rand.New(rand.NewSource(time.Now().UnixNano()))
	ticker := time.NewTicker(200 * time.Millisecond)
	defer ticker.Stop()
	for {
		select {
		case <-ctx.Done():
			return
		case now := <-ticker.C:
			s.demoTick(rng, now)
		}
	}
}

func (s *store) demoTick(rng *rand.Rand, now time.Time) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.demo == nil || s.demo.Paused || now.Before(s.nextDemo) {
		return
	}
	interval, n := demoRate(s.demo.Speed)
	s.nextDemo = now.Add(interval)
	var matched, dnsCount, ipsCount, blocklistCount uint64
	for i := 0; i < n; i++ {
		s.received++
		if rng.Intn(5) == 0 {
			continue
		} // simulate unmatched messages too
		if rng.Intn(5) == 0 {
			names := []string{"advertising.example.test", "tracking.example.test", "malware.example.test", "telemetry.example.test"}
			s.addDNSLocked(dnsDetail{Time: now.UTC(), Domain: names[rng.Intn(len(names))], Client: fmt.Sprintf("192.0.2.%d", 200+rng.Intn(10))})
			dnsCount++
			continue
		}
		c := demoCountries[rng.Intn(len(demoCountries))]
		if s.demo.Country != "" {
			for _, candidate := range demoCountries {
				if candidate.code == s.demo.Country {
					c = candidate
					break
				}
			}
		}
		addr := demoAddress(c, rng.Intn(6)+1)
		// IPS consumes its own simulated message, not a firewall match.
		if rng.Intn(5) == 0 {
			a := ipsAlert{Time: now.UTC(), GID: 1, SID: 9900001, Revision: 1, Signature: "DEMO: Simulated suspicious traffic", Category: "Simulated activity", Priority: 2, Action: "blocked", Protocol: "TCP", Source: addr, Destination: "192.0.2.250", Direction: "inbound", Peer: addr, Location: &locationInfo{Country: c.code, CountryName: c.name, ASN: c.asn, Org: "Demo Network " + c.code, Network: c.prefix}}
			if netip.MustParseAddr(addr).Is6() {
				a.Destination = "2001:db8:ffff::250"
			}
			switch rng.Intn(6) {
			case 0:
				a.Action = "unknown"
				a.SID = 9900002
				a.Signature = "DEMO: Simulated outbound alert"
				a.Source, a.Destination = a.Destination, a.Source
				a.Direction = "outbound"
			case 1:
				a.SID, a.Signature, a.Direction = 9900003, "DEMO: Simulated internal alert", "internal"
				a.Source = "192.0.2.251"
				if netip.MustParseAddr(addr).Is6() {
					a.Source = "2001:db8:ffff::251"
				}
				a.Peer, a.Location = "", nil
			case 2:
				a.SID, a.Signature, a.Direction, a.Action = 9900004, "DEMO: Simulated unclassified alert", "unknown", "unknown"
				a.Peer, a.Location = "", nil
			}
			sp, dp := uint16(54321), uint16(443)
			a.SourcePort = &sp
			a.DestinationPort = &dp
			s.addIPSLocked(a)
			ipsCount++
			continue
		}
		// Blocklists use their own simulated message and only IPv4, matching the
		// verified IPFire implementation. Never look up or send a demo address.
		if rng.Intn(4) == 0 {
			prefix := c.prefix
			if c.code == "FR" {
				prefix = "192.0.2.128/28"
			}
			if c.code == "PL" {
				prefix = "192.0.2.144/28"
			}
			c.prefix = prefix
			peer := demoAddress(c, rng.Intn(6)+1)
			lists := []string{"CIARMY", "DSHIELD", "BLOCKLIST_DE", "EMERGING_FWRULE", "BOGON"}
			sp, dp := uint16(54321), uint16(443)
			b := blocklistDrop{Time: now.UTC(), List: lists[rng.Intn(len(lists))], In: "red0", Source: peer, Destination: "192.0.2.250", Protocol: "TCP", SourcePort: &sp, DestinationPort: &dp, Direction: "inbound", Peer: peer, Location: &locationInfo{Country: c.code, CountryName: c.name, ASN: c.asn, Org: "Demo Network " + c.code, Network: prefix}}
			if rng.Intn(4) == 0 {
				b.Source, b.Destination = b.Destination, b.Source
				b.In, b.Out = "green0", "red0"
				b.Direction = "outbound"
			}
			if b.List == "BOGON" && s.demo.Country == "" {
				b.Location = nil
			}
			s.addBlocklistLocked(b)
			blocklistCount++
			continue
		}
		rule := "DROP_INPUT"
		switch rng.Intn(5) {
		case 0:
			rule = "DROP_HOSTILE"
		case 1:
			rule = "DROP_FORWARD"
		}
		proto := "TCP"
		ports := []string{"22", "23", "80", "443", "3389", "8080"}
		port := ports[rng.Intn(len(ports))]
		switch rng.Intn(8) {
		case 0, 1:
			proto = "UDP"
			port = []string{"53", "123", "500"}[rng.Intn(3)]
		case 2:
			proto = "ICMP"
			if c.asn >= 64518 {
				proto = "ICMPv6"
			}
			port = ""
		}
		loc := &locationInfo{Country: c.code, CountryName: c.name, ASN: c.asn, Org: "Demo Network " + c.code, Network: c.prefix, Hostile: rng.Intn(5) == 0, Anycast: rng.Intn(12) == 0, Proxy: rng.Intn(10) == 0}
		// Occasionally omit mapping metadata to exercise unknown-country handling.
		if s.demo.Country == "" && rng.Intn(12) == 0 {
			loc = nil
		}
		e := event{Time: now.UTC(), Rule: rule, Source: addr, Protocol: proto, Port: port, Location: loc}
		s.events[s.total%capacity] = e
		s.total++
		matched++
		s.history.offer(e)
	}
	s.activity.recordProtection(uint64(n), matched, dnsCount, ipsCount, blocklistCount)
}

func demoAddress(c demoCountry, host int) string {
	addr := netip.MustParsePrefix(c.prefix).Addr()
	for i := 0; i < host; i++ {
		addr = addr.Next()
	}
	return addr.String()
}

type demoCommand struct {
	Action string `json:"action"`
	Value  string `json:"value,omitempty"`
}

func (s *store) controlDemo(cmd demoCommand) bool {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.demo == nil {
		return false
	}
	switch cmd.Action {
	case "pause", "resume", "reset":
		if cmd.Value != "" {
			return false
		}
		switch cmd.Action {
		case "pause":
			s.demo.Paused = true
		case "resume":
			s.demo.Paused = false
		case "reset":
			s.received = 0
			s.total = 0
			s.events = [capacity]event{}
			s.ips = ipsState{}
			s.blocklists = blocklistState{}
			s.dns = dnsState{}
			s.demo.Generation++
		}
	case "speed":
		switch cmd.Value {
		case "slow", "normal", "fast", "burst":
			s.demo.Speed = cmd.Value
		default:
			return false
		}
	case "country":
		valid := cmd.Value == ""
		for _, c := range demoCountries {
			if c.code == cmd.Value {
				valid = true
				break
			}
		}
		if !valid {
			return false
		}
		s.demo.Country = cmd.Value
	default:
		return false
	}
	s.nextDemo = time.Time{}
	return true
}

func (s *store) demoHandler() http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "no-store")
		// Non-simple custom header prevents cross-origin browser form submissions;
		// no CORS headers are sent. Application routes additionally require Admin.
		if r.Header.Get("X-ThreatMap-Demo") != "1" {
			http.Error(w, "Demo control header required", http.StatusForbidden)
			return
		}
		r.Body = http.MaxBytesReader(w, r.Body, 512)
		decoder := json.NewDecoder(r.Body)
		decoder.DisallowUnknownFields()
		var cmd demoCommand
		if decoder.Decode(&cmd) != nil || decoder.Decode(new(any)) != io.EOF || !s.controlDemo(cmd) {
			http.Error(w, "Invalid demo command", http.StatusBadRequest)
			return
		}
		w.WriteHeader(http.StatusNoContent)
	})
}
