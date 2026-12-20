// SPDX-FileCopyrightText: 2026 raffe1234
// SPDX-License-Identifier: AGPL-3.0-or-later

//go:build cgo

package main

import (
	"context"
	"encoding/json"
	"math/rand"
	"net/http/httptest"
	"os"
	"strings"
	"testing"
	"time"
)

func histEvent(t time.Time) event {
	return event{Time: t.UTC(), Rule: "DROP_INPUT", Source: "192.0.2.1", Protocol: "TCP", Port: "443", Location: &locationInfo{Country: "SE", ASN: 64512}}
}
func testHistCfg(t *testing.T) historyConfig {
	return historyConfig{dir: t.TempDir(), days: 7, maxRows: 250000}
}
func testDB(t *testing.T, c historyConfig) *sqliteHistory {
	t.Helper()
	d, err := openHistoryDB(c)
	if err != nil {
		t.Fatal(err)
	}
	return d.(*sqliteHistory)
}
func removeV8Fixture(t *testing.T, d *sqliteHistory) {
	t.Helper()
	if err := d.exec("DROP TABLE firewall_activity_minutes; DROP INDEX events_firewall_ts; DROP INDEX ips_alerts_firewall_ts; DROP INDEX blocklist_drops_firewall_ts; DROP INDEX dns_details_firewall_ts; ALTER TABLE events DROP COLUMN firewall_id; ALTER TABLE ips_alerts DROP COLUMN firewall_id; ALTER TABLE blocklist_drops DROP COLUMN firewall_id"); err != nil {
		t.Fatal(err)
	}
}

func mustWrite(t *testing.T, d historyDB, e []event, now time.Time) {
	t.Helper()
	if err := d.write(e, now); err != nil {
		t.Fatal(err)
	}
}
func mustReport(t *testing.T, d historyDB, now time.Time, p string) historyReport {
	t.Helper()
	r, err := d.report(now, historyPeriods[p])
	if err != nil {
		t.Fatal(err)
	}
	return r
}
func TestHistoryConfig(t *testing.T) {
	m := map[string]string{}
	get := func(k string) string { return m[k] }
	c, on, err := readHistoryConfig(get, false)
	if err != nil || on || c.days != 7 || c.maxRows != 250000 {
		t.Fatal(c, on, err)
	}
	m["HISTORY_ENABLED"] = "true"
	c, on, err = readHistoryConfig(get, true)
	if err != nil || !on || c.path() != "/history/demo.sqlite3" {
		t.Fatal(c, on, err)
	}
	for _, k := range []string{"RETENTION_DAYS", "HISTORY_MAX_ROWS"} {
		m[k] = "0"
		if _, _, err := readHistoryConfig(get, false); err == nil {
			t.Fatal(k)
		}
		delete(m, k)
	}
	m["HISTORY_ENABLED"] = "yes"
	if _, _, err := readHistoryConfig(get, false); err == nil {
		t.Fatal("accepted invalid bool")
	}
}
func TestHistoryConnectionHardening(t *testing.T) {
	for _, demo := range []bool{false, true} {
		c := testHistCfg(t)
		c.demo = demo
		t.Run(c.mode(), func(t *testing.T) {
			check := func(d *sqliteHistory) {
				t.Helper()
				// Check the connection's effective trusted-schema setting through SQL.
				if err := d.exec("CREATE TEMP TABLE schema_guard(value INTEGER NOT NULL CHECK(value=0)); INSERT INTO schema_guard SELECT trusted_schema FROM pragma_trusted_schema; DROP TABLE schema_guard;"); err != nil {
					t.Fatalf("trusted schema must be disabled: %v", err)
				}
				// The migration must not change SQLite's normal temp-storage setting.
				if err := d.exec("CREATE TEMP TABLE temp_store_guard(value INTEGER NOT NULL CHECK(value=0)); INSERT INTO temp_store_guard SELECT temp_store FROM pragma_temp_store; DROP TABLE temp_store_guard;"); err != nil {
					t.Fatalf("migration left temporary memory mode enabled: %v", err)
				}
				// Defensive mode rejects writes to the schema even if requested.
				if err := d.exec("PRAGMA writable_schema=ON; UPDATE sqlite_schema SET sql=sql WHERE name='events'"); err == nil {
					t.Fatal("defensive mode allowed a schema write")
				}
				if err := d.exec("PRAGMA writable_schema=OFF"); err != nil {
					t.Fatal(err)
				}
				if err := d.exec("ATTACH DATABASE ':memory:' AS unexpected"); err == nil {
					t.Fatal("history allowed an attached database")
				}
			}
			d := testDB(t, c)
			check(d)
			now := time.Now().UTC().Truncate(time.Second)
			mustWrite(t, d, []event{histEvent(now)}, now)
			if err := d.close(); err != nil {
				t.Fatal(err)
			}
			d = testDB(t, c)
			defer d.close()
			check(d)
			if r := mustReport(t, d, now, "1h"); r.Stored != 1 || r.Total != 1 {
				t.Fatal(r)
			}
		})
	}
}

