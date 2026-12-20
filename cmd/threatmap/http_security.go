// SPDX-FileCopyrightText: 2026 raffe1234
// SPDX-License-Identifier: AGPL-3.0-or-later

package main

import (
	"crypto/tls"
	"fmt"
	"net"
	"net/http"
	"net/netip"
	"net/url"
	"strconv"
	"strings"
)

// Optional HTTP boundary. UDP sender filtering is independent of this policy.
type httpSecurity struct {
	networks     []netip.Prefix
	hosts        map[string]bool
	certificate  *tls.Certificate
	publicOrigin string
}

// An authority is a literal Host header (including a port, if present).
func validAuthority(host string) bool {
	if host == "" || strings.ContainsAny(host, " \t\r\n/\\?#@%") {
		return false
	}
	u, err := url.Parse("http://" + host)
	if err != nil || u.Host != host || u.Hostname() == "" || u.User != nil || u.Path != "" || u.RawQuery != "" || u.Fragment != "" {
		return false
	}
	name := u.Hostname()
	if strings.HasPrefix(host, "[") {
		ip, e := netip.ParseAddr(name)
		if e != nil || !ip.Is6() {
			return false
		}
	} else {
		for _, ch := range name {
			if !(ch >= 'a' && ch <= 'z' || ch >= 'A' && ch <= 'Z' || ch >= '0' && ch <= '9' || ch == '.' || ch == '-' || ch == '_') {
				return false
			}
		}
	}
	if port := u.Port(); port != "" {
		n, e := strconv.ParseUint(port, 10, 16)
		if e != nil || n == 0 {
			return false
		}
	} else if strings.HasSuffix(host, ":") {
		return false
	}
	return true
}

func readHTTPSecurity(get func(string) string) (httpSecurity, error) {
	var c httpSecurity
	if raw := get("HTTP_ALLOWED_NETWORKS"); raw != "" {
		for _, field := range strings.Split(raw, ",") {
			p, err := netip.ParsePrefix(strings.TrimSpace(field))
			if err != nil || p.Addr().Is4In6() || len(c.networks) >= 32 {
				return c, fmt.Errorf("HTTP_ALLOWED_NETWORKS must contain up to 32 IPv4/IPv6 CIDRs")
			}
			c.networks = append(c.networks, p.Masked())
		}
	}
	if raw := get("HTTP_ALLOWED_HOSTS"); raw != "" {
		c.hosts = make(map[string]bool)
		for _, field := range strings.Split(raw, ",") {
			host := strings.ToLower(strings.TrimSpace(field))
			if !validAuthority(host) || len(c.hosts) >= 32 {
				return c, fmt.Errorf("HTTP_ALLOWED_HOSTS must contain up to 32 literal Host values (including port when used)")
			}
			c.hosts[host] = true
		}
	}
	cert, key := get("HTTPS_CERT_FILE"), get("HTTPS_KEY_FILE")
	if (cert == "") != (key == "") {
		return c, fmt.Errorf("HTTPS_CERT_FILE and HTTPS_KEY_FILE must be configured together")
	}
	if cert != "" {
		pair, err := tls.LoadX509KeyPair(cert, key)
		if err != nil {
			return c, fmt.Errorf("cannot load HTTPS certificate and key: %w", err)
		}
		c.certificate = &pair
	}
	if raw := get("HTTP_PUBLIC_ORIGIN"); raw != "" {
		u, err := url.Parse(raw)
		if err != nil || u.Scheme != "https" || !validAuthority(u.Host) || u.User != nil || raw != "https://"+strings.ToLower(u.Host) || u.Port() == "443" || c.certificate != nil {
			return c, fmt.Errorf("HTTP_PUBLIC_ORIGIN must be an exact HTTPS origin without path, and cannot be combined with native HTTPS")
		}
		if len(c.hosts) != 0 && !c.hosts[strings.ToLower(u.Host)] {
			return c, fmt.Errorf("HTTP_PUBLIC_ORIGIN host must be in HTTP_ALLOWED_HOSTS")
		}
		c.publicOrigin = raw
		// Explicit proxy mode always restricts the Host, even without an allowlist.
		c.hosts = map[string]bool{strings.ToLower(u.Host): true}
	}
	return c, nil
}

func (c httpSecurity) allowsPeer(remote string) bool {
	if len(c.networks) == 0 {
		return true
	}
	host, _, err := net.SplitHostPort(remote)
	if err != nil {
		return false
	}
	addr, err := netip.ParseAddr(host)
	if err != nil {
		return false
	}
	addr = addr.WithZone("").Unmap()
	for _, p := range c.networks {
		if p.Contains(addr) {
			return true
		}
	}
	return false
}

func (c httpSecurity) wrap(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("X-Content-Type-Options", "nosniff")
		w.Header().Set("X-Frame-Options", "DENY")
		// Native same-origin login/logout form POSTs need a non-null Origin.
		// Suppress cross-origin referrers without suppressing that Origin.
		w.Header().Set("Referrer-Policy", "same-origin")
		w.Header().Set("Permissions-Policy", "camera=(), microphone=(), geolocation=()")
		w.Header().Set("Content-Security-Policy", "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; connect-src 'self'; img-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'")
		if !c.allowsPeer(r.RemoteAddr) {
			http.Error(w, "Network access denied", http.StatusForbidden)
			return
		}
		if !validAuthority(r.Host) || len(c.hosts) != 0 && !c.hosts[strings.ToLower(r.Host)] {
			http.Error(w, "Host not allowed", http.StatusForbidden)
			return
		}
		// Modern browsers mark cross-site fetches, including EventSource. Do not
		// block ordinary top-level links to a dashboard from another site.
		if strings.EqualFold(r.Header.Get("Sec-Fetch-Site"), "cross-site") && strings.HasPrefix(r.URL.Path, "/api/") {
			http.Error(w, "Cross-site API request denied", http.StatusForbidden)
			return
		}
		next.ServeHTTP(w, r)
	})
}

func (c httpSecurity) serve(server *http.Server) error {
	if c.certificate == nil {
		return server.ListenAndServe()
	}
	server.TLSConfig = &tls.Config{MinVersion: tls.VersionTLS12, Certificates: []tls.Certificate{*c.certificate}}
	return server.ListenAndServeTLS("", "")
}
