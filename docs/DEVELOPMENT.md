# Development preview

This is a development-preview receiver and geographic threat map. It has no external Go module dependencies, optional local persistence, and retains the last 100 matching packets in the recent-event ring. Its counters reset on restart. It accepts UDP syslog only from the configured firewall LAN IP (source address filtering is not authentication). It currently matches kernel/klogd DROP_INPUT, DROP_FORWARD and DROP_HOSTILE records on the configured WAN interface (default red0). Both timestamped legacy syslog and compact forwarded messages such as `<4>kernel: DROP_INPUT ...` are accepted. Full RFC5424 parsing, other block types and Suricata alerts are not yet supported. Private/local IPs are filtered, but not every special-purpose IP range is excluded yet.

## Run on a trusted LAN

Install Docker with Compose. In the repository directory, set the actual addresses:

```sh
export THREATMAP_IP=192.168.1.10
export IPFIRE_IP=192.168.1.1
docker compose up -d --build
```

`THREATMAP_IP` is the Compose host bind address, not the container or firewall address. Both published ports require an explicit address.

Open `http://192.168.1.10:8098`. In IPFire, enable remote logging under Logs > Log Settings and use the Docker host LAN address. IPFire sends UDP syslog on port 514. Enable firewall logging for dropped input/forward packets if required. If port 514 is already occupied on the host, stop and resolve the conflict before proceeding. The host must preserve the UDP sender address through Docker networking. QNAP Qnet with a separate container IP has been verified; see below.

Keep both ports restricted to trusted LAN hosts; restrict UDP 514 to IPFire at the network firewall as well. The development web interface is unauthenticated and must not be exposed to the internet or untrusted clients. Do not publish actual firewall logs. No raw syslog or destination addresses are stored.

## Tests

CI runs gofmt, go vet, Go tests with the race detector, and a Docker build. Actual IPFire and QNAP integration must be tested separately.

## Optional native IPFire Location (004a)

The Docker image dynamically links libloc from IPFire's signed Debian package repository (minimum 0.9.19) (LGPL-2.1-or-later). It includes the official public verification key from the `location` package but not Python or the database. IPFire Location data is CC BY-SA 4.0 (IPFire Project, https://location.ipfire.org/). The library package copyright and license notices are retained in the runtime image. The corresponding library source is available from https://www.ipfire.org/location/install; the shared library can be replaced by a compatible version. ThreatMap's own code is AGPL-3.0-or-later from patch 007-license onward; see [LICENSES.md](LICENSES.md).

Download and decompress the official database outside the repository. Mount it read-only and set `GEOIP_FILE=/geoip/location.db`. Without this variable and with automatic updates disabled the application behaves as before. If set but the database cannot be opened or verified, startup fails explicitly. Do not edit or truncate a mapped file in place. For this manual mode set GEOIP_AUTO_UPDATE=false; replace the file outside the container and recreate the container to load it.

For normal Compose installations, add a local override file (do not commit paths specific to your machine):

```yaml
services:
  threatmap:
    environment:
      GEOIP_AUTO_UPDATE: "false"
      GEOIP_FILE: /geoip/location.db
    volumes:
      - ./path-to-db/location.db:/geoip/location.db:ro
```

On QNAP installations with a pre-existing Qnet network, the same image can be built with `docker build --network=host -t ipfire-threatmap-threatmap .` if the build network cannot resolve Debian mirrors. Use the existing Qnet network and an unused static address; mount the database and set the environment variable as above. No changes to IPFire are required.

Offline verification before deployment: run the image with `--network none`, a read-only database mount, `GEOIP_FILE`, and the argument `--check-geoip 8.8.8.8 2001:4860:4860::8888`. The command exits after printing database status and lookup results. Native tests run in the Docker `test` stage; pure Go tests can run without libloc. CI also checks a signed public database in the final image. Country/ASN data is approximate; a hostile database flag is distinct from the firewall's DROP_HOSTILE rule. The API adds optional `location` to matching events and `geoip` metadata to the snapshot.

## Recent event display

The dashboard shows 10 rows by default. In Settings, choose 1, 3, 5, 10, 25, 50, or 100 recent event rows for Live or Demo; the preference is saved locally in the browser when local storage is available. The API, receiver counters and in-memory capacity of 100 events are unchanged.

## libloc compatibility

