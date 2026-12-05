// SPDX-FileCopyrightText: 2026 raffe1234
// SPDX-License-Identifier: AGPL-3.0-or-later

package main

import (
	"encoding/json"
	"math/rand"
	"net/http"
	"net/http/httptest"
	"net/netip"
	"strings"
	"testing"
	"time"
)

func TestDemoConfig(t *testing.T) {
	for _, tc := range []struct {
		value          string
		enabled, valid bool
	}{{"", false, true}, {"false", false, true}, {"true", true, true}, {"typo", false, false}} {
		got, err := demoConfig(tc.value)
		if got != tc.enabled || (err == nil) != tc.valid {
			t.Fatalf("config %q: %v %v", tc.value, got, err)
		}
	}
}
func TestDemoDataAndControls(t *testing.T) {
	s := newDemoStore()
	rng := rand.New(rand.NewSource(42))
	now := time.Unix(100, 0)
	if !s.controlDemo(demoCommand{"speed", "burst"}) {
		t.Fatal("burst rejected")
	}
	for i := 0; i < 100; i++ {
		s.demoTick(rng, now.Add(time.Duration(i)*time.Second))
	}
	snap := s.snapshot()
	if snap.Demo == nil || snap.Received != 500 || snap.Total >= snap.Received || len(snap.Events) != capacity || snap.GeoIP.Enabled || snap.GeoIP.Verified {
		t.Fatal("bad demo snapshot", snap.Received, snap.Total, len(snap.Events))
	}
	blocks := []netip.Prefix{netip.MustParsePrefix("192.0.2.0/24"), netip.MustParsePrefix("198.51.100.0/24"), netip.MustParsePrefix("203.0.113.0/24"), netip.MustParsePrefix("2001:db8::/32")}
	for _, e := range snap.Events {
		addr := netip.MustParseAddr(e.Source)
		allowed := false
		for _, b := range blocks {
			allowed = allowed || b.Contains(addr)
		}
		if !allowed {
			t.Fatal("non-documentation address", e.Source)
		}
		if e.Location != nil && (e.Location.ASN < 64512 || e.Location.ASN > 65534 || !netip.MustParsePrefix(e.Location.Network).Contains(addr) || !strings.HasPrefix(e.Location.Org, "Demo Network ")) {
			t.Fatal("bad synthetic metadata", e.Location)
		}
	}
	s.add(testDrop, "red0")
	if s.snapshot().Received != snap.Received {
		t.Fatal("demo accepted real input")
	}
	if !s.controlDemo(demoCommand{Action: "pause"}) {
		t.Fatal("pause rejected")
	}
	s.demoTick(rng, now.Add(time.Hour))
	if s.snapshot().Received != snap.Received {
		t.Fatal("pause failed")
	}
	paused, changed := s.snapshotSince(snap, false)
	if !changed || !paused.Demo.Paused || snap.Demo.Paused {
		t.Fatal("state-only update or immutable snapshot failed")
	}
	s.controlDemo(demoCommand{Action: "reset"})
	reset := s.snapshot()
	if reset.Total != 0 || reset.Received != 0 || len(reset.Events) != 0 || reset.Demo.Generation != 1 || !reset.Demo.Paused {
		t.Fatal("reset failed")
	}
	s.controlDemo(demoCommand{"country", "JP"})
	s.controlDemo(demoCommand{Action: "resume"})
	for i := 0; i < 10; i++ {
		s.demoTick(rng, now.Add(time.Duration(i)*time.Second))
	}
	for _, e := range s.snapshot().Events {
		if e.Location == nil || e.Location.Country != "JP" {
			t.Fatal("country selection failed")
		}
	}
}
func TestDemoRate(t *testing.T) {
	for _, speed := range []string{"slow", "normal", "fast", "burst"} {
		s := newDemoStore()
		s.controlDemo(demoCommand{"speed", speed})
		rng := rand.New(rand.NewSource(1))
		now := time.Unix(100, 0)
		period, n := demoRate(speed)
		s.demoTick(rng, now)
		s.demoTick(rng, now.Add(period-time.Nanosecond))
		if s.snapshot().Received != uint64(n) {
			t.Fatal("rate exceeded", speed)
		}
		s.demoTick(rng, now.Add(period))
		if s.snapshot().Received != uint64(2*n) {
			t.Fatal("rate too low", speed)
		}
	}
}
func TestDemoControlHTTP(t *testing.T) {
	s := newDemoStore()
	mux := http.NewServeMux()
	mux.Handle("POST /api/demo/control", s.demoHandler())
	for _, tc := range []struct {
		method, body, header string
		code                 int
	}{
		{"POST", `{"action":"pause"}`, "", 403}, {"GET", "", "1", 405}, {"POST", `{"action":"speed","value":"unbounded"}`, "1", 400}, {"POST", `{"action":"country","value":"XX"}`, "1", 400}, {"POST", `{"action":"reset"} {}`, "1", 400}, {"POST", `{"action":"reset","extra":1}`, "1", 400}, {"POST", `{"action":"reset"}` + strings.Repeat(" ", 600), "1", 400}, {"POST", `{"action":"pause"}`, "1", 204},
	} {
		r := httptest.NewRequest(tc.method, "/api/demo/control", strings.NewReader(tc.body))
		r.Header.Set("X-ThreatMap-Demo", tc.header)
		w := httptest.NewRecorder()
		mux.ServeHTTP(w, r)
		if w.Code != tc.code {
			t.Fatalf("%s %q: got %d want %d", tc.method, tc.body, w.Code, tc.code)
		}
	}
	if !s.snapshot().Demo.Paused || s.snapshot().Demo.Generation != 0 {
		t.Fatal("invalid request changed state")
	}
	live := &store{}
	if live.controlDemo(demoCommand{Action: "reset"}) {
		t.Fatal("live control accepted")
	}
	data, _ := json.Marshal(live.snapshot())
	if strings.Contains(string(data), `"demo"`) {
		t.Fatal("live JSON changed")
	}
}
