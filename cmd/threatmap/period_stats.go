// SPDX-FileCopyrightText: 2026 raffe1234
// SPDX-License-Identifier: AGPL-3.0-or-later

package main

import (
	"context"
	"net/http"
	"strconv"
	"strings"
	"time"
)

// A period report has a fixed work and memory ceiling even with large histories.
const periodStatsLimit = 10000
const periodStatsTop = 5

type periodGroup struct {
	Key   string `json:"key"`
	Label string `json:"label"`
	Count int    `json:"count"`
}
type securityPeriodStatistics struct {
	Analyzed    int                      `json:"analyzed"`
	Groups      map[string][]periodGroup `json:"groups"`
	Unavailable bool                     `json:"unavailable"`
}

type periodStatistics struct {
	FirewallID        int                       `json:"firewall_id,omitempty"`
	Blocklists        *securityPeriodStatistics `json:"blocklists,omitempty"`
	IPS               *securityPeriodStatistics `json:"ips,omitempty"`
	Enabled           bool                      `json:"enabled"`
	Mode              string                    `json:"mode,omitempty"`
	Period            string                    `json:"period,omitempty"`
	From              time.Time                 `json:"from"`
	To                time.Time                 `json:"to"`
	Total             int64                     `json:"stored_in_period"`
	Analyzed          int                       `json:"analyzed"`
	Limit             int                       `json:"limit"`
	OldestAnalyzed    *time.Time                `json:"oldest_analyzed,omitempty"`
	DistinctIPs       int                       `json:"distinct_ips"`
	DistinctCountries int                       `json:"distinct_countries"`
	UnknownCountries  int                       `json:"unknown_countries"`
	Groups            map[string][]periodGroup  `json:"groups"`
}

var periodFields = [...]string{"country", "source", "asn", "organization", "network", "port", "rule", "protocol"}

type periodAccumulator struct {
	groups [len(periodFields)]map[string]periodGroup
}

func (a *periodAccumulator) add(e event) {
	var keys, labels [len(periodFields)]string
	keys[1], keys[6], keys[7] = strings.TrimSpace(e.Source), strings.TrimSpace(e.Rule), strings.TrimSpace(e.Protocol)
	if e.Protocol == "TCP" || e.Protocol == "UDP" {
		keys[5] = strings.TrimSpace(e.Port)
	}
	if l := e.Location; l != nil {
		c := l.Country
		if len(c) == 2 && c[0] >= 'A' && c[0] <= 'Z' && c[1] >= 'A' && c[1] <= 'Z' && c != "XX" && c != "ZZ" && c != "XD" {
			keys[0] = c
			labels[0] = c
			if name := strings.TrimSpace(l.CountryName); name != "" {
				labels[0] = name + " (" + c + ")"
			}
		}
		if l.ASN > 0 {
			keys[2] = strconv.FormatUint(uint64(l.ASN), 10)
			labels[2] = "AS" + keys[2]
			if org := strings.TrimSpace(l.Org); org != "" {
				labels[2] += " · " + org
			}
		}
		keys[3], keys[4] = strings.TrimSpace(l.Org), strings.TrimSpace(l.Network)
	}
	for i, k := range keys {
		if a.groups[i] == nil {
			a.groups[i] = make(map[string]periodGroup)
		}
		g, ok := a.groups[i][k]
		if !ok {
			label := labels[i]
			if label == "" {
				label = k
			}
			if label == "" {
				label = "Unknown"
				if i == 5 {
					label = "No port / unknown"
				}
			}
			g = periodGroup{Key: k, Label: label}
		} else if (i == 0 || i == 2) && labels[i] != "" && (g.Label == k || g.Label == "AS"+k) {
			// Rows arrive newest first; fill missing display metadata only.
			g.Label = labels[i]
		}
		g.Count++
		a.groups[i][k] = g
	}
}

func (a *periodAccumulator) finish(r *periodStatistics) {
	known := func(m map[string]periodGroup) int {
		n := len(m)
		if _, ok := m[""]; ok {
			n--
		}
		return n
	}
	r.DistinctIPs = known(a.groups[1])
	r.DistinctCountries = known(a.groups[0])
	r.UnknownCountries = a.groups[0][""].Count
	r.Groups = make(map[string][]periodGroup, len(periodFields))
	for i, field := range periodFields {
		r.Groups[field] = topPeriodGroups(a.groups[i])
	}
}

// Keep only five candidates; do not sort or return every distinct key.
func topPeriodGroups(groups map[string]periodGroup) []periodGroup {
	top := make([]periodGroup, 0, periodStatsTop+1)
	for _, g := range groups {
		pos := 0
		for pos < len(top) && (top[pos].Count > g.Count || (top[pos].Count == g.Count && top[pos].Key < g.Key)) {
			pos++
		}
		if pos == periodStatsTop {
			continue
		}
		top = append(top, periodGroup{})
		copy(top[pos+1:], top[pos:])
		top[pos] = g
		if len(top) > periodStatsTop {
			top = top[:periodStatsTop]
		}
	}
	return top
}

func (h *history) statisticsHandler() http.Handler { return h.statisticsHandlerFor(0) }

func (h *history) statisticsHandlerFor(id int) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "no-store")
		p, ok := requestPeriod(r)
		if !ok {
			http.Error(w, "Invalid period", http.StatusBadRequest)
			return
		}
		p.firewallID = id
		if h == nil {
			writeJSON(w, periodStatistics{FirewallID: id})
			return
		}
		// Share the existing history report gate. Never queue behind disk writes.
		select {
		case h.gate <- struct{}{}:
			defer func() { <-h.gate }()
		default:
			http.Error(w, "History busy", http.StatusServiceUnavailable)
			return
		}
		if !h.mu.TryLock() {
			http.Error(w, "History busy", http.StatusServiceUnavailable)
			return
		}
		ctx, cancel := context.WithTimeout(r.Context(), 2*time.Second)
		defer cancel()
		var result periodStatistics
		var err error
		if h.closed {
			err = context.Canceled
		} else {
			result, err = h.db.statistics(ctx, time.Now().UTC(), p)
		}
		h.mu.Unlock()
		if err != nil {
			http.Error(w, "Statistics temporarily unavailable", http.StatusServiceUnavailable)
			return
		}
		result.FirewallID = id
		result.Enabled = true
		result.Mode = h.cfg.mode()
		result.Period = p.name
		writeJSON(w, result)
	})
}
