// SPDX-FileCopyrightText: 2026 raffe1234
// SPDX-License-Identifier: AGPL-3.0-or-later

package main

import (
	"crypto/rand"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/hex"
	"fmt"
	"net/http"
	"os"
	"strings"
	"sync"
	"time"
)

const (
	adminCookie      = "threatmap_admin"
	adminLifetime    = 12 * time.Hour
	adminMaxSessions = 32
	adminBurst       = 5
	adminRefill      = 10 * time.Second
)

// Admin authentication is optional. Without a password, administration is
// openly available on the trusted LAN. Viewer access is always anonymous.
type adminAuth struct {
	enabled        bool
	publicOrigin   string
	loginBodyLimit int64
	password       [32]byte
	mu             sync.Mutex
	sessions       map[string]time.Time
	attempts       int
	refill         time.Time
	now            func() time.Time
}

func readAdminAuth(get func(string) string) (*adminAuth, error) {
	password, file := get("ADMIN_PASSWORD"), get("ADMIN_PASSWORD_FILE")
	if file != "" {
		if password != "" {
			return nil, fmt.Errorf("set only one of ADMIN_PASSWORD and ADMIN_PASSWORD_FILE")
		}
		info, err := os.Stat(file)
		if err != nil || !info.Mode().IsRegular() {
			return nil, fmt.Errorf("ADMIN_PASSWORD_FILE must be a readable regular file")
		}
		b, err := os.ReadFile(file)
		if err != nil {
			return nil, fmt.Errorf("cannot read ADMIN_PASSWORD_FILE")
		}
		password = string(b)
		if strings.HasSuffix(password, "\n") {
			password = strings.TrimSuffix(strings.TrimSuffix(password, "\n"), "\r")
		}
	}
	a := &adminAuth{sessions: make(map[string]time.Time), attempts: adminBurst, now: time.Now}
	if password == "" {
		return a, nil
	}
	// Bound the login form by the configured password's worst-case URL encoding,
	// rather than imposing a password length policy. Keep room for short typos.
	a.loginBodyLimit = max(2048, 3*int64(len(password))+64)
	a.enabled = true
	a.password = sha256.Sum256([]byte(password))
	return a, nil
}

func (a *adminAuth) token(r *http.Request) string {
	c, err := r.Cookie(adminCookie)
	if err != nil || len(c.Value) != 64 {
		return ""
	}
	return c.Value
}

func (a *adminAuth) allowed(r *http.Request) bool {
	if !a.enabled {
		return true
	}
	token := a.token(r)
	if token == "" {
		return false
	}
	a.mu.Lock()
	defer a.mu.Unlock()
	expiry, ok := a.sessions[token]
	if !ok {
		return false
	}
	if !a.now().Before(expiry) {
		delete(a.sessions, token)
		return false
	}
	return true
}

func (a *adminAuth) require(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "no-store")
		if !a.allowed(r) {
			http.Error(w, "Admin login required", http.StatusUnauthorized)
			return
		}
		if r.Method == http.MethodPost && !a.sameOrigin(r, false) {
			http.Error(w, "Invalid origin", http.StatusForbidden)
			return
		}
		next.ServeHTTP(w, r)
	})
}

// Browser form submissions must have an exact same-origin Origin header.
// Non-browser Demo API clients may omit it but still need the session and custom header.
// Forwarded headers are deliberately not trusted. An explicit public origin
// supports a TLS-terminating reverse proxy.
func (a *adminAuth) sameOrigin(r *http.Request, required bool) bool {
	origins := r.Header.Values("Origin")
	if len(origins) == 0 {
		return !required
	}
	if a.publicOrigin != "" {
		return len(origins) == 1 && origins[0] == a.publicOrigin
	}
	scheme := "http://"
	if r.TLS != nil {
		scheme = "https://"
	}
	return len(origins) == 1 && origins[0] == scheme+r.Host
}

func adminNext(r *http.Request) string {
	if r.URL.Query().Get("next") == "demo" {
		return "demo"
	}
	return "settings"
}

