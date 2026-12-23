// SPDX-FileCopyrightText: 2026 raffe1234
// SPDX-License-Identifier: AGPL-3.0-or-later

package main

import (
	"encoding/json"
	"net"
	"net/http"
	"net/http/httptest"
	"net/netip"
	"strings"
	"sync"
	"testing"
	"time"
)

func TestReceiverDiagnosticsTransportPolicy(t *testing.T) {
	live := &store{}
	demo := newDemoStore()
	allowed := netip.MustParseAddr("192.0.2.1")
	unknown := netip.MustParseAddr("::ffff:192.0.2.99")
	initial := live.receiverDiagnosticSnapshot()
	if initial.Datagrams != 0 || initial.Accepted != 0 || initial.LastDatagram != "" || initial.LastUnknownSender != "" || initial.MaxDatagramBytes != maxSyslogBytes {
		t.Fatal(initial)
	}
	send := func(sender netip.Addr, text string) { acceptTestSyslog(live, allowed, sender, []byte(text), "red0") }
	// Neither a valid drop from an unknown sender nor an oversized datagram
	// (even from a configured sender) must reach the ordinary statistics.
	send(unknown, testDrop)
	send(allowed, strings.Repeat("x", maxSyslogBytes+1))
	send(unknown, strings.Repeat("x", maxSyslogBytes+1))
	rejected := live.receiverDiagnosticSnapshot()
	if rejected.Datagrams != 3 || rejected.Accepted != 0 || rejected.RejectedUnknownSender != 1 || rejected.RejectedOversized != 2 ||
		rejected.LastUnknownSender != "192.0.2.99" || rejected.LastUnknownAt == "" || rejected.LastOversizedAt == "" || rejected.LastDatagram == "" || rejected.LastAccepted != "" {
		t.Fatal(rejected)
	}
	if s := live.snapshot(); s.Received != 0 || s.Total != 0 || s.LastReceived != "" {
		t.Fatal(s)
	}
	send(allowed, "unmatched syslog")
	send(allowed, testDrop)
	send(netip.MustParseAddr("2001:db8::99"), "rejected-private-test-payload")
	acceptTestSyslog(demo, allowed, unknown, []byte(testDrop), "red0")
	current := live.receiverDiagnosticSnapshot()
	if current.Datagrams != 6 || current.Accepted != 2 || current.RejectedUnknownSender != 2 || current.RejectedOversized != 2 ||
		current.LastUnknownSender != "2001:db8::99" || current.LastAccepted == "" {
		t.Fatal(current)
	}
	if s := live.snapshot(); s.Received != 2 || s.Total != 1 || s.LastReceived == "" {
		t.Fatal(s)
	}
	if s := demo.receiverDiagnosticSnapshot(); s.Datagrams != 0 || s.LastUnknownAt != "" {
		t.Fatal(s)
	}
	if sourceSettings(demo, false).ReceiverDiagnostics != nil || sourceSettings(nil, true).ReceiverDiagnostics != nil {
		t.Fatal("diagnostics exposed for unavailable or synthetic receiver")
	}
}

func TestReceiverDiagnosticsActualUDP(t *testing.T) {
	receiver := relayListener(t)
	// Use actual UDP transport address on loopback. A different configured
	// sender models forwarding which changes the transport source address.
	sender, err := net.DialUDP("udp4", nil, receiver.LocalAddr().(*net.UDPAddr))
	if err != nil {
		t.Fatal(err)
	}
	defer sender.Close()
	allowed := sender.LocalAddr().(*net.UDPAddr).AddrPort().Addr()
	other := netip.MustParseAddr("192.0.2.1")
	live := &store{}
	read := func(expected netip.Addr, payload string) {
		t.Helper()
		if _, err := sender.Write([]byte(payload)); err != nil {
			t.Fatal(err)
		}
		if err := receiver.SetReadDeadline(time.Now().Add(time.Second)); err != nil {
			t.Fatal(err)
		}
		data := make([]byte, maxSyslogBytes+1)
		n, addr, err := receiver.ReadFromUDPAddrPort(data)
		if err != nil {
			t.Fatal(err)
		}
		acceptTestSyslog(live, expected, addr.Addr(), data[:n], "red0")
	}
	read(other, testDrop)
	read(allowed, testDrop)
	read(allowed, strings.Repeat("x", maxSyslogBytes+100))
	got := live.receiverDiagnosticSnapshot()
	if got.Datagrams != 3 || got.Accepted != 1 || got.RejectedUnknownSender != 1 || got.RejectedOversized != 1 ||
		got.LastUnknownSender != allowed.String() || live.snapshot().Total != 1 {
		t.Fatal(got)
	}
}

func TestReceiverDiagnosticsAdminOnly(t *testing.T) {
	live, demo := &store{}, newDemoStore()
	allowed, unknown := netip.MustParseAddr("192.0.2.1"), netip.MustParseAddr("192.0.2.99")
	acceptTestSyslog(live, allowed, unknown, []byte("rejected-private-test-payload"), "red0")
	acceptTestSyslog(live, allowed, allowed, []byte(testDrop), "red0")
	admin, cookie := testAdmin(t)
	mux := http.NewServeMux()
	applicationRoutes(mux, live, demo, nil, nil, admin, nil)
	for _, tc := range []struct {
		path          string
		authenticated bool
		code          int
		visible       bool
	}{
		{"/api/status", false, 200, false},
		{"/api/settings", false, 401, false},
		{"/api/settings", true, 200, true},
	} {
		r := httptest.NewRequest("GET", tc.path, nil)
		if tc.authenticated {
			r.AddCookie(cookie)
		}
		w := httptest.NewRecorder()
		mux.ServeHTTP(w, r)
		body := w.Body.String()
		if w.Code != tc.code || strings.Contains(body, `"receiver_diagnostics"`) != tc.visible ||
			strings.Contains(body, unknown.String()) != tc.visible || strings.Contains(body, "rejected-private-test-payload") {
			t.Fatal(tc, w.Code, body)
		}
		if tc.visible {
			var data struct{ Live, Demo settingsSource }
			if err := json.Unmarshal(w.Body.Bytes(), &data); err != nil {
				t.Fatal(err)
			}
			if data.Live.ReceiverDiagnostics == nil || data.Live.ReceiverDiagnostics.Datagrams != 2 || data.Demo.ReceiverDiagnostics != nil || w.Header().Get("Cache-Control") != "no-store" {
				t.Fatal(body)
			}
		}
	}
}

func TestReceiverDiagnosticSnapshotConcurrent(t *testing.T) {
	live := &store{}
	allowed, unknown := netip.MustParseAddr("192.0.2.1"), netip.MustParseAddr("192.0.2.99")
	var wg sync.WaitGroup
	wg.Add(1)
	go func() {
		defer wg.Done()
		for i := 0; i < 100; i++ {
			acceptTestSyslog(live, allowed, allowed, []byte(testDrop), "red0")
			acceptTestSyslog(live, allowed, unknown, []byte(testDrop), "red0")
		}
	}()
	for i := 0; i < 100; i++ {
		d := live.receiverDiagnosticSnapshot()
		if d.Datagrams != d.Accepted+d.RejectedUnknownSender+d.RejectedOversized {
			t.Error(d)
		}
	}
	wg.Wait()
	d := live.receiverDiagnosticSnapshot()
	if d.Datagrams != 200 || d.Accepted != 100 || d.RejectedUnknownSender != 100 {
		t.Fatal(d)
	}
}
