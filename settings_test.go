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
	live.add(testDrop, "red0")
	mux := http.NewServeMux()
	admin, cookie := testAdmin(t)
	applicationRoutes(mux, live, demo, nil, nil, admin)
	w := httptest.NewRecorder()
	r := httptest.NewRequest("GET", "/api/settings", nil)
	r.AddCookie(cookie)
	mux.ServeHTTP(w, r)
	var d struct {
		Patch      string
		Live, Demo settingsSource
	}
	if err := json.Unmarshal(w.Body.Bytes(), &d); err != nil {
		t.Fatal(err)
	}
	if w.Code != 200 || d.Patch != developmentPatch || d.Live.Receiver.Port != 1514 || !d.Live.Status.UDPListening || d.Live.History.Enabled || d.Demo.Receiver != nil || d.Demo.GeoIP != nil || d.Demo.Status.Paused == nil || !*d.Demo.Status.Paused {
		t.Fatal(w.Body.String())
	}
	if strings.Contains(w.Body.String(), "events") || strings.Contains(w.Body.String(), "session") || strings.Contains(w.Body.String(), "/history") {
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
