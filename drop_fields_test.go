// SPDX-FileCopyrightText: 2026 raffe1234
// SPDX-License-Identifier: AGPL-3.0-or-later

package main

import (
	"fmt"
	"strings"
	"testing"
)

func BenchmarkDropFields(b *testing.B) {
	for _, n := range []int{0, 16, 128} {
		line := testDrop
		for i := 0; i < n; i++ {
			line += fmt.Sprintf(" EXTRA%d=value", i)
		}
		b.Run(fmt.Sprintf("extra%d", n), func(b *testing.B) {
			b.ReportAllocs()
			for i := 0; i < b.N; i++ {
				if _, ok := parse(line, "red0"); !ok {
					b.Fatal("drop rejected")
				}
			}
		})
	}
}

func TestDropFieldBounds(t *testing.T) {
	line := testDrop + strings.Repeat(" ", maxSyslogBytes-len(testDrop))
	if _, ok := parse(line, "red0"); !ok {
		t.Error("rejected maximum size")
	}
	if _, ok := parse(line+" ", "red0"); ok {
		t.Error("accepted oversized input")
	}
	if _, ok := parse(strings.Replace(testDrop, "IN=", "IN= IN=", 1), "red0"); ok {
		t.Error("overrode empty interface")
	}
	e, ok := parse(strings.Replace(testDrop, "DPT=", "DPT= DPT=", 1), "red0")
	if !ok || e.Port != "" {
		t.Error("overrode empty port")
	}
	e, ok = parse(testDrop+" IN=green0 SRC=10.0.0.1 PROTO=UDP DPT=80", "red0")
	if !ok || e.Source != "192.0.2.77" || e.Port != "443" || e.Protocol != "TCP" {
		t.Error(e)
	}
}
