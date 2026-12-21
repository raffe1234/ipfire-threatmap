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
	live.addTest(testDrop, "red0")
	mux := http.NewServeMux()
	admin, cookie := testAdmin(t)
	applicationRoutes(mux, live, demo, newStreamHub(live, time.Second), newStreamHub(demo, time.Second), admin, nil)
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
	live.addTest(testDrop, "red0")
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
		applicationRoutes(mux, live, demo, lh, dh, unprotectedAdmin(t), nil)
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
	applicationRoutes(mux, live, demo, lh, dh, unprotectedAdmin(t), nil)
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
		applicationRoutes(mux, live, demo, lh, newStreamHub(demo, time.Second), unprotectedAdmin(t), nil)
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
	applicationRoutes(mux, live, nil, newStreamHub(live, time.Second), nil, unprotectedAdmin(t), nil)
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
		applicationRoutes(mux, live, demo, nil, nil, admin, nil)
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
	applicationRoutes(mux, s, nil, nil, nil, admin, nil)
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
		mode, path, cookie, kind, id, explicit string
		code                                   int
	}{
		{"both", "/", "", "live", "0", "", 200},
		{"both", "/?view=dashboard", "3", "live", "3", "", 200},
		{"both", "/?view=dashboard", "demo", "demo", "0", "", 200},
		{"both", "/?view=dashboard&source=0", "demo", "live", "0", "0", 200},
		{"both", "/?view=dashboard&source=1", "3", "live", "1", "1", 200},
		{"both", "/?view=dashboard&source=10", "", "live", "10", "10", 200},
		{"both", "/?view=live", "demo", "live", "0", "0", 200},
		{"both", "/?view=demo", "1", "demo", "0", "demo", 200},
		{"both", "/?view=dashboard", "2", "live", "0", "", 200},
		{"both", "/?view=dashboard", "bad", "live", "0", "", 200},
		{"both", "/?view=dashboard&source=2", "1", "", "", "", 200},
		{"both", "/?view=dashboard&source=01", "", "", "", "", 400},
		{"both", "/?view=dashboard&source=11", "", "", "", "", 400},
		{"both", "/?view=dashboard&source=1&source=demo", "", "", "", "", 400},
		{"both", "/?view=dashboard&source=", "", "", "", "", 400},
		{"both", "/?view=dashboard&source=%ZZ", "", "", "", "", 400},
		{"live", "/", "demo", "live", "0", "", 200},
		{"live", "/?view=demo", "", "", "", "", 200},
		{"demo", "/", "1", "demo", "0", "", 200},
		{"demo", "/?view=live", "", "", "", "", 200},
	} {
		t.Run(tc.mode+tc.path+tc.cookie, func(t *testing.T) {
			live, demo := &store{firewalls: []firewallConfig{{id: 1, name: "Home"}, {id: 3, name: "Remote & <test>"}, {id: 10, name: "Last"}}}, newDemoStore()
			live.initFirewallViews()
			if tc.mode == "live" {
				demo = nil
			}
			if tc.mode == "demo" {
				live = nil
			}
			mux := http.NewServeMux()
			applicationRoutes(mux, live, demo, nil, nil, unprotectedAdmin(t), nil)
			request := httptest.NewRequest("GET", tc.path, nil)
			if tc.cookie != "" {
				request.AddCookie(&http.Cookie{Name: displaySourceCookie, Value: tc.cookie})
			}
			w := httptest.NewRecorder()
			mux.ServeHTTP(w, request)
			body := w.Body.String()
			if w.Code != tc.code {
				t.Fatalf("status %d, want %d", w.Code, tc.code)
			}
			if strings.Contains(body, `class="source-switch"`) || strings.Contains(body, `id="demo-controls"`) || w.Header().Get("Set-Cookie") != "" {
				t.Fatal("dashboard source controls or cookie side effect")
			}
			if tc.kind == "" {
				if strings.Contains(body, "/assets/live.js") || !strings.Contains(body, "Choose an available data source in Settings.") {
					t.Fatal("unavailable source opened a dashboard")
				}
				return
			}
			if !strings.Contains(body, `data-source="`+tc.kind+`" data-firewall-id="`+tc.id+`"`) {
				t.Fatal("wrong dashboard scope")
			}
			suffix := ""
			if tc.explicit != "" {
				suffix = "&amp;source=" + tc.explicit
			}
			if !strings.Contains(body, `href="?view=dashboard`+suffix+`" aria-current="page">Dashboard`) || !strings.Contains(body, `href="?view=situationroom`+suffix+`">Situation Room`) {
				t.Fatal("wrong navigation")
			}
			if strings.Contains(body, "<title>DEMO ·") != (tc.kind == "demo") {
				t.Fatal("wrong demo mark")
			}
			if tc.id == "3" && (!strings.Contains(body, "Remote &amp; &lt;test&gt;") || strings.Contains(body, "Remote & <test>")) {
				t.Fatal("unsafe or missing firewall label")
			}
		})
	}
}

