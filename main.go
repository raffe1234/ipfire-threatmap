// SPDX-FileCopyrightText: 2026 raffe1234
// SPDX-License-Identifier: AGPL-3.0-or-later

package main

import (
	"context"
	_ "embed"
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

//go:embed web/index.html
var page []byte

//go:embed web/world-data.js
var worldData []byte

//go:embed web/map.js
var mapScript []byte

//go:embed web/live.js
var liveScript []byte

//go:embed web/stats.js
var statsScript []byte

//go:embed web/history.js
var historyScript []byte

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
			if ok {
				if _, exists := kv[k]; !exists {
					kv[k] = v
				}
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
	geo      geoDatabase
	history  *history
	mu       sync.Mutex
	received uint64
	total    uint64
	events   [capacity]event
	demo     *demoState // non-nil only in a dedicated demo process
	nextDemo time.Time
}

type snapshot struct {
	Received uint64     `json:"received"`
	Total    uint64     `json:"total"`
	Events   []event    `json:"events"`
	GeoIP    geoStatus  `json:"geoip"`
	Demo     *demoState `json:"demo,omitempty"`
}

func (s *store) add(line, wan string) {
	if s.demo != nil {
		return
	} // mode is immutable after startup
	e, ok := parse(line, wan)
	if ok && s.geo != nil {
		e.Location = s.geo.Lookup(e.Source)
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	s.received++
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
	result := snapshot{Received: s.received, Total: s.total, Events: make([]event, 0, n), GeoIP: status}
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
	demo, err := demoConfig(os.Getenv("DEMO_MODE"))
	if err != nil {
		log.Fatal(err)
	}
	if demo && len(os.Args) > 1 {
		log.Fatal("DEMO_MODE cannot be combined with diagnostic arguments")
	}
	s := &store{}
	if demo {
		s = newDemoStore()
	}
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	var producers sync.WaitGroup
	var udp *net.UDPConn
	udpErr := make(chan error, 1)
	// Diagnostics never touch history. A configured DB failure is fatal at startup.
	if len(os.Args) == 1 {
		cfg, enabled, err := readHistoryConfig(os.Getenv, demo)
		if err != nil {
			log.Fatal(err)
		}
		if enabled {
			s.history, err = startHistory(cfg)
			if err != nil {
				log.Fatalf("History startup: %v", err)
			}
			log.Printf("History enabled (%s): retention %d days, max %d rows", cfg.mode(), cfg.days, cfg.maxRows)
		}
	}
	defer s.history.close()
	if demo {
		producers.Add(1)
		go func() { defer producers.Done(); s.runDemo(ctx) }()
		log.Print("ThreatMap DEMO MODE: synthetic data only; UDP and GeoIP disabled; HTTP 8098")
	} else {
		var geo geoDatabase
		path := os.Getenv("GEOIP_FILE")
		auto, interval, err := updateConfig(os.Getenv("GEOIP_AUTO_UPDATE"), os.Getenv("GEOIP_UPDATE_INTERVAL"))
		if err != nil {
			log.Fatal(err)
		}
		if len(os.Args) > 1 {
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
				log.Fatal(err)
			}
			defer geo.Close()
			log.Printf("GeoIP enabled: IPFire Location, signature verified, database %s", geo.Status().Created)
		}
		if len(os.Args) > 1 {
			if os.Args[1] != "--check-geoip" || geo == nil {
				log.Fatal("Use --check-geoip [IP ...] with GEOIP_FILE set")
			}
			results := make(map[string]*locationInfo)
			for _, ip := range os.Args[2:] {
				result := geo.Lookup(ip)
				if result == nil {
					log.Fatalf("No GeoIP result for %q", ip)
				}
				results[ip] = result
			}
			if err := json.NewEncoder(os.Stdout).Encode(struct {
				GeoIP   geoStatus                `json:"geoip"`
				Results map[string]*locationInfo `json:"results"`
			}{geo.Status(), results}); err != nil {
				log.Fatal(err)
			}
			return nil
		}
		allowed, err := netip.ParseAddr(os.Getenv("IPFIRE_IP"))
		if err != nil {
			log.Fatal("Set IPFIRE_IP to the firewall's LAN IPv4 or IPv6 address")
		}
		wan := os.Getenv("WAN_INTERFACE")
		if wan == "" {
			wan = "red0"
		}
		syslogPort, err := parseSyslogPort(os.Getenv("SYSLOG_PORT"))
		if err != nil {
			log.Fatal(err)
		}
		conn, err := net.ListenUDP("udp", &net.UDPAddr{Port: syslogPort})
		if err != nil {
			log.Fatal(err)
		}
		defer conn.Close()
		udp = conn
		s.geo = geo
		producers.Add(1)
		go func() {
			defer producers.Done()
			buf := make([]byte, 8193)
			for {
				n, from, err := conn.ReadFromUDPAddrPort(buf)
				if err != nil {
					if errors.Is(err, net.ErrClosed) {
						return
					}
					udpErr <- fmt.Errorf("UDP receive: %w", err)
					return
				}
				if from.Addr().Unmap() != allowed.Unmap() || n > 8192 {
					continue
				}
				s.add(string(buf[:n]), wan)
			}
		}()
		log.Printf("ThreatMap listening on UDP %d and HTTP 8098", syslogPort)
	}
	hub := newStreamHub(s, streamHeartbeat)
	streamCtx, stopStream := context.WithCancel(context.Background())
	defer stopStream()
	go hub.run(streamCtx.Done())
	mux := http.NewServeMux()
	mux.Handle("GET /api/stream", hub)
	mux.Handle("GET /api/history", s.history.handler())
	if demo {
		mux.Handle("POST /api/demo/control", s.demoHandler())
	}
	mux.Handle("GET /source", sourceHandler("/usr/share/threatmap/source.tar.gz"))
	mux.HandleFunc("GET /{$}", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		w.Write(page)
	})
	for path, asset := range map[string][]byte{"/assets/world-data.js": worldData, "/assets/map.js": mapScript, "/assets/live.js": liveScript, "/assets/stats.js": statsScript, "/assets/history.js": historyScript} {
		mux.HandleFunc("GET "+path, func(w http.ResponseWriter, r *http.Request) {
			w.Header().Set("Content-Type", "text/javascript; charset=utf-8")
			w.Header().Set("Cache-Control", "no-cache")
			w.Write(asset)
		})
	}
	mux.HandleFunc("GET /healthz", func(w http.ResponseWriter, r *http.Request) { w.Write([]byte("ok\n")) })
	mux.HandleFunc("GET /api/events", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		w.Header().Set("Cache-Control", "no-store")
		json.NewEncoder(w).Encode(s.snapshot())
	})
	server := &http.Server{Addr: ":8098", Handler: http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("X-Content-Type-Options", "nosniff")
		w.Header().Set("X-Frame-Options", "DENY")
		w.Header().Set("Content-Security-Policy", "default-src 'none'; script-src 'self' 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'")
		mux.ServeHTTP(w, r)
	}), ReadHeaderTimeout: 5 * time.Second, ReadTimeout: 10 * time.Second, WriteTimeout: 10 * time.Second, IdleTimeout: 30 * time.Second, MaxHeaderBytes: 8192}
	sig, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	serveErr := make(chan error, 1)
	go func() { serveErr <- server.ListenAndServe() }()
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
	server.Close()
	cancel()
	if udp != nil {
		udp.Close()
	}
	producers.Wait()
	stopStream()
	return runErr
}
