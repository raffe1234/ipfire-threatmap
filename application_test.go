// SPDX-FileCopyrightText: 2026 raffe1234
// SPDX-License-Identifier: AGPL-3.0-or-later

package main

import (
	"bufio"
	"context"
	"encoding/json"
	"math/rand"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"
)

func TestApplicationModesAndHistoryConfig(t *testing.T) {
	for _, tc := range []struct {
		only, enabled    string
		live, demo, fail bool
	}{{"", "", true, true, false}, {"true", "", false, true, false}, {"false", "false", true, false, false}, {"true", "false", false, false, true}, {"", "invalid", false, false, true}} {
		env := map[string]string{"DEMO_MODE": tc.only, "DEMO_ENABLED": tc.enabled}
		l, d, e := applicationMode(func(k string) string { return env[k] })
		if l != tc.live || d != tc.demo || (e != nil) != tc.fail {
			t.Fatal(tc, l, d, e)
		}
	}
	env := map[string]string{"HISTORY_ENABLED": "true", "HISTORY_DIR": "/live", "DEMO_HISTORY_ENABLED": "true", "DEMO_HISTORY_DIR": "/synthetic", "DEMO_RETENTION_DAYS": "3"}
	get := func(k string) string { return env[k] }
	for _, tc := range []struct {
		demo, combined bool
		path           string
		days           int
	}{{false, true, "/live/live.sqlite3", 7}, {true, true, "/synthetic/demo.sqlite3", 3}, {true, false, "/live/demo.sqlite3", 7}} {
		c, on, e := sourceHistoryConfig(get, tc.demo, tc.combined)
		if e != nil || !on || c.path() != tc.path || c.days != tc.days {
			t.Fatal(tc, c, on, e)
		}
	}
	delete(env, "DEMO_HISTORY_ENABLED")
	if _, on, e := sourceHistoryConfig(get, true, true); on || e != nil {
		t.Fatal("live opt-in leaked into demo")
	}
}

func TestApplicationRouteIsolation(t *testing.T) {
	live, demo := &store{}, newDemoStore()
	demo.demo.Paused = true
	live.add(testDrop, "red0")
	mux := http.NewServeMux()
	admin, cookie := testAdmin(t)
	applicationRoutes(mux, live, demo, newStreamHub(live, time.Second), newStreamHub(demo, time.Second), admin)
	get := func(path string) *httptest.ResponseRecorder {
		w := httptest.NewRecorder()
		r := httptest.NewRequest("GET", path, nil)
		r.AddCookie(cookie)
		mux.ServeHTTP(w, r)
		return w
	}
	command := func(action string) {
		r := httptest.NewRequest("POST", "/api/demo/control", strings.NewReader(`{"action":"`+action+`"}`))
		r.Header.Set("X-ThreatMap-Demo", "1")
		r.AddCookie(cookie)
		w := httptest.NewRecorder()
		mux.ServeHTTP(w, r)
		if w.Code != 204 {
			t.Fatal(w.Code, w.Body.String())
		}
	}
	snap := func(path string) snapshot {
		w := get(path)
		var s snapshot
		if w.Code != 200 || json.Unmarshal(w.Body.Bytes(), &s) != nil {
			t.Fatal(w.Code, w.Body.String())
		}
		return s
	}
	for _, p := range []string{"/api/events", "/api/live/events"} {
		s := snap(p)
		if s.Demo != nil || s.Total != 1 || s.LastReceived == "" {
			t.Fatal(p, s)
		}
	}
	if s := snap("/api/demo/events"); s.Demo == nil || !s.Demo.Paused || s.Total != 0 {
		t.Fatal(s)
	}
	for _, view := range []string{"live", "demo", "settings", "situationroom", "bad"} {
		w := get("/?view=" + view)
		if w.Code != 200 || strings.Contains(w.Body.String(), "<nav") != (view != "situationroom") {
			t.Fatal(view, w.Code)
		}
		if view == "demo" && !strings.Contains(w.Body.String(), `data-source="demo"`) {
			t.Fatal("wrong view")
		}
		if view == "settings" && strings.Contains(w.Body.String(), "/assets/live.js") {
			t.Fatal("settings opens stream")
		}
	}
	if !demo.snapshot().Demo.Paused {
		t.Fatal("view started demo")
	}
	command("resume")
	rng := rand.New(rand.NewSource(42))
	for i := 0; i < 20; i++ {
		demo.demoTick(rng, time.Now().Add(time.Duration(i)*time.Second))
	}
	if demo.snapshot().Total == 0 {
		t.Fatal("no demo packets")
	}
	live.add(testDrop, "red0")
	command("pause")
	command("reset")
	if s := snap("/api/live/events"); s.Total != 2 || s.Demo != nil {
		t.Fatal(s)
	}
	if s := snap("/api/demo/events"); s.Total != 0 || s.Demo.Generation != 1 {
		t.Fatal(s)
	}
	var status map[string]sourceStatus
	if e := json.Unmarshal(get("/api/status").Body.Bytes(), &status); e != nil || !status["live"].UDPListening || status["demo"].UDPListening || status["demo"].Paused == nil || !*status["demo"].Paused {
		t.Fatal(status, e)
	}
}

