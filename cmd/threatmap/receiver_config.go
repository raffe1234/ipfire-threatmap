// SPDX-FileCopyrightText: 2026 raffe1234
// SPDX-License-Identifier: AGPL-3.0-or-later

package main

import (
	"fmt"
	"net/netip"
	"strings"
	"unicode"
)

type receiverConfig struct {
	sender  netip.Addr
	wan     string
	port    int
	targets []netip.AddrPort
}

func receiverAddress(raw, name string) (netip.Addr, error) {
	ip, err := netip.ParseAddr(raw)
	ip = ip.Unmap()
	if err != nil || ip.Zone() != "" || !(ip.IsGlobalUnicast() || ip.IsLoopback() || ip.IsLinkLocalUnicast()) {
		return netip.Addr{}, fmt.Errorf("%s must be a single unicast IPv4 or IPv6 address without a port, zone or CIDR suffix", name)
	}
	return ip, nil
}

// Parse receiver and relay options before any history files or sockets are opened.
func readReceiverConfig(get func(string) string) (receiverConfig, error) {
	var c receiverConfig
	var err error
	c.sender, err = receiverAddress(get("IPFIRE_IP"), "IPFIRE_IP")
	if err != nil {
		return c, err
	}
	if host := get("THREATMAP_IP"); host != "" {
		if _, err := receiverAddress(host, "THREATMAP_IP"); err != nil {
			return c, err
		}
	}
	c.wan = get("WAN_INTERFACE")
	if c.wan == "" {
		c.wan = "red0"
	}
	if strings.ContainsAny(c.wan, "/=") || strings.IndexFunc(c.wan, func(r rune) bool { return unicode.IsSpace(r) || unicode.IsControl(r) }) >= 0 {
		return c, fmt.Errorf("WAN_INTERFACE must be one interface name as logged by IPFire, for example red0")
	}
	c.port, err = parseSyslogPort(get("SYSLOG_PORT"))
	if err != nil {
		return c, err
	}
	var local []netip.Addr
	if enabled, _ := demoConfig(get("SYSLOG_RELAY_ENABLED")); enabled {
		local, err = localRelayAddresses()
		if err != nil {
			return c, fmt.Errorf("inspect relay interfaces: %w", err)
		}
	}
	c.targets, err = relayConfig(get, c.sender, c.port, local)
	return c, err
}
