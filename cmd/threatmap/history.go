// SPDX-FileCopyrightText: 2026 raffe1234
// SPDX-License-Identifier: AGPL-3.0-or-later

package main

import (
	"context"
	"encoding/json"
	"fmt"
	"log"
	"net/http"
	"os"
	"path/filepath"
	"strconv"
	"sync"
	"sync/atomic"
	"time"
)

const historyQueue = 2048
const historyBatch = 256

type historyConfig struct {
	dir           string
	days, maxRows int
	demo          bool
	dnsPrivacy    dnsPrivacy
}

func readHistoryConfig(get func(string) string, demo bool) (historyConfig, bool, error) {
	c := historyConfig{dir: get("HISTORY_DIR"), days: 7, maxRows: 250000, demo: demo}
	enabled := false
	if v := get("HISTORY_ENABLED"); v != "" {
		var err error
		enabled, err = strconv.ParseBool(v)
		if err != nil {
			return c, false, fmt.Errorf("HISTORY_ENABLED must be true or false")
		}
	}
	if !enabled {
		return c, false, nil
	}
	if c.dir == "" {
		c.dir = "/history"
	}
	for _, opt := range []struct {
		key string
		dst *int
		max int
	}{{"RETENTION_DAYS", &c.days, 365}, {"HISTORY_MAX_ROWS", &c.maxRows, 1000000}} {
		if v := get(opt.key); v != "" {
			n, err := strconv.Atoi(v)
			if err != nil || n < 1 || n > opt.max {
				return c, false, fmt.Errorf("%s must be between 1 and %d", opt.key, opt.max)
			}
			*opt.dst = n
		}
	}
	return c, true, nil
}

func (c historyConfig) mode() string {
	if c.demo {
		return "demo"
	}
	return "live"
}
func (c historyConfig) path() string { return filepath.Join(c.dir, c.mode()+".sqlite3") }

type historyDB interface {
	writeDNS([]dnsDetail, time.Time) error
	reportDNS(time.Time, historyPeriod) ([]dnsDetail, error)
	loadActivity(from, limit int64) ([]activityMinute, error)
	saveActivity(activityMinute, int64) error
	write([]event, time.Time) error
	writeIPS([]ipsAlert, time.Time) error
	writeBlocklists([]blocklistDrop, time.Time) error
	reportBlocklists(time.Time, historyPeriod) (blocklistHistoryReport, error)
	reportIPS(time.Time, historyPeriod) (ipsHistoryReport, error)
	report(time.Time, historyPeriod) (historyReport, error)
	statistics(context.Context, time.Time, historyPeriod) (periodStatistics, error)
	close() error
}

// Inspect the whole SQLite file set before opening it. A missing database
// alongside recovery files must not be silently replaced with a fresh one.
func (c historyConfig) inspectFiles() (size int64, exists bool, err error) {
	base := c.path()
	for _, suffix := range []string{"", "-wal", "-shm", "-journal"} {
		info, statErr := os.Lstat(base + suffix)
		if os.IsNotExist(statErr) {
			continue
		}
		if statErr != nil {
			return 0, false, statErr
		}
		if !info.Mode().IsRegular() || info.Mode().Perm()&0077 != 0 {
			return 0, false, fmt.Errorf("history file %s must be a private regular file (mode 0600)", filepath.Base(base)+suffix)
		}
		if suffix == "" {
			exists = true
		} else if !exists {
			return 0, false, fmt.Errorf("history recovery files found without %s; check the history volume before restarting", filepath.Base(base))
		}
		size += info.Size()
	}
	return size, exists, nil
}

func (c historyConfig) storageBytes() *int64 {
	size, exists, err := c.inspectFiles()
	if err != nil || !exists {
		return nil
	}
	return &size
}

type historyPeriod struct {
	name           string
	duration, step time.Duration
	firewallID     int // 0 is aggregate
}

var historyPeriods = map[string]historyPeriod{
	"1h":  {"1h", time.Hour, 5 * time.Minute, 0},
	"24h": {"24h", 24 * time.Hour, time.Hour, 0},
	"7d":  {"7d", 7 * 24 * time.Hour, 6 * time.Hour, 0},
	"30d": {"30d", 30 * 24 * time.Hour, 24 * time.Hour, 0},
}

type historyBucket struct {
	Start time.Time `json:"start"`
	Count int64     `json:"count"`
}
type ipsHistoryReport struct {
	Total       int64           `json:"total"`
	Blocked     int64           `json:"blocked"`
	Buckets     []historyBucket `json:"buckets"`
	Recent      []ipsAlert      `json:"recent"`
	Pending     int64           `json:"pending"`
	Dropped     uint64          `json:"dropped_since_start"`
	WriteError  bool            `json:"write_error"`
	Unavailable bool            `json:"unavailable"`
}

