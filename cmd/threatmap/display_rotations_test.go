// SPDX-FileCopyrightText: 2026 raffe1234
// SPDX-License-Identifier: AGPL-3.0-or-later

package main

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func sampleRotation(mode string) displayRotation {
	c := rotationConfig{Mode: mode}
	if mode == "feel" {
		c.Feel = []rotationEntry{{"tactical", 1}, {"sentinel", 5}}
		c.FeelOptions = &rotationOptions{false, "fade"}
	} else {
		c.Profiles = []rotationEntry{{"night", 2}, {"day", 10}, {"missing", 5}}
		c.ProfilesOptions = &rotationOptions{true, "crossfade"}
	}
	return displayRotation{c, sampleProfile()}
}

func TestSavedRotationValidation(t *testing.T) {
	r := sampleRotation("feel")
	r.Config.Feel = append(r.Config.Feel, rotationEntry{"threat-wall", 5}, rotationEntry{"nexus", 5}, rotationEntry{"command-center", 5}, rotationEntry{"security-operations", 5}, rotationEntry{"threat-tree", 5})
	if !r.valid() {
		t.Fatal("rotation must accept all seven Feels")
	}
	for _, mode := range []string{"feel", "profiles"} {
		if !sampleRotation(mode).valid() {
			t.Fatal(mode)
		}
	}
	for _, mutate := range []func(*displayRotation){
		func(r *displayRotation) { r.Config.Mode = "off" },
		func(r *displayRotation) { r.Config.Feel = r.Config.Feel[:1] },
		func(r *displayRotation) { r.Config.Feel[0].ID = "unknown" },
		func(r *displayRotation) { r.Config.Feel[0].ID = r.Config.Feel[1].ID },
		func(r *displayRotation) { r.Config.Feel[0].Minutes = 3 },
		func(r *displayRotation) { r.Config.FeelOptions.Transition = "invalid" },
		func(r *displayRotation) { r.Config.Profiles = []rotationEntry{{"night", 5}} },
		func(r *displayRotation) { r.Settings["general"]["ADMIN_PASSWORD"] = "secret" },
	} {
		r := sampleRotation("feel")
		mutate(&r)
		if r.valid() {
			t.Fatalf("invalid rotation accepted: %#v", r)
		}
	}
}

