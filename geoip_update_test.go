// SPDX-FileCopyrightText: 2026 raffe1234
// SPDX-License-Identifier: AGPL-3.0-or-later

package main

import (
	"bytes"
	"context"
	"errors"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"
)

type updateFake struct {
	created string
	closed  atomic.Bool
}

func (f *updateFake) Status() geoStatus {
	return geoStatus{Enabled: true, Verified: true, Provider: "IPFire Location", Created: f.created}
}
func (f *updateFake) Lookup(string) *locationInfo {
	if f.closed.Load() {
		panic("lookup after close")
	}
	return &locationInfo{Org: f.created}
}
func (f *updateFake) Close() { f.closed.Store(true) }
func fakeOpen(path string) (geoDatabase, error) {
	b, err := os.ReadFile(path)
	if err != nil {
		return nil, err
	}
	created := string(b)
	if _, err = time.Parse(time.RFC3339, created); err != nil {
		return nil, errors.New("invalid database")
	}
	return &updateFake{created: created}, nil
}

func TestUpdateConfig(t *testing.T) {
	for _, tc := range []struct {
		on, interval   string
		valid, enabled bool
		want           time.Duration
	}{
		{"", "", true, false, 168 * time.Hour}, {"true", "24h", true, true, 24 * time.Hour}, {"false", "720h", true, false, 720 * time.Hour}, {"true", "0", false, false, 0}, {"true", "721h", false, false, 0}, {"wrong", "", false, false, 0},
	} {
		a, d, err := updateConfig(tc.on, tc.interval)
		if (err == nil) != tc.valid || tc.valid && (a != tc.enabled || d != tc.want) {
			t.Fatalf("%+v: %v %v %v", tc, a, d, err)
		}
	}
}
func TestManagedUpdateLifecycle(t *testing.T) {
	path := filepath.Join(t.TempDir(), "location.db")
	first := "2024-01-01T00:00:00Z"
	second := "2024-01-02T00:00:00Z"
	candidate := first
	var fetchErr error
	g := newManagedGeo(path, defaultUpdateInterval, fakeOpen, func(_ context.Context, p string) error {
		if fetchErr != nil {
			return fetchErr
		}
		return os.WriteFile(p, []byte(candidate), 0600)
	})
	defer g.Close()
	if g.Status().Enabled || g.Lookup("8.8.8.8") != nil {
		t.Fatal("missing database enabled")
	}
	assertCurrent := func(want, result string) {
		t.Helper()
		s := g.Status()
		b, err := os.ReadFile(path)
		if err != nil || string(b) != want || s.Created != want || !s.Verified || s.Updates.UpdateResult != result || s.Updates.NextCheck == "" || s.Updates.LastCheck == "" || s.Updates.Updating {
			t.Fatalf("disk %q (%v), status %+v / %+v", b, err, s, s.Updates)
		}
	}
	if err := g.check(context.Background()); err != nil {
		t.Fatal(err)
	}
	assertCurrent(first, "updated")
	old := g.db.(*updateFake)
	if err := g.check(context.Background()); err != nil {
		t.Fatal(err)
	}
	assertCurrent(first, "up to date")
	if old.closed.Load() {
		t.Fatal("same version replaced")
	}
	candidate = second
	if err := g.check(context.Background()); err != nil {
		t.Fatal(err)
	}
	assertCurrent(second, "updated")
	if !old.closed.Load() {
		t.Fatal("previous database not closed")
	}
	for _, v := range []string{first, "bad signature"} {
		candidate = v
		if err := g.check(context.Background()); err == nil {
			t.Fatal("bad candidate accepted")
		}
		assertCurrent(second, "failed")
	}
	fetchErr = errors.New("network failure")
	if err := g.check(context.Background()); err == nil {
		t.Fatal("network failure not propagated")
	}
	assertCurrent(second, "failed")
	paths, err := filepath.Glob(filepath.Join(filepath.Dir(path), ".location-*"))
	if err != nil || len(paths) != 0 {
		t.Fatalf("leftover files: %v", paths)
	}
	reopened := newManagedGeo(path, defaultUpdateInterval, fakeOpen, nil)
	defer reopened.Close()
	if reopened.Status().Created != second {
		t.Fatal("database did not persist")
	}
}
func TestManagedConcurrentReaders(t *testing.T) {
	path := filepath.Join(t.TempDir(), "location.db")
	if err := os.WriteFile(path, []byte("2024-01-01T00:00:00Z"), 0600); err != nil {
		t.Fatal(err)
	}
	started, release := make(chan struct{}), make(chan struct{})
	g := newManagedGeo(path, time.Hour, fakeOpen, func(_ context.Context, p string) error {
		close(started)
		<-release
		return os.WriteFile(p, []byte("2024-01-02T00:00:00Z"), 0600)
	})
	defer g.Close()
	done := make(chan error, 1)
	go func() { done <- g.check(context.Background()) }()
	<-started
	if !g.Status().Updates.Updating || g.Lookup("8.8.8.8").Org != "2024-01-01T00:00:00Z" {
		t.Fatal("read during update failed")
	}
	var wg sync.WaitGroup
	for i := 0; i < 8; i++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			for j := 0; j < 1000; j++ {
				if g.Lookup("8.8.8.8") == nil {
					t.Error("lost database")
				}
				g.Status()
			}
		}()
	}
	close(release)
	wg.Wait()
	if err := <-done; err != nil {
		t.Fatal(err)
	}
	if g.Lookup("8.8.8.8").Org != "2024-01-02T00:00:00Z" {
		t.Fatal("live reload failed")
	}
}
func TestExpandLocation(t *testing.T) {
	if _, err := exec.LookPath("xz"); err != nil {
		t.Skip("xz unavailable")
	}
	cmd := exec.Command("xz", "-c")
	cmd.Stdin = strings.NewReader("test database")
	compressed, err := cmd.Output()
	if err != nil {
		t.Fatal(err)
	}
	var out bytes.Buffer
	if err := expandLocation(context.Background(), bytes.NewReader(compressed), &out); err != nil || out.String() != "test database" {
		t.Fatalf("expand: %q %v", out.String(), err)
	}
	if err := expandLocation(context.Background(), strings.NewReader("invalid xz"), &out); err == nil {
		t.Fatal("invalid xz accepted")
	}
	b := boundedWriter{w: &out, left: 3}
	if _, err := b.Write([]byte("1234")); err == nil {
		t.Fatal("limit ignored")
	}
}
