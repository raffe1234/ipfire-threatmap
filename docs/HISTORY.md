# Local history and privacy

ThreatMap supports optional SQLite history in the same process, using the system SQLite C library (public domain). No separate database server, external API or Go module is required. Native builds need CGO and `libsqlite3-dev` (Debian/Ubuntu); `CGO_ENABLED=0` builds remain usable with history disabled. The Docker image contains the shared SQLite library. The live ring, counters, SSE and recent statistics are unchanged and reset when the receiver restarts.

Live history supports numbered firewall slots and combined views; Demo has
separate storage and never contributes to Live totals. Historical records
without a known slot remain combined-only where applicable. Saved display
profiles and rotations are independent of history and persist in the data volume at `/data`;
keep it alongside both history volumes when migrating or backing up. See the
[user guide](USER-GUIDE.md#data--storage).

## Enable history

| Setting | Default | Meaning |
| --- | --- | --- |
| `HISTORY_ENABLED` | `false` | Explicit opt-in; disabled instances do not open a database. |
| `HISTORY_DIR` | `/history` | Existing private, writable local directory. |
| `RETENTION_DAYS` | `7` | Age limit in days, 1–365. |
| `HISTORY_MAX_ROWS` | `250000` | Upper limit on stored packets, 1–1000000. |

Compose provides separate named volumes at `/history` and `/demo-history`. For a direct Docker run, mount a separate local volume or directory at `/history`, writable by UID/GID 65532, with mode 0700. Use a dedicated volume for each instance. The DB file is `live.sqlite3` or `demo.sqlite3` according to immutable source type; a mode marker in the schema rejects an incorrectly copied/renamed database. Never mount live history in a demo-only container. Do not mount the database on SMB/NFS; WAL requires local filesystem locking. Each SQLite connection enables defensive mode, disables trusted schemas before any query, and rejects attached databases. Do not open or restore history files from untrusted sources; the connection settings do not make a malicious database safe. Keep the root filesystem read-only. Configuration or database-open errors with history explicitly enabled fail startup rather than silently running without storage.

```sh
docker volume create threatmap-demo-history
docker run --rm --name threatmap-demo --read-only --cap-drop ALL \
  --security-opt no-new-privileges:true -e DEMO_MODE=true -e HISTORY_ENABLED=true \
  -v threatmap-demo-history:/history -p 127.0.0.1:8099:8098 ghcr.io/raffe1234/ipfire-threatmap:1.17.2
```

The demo reset button resets only session counters and the recent ring; stored synthetic history remains until expiry or explicit offline removal. Demo-only mode still never starts UDP or loads GeoIP. History is off by default for both modes.

## Storage design

The packet table stores timestamp and the parsed matched-packet JSON (source IP, rule, protocol, destination port, available location metadata). No raw syslog, destination IP, MAC, packet contents or unmatched messages are stored in the packet table. IPS and blocklist records separately store both endpoint addresses. A separate aggregate table stores only completed-minute received and matched counts (no raw unmatched messages). Schema version and mode are validated on opening; future schema versions are rejected. There is a timestamp index and an integer rowid. The main database uses 4096-byte pages and a maximum of 65536 pages (256 MiB); WAL and shared-memory files consume additional disk space. WAL autocheckpoint is 256 pages and journal size limit is 4 MiB after checkpoint/reset; this is not a hard limit on transient WAL size. Do not allow external readers/writers while the application runs. Allow extra free disk space, particularly for large retention deletions. SQLite may reuse freed pages without shrinking the file.

A bounded queue (2048 waiting records plus a batch of at most 256) decouples ingestion from disk. Batches commit once per second or when full. Pruning runs on startup, at writes and once per minute even if idle. Age and row caps are ceilings, not guarantees of coverage; the row cap can conservatively remove extra old rows if rowids have gaps. If a batch cannot be committed (including locked/full disk), live ingestion continues, the batch is discarded, and the dashboard exposes the process-local dropped counter and write error. Recovery is attempted on subsequent writes/maintenance. Data may be lost on overflow, abrupt termination or storage failure. SIGTERM stops ingestion and drains the bounded queue before closing SQLite; allow time for shutdown. No unlimited retry queue. WAL with synchronous FULL protects committed transactions subject to filesystem/hardware guarantees.

`GET /api/live/history?period=1h|24h|7d|30d` and `/api/demo/history` (same query parameter) provide stored totals, zero-filled UTC time buckets (5 min / 1 h / 6 h / 1 d), oldest saved record, latest 20 saved packets in the selected window, total rows, size of SQLite files and storage health. The end of the rolling window is rounded to the next whole second. One report per source is admitted at a time; the browser retries on a 503 and refreshes every 15 seconds. The chart is separate from the live map and table filters. Counts describe saved matched packets, not attacks or guaranteed complete traffic. A 30-day view with 7-day retention necessarily has incomplete coverage; the oldest record is not proof of when collection began. No bulk export endpoint is provided.

## Privacy and maintenance

Use a private local directory with no symbolic links in its path. Keep the database and any `-wal`, `-shm` and `-journal` files private to the container user (mode `0600`). No other process should write to this directory. The startup checks assume a trusted volume and do not protect against concurrent changes by another local user. Native CGO builds need SQLite headers with `SQLITE_OPEN_NOFOLLOW` support.

If startup reports recovery files without a database, stop the container and verify the volume mount. Preserve all remaining files together. Restore a consistent backup to a separate private directory if necessary. Never discard a WAL file to force a restart. A valid database with private recovery files can still use normal SQLite recovery.

Settings and the history panel report the approximate combined file size. The API omits `bytes` when the main file is missing or the file checks fail. The UI shows “Unavailable”. A missing optional file contributes zero bytes. This estimate does not measure free disk space or verify database integrity.

Source IPs and associated network metadata may be personal data. Enable storage only with an appropriate purpose, legal basis where applicable, and retention period. Keep the instance on a trusted LAN. Viewers can read history without signing in even when an Admin password is configured. HTTP is the default. HTTPS is optional with an operator-provided certificate. Use filesystem permissions, network access controls and storage encryption as appropriate. Never publish real logs, DB files or backups. The application does not send packet history to external services. GeoIP updates download a database, not individual packet lookups. The operator is responsible for handling applicable privacy obligations and for backup retention.

Disable history to stop collecting, but this does not remove existing data. To purge, stop the relevant container, back up only if intentionally needed, then remove the appropriate `.sqlite3`, `.sqlite3-wal` and `.sqlite3-shm` files from its dedicated volume (or remove that dedicated volume after removing the container). Do not remove the GeoIP volume. Restart with history disabled or an empty history volume. Automatic pruning uses SQLite secure_delete; this is not a guarantee of physical erasure from WAL, storage snapshots, SSDs or backups. Delete those separately under your retention policy.

For backup/restore, stop the container cleanly and copy the dedicated history directory, including any remaining WAL file. Restore all files together while stopped, with the original permissions and matching mode. Never copy just the active main DB file while writes are in progress. For maintenance, use a trusted SQLite tool offline; a stopped database can be compacted with `VACUUM` if needed and sufficient temporary disk space is available. Do not share the database with another running instance. Recreate the container to change history environment variables.

### Example: backup, restore and rollback with Compose

This procedure was exercised on Debian 13 with 012l and the compatible 012k
binary. Use it with a trusted, local Docker engine. Commands assume the stock
Compose file, project name `ipfire-threatmap`, default named volumes, a
running service and a fresh backup directory. If your project or volumes
have different names, inspect the running container's mounts and adapt
the names before proceeding. Never run these commands against unrelated
volumes. Where Docker requires it, prefix Docker commands with `sudo`.

First pause Demo if running, check your saved counts and write health in
Settings → Data & Storage, and allow pending writes to finish. Record the
running image ID (not just the tag), and tag **that exact image** for
rollback. Replace `IMAGE_ID` in the following example with the ID printed
by the first command. Keep the matching Compose file, private configuration,
and image; optionally retain a local image archive for disaster recovery.

```sh
docker inspect ipfire-threatmap-threatmap-1 --format '{{.Image}}'
docker image tag IMAGE_ID ipfire-threatmap:backup-1
docker inspect ipfire-threatmap-threatmap-1 --format '{{json .Mounts}}'
```

Check that the mounts are the intended data, Live and Demo volumes. From
the existing project directory, create a **new** private backup directory.
If it already exists, choose another name rather than overwriting a backup.
Copy any separately mounted certificates, password files and local override
files to appropriately protected storage too; the volume archive does not
include them.

```sh
mkdir -m 700 "$HOME/threatmap-backup"
umask 077
cp -p .env "$HOME/threatmap-backup/"
chmod 600 "$HOME/threatmap-backup/.env"
cp compose.yaml "$HOME/threatmap-backup/"
docker compose -p ipfire-threatmap stop
```

Once all writers have stopped, archive the complete three directories using
the saved image and read-only mounts. Root is used only by the temporary
offline archive helper to preserve ownership and modes; the running
ThreatMap service stays unprivileged.

```sh
docker run --rm --network none --read-only --user 0:0 \
  --entrypoint /bin/tar \
  -v ipfire-threatmap_threatmap-data:/data:ro \
  -v ipfire-threatmap_threatmap-history:/history:ro \
  -v ipfire-threatmap_threatmap-demo-history:/demo-history:ro \
  ipfire-threatmap:backup-1 -C / -cpf - data history demo-history \
  > "$HOME/threatmap-backup/volumes.tar"
```

Check that the archive command succeeded before continuing. From the backup
directory, record and verify checksums, and list the archive contents.
Expect the enabled source-specific databases, GeoIP data if downloaded,
and any remaining SQLite recovery files. Preserve the entire archive and
checksums securely, away from public repositories.

```sh
cd "$HOME/threatmap-backup"
sha256sum volumes.tar .env compose.yaml > SHA256SUMS
sha256sum -c SHA256SUMS
tar -tf volumes.tar
```

Only restore a backup from a trusted source you control. Checksums detect
accidental changes, not malicious replacements. Check that the **new**
volume names below are not already used (`docker volume ls`). If any
exist, select different names; do not overwrite existing data. The old
installation stays stopped, with its volumes intact.

```sh
docker volume create threatmap-restored-data
docker volume create threatmap-restored-history
docker volume create threatmap-restored-demo-history

docker run --rm -i --network none --read-only --user 0:0 \
  --entrypoint /bin/tar \
  -v threatmap-restored-data:/data \
  -v threatmap-restored-history:/history \
  -v threatmap-restored-demo-history:/demo-history \
  ipfire-threatmap:backup-1 --numeric-owner -xpf - -C / < volumes.tar

docker run --rm -i --network none --read-only --user 0:0 \
  --entrypoint /bin/tar \
  -v threatmap-restored-data:/data:ro \
  -v threatmap-restored-history:/history:ro \
  -v threatmap-restored-demo-history:/demo-history:ro \
  ipfire-threatmap:backup-1 --numeric-owner -df - -C / < volumes.tar
```

The comparison should succeed without reporting differences. If extraction
or comparison fails, stop and investigate before starting any application.

Create `recovery.yaml` in the private backup directory:

```yaml
services:
  threatmap:
    image: ipfire-threatmap:backup-1
    pull_policy: never

volumes:
  threatmap-data:
    external: true
    name: threatmap-restored-data
  threatmap-history:
    external: true
    name: threatmap-restored-history
  threatmap-demo-history:
    external: true
    name: threatmap-restored-demo-history
```

Return to the original source checkout (or a matching clean checkout);
do not use the private backup directory as a Docker build context. Check
that its Compose file matches the saved copy before starting with the
saved configuration. For a custom installation, also restore the matching
overrides and required bind mounts, checking all host paths, ports, IP
addresses and file access. Do not start a second listener on the same
host ports or attach a volume to two running writers.

```sh
cmp compose.yaml "$HOME/threatmap-backup/compose.yaml"
```

If the comparison succeeds:

```sh
docker compose -p threatmap-recovery --env-file "$HOME/threatmap-backup/.env" \
  -f compose.yaml -f "$HOME/threatmap-backup/recovery.yaml" config --quiet

docker compose -p threatmap-recovery --env-file "$HOME/threatmap-backup/.env" \
  -f compose.yaml -f "$HOME/threatmap-backup/recovery.yaml" up -d --no-build

docker compose -p threatmap-recovery --env-file "$HOME/threatmap-backup/.env" \
  -f compose.yaml -f "$HOME/threatmap-backup/recovery.yaml" logs --tail=30
```

Wait for the HTTP listener, check `/healthz` at the configured address,
check the signed GeoIP database and compare both history sources with the
pre-backup counts (within the same retention window). Check that new events
can be written and that both sources remain separate.

For a **binary rollback**, stop the service cleanly, select its exact
previous saved image in the private recovery override and recreate it
with `up -d --no-build`. Reuse a database only if its schema is known to
be compatible with that image. If not, restore the previous image and
its matching pre-upgrade backup into separate volumes; this loses access
to later collected rows in that restored copy. Do not delete the newer
volumes. Snapshot restore and binary rollback are different operations.

The test on 012l restored all three volumes, compared the archive contents,
read both history databases on 012l and 012k, added a new Live record on
012k, and upgraded to 012l without losing either source's history. This
does not establish compatibility across unrelated schema versions, other
storage drivers or future releases.

## Combined application (010)

Live retains the settings above. In combined mode, `DEMO_HISTORY_ENABLED` (default false), `DEMO_HISTORY_DIR` (default `/demo-history`), `DEMO_RETENTION_DAYS` (default 7) and `DEMO_HISTORY_MAX_ROWS` (default 250000) configure independent synthetic history. Demo-only mode retains the 009 `HISTORY_*` settings and `/history` path; the `DEMO_*` history settings are not used in that mode. Use distinct dedicated mounts for the sources. Explicitly enabled history failures at startup fail the process; runtime queue or write errors are source-local.

Both databases use schema v8 (015b) and the existing per-file 256 MiB main-database ceiling: combined main files may therefore reach 512 MiB, plus WAL/SHM and backup space. This is a fixed sum of two ceilings, not a dynamic shared filesystem quota. Queues are bounded independently per record family and source. Provision sufficient free disk space or disable one history source; disabling does not delete files.

For the original 009 to 010 upgrade (both schema v1), cleanly stop both old containers and back up the complete history directories (including sidecars) offline. Mount the old live volume at `/history` and the old demo volume at `/demo-history` in the combined container, and reuse the existing live GeoIP mount. Do not mount either database into two running writers. No schema migration was required for that upgrade. To roll back from schema v1, stop the combined container cleanly, reuse the old volumes at `/history` in the respective 009 containers, and restore an offline backup only if required. Retention pruning and newly stored rows are normal writes, so rollback of the binary does not restore a point-in-time database. Keep old images and verify backups before replacing containers.


## Activity counters (010b.1)

`GET /api/live/activity?period=1h|24h|7d` and `/api/demo/activity` expose totals and observed seconds for completed UTC minutes only. The period ends at the beginning of the current UTC minute. A missing minute is not a zero: the startup minute, incomplete shutdown minute, interrupted observations (heartbeat gap over three seconds or clock step), and time before this patch are excluded. The process samples once per second, independently of browser connections. Counters reflect messages accepted by the receiver and matching parsed drops, not all network traffic, all firewall events, or unique attacks. A paused demo is observed zero; reset changes the session counters but not activity. The average divides counts by observed seconds, never by unobserved time; the last completed minute is shown separately. Partial trend buckets show observed counts, not extrapolated totals.

Each source retains at most 10,080 minute slots (7 days) in memory, or fewer if its configured history retention is shorter. When packet history is disabled, aggregate activity remains in memory and is lost on restart. When enabled, completed minute rows share the existing source-specific SQLite database, page ceiling and retention policy; aggregate rows are independent of the packet row cap. Up to eight completed minutes may be queued per source plus one in flight. Disk failures or queue loss are reported separately from packet history errors; activity remains available in memory until expiry, but unsaved minutes are missing after a restart. No per-message disk writes or raw unmatched logs are added. Clock steps invalidate the interrupted minute; timestamped completed rows are not overwritten on a backward clock step. A clock moved backwards may delay new observations until the prior high-water minute has passed.

The 010b.1 upgrade adds `activity_minutes` and changes `PRAGMA user_version` from 1 to 2 in a transaction after checking database identity. Old matched records remain intact; no received counts are backfilled. Older history binaries reject schema v2. Stop all writers and back up the entire existing source directories before migrating if retaining their contents matters. For development testing, use new dedicated history volumes and keep the old volumes untouched for rollback. To revert after an in-place migration, use the original offline v1 backup or new empty volumes; do not run the old binary on a v2 database or share a live database between containers.

## Period statistics (010b.2)

The Stored history panel automatically calculates a separate snapshot of top countries, source IPs, ASNs, organizations, network prefixes, destination ports, rules and protocols, plus distinct source IP/country counts and unknown-country counts. The existing history period (1h/24h/7d/30d) applies; the recent 100-packet statistics, map and table filters are unchanged. The existing history chart continues to show all saved records in the period.

`GET /api/live/statistics?period=1h|24h|7d|30d` and `/api/demo/statistics` report the exact number of saved rows in the selected rolling window, and analyze at most the newest 10,000 rows (ordered by timestamp and row ID). Each top list returns at most five groups, sorted by descending count then ascending key. Unknown values have an empty key. A capped result is explicitly labeled as a subset, never extrapolated to the full window. The oldest analyzed timestamp is not proof of collection coverage. Organizations are grouped by their stored name, ASNs by number; neither is an attribution of an attacker. TCP/UDP ports are combined; other protocols fall into the no-port group. Counts and rankings refer to stored GeoIP metadata, not current lookups.

Calculation starts after the first successful history report, repeats at the source-specific browser preference (15 seconds to 24 hours, default five minutes), and restarts on period change or return to a visible tab. No manual control, SSE integration or background server job. Each open visible dashboard schedules its own requests; the interval starts after completion. Transient errors retain the last successful snapshot with an explicit stale notice and retry after at most one minute. The existing per-source history query gate also protects statistics; a busy database returns 503 rather than queueing another calculation. The scan checks a two-second context budget between rows; SQLite's index count and an individual SQLite operation are not hard-interrupted by that check. The existing write queue remains bounded and may lose records during heavy concurrent disk activity. Results are source-specific and cleared on period change. No new dependencies, database writes, indexes or schema changes; schema v2 remains compatible with 010b.1.

## IPS alerts (011)

Schema v3 adds `ips_alerts` and its timestamp index transactionally after verifying the source identity; schema v1 first upgrades to v2 as before. Existing packet and activity tables are unchanged. No historical IPS records are inferred or imported. Older 010c binaries reject v3. Stop all writers and back up the complete history directories before an in-place migration, or use new dedicated volumes and keep the old volumes intact. Rollback uses the original v2 backup/volumes, never a v3 file with 010c.

IPS stores only bounded parsed fields (including both IP endpoints, signature and classification, receipt time, action, protocol-specific details and, when available, direction, external peer and local GeoIP metadata); no raw syslog, packet content or independent verdict. As with packet history, keep files private and the unauthenticated UI on a trusted LAN. Disabling history disables packet, IPS and blocklist persistence; session buffers remain.

IPS has an independent 128-alert queue and 128-alert write batch per source. The existing writer and mutex serialize transactions, with separate pending, dropped and error counters. Retention uses the configured history days and the smaller of 10,000 alerts and HISTORY_MAX_ROWS per source. All tables and activity share the same 256 MiB main-file ceiling; heavy disk use or a full database can affect all despite separate queues. WAL/SHM are additional. Deletion by retention/row ceiling is not a write failure. No data loss guarantee over UDP.

The existing history endpoint includes saved IPS counts and blocked-action counts, time buckets and newest 20 records for its selected period. The statistics endpoint adds top-five signature, GID:SID, classification, priority, action, direction, external peer and peer country groups for up to 10,000 saved alerts, under the existing shared two-second scan budget and gate. The same browser refresh interval applies, and no new polls or SSE connection are added. Counts describe saved/received alerts, not complete firewall coverage.

Protected-network settings apply only to new alerts. Existing v3 records retain their original unknown direction and missing peer/location metadata; the saved rankings show unknown groups for missing values. No migration or database reset is required for the direction correction within 011.


## IP Address Blocklists (011a)

Schema v4 adds `blocklist_drops(id,ts,payload)` and `blocklist_drops_ts(ts,id)` in one transaction after source identity verification. Existing packet, activity and IPS data are unchanged except normal configured retention pruning. There is no import/backfill. The older 011 binaries reject v4. Before upgrading, stop all writers and back up the complete source-specific history directories with their original permissions and SQLite sidecars, or copy to new dedicated volumes and retain the original v3 volumes. Roll back using the original v3 image and v3 volumes/backup; never attach a v4 file to 011. Keep Live and Demo directories separate and do not attach either to simultaneous writers. A rollback to a v3 copy does not include events collected later in v4.

The new table stores bounded parsed list identity, receipt time, IPv4 source/destination, input/output interfaces, protocol and any supported numeric port or ICMP fields, direction, WAN-facing peer and eligible local GeoIP metadata. Raw syslog, MAC, packet contents and list contents are not stored. Apply the same privacy policy as for IPS: both endpoints may be sensitive, so keep the unauthenticated interface and database private. No deduplication or retrospective location/direction classification.

Each source has a 128-drop queue and a 128-drop batch, with independent pending, dropped and write-error counters. The existing asynchronous writer serializes transactions. Retention uses the configured history days and the smaller of 10,000 rows and the configured maximum; all tables share the existing 256 MiB main-database ceiling plus WAL/SHM overhead. Deletion by retention/row ceiling is not a write failure. No additional connection, timer or storage dependency.

The existing history response adds `blocklists` with counts, time buckets and the newest 20 records in the selected window; the statistics response adds bounded top-five list/direction/peer/country/ASN rankings of at most 10,000 saved blocklist drops. The existing query gate and shared two-second statistics budget apply. If the budget is exhausted or a family query fails, that family's rankings are unavailable rather than reported as zero. The same browser refresh interval applies. Saved records are not all IPFire blocked packets: LOG is selective/rate-limited, UDP and history may lose records, and coverage begins only at collection. Demo reset clears the synthetic session ring, not history.


## DNS Firewall (011b)

Schema v5 adds `dns_minutes(minute,hits)` and `dns_details(id,ts,domain,client)` plus a timestamp index, in one transaction. v4 and older supported schemas migrate without DNS backfill. Pre-011b `activity_minutes` rows have no corresponding DNS observation and are not counted as zero DNS hits. The minute row and activity row are saved atomically via the existing activity queue (eight completed minutes plus one in flight). Retention is min(10,080 minutes, configured days × 1,440); reports include valid completed minutes only, also available in memory without history. All accepted matching logs count towards the session total, including the first/current incomplete minute. A crash or interrupted minute can leave the aggregate history incomplete; no retrospective reconstruction from optional detail rows.

By default Live saves no domain or client data. Independent `DNS_DOMAIN_DETAILS` and `DNS_CLIENT_DETAILS` opt-ins control the corresponding field in the recent ring (100), detail queue and batch (128 each), optional detail table and API. The detail table retains at most min(10,000, configured max rows) rows for the configured retention days and shared 256 MiB main-file ceiling. The latest 20 saved details in the selected history period are independent of aggregate minute totals. No raw datagrams are stored. Turning off detail fields prevents new writes of those fields and masks the corresponding saved columns in API responses; it does not securely erase older rows, WAL, backups or browser copies. Old rows age out under the configured retention. For intentional deletion use the documented offline history maintenance procedure. Demo history remains separate and uses only fictional metadata. Opt-in raw relay is unaffected.

Older 011a binaries reject schema v5. Stop writers and back up the complete source-specific directories/volumes before normal upgrades, including SQLite sidecars and permissions. Roll back to 011a using an unchanged v4 backup/volume; v5 data collected later will not appear in that rollback. New installations via Compose create their named volumes and schema automatically. Never attach a database to two simultaneous writers.

### 011d — Security Overview activity

Schema v6 adds `protection_minutes(minute,ips,blocklists)` in a transaction after checking database identity. It is joined to the existing completed activity minutes; missing pre-011d rows are not observed zeroes. IPS alerts and logged blocklist drops are separate counts, with their own shared observation denominator. The new row is committed atomically with activity and DNS rows using the same queue, retention and disk ceiling. No event backfill. The activity API includes family totals, last minute, bucket counts, coverage and at most three latest retained observed DNS minutes; the latter can fall outside the selected activity window and are labelled separately.

Older 011b.1 binaries reject schema v6. Keep the prior volumes intact for rollback during development. For an in-place upgrade, stop all writers and back up the complete source-specific history directories offline; rollback uses the original v5 backup, not the upgraded database. Compose continues using named volumes.

History and stored statistics are fetched only while at least one relevant detail section is open and the page is visible. Statistics are not fetched for DNS-only expansion. The existing shared source-specific report and query gate remain; no extra per-family network requests.


## Schema v7 (015a)

A transactional migration adds an integer firewall_id column to DNS
detail rows (0 through 10); existing DNS detail rows default to 0.
New live packet, IPS and blocklist records include firewall_id in their
existing JSON payload. Old live records without attribution stay unknown
rather than being assigned to any firewall. Demo records have no firewall
identity. All activity/minute history is still combined Live; separate
per-firewall period counters will begin with a future patch, with no
retroactive reconstruction from incomplete details. DNS detail privacy
and the existing row and file ceilings remain unchanged.

The migration preserves existing records and needs no manual import or
new volume. Stop the previous container before attaching the volumes to
the new one. A v6 binary cannot open a v7 database; if rollback is needed,
use an unchanged v6 backup or fresh volumes, not a migrated database.


## Schema v8 (015b)

The migration adds checked slot columns and partial composite indexes to
Live packet, IPS, blocklist and DNS detail queries. Existing v7 JSON
identities are copied to the indexed columns without changing the original
records. Older records with no slot (or slot 0) remain in combined Live
history only. Demo stays in its own file. The API filters before counting,
ranking or applying recent-record limits.

New completed minute rows record received, matched, DNS, IPS and blocklist
counts for every configured slot, in the same transaction as combined
activity. The old combined minute rows are not split or inferred from
incomplete event details. Individual minute coverage starts after upgrade
and distinguishes a fully observed zero minute from unavailable coverage.
Coverage describes the receiver, not whether a firewall was reachable.
The existing retention and file ceilings apply to the shared Live file;
there is no extra history database, per-slot quota or writer.

Use GET /api/live/0/{events,stream,history,statistics,activity} for combined
Live (the unnumbered paths still work); replace 0 with a configured slot ID
(1–10) for individual reports. The period query and existing limits remain
unchanged. Nonexistent slots return 404. Demo URLs are unchanged.
Individual history/activity responses include firewall_id and shared_storage;
queue, dropped-record, loss, write-error and file-size diagnostics describe
shared Live storage, not an individual firewall. Stored/period record
counts and recent records are selected by slot. Statistics use the same
shared query gate and per-family analysis limits after selection.

Upgrade in place with the previous container stopped. No manual import or
new volume is required. The v7 binary cannot open a migrated v8 database.
Keep slot IDs stable across changes; old records are not reassigned.


### Read-only root migration (015b-fix1)

The first v8 migration may need more temporary sorter/journal space on a
populated v7 database than on a fresh installation. Temporarily select
SQLite in-memory storage for that migration only; keep the actual database
and its durable WAL on the existing local history volume, and restore the
normal SQLite setting afterward. This can temporarily increase memory use
at startup and needs no writable /tmp, additional mount or schema change.
A failed transactional migration can be retried after upgrade; do not
delete the existing history or its recovery files. Native CI exercises
migration of a populated v7 database with a read-only container root.
