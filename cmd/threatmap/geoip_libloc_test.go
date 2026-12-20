// SPDX-FileCopyrightText: 2026 raffe1234
// SPDX-License-Identifier: AGPL-3.0-or-later

//go:build libloc && cgo

package main

import (
	"context"
	"io"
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

// CI supplies the actual signed database after building the final runtime image.
func TestNativeManagedBootstrap(t *testing.T) {
	source := os.Getenv("THREATMAP_TEST_LOCATION_DB")
	if source == "" {
		t.Skip("signed database fixture not supplied")
	}
	path := filepath.Join(t.TempDir(), "location.db")
	invalid := false
	fetch := func(_ context.Context, dest string) error {
		if invalid {
			return os.WriteFile(dest, make([]byte, 8192), 0600)
		}
		in, err := os.Open(source)
		if err != nil {
			return err
		}
		defer in.Close()
		out, err := os.OpenFile(dest, os.O_WRONLY|os.O_TRUNC, 0600)
		if err != nil {
			return err
		}
		defer out.Close()
		if _, err = io.Copy(out, in); err != nil {
			return err
		}
		return out.Close()
	}
	// A local source build can supply the public verification key from the
	// same upstream archive without installing it into the host filesystem.
	// CI leaves this unset and tests the actual packaged key.
	open := openGeoIP
	if key := os.Getenv("THREATMAP_TEST_LOCATION_KEY"); key != "" {
		open = func(path string) (geoDatabase, error) { return openNativeGeo(path, key) }
	}
	g := newManagedGeo(path, defaultUpdateInterval, open, fetch)
	defer g.Close()
	if err := g.check(context.Background()); err != nil {
		t.Fatal(err)
	}
	before := g.Status()
	if !before.Verified || before.Updates.UpdateResult != "updated" {
		t.Fatal(before)
	}
	for _, ip := range []string{"8.8.8.8", "2001:4860:4860::8888"} {
		if got := g.Lookup(ip); got == nil || got.ASN == 0 {
			t.Fatalf("no ASN for %s", ip)
		}
	}
	if err := g.check(context.Background()); err != nil {
		t.Fatal(err)
	}
	invalid = true
	if err := g.check(context.Background()); err == nil {
		t.Fatal("invalid candidate accepted")
	}
	if got := g.Status(); got.Created != before.Created || !got.Verified || got.Updates.UpdateResult != "failed" {
		t.Fatal(got)
	}
	if got := g.Lookup("8.8.8.8"); got == nil || got.ASN == 0 {
		t.Fatal("lost active database")
	}
}
