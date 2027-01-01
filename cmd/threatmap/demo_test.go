// SPDX-FileCopyrightText: 2026 raffe1234
// SPDX-License-Identifier: AGPL-3.0-or-later

package main

import (
	"encoding/json"
	"math/rand"
	"net/http"
	"net/http/httptest"
	"net/netip"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/raffe1234/ipfire-threatmap/web"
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
	s.addTest(testDrop, "red0")
	if s.snapshot().Received != snap.Received {
		t.Fatal("demo accepted real input")
	}
	order := slices.Clone(s.mix.order)
	weights := s.mix.weights
	if !s.controlDemo(demoCommand{Action: "pause"}) || !s.controlDemo(demoCommand{"speed", "fast"}) || !s.controlDemo(demoCommand{"speed", "burst"}) {
		t.Fatal("pause or speed rejected")
	}
	if !slices.Equal(s.mix.order, order) || s.mix.weights != weights {
		t.Fatal("pause or speed changed session mix")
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
	if s.mix.order != nil || reset.Demo.Speed != "burst" {
		t.Fatal("reset did not discard mix or preserve speed")
	}
	if s.controlDemo(demoCommand{"country", "JP"}) {
		t.Fatal("manual country selection accepted")
	}
	s.controlDemo(demoCommand{Action: "resume"})
	for i := 0; i < 100; i++ {
		s.demoTick(rng, now.Add(time.Duration(i)*time.Second))
	}
	if len(s.mix.order) != len(demoCountries) || slices.Equal(s.mix.order, order) || s.snapshot().Total == 0 {
		t.Fatal("resume did not create a new mix")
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
		{"POST", `{"action":"pause"}`, "", 403}, {"GET", "", "1", 405}, {"POST", `{"action":"speed","value":"unbounded"}`, "1", 400}, {"POST", `{"action":"country","value":"JP"}`, "1", 400}, {"POST", `{"action":"country","value":""}`, "1", 400}, {"POST", `{"action":"reset"} {}`, "1", 400}, {"POST", `{"action":"reset","extra":1}`, "1", 400}, {"POST", `{"action":"reset"}` + strings.Repeat(" ", 600), "1", 400}, {"POST", `{"action":"pause"}`, "1", 204},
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

func TestDemoCatalog(t *testing.T) {
	if len(demoCountries) != 100 {
		t.Fatal("expected 100 countries")
	}
	codes := make(map[string]bool)
	asns := make(map[uint32]bool)
	var networks []netip.Prefix
	world, flags := string(web.WorldData), string(web.CountryFlags)
	for i, c := range demoCountries {
		if len(c.code) != 2 || codes[c.code] || (i > 0 && demoCountries[i-1].name >= c.name) {
			t.Fatal("invalid catalog order or code", c.code)
		}
		codes[c.code] = true
		v4 := netip.MustParsePrefix(c.ipv4)
		if !v4.Addr().Is4() || (v4.Bits() != 28 && v4.Bits() != 30) || !(netip.MustParsePrefix("192.0.2.0/24").Contains(v4.Addr()) || netip.MustParsePrefix("198.51.100.0/24").Contains(v4.Addr()) || netip.MustParsePrefix("203.0.113.0/24").Contains(v4.Addr())) {
			t.Fatal("non-documentation IPv4 prefix", c)
		}
		if c.ipv6 != "" {
			v6 := netip.MustParsePrefix(c.ipv6)
			if v6.Bits() != 64 || !netip.MustParsePrefix("2001:db8::/32").Contains(v6.Addr()) {
				t.Fatal("non-documentation IPv6 prefix", c)
			}
		}
		_, row, ok := strings.Cut(world, `["`+c.code+`",`)
		line, _, _ := strings.Cut(row, "\n")
		if !ok || !strings.Contains(line, `,"M`) || !strings.Contains(flags, `<symbol id="`+c.code+`"`) {
			t.Fatal("missing polygon or flag", c.code)
		}
		if asns[c.asn] || c.asn < 64512 || c.asn > 65534 {
			t.Fatal("invalid private ASN", c)
		}
		asns[c.asn] = true
		for _, raw := range []string{c.ipv4, c.ipv6} {
			if raw == "" {
				continue
			}
			p := netip.MustParsePrefix(raw)
			if p != p.Masked() || p.Overlaps(netip.MustParsePrefix("192.0.2.192/27")) || p.Overlaps(netip.MustParsePrefix("192.0.2.250/31")) || p.Overlaps(netip.MustParsePrefix("2001:db8:ffff::/64")) {
				t.Fatal("invalid or local network", c)
			}
			for _, prior := range networks {
				if prior.Overlaps(p) {
					t.Fatal("overlapping networks", prior, p)
				}
			}
			networks = append(networks, p)
		}
	}
}

func TestDemoMix(t *testing.T) {
	leaders := map[int]bool{}
	for seed := int64(0); seed < 40; seed++ {
		rng := rand.New(rand.NewSource(seed))
		var mix demoMix
		mix.init(rng)
		if mix.weights[len(mix.weights)-1] != 1000000 {
			t.Fatal("invalid ticket total", seed, mix.weights[len(mix.weights)-1])
		}
		for i, weight := range mix.weights {
			if i > 0 && weight <= mix.weights[i-1] {
				t.Fatal("nonpositive country weight", i)
			}
		}
		leaders[mix.order[0]] = true
		counts := make(map[*demoCountry]int)
		for i := 0; i < 100000; i++ {
			counts[mix.pick(rng)]++
		}
		if len(counts) < 70 {
			t.Fatal("missing long tail", len(counts))
		}
		top := 0
		for i := 0; i < 5; i++ {
			top += counts[&demoCountries[mix.order[i]]]
		}
		if top < 60000 || top > 82000 {
			t.Fatal("unexpected leader share", top)
		}
		c := &demoCountries[mix.order[0]]
		ports := map[uint16]bool{}
		repeats := map[uint16]int{}
		for i := 0; i < 1000; i++ {
			port := mix.port(rng, c, "TCP")
			if port == 0 {
				t.Fatal("invalid port")
			}
			ports[port] = true
			repeats[port]++
		}
		if len(ports) < 25 || repeats[mix.ports[0]] < 400 {
			t.Fatal("port diversity or recurrence", len(ports), repeats[mix.ports[0]])
		}
	}
	if len(leaders) < 25 {
		t.Fatal("leaders not shuffled", len(leaders))
	}
}

func TestDemoSessionShuffle(t *testing.T) {
	rng := rand.New(rand.NewSource(12083))
	var first demoMix
	first.init(rng)
	for i := 0; i < 100; i++ {
		var mix demoMix
		mix.init(rng)
		seen := map[int]bool{}
		for _, index := range mix.order {
			if index < 0 || index >= len(demoCountries) || seen[index] {
				t.Fatal("invalid permutation")
			}
			seen[index] = true
		}
	}
}

func TestDemoSyntheticCountries(t *testing.T) {
	s := newDemoStore()
	rng := rand.New(rand.NewSource(42))
	s.controlDemo(demoCommand{"speed", "burst"})
	codes := make(map[string]demoCountry, len(demoCountries))
	for _, c := range demoCountries {
		codes[c.code] = c
	}
	firewall, blocklists, ips := make(map[string]bool), make(map[string]bool), make(map[string]bool)
	check := func(peer string, loc *locationInfo, block bool, seen map[string]bool) {
		t.Helper()
		a := netip.MustParseAddr(peer)
		if block && !a.Is4() {
			t.Fatal("non-IPv4 blocklist peer", peer)
		}
		if loc == nil {
			return // Unknown locations remain a deliberate part of the demo.
		}
		c, ok := codes[loc.Country]
		if !ok {
			t.Fatal("unknown synthetic country code", loc.Country)
		}
		network := c.ipv4
		if !block && c.ipv6 != "" {
			network = c.ipv6
		}
		if loc.CountryName != c.name || loc.ASN != c.asn || loc.Org != "Demo Network "+c.code || loc.Network != network || !netip.MustParsePrefix(network).Contains(a) {
			t.Fatal("wrong synthetic peer", c, peer, loc)
		}
		seen[c.code] = true
	}
	// Use the real generator without a forced country or modified weights.
	// Inspect the bounded rings frequently enough to cover every country/family.
	for i := 0; i < 20000; i++ {
		s.demoTick(rng, time.Unix(int64(i), 0))
		if i%25 != 24 {
			continue
		}
		snap := s.snapshot()
		for _, e := range snap.Events {
			check(e.Source, e.Location, false, firewall)
		}
		for _, b := range snap.Blocklists.Events {
			if (b.List == "BOGON") != (b.Location == nil) {
				t.Fatal("wrong blocklist location", b)
			}
			check(b.Peer, b.Location, true, blocklists)
		}
		for _, a := range snap.IPS.Events {
			if a.Peer != "" {
				check(a.Peer, a.Location, false, ips)
			}
		}
	}
	if len(firewall) != len(codes) || len(blocklists) != len(codes) || len(ips) != len(codes) {
		t.Fatal("incomplete country coverage", len(firewall), len(blocklists), len(ips))
	}
}

func TestDemoPauseReferenceIsStableAndClearedOnResume(t *testing.T) {
	s := &store{demo: &demoState{Speed: "normal"}}
	if !s.controlDemo(demoCommand{Action: "pause"}) {
		t.Fatal("pause failed")
	}
	first := s.snapshot()
	pausedAt, err := time.Parse(time.RFC3339Nano, first.Demo.PausedAt)
	if err != nil || pausedAt.After(first.AsOf) {
		t.Fatalf("bad pause reference: %+v", first.Demo)
	}
	s.controlDemo(demoCommand{Action: "pause"})
	if got := s.snapshot(); got.Demo.PausedAt != first.Demo.PausedAt {
		t.Fatal("repeated pause moved the reference")
	}
	s.controlDemo(demoCommand{Action: "resume"})
	if got := s.snapshot(); got.Demo.Paused || got.Demo.PausedAt != "" {
		t.Fatal("resume did not clear reference")
	}
}
