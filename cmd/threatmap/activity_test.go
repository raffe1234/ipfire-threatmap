// SPDX-FileCopyrightText: 2026 raffe1234
// SPDX-License-Identifier: AGPL-3.0-or-later

package main

import (
	"encoding/json"
	"math/rand"
	"net/http/httptest"
	"reflect"
	"testing"
	"time"
)

func activityStart() time.Time { return time.Date(2026, 12, 7, 10, 0, 30, 0, time.UTC) }
func tickActivity(a *activityTracker, from, to time.Time, received, matched uint64) {
	for now := from; !now.After(to); now = now.Add(time.Second) {
		a.count(now, received, matched)
	}
}
func TestActivityCoverageCountsAndGaps(t *testing.T) {
	start := activityStart()
	a, err := newActivity(start, nil, "live")
	if err != nil {
		t.Fatal(err)
	}
	p := historyPeriods["1h"]
	tickActivity(a, start.Add(time.Second), start.Add(89*time.Second), 2, 1)
	if r := a.report(start.Add(89*time.Second), p); r.ObservedSeconds != 0 || r.Received != 0 {
		t.Fatal("partial minute counted", r)
	}
	// The first complete minute (10:01) contains sixty seconds' counts.
	a.count(start.Add(90*time.Second), 0, 0)
	r := a.report(start.Add(90*time.Second), p)
	if r.ObservedSeconds != 60 || r.Received != 120 || r.Matched != 60 || r.LastMinute.Received != 120 || r.Persistent {
		t.Fatal(r)
	}
	// An observed zero minute is different from the unobserved startup minute.
	tickActivity(a, start.Add(91*time.Second), start.Add(150*time.Second), 0, 0)
	r = a.report(start.Add(150*time.Second), p)
	if r.ObservedSeconds != 120 || r.LastMinute.ObservedSeconds != 60 || r.LastMinute.Received != 0 {
		t.Fatal(r)
	}
	// Lost heartbeats invalidate the interrupted minute, including a gap inside it.
	tickActivity(a, start.Add(151*time.Second), start.Add(160*time.Second), 1, 1)
	tickActivity(a, start.Add(170*time.Second), start.Add(210*time.Second), 1, 1)
	r = a.report(start.Add(210*time.Second), p)
	if r.ObservedSeconds != 120 || r.LastMinute.ObservedSeconds != 0 || r.Received != 120 {
		t.Fatal(r)
	}
	// Clock jumps backwards never replace a previously completed minute.
	a.count(start.Add(60*time.Second), 1000, 1000)
	tickActivity(a, start.Add(61*time.Second), start.Add(211*time.Second), 2, 2)
	if r := a.report(start.Add(211*time.Second), p); r.Received != 120 || r.ObservedSeconds != 120 {
		t.Fatal(r)
	}
	// Clock leaps forward: no invented zeroes, recover after a full minute.
	next := start.Add(3 * time.Hour).Truncate(time.Minute)
	a.count(next, 100, 100)
	tickActivity(a, next.Add(time.Second), next.Add(2*time.Minute), 1, 0)
	r = a.report(next.Add(2*time.Minute), p)
	if r.ObservedSeconds != 60 || r.Received != 60 || r.Matched != 0 {
		t.Fatal(r)
	}
}
func TestActivityBoundedRetentionAndBuckets(t *testing.T) {
	a, _ := newActivity(activityStart(), nil, "demo")
	end := activityStart().Unix() / 60
	for m := end - int64(activityMinutes) - 100; m < end; m++ {
		a.put(activityMinute{Minute: m, Received: 2, Matched: 1, Valid: true})
	}
	for _, name := range []string{"1h", "24h", "7d"} {
		p := historyPeriods[name]
		r := a.report(time.Unix(end*60, 0), p)
		minutes := int(p.duration / time.Minute)
		if len(a.ring) != activityMinutes || r.ObservedSeconds != minutes*60 || r.Received != uint64(minutes*2) || r.Matched != uint64(minutes) || len(r.Buckets) != int(p.duration/p.step) {
			t.Fatal(name, r)
		}
	}
	// Time expiry works even with no incoming data.
	r := a.report(time.Unix((end+int64(activityMinutes))*60, 0), historyPeriods["7d"])
	if r.ObservedSeconds != 0 || r.Received != 0 {
		t.Fatal(r)
	}
}
func TestActivityIngestionAndDemoReset(t *testing.T) {
	now := time.Now()
	live := &store{}
	demo := newDemoStore()
	live.activity, _ = newActivity(now, nil, "live")
	demo.activity, _ = newActivity(now, nil, "demo")
	// Artificially start inside a fully observed minute without waiting a minute.
	live.activity.current.Valid = true
	demo.activity.current.Valid = true
	live.activity.clock = func() time.Time { return now }
	demo.activity.clock = func() time.Time { return now }
	live.addTest(testDrop, "red0")
	live.addTest("unmatched syslog", "red0")
	demo.demoTick(rand.New(rand.NewSource(42)), now)
	if live.activity.current.Received != 2 || live.activity.current.Matched != 1 {
		t.Fatal(live.activity.current)
	}
	before := demo.activity.current
	if before.Received == 0 || before.Received != demo.received || before.Matched != demo.total {
		t.Fatal(before, demo.snapshot())
	}
	demo.controlDemo(demoCommand{Action: "reset"})
	if demo.received != 0 || demo.total != 0 || !reflect.DeepEqual(demo.activity.current, before) || live.received != 2 {
		t.Fatal("reset changed activity")
	}
	demo.controlDemo(demoCommand{Action: "pause"})
	demo.demoTick(rand.New(rand.NewSource(3)), now.Add(time.Second))
	if !reflect.DeepEqual(demo.activity.current, before) {
		t.Fatal("paused demo generated activity")
	}
}
func TestActivityAPIValidationAndSeparation(t *testing.T) {
	now := time.Now()
	live := &store{}
	demo := newDemoStore()
	live.activity, _ = newActivity(now, nil, "live")
	demo.activity, _ = newActivity(now, nil, "demo")
	m := now.Unix()/60 - 1
	live.activity.put(activityMinute{Minute: m, Received: 8, Matched: 3, Valid: true})
	for _, v := range []struct {
		s      *store
		period string
		code   int
		count  uint64
		mode   string
	}{{live, "1h", 200, 8, "live"}, {demo, "1h", 200, 0, "demo"}, {live, "30d", 400, 0, ""}, {live, "", 400, 0, ""}, {nil, "1h", 503, 0, ""}} {
		w := httptest.NewRecorder()
		activityHandler(v.s)(w, httptest.NewRequest("GET", "/api/activity?period="+v.period, nil))
		if w.Code != v.code {
			t.Fatal(w.Code, v.code)
		}
		if w.Code == 200 {
			var r activityReport
			if err := json.Unmarshal(w.Body.Bytes(), &r); err != nil || r.Received != v.count || r.Mode != v.mode {
				t.Fatal(r, err)
			}
		}
	}
}

