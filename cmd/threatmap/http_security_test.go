// SPDX-FileCopyrightText: 2026 raffe1234
// SPDX-License-Identifier: AGPL-3.0-or-later

package main

import (
	"crypto/x509"
	"encoding/pem"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func httpConfig(t *testing.T, env map[string]string) httpSecurity {
	t.Helper()
	c, e := readHTTPSecurity(func(k string) string { return env[k] })
	if e != nil {
		t.Fatal(e)
	}
	return c
}

func TestHTTPBoundary(t *testing.T) {
	c := httpConfig(t, map[string]string{"HTTP_ALLOWED_NETWORKS": "192.0.2.0/24,2001:db8::/32", "HTTP_ALLOWED_HOSTS": "dashboard.test:8098,[2001:db8::1]:8098"})
	h := c.wrap(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { w.WriteHeader(204) }))
	for _, tc := range []struct {
		peer, host, path, site string
		code                   int
	}{
		{"192.0.2.3:1234", "dashboard.test:8098", "/api/live/events", "same-origin", 204},
		{"[::ffff:192.0.2.3]:1234", "dashboard.test:8098", "/healthz", "", 204},
		{"[2001:db8::2]:1234", "[2001:db8::1]:8098", "/source", "", 204},
		{"198.51.100.3:1234", "dashboard.test:8098", "/healthz", "", 403},
		{"invalid", "dashboard.test:8098", "/api/demo/stream", "", 403},
		{"192.0.2.3:1234", "evil.test:8098", "/api/live/events", "", 403},
		{"192.0.2.3:1234", "dashboard.test:8098", "/api/demo/stream", "cross-site", 403},
		{"192.0.2.3:1234", "dashboard.test:8098", "/", "cross-site", 204},
	} {
		r := httptest.NewRequest("GET", "http://"+tc.host+tc.path, nil)
		r.RemoteAddr = tc.peer
		r.Header.Set("X-Forwarded-For", "192.0.2.4")
		r.Header.Set("Sec-Fetch-Site", tc.site)
		w := httptest.NewRecorder()
		h.ServeHTTP(w, r)
		if w.Code != tc.code {
			t.Errorf("%+v: %d", tc, w.Code)
		}
		if !strings.Contains(w.Header().Get("Content-Security-Policy"), "script-src 'self';") || w.Header().Get("Referrer-Policy") != "same-origin" {
			t.Fatal("missing security headers")
		}
	}
}

func TestHTTPConfig(t *testing.T) {
	for _, env := range []map[string]string{
		{"HTTP_ALLOWED_NETWORKS": "192.0.2.1"}, {"HTTP_ALLOWED_NETWORKS": "192.0.2.0/24,"}, {"HTTP_ALLOWED_NETWORKS": "::ffff:192.0.2.0/120"},
		{"HTTP_ALLOWED_HOSTS": "https://example.test"}, {"HTTP_ALLOWED_HOSTS": "example.test:99999"}, {"HTTPS_CERT_FILE": "/missing"}, {"HTTPS_CERT_FILE": "/missing", "HTTPS_KEY_FILE": "/missing"},
		{"HTTP_PUBLIC_ORIGIN": "http://example.test"}, {"HTTP_PUBLIC_ORIGIN": "https://example.test/"}, {"HTTP_PUBLIC_ORIGIN": "https://example.test:443"}, {"HTTP_PUBLIC_ORIGIN": "https://example.test", "HTTP_ALLOWED_HOSTS": "other.test"},
	} {
		if _, err := readHTTPSecurity(func(k string) string { return env[k] }); err == nil {
			t.Errorf("accepted %v", env)
		}
	}
	c := httpConfig(t, nil)
	if !c.allowsPeer("198.51.100.1:1234") || c.certificate != nil {
		t.Fatal("default not plain/unrestricted")
	}
}

func TestHTTPSAdminOrigin(t *testing.T) {
	for _, proxy := range []bool{false, true} {
		a := configuredAdmin(t)
		c := httpConfig(t, nil)
		if proxy {
			c = httpConfig(t, map[string]string{"HTTP_PUBLIC_ORIGIN": "https://example.test"})
			a.publicOrigin = c.publicOrigin
		}
		mux := http.NewServeMux()
		a.routes(mux)
		h := c.wrap(mux)
		for _, origin := range []string{"http://example.test", "https://evil.test", "https://example.test"} {
			r := adminLoginRequest(testAdminPassword, origin)
			if !proxy {
				r = httptest.NewRequest("POST", "https://example.test/admin/login", r.Body)
				r.Header.Set("Content-Type", "application/x-www-form-urlencoded")
				r.Header.Set("Origin", origin)
			}
			r.Header.Set("X-Forwarded-Proto", "https")
			w := httptest.NewRecorder()
			h.ServeHTTP(w, r)
			if origin == "https://example.test" {
				if w.Code != 303 || len(w.Result().Cookies()) != 1 || !w.Result().Cookies()[0].Secure {
					t.Fatalf("proxy %v: %d %v", proxy, w.Code, w.Result().Cookies())
				}
			} else if w.Code != 403 {
				t.Fatalf("proxy %v origin %s: %d", proxy, origin, w.Code)
			}
		}
	}
}

