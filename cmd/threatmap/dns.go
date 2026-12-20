// SPDX-FileCopyrightText: 2026 raffe1234
// SPDX-License-Identifier: AGPL-3.0-or-later

package main

import (
	"fmt"
	"net/netip"
	"strconv"
	"strings"
	"time"
)

const dnsDetailCapacity = 100
const dnsQueueCapacity = 128
const dnsHistoryRows = 10000

type dnsPrivacy struct {
	Domain bool `json:"domain_details"`
	Client bool `json:"client_details"`
}

func readDNSPrivacy(get func(string) string) (p dnsPrivacy, err error) {
	for _, opt := range []struct {
		key string
		dst *bool
	}{{"DNS_DOMAIN_DETAILS", &p.Domain}, {"DNS_CLIENT_DETAILS", &p.Client}} {
		if v := get(opt.key); v != "" {
			*opt.dst, err = strconv.ParseBool(v)
			if err != nil {
				return dnsPrivacy{}, fmt.Errorf("%s must be true or false", opt.key)
			}
		}
	}
	return p, nil
}

func (p dnsPrivacy) enabled() bool { return p.Domain || p.Client }

type dnsDetail struct {
	FirewallID int       `json:"firewall_id,omitempty"`
	Time       time.Time `json:"time"`
	Domain     string    `json:"domain,omitempty"`
	Client     string    `json:"client,omitempty"`
}

// Only the observed compact IPFire 2.29 / Knot 6.4.2 syslog format.
// This is an application of a logged local-data rule, not a DNS response
// verdict. On the verified IPFire configuration the RPZ rules opt in.
// Never retain the raw line, PID, or fields not explicitly enabled.
func parseDNS(line string, now time.Time, p dnsPrivacy) (dnsDetail, bool) {
	const prefix = "<28>kresd["
	const marker = "]: [rules ] => local data applied, user: "
	if len(line) > maxSyslogBytes || !strings.HasPrefix(line, prefix) {
		return dnsDetail{}, false
	}
	rest := line[len(prefix):]
	pid, rest, ok := strings.Cut(rest, marker)
	if !ok || len(pid) == 0 || len(pid) > 10 {
		return dnsDetail{}, false
	}
	for _, c := range pid {
		if c < '0' || c > '9' {
			return dnsDetail{}, false
		}
	}
	if n, err := strconv.ParseUint(pid, 10, 32); err != nil || n == 0 {
		return dnsDetail{}, false
	}
	client, name, ok := strings.Cut(rest, ", name: ")
	if !ok || len(client) > 45 {
		return dnsDetail{}, false
	}
	ip, err := netip.ParseAddr(client)
	if err != nil || ip.Zone() != "" {
		return dnsDetail{}, false
	}
	// Knot prints absolute ASCII DNS names (including IDNA A-labels). Reject
	// escaped/binary names rather than guessing; underscores are valid DNS labels.
	name = strings.TrimRight(name, " \r\n")
	if !strings.HasSuffix(name, ".") {
		return dnsDetail{}, false
	}
	name = name[:len(name)-1]
	if len(name) == 0 || len(name) > 253 {
		return dnsDetail{}, false
	}
	for remaining := name; ; {
		label, next, more := strings.Cut(remaining, ".")
		if len(label) == 0 || len(label) > 63 {
			return dnsDetail{}, false
		}
		for _, c := range label {
			if !(c >= 'a' && c <= 'z' || c >= 'A' && c <= 'Z' || c >= '0' && c <= '9' || c == '-' || c == '_') {
				return dnsDetail{}, false
			}
		}
		if !more {
			break
		}
		remaining = next
	}
	e := dnsDetail{Time: now.UTC()}
	if p.Domain {
		e.Domain = strings.Clone(strings.ToLower(name))
	}
	if p.Client {
		e.Client = ip.Unmap().String()
	}
	return e, true
}

type dnsState struct {
	total   uint64
	last    time.Time
	details [dnsDetailCapacity]dnsDetail
}

type dnsSnapshot struct {
	dnsPrivacy
	Total  uint64      `json:"total"`
	Last   string      `json:"last,omitempty"`
	Events []dnsDetail `json:"events"`
}

func (s *store) addDNSLocked(e dnsDetail) {
	if !s.dnsPrivacy.Domain {
		e.Domain = ""
	}
	if !s.dnsPrivacy.Client {
		e.Client = ""
	}
	if s.dnsPrivacy.enabled() {
		s.dns.details[s.dns.total%dnsDetailCapacity] = e
		s.history.offerDNS(e)
	}
	s.dns.total++
	s.dns.last = e.Time
}

func (s *store) dnsSnapshotLocked() dnsSnapshot {
	r := dnsSnapshot{dnsPrivacy: s.dnsPrivacy, Total: s.dns.total, Events: []dnsDetail{}}
	if !s.dns.last.IsZero() {
		r.Last = s.dns.last.Format(time.RFC3339)
	}
	if s.dnsPrivacy.enabled() {
		for i := uint64(0); i < min(s.dns.total, dnsDetailCapacity); i++ {
			r.Events = append(r.Events, s.dns.details[(s.dns.total-1-i)%dnsDetailCapacity])
		}
	}
	return r
}
