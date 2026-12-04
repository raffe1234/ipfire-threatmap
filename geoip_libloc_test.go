//go:build libloc && cgo

package main

import (
	"os"
	"path/filepath"
	"testing"
)

func TestNativeRejectInvalidDatabase(t *testing.T) {
	p := filepath.Join(t.TempDir(), "invalid.db")
	if _, err := openGeoIP(p); err == nil {
		t.Fatal("missing file accepted")
	}
	if err := os.WriteFile(p, make([]byte, 8192), 0600); err != nil {
		t.Fatal(err)
	}
	if _, err := openGeoIP(p); err == nil {
		t.Fatal("invalid file accepted")
	}
}
