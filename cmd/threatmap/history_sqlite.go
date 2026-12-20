// SPDX-FileCopyrightText: 2026 raffe1234
// SPDX-License-Identifier: AGPL-3.0-or-later

//go:build cgo

package main

/*
#cgo LDFLAGS: -lsqlite3
#include <sqlite3.h>
#include <stdlib.h>
static int bind_text(sqlite3_stmt *s, int i, const char *v) {
 return sqlite3_bind_text(s, i, v, -1, SQLITE_TRANSIENT);
}
static int harden_history_db(sqlite3 *db) {
 int rc = sqlite3_db_config(db, SQLITE_DBCONFIG_DEFENSIVE, 1, NULL);
 if (rc != SQLITE_OK) return rc;
 rc = sqlite3_db_config(db, SQLITE_DBCONFIG_TRUSTED_SCHEMA, 0, NULL);
 if (rc != SQLITE_OK) return rc;
 sqlite3_limit(db, SQLITE_LIMIT_ATTACHED, 0);
 return SQLITE_OK;
}
*/
import "C"

import (
	"context"
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"time"
	"unsafe"
)

type sqliteHistory struct {
	db  *C.sqlite3
	cfg historyConfig
}

func (d *sqliteHistory) err() error {
	return fmt.Errorf("SQLite: %s (code %d)", C.GoString(C.sqlite3_errmsg(d.db)), C.sqlite3_extended_errcode(d.db))
}
func (d *sqliteHistory) exec(sql string) error {
	s := C.CString(sql)
	defer C.free(unsafe.Pointer(s))
	if C.sqlite3_exec(d.db, s, nil, nil, nil) != C.SQLITE_OK {
		return d.err()
	}
	return nil
}
func (d *sqliteHistory) prepare(sql string, args ...any) (*C.sqlite3_stmt, error) {
	q := C.CString(sql)
	defer C.free(unsafe.Pointer(q))
	var s *C.sqlite3_stmt
	if C.sqlite3_prepare_v2(d.db, q, -1, &s, nil) != C.SQLITE_OK {
		return nil, d.err()
	}
	for i, a := range args {
		var rc C.int
		switch v := a.(type) {
		case int64:
			rc = C.sqlite3_bind_int64(s, C.int(i+1), C.sqlite3_int64(v))
		case string:
			t := C.CString(v)
			rc = C.bind_text(s, C.int(i+1), t)
			C.free(unsafe.Pointer(t))
		default:
			C.sqlite3_finalize(s)
			return nil, fmt.Errorf("invalid SQLite parameter")
		}
		if rc != C.SQLITE_OK {
			C.sqlite3_finalize(s)
			return nil, d.err()
		}
	}
	return s, nil
}
func (d *sqliteHistory) query(sql string, row func(*C.sqlite3_stmt) error, args ...any) error {
	s, err := d.prepare(sql, args...)
	if err != nil {
		return err
	}
	defer C.sqlite3_finalize(s)
	for {
		switch C.sqlite3_step(s) {
		case C.SQLITE_DONE:
			return nil
		case C.SQLITE_ROW:
			if row != nil {
				if err := row(s); err != nil {
					return err
				}
			}
		default:
			return d.err()
		}
	}
}
func colInt(s *C.sqlite3_stmt, i int) int64 { return int64(C.sqlite3_column_int64(s, C.int(i))) }
func colText(s *C.sqlite3_stmt, i int) string {
	return C.GoString((*C.char)(unsafe.Pointer(C.sqlite3_column_text(s, C.int(i)))))
}
func (d *sqliteHistory) close() error {
	if C.sqlite3_close(d.db) != C.SQLITE_OK {
		return d.err()
	}
	return nil
}