func TestSettingsSourceOptionsAndRoomScope(t *testing.T) {
	live := &store{firewalls: []firewallConfig{{id: 1, name: "Home"}, {id: 3, name: "Remote & <test>"}, {id: 10, name: "Last"}}}
	live.initFirewallViews()
	demo := newDemoStore()
	mux := http.NewServeMux()
	applicationRoutes(mux, live, demo, nil, nil, unprotectedAdmin(t), nil)
	get := func(path, cookie string) *httptest.ResponseRecorder {
		r := httptest.NewRequest("GET", path, nil)
		r.AddCookie(&http.Cookie{Name: displaySourceCookie, Value: cookie})
		w := httptest.NewRecorder()
		mux.ServeHTTP(w, r)
		return w
	}
	settings := get("/?view=settings", "3").Body.String()
	for _, want := range []string{`<option value="0">All firewalls</option>`, `<option value="1">#1 · Home</option>`, `<option value="3" selected>#3 · Remote &amp; &lt;test&gt;</option>`, `<option value="10">#10 · Last</option>`, `<option value="demo">Demo</option>`, `href="?view=dashboard"`, `href="?view=situationroom"`} {
		if !strings.Contains(settings, want) {
			t.Errorf("missing %s", want)
		}
	}
	if strings.Contains(settings, `<option value="2">#2`) {
		t.Fatal("unconfigured slot offered")
	}
	for _, tc := range []struct{ query, cookie, kind, id string }{
		{"", "3", "live", "3"}, {"", "demo", "demo", "0"}, {"&source=1", "demo", "live", "1"}, {"&source=10", "1", "live", "10"}, {"&source=0", "demo", "live", "0"}, {"&source=demo", "3", "demo", "0"}, {"&source=live", "3", "live", "0"},
	} {
		w := get("/?view=situationroom"+tc.query, tc.cookie)
		if w.Code != 200 || !strings.Contains(w.Body.String(), `data-source="`+tc.kind+`" data-firewall-id="`+tc.id+`"`) || !strings.Contains(w.Body.String(), "/assets/situationroom.js") || w.Header().Get("Set-Cookie") != "" {
			t.Fatal("wrong room scope", tc)
		}
	}
	if w := get("/?view=situationroom&source=2", "3"); strings.Contains(w.Body.String(), "/assets/live.js") {
		t.Fatal("missing slot must not fall back")
	}
}

func TestDashboardPathShortcuts(t *testing.T) {
	mux := http.NewServeMux()
	applicationRoutes(mux, &store{}, newDemoStore(), nil, nil, unprotectedAdmin(t), nil)
	for _, source := range []string{"live", "demo"} {
		w := httptest.NewRecorder()
		mux.ServeHTTP(w, httptest.NewRequest("GET", "/view="+source, nil))
		if w.Code != 302 || w.Header().Get("Location") != "/?view="+source {
			t.Fatal(w.Code, w.Header())
		}
	}
}

