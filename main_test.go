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
		s.add(fmt.Sprintf("ipfire kernel: DROP_INPUT IN=red0 SRC=8.8.8.8 PROTO=TCP DPT=%d", i), "red0")
	}
	s.add("unrelated", "red0")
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