func openHistoryDB(c historyConfig) (historyDB, error) {
	// Check parent components before creating a new file, since SQLite's
	// NOFOLLOW check runs only after the private file has been created.
	dir, err := filepath.Abs(c.dir)
	if err != nil {
		return nil, err
	}
	resolved, err := filepath.EvalSymlinks(dir)
	if err != nil {
		return nil, err
	}
	if dir != resolved {
		return nil, fmt.Errorf("use a history directory without symbolic links")
	}
	_, exists, err := c.inspectFiles()
	if err != nil {
		return nil, err
	}
	if !exists {
		// Create only a new file. Leave existing SQLite files to SQLite itself.
		f, err := os.OpenFile(c.path(), os.O_CREATE|os.O_EXCL|os.O_RDWR, 0600)
		if err != nil {
			return nil, err
		}
		if err := f.Close(); err != nil {
			return nil, err
		}
	}
	path := C.CString(c.path())
	defer C.free(unsafe.Pointer(path))
	d := &sqliteHistory{cfg: c}
	if C.sqlite3_open_v2(path, &d.db, C.SQLITE_OPEN_READWRITE|C.SQLITE_OPEN_FULLMUTEX|C.SQLITE_OPEN_NOFOLLOW, nil) != C.SQLITE_OK {
		err := d.err()
		C.sqlite3_close(d.db)
		return nil, err
	}
	fail := func(err error) (historyDB, error) { d.close(); return nil, err }
	// Apply connection-local safety settings before reading any existing schema
	// or running a migration. History never needs attached databases.
	if rc := C.harden_history_db(d.db); rc != C.SQLITE_OK {
		return fail(fmt.Errorf("SQLite: could not harden history connection (code %d)", rc))
	}
	C.sqlite3_busy_timeout(d.db, 250)
	var version int64
	if err := d.query("PRAGMA user_version", func(s *C.sqlite3_stmt) error { version = colInt(s, 0); return nil }); err != nil {
		return fail(err)
	}
	if version == 0 {
		var objects int64
		if err := d.query("SELECT count(*) FROM sqlite_master", func(s *C.sqlite3_stmt) error { objects = colInt(s, 0); return nil }); err != nil {
			return fail(err)
		}
		if objects != 0 {
			return fail(fmt.Errorf("unrecognized history database"))
		}
		if err := d.exec("PRAGMA page_size=4096; BEGIN IMMEDIATE; CREATE TABLE metadata(mode TEXT NOT NULL); CREATE TABLE events(id INTEGER PRIMARY KEY, ts INTEGER NOT NULL, payload TEXT NOT NULL); CREATE INDEX events_ts ON events(ts); PRAGMA user_version=1;"); err != nil {
			return fail(err)
		}
		if err := d.query("INSERT INTO metadata(mode) VALUES(?)", nil, c.mode()); err != nil {
			return fail(err)
		}
		if err := d.exec("COMMIT"); err != nil {
			return fail(err)
		}
	} else if version != 1 && version != 2 && version != 3 && version != 4 && version != 5 && version != 6 && version != 7 && version != 8 {
		return fail(fmt.Errorf("unsupported history schema version %d", version))
	}
	var mode string
	var rows int
	if err := d.query("SELECT mode FROM metadata", func(s *C.sqlite3_stmt) error { mode = colText(s, 0); rows++; return nil }); err != nil {
		return fail(err)
	}
	if rows != 1 || mode != c.mode() {
		return fail(fmt.Errorf("history database mode mismatch"))
	}
	var pageSize int64
	if err := d.query("PRAGMA page_size", func(s *C.sqlite3_stmt) error { pageSize = colInt(s, 0); return nil }); err != nil {
		return fail(err)
	}
	if pageSize != 4096 {
		return fail(fmt.Errorf("unsupported history page size"))
	}
	var journal string
	if err := d.query("PRAGMA journal_mode=WAL", func(s *C.sqlite3_stmt) error { journal = colText(s, 0); return nil }); err != nil {
		return fail(err)
	}
	if journal != "wal" {
		return fail(fmt.Errorf("history requires WAL support on a local filesystem"))
	}
	// 256 MiB main database ceiling; WAL has a separate transient footprint.
	var maxPages int64
	if err := d.query("PRAGMA max_page_count=65536", func(s *C.sqlite3_stmt) error { maxPages = colInt(s, 0); return nil }); err != nil {
		return fail(err)
	}
	if maxPages > 65536 {
		return fail(fmt.Errorf("history database exceeds 256 MiB ceiling"))
	}
	if err := d.exec("PRAGMA synchronous=FULL; PRAGMA wal_autocheckpoint=256; PRAGMA journal_size_limit=4194304; PRAGMA secure_delete=ON;"); err != nil {
		return fail(err)
	}
	if version < 2 {
		if err := d.exec("BEGIN IMMEDIATE; CREATE TABLE activity_minutes(minute INTEGER PRIMARY KEY, received INTEGER NOT NULL CHECK(received>=0), matched INTEGER NOT NULL CHECK(matched>=0 AND matched<=received)); PRAGMA user_version=2; COMMIT;"); err != nil {
			return fail(err)
		}
	}
	if version < 3 {
		if err := d.exec("BEGIN IMMEDIATE; CREATE TABLE ips_alerts(id INTEGER PRIMARY KEY, ts INTEGER NOT NULL, blocked INTEGER NOT NULL CHECK(blocked IN (0,1)), payload TEXT NOT NULL); CREATE INDEX ips_alerts_ts ON ips_alerts(ts,id); PRAGMA user_version=3; COMMIT;"); err != nil {
			return fail(err)
		}
	}
	if version < 4 {
		if err := d.exec("BEGIN IMMEDIATE; CREATE TABLE blocklist_drops(id INTEGER PRIMARY KEY, ts INTEGER NOT NULL, payload TEXT NOT NULL); CREATE INDEX blocklist_drops_ts ON blocklist_drops(ts,id); PRAGMA user_version=4; COMMIT;"); err != nil {
			return fail(err)
		}
	}
	if version < 5 {
		if err := d.exec("BEGIN IMMEDIATE; CREATE TABLE dns_minutes(minute INTEGER PRIMARY KEY, hits INTEGER NOT NULL CHECK(hits>=0)); CREATE TABLE dns_details(id INTEGER PRIMARY KEY, ts INTEGER NOT NULL, domain TEXT NOT NULL, client TEXT NOT NULL); CREATE INDEX dns_details_ts ON dns_details(ts,id); PRAGMA user_version=5; COMMIT;"); err != nil {
			return fail(err)
		}
	}
	if version < 6 {
		if err := d.exec("BEGIN IMMEDIATE; CREATE TABLE protection_minutes(minute INTEGER PRIMARY KEY, ips INTEGER NOT NULL CHECK(ips>=0), blocklists INTEGER NOT NULL CHECK(blocklists>=0)); PRAGMA user_version=6; COMMIT;"); err != nil {
			return fail(err)
		}
	}
	if version < 7 {
		if err := d.exec("BEGIN IMMEDIATE; ALTER TABLE dns_details ADD COLUMN firewall_id INTEGER NOT NULL DEFAULT 0 CHECK(firewall_id BETWEEN 0 AND 10); PRAGMA user_version=7; COMMIT;"); err != nil {
			return fail(err)
		}
	}
	if version < 8 {
		// Creating indexes and backfilling a populated v7 history may spill
		// SQLite's temporary sorter/journal to /tmp. The runtime root filesystem
		// is deliberately read-only. Keep temporary migration data in memory
		// instead; the actual database transaction still uses durable WAL.
		if err := d.exec("PRAGMA temp_store=MEMORY"); err != nil {
			return fail(fmt.Errorf("prepare history v8 migration: %w", err))
		}
		if err := d.migrateFirewallHistory(); err != nil {
			return fail(fmt.Errorf("history v8 migration: %w", err))
		}
		// Restore the ordinary SQLite default after migration. No extra
		// temporary storage or memory setting is needed during normal use.
		if err := d.exec("PRAGMA temp_store=DEFAULT"); err != nil {
			return fail(fmt.Errorf("restore history temporary storage: %w", err))
		}
	}
	return d, nil
}

