// SPDX-FileCopyrightText: 2026 raffe1234
// SPDX-License-Identifier: AGPL-3.0-or-later

//go:build cgo

package main

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"
)

func TestPeriodStatistics(t *testing.T) {
	c := testHistCfg(t)
	d := testDB(t, c)
	defer d.close()
	now := time.Now().UTC().Truncate(time.Second)
	a := histEvent(now)
	a.Location.Org = "New name"
	a.Location.Network = "192.0.2.0/24"
	b := histEvent(now.Add(-time.Minute))
	b.Location.Org = "Old name"
	b.Protocol = "UDP"
	u := histEvent(now.Add(-2 * time.Minute))
	u.Location = &locationInfo{Country: "XX"}
	u.Source = "192.0.2.2"
	u.Protocol = "ICMP"
	past := histEvent(now.Add(-2 * time.Hour))
	past.Source = "192.0.2.3"
	future := histEvent(now.Add(time.Second))
	edge := histEvent(now.Add(time.Second - time.Hour))
	edge.Location = nil
	mustWrite(t, d, []event{past, u, b, a, future, edge}, now)
	r, err := d.statistics(context.Background(), now, historyPeriods["1h"])
	if err != nil || r.Total != 4 || r.Analyzed != 4 || r.DistinctIPs != 2 || r.DistinctCountries != 1 || r.UnknownCountries != 2 || !r.OldestAnalyzed.Equal(edge.Time) {
		t.Fatalf("%+v %v", r, err)
	}
	if g := r.Groups["asn"]; len(g) != 2 || g[0].Key != "" || g[1].Label != "AS64512 · New name" || g[1].Count != 2 {
		t.Fatal(g)
	}
	if g := r.Groups["port"]; len(g) != 2 || g[0].Key != "443" || g[0].Count != 3 || g[1].Key != "" {
		t.Fatal(g)
	}
	if g := r.Groups["organization"]; len(g) != 3 || g[0].Count != 2 {
		t.Fatal(g)
	}
	if r, err = d.statistics(context.Background(), now, historyPeriods["24h"]); err != nil || r.Total != 5 || r.DistinctIPs != 3 {
		t.Fatal(r, err)
	}
	ctx, cancel := context.WithCancel(context.Background())
	cancel()
	if _, err = d.statistics(ctx, now, historyPeriods["1h"]); err == nil {
		t.Fatal("ignored cancellation")
	}
}

func TestPeriodStatisticsCapAndEmpty(t *testing.T) {
	c := testHistCfg(t)
	d := testDB(t, c)
	defer d.close()
	now := time.Now().UTC().Truncate(time.Second)
	r, err := d.statistics(context.Background(), now, historyPeriods["1h"])
	if err != nil || r.Total != 0 || r.Analyzed != 0 || r.OldestAnalyzed != nil || len(r.Groups) != len(periodFields) {
		t.Fatal(r, err)
	}
	for _, g := range r.Groups {
		if g == nil || len(g) != 0 {
			t.Fatal(g)
		}
	}
	for i := 0; i < periodStatsLimit+1; {
		var batch []event
		for len(batch) < historyBatch && i < periodStatsLimit+1 {
			e := histEvent(now)
			e.Source = fmt.Sprintf("source-%05d", i)
			batch = append(batch, e)
			i++
		}
		mustWrite(t, d, batch, now)
	}
	r, err = d.statistics(context.Background(), now, historyPeriods["1h"])
	if err != nil || r.Total != periodStatsLimit+1 || r.Analyzed != periodStatsLimit || r.DistinctIPs != periodStatsLimit {
		t.Fatal(r, err)
	}
	g := r.Groups["source"]
	if len(g) != 5 || g[0].Key != "source-00001" || g[4].Key != "source-00005" {
		t.Fatal(g)
	}
}

func TestPeriodStatisticsRoutes(t *testing.T) {
	now := time.Now().UTC()
	liveCfg := testHistCfg(t)
	demoCfg := testHistCfg(t)
	demoCfg.demo = true
	liveDB := testDB(t, liveCfg)
	defer liveDB.close()
	demoDB := testDB(t, demoCfg)
	defer demoDB.close()
	e := histEvent(now)
	mustWrite(t, liveDB, []event{e}, now)
	e.Source = "192.0.2.99"
	mustWrite(t, demoDB, []event{e, e}, now)
	live := &store{history: &history{cfg: liveCfg, db: liveDB, gate: make(chan struct{}, 1)}}
	demo := newDemoStore()
	demo.history = &history{cfg: demoCfg, db: demoDB, gate: make(chan struct{}, 1)}
	mux := http.NewServeMux()
	applicationRoutes(mux, live, demo, nil, nil, unprotectedAdmin(t), nil)
	get := func(path string) *httptest.ResponseRecorder {
		w := httptest.NewRecorder()
		mux.ServeHTTP(w, httptest.NewRequest("GET", path, nil))
		return w
	}
	for _, v := range []struct {
		mode, source string
		total        int64
	}{{"live", "192.0.2.1", 1}, {"demo", "192.0.2.99", 2}} {
		w := get("/api/" + v.mode + "/statistics?period=1h")
		var r periodStatistics
		if w.Code != 200 || json.Unmarshal(w.Body.Bytes(), &r) != nil || r.Mode != v.mode || r.Total != v.total || r.Groups["source"][0].Key != v.source || w.Header().Get("Cache-Control") != "no-store" {
			t.Fatal(w.Code, w.Body.String())
		}
	}
	if w := get("/api/live/statistics?period=bad"); w.Code != 400 {
		t.Fatal(w.Code)
	}
	live.history.gate <- struct{}{}
	if w := get("/api/live/statistics?period=1h"); w.Code != 503 {
		t.Fatal(w.Code)
	}
	<-live.history.gate
	live.history.mu.Lock()
	w := get("/api/live/statistics?period=1h")
	live.history.mu.Unlock()
	if w.Code != 503 {
		t.Fatal(w.Code)
	}
	var h *history
	w = httptest.NewRecorder()
	h.statisticsHandler().ServeHTTP(w, httptest.NewRequest("GET", "/?period=1h", nil))
	var r periodStatistics
	if w.Code != 200 || json.Unmarshal(w.Body.Bytes(), &r) != nil || r.Enabled {
		t.Fatal(w.Code, w.Body.String())
	}
}
