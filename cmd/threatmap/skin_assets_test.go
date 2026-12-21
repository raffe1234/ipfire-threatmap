// SPDX-FileCopyrightText: 2026 raffe1234
// SPDX-License-Identifier: AGPL-3.0-or-later

package main

import (
	"bytes"
	"crypto/sha256"
	"fmt"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/raffe1234/ipfire-threatmap/web"
)

func TestSkinAssets(t *testing.T) {
	mux := http.NewServeMux()
	registerSkinAssets(mux)
	hashes := map[string]string{
		"aurora.webp":    "71836eddf5aa334361ab80e747076d25ade83269ef251ab021c3a9130b242fc0",
		"christmas.webp": "598139868a7aac3abecbb45a88a5ebca50dadafddaa3de5f9336a4c6f6d84adf",
		"winter.webp":    "fbea9149ae5b6f07c5a0b83367d0f009eb532ce2b01f8d19ee7cd9e6e2eb8634",
	}
	total := 0
	for name, hash := range hashes {
		data, err := web.SkinAssets.ReadFile("skin-art/" + name)
		if err != nil {
			t.Fatal(err)
		}
		if len(data) < 12 || len(data) > 160*1024 || string(data[:4]) != "RIFF" ||
			string(data[8:12]) != "WEBP" || fmt.Sprintf("%x", sha256.Sum256(data)) != hash {
			t.Fatalf("invalid scene asset %s", name)
		}
		total += len(data)
		w := httptest.NewRecorder()
		mux.ServeHTTP(w, httptest.NewRequest("GET", "/assets/skin-art/"+name, nil))
		if w.Code != 200 || w.Header().Get("Content-Type") != "image/webp" ||
			w.Header().Get("Cache-Control") != "no-cache" || !bytes.Equal(data, w.Body.Bytes()) {
			t.Fatalf("asset route %s: %d", name, w.Code)
		}
	}
	if total > 320*1024 {
		t.Fatalf("skin asset budget exceeded: %d", total)
	}
	for _, path := range []string{"/assets/skin-art/", "/assets/skin-art/ARTWORK.md", "/assets/skin-art/unknown.webp"} {
		w := httptest.NewRecorder()
		mux.ServeHTTP(w, httptest.NewRequest("GET", path, nil))
		if w.Code != 404 {
			t.Fatalf("unexpected asset route %s: %d", path, w.Code)
		}
	}
}
