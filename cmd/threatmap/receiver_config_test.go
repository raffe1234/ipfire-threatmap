// SPDX-FileCopyrightText: 2026 raffe1234
// SPDX-License-Identifier: AGPL-3.0-or-later

package main

import (
	"encoding/json"
	"fmt"
	"net/netip"
	"strings"
	"testing"
)

func TestReceiverOptions(t *testing.T) {
	env := map[string]string{"IPFIRE_IP": "::ffff:192.0.2.1"}
	get := func(k string) string { return env[k] }
	cfg, err := readReceiverConfig(get)
	if err != nil || cfg.firewalls[0].sender.String() != "192.0.2.1" || cfg.firewalls[0].wan != "red0" || cfg.port != 1514 {
		t.Fatalf("defaults: %+v %v", cfg, err)
	}
	env["IPFIRE_IP"] = "2001:db8::1"
	env["THREATMAP_IP"] = "192.0.2.10"
	env["SYSLOG_PORT"] = "514"
	env["WAN_INTERFACE"] = "ppp0"
	cfg, err = readReceiverConfig(get)
	if err != nil || cfg.firewalls[0].sender.String() != "2001:db8::1" || cfg.firewalls[0].wan != "ppp0" || cfg.port != 514 {
		t.Fatalf("overrides: %+v %v", cfg, err)
	}
	for key, values := range map[string][]string{
		"IPFIRE_IP":     {"host.invalid", "192.0.2.1:514", "::", "::ffff:0.0.0.0", "ff02::1", "fe80::1%eth0", "192.0.2.0/24"},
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

// Existing single-source parser fixtures use a configured slot, just like live input.
func (s *store) testFirewall(wan string) firewallConfig {
	fw := firewallConfig{id: 1, wan: wan}
	if len(s.firewalls) > 0 {
		fw = s.firewalls[0]
		fw.wan = wan
	}
	return fw
}
func (s *store) addTest(line, wan string) { s.add(line, s.testFirewall(wan)) }
func acceptTestSyslog(s *store, allowed, sender netip.Addr, data []byte, wan string) {
	fw := s.testFirewall(wan)
	fw.sender = allowed.Unmap()
	acceptSyslog(s, []firewallConfig{fw}, sender, data)
}

func TestNumberedFirewallConfiguration(t *testing.T) {
	env := map[string]string{
		"FIREWALL_1_IP":                 "192.0.2.1",
		"FIREWALL_1_NAME":               "Home",
		"FIREWALL_1_PROTECTED_WAN_IPS":  "8.8.8.8",
		"FIREWALL_3_IP":                 "2001:db8::3",
		"FIREWALL_3_WAN_INTERFACE":      "ppp0",
		"FIREWALL_3_PROTECTED_NETWORKS": "10.3.0.0/16",
	}
	cfg, err := readReceiverConfig(func(k string) string { return env[k] })
	if err != nil {
		t.Fatal(err)
	}
	f := cfg.firewalls
	if len(f) != 2 || f[0].id != 1 || f[0].name != "Home" || f[0].wan != "red0" || f[1].id != 3 || f[1].name != "Firewall 3" || f[1].wan != "ppp0" ||
		!f[0].protected.contains(netip.MustParseAddr("8.8.8.8")) || f[1].protected.contains(netip.MustParseAddr("8.8.8.8")) || !f[1].protected.contains(netip.MustParseAddr("10.3.1.1")) {
		t.Fatalf("numbered config: %+v", f)
	}
	for k, v := range map[string]string{
		"IPFIRE_IP": "192.0.2.5", "WAN_INTERFACE": "red0", "PROTECTED_NETWORKS": "10.0.0.0/8",
		"FIREWALL_2_NAME": "missing sender", "FIREWALL_3_IP": "::ffff:192.0.2.1",
		"FIREWALL_3_WAN_INTERFACE": "bad interface", "FIREWALL_3_NAME": "bad\x00name",
		"FIREWALL_3_PROTECTED_NETWORKS": "10.0.1.2/8", "FIREWALL_11_IP": "192.0.2.11",
	} {
		old := env[k]
		env[k] = v
		if _, err := readReceiverConfig(func(k string) string { return env[k] }); err == nil || !strings.Contains(err.Error(), strings.TrimSuffix(k, "_NAME")) && !strings.Contains(err.Error(), "FIREWALL_11") {
			t.Errorf("%s=%q: %v", k, v, err)
		}
		env[k] = old
	}
	env["SYSLOG_RELAY_ENABLED"] = "true"
	env["SYSLOG_RELAY_TARGETS"] = "[2001:db8::3]:5514"
	if _, err := readReceiverConfig(func(k string) string { return env[k] }); err == nil {
		t.Fatal("second sender accepted as relay target")
	}
}

func TestNumberedFirewallMaximum(t *testing.T) {
	env := make(map[string]string)
	for i := 1; i <= maxFirewalls; i++ {
		env[fmt.Sprintf("FIREWALL_%d_IP", i)] = fmt.Sprintf("192.0.2.%d", i)
	}
	cfg, err := readReceiverConfig(func(k string) string { return env[k] })
	if err != nil || len(cfg.firewalls) != 10 || cfg.firewalls[9].id != 10 {
		t.Fatal(cfg, err)
	}
}

func TestMultiFirewallAttributionAndIsolation(t *testing.T) {
	env := map[string]string{
		"FIREWALL_1_IP": "192.0.2.1", "FIREWALL_1_NAME": "Home", "FIREWALL_1_PROTECTED_WAN_IPS": "8.8.8.8",
		"FIREWALL_2_IP": "192.0.2.2", "FIREWALL_2_NAME": "Spain", "FIREWALL_2_WAN_INTERFACE": "ppp0", "FIREWALL_2_PROTECTED_WAN_IPS": "1.0.0.1",
	}
	cfg, err := readReceiverConfig(func(k string) string { return env[k] })
	if err != nil {
		t.Fatal(err)
	}
	s := &store{firewalls: cfg.firewalls, dnsPrivacy: dnsPrivacy{true, true}}
	send := func(sender, line string) { acceptSyslog(s, cfg.firewalls, netip.MustParseAddr(sender), []byte(line)) }
	drop := "<4>kernel: DROP_INPUT IN=red0 OUT= SRC=1.1.1.1 DST=8.8.8.8 PROTO=TCP DPT=443"
	send("192.0.2.1", drop)
	send("::ffff:192.0.2.2", strings.ReplaceAll(strings.Replace(drop, "red0", "ppp0", 1), "8.8.8.8", "1.0.0.1"))
	send("192.0.2.2", drop)  // wrong WAN for this sender
	send("192.0.2.99", drop) // untrusted
	send("192.0.2.1", strings.Repeat("x", maxSyslogBytes+1))
	ips := strings.ReplaceAll(strings.ReplaceAll(sampleIPS, "203.0.113.10", "1.1.1.1"), "192.0.2.10", "8.8.8.8")
	send("192.0.2.1", ips)
	send("192.0.2.2", ips)
	send("192.0.2.1", sampleBlocklist)
	send("192.0.2.2", strings.Replace(sampleBlocklist, "red0", "ppp0", 1))
	send("192.0.2.1", sampleDNS)
	send("192.0.2.2", sampleDNS)
	snap := s.snapshot()
	if snap.Received != 9 || snap.Total != 2 || snap.Events[0].FirewallID != 2 || snap.Events[1].FirewallID != 1 ||
		snap.IPS.Total != 2 || snap.IPS.Events[0].FirewallID != 2 || snap.IPS.Events[0].Direction != "unknown" || snap.IPS.Events[1].FirewallID != 1 || snap.IPS.Events[1].Direction != "inbound" ||
		snap.Blocklists.Total != 2 || snap.Blocklists.Events[0].FirewallID != 2 || snap.Blocklists.Events[0].Direction != "inbound" || snap.DNS.Total != 2 || snap.DNS.Events[0].FirewallID != 2 || snap.DNS.Events[1].FirewallID != 1 {
		t.Fatalf("incorrect aggregate or identity: %+v", snap)
	}
	status := s.status()
	if len(status.Firewalls) != 2 || status.Firewalls[0].Received != 4 || status.Firewalls[1].Received != 5 || status.Firewalls[0].Matched != 1 || status.Firewalls[1].Matched != 1 || status.Firewalls[0].LastReceived == "" {
		t.Fatal(status)
	}
	settings := sourceSettings(s, true)
	if settings.Protected != nil || len(settings.Firewalls) != 2 || settings.Firewalls[0].Protected.Candidate.Address != "8.8.8.8" || settings.Firewalls[1].Protected.Candidate.Address != "1.0.0.1" {
		t.Fatal(settings)
	}
	encoded, _ := json.Marshal(settings)
	if strings.Contains(string(encoded), "192.0.2.1") || strings.Contains(string(encoded), "192.0.2.2") {
		t.Fatal("transport sender leaked", string(encoded))
	}
	demo := newDemoStore()
	acceptSyslog(demo, cfg.firewalls, cfg.firewalls[0].sender, []byte(drop))
	if demo.snapshot().Received != 0 || len(demo.status().Firewalls) != 0 || len(sourceSettings(demo, false).Firewalls) != 0 {
		t.Fatal("live attribution leaked into demo")
	}
}

func TestAnySenderConfiguration(t *testing.T) {
	env := map[string]string{}
	read := func() (receiverConfig, error) { return readReceiverConfig(func(k string) string { return env[k] }) }
	cfg, err := read()
	if err != nil || !cfg.acceptAny || len(cfg.firewalls) != 1 || cfg.firewalls[0].sender.IsValid() {
		t.Fatal(cfg, err)
	}
	env["SYSLOG_ACCEPT_ANY_SENDER"] = "false"
	if _, err = read(); err == nil {
		t.Fatal("strict mode accepted missing sender")
	}
	env["IPFIRE_IP"] = "192.0.2.1"
	if cfg, err = read(); err != nil || cfg.acceptAny {
		t.Fatal(cfg, err)
	}
	env["SYSLOG_ACCEPT_ANY_SENDER"] = "invalid"
	if _, err = read(); err == nil || !strings.Contains(err.Error(), "SYSLOG_ACCEPT_ANY_SENDER") {
		t.Fatal(err)
	}
	delete(env, "SYSLOG_ACCEPT_ANY_SENDER")
	delete(env, "IPFIRE_IP")
	env["FIREWALL_1_IP"] = "192.0.2.1"
	env["FIREWALL_2_IP"] = "192.0.2.2"
	if cfg, err = read(); err != nil || !cfg.acceptAny || len(cfg.firewalls) != 2 {
		t.Fatal(cfg, err)
	}
	delete(env, "FIREWALL_1_IP")
	delete(env, "FIREWALL_2_IP")
	env["SYSLOG_RELAY_ENABLED"] = "true"
	env["SYSLOG_RELAY_TARGETS"] = "192.0.2.20:514"
	if _, err = read(); err == nil || !strings.Contains(err.Error(), "IPFIRE_IP") {
		t.Fatal(err)
	}
}
