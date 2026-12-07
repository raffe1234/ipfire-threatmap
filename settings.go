// SPDX-FileCopyrightText: 2026 raffe1234
// SPDX-License-Identifier: AGPL-3.0-or-later

package main

import (
	"net/http"
	"os"
)

const developmentPatch = "010c"

type receiverSettings struct {
	Port        int    `json:"port"`
	WAN         string `json:"wan_interface"`
	GeoInterval string `json:"geoip_update_interval,omitempty"`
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

// No history queries, event copies, paths, sender addresses or environment dumps.
func (h *history) settingsStatus() storageSettings {
	if h == nil {
		return storageSettings{}
	}
	s := storageSettings{Enabled: true, RetentionDays: h.cfg.days, MaxRows: h.cfg.maxRows, Pending: h.pending.Load(), Dropped: h.dropped.Load(), WriteError: h.failed.Load()}
	var bytes int64
	for _, suffix := range []string{"", "-wal", "-shm"} {
		f, err := os.Stat(h.cfg.path() + suffix)
		if err != nil {
			if suffix != "" && os.IsNotExist(err) {
				continue
			}
			return s
		}
		bytes += f.Size()
	}
	s.Bytes = &bytes
	return s
}

type settingsSource struct {
	Status   sourceStatus      `json:"status"`
	Activity *activityHealth   `json:"activity,omitempty"`
	History  *storageSettings  `json:"history,omitempty"`
	Receiver *receiverSettings `json:"receiver,omitempty"`
	Relay    *relayStatus      `json:"relay,omitempty"`
	GeoIP    *geoStatus        `json:"geoip,omitempty"`
}

func sourceSettings(s *store, live bool) settingsSource {
	result := settingsSource{Status: s.status()}
	if s == nil {
		return result
	}
	history := s.history.settingsStatus()
	result.History = &history
	result.Activity = s.activity.health()
	if live {
		result.Receiver = &s.receiver
		result.Relay = s.relay.status()
		geo := geoStatus{}
		if s.geo != nil {
			geo = s.geo.Status()
		}
		result.GeoIP = &geo
	}
	return result
}

func settingsHandler(live, demo *store) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		writeJSON(w, struct {
			Patch    string         `json:"patch"`
			HTTPPort int            `json:"http_port"`
			Live     settingsSource `json:"live"`
			Demo     settingsSource `json:"demo"`
		}{developmentPatch, 8098, sourceSettings(live, true), sourceSettings(demo, false)})
	}
}