// Preserve v7 identities without assigning unknown older rows to a slot.
// All names below are fixed code constants, not environment or request values.
func (d *sqliteHistory) migrateFirewallHistory() error {
	if err := d.exec("BEGIN IMMEDIATE"); err != nil {
		return err
	}
	defer d.exec("ROLLBACK")
	for _, table := range []string{"events", "ips_alerts", "blocklist_drops"} {
		if err := d.exec("ALTER TABLE " + table + " ADD COLUMN firewall_id INTEGER NOT NULL DEFAULT 0 CHECK(firewall_id BETWEEN 0 AND 10)"); err != nil {
			return fmt.Errorf("add slot column to %s: %w", table, err)
		}
		if !d.cfg.demo {
			// CASE guards JSON functions against a damaged historical payload. Only
			// valid integer slot IDs are copied; the original JSON stays unchanged.
			value := "json_extract(payload,'$.firewall_id')"
			valid := "CASE WHEN json_valid(payload) THEN CASE WHEN json_type(payload,'$.firewall_id')='integer' AND " + value + " BETWEEN 1 AND 10 THEN 1 ELSE 0 END ELSE 0 END"
			if err := d.exec("UPDATE " + table + " SET firewall_id=" + value + " WHERE " + valid); err != nil {
				return fmt.Errorf("backfill slot column in %s: %w", table, err)
			}
		}
	}
	for _, table := range []string{"events", "ips_alerts", "blocklist_drops", "dns_details"} {
		if err := d.exec("CREATE INDEX " + table + "_firewall_ts ON " + table + "(firewall_id,ts,id) WHERE firewall_id>0"); err != nil {
			return fmt.Errorf("index firewall history in %s: %w", table, err)
		}
	}
	if err := d.exec("CREATE TABLE firewall_activity_minutes(minute INTEGER NOT NULL, firewall_id INTEGER NOT NULL CHECK(firewall_id BETWEEN 1 AND 10), received INTEGER NOT NULL CHECK(received>=0), matched INTEGER NOT NULL CHECK(matched>=0 AND matched<=received), dns INTEGER NOT NULL CHECK(dns>=0), ips INTEGER NOT NULL CHECK(ips>=0), blocklists INTEGER NOT NULL CHECK(blocklists>=0), PRIMARY KEY(minute,firewall_id)) WITHOUT ROWID; PRAGMA user_version=8;"); err != nil {
		return err
	}
	return d.exec("COMMIT")
}

