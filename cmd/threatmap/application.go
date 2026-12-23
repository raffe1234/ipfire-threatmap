// SPDX-FileCopyrightText: 2026 raffe1234
// SPDX-License-Identifier: AGPL-3.0-or-later

package main

import (
	"encoding/json"
	"fmt"
	"html"
	"net/http"
	"net/url"
	"strconv"
	"strings"
	"time"

	"github.com/raffe1234/ipfire-threatmap/web"
)

// DEMO_MODE retains its 009 meaning. Normal installations enable both sources.
func applicationMode(get func(string) string) (live, demo bool, err error) {
	only, err := demoConfig(get("DEMO_MODE"))
	if err != nil {
		return false, false, err
	}
	enabled := true
	if v := get("DEMO_ENABLED"); v != "" {
		enabled, err = demoConfig(v)
		if err != nil {
			return false, false, fmt.Errorf("DEMO_ENABLED must be true or false")
		}
	}
	if only && !enabled {
		return false, false, fmt.Errorf("DEMO_MODE=true conflicts with DEMO_ENABLED=false")
	}
	return !only, enabled, nil
}

func sourceHistoryConfig(get func(string) string, demo, combined bool) (historyConfig, bool, error) {
	if !demo || !combined {
		return readHistoryConfig(get, demo)
	}
	return readHistoryConfig(func(key string) string {
		v := get("DEMO_" + key)
		if key == "HISTORY_DIR" && v == "" {
			return "/demo-history"
		}
		return v
	}, true)
}

type firewallRuntime struct {
	received, matched uint64
	lastReceived      time.Time
	observed          wanObservation
}

type firewallStatus struct {
	ID           int    `json:"id"`
	Name         string `json:"name"`
	Received     uint64 `json:"received"`
	Matched      uint64 `json:"matched"`
	LastReceived string `json:"last_received,omitempty"`
}

type sourceStatus struct {
	Firewalls    []firewallStatus `json:"firewalls,omitempty"`
	Enabled      bool             `json:"enabled"`
	UDPListening bool             `json:"udp_listening"`
	LastReceived string           `json:"last_received,omitempty"`
	Paused       *bool            `json:"paused,omitempty"`
}

func (s *store) status() sourceStatus {
	if s == nil {
		return sourceStatus{}
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	status := sourceStatus{Enabled: true, UDPListening: s.demo == nil}
	if !s.lastReceived.IsZero() {
		status.LastReceived = s.lastReceived.UTC().Format(time.RFC3339)
	}
	for _, fw := range s.firewalls {
		r := s.firewallRuntime[fw.id-1]
		f := firewallStatus{ID: fw.id, Name: fw.name, Received: r.received, Matched: r.matched}
		if !r.lastReceived.IsZero() {
			f.LastReceived = r.lastReceived.Format(time.RFC3339)
		}
		status.Firewalls = append(status.Firewalls, f)
	}
	if s.demo != nil {
		paused := s.demo.Paused
		status.Paused = &paused
	}
	return status
}

const maxEventResponses = 4

// Share a source's slots with its short URL. Hold the slot through encoding
// and writing so slow readers cannot accumulate pending snapshots.
func eventHandler(s *store, slots chan struct{}) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		select {
		case slots <- struct{}{}:
			defer func() { <-slots }()
			writeJSON(w, s.snapshot())
		default:
			w.Header().Set("Cache-Control", "no-store")
			w.Header().Set("Retry-After", "1")
			http.Error(w, "Events busy", http.StatusServiceUnavailable)
		}
	}
}

func requestPeriod(r *http.Request) (historyPeriod, bool) {
	query, err := url.ParseQuery(r.URL.RawQuery)
	if err != nil || len(query["period"]) != 1 {
		return historyPeriod{}, false
	}
	p, ok := historyPeriods[query.Get("period")]
	return p, ok
}

// All labels and targets come from fixed application choices.
func viewLink(target, label string, current bool) string {
	attr := ""
	if current {
		attr = ` aria-current="page"`
	}
	return `<a href="?view=` + target + `"` + attr + `>` + label + `</a>`
}

// The cookie stores a display preference only, never authentication or a
// server setting. Explicit URLs override it without changing it.
const displaySourceCookie = "threatmap_display_source"

type displayChoice struct {
	key, label string
}

func displayChoices(live, demo *store) []displayChoice {
	choices := []displayChoice{}
	if live != nil {
		choices = append(choices, displayChoice{"0", "All firewalls"})
		for _, fw := range live.firewalls {
			choices = append(choices, displayChoice{strconv.Itoa(fw.id), fw.name})
		}
	}
	if demo != nil {
		choices = append(choices, displayChoice{"demo", "Demo"})
	}
	return choices
}