type blocklistHistoryReport struct {
	Total       int64           `json:"total"`
	Buckets     []historyBucket `json:"buckets"`
	Recent      []blocklistDrop `json:"recent"`
	Pending     int64           `json:"pending"`
	Dropped     uint64          `json:"dropped_since_start"`
	WriteError  bool            `json:"write_error"`
	Unavailable bool            `json:"unavailable"`
}

type historyReport struct {
	FirewallID    int                     `json:"firewall_id,omitempty"`
	SharedStorage bool                    `json:"shared_storage,omitempty"`
	DNS           *dnsHistoryReport       `json:"dns,omitempty"`
	Blocklists    *blocklistHistoryReport `json:"blocklists,omitempty"`
	IPS           *ipsHistoryReport       `json:"ips,omitempty"`
	Enabled       bool                    `json:"enabled"`
	Mode          string                  `json:"mode,omitempty"`
	Period        string                  `json:"period,omitempty"`
	RetentionDays int                     `json:"retention_days,omitempty"`
	MaxRows       int                     `json:"max_rows,omitempty"`
	Stored        int64                   `json:"stored"`
	Total         int64                   `json:"total"`
	Bytes         *int64                  `json:"bytes,omitempty"`
	Oldest        *time.Time              `json:"oldest,omitempty"`
	From          time.Time               `json:"from"`
	To            time.Time               `json:"to"`
	Buckets       []historyBucket         `json:"buckets"`
	Recent        []event                 `json:"recent"`
	Pending       int                     `json:"pending"`
	Dropped       uint64                  `json:"dropped_since_start"`
	WriteError    bool                    `json:"write_error"`
}

type dnsHistoryReport struct {
	Recent      []dnsDetail `json:"recent"`
	Pending     int64       `json:"pending"`
	Dropped     uint64      `json:"dropped_since_start"`
	WriteError  bool        `json:"write_error"`
	Unavailable bool        `json:"unavailable"`
}

type history struct {
	dnsQueue         chan dnsDetail
	dnsPending       atomic.Int64
	dnsDropped       atomic.Uint64
	dnsFailed        atomic.Bool
	cfg              historyConfig
	db               historyDB
	queue            chan event
	blocklistQueue   chan blocklistDrop
	blocklistPending atomic.Int64
	blocklistDropped atomic.Uint64
	blocklistFailed  atomic.Bool
	ipsQueue         chan ipsAlert
	ipsPending       atomic.Int64
	ipsDropped       atomic.Uint64
	ipsFailed        atomic.Bool
	stop, done       chan struct{}
	gate             chan struct{}
	dropped          atomic.Uint64
	pending          atomic.Int64
	failed           atomic.Bool
	closed           bool       // under mu
	mu               sync.Mutex // serializes DB access, never used by ingestion
}

func startHistory(c historyConfig) (*history, error) {
	db, err := openHistoryDB(c)
	if err != nil {
		return nil, err
	}
	h := &history{cfg: c, db: db, queue: make(chan event, historyQueue), ipsQueue: make(chan ipsAlert, ipsQueueCapacity), blocklistQueue: make(chan blocklistDrop, blocklistQueueCapacity), stop: make(chan struct{}), done: make(chan struct{}), gate: make(chan struct{}, 1)}
	if c.dnsPrivacy.enabled() {
		h.dnsQueue = make(chan dnsDetail, dnsQueueCapacity)
	}
	if err := db.writeDNS(nil, time.Now().UTC()); err != nil {
		db.close()
		return nil, err
	}
	if err := db.write(nil, time.Now().UTC()); err != nil {
		db.close()
		return nil, err
	}
	if err := db.writeIPS(nil, time.Now().UTC()); err != nil {
		db.close()
		return nil, err
	}
	if err := db.writeBlocklists(nil, time.Now().UTC()); err != nil {
		db.close()
		return nil, err
	}
	go h.run()
	return h, nil
}

// Only immutable parsed events are enqueued, without waiting for disk or queries.
func (h *history) offer(e event) {
	if h == nil {
		return
	}
	h.pending.Add(1)
	select {
	case h.queue <- e:
	default:
		h.pending.Add(-1)
		h.dropped.Add(1)
	}
}