func TestApplicationDisabledSources(t *testing.T) {
	for _, demoOnly := range []bool{false, true} {
		var live, demo *store
		var lh, dh *streamHub
		disabled := "demo"
		if demoOnly {
			demo = newDemoStore()
			dh = newStreamHub(demo, time.Second)
			disabled = "live"
		} else {
			live = &store{}
			lh = newStreamHub(live, time.Second)
		}
		mux := http.NewServeMux()
		applicationRoutes(mux, live, demo, lh, dh, unprotectedAdmin(t))
		for _, p := range []string{"events", "stream", "history?period=1h", "statistics?period=1h"} {
			w := httptest.NewRecorder()
			mux.ServeHTTP(w, httptest.NewRequest("GET", "/api/"+disabled+"/"+p, nil))
			if w.Code != 503 {
				t.Fatal(disabled, p, w.Code)
			}
		}
		w := httptest.NewRecorder()
		mux.ServeHTTP(w, httptest.NewRequest("GET", "/api/events", nil))
		var s snapshot
		if json.Unmarshal(w.Body.Bytes(), &s) != nil || (s.Demo != nil) != demoOnly {
			t.Fatal(w.Body.String())
		}
	}
}

func TestApplicationSharedStreamBudget(t *testing.T) {
	live, demo := &store{}, newDemoStore()
	lh, dh := newStreamHub(live, time.Second), newStreamHub(demo, time.Second)
	mux := http.NewServeMux()
	applicationRoutes(mux, live, demo, lh, dh, unprotectedAdmin(t))
	server := httptest.NewServer(mux)
	defer server.Close()
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	for i := 0; i < streamMaxClients; i++ {
		path := "/api/live/stream"
		if i%2 == 1 {
			path = "/api/demo/stream"
		}
		req, _ := http.NewRequestWithContext(ctx, "GET", server.URL+path, nil)
		r, e := server.Client().Do(req)
		if e != nil {
			t.Fatal(e)
		}
		defer r.Body.Close()
		if r.StatusCode != 200 {
			t.Fatal(r.StatusCode)
		}
		s := readStreamSnapshot(t, bufio.NewReader(r.Body))
		if (s.Demo != nil) != (i%2 == 1) {
			t.Fatal("mixed stream")
		}
	}
	for _, p := range []string{"/api/stream", "/api/demo/stream"} {
		req, _ := http.NewRequestWithContext(ctx, "GET", server.URL+p, nil)
		r, e := server.Client().Do(req)
		if e != nil {
			t.Fatal(e)
		}
		r.Body.Close()
		if r.StatusCode != 503 {
			t.Fatal(p, r.StatusCode)
		}
	}
}

