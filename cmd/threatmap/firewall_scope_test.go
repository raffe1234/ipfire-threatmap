// SPDX-FileCopyrightText: 2026 raffe1234
// SPDX-License-Identifier: AGPL-3.0-or-later

package main

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"
)

func TestFirewallScopedSessionAndRoutes(t *testing.T) {
	fw := []firewallConfig{{id: 1, wan: "red0"}, {id: 3, wan: "red0"}}
	live := &store{firewalls: fw, session: "test", dnsPrivacy: dnsPrivacy{true, true}}
	live.initFirewallViews()
	live.activity, _ = newActivity(time.Now(), nil, "live", fw...)
	demo := newDemoStore()
	live.add(testDrop, fw[1])
	live.add(sampleDNS, fw[1])
	live.add(sampleIPS, fw[1])
	live.add(sampleBlocklist, fw[1])
	for i := 0; i < capacity+1; i++ {
		live.add(testDrop, fw[0])
	}
	live.add("unmatched syslog", fw[0])
	hub := newStreamHub(live, time.Second)
	mux := http.NewServeMux()
	applicationRoutes(mux, live, demo, hub, newStreamHub(demo, time.Second), unprotectedAdmin(t), nil)
	request := func(path string, code int) *httptest.ResponseRecorder {
		t.Helper()
		w := httptest.NewRecorder()
		mux.ServeHTTP(w, httptest.NewRequest("GET", path, nil))
		if w.Code != code {
			t.Fatalf("%s: %d != %d: %s", path, w.Code, code, w.Body.String())
		}
		return w
	}
	for _, v := range []struct {
		path            string
		id              int
		received, total uint64
	}{
		{"/api/live/events", 0, capacity + 6, capacity + 2},
		{"/api/live/0/events", 0, capacity + 6, capacity + 2},
		{"/api/live/1/events", 1, capacity + 2, capacity + 1},
		{"/api/live/3/events", 3, 4, 1},
		{"/api/demo/events", 0, 0, 0},
	} {
		w := request(v.path, 200)
		var snap snapshot
		if err := json.Unmarshal(w.Body.Bytes(), &snap); err != nil {
			t.Fatal(err)
		}
		if snap.FirewallID != v.id || snap.Received != v.received || snap.Total != v.total {
			t.Fatal(v.path, snap)
		}
		if v.id != 0 {
			for _, e := range snap.Events {
				if e.FirewallID != v.id {
					t.Fatal("mixed event", e)
				}
			}
		}
		if v.id == 3 && (snap.DNS.Total != 1 || snap.IPS.Total != 1 || snap.Blocklists.Total != 1 || len(snap.Events) != 1) {
			t.Fatal("quiet source evicted", snap)
		}
		if v.id == 1 && (snap.DNS.Total != 0 || snap.IPS.Total != 0 || snap.Blocklists.Total != 0) {
			t.Fatal("mixed record families", snap)
		}
	}
	for _, path := range []string{"/api/live/2/events", "/api/live/03/events", "/api/live/11/history?period=1h", "/api/demo/1/events", "/api/live/3/activity?period=30d"} {
		code := 404
		if strings.Contains(path, "30d") {
			code = 400
		}
		request(path, code)
	}
	var a activityReport
	if err := json.Unmarshal(request("/api/live/3/activity?period=1h", 200).Body.Bytes(), &a); err != nil || a.FirewallID != 3 || !a.SharedStorage {
		t.Fatal(a, err)
	}
	for _, name := range []string{"history", "statistics"} {
		var result map[string]any
		if err := json.Unmarshal(request("/api/live/3/"+name+"?period=1h", 200).Body.Bytes(), &result); err != nil || result["firewall_id"] != float64(3) || result["enabled"] != false {
			t.Fatal(result, err)
		}
	}
	selected := hub.individual[2]
	ch, ok := selected.subscribe()
	if !ok {
		t.Fatal("subscribe")
	}
	defer selected.unsubscribe(ch)
	frame := string(<-ch)
	if !strings.Contains(frame, `"firewall_id":3`) {
		t.Fatal(frame)
	}
	live.add(testDrop, fw[0])
	selected.publishActive()
	if len(ch) != 0 {
		t.Fatal("unrelated source sent a frame")
	}
	live.add(testDrop, fw[1])
	selected.publishActive()
	select {
	case frame := <-ch:
		if !strings.Contains(string(frame), `"total":2`) {
			t.Fatal(string(frame))
		}
	default:
		t.Fatal("missing selected stream update")
	}
}

func TestFirewallScopedActivityCoverage(t *testing.T) {
	start := activityStart()
	a, _ := newActivity(start, nil, "live", firewallConfig{id: 1}, firewallConfig{id: 3})
	a.put(activityMinute{Minute: start.Unix()/60 - 1, Valid: true, Received: 99, Matched: 50})
	for i := 1; i <= 90; i++ {
		now := start.Add(time.Duration(i) * time.Second)
		a.clock = func() time.Time { return now }
		a.recordFirewallProtection(1, 2, 1, 1, 0, 0)
		a.recordFirewallProtection(3, 3, 1, 0, 1, 1)
		a.recordFirewallProtection(0, 1, 1, 0, 0, 0)
	}
	end := start.Add(90 * time.Second)
	p := historyPeriods["1h"]
	all := a.report(end, p)
	p.firewallID = 1
	one := a.report(end, p)
	p.firewallID = 3
	three := a.report(end, p)
	if all.Received != 459 || all.Matched != 230 || all.ObservedSeconds != 120 ||
		one.Received != 120 || one.Matched != 60 || one.DNS != 60 || one.IPS != 0 || one.ObservedSeconds != 60 ||
		three.Received != 180 || three.Matched != 60 || three.DNS != 0 || three.IPS != 60 || three.Blocklists != 60 || three.ObservedSeconds != 60 {
		t.Fatal(all, one, three)
	}
	tickActivity(a, end.Add(time.Second), end.Add(time.Minute), 0, 0)
	zero := a.report(end.Add(time.Minute), p)
	if zero.LastMinute.ObservedSeconds != 60 || zero.LastMinute.Received != 3 {
		t.Fatal(zero)
	}
	tickActivity(a, end.Add(time.Minute+time.Second), end.Add(2*time.Minute), 0, 0)
	if zero := a.report(end.Add(2*time.Minute), p); zero.LastMinute.ObservedSeconds != 60 || zero.LastMinute.Received != 0 {
		t.Fatal(zero)
	}
	a.count(end.Add(4*time.Minute), 0, 0)
	if gap := a.report(end.Add(4*time.Minute), p); gap.LastMinute.ObservedSeconds != 0 {
		t.Fatal(gap)
	}
}
