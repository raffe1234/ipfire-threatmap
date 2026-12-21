// SPDX-FileCopyrightText: 2026 raffe1234
// SPDX-License-Identifier: AGPL-3.0-or-later

package main

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"testing"
)

func TestSettingsReadOnlyAndIsolation(t *testing.T) {
	live, demo := &store{receiver: receiverSettings{Port: 1514, WAN: "red0"}}, newDemoStore()
	demo.demo.Paused = true
	live.addTest(testDrop, "red0")
	mux := http.NewServeMux()
	admin, cookie := testAdmin(t)
	applicationRoutes(mux, live, demo, nil, nil, admin, nil)
	w := httptest.NewRecorder()
	r := httptest.NewRequest("GET", "/api/settings", nil)
	r.AddCookie(cookie)
	mux.ServeHTTP(w, r)
	var d struct {
		buildIdentity
		Live, Demo settingsSource
	}
	if err := json.Unmarshal(w.Body.Bytes(), &d); err != nil {
		t.Fatal(err)
	}
	if w.Code != 200 || d.buildIdentity != currentBuild() || d.Live.Receiver.Port != 1514 || !d.Live.Status.UDPListening || d.Live.History.Enabled || d.Demo.Receiver != nil || d.Demo.GeoIP != nil || d.Demo.Status.Paused == nil || !*d.Demo.Status.Paused {
		t.Fatal(w.Body.String())
	}
	if d.Live.Generator != nil || d.Demo.Generator == nil || !d.Demo.Generator.Paused || d.Demo.Generator.Speed != "normal" {
		t.Fatal("wrong generator snapshot", w.Body.String())
	}
	if strings.Contains(w.Body.String(), `"country"`) || strings.Contains(w.Body.String(), "events") || strings.Contains(w.Body.String(), "session") || strings.Contains(w.Body.String(), "/history") {
		t.Fatal("unexpected private fields")
	}
	w = httptest.NewRecorder()
	mux.ServeHTTP(w, httptest.NewRequest("POST", "/api/settings", strings.NewReader("{}")))
	if w.Code != 405 {
		t.Fatal(w.Code)
	}
	if !demo.demo.Paused || live.total != 1 {
		t.Fatal("settings changed source")
	}
	if sourceSettings(nil, true).History != nil {
		t.Fatal("disabled source has history")
	}
}

func TestSettingsStorageSizeAndHealth(t *testing.T) {
	h := &history{cfg: historyConfig{dir: t.TempDir(), days: 7, maxRows: 100, demo: true}}
	if err := os.WriteFile(h.cfg.path(), []byte("abc"), 0600); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(h.cfg.path()+"-wal", []byte("12345"), 0600); err != nil {
		t.Fatal(err)
	}
	h.dropped.Store(3)
	h.pending.Store(2)
	h.failed.Store(true)
	s := h.settingsStatus()
	if s.Bytes == nil || *s.Bytes != 8 || s.Dropped != 3 || s.Pending != 2 || !s.WriteError || s.RetentionDays != 7 || s.MaxRows != 100 {
		t.Fatal(s)
	}
	if err := os.Remove(h.cfg.path()); err != nil {
		t.Fatal(err)
	}
	if h.settingsStatus().Bytes != nil {
		t.Fatal("missing database reported zero")
	}
}

func TestSettingsPageNavigation(t *testing.T) {
	mux := http.NewServeMux()
	applicationRoutes(mux, &store{}, newDemoStore(), nil, nil, unprotectedAdmin(t), nil)
	for _, view := range []string{"settings", "demo", "live"} {
		w := httptest.NewRecorder()
		mux.ServeHTTP(w, httptest.NewRequest("GET", "/?view="+view, nil))
		body := w.Body.String()
		if w.Code != 200 || (strings.Count(body, `id="demo-controls"`) == 1) != (view == "settings") || (strings.Count(body, `src="/assets/demo-controls.js"`) == 1) != (view == "settings") {
			t.Fatal("missing or duplicate controls", view)
		}
		if strings.Contains(body, `id="demo-country"`) || (view == "settings" && (!strings.Contains(body, `id="demo-speed"`) || !strings.Contains(body, `id="demo-reset"`) || !strings.Contains(body, `id="demo-pause"`))) {
			t.Fatal("wrong Demo generator controls", view)
		}
		if view != "settings" && !strings.Contains(body, `id="map-destination"`) {
			t.Fatal("missing destination selection", view)
		}
		if view != "settings" {
			if !strings.Contains(body, `href="?view=settings#dashboard"`) {
				t.Fatal("wrong display settings link", view)
			}
			continue
		}
		for _, key := range []string{"general", "dashboard", "situation-room", "display-profiles", "storage", "system", "setup", "about"} {
			if strings.Count(body, `href="#`+key+`"`) < 1 || strings.Count(body, `class="settings-card" id="`+key+`"`) != 1 {
				t.Fatal("missing page or link", key)
			}
		}
		for id, path := range map[string]string{
			"general": "USER-GUIDE.md#general", "dashboard": "USER-GUIDE.md#dashboard",
			"situation-room": "USER-GUIDE.md#situation-room", "display-profiles": "USER-GUIDE.md#display-profiles",
			"storage": "USER-GUIDE.md#data--storage", "system": "USER-GUIDE.md#system-status",
			"setup": "INSTALL.md",
		} {
			_, section, ok := strings.Cut(body, `class="settings-card" id="`+id+`"`)
			heading := strings.SplitN(section, "</h2>", 2)[0]
			if !ok || !strings.Contains(heading, `class="help-link" href="https://github.com/raffe1234/ipfire-threatmap/blob/main/docs/`+path+`" target="_blank" rel="noopener noreferrer"`) ||
				!strings.Contains(heading, "help (opens in a new tab)") || !strings.Contains(heading, ">?</a>") {
				t.Fatalf("missing accessible contextual help for %s", id)
			}
		}
		_, about, ok := strings.Cut(body, `class="settings-card" id="about"`)
		if !ok || !strings.Contains(strings.Split(about, "</section>")[0], "Supported protection sources") {
			t.Fatal("missing supported protection sources")
		}
	}
}