func TestActivityQueueBoundAndCacheInvalidation(t *testing.T) {
	start := activityStart()
	a, _ := newActivity(start, nil, "live")
	a.pending = make(chan activityMinute, 8) // stalled writer; ingestion must not wait
	// Cache the as-yet-unobserved first complete minute just before advancing.
	end := start.Add(90 * time.Second)
	tickActivity(a, start.Add(time.Second), end.Add(-time.Second), 1, 0)
	if r := a.report(end, historyPeriods["1h"]); r.ObservedSeconds != 0 {
		t.Fatal(r)
	}
	a.count(end, 1, 0)
	if r := a.report(end, historyPeriods["1h"]); r.ObservedSeconds != 60 || r.Received != 60 {
		t.Fatal("cache not invalidated", r)
	}
	tickActivity(a, end.Add(time.Second), end.Add(10*time.Minute), 1, 0)
	r := a.report(end.Add(10*time.Minute), historyPeriods["1h"])
	if r.Pending != 8 || r.Lost != 3 || !r.WriteError || r.ObservedSeconds != 660 || r.Received != 660 {
		t.Fatal(r)
	}
}

func TestProtectionActivityCountsAndCoverage(t *testing.T) {
	start := activityStart()
	a, _ := newActivity(start, nil, "live")
	live := &store{activity: a}
	// Older minutes can contain DNS observations but no protection coverage.
	a.put(activityMinute{Minute: start.Unix()/60 - 1, Valid: true, Received: 8, DNSObserved: true, DNS: 3})
	for sec := 1; sec <= 90; sec++ {
		now := start.Add(time.Duration(sec) * time.Second)
		a.clock = func() time.Time { return now }
		if sec == 31 {
			live.addTest(sampleIPS, "red0")
			live.addTest(sampleBlocklist, "red0")
			live.addTest(sampleDNS, "red0")
			live.addTest(testDrop, "red0")
		} else {
			a.record(0, 0)
		}
	}
	end := start.Add(90 * time.Second)
	r := a.report(end, historyPeriods["1h"])
	if r.ProtectionObservedSeconds != 60 || r.IPS != 1 || r.Blocklists != 1 || r.DNS != 4 || r.DNSObservedSeconds != 120 || r.ObservedSeconds != 120 || r.Matched != 1 || r.Received != 12 || len(r.DNSRecent) != 2 || r.DNSRecent[0].DNS != 1 || r.DNSRecent[1].DNS != 3 {
		t.Fatal(r)
	}
	tickActivity(a, end.Add(time.Second), end.Add(time.Minute), 0, 0)
	r = a.report(end.Add(time.Minute), historyPeriods["1h"])
	if r.ProtectionObservedSeconds != 120 || r.LastMinute.ProtectionObservedSeconds != 60 || r.LastMinute.IPS != 0 || r.LastMinute.Blocklists != 0 || len(r.DNSRecent) != 3 || r.DNSRecent[0].DNS != 0 {
		t.Fatal(r)
	}
	// The demo engine counts the actual generated alert/drop families, not the
	// session total or a fixed distribution.
	demo := newDemoStore()
	demo.activity, _ = newActivity(end, nil, "demo")
	demo.activity.current.Valid = true
	demo.activity.clock = func() time.Time { return end }
	demo.controlDemo(demoCommand{Action: "speed", Value: "burst"})
	rng := rand.New(rand.NewSource(42))
	for i := 0; i < 20; i++ {
		now := end.Add(time.Duration(i) * time.Second)
		demo.activity.clock = func() time.Time { return now }
		demo.demoTick(rng, now)
	}
	if demo.activity.current.IPS != demo.ips.total || demo.activity.current.Blocklists != demo.blocklists.total || demo.activity.current.IPS == 0 || demo.activity.current.Blocklists == 0 {
		t.Fatal(demo.activity.current, demo.snapshot())
	}
	if live.ips.total != 1 || live.blocklists.total != 1 {
		t.Fatal("source mixing")
	}
}

