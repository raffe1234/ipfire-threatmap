// SPDX-FileCopyrightText: 2026 raffe1234
// SPDX-License-Identifier: AGPL-3.0-or-later

package main

import (
	"encoding/json"
	"errors"
	"fmt"
	"html"
	"io"
	"log"
	"net/http"
	"os"
	"path/filepath"
	"regexp"
	"slices"
	"sort"
	"strings"
	"sync"

	"github.com/raffe1234/ipfire-threatmap/web"
)

const (
	displayProfilePath       = "/data/display-profiles.json"
	maxDisplayProfiles       = 32
	maxDisplayProfileRequest = 8192
	maxDisplayProfileFile    = 128 * 1024
)

type displayPreferences map[string]map[string]string

type displayProfileFile struct {
	Version  int                           `json:"version"`
	Profiles map[string]displayPreferences `json:"profiles"`
}

type displayProfileCommand struct {
	Action   string             `json:"action"`
	ID       string             `json:"id"`
	Settings displayPreferences `json:"settings,omitempty"`
}

type displayProfileItem struct {
	ID       string             `json:"id"`
	Settings displayPreferences `json:"settings"`
}

// A server-side allowlist, independent of client-side validation. Only display
// preferences may enter the public link payload. Scope never includes a source
// selector, server settings, credentials, history, or Demo generator controls.
var profileFields = map[string][]string{
	"general":       {"theme", "wallboardLabel", "pixelShift", "idleDimming", "dimmingStrength"},
	"dashboard":     {"destination", "animate", "rows", "period", "activityPeriod", "rateUnit", "statisticsInterval", "overviewExpanded"},
	"situationroom": {"destination", "animate", "activityPeriod", "rateUnit", "thermalDuration", "markerDuration", "briefingInterval", "dayNight", "feel", "skin", "skinStyle", "skinIntensity", "skinMotion", "skinSnow"},
}

// Only version 1 files may use the previous source-specific scopes.
var legacyProfileFields = map[string][]string{
	"general":   profileFields["general"],
	"live":      profileFields["dashboard"],
	"demo":      profileFields["dashboard"],
	"room-live": profileFields["situationroom"],
	"room-demo": profileFields["situationroom"],
}

func migrateDisplayPreferences(p displayPreferences) displayPreferences {
	next := make(displayPreferences)
	if general, ok := p["general"]; ok {
		next["general"] = general
	}
	for _, pair := range []struct{ target, live, demo string }{
		{"dashboard", "live", "demo"},
		{"situationroom", "room-live", "room-demo"},
	} {
		if fields, ok := p[pair.live]; ok {
			next[pair.target] = fields
		} else if fields, ok := p[pair.demo]; ok {
			next[pair.target] = fields
		}
	}
	return next
}

var profileValues = map[string]string{
	"theme": "original dark light system", "pixelShift": "0 1 5 10", "idleDimming": "0 1 5 15 30 60", "dimmingStrength": "10 20 30 40 50 60 70 80 90 100",
	"animate": "true false", "rows": "1 3 5 10 25 50 100", "period": "1h 24h 7d 30d", "activityPeriod": "1h 24h 7d", "rateUnit": "auto sec min hour day", "statisticsInterval": "15 30 60 300 900 2700 7200 21600 43200 86400", "overviewExpanded": "0 1 2 3 4 5 6 7 8 9 10 11 12 13 14 15",
	"thermalDuration": "0 60 300 900 1800 3600", "markerDuration": "15 30 60 300 900 1800 3600", "briefingInterval": "0 10 20 30 60", "dayNight": "off line shade", "feel": "command-center security-operations sentinel tactical threat-wall nexus threat-tree", "skin": "none aurora winter christmas", "skinStyle": "subtle medium extreme", "skinIntensity": "20 40 60 80 100", "skinMotion": "still slow", "skinSnow": "true false",
}
var profileIDPattern = regexp.MustCompile(`^[a-z0-9]+(-[a-z0-9]+)*$`)
var profileLabelPattern = regexp.MustCompile(`^[\pL\pN][\pL\pM\pN ._-]*$`)

// WorldData is an embedded, project-owned asset. Match its fixed record prefix
// rather than maintain another country list. An empty destination is valid.
var profileCountries = func() map[string]bool {
	codes := map[string]bool{"": true}
	for _, match := range regexp.MustCompile(`(?m)^\["([A-Z]{2})",`).FindAllSubmatch(web.WorldData, -1) {
		codes[string(match[1])] = true
	}
	return codes
}()

func validProfileID(id string) bool { return len(id) <= 40 && profileIDPattern.MatchString(id) }

func validDisplayPreferences(p displayPreferences) bool {
	return validDisplayPreferencesFor(p, profileFields)
}

