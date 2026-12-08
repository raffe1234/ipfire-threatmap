// SPDX-FileCopyrightText: 2026 raffe1234
// SPDX-License-Identifier: AGPL-3.0-or-later

package main

import (
	"context"
	"log"
	"net/http"
	"sync"
	"time"
)

const activityMinutes = 7 * 24 * 60
const activityGap = 3 * time.Second

// Only fully observed UTC minutes are committed. The initial minute and
// minutes interrupted by a clock jump, suspension or shutdown are excluded.
// A paused demo is still observed (its generation rate is zero).
type activityMinute struct {
	Minute             int64 // Unix minute
	Received, Matched  uint64
	Valid              bool
	DNS                uint64
	DNSObserved        bool
	IPS, Blocklists    uint64
	ProtectionObserved bool
}

type activityTracker struct {
	mu       sync.Mutex
	ring     []activityMinute
	current  activityMinute
	last     time.Time
	high     int64
	history  *history
	pending  chan activityMinute
	lost     uint64
	failed   bool
	flushing bool
	mode     string
	cache    map[string]activityReport
	clock    func() time.Time
}

func newActivity(now time.Time, h *history, mode string) (*activityTracker, error) {
	n := activityMinutes
	if h != nil {
		n = min(n, h.cfg.days*1440)
	}
	minute := now.Unix() / 60
	a := &activityTracker{ring: make([]activityMinute, n), current: activityMinute{Minute: minute}, last: now, high: minute, history: h, mode: mode, cache: make(map[string]activityReport), clock: time.Now}
	if h != nil {
		a.pending = make(chan activityMinute, 8)
		h.mu.Lock()
		rows, err := h.db.loadActivity(minute-int64(n), int64(n))
		h.mu.Unlock()
		if err != nil {
			return nil, err
		}
		for i := len(rows) - 1; i >= 0; i-- {
			b := rows[i]
			a.put(b)
			a.high = max(a.high, b.Minute)
		}
	}
	return a, nil
}

func (a *activityTracker) put(b activityMinute) {
	a.ring[int(b.Minute%int64(len(a.ring))+int64(len(a.ring)))%len(a.ring)] = b
}
func (a *activityTracker) get(m int64) activityMinute {
	b := a.ring[int(m%int64(len(a.ring))+int64(len(a.ring)))%len(a.ring)]
	if b.Minute != m {
		return activityMinute{Minute: m}
	}
	return b
}

// Must hold a.mu. Comparing monotonic and wall time also catches NTP steps
// within a minute; ordinary small adjustments do not create a gap.
func (a *activityTracker) advance(now time.Time) {
	m := now.Unix() / 60
	elapsed := now.Sub(a.last)
	wall := time.Duration(now.UnixNano() - a.last.UnixNano())
	gap := elapsed < 0 || elapsed > activityGap || wall < 0 || wall-elapsed > time.Second || elapsed-wall > time.Second
	a.last = now
	if gap {
		a.current.Valid = false
	}
	if m == a.current.Minute {
		return
	}
	nextValid := !gap && m == a.current.Minute+1 && m > a.high
	if nextValid && a.current.Valid {
		b := a.current
		b.DNSObserved = true
		b.ProtectionObserved = true
		a.put(b)
		clear(a.cache)
		if a.pending != nil {
			select {
			case a.pending <- b:
			default:
				a.lost++
				a.failed = true
			}
		}
	}
	a.current = activityMinute{Minute: m, Valid: nextValid}
	if m > a.high {
		a.high = m
	}
}

func (a *activityTracker) begin(now time.Time) {
	a.current = activityMinute{Minute: now.Unix() / 60}
	a.high = max(a.high, a.current.Minute)
	a.last = now
}

func (a *activityTracker) record(received, matched uint64) { a.recordWithDNS(received, matched, 0) }

func (a *activityTracker) recordWithDNS(received, matched, dns uint64) {
	a.recordProtection(received, matched, dns, 0, 0)
}

