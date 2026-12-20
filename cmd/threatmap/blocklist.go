// SPDX-FileCopyrightText: 2026 raffe1234
// SPDX-License-Identifier: AGPL-3.0-or-later

package main

import (
	"net/netip"
	"regexp"
	"strconv"
	"strings"
	"time"
)

const blocklistCapacity = 100
const blocklistHistoryRows = 10000
const blocklistQueueCapacity = 128
const blocklistTag = "<4>kernel: BLKLST_"

// Linux LOG allows a 29-byte prefix including BLKLST_ and its trailing space.
var blocklistID = regexp.MustCompile(`^[A-Z0-9][A-Z0-9_]{0,20}$`)
var blocklistInterface = regexp.MustCompile(`^[A-Za-z0-9_.-]{0,15}$`)
var blocklistProtocol = regexp.MustCompile(`^[A-Z][A-Z0-9]{0,15}$`)

type blocklistDrop struct {
	FirewallID      int           `json:"firewall_id,omitempty"`
	Time            time.Time     `json:"time"`
	List            string        `json:"list"`
	In              string        `json:"in"`
	Out             string        `json:"out"`
	Source          string        `json:"source"`
	Destination     string        `json:"destination"`
	Protocol        string        `json:"protocol"`
	SourcePort      *uint16       `json:"source_port,omitempty"`
	DestinationPort *uint16       `json:"destination_port,omitempty"`
	ICMPType        *uint16       `json:"icmp_type,omitempty"`
	ICMPCode        *uint16       `json:"icmp_code,omitempty"`
	Direction       string        `json:"direction"`
	Peer            string        `json:"external_peer,omitempty"`
	Location        *locationInfo `json:"location,omitempty"`
}

// Core 206 uses IPv4 iptables LOG immediately followed by DROP. The list's
// incoming and outgoing rules share the same prefix; IN/OUT are authoritative.
// This is a logged packet, not all drops, nor a unique connection or attack.
func parseBlocklist(line, wan string, now time.Time) (blocklistDrop, bool) {
	if len(line) > maxSyslogBytes || !strings.HasPrefix(line, blocklistTag) {
		return blocklistDrop{}, false
	}
	for i := range line {
		if line[i] < 32 || line[i] > 126 {
			return blocklistDrop{}, false
		}
	}
	id, body, ok := strings.Cut(line[len(blocklistTag):], " ")
	if !ok || !blocklistID.MatchString(id) {
		return blocklistDrop{}, false
	}
	fields := strings.Fields(body)
	if len(fields) < 5 || !strings.HasPrefix(fields[0], "IN=") || !strings.HasPrefix(fields[1], "OUT=") {
		return blocklistDrop{}, false
	}
	// Only retain bounded, relevant fields; reject ambiguous duplicate fields.
	// Nested ICMP packet dumps are not parsed as outer packet fields.
	kv := map[string]string{}
	for _, f := range fields {
		if strings.HasPrefix(f, "[") {
			if kv["PROTO"] != "ICMP" {
				return blocklistDrop{}, false
			}
			break
		}
		k, v, ok := strings.Cut(f, "=")
		if !ok {
			continue
		}
		switch k {
		case "IN", "OUT", "SRC", "DST", "PROTO", "SPT", "DPT", "TYPE", "CODE":
			if _, exists := kv[k]; exists {
				return blocklistDrop{}, false
			}
			kv[k] = v
		}
	}
	in, out := kv["IN"], kv["OUT"]
	if !blocklistInterface.MatchString(in) || !blocklistInterface.MatchString(out) || (in == "" && out == "") {
		return blocklistDrop{}, false
	}
	src, e1 := netip.ParseAddr(kv["SRC"])
	dst, e2 := netip.ParseAddr(kv["DST"])
	if e1 != nil || e2 != nil || !src.Is4() || !dst.Is4() {
		return blocklistDrop{}, false
	}
	proto := kv["PROTO"]
	if !blocklistProtocol.MatchString(proto) {
		if _, err := strconv.ParseUint(proto, 10, 8); err != nil || len(proto) > 3 {
			return blocklistDrop{}, false
		}
	}
	// Ports may be absent in fragments; any present numeric field must be valid.
	field := func(k string, bits int) (*uint16, bool) {
		v, ok := kv[k]
		if !ok {
			return nil, true
		}
		n, err := strconv.ParseUint(v, 10, bits)
		if err != nil {
			return nil, false
		}
		p := uint16(n)
		return &p, true
	}
	sp, a := field("SPT", 16)
	dp, b := field("DPT", 16)
	typ, c := field("TYPE", 8)
	code, d := field("CODE", 8)
	if !a || !b || !c || !d || (proto == "ICMP" && (sp != nil || dp != nil)) || (proto != "ICMP" && (typ != nil || code != nil)) {
		return blocklistDrop{}, false
	}
	r := blocklistDrop{Time: now.UTC(), List: strings.Clone(id), In: strings.Clone(in), Out: strings.Clone(out), Source: src.String(), Destination: dst.String(), Protocol: strings.Clone(proto), SourcePort: sp, DestinationPort: dp, ICMPType: typ, ICMPCode: code, Direction: "unknown"}
	if wan != "" {
		switch {
		case in == wan && out != wan:
			r.Direction, r.Peer = "inbound", r.Source
		case out == wan && in != wan:
			r.Direction, r.Peer = "outbound", r.Destination
		}
	}
	return r, true
}

func (p protectedNetworks) locateBlocklist(a *blocklistDrop, geo geoDatabase) {
	// Even a bogon or otherwise non-geolocatable peer is a valid logged drop.
	peer, err := netip.ParseAddr(a.Peer)
	if err == nil && !p.contains(peer) && externalAddress(peer) && geo != nil {
		a.Location = geo.Lookup(a.Peer)
	}
}

type blocklistState struct {
	total  uint64
	last   time.Time
	events [blocklistCapacity]blocklistDrop
}
type blocklistSnapshot struct {
	Total  uint64          `json:"total"`
	Last   *time.Time      `json:"last,omitempty"`
	Events []blocklistDrop `json:"events"`
}

func (s *store) addBlocklistLocked(a blocklistDrop) {
	s.blocklists.events[s.blocklists.total%blocklistCapacity] = a
	s.blocklists.total++
	s.blocklists.last = a.Time
	s.history.offerBlocklist(a)
}
func (s *store) blocklistSnapshotLocked() blocklistSnapshot {
	n := min(s.blocklists.total, blocklistCapacity)
	r := blocklistSnapshot{Total: s.blocklists.total, Events: make([]blocklistDrop, 0, n)}
	if !s.blocklists.last.IsZero() {
		t := s.blocklists.last
		r.Last = &t
	}
	for i := uint64(0); i < n; i++ {
		r.Events = append(r.Events, s.blocklists.events[(s.blocklists.total-1-i)%blocklistCapacity])
	}
	return r
}