// Each selected range uses the composite partial index. The ID is bound
// independently of timestamps; no request text is interpolated into SQL.
func (d *sqliteHistory) scopedQuery(id int, sql string, row func(*C.sqlite3_stmt) error, args ...any) error {
	if id < 0 || id > maxFirewalls || (d.cfg.demo && id != 0) || !strings.Contains(sql, "/*scope*/") {
		return fmt.Errorf("invalid history scope")
	}
	filter := ""
	if id != 0 {
		filter = "firewall_id=? AND firewall_id>0 AND "
		args = append([]any{int64(id)}, args...)
	}
	return d.query(strings.Replace(sql, "/*scope*/", filter, 1), row, args...)
}

func (d *sqliteHistory) write(batch []event, now time.Time) error {
	if err := d.exec("BEGIN IMMEDIATE"); err != nil {
		return err
	}
	defer d.exec("ROLLBACK")
	cutoff := now.Add(-time.Duration(d.cfg.days) * 24 * time.Hour).Unix()
	if err := d.query("DELETE FROM events WHERE ts < ?", nil, cutoff); err != nil {
		return err
	}
	// Prune before inserting, leaving space for the batch. Rowid gaps may prune
	// conservatively; the configured limit is a ceiling, not a promise of coverage.
	keep := max(0, d.cfg.maxRows-len(batch))
	if err := d.query("DELETE FROM events WHERE id <= (SELECT coalesce(max(id),0) FROM events)-?", nil, int64(keep)); err != nil {
		return err
	}
	if len(batch) > d.cfg.maxRows {
		batch = batch[len(batch)-d.cfg.maxRows:]
	}
	if len(batch) > 0 {
		s, err := d.prepare("INSERT INTO events(ts,payload,firewall_id) VALUES(?,?,?)")
		if err != nil {
			return err
		}
		defer C.sqlite3_finalize(s)
		for _, e := range batch {
			if e.Time.Unix() < cutoff {
				continue
			}
			b, err := json.Marshal(e)
			if err != nil {
				return err
			}
			if len(b) > 8192 {
				return fmt.Errorf("history event exceeds 8192 bytes")
			}
			t := C.CString(string(b))
			rc := C.bind_text(s, 2, t)
			C.free(unsafe.Pointer(t))
			if rc != C.SQLITE_OK || C.sqlite3_bind_int64(s, 1, C.sqlite3_int64(e.Time.Unix())) != C.SQLITE_OK || C.sqlite3_bind_int64(s, 3, C.sqlite3_int64(e.FirewallID)) != C.SQLITE_OK || C.sqlite3_step(s) != C.SQLITE_DONE {
				return d.err()
			}
			if C.sqlite3_reset(s) != C.SQLITE_OK {
				return d.err()
			}
		}
	}
	if err := d.query("DELETE FROM activity_minutes WHERE minute < ?", nil, now.Unix()/60-int64(min(activityMinutes, d.cfg.days*1440))); err != nil {
		return err
	}
	if err := d.query("DELETE FROM protection_minutes WHERE minute < ?", nil, now.Unix()/60-int64(min(activityMinutes, d.cfg.days*1440))); err != nil {
		return err
	}
	if err := d.query("DELETE FROM firewall_activity_minutes WHERE minute < ?", nil, now.Unix()/60-int64(min(activityMinutes, d.cfg.days*1440))); err != nil {
		return err
	}
	if err := d.query("DELETE FROM dns_minutes WHERE minute < ?", nil, now.Unix()/60-int64(min(activityMinutes, d.cfg.days*1440))); err != nil {
		return err
	}
	return d.exec("COMMIT")
}

func (d *sqliteHistory) report(now time.Time, p historyPeriod) (historyReport, error) {
	end := now.UTC().Truncate(time.Second).Add(time.Second)
	r := historyReport{From: end.Add(-p.duration), To: end, Recent: []event{}, Buckets: []historyBucket{}}
	from, to, step := r.From.Unix(), r.To.Unix(), int64(p.step/time.Second)
	for t := from; t < to; t += step {
		r.Buckets = append(r.Buckets, historyBucket{Start: time.Unix(t, 0).UTC()})
	}
	if err := d.scopedQuery(p.firewallID, "SELECT count(*),min(ts) FROM events WHERE /*scope*/ 1=1", func(s *C.sqlite3_stmt) error {
		r.Stored = colInt(s, 0)
		if r.Stored > 0 {
			t := time.Unix(colInt(s, 1), 0).UTC()
			r.Oldest = &t
		}
		return nil
	}); err != nil {
		return r, err
	}
	// Index-only range counts avoid SQLite temporary sorting files on the read-only container filesystem.
	for i := range r.Buckets {
		start := r.Buckets[i].Start.Unix()
		if err := d.scopedQuery(p.firewallID, "SELECT count(*) FROM events WHERE /*scope*/ ts>=? AND ts<?", func(s *C.sqlite3_stmt) error {
			r.Buckets[i].Count = colInt(s, 0)
			r.Total += r.Buckets[i].Count
			return nil
		}, start, min(to, start+step)); err != nil {
			return r, err
		}
	}

	if err := d.scopedQuery(p.firewallID, "SELECT payload FROM events WHERE /*scope*/ ts>=? AND ts<? ORDER BY ts DESC,id DESC LIMIT 20", func(s *C.sqlite3_stmt) error {
		var e event
		if err := json.Unmarshal([]byte(colText(s, 0)), &e); err != nil {
			return err
		}
		r.Recent = append(r.Recent, e)
		return nil
	}, from, to); err != nil {
		return r, err
	}
	return r, nil
}

