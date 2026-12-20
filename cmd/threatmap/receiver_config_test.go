// SPDX-FileCopyrightText: 2026 raffe1234
// SPDX-License-Identifier: AGPL-3.0-or-later

package main

import (
	"strings"
	"testing"
)

func TestReceiverOptions(t *testing.T) {
	env := map[string]string{"IPFIRE_IP": "::ffff:192.0.2.1"}
	get := func(k string) string { return env[k] }
	cfg, err := readReceiverConfig(get)
	if err != nil || cfg.sender.String() != "192.0.2.1" || cfg.wan != "red0" || cfg.port != 1514 {
		t.Fatalf("defaults: %+v %v", cfg, err)
	}
	env["IPFIRE_IP"] = "2001:db8::1"
	env["THREATMAP_IP"] = "192.0.2.10"
	env["SYSLOG_PORT"] = "514"
	env["WAN_INTERFACE"] = "ppp0"
	cfg, err = readReceiverConfig(get)
	if err != nil || cfg.sender.String() != "2001:db8::1" || cfg.wan != "ppp0" || cfg.port != 514 {
		t.Fatalf("overrides: %+v %v", cfg, err)
	}
	for key, values := range map[string][]string{
		"IPFIRE_IP":     {"", "host.invalid", "192.0.2.1:514", "::", "::ffff:0.0.0.0", "ff02::1", "fe80::1%eth0", "192.0.2.0/24"},
		"THREATMAP_IP":  {"0.0.0.0", "255.255.255.255", "224.0.0.1", "host.invalid"},
		"WAN_INTERFACE": {"red 0", "red0\n", "IN=red0", "red0/1"},
		"SYSLOG_PORT":   {"65536", "0"},
	} {
		original := env[key]
		for _, value := range values {
			env[key] = value
			if _, err := readReceiverConfig(get); err == nil || !strings.Contains(err.Error(), key) {
				t.Errorf("%s=%q: %v", key, value, err)
			}
		}
		env[key] = original
	}
}