func TestHistoryPersistencePeriodsAndRetention(t *testing.T) {
	c := testHistCfg(t)
	d := testDB(t, c)
	now := time.Now().UTC().Truncate(time.Second)
	mustWrite(t, d, []event{histEvent(now.Add(-8 * 24 * time.Hour)), histEvent(now.Add(-6 * 24 * time.Hour)), histEvent(now.Add(-23 * time.Hour)), histEvent(now.Add(-59 * time.Minute)), histEvent(now)}, now)
	for _, v := range []struct {
		p string
		n int64
		b int
	}{{"1h", 2, 12}, {"24h", 3, 24}, {"7d", 4, 28}, {"30d", 4, 30}} {
		r := mustReport(t, d, now, v.p)
		if r.Total != v.n || r.Stored != 4 || len(r.Buckets) != v.b || int64(len(r.Recent)) != v.n {
			t.Fatalf("%s: %+v", v.p, r)
		}
		sum := int64(0)
		for _, b := range r.Buckets {
			sum += b.Count
		}
		if sum != r.Total {
			t.Fatal(sum, r.Total)
		}
	}
	if err := d.close(); err != nil {
		t.Fatal(err)
	}
	d = testDB(t, c)
	defer d.close()
	if r := mustReport(t, d, now, "7d"); r.Total != 4 || r.Recent[0].Source != "192.0.2.1" {
		t.Fatal(r)
	}
	mustWrite(t, d, nil, now.Add(8*24*time.Hour))
	if r := mustReport(t, d, now.Add(8*24*time.Hour), "30d"); r.Stored != 0 {
		t.Fatal(r)
	}
}
func TestHistoryRowLimitAndMode(t *testing.T) {
	c := testHistCfg(t)
	c.maxRows = 3
	d := testDB(t, c)
	now := time.Now().UTC()
	es := []event{}
	for i := 0; i < 7; i++ {
		e := histEvent(now.Add(time.Duration(i-7) * time.Second))
		e.Port = string(rune('1' + i))
		es = append(es, e)
	}
	mustWrite(t, d, es[:5], now)
	mustWrite(t, d, es[5:], now)
	r := mustReport(t, d, now, "1h")
	if r.Stored != 3 || r.Recent[0].Port != "7" || r.Recent[2].Port != "5" {
		t.Fatal(r)
	}
	if err := d.close(); err != nil {
		t.Fatal(err)
	}
	demo := c
	demo.demo = true
	dd := testDB(t, demo)
	if r := mustReport(t, dd, now, "1h"); r.Stored != 0 {
		t.Fatal(r)
	}
	dd.close()
	if err := os.Remove(demo.path()); err != nil {
		t.Fatal(err)
	}
	if err := os.Rename(c.path(), demo.path()); err != nil {
		t.Fatal(err)
	}
	if d, err := openHistoryDB(demo); err == nil {
		d.close()
		t.Fatal("accepted live database as demo")
	}
}
func TestHistoryLockedFullCorrupt(t *testing.T) {
	c := testHistCfg(t)
	d := testDB(t, c)
	defer d.close()
	now := time.Now().UTC()
	mustWrite(t, d, []event{histEvent(now)}, now)
	lock := testDB(t, c)
	defer lock.close()
	if err := lock.exec("BEGIN IMMEDIATE"); err != nil {
		t.Fatal(err)
	}
	if err := d.write([]event{histEvent(now)}, now); err == nil {
		t.Fatal("expected locked DB error")
	}
	if err := lock.exec("ROLLBACK"); err != nil {
		t.Fatal(err)
	}
	mustWrite(t, d, []event{histEvent(now)}, now)
	if err := d.exec("PRAGMA max_page_count=1"); err != nil {
		t.Fatal(err)
	}
	many := make([]event, 200)
	for i := range many {
		many[i] = histEvent(now)
		many[i].Location.Org = strings.Repeat("x", 4000)
	}
	if err := d.write(many, now); err == nil {
		t.Fatal("expected SQLITE_FULL")
	}
	if r := mustReport(t, d, now, "1h"); r.Stored != 2 {
		t.Fatal("partial batch", r.Stored)
	}
	if err := d.exec("PRAGMA max_page_count=65536"); err != nil {
		t.Fatal(err)
	}
	mustWrite(t, d, []event{histEvent(now)}, now)
	corrupt := testHistCfg(t)
	if err := os.WriteFile(corrupt.path(), []byte("not a database"), 0600); err != nil {
		t.Fatal(err)
	}
	if db, err := openHistoryDB(corrupt); err == nil {
		db.close()
		t.Fatal("accepted corrupt database")
	}
}
func TestHistoryQueueAndHandler(t *testing.T) {
	c := testHistCfg(t)
	h, err := startHistory(c)
	if err != nil {
		t.Fatal(err)
	}
	// Freeze DB operations, saturate the bounded queue without blocking ingestion.
	h.mu.Lock()
	for i := 0; i < 5000; i++ {
		h.offer(histEvent(time.Now()))
	}
	if h.dropped.Load() == 0 || h.pending.Load() > historyQueue+historyBatch {
		t.Fatal(h.dropped.Load(), h.pending.Load())
	}
	h.mu.Unlock()
	h.close()
	if h.pending.Load() != 0 {
		t.Fatal("undrained", h.pending.Load())
	}
	d := testDB(t, c)
	defer d.close()
	r := mustReport(t, d, time.Now(), "1h")
	if r.Stored+int64(h.dropped.Load()) != 5000 {
		t.Fatal(r.Stored, h.dropped.Load())
	}
	var off *history
	w := httptest.NewRecorder()
	off.handler().ServeHTTP(w, httptest.NewRequest("GET", "/api/history?period=1h", nil))
	var status historyReport
	if err := json.Unmarshal(w.Body.Bytes(), &status); err != nil || status.Enabled || w.Code != 200 {
		t.Fatal(w.Code, w.Body.String())
	}
	w = httptest.NewRecorder()
	off.handler().ServeHTTP(w, httptest.NewRequest("GET", "/api/history?period=bad", nil))
	if w.Code != 400 {
		t.Fatal(w.Code)
	}
}
func TestHistoryLiveAndDemoProducers(t *testing.T) {
	c := testHistCfg(t)
	h, err := startHistory(c)
	if err != nil {
		t.Fatal(err)
	}
	s := &store{history: h}
	s.addTest("kernel: DROP_INPUT IN=red0 SRC=8.8.8.8 PROTO=TCP DPT=443", "red0")
	s.addTest("not matched", "red0")
	h.close()
	d := testDB(t, c)
	defer d.close()
	r := mustReport(t, d, time.Now(), "1h")
	if r.Stored != 1 || r.Recent[0].Source != "8.8.8.8" {
		t.Fatal(r)
	}
}

