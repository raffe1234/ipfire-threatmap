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
	"slices"
	"sort"
	"strings"
	"sync"
)

const maxDisplayRotations = 32
const maxDisplayRotationFile = 256 * 1024

type rotationEntry struct {
	ID      string `json:"id"`
	Minutes int    `json:"minutes"`
}

type rotationOptions struct {
	Shuffle    bool   `json:"shuffle"`
	Transition string `json:"transition"`
}

type rotationConfig struct {
	Mode            string           `json:"mode"`
	Feel            []rotationEntry  `json:"feel,omitempty"`
	Profiles        []rotationEntry  `json:"profiles,omitempty"`
	FeelOptions     *rotationOptions `json:"feelOptions,omitempty"`
	ProfilesOptions *rotationOptions `json:"profilesOptions,omitempty"`
}

type displayRotation struct {
	Config   rotationConfig     `json:"config"`
	Settings displayPreferences `json:"settings"`
}

func (r displayRotation) valid() bool {
	if !validDisplayPreferences(r.Settings) {
		return false
	}
	c := r.Config
	var rows []rotationEntry
	var options *rotationOptions
	switch c.Mode {
	case "feel":
		if len(c.Profiles) != 0 || c.ProfilesOptions != nil {
			return false
		}
		rows, options = c.Feel, c.FeelOptions
	case "profiles":
		if len(c.Feel) != 0 || c.FeelOptions != nil {
			return false
		}
		rows, options = c.Profiles, c.ProfilesOptions
	default:
		return false
	}
	if len(rows) < 2 || len(rows) > maxDisplayProfiles {
		return false
	}
	if options != nil && !slices.Contains([]string{"direct", "fade", "crossfade", "dramatic"}, options.Transition) {
		return false
	}
	seen := make(map[string]bool, len(rows))
	for _, row := range rows {
		valid := validProfileID(row.ID)
		if c.Mode == "feel" {
			valid = slices.Contains(strings.Fields(profileValues["feel"]), row.ID)
		}
		if !valid || seen[row.ID] || !slices.Contains([]int{1, 2, 5, 10, 15, 20, 30, 60}, row.Minutes) {
			return false
		}
		seen[row.ID] = true
	}
	return true
}

// Only the selected profile names may be requested for a named playlist.
func (r displayRotation) permitsProfiles(raw string) bool {
	if r.Config.Mode != "profiles" || len(raw) > maxDisplayProfiles*41 {
		return false
	}
	ids := strings.Split(raw, ",")
	if len(ids) != len(r.Config.Profiles) {
		return false
	}
	seen := make(map[string]bool, len(ids))
	for _, id := range ids {
		if seen[id] {
			return false
		}
		seen[id] = true
	}
	for _, row := range r.Config.Profiles {
		if !seen[row.ID] {
			return false
		}
	}
	return true
}

type displayRotationFile struct {
	Version   int                        `json:"version"`
	Rotations map[string]displayRotation `json:"rotations"`
}

type displayRotations struct {
	mu      sync.Mutex
	path    string
	data    map[string]displayRotation
	loadErr error
}

func newDisplayRotations(path string) *displayRotations {
	r := &displayRotations{path: path, data: make(map[string]displayRotation)}
	r.loadErr = r.load()
	if r.loadErr != nil {
		log.Printf("Display rotations unavailable: %v", r.loadErr)
	}
	return r
}

func (r *displayRotations) load() error {
	info, err := os.Lstat(r.path)
	if errors.Is(err, os.ErrNotExist) {
		return nil
	}
	if err != nil {
		return err
	}
	if !info.Mode().IsRegular() || info.Size() > maxDisplayRotationFile {
		return fmt.Errorf("invalid display rotation file")
	}
	f, err := os.Open(r.path)
	if err != nil {
		return err
	}
	defer f.Close()
	raw, err := io.ReadAll(io.LimitReader(f, maxDisplayRotationFile+1))
	if err != nil {
		return err
	}
	if len(raw) > maxDisplayRotationFile {
		return fmt.Errorf("display rotation file too large")
	}
	d := json.NewDecoder(strings.NewReader(string(raw)))
	d.DisallowUnknownFields()
	var file displayRotationFile
	if d.Decode(&file) != nil || d.Decode(new(any)) != io.EOF || file.Version != 1 || file.Rotations == nil || len(file.Rotations) > maxDisplayRotations {
		return fmt.Errorf("invalid display rotation file")
	}
	for id, rotation := range file.Rotations {
		if !validProfileID(id) || !rotation.valid() {
			return fmt.Errorf("invalid saved rotation")
		}
	}
	r.data = file.Rotations
	return nil
}

