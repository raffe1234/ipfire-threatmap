// SPDX-FileCopyrightText: 2026 raffe1234
// SPDX-License-Identifier: AGPL-3.0-or-later

package main

import (
	"net/netip"
	"time"
)

// Retain only fixed-size session counters and the latest unconfigured sender addresses.
// No payload, sender history, per-sender cardinality, relay or disk writes.
// Accepted datagrams already count towards store.received, under the same lock.
type receiverSessionDiagnostics struct {
	unknown, oversized                 uint64
	acceptedUnconfigured, unattributed uint64
	lastUnconfiguredSender             netip.Addr
	lastUnconfigured                   time.Time
	lastUnknownSender                  netip.Addr
	lastUnknown, lastOversized         time.Time
}

// Expose solely in the existing Admin settings snapshot, never public status,
// event streams, analytics, individual firewall views or synthetic Demo.
type receiverDiagnostics struct {
	Datagrams              uint64 `json:"datagrams"`
	Accepted               uint64 `json:"accepted"`
	AcceptedUnconfigured   uint64 `json:"accepted_unconfigured"`
	Unattributed           uint64 `json:"unattributed"`
	LastUnconfiguredSender string `json:"last_unconfigured_sender,omitempty"`
	LastUnconfiguredAt     string `json:"last_unconfigured_at,omitempty"`
	RejectedUnknownSender  uint64 `json:"rejected_unknown_sender"`
	RejectedOversized      uint64 `json:"rejected_oversized"`
	MaxDatagramBytes       int    `json:"max_datagram_bytes"`
	LastDatagram           string `json:"last_datagram,omitempty"`
	LastAccepted           string `json:"last_accepted,omitempty"`
	LastUnknownSender      string `json:"last_unknown_sender,omitempty"`
	LastUnknownAt          string `json:"last_unknown_at,omitempty"`
	LastOversizedAt        string `json:"last_oversized_at,omitempty"`
}

func (s *store) recordUDPRejection(sender netip.Addr, oversized bool) {
	now := time.Now().UTC()
	s.mu.Lock()
	defer s.mu.Unlock()
	if oversized {
		s.udpDiagnostics.oversized++
		s.udpDiagnostics.lastOversized = now
	} else {
		s.udpDiagnostics.unknown++
		// Normalize IPv4-mapped addresses for display; omit a local IPv6 zone.
		s.udpDiagnostics.lastUnknownSender = sender.Unmap().WithZone("")
		s.udpDiagnostics.lastUnknown = now
	}
}

func diagnosticTime(t time.Time) string {
	if t.IsZero() {
		return ""
	}
	return t.UTC().Format(time.RFC3339)
}

func (s *store) receiverDiagnosticSnapshot() receiverDiagnostics {
	s.mu.Lock()
	r, accepted, lastAccepted := s.udpDiagnostics, s.received, s.lastReceived
	s.mu.Unlock()
	last := lastAccepted
	if r.lastUnknown.After(last) {
		last = r.lastUnknown
	}
	if r.lastOversized.After(last) {
		last = r.lastOversized
	}
	result := receiverDiagnostics{
		Datagrams:             accepted + r.unknown + r.oversized,
		Accepted:              accepted,
		AcceptedUnconfigured:  r.acceptedUnconfigured,
		Unattributed:          r.unattributed,
		LastUnconfiguredAt:    diagnosticTime(r.lastUnconfigured),
		RejectedUnknownSender: r.unknown,
		RejectedOversized:     r.oversized,
		MaxDatagramBytes:      maxSyslogBytes,
		LastDatagram:          diagnosticTime(last),
		LastAccepted:          diagnosticTime(lastAccepted),
		LastUnknownAt:         diagnosticTime(r.lastUnknown),
		LastOversizedAt:       diagnosticTime(r.lastOversized),
	}
	if r.lastUnconfiguredSender.IsValid() {
		result.LastUnconfiguredSender = r.lastUnconfiguredSender.String()
	}
	if r.lastUnknownSender.IsValid() {
		result.LastUnknownSender = r.lastUnknownSender.String()
	}
	return result
}
