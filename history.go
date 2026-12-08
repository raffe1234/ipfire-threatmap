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

type historyPeriod struct {
	name           string
	duration, step time.Duration
}

var historyPeriods = map[string]historyPeriod{
	"1h":  {"1h", time.Hour, 5 * time.Minute},
	"24h": {"24h", 24 * time.Hour, time.Hour},
	"7d":  {"7d", 7 * 24 * time.Hour, 6 * time.Hour},
	"30d": {"30d", 30 * 24 * time.Hour, 24 * time.Hour},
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
	Blocklists    *blocklistHistoryReport `json:"blocklists,omitempty"`
	IPS           *ipsHistoryReport       `json:"ips,omitempty"`
	Enabled       bool                    `json:"enabled"`
	Mode          string                  `json:"mode,omitempty"`
	Period        string                  `json:"period,omitempty"`
	RetentionDays int                     `json:"retention_days,omitempty"`
	MaxRows       int                     `json:"max_rows,omitempty"`
	Stored        int64                   `json:"stored"`
	Total         int64                   `json:"total"`
	Bytes         int64                   `json:"bytes"`
	Oldest        *time.Time              `json:"oldest,omitempty"`
	From          time.Time               `json:"from"`
	To            time.Time               `json:"to"`
	Buckets       []historyBucket         `json:"buckets"`
	Recent        []event                 `json:"recent"`
	Pending       int                     `json:"pending"`
	Dropped       uint64                  `json:"dropped_since_start"`
	WriteError    bool                    `json:"write_error"`
}

type history struct {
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

func (h *history) run() {
	defer close(h.done)
	tick := time.NewTicker(time.Second)
	defer tick.Stop()
	clean := time.NewTicker(time.Minute)
	defer clean.Stop()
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
			flush(false)
			flushIPS(false)
			flushBlocklists(false)
		case <-clean.C:
			flush(true)
			flushIPS(true)
			flushBlocklists(true)
		case <-h.stop:
			for {
				select {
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

func (h *history) handler() http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "no-store")
		p, ok := historyPeriods[r.URL.Query().Get("period")]
		if !ok {
			http.Error(w, "Invalid period", http.StatusBadRequest)
			return
		}
		w.Header().Set("Content-Type", "application/json")
		if h == nil {
			json.NewEncoder(w).Encode(historyReport{})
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
		}
		h.mu.Unlock()
		if err != nil {
			http.Error(w, "History temporarily unavailable", http.StatusServiceUnavailable)
			return
		}
		result.Enabled = true
		result.Mode = h.cfg.mode()
		result.Period = p.name
		result.RetentionDays = h.cfg.days
		result.MaxRows = h.cfg.maxRows
		result.Pending = int(h.pending.Load())
		result.Dropped = h.dropped.Load()
		result.WriteError = h.failed.Load()
		for _, suffix := range []string{"", "-wal", "-shm"} {
			if f, err := os.Stat(h.cfg.path() + suffix); err == nil {
				result.Bytes += f.Size()
			}
		}
		json.NewEncoder(w).Encode(result)
	})
}
