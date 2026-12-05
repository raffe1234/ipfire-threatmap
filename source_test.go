// SPDX-FileCopyrightText: 2026 raffe1234
// SPDX-License-Identifier: AGPL-3.0-or-later

package main

import (
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"testing"
)

func TestSourceHandler(t *testing.T) {
	p := filepath.Join(t.TempDir(), "source.tar.gz")
	body := []byte{0x1f, 0x8b, 0x08, 0x00}
	if err := os.WriteFile(p, body, 0600); err != nil {
		t.Fatal(err)
	}
	mux := http.NewServeMux()
	mux.Handle("GET /source", sourceHandler(p))
	for _, method := range []string{"GET", "HEAD", "POST"} {
		w := httptest.NewRecorder()
		mux.ServeHTTP(w, httptest.NewRequest(method, "/source?path=/etc/passwd", nil))
		if method == "POST" {
			if w.Code != 405 {
				t.Fatalf("POST: %d", w.Code)
			}
			continue
		}
		if w.Code != 200 || w.Header().Get("Content-Type") != "application/gzip" || w.Header().Get("Content-Disposition") != `attachment; filename="ipfire-threatmap-source.tar.gz"` {
			t.Fatalf("%s: %d %v", method, w.Code, w.Header())
		}
		if method == "GET" && w.Body.String() != string(body) {
			t.Fatal("incorrect body")
		}
		if method == "HEAD" && w.Body.Len() != 0 {
			t.Fatal("HEAD returned body")
		}
	}
	w := httptest.NewRecorder()
	sourceHandler(p+".missing").ServeHTTP(w, httptest.NewRequest("GET", "/source", nil))
	if w.Code != 404 {
		t.Fatalf("missing archive: %d", w.Code)
	}
}