func (r *displayRotations) lookup(id string) (displayRotation, int) {
	if !validProfileID(id) {
		return displayRotation{}, 400
	}
	if r == nil {
		return displayRotation{}, 503
	}
	r.mu.Lock()
	defer r.mu.Unlock()
	if r.loadErr != nil {
		return displayRotation{}, 503
	}
	rotation, ok := r.data[id]
	if !ok {
		return displayRotation{}, 404
	}
	return rotation, 200
}

func (r *displayRotations) list(w http.ResponseWriter, req *http.Request) {
	if r == nil {
		http.Error(w, "Display rotations unavailable", 503)
		return
	}
	r.mu.Lock()
	defer r.mu.Unlock()
	if r.loadErr != nil {
		http.Error(w, "Display rotations unavailable; check /data storage", 503)
		return
	}
	ids := make([]string, 0, len(r.data))
	for id := range r.data {
		ids = append(ids, id)
	}
	sort.Strings(ids)
	type item struct {
		ID string `json:"id"`
	}
	items := make([]item, 0, len(ids))
	for _, id := range ids {
		items = append(items, item{id})
	}
	writeJSON(w, items)
}

func (r *displayRotations) change(w http.ResponseWriter, req *http.Request) {
	if req.Header.Get("X-ThreatMap-Profiles") != "1" {
		http.Error(w, "Display settings header required", 403)
		return
	}
	req.Body = http.MaxBytesReader(w, req.Body, maxDisplayProfileRequest)
	d := json.NewDecoder(req.Body)
	d.DisallowUnknownFields()
	var cmd struct {
		Action   string           `json:"action"`
		ID       string           `json:"id"`
		Rotation *displayRotation `json:"rotation,omitempty"`
	}
	if d.Decode(&cmd) != nil || d.Decode(new(any)) != io.EOF || !validProfileID(cmd.ID) {
		http.Error(w, "Invalid display rotation request", 400)
		return
	}
	switch cmd.Action {
	case "create", "replace":
		if cmd.Rotation == nil || !cmd.Rotation.valid() {
			http.Error(w, "Invalid display rotation", 400)
			return
		}
	case "delete":
		if cmd.Rotation != nil {
			http.Error(w, "Unexpected rotation", 400)
			return
		}
	default:
		http.Error(w, "Invalid rotation action", 400)
		return
	}
	if r == nil {
		http.Error(w, "Display rotations unavailable", 503)
		return
	}
	r.mu.Lock()
	defer r.mu.Unlock()
	if r.loadErr != nil {
		http.Error(w, "Display rotations unavailable; check /data storage", 503)
		return
	}
	_, exists := r.data[cmd.ID]
	if cmd.Action == "create" {
		if exists || len(r.data) >= maxDisplayRotations {
			http.Error(w, "Name already exists or rotation limit reached (32)", 409)
			return
		}
	} else if !exists {
		http.Error(w, "Display rotation not found", 404)
		return
	}
	next := make(map[string]displayRotation, len(r.data)+1)
	for id, value := range r.data {
		next[id] = value
	}
	if cmd.Action == "delete" {
		delete(next, cmd.ID)
	} else {
		next[cmd.ID] = *cmd.Rotation
	}
	if err := persistDisplayFile(r.path, maxDisplayRotationFile, displayRotationFile{1, next}); err != nil {
		log.Printf("Display rotation save failed: %v", err)
		http.Error(w, "Could not save display rotations; check writable /data storage", 503)
		return
	}
	r.data = next
	w.WriteHeader(http.StatusNoContent)
}

func rotationMarkup(page, id string, r displayRotation) string {
	config, _ := json.Marshal(r.Config)
	settings, _ := json.Marshal(r.Settings)
	return strings.Replace(page, `<html lang="en"`, `<html lang="en" data-rotation-name="`+html.EscapeString(id)+`" data-rotation-config="`+html.EscapeString(string(config))+`" data-rotation-settings="`+html.EscapeString(string(settings))+`"`, 1)
}
