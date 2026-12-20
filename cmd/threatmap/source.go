// SPDX-FileCopyrightText: 2026 raffe1234
// SPDX-License-Identifier: AGPL-3.0-or-later

package main

import (
	"net/http"
	"os"
)

// sourceHandler offers the fixed build-time source archive, not runtime files.
func sourceHandler(path string) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		f, err := os.Open(path)
		if err != nil {
			http.Error(w, "Build source archive unavailable. See the project repository or contact this instance's operator for its corresponding source.", http.StatusNotFound)
			return
		}
		defer f.Close()
		info, err := f.Stat()
		if err != nil || !info.Mode().IsRegular() {
			http.NotFound(w, r)
			return
		}
		w.Header().Set("Content-Type", "application/gzip")
		w.Header().Set("Content-Disposition", `attachment; filename="ipfire-threatmap-source.tar.gz"`)
		w.Header().Set("Cache-Control", "no-cache")
		http.ServeContent(w, r, "ipfire-threatmap-source.tar.gz", info.ModTime(), f)
	})
}
