// SPDX-FileCopyrightText: 2026 raffe1234
// SPDX-License-Identifier: AGPL-3.0-or-later

package main

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"math/rand"
	"net/http"
	"net/netip"
	"strconv"
	"time"
)

// Demo state and the synthetic ring share store.mu. A demo store never
// receives UDP input or uses the GeoIP database.
type demoState struct {
	Paused     bool   `json:"paused"`
	PausedAt   string `json:"paused_at,omitempty"`
	Speed      string `json:"speed"`
	Generation uint64 `json:"generation"`
}

type demoCountry struct {
	code, name, ipv4, ipv6 string
	asn                    uint32
}

// Keep addresses and private ASNs stable across saved Demo history. The first
// eight assignments from 012h retain their /28s. New /30s start after the
// existing /28s in TEST-NET-2 and TEST-NET-3, away from local TEST-NET-1 hosts.
// Only include countries with both a map polygon and a bundled flag.
var demoCountries = [...]demoCountry{
	{"DZ", "Algeria", "198.51.100.212/30", "", 64565},
	{"AO", "Angola", "203.0.113.192/30", "", 64606},
	{"AR", "Argentina", "198.51.100.84/30", "", 64533},
	{"AM", "Armenia", "203.0.113.188/30", "", 64605},
	{"AU", "Australia", "203.0.113.0/28", "", 64516},
	{"AT", "Austria", "198.51.100.188/30", "", 64559},
	{"BD", "Bangladesh", "198.51.100.192/30", "2001:db8:2b::/64", 64560},
	{"BY", "Belarus", "203.0.113.180/30", "", 64603},
	{"BE", "Belgium", "198.51.100.144/30", "2001:db8:1f::/64", 64548},
	{"BO", "Bolivia", "203.0.113.96/30", "", 64582},
	{"BW", "Botswana", "203.0.113.212/30", "", 64611},
	{"BR", "Brazil", "198.51.100.0/28", "", 64514},
	{"BG", "Bulgaria", "198.51.100.160/30", "2001:db8:23::/64", 64552},
	{"BF", "Burkina Faso", "203.0.113.56/30", "2001:db8:37::/64", 64572},
	{"KH", "Cambodia", "203.0.113.148/30", "", 64595},
	{"CM", "Cameroon", "203.0.113.168/30", "2001:db8:53::/64", 64600},
	{"CA", "Canada", "198.51.100.48/30", "2001:db8:7::/64", 64524},
	{"CL", "Chile", "198.51.100.116/30", "", 64541},
	{"CN", "China", "198.51.100.40/30", "", 64522},
	{"CO", "Colombia", "198.51.100.140/30", "", 64547},
	{"CR", "Costa Rica", "203.0.113.116/30", "", 64587},
	{"HR", "Croatia", "203.0.113.64/30", "", 64574},
	{"CU", "Cuba", "203.0.113.200/30", "2001:db8:5b::/64", 64608},
	{"CZ", "Czechia", "198.51.100.176/30", "2001:db8:27::/64", 64556},
	{"DK", "Denmark", "198.51.100.204/30", "", 64563},
	{"DO", "Dominican Republic", "203.0.113.144/30", "", 64594},
	{"EC", "Ecuador", "203.0.113.44/30", "", 64569},
	{"EG", "Egypt", "198.51.100.92/30", "", 64535},
	{"EE", "Estonia", "203.0.113.100/30", "", 64583},
	{"ET", "Ethiopia", "203.0.113.88/30", "2001:db8:3f::/64", 64580},
	{"FJ", "Fiji", "203.0.113.204/30", "", 64609},
	{"FI", "Finland", "198.51.100.132/30", "", 64545},
	{"FR", "France", "192.0.2.128/28", "2001:db8:1::/64", 64518},
	{"GE", "Georgia", "203.0.113.164/30", "", 64599},
	{"DE", "Germany", "192.0.2.16/28", "", 64513},
	{"GH", "Ghana", "203.0.113.68/30", "", 64575},
	{"GR", "Greece", "198.51.100.196/30", "", 64561},
	{"GT", "Guatemala", "203.0.113.176/30", "", 64602},
	{"HU", "Hungary", "203.0.113.40/30", "2001:db8:33::/64", 64568},
	{"IS", "Iceland", "203.0.113.124/30", "", 64589},
	{"IN", "India", "198.51.100.32/30", "2001:db8:3::/64", 64520},
	{"ID", "Indonesia", "198.51.100.60/30", "", 64527},
	{"IR", "Iran", "203.0.113.80/30", "", 64578},
	{"IQ", "Iraq", "203.0.113.120/30", "2001:db8:47::/64", 64588},
	{"IE", "Ireland", "203.0.113.48/30", "", 64570},
	{"IL", "Israel", "198.51.100.164/30", "", 64553},
	{"IT", "Italy", "198.51.100.76/30", "", 64531},
	{"JP", "Japan", "198.51.100.16/28", "", 64515},
	{"JO", "Jordan", "203.0.113.128/30", "", 64590},
	{"KZ", "Kazakhstan", "198.51.100.200/30", "", 64562},
	{"KE", "Kenya", "198.51.100.148/30", "", 64549},
	{"LV", "Latvia", "203.0.113.92/30", "", 64581},
	{"LT", "Lithuania", "203.0.113.76/30", "", 64577},
	{"MY", "Malaysia", "198.51.100.180/30", "", 64557},
	{"MX", "Mexico", "198.51.100.56/30", "", 64526},
	{"MD", "Moldova", "198.51.100.80/30", "2001:db8:f::/64", 64532},
	{"MN", "Mongolia", "203.0.113.172/30", "", 64601},
	{"MA", "Morocco", "198.51.100.184/30", "", 64558},
	{"NA", "Namibia", "203.0.113.208/30", "", 64610},
	{"NP", "Nepal", "203.0.113.84/30", "", 64579},
	{"NL", "Netherlands", "198.51.100.36/30", "", 64521},
	{"NZ", "New Zealand", "198.51.100.128/30", "2001:db8:1b::/64", 64544},
	{"NG", "Nigeria", "198.51.100.104/30", "", 64538},
	{"NO", "Norway", "198.51.100.168/30", "", 64554},
	{"PK", "Pakistan", "198.51.100.136/30", "", 64546},
	{"PA", "Panama", "203.0.113.132/30", "", 64591},
	{"PY", "Paraguay", "203.0.113.160/30", "", 64598},
	{"PE", "Peru", "198.51.100.172/30", "", 64555},
	{"PH", "Philippines", "198.51.100.156/30", "", 64551},
	{"PL", "Poland", "192.0.2.144/28", "2001:db8:2::/64", 64519},
	{"PT", "Portugal", "198.51.100.152/30", "", 64550},
	{"QA", "Qatar", "203.0.113.108/30", "", 64585},
	{"RO", "Romania", "198.51.100.120/30", "", 64542},
	{"RU", "Russia", "198.51.100.72/30", "", 64530},
	{"SA", "Saudi Arabia", "203.0.113.36/30", "", 64567},
	{"SN", "Senegal", "203.0.113.136/30", "2001:db8:4b::/64", 64592},
	{"RS", "Serbia", "203.0.113.32/30", "", 64566},
	{"SK", "Slovakia", "203.0.113.140/30", "", 64593},
	{"SI", "Slovenia", "203.0.113.156/30", "", 64597},
	{"ZA", "South Africa", "203.0.113.16/28", "", 64517},
	{"KR", "South Korea", "198.51.100.52/30", "", 64525},
	{"ES", "Spain", "198.51.100.64/30", "2001:db8:b::/64", 64528},
	{"LK", "Sri Lanka", "203.0.113.72/30", "2001:db8:3b::/64", 64576},
	{"SE", "Sweden", "198.51.100.88/30", "", 64534},
	{"CH", "Switzerland", "198.51.100.108/30", "", 64539},
	{"TW", "Taiwan", "198.51.100.124/30", "", 64543},
	{"TZ", "Tanzania", "203.0.113.112/30", "", 64586},
	{"TH", "Thailand", "198.51.100.112/30", "2001:db8:17::/64", 64540},
	{"TN", "Tunisia", "203.0.113.52/30", "", 64571},
	{"TR", "Turkey", "198.51.100.68/30", "", 64529},
	{"UG", "Uganda", "203.0.113.152/30", "2001:db8:4f::/64", 64596},
	{"UA", "Ukraine", "198.51.100.100/30", "", 64537},
	{"AE", "United Arab Emirates", "198.51.100.208/30", "2001:db8:2f::/64", 64564},
	{"GB", "United Kingdom", "198.51.100.44/30", "", 64523},
	{"US", "United States", "192.0.2.0/28", "", 64512},
	{"UY", "Uruguay", "203.0.113.60/30", "", 64573},
	{"UZ", "Uzbekistan", "203.0.113.196/30", "", 64607},
	{"VE", "Venezuela", "203.0.113.104/30", "2001:db8:43::/64", 64584},
	{"VN", "Vietnam", "198.51.100.96/30", "2001:db8:13::/64", 64536},
	{"ZM", "Zambia", "203.0.113.184/30", "2001:db8:57::/64", 64604},
}

