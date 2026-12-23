// SPDX-FileCopyrightText: 2026 raffe1234
// SPDX-License-Identifier: AGPL-3.0-or-later

package main

import (
	"fmt"
	"net/netip"
	"slices"
	"strings"
	"unicode"
)

const maxFirewalls = 10

// ID is a configured slot, not a position in the active list.
type firewallConfig struct {
	id        int
	name      string
	sender    netip.Addr
	wan       string
	protected protectedNetworks
}

type receiverConfig struct {
	firewalls []firewallConfig
	port      int
	targets   []netip.AddrPort
	acceptAny bool
}

func receiverAddress(raw, name string) (netip.Addr, error) {
	ip, err := netip.ParseAddr(raw)
	ip = ip.Unmap()
	if err != nil || ip.Zone() != "" || !(ip.IsGlobalUnicast() || ip.IsLoopback() || ip.IsLinkLocalUnicast()) {
		return netip.Addr{}, fmt.Errorf("%s must be a single unicast IPv4 or IPv6 address without a port, zone or CIDR suffix", name)
	}
	return ip, nil
}

func readFirewallConfig(get func(string) string, acceptAny bool) ([]firewallConfig, error) {
	// Any numbered option selects numbered mode. Reject mixed configurations
	// instead of silently assigning a legacy network boundary to another site.
	fields := []string{"IP", "NAME", "WAN_INTERFACE", "PROTECTED_WAN_IPS", "PROTECTED_NETWORKS"}
	hasSlot := func(id int) bool {
		for _, field := range fields {
			if get(fmt.Sprintf("FIREWALL_%d_%s", id, field)) != "" {
				return true
			}
		}
		return false
	}
	numbered := false
	for id := 1; id <= maxFirewalls; id++ {
		numbered = numbered || hasSlot(id)
	}
	if hasSlot(maxFirewalls + 1) {
		return nil, fmt.Errorf("FIREWALL_11 is outside the supported slots 1–%d", maxFirewalls)
	}
	if numbered {
		for _, field := range []string{"IPFIRE_IP", "WAN_INTERFACE", "PROTECTED_WAN_IPS", "PROTECTED_NETWORKS"} {
			if get(field) != "" {
				return nil, fmt.Errorf("%s must be empty when using FIREWALL_n_* options", field)
			}
		}
	}
	var firewalls []firewallConfig
	for id := 1; id <= maxFirewalls; id++ {
		if numbered && !hasSlot(id) {
			continue
		}
		if !numbered && id != 1 {
			break
		}
		prefix := ""
		ipKey := "IPFIRE_IP"
		if numbered {
			prefix = fmt.Sprintf("FIREWALL_%d_", id)
			ipKey = prefix + "IP"
		}
		var sender netip.Addr
		var err error
		if get(ipKey) != "" || numbered || !acceptAny {
			sender, err = receiverAddress(get(ipKey), ipKey)
			if err != nil {
				return nil, err
			}
		}
		if slices.ContainsFunc(firewalls, func(f firewallConfig) bool { return f.sender == sender }) {
			return nil, fmt.Errorf("%s duplicates another configured transport sender", ipKey)
		}
		fw := firewallConfig{id: id, sender: sender, name: fmt.Sprintf("Firewall %d", id), wan: get(prefix + "WAN_INTERFACE")}
		if numbered && get(prefix+"NAME") != "" {
			name := strings.TrimSpace(get(prefix + "NAME"))
			if !ipsText(name, 64) {
				return nil, fmt.Errorf("%sNAME must be nonempty text of at most 64 UTF-8 bytes without control or format characters", prefix)
			}
			fw.name = name
		}
		if fw.wan == "" {
			fw.wan = "red0"
		}
		if strings.ContainsAny(fw.wan, "/=") || strings.IndexFunc(fw.wan, func(r rune) bool { return unicode.IsSpace(r) || unicode.IsControl(r) }) >= 0 {
			return nil, fmt.Errorf("%sWAN_INTERFACE must be one interface name as logged by IPFire, for example red0", prefix)
		}
		fw.protected, err = readProtectedNetworks(func(key string) string { return get(prefix + key) })
		if err != nil {
			return nil, fmt.Errorf("%s%w", prefix, err)
		}
		firewalls = append(firewalls, fw)
	}
	return firewalls, nil
}

// Parse receiver and relay options before any history files or sockets are opened.
func readReceiverConfig(get func(string) string) (receiverConfig, error) {
	var c receiverConfig
	var err error
	c.acceptAny = true
	if raw := get("SYSLOG_ACCEPT_ANY_SENDER"); raw != "" {
		c.acceptAny, err = demoConfig(raw)
		if err != nil {
			return c, fmt.Errorf("SYSLOG_ACCEPT_ANY_SENDER must be true or false")
		}
	}
	c.firewalls, err = readFirewallConfig(get, c.acceptAny)
	if err != nil {
		return c, err
	}
	if host := get("THREATMAP_IP"); host != "" {
		if _, err := receiverAddress(host, "THREATMAP_IP"); err != nil {
			return c, err
		}
	}
	c.port, err = parseSyslogPort(get("SYSLOG_PORT"))
	if err != nil {
		return c, err
	}
	var local []netip.Addr
	if enabled, _ := demoConfig(get("SYSLOG_RELAY_ENABLED")); enabled {
		if !c.firewalls[0].sender.IsValid() {
			return c, fmt.Errorf("IPFIRE_IP is required when SYSLOG_RELAY_ENABLED=true (only configured senders are forwarded)")
		}
		local, err = localRelayAddresses()
		if err != nil {
			return c, fmt.Errorf("inspect relay interfaces: %w", err)
		}
	}
	c.targets, err = relayConfig(get, c.firewalls, c.port, local)
	return c, err
}