func validDisplayPreferencesFor(p displayPreferences, schema map[string][]string) bool {
	if p == nil {
		return false
	}
	for scope, fields := range p {
		allowed, ok := schema[scope]
		if !ok || fields == nil {
			return false
		}
		for field, value := range fields {
			if !slices.Contains(allowed, field) {
				return false
			}
			switch field {
			case "destination":
				if !profileCountries[value] {
					return false
				}
			case "wallboardLabel":
				// JS uses UTF-16 length, so count supplementary characters as two.
				n := 0
				for _, c := range value {
					n++
					if c > 0xffff {
						n++
					}
				}
				if n > 10 || strings.TrimSpace(value) != value || !profileLabelPattern.MatchString(value) {
					return false
				}
			default:
				if !slices.Contains(strings.Fields(profileValues[field]), value) {
					return false
				}
			}
		}
	}
	// Missing fields in older saved profiles intentionally use application
	// defaults, never another browser's local preferences.
	return true
}

type displayProfiles struct {
	rotations *displayRotations
	mu        sync.Mutex
	path      string
	data      map[string]displayPreferences
	loadErr   error
}

func newDisplayProfiles(path string) *displayProfiles {
	p := &displayProfiles{path: path, data: make(map[string]displayPreferences)}
	p.rotations = newDisplayRotations(filepath.Join(filepath.Dir(path), "display-rotations.json"))
	p.loadErr = p.load()
	if p.loadErr != nil {
		log.Printf("Display profiles unavailable: %v", p.loadErr)
	}
	return p
}

func (p *displayProfiles) load() error {
	info, err := os.Lstat(p.path)
	if errors.Is(err, os.ErrNotExist) {
		return nil
	}
	if err != nil {
		return err
	}
	if !info.Mode().IsRegular() || info.Size() > maxDisplayProfileFile {
		return fmt.Errorf("invalid display profile file")
	}
	f, err := os.Open(p.path)
	if err != nil {
		return err
	}
	defer f.Close()
	raw, err := io.ReadAll(io.LimitReader(f, maxDisplayProfileFile+1))
	if err != nil {
		return err
	}
	if len(raw) > maxDisplayProfileFile {
		return fmt.Errorf("display profile file too large")
	}
	d := json.NewDecoder(strings.NewReader(string(raw)))
	d.DisallowUnknownFields()
	var file displayProfileFile
	if d.Decode(&file) != nil || d.Decode(new(any)) != io.EOF || (file.Version != 1 && file.Version != 2) || file.Profiles == nil || len(file.Profiles) > maxDisplayProfiles {
		return fmt.Errorf("invalid display profile file")
	}
	for id, settings := range file.Profiles {
		schema := profileFields
		if file.Version == 1 {
			schema = legacyProfileFields
		}
		if !validProfileID(id) || !validDisplayPreferencesFor(settings, schema) {
			return fmt.Errorf("invalid saved display profile")
		}
		if file.Version == 1 {
			file.Profiles[id] = migrateDisplayPreferences(settings)
		}
	}
	p.data = file.Profiles
	return nil
}

// Write only on explicit Admin actions. Never modify the loaded map until a
// private temporary file has been flushed and atomically renamed. A bad or
// inaccessible existing file is not silently discarded or rewritten.
func (p *displayProfiles) persist(next map[string]displayPreferences) error {
	return persistDisplayFile(p.path, maxDisplayProfileFile, displayProfileFile{2, next})
}

func persistDisplayFile(path string, limit int, value any) error {
	raw, err := json.Marshal(value)
	if err != nil {
		return err
	}
	if len(raw) > limit {
		return fmt.Errorf("display file too large")
	}
	f, err := os.CreateTemp(filepath.Dir(path), ".display-settings-*")
	if err != nil {
		return err
	}
	defer os.Remove(f.Name())
	defer f.Close()
	if _, err = f.Write(raw); err != nil {
		return err
	}
	if err = f.Sync(); err != nil {
		return err
	}
	if err = f.Close(); err != nil {
		return err
	}
	if err = os.Rename(f.Name(), path); err != nil {
		return err
	}
	// The rename is committed. A directory sync is best effort on filesystems
	// that do not support it (some NAS mounts).
	if dir, e := os.Open(filepath.Dir(path)); e == nil {
		if e = dir.Sync(); e != nil {
			log.Printf("Display settings directory sync: %v", e)
		}
		dir.Close()
	}
	return nil
}

func (p *displayProfiles) lookup(id string) (displayPreferences, int) {
	if !validProfileID(id) {
		return nil, http.StatusBadRequest
	}
	if p == nil {
		return nil, http.StatusServiceUnavailable
	}
	p.mu.Lock()
	defer p.mu.Unlock()
	if p.loadErr != nil {
		return nil, http.StatusServiceUnavailable
	}
	prefs, ok := p.data[id]
	if !ok {
		return nil, http.StatusNotFound
	}
	// Published maps are immutable; updates replace them atomically.
	return prefs, http.StatusOK
}

