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

const sampleIPS = "<172>suricata-reporter[7587]: [Drop] [**] [1:2402000:7946] ET DROP Dshield Block Listed Source group 1 [**] [Classification: Misc Attack] [Priority: 2] {TCP} 203.0.113.10:54139 -> 192.0.2.10:13499"

func TestIPSParse(t *testing.T) {
	now := time.Unix(100, 123)
	a, ok := parseIPS(sampleIPS, now)
	if !ok || a.SID != 2402000 || a.GID != 1 || a.Revision != 7946 || a.Priority != 2 || a.Action != "blocked" || a.Direction != "unknown" || a.Source != "203.0.113.10" || a.Destination != "192.0.2.10" || a.SourcePort == nil || *a.SourcePort != 54139 || a.DestinationPort == nil || *a.DestinationPort != 13499 || !a.Time.Equal(now) || a.Signature != "ET DROP Dshield Block Listed Source group 1" {
		t.Fatalf("bad parse: %+v", a)
	}
	noDrop := strings.Replace(sampleIPS, "[Drop] ", "", 1)
	a, ok = parseIPS(noDrop+"\x00", now)
	if !ok || a.Action != "unknown" {
		t.Fatal(a, ok)
	}
	ipv6 := strings.ReplaceAll(strings.ReplaceAll(sampleIPS, "203.0.113.10", "2001:db8::1"), "192.0.2.10", "2001:db8::2")
	a, ok = parseIPS(ipv6, now)
	if !ok || a.Source != "2001:db8::1" || *a.SourcePort != 54139 {
		t.Fatal(a, ok)
	}
	icmp := strings.Replace(strings.Replace(strings.Replace(sampleIPS, "{TCP}", "{ICMP}", 1), ":54139", ":0", 1), ":13499", ":8", 1)
	a, ok = parseIPS(icmp, now)
	if !ok || a.SourcePort != nil || a.ICMPCode == nil || *a.ICMPCode != 0 || a.ICMPType == nil || *a.ICMPType != 8 {
		t.Fatal(a, ok)
	}
	none := strings.Replace(icmp, ":0", ":None", 1)
	a, ok = parseIPS(none, now)
	if !ok || a.ICMPCode != nil {
		t.Fatal(a, ok)
	}
	for _, line := range []string{testDrop, "<172>suricata-reporter[7587]: Reloading...", strings.Replace(sampleIPS, "<172>", "<4>", 1), strings.Replace(sampleIPS, "suricata-reporter", "other", 1), "prefix " + sampleIPS, sampleIPS + " garbage", strings.Replace(sampleIPS, "54139", "65536", 1), strings.Replace(sampleIPS, "2402000", "4294967296", 1), strings.Replace(sampleIPS, "203.0.113.10", "invalid", 1), strings.Replace(sampleIPS, "Misc Attack", strings.Repeat("a", 129), 1), strings.Replace(sampleIPS, "ET DROP", strings.Repeat("x", 513), 1), strings.Replace(sampleIPS, "ET DROP", "bad\x00text", 1), strings.Repeat("x", maxSyslogBytes+1), strings.Replace(sampleIPS, "[Drop]", "[Allow]", 1), strings.Replace(icmp, ":8", ":256", 1)} {
		if _, ok := parseIPS(line, now); ok {
			t.Fatalf("accepted invalid line %.80q", line)
		}
	}
}
func TestIPSIsolationAndBounds(t *testing.T) {
	live := &store{}
	demo := newDemoStore()
	allowed := netip.MustParseAddr("192.0.2.1")
	acceptTestSyslog(live, allowed, netip.MustParseAddr("192.0.2.2"), []byte(sampleIPS), "red0")
	acceptTestSyslog(live, allowed, allowed, []byte(sampleIPS+strings.Repeat("x", maxSyslogBytes)), "red0")
	for i := 0; i < ipsCapacity+3; i++ {
		acceptTestSyslog(live, allowed, allowed, []byte(sampleIPS), "red0")
	}
	live.addTest(testDrop, "red0")
	snap := live.snapshot()
	if snap.IPS.Total != 103 || snap.IPS.Blocked != 103 || len(snap.IPS.Events) != 100 || snap.Total != 1 || snap.Received != 104 {
		t.Fatal(snap.IPS.Total, snap.Total, snap.Received)
	}
	// A malformed Reporter message must not be reinterpreted as a firewall record.
	live.addTest("<172>suricata-reporter[1]: "+testDrop, "red0")
	if live.snapshot().Total != 1 {
		t.Fatal("cross-family match")
	}
	acceptTestSyslog(demo, allowed, allowed, []byte(sampleIPS), "red0")
	if demo.snapshot().IPS.Total != 0 {
		t.Fatal("demo accepted UDP")
	}
	rng := rand.New(rand.NewSource(42))
	now := time.Now()
	demo.controlDemo(demoCommand{"speed", "burst"})
	for i := 0; i < 50; i++ {
		demo.demoTick(rng, now.Add(time.Duration(i)*time.Second))
	}
	d := demo.snapshot()
	if d.IPS.Total == 0 || d.IPS.Total+d.Total > d.Received || live.snapshot().IPS.Total != 103 {
		t.Fatal("demo count/isolation")
	}
	demo.controlDemo(demoCommand{Action: "pause"})
	demo.demoTick(rng, now.Add(time.Hour))
	if demo.snapshot().IPS.Total != d.IPS.Total {
		t.Fatal("paused demo changed")
	}
	demo.controlDemo(demoCommand{Action: "reset"})
	if demo.snapshot().IPS.Total != 0 || len(demo.snapshot().IPS.Events) != 0 {
		t.Fatal("reset failed")
	}
	h := &history{ipsQueue: make(chan ipsAlert, ipsQueueCapacity), queue: make(chan event, historyQueue)}
	a, _ := parseIPS(sampleIPS, now)
	for i := 0; i < ipsQueueCapacity+1; i++ {
		h.offerIPS(a)
	}
	if h.ipsDropped.Load() != 1 || h.ipsPending.Load() != ipsQueueCapacity || len(h.queue) != 0 {
		t.Fatal("IPS queue not bounded/separate")
	}
}
