// SPDX-FileCopyrightText: 2026 raffe1234
// SPDX-License-Identifier: AGPL-3.0-or-later

package main

import (
	"net/netip"
	"time"
)

// Retain only fixed-size session counters and the latest unknown sender.
// No payload, sender history, per-sender cardinality, relay or disk writes.
// Accepted datagrams already count towards store.received, under the same lock.
type receiverRejections struct {
	unknown, oversized         uint64
	lastUnknownSender          netip.Addr
	lastUnknown, lastOversized time.Time
}

// Expose solely in the existing Admin settings snapshot, never public status,
// event streams, analytics, individual firewall views or synthetic Demo.
type receiverDiagnostics struct {
	Datagrams             uint64 `json:"datagrams"`
	Accepted              uint64 `json:"accepted"`
	RejectedUnknownSender uint64 `json:"rejected_unknown_sender"`
	RejectedOversized     uint64 `json:"rejected_oversized"`
	MaxDatagramBytes      int    `json:"max_datagram_bytes"`
	LastDatagram          string `json:"last_datagram,omitempty"`
	LastAccepted          string `json:"last_accepted,omitempty"`
	LastUnknownSender     string `json:"last_unknown_sender,omitempty"`
	LastUnknownAt         string `json:"last_unknown_at,omitempty"`
	LastOversizedAt       string `json:"last_oversized_at,omitempty"`
}

func (s *store) recordUDPRejection(sender netip.Addr, oversized bool) {
	now := time.Now().UTC()
	s.mu.Lock()
	defer s.mu.Unlock()
	if oversized {
		s.rejectedUDP.oversized++
		s.rejectedUDP.lastOversized = now
	} else {
		s.rejectedUDP.unknown++
		// Normalize IPv4-mapped addresses for display; omit a local IPv6 zone.
		s.rejectedUDP.lastUnknownSender = sender.Unmap().WithZone("")
		s.rejectedUDP.lastUnknown = now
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
	r, accepted, lastAccepted := s.rejectedUDP, s.received, s.lastReceived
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
		RejectedUnknownSender: r.unknown,
		RejectedOversized:     r.oversized,
		MaxDatagramBytes:      maxSyslogBytes,
		LastDatagram:          diagnosticTime(last),
		LastAccepted:          diagnosticTime(lastAccepted),
		LastUnknownAt:         diagnosticTime(r.lastUnknown),
		LastOversizedAt:       diagnosticTime(r.lastOversized),
	}
	if r.lastUnknownSender.IsValid() {
		result.LastUnknownSender = r.lastUnknownSender.String()
	}
	return result
}