func (a *adminAuth) loginPage(w http.ResponseWriter, r *http.Request, status int, message string) {
	w.Header().Set("Cache-Control", "no-store")
	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	w.WriteHeader(status)
	fmt.Fprint(w, `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Admin · IPFire ThreatMap</title><link rel="stylesheet" href="/assets/theme.css"><script src="/assets/preferences.js"></script><style>main{max-width:28rem;margin:3rem auto;padding:1rem}input,button{font:inherit;margin:.5rem 0}label{display:block}</style><main><h1>Admin login</h1><p>Viewer access does not require login. Administration is for trusted local networks only.</p>`)
	if message != "" {
		fmt.Fprint(w, "<p role=\"alert\">"+message+"</p>")
	}
	if a.enabled {
		// Submit to the current URL so the browser retains the Settings fragment.
		fmt.Fprint(w, `<form method="post"><label for="password">Admin password</label><input id="password" name="password" type="password" autocomplete="current-password" required><br><button type="submit">Sign in</button></form>`)
	} else {
		fmt.Fprint(w, `<p>No Admin password is configured. Administration is open to everyone who can reach this instance.</p>`)
	}
	fmt.Fprint(w, `<p><a href="/?view=live">Live</a> · <a href="/?view=demo">Demo</a> · <a href="/">Back to dashboard</a></p>`+informationNavigation("")+`</main></html>`)
}

func (a *adminAuth) login(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	if !a.enabled {
		a.loginPage(w, r, http.StatusForbidden, "")
		return
	}
	if !a.sameOrigin(r, true) {
		http.Error(w, "Invalid origin", http.StatusForbidden)
		return
	}
	r.Body = http.MaxBytesReader(w, r.Body, a.loginBodyLimit)
	if err := r.ParseForm(); err != nil || len(r.PostForm["password"]) != 1 {
		http.Error(w, "Invalid login request", http.StatusBadRequest)
		return
	}
	a.mu.Lock()
	now := a.now()
	if a.refill.IsZero() {
		a.refill = now
	}
	if n := int(now.Sub(a.refill) / adminRefill); n > 0 {
		a.attempts = min(adminBurst, a.attempts+n)
		a.refill = a.refill.Add(time.Duration(n) * adminRefill)
	}
	if a.attempts == 0 {
		a.mu.Unlock()
		w.Header().Set("Retry-After", "10")
		a.loginPage(w, r, http.StatusTooManyRequests, "Too many attempts. Try again shortly.")
		return
	}
	a.attempts--
	candidate := sha256.Sum256([]byte(r.PostForm.Get("password")))
	if subtle.ConstantTimeCompare(candidate[:], a.password[:]) != 1 {
		a.mu.Unlock()
		a.loginPage(w, r, http.StatusUnauthorized, "Incorrect password.")
		return
	}
	for token, expiry := range a.sessions {
		if !now.Before(expiry) {
			delete(a.sessions, token)
		}
	}
	delete(a.sessions, a.token(r))
	if len(a.sessions) >= adminMaxSessions {
		a.mu.Unlock()
		a.loginPage(w, r, http.StatusServiceUnavailable, "Too many admin sessions. Sign out of another session or wait for expiry.")
		return
	}
	var raw [32]byte
	if _, err := rand.Read(raw[:]); err != nil {
		a.mu.Unlock()
		http.Error(w, "Cannot create session", http.StatusServiceUnavailable)
		return
	}
	token := hex.EncodeToString(raw[:])
	a.sessions[token] = now.Add(adminLifetime)
	a.mu.Unlock()
	http.SetCookie(w, &http.Cookie{Name: adminCookie, Value: token, Path: "/", HttpOnly: true, Secure: r.TLS != nil || a.publicOrigin != "", SameSite: http.SameSiteStrictMode, MaxAge: int(adminLifetime / time.Second)})
	http.Redirect(w, r, "/?view="+adminNext(r), http.StatusSeeOther)
}

func (a *adminAuth) logout(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	if !a.sameOrigin(r, true) {
		http.Error(w, "Invalid origin", http.StatusForbidden)
		return
	}
	a.mu.Lock()
	delete(a.sessions, a.token(r))
	a.mu.Unlock()
	http.SetCookie(w, &http.Cookie{Name: adminCookie, Path: "/", HttpOnly: true, Secure: r.TLS != nil || a.publicOrigin != "", SameSite: http.SameSiteStrictMode, MaxAge: -1})
	http.Redirect(w, r, "/", http.StatusSeeOther)
}

func (a *adminAuth) routes(mux *http.ServeMux) {
	mux.HandleFunc("GET /admin/login", func(w http.ResponseWriter, r *http.Request) {
		if a.allowed(r) {
			w.Header().Set("Cache-Control", "no-store")
			http.Redirect(w, r, "/?view="+adminNext(r), http.StatusSeeOther)
			return
		}
		a.loginPage(w, r, http.StatusOK, "")
	})
	mux.HandleFunc("POST /admin/login", a.login)
	mux.HandleFunc("POST /admin/logout", a.logout)
}