// Aggregate rows share the existing SQLite page ceiling and retention policy.
func (d *sqliteHistory) loadActivity(from, limit int64) ([]activityMinute, error) {
	rows := make([]activityMinute, 0)
	err := d.query("SELECT a.minute,a.received,a.matched,coalesce(d.hits,-1),coalesce(p.ips,-1),coalesce(p.blocklists,-1) FROM activity_minutes a LEFT JOIN dns_minutes d ON d.minute=a.minute LEFT JOIN protection_minutes p ON p.minute=a.minute WHERE a.minute>=? ORDER BY a.minute DESC LIMIT ?", func(s *C.sqlite3_stmt) error {
		rows = append(rows, activityMinute{Minute: colInt(s, 0), Received: uint64(colInt(s, 1)), Matched: uint64(colInt(s, 2)), Valid: true, DNSObserved: colInt(s, 3) >= 0, DNS: uint64(max(0, colInt(s, 3))), ProtectionObserved: colInt(s, 4) >= 0, IPS: uint64(max(0, colInt(s, 4))), Blocklists: uint64(max(0, colInt(s, 5)))})
		return nil
	}, from, limit)
	if err != nil || len(rows) == 0 || d.cfg.demo {
		return rows, err
	}
	byMinute := make(map[int64]int, len(rows))
	for i, b := range rows {
		byMinute[b.Minute] = i
	}
	err = d.query("SELECT minute,firewall_id,received,matched,dns,ips,blocklists FROM firewall_activity_minutes WHERE minute>=? ORDER BY minute DESC,firewall_id LIMIT ?", func(s *C.sqlite3_stmt) error {
		if i, ok := byMinute[colInt(s, 0)]; ok {
			rows[i].Firewalls = append(rows[i].Firewalls, firewallMinute{ID: int(colInt(s, 1)), Received: uint64(colInt(s, 2)), Matched: uint64(colInt(s, 3)), DNS: uint64(colInt(s, 4)), IPS: uint64(colInt(s, 5)), Blocklists: uint64(colInt(s, 6))})
		}
		return nil
	}, from, limit*maxFirewalls)
	return rows, err
}
func (d *sqliteHistory) saveActivity(b activityMinute, limit int64) error {
	if err := d.exec("BEGIN IMMEDIATE"); err != nil {
		return err
	}
	defer d.exec("ROLLBACK")
	if err := d.query("DELETE FROM activity_minutes WHERE minute < ?", nil, b.Minute+1-limit); err != nil {
		return err
	}
	if err := d.query("INSERT INTO activity_minutes(minute,received,matched) VALUES(?,?,?)", nil, b.Minute, int64(b.Received), int64(b.Matched)); err != nil {
		return err
	}
	if err := d.query("DELETE FROM dns_minutes WHERE minute < ?", nil, b.Minute+1-limit); err != nil {
		return err
	}
	if err := d.query("DELETE FROM protection_minutes WHERE minute < ?", nil, b.Minute+1-limit); err != nil {
		return err
	}
	if b.ProtectionObserved {
		if err := d.query("INSERT INTO protection_minutes(minute,ips,blocklists) VALUES(?,?,?)", nil, b.Minute, int64(b.IPS), int64(b.Blocklists)); err != nil {
			return err
		}
	}
	if b.DNSObserved {
		if err := d.query("INSERT INTO dns_minutes(minute,hits) VALUES(?,?)", nil, b.Minute, int64(b.DNS)); err != nil {
			return err
		}
	}
	if err := d.query("DELETE FROM firewall_activity_minutes WHERE minute < ?", nil, b.Minute+1-limit); err != nil {
		return err
	}
	if d.cfg.demo && len(b.Firewalls) != 0 {
		return fmt.Errorf("firewall activity in Demo history")
	}
	for _, f := range b.Firewalls {
		if err := d.query("INSERT INTO firewall_activity_minutes(minute,firewall_id,received,matched,dns,ips,blocklists) VALUES(?,?,?,?,?,?,?)", nil, b.Minute, int64(f.ID), int64(f.Received), int64(f.Matched), int64(f.DNS), int64(f.IPS), int64(f.Blocklists)); err != nil {
			return err
		}
	}
	return d.exec("COMMIT")
}

