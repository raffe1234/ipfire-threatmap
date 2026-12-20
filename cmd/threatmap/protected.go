// SPDX-FileCopyrightText: 2026 raffe1234
// SPDX-License-Identifier: AGPL-3.0-or-later

package main

import (
	"fmt"
	"net/netip"
	"strings"
	"time"
)

const maxProtectedEntries = 32

// Configuration is immutable for a Live session. It describes the operator's
// network boundary, not the connection initiator or an observed interface.
type protectedNetworks struct {
	wan      []netip.Addr
	networks []netip.Prefix
}

func readProtectedNetworks(get func(string) string) (protectedNetworks, error) {
	var p protectedNetworks
	for _, field := range []struct {
		name   string
		prefix bool
	}{{"PROTECTED_WAN_IPS", false}, {"PROTECTED_NETWORKS", true}} {
		raw := strings.TrimSpace(get(field.name))
		if raw == "" {
			continue
		}
		if len(raw) > 4096 {
			return p, fmt.Errorf("%s is too long", field.name)
		}
		entries := strings.Split(raw, ",")
		if len(entries) > maxProtectedEntries {
			return p, fmt.Errorf("%s supports at most %d entries", field.name, maxProtectedEntries)
		}
		seen := map[string]bool{}
		for _, entry := range entries {
			entry = strings.TrimSpace(entry)
			if field.prefix {
				n, err := netip.ParsePrefix(entry)
				if err != nil || n.Addr().Is4In6() || n.Bits() == 0 || n != n.Masked() || !n.Addr().IsGlobalUnicast() {
					return p, fmt.Errorf("%s requires canonical non-default unicast CIDR prefixes", field.name)
				}
				if !seen[n.String()] {
					p.networks = append(p.networks, n)
					seen[n.String()] = true
				}
			} else {
				a, err := netip.ParseAddr(entry)
				if err != nil || a.Zone() != "" || !a.Unmap().IsGlobalUnicast() {
					return p, fmt.Errorf("%s requires literal unicast IP addresses", field.name)
				}
				a = a.Unmap()
				if !seen[a.String()] {
					p.wan = append(p.wan, a)
					seen[a.String()] = true
				}
			}
		}
	}
	return p, nil
}

func (p protectedNetworks) contains(a netip.Addr) bool {
	for _, w := range p.wan {
		if w == a {
			return true
		}
	}
	for _, n := range p.networks {
		if n.Contains(a) {
			return true
		}
	}
	return false
}

// Conservative external-peer eligibility, not a reachability test. In
// particular private, shared, documentation and reserved addresses must not
// become external map locations merely because they are not configured.
var nonExternal = func() []netip.Prefix {
	var out []netip.Prefix
	for _, s := range []string{"0.0.0.0/8", "100.64.0.0/10", "192.0.0.0/24", "192.0.2.0/24", "192.88.99.0/24", "198.18.0.0/15", "198.51.100.0/24", "203.0.113.0/24", "240.0.0.0/4", "2001::/23", "2001:db8::/32", "2002::/16", "3fff::/20"} {
		out = append(out, netip.MustParsePrefix(s))
	}
	return out
}()
var globalIPv6 = netip.MustParsePrefix("2000::/3")

func externalAddress(a netip.Addr) bool {
	if !a.IsGlobalUnicast() || a.IsPrivate() || a.Zone() != "" || (a.Is6() && !globalIPv6.Contains(a)) {
		return false
	}
	for _, n := range nonExternal {
		if n.Contains(a) {
			return false
		}
	}
	return true
}

func (p protectedNetworks) classify(a *ipsAlert, geo geoDatabase) {
	src, e1 := netip.ParseAddr(a.Source)
	dst, e2 := netip.ParseAddr(a.Destination)
	a.Direction, a.Peer, a.Location = "unknown", "", nil
	if e1 != nil || e2 != nil {
		return
	}
	src, dst = src.Unmap(), dst.Unmap()
	if src.BitLen() != dst.BitLen() || !src.IsGlobalUnicast() || !dst.IsGlobalUnicast() {
		return
	}
	s, d := p.contains(src), p.contains(dst)
	switch {
	case s && d:
		a.Direction = "internal"
	case d && externalAddress(src):
		a.Direction, a.Peer = "inbound", src.String()
	case s && externalAddress(dst):
		a.Direction, a.Peer = "outbound", dst.String()
	}
	if a.Peer != "" && geo != nil {
		a.Location = geo.Lookup(a.Peer)
	}
}

// The candidate is a hint only, never a classification input. A DROP_INPUT
// destination can be a routed/secondary address; no claim of WAN ownership.
// Keep only the latest candidate and consecutive observations; no map/cache.
type wanObservation struct {
	Address string    `json:"address"`
	Count   uint64    `json:"consecutive"`
	Last    time.Time `json:"last"`
}

func observedWANDestination(line, wan string) string {
	if !strings.HasPrefix(line, "<4>kernel: DROP_INPUT ") {
		return ""
	}
	var in, out, dst string
	var haveIn, haveOut, haveDst bool
	for _, f := range strings.Fields(line[len("<4>kernel: DROP_INPUT "):]) {
		k, v, ok := strings.Cut(f, "=")
		if !ok {
			continue
		}
		switch k {
		case "IN":
			if haveIn {
				return ""
			}
			in, haveIn = v, true
		case "OUT":
			if haveOut {
				return ""
			}
			out, haveOut = v, true
		case "DST":
			if haveDst {
				return ""
			}
			dst, haveDst = v, true
		}
	}
	if !haveIn || !haveOut || !haveDst || in != wan || out != "" {
		return ""
	}
	a, err := netip.ParseAddr(dst)
	if err != nil || !externalAddress(a.Unmap()) {
		return ""
	}
	return a.Unmap().String()
}
func (o *wanObservation) record(addr string, now time.Time) {
	if addr == "" {
		return
	}
	if o.Address != addr || now.Sub(o.Last) > time.Hour || now.Before(o.Last) {
		o.Count = 0
	}
	o.Address, o.Last = addr, now.UTC()
	o.Count++
}

type protectedStatus struct {
	WAN       []string        `json:"wan_addresses"`
	Networks  []string        `json:"networks"`
	Candidate *wanObservation `json:"candidate,omitempty"`
}

func protectedSnapshot(p protectedNetworks, observed wanObservation) protectedStatus {
	r := protectedStatus{WAN: []string{}, Networks: []string{}}
	for _, a := range p.wan {
		r.WAN = append(r.WAN, a.String())
	}
	for _, n := range p.networks {
		r.Networks = append(r.Networks, n.String())
	}
	if observed.Address != "" {
		r.Candidate = &observed
	}
	return r
}

func (s *store) protectedStatus() protectedStatus {
	s.mu.Lock()
	defer s.mu.Unlock()
	if len(s.firewalls) == 1 {
		fw := s.firewalls[0]
		return protectedSnapshot(fw.protected, s.firewallRuntime[fw.id-1].observed)
	}
	return protectedSnapshot(protectedNetworks{}, wanObservation{})
}
