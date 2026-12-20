// SPDX-FileCopyrightText: 2026 raffe1234
// SPDX-License-Identifier: AGPL-3.0-or-later

package main

import (
	"encoding/json"
	"fmt"
	"net/http"
	"net/url"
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

func viewNavigation(view, source string) string {
	return `<nav class="view-nav" aria-label="Views">` +
		viewLink(source, "Dashboard", view == source) +
		viewLink("situationroom&amp;source="+source, "Situation Room", false) +
		viewLink("settings", "Settings", view == "settings") + `</nav>`
}

func dashboardSources(view string, live, demo bool) string {
	links := ""
	if live {
		links += viewLink("live", "Live", view == "live")
	}
	if demo {
		links += viewLink("demo", "Demo", view == "demo")
	}
	return `<nav class="source-switch" aria-label="Dashboard source">` + links + `</nav>`
}

// Bind each route permanently to one source. The semaphore limits both hubs
// together, including compatibility routes, without changing their fan-out.
func applicationRoutes(mux *http.ServeMux, live, demo *store, liveHub, demoHub *streamHub, admin *adminAuth) {
	admin.routes(mux)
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
	defaultSource := "live"
	if live == nil {
		defaultSource = "demo"
	}
	mux.Handle("GET /view=demo", http.RedirectHandler("/?view=demo", http.StatusFound))
	mux.Handle("GET /view=live", http.RedirectHandler("/?view=live", http.StatusFound))
	mux.HandleFunc("GET /{$}", func(w http.ResponseWriter, r *http.Request) {
		view := r.URL.Query().Get("view")
		if view != "live" && view != "demo" && view != "settings" && view != "situationroom" {
			view = defaultSource
		}
		source := defaultSource
		if (view == "demo" && demo != nil) || (view == "live" && live != nil) {
			source = view
		}
		nav := viewNavigation(view, source)
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		w.Header().Set("Cache-Control", "no-store")
		if view == "settings" {
			if !admin.allowed(r) {
				http.Redirect(w, r, "/admin/login?next=settings", http.StatusSeeOther)
				return
			}
			html := strings.Replace(string(web.SettingsPage), "<!-- navigation -->", nav, 1)
			html = insertInformationSections(html)
			html = strings.Replace(html, "<!-- demo-controls -->", web.DemoControlsHTML, 1)
			if !admin.enabled {
				html = strings.Replace(html, `<form method="post" action="/admin/logout"><button type="submit">Sign out of Admin</button></form>`, `<p role="alert"><strong>Warning:</strong> No Admin password is configured. Settings and shared Demo controls are available to everyone who can reach this instance.</p>`, 1)
			}
			fmt.Fprint(w, html)
			return
		}
		message := "This source is disabled. Choose another view."
		if view == "situationroom" {
			query, parseErr := url.ParseQuery(r.URL.RawQuery)
			source := query.Get("source")
			if !query.Has("source") {
				source = defaultSource
			}
			if parseErr != nil || len(query["source"]) > 1 {
				source = ""
			}
			if (source == "live" && live != nil) || (source == "demo" && demo != nil) {
				html := strings.Replace(string(web.SituationRoomPage), `data-source="live"`, `data-source="`+source+`"`, 1)
				if source == "demo" {
					html = strings.Replace(html, "LIVE · Logged traffic", "DEMO · Simulated traffic", 1)
					html = strings.Replace(html, `id="demo-map-mark" class="demo-mark" hidden`, `id="demo-map-mark" class="demo-mark"`, 1)
					html = strings.Replace(html, "Received syslog", "Simulated messages", 1)
					html = strings.Replace(html, "Logged inbound drops", "Simulated inbound drops", 1)
				}
				fmt.Fprint(w, html)
				return
			}
			message = "Source unavailable. Choose Live or Demo."
			if source != "live" && source != "demo" {
				message = "Invalid source. Choose Live or Demo."
				w.WriteHeader(http.StatusBadRequest)
			}
		}
		if view == "situationroom" || (view == "live" && live == nil) || (view == "demo" && demo == nil) {
			fmt.Fprint(w, `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>IPFire ThreatMap</title><link rel="stylesheet" href="/assets/theme.css"><script src="/assets/preferences.js"></script><style>body{margin:2rem}a{margin-right:1rem}[aria-current]{font-weight:bold}</style><h1>IPFire ThreatMap</h1>`+nav+`<p>`+message+`</p><p><a href="/source">Source (AGPL-3.0-or-later)</a> · <a href="/credits">Licenses and credits</a></p></html>`)
			return
		}
		html := strings.Replace(string(web.DashboardPage), `data-source="live"`, `data-source="`+view+`"`, 1)
		html = strings.Replace(html, "<!-- navigation -->", nav, 1)
		html = strings.Replace(html, "<!-- demo-controls -->", web.DemoControlsHTML, 1)
		html = strings.Replace(html, "<!-- display-settings -->", `<a href="?view=settings#`+view+`">Settings</a>`, 1)
		html = strings.Replace(html, "<!-- source-switch -->", dashboardSources(view, live != nil, demo != nil), 1)
		if view == "demo" {
			html = strings.Replace(html, "<title>IPFire ThreatMap</title>", "<title>DEMO · IPFire ThreatMap</title>", 1)
			if admin.allowed(r) {
				html = strings.Replace(html, `data-admin="false"`, `data-admin="true"`, 1)
			}
			html = strings.Replace(html, `<div class="demo-panel" id="demo-panel" hidden>`, `<div class="demo-panel" id="demo-panel">`, 1)
			html = strings.Replace(html, `id="demo-map-mark" class="demo-mark" hidden`, `id="demo-map-mark" class="demo-mark"`, 1)
			html = strings.Replace(html, `Received syslog messages`, `Simulated messages`, 1)
			html = strings.Replace(html, `Matched inbound drops`, `Simulated inbound drops`, 1)
		}
		fmt.Fprint(w, html)
	})
}
func writeJSON(w http.ResponseWriter, v any) {
	w.Header().Set("Content-Type", "application/json")
	w.Header().Set("Cache-Control", "no-store")
	json.NewEncoder(w).Encode(v)
}
