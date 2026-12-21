// SPDX-FileCopyrightText: 2026 raffe1234
// SPDX-License-Identifier: AGPL-3.0-or-later

package main

import (
	"net/http"
	"net/http/httptest"
	"net/url"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

const testAdminPassword = "synthetic-test-password"

func unprotectedAdmin(t *testing.T) *adminAuth {
	t.Helper()
	a, e := readAdminAuth(func(string) string { return "" })
	if e != nil {
		t.Fatal(e)
	}
	return a
}
func configuredAdmin(t *testing.T) *adminAuth {
	t.Helper()
	a, e := readAdminAuth(func(k string) string {
		if k == "ADMIN_PASSWORD" {
			return testAdminPassword
		}
		return ""
	})
	if e != nil {
		t.Fatal(e)
	}
	return a
}
func adminLoginRequest(password, origin string) *http.Request {
	r := httptest.NewRequest("POST", "http://example.test/admin/login?next=demo", strings.NewReader(url.Values{"password": {password}}.Encode()))
	r.Header.Set("Content-Type", "application/x-www-form-urlencoded")
	if origin != "" {
		r.Header.Set("Origin", origin)
	}
	return r
}
func testAdmin(t *testing.T) (*adminAuth, *http.Cookie) {
	t.Helper()
	a := configuredAdmin(t)
	w := httptest.NewRecorder()
	a.login(w, adminLoginRequest(testAdminPassword, "http://example.test"))
	if w.Code != 303 || len(w.Result().Cookies()) != 1 {
		t.Fatal(w.Code, w.Body.String())
	}
	return a, w.Result().Cookies()[0]
}

func TestAdminConfig(t *testing.T) {
	file := filepath.Join(t.TempDir(), "password")
	if err := os.WriteFile(file, []byte(testAdminPassword+"\r\n"), 0600); err != nil {
		t.Fatal(err)
	}
	for _, tc := range []struct {
		password, file string
		enabled, fail  bool
	}{
		{"", "", false, false}, {testAdminPassword, "", true, false}, {"short", "", true, false}, {strings.Repeat("a", 129), "", true, false}, {strings.Repeat(" ", 12), "", true, false}, {"", file, true, false}, {testAdminPassword, file, false, true}, {"", file + "missing", false, true},
	} {
		env := map[string]string{"ADMIN_PASSWORD": tc.password, "ADMIN_PASSWORD_FILE": tc.file}
		a, e := readAdminAuth(func(k string) string { return env[k] })
		if (e != nil) != tc.fail || e == nil && a.enabled != tc.enabled {
			t.Fatal(tc.enabled, tc.fail, e)
		}
	}
}

func TestAdminRouteBoundary(t *testing.T) {
	a := configuredAdmin(t)
	live, demo := &store{}, newDemoStore()
	demo.demo.Paused = true
	mux := http.NewServeMux()
	applicationRoutes(mux, live, demo, nil, nil, a, nil)
	request := func(method, path, body string, cookie *http.Cookie, origin string) *httptest.ResponseRecorder {
		r := httptest.NewRequest(method, "http://example.test"+path, strings.NewReader(body))
		if cookie != nil {
			r.AddCookie(cookie)
		}
		if origin != "" {
			r.Header.Set("Origin", origin)
		}
		r.Header.Set("X-ThreatMap-Demo", "1")
		w := httptest.NewRecorder()
		mux.ServeHTTP(w, r)
		return w
	}
	for _, p := range []string{"/", "/?view=live", "/?view=demo", "/?view=situationroom&source=live", "/?view=situationroom&source=demo", "/api/live/events", "/api/demo/events", "/api/events", "/api/status"} {
		if w := request("GET", p, "", nil, ""); w.Code != 200 {
			t.Fatal(p, w.Code)
		}
	}
	for _, p := range []string{"/api/settings", "/api/%73ettings"} {
		if w := request("GET", p, "", nil, ""); w.Code != 401 || w.Header().Get("Cache-Control") != "no-store" {
			t.Fatal(p, w.Code)
		}
	}
	if w := request("HEAD", "/api/settings", "", nil, ""); w.Code != 401 {
		t.Fatal(w.Code)
	}
	if w := request("GET", "/?view=settings", "", nil, ""); w.Code != 303 || strings.Contains(w.Body.String(), "Protected networks") {
		t.Fatal(w.Code)
	}
	if w := request("GET", "/?view=demo", "", nil, ""); strings.Contains(w.Body.String(), `id="demo-controls"`) {
		t.Fatal("viewer marked admin")
	}
	cmd := `{"action":"resume"}`
	if w := request("POST", "/api/demo/control", cmd, nil, ""); w.Code != 401 || !demo.snapshot().Demo.Paused {
		t.Fatal(w.Code)
	}
	forged := &http.Cookie{Name: adminCookie, Value: strings.Repeat("a", 64)}
	if w := request("POST", "/api/demo/control", cmd, forged, ""); w.Code != 401 {
		t.Fatal(w.Code)
	}
	login := httptest.NewRecorder()
	mux.ServeHTTP(login, adminLoginRequest(testAdminPassword, "http://example.test"))
	if login.Code != 303 {
		t.Fatal(login.Code)
	}
	cookie := login.Result().Cookies()[0]
	if !cookie.HttpOnly || cookie.SameSite != http.SameSiteStrictMode || cookie.Path != "/" || cookie.Secure || cookie.MaxAge != 43200 {
		t.Fatal("unexpected cookie attributes")
	}
	if w := request("GET", "/api/settings", "", cookie, ""); w.Code != 200 {
		t.Fatal(w.Code)
	}
	if w := request("GET", "/?view=settings", "", cookie, ""); w.Code != 200 || !strings.Contains(w.Body.String(), "Sign out of Admin") {
		t.Fatal(w.Code)
	}
	if w := request("GET", "/?view=settings", "", cookie, ""); !strings.Contains(w.Body.String(), `id="demo-controls"`) {
		t.Fatal("admin controls unavailable")
	}
	if w := request("POST", "/api/demo/control", cmd, cookie, "http://evil.test"); w.Code != 403 || !demo.snapshot().Demo.Paused {
		t.Fatal(w.Code)
	}
	if w := request("POST", "/api/demo/control", cmd, cookie, "http://example.test"); w.Code != 204 || demo.snapshot().Demo.Paused {
		t.Fatal(w.Code)
	}
	if w := request("POST", "/admin/logout", "", cookie, "http://evil.test"); w.Code != 403 {
		t.Fatal(w.Code)
	}
	if w := request("POST", "/admin/logout", "", cookie, "http://example.test"); w.Code != 303 || w.Result().Cookies()[0].MaxAge != -1 {
		t.Fatal(w.Code)
	}
	if w := request("GET", "/api/settings", "", cookie, ""); w.Code != 401 {
		t.Fatal("logout did not revoke session")
	}
}

func TestAdminLoginLimitsAndExpiry(t *testing.T) {
	a := configuredAdmin(t)
	now := time.Now()
	a.now = func() time.Time { return now }
	send := func(password, origin string) *httptest.ResponseRecorder {
		w := httptest.NewRecorder()
		a.login(w, adminLoginRequest(password, origin))
		return w
	}
	for _, o := range []string{"", "null", "http://evil.test", "https://example.test"} {
		if w := send(testAdminPassword, o); w.Code != 403 {
			t.Fatal(o, w.Code)
		}
	}
	for i := 0; i < adminBurst; i++ {
		if w := send("incorrect-password", "http://example.test"); w.Code != 401 {
			t.Fatal(w.Code)
		}
	}
	if w := send(testAdminPassword, "http://example.test"); w.Code != 429 {
		t.Fatal(w.Code)
	}
	now = now.Add(adminRefill)
	w := send(testAdminPassword, "http://example.test")
	if w.Code != 303 {
		t.Fatal(w.Code)
	}
	r := httptest.NewRequest("GET", "/api/settings", nil)
	r.AddCookie(w.Result().Cookies()[0])
	if !a.allowed(r) {
		t.Fatal("valid session rejected")
	}
	now = now.Add(adminLifetime)
	if a.allowed(r) {
		t.Fatal("expired session accepted")
	}
}

func TestAdminUnprotectedAndSessionCap(t *testing.T) {
	a := unprotectedAdmin(t)
	w := httptest.NewRecorder()
	a.login(w, adminLoginRequest(testAdminPassword, "http://example.test"))
	if w.Code != 403 || len(w.Result().Cookies()) != 0 {
		t.Fatal(w.Code)
	}
	a = configuredAdmin(t)
	now := time.Now()
	a.now = func() time.Time { return now }
	for i := 0; i < adminMaxSessions; i++ {
		w = httptest.NewRecorder()
		a.login(w, adminLoginRequest(testAdminPassword, "http://example.test"))
		if w.Code != 303 {
			t.Fatal(i, w.Code)
		}
		now = now.Add(adminRefill)
	}
	w = httptest.NewRecorder()
	a.login(w, adminLoginRequest(testAdminPassword, "http://example.test"))
	if w.Code != 503 || len(a.sessions) != adminMaxSessions {
		t.Fatal(w.Code, len(a.sessions))
	}
	now = now.Add(adminLifetime)
	w = httptest.NewRecorder()
	a.login(w, adminLoginRequest(testAdminPassword, "http://example.test"))
	if w.Code != 303 || len(a.sessions) != 1 {
		t.Fatal(w.Code, len(a.sessions))
	}
}

func TestAdminUserSelectedPasswords(t *testing.T) {
	for _, password := range []string{"x", "  ", "å!", strings.Repeat("界 &", 400)} {
		a, err := readAdminAuth(func(k string) string {
			if k == "ADMIN_PASSWORD" {
				return password
			}
			return ""
		})
		if err != nil || !a.enabled {
			t.Fatal("configured password rejected", err)
		}
		w := httptest.NewRecorder()
		a.login(w, adminLoginRequest(password, "http://example.test"))
		if w.Code != 303 || len(w.Result().Cookies()) != 1 {
			t.Fatal("login failed", w.Code)
		}
	}
}

func TestAdminOpenRoutes(t *testing.T) {
	a := unprotectedAdmin(t)
	demo := newDemoStore()
	demo.demo.Paused = true
	mux := http.NewServeMux()
	applicationRoutes(mux, nil, demo, nil, nil, a, nil)
	request := func(method, path, body, origin, header string) *httptest.ResponseRecorder {
		r := httptest.NewRequest(method, "http://example.test"+path, strings.NewReader(body))
		if origin != "" {
			r.Header.Set("Origin", origin)
		}
		if header != "" {
			r.Header.Set("X-ThreatMap-Demo", header)
		}
		w := httptest.NewRecorder()
		mux.ServeHTTP(w, r)
		return w
	}
	if w := request("GET", "/?view=settings", "", "", ""); w.Code != 200 || !strings.Contains(w.Body.String(), "No Admin password is configured") || strings.Contains(w.Body.String(), "Sign out of Admin") {
		t.Fatal("settings", w.Code)
	}
	if w := request("GET", "/api/settings", "", "", ""); w.Code != 200 {
		t.Fatal(w.Code)
	}
	if w := request("GET", "/?view=settings", "", "", ""); w.Code != 200 || !strings.Contains(w.Body.String(), `id="demo-controls"`) {
		t.Fatal("demo", w.Code)
	}
	cmd := `{"action":"resume"}`
	if w := request("POST", "/api/demo/control", cmd, "http://evil.test", "1"); w.Code != 403 || !demo.snapshot().Demo.Paused {
		t.Fatal("origin", w.Code)
	}
	if w := request("POST", "/api/demo/control", cmd, "", ""); w.Code != 403 || !demo.snapshot().Demo.Paused {
		t.Fatal("header", w.Code)
	}
	if w := request("POST", "/api/demo/control", cmd, "http://example.test", "1"); w.Code != 204 || demo.snapshot().Demo.Paused {
		t.Fatal("resume", w.Code)
	}
}

func TestAdminPasswordFileOptional(t *testing.T) {
	file := filepath.Join(t.TempDir(), "password")
	get := func(k string) string {
		if k == "ADMIN_PASSWORD_FILE" {
			return file
		}
		return ""
	}
	for _, password := range []string{"", "x", strings.Repeat("å &", 400)} {
		if err := os.WriteFile(file, []byte(password+"\r\n"), 0600); err != nil {
			t.Fatal(err)
		}
		a, err := readAdminAuth(get)
		if err != nil || a.enabled != (password != "") {
			t.Fatal("file mode", err)
		}
		if a.enabled {
			w := httptest.NewRecorder()
			a.login(w, adminLoginRequest(password, "http://example.test"))
			if w.Code != 303 {
				t.Fatal(w.Code)
			}
		}
	}
}