func TestActivityWatchFixedWindowAndSelectedFirewall(t *testing.T) {
	start := time.Date(2026, 12, 22, 14, 20, 0, 0, time.UTC)
	a, _ := newActivity(start, nil, "live", firewallConfig{id: 1}, firewallConfig{id: 2})
	for m := start.Unix()/60 - 60; m < start.Unix()/60; m++ {
		a.put(activityMinute{Minute: m, Valid: true, Received: 3, Matched: 3, ProtectionObserved: true, DNSObserved: true,
			Firewalls: []firewallMinute{{ID: 1, Received: 1, Matched: 1, IPS: 2}, {ID: 2, Received: 2, Matched: 2, DNS: 4}}})
	}
	p := historyPeriods["24h"]
	p.firewallID = 1
	now := start.Add(2*time.Minute + 17*time.Second)
	r := a.reportWithWatch(now, p)
	if !r.To.Equal(now.Truncate(time.Minute)) || r.Period != "24h" || r.Watch == nil || !r.Watch.To.Equal(start) || !r.Watch.AsOf.Equal(now) || len(r.Watch.Buckets) != 12 {
		t.Fatalf("rolling KPI or aligned watch incorrect: %+v", r.Watch)
	}
	for i, b := range r.Watch.Buckets {
		if !b.Start.Equal(start.Add(time.Duration(i-12)*5*time.Minute)) || b.Matched != 5 || b.IPS != 10 || b.DNS != 0 || b.ObservedSeconds != 300 {
			t.Fatalf("watch slot 1 bucket %d: %+v", i, b)
		}
	}
	p.firewallID = 2
	r = a.reportWithWatch(now, p)
	if b := r.Watch.Buckets[11]; b.Matched != 10 || b.IPS != 0 || b.DNS != 20 {
		t.Fatalf("watch mixed firewalls: %+v", b)
	}
	demo, _ := newActivity(start, nil, "demo")
	w := demo.reportWithWatch(now, historyPeriods["1h"]).Watch
	if w.Buckets[11].ObservedSeconds != 0 || w.Buckets[11].Matched != 0 {
		t.Fatal("demo inherited live observations")
	}
	if a.report(now, p).Watch != nil {
		t.Fatal("opt-in watch leaked into normal activity report")
	}
}