func TestSavedRotationLifecycle(t *testing.T) {
	path := filepath.Join(t.TempDir(), "display-profiles.json")
	profiles := newDisplayProfiles(path)
	profiles.data["night"] = sampleProfile()
	profiles.data["day"] = displayPreferences{"general": {"theme": "light"}}
	a, cookie := testAdmin(t)
	live := &store{firewalls: []firewallConfig{{id: 1, name: "Home"}, {id: 2, name: "Backup"}}}
	live.initFirewallViews()
	demo := newDemoStore()
	demo.demo.Paused = true
	mux := http.NewServeMux()
	applicationRoutes(mux, live, demo, nil, nil, a, profiles)
	request := func(method, url, body string, auth, header bool, origin string) *httptest.ResponseRecorder {
		r := httptest.NewRequest(method, "http://example.test"+url, strings.NewReader(body))
		if auth {
			r.AddCookie(cookie)
		}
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
	command := func(action, id string, rotation displayRotation) string {
		b, _ := json.Marshal(map[string]any{"action": action, "id": id, "rotation": rotation})
		return string(b)
	}
	const api = "/api/display-rotations"
	withTree := sampleRotation("feel")
	withTree.Config.Feel = append(withTree.Config.Feel, rotationEntry{"threat-tree", 5})
	withTree.Settings["situationroom"]["feel"] = "threat-tree"
	body := command("create", "tv", withTree)
	for _, tc := range []struct {
		auth, header bool
		origin       string
		code         int
	}{{false, true, "", 401}, {true, false, "", 403}, {true, true, "http://evil.test", 403}, {true, true, "", 204}, {true, true, "", 409}} {
		w := request("POST", api, body, tc.auth, tc.header, tc.origin)
		if w.Code != tc.code {
			t.Fatal(tc, w.Code, w.Body.String())
		}
	}
	if w := request("GET", api, "", false, false, ""); w.Code != 401 {
		t.Fatal(w.Code)
	}
	if w := request("GET", api, "", true, false, ""); w.Code != 200 || w.Body.String() != "[{\"id\":\"tv\"}]\n" {
		t.Fatal(w.Code, w.Body.String())
	}
	if info, err := os.Stat(profiles.rotations.path); err != nil || info.Mode().Perm() != 0600 {
		t.Fatal(info, err)
	}
	if r, code := newDisplayProfiles(path).rotations.lookup("tv"); code != 200 || r.Config.FeelOptions.Transition != "fade" || len(r.Config.Feel) != 3 || r.Config.Feel[2].ID != "threat-tree" || r.Settings["situationroom"]["feel"] != "threat-tree" {
		t.Fatal(r, code)
	}
	for _, source := range []string{"0", "1", "2", "demo"} {
		w := request("GET", "/?view=situationroom&source="+source+"&rotation=tv", "", false, false, "")
		if w.Code != 200 || w.Header().Get("Set-Cookie") != "" || !strings.Contains(w.Body.String(), `data-rotation-name="tv"`) || !strings.Contains(w.Body.String(), `data-rotation-config="`) || !strings.Contains(w.Body.String(), `data-rotation-settings="`) || !strings.Contains(w.Body.String(), "threat-tree") {
			t.Fatal(source, w.Code)
		}
	}
	for _, tc := range []struct {
		query string
		code  int
	}{{"view=dashboard&rotation=tv", 400}, {"view=situationroom&rotation=tv&settings=night", 400}, {"view=situationroom&rotation=tv&rotation=tv", 400}, {"view=situationroom&rotation=../bad", 400}, {"view=situationroom&rotation=missing", 404}} {
		if w := request("GET", "/?"+tc.query, "", false, false, ""); w.Code != tc.code {
			t.Fatal(tc, w.Code)
		}
	}
	if w := request("POST", api, command("replace", "tv", sampleRotation("profiles")), true, true, ""); w.Code != 204 {
		t.Fatal(w.Code, w.Body.String())
	}
	for _, tc := range []struct{ order, result, profile string }{{"missing,day,night", "ready", "day"}, {"day,night,other", "unavailable", ""}, {"day,day,night", "unavailable", ""}} {
		w := request("GET", "/?view=situationroom&source=demo&rotation=tv&rotation-profiles="+tc.order, "", false, false, "")
		page := w.Body.String()
		if w.Code != 200 || !strings.Contains(page, `data-rotation-result="`+tc.result+`"`) || !strings.Contains(page, `data-rotation-name="tv"`) {
			t.Fatal(tc, w.Code)
		}
		if tc.profile != "" && !strings.Contains(page, `data-display-profile="`+tc.profile+`"`) || tc.profile == "" && strings.Contains(page, `data-display-profile="`) {
			t.Fatal(tc)
		}
	}
	delete(profiles.data, "night")
	if w := request("GET", "/?view=situationroom&source=demo&rotation=tv&rotation-profiles=day,night,missing", "", false, false, ""); !strings.Contains(w.Body.String(), `data-rotation-result="unavailable"`) {
		t.Fatal("missing-profile fallback")
	}
	if !demo.snapshot().Demo.Paused {
		t.Fatal("rotation changed Demo")
	}
	if w := request("POST", api, `{"action":"delete","id":"tv"}`, true, true, ""); w.Code != 204 {
		t.Fatal(w.Code)
	}
	if _, code := newDisplayProfiles(path).rotations.lookup("tv"); code != 404 {
		t.Fatal(code)
	}
	if _, code := profiles.lookup("day"); code != 200 {
		t.Fatal("rotation deleted profile")
	}
	if w := request("GET", "/?view=situationroom&source=0&rotation=tv", "", false, false, ""); w.Code != 404 {
		t.Fatal(w.Code)
	}
}

func TestSavedRotationStorageFailure(t *testing.T) {
	path := filepath.Join(t.TempDir(), "display-rotations.json")
	bad := []byte(`{"version":99,"rotations":{}}`)
	if err := os.WriteFile(path, bad, 0600); err != nil {
		t.Fatal(err)
	}
	store := newDisplayRotations(path)
	if _, code := store.lookup("tv"); code != 503 {
		t.Fatal(code)
	}
	body, _ := json.Marshal(map[string]any{"action": "create", "id": "tv", "rotation": sampleRotation("feel")})
	change := func(payload string) int {
		r := httptest.NewRequest("POST", "/api/display-rotations", strings.NewReader(payload))
		r.Header.Set("X-ThreatMap-Profiles", "1")
		w := httptest.NewRecorder()
		store.change(w, r)
		return w.Code
	}
	if code := change(string(body)); code != 503 {
		t.Fatal(code)
	}
	if raw, err := os.ReadFile(path); err != nil || string(raw) != string(bad) {
		t.Fatal("damaged file was overwritten", err)
	}
	if code := change(strings.Repeat(" ", maxDisplayProfileRequest) + string(body)); code != 400 {
		t.Fatal(code)
	}
	if err := os.Remove(path); err != nil {
		t.Fatal(err)
	}
	store = newDisplayRotations(path)
	for i := 0; i < maxDisplayRotations; i++ {
		id := strings.Repeat("a", i+1)
		store.data[id] = sampleRotation("feel")
	}
	if code := change(string(body)); code != 409 {
		t.Fatal(code)
	}
}
