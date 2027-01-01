// SPDX-FileCopyrightText: 2026 raffe1234
// SPDX-License-Identifier: AGPL-3.0-or-later

package main

import (
	"bufio"
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"
	"time"
)

const testDrop = "<4>kernel: DROP_INPUT IN=red0 SRC=192.0.2.77 PROTO=TCP DPT=443"

type streamTestGeo struct {
	mu     sync.Mutex
	status geoStatus
}

func (g *streamTestGeo) Lookup(string) *locationInfo { return nil }
func (g *streamTestGeo) Close()                      {}
func (g *streamTestGeo) Status() geoStatus           { g.mu.Lock(); defer g.mu.Unlock(); return g.status }
func (g *streamTestGeo) set(status geoStatus)        { g.mu.Lock(); defer g.mu.Unlock(); g.status = status }

func readStreamFrame(t *testing.T, r *bufio.Reader) string {
	t.Helper()
	var lines []string
	for {
		line, err := r.ReadString('\n')
		if err != nil {
			t.Fatal(err)
		}
		if line == "\n" {
			return strings.Join(lines, "")
		}
		lines = append(lines, line)
	}
}
func readStreamSnapshot(t *testing.T, r *bufio.Reader) snapshot {
	t.Helper()
	for {
		frame := readStreamFrame(t, r)
		if strings.HasPrefix(frame, ":") {
			continue
		}
		const prefix = "event: snapshot-v1\ndata: "
		if !strings.HasPrefix(frame, prefix) {
			t.Fatalf("unexpected frame %q", frame)
		}
		var result snapshot
		if err := json.Unmarshal([]byte(strings.TrimPrefix(frame, prefix)), &result); err != nil {
			t.Fatal(err)
		}
		return result
	}
}
func waitClients(t *testing.T, h *streamHub, want int) {
	t.Helper()
	deadline := time.Now().Add(2 * time.Second)
	for time.Now().Before(deadline) {
		h.mu.Lock()
		n := len(h.clients)
		h.mu.Unlock()
		if n == want {
			return
		}
		time.Sleep(10 * time.Millisecond)
	}
	t.Fatalf("client count did not reach %d", want)
}
func TestStreamHTTP(t *testing.T) {
	geo := &streamTestGeo{}
	s := &store{geo: geo}
	h := newStreamHub(s, 50*time.Millisecond)
	done := make(chan struct{})
	defer close(done)
	go h.run(done)
	server := httptest.NewUnstartedServer(h)
	// Exercise the same absolute deadline mechanism as production, but keep
	// the regression test fast. The stream must survive multiple deadlines.
	server.Config.WriteTimeout = 100 * time.Millisecond
	server.Start()
	defer server.Close()
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	connect := func() (*http.Response, *bufio.Reader) {
		t.Helper()
		req, err := http.NewRequestWithContext(ctx, "GET", server.URL, nil)
		if err != nil {
			t.Fatal(err)
		}
		response, err := server.Client().Do(req)
		if err != nil {
			t.Fatal(err)
		}
		if response.StatusCode != 200 || !strings.HasPrefix(response.Header.Get("Content-Type"), "text/event-stream") || response.Header.Get("Cache-Control") != "no-store" || response.Header.Get("X-Accel-Buffering") != "no" {
			response.Body.Close()
			t.Fatalf("unexpected response %v %v", response.Status, response.Header)
		}
		return response, bufio.NewReader(response.Body)
	}
	a, ra := connect()
	defer a.Body.Close()
	if got := readStreamSnapshot(t, ra); got.Total != 0 || got.Events == nil {
		t.Fatalf("unexpected initial snapshot %+v", got)
	}
	b, rb := connect()
	defer b.Body.Close()
	readStreamSnapshot(t, rb)
	// No change: only heartbeat frames, including after WriteTimeout.
	for i := 0; i < 5; i++ {
		if frame := readStreamFrame(t, ra); frame != ": heartbeat\n" {
			t.Fatalf("unexpected idle frame %q", frame)
		}
	}
	s.addTest("unrelated", "red0")
	for _, r := range []*bufio.Reader{ra, rb} {
		if got := readStreamSnapshot(t, r); got.Received != 1 || got.Total != 0 {
			t.Fatalf("unmatched message missing: %+v", got)
		}
	}
	s.addTest(testDrop, "red0")
	for _, r := range []*bufio.Reader{ra, rb} {
		if got := readStreamSnapshot(t, r); got.Total != 1 || len(got.Events) != 1 {
			t.Fatalf("drop missing: %+v", got)
		}
	}
	s.addTest(sampleBlocklist, "red0")
	for _, r := range []*bufio.Reader{ra, rb} {
		if got := readStreamSnapshot(t, r); got.Received != 3 || got.Total != 1 || got.Blocklists.Total != 1 || len(got.Blocklists.Events) != 1 {
			t.Fatalf("blocklist-only snapshot missing: %+v", got)
		}
	}
	geo.set(geoStatus{Enabled: true, Verified: true, Updates: &updateStatus{UpdateResult: "Installed"}})
	if got := readStreamSnapshot(t, ra); !got.GeoIP.Verified || got.GeoIP.Updates.UpdateResult != "Installed" {
		t.Fatalf("GeoIP status missing: %+v", got)
	}
	a.Body.Close()
	b.Body.Close()
	waitClients(t, h, 0)
	c, rc := connect()
	defer c.Body.Close()
	if got := readStreamSnapshot(t, rc); got.Total != 1 || !got.GeoIP.Verified {
		t.Fatalf("resync missing: %+v", got)
	}
	c.Body.Close()
	waitClients(t, h, 0)
}

