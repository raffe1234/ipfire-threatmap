// SPDX-FileCopyrightText: 2026 raffe1234
// SPDX-License-Identifier: AGPL-3.0-or-later

package main

import (
	"encoding/json"
	"fmt"
	"html"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"reflect"
	"regexp"
	"strings"
	"testing"
)

func sampleProfile() displayPreferences {
	return displayPreferences{
		"general":       {"theme": "system", "wallboardLabel": "IPFire 2", "pixelShift": "5", "idleDimming": "15", "dimmingStrength": "100"},
		"dashboard":     {"destination": "SE", "period": "7d", "rows": "25", "animate": "false", "activityPeriod": "1h", "rateUnit": "auto", "statisticsInterval": "300", "overviewExpanded": "15"},
		"situationroom": {"feel": "sentinel", "skin": "christmas", "skinStyle": "medium", "skinIntensity": "100", "skinMotion": "slow", "skinSnow": "true", "destination": "FI", "animate": "true", "activityPeriod": "1h", "rateUnit": "sec", "thermalDuration": "900", "markerDuration": "15", "briefingInterval": "0", "dayNight": "shade"},
	}
}

func TestDisplayProfileValidation(t *testing.T) {
	if !validDisplayPreferences(displayPreferences{"general": {"theme": "original"}, "situationroom": {"feel": "nexus"}}) {
		t.Fatal("Nexus and Original must persist in source-independent profiles")
	}
	if !validDisplayPreferences(displayPreferences{"situationroom": {"feel": "threat-wall"}}) {
		t.Fatal("Minimal must persist in source-independent profiles")
	}
	if !validDisplayPreferences(displayPreferences{"situationroom": {"feel": "tactical"}}) {
		t.Fatal("Tactical must persist in source-independent profiles")
	}
	if !validDisplayPreferences(sampleProfile()) || len(profileCountries) < 150 {
		t.Fatal("valid values or country codes missing")
	}
	for _, id := range []string{"", "../saved", "Saved", "two--words", "-saved", "saved-", "a&b", strings.Repeat("x", 41)} {
		if validProfileID(id) {
			t.Fatalf("accepted %q", id)
		}
	}
	for _, p := range []displayPreferences{nil, {"general": nil}, {"general": {"ADMIN_PASSWORD": "secret"}}, {"server": {"theme": "dark"}}, {"situationroom": {"skin": "<script>"}}, {"general": {"wallboardLabel": "a<b"}}, {"general": {"wallboardLabel": "abcdefghijkl"}}, {"dashboard": {"destination": "ZZ"}}, {"dashboard": {"source": "demo"}}, {"live": {"destination": "SE"}}, {"situationroom": {"thermalDuration": "3"}}} {
		if validDisplayPreferences(p) {
			t.Fatalf("accepted %#v", p)
		}
	}
	if !validDisplayPreferences(displayPreferences{"general": {"theme": "dark"}}) {
		t.Fatal("sparse profile must use defaults")
	}
}