func (h *history) offerIPS(a ipsAlert) {
	if h == nil {
		return
	}
	h.ipsPending.Add(1)
	select {
	case h.ipsQueue <- a:
	default:
		h.ipsPending.Add(-1)
		h.ipsDropped.Add(1)
	}
}

func (h *history) offerBlocklist(a blocklistDrop) {
	if h == nil {
		return
	}
	h.blocklistPending.Add(1)
	select {
	case h.blocklistQueue <- a:
	default:
		h.blocklistPending.Add(-1)
		h.blocklistDropped.Add(1)
	}
}

func (h *history) offerDNS(e dnsDetail) {
	if h == nil || h.dnsQueue == nil {
		return
	}
	if !h.cfg.dnsPrivacy.Domain {
		e.Domain = ""
	}
	if !h.cfg.dnsPrivacy.Client {
		e.Client = ""
	}
	h.dnsPending.Add(1)
	select {
	case h.dnsQueue <- e:
	default:
		h.dnsPending.Add(-1)
		h.dnsDropped.Add(1)
	}
}

func (h *history) run() {
	defer close(h.done)
	tick := time.NewTicker(time.Second)
	defer tick.Stop()
	clean := time.NewTicker(time.Minute)
	defer clean.Stop()
	var dnsBatch []dnsDetail
	if h.dnsQueue != nil {
		dnsBatch = make([]dnsDetail, 0, dnsQueueCapacity)
	}
	flushDNS := func(prune bool) {
		if len(dnsBatch) == 0 && !prune {
			return
		}
		h.mu.Lock()
		err := h.db.writeDNS(dnsBatch, time.Now().UTC())
		h.mu.Unlock()
		wasFailed := h.dnsFailed.Swap(err != nil)
		if err != nil {
			h.dnsDropped.Add(uint64(len(dnsBatch)))
			if !wasFailed {
				log.Print("DNS detail history write failed")
			}
		} else if wasFailed {
			log.Print("DNS detail history writes recovered")
		}
		h.dnsPending.Add(-int64(len(dnsBatch)))
		clear(dnsBatch)
		dnsBatch = dnsBatch[:0]
	}
	batch := make([]event, 0, historyBatch)
	ipsBatch := make([]ipsAlert, 0, ipsQueueCapacity)
	flushIPS := func(prune bool) {
		if len(ipsBatch) == 0 && !prune {
			return
		}
		h.mu.Lock()
		err := h.db.writeIPS(ipsBatch, time.Now().UTC())
		h.mu.Unlock()
		wasFailed := h.ipsFailed.Swap(err != nil)
		if err != nil {
			h.ipsDropped.Add(uint64(len(ipsBatch)))
			if !wasFailed {
				log.Printf("IPS history write failed: %v", err)
			}
		} else if wasFailed {
			log.Print("IPS history writes recovered")
		}
		h.ipsPending.Add(-int64(len(ipsBatch)))
		clear(ipsBatch)
		ipsBatch = ipsBatch[:0]
	}
	blocklistBatch := make([]blocklistDrop, 0, blocklistQueueCapacity)
	flushBlocklists := func(prune bool) {
		if len(blocklistBatch) == 0 && !prune {
			return
		}
		h.mu.Lock()
		err := h.db.writeBlocklists(blocklistBatch, time.Now().UTC())
		h.mu.Unlock()
		wasFailed := h.blocklistFailed.Swap(err != nil)
		if err != nil {
			h.blocklistDropped.Add(uint64(len(blocklistBatch)))
			if !wasFailed {
				log.Printf("Blocklist history write failed: %v", err)
			}
		} else if wasFailed {
			log.Print("Blocklist history writes recovered")
		}
		h.blocklistPending.Add(-int64(len(blocklistBatch)))
		clear(blocklistBatch)
		blocklistBatch = blocklistBatch[:0]
	}
	flush := func(prune bool) {
		if len(batch) == 0 && !prune {
			return
		}
		h.mu.Lock()
		err := h.db.write(batch, time.Now().UTC())
		h.mu.Unlock()
		wasFailed := h.failed.Swap(err != nil)
		if err != nil {
			h.dropped.Add(uint64(len(batch)))
			if !wasFailed {
				log.Printf("History write failed: %v", err)
			}
		} else if wasFailed {
			log.Print("History writes recovered")
		}
		h.pending.Add(-int64(len(batch)))
		batch = batch[:0]
	}
	for {
		select {
		case d := <-h.dnsQueue:
			dnsBatch = append(dnsBatch, d)
			if len(dnsBatch) == dnsQueueCapacity {
				flushDNS(false)
			}
		case e := <-h.queue:
			batch = append(batch, e)
			if len(batch) == historyBatch {
				flush(false)
			}
		case a := <-h.ipsQueue:
			ipsBatch = append(ipsBatch, a)
			if len(ipsBatch) == ipsQueueCapacity {
				flushIPS(false)
			}
		case a := <-h.blocklistQueue:
			blocklistBatch = append(blocklistBatch, a)
			if len(blocklistBatch) == blocklistQueueCapacity {
				flushBlocklists(false)
			}
		case <-tick.C:
			flushDNS(false)
			flush(false)
			flushIPS(false)
			flushBlocklists(false)
		case <-clean.C:
			flushDNS(true)
			flush(true)
			flushIPS(true)
			flushBlocklists(true)
		case <-h.stop:
			for {
				select {
				case d := <-h.dnsQueue:
					dnsBatch = append(dnsBatch, d)
					if len(dnsBatch) == dnsQueueCapacity {
						flushDNS(false)
					}
				case e := <-h.queue:
					batch = append(batch, e)
					if len(batch) == historyBatch {
						flush(false)
					}
				case a := <-h.ipsQueue:
					ipsBatch = append(ipsBatch, a)
					if len(ipsBatch) == ipsQueueCapacity {
						flushIPS(false)
					}
				case a := <-h.blocklistQueue:
					blocklistBatch = append(blocklistBatch, a)
					if len(blocklistBatch) == blocklistQueueCapacity {
						flushBlocklists(false)
					}
				default:
					flushDNS(true)
					flushBlocklists(true)
					flush(true)
					flushIPS(true)
					return
				}
			}
		}
	}
}