func findDisplayChoice(choices []displayChoice, key string) (displayChoice, bool) {
	for _, c := range choices {
		if c.key == key {
			return c, true
		}
	}
	return displayChoice{}, false
}

func preferredDisplay(r *http.Request, choices []displayChoice) displayChoice {
	if c, err := r.Cookie(displaySourceCookie); err == nil {
		if choice, ok := findDisplayChoice(choices, c.Value); ok {
			return choice
		}
	}
	if len(choices) > 0 {
		return choices[0]
	}
	return displayChoice{}
}

func sourceOptions(choices []displayChoice, selected string) string {
	var b strings.Builder
	for _, c := range choices {
		attr := ""
		if c.key == selected {
			attr = " selected"
		}
		label := c.label
		if c.key != "0" && c.key != "demo" {
			label = "#" + c.key + " · " + label
		}
		fmt.Fprintf(&b, `<option value="%s"%s>%s</option>`, c.key, attr, html.EscapeString(label))
	}
	return b.String()
}

func viewNavigation(view, explicit, profile string) string {
	suffix := ""
	if explicit != "" {
		suffix = "&amp;source=" + explicit
	}
	if profile != "" {
		suffix += "&amp;settings=" + profile
	}
	return `<nav class="view-nav" aria-label="Views">` +
		viewLink("dashboard"+suffix, "Dashboard", view == "dashboard") +
		viewLink("situationroom"+suffix, "Situation Room", view == "situationroom") +
		viewLink("settings", "Settings", view == "settings") + `</nav>`
}

func displayMarkup(page string, c displayChoice) (string, string) {
	kind, id := "live", c.key
	label := "LIVE · " + c.label
	if c.key != "0" && c.key != "demo" {
		label = "LIVE · #" + c.key + " · " + c.label
	}
	if c.key == "demo" {
		kind, id, label = "demo", "0", "DEMO · Simulated traffic"
	}
	page = strings.Replace(page, `data-source="live"`, `data-source="`+kind+`" data-firewall-id="`+id+`"`, 1)
	// Only the configured label is free text. Escape it before inserting.
	page = strings.Replace(page, "<!-- selected-source -->", html.EscapeString(label), -1)
	return page, kind
}

