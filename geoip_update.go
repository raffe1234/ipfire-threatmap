// SPDX-FileCopyrightText: 2026 raffe1234
// SPDX-License-Identifier: AGPL-3.0-or-later

package main

import (
	"context"
	"fmt"
	"io"
	"log"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"strconv"
	"sync"
	"time"
)

const (
	locationURL           = "https://location.ipfire.org/databases/1/location.db.xz"
	defaultUpdateInterval = 7 * 24 * time.Hour
	maxCompressed         = 32 << 20
	maxDatabase           = 128 << 20
)

type updateStatus struct {
	AutoUpdate   bool   `json:"auto_update"`
	LastCheck    string `json:"last_check,omitempty"`
	NextCheck    string `json:"next_check,omitempty"`
	LastUpdate   string `json:"last_update,omitempty"`
	Updating     bool   `json:"updating"`
	UpdateResult string `json:"update_result,omitempty"`
}

func updateConfig(enabled, interval string) (bool, time.Duration, error) {
	auto := false
	var err error
	if enabled != "" {
		auto, err = strconv.ParseBool(enabled)
		if err != nil {
			return false, 0, fmt.Errorf("GEOIP_AUTO_UPDATE must be true or false")
		}
	}
	d := defaultUpdateInterval
	if interval != "" {
		d, err = time.ParseDuration(interval)
		if err != nil || d < time.Hour || d > 30*24*time.Hour {
			return false, 0, fmt.Errorf("GEOIP_UPDATE_INTERVAL must be between 1h and 720h")
		}
	}
	return auto, d, nil
}

// A single owner serializes updates; readers hold a read lock until lookup finishes.
// A verified candidate is mapped before it replaces the old file and handle.
type managedGeo struct {
	mu       sync.RWMutex
	updateMu sync.Mutex
	db       geoDatabase
	state    updateStatus
	path     string
	interval time.Duration
	open     func(string) (geoDatabase, error)
	fetch    func(context.Context, string) error
	closed   bool
}

func newManagedGeo(path string, interval time.Duration, open func(string) (geoDatabase, error), fetch func(context.Context, string) error) *managedGeo {
	g := &managedGeo{path: path, interval: interval, open: open, fetch: fetch, state: updateStatus{AutoUpdate: true}}
	db, err := open(path)
	if err == nil {
		g.db = db
	} else {
		log.Printf("GeoIP initial database unavailable: %v; will try download", err)
	}
	return g
}
func (g *managedGeo) Lookup(ip string) *locationInfo {
	g.mu.RLock()
	defer g.mu.RUnlock()
	if g.db == nil {
		return nil
	}
	return g.db.Lookup(ip)
}
func (g *managedGeo) Status() geoStatus {
	g.mu.RLock()
	defer g.mu.RUnlock()
	s := geoStatus{Provider: "IPFire Location"}
	if g.db != nil {
		s = g.db.Status()
	}
	state := g.state
	s.Updates = &state
	return s
}
func (g *managedGeo) Close() {
	g.updateMu.Lock()
	defer g.updateMu.Unlock()
	g.mu.Lock()
	defer g.mu.Unlock()
	g.closed = true
	if g.db != nil {
		g.db.Close()
		g.db = nil
	}
}
func utcString(t time.Time) string { return t.UTC().Format(time.RFC3339) }

