// SPDX-FileCopyrightText: 2026 raffe1234
// SPDX-License-Identifier: AGPL-3.0-or-later

package main

import (
	"context"
	"crypto/rand"
	"embed"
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
)

//go:embed web/country-flags.svg
var countryFlags []byte

//go:embed web/situationroom.html
var situationRoomPage []byte

//go:embed web/situationroom.js
var situationRoomScript []byte

//go:embed web/situationroom.css
var situationRoomCSS []byte

//go:embed web/index.html
var page []byte

//go:embed web/demo-controls.html
var demoControlsHTML string

//go:embed web/demo-controls.js
var demoControlsScript []byte

//go:embed web/dashboard.js
var dashboardScript []byte

//go:embed web/world-data.js
var worldData []byte

//go:embed web/map.js
var mapScript []byte

//go:embed web/live.js
var liveScript []byte

//go:embed web/stats.js
var statsScript []byte

//go:embed web/overview.js
var overviewScript []byte

//go:embed web/activity.js
var activityScript []byte

//go:embed web/ips.js
var ipsScript []byte

//go:embed web/dns.js
var dnsScript []byte

//go:embed web/blocklists.js
var blocklistScript []byte

//go:embed web/history.js
var historyScript []byte

//go:embed web/settings.html
var settingsPage []byte

//go:embed web/preferences.js
var preferencesScript []byte

//go:embed web/screen-protection.js
var screenProtectionScript []byte

//go:embed web/settings.js
var settingsScript []byte

//go:embed web/theme.css
var themeCSS []byte

//go:embed web/satellite/manifest.json web/satellite/atlantic-day.webp web/satellite/atlantic-night.webp web/satellite/atlantic-cloud.webp web/satellite/americas-day.webp web/satellite/americas-night.webp web/satellite/americas-cloud.webp web/satellite/asia-pacific-day.webp web/satellite/asia-pacific-night.webp web/satellite/asia-pacific-cloud.webp
var satelliteAssets embed.FS

func registerSatelliteAssets(mux *http.ServeMux) {
	for _, region := range []string{"atlantic", "americas", "asia-pacific"} {
		for _, layer := range []string{"day", "night", "cloud"} {
			name := region + "-" + layer + ".webp"
			mux.HandleFunc("GET /assets/satellite/"+name, func(w http.ResponseWriter, r *http.Request) {
				w.Header().Set("Content-Type", "image/webp")
				w.Header().Set("Cache-Control", "no-cache")
				http.ServeFileFS(w, r, satelliteAssets, "web/satellite/"+name)
			})
		}
	}
}

const capacity = 100

type event struct {
	Time     time.Time     `json:"time"`
	Rule     string        `json:"rule"`
	Source   string        `json:"source"`
	Protocol string        `json:"protocol"`
	Port     string        `json:"port"`
	Location *locationInfo `json:"location,omitempty"`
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
	dns          dnsState
	dnsPrivacy   dnsPrivacy // immutable after startup
	blocklists   blocklistState
	ips          ipsState
	protected    protectedNetworks // immutable, Live only
	wanObserved  wanObservation    // protected by mu
	relay        *syslogRelay      // immutable, live only
	receiver     receiverSettings  // immutable after startup; live only
	geo          geoDatabase
	history      *history
	activity     *activityTracker
	mu           sync.Mutex
	received     uint64
	total        uint64
	events       [capacity]event
	demo         *demoState // non-nil only in the synthetic store
	lastReceived time.Time
	session      string
	nextDemo     time.Time
	mix          demoMix
}