func TestHistoryDemoResetPreservesStoredData(t *testing.T) {
	c := testHistCfg(t)
	c.demo = true
	h, err := startHistory(c)
	if err != nil {
		t.Fatal(err)
	}
	s := newDemoStore()
	s.history = h
	rng := rand.New(rand.NewSource(42))
	now := time.Now().UTC()
	for i := 0; i < 20; i++ {
		s.demoTick(rng, now.Add(time.Duration(i-20)*time.Second))
	}
	total := s.snapshot().Total
	if total == 0 {
		t.Fatal("no generated events")
	}
	if !s.controlDemo(demoCommand{Action: "pause"}) || !s.controlDemo(demoCommand{Action: "reset"}) || s.snapshot().Total != 0 {
		t.Fatal("demo reset failed")
	}
	h.close()
	d := testDB(t, c)
	defer d.close()
	r := mustReport(t, d, now, "1h")
	if r.Stored != int64(total) {
		t.Fatal(r.Stored, total)
	}
}

func TestCombinedHistoryIsolationAndReopen(t *testing.T) {
	liveCfg, demoCfg := testHistCfg(t), testHistCfg(t)
	demoCfg.demo = true
	live, demo := &store{}, newDemoStore()
	var err error
	live.history, err = startHistory(liveCfg)
	if err != nil {
		t.Fatal(err)
	}
	demo.history, err = startHistory(demoCfg)
	if err != nil {
		live.history.close()
		t.Fatal(err)
	}
	live.addTest(testDrop, "red0")
	for i := 0; i < 20; i++ {
		demo.demoTick(rand.New(rand.NewSource(int64(i))), time.Now().Add(time.Duration(i)*time.Second))
	}
	demo.controlDemo(demoCommand{Action: "pause"})
	demo.controlDemo(demoCommand{Action: "reset"})
	live.history.close()
	demo.history.close()
	// Both source-specific schema v6 databases reopen independently.
	l := testDB(t, liveCfg)
	defer l.close()
	d := testDB(t, demoCfg)
	defer d.close()
	now := time.Now().Add(time.Minute)
	lr, dr := mustReport(t, l, now, "1h"), mustReport(t, d, now, "1h")
	if lr.Stored != 1 || dr.Stored == 0 || len(lr.Recent) != 1 || lr.Recent[0].Source != "192.0.2.77" {
		t.Fatal(lr.Stored, dr.Stored, lr.Recent)
	}
	for _, e := range dr.Recent {
		if e.Source == "192.0.2.77" {
			t.Fatal("live row in demo history")
		}
	}
}

func TestActivityMigrationPersistenceFailureAndRetention(t *testing.T) {
	c := testHistCfg(t)
	c.days = 1
	now := time.Now().Truncate(time.Minute)
	d := testDB(t, c)
	mustWrite(t, d, []event{histEvent(now)}, now)
	// Reconstruct the v1 schema with an existing packet before upgrading.

	removeV8Fixture(t, d)
	if err := d.exec("DROP TABLE protection_minutes; DROP TABLE dns_minutes; DROP TABLE dns_details; DROP TABLE blocklist_drops; DROP TABLE ips_alerts; DROP TABLE activity_minutes; PRAGMA user_version=1"); err != nil {
		t.Fatal(err)
	}
	if err := d.close(); err != nil {
		t.Fatal(err)
	}
	d = testDB(t, c)
	if r := mustReport(t, d, now, "1h"); r.Stored != 1 {
		t.Fatal(r)
	}
	rows, err := d.loadActivity(now.Unix()/60-1440, 1440)
	if err != nil || len(rows) != 0 {
		t.Fatal(rows, err)
	}
	if err := d.close(); err != nil {
		t.Fatal(err)
	}
	h, err := startHistory(c)
	if err != nil {
		t.Fatal(err)
	}
	a, err := newActivity(now, h, "live")
	if err != nil {
		t.Fatal(err)
	}
	b := activityMinute{Minute: now.Unix()/60 - 1, Received: 20, Matched: 3, Valid: true}
	a.put(b)
	a.pending <- b
	a.flush()
	// Force a real SQLite lock failure. Memory remains independent of storage.
	lock := testDB(t, c)
	if err := lock.exec("BEGIN IMMEDIATE"); err != nil {
		t.Fatal(err)
	}
	b2 := activityMinute{Minute: b.Minute - 1, Received: 7, Matched: 2, Valid: true}
	a.put(b2)
	a.pending <- b2
	a.flush()
	r := a.report(now, historyPeriods["1h"])
	if !r.WriteError || r.Lost != 1 || r.Received != 27 || r.ObservedSeconds != 120 {
		t.Fatal(r)
	}
	if err := lock.exec("ROLLBACK"); err != nil {
		t.Fatal(err)
	}
	if err := lock.close(); err != nil {
		t.Fatal(err)
	}
	h.close()
	h, err = startHistory(c)
	if err != nil {
		t.Fatal(err)
	}
	a, err = newActivity(now, h, "live")
	if err != nil {
		t.Fatal(err)
	}
	r = a.report(now, historyPeriods["1h"])
	if r.Received != 20 || r.ObservedSeconds != 60 || r.Matched != 3 || !r.Persistent || r.LastMinute.Received != 20 {
		t.Fatal(r)
	}
	// A previously saved minute is not counted twice after a backward clock step.
	earlier, err := newActivity(now.Add(-2*time.Minute), h, "live")
	if err != nil {
		t.Fatal(err)
	}
	if earlier.high < b.Minute {
		t.Fatal("future persisted minute lost high-water mark")
	}
	h.close()
	d = testDB(t, c)
	defer d.close()
	mustWrite(t, d, nil, now.Add(25*time.Hour))
	if rows, err := d.loadActivity(0, 1440); err != nil || len(rows) != 0 {
		t.Fatal(rows, err)
	}
}