// A session draws a shuffled country order and a bounded cumulative distribution.
// A few countries dominate, several recur, and the rest form a long tail.
// Shares are synthetic presentation choices, not measured threat probabilities.
type demoMix struct {
	order   []int
	weights [len(demoCountries)]int
	ports   [len(demoCountries)]uint16
}

func (m *demoMix) init(rng *rand.Rand) {
	m.order = rng.Perm(len(demoCountries))
	leaders := 3 + rng.Intn(3)
	regular := 5 + rng.Intn(6)
	leaderShare := 60 + rng.Intn(11)
	regularShare := 20 + rng.Intn(11)
	if leaderShare+regularShare > 92 {
		regularShare = 92 - leaderShare
	}
	total := 0
	for i := range m.order {
		var share int
		switch {
		case i < leaders:
			share = leaderShare
		case i < leaders+regular:
			share = regularShare
		default:
			share = 100 - leaderShare - regularShare
		}
		var count int
		switch {
		case i < leaders:
			count = leaders
		case i < leaders+regular:
			count = regular
		default:
			count = len(m.order) - leaders - regular
		}
		// Allocate exact integer ticket shares without losing tail countries.
		weight := (share * 10000) / count
		if i == leaders-1 {
			weight += leaderShare*10000 - weight*leaders
		}
		if i == leaders+regular-1 {
			weight += regularShare*10000 - weight*regular
		}
		if i == len(m.order)-1 {
			weight += (100-leaderShare-regularShare)*10000 - weight*count
		}
		total += weight
		m.weights[i] = total
		// Each country retains a recurring high-port signature for the session.
		m.ports[i] = uint16(1024 + rng.Intn(65535-1024+1))
	}
}