type snapshot struct {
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

func (s *store) add(line, wan string) {
	if s.demo != nil {
		return
	} // mode is immutable after startup
	now := time.Now()
	d, dnsOK := parseDNS(line, now, s.dnsPrivacy)
	a, ipsOK := parseIPS(line, now)
	b, blocklistOK := parseBlocklist(line, wan, now)
	var e event
	var ok bool
	// A Reporter record must never enter the firewall parser, even when malformed.
	if !strings.HasPrefix(line, "<28>kresd[") && !strings.HasPrefix(line, "<172>suricata-reporter[") && !strings.Contains(line, "kernel: BLKLST_") {
		e, ok = parse(line, wan)
	}
	if ipsOK {
		s.protected.classify(&a, s.geo)
	}
	if blocklistOK {
		s.protected.locateBlocklist(&b, s.geo)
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
	s.received++
	s.lastReceived = now.UTC()
	s.wanObserved.record(candidate, now)
	matched := uint64(0)
	if ok {
		matched = 1
	}
	var dnsCount uint64
	if dnsOK {
		s.addDNSLocked(d)
		dnsCount = 1
	}
	var ipsCount, blocklistCount uint64
	if ipsOK {
		ipsCount = 1
	}
	if blocklistOK {
		blocklistCount = 1
	}
	s.activity.recordProtection(1, matched, dnsCount, ipsCount, blocklistCount)
	if ipsOK {
		s.addIPSLocked(a)
	}
	if blocklistOK {
		s.addBlocklistLocked(b)
	}
	if !ok {
		return
	}
	s.events[s.total%capacity] = e
	s.total++
	s.history.offer(e)
}

func (s *store) snapshot() snapshot {
	result, _ := s.snapshotSince(snapshot{}, true)
	return result
}

// snapshotLocked requires s.mu to be held by the caller.
func (s *store) snapshotLocked(status geoStatus) snapshot {
	n := min(s.total, capacity)
	result := snapshot{DNS: s.dnsSnapshotLocked(), Blocklists: s.blocklistSnapshotLocked(), IPS: s.ipsSnapshotLocked(), Session: s.session, Received: s.received, Total: s.total, Events: make([]event, 0, n), GeoIP: status}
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
		p, err := readProtectedNetworks(os.Getenv)
		if err != nil {
			return err
		}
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
		live = &store{protected: p, dnsPrivacy: privacy}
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
		s.activity, err = newActivity(time.Now(), s.history, mode)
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
		s.relay = startRelay(receiver.targets)
		defer s.relay.close()
		s.receiver = receiverSettings{Port: receiver.port, WAN: receiver.wan}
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
				acceptSyslog(s, receiver.sender, from.Addr(), buf[:n], receiver.wan)
			}
		}()
		log.Printf("ThreatMap listening on UDP %d", receiver.port)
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
	applicationRoutes(mux, live, demo, liveHub, demoHub, admin)
	registerSatelliteAssets(mux)
	mux.Handle("GET /source", sourceHandler("/usr/share/threatmap/source.tar.gz"))
	for path, asset := range map[string][]byte{"/assets/demo-controls.js": demoControlsScript, "/assets/dashboard.js": dashboardScript, "/assets/situationroom.js": situationRoomScript, "/assets/world-data.js": worldData, "/assets/map.js": mapScript, "/assets/live.js": liveScript, "/assets/stats.js": statsScript, "/assets/ips.js": ipsScript, "/assets/blocklists.js": blocklistScript, "/assets/dns.js": dnsScript, "/assets/history.js": historyScript, "/assets/activity.js": activityScript, "/assets/overview.js": overviewScript, "/assets/preferences.js": preferencesScript, "/assets/screen-protection.js": screenProtectionScript, "/assets/settings.js": settingsScript} {
		mux.HandleFunc("GET "+path, func(w http.ResponseWriter, r *http.Request) {
			w.Header().Set("Content-Type", "text/javascript; charset=utf-8")
			w.Header().Set("Cache-Control", "no-cache")
			w.Write(asset)
		})
	}
	mux.HandleFunc("GET /assets/country-flags.svg", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "image/svg+xml")
		w.Header().Set("Cache-Control", "no-cache")
		w.Write(countryFlags)
	})
	mux.HandleFunc("GET /assets/situationroom.css", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "text/css; charset=utf-8")
		w.Header().Set("Cache-Control", "no-cache")
		w.Write(situationRoomCSS)
	})
	mux.HandleFunc("GET /assets/theme.css", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "text/css; charset=utf-8")
		w.Header().Set("Cache-Control", "no-cache")
		w.Write(themeCSS)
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