func TestIPSHistoryMigrationRetentionAndIsolation(t *testing.T) {
	c := testHistCfg(t)
	c.maxRows = 2
	now := time.Now().UTC()
	d := testDB(t, c)
	mustWrite(t, d, []event{histEvent(now)}, now)
	// Recreate the accepted v2 database without losing firewall records.

	removeV8Fixture(t, d)
	if err := d.exec("DROP TABLE protection_minutes; DROP TABLE dns_minutes; DROP TABLE dns_details; DROP TABLE blocklist_drops; DROP TABLE ips_alerts; PRAGMA user_version=2"); err != nil {
		t.Fatal(err)
	}
	if err := d.close(); err != nil {
		t.Fatal(err)
	}
	d = testDB(t, c)
	a, _ := parseIPS(sampleIPS, now)
	b := a
	b.SID++
	b.Action = "unknown"
	b.Direction = "inbound"
	b.Peer = "203.0.113.10"
	b.Location = &locationInfo{Country: "SE", ASN: 64512}
	old := a
	old.Time = now.Add(-8 * 24 * time.Hour)
	if err := d.writeIPS([]ipsAlert{old, a, b}, now); err != nil {
		t.Fatal(err)
	}
	r, err := d.reportIPS(now, historyPeriods["1h"])
	if err != nil || r.Total != 2 || r.Blocked != 1 || len(r.Recent) != 2 || r.Recent[0].Peer != b.Peer || r.Recent[0].Location == nil || r.Recent[1].Direction != "unknown" {
		t.Fatal(r, err)
	}
	stats, err := d.statistics(context.Background(), now, historyPeriods["1h"])
	if err != nil || stats.IPS == nil || stats.IPS.Unavailable || stats.IPS.Analyzed != 2 || stats.IPS.Groups["signature"][0].Count != 2 || len(stats.IPS.Groups["sid"]) != 2 || len(stats.IPS.Groups["direction"]) != 2 || len(stats.IPS.Groups["country"]) != 2 {
		t.Fatal(stats, err)
	}
	if p := mustReport(t, d, now, "1h"); p.Total != 1 {
		t.Fatal("firewall history changed", p)
	}
	if err := d.close(); err != nil {
		t.Fatal(err)
	}
	h, err := startHistory(c)
	if err != nil {
		t.Fatal(err)
	}
	h.offerIPS(a)
	h.close()
	d = testDB(t, c)
	defer d.close()
	r, err = d.reportIPS(now, historyPeriods["1h"])
	if err != nil || r.Total != 2 || r.Blocked != 1 {
		t.Fatal(r, err)
	}
	if err := d.writeIPS(nil, now.Add(8*24*time.Hour)); err != nil {
		t.Fatal(err)
	}
	r, err = d.reportIPS(now, historyPeriods["1h"])
	if err != nil || r.Total != 0 {
		t.Fatal(r, err)
	}
}

func TestBlocklistHistoryV3MigrationAndBounds(t *testing.T) {
	c := testHistCfg(t)
	c.maxRows = 2
	now := time.Now().UTC()
	d := testDB(t, c)
	mustWrite(t, d, []event{histEvent(now)}, now)
	ips, _ := parseIPS(sampleIPS, now)
	if err := d.writeIPS([]ipsAlert{ips}, now); err != nil {
		t.Fatal(err)
	}

	removeV8Fixture(t, d)
	if err := d.exec("DROP TABLE protection_minutes; DROP TABLE dns_minutes; DROP TABLE dns_details; DROP TABLE blocklist_drops; PRAGMA user_version=3"); err != nil {
		t.Fatal(err)
	}
	if err := d.close(); err != nil {
		t.Fatal(err)
	}
	d = testDB(t, c)
	a, _ := parseBlocklist(sampleBlocklist, "red0", now)
	b, _ := parseBlocklist(outboundBlocklist, "red0", now)
	b.Location = &locationInfo{Country: "SE", ASN: 64512}
	old := a
	old.Time = now.Add(-8 * 24 * time.Hour)
	if err := d.writeBlocklists([]blocklistDrop{old, a, b}, now); err != nil {
		t.Fatal(err)
	}
	r, err := d.reportBlocklists(now, historyPeriods["1h"])
	if err != nil || r.Total != 2 || len(r.Recent) != 2 || r.Recent[0].Direction != "outbound" || r.Recent[0].Location.ASN != 64512 {
		t.Fatal(r, err)
	}
	stats, err := d.statistics(context.Background(), now, historyPeriods["1h"])
	if err != nil || stats.Total != 1 || stats.IPS.Analyzed != 1 || stats.Blocklists.Unavailable || stats.Blocklists.Analyzed != 2 || len(stats.Blocklists.Groups["direction"]) != 2 || len(stats.Blocklists.Groups["asn"]) != 2 {
		t.Fatal(stats, err)
	}
	if err := d.close(); err != nil {
		t.Fatal(err)
	}
	h, err := startHistory(c)
	if err != nil {
		t.Fatal(err)
	}
	h.offerBlocklist(a)
	h.close()
	d = testDB(t, c)
	defer d.close()
	r, err = d.reportBlocklists(now, historyPeriods["1h"])
	if err != nil || r.Total != 2 || r.Recent[0].List != "DSHIELD" {
		t.Fatal(r, err)
	}
	if err := d.writeBlocklists(nil, now.Add(8*24*time.Hour)); err != nil {
		t.Fatal(err)
	}
	r, err = d.reportBlocklists(now, historyPeriods["1h"])
	if err != nil || r.Total != 0 {
		t.Fatal(r, err)
	}
	// Bounded queue drops newest without blocking the receiver.
	q := &history{blocklistQueue: make(chan blocklistDrop, blocklistQueueCapacity)}
	for i := 0; i < blocklistQueueCapacity+2; i++ {
		q.offerBlocklist(a)
	}
	if q.blocklistPending.Load() != blocklistQueueCapacity || q.blocklistDropped.Load() != 2 {
		t.Fatal("queue bounds")
	}
}