func TestCreditsPublicAndLinked(t *testing.T) {
	live, demo := &store{}, newDemoStore()
	admin := configuredAdmin(t)
	mux := http.NewServeMux()
	applicationRoutes(mux, live, demo, nil, nil, admin, nil)
	get := func(path string) *httptest.ResponseRecorder {
		w := httptest.NewRecorder()
		mux.ServeHTTP(w, httptest.NewRequest("GET", "http://example.test"+path, nil))
		return w
	}
	w := get("/credits")
	if w.Code != http.StatusOK || w.Header().Get("Content-Type") != "text/html; charset=utf-8" {
		t.Fatalf("public credits: %d %v", w.Code, w.Header())
	}
	for _, want := range []string{"Licenses and credits", "Twemoji", "Natural Earth", "Solar System Scope", "IPFire Location", "Black Marble", "Go", "SQLite", "CC BY 4.0", "CC BY-SA 4.0", `href="/source"`, "independent project", "without warranty"} {
		if !strings.Contains(w.Body.String(), want) {
			t.Errorf("missing credit: %q", want)
		}
	}
	for _, path := range []string{"/?view=live", "/?view=demo", "/?view=situationroom&source=live", "/?view=situationroom&source=demo", "/?view=situationroom&source=invalid"} {
		if !strings.Contains(get(path).Body.String(), `href="/credits"`) {
			t.Errorf("missing public credits link on %s", path)
		}
	}
	if get("/api/settings").Code != http.StatusUnauthorized || get("/?view=settings").Code != http.StatusSeeOther {
		t.Fatal("credits must not weaken Admin protection")
	}
	if strings.Contains(w.Body.String(), `src="https://`) || strings.Contains(w.Body.String(), `src="http://`) {
		t.Fatal("credits must not load remote assets")
	}
	w = httptest.NewRecorder()
	mux.ServeHTTP(w, httptest.NewRequest("POST", "/credits", nil))
	if w.Code != http.StatusMethodNotAllowed {
		t.Fatalf("POST credits: %d", w.Code)
	}
	public := http.NewServeMux()
	applicationRoutes(public, live, demo, nil, nil, unprotectedAdmin(t), nil)
	w = httptest.NewRecorder()
	public.ServeHTTP(w, httptest.NewRequest("GET", "/?view=settings", nil))
	if !strings.Contains(w.Body.String(), `href="/credits"`) || !strings.Contains(w.Body.String(), `id="wallboard-label" type="text" maxlength="10"`) {
		t.Fatal("missing About credit link or General label")
	}
}