The Docker build requires libloc 0.9.19 or newer to avoid the known lookup backtracking defect in 0.9.18. The upstream IPFire APT repository is scoped to its published signing key, and the final image uses the same package version as the build stage. The CI smoke test still requires both IPv4 and IPv6 lookups from the signed database. See https://www.ipfire.org/location/install for upstream package and source information. Automatic updates are described below.


## Automatic GeoIP updates (004b)

Compose enables automatic updates by default and provides a named volume at `/data`. Direct `docker run` is opt-in (`GEOIP_AUTO_UPDATE=true`). The default managed file is `/data/location.db`; `GEOIP_FILE` can override it, but its parent directory must be writable by UID/GID 65532 and must not be a single-file bind mount. Keep the rest of the root filesystem read-only. Use one container per data volume. On NAS bind mounts, prepare a dedicated directory and set its ownership to 65532:65532 (do not change shared directory ownership). Seed it with a previously verified database if desired. Set `GEOIP_AUTO_UPDATE=false` for an entirely offline installation.

The receiver starts immediately even when no database is available in automatic mode. A background check starts at launch and every `GEOIP_UPDATE_INTERVAL` (default `168h`; allowed `1h`–`720h`). Failures retry after an hour. Each check downloads the official HTTPS compressed database (no source IPs are sent), with time and size limits and a bounded xz decompressor. It opens and verifies a temporary candidate using libloc and the bundled key, rejects an older signed version, and atomically renames a newer candidate into place. The active database handle is swapped under a lock; existing enriched events remain unchanged. A failure keeps the last verified database. The database survives container recreation; check timestamps are in memory and a new check runs on startup. A missing or invalid existing file is reported and recovered by downloading, if possible. No Python, cron, extra container or per-IP network requests. Allow outbound HTTPS and DNS if automatic updates are enabled. Database data is CC BY-SA 4.0, IPFire Project.

## Live world map (005)

Choose a destination country in the dashboard. The choice, animation preference and table row limit are browser-local settings. The map highlights countries from the most recent 100 retained events independently of the visible table row count. New events from each live snapshot produce colored arcs, capped at 20 active arcs; the first snapshot is not replayed. Unknown locations are counted but not plotted. Use zoom controls and drag when zoomed, reset, or fullscreen (where supported). Reduced-motion preferences disable animations. The map needs no external requests. See [MAP-DATA.md](MAP-DATA.md) for map provenance and limitations. Run `node --test tests/*.test.cjs` for frontend logic tests.


## Enhanced map animations (010a)

Short connections use a quadratic Bezier with a perpendicular midpoint rise of 40 map units, growing with distance up to 90 units where the map bounds allow. These are SVG units, not screen pixels; zoom scales the drawing. The bend normally points upward (rightward for vertical chords), but turns inward when space is limited. Coincident or nearly coincident points use a larger cubic teardrop with separate outgoing and returning tangents. The loop rotates inward near edges and corners. All control points remain inside the 1000 × 500 world map, although zoom/pan can naturally crop a connection. Antimeridian connections intentionally use the displayed chord across the map, not a wrapped or geographic route.

New events travel from source to destination over 1.8 seconds and trigger a single 650 ms arrival pulse. The destination marker remains static between events. Each event group expires after 4.2 seconds; at most 20 groups exist per view (four drawing elements per group). Excess events may not be animated, without changing counters or history. Turning animation off, changing the destination, resetting a source, hiding the tab or leaving the page clears active motion. Updates received while hidden still establish the snapshot baseline; they are not replayed by the map. Reduced-motion mode retains static markers and statistics. No new dependencies, backend settings or data migrations are required.

Visual acceptance: in Demo select Germany as both source and destination; then test Poland to Germany, France to Germany, Australia to Germany and Japan to the United States. Verify travel direction, arrival, zoom/pan/reset, fullscreen, burst mode, animation off and reduced motion. Check that the DEMO marker remains visible and that Live is unaffected. Settings for animation intensity and height are deferred to a later patch.

## Live updates via Server-Sent Events (006)

`GET /api/events` retains its existing JSON snapshot format. `GET /api/stream` sends a `text/event-stream` response, with an initial `snapshot-v1` named event followed by changed snapshots. Each `data:` field contains the same JSON object as `/api/events` (received and total counters, newest-first events, GeoIP status). The event name versions the wire format. There is no replay cursor or `Last-Event-ID` support.