func TestBlocklistHistoryFailedBatchAndMigrationRollback(t *testing.T) {
	c := testHistCfg(t)
	now := time.Now().UTC()
	d := testDB(t, c)
	a, _ := parseBlocklist(sampleBlocklist, "red0", now)
	if err := d.writeBlocklists([]blocklistDrop{a}, now); err != nil {
		t.Fatal(err)
	}
	b := a
	b.Location = &locationInfo{Org: strings.Repeat("x", 9000)}
	if err := d.writeBlocklists([]blocklistDrop{a, b}, now); err == nil {
		t.Fatal("oversized record accepted")
	}
	r, err := d.reportBlocklists(now, historyPeriods["1h"])
	if err != nil || r.Total != 1 {
		t.Fatal("partial batch", r, err)
	}
	// A conflicting index makes the migration fail after CREATE TABLE.

	removeV8Fixture(t, d)
	if err := d.exec("DROP TABLE protection_minutes; DROP TABLE dns_minutes; DROP TABLE dns_details; DROP TABLE blocklist_drops; CREATE INDEX blocklist_drops_ts ON events(ts); PRAGMA user_version=3"); err != nil {
		t.Fatal(err)
	}
	if db, err := openHistoryDB(c); err == nil {
		db.close()
		t.Fatal("expected migration error")
	}
	if err := d.exec("DROP TABLE blocklist_drops"); err == nil {
		t.Fatal("partial schema migration")
	}
	if err := d.exec("DROP INDEX blocklist_drops_ts"); err != nil {
		t.Fatal(err)
	}
	if err := d.close(); err != nil {
		t.Fatal(err)
	}
	d = testDB(t, c)
	defer d.close()
	if err := d.writeBlocklists([]blocklistDrop{a}, now); err != nil {
		t.Fatal(err)
	}
}

func TestDNSHistoryMigrationAndPrivacy(t *testing.T) {
	c := testHistCfg(t)
	now := time.Now().UTC()
	minute := now.Unix() / 60
	d := testDB(t, c)
	mustWrite(t, d, []event{histEvent(now)}, now)
	if err := d.saveActivity(activityMinute{Minute: minute - 2, Received: 3, Valid: true}, 10); err != nil {
		t.Fatal(err)
	}

	removeV8Fixture(t, d)
	if err := d.exec("DROP TABLE protection_minutes; DROP TABLE dns_minutes; DROP TABLE dns_details; PRAGMA user_version=4"); err != nil {
		t.Fatal(err)
	}
	if err := d.close(); err != nil {
		t.Fatal(err)
	}
	d = testDB(t, c)
	rows, err := d.loadActivity(minute-10, 10)
	if err != nil || len(rows) != 1 || rows[0].DNSObserved || rows[0].Received != 3 {
		t.Fatal(rows, err)
	}
	if err := d.saveActivity(activityMinute{Minute: minute - 1, Received: 7, Valid: true, DNSObserved: true, DNS: 6}, 10); err != nil {
		t.Fatal(err)
	}
	if err := d.writeDNS([]dnsDetail{{Time: now, Domain: "example.test", Client: "192.0.2.30"}}, now); err != nil {
		t.Fatal(err)
	}
	if err := d.close(); err != nil {
		t.Fatal(err)
	}
	c.dnsPrivacy = dnsPrivacy{true, true}
	d = testDB(t, c)
	none, err := d.reportDNS(now, historyPeriods["1h"])
	if err != nil || len(none) != 0 {
		t.Fatal("default detail persistence", none, err)
	}
	if err := d.close(); err != nil {
		t.Fatal(err)
	}
	// Independent opt-in, queue drain, restart and history response redaction.
	c.dnsPrivacy = dnsPrivacy{true, true}
	c.maxRows = 2
	h, err := startHistory(c)
	if err != nil {
		t.Fatal(err)
	}
	for i := 0; i < 3; i++ {
		h.offerDNS(dnsDetail{Time: now, Domain: "example.test", Client: "192.0.2.30"})
	}
	h.close()
	c.dnsPrivacy = dnsPrivacy{Domain: true}
	d = testDB(t, c)
	recent, err := d.reportDNS(now, historyPeriods["1h"])
	if err != nil || len(recent) != 2 || recent[0].Client != "" || recent[0].Domain != "example.test" {
		t.Fatal(recent, err)
	}
	rows, err = d.loadActivity(minute-10, 10)
	if err != nil || len(rows) != 2 || rows[0].DNS != 6 || !rows[0].DNSObserved || rows[1].DNSObserved {
		t.Fatal(rows, err)
	}
	if mustReport(t, d, now, "1h").Total != 1 {
		t.Fatal("old packet lost")
	}
	if err := d.close(); err != nil {
		t.Fatal(err)
	}
	c.dnsPrivacy = dnsPrivacy{Client: true}
	h, err = startHistory(c)
	if err != nil {
		t.Fatal(err)
	}
	w := httptest.NewRecorder()
	h.handler().ServeHTTP(w, httptest.NewRequest("GET", "/api/live/history?period=1h", nil))
	if w.Code != 200 || strings.Contains(w.Body.String(), "example.test") || !strings.Contains(w.Body.String(), "192.0.2.30") {
		t.Fatal(w.Code, w.Body.String())
	}
	h.close()
	c.dnsPrivacy = dnsPrivacy{}
	h, err = startHistory(c)
	if err != nil {
		t.Fatal(err)
	}
	w = httptest.NewRecorder()
	h.handler().ServeHTTP(w, httptest.NewRequest("GET", "/api/live/history?period=1h", nil))
	if w.Code != 200 || strings.Contains(w.Body.String(), "example.test") || strings.Contains(w.Body.String(), "192.0.2.30") || h.dnsQueue != nil {
		t.Fatal("disabled detail leak", w.Body.String())
	}
	h.close()
	c.dnsPrivacy = dnsPrivacy{true, true}
	d = testDB(t, c)
	defer d.close()
	if err := d.writeDNS(nil, now.Add(8*24*time.Hour)); err != nil {
		t.Fatal(err)
	}
	recent, err = d.reportDNS(now, historyPeriods["1h"])
	if err != nil || len(recent) != 0 {
		t.Fatal(recent, err)
	}
}

