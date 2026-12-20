// SPDX-FileCopyrightText: 2026 raffe1234
// SPDX-License-Identifier: AGPL-3.0-or-later

package main

import (
	"fmt"
	"testing"
)

func TestParse(t *testing.T) {
	for _, tc := range []struct {
		line string
		want bool
	}{
		{"<4>Dec  4 11:00:00 ipfire kernel: DROP_INPUT IN=red0 OUT= SRC=8.8.8.8 DST=192.0.2.1 PROTO=TCP DPT=443", true},
		{"Dec 4 ipfire klogd: DROP_FORWARD IN=red0 OUT=green0 SRC=2001:4860:4860::8888 PROTO=UDP DPT=53", true},
		{"ipfire kernel: DROP_INPUT IN=green0 SRC=8.8.8.8 PROTO=TCP DPT=443", false},
		{"ipfire kernel: DROP_INPUT IN=red0 SRC=192.168.1.1 PROTO=TCP DPT=443", false},
		{"ipfire kernel: DROP_INPUT IN=red0 SRC=::ffff:192.168.1.1 PROTO=TCP DPT=443", false},
		{"ipfire kernel: DROP_INPUT IN=red0 SRC=bad PROTO=TCP DPT=443", false},
		{"ipfire kernel: FORWARDFW IN=red0 SRC=8.8.8.8 PROTO=TCP DPT=443", false},
		{"ipfire app: DROP_INPUT IN=red0 SRC=8.8.8.8 PROTO=TCP DPT=443", false},
	} {
		e, ok := parse(tc.line, "red0")
		if ok != tc.want {
			t.Errorf("parse(%q) = %v; want %v", tc.line, ok, tc.want)
		}
		if ok && e.Source == "" {
			t.Fatal("missing source")
		}
	}
}
func TestStoreBounded(t *testing.T) {
	s := &store{}
	for i := 0; i < 105; i++ {
		s.addTest(fmt.Sprintf("ipfire kernel: DROP_INPUT IN=red0 SRC=8.8.8.8 PROTO=TCP DPT=%d", i), "red0")
	}
	s.addTest("unrelated", "red0")
	got := s.snapshot()
	if got.Total != 105 || got.Received != 106 || len(got.Events) != 100 || got.Events[0].Port != "104" || got.Events[99].Port != "5" {
		t.Fatalf("unexpected snapshot: %+v", got)
	}
}

func TestParseSyslogPort(t *testing.T) {
	for _, tc := range []struct {
		value string
		want  int
		valid bool
	}{
		{"", 1514, true},
		{"514", 514, true},
		{"65535", 65535, true},
		{"0", 0, false},
		{"65536", 0, false},
		{"-1", 0, false},
		{"abc", 0, false},
	} {
		got, err := parseSyslogPort(tc.value)
		if got != tc.want || (err == nil) != tc.valid {
			t.Errorf("parseSyslogPort(%q) = %d, %v; want %d, valid=%v", tc.value, got, err, tc.want, tc.valid)
		}
	}
}

// sysklogd 2.7.2 forwards kernel records without a timestamp or hostname.
// Addresses and MACs in these fixtures are reserved or synthetic.
func TestParseForwardedSyslog(t *testing.T) {
	for _, tc := range []struct {
		name, line, wan, rule, source, protocol, port string
		want                                          bool
	}{
		{"compact input", "<4>kernel: DROP_INPUT IN=red0 OUT= MAC=02:00:00:00:00:01:02:00:00:00:00:02:08:00 SRC=192.0.2.77 DST=198.51.100.10 LEN=40 TOS=0x00 PREC=0x00 TTL=240 ID=37902 PROTO=TCP SPT=48304 DPT=47960 WINDOW=1024 RES=0x00 SYN URGP=0", "red0", "DROP_INPUT", "192.0.2.77", "TCP", "47960", true},
		{"compact hostile", "<4>kernel: DROP_HOSTILE IN=red0 OUT= SRC=203.0.113.12 DST=198.51.100.10 PROTO=TCP SPT=50434 DPT=8888", "red0", "DROP_HOSTILE", "203.0.113.12", "TCP", "8888", true},
		{"compact forward", "<4>klogd: DROP_FORWARD IN=red0 OUT=green0 SRC=192.0.2.2 PROTO=UDP DPT=53", "red0", "DROP_FORWARD", "192.0.2.2", "UDP", "53", true},
		{"legacy hostile", "<4>Dec 4 13:54:01 ipfire kernel: DROP_HOSTILE IN=red0 OUT= SRC=203.0.113.12 PROTO=TCP DPT=8888", "red0", "DROP_HOSTILE", "203.0.113.12", "TCP", "8888", true},
		{"custom WAN", "<4>kernel: DROP_INPUT IN=ppp0 SRC=192.0.2.2 PROTO=ICMP", "ppp0", "DROP_INPUT", "192.0.2.2", "ICMP", "", true},
		{"wrong interface", "<4>kernel: DROP_HOSTILE IN=green0 SRC=192.0.2.2 PROTO=TCP DPT=443", "red0", "", "", "", "", false},
		{"private source", "<4>kernel: DROP_HOSTILE IN=red0 SRC=192.168.1.1 PROTO=TCP DPT=443", "red0", "", "", "", "", false},
		{"other application", "<4>app: DROP_INPUT IN=red0 SRC=192.0.2.2 PROTO=TCP DPT=443", "red0", "", "", "", "", false},
		{"invalid priority", "<192>kernel: DROP_INPUT IN=red0 SRC=192.0.2.2 PROTO=TCP DPT=443", "red0", "", "", "", "", false},
		{"non-numeric priority", "<abc>kernel: DROP_INPUT IN=red0 SRC=192.0.2.2 PROTO=TCP DPT=443", "red0", "", "", "", "", false},
	} {
		t.Run(tc.name, func(t *testing.T) {
			e, ok := parse(tc.line, tc.wan)
			if ok != tc.want {
				t.Fatalf("matched = %v; want %v", ok, tc.want)
			}
			if ok && (e.Rule != tc.rule || e.Source != tc.source || e.Protocol != tc.protocol || e.Port != tc.port) {
				t.Fatalf("unexpected event: %+v", e)
			}
		})
	}
}