func TestDisplayProfilesLifecycle(t *testing.T) {
	path := filepath.Join(t.TempDir(), "display-profiles.json")
	profiles := newDisplayProfiles(path)
	a, cookie := testAdmin(t)
	live := &store{firewalls: []firewallConfig{{id: 1, name: "Home"}, {id: 2, name: "Backup"}}}
	live.initFirewallViews()
	demo := newDemoStore()
	demo.demo.Paused = true
	mux := http.NewServeMux()
	applicationRoutes(mux, live, demo, nil, nil, a, profiles)
	request := func(method, url, body string, loggedIn, header bool, origin string) *httptest.ResponseRecorder {
		r := httptest.NewRequest(method, "http://example.test"+url, strings.NewReader(body))
		if loggedIn {
			r.AddCookie(cookie)
		}
		r.AddCookie(&http.Cookie{Name: displaySourceCookie, Value: "1"})
		if header {
			r.Header.Set("X-ThreatMap-Profiles", "1")
		}
		if origin != "" {
			r.Header.Set("Origin", origin)
		}
		w := httptest.NewRecorder()
		mux.ServeHTTP(w, r)
		return w
	}
	url := "/api/display-profiles"
	create, _ := json.Marshal(displayProfileCommand{"create", "christmas-tv", sampleProfile()})
	for _, tc := range []struct {
		auth, header bool
		origin       string
		code         int
	}{{false, true, "", 401}, {true, false, "", 403}, {true, true, "http://evil.test", 403}, {true, true, "http://example.test", 204}, {true, true, "", 409}} {
		w := request("POST", url, string(create), tc.auth, tc.header, tc.origin)
		if w.Code != tc.code {
			t.Fatalf("create: want %d got %d: %s", tc.code, w.Code, w.Body.String())
		}
	}
	if w := request("GET", url, "", false, false, ""); w.Code != 401 {
		t.Fatal(w.Code)
	}
	w := request("GET", url, "", true, false, "")
	if w.Code != 200 || w.Header().Get("Cache-Control") != "no-store" || !strings.Contains(w.Body.String(), "christmas-tv") {
		t.Fatal(w.Code, w.Body.String())
	}
	info, err := os.Stat(path)
	if err != nil || info.Mode().Perm() != 0600 {
		t.Fatal(info, err)
	}
	if p, code := newDisplayProfiles(path).lookup("christmas-tv"); code != 200 || p["situationroom"]["destination"] != "FI" {
		t.Fatal(code, p)
	}
	for _, tc := range []struct{ view, source, kind, id string }{{"situationroom", "demo", "demo", "0"}, {"dashboard", "2", "live", "2"}, {"dashboard", "0", "live", "0"}, {"situationroom", "1", "live", "1"}} {
		w := request("GET", "/?view="+tc.view+"&source="+tc.source+"&settings=christmas-tv", "", false, false, "")
		page := w.Body.String()
		if w.Code != 200 || w.Header().Get("Set-Cookie") != "" || !strings.Contains(page, fmt.Sprintf(`data-source="%s" data-firewall-id="%s"`, tc.kind, tc.id)) || !strings.Contains(page, `data-display-profile="christmas-tv"`) {
			t.Fatalf("wrong source/profile: %v %d", tc, w.Code)
		}
		m := regexp.MustCompile(`data-display-preferences="([^"]*)"`).FindStringSubmatch(page)
		var p displayPreferences
		if len(m) != 2 || json.Unmarshal([]byte(html.UnescapeString(m[1])), &p) != nil || !reflect.DeepEqual(p, sampleProfile()) {
			t.Fatal("missing or malformed preference attribute")
		}
		if tc.view == "dashboard" && !strings.Contains(page, `?view=situationroom&amp;source=`+tc.source+`&amp;settings=christmas-tv`) {
			t.Fatal("profile lost in navigation")
		}
	}
	if !demo.snapshot().Demo.Paused {
		t.Fatal("profile resumed Demo")
	}
	if w := request("GET", "/?view=dashboard", "", false, false, ""); w.Code != 200 || strings.Contains(w.Body.String(), `data-display-profile=`) {
		t.Fatal("normal view affected")
	}
	for _, tc := range []struct {
		query string
		code  int
	}{{"settings=missing", 404}, {"settings=../bad", 400}, {"settings=christmas-tv&settings=other", 400}, {"settings=", 400}, {"settings=christmas-tv&source=3", 200}} {
		w := request("GET", "/?"+tc.query, "", false, false, "")
		if w.Code != tc.code || strings.Contains(w.Body.String(), "/assets/live.js") {
			t.Fatal(tc, w.Code)
		}
	}
	replace, _ := json.Marshal(displayProfileCommand{"replace", "christmas-tv", displayPreferences{"general": {"theme": "light"}}})
	if w := request("POST", url, string(replace), true, true, ""); w.Code != 204 {
		t.Fatal(w.Code, w.Body.String())
	}
	if p, code := newDisplayProfiles(path).lookup("christmas-tv"); code != 200 || p["general"]["theme"] != "light" {
		t.Fatal(p, code)
	}
	if w := request("POST", url, `{"action":"delete","id":"christmas-tv"}`, true, true, ""); w.Code != 204 {
		t.Fatal(w.Code, w.Body.String())
	}
	if _, code := newDisplayProfiles(path).lookup("christmas-tv"); code != 404 {
		t.Fatal(code)
	}
	for _, bad := range []string{`{"action":"create","id":"bad","settings":{"general":{"ADMIN_PASSWORD":"secret"}}}`, `{"action":"create","id":"bad","settings":{},"unknown":1}`, `{"action":"create","id":"bad","settings":{}} {}`, strings.Repeat(" ", maxDisplayProfileRequest) + string(create)} {
		if w := request("POST", url, bad, true, true, ""); w.Code != 400 {
			t.Fatal(w.Code, w.Body.String())
		}
	}
}