func (a *activityTracker) recordProtection(received, matched, dns, ips, blocklists uint64) {
	if a == nil {
		return
	}
	a.mu.Lock()
	defer a.mu.Unlock()
	a.count(a.clock(), received, matched)
	if a.current.Valid {
		a.current.DNS += dns
		a.current.IPS += ips
		a.current.Blocklists += blocklists
	}
}

// count requires a.mu; tests supply a deterministic clock.
func (a *activityTracker) count(now time.Time, received, matched uint64) {
	a.advance(now)
	if a.current.Valid {
		a.current.Received += received
		a.current.Matched += matched
	}
}

// One sampler per source, regardless of viewers. No disk I/O in ingestion.
// Completed buckets are immutable; failures leave the in-memory report usable.
func (a *activityTracker) flush() {
	if a.pending == nil {
		return
	}
	for i := 0; i < cap(a.pending); i++ {
		select {
		case b := <-a.pending:
			a.mu.Lock()
			a.flushing = true
			a.mu.Unlock()
			h := a.history
			h.mu.Lock()
			err := h.db.saveActivity(b, int64(len(a.ring)))
			h.mu.Unlock()
			a.mu.Lock()
			if err != nil {
				a.lost++
				if !a.failed {
					log.Printf("Activity write failed (%s): %v", a.mode, err)
				}
			}
			a.failed = err != nil
			a.flushing = false
			a.mu.Unlock()
		default:
			return
		}
	}
}

func (a *activityTracker) run(ctx context.Context) {
	tick := time.NewTicker(time.Second)
	defer tick.Stop()
	for {
		select {
		case <-ctx.Done():
			a.flush()
			return
		case <-tick.C:
			a.record(0, 0)
			a.flush()
		}
	}
}

type activityPoint struct {
	Start                     time.Time `json:"start"`
	ObservedSeconds           int       `json:"observed_seconds"`
	Received                  uint64    `json:"received"`
	Matched                   uint64    `json:"matched"`
	DNS                       uint64    `json:"dns"`
	DNSObservedSeconds        int       `json:"dns_observed_seconds"`
	IPS                       uint64    `json:"ips"`
	Blocklists                uint64    `json:"blocklists"`
	ProtectionObservedSeconds int       `json:"protection_observed_seconds"`
}
type activityReport struct {
	Mode                      string          `json:"mode"`
	Period                    string          `json:"period"`
	From                      time.Time       `json:"from"`
	To                        time.Time       `json:"to"`
	RequestedSeconds          int             `json:"requested_seconds"`
	ObservedSeconds           int             `json:"observed_seconds"`
	Received                  uint64          `json:"received"`
	Matched                   uint64          `json:"matched"`
	DNS                       uint64          `json:"dns"`
	DNSObservedSeconds        int             `json:"dns_observed_seconds"`
	IPS                       uint64          `json:"ips"`
	Blocklists                uint64          `json:"blocklists"`
	ProtectionObservedSeconds int             `json:"protection_observed_seconds"`
	DNSRecent                 []activityPoint `json:"dns_recent"`
	LastMinute                activityPoint   `json:"last_minute"`
	Buckets                   []activityPoint `json:"buckets"`
	Persistent                bool            `json:"persistent"`
	Pending                   int             `json:"pending"`
	Lost                      uint64          `json:"lost_minutes_since_start"`
	WriteError                bool            `json:"write_error"`
}

// Called with a.mu held.
func (a *activityTracker) pendingCount() int {
	n := len(a.pending)
	if a.flushing {
		n++
	}
	return n
}

type activityHealth struct {
	Persistent      bool   `json:"persistent"`
	RetainedMinutes int    `json:"retained_minutes"`
	Pending         int    `json:"pending"`
	Lost            uint64 `json:"lost_minutes_since_start"`
	WriteError      bool   `json:"write_error"`
}