func TestDNSHistoryMigrationRollback(t *testing.T) {
	c := testHistCfg(t)
	d := testDB(t, c)

	removeV8Fixture(t, d)
	if err := d.exec("DROP TABLE protection_minutes; DROP TABLE dns_minutes; DROP TABLE dns_details; CREATE INDEX dns_details_ts ON events(ts); PRAGMA user_version=4"); err != nil {
		t.Fatal(err)
	}
	if db, err := openHistoryDB(c); err == nil {
		db.close()
		t.Fatal("migration should fail")
	}
	if err := d.exec("DROP TABLE dns_minutes"); err == nil {
		t.Fatal("partial migration")
	}
	if err := d.exec("DROP INDEX dns_details_ts"); err != nil {
		t.Fatal(err)
	}
	if err := d.close(); err != nil {
		t.Fatal(err)
	}
	d = testDB(t, c)
	defer d.close()
}

func TestDNSHistoryFailedBatchAndAggregateAtomicity(t *testing.T) {
	c := testHistCfg(t)
	c.dnsPrivacy = dnsPrivacy{true, true}
	d := testDB(t, c)
	defer d.close()
	now := time.Now().UTC()
	a := dnsDetail{Time: now, Domain: "example.test", Client: "192.0.2.30"}
	b := a
	b.Domain = strings.Repeat("a", 254)
	if err := d.writeDNS([]dnsDetail{a, b}, now); err == nil {
		t.Fatal("oversized detail accepted")
	}
	rows, err := d.reportDNS(now, historyPeriods["1h"])
	if err != nil || len(rows) != 0 {
		t.Fatal("partial batch", rows, err)
	}
	// A failed DNS insert must also roll back its shared activity row.
	minute := now.Unix()/60 - 1
	if err := d.query("INSERT INTO dns_minutes(minute,hits) VALUES(?,?)", nil, minute, int64(2)); err != nil {
		t.Fatal(err)
	}
	if err := d.saveActivity(activityMinute{Minute: minute, Valid: true, Received: 3, DNSObserved: true, DNS: 1}, 10); err == nil {
		t.Fatal("conflicting aggregate accepted")
	}
	act, err := d.loadActivity(minute-10, 10)
	if err != nil || len(act) != 0 {
		t.Fatal("partial aggregate", act, err)
	}
}

func TestProtectionHistoryV5MigrationAndAtomicity(t *testing.T) {
	c := testHistCfg(t)
	d := testDB(t, c)
	end := time.Now().UTC().Truncate(time.Minute)
	m := end.Unix() / 60
	if err := d.saveActivity(activityMinute{Minute: m - 3, Received: 7, Matched: 2, Valid: true, DNSObserved: true, DNS: 1}, 10); err != nil {
		t.Fatal(err)
	}

	removeV8Fixture(t, d)
	if err := d.exec("DROP TABLE protection_minutes; ALTER TABLE dns_details DROP COLUMN firewall_id; PRAGMA user_version=5"); err != nil {
		t.Fatal(err)
	}
	if err := d.close(); err != nil {
		t.Fatal(err)
	}
	d = testDB(t, c)
	if err := d.saveActivity(activityMinute{Minute: m - 2, Received: 5, Matched: 1, Valid: true, DNSObserved: true, DNS: 1, ProtectionObserved: true, IPS: 2, Blocklists: 1}, 10); err != nil {
		t.Fatal(err)
	}
	if err := d.saveActivity(activityMinute{Minute: m - 1, Valid: true, DNSObserved: true, ProtectionObserved: true}, 10); err != nil {
		t.Fatal(err)
	}
	if err := d.close(); err != nil {
		t.Fatal(err)
	}
	d = testDB(t, c)
	defer d.close()
	rows, err := d.loadActivity(m-10, 10)
	if err != nil || len(rows) != 3 || !rows[0].ProtectionObserved || rows[0].IPS != 0 || !rows[1].ProtectionObserved || rows[1].IPS != 2 || rows[1].Blocklists != 1 || rows[2].ProtectionObserved || !rows[2].DNSObserved {
		t.Fatal(rows, err)
	}
	// A failed protection insert must roll back the aggregate and DNS rows.
	if err := d.query("INSERT INTO protection_minutes(minute,ips,blocklists) VALUES(?,?,?)", nil, m, int64(1), int64(1)); err != nil {
		t.Fatal(err)
	}
	if err := d.saveActivity(activityMinute{Minute: m, Valid: true, Received: 3, DNSObserved: true, DNS: 1, ProtectionObserved: true, IPS: 1}, 10); err == nil {
		t.Fatal("expected conflict")
	}
	rows, err = d.loadActivity(m-10, 10)
	if err != nil || len(rows) != 3 {
		t.Fatal(rows, err)
	}
	if err := d.saveActivity(activityMinute{Minute: m + 1, Valid: true, ProtectionObserved: true}, 1); err != nil {
		t.Fatal(err)
	}
	rows, err = d.loadActivity(m-10, 10)
	if err != nil || len(rows) != 1 || !rows[0].ProtectionObserved {
		t.Fatal(rows, err)
	}
	// A pruned orphan must not conflict when a new aggregate is written.
	if err := d.saveActivity(activityMinute{Minute: m, Valid: true, ProtectionObserved: true}, 10); err != nil {
		t.Fatal(err)
	}
}