func TestDisplayProfileRotation(t *testing.T) {
	profiles := newDisplayProfiles(filepath.Join(t.TempDir(), "display-profiles.json"))
	profiles.data["night"] = displayPreferences{"situationroom": {"feel": "tactical"}}
	profiles.data["day"] = displayPreferences{"situationroom": {"feel": "sentinel"}}
	a, _ := testAdmin(t)
	live := &store{firewalls: []firewallConfig{{id: 1, name: "Home"}, {id: 2, name: "Backup"}}}
	live.initFirewallViews()
	demo := newDemoStore()
	demo.demo.Paused = true
	mux := http.NewServeMux()
	applicationRoutes(mux, live, demo, nil, nil, a, profiles)
	for _, tc := range []struct {
		query, source, id, result string
	}{
		{"rotation-profiles=missing,night,day", "2", "night", "ready"},
		{"rotation-profiles=day,missing,night", "demo", "day", "ready"},
		{"rotation-profiles=night,missing", "2", "", "unavailable"},
		{"rotation-profiles=night,night,day", "2", "", "unavailable"},
		{"rotation-profiles=../bad,night,day", "2", "", "unavailable"},
		{"rotation-profiles=night,day&rotation-profiles=day,night", "2", "", "unavailable"},
		{"rotation-profiles=night,day&settings=day", "2", "day", ""},
	} {
		w := httptest.NewRecorder()
		mux.ServeHTTP(w, httptest.NewRequest("GET", "http://example.test/?view=situationroom&source="+tc.source+"&"+tc.query, nil))
		page := w.Body.String()
		if w.Code != 200 || w.Header().Get("Set-Cookie") != "" {
			t.Fatalf("rotation response %q: %d", tc.query, w.Code)
		}
		if tc.result == "ready" && !strings.Contains(page, `data-rotation-available="`+tc.id+",") {
			t.Fatalf("available rotation names missing for %q", tc.query)
		}
		if tc.result != "" && !strings.Contains(page, `data-rotation-result="`+tc.result+`"`) || tc.result == "" && strings.Contains(page, "data-rotation-result=") {
			t.Fatalf("rotation result %q", tc.query)
		}
		if tc.id != "" && !strings.Contains(page, `data-display-profile="`+tc.id+`"`) || tc.id == "" && strings.Contains(page, "data-display-profile=") {
			t.Fatalf("rotation profile %q", tc.query)
		}
		kind, id := "live", tc.source
		if tc.source == "demo" {
			kind, id = "demo", "0"
			if !strings.Contains(page, "DEMO · Simulated traffic") {
				t.Fatal("demo marking lost")
			}
		}
		if !strings.Contains(page, `data-source="`+kind+`" data-firewall-id="`+id+`"`) {
			t.Fatal("source changed")
		}
	}
	w := httptest.NewRecorder()
	mux.ServeHTTP(w, httptest.NewRequest("GET", "http://example.test/?view=dashboard&source=2&rotation-profiles=night,day", nil))
	if strings.Contains(w.Body.String(), "data-display-profile=") || strings.Contains(w.Body.String(), "data-rotation-result=") {
		t.Fatal("dashboard opted into rotation")
	}
	if !demo.snapshot().Demo.Paused {
		t.Fatal("rotation changed Demo generator")
	}
	delete(profiles.data, "night")
	if id, _, _ := profiles.rotationProfile("night,day"); id != "" {
		t.Fatal("rotation continued with only one available profile")
	}
	if id, _, _ := profiles.rotationProfile(strings.Repeat("x,", 33)); id != "" {
		t.Fatal("unbounded candidate list")
	}
}

func TestDisplayProfileStorageFailure(t *testing.T) {
	path := filepath.Join(t.TempDir(), "display-profiles.json")
	if err := os.WriteFile(path, []byte("corrupt"), 0600); err != nil {
		t.Fatal(err)
	}
	p := newDisplayProfiles(path)
	cmd := `{"action":"create","id":"saved","settings":{"general":{"theme":"dark"}}}`
	post := func(p *displayProfiles) int {
		r := httptest.NewRequest("POST", "/api/display-profiles", strings.NewReader(cmd))
		r.Header.Set("X-ThreatMap-Profiles", "1")
		w := httptest.NewRecorder()
		p.change(w, r)
		return w.Code
	}
	if post(p) != 503 {
		t.Fatal("corrupt data overwritten")
	}
	if raw, _ := os.ReadFile(path); string(raw) != "corrupt" {
		t.Fatal("corrupt file changed")
	}
	if _, code := p.lookup("saved"); code != 503 {
		t.Fatal(code)
	}
	missing := newDisplayProfiles(filepath.Join(t.TempDir(), "missing", "profiles.json"))
	if post(missing) != 503 {
		t.Fatal("write failure ignored")
	}
	if _, code := missing.lookup("saved"); code != 404 {
		t.Fatal("unpersisted profile published")
	}
}

