// SPDX-FileCopyrightText: 2026 raffe1234
// SPDX-License-Identifier: AGPL-3.0-or-later

package main

import (
	"encoding/json"
	"math/rand"
	"net/netip"
	"strings"
	"testing"
	"time"
)

// Sanitized shape of the compact UDP capture. No actual user domains or IPs.
const sampleDNS = "<28>kresd[1848]: [rules ] => local data applied, user: 192.0.2.30, name: Example.TEST. "

func TestDNSParserAndPrivacy(t *testing.T) {
	now := time.Now()
	for _, p := range []dnsPrivacy{{}, {Domain: true}, {Client: true}, {true, true}} {
		e, ok := parseDNS(sampleDNS, now, p)
		if !ok || !e.Time.Equal(now) || (e.Domain == "example.test") != p.Domain || (e.Client == "192.0.2.30") != p.Client {
			t.Fatal(e, ok, p)
		}
		b, _ := json.Marshal(e)
		if !p.Domain && strings.Contains(string(b), "example.test") || !p.Client && strings.Contains(string(b), "192.0.2.30") {
			t.Fatal("privacy leak", string(b))
		}
	}
	for _, v := range []struct{ client, name string }{{"2001:db8::1", "xn--bcher-kva.example."}, {"::ffff:192.0.2.30", "_service._tcp.example."}, {"::1", "example.test."}} {
		line := strings.Replace(strings.Replace(sampleDNS, "192.0.2.30", v.client, 1), "Example.TEST.", v.name, 1)
		if _, ok := parseDNS(line, now, dnsPrivacy{true, true}); !ok {
			t.Fatal("valid DNS name/client rejected", line)
		}
	}
	for _, line := range []string{
		strings.Replace(sampleDNS, "<28>", "<29>", 1), "x" + sampleDNS, strings.Replace(sampleDNS, "kresd[", "other[", 1), strings.Replace(sampleDNS, "1848", "0", 1), strings.Replace(sampleDNS, "1848", "-1", 1), strings.Replace(sampleDNS, "1848", "99999999999", 1), strings.Replace(sampleDNS, "[rules ]", "[other ]", 1), strings.Replace(sampleDNS, "local data applied", "SERVFAIL", 1), strings.Replace(sampleDNS, "192.0.2.30", "not-an-ip", 1), strings.Replace(sampleDNS, "192.0.2.30", "fe80::1%eth0", 1), strings.Replace(sampleDNS, "Example.TEST.", "example.test", 1), strings.Replace(sampleDNS, "Example.TEST.", "example..test.", 1), strings.Replace(sampleDNS, "Example.TEST.", "<script>.test.", 1), strings.Replace(sampleDNS, "Example.TEST.", "bücher.test.", 1), strings.Replace(sampleDNS, "Example.TEST.", strings.Repeat("a", 64)+".test.", 1), sampleDNS + " name: other.test.", sampleDNS + strings.Repeat(" ", maxSyslogBytes), strings.Replace(sampleDNS, "Example.TEST.", "example.test.\nother.test.", 1),
	} {
		if _, ok := parseDNS(line, now, dnsPrivacy{}); ok {
			t.Fatal("unexpected match", line)
		}
	}
	if p, err := readDNSPrivacy(func(string) string { return "" }); err != nil || p.enabled() {
		t.Fatal(p, err)
	}
	if _, err := readDNSPrivacy(func(string) string { return "maybe" }); err == nil {
		t.Fatal("invalid privacy accepted")
	}
}