A shared publisher checks for changes every 200 ms while clients are connected. It encodes each changed snapshot once and shares it with up to 16 live clients; each client has at most one pending frame, replaced by the latest snapshot. Slow clients do not block packet reception. Non-matching syslog messages and GeoIP-only changes also trigger updates. Idle connections receive a comment heartbeat every 15 seconds. Each stream write/flush has a five-second deadline, while the existing ten-second HTTP write timeout remains in effect for other endpoints. A client beyond the limit receives HTTP 503. Proxies must permit streaming and disable buffering.

The browser uses one EventSource and its native reconnect behavior. Each connection starts a new baseline without animating retained events. Within a connection, the matched-packet total determines how many newest retained events are new, even for identical packet fields. Updates with unchanged totals do not redraw the table/map. The ring still holds only 100 events and animations are capped at 20; UDP and SSE snapshots are not lossless history. If a browser lacks EventSource or the stream enters a terminal error state, the page uses sequential two-second JSON polling until reloaded; transient SSE errors use native reconnect instead. Polling resets after a failed request, decreasing counters, demo reset or a changed source session ID (010). Closing/navigating away cancels the transport. The UI/API remain unauthenticated: trusted LAN only.

To verify an open stream locally, run `curl -Ns --max-time 25 http://localhost:8098/api/stream` (exit 28 is expected for an open stream). Look for the initial snapshot, changed counters and heartbeats; confirm that the connection remains open beyond ten seconds. Check two browser tabs, reconnect, map direction and saved display preferences. Go tests cover streaming, client limits, coalescing, GeoIP-only updates, cancellation and write-timeout regression; Node tests cover the browser transport logic. Real browser and native deployment tests remain necessary.

## Recent statistics and packet details (007)

The dashboard computes statistics in the browser from the existing snapshot of up to 100 newest matched packets. The recent-statistics feature needs no additional backend state, API fields, dependencies, storage or external requests. The two receiver counters still cover the current process lifetime; the statistics are not hourly, daily or lifetime totals. A restart clears the ring and counters. Duplicate packets count individually; distinct IPs and known countries count unique values. Unknown countries are excluded from the distinct-country count and counted separately. Top lists show up to five groups, sorted by descending packet count with deterministic key-based ties; missing values form their own group. ASNs group by number, using the newest available organization name, and destination ports combine TCP/UDP; protocols without a port share the no-port bucket.

The country, rule, protocol and destination-port filters combine with AND and affect only the recent-event table, before the saved row limit. The map, counters and statistics remain independent of filtering. Filters are page-local (not persisted) and an active value that leaves the buffer stays selected with a zero-result message until cleared or it reappears. Packet details are captured at selection and can outlive ring eviction until dismissed or a live baseline reset. GeoIP flags describe lookup metadata, not firewall rule names. All packet values are rendered as text, with no external links or lookups. A selected packet does not accumulate history.

Run `node --test tests/*.test.cjs` to check empty and partial snapshots, distinct counts, group identity, unknown values, combined filters, ring eviction and details. In the browser, verify the statistics at zero, with incoming packets and after more than 100 matched packets; change row count in Settings, reload the view, and change filters without changing the map or statistics, inspect a packet and clear filters. Separate hourly/daily stored history is available in patch 009. Map-click filtering and additional time windows are intentionally deferred.


## Dedicated demo mode (008)

Set `DEMO_MODE=true` on a separate container (see README). Default is false; invalid values fail startup. In demo mode startup bypasses the entire live receiver and GeoIP setup, including downloads, regardless of the live configuration variables. Diagnostic arguments are rejected. There is no UDP listener, no real packet ingestion, no GeoIP lookup, no persistent history unless explicitly enabled and no outgoing synthetic packet traffic. Demo and live instances never share a store. Do not mount live data into the demo container. The standard HTTP port inside the container remains 8098; publish a separate host port to run alongside live. Docker image metadata still exposes a UDP port for live mode; do not publish it for demo.

The generator produces synthetic messages (some deliberately unmatched), TCP/UDP/ICMP events with documentation-only IPv4/IPv6 addresses, private-use ASNs, fictional organization names, country associations and flags. Mixed mode occasionally omits location metadata. Rates are nominal: Slow one message per three seconds, Normal one per second, Fast five per second, Burst up to 25 per second (five per 200 ms). There is no backlog or catch-up after delays. A fixed source-country choice affects new events only; the selected map destination is independent. Pause freezes the generator. Reset clears counters and the 100-event ring, preserves speed/country/pause settings and increments a generation number so a coalesced reset cannot animate old packets. While running, new packets may arrive immediately after reset; pause first to inspect zero counts.

