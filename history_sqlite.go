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
*/
import "C"

import (
	"context"
	"encoding/json"
	"fmt"
	"os"
	"time"
	"unsafe"
)

type sqliteHistory struct {
	db  *C.sqlite3
	cfg historyConfig
}

func (d *sqliteHistory) err() error {
	return fmt.Errorf("SQLite: %s", C.GoString(C.sqlite3_errmsg(d.db)))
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
	// The operator must supply a private writable directory. Precreate with 0600.
	f, err := os.OpenFile(c.path(), os.O_CREATE|os.O_RDWR, 0600)
	if err != nil {
		return nil, err
	}
	info, err := f.Stat()
	f.Close()
	if err != nil {
		return nil, err
	}
	if !info.Mode().IsRegular() || info.Mode().Perm()&0077 != 0 {
		return nil, fmt.Errorf("history database must be a private regular file (chmod 600)")
	}
	path := C.CString(c.path())
	defer C.free(unsafe.Pointer(path))
	d := &sqliteHistory{cfg: c}
	if C.sqlite3_open_v2(path, &d.db, C.SQLITE_OPEN_READWRITE|C.SQLITE_OPEN_FULLMUTEX, nil) != C.SQLITE_OK {
		err := d.err()
		C.sqlite3_close(d.db)
		return nil, err
	}
	fail := func(err error) (historyDB, error) { d.close(); return nil, err }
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
	} else if version != 1 && version != 2 {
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
	if err := d.exec("PRAGMA synchronous=FULL; PRAGMA wal_autocheckpoint=256; PRAGMA journal_size_limit=4194304; PRAGMA trusted_schema=OFF; PRAGMA secure_delete=ON;"); err != nil {
		return fail(err)
	}
	if version < 2 {
		if err := d.exec("BEGIN IMMEDIATE; CREATE TABLE activity_minutes(minute INTEGER PRIMARY KEY, received INTEGER NOT NULL CHECK(received>=0), matched INTEGER NOT NULL CHECK(matched>=0 AND matched<=received)); PRAGMA user_version=2; COMMIT;"); err != nil {
			return fail(err)
		}
	}
	return d, nil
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
		s, err := d.prepare("INSERT INTO events(ts,payload) VALUES(?,?)")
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
			if rc != C.SQLITE_OK || C.sqlite3_bind_int64(s, 1, C.sqlite3_int64(e.Time.Unix())) != C.SQLITE_OK || C.sqlite3_step(s) != C.SQLITE_DONE {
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
	return d.exec("COMMIT")
}

func (d *sqliteHistory) report(now time.Time, p historyPeriod) (historyReport, error) {
	end := now.UTC().Truncate(time.Second).Add(time.Second)
	r := historyReport{From: end.Add(-p.duration), To: end, Recent: []event{}, Buckets: []historyBucket{}}
	from, to, step := r.From.Unix(), r.To.Unix(), int64(p.step/time.Second)
	for t := from; t < to; t += step {
		r.Buckets = append(r.Buckets, historyBucket{Start: time.Unix(t, 0).UTC()})
	}
	if err := d.query("SELECT count(*),min(ts) FROM events", func(s *C.sqlite3_stmt) error {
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
		if err := d.query("SELECT count(*) FROM events WHERE ts>=? AND ts<?", func(s *C.sqlite3_stmt) error {
			r.Buckets[i].Count = colInt(s, 0)
			r.Total += r.Buckets[i].Count
			return nil
		}, start, min(to, start+step)); err != nil {
			return r, err
		}
	}

	if err := d.query("SELECT payload FROM events WHERE ts>=? AND ts<? ORDER BY ts DESC,id DESC LIMIT 20", func(s *C.sqlite3_stmt) error {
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
	err := d.query("SELECT minute,received,matched FROM activity_minutes WHERE minute>=? ORDER BY minute DESC LIMIT ?", func(s *C.sqlite3_stmt) error {
		rows = append(rows, activityMinute{Minute: colInt(s, 0), Received: uint64(colInt(s, 1)), Matched: uint64(colInt(s, 2)), Valid: true})
		return nil
	}, from, limit)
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
	if err := d.query("SELECT count(*) FROM events WHERE ts>=? AND ts<?", func(s *C.sqlite3_stmt) error { r.Total = colInt(s, 0); return ctx.Err() }, from, to); err != nil {
		return r, err
	}
	var a periodAccumulator
	err := d.query("SELECT ts,payload FROM events WHERE ts>=? AND ts<? ORDER BY ts DESC,id DESC LIMIT ?", func(s *C.sqlite3_stmt) error {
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
	return r, ctx.Err()
}
