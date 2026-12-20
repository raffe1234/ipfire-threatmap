// SPDX-FileCopyrightText: 2026 raffe1234
// SPDX-License-Identifier: AGPL-3.0-or-later

package main

import (
	"net/netip"
	"regexp"
	"strconv"
	"strings"
	"time"
	"unicode"
	"unicode/utf8"
)

const ipsCapacity = 100
const ipsHistoryRows = 10000
const ipsQueueCapacity = 128

// Reporter emits compact BSD syslog with local5.warning (172). The actual
// alert action is independent of the syslog severity. No event timestamp,
// interface, flow ID or packet verdict is present in this transport.
var reporterTag = regexp.MustCompile(`^<172>suricata-reporter\[[0-9]{1,10}\]: `)
var reporterBody = regexp.MustCompile(`^(\[Drop\] )?\[\*\*\] \[([0-9]{1,10}):([0-9]{1,10}):([0-9]{1,10})\] (.+) \[\*\*\] \[Classification: (.+)\] \[Priority: ([0-9]{1,3})\] \{([A-Za-z0-9]{1,16})\} (\S+) -> (\S+)$`)

type ipsAlert struct {
	FirewallID      int           `json:"firewall_id,omitempty"`
	Time            time.Time     `json:"time"`
	GID             uint32        `json:"gid"`
	SID             uint32        `json:"sid"`
	Revision        uint32        `json:"revision"`
	Signature       string        `json:"signature"`
	Category        string        `json:"category"`
	Priority        uint8         `json:"priority"`
	Action          string        `json:"action"`
	Protocol        string        `json:"protocol"`
	Source          string        `json:"source"`
	Destination     string        `json:"destination"`
	SourcePort      *uint16       `json:"source_port,omitempty"`
	DestinationPort *uint16       `json:"destination_port,omitempty"`
	ICMPCode        *uint16       `json:"icmp_code,omitempty"`
	ICMPType        *uint16       `json:"icmp_type,omitempty"`
	Direction       string        `json:"direction"`
	Peer            string        `json:"external_peer,omitempty"`
	Location        *locationInfo `json:"location,omitempty"`
}

func ipsText(s string, maxLen int) bool {
	return len(s) > 0 && len(s) <= maxLen && utf8.ValidString(s) && strings.IndexFunc(s, func(r rune) bool { return unicode.IsControl(r) || unicode.Is(unicode.Cf, r) }) < 0
}

// Reporter appends a colon and value even to an unbracketed IPv6 address.
// Split the last colon, never infer a port from the address itself.
func ipsEndpoint(s string, maxValue uint64) (string, *uint16, bool) {
	i := strings.LastIndexByte(s, ':')
	if i < 1 {
		return "", nil, false
	}
	addr, err := netip.ParseAddr(s[:i])
	if err != nil || addr.Zone() != "" {
		return "", nil, false
	}
	if s[i+1:] == "None" {
		return addr.Unmap().String(), nil, true
	}
	v, err := strconv.ParseUint(s[i+1:], 10, 16)
	if err != nil || v > maxValue {
		return "", nil, false
	}
	n := uint16(v)
	return addr.Unmap().String(), &n, true
}

func parseIPS(line string, now time.Time) (ipsAlert, bool) {
	if len(line) > maxSyslogBytes {
		return ipsAlert{}, false
	}
	tag := reporterTag.FindStringIndex(line)
	if tag == nil {
		return ipsAlert{}, false
	}
	// Python SysLogHandler may append a terminating NUL. No other trailing data.
	body := strings.TrimSuffix(line[tag[1]:], "\x00")
	m := reporterBody.FindStringSubmatch(body)
	if m == nil || !ipsText(m[5], 512) || !ipsText(m[6], 128) || strings.Contains(m[5], " [**] ") {
		return ipsAlert{}, false
	}
	gid, e1 := strconv.ParseUint(m[2], 10, 32)
	sid, e2 := strconv.ParseUint(m[3], 10, 32)
	rev, e3 := strconv.ParseUint(m[4], 10, 32)
	priority, e4 := strconv.ParseUint(m[7], 10, 8)
	if e1 != nil || e2 != nil || e3 != nil || e4 != nil || sid == 0 {
		return ipsAlert{}, false
	}
	a := ipsAlert{Time: now.UTC(), GID: uint32(gid), SID: uint32(sid), Revision: uint32(rev), Signature: strings.Clone(m[5]), Category: strings.Clone(m[6]), Priority: uint8(priority), Action: "unknown", Protocol: strings.Clone(m[8]), Direction: "unknown"}
	if m[1] != "" {
		a.Action = "blocked"
	}
	limit := uint64(65535)
	switch a.Protocol {
	case "TCP", "UDP":
	case "ICMP", "ICMPv6", "ICMPV6", "IPV6ICMP":
		limit = 255
	default:
		return ipsAlert{}, false
	}
	src, sp, ok := ipsEndpoint(m[9], limit)
	if !ok {
		return ipsAlert{}, false
	}
	dst, dp, ok := ipsEndpoint(m[10], limit)
	if !ok {
		return ipsAlert{}, false
	}
	a.Source, a.Destination = src, dst
	if limit == 255 {
		a.ICMPCode, a.ICMPType = sp, dp
	} else {
		a.SourcePort, a.DestinationPort = sp, dp
	}
	return a, true
}

type ipsState struct {
	total, blocked uint64
	last           time.Time
	events         [ipsCapacity]ipsAlert
}
type ipsSnapshot struct {
	Total   uint64     `json:"total"`
	Blocked uint64     `json:"blocked"`
	Last    *time.Time `json:"last,omitempty"`
	Events  []ipsAlert `json:"events"`
}

func (s *store) addIPSLocked(a ipsAlert) {
	s.ips.events[s.ips.total%ipsCapacity] = a
	s.ips.total++
	if a.Action == "blocked" {
		s.ips.blocked++
	}
	s.ips.last = a.Time
	s.history.offerIPS(a)
}
func (s *store) ipsSnapshotLocked() ipsSnapshot {
	r := ipsSnapshot{Total: s.ips.total, Blocked: s.ips.blocked, Events: make([]ipsAlert, 0, min(s.ips.total, ipsCapacity))}
	if !s.ips.last.IsZero() {
		t := s.ips.last
		r.Last = &t
	}
	for i := uint64(0); i < min(s.ips.total, ipsCapacity); i++ {
		r.Events = append(r.Events, s.ips.events[(s.ips.total-1-i)%ipsCapacity])
	}
	return r
}
