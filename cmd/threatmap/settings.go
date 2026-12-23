// SPDX-FileCopyrightText: 2026 raffe1234
// SPDX-License-Identifier: AGPL-3.0-or-later

package main

import (
	"net/http"
	"time"
)

type receiverSettings struct {
	Port              int    `json:"port"`
	AcceptAny         bool   `json:"accept_any_sender"`
	ConfiguredSenders int    `json:"configured_senders"`
	WAN               string `json:"wan_interface,omitempty"`
	GeoInterval       string `json:"geoip_update_interval,omitempty"`
}

type storageSettings struct {
	Enabled       bool   `json:"enabled"`
	RetentionDays int    `json:"retention_days,omitempty"`
	MaxRows       int    `json:"max_rows,omitempty"`
	Bytes         *int64 `json:"bytes,omitempty"`
	Pending       int64  `json:"pending"`
	Dropped       uint64 `json:"dropped_since_start"`
	WriteError    bool   `json:"write_error"`
}

// No history queries, event copies, paths or environment dumps. Explicit Admin-only diagnostic and protected-address snapshots are defined separately.
func (h *history) settingsStatus() storageSettings {
	if h == nil {
		return storageSettings{}
	}
	s := storageSettings{Enabled: true, RetentionDays: h.cfg.days, MaxRows: h.cfg.maxRows, Pending: h.pending.Load(), Dropped: h.dropped.Load(), WriteError: h.failed.Load()}
	s.Bytes = h.cfg.storageBytes()
	return s
}

type securitySourceSettings struct {
	Total          uint64 `json:"total"`
	Last           string `json:"last,omitempty"`
	HistoryPending int64  `json:"history_pending"`
	HistoryDropped uint64 `json:"history_dropped"`
	HistoryError   bool   `json:"history_error"`
}

func (s *store) ipsSettings() securitySourceSettings {
	s.mu.Lock()
	r := securitySourceSettings{Total: s.ips.total}
	if !s.ips.last.IsZero() {
		r.Last = s.ips.last.Format(time.RFC3339)
	}
	s.mu.Unlock()
	if s.history != nil {
		r.HistoryPending = s.history.ipsPending.Load()
		r.HistoryDropped = s.history.ipsDropped.Load()
		r.HistoryError = s.history.ipsFailed.Load()
	}
	return r
}

func (s *store) blocklistSettings() securitySourceSettings {
	s.mu.Lock()
	r := securitySourceSettings{Total: s.blocklists.total}
	if !s.blocklists.last.IsZero() {
		r.Last = s.blocklists.last.Format(time.RFC3339)
	}
	s.mu.Unlock()
	if s.history != nil {
		r.HistoryPending = s.history.blocklistPending.Load()
		r.HistoryDropped = s.history.blocklistDropped.Load()
		r.HistoryError = s.history.blocklistFailed.Load()
	}
	return r
}

type dnsSettings struct {
	dnsPrivacy
	securitySourceSettings
}

func (s *store) dnsSettings() dnsSettings {
	s.mu.Lock()
	r := dnsSettings{dnsPrivacy: s.dnsPrivacy, securitySourceSettings: securitySourceSettings{Total: s.dns.total}}
	if !s.dns.last.IsZero() {
		r.Last = s.dns.last.Format(time.RFC3339)
	}
	s.mu.Unlock()
	if s.history != nil {
		r.HistoryPending = s.history.dnsPending.Load()
		r.HistoryDropped = s.history.dnsDropped.Load()
		r.HistoryError = s.history.dnsFailed.Load()
	}
	return r
}

type firewallSettings struct {
	ID        int             `json:"id"`
	Name      string          `json:"name"`
	WAN       string          `json:"wan_interface"`
	Protected protectedStatus `json:"protected_networks"`
}

func (s *store) firewallSettings() []firewallSettings {
	s.mu.Lock()
	defer s.mu.Unlock()
	var result []firewallSettings
	for _, fw := range s.firewalls {
		result = append(result, firewallSettings{fw.id, fw.name, fw.wan, protectedSnapshot(fw.protected, s.firewallRuntime[fw.id-1].observed)})
	}
	return result
}

type settingsSource struct {
	Firewalls           []firewallSettings      `json:"firewalls,omitempty"`
	Generator           *demoState              `json:"generator,omitempty"`
	DNS                 *dnsSettings            `json:"dns,omitempty"`
	Blocklists          *securitySourceSettings `json:"blocklists,omitempty"`
	Protected           *protectedStatus        `json:"protected_networks,omitempty"`
	IPS                 *securitySourceSettings `json:"ips,omitempty"`
	Status              sourceStatus            `json:"status"`
	Activity            *activityHealth         `json:"activity,omitempty"`
	History             *storageSettings        `json:"history,omitempty"`
	Receiver            *receiverSettings       `json:"receiver,omitempty"`
	ReceiverDiagnostics *receiverDiagnostics    `json:"receiver_diagnostics,omitempty"`
	Relay               *relayStatus            `json:"relay,omitempty"`
	GeoIP               *geoStatus              `json:"geoip,omitempty"`
}

func sourceSettings(s *store, live bool) settingsSource {
	result := settingsSource{Status: s.status()}
	if s == nil {
		return result
	}
	dns := s.dnsSettings()
	result.DNS = &dns
	ips := s.ipsSettings()
	result.IPS = &ips
	blocklists := s.blocklistSettings()
	result.Blocklists = &blocklists
	history := s.history.settingsStatus()
	result.History = &history
	result.Activity = s.activity.health()
	if live {
		result.Firewalls = s.firewallSettings()
		if len(s.firewalls) <= 1 {
			p := s.protectedStatus()
			result.Protected = &p
		}
		result.Receiver = &s.receiver
		diagnostics := s.receiverDiagnosticSnapshot()
		result.ReceiverDiagnostics = &diagnostics
		result.Relay = s.relay.status()
		geo := geoStatus{}
		if s.geo != nil {
			geo = s.geo.Status()
		}
		result.GeoIP = &geo
	} else if s.demo != nil {
		s.mu.Lock()
		generator := *s.demo
		s.mu.Unlock()
		result.Generator = &generator
		result.Status.Paused = &generator.Paused
	}
	return result
}

func settingsHandler(live, demo *store) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		writeJSON(w, struct {
			buildIdentity
			HTTPPort int            `json:"http_port"`
			Live     settingsSource `json:"live"`
			Demo     settingsSource `json:"demo"`
		}{currentBuild(), 8098, sourceSettings(live, true), sourceSettings(demo, false)})
	}
}