// Call only after all producers have stopped. HTTP queries must also be stopped.
func (h *history) close() {
	if h == nil {
		return
	}
	close(h.stop)
	<-h.done
	h.mu.Lock()
	defer h.mu.Unlock()
	h.closed = true
	if err := h.db.close(); err != nil {
		log.Printf("History close: %v", err)
	}
}

func (h *history) handler() http.Handler { return h.handlerFor(0) }

func (h *history) handlerFor(id int) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "no-store")
		p, ok := requestPeriod(r)
		if !ok {
			http.Error(w, "Invalid period", http.StatusBadRequest)
			return
		}
		p.firewallID = id
		w.Header().Set("Content-Type", "application/json")
		if h == nil {
			json.NewEncoder(w).Encode(historyReport{FirewallID: id, SharedStorage: id != 0})
			return
		}
		select {
		case h.gate <- struct{}{}:
			defer func() { <-h.gate }()
		default:
			http.Error(w, "History busy", http.StatusServiceUnavailable)
			return
		}
		h.mu.Lock()
		if h.closed {
			h.mu.Unlock()
			http.Error(w, "History unavailable", http.StatusServiceUnavailable)
			return
		}
		now := time.Now().UTC()
		result, err := h.db.report(now, p)
		if err == nil {
			ips, ipsErr := h.db.reportIPS(now, p)
			ips.Unavailable = ipsErr != nil
			ips.Pending = h.ipsPending.Load()
			ips.Dropped = h.ipsDropped.Load()
			ips.WriteError = h.ipsFailed.Load()
			result.IPS = &ips
			blocklists, blocklistErr := h.db.reportBlocklists(now, p)
			blocklists.Unavailable = blocklistErr != nil
			blocklists.Pending = h.blocklistPending.Load()
			blocklists.Dropped = h.blocklistDropped.Load()
			blocklists.WriteError = h.blocklistFailed.Load()
			result.Blocklists = &blocklists
			if h.cfg.dnsPrivacy.enabled() {
				recent, dnsErr := h.db.reportDNS(now, p)
				result.DNS = &dnsHistoryReport{Recent: recent, Pending: h.dnsPending.Load(), Dropped: h.dnsDropped.Load(), WriteError: h.dnsFailed.Load(), Unavailable: dnsErr != nil}
			}
		}
		h.mu.Unlock()
		if err != nil {
			http.Error(w, "History temporarily unavailable", http.StatusServiceUnavailable)
			return
		}
		result.FirewallID = id
		result.SharedStorage = id != 0
		result.Enabled = true
		result.Mode = h.cfg.mode()
		result.Period = p.name
		result.RetentionDays = h.cfg.days
		result.MaxRows = h.cfg.maxRows
		result.Pending = int(h.pending.Load())
		result.Dropped = h.dropped.Load()
		result.WriteError = h.failed.Load()
		result.Bytes = h.cfg.storageBytes()
		json.NewEncoder(w).Encode(result)
	})
}