func TestStreamBoundedFanout(t *testing.T) {
	s := &store{}
	h := newStreamHub(s, streamHeartbeat)
	slow, ok := h.subscribe()
	if !ok {
		t.Fatal("subscribe failed")
	}
	defer h.unsubscribe(slow)
	fast, ok := h.subscribe()
	if !ok {
		t.Fatal("subscribe failed")
	}
	defer h.unsubscribe(fast)
	for i := 0; i < streamMaxClients-2; i++ {
		if _, ok := h.subscribe(); !ok {
			t.Fatal("unexpected client limit")
		}
	}
	recorder := httptest.NewRecorder()
	h.ServeHTTP(recorder, httptest.NewRequest("GET", "/api/stream", nil))
	if recorder.Code != http.StatusServiceUnavailable {
		t.Fatalf("limit response: %d", recorder.Code)
	}
	// The slow client never reads. Publish repeatedly while receiving a burst.
	done := make(chan struct{})
	go func() {
		defer close(done)
		for i := 0; i < capacity+20; i++ {
			s.addTest(testDrop, "red0")
			h.mu.Lock()
			h.publishLocked()
			h.mu.Unlock()
			<-fast
		}
	}()
	select {
	case <-done:
	case <-time.After(5 * time.Second):
		t.Fatal("slow subscriber blocked receiver/publisher")
	}
	if len(slow) != 1 {
		t.Fatalf("expected one pending frame, got %d", len(slow))
	}
	got := readStreamSnapshot(t, bufio.NewReader(strings.NewReader(string(<-slow))))
	if got.Total != capacity+20 || len(got.Events) != capacity {
		t.Fatalf("unexpected coalesced snapshot total %d", got.Total)
	}
}

func TestStreamReconnectRefreshesClockWithoutReplayingIdleFrame(t *testing.T) {
	s := &store{}
	s.addTest(testDrop, "red0")
	h := newStreamHub(s, streamHeartbeat)
	first, ok := h.subscribe()
	if !ok {
		t.Fatal("subscribe failed")
	}
	defer h.unsubscribe(first)
	<-first
	// Model an idle hub whose cached snapshot has not changed for an hour.
	h.mu.Lock()
	h.previous.AsOf = time.Now().UTC().Add(-time.Hour)
	cached := h.previous.AsOf
	h.latest, _ = snapshotFrame(h.previous)
	h.mu.Unlock()
	before := time.Now().UTC()
	second, ok := h.subscribe()
	if !ok {
		t.Fatal("reconnect failed")
	}
	defer h.unsubscribe(second)
	got := readStreamSnapshot(t, bufio.NewReader(strings.NewReader(string(<-second))))
	if got.AsOf.Before(before) || !got.AsOf.After(cached) || got.Total != 1 || len(got.Events) != 1 {
		t.Fatalf("reconnect clock or retained data invalid: %+v", got)
	}
	if len(first) != 0 {
		t.Fatal("idle reconnect replayed a frame to an existing subscriber")
	}
	if rest := s.snapshot(); rest.AsOf.Before(before) || rest.Total != 1 {
		t.Fatalf("HTTP snapshot missing current clock: %+v", rest)
	}
}