// The timestamp index supports the count and newest-first bounded range scan.
// This read does not alter the schema or the stored packet records.
func (d *sqliteHistory) statistics(ctx context.Context, now time.Time, p historyPeriod) (periodStatistics, error) {
	end := now.UTC().Truncate(time.Second).Add(time.Second)
	r := periodStatistics{From: end.Add(-p.duration), To: end, Limit: periodStatsLimit}
	if err := ctx.Err(); err != nil {
		return r, err
	}
	from, to := r.From.Unix(), r.To.Unix()
	if err := d.scopedQuery(p.firewallID, "SELECT count(*) FROM events WHERE /*scope*/ ts>=? AND ts<?", func(s *C.sqlite3_stmt) error { r.Total = colInt(s, 0); return ctx.Err() }, from, to); err != nil {
		return r, err
	}
	var a periodAccumulator
	err := d.scopedQuery(p.firewallID, "SELECT ts,payload FROM events WHERE /*scope*/ ts>=? AND ts<? ORDER BY ts DESC,id DESC LIMIT ?", func(s *C.sqlite3_stmt) error {
		if err := ctx.Err(); err != nil {
			return err
		}
		var e event
		if err := json.Unmarshal([]byte(colText(s, 1)), &e); err != nil {
			return err
		}
		a.add(e)
		r.Analyzed++
		t := time.Unix(colInt(s, 0), 0).UTC()
		r.OldestAnalyzed = &t
		return nil
	}, from, to, int64(periodStatsLimit))
	if err != nil {
		return r, err
	}
	a.finish(&r)
	if err := ctx.Err(); err != nil {
		return r, err
	}
	ips, err := d.statisticsIPS(ctx, from, to, p.firewallID)
	ips.Unavailable = err != nil
	r.IPS = &ips
	blocklists, err := d.statisticsBlocklists(ctx, from, to, p.firewallID)
	blocklists.Unavailable = err != nil
	r.Blocklists = &blocklists
	return r, nil
}

// IPS has its own row ceiling and queue, but shares the existing file ceiling.
func (d *sqliteHistory) writeIPS(batch []ipsAlert, now time.Time) error {
	if err := d.exec("BEGIN IMMEDIATE"); err != nil {
		return err
	}
	defer d.exec("ROLLBACK")
	cutoff := now.Add(-time.Duration(d.cfg.days) * 24 * time.Hour).Unix()
	if err := d.query("DELETE FROM ips_alerts WHERE ts < ?", nil, cutoff); err != nil {
		return err
	}
	limit := min(ipsHistoryRows, d.cfg.maxRows)
	if len(batch) > limit {
		batch = batch[len(batch)-limit:]
	}
	if err := d.query("DELETE FROM ips_alerts WHERE id <= (SELECT coalesce(max(id),0) FROM ips_alerts)-?", nil, int64(limit-len(batch))); err != nil {
		return err
	}
	for _, a := range batch {
		if a.Time.Unix() < cutoff {
			continue
		}
		b, err := json.Marshal(a)
		if err != nil {
			return err
		}
		if len(b) > 8192 {
			return fmt.Errorf("IPS history record too large")
		}
		blocked := int64(0)
		if a.Action == "blocked" {
			blocked = 1
		}
		if err := d.query("INSERT INTO ips_alerts(ts,blocked,payload,firewall_id) VALUES(?,?,?,?)", nil, a.Time.Unix(), blocked, string(b), int64(a.FirewallID)); err != nil {
			return err
		}
	}
	return d.exec("COMMIT")
}
func (d *sqliteHistory) reportIPS(now time.Time, p historyPeriod) (ipsHistoryReport, error) {
	r := ipsHistoryReport{Buckets: []historyBucket{}, Recent: []ipsAlert{}}
	end := now.UTC().Truncate(time.Second).Add(time.Second)
	from, to := end.Add(-p.duration).Unix(), end.Unix()
	step := int64(p.step / time.Second)
	for start := from; start < to; start += step {
		b := historyBucket{Start: time.Unix(start, 0).UTC()}
		err := d.scopedQuery(p.firewallID, "SELECT count(*),coalesce(sum(blocked),0) FROM ips_alerts WHERE /*scope*/ ts>=? AND ts<?", func(s *C.sqlite3_stmt) error { b.Count = colInt(s, 0); r.Blocked += colInt(s, 1); return nil }, start, min(to, start+step))
		if err != nil {
			return r, err
		}
		r.Total += b.Count
		r.Buckets = append(r.Buckets, b)
	}
	err := d.scopedQuery(p.firewallID, "SELECT payload FROM ips_alerts WHERE /*scope*/ ts>=? AND ts<? ORDER BY ts DESC,id DESC LIMIT 20", func(s *C.sqlite3_stmt) error {
		var a ipsAlert
		if err := json.Unmarshal([]byte(colText(s, 0)), &a); err != nil {
			return err
		}
		r.Recent = append(r.Recent, a)
		return nil
	}, from, to)
	return r, err
}