func TestDNSIngestionIsolationAndBounds(t *testing.T) {
	now := time.Now()
	live := &store{}
	demo := newDemoStore()
	live.activity, _ = newActivity(now, nil, "live")
	live.activity.current.Valid = true
	live.activity.clock = func() time.Time { return now }
	allowed := netip.MustParseAddr("192.0.2.1")
	acceptTestSyslog(live, allowed, netip.MustParseAddr("192.0.2.2"), []byte(sampleDNS), "red0")
	for i := 0; i < 105; i++ {
		acceptTestSyslog(live, allowed, allowed, []byte(sampleDNS), "red0")
	}
	demo.addTest(sampleDNS, "red0")
	r := live.snapshot()
	if r.DNS.Total != 105 || len(r.DNS.Events) != 0 || r.Total != 0 || r.IPS.Total != 0 || r.Blocklists.Total != 0 || r.Received != 105 || live.activity.current.DNS != 105 || demo.snapshot().DNS.Total != 0 {
		t.Fatal(r)
	}
	if b, _ := json.Marshal(r); strings.Contains(string(b), "example.test") || strings.Contains(string(b), "192.0.2.30") {
		t.Fatal("private detail in snapshot")
	}
	detail := &store{dnsPrivacy: dnsPrivacy{Domain: true}}
	for i := 0; i < 105; i++ {
		detail.addTest(sampleDNS, "red0")
	}
	d := detail.snapshot().DNS
	if d.Total != 105 || len(d.Events) != 100 || d.Events[0].Domain != "example.test" || d.Events[0].Client != "" {
		t.Fatal(d)
	}
	rng := rand.New(rand.NewSource(42))
	demo.controlDemo(demoCommand{Action: "speed", Value: "burst"})
	for i := 0; i < 100; i++ {
		demo.demoTick(rng, now.Add(time.Duration(i)*time.Second))
	}
	dr := demo.snapshot()
	if dr.DNS.Total == 0 || dr.Total+dr.IPS.Total+dr.Blocklists.Total+dr.DNS.Total > dr.Received {
		t.Fatal("demo counts")
	}
	for _, e := range dr.DNS.Events {
		if !strings.HasSuffix(e.Domain, ".example.test") || !strings.HasPrefix(e.Client, "192.0.2.") {
			t.Fatal(e)
		}
	}
	demo.controlDemo(demoCommand{Action: "reset"})
	if demo.snapshot().DNS.Total != 0 || live.snapshot().DNS.Total != 105 {
		t.Fatal("reset crossed sources")
	}
	q := &history{cfg: historyConfig{dnsPrivacy: dnsPrivacy{Domain: true}}, dnsQueue: make(chan dnsDetail, dnsQueueCapacity)}
	for i := 0; i < dnsQueueCapacity+2; i++ {
		q.offerDNS(dnsDetail{Time: now, Domain: "example.test", Client: "192.0.2.30"})
	}
	if q.dnsPending.Load() != dnsQueueCapacity || q.dnsDropped.Load() != 2 || (<-q.dnsQueue).Client != "" {
		t.Fatal("queue bound/privacy")
	}
}

func TestDNSActivityCoverage(t *testing.T) {
	start := activityStart()
	a, _ := newActivity(start, nil, "live")
	now := start
	a.clock = func() time.Time { return now }
	// One old minute from v4 is valid for packet metrics, not for DNS.
	a.put(activityMinute{Minute: start.Unix()/60 - 1, Valid: true, Received: 12})
	for i := 1; i <= 150; i++ {
		now = start.Add(time.Duration(i) * time.Second)
		n := uint64(0)
		if i >= 30 && i < 90 {
			n = 1
		}
		a.recordWithDNS(n, 0, n)
	}
	r := a.report(now, historyPeriods["1h"])
	if r.ObservedSeconds != 180 || r.DNSObservedSeconds != 120 || r.DNS != 60 || r.LastMinute.DNSObservedSeconds != 60 || r.LastMinute.DNS != 0 {
		t.Fatal(r)
	}
	now = now.Add(10 * time.Second)
	a.recordWithDNS(1, 0, 1)
	now = now.Add(50 * time.Second)
	a.record(0, 0)
	if r := a.report(now, historyPeriods["1h"]); r.DNSObservedSeconds != 120 || r.DNS != 60 {
		t.Fatal("gap incorrectly counted", r)
	}
}