Only demo snapshots include the optional `demo` object (`paused`, `speed`, `country`, `generation`). Live snapshots do not contain the demo object. The shared SSE publisher also notices demo state-only updates. The demo-only `POST /api/demo/control` accepts a JSON object with `action` and optional string `value`, e.g. `{"action":"speed","value":"burst"}`. Actions: `pause`, `resume`, `reset`, `speed` (`slow`, `normal`, `fast`, `burst`) and `country` (empty for mixed, or US/DE/BR/JP/AU/ZA/FR/PL). Requests require `X-ThreatMap-Demo: 1`, have a 512-byte body limit, and return 204 on success. The custom header and absence of CORS prevent ordinary cross-origin browser submissions; this is not authentication. In live-only mode the endpoint returns 503; in combined mode it controls only the synthetic store. Controls are shared across all tabs and clients of one demo engine, not per viewer. A demo is not a public hosted service: HTTP is still unauthenticated, without TLS, and should remain on a trusted LAN.

Manual check: start demo without IPFIRE_IP or a database, select destination and observe map arcs, change speeds, select a source country, inspect packet details, pause in one tab and confirm the second tab stops, reset while paused and confirm both tabs clear, then resume. Verify that live still receives real syslog on its own instance. Demo data exercises the visualization path, not the real syslog parser or GeoIP database. Burst mode is a bounded UI/SSE exercise, not a full load benchmark.

## Patch 009: optional local SQLite history

See [HISTORY.md](HISTORY.md) for configuration, schema, retention, failure handling, privacy, backup and purge. Native history tests use the system SQLite library; install `libsqlite3-dev` for CGO builds. Test live and demo with separate history mounts, verify the rolling totals survive a restart and confirm that `/api/events` and the live counters remain session-only.


## Patch 010: unified application

Normal startup creates independent live and synthetic stores, producers, stream hubs and optional history databases behind one HTTP server. The live receiver does not depend on the displayed view. Demo starts paused in combined mode; `DEMO_MODE=true` retains the 009 demo-only behavior (running at startup, no UDP or GeoIP), while `DEMO_ENABLED=false` selects live-only mode. Combining `DEMO_MODE=true` and `DEMO_ENABLED=false` is invalid. No settings are changed by selecting a view. See [HISTORY.md](HISTORY.md) for separate demo storage.

- `GET /api/live/{events,stream,history}` and `GET /api/demo/{events,stream,history}` are permanently bound to their source; disabled sources return HTTP 503. `GET /api/{events,stream,history}` remains live in normal operation and demo in explicitly configured demo-only mode (009 compatibility). No runtime fallback between sources.
- `POST /api/demo/control` targets the synthetic engine only. The shared process-wide SSE budget remains 16 clients, including legacy aliases. Each source has one publisher and bounded latest-wins queues. `GET /api/status` exposes enabled sources, UDP listener state, last accepted live syslog time (if any), and demo pause state. `GET /healthz` is process liveness, not firewall readiness. UDP silence does not establish that the firewall is offline.
- Snapshots add a source-local opaque session ID and last accepted live syslog time. The ID changes on process restart; demo reset also increments its existing generation. The browser validates the source and establishes a new baseline on navigation/reconnect/restart. Ordinary links load a fresh document for each view, avoiding shared mutable frontend state or overlapping source fetches. Browser back/forward restores a fresh document if a cached page returns. Map preferences and row limit keep their existing live keys; demo keys are distinct. Preferences at a different browser origin cannot be migrated automatically.
- Direct links: `/?view=live`, `/?view=demo`, `/?view=settings`, `/?view=situationroom`. Unknown views use the configured default (live, or demo-only). Disabled explicit views show an unavailable page. Settings is a non-streaming page; Situation Room remains a placeholder and source selection is deferred to its own patch.
- Invalid enabled-source configuration, explicit history startup failure, or fatal UDP/HTTP listener failure stops the application rather than silently presenting a healthy receiver. Managed GeoIP update failures and runtime history write/queue failures retain existing degraded behavior. Both producers stop before their history queues drain. HTTP request contexts and publishers are canceled, with a five-second HTTP shutdown deadline. SQLite drain and GeoIP cancellation follow their existing bounded queue/request behavior; a stalled filesystem can still delay process exit. Allow at least 30 seconds for a normal Docker stop.
- Migration: first test the image with temporary history volumes or demo-only, then stop both 009 writers, back up offline, and attach existing source-specific volumes to the new paths. See HISTORY.md. Retain the old image and stopped container definitions until practical validation. No schema change. Do not run two writers against the same volume or run a second live receiver against production traffic. The HTTP API is still unauthenticated, for trusted LAN only.

