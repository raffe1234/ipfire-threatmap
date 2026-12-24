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
	live.receiver.AcceptAny = true
	read(other, testDrop)
	got = live.receiverDiagnosticSnapshot()
	if got.Datagrams != 4 || got.Accepted != 2 || got.AcceptedUnconfigured != 1 || got.RejectedUnknownSender != 1 || live.snapshot().Total != 2 {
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

func TestAnySenderAttribution(t *testing.T) {
	known, other, unknown := netip.MustParseAddr("192.0.2.1"), netip.MustParseAddr("192.0.2.2"), netip.MustParseAddr("172.17.0.1")
	for _, multi := range []bool{false, true} {
		fws := []firewallConfig{{id: 1, sender: known, wan: "red0"}}
		if multi {
			fws = append(fws, firewallConfig{id: 3, sender: other, wan: "ppp0"})
		}
		s := &store{firewalls: fws, receiver: receiverSettings{AcceptAny: true}}
		s.initFirewallViews()
		acceptSyslog(s, fws, known, []byte(testDrop))
		acceptSyslog(s, fws, unknown, []byte(testDrop))
		acceptSyslog(s, fws, unknown, []byte(strings.Repeat("x", maxSyslogBytes+1)))
		snap, d := s.snapshot(), s.receiverDiagnosticSnapshot()
		if snap.Received != 2 || snap.Total != 2 || d.Datagrams != 3 || d.Accepted != 2 || d.AcceptedUnconfigured != 1 || d.RejectedOversized != 1 || d.RejectedUnknownSender != 0 || d.LastUnconfiguredSender != unknown.String() || d.LastUnconfiguredAt == "" {
			t.Fatal(multi, snap, d)
		}
		if multi {
			if d.Unattributed != 1 || snap.Events[0].FirewallID != 0 || s.individual[0].snapshot().Received != 1 || s.individual[2].snapshot().Received != 0 {
				t.Fatal(snap, d)
			}
			for _, msg := range []string{sampleIPS, sampleBlocklist, sampleDNS} {
				acceptSyslog(s, fws, unknown, []byte(msg))
			}
			combined := s.snapshot()
			if combined.IPS.Total != 1 || combined.IPS.Events[0].FirewallID != 0 || combined.IPS.Events[0].Direction != "unknown" || combined.Blocklists.Total != 1 || combined.Blocklists.Events[0].FirewallID != 0 || combined.Blocklists.Events[0].Direction != "unknown" || combined.DNS.Total != 1 || s.individual[0].snapshot().Received != 1 || s.individual[2].snapshot().Received != 0 {
				t.Fatal(combined)
			}
		} else if d.Unattributed != 0 || snap.Events[0].FirewallID != 1 || s.individual[0].snapshot().Received != 2 {
			t.Fatal(snap, d)
		}
	}
}

func TestAnySenderDoesNotRelayUnconfigured(t *testing.T) {
	c := relayListener(t)
	r := startRelay([]netip.AddrPort{c.LocalAddr().(*net.UDPAddr).AddrPort()})
	known := netip.MustParseAddr("192.0.2.1")
	fws := []firewallConfig{{id: 1, sender: known, wan: "red0"}}
	s := &store{relay: r, receiver: receiverSettings{AcceptAny: true}}
	acceptSyslog(s, fws, netip.MustParseAddr("172.17.0.1"), []byte(testDrop))
	acceptSyslog(s, fws, known, []byte(testDrop))
	r.close()
	if s.snapshot().Received != 2 || r.status().Targets[0].Enqueued != 1 || r.status().Targets[0].Sent != 1 {
		t.Fatal(s.snapshot(), r.status())
	}
}

func TestReceiverDiagnosticFormatsAndWAN(t *testing.T) {
	live := &store{}
	fw := firewallConfig{id: 1, wan: "red0"}
	for _, line := range []string{
		sampleIPS, "<172>suricata-reporter[12]: Reloading...",
		"Dec 24 12:00:00 ipfire suricata[15]: different format",
		"other: suricata-reporter[12]: text",
		strings.Replace(testDrop, "IN=red0", "IN=ppp0", 1),
		strings.Replace(testDrop, "IN=red0", "IN=green0", 1),
		testDrop,
	} {
		live.add(line, fw)
	}
	r := live.receiverDiagnosticSnapshot()
	if r.Accepted != 7 || r.SuricataMessages != 3 || r.IPSParsed != 1 || r.SuricataUnrecognized != 2 || r.Unmatched != 5 {
		t.Fatal(r)
	}
	if len(r.WANMismatches) != 1 || r.WANMismatches[0] != (wanMismatch{FirewallID: 1, Configured: "red0", Observed: "ppp0", Count: 1}) {
		t.Fatal(r.WANMismatches)
	}
	live.add(strings.Replace(testDrop, "IN=red0", "IN=ppp0", 1), firewallConfig{})
	if r := live.receiverDiagnosticSnapshot(); r.WANMismatches[0].Count != 1 {
		t.Fatal(r)
	}
}