func (a *activityTracker) health() *activityHealth {
	if a == nil {
		return nil
	}
	a.mu.Lock()
	defer a.mu.Unlock()
	return &activityHealth{a.history != nil, len(a.ring), a.pendingCount(), a.lost, a.failed}
}

func (a *activityTracker) report(now time.Time, p historyPeriod) activityReport {
	a.mu.Lock()
	defer a.mu.Unlock()
	end := now.Unix() / 60
	if r, ok := a.cache[p.name]; ok && r.To.Unix() == end*60 {
		r.Pending = a.pendingCount()
		r.Lost = a.lost
		r.WriteError = a.failed
		return r
	}
	n, step := int64(p.duration/time.Minute), int64(p.step/time.Minute)
	r := activityReport{Mode: a.mode, Period: p.name, From: time.Unix((end-n)*60, 0).UTC(), To: time.Unix(end*60, 0).UTC(), RequestedSeconds: int(n * 60), Persistent: a.history != nil, Pending: a.pendingCount(), Lost: a.lost, WriteError: a.failed}
	// Only the configured retained range is eligible, including when a ring slot
	// happens to contain an older minute not yet overwritten.
	for start := end - n; start < end; start += step {
		point := activityPoint{Start: time.Unix(start*60, 0).UTC()}
		for m := max(start, end-int64(len(a.ring))); m < min(start+step, end); m++ {
			b := a.get(m)
			if !b.Valid {
				continue
			}
			point.ObservedSeconds += 60
			point.Received += b.Received
			point.Matched += b.Matched
			if b.ProtectionObserved {
				point.IPS += b.IPS
				point.Blocklists += b.Blocklists
				point.ProtectionObservedSeconds += 60
			}
			if b.DNSObserved {
				point.DNS += b.DNS
				point.DNSObservedSeconds += 60
			}
		}
		r.ObservedSeconds += point.ObservedSeconds
		r.Received += point.Received
		r.Matched += point.Matched
		r.IPS += point.IPS
		r.Blocklists += point.Blocklists
		r.ProtectionObservedSeconds += point.ProtectionObservedSeconds
		r.DNS += point.DNS
		r.DNSObservedSeconds += point.DNSObservedSeconds
		r.Buckets = append(r.Buckets, point)
	}
	r.LastMinute = activityPoint{Start: time.Unix((end-1)*60, 0).UTC()}
	if b := a.get(end - 1); b.Valid {
		r.LastMinute.ObservedSeconds = 60
		r.LastMinute.Received = b.Received
		r.LastMinute.Matched = b.Matched
		if b.ProtectionObserved {
			r.LastMinute.IPS = b.IPS
			r.LastMinute.Blocklists = b.Blocklists
			r.LastMinute.ProtectionObservedSeconds = 60
		}
		if b.DNSObserved {
			r.LastMinute.DNS = b.DNS
			r.LastMinute.DNSObservedSeconds = 60
		}
	}
	r.DNSRecent = make([]activityPoint, 0, 3)
	for m := end - 1; m >= end-int64(len(a.ring)) && len(r.DNSRecent) < 3; m-- {
		b := a.get(m)
		if b.Valid && b.DNSObserved {
			r.DNSRecent = append(r.DNSRecent, activityPoint{Start: time.Unix(m*60, 0).UTC(), DNS: b.DNS, DNSObservedSeconds: 60})
		}
	}
	a.cache[p.name] = r
	return r
}

func activityHandler(s *store) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		p, ok := historyPeriods[r.URL.Query().Get("period")]
		if !ok || p.name == "30d" {
			http.Error(w, "Invalid activity period", http.StatusBadRequest)
			return
		}
		if s == nil || s.activity == nil {
			http.Error(w, "Activity unavailable", http.StatusServiceUnavailable)
			return
		}
		writeJSON(w, s.activity.report(time.Now(), p))
	}
}