func (m *demoMix) pick(rng *rand.Rand) *demoCountry {
	if m.order == nil {
		m.init(rng)
	}
	ticket := rng.Intn(m.weights[len(m.weights)-1])
	rank := 0
	for ticket >= m.weights[rank] {
		rank++
	}
	return &demoCountries[m.order[rank]]
}

// Common ports recur, while a session-stable country port and occasional
// ephemeral ports provide variety without claiming a particular service.
func (m *demoMix) port(rng *rand.Rand, country *demoCountry, protocol string) uint16 {
	if m.order == nil {
		m.init(rng)
	}
	if rng.Intn(4) == 0 {
		if protocol == "UDP" {
			return [...]uint16{53, 123, 500, 4500, 51820}[rng.Intn(5)]
		}
		return [...]uint16{22, 23, 80, 443, 445, 3389, 8080, 8443}[rng.Intn(8)]
	}
	if rng.Intn(5) == 0 {
		return uint16(1024 + rng.Intn(64512))
	}
	for rank, index := range m.order {
		if &demoCountries[index] == country {
			return m.ports[rank]
		}
	}
	return 443
}

func demoConfig(value string) (bool, error) {
	if value == "" {
		return false, nil
	}
	enabled, err := strconv.ParseBool(value)
	if err != nil {
		return false, fmt.Errorf("DEMO_MODE must be true or false")
	}
	return enabled, nil
}

func newDemoStore() *store {
	return &store{demo: &demoState{Speed: "normal"}, dnsPrivacy: dnsPrivacy{Domain: true, Client: true}}
}