Acceptance checks: open Live and Demo simultaneously; verify paused demo does not advance until resumed, live receives while other views are displayed, demo reset leaves live totals and both histories intact, distinct history mode markers survive restart, and explicit disabled-source routes never substitute another source. Exercise browser back/forward, fullscreen demo marking, separate preferences, SSE reconnect and polling fallback. Compare CPU/RAM and storage against 009 under normal load on the target NAS before proceeding.

## Settings and onboarding (010b)

Settings uses the existing origin-local destination, animation and row-limit keys without rewriting them. Theme and default history period use v1 keys. Reset is limited to the selected preference group; invalid values fall back to defaults. Storage failure is reported in Settings. Existing open views apply changes on reload; changing the browser address does not transfer preferences. The map stays dark in light theme and honors reduced motion.

`GET /api/settings` is an allowlisted read-only snapshot of effective receiver port/WAN, source state, GeoIP verification/update state, and independent history limits, approximate bytes, pending/dropped writes and error state. It does not query SQLite or expose events, paths, sender addresses or environment variables. Settings makes one request on entry and on explicit refresh, with a timeout; no SSE or background polling. HTTP liveness is not firewall connectivity. Development patch identifier is not a release version.

Standard Compose already uses named GeoIP/history volumes; no host directory is needed on new installs. Keep existing bind mounts when upgrading. The setup guide uses example addresses only. Server changes still require container recreation; authenticated configuration, command generation, detailed Situation Room controls and arc tuning are deferred. The recent-event row count is configured only in Settings. No schema or Go runtime environment changes in 010b; Compose requires THREATMAP_IP.


## Activity rates (010b.1)

