// SPDX-FileCopyrightText: 2026 raffe1234
// SPDX-License-Identifier: AGPL-3.0-or-later

package main

import (
	"bytes"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/raffe1234/ipfire-threatmap/web"
)

func TestSatelliteAssets(t *testing.T) {
	manifestBytes, err := web.SatelliteAssets.ReadFile("satellite/manifest.json")
	if err != nil {
		t.Fatal(err)
	}
	var manifest struct {
		Files   map[string]string
		Sources map[string]string
		Size    int
	}
	if err := json.Unmarshal(manifestBytes, &manifest); err != nil {
		t.Fatal(err)
	}
	if len(manifest.Files) != 9 || len(manifest.Sources) != 3 || manifest.Size != 1024 {
		t.Fatal("invalid satellite asset manifest")
	}
	mux := http.NewServeMux()
	registerSatelliteAssets(mux)
	for _, region := range []string{"atlantic", "americas", "asia-pacific"} {
		for _, layer := range []string{"day", "night", "cloud"} {
			name := region + "-" + layer + ".webp"
			data, err := web.SatelliteAssets.ReadFile("satellite/" + name)
			if err != nil {
				t.Fatal(err)
			}
			sum := sha256.Sum256(data)
			if len(data) < 12 || string(data[:4]) != "RIFF" || string(data[8:12]) != "WEBP" || hex.EncodeToString(sum[:]) != manifest.Files[name] {
				t.Fatalf("invalid asset %s", name)
			}
			w := httptest.NewRecorder()
			mux.ServeHTTP(w, httptest.NewRequest("GET", "/assets/satellite/"+name, nil))
			if w.Code != 200 || w.Header().Get("Content-Type") != "image/webp" || !bytes.Equal(data, w.Body.Bytes()) {
				t.Fatalf("asset route %s: %d", name, w.Code)
			}
		}
	}
	w := httptest.NewRecorder()
	mux.ServeHTTP(w, httptest.NewRequest("GET", "/assets/satellite/manifest.json", nil))
	if w.Code != 404 {
		t.Fatal("unexpected asset route")
	}
}