func TestActivityWatchWaitsForFinalMinute(t *testing.T) {
	start := time.Date(2026, 12, 22, 14, 20, 0, 0, time.UTC)
	a, _ := newActivity(start, nil, "live")
	tickActivity(a, start.Add(time.Second), start.Add(5*time.Minute-time.Second), 1, 1)
	boundary := start.Add(5 * time.Minute)
	p := historyPeriods["1h"]
	if r := a.reportWithWatch(boundary, p); !r.Watch.To.Equal(start) {
		t.Fatal("advanced before sampler completed the minute")
	}
	a.count(boundary, 0, 0)
	r := a.reportWithWatch(boundary, p)
	b := r.Watch.Buckets[11]
	if !r.Watch.To.Equal(boundary) || b.ObservedSeconds != 240 || b.Matched != 240 {
		t.Fatalf("expected four full minutes in first post-start bucket: %+v", b)
	}
	w := httptest.NewRecorder()
	activityHandler(&store{activity: a})(w, httptest.NewRequest("GET", "/api/activity?period=1h&watch=1", nil))
	var response activityReport
	if err := json.Unmarshal(w.Body.Bytes(), &response); err != nil || w.Code != 200 || response.Watch == nil {
		t.Fatal(w.Code, err)
	}
}

func TestActivityMinuteDetailPreservesSourceAndCoverage(t *testing.T) {
	now := time.Now()
	s := newDemoStore()
	s.activity, _ = newActivity(now, nil, "demo")
	m := now.Unix()/60 - 1
	s.activity.put(activityMinute{Minute: m, Received: 8, Matched: 3, IPS: 2, Blocklists: 1, DNS: 4, Valid: true, ProtectionObserved: true, DNSObserved: true})
	// One observed zero, followed by a missing minute and a nonzero minute.
	s.activity.put(activityMinute{Minute: m - 2, Valid: true, ProtectionObserved: true, DNSObserved: true})
	read := func(query string) activityReport {
		t.Helper()
		w := httptest.NewRecorder()
		activityHandler(s)(w, httptest.NewRequest("GET", "/api/demo/activity?"+query, nil))
		var r activityReport
		if err := json.Unmarshal(w.Body.Bytes(), &r); err != nil || w.Code != 200 {
			t.Fatal(w.Code, err)
		}
		return r
	}
	coarse := read("period=1h")
	fine := read("period=1h&resolution=minute")
	if len(coarse.Buckets) != 12 || len(fine.Buckets) != 60 || fine.Mode != "demo" || fine.Period != coarse.Period || fine.ObservedSeconds != coarse.ObservedSeconds || fine.Received != coarse.Received || fine.Matched != coarse.Matched || fine.DNS != coarse.DNS || fine.IPS != coarse.IPS || fine.Blocklists != coarse.Blocklists {
		t.Fatal("resolution altered data or source", coarse, fine)
	}
	var observed, zero, missing int
	for _, b := range fine.Buckets {
		switch {
		case b.ObservedSeconds == 0:
			missing++
		case b.Matched == 0:
			zero++
		case b.Matched == 3 && b.ObservedSeconds == 60:
			observed++
		}
	}
	if observed != 1 || zero != 1 || missing != 58 {
		t.Fatal("wrong minute coverage", observed, zero, missing)
	}
	if len(read("period=24h&resolution=minute").Buckets) != 24 {
		t.Fatal("minute resolution must remain bounded to one hour")
	}
}