func TestHTTPSCertificateConfig(t *testing.T) {
	fixture := httptest.NewTLSServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {}))
	defer fixture.Close()
	pair := fixture.TLS.Certificates[0]
	dir := t.TempDir()
	cert, key := filepath.Join(dir, "cert.pem"), filepath.Join(dir, "key.pem")
	raw, err := x509.MarshalPKCS8PrivateKey(pair.PrivateKey)
	if err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(cert, pem.EncodeToMemory(&pem.Block{Type: "CERTIFICATE", Bytes: pair.Certificate[0]}), 0600); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(key, pem.EncodeToMemory(&pem.Block{Type: "PRIVATE KEY", Bytes: raw}), 0600); err != nil {
		t.Fatal(err)
	}
	env := map[string]string{"HTTPS_CERT_FILE": cert, "HTTPS_KEY_FILE": key}
	c := httpConfig(t, env)
	if c.certificate == nil {
		t.Fatal("no certificate loaded")
	}
	env["HTTP_PUBLIC_ORIGIN"] = "https://example.test"
	if _, err := readHTTPSecurity(func(k string) string { return env[k] }); err == nil {
		t.Fatal("combined proxy and native TLS")
	}
	delete(env, "HTTP_PUBLIC_ORIGIN")
	if err := os.WriteFile(key, []byte("invalid"), 0600); err != nil {
		t.Fatal(err)
	}
	if _, err := readHTTPSecurity(func(k string) string { return env[k] }); err == nil {
		t.Fatal("accepted invalid key")
	}
}

// Keep the response policy compatible with native browser form submissions,
// while requiring the actual same-origin Origin on both state changes.
func TestAdminFormReferrerPolicy(t *testing.T) {
	a := configuredAdmin(t)
	mux := http.NewServeMux()
	applicationRoutes(mux, &store{}, newDemoStore(), nil, nil, a, nil)
	h := httpConfig(t, nil).wrap(mux)
	get := func(path string, cookie *http.Cookie) {
		t.Helper()
		r := httptest.NewRequest("GET", "http://example.test"+path, nil)
		if cookie != nil {
			r.AddCookie(cookie)
		}
		w := httptest.NewRecorder()
		h.ServeHTTP(w, r)
		if w.Code != 200 || w.Header().Get("Referrer-Policy") != "same-origin" {
			t.Fatalf("%s: %d policy=%q", path, w.Code, w.Header().Get("Referrer-Policy"))
		}
	}
	get("/admin/login", nil)
	for _, origin := range []string{"null", "", "http://other.test", "https://example.test"} {
		w := httptest.NewRecorder()
		h.ServeHTTP(w, adminLoginRequest(testAdminPassword, origin))
		if w.Code != 403 || len(w.Result().Cookies()) != 0 {
			t.Fatalf("invalid login origin %q: %d", origin, w.Code)
		}
	}
	w := httptest.NewRecorder()
	h.ServeHTTP(w, adminLoginRequest(testAdminPassword, "http://example.test"))
	if w.Code != 303 || len(w.Result().Cookies()) != 1 {
		t.Fatalf("login: %d", w.Code)
	}
	cookie := w.Result().Cookies()[0]
	get("/?view=settings", cookie)
	for _, origin := range []string{"null", "", "http://other.test", "https://example.test", "http://example.test"} {
		r := httptest.NewRequest("POST", "http://example.test/admin/logout", nil)
		if origin != "" {
			r.Header.Set("Origin", origin)
		}
		r.AddCookie(cookie)
		w := httptest.NewRecorder()
		h.ServeHTTP(w, r)
		want := 403
		if origin == "http://example.test" {
			want = 303
		}
		if w.Code != want {
			t.Fatalf("logout origin %q: %d", origin, w.Code)
		}
		check := httptest.NewRequest("GET", "http://example.test/api/settings", nil)
		check.AddCookie(cookie)
		status := httptest.NewRecorder()
		h.ServeHTTP(status, check)
		expected := 200
		if want == 303 {
			expected = 401
		}
		if status.Code != expected {
			t.Fatalf("session after logout origin %q: %d", origin, status.Code)
		}
	}
}
