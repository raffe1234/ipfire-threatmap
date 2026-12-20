// SPDX-FileCopyrightText: 2026 raffe1234
// SPDX-License-Identifier: AGPL-3.0-or-later
package main

import (
	"math/rand"
	"net/netip"
	"strings"
	"testing"
	"time"
)

func protectedTestConfig(t *testing.T, wan, nets string) protectedNetworks {
	t.Helper()
	p, err := readProtectedNetworks(func(k string) string {
		if k == "PROTECTED_WAN_IPS" {
			return wan
		}
		return nets
	})
	if err != nil {
		t.Fatal(err)
	}
	return p
}

type protectedTestGeo struct{ calls []string }

func (g *protectedTestGeo) Lookup(ip string) *locationInfo {
	g.calls = append(g.calls, ip)
	return &locationInfo{Country: "SE", CountryName: "Sweden", ASN: 64512, Org: "Synthetic"}
}
func (g *protectedTestGeo) Status() geoStatus { return geoStatus{Enabled: true} }
func (g *protectedTestGeo) Close()            {}

func TestProtectedConfig(t *testing.T) {
	p := protectedTestConfig(t, " 192.0.2.250,2001:db8::250,192.0.2.250 ", "10.1.0.0/24,10.2.0.0/24,fd00:2::/64,10.1.0.0/24")
	if len(p.wan) != 2 || len(p.networks) != 3 {
		t.Fatal(p)
	}
	for _, bad := range []string{"0.0.0.0", "::", "bad", "224.0.0.1", "fe80::1%eth0", "192.0.2.1,", strings.Repeat("192.0.2.1,", 32) + "192.0.2.1"} {
		if _, err := readProtectedNetworks(func(k string) string {
			if k == "PROTECTED_WAN_IPS" {
				return bad
			}
			return ""
		}); err == nil {
			t.Fatalf("accepted WAN %s", bad)
		}
	}
	for _, bad := range []string{"0.0.0.0/0", "::/0", "10.1.0.1/24", "10.1.0.0", "::ffff:10.1.0.0/120", "10.0.0.0/8,", "ff00::/8"} {
		if _, err := readProtectedNetworks(func(k string) string {
			if k == "PROTECTED_NETWORKS" {
				return bad
			}
			return ""
		}); err == nil {
			t.Fatalf("accepted network %s", bad)
		}
	}
}

func TestProtectedClassification(t *testing.T) {
	p := protectedTestConfig(t, "192.0.2.250,2001:db8::250", "10.1.0.0/24,10.2.0.0/24,fd00:2::/64")
	for _, c := range []struct{ src, dst, dir, peer string }{
		{"8.8.8.8", "192.0.2.250", "inbound", "8.8.8.8"},
		{"8.8.8.8", "10.2.0.10", "inbound", "8.8.8.8"},
		{"10.1.0.3", "8.8.8.8", "outbound", "8.8.8.8"},
		{"192.0.2.250", "8.8.8.8", "outbound", "8.8.8.8"},
		{"10.1.0.3", "10.2.0.10", "internal", ""},
		{"8.8.8.8", "1.1.1.1", "unknown", ""},
		{"10.1.0.3", "10.3.0.10", "unknown", ""},
		{"100.64.0.10", "10.1.0.3", "unknown", ""},
		{"198.18.0.1", "10.1.0.3", "unknown", ""},
		{"203.0.113.1", "10.1.0.3", "unknown", ""},
		{"224.0.0.1", "10.1.0.3", "unknown", ""},
		{"2001:4860::8888", "fd00:2::10", "inbound", "2001:4860::8888"},
		{"2001:db8::250", "2001:4860::8888", "outbound", "2001:4860::8888"},
		{"fd00:2::1", "fd00:2::10", "internal", ""},
		{"2001:4860::8888", "10.1.0.3", "unknown", ""},
		{"::ffff:8.8.8.8", "::ffff:10.1.0.3", "inbound", "8.8.8.8"},
	} {
		g := &protectedTestGeo{}
		a := ipsAlert{Source: c.src, Destination: c.dst}
		p.classify(&a, g)
		if a.Direction != c.dir || a.Peer != c.peer {
			t.Fatalf("%s -> %s: %+v", c.src, c.dst, a)
		}
		if c.peer == "" {
			if len(g.calls) != 0 || a.Location != nil {
				t.Fatal("lookup for unclassified alert", a)
			}
		} else if len(g.calls) != 1 || g.calls[0] != c.peer || a.Location == nil {
			t.Fatal(a, g.calls)
		}
	}
	a := ipsAlert{Source: "8.8.8.8", Destination: "192.0.2.250"}
	(protectedNetworks{}).classify(&a, nil)
	if a.Direction != "unknown" {
		t.Fatal(a)
	}
	p.classify(&a, nil)
	if a.Direction != "inbound" || a.Location != nil {
		t.Fatal(a)
	}
}

