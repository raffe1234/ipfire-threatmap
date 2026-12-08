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

// Synthetic endpoints and MAC; shape verified from passive Core 206 UDP logs.
const sampleBlocklist = "<4>kernel: BLKLST_DSHIELD IN=red0 OUT= MAC=02:00:00:00:00:01:02:00:00:00:00:02:08:00 SRC=203.0.113.10 DST=192.0.2.20 LEN=40 TOS=0x00 PREC=0x00 TTL=234 ID=54321 PROTO=TCP SPT=57778 DPT=25901 WINDOW=65535 RES=0x00 SYN URGP=0 "
const outboundBlocklist = "<4>kernel: BLKLST_CIARMY IN=green0 OUT=red0 SRC=192.0.2.20 DST=198.51.100.10 LEN=40 PROTO=UDP SPT=1234 DPT=53 "

func TestBlocklistParse(t *testing.T) {
	now := time.Now()
	for _, id := range []string{"DSHIELD", "CIARMY", "BLOCKLIST_DE", "EMERGING_FWRULE", "EMERGING_COMPROMISED", "FUTURE_LIST_123"} {
		a, ok := parseBlocklist(strings.Replace(sampleBlocklist, "DSHIELD", id, 1), "red0", now)
		if !ok || a.List != id || a.Direction != "inbound" || a.Peer != "203.0.113.10" || a.In != "red0" || a.Out != "" || a.Destination != "192.0.2.20" || a.SourcePort == nil || *a.SourcePort != 57778 || a.DestinationPort == nil || *a.DestinationPort != 25901 || !a.Time.Equal(now) || a.Location != nil {
			t.Fatalf("parse %s: %+v", id, a)
		}
	}
	for _, tc := range []struct{ line, wan, dir, peer string }{
		{outboundBlocklist, "red0", "outbound", "198.51.100.10"},
		{strings.Replace(outboundBlocklist, "IN=green0", "IN=", 1), "red0", "outbound", "198.51.100.10"},
		{strings.Replace(sampleBlocklist, "OUT= ", "OUT=green0 ", 1), "red0", "inbound", "203.0.113.10"},
		{strings.Replace(sampleBlocklist, "OUT= ", "OUT=red0 ", 1), "red0", "unknown", ""},
		{sampleBlocklist, "ppp0", "unknown", ""},
		{strings.Replace(sampleBlocklist, "red0", "ppp0", 1), "ppp0", "inbound", "203.0.113.10"},
		{"<4>kernel: BLKLST_BOGON IN=red0 OUT= SRC=0.0.0.1 DST=192.0.2.20 PROTO=ICMP TYPE=3 CODE=0 [SRC=192.0.2.20 DST=203.0.113.11 PROTO=TCP SPT=4 DPT=5]", "red0", "inbound", "0.0.0.1"},
		{"<4>kernel: BLKLST_DSHIELD IN=red0 OUT= SRC=203.0.113.10 DST=192.0.2.20 PROTO=TCP FRAG:1", "red0", "inbound", "203.0.113.10"},
		{"<4>kernel: BLKLST_DSHIELD IN=red0 OUT= SRC=203.0.113.10 DST=192.0.2.20 PROTO=47", "red0", "inbound", "203.0.113.10"},
	} {
		a, ok := parseBlocklist(tc.line, tc.wan, now)
		if !ok || a.Direction != tc.dir || a.Peer != tc.peer {
			t.Fatalf("%q: %+v", tc.line, a)
		}
		if a.Protocol == "ICMP" && (a.ICMPCode == nil || *a.ICMPCode != 0 || a.SourcePort != nil) {
			t.Fatal(a)
		}
	}
	for _, line := range []string{
		strings.Replace(sampleBlocklist, "<4>", "<5>", 1), "x" + sampleBlocklist, strings.Replace(sampleBlocklist, "BLKLST_", "XBLKLST_", 1),
		strings.Replace(sampleBlocklist, "DSHIELD", "", 1), strings.Replace(sampleBlocklist, "DSHIELD", "BAD-LIST", 1), strings.Replace(sampleBlocklist, "DSHIELD", strings.Repeat("A", 22), 1),
		strings.Replace(sampleBlocklist, "IN=red0 ", "", 1), strings.Replace(sampleBlocklist, "OUT= ", "", 1), strings.Replace(sampleBlocklist, "IN=red0", "IN=", 1), strings.Replace(sampleBlocklist, "IN=red0", "IN=red0/invalid", 1),
		strings.Replace(sampleBlocklist, "203.0.113.10", "2001:db8::1", 1), strings.Replace(sampleBlocklist, "192.0.2.20", "::ffff:192.0.2.20", 1), strings.Replace(sampleBlocklist, "192.0.2.20", "bad", 1),
		strings.Replace(sampleBlocklist, "DPT=25901", "DPT=65536", 1), strings.Replace(sampleBlocklist, "DPT=25901", "DPT=", 1), strings.Replace(sampleBlocklist, "SPT=57778", "SPT=-1", 1),
		sampleBlocklist + " SRC=203.0.113.20", sampleBlocklist + " OUT=red0", sampleBlocklist + "\n", sampleBlocklist + strings.Repeat("x", maxSyslogBytes),
		strings.Replace(sampleBlocklist, "PROTO=TCP", "PROTO=ICMP", 1), strings.Replace(sampleBlocklist, "PROTO=TCP", "PROTO=999", 1), strings.Replace(sampleBlocklist, "PROTO=TCP", "PROTO="+strings.Repeat("0", 50), 1),
	} {
		if _, ok := parseBlocklist(line, "red0", now); ok {
			t.Fatalf("accepted invalid %q", line[:min(len(line), 200)])
		}
	}
}