func TestSituationRoomSources(t *testing.T) {
	for _, only := range []bool{false, true} {
		var live *store
		var lh *streamHub
		if !only {
			live = &store{}
			lh = newStreamHub(live, time.Second)
		}
		demo := newDemoStore()
		demo.demo.Paused = !only
		initiallyPaused := demo.snapshot().Demo.Paused
		mux := http.NewServeMux()
		applicationRoutes(mux, live, demo, lh, newStreamHub(demo, time.Second), unprotectedAdmin(t))
		for _, tc := range []struct {
			query, source string
			code          int
		}{{"", map[bool]string{true: "demo", false: "live"}[only], 200}, {"&source=demo", "demo", 200}, {"&source=bad", "", 400}, {"&source=", "", 400}, {"&source=live&source=demo", "", 400}, {"&source=live", map[bool]string{true: "", false: "live"}[only], 200}} {
			w := httptest.NewRecorder()
			mux.ServeHTTP(w, httptest.NewRequest("GET", "/?view=situationroom"+tc.query, nil))
			body := w.Body.String()
			if w.Code != tc.code {
				t.Fatalf("%s: %d", tc.query, w.Code)
			}
			if tc.source == "" {
				if strings.Contains(body, "/assets/live.js") {
					t.Fatal("unavailable source opens stream")
				}
				continue
			}
			if !strings.Contains(body, `data-source="`+tc.source+`"`) || !strings.Contains(body, "/assets/situationroom.js") {
				t.Fatal("wrong wallboard source")
			}
			if strings.Contains(body, "<nav") || !strings.Contains(body, `id="brand-text">IPFire</span>`) || !strings.Contains(body, `<h1 id="feel-title">Command Center · Threat Observation</h1>`) {
				t.Fatal("wallboard branding or navigation regression")
			}
			if tc.source == "demo" && !strings.Contains(body, "DEMO · Simulated traffic") {
				t.Fatal("missing Demo mark")
			}
		}
		if demo.snapshot().Demo.Paused != initiallyPaused {
			t.Fatal("wallboard changed demo state")
		}
	}
}

func TestSituationRoomLiveOnly(t *testing.T) {
	live := &store{}
	mux := http.NewServeMux()
	applicationRoutes(mux, live, nil, newStreamHub(live, time.Second), nil, unprotectedAdmin(t))
	w := httptest.NewRecorder()
	mux.ServeHTTP(w, httptest.NewRequest("GET", "/?view=situationroom&source=demo", nil))
	if !strings.Contains(w.Body.String(), "Source unavailable") || strings.Contains(w.Body.String(), "/assets/live.js") {
		t.Fatal("disabled demo opened a source")
	}
}

type heldEventResponse struct {
	*httptest.ResponseRecorder
	entered chan<- struct{}
	release <-chan struct{}
}

func (w *heldEventResponse) Write(p []byte) (int, error) {
	if w.entered != nil {
		w.entered <- struct{}{}
		w.entered = nil
		<-w.release
	}
	return w.ResponseRecorder.Write(p)
}

func TestEventResponseBudget(t *testing.T) {
	for _, only := range []bool{false, true} {
		live, demo := &store{}, newDemoStore()
		source := "live"
		if only {
			live = nil
			source = "demo"
		}
		mux := http.NewServeMux()
		admin, _ := testAdmin(t)
		applicationRoutes(mux, live, demo, nil, nil, admin)
		path := "/api/" + source + "/events"
		entered := make(chan struct{}, maxEventResponses)
		release := make(chan struct{})
		done := make(chan int, maxEventResponses)
		for i := 0; i < maxEventResponses; i++ {
			go func() {
				w := &heldEventResponse{httptest.NewRecorder(), entered, release}
				mux.ServeHTTP(w, httptest.NewRequest("GET", path, nil))
				done <- w.Code
			}()
		}
		for i := 0; i < maxEventResponses; i++ {
			select {
			case <-entered:
			case <-time.After(3 * time.Second):
				close(release)
				t.Fatal("snapshot write did not start")
			}
		}
		check := func(url string, code int) {
			t.Helper()
			w := httptest.NewRecorder()
			mux.ServeHTTP(w, httptest.NewRequest("GET", url, nil))
			if w.Code != code {
				t.Errorf("%s got %d, want %d", url, w.Code, code)
			}
			if code == 503 && (w.Header().Get("Retry-After") != "1" || w.Header().Get("Cache-Control") != "no-store") {
				t.Error(w.Header())
			}
		}
		check(path, 503)
		check("/api/events", 503)
		check("/api/status", 200)
		if !only {
			check("/api/demo/events", 200)
		}
		close(release)
		for i := 0; i < maxEventResponses; i++ {
			if code := <-done; code != 200 {
				t.Error(code)
			}
		}
		check("/api/events", 200)
	}
}

