// SPDX-FileCopyrightText: 2026 raffe1234
// SPDX-License-Identifier: AGPL-3.0-or-later

package main

import (
	"encoding/json"
	"strings"
	"testing"
	"time"
)

type fakeGeo struct{ calls int }

func (g *fakeGeo) Lookup(ip string) *locationInfo {
	g.calls++
	if ip == "192.0.2.1" {
		return &locationInfo{Country: "SE", ASN: 64496, Org: "Example", Network: "192.0.2.0/24"}
	}
	return nil
}
func (g *fakeGeo) Status() geoStatus { return locationStatus(time.Unix(1, 0)) }
func (g *fakeGeo) Close()            {}

func TestGeoEnrichment(t *testing.T) {
	g := &fakeGeo{}
	s := &store{geo: g}
	s.addTest("unrelated", "red0")
	s.addTest("<4>kernel: DROP_INPUT IN=red0 SRC=192.0.2.1 PROTO=TCP DPT=443", "red0")
	s.addTest("<4>kernel: DROP_HOSTILE IN=red0 SRC=192.0.2.2 PROTO=UDP DPT=53", "red0")
	got := s.snapshot()
	if g.calls != 2 || got.Received != 3 || got.Total != 2 || got.Events[0].Location != nil || got.Events[1].Location == nil || got.Events[1].Location.ASN != 64496 || !got.GeoIP.Verified {
		t.Fatalf("unexpected snapshot: %+v", got)
	}
	b, err := json.Marshal(got)
	if err != nil || !strings.Contains(string(b), `"country":"SE"`) || !strings.Contains(string(b), `"organization":"Example"`) {
		t.Fatalf("unexpected JSON: %s (%v)", b, err)
	}
}

func TestGeoDisabled(t *testing.T) {
	s := &store{}
	s.addTest("<4>kernel: DROP_INPUT IN=red0 SRC=192.0.2.1 PROTO=TCP DPT=443", "red0")
	got := s.snapshot()
	if got.GeoIP.Enabled || got.Events[0].Location != nil {
		t.Fatalf("unexpected GeoIP status: %+v", got)
	}
}
