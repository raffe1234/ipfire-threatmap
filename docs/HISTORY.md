# Local history and privacy

Patch 009 adds optional SQLite history in the same process, using the system SQLite C library (public domain). No separate database server, external API or Go module is required. Native builds need CGO and `libsqlite3-dev` (Debian/Ubuntu); `CGO_ENABLED=0` builds remain usable with history disabled. The Docker image contains the shared SQLite library. The live ring, counters, SSE and recent statistics are unchanged and reset when the receiver restarts.

## Enable history

| Setting | Default | Meaning |
| --- | --- | --- |
| `HISTORY_ENABLED` | `false` | Explicit opt-in; disabled instances do not open a database. |
| `HISTORY_DIR` | `/history` | Existing private, writable local directory. |
| `RETENTION_DAYS` | `7` | Age limit in days, 1–365. |
| `HISTORY_MAX_ROWS` | `250000` | Upper limit on stored packets, 1–1000000. |

Compose provides separate named volumes at `/history` and `/demo-history`. For a direct Docker run, mount a separate local volume or directory at `/history`, writable by UID/GID 65532, with mode 0700. Use a dedicated volume for each instance. The DB file is `live.sqlite3` or `demo.sqlite3` according to immutable source type; a mode marker in the schema rejects an incorrectly copied/renamed database. Never mount live history in a demo-only container. Do not mount the database on SMB/NFS; WAL requires local filesystem locking. Keep the root filesystem read-only. Configuration or database-open errors with history explicitly enabled fail startup rather than silently running without storage.

```sh
docker volume create threatmap-demo-history
docker run --rm --name threatmap-demo --read-only --cap-drop ALL \
  --security-opt no-new-privileges:true -e DEMO_MODE=true -e HISTORY_ENABLED=true \
  -v threatmap-demo-history:/history -p 127.0.0.1:8099:8098 ipfire-threatmap:demo
```

The demo reset button resets only session counters and the recent ring; stored synthetic history remains until expiry or explicit offline removal. Demo-only mode still never starts UDP or loads GeoIP. History is off by default for both modes.

## Storage design

Schema v1 stores only timestamp and the parsed matched-packet JSON (source IP, rule, protocol, destination port, available location metadata). No raw syslog, destination IP, MAC, packet contents or unmatched messages are stored. No historical received-message counter. Schema version and mode are validated on opening; future schema versions are rejected. There is a timestamp index and an integer rowid. The main database uses 4096-byte pages and a maximum of 65536 pages (256 MiB); WAL and shared-memory files consume additional disk space. WAL autocheckpoint is 256 pages and journal size limit is 4 MiB after checkpoint/reset; this is not a hard limit on transient WAL size. Do not allow external readers/writers while the application runs. Allow extra free disk space, particularly for large retention deletions. SQLite may reuse freed pages without shrinking the file.

A bounded queue (2048 waiting records plus a batch of at most 256) decouples ingestion from disk. Batches commit once per second or when full. Pruning runs on startup, at writes and once per minute even if idle. Age and row caps are ceilings, not guarantees of coverage; the row cap can conservatively remove extra old rows if rowids have gaps. If a batch cannot be committed (including locked/full disk), live ingestion continues, the batch is discarded, and the dashboard exposes the process-local dropped counter and write error. Recovery is attempted on subsequent writes/maintenance. Data may be lost on overflow, abrupt termination or storage failure. SIGTERM stops ingestion and drains the bounded queue before closing SQLite; allow time for shutdown. No unlimited retry queue. WAL with synchronous FULL protects committed transactions subject to filesystem/hardware guarantees.

`GET /api/live/history?period=1h|24h|7d|30d` and `/api/demo/history` (same query parameter) provide stored totals, zero-filled UTC time buckets (5 min / 1 h / 6 h / 1 d), oldest saved record, latest 20 saved packets in the selected window, total rows, size of SQLite files and storage health. The end of the rolling window is rounded to the next whole second. One report per source is admitted at a time; the browser retries on a 503 and refreshes every 15 seconds. The chart is separate from the live map and table filters. Counts describe saved matched packets, not attacks or guaranteed complete traffic. A 30-day view with 7-day retention necessarily has incomplete coverage; the oldest record is not proof of when collection began. No bulk export endpoint is provided.

## Privacy and maintenance

Source IPs and associated network metadata may be personal data. Enable storage only with an appropriate purpose, legal basis where applicable, and retention period. Keep access restricted to trusted administrators on a private LAN; the dashboard/API are unauthenticated and lack TLS. Use filesystem permissions, network access controls and storage encryption as appropriate. Never publish real logs, DB files or backups. The application does not send packet history to external services. GeoIP updates download a database, not individual packet lookups. The operator is responsible for handling applicable privacy obligations and for backup retention.

Disable history to stop collecting, but this does not remove existing data. To purge, stop the relevant container, back up only if intentionally needed, then remove the appropriate `.sqlite3`, `.sqlite3-wal` and `.sqlite3-shm` files from its dedicated volume (or remove that dedicated volume after removing the container). Do not remove the GeoIP volume. Restart with history disabled or an empty history volume. Automatic pruning uses SQLite secure_delete; this is not a guarantee of physical erasure from WAL, storage snapshots, SSDs or backups. Delete those separately under your retention policy.

For backup/restore, stop the container cleanly and copy the dedicated history directory, including any remaining WAL file. Restore all files together while stopped, with the original permissions and matching mode. Never copy just the active main DB file while writes are in progress. For maintenance, use a trusted SQLite tool offline; a stopped database can be compacted with `VACUUM` if needed and sufficient temporary disk space is available. Do not share the database with another running instance. Changing history configuration requires a restart. Existing data remains compatible with patch 008 rollback because 008 ignores `/history`.


## Combined application (010)

Live retains the settings above. In combined mode, `DEMO_HISTORY_ENABLED` (default false), `DEMO_HISTORY_DIR` (default `/demo-history`), `DEMO_RETENTION_DAYS` (default 7) and `DEMO_HISTORY_MAX_ROWS` (default 250000) configure independent synthetic history. Demo-only mode retains the 009 `HISTORY_*` settings and `/history` path; the `DEMO_*` history settings are not used in that mode. Use distinct dedicated mounts for the sources. Explicitly enabled history failures at startup fail the process; runtime queue or write errors are source-local.

Both databases retain schema v1 and the existing per-file 256 MiB main-database ceiling: combined main files may therefore reach 512 MiB, plus WAL/SHM and backup space. This is a fixed sum of two ceilings, not a dynamic shared filesystem quota. Both queues are bounded independently. Provision sufficient free disk space or disable one history source; disabling does not delete files.

For a 009 upgrade, cleanly stop both old containers and back up the complete history directories (including sidecars) offline. Mount the old live volume at `/history` and the old demo volume at `/demo-history` in the combined container, and reuse the existing live GeoIP mount. Do not mount either database into two running writers. No schema migration is required. To roll back, stop the combined container cleanly, reuse the old volumes at `/history` in the respective 009 containers, and restore an offline backup only if required. Retention pruning and newly stored rows are normal writes, so rollback of the binary does not restore a point-in-time database. Keep old images and verify backups before replacing containers.