func TestPublicInformationSharesSettingsContent(t *testing.T) {
	live, demo := &store{}, newDemoStore()
	admin, cookie := testAdmin(t)
	mux := http.NewServeMux()
	applicationRoutes(mux, live, demo, nil, nil, admin, nil)
	request := func(method, path string, signedIn bool) *httptest.ResponseRecorder {
		r := httptest.NewRequest(method, "http://example.test"+path, nil)
		if signedIn {
			r.AddCookie(cookie)
		}
		w := httptest.NewRecorder()
		mux.ServeHTTP(w, r)
		return w
	}
	login := request("GET", "/admin/login?next=settings", false)
	if login.Code != http.StatusOK {
		t.Fatalf("login: %d", login.Code)
	}
	settings := request("GET", "/?view=settings", true)
	if settings.Code != http.StatusOK {
		t.Fatalf("Admin settings: %d", settings.Code)
	}
	badLogin := httptest.NewRecorder()
	mux.ServeHTTP(badLogin, adminLoginRequest("incorrect-password", "http://example.test"))
	if badLogin.Code != http.StatusUnauthorized {
		t.Fatalf("incorrect login: %d", badLogin.Code)
	}
	for _, section := range informationSections {
		t.Run(section.id, func(t *testing.T) {
			href := `href="/` + section.id + `"`
			for _, body := range []string{login.Body.String(), badLogin.Body.String()} {
				if !strings.Contains(body, href) {
					t.Fatalf("login missing %s", href)
				}
			}
			public := request("GET", "/"+section.id+"?ignored=%3Cscript%3E", false)
			if public.Code != http.StatusOK || public.Header().Get("Content-Type") != "text/html; charset=utf-8" || public.Header().Get("Cache-Control") != "no-store" {
				t.Fatalf("public information: %d %v", public.Code, public.Header())
			}
			body := public.Body.String()
			if !strings.Contains(body, `<title>`+section.title+` · IPFire ThreatMap</title>`) ||
				!strings.Contains(body, href+` aria-current="page"`) ||
				strings.Count(body, section.body) != 1 {
				t.Fatal("wrong public title, navigation or shared content")
			}
			if section.id == "about" && !strings.Contains(body, buildIdentityHTML(currentBuild())) {
				t.Fatal("public About is missing its immutable build identity")
			}
			if strings.Contains(body, "<script>") || strings.Contains(body, "/api/settings") ||
				strings.Contains(body, `id="live-storage"`) || strings.Contains(body, `id="shared-generator"`) ||
				strings.Contains(body, `src="https://`) || strings.Contains(body, `src="http://`) {
				t.Fatal("public information must not include request parameters, private controls or remote scripts")
			}
			for _, other := range informationSections {
				if !strings.Contains(body, `href="/`+other.id+`"`) {
					t.Fatal("missing public cross-navigation")
				}
				if other.id != section.id && strings.Contains(body, other.body) {
					t.Fatal("public page unexpectedly contains other information content")
				}
			}
			headingEnd := "</h2>"
			if section.helpPath != "" {
				headingEnd = ` <a class="help-link"`
			}
			if strings.Count(settings.Body.String(), section.body) != 1 ||
				!strings.Contains(settings.Body.String(), `href="#`+section.id+`">`+section.title+`</a>`) ||
				!strings.Contains(settings.Body.String(), `id="`+section.id+`"><h2>`+section.title+headingEnd) {
				t.Fatal("Settings does not use the same information content")
			}
			if w := request("POST", "/"+section.id, false); w.Code != http.StatusMethodNotAllowed {
				t.Fatalf("public route accepted POST: %d", w.Code)
			}
			if w := request("GET", "/"+section.id+"/extra", false); w.Code != http.StatusNotFound {
				t.Fatalf("unexpected subroute: %d", w.Code)
			}
		})
	}
	setup := request("GET", "/setup", false)
	if !strings.Contains(setup.Body.String(), `href="/?view=settings#system"`) ||
		!strings.Contains(setup.Body.String(), `href="/?view=settings#storage"`) {
		t.Fatal("setup troubleshooting must link to protected Settings sections")
	}
	// The native HTTP smoke test must match the published-image instructions
	// actually served to users, including the release Compose overlay.
	for _, text := range []string{
		"docker compose -f compose.yaml -f compose.release.yaml config --quiet",
		"docker compose -f compose.yaml -f compose.release.yaml run --rm --no-deps threatmap --check-config",
		"docker compose -f compose.yaml -f compose.release.yaml up -d --no-build",
		"docs/USER-GUIDE.md",
	} {
		if !strings.Contains(setup.Body.String(), text) {
			t.Errorf("public Setup Guide missing %q", text)
		}
	}
	if w := request("GET", "/?view=settings", false); w.Code != http.StatusSeeOther ||
		w.Header().Get("Location") != "/admin/login?next=settings" {
		t.Fatal("Admin settings no longer requires login")
	}
	if w := request("GET", "/api/settings", false); w.Code != http.StatusUnauthorized {
		t.Fatal("Admin status no longer requires login")
	}
	if w := request("POST", "/api/demo/control", false); w.Code != http.StatusUnauthorized {
		t.Fatal("shared Demo control no longer requires login")
	}
}