func TestDisplayProfileLimit(t *testing.T) {
	p := newDisplayProfiles(filepath.Join(t.TempDir(), "display-profiles.json"))
	act := func(action, id string) int {
		cmd := displayProfileCommand{Action: action, ID: id}
		if action != "delete" {
			cmd.Settings = sampleProfile()
		}
		body, _ := json.Marshal(cmd)
		r := httptest.NewRequest("POST", "/api/display-profiles", strings.NewReader(string(body)))
		r.Header.Set("X-ThreatMap-Profiles", "1")
		w := httptest.NewRecorder()
		p.change(w, r)
		return w.Code
	}
	for i := 0; i < maxDisplayProfiles; i++ {
		if code := act("create", fmt.Sprintf("profile-%d", i)); code != 204 {
			t.Fatal(i, code)
		}
	}
	if code := act("create", "over-limit"); code != 409 {
		t.Fatal(code)
	}
	if code := act("replace", "profile-0"); code != 204 {
		t.Fatal(code)
	}
	if code := act("delete", "profile-0"); code != 204 {
		t.Fatal(code)
	}
	if code := act("create", "over-limit"); code != 204 {
		t.Fatal(code)
	}
	if len(newDisplayProfiles(p.path).data) != maxDisplayProfiles {
		t.Fatal("profile limit or persistence failure")
	}
}

func TestDisplayProfileVersionOneMigration(t *testing.T) {
	path := filepath.Join(t.TempDir(), "display-profiles.json")
	legacy := displayProfileFile{1, map[string]displayPreferences{
		"saved": {
			"general":   {"theme": "light"},
			"live":      {"destination": "SE"},
			"demo":      {"destination": "FI"},
			"room-live": {"feel": "security-operations", "skin": "christmas"},
			"room-demo": {"feel": "sentinel", "skin": "aurora"},
		},
		"demo-only": {"room-demo": {"feel": "sentinel"}, "demo": {"period": "7d"}},
	}}
	raw, _ := json.Marshal(legacy)
	if err := os.WriteFile(path, raw, 0600); err != nil {
		t.Fatal(err)
	}
	p := newDisplayProfiles(path)
	want := displayPreferences{
		"general":       {"theme": "light"},
		"dashboard":     {"destination": "SE"},
		"situationroom": {"feel": "security-operations", "skin": "christmas"},
	}
	if got, code := p.lookup("saved"); code != 200 || !reflect.DeepEqual(got, want) {
		t.Fatal(code, got)
	}
	if got, code := p.lookup("demo-only"); code != 200 || got["situationroom"]["feel"] != "sentinel" || got["dashboard"]["period"] != "7d" {
		t.Fatal(code, got)
	}
	if got, err := os.ReadFile(path); err != nil || string(got) != string(raw) {
		t.Fatal("migration wrote file on load", err)
	}
	r := httptest.NewRequest("POST", "/api/display-profiles", strings.NewReader(`{"action":"create","id":"new","settings":{}}`))
	r.Header.Set("X-ThreatMap-Profiles", "1")
	w := httptest.NewRecorder()
	p.change(w, r)
	if w.Code != 204 {
		t.Fatal(w.Code, w.Body.String())
	}
	var migrated displayProfileFile
	got, _ := os.ReadFile(path)
	if err := json.Unmarshal(got, &migrated); err != nil || migrated.Version != 2 || !reflect.DeepEqual(migrated.Profiles["saved"], want) {
		t.Fatal(err, migrated)
	}
	if got, code := newDisplayProfiles(path).lookup("saved"); code != 200 || !reflect.DeepEqual(got, want) {
		t.Fatal(code, got)
	}
	// Reject even an invalid legacy scope which would otherwise be discarded.
	legacy.Profiles["saved"]["demo"]["secret"] = "value"
	raw, _ = json.Marshal(legacy)
	if err := os.WriteFile(path, raw, 0600); err != nil {
		t.Fatal(err)
	}
	if _, code := newDisplayProfiles(path).lookup("saved"); code != 503 {
		t.Fatal("invalid legacy profile accepted", code)
	}
}