// At most 10,000 saved IPS rows; shares the existing statistics deadline and gate.
func (d *sqliteHistory) statisticsIPS(ctx context.Context, from, to int64, id int) (securityPeriodStatistics, error) {
	r := securityPeriodStatistics{Groups: map[string][]periodGroup{}}
	fields := []string{"signature", "sid", "category", "priority", "action", "direction", "peer", "country"}
	counts := map[string]map[string]periodGroup{}
	for _, f := range fields {
		counts[f] = map[string]periodGroup{}
	}
	if err := ctx.Err(); err != nil {
		return r, err
	}
	err := d.scopedQuery(id, "SELECT payload FROM ips_alerts WHERE /*scope*/ ts>=? AND ts<? ORDER BY ts DESC,id DESC LIMIT ?", func(s *C.sqlite3_stmt) error {
		if err := ctx.Err(); err != nil {
			return err
		}
		var a ipsAlert
		if err := json.Unmarshal([]byte(colText(s, 0)), &a); err != nil {
			return err
		}
		keys := []string{a.Signature, strconv.FormatUint(uint64(a.GID), 10) + ":" + strconv.FormatUint(uint64(a.SID), 10), a.Category, strconv.Itoa(int(a.Priority)), a.Action, a.Direction, a.Peer, ""}
		if a.Location != nil {
			keys[7] = a.Location.Country
		}
		for i := 5; i < len(keys); i++ {
			if keys[i] == "" {
				keys[i] = "unknown"
			}
		}
		for i, f := range fields {
			k := keys[i]
			g := counts[f][k]
			g.Key = k
			g.Label = k
			g.Count++
			counts[f][k] = g
		}
		r.Analyzed++
		return nil
	}, from, to, int64(ipsHistoryRows))
	if err != nil {
		return r, err
	}
	for _, f := range fields {
		r.Groups[f] = topPeriodGroups(counts[f])
	}
	return r, ctx.Err()
}

func (d *sqliteHistory) writeBlocklists(batch []blocklistDrop, now time.Time) error {
	if err := d.exec("BEGIN IMMEDIATE"); err != nil {
		return err
	}
	defer d.exec("ROLLBACK")
	cutoff := now.Add(-time.Duration(d.cfg.days) * 24 * time.Hour).Unix()
	if err := d.query("DELETE FROM blocklist_drops WHERE ts < ?", nil, cutoff); err != nil {
		return err
	}
	limit := min(blocklistHistoryRows, d.cfg.maxRows)
	if len(batch) > limit {
		batch = batch[len(batch)-limit:]
	}
	if err := d.query("DELETE FROM blocklist_drops WHERE id <= (SELECT coalesce(max(id),0) FROM blocklist_drops)-?", nil, int64(limit-len(batch))); err != nil {
		return err
	}
	for _, a := range batch {
		if a.Time.Unix() < cutoff {
			continue
		}
		b, err := json.Marshal(a)
		if err != nil {
			return err
		}
		if len(b) > 8192 {
			return fmt.Errorf("Blocklist history record too large")
		}
		if err := d.query("INSERT INTO blocklist_drops(ts,payload,firewall_id) VALUES(?,?,?)", nil, a.Time.Unix(), string(b), int64(a.FirewallID)); err != nil {
			return err
		}
	}
	return d.exec("COMMIT")
}
func (d *sqliteHistory) reportBlocklists(now time.Time, p historyPeriod) (blocklistHistoryReport, error) {
	r := blocklistHistoryReport{Buckets: []historyBucket{}, Recent: []blocklistDrop{}}
	end := now.UTC().Truncate(time.Second).Add(time.Second)
	from, to := end.Add(-p.duration).Unix(), end.Unix()
	step := int64(p.step / time.Second)
	for start := from; start < to; start += step {
		b := historyBucket{Start: time.Unix(start, 0).UTC()}
		err := d.scopedQuery(p.firewallID, "SELECT count(*) FROM blocklist_drops WHERE /*scope*/ ts>=? AND ts<?", func(s *C.sqlite3_stmt) error { b.Count = colInt(s, 0); return nil }, start, min(to, start+step))
		if err != nil {
			return r, err
		}
		r.Total += b.Count
		r.Buckets = append(r.Buckets, b)
	}
	err := d.scopedQuery(p.firewallID, "SELECT payload FROM blocklist_drops WHERE /*scope*/ ts>=? AND ts<? ORDER BY ts DESC,id DESC LIMIT 20", func(s *C.sqlite3_stmt) error {
		var a blocklistDrop
		if err := json.Unmarshal([]byte(colText(s, 0)), &a); err != nil {
			return err
		}
		r.Recent = append(r.Recent, a)
		return nil
	}, from, to)
	return r, err
}

