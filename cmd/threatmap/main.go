// SPDX-FileCopyrightText: 2026 raffe1234
// SPDX-License-Identifier: AGPL-3.0-or-later

package main

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"log"
	"net"
	"net/http"
	"net/netip"
	"os"
	"os/signal"
	"strconv"
	"strings"
	"sync"
	"syscall"
	"time"

	"github.com/raffe1234/ipfire-threatmap/web"
)

func registerSatelliteAssets(mux *http.ServeMux) {
	for _, region := range []string{"atlantic", "americas", "asia-pacific"} {
		for _, layer := range []string{"day", "night", "cloud"} {
			name := region + "-" + layer + ".webp"
			mux.HandleFunc("GET /assets/satellite/"+name, func(w http.ResponseWriter, r *http.Request) {
				w.Header().Set("Content-Type", "image/webp")
				w.Header().Set("Cache-Control", "no-cache")
				http.ServeFileFS(w, r, web.SatelliteAssets, "satellite/"+name)
			})
		}
	}
}

// Register only the three original, bundled scene files. No directory listing
// or runtime disk access is required.
func registerSkinAssets(mux *http.ServeMux) {
	for _, name := range []string{"aurora.webp", "winter.webp", "christmas.webp"} {
		mux.HandleFunc("GET /assets/skin-art/"+name, func(w http.ResponseWriter, r *http.Request) {
			w.Header().Set("Content-Type", "image/webp")
			w.Header().Set("Cache-Control", "no-cache")
			http.ServeFileFS(w, r, web.SkinAssets, "skin-art/"+name)
		})
	}
}

const capacity = 100

type event struct {
	FirewallID int           `json:"firewall_id,omitempty"`
	Time       time.Time     `json:"time"`
	Rule       string        `json:"rule"`
	Source     string        `json:"source"`
	Protocol   string        `json:"protocol"`
	Port       string        `json:"port"`
	Location   *locationInfo `json:"location,omitempty"`
}

// parse accepts a deliberately narrow set of IPFire inbound DROP records.
func parse(line, wan string) (event, bool) {
	if len(line) > maxSyslogBytes {
		return event{}, false
	}
	// Forwarded BSD syslog can start with "<4>kernel:" rather than
	// a timestamp and hostname. Remove only a valid leading PRI field.
	if strings.HasPrefix(line, "<") {
		end := strings.IndexByte(line, '>')
		if end < 2 || end > 4 {
			return event{}, false
		}
		priority, err := strconv.ParseUint(line[1:end], 10, 8)
		if err != nil || priority > 191 {
			return event{}, false
		}
		line = line[end+1:]
	}
	fields := strings.Fields(line)
	for i, field := range fields {
		if field != "DROP_INPUT" && field != "DROP_FORWARD" && field != "DROP_HOSTILE" {
			continue
		}
		if i == 0 || (fields[i-1] != "kernel:" && fields[i-1] != "klogd:") {
			continue
		}
		kv := map[string]string{}
		for _, f := range fields[i+1:] {
			k, v, ok := strings.Cut(f, "=")
			if !ok {
				continue
			}
			// Keep only the first value of each field used below, even if empty.
			switch k {
			case "IN", "SRC", "PROTO", "DPT":
				if _, exists := kv[k]; !exists {
					kv[k] = v
				}
			}
			if len(kv) == 4 {
				break
			}
		}
		if kv["IN"] != wan {
			return event{}, false
		}
		src, err := netip.ParseAddr(kv["SRC"])
		if err != nil || !src.IsGlobalUnicast() || src.IsPrivate() || src.Zone() != "" {
			return event{}, false
		}
		src = src.Unmap()
		if !src.IsGlobalUnicast() || src.IsPrivate() {
			return event{}, false
		}
		proto := kv["PROTO"]
		switch proto {
		case "TCP", "UDP", "ICMP", "ICMPv6", "ESP", "AH":
		default:
			proto = "OTHER"
		}
		port := ""
		if proto == "TCP" || proto == "UDP" {
			if n, err := strconv.ParseUint(kv["DPT"], 10, 16); err == nil {
				port = strconv.FormatUint(n, 10)
			}
		}
		return event{Time: time.Now().UTC(), Rule: field, Source: src.String(), Protocol: proto, Port: port}, true
	}
	return event{}, false
}