func demoRate(speed string) (time.Duration, int) {
	switch speed {
	case "slow":
		return 3 * time.Second, 1
	case "fast":
		return 200 * time.Millisecond, 1
	case "burst":
		return 200 * time.Millisecond, 5
	default:
		return time.Second, 1
	}
}

func (s *store) runDemo(ctx context.Context) {
	rng := rand.New(rand.NewSource(time.Now().UnixNano()))
	ticker := time.NewTicker(200 * time.Millisecond)
	defer ticker.Stop()
	for {
		select {
		case <-ctx.Done():
			return
		case now := <-ticker.C:
			s.demoTick(rng, now)
		}
	}
}

func (s *store) demoTick(rng *rand.Rand, now time.Time) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.demo == nil || s.demo.Paused || now.Before(s.nextDemo) {
		return
	}
	interval, n := demoRate(s.demo.Speed)
	s.nextDemo = now.Add(interval)
	var matched, dnsCount, ipsCount, blocklistCount uint64
	for i := 0; i < n; i++ {
		s.received++
		if rng.Intn(5) == 0 {
			continue
		} // simulate unmatched messages too
		if rng.Intn(5) == 0 {
			names := []string{"advertising.example.test", "tracking.example.test", "malware.example.test", "telemetry.example.test"}
			s.addDNSLocked(dnsDetail{Time: now.UTC(), Domain: names[rng.Intn(len(names))], Client: fmt.Sprintf("192.0.2.%d", 200+rng.Intn(10))})
			dnsCount++
			continue
		}
		c := s.mix.pick(rng)
		prefix := c.ipv4
		if c.ipv6 != "" {
			prefix = c.ipv6
		}
		addr := demoAddress(prefix, rng)
		// IPS consumes its own simulated message, not a firewall match.
		if rng.Intn(5) == 0 {
			a := ipsAlert{Time: now.UTC(), GID: 1, SID: 9900001, Revision: 1, Signature: "DEMO: Simulated suspicious traffic", Category: "Simulated activity", Priority: 2, Action: "blocked", Protocol: "TCP", Source: addr, Destination: "192.0.2.250", Direction: "inbound", Peer: addr, Location: &locationInfo{Country: c.code, CountryName: c.name, ASN: c.asn, Org: "Demo Network " + c.code, Network: prefix}}
			if c.ipv6 != "" {
				a.Destination = "2001:db8:ffff::250"
			}
			switch rng.Intn(6) {
			case 0:
				a.Action = "unknown"
				a.SID = 9900002
				a.Signature = "DEMO: Simulated outbound alert"
				a.Source, a.Destination = a.Destination, a.Source
				a.Direction = "outbound"
			case 1:
				a.SID, a.Signature, a.Direction = 9900003, "DEMO: Simulated internal alert", "internal"
				a.Source = "192.0.2.251"
				if c.ipv6 != "" {
					a.Source = "2001:db8:ffff::251"
				}
				a.Peer, a.Location = "", nil
			case 2:
				a.SID, a.Signature, a.Direction, a.Action = 9900004, "DEMO: Simulated unclassified alert", "unknown", "unknown"
				a.Peer, a.Location = "", nil
			}
			sp, dp := uint16(49152+rng.Intn(16384)), s.mix.port(rng, c, "TCP")
			a.SourcePort = &sp
			a.DestinationPort = &dp
			s.addIPSLocked(a)
			ipsCount++
			continue
		}
		// Blocklists use their own simulated message and only IPv4, matching the
		// verified IPFire implementation. Never look up or send a demo address.
		if rng.Intn(4) == 0 {
			prefix = c.ipv4
			peer := demoAddress(prefix, rng)
			lists := []string{"CIARMY", "DSHIELD", "BLOCKLIST_DE", "EMERGING_FWRULE", "BOGON"}
			sp, dp := uint16(49152+rng.Intn(16384)), s.mix.port(rng, c, "TCP")
			b := blocklistDrop{Time: now.UTC(), List: lists[rng.Intn(len(lists))], In: "red0", Source: peer, Destination: "192.0.2.250", Protocol: "TCP", SourcePort: &sp, DestinationPort: &dp, Direction: "inbound", Peer: peer, Location: &locationInfo{Country: c.code, CountryName: c.name, ASN: c.asn, Org: "Demo Network " + c.code, Network: prefix}}
			if rng.Intn(4) == 0 {
				b.Source, b.Destination = b.Destination, b.Source
				b.In, b.Out = "green0", "red0"
				b.Direction = "outbound"
			}
			if b.List == "BOGON" {
				b.Location = nil
			}
			s.addBlocklistLocked(b)
			blocklistCount++
			continue
		}
		rule := "DROP_INPUT"
		switch rng.Intn(5) {
		case 0:
			rule = "DROP_HOSTILE"
		case 1:
			rule = "DROP_FORWARD"
		}
		proto := "TCP"
		port := ""
		switch rng.Intn(8) {
		case 0, 1:
			proto = "UDP"

		case 2:
			proto = "ICMP"
			if c.ipv6 != "" {
				proto = "ICMPv6"
			}
			port = ""
		}
		if proto == "TCP" || proto == "UDP" {
			port = strconv.Itoa(int(s.mix.port(rng, c, proto)))
		}
		loc := &locationInfo{Country: c.code, CountryName: c.name, ASN: c.asn, Org: "Demo Network " + c.code, Network: prefix, Hostile: rng.Intn(5) == 0, Anycast: rng.Intn(12) == 0, Proxy: rng.Intn(10) == 0}
		// Occasionally omit mapping metadata to exercise unknown-country handling.
		if rng.Intn(12) == 0 {
			loc = nil
		}
		e := event{Time: now.UTC(), Rule: rule, Source: addr, Protocol: proto, Port: port, Location: loc}
		s.events[s.total%capacity] = e
		s.total++
		matched++
		s.history.offer(e)
	}
	s.activity.recordProtection(uint64(n), matched, dnsCount, ipsCount, blocklistCount)
}