The dashboard shows period totals and average rates over observed time, a separate last-completed-minute count, and immediate session totals. The activity API is distinct from the existing 30-day saved-packet history API. It is polled every 15 seconds only while the dashboard is visible; no extra SSE streams are opened. Aggregate reports are cached by source, period and minute, invalidated on completion of a minute, and do not scan SQLite per viewer. Automatic units start at the shortest unit with a rate of at least one, promote above 1.15 and demote below 0.85; Select the activity period and automatic or fixed rate unit in Settings only. Preferences are source-specific and applied when the dashboard is loaded; reload other open dashboards after changing them. The Activity heading has no controls or Settings link; the coverage note identifies the selected period. Counts below 0.01 in a chosen unit are indicated rather than rounded to zero. See [history semantics and migration](HISTORY.md#activity-counters-010b1).

Acceptance: allow up to two minutes for the first complete observed minute. Test pause (observed zero), burst (per-second rate), reset (session only), source switching, each period and fixed unit, and restart with history on and off. Verify partial coverage after downtime, persistent storage errors, no cross-source data, and no new raw log storage. The existing map and recent statistics are unchanged.

## Period statistics (010b.2)

Stored-period statistics use the selected history period and a bounded source-specific API. Settings stores the refresh interval separately for Live and Demo (default five minutes). The visible dashboard requests immediately after history becomes available, on period changes and on returning to a visible tab, then schedules the next request after completion. Hidden tabs and page exit cancel the statistics request and timer. No manual button, new SSE stream, schema change or background server task. See [HISTORY.md](HISTORY.md#period-statistics-010b2) for the subset and retry semantics. The future Situation Room can consume the same endpoint and preference.


## Syslog relay (010c)

- `SYSLOG_RELAY_ENABLED=false` (default): no relay sockets, queues or forwarding. Set to `true` and specify `SYSLOG_RELAY_TARGETS` as a comma-separated list of one to four distinct literal IP:port endpoints. IPv6 requires brackets; DNS names, multicast, unspecified and scoped addresses are not supported. Invalid enabled configuration fails startup. Demo-only ignores live configuration entirely.
- Keep `IPFIRE_IP` set to the one actual transport sender (firewall or upstream relay). It is not the firewall record's `SRC` field. Source filtering and the existing 8192-byte size ceiling apply before copying and parsing; rejected datagrams never enter relay queues. The forwarding source IP/port is ThreatMap's UDP socket, not the original transport sender; original payload bytes, including any PRI/hostname/timestamp, are unchanged. No raw relay data is persisted.
- Local interface addresses, loopback and the configured `THREATMAP_IP` are checked against the listening UDP port and standard published port 514. Destinations equal to the allowed upstream sender are rejected on every port. Compose passes its explicit host address; for other NAT deployments supply `THREATMAP_IP` and avoid other published aliases/ports leading back to the receiver. These checks cover known direct loops, not arbitrary remote routing/NAT changes or distributed loops. Do not construct cyclic forwarding paths; no deduplication or payload hop markers are used. Only one transport sender is trusted, not a multi-firewall allowlist.
- Four independent workers at most, 128 datagrams per target plus one in flight: at most 4 × 129 × 8192 bytes (about 4.04 MiB) of retained payload, excluding small queue/socket overhead. One immutable copy can be shared across targets. Full queues drop newest per target. A shared token bucket permits 500 accepted datagrams/s with a burst of 128, irrespective of how many targets are configured; rate drops affect forwarding only. These fixed safety limits are not delivery guarantees. The receiver and history never wait for network writes. Write deadline 200 ms; after a local send/dial failure the worker discards queued messages during a one-second reconnect cooldown, counted as send errors. No retries of individual messages. Shutdown drains for up to two seconds plus an in-flight write deadline, then counts discarded queued datagrams; summary counters are logged without raw content.
- Settings reports process-lifetime counters per destination (including its configured endpoint, visible on the trusted LAN UI): enqueued, sent, local send errors (including cooldown discards), queue/rate drops, pending and sanitized last error category; shutdown drops are included in API and shutdown logs. Snapshots are approximate while workers update counters concurrently. Local send success is not a remote acknowledgement. Relay cannot detect a silently unreachable UDP receiver. No automatic health probing or outbound traffic without accepted live input. No new history schema or settings write API.
- Preferred topology for critical logs: firewall → existing receiver → ThreatMap (upstream forwarding must preserve parser-compatible payload; allow its actual transport address). Alternative: firewall → ThreatMap → one or more downstream receivers, with no return path. Use only explicitly trusted destinations; never expose unauthenticated UDP/HTTP publicly.

Acceptance: `go test -race -run TestRelay ./...` covers exact UDP bytes, matching/unmatched, size/source policy, demo isolation, multiple targets, stalled queue, bounded rate, canceled drain and timed-out writes. For a practical LAN test, use an isolated temporary UDP receiver and verify its received count increases for actual firewall messages, compare with relay sent/error/drop counters and check that demo traffic does not increase them. Stop forwarding before removing the test receiver. Do not redirect critical logging or send logs to an external service for testing.

## IPS / Suricata (011)

Verified source: IPFire 2.29 Core Update 206, Suricata 8.0.8, sysklogd 2.7.2. Installed `ids-functions.pl` generates `[syslog] enabled = true` independently of zone selection; `ids.cgi` calls that function. Saving the IPS settings regenerated the configuration and actual compact `<172>suricata-reporter[PID]: ...` alerts were captured on the receiving NAS. The old default/commented config was seen after an update, but the exact historical cause is not proved. Do not require RED or manual config edits.

The parser intentionally supports the observed compact Reporter format only. It supports bounded TCP/UDP endpoints, the installed formatter's unbracketed IPv6 and ICMP code/type/None conventions (the latter variants have synthetic tests, not real captures). No other syslog envelopes or protocols are claimed. A missing Drop marker is unknown; original alert time, interface and independent verdict are not available. The optional protected boundary configuration enables endpoint-based direction and external peer inference at ingestion. The existing raw relay forwards accepted datagrams before classification.

Test with sanitized logs or natural traffic; never generate attack traffic. Compare a bounded interval against IPFire local IPS and syslog logs. Verify full signatures, separate counters and source-specific history, demo pause/reset, history after restart, error/drop status and resource use. This milestone does not implement other protection families or Situation Room.

Protected network configuration: see README. The compact DROP_INPUT destination observation is one bounded latest candidate, with a consecutive count and last observed time; it never drives classification. Live and Demo do not share configuration or GeoIP; Demo assigns fictional direction and metadata independently. New location fields extend the existing schema-v3 JSON payload without migration or backfill. Verify WAN-only and multiple subnet configurations, IPv6, unknown peers, old stored records, independent IPS-only SSE updates and reconnect/reset baselines.