// A separate bounded scan; shares the existing history gate and deadline.
func (d *sqliteHistory) statisticsBlocklists(ctx context.Context, from, to int64, id int) (securityPeriodStatistics, error) {
	r := securityPeriodStatistics{Groups: map[string][]periodGroup{}}
	fields := []string{"list", "direction", "peer", "country", "asn"}
	counts := map[string]map[string]periodGroup{}
	for _, f := range fields {
		counts[f] = map[string]periodGroup{}
	}
	if err := ctx.Err(); err != nil {
		return r, err
	}
	err := d.scopedQuery(id, "SELECT payload FROM blocklist_drops WHERE /*scope*/ ts>=? AND ts<? ORDER BY ts DESC,id DESC LIMIT ?", func(s *C.sqlite3_stmt) error {
		if err := ctx.Err(); err != nil {
			return err
		}
		var a blocklistDrop
		if err := json.Unmarshal([]byte(colText(s, 0)), &a); err != nil {
			return err
		}
		keys := []string{a.List, a.Direction, a.Peer, "", ""}
		if a.Location != nil {
			keys[3] = a.Location.Country
			if a.Location.ASN > 0 {
				keys[4] = "AS" + strconv.FormatUint(uint64(a.Location.ASN), 10)
			}
		}
		for i, f := range fields {
			k := keys[i]
			if k == "" {
				k = "unknown"
			}
			g := counts[f][k]
			g.Key = k
			g.Label = k
			g.Count++
			counts[f][k] = g
		}
		r.Analyzed++
		return nil
	}, from, to, int64(blocklistHistoryRows))
	if err != nil {
		return r, err
	}
	for _, f := range fields {
		r.Groups[f] = topPeriodGroups(counts[f])
	}
	return r, ctx.Err()
}

// Details are independent of aggregate counts. No query returns disabled fields.
func (d *sqliteHistory) writeDNS(batch []dnsDetail, now time.Time) error {
	if err := d.exec("BEGIN IMMEDIATE"); err != nil {
		return err
	}
	defer d.exec("ROLLBACK")
	cutoff := now.Add(-time.Duration(d.cfg.days) * 24 * time.Hour).Unix()
	if err := d.query("DELETE FROM dns_details WHERE ts < ?", nil, cutoff); err != nil {
		return err
	}
	limit := min(dnsHistoryRows, d.cfg.maxRows)
	if len(batch) > limit {
		batch = batch[len(batch)-limit:]
	}
	if err := d.query("DELETE FROM dns_details WHERE id <= (SELECT coalesce(max(id),0) FROM dns_details)-?", nil, int64(limit-len(batch))); err != nil {
		return err
	}
	for _, e := range batch {
		if !d.cfg.dnsPrivacy.Domain {
			e.Domain = ""
		}
		if !d.cfg.dnsPrivacy.Client {
			e.Client = ""
		}
		if e.Time.Unix() < cutoff || e.Domain == "" && e.Client == "" {
			continue
		}
		if len(e.Domain) > 253 || len(e.Client) > 45 {
			return fmt.Errorf("DNS detail too large")
		}
		if err := d.query("INSERT INTO dns_details(ts,domain,client,firewall_id) VALUES(?,?,?,?)", nil, e.Time.Unix(), e.Domain, e.Client, int64(e.FirewallID)); err != nil {
			return err
		}
	}
	return d.exec("COMMIT")
}
func (d *sqliteHistory) reportDNS(now time.Time, p historyPeriod) ([]dnsDetail, error) {
	r := []dnsDetail{}
	if !d.cfg.dnsPrivacy.enabled() {
		return r, nil
	}
	end := now.UTC().Truncate(time.Second).Add(time.Second)
	domain, client := "''", "''"
	if d.cfg.dnsPrivacy.Domain {
		domain = "domain"
	}
	if d.cfg.dnsPrivacy.Client {
		client = "client"
	}
	err := d.scopedQuery(p.firewallID, "SELECT ts,"+domain+","+client+",firewall_id FROM dns_details WHERE /*scope*/ ts>=? AND ts<? AND ("+domain+"!='' OR "+client+"!='') ORDER BY ts DESC,id DESC LIMIT 20", func(s *C.sqlite3_stmt) error {
		r = append(r, dnsDetail{Time: time.Unix(colInt(s, 0), 0).UTC(), Domain: colText(s, 1), Client: colText(s, 2), FirewallID: int(colInt(s, 3))})
		return nil
	}, end.Add(-p.duration).Unix(), end.Unix())
	return r, err
}