func TestWANObservationIsNotConfiguration(t *testing.T) {
	line := "<4>kernel: DROP_INPUT IN=red0 OUT= SRC=1.1.1.1 DST=8.8.8.8 PROTO=TCP DPT=443"
	for _, bad := range []string{strings.Replace(line, "DROP_INPUT", "DROP_FORWARD", 1), strings.Replace(line, "OUT=", "OUT=green0", 1), strings.Replace(line, "red0", "green0", 1), line + " DST=1.1.1.1", strings.Replace(line, "8.8.8.8", "10.0.0.1", 1)} {
		if observedWANDestination(bad, "red0") != "" {
			t.Fatal(bad)
		}
	}
	g := &protectedTestGeo{}
	s := &store{geo: g, firewalls: []firewallConfig{{id: 1, wan: "red0"}}}
	allowed := netip.MustParseAddr("192.0.2.1")
	acceptTestSyslog(s, allowed, netip.MustParseAddr("192.0.2.2"), []byte(line), "red0")
	if s.protectedStatus().Candidate != nil {
		t.Fatal("untrusted sender used")
	}
	for i := 0; i < 2; i++ {
		acceptTestSyslog(s, allowed, allowed, []byte(line), "red0")
	}
	if v := s.protectedStatus().Candidate; v == nil || v.Address != "8.8.8.8" || v.Count != 2 {
		t.Fatal(v)
	}
	sample := strings.ReplaceAll(strings.ReplaceAll(sampleIPS, "203.0.113.10", "1.1.1.1"), "192.0.2.10", "8.8.8.8")
	s.addTest(sample, "red0")
	a := s.snapshot().IPS.Events[0]
	if a.Direction != "unknown" || a.Peer != "" || len(g.calls) != 2 {
		t.Fatal(a, g.calls)
	}
	s.firewalls[0].protected = protectedTestConfig(t, "8.8.8.8", "") // before simulated next session input
	s.addTest(sample, "red0")
	a = s.snapshot().IPS.Events[0]
	if a.Direction != "inbound" || a.Peer != "1.1.1.1" || s.total != 2 || s.received != 4 {
		t.Fatal(a, s.total, s.received)
	}
	if sourceSettings(newDemoStore(), false).Protected != nil {
		t.Fatal("live configuration leaked to demo")
	}
	var o wanObservation
	now := time.Now()
	o.record("8.8.8.8", now)
	o.record("8.8.8.8", now.Add(2*time.Hour))
	if o.Count != 1 {
		t.Fatal(o)
	}
	o.record("1.1.1.1", now.Add(3*time.Hour))
	if o.Count != 1 || o.Address != "1.1.1.1" {
		t.Fatal(o)
	}
}

func TestDemoProtectedDirectionFixtures(t *testing.T) {
	s := newDemoStore()
	s.controlDemo(demoCommand{Action: "speed", Value: "burst"})
	rng := rand.New(rand.NewSource(42))
	now := time.Now()
	seen := map[string]bool{}
	for i := 0; i < 300; i++ {
		s.demoTick(rng, now.Add(time.Duration(i)*time.Second))
		for _, a := range s.snapshot().IPS.Events {
			seen[a.Direction] = true
			if a.Direction == "inbound" || a.Direction == "outbound" {
				if a.Peer == "" || a.Location == nil {
					t.Fatal(a)
				}
			} else if a.Peer != "" || a.Location != nil {
				t.Fatal(a)
			}
			if netip.MustParseAddr(a.Source).BitLen() != netip.MustParseAddr(a.Destination).BitLen() {
				t.Fatal("mixed IP families", a)
			}
		}
	}
	for _, dir := range []string{"inbound", "outbound", "internal", "unknown"} {
		if !seen[dir] {
			t.Fatal("missing demo direction", dir)
		}
	}
}