func TestReportQueryValidation(t *testing.T) {
	s := &store{}
	s.activity, _ = newActivity(time.Now(), nil, "live")
	mux := http.NewServeMux()
	admin, _ := testAdmin(t)
	applicationRoutes(mux, s, nil, nil, nil, admin)
	for _, name := range []string{"activity", "history", "statistics"} {
		for query, want := range map[string]int{"period=1h": 200, "period=24h": 200, "period=7d": 200, "period=30d": 200, "": 400, "period=": 400, "period=1h&period=7d": 400, "period=1h&%70eriod=1h": 400, "period=1h&other=%ZZ": 400, "period=1h;": 400} {
			if name == "activity" && query == "period=30d" {
				want = 400
			}
			w := httptest.NewRecorder()
			mux.ServeHTTP(w, httptest.NewRequest("GET", "/api/live/"+name+"?"+query, nil))
			if w.Code != want {
				t.Errorf("%s %q got %d, want %d", name, query, w.Code, want)
			}
		}
	}
}

func TestDashboardNavigation(t *testing.T) {
	for _, tc := range []struct {
		mode, path, source string
	}{
		{"both", "/", "live"}, {"both", "/?view=live", "live"}, {"both", "/?view=demo", "demo"},
		{"both", "/?view=settings", "live"}, {"live", "/", "live"}, {"demo", "/", "demo"},
		{"demo", "/?view=settings", "demo"}, {"live", "/?view=demo", "live"}, {"demo", "/?view=live", "demo"},
	} {
		t.Run(tc.mode+tc.path, func(t *testing.T) {
			live, demo := &store{}, newDemoStore()
			if tc.mode == "live" {
				demo = nil
			}
			if tc.mode == "demo" {
				live = nil
			}
			mux := http.NewServeMux()
			applicationRoutes(mux, live, demo, nil, nil, unprotectedAdmin(t))
			w := httptest.NewRecorder()
			mux.ServeHTTP(w, httptest.NewRequest("GET", tc.path, nil))
			body := w.Body.String()
			_, rest, ok := strings.Cut(body, `<nav class="view-nav" aria-label="Views">`)
			nav, _, end := strings.Cut(rest, "</nav>")
			if w.Code != 200 || !ok || !end || strings.Count(nav, "<a ") != 3 || !strings.Contains(nav, `href="?view=`+tc.source+`"`) || !strings.Contains(nav, ">Dashboard</a>") || !strings.Contains(nav, `href="?view=situationroom&amp;source=`+tc.source+`">Situation Room</a>`) {
				t.Fatal("wrong navigation", nav)
			}
			_, rest, hasSwitch := strings.Cut(body, `<nav class="source-switch" aria-label="Dashboard source">`)
			if tc.path == "/?view=settings" {
				if hasSwitch || !strings.Contains(nav, `aria-current="page">Settings`) {
					t.Fatal(nav)
				}
				return
			}
			if (tc.mode == "demo" && tc.path == "/?view=live") || (tc.mode == "live" && tc.path == "/?view=demo") {
				if hasSwitch || !strings.Contains(body, "This source is disabled") || strings.Contains(body, "/assets/live.js") {
					t.Fatal("unavailable source opened a dashboard")
				}
				return
			}
			links, _, _ := strings.Cut(rest, "</nav>")
			if !hasSwitch || !strings.Contains(nav, `aria-current="page">Dashboard`) || !strings.Contains(links, `href="?view=`+tc.source+`" aria-current="page"`) || strings.Count(links, "aria-current") != 1 || strings.Contains(links, ">Live</a>") != (live != nil) || strings.Contains(links, ">Demo</a>") != (demo != nil) {
				t.Fatal(nav, links)
			}
			if strings.Contains(body, "<title>DEMO ·") != (tc.source == "demo") {
				t.Fatal("wrong page title")
			}
		})
	}
}

func TestDashboardPathShortcuts(t *testing.T) {
	mux := http.NewServeMux()
	applicationRoutes(mux, &store{}, newDemoStore(), nil, nil, unprotectedAdmin(t))
	for _, source := range []string{"live", "demo"} {
		w := httptest.NewRecorder()
		mux.ServeHTTP(w, httptest.NewRequest("GET", "/view="+source, nil))
		if w.Code != 302 || w.Header().Get("Location") != "/?view="+source {
			t.Fatal(w.Code, w.Header())
		}
	}
}