type store struct {
	dns             dnsState
	dnsPrivacy      dnsPrivacy // immutable after startup
	blocklists      blocklistState
	ips             ipsState
	individual      [maxFirewalls]*store          // read-only directory of bounded per-slot session views
	firewallID      int                           // 0 combined Live or Demo; nonzero only for a session view
	firewalls       []firewallConfig              // immutable after startup; Live only
	firewallRuntime [maxFirewalls]firewallRuntime // protected by mu
	relay           *syslogRelay                  // immutable, live only
	receiver        receiverSettings              // immutable after startup; live only
	udpDiagnostics  receiverSessionDiagnostics    // Live transport diagnostics, protected by mu
	geo             geoDatabase
	history         *history
	activity        *activityTracker
	mu              sync.Mutex
	received        uint64
	total           uint64
	events          [capacity]event
	demo            *demoState // non-nil only in the synthetic store
	lastReceived    time.Time
	session         string
	nextDemo        time.Time
	mix             demoMix
}

type snapshot struct {
	AsOf         time.Time         `json:"as_of"`
	FirewallID   int               `json:"firewall_id,omitempty"`
	DNS          dnsSnapshot       `json:"dns"`
	Blocklists   blocklistSnapshot `json:"blocklists"`
	IPS          ipsSnapshot       `json:"ips"`
	Received     uint64            `json:"received"`
	Total        uint64            `json:"total"`
	Events       []event           `json:"events"`
	GeoIP        geoStatus         `json:"geoip"`
	Demo         *demoState        `json:"demo,omitempty"`
	LastReceived string            `json:"last_received,omitempty"`
	Session      string            `json:"session,omitempty"`
}

func (s *store) add(line string, fw firewallConfig) {
	s.addReceived(line, fw, netip.Addr{})
}