// A rotation request supplies only already selected names in playback order.
// Look up a bounded, unique list under the same lock as profile changes. No
// enumeration or management privileges are exposed to the display viewer.
func (p *displayProfiles) rotationProfile(raw string) (string, displayPreferences, []string) {
	if p == nil || len(raw) > maxDisplayProfiles*41 {
		return "", nil, nil
	}
	ids := strings.Split(raw, ",")
	if len(ids) < 2 || len(ids) > maxDisplayProfiles {
		return "", nil, nil
	}
	seen := make(map[string]bool, len(ids))
	for _, id := range ids {
		if !validProfileID(id) || seen[id] {
			return "", nil, nil
		}
		seen[id] = true
	}
	p.mu.Lock()
	defer p.mu.Unlock()
	if p.loadErr != nil {
		return "", nil, nil
	}
	first := ""
	available := make([]string, 0, len(ids))
	for _, id := range ids {
		if _, ok := p.data[id]; ok {
			available = append(available, id)
			if first == "" {
				first = id
			}
		}
	}
	if len(available) < 2 {
		return "", nil, nil
	}
	return first, p.data[first], available
}

func (p *displayProfiles) list(w http.ResponseWriter, r *http.Request) {
	if p == nil {
		http.Error(w, "Display profiles unavailable", 503)
		return
	}
	p.mu.Lock()
	if p.loadErr != nil {
		p.mu.Unlock()
		http.Error(w, "Display profiles unavailable; check /data storage", 503)
		return
	}
	ids := make([]string, 0, len(p.data))
	for id := range p.data {
		ids = append(ids, id)
	}
	sort.Strings(ids)
	items := make([]displayProfileItem, 0, len(ids))
	for _, id := range ids {
		items = append(items, displayProfileItem{id, p.data[id]})
	}
	p.mu.Unlock()
	writeJSON(w, items)
}

func (p *displayProfiles) change(w http.ResponseWriter, r *http.Request) {
	// Like shared Demo controls, this non-simple header plus Admin/same-origin
	// checks prevents cross-origin browser form submissions; no CORS is offered.
	if r.Header.Get("X-ThreatMap-Profiles") != "1" {
		http.Error(w, "Display profile header required", 403)
		return
	}
	r.Body = http.MaxBytesReader(w, r.Body, maxDisplayProfileRequest)
	d := json.NewDecoder(r.Body)
	d.DisallowUnknownFields()
	var cmd displayProfileCommand
	if d.Decode(&cmd) != nil || d.Decode(new(any)) != io.EOF || !validProfileID(cmd.ID) {
		http.Error(w, "Invalid display profile request", 400)
		return
	}
	switch cmd.Action {
	case "create", "replace":
		if !validDisplayPreferences(cmd.Settings) {
			http.Error(w, "Invalid display preferences", 400)
			return
		}
	case "delete":
		if cmd.Settings != nil {
			http.Error(w, "Unexpected display preferences", 400)
			return
		}
	default:
		http.Error(w, "Invalid profile action", 400)
		return
	}
	if p == nil {
		http.Error(w, "Display profiles unavailable", 503)
		return
	}
	p.mu.Lock()
	defer p.mu.Unlock()
	if p.loadErr != nil {
		http.Error(w, "Display profiles unavailable; check /data storage", 503)
		return
	}
	_, exists := p.data[cmd.ID]
	if cmd.Action == "create" {
		if exists {
			http.Error(w, "A profile with that name already exists", 409)
			return
		}
		if len(p.data) >= maxDisplayProfiles {
			http.Error(w, "Display profile limit reached (32)", 409)
			return
		}
	} else if !exists {
		http.Error(w, "Display profile not found", 404)
		return
	}
	next := make(map[string]displayPreferences, len(p.data)+1)
	for id, settings := range p.data {
		next[id] = settings
	}
	if cmd.Action == "delete" {
		delete(next, cmd.ID)
	} else {
		next[cmd.ID] = cmd.Settings
	}
	if err := p.persist(next); err != nil {
		log.Printf("Display profile save failed: %v", err)
		http.Error(w, "Could not save display profiles; check writable /data storage", 503)
		return
	}
	p.data = next
	w.WriteHeader(http.StatusNoContent)
}

// Data attributes precede preferences.js in both view documents. Non-executable
// escaped JSON works with the existing strict CSP and avoids an extra fetch,
// a first-paint preference flash, and browser storage writes.
func profileMarkup(page, id string, prefs displayPreferences) string {
	raw, _ := json.Marshal(prefs)
	return strings.Replace(page, `<html lang="en"`, `<html lang="en" data-display-profile="`+html.EscapeString(id)+`" data-display-preferences="`+html.EscapeString(string(raw))+`"`, 1)
}
