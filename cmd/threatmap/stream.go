// SPDX-FileCopyrightText: 2026 raffe1234
// SPDX-License-Identifier: AGPL-3.0-or-later

package main

import (
	"encoding/json"
	"fmt"
	"net/http"
	"reflect"
	"sync"
	"time"
)

const (
	streamInterval     = 200 * time.Millisecond
	streamHeartbeat    = 15 * time.Second
	streamWriteTimeout = 5 * time.Second
	streamMaxClients   = 16
)

// A single publisher shares immutable, encoded snapshots across clients.
// Each client has only one pending frame; newer snapshots replace older ones.
type streamHub struct {
	individual [maxFirewalls]*streamHub
	store      *store
	mu         sync.Mutex
	clients    map[chan []byte]struct{}
	latest     []byte
	previous   snapshot
	heartbeat  time.Duration
}

func newStreamHub(s *store, heartbeat time.Duration) *streamHub {
	h := &streamHub{store: s, clients: make(map[chan []byte]struct{}), heartbeat: heartbeat}
	for i, view := range s.individual {
		if view != nil {
			h.individual[i] = newStreamHub(view, heartbeat)
		}
	}
	return h
}

func snapshotFrame(next snapshot) ([]byte, error) {
	data, err := json.Marshal(next)
	if err != nil {
		return nil, err
	}
	return []byte(fmt.Sprintf("event: snapshot-v1\ndata: %s\n\n", data)), nil
}

// Called under hub.mu; no network writes occur while holding any lock.
func (h *streamHub) publishLocked() {
	next, changed := h.store.snapshotSince(h.previous, h.latest == nil)
	if !changed {
		return
	}
	frame, err := snapshotFrame(next)
	if err != nil {
		return
	}
	h.latest = frame
	h.previous = next
	for ch := range h.clients {
		select {
		case <-ch:
		default:
		}
		ch <- h.latest // Only the hub sends; the channel now has space.
	}
}

func (h *streamHub) run(done <-chan struct{}) {
	ticker := time.NewTicker(streamInterval)
	defer ticker.Stop()
	for {
		select {
		case <-done:
			return
		case <-ticker.C:
			h.publishActive()
			for _, child := range h.individual {
				if child != nil {
					child.publishActive()
				}
			}
		}
	}
}

func (h *streamHub) publishActive() {
	h.mu.Lock()
	defer h.mu.Unlock()
	if len(h.clients) > 0 {
		h.publishLocked()
	}
}

func (h *streamHub) subscribe() (chan []byte, bool) {
	h.mu.Lock()
	defer h.mu.Unlock()
	if len(h.clients) >= streamMaxClients {
		return nil, false
	}
	h.publishLocked()
	// The cached frame may be hours old when the receiver is idle. Give
	// only the joining client a current server clock without replaying an
	// unchanged snapshot to established subscribers.
	initial := h.previous
	initial.AsOf = time.Now().UTC()
	frame, err := snapshotFrame(initial)
	if err != nil {
		return nil, false
	}
	ch := make(chan []byte, 1)
	ch <- frame
	h.clients[ch] = struct{}{}
	return ch, true
}

func (h *streamHub) unsubscribe(ch chan []byte) {
	h.mu.Lock()
	defer h.mu.Unlock()
	delete(h.clients, ch)
}

func (h *streamHub) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	ch, ok := h.subscribe()
	if !ok {
		http.Error(w, "Too many live clients", http.StatusServiceUnavailable)
		return
	}
	defer h.unsubscribe(ch)
	controller := http.NewResponseController(w)
	// Override the server's absolute WriteTimeout for this response only.
	// Clear the deadline between writes, then bound each write + flush.
	if err := controller.SetWriteDeadline(time.Time{}); err != nil {
		http.Error(w, "Streaming unavailable", http.StatusInternalServerError)
		return
	}
	w.Header().Set("Content-Type", "text/event-stream; charset=utf-8")
	w.Header().Set("Cache-Control", "no-store")
	w.Header().Set("X-Accel-Buffering", "no")
	write := func(data []byte) error {
		if err := controller.SetWriteDeadline(time.Now().Add(streamWriteTimeout)); err != nil {
			return err
		}
		if _, err := w.Write(data); err != nil {
			return err
		}
		if err := controller.Flush(); err != nil {
			return err
		}
		return controller.SetWriteDeadline(time.Time{})
	}
	ticker := time.NewTicker(h.heartbeat)
	defer ticker.Stop()
	for {
		select {
		case <-r.Context().Done():
			return
		case frame := <-ch:
			if err := write(frame); err != nil {
				return
			}
		case <-ticker.C:
			if err := write([]byte(": heartbeat\n\n")); err != nil {
				return
			}
		}
	}
}

// Compare inexpensive counters and GeoIP status before copying the event ring.
// GeoIP status is read outside store.mu to avoid nested store/manager locks.
func (s *store) snapshotSince(previous snapshot, force bool) (snapshot, bool) {
	var status geoStatus
	if s.geo != nil {
		status = s.geo.Status()
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	if !force && s.received == previous.Received && s.total == previous.Total && s.dns.total == previous.DNS.Total && s.blocklists.total == previous.Blocklists.Total && reflect.DeepEqual(status, previous.GeoIP) && reflect.DeepEqual(s.demo, previous.Demo) {
		return snapshot{}, false
	}
	return s.snapshotLocked(status), true
}