func TestHistoryPrivateFiles(t *testing.T) {
	for _, suffix := range []string{"", "-wal", "-shm", "-journal"} {
		for _, kind := range []string{"link", "directory", "public"} {
			t.Run("db"+suffix+"/"+kind, func(t *testing.T) {
				c := testHistCfg(t)
				if suffix != "" {
					if err := testDB(t, c).close(); err != nil {
						t.Fatal(err)
					}
				}
				path := c.path() + suffix
				var err error
				switch kind {
				case "link":
					err = os.Symlink(path+".missing", path)
				case "directory":
					err = os.Mkdir(path, 0700)
				case "public":
					err = os.WriteFile(path, nil, 0600)
					if err == nil {
						err = os.Chmod(path, 0644)
					}
				}
				if err != nil {
					t.Fatal(err)
				}
				if d, err := openHistoryDB(c); err == nil {
					d.close()
					t.Fatal("accepted unsafe file")
				}
				if c.storageBytes() != nil {
					t.Fatal("reported incomplete size")
				}
				if _, err := os.Lstat(path + ".missing"); !os.IsNotExist(err) {
					t.Fatal("created link target")
				}
			})
		}
	}
}

func TestHistoryOrphanFiles(t *testing.T) {
	for _, suffix := range []string{"-wal", "-shm", "-journal"} {
		c := testHistCfg(t)
		c.demo = true
		path := c.path() + suffix
		if err := os.WriteFile(path, []byte("preserve"), 0600); err != nil {
			t.Fatal(err)
		}
		if h, err := startHistory(c); err == nil {
			h.close()
			t.Fatal("replaced missing database")
		}
		if _, err := os.Lstat(c.path()); !os.IsNotExist(err) {
			t.Fatal("created database")
		}
		if data, err := os.ReadFile(path); err != nil || string(data) != "preserve" {
			t.Fatal("changed recovery file")
		}
	}
}

func TestHistorySizeUnavailable(t *testing.T) {
	c := testHistCfg(t)
	db := testDB(t, c)
	defer db.close()
	// Simulate an inaccessible size path without moving the open database.
	view := &history{cfg: testHistCfg(t), db: db, gate: make(chan struct{}, 1)}
	w := httptest.NewRecorder()
	view.handler().ServeHTTP(w, httptest.NewRequest("GET", "/api/history?period=1h", nil))
	var result historyReport
	if err := json.Unmarshal(w.Body.Bytes(), &result); err != nil || w.Code != 200 || !result.Enabled || result.Bytes != nil || view.settingsStatus().Bytes != nil {
		t.Fatal(w.Code, w.Body.String())
	}
}

func TestHistoryLinkedDirectory(t *testing.T) {
	c := testHistCfg(t)
	target := c.path()
	link := t.TempDir() + "/linked"
	if err := os.Symlink(c.dir, link); err != nil {
		t.Fatal(err)
	}
	c.dir = link
	if d, err := openHistoryDB(c); err == nil {
		d.close()
		t.Fatal("accepted linked directory")
	}
	if _, err := os.Lstat(target); !os.IsNotExist(err) {
		t.Fatal("created database via linked directory")
	}
}

func TestFirewallHistoryV6Migration(t *testing.T) {
	c := testHistCfg(t)
	c.dnsPrivacy = dnsPrivacy{true, true}
	d := testDB(t, c)
	now := time.Now().UTC().Truncate(time.Second)
	// Establish a v6 database with legacy records before migration.

	removeV8Fixture(t, d)
	if err := d.exec("ALTER TABLE dns_details DROP COLUMN firewall_id; PRAGMA user_version=6"); err != nil {
		t.Fatal(err)
	}
	if err := d.query("INSERT INTO dns_details(ts,domain,client) VALUES(?,?,?)", nil, now.Add(-time.Minute).Unix(), "old.example", "192.0.2.1"); err != nil {
		t.Fatal(err)
	}
	old := histEvent(now.Add(-time.Minute))
	payload, _ := json.Marshal(old)
	if err := d.query("INSERT INTO events(ts,payload) VALUES(?,?)", nil, old.Time.Unix(), string(payload)); err != nil {
		t.Fatal(err)
	}
	if err := d.close(); err != nil {
		t.Fatal(err)
	}
	d = testDB(t, c)
	e := histEvent(now)
	e.FirewallID = 2
	a, ok := parseIPS(sampleIPS, now)
	if !ok {
		t.Fatal("IPS fixture")
	}
	a.FirewallID = 2
	b, ok := parseBlocklist(sampleBlocklist, "red0", now)
	if !ok {
		t.Fatal("blocklist fixture")
	}
	b.FirewallID = 3
	dns := dnsDetail{Time: now, Domain: "new.example", Client: "192.0.2.2", FirewallID: 3}
	for _, err := range []error{d.write([]event{e}, now), d.writeIPS([]ipsAlert{a}, now), d.writeBlocklists([]blocklistDrop{b}, now), d.writeDNS([]dnsDetail{dns}, now)} {
		if err != nil {
			t.Fatal(err)
		}
	}
	if err := d.close(); err != nil {
		t.Fatal(err)
	}
	d = testDB(t, c)
	defer d.close()
	p := historyPeriods["1h"]
	r, err := d.report(now, p)
	if err != nil || len(r.Recent) != 2 || r.Recent[0].FirewallID != 2 || r.Recent[1].FirewallID != 0 {
		t.Fatal(r, err)
	}
	i, err := d.reportIPS(now, p)
	if err != nil || len(i.Recent) != 1 || i.Recent[0].FirewallID != 2 {
		t.Fatal(i, err)
	}
	bl, err := d.reportBlocklists(now, p)
	if err != nil || len(bl.Recent) != 1 || bl.Recent[0].FirewallID != 3 {
		t.Fatal(bl, err)
	}
	details, err := d.reportDNS(now, p)
	if err != nil || len(details) != 2 || details[0].FirewallID != 3 || details[1].FirewallID != 0 {
		t.Fatal(details, err)
	}
}