func TestBlocklistGeoAndIsolation(t *testing.T) {
	p := protectedTestConfig(t, "192.0.2.20", "10.0.0.0/8,8.8.4.0/24")
	g := &protectedTestGeo{}
	live := &store{protected: p, geo: g}
	demo := newDemoStore()
	// Public IPs used solely with an in-process fake lookup; no network access.
	inbound := strings.Replace(sampleBlocklist, "203.0.113.10", "8.8.8.8", 1)
	outbound := strings.Replace(outboundBlocklist, "198.51.100.10", "1.1.1.1", 1)
	live.add(inbound, "red0")
	live.add(outbound, "red0")
	live.add(strings.Replace(inbound, "8.8.8.8", "8.8.4.4", 1), "red0")
	live.add(sampleBlocklist, "red0")
	if len(g.calls) != 2 || g.calls[0] != "8.8.8.8" || g.calls[1] != "1.1.1.1" {
		t.Fatal(g.calls)
	}
	snap := live.snapshot()
	if snap.Total != 0 || snap.IPS.Total != 0 || snap.Received != 4 || snap.Blocklists.Total != 4 || snap.Blocklists.Events[0].Location != nil || snap.Blocklists.Events[1].Location != nil || snap.Blocklists.Events[2].Direction != "outbound" || snap.Blocklists.Events[2].Location == nil {
		t.Fatal(snap)
	}
	live.add(sampleBlocklist+" kernel: DROP_HOSTILE IN=red0 SRC=203.0.113.10 PROTO=TCP", "red0")
	if live.snapshot().Total != 0 || live.snapshot().Blocklists.Total != 4 {
		t.Fatal("malformed cross-family record accepted")
	}
	for i := 0; i < 101; i++ {
		live.add(sampleBlocklist, "red0")
	}
	snap = live.snapshot()
	if len(snap.Blocklists.Events) != blocklistCapacity || snap.Blocklists.Total != 105 || snap.Total != 0 {
		t.Fatal(snap.Blocklists.Total)
	}
	demo.add(sampleBlocklist, "red0")
	if demo.snapshot().Blocklists.Total != 0 {
		t.Fatal("demo accepted UDP")
	}
	demo.controlDemo(demoCommand{"speed", "burst"})
	demo.controlDemo(demoCommand{"country", "FR"})
	rng := rand.New(rand.NewSource(42))
	now := time.Now()
	for i := 0; i < 100; i++ {
		demo.demoTick(rng, now.Add(time.Duration(i)*time.Second))
	}
	d := demo.snapshot()
	if d.Blocklists.Total == 0 || d.Total+d.IPS.Total+d.Blocklists.Total > d.Received || d.Blocklists.Events[0].Location.Country != "FR" {
		t.Fatal("demo counts/selection")
	}
	for _, a := range d.Blocklists.Events {
		peer := netip.MustParseAddr(a.Peer)
		if !netip.MustParsePrefix("192.0.2.0/24").Contains(peer) || a.Location == nil || !netip.MustParsePrefix(a.Location.Network).Contains(peer) {
			t.Fatal(a)
		}
	}
	demo.controlDemo(demoCommand{Action: "reset"})
	if demo.snapshot().Blocklists.Total != 0 || live.snapshot().Blocklists.Total != 105 {
		t.Fatal("reset changed live")
	}
}