func (g *managedGeo) run(ctx context.Context) {
	for {
		if ctx.Err() != nil {
			return
		}
		delay := g.interval
		if err := g.check(ctx); err != nil {
			log.Printf("GeoIP update failed: %v (keeping previous database if available)", err)
			delay = min(delay, time.Hour)
		}
		timer := time.NewTimer(delay)
		select {
		case <-ctx.Done():
			timer.Stop()
			return
		case <-timer.C:
		}
	}
}
func (g *managedGeo) check(ctx context.Context) (err error) {
	g.updateMu.Lock()
	defer g.updateMu.Unlock()
	g.mu.Lock()
	if g.closed {
		g.mu.Unlock()
		return fmt.Errorf("GeoIP closed")
	}
	g.state.Updating = true
	g.state.NextCheck = ""
	g.mu.Unlock()
	result := "up to date"
	defer func() {
		g.mu.Lock()
		defer g.mu.Unlock()
		now := time.Now()
		delay := g.interval
		if err != nil {
			result = "failed"
			delay = min(delay, time.Hour)
		}
		g.state.Updating = false
		g.state.LastCheck = utcString(now)
		g.state.NextCheck = utcString(now.Add(delay))
		g.state.UpdateResult = result
		if result == "updated" {
			g.state.LastUpdate = utcString(now)
		}
	}()
	ctx, cancel := context.WithTimeout(ctx, 5*time.Minute)
	defer cancel()
	dir := filepath.Dir(g.path)
	tmp, e := os.CreateTemp(dir, ".location-candidate-*")
	if e != nil {
		return e
	}
	name := tmp.Name()
	defer os.Remove(name)
	if e = tmp.Close(); e != nil {
		return e
	}
	if e = g.fetch(ctx, name); e != nil {
		return e
	}
	candidate, e := g.open(name)
	if e != nil {
		return e
	}
	keep := false
	defer func() {
		if !keep {
			candidate.Close()
		}
	}()
	status := candidate.Status()
	created, e := time.Parse(time.RFC3339, status.Created)
	if e != nil || !status.Enabled || !status.Verified || created.After(time.Now().Add(24*time.Hour)) {
		return fmt.Errorf("candidate has invalid verification status or date")
	}
	// No network, decompression or signature verification under the reader lock.
	g.mu.Lock()
	defer g.mu.Unlock()
	if g.db != nil {
		old, e := time.Parse(time.RFC3339, g.db.Status().Created)
		if e != nil {
			return e
		}
		if created.Before(old) {
			return fmt.Errorf("refusing older GeoIP database")
		}
		if created.Equal(old) {
			return nil
		}
	}
	if e = ctx.Err(); e != nil {
		return e
	}
	if e = os.Rename(name, g.path); e != nil {
		return e
	}
	// Rename changes the inode, never truncates the file mapped by existing libloc.
	old := g.db
	g.db = candidate
	keep = true
	result = "updated"
	if old != nil {
		old.Close()
	}
	// Best effort directory sync after the atomic rename; some NAS filesystems do not support it.
	if d, e := os.Open(dir); e == nil {
		if e = d.Sync(); e != nil {
			log.Printf("GeoIP directory sync: %v", e)
		}
		d.Close()
	}
	log.Printf("GeoIP updated: %s", status.Created)
	return nil
}

// Limit both compressed and expanded bytes; xz runs only during updates.
func downloadLocation(ctx context.Context, path string) error {
	client := &http.Client{Timeout: 3 * time.Minute, CheckRedirect: func(req *http.Request, via []*http.Request) error {
		if len(via) >= 5 || req.URL.Scheme != "https" {
			return fmt.Errorf("unsafe GeoIP redirect")
		}
		return nil
	}}
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, locationURL, nil)
	if err != nil {
		return err
	}
	resp, err := client.Do(req)
	if err != nil {
		return err
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return fmt.Errorf("GeoIP download HTTP %d", resp.StatusCode)
	}
	if resp.ContentLength > maxCompressed {
		return fmt.Errorf("compressed GeoIP database too large")
	}
	compressed, err := os.CreateTemp(filepath.Dir(path), ".location-download-*")
	if err != nil {
		return err
	}
	defer os.Remove(compressed.Name())
	defer compressed.Close()
	n, err := io.Copy(compressed, io.LimitReader(resp.Body, maxCompressed+1))
	if err != nil {
		return err
	}
	if n > maxCompressed {
		return fmt.Errorf("compressed GeoIP database too large")
	}
	if _, err = compressed.Seek(0, io.SeekStart); err != nil {
		return err
	}
	out, err := os.OpenFile(path, os.O_WRONLY|os.O_TRUNC, 0600)
	if err != nil {
		return err
	}
	defer out.Close()
	if err = expandLocation(ctx, compressed, out); err != nil {
		return err
	}
	if err = out.Sync(); err != nil {
		return err
	}
	return out.Close()
}

func expandLocation(ctx context.Context, in io.Reader, out io.Writer) error {
	cmd := exec.CommandContext(ctx, "xz", "--decompress", "--stdout", "--threads=1", "--memlimit-decompress=128MiB")
	cmd.Stdin = in
	cmd.Stdout = &boundedWriter{w: out, left: maxDatabase}
	cmd.Stderr = os.Stderr
	if err := cmd.Run(); err != nil {
		return fmt.Errorf("GeoIP decompression: %w", err)
	}
	return nil
}

type boundedWriter struct {
	w    io.Writer
	left int64
}

func (b *boundedWriter) Write(p []byte) (int, error) {
	if int64(len(p)) > b.left {
		return 0, fmt.Errorf("expanded GeoIP database too large")
	}
	n, err := b.w.Write(p)
	b.left -= int64(n)
	return n, err
}