func TestScopedHistoryV7MigrationAndPersistence(t *testing.T) {
	c := testHistCfg(t)
	c.dnsPrivacy = dnsPrivacy{true, true}
	d := testDB(t, c)
	now := time.Now().UTC().Truncate(time.Second)
	for _, id := range []int{0, 1, 1, 3} {
		e := histEvent(now)
		e.FirewallID = id
		a, _ := parseIPS(sampleIPS, now)
		a.FirewallID = id
		b, _ := parseBlocklist(sampleBlocklist, "red0", now)
		b.FirewallID = id
		dns := dnsDetail{Time: now, Domain: "test.example", Client: "192.0.2.1", FirewallID: id}
		for _, err := range []error{d.write([]event{e}, now), d.writeIPS([]ipsAlert{a}, now), d.writeBlocklists([]blocklistDrop{b}, now), d.writeDNS([]dnsDetail{dns}, now)} {
			if err != nil {
				t.Fatal(err)
			}
		}
	}
	minute := now.Unix() / 60
	if err := d.saveActivity(activityMinute{Minute: minute - 2, Received: 10, Matched: 5, Valid: true}, 10); err != nil {
		t.Fatal(err)
	}
	removeV8Fixture(t, d)
	if err := d.exec("PRAGMA user_version=7"); err != nil {
		t.Fatal(err)
	}
	if err := d.close(); err != nil {
		t.Fatal(err)
	}
	d = testDB(t, c)
	defer func() { d.close() }()
	for _, v := range []struct {
		id int
		n  int64
	}{{0, 4}, {1, 2}, {3, 1}, {2, 0}} {
		p := historyPeriods["1h"]
		p.firewallID = v.id
		r, err := d.report(now, p)
		if err != nil || r.Stored != v.n || r.Total != v.n || int64(len(r.Recent)) != v.n {
			t.Fatal(v, r, err)
		}
		i, err := d.reportIPS(now, p)
		if err != nil || i.Total != v.n || int64(len(i.Recent)) != v.n {
			t.Fatal(v, i, err)
		}
		b, err := d.reportBlocklists(now, p)
		if err != nil || b.Total != v.n || int64(len(b.Recent)) != v.n {
			t.Fatal(v, b, err)
		}
		dns, err := d.reportDNS(now, p)
		if err != nil || int64(len(dns)) != v.n {
			t.Fatal(v, dns, err)
		}
		rstats, err := d.statistics(context.Background(), now, p)
		if err != nil || rstats.Total != v.n || int64(rstats.Analyzed) != v.n || int64(rstats.IPS.Analyzed) != v.n || int64(rstats.Blocklists.Analyzed) != v.n || rstats.IPS.Unavailable || rstats.Blocklists.Unavailable {
			t.Fatal(v, rstats, err)
		}
		if v.id != 0 {
			for _, e := range r.Recent {
				if e.FirewallID != v.id {
					t.Fatal("mixed firewall", e)
				}
			}
			for _, e := range i.Recent {
				if e.FirewallID != v.id {
					t.Fatal("mixed IPS", e)
				}
			}
			for _, e := range b.Recent {
				if e.FirewallID != v.id {
					t.Fatal("mixed blocklists", e)
				}
			}
			for _, e := range dns {
				if e.FirewallID != v.id {
					t.Fatal("mixed DNS", e)
				}
			}
		}
	}
	// A selected minute write is part of the same transaction as the aggregate.
	row := activityMinute{Minute: minute - 1, Valid: true, DNSObserved: true, ProtectionObserved: true, Received: 7, Matched: 3, DNS: 1, IPS: 1, Blocklists: 1, Firewalls: []firewallMinute{{ID: 1, Received: 5, Matched: 2, DNS: 1}, {ID: 3, Received: 2, Matched: 1, IPS: 1, Blocklists: 1}}}
	bad := row
	bad.Firewalls = []firewallMinute{{ID: 1, Received: 1, Matched: 2}}
	if err := d.saveActivity(bad, 10); err == nil {
		t.Fatal("invalid slot minute committed")
	}
	if err := d.saveActivity(row, 10); err != nil {
		t.Fatal("aggregate not rolled back", err)
	}
	if err := d.close(); err != nil {
		t.Fatal(err)
	}
	d = testDB(t, c)
	rows, err := d.loadActivity(minute-10, 10)
	if err != nil || len(rows) != 2 || len(rows[0].Firewalls) != 2 || rows[0].Firewalls[1].ID != 3 || rows[0].Firewalls[1].IPS != 1 || len(rows[1].Firewalls) != 0 {
		t.Fatal(rows, err)
	}
	row.Minute = minute
	if err := d.saveActivity(row, 1); err != nil {
		t.Fatal(err)
	}
	rows, err = d.loadActivity(minute-10, 10)
	if err != nil || len(rows) != 1 || rows[0].Minute != minute || len(rows[0].Firewalls) != 2 {
		t.Fatal(rows, err)
	}
}