func demoAddress(prefix string, rng *rand.Rand) string {
	network := netip.MustParsePrefix(prefix)
	hosts := 6
	if network.Bits() == 30 {
		hosts = 2
	}
	addr := network.Addr()
	for i := rng.Intn(hosts) + 1; i > 0; i-- {
		addr = addr.Next()
	}
	return addr.String()
}

type demoCommand struct {
	Action string `json:"action"`
	Value  string `json:"value,omitempty"`
}

func (s *store) controlDemo(cmd demoCommand) bool {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.demo == nil {
		return false
	}
	switch cmd.Action {
	case "pause", "resume", "reset":
		if cmd.Value != "" {
			return false
		}
		switch cmd.Action {
		case "pause":
			if !s.demo.Paused {
				s.demo.PausedAt = time.Now().UTC().Format(time.RFC3339Nano)
			}
			s.demo.Paused = true
		case "resume":
			s.demo.Paused = false
			s.demo.PausedAt = ""
		case "reset":
			s.received = 0
			s.total = 0
			s.events = [capacity]event{}
			s.ips = ipsState{}
			s.blocklists = blocklistState{}
			s.dns = dnsState{}
			s.mix = demoMix{}
			s.demo.Generation++
		}
	case "speed":
		switch cmd.Value {
		case "slow", "normal", "fast", "burst":
			s.demo.Speed = cmd.Value
		default:
			return false
		}
	default:
		return false
	}
	s.nextDemo = time.Time{}
	return true
}

func (s *store) demoHandler() http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "no-store")
		// Non-simple custom header prevents cross-origin browser form submissions;
		// no CORS headers are sent. Application routes additionally require Admin.
		if r.Header.Get("X-ThreatMap-Demo") != "1" {
			http.Error(w, "Demo control header required", http.StatusForbidden)
			return
		}
		r.Body = http.MaxBytesReader(w, r.Body, 512)
		decoder := json.NewDecoder(r.Body)
		decoder.DisallowUnknownFields()
		var cmd demoCommand
		if decoder.Decode(&cmd) != nil || decoder.Decode(new(any)) != io.EOF || !s.controlDemo(cmd) {
			http.Error(w, "Invalid demo command", http.StatusBadRequest)
			return
		}
		w.WriteHeader(http.StatusNoContent)
	})
}