// Bind each route permanently to one source. The semaphore limits both hubs
// together, including compatibility routes, without changing their fan-out.
func applicationRoutes(mux *http.ServeMux, live, demo *store, liveHub, demoHub *streamHub, admin *adminAuth, profiles *displayProfiles) {
	admin.routes(mux)
	var rotations *displayRotations
	if profiles != nil {
		rotations = profiles.rotations
	}
	mux.Handle("GET /api/display-rotations", admin.require(http.HandlerFunc(rotations.list)))
	mux.Handle("POST /api/display-rotations", admin.require(http.HandlerFunc(rotations.change)))
	mux.Handle("GET /api/display-profiles", admin.require(http.HandlerFunc(profiles.list)))
	mux.Handle("POST /api/display-profiles", admin.require(http.HandlerFunc(profiles.change)))
	registerInformationRoutes(mux)
	budget := make(chan struct{}, streamMaxClients)
	unavailable := http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "no-store")
		http.Error(w, "Source unavailable", http.StatusServiceUnavailable)
	})
	register := func(prefix string, s *store, hub *streamHub, root *store, id int, slots chan struct{}) {
		if s == nil {
			for _, name := range []string{"events", "stream", "history", "activity", "statistics"} {
				mux.Handle("GET "+prefix+name, unavailable)
			}
			return
		}
		mux.HandleFunc("GET "+prefix+"events", eventHandler(s, slots))
		mux.Handle("GET "+prefix+"history", root.history.handlerFor(id))
		mux.Handle("GET "+prefix+"statistics", root.history.statisticsHandlerFor(id))
		mux.HandleFunc("GET "+prefix+"activity", activityHandlerFor(root, id))
		mux.HandleFunc("GET "+prefix+"stream", func(w http.ResponseWriter, r *http.Request) {
			select {
			case budget <- struct{}{}:
				defer func() { <-budget }()
			default:
				http.Error(w, "Too many streaming clients", http.StatusServiceUnavailable)
				return
			}
			if hub == nil {
				unavailable.ServeHTTP(w, r)
				return
			}
			hub.ServeHTTP(w, r)
		})
	}
	liveSlots, demoSlots := make(chan struct{}, maxEventResponses), make(chan struct{}, maxEventResponses)
	register("/api/live/", live, liveHub, live, 0, liveSlots)
	register("/api/demo/", demo, demoHub, demo, 0, demoSlots)
	if live != nil {
		register("/api/", live, liveHub, live, 0, liveSlots)
		register("/api/live/0/", live, liveHub, live, 0, liveSlots)
		for _, fw := range live.firewalls {
			view := live.individual[fw.id-1]
			if view == nil {
				continue
			}
			var hub *streamHub
			if liveHub != nil {
				hub = liveHub.individual[fw.id-1]
			}
			register(fmt.Sprintf("/api/live/%d/", fw.id), view, hub, live, fw.id, liveSlots)
		}
	} else {
		register("/api/", demo, demoHub, demo, 0, demoSlots)
	}
	if demo != nil {
		mux.Handle("POST /api/demo/control", admin.require(demo.demoHandler()))
	} else {
		mux.Handle("POST /api/demo/control", admin.require(unavailable))
	}
	mux.Handle("GET /api/settings", admin.require(settingsHandler(live, demo)))
	mux.HandleFunc("GET /api/status", func(w http.ResponseWriter, r *http.Request) {
		writeJSON(w, map[string]sourceStatus{"live": live.status(), "demo": demo.status()})
	})
	choices := displayChoices(live, demo)
	mux.Handle("GET /view=demo", http.RedirectHandler("/?view=demo", http.StatusFound))
	mux.Handle("GET /view=live", http.RedirectHandler("/?view=live", http.StatusFound))
	mux.HandleFunc("GET /{$}", func(w http.ResponseWriter, r *http.Request) {
		q, parseErr := url.ParseQuery(r.URL.RawQuery)
		view := q.Get("view")
		legacy := ""
		switch view {
		case "live":
			legacy, view = "0", "dashboard"
		case "demo":
			legacy, view = "demo", "dashboard"
		case "settings", "situationroom":
		default:
			view = "dashboard"
		}
		preference := preferredDisplay(r, choices)
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		w.Header().Set("Cache-Control", "no-store")
		if view == "settings" {
			if !admin.allowed(r) {
				http.Redirect(w, r, "/admin/login?next=settings", http.StatusSeeOther)
				return
			}
			page := strings.Replace(string(web.SettingsPage), "<!-- navigation -->", viewNavigation(view, "", ""), 1)
			page = insertInformationSections(page)
			page = strings.Replace(page, "<!-- source-options -->", sourceOptions(choices, preference.key), 1)
			page = strings.Replace(page, "<!-- demo-controls -->", web.DemoControlsHTML, 1)
			if !admin.enabled {
				page = strings.Replace(page, `<form method="post" action="/admin/logout"><button type="submit">Sign out of Admin</button></form>`, `<p role="alert"><strong>Warning:</strong> No Admin password is configured. Settings and shared Demo controls are available to everyone who can reach this instance.</p>`, 1)
			}
			fmt.Fprint(w, page)
			return
		}

		explicit := q.Has("source") || legacy != ""
		key := preference.key
		if q.Has("source") {
			key = q.Get("source")
		} else if legacy != "" {
			key = legacy
		}
		if key == "live" {
			key = "0"
		}
		valid := key == "demo" || key == "0"
		for id := 1; id <= maxFirewalls; id++ {
			if key == strconv.Itoa(id) {
				valid = true
				break
			}
		}
		choice, available := findDisplayChoice(choices, key)
		if parseErr != nil || len(q["source"]) > 1 || !valid || !available {
			message := "Source unavailable. Choose an available data source in Settings."
			if parseErr != nil || len(q["source"]) > 1 || !valid {
				message = "Invalid source. Choose an available data source in Settings."
				w.WriteHeader(http.StatusBadRequest)
			}
			fmt.Fprint(w, `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>IPFire ThreatMap</title><link rel="stylesheet" href="/assets/theme.css"><script src="/assets/preferences.js"></script><style>body{margin:2rem}a{margin-right:1rem}[aria-current]{font-weight:bold}</style><h1>IPFire ThreatMap</h1>`+viewNavigation(view, "", "")+`<p>`+message+`</p><p><a href="/source">Source (AGPL-3.0-or-later)</a> · <a href="/credits">Licenses and credits</a></p></html>`)
			return
		}
		rotationID := ""
		var namedRotation displayRotation
		if q.Has("rotation") {
			rotationID = q.Get("rotation")
			status := http.StatusBadRequest
			if view == "situationroom" && !q.Has("settings") && len(q["rotation"]) == 1 {
				namedRotation, status = rotations.lookup(rotationID)
			}
			if status != http.StatusOK {
				message := "Display rotation unavailable. Check the link or manage rotations in Settings."
				if status == http.StatusBadRequest {
					message = "Invalid display rotation link."
				}
				if status == http.StatusNotFound {
					message = "Display rotation not found."
				}
				w.WriteHeader(status)
				fmt.Fprint(w, `<!doctype html><html lang="en"><meta charset="utf-8"><title>Display rotation · IPFire ThreatMap</title><link rel="stylesheet" href="/assets/theme.css"><h1>IPFire ThreatMap</h1><p>`+message+`</p><p><a href="?view=settings#display-rotations">Saved Rotations</a> · <a href="?view=situationroom&amp;source=`+choice.key+`">Open without saved rotation</a></p></html>`)
				return
			}
		}
		profileID := ""
		var profile displayPreferences
		if q.Has("settings") {
			profileID = q.Get("settings")
			status := http.StatusBadRequest
			if len(q["settings"]) == 1 {
				profile, status = profiles.lookup(profileID)
			}
			if status != http.StatusOK {
				message := "Display profile unavailable. Check the link or manage profiles in Settings."
				if status == http.StatusBadRequest {
					message = "Invalid display profile link."
				}
				if status == http.StatusNotFound {
					message = "Display profile not found."
				}
				w.WriteHeader(status)
				fmt.Fprint(w, `<!doctype html><html lang="en"><meta charset="utf-8"><title>Display profile · IPFire ThreatMap</title><link rel="stylesheet" href="/assets/theme.css"><h1>IPFire ThreatMap</h1><p>`+message+`</p><p><a href="?view=settings#display-profiles">Display Profiles</a> · <a href="?view=`+view+`&amp;source=`+choice.key+`">Open without profile</a></p></html>`)
				return
			}
		}
		if view == "situationroom" {
			page, kind := displayMarkup(string(web.SituationRoomPage), choice)
			if kind == "demo" {
				page = strings.Replace(page, `id="demo-map-mark" class="demo-mark" hidden`, `id="demo-map-mark" class="demo-mark"`, 1)
				page = strings.Replace(page, "Received syslog", "Simulated messages", 1)
				page = strings.Replace(page, "Logged inbound drops", "Simulated inbound drops", 1)
			}
			if profileID != "" {
				page = profileMarkup(page, profileID, profile)
			} else if q.Has("rotation-profiles") && (rotationID == "" || namedRotation.Config.Mode == "profiles") {
				result := "unavailable"
				if len(q["rotation-profiles"]) == 1 && (rotationID == "" || namedRotation.permitsProfiles(q.Get("rotation-profiles"))) {
					if id, prefs, available := profiles.rotationProfile(q.Get("rotation-profiles")); id != "" {
						page = profileMarkup(page, id, prefs)
						page = strings.Replace(page, `<html lang="en"`, `<html lang="en" data-rotation-available="`+strings.Join(available, ",")+`"`, 1)
						result = "ready"
					}
				}
				page = strings.Replace(page, `<html lang="en"`, `<html lang="en" data-rotation-result="`+result+`"`, 1)
			}
			if rotationID != "" {
				page = rotationMarkup(page, rotationID, namedRotation)
			}
			fmt.Fprint(w, page)
			return
		}
		navSource := ""
		if explicit || profileID != "" {
			navSource = choice.key
		}
		page := strings.Replace(string(web.DashboardPage), "<!-- navigation -->", viewNavigation(view, navSource, profileID), 1)
		page = strings.Replace(page, "<!-- display-settings -->", `<a href="?view=settings#dashboard">Settings</a>`, 1)
		page, kind := displayMarkup(page, choice)
		if kind == "demo" {
			page = strings.Replace(page, "<title>IPFire ThreatMap</title>", "<title>DEMO · IPFire ThreatMap</title>", 1)
			page = strings.Replace(page, `<div class="demo-panel" id="demo-panel" hidden>`, `<div class="demo-panel" id="demo-panel">`, 1)
			page = strings.Replace(page, `id="demo-map-mark" class="demo-mark" hidden`, `id="demo-map-mark" class="demo-mark"`, 1)
			page = strings.Replace(page, "Received syslog messages", "Simulated messages", 1)
			page = strings.Replace(page, "Matched inbound drops", "Simulated inbound drops", 1)
		}
		if profileID != "" {
			page = profileMarkup(page, profileID, profile)
		}
		fmt.Fprint(w, page)
	})
}
func writeJSON(w http.ResponseWriter, v any) {
	w.Header().Set("Content-Type", "application/json")
	w.Header().Set("Cache-Control", "no-store")
	json.NewEncoder(w).Encode(v)
}