// A valid unconfigured sender is metadata for the admin-only session counters.
// Slot zero means combined-only, with no inferred site or protected networks.
func (s *store) addReceived(line string, fw firewallConfig, unconfigured netip.Addr) {
	wan := fw.wan
	if s.demo != nil {
		return
	} // mode is immutable after startup
	now := time.Now()
	d, dnsOK := parseDNS(line, now, s.dnsPrivacy)
	a, ipsOK := parseIPS(line, now)
	suricataTagged := ipsOK || suricataDiagnosticTag.MatchString(line)
	b, blocklistOK := parseBlocklist(line, wan, now)
	var e event
	var ok bool
	// A Reporter record must never enter the firewall parser, even when malformed.
	if !strings.HasPrefix(line, "<28>kresd[") && !strings.HasPrefix(line, "<172>suricata-reporter[") && !strings.Contains(line, "kernel: BLKLST_") {
		if wan != "" {
			e, ok = parse(line, wan)
		} else if fw.id == 0 {
			// No single WAN interface is known. Recognize an inbound DROP only
			// if it matches a configured WAN interface; never infer a site.
			for _, cfg := range s.firewalls {
				if e, ok = parse(line, cfg.wan); ok {
					break
				}
			}
		}
	}
	mismatch := ""
	if !ok && !suricataTagged && !dnsOK && !blocklistOK {
		mismatch = possibleWANMismatch(line, fw)
	}
	if ipsOK {
		fw.protected.classify(&a, s.geo)
	}
	if blocklistOK {
		fw.protected.locateBlocklist(&b, s.geo)
	}
	candidate := ""
	if ok && e.Rule == "DROP_INPUT" {
		candidate = observedWANDestination(line, wan)
	}
	if ok && s.geo != nil {
		e.Location = s.geo.Lookup(e.Source)
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	if suricataTagged {
		s.udpDiagnostics.suricata++
	}
	if ipsOK {
		s.udpDiagnostics.ipsParsed++
	}
	if !ok && !dnsOK && !ipsOK && !blocklistOK {
		s.udpDiagnostics.unmatched++
	}
	if mismatch != "" {
		hint := &s.udpDiagnostics.wanMismatches[fw.id-1]
		if hint.Observed != mismatch {
			hint.Count = 0
		}
		hint.FirewallID, hint.Configured, hint.Observed = fw.id, fw.wan, strings.Clone(mismatch)
		hint.Count++
	}
	if unconfigured.IsValid() {
		s.udpDiagnostics.acceptedUnconfigured++
		s.udpDiagnostics.lastUnconfiguredSender = unconfigured.Unmap().WithZone("")
		s.udpDiagnostics.lastUnconfigured = now.UTC()
		if fw.id == 0 {
			s.udpDiagnostics.unattributed++
		}
	}
	e.FirewallID, a.FirewallID, b.FirewallID, d.FirewallID = fw.id, fw.id, fw.id, fw.id
	count := func(ok bool) uint64 {
		if ok {
			return 1
		}
		return 0
	}
	if fw.id != 0 {
		runtime := &s.firewallRuntime[fw.id-1]
		runtime.received++
		runtime.lastReceived = now.UTC()
		runtime.observed.record(candidate, now)
		runtime.matched += count(ok)
	}
	s.activity.recordFirewallProtection(fw.id, 1, count(ok), count(dnsOK), count(ipsOK), count(blocklistOK))
	s.recordParsed(now, e, ok, d, dnsOK, a, ipsOK, b, blocklistOK)
	if fw.id != 0 {
		if view := s.individual[fw.id-1]; view != nil {
			view.mu.Lock()
			view.recordParsed(now, e, ok, d, dnsOK, a, ipsOK, b, blocklistOK)
			view.mu.Unlock()
		}
	}
}

// Caller holds the destination store's mutex. A slot view has no history
// writer, relay, activity sampler or GeoIP updater of its own.
func (s *store) recordParsed(now time.Time, e event, ok bool, d dnsDetail, dnsOK bool, a ipsAlert, ipsOK bool, b blocklistDrop, blocklistOK bool) {
	s.received++
	s.lastReceived = now.UTC()
	if dnsOK {
		s.addDNSLocked(d)
	}
	if ipsOK {
		s.addIPSLocked(a)
	}
	if blocklistOK {
		s.addBlocklistLocked(b)
	}
	if ok {
		s.events[s.total%capacity] = e
		s.total++
		s.history.offer(e)
	}
}

func (s *store) initFirewallViews() {
	for _, fw := range s.firewalls {
		s.individual[fw.id-1] = &store{firewallID: fw.id, dnsPrivacy: s.dnsPrivacy, geo: s.geo, session: fmt.Sprintf("%s:%d", s.session, fw.id)}
	}
}

func (s *store) snapshot() snapshot {
	result, _ := s.snapshotSince(snapshot{}, true)
	return result
}

// snapshotLocked requires s.mu to be held by the caller.
func (s *store) snapshotLocked(status geoStatus) snapshot {
	n := min(s.total, capacity)
	result := snapshot{AsOf: time.Now().UTC(), FirewallID: s.firewallID, DNS: s.dnsSnapshotLocked(), Blocklists: s.blocklistSnapshotLocked(), IPS: s.ipsSnapshotLocked(), Session: s.session, Received: s.received, Total: s.total, Events: make([]event, 0, n), GeoIP: status}
	if !s.lastReceived.IsZero() {
		result.LastReceived = s.lastReceived.Format(time.RFC3339)
	}
	if s.demo != nil {
		d := *s.demo
		result.Demo = &d
	}
	for i := uint64(0); i < n; i++ {
		result.Events = append(result.Events, s.events[(s.total-1-i)%capacity])
	}
	return result
}

func parseSyslogPort(value string) (int, error) {
	if value == "" {
		return 1514, nil
	}
	port, err := strconv.ParseUint(value, 10, 16)
	if err != nil || port == 0 {
		return 0, fmt.Errorf("SYSLOG_PORT must be between 1 and 65535")
	}
	return int(port), nil
}

func main() {
	if err := run(); err != nil {
		log.Fatal(err)
	}
}

func run() error {
	build := currentBuild()
	if err := build.validate(); err != nil {
		return err
	}
	// Version reporting needs no configuration, filesystem, network or stores.
	if len(os.Args) == 2 && os.Args[1] == "--version" {
		return build.writeVersion(os.Stdout)
	}
	if len(os.Args) > 1 && os.Args[1] == "--version" {
		return fmt.Errorf("use --version without additional arguments")
	}
	liveEnabled, demoEnabled, err := applicationMode(os.Getenv)
	if err != nil {
		return err
	}
	check := len(os.Args) == 2 && os.Args[1] == "--check-config"
	diagnostic := len(os.Args) > 1 && !check
	if diagnostic && os.Args[1] != "--check-geoip" {
		return fmt.Errorf("use --version, --check-config or --check-geoip [IP ...]")
	}
	if !liveEnabled && diagnostic {
		return fmt.Errorf("DEMO_MODE cannot be combined with diagnostic arguments")
	}
	admin, err := readAdminAuth(os.Getenv)
	if err != nil {
		return err
	}
	if !admin.enabled {
		log.Print("WARNING: No Admin password configured; Settings and shared Demo controls are open to everyone who can reach this instance. Trusted LAN only.")
	}
	security, err := readHTTPSecurity(os.Getenv)
	if err != nil {
		return err
	}
	admin.publicOrigin = security.publicOrigin
	if len(security.networks) > 0 {
		log.Print("HTTP peer network restriction enabled")
	}
	if len(security.hosts) > 0 {
		log.Print("HTTP Host restriction enabled")
	}
	if security.publicOrigin != "" {
		log.Print("HTTPS reverse proxy origin configured; restrict backend access to the proxy")
	}
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	var producers sync.WaitGroup
	var udp *net.UDPConn
	udpErr := make(chan error, 1)
	var live, demo *store
	var receiver receiverConfig
	var auto bool
	var interval time.Duration
	if liveEnabled {
		privacy, err := readDNSPrivacy(os.Getenv)
		if err != nil {
			return err
		}
		auto, interval, err = updateConfig(os.Getenv("GEOIP_AUTO_UPDATE"), os.Getenv("GEOIP_UPDATE_INTERVAL"))
		if err != nil {
			return err
		}
		if !diagnostic {
			receiver, err = readReceiverConfig(os.Getenv)
			if err != nil {
				return err
			}
		}
		live = &store{firewalls: receiver.firewalls, dnsPrivacy: privacy}
	}
	if demoEnabled && !diagnostic {
		demo = newDemoStore()
		demo.demo.Paused = liveEnabled
	}
	// Validate both sources before either database can be opened or pruned.
	type sourcePlan struct {
		store   *store
		cfg     historyConfig
		enabled bool
	}
	var plans []sourcePlan
	for _, s := range []*store{live, demo} {
		if s == nil || diagnostic {
			continue
		}
		cfg, enabled, err := sourceHistoryConfig(os.Getenv, s.demo != nil, liveEnabled)
		if err != nil {
			if s.demo != nil && liveEnabled {
				return fmt.Errorf("DEMO_%w", err)
			}
			return err
		}
		plans = append(plans, sourcePlan{s, cfg, enabled})
	}
	if check {
		fmt.Println("Configuration OK")
		return nil
	}
	for _, plan := range plans {
		s, cfg, enabled := plan.store, plan.cfg, plan.enabled
		var token [16]byte
		if _, err := rand.Read(token[:]); err != nil {
			return err
		}
		s.session = hex.EncodeToString(token[:])
		if enabled {
			cfg.dnsPrivacy = s.dnsPrivacy
			s.history, err = startHistory(cfg)
			if err != nil {
				return fmt.Errorf("%s history startup: %w", cfg.mode(), err)
			}
			defer s.history.close()
			log.Printf("History enabled (%s): retention %d days, max %d rows", cfg.mode(), cfg.days, cfg.maxRows)
		}
		if s.demo == nil && s.dnsPrivacy.enabled() {
			log.Printf("WARNING: Live DNS details visible to Viewers (domains=%t, clients=%t, history=%t)", s.dnsPrivacy.Domain, s.dnsPrivacy.Client, enabled)
		}
		mode := "live"
		if s.demo != nil {
			mode = "demo"
		}
		s.activity, err = newActivity(time.Now(), s.history, mode, s.firewalls...)
		if err != nil {
			return fmt.Errorf("%s activity startup: %w", mode, err)
		}
	}
	if liveEnabled {
		s := live
		var geo geoDatabase
		path := os.Getenv("GEOIP_FILE")
		if diagnostic {
			auto = false
		} // The offline diagnostic never downloads.
		if auto {
			if path == "" {
				path = "/data/location.db"
			}
			manager := newManagedGeo(path, interval, openGeoIP, downloadLocation)
			geo = manager
			ctx, cancel := context.WithCancel(context.Background())
			defer manager.Close()
			defer cancel()
			go manager.run(ctx)
		} else if path != "" {
			var err error
			geo, err = openGeoIP(path)
			if err != nil {
				return err
			}
			defer geo.Close()
			log.Printf("GeoIP enabled: IPFire Location, signature verified, database %s", geo.Status().Created)
		}
		if diagnostic {
			if geo == nil {
				return fmt.Errorf("Use --check-geoip [IP ...] with GEOIP_FILE set")
			}
			results := make(map[string]*locationInfo)
			for _, ip := range os.Args[2:] {
				result := geo.Lookup(ip)
				if result == nil {
					return fmt.Errorf("No GeoIP result for %q", ip)
				}
				results[ip] = result
			}
			if err := json.NewEncoder(os.Stdout).Encode(struct {
				GeoIP   geoStatus                `json:"geoip"`
				Results map[string]*locationInfo `json:"results"`
			}{geo.Status(), results}); err != nil {
				return err
			}
			return nil
		}
		conn, err := net.ListenUDP("udp", &net.UDPAddr{Port: receiver.port})
		if err != nil {
			return err
		}
		defer conn.Close()
		udp = conn
		s.geo = geo
		s.initFirewallViews()
		s.relay = startRelay(receiver.targets)
		defer s.relay.close()
		s.receiver = receiverSettings{Port: receiver.port, AcceptAny: receiver.acceptAny}
		for _, fw := range receiver.firewalls {
			if fw.sender.IsValid() {
				s.receiver.ConfiguredSenders++
			}
		}
		if len(receiver.firewalls) == 1 {
			s.receiver.WAN = receiver.firewalls[0].wan
		}
		if auto {
			s.receiver.GeoInterval = interval.String()
		}
		s.activity.begin(time.Now())
		producers.Add(1)
		go func() {
			defer producers.Done()
			buf := make([]byte, maxSyslogBytes+1)
			for {
				n, from, err := conn.ReadFromUDPAddrPort(buf)
				if err != nil {
					if errors.Is(err, net.ErrClosed) {
						return
					}
					udpErr <- fmt.Errorf("UDP receive: %w", err)
					return
				}
				acceptSyslog(s, receiver.firewalls, from.Addr(), buf[:n])
			}
		}()
		log.Printf("ThreatMap listening on UDP %d (accept any sender: %t; %d firewall slots)", receiver.port, receiver.acceptAny, len(receiver.firewalls))
		if receiver.acceptAny {
			log.Print("WARNING: Syslog accepts any reachable sender; log identity is not verified. Trusted LAN only. Only configured senders are relayed.")
		}
	}
	if demo != nil {
		demo.activity.begin(time.Now())
		producers.Add(1)
		go func() { defer producers.Done(); demo.runDemo(ctx) }()
		log.Print("Synthetic demo engine enabled")
	}
	activityCtx, stopActivity := context.WithCancel(context.Background())
	defer stopActivity()
	var samplers sync.WaitGroup
	for _, s := range []*store{live, demo} {
		if s != nil {
			samplers.Add(1)
			go func() { defer samplers.Done(); s.activity.run(activityCtx) }()
		}
	}
	streamCtx, stopStream := context.WithCancel(context.Background())
	defer stopStream()
	var liveHub, demoHub *streamHub
	var publishers sync.WaitGroup
	for _, entry := range []struct {
		s *store
		h **streamHub
	}{{live, &liveHub}, {demo, &demoHub}} {
		if entry.s != nil {
			h := newStreamHub(entry.s, streamHeartbeat)
			*entry.h = h
			publishers.Add(1)
			go func() { defer publishers.Done(); h.run(streamCtx.Done()) }()
		}
	}
	mux := http.NewServeMux()
	applicationRoutes(mux, live, demo, liveHub, demoHub, admin, newDisplayProfiles(displayProfilePath))
	registerSatelliteAssets(mux)
	registerSkinAssets(mux)
	mux.Handle("GET /source", sourceHandler("/usr/share/threatmap/source.tar.gz"))
	for path, asset := range map[string][]byte{"/assets/demo-controls.js": web.DemoControlsScript, "/assets/dashboard.js": web.DashboardScript, "/assets/situationroom.js": web.SituationRoomScript, "/assets/skins.js": web.SkinsScript, "/assets/world-data.js": web.WorldData, "/assets/map.js": web.MapScript, "/assets/live.js": web.LiveScript, "/assets/stats.js": web.StatsScript, "/assets/ips.js": web.IPSScript, "/assets/blocklists.js": web.BlocklistScript, "/assets/dns.js": web.DNSScript, "/assets/history.js": web.HistoryScript, "/assets/activity.js": web.ActivityScript, "/assets/overview.js": web.OverviewScript, "/assets/preferences.js": web.PreferencesScript, "/assets/screen-protection.js": web.ScreenProtectionScript, "/assets/settings.js": web.SettingsScript, "/assets/display-profiles.js": web.DisplayProfilesScript, "/assets/display-rotation.js": web.DisplayRotationScript} {
		mux.HandleFunc("GET "+path, func(w http.ResponseWriter, r *http.Request) {
			w.Header().Set("Content-Type", "text/javascript; charset=utf-8")
			w.Header().Set("Cache-Control", "no-cache")
			w.Write(asset)
		})
	}
	mux.HandleFunc("GET /assets/country-flags.svg", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "image/svg+xml")
		w.Header().Set("Cache-Control", "no-cache")
		w.Write(web.CountryFlags)
	})
	mux.HandleFunc("GET /assets/situationroom.css", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "text/css; charset=utf-8")
		w.Header().Set("Cache-Control", "no-cache")
		w.Write(web.SituationRoomCSS)
	})
	mux.HandleFunc("GET /assets/skins.css", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "text/css; charset=utf-8")
		w.Header().Set("Cache-Control", "no-cache")
		w.Write(web.SkinsCSS)
	})
	mux.HandleFunc("GET /assets/theme.css", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "text/css; charset=utf-8")
		w.Header().Set("Cache-Control", "no-cache")
		w.Write(web.ThemeCSS)
	})
	mux.HandleFunc("GET /healthz", func(w http.ResponseWriter, r *http.Request) { w.Write([]byte("ok\n")) })
	server := &http.Server{BaseContext: func(net.Listener) context.Context { return streamCtx }, Addr: ":8098", Handler: security.wrap(mux), ReadHeaderTimeout: 5 * time.Second, ReadTimeout: 10 * time.Second, WriteTimeout: 10 * time.Second, IdleTimeout: 30 * time.Second, MaxHeaderBytes: 8192}
	sig, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	serveErr := make(chan error, 1)
	go func() {
		if security.certificate != nil {
			log.Print("ThreatMap starting HTTPS on 8098")
		} else {
			log.Print("ThreatMap starting HTTP on 8098")
		}
		serveErr <- security.serve(server)
	}()
	var runErr error
	select {
	case <-sig.Done():
		log.Print("ThreatMap shutting down")
	case err := <-serveErr:
		if !errors.Is(err, http.ErrServerClosed) {
			runErr = fmt.Errorf("HTTP server: %w", err)
		}
	case runErr = <-udpErr:
	}
	stopStream()
	cancel()
	if udp != nil {
		udp.Close()
	}
	producers.Wait()
	stopActivity()
	samplers.Wait()
	publishers.Wait()
	shutdownCtx, stopShutdown := context.WithTimeout(context.Background(), 5*time.Second)
	defer stopShutdown()
	if err := server.Shutdown(shutdownCtx); err != nil {
		server.Close()
		log.Printf("HTTP shutdown: %v", err)
	}
	return runErr
}
