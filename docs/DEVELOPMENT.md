# Development guide

ThreatMap is a self-hosted syslog receiver and geographic activity display. It has no external Go module dependencies, optional local persistence, and retains the last 100 matching packets in the recent-event ring. Its counters reset on restart. It accepts any reachable UDP syslog sender by default; strict mode accepts only configured transport IPs (up to ten slots; source address filtering is not authentication). It matches kernel/klogd DROP_INPUT, DROP_FORWARD and DROP_HOSTILE records on each configured WAN interface (default red0). Both timestamped legacy syslog and compact forwarded messages such as `<4>kernel: DROP_INPUT ...` are accepted. Separate parsers handle supported IPS Reporter alerts, blocklist drops and DNS Firewall logs. Full RFC5424 parsing is unsupported. Private/local IPs are filtered, but not every special-purpose IP range is excluded yet.

## Repository layout

- `cmd/threatmap/`: the executable, receiver, HTTP handlers, history, GeoIP,
  and their Go tests (a single main package).
- `web/`: the browser assets and their explicit Go embed
  declarations. Assets are included in the executable, not read from the
  host filesystem at runtime.
- `tests/`: JavaScript and distribution checks.
- `tools/`, `.github/workflows/`: build and release automation.
- `docs/`: documentation and asset provenance.

Keep `go.mod` in the repository root. From that directory, build the executable
with `go build -o /tmp/threatmap ./cmd/threatmap` for local development
or use the Docker build for the native libloc runtime. Run `go vet ./...`
and `go test -race ./...` from the root as before.

## Viewer request limits

Each source serves up to four concurrent event snapshot responses. The short URL `/api/events` shares the Live slots or the Demo slots in demo-only mode. Busy requests receive HTTP 503 with `Retry-After: 1`. Retry after at least one second. This limit does not apply to the separate SSE stream or status endpoint.

Activity, history and statistics require one `period` parameter per request. Use `1h`, `24h` or `7d`. History and statistics also accept `30d`. Malformed queries and repeated periods return HTTP 400.

## Run on a trusted LAN

Install Docker with Compose. In the repository directory, set the actual addresses:

```sh
export THREATMAP_IP=192.168.1.10
export IPFIRE_IP=192.168.1.1
docker compose config --quiet
docker compose build threatmap
docker compose run --rm --no-deps threatmap --check-config
docker compose up -d --no-build
docker compose logs --tail=30 threatmap
```

`THREATMAP_IP` is the Compose host bind address, not the container or firewall address. Both published ports require an explicit address.

Open `http://192.168.1.10:8098`. In IPFire, enable remote logging under Logs > Log Settings and use the Docker host LAN address. IPFire sends UDP syslog on port 514. Enable firewall logging for dropped input/forward packets if required. If port 514 is already occupied on the host, stop and resolve the conflict before proceeding. The host must preserve the UDP sender address through Docker networking. QNAP Qnet with a separate container IP has been verified; see below.

Keep both ports restricted to trusted LAN hosts; restrict UDP 514 to IPFire at the network firewall as well. Viewer access is anonymous; Settings and shared Demo controls require Admin login when a password is configured. Do not expose the HTTP interface to the internet or untrusted clients. Do not publish actual firewall logs. History stores selected fields including IP addresses. Raw datagrams can be forwarded when relay is enabled.

## Compose configuration

See the [installation and configuration manual](INSTALL.md) for platform setup, defaults, mount paths, direct Docker commands and troubleshooting.

## Admin access (012a)

- Viewer is the default, with no account, login, cookie or timeout required for Live, Demo, Situation Room, their data APIs, basic source status, health and corresponding source. Anyone who can reach HTTP can read these data, including IP addresses and any enabled DNS details. Wallboard masking is not API authorization.
- Admin is a single shared password, not a user account database. Settings (including `/api/settings`) and `POST /api/demo/control` require a session when a password is configured. Server configuration remains read-only. Display preferences remain browser-local.
- Optionally set `ADMIN_PASSWORD` (your choice of password, no application length or complexity policy) in a private environment file or pass an existing shell environment value with `docker run -e ADMIN_PASSWORD`. Docker administrators can inspect environment values. Alternatively, with `docker run` mount a password file read-only outside the source tree and set `ADMIN_PASSWORD_FILE` to its container path; it must be readable by UID 65532, with one password and optional final CRLF/LF. Keep its host directory private. Never set both variables. Compose accepts either password source. Add the read-only mount in a private compose.override.yaml for file-based access. Never commit credentials or include them in logs/screenshots/build arguments. Recreate the container to change the password; all sessions are then invalidated.
- If the password is absent or empty, administration is open without login; startup logs and Settings show a warning. An unreadable password file or conflicting nonempty configuration still fails startup. Standalone Demo still generates data, while combined Demo starts paused and can be resumed by anyone with administrative access. Viewer can always open direct wallboard links without login. Use a password representable in a normal browser password field and the environment or file; standard platform and HTTP form encoding limits still apply. The login body limit scales with the configured password length.
- Sign in through Settings or the Demo control panel. Sessions are random 256-bit opaque tokens, stored only in process memory, with a 12-hour absolute lifetime, at most 32 active sessions, HttpOnly and SameSite=Strict cookies. Sign out from Settings. Login attempts are limited globally to a burst of five and one additional attempt every ten seconds; a hostile LAN client can temporarily exhaust this allowance. No persistent user/session database, password recovery or external authentication provider.
- Login and logout forms require a matching Origin; the Demo POST also retains its custom header and rejects mismatched Origin if supplied. No forwarded protocol or client-address headers are trusted. HTTP is unencrypted; Admin credentials/session and Viewer data are visible to an on-path observer. Restrict access to a trusted LAN, avoid guest networks, and use an encrypted tunnel if needed. See the optional HTTPS and reverse proxy configuration below. Do not expose ThreatMap directly to the internet. This protects administration, not the confidentiality of Viewer data.

## HTTP security (012b)

HTTP on port 8098 remains the default. No Admin password, certificate, network list or Host list is required. All modes remain intended for trusted local networks, not public internet exposure. Optional settings:

| Variable | Meaning |
|---|---|
| `HTTPS_CERT_FILE` | Container path to PEM certificate/full chain (optional) |
| `HTTPS_KEY_FILE` | Container path to matching PEM private key (optional) |
| `HTTP_ALLOWED_NETWORKS` | Comma-separated IPv4/IPv6 CIDRs, up to 32; empty permits any connecting peer |
| `HTTP_ALLOWED_HOSTS` | Comma-separated exact HTTP Host values, including port when present; empty permits any syntactically valid Host |
| `HTTP_PUBLIC_ORIGIN` | Exact external HTTPS origin for an existing TLS-terminating reverse proxy, e.g. `https://threatmap.example.com`; no path, trailing slash or explicit default port |

- To enable native HTTPS, mount the certificate directory read-only (e.g. `-v /private/certs:/certs:ro`) and pass `-e HTTPS_CERT_FILE=/certs/fullchain.pem -e HTTPS_KEY_FILE=/certs/privkey.pem`. Both files must be readable by UID 65532. Keep private keys outside the build context and repository. Missing/invalid certificate configuration fails startup. HTTPS replaces HTTP on the same port 8098, with TLS 1.2 or newer. No additional listener, automatic certificate creation, ACME or redirects. Use `https://` in direct links. A browser must trust the certificate and its name must match the URL. Renew externally and restart the container to load renewed files (recreate if configuration changed). Use a read-only directory mount to make externally replaced files visible after restart. Compose forwards both environment variables; add the certificate directory mount in a private local override.
- To limit HTTP access, pass e.g. `-e HTTP_ALLOWED_NETWORKS=192.168.1.0/24,fd00:1234::/64`. The filter covers all HTTP routes including health, source, assets and SSE; it uses the immediate TCP peer, not X-Forwarded-For, Forwarded or any claimed client address. Docker NAT and proxies may change the observed peer. Verify from allowed and denied clients, and use network firewall rules where necessary. UDP reception is controlled independently by SYSLOG_ACCEPT_ANY_SENDER. For example, `-e HTTP_ALLOWED_HOSTS=192.168.1.10:8098,threatmap.lan:8098` restricts the requested authorities and helps prevent DNS rebinding. Include every legitimate URL authority, including health-check clients. Invalid nonempty configuration fails startup. No Host allowlist is applied by default for compatibility with local DNS names.
- For an existing reverse proxy terminating HTTPS, leave native HTTPS disabled, set `HTTP_PUBLIC_ORIGIN` to the browser's exact external HTTPS origin and preserve its Host header at the proxy. This enables Secure Admin cookies, same-origin checks and an exact Host restriction. If a Host list is supplied it must include this origin's authority. Restrict backend access to the proxy (prefer an isolated network and an explicit peer CIDR); enforce end-client network access at the proxy. Forwarded headers are ignored. A directly reachable plaintext backend is not secured by setting this variable. Disable buffering for SSE. Proxy mode and native HTTPS cannot be combined. Compose forwards the optional network, Host and proxy-origin settings.
- The default Content Security Policy permits only same-origin scripts; dashboard JavaScript is a separate local asset. Inline styles remain permitted for the existing UI. The `same-origin` referrer policy suppresses cross-origin referrers while preserving the Origin header for native same-origin Admin login/logout forms, camera/microphone/geolocation are disabled, and modern cross-site browser API requests are denied. Existing Admin Origin and Demo custom-header checks still apply. These are defense-in-depth measures, not Viewer authentication. Without explicit Host restrictions, DNS rebinding is not comprehensively prevented.

## Tests

CI runs gofmt, go vet, Go tests with the race detector, and a Docker build. Actual IPFire and QNAP integration must be tested separately.

## Optional native IPFire Location (004a)

The Docker image dynamically links libloc (LGPL-2.1-or-later). Since 012j.2, it builds the pinned upstream 0.9.20 release using IPFire's own Debian packaging; only the resulting native shared-library package and the official public verification key are installed in the runtime image, not Python, the command-line tools or the database. IPFire Location data is CC BY-SA 4.0 (IPFire Project, https://location.ipfire.org/). The library package copyright and license notices are retained in the runtime image. The exact corresponding Debian source package is retained in the build stage and CI evidence (see [DISTRIBUTION.md](DISTRIBUTION.md)); the shared library can be replaced by a compatible version. ThreatMap's own code is AGPL-3.0-or-later from patch 008 onward; see [LICENSES.md](LICENSES.md).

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

The Docker build requires libloc 0.9.19 or newer to avoid the known lookup backtracking defect in 0.9.18. The pinned upstream archive is checked against its recorded SHA-256 before extraction; the final image installs the identical native library package built in the first stage. See [DISTRIBUTION.md](DISTRIBUTION.md) for source provenance and maintenance. The CI smoke test still requires both IPv4 and IPv6 lookups from the signed database. See https://www.ipfire.org/location/install for upstream package and source information. The build remains native on both CI architectures; upgrading the pinned libloc version requires review, a new hash and tests. Automatic updates are described below.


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

The browser uses one EventSource and its native reconnect behavior. Each connection starts a new baseline without animating retained events. Within a connection, the matched-packet total determines how many newest retained events are new, even for identical packet fields. Updates with unchanged totals do not redraw the table/map. The ring still holds only 100 events and animations are capped at 20; UDP and SSE snapshots are not lossless history. If a browser lacks EventSource or the stream enters a terminal error state, the page uses sequential two-second JSON polling until reloaded; transient SSE errors use native reconnect instead. Polling resets after a failed request, decreasing counters, demo reset or a changed source session ID (010). Closing/navigating away cancels the transport. Viewer UI/data APIs remain anonymous: trusted LAN only. Admin access is described above.

To verify an open stream locally, run `curl -Ns --max-time 25 http://localhost:8098/api/stream` (exit 28 is expected for an open stream). Look for the initial snapshot, changed counters and heartbeats; confirm that the connection remains open beyond ten seconds. Check two browser tabs, reconnect, map direction and saved display preferences. Go tests cover streaming, client limits, coalescing, GeoIP-only updates, cancellation and write-timeout regression; Node tests cover the browser transport logic. Real browser and native deployment tests remain necessary.

## Recent statistics and packet details (007)

The dashboard computes statistics in the browser from the existing snapshot of up to 100 newest matched packets. The recent-statistics feature needs no additional backend state, API fields, dependencies, storage or external requests. The two receiver counters still cover the current process lifetime; the statistics are not hourly, daily or lifetime totals. A restart clears the ring and counters. Duplicate packets count individually; distinct IPs and known countries count unique values. Unknown countries are excluded from the distinct-country count and counted separately. Top lists show up to five groups, sorted by descending packet count with deterministic key-based ties; missing values form their own group. ASNs group by number, using the newest available organization name, and destination ports combine TCP/UDP; protocols without a port share the no-port bucket.

The country, rule, protocol and destination-port filters combine with AND and affect only the recent-event table, before the saved row limit. The map, counters and statistics remain independent of filtering. Filters are page-local (not persisted) and an active value that leaves the buffer stays selected with a zero-result message until cleared or it reappears. Packet details are captured at selection and can outlive ring eviction until dismissed or a live baseline reset. GeoIP flags describe lookup metadata, not firewall rule names. All packet values are rendered as text, with no external links or lookups. A selected packet does not accumulate history.

Run `node --test tests/*.test.cjs` to check empty and partial snapshots, distinct counts, group identity, unknown values, combined filters, ring eviction and details. In the browser, verify the statistics at zero, with incoming packets and after more than 100 matched packets; change row count in Settings, reload the view, and change filters without changing the map or statistics, inspect a packet and clear filters. Separate hourly/daily stored history is available in patch 009. Map-click filtering and additional time windows are intentionally deferred.


## Dedicated demo mode (008)

Set `DEMO_MODE=true` on a separate container (see README). Default is false; invalid values fail startup. In demo mode startup bypasses the entire live receiver and GeoIP setup, including downloads, regardless of the live configuration variables. Diagnostic arguments are rejected. There is no UDP listener, no real packet ingestion, no GeoIP lookup, no persistent history unless explicitly enabled and no outgoing synthetic packet traffic. Demo and live instances never share a store. Do not mount live data into the demo container. The standard HTTP port inside the container remains 8098; publish a separate host port to run alongside live. Docker image metadata still exposes a UDP port for live mode; do not publish it for demo.

The generator produces synthetic messages (some deliberately unmatched), TCP/UDP/ICMP events with documentation-only IPv4/IPv6 addresses, private-use ASNs, fictional organization names, country associations and flags. The generator occasionally omits location metadata. Rates are nominal: Slow one message per three seconds, Normal one per second, Fast five per second, Burst up to 25 per second (five per 200 ms). There is no backlog or catch-up after delays. Source countries are always randomly selected; the selected map destination is independent. Pause freezes the generator. Reset clears counters and the 100-event ring, preserves speed and pause settings and increments a generation number so a coalesced reset cannot animate old packets. While running, new packets may arrive immediately after reset; pause first to inspect zero counts.

Source-country selection uses a fictional distribution, independent of Live traffic and external rankings. The first country draw after startup or session reset shuffles all 100 countries. Each rank r has weight round(1,000,000 / (r+3)^0.9). A session assigns 0%, 15%, 30% or 40% of draws directly to the top rank with equal probability of each setting. Remaining draws use the cumulative weights, including the top rank. This gives the leading country about 6%, 20%, 34% or 44% of country draws on average. Unmatched messages, local DNS, missing locations and view filters affect visible counts. Pause and speed changes preserve the mix. The catalog uses local map names with full display labels and requires a polygon and flag for every entry.

Only demo snapshots include the optional `demo` object (`paused`, `speed`, `generation`). Live snapshots do not contain the demo object. The shared SSE publisher also notices demo state-only updates. The demo-only `POST /api/demo/control` accepts a JSON object with `action` and optional string `value`, e.g. `{"action":"speed","value":"burst"}`. Actions: `pause`, `resume`, `reset`, `speed` (`slow`, `normal`, `fast`, `burst`). Requests require `X-ThreatMap-Demo: 1`, have a 512-byte body limit, and return 204 on success. The custom header and absence of CORS prevent ordinary cross-origin browser submissions; this is not authentication. Since 012a a valid Admin session is also required (401 without one) when a password is configured. For an authenticated Admin in live-only mode the endpoint returns 503; in combined mode it controls only the synthetic store. Controls are shared across all tabs and clients of one demo engine, not per viewer. A demo is not a public hosted service: Viewer access is still anonymous and should remain on a trusted LAN, even with optional HTTPS.

Manual check: start demo without IPFIRE_IP or a database, select destination and observe map arcs, change speeds, observe varied source countries, inspect packet details, pause in one tab and confirm the second tab stops, reset while paused and confirm both tabs clear, then resume. Verify that live still receives real syslog on its own instance. Demo data exercises the visualization path, not the real syslog parser or GeoIP database. Burst mode is a bounded UI/SSE exercise, not a full load benchmark.

## Patch 009: optional local SQLite history

See [HISTORY.md](HISTORY.md) for configuration, schema, retention, failure handling, privacy, backup and purge. Native history tests use the system SQLite library; install `libsqlite3-dev` for CGO builds. Test live and demo with separate history mounts, verify the rolling totals survive a restart and confirm that `/api/events` and the live counters remain session-only.


## Patch 010: unified application

Normal startup creates independent live and synthetic stores, producers, stream hubs and optional history databases behind one HTTP server. The live receiver does not depend on the displayed view. Demo starts paused in combined mode; `DEMO_MODE=true` retains the 009 demo-only behavior (running at startup, no UDP or GeoIP), while `DEMO_ENABLED=false` selects live-only mode. Combining `DEMO_MODE=true` and `DEMO_ENABLED=false` is invalid. No settings are changed by selecting a view. See [HISTORY.md](HISTORY.md) for separate demo storage.

- `GET /api/live/{events,stream,history}` and `GET /api/demo/{events,stream,history}` are permanently bound to their source; disabled sources return HTTP 503. `GET /api/{events,stream,history}` remains live in normal operation and demo in explicitly configured demo-only mode (009 compatibility). No runtime fallback between sources.
- `POST /api/demo/control` targets the synthetic engine only. The shared process-wide SSE budget remains 16 clients, including legacy aliases. Each source has one publisher and bounded latest-wins queues. `GET /api/status` exposes enabled sources, UDP listener state, last accepted live syslog time (if any), and demo pause state. `GET /healthz` is process liveness, not firewall readiness. UDP silence does not establish that the firewall is offline.
- Snapshots add a source-local opaque session ID and last accepted live syslog time. The ID changes on process restart; demo reset also increments its existing generation. The browser validates the source and establishes a new baseline on navigation/reconnect/restart. Ordinary links load a fresh document for each view, avoiding shared mutable frontend state or overlapping source fetches. Browser back/forward restores a fresh document if a cached page returns. Map preferences and row limit keep their existing live keys; demo keys are distinct. Preferences at a different browser origin cannot be migrated automatically.
- Since 015c, unqualified Dashboard and Situation Room links use the same validated browser display-source cookie, defaulting to combined Live or Demo in demo-only mode. Explicit source IDs override it without changing it. Invalid or unavailable explicit choices never load another source. Old view and source aliases remain supported. Settings is a non-streaming page; Situation Room opens one stream for the selected scope.
- Invalid enabled-source configuration, explicit history startup failure, or fatal UDP/HTTP listener failure stops the application rather than silently presenting a healthy receiver. Managed GeoIP update failures and runtime history write/queue failures retain existing degraded behavior. Both producers stop before their history queues drain. HTTP request contexts and publishers are canceled, with a five-second HTTP shutdown deadline. SQLite drain and GeoIP cancellation follow their existing bounded queue/request behavior; a stalled filesystem can still delay process exit. Allow at least 30 seconds for a normal Docker stop.
- Migration: first test the image with temporary history volumes or demo-only, then stop both 009 writers, back up offline, and attach existing source-specific volumes to the new paths. See HISTORY.md. Retain the old image and stopped container definitions until practical validation. No schema change. Do not run two writers against the same volume or run a second live receiver against production traffic. Viewer HTTP APIs remain anonymous, for trusted LAN only; administrative APIs require Admin when a password is configured since 012a.

Acceptance checks: open Live and Demo simultaneously; verify paused demo does not advance until resumed, live receives while other views are displayed, demo reset leaves live totals and both histories intact, distinct history mode markers survive restart, and explicit disabled-source routes never substitute another source. Exercise browser back/forward, fullscreen demo marking, separate preferences, SSE reconnect and polling fallback. Compare CPU/RAM and storage against 009 under normal load on the target NAS before proceeding.

## Settings and onboarding (012f)

Settings uses the existing origin-local destination, animation and row-limit keys without rewriting them. Theme and default history period use v1 keys. Reset is limited to the selected preference group; invalid values fall back to defaults. Storage failure is reported in Settings. Existing open views apply changes on reload; changing the browser address does not transfer preferences. The map stays dark in light theme and honors reduced motion.

`GET /api/settings` is an allowlisted read-only snapshot of effective receiver port/WAN, source state, GeoIP verification/update state, and independent history limits, approximate bytes, pending/dropped writes and error state. It does not query SQLite or expose events, paths, configured sender addresses or environment variables; receiver diagnostics expose only the latest unconfigured transport addresses. The Demo snapshot includes the generator state. Settings requests a snapshot on entry to General with Demo selected, storage or status, on manual refresh and after successful generator commands. Requests have a timeout. No event stream or background polling is used. The shared controls live only in General and use the Admin-protected POST endpoint. Settings navigation uses URL fragments and browser history; old Live/Demo section fragments resolve to the consolidated Dashboard or Situation Room page. HTTP liveness is not firewall connectivity. Development patch identifier is not a release version.

Standard Compose already uses named GeoIP/history volumes; no host directory is needed on new installs. Keep existing bind mounts when upgrading. The setup guide uses example addresses only. Server changes still require container recreation; authenticated configuration, command generation, detailed Situation Room controls and arc tuning are deferred. The recent-event row count is configured only in Settings. No schema or Go runtime environment changes in 010b; Compose requires THREATMAP_IP.


## Activity rates (010b.1)

The dashboard shows period totals and average rates over observed time, a separate last-completed-minute count, and immediate session totals. The activity API is distinct from the existing 30-day saved-packet history API. It is polled every 15 seconds only while the dashboard is visible; no extra SSE streams are opened. Aggregate reports are cached by source, period and minute, invalidated on completion of a minute, and do not scan SQLite per viewer. Automatic units start at the shortest unit with a rate of at least one, promote above 1.15 and demote below 0.85; Select the activity period and automatic or fixed rate unit in Settings only. Preferences are source-specific and applied when the dashboard is loaded; reload other open dashboards after changing them. The Activity heading has no controls or Settings link; the coverage note identifies the selected period. Counts below 0.01 in a chosen unit are indicated rather than rounded to zero. See [history semantics and migration](HISTORY.md#activity-counters-010b1).

Acceptance: allow up to two minutes for the first complete observed minute. Test pause (observed zero), burst (per-second rate), reset (session only), source switching, each period and fixed unit, and restart with history on and off. Verify partial coverage after downtime, persistent storage errors, no cross-source data, and no new raw log storage. The existing map and recent statistics are unchanged.

## Period statistics (010b.2)

Stored-period statistics use the selected history period and a bounded source-specific API. Settings stores the refresh interval separately for Live and Demo (default five minutes). The visible dashboard requests immediately after history becomes available, on period changes and on returning to a visible tab, then schedules the next request after completion. Hidden tabs and page exit cancel the statistics request and timer. No manual button, new SSE stream, schema change or background server task. See [HISTORY.md](HISTORY.md#period-statistics-010b2) for the subset and retry semantics. The future Situation Room can consume the same endpoint and preference.


## Syslog relay (010c)

- `SYSLOG_RELAY_ENABLED=false` (default): no relay sockets, queues or forwarding. Set to `true` and specify `SYSLOG_RELAY_TARGETS` as a comma-separated list of one to four distinct literal IP:port endpoints. IPv6 requires brackets; DNS names, multicast, unspecified and scoped addresses are not supported. Invalid enabled configuration fails startup. Demo-only ignores live configuration entirely.
- Keep `IPFIRE_IP` (or each numbered slot’s IP) set to the actual transport sender (firewall or upstream relay). It is not the firewall record's `SRC` field. The 8192-byte size ceiling applies before parsing. Any-sender reception is the default, but only configured transport addresses qualify for relay; unconfigured and rejected datagrams never enter relay queues. The forwarding source IP/port is ThreatMap's UDP socket, not the original transport sender; original payload bytes, including any PRI/hostname/timestamp, are unchanged. No raw relay data is persisted.
- Local interface addresses, loopback and the configured `THREATMAP_IP` are checked against the listening UDP port and standard published port 514. Destinations equal to the allowed upstream sender are rejected on every port. Compose passes its explicit host address; for other NAT deployments supply `THREATMAP_IP` and avoid other published aliases/ports leading back to the receiver. These checks cover known direct loops, not arbitrary remote routing/NAT changes or distributed loops. Do not construct cyclic forwarding paths; no deduplication or payload hop markers are used. All configured transport senders are eligible; unknown senders are never relayed.
- Four independent workers at most, 128 datagrams per target plus one in flight: at most 4 × 129 × 8192 bytes (about 4.04 MiB) of retained payload, excluding small queue/socket overhead. One immutable copy can be shared across targets. Full queues drop newest per target. A shared token bucket permits 500 accepted datagrams/s with a burst of 128, irrespective of how many targets are configured; rate drops affect forwarding only. These fixed safety limits are not delivery guarantees. The receiver and history never wait for network writes. Write deadline 200 ms; after a local send/dial failure the worker discards queued messages during a one-second reconnect cooldown, counted as send errors. No retries of individual messages. Shutdown drains for up to two seconds plus an in-flight write deadline, then counts discarded queued datagrams; summary counters are logged without raw content.
- Settings reports process-lifetime counters per destination (including its configured endpoint, visible to Admin): enqueued, sent, local send errors (including cooldown discards), queue/rate drops, pending and sanitized last error category; shutdown drops are included in API and shutdown logs. Snapshots are approximate while workers update counters concurrently. Local send success is not a remote acknowledgement. Relay cannot detect a silently unreachable UDP receiver. No automatic health probing or outbound traffic without accepted live input. No new history schema or settings write API.
- Preferred topology for critical logs: firewall → existing receiver → ThreatMap (upstream forwarding must preserve parser-compatible payload; allow its actual transport address). Alternative: firewall → ThreatMap → one or more downstream receivers, with no return path. Use only explicitly trusted destinations; never expose UDP or anonymous Viewer HTTP publicly.

Acceptance: `go test -race -run TestRelay ./...` covers exact UDP bytes, matching/unmatched, size/source policy, demo isolation, multiple targets, stalled queue, bounded rate, canceled drain and timed-out writes. For a practical LAN test, use an isolated temporary UDP receiver and verify its received count increases for actual firewall messages, compare with relay sent/error/drop counters and check that demo traffic does not increase them. Stop forwarding before removing the test receiver. Do not redirect critical logging or send logs to an external service for testing.

## IPS / Suricata (011)

Verified source: IPFire 2.29 Core Update 206, Suricata 8.0.8, sysklogd 2.7.2. Installed `ids-functions.pl` generates `[syslog] enabled = true` independently of zone selection; `ids.cgi` calls that function. Saving the IPS settings regenerated the configuration and actual compact `<172>suricata-reporter[PID]: ...` alerts were captured on the receiving NAS. The old default/commented config was seen after an update, but the exact historical cause is not proved. Do not require RED or manual config edits.

The parser intentionally supports the observed compact Reporter format only. It supports bounded TCP/UDP endpoints, the installed formatter's unbracketed IPv6 and ICMP code/type/None conventions (the latter variants have synthetic tests, not real captures). No other syslog envelopes or protocols are claimed. A missing Drop marker is unknown; original alert time, interface and independent verdict are not available. The optional protected boundary configuration enables endpoint-based direction and external peer inference at ingestion. The existing raw relay forwards accepted datagrams before classification.

Test with sanitized logs or natural traffic; never generate attack traffic. Compare a bounded interval against IPFire local IPS and syslog logs. Verify full signatures, separate counters and source-specific history, demo pause/reset, history after restart, error/drop status and resource use. This milestone does not implement other protection families or Situation Room.

Protected network configuration: see README. The compact DROP_INPUT destination observation is one bounded latest candidate, with a consecutive count and last observed time; it never drives classification. Live and Demo do not share configuration or GeoIP; Demo assigns fictional direction and metadata independently. New location fields extend the existing schema-v3 JSON payload without migration or backfill. Verify WAN-only and multiple subnet configurations, IPv6, unknown peers, old stored records, independent IPS-only SSE updates and reconnect/reset baselines.


## IP Address Blocklists (011a)

Verified on IPFire Core Update 206: installed `/usr/lib/firewall/rules.pl` generates `BLOCKLISTIN` matching the source set with `-i $RED_DEV` and `BLOCKLISTOUT` matching the destination set with `-o $RED_DEV`. Both jump to the same per-list DROP chain. When LOGGING is enabled, `LOG -m limit --limit 10/second --log-prefix "BLKLST_<list-ID> "` precedes unconditional DROP. The installed active rules and WUI confirm both directions; all nine outbound list-rule counters were zero at verification. Actual passive UDP captures verified CIARMY, BLOCKLIST_DE, EMERGING_FWRULE and DSHIELD compact `<4>kernel: BLKLST_` messages with `IN=red0 OUT=` and TCP fields. No IPv6 blocklist chains existed on the tested installation. Outbound, forwarded, non-TCP, fragment and ambiguous interface variants have synthetic fixtures only. Do not generate traffic to obtain an outbound match.

The parser bounds list IDs to uppercase alphanumeric/underscore IDs of up to 21 characters (Linux LOG prefix maximum 29 bytes including `BLKLST_` and trailing space), interfaces to 15 characters, IPv4 endpoints and numeric fields to their actual ranges. It ignores unrelated kernel fields and nested ICMP packet data, rejects duplicates in relevant outer fields and malformed lookalike prefixes, and never sends blocklist records to the firewall DROP parser. Direction comes from WAN interface evidence, not protected address inference; when neither or both interfaces match, direction is unknown. Protected Networks and existing conservative external address checks prevent GeoIP lookups on protected or special peers. Valid bogon hits are not discarded solely because they lack a geographic location. Only mapped inbound drops have yellow map diamonds/arcs; no new animation budget.

Capture on the physical QNAP interface if needed: `tcpdump -i any` may show identical datagrams on more than one interface. This is not evidence that the UDP application received duplicates. No deduplication is added, since identical log records can describe separate packets. No raw syslog or actual private capture data belongs in public fixtures. The source filter, optional relay and total accepted-message/activity semantics are unchanged. No new firewall program, API access, port, outbound probe or list download.

Acceptance: test bounded parser and malformed variants, interface-derived directions, protected/special peer exclusions, separate counts, source isolation, demo pause/reset, history schema migration/rollback, bounded storage and query failures, same SSE/polling refresh and shared map cap. On NAS verify natural inbound logs and mapped peers, filter/details and history, repeat resource measurements and check no queue/write errors. Actual outbound and uncommon protocol logs remain to be verified passively when available. Do not start DNS Firewall before 011a acceptance and green CI.


## DNS Firewall (011b)

Source evidence: IPFire 2.29 Core Update 206 / Knot Resolver 6.4.2 uses `config.load_rpzs` with `rpz.opts.log_ip=true` and `log_name=true`, a syslog target, and explicit logging for RPZ rules. Local hosts and Safe Search use default rule options; manually allowed/blocked names use separate PASS/DENY policies. An observed matching compact UDP log uses PRI 28 (`daemon.warning` as transmitted), despite the upstream documentation describing notice-level RPZ logging. The installed control test returned NXDOMAIN for a previously logged domain, normal addresses for a public control, and loopback for localhost; the corresponding new local-data logs matched the blocked domain. Upstream documentation: https://www.knot-resolver.cz/documentation/latest/config-local-data.html (6.4.2 documentation at verification time). The generic message can also be emitted by another logged local-data rule; no explicit DNS result code, category, request type, transaction identity or full coverage is present. Use the label logged rule hits, not complete blocked queries. No manual-rule coverage is assumed. The parser supports only the verified compact envelope, numeric PID, valid unscoped IPv4/IPv6 client and bounded ASCII DNS name with trailing dot; accepts A-labels and underscores, lowercases enabled domain fields, rejects unsupported escaped/binary names, malformed or lookalike records. No extra lookup, mapping, list download, deduplication or server mutation.

One receiver and SSE hub per existing source. Counts remain distinct from firewall, IPS and blocklists; DNS matches still contribute to accepted syslog activity. Completed DNS minute counts share the existing activity sampler, cache, storage queue and UI poll. Separate DNS coverage avoids attributing zeroes to old minutes. Default Live keeps only aggregate counts and last reception time, not per-hit details. Details are independently enabled through immutable server configuration, with bounded ring and optional queue and table; stored fields are redacted on read according to the current setting. Demo generates fictional `.test` domains and documentation client addresses as independent simulated messages. No actual DNS probes or GeoIP from demo. Reset clears only session/recent counts, not activity or saved history.

Acceptance: test strict positive/negative fixtures, IPv6/IDNA and invalid labels, repeats, source filter, default and independent opt-in privacy, queue bounds, stored column redaction, schema migration/rollback, old-vs-new coverage, demo/reset, UDP/HTTP/SSE and native CI. Verify on NAS live hits, aggregate trend after completed minutes, optional details in Demo, no geographic DNS markers, Settings, restart and resource measurements. No new dependency or extra software on IPFire. DNS categories and manual policy coverage remain unverified, and full resolver source proof is not asserted.

### Symbolic DNS map effect (011b.1)

The existing browser transport derives a boolean new-hit signal from increasing DNS session totals after the initial snapshot, with no dependency on detail fields. Reconnect, source/session/generation change and decreasing counters rebaseline. On return from a hidden tab the page replaces its single transport to avoid queued snapshot replay. A purple half-teardrop and straight barrier at its apex are display geometry only. In 011b.1-fix, travel takes 1.3 seconds, the barrier appears at 80% of travel, and the group fades for 1.5 seconds after impact. At most one DNS effect is active; further hits during its three-second lifetime or when the shared 20-arc budget is full are not animated. Counts and history remain exact to accepted logs; animation is an indicator, not a per-hit count. No marker, GeoIP lookup, history replay or new endpoint or polling loop. Existing destination, animation toggle, reduced motion, reset and page lifecycle controls apply. Test aggregate-only Live, synthetic Demo, bursts, reconnect/reset, hidden tab, map edges and shared cap. Schema v5 and existing volumes remain compatible.

### 011d — Security Overview

The five activity cards share the same report renderer and semantic colors. `overview.js` renders unfiltered newest-three previews from the existing snapshot, stores only a bounded four-bit source-specific expansion preference, and defers full recent detail rendering until expanded. The aggregate DNS preview uses up to three actual completed retained minutes from the activity report; optional detail fields are independently masked. New-event row pulses use the existing motion preference, reduced motion and fresh-snapshot signals (no historical replay). History requests and hidden-tab transport are paused without stopping server ingestion. All source data stays isolated. Location Block is unsupported because no verified native syslog export is available; no collector, extra software, SSH or firewall changes. Situation Room remains deferred.

### Situation Room (010d)

Use `?view=situationroom` for the saved choice or `?view=situationroom&source=0|1|…|10|demo` for explicit sources. Set the display anchor, motion, activity period and rate unit under Settings → Situation Room for each source. The wallboard uses the same source-specific stream and activity request as the analysis view. Top lists are over the retained recent firewall ring, not saved history. No history query is needed. The map shows a bounded selection, not every event; geographic arcs are indicative country-to-anchor connections. Counter pulses are session changes, separate from rolling totals. Browser-only preferences and hidden details are not access control. Use on a trusted LAN.


### Situation Room — Wow Foundation (010d.1.1)

The five activity instruments preserve their original completed-minute totals, rates, session counts and trend gaps. The three observation rings use each family's observed seconds divided by the requested period; a dashed empty ring and a dash mean no observations, not a measured zero or a protection failure. All four protection families retain independent event colors and meanings.

The Situation Room map retains the bundled country geometry and local projection. Static ocean and Antarctica labels are hidden when zoomed. Thermal memory shows the recency of newly received mapped firewall drops with land geometry, in three levels (0–15, 15–35, 35–60 seconds since arrival in the browser). It is not a rolling country count, historic replay, risk score, or proof of attacker location. The initial snapshot does not seed heat. Reset, stale transport and hidden pages clear it. A monotonic browser clock and one entry per mapped country bound the memory; the existing one-second wallboard tick updates the levels. No extra transport or server task. Static recency changes remain visible with reduced motion; geographic travel and arrival effects do not.

The origin glyph identifies the family and the arrival shield represents a logged firewall/blocklist drop or an IPS blocked alert action. An IPS alert with unknown action receives a detection glyph instead. DNS retains its symbolic local barrier, not a geographic destination or DNS response verdict. The existing limit of six active geographic arcs per family plus one DNS effect is unchanged; high activity suppresses the extra halos. Outbound effects, day/night, Observation Clock, Port Constellation, Intelligence Briefing, selectable Feel and skins are separate work. The decoration uses CSS tokens, no new dependencies or remote assets.

The optional IPFire wordmark was retired in 012i; see the General plain-text Situation Room label below.

### Situation Room — Wow Instruments (010d.1.2)

- Thermal memory remains one monotonic last-reception timestamp per country with land geometry, now using fresh mapped inbound firewall, IPS and blocklist records independently of arc eligibility/caps and motion settings. DNS and outbound/unknown/internal peers do not contribute. The three decay stages retain their relative thresholds over the selected 0/1/5/15/30/60-minute duration; 5 minutes is the default. Live/Demo room settings and resets are independent; the map key states recency, not risk. No persisted heat, no baseline or reconnect replay.
- Observation clock measures elapsed monotonic time since a new firewall drop reached this browser (not the firewall or server timestamp). Baselines, paused Demo, stale transport and hidden views clear it. A remote timestamp ahead of the display clock is reported rather than silently corrected. No claim of absence of attacks, complete observation or network safety.
- Port constellation replaces the existing recent firewall port chart, with five fixed slots and count-based node area above a legibility floor. TCP/UDP destination ports use the existing grouping, including the no-port/unknown bucket; the text equivalent retains exact counts and scope. Intelligence briefing uses deterministic top country/port groups, explicitly handles ties/empty/stale, and coalesces changes with a 15-second cooldown. No added server work or cross-family totals.

**010d.1.2 TV refinement:** Origin markers in Situation Room are now visible only after a new observation, with independent per-country/family recency and ten opacity levels over the thermal duration (five-minute marker fade if thermal fill is off). Reset, stale and hidden views clear recency; ordinary Live/Demo maps are unchanged. Clock red denotes the zero-second display interval after a new firewall drop; green denotes elapsed time, not safety. The five port nodes scale from 15 to 30 SVG units with a readable floor and relative label sizes. A dedicated briefing panel rotates changed local facts (country, port, latest firewall, IPS, blocklist, completed DNS minute, coverage and received session count), no queue or replay of animations on baseline, and no private details. Independent room settings allow off/10/20/30/60-second refresh checks (10 default); at most one heads-up, suppressed during zoom, map fullscreen, hidden/stale, paused Demo, disabled motion, reduced motion and narrow layouts. No external news or network activity.

**010d.1.2 second TV refinement:** Destination clock follows the selected room country using a local representative IANA zone (public-domain tzdb 2025b `zone.tab`, with explicit representative city choices for multi-zone countries). The city/zone is shown; the browser supplies DST rules. Missing selection, Antarctica or an unavailable zone shows a dash instead of substituting display-local time. This does not synchronize the NAS/display clocks. The UTC clock and local receipt times in the recent feeds remain unchanged. The wide wallboard fits synchronized 2:1 SVG layers into remaining space using a size container; compact session/coverage labels and the lower map key preserve the legend and recency semantics. Verbose diagnostics remain accessible through Map details. Zoom and map fullscreen put the key outside the map, and smaller views may scroll.

Briefing suppresses individual latest-record headlines and routine coverage/counter updates. It reports country or port concentration (at least ten retained firewall records, unique leader, at least 40% share), geographic spread (at least five known countries in at least ten records), at least three hostile-rule matches, repeated IPS SID or blocklist matches (at least three), outbound IPS/blocklist observations, and storage warnings/gaps. For activity changes, it compares only two adjacent equal-duration fully observed completed buckets using family-specific coverage, with an absolute difference of at least five and at least a twofold change. No inference of attacker identity, services, risk, actual routes or combined attacks. Facts use the existing bounded snapshots/reports; unchanged headlines do not animate simply because a report timestamp changes. The existing per-source briefing interval, no-backlog behavior and motion limits remain.

**010d.1.2 third TV refinement:** Observation Clock resets on any positive protection-family session delta (firewall, blocklists, IPS or DNS, including aggregate-only DNS), not on received-only traffic. Baselines, pause and stale semantics remain unchanged. Origin marker fade has an independent per-room preference (15/30/60/300/900/1800/3600 seconds, default 300), even if thermal memory is off. Arrival shields are green for logged drops or IPS blocked actions only; unknown IPS actions retain the cyan detection symbol and DNS its purple local barrier. Green is a visual convention, not a safety assertion. IPS recent rows show the logged signature (SID fallback), action and direction with ellipsis; no endpoint fields added. Observed DNS minute zeros are green, positive counts red; missing observations have no signal color. The former coverage panel now shows shares of four session record counts, excluding received syslog; overlapping records are not deduplicated and percentages are not unique attacks or protection effectiveness. No records yields unavailable percentages; a measured zero in a nonempty mix yields 0%. Family-specific completed-minute coverage remains in the activity cards and the existing coverage footer.

### Situation Room — Living Earth: Day & Night (010d.1.3)

Settings offers independent Situation Room Live and Demo choices: Off, Terminator only, or Subtle shading (default). The geometric solar horizon is calculated locally from the display clock in UTC using approximate J2000 solar coordinates, without atmospheric refraction, twilight, terrain or weather. The night hemisphere wraps across the date line and accounts for polar day/night. The SVG layer follows the existing viewBox, below labels, markers and interception effects; no animated transition or new data request. The existing visible-view clock refreshes it when the UTC minute changes, even when event transport is stale or animations are disabled. Hidden views do not calculate it. Map details identifies the layer and its time basis. Ordinary Live/Demo maps, storage and data collection are unchanged. Display clock accuracy matters; this is not a time synchronization mechanism or a security metric.

### Outbound Interception (010d.1.4)

Both map views use the same existing mapped external-peer and direction metadata. An outbound IPS or blocklist event starts at the selected display anchor and points toward the estimated peer country with a tangent-aligned double chevron in the family color. For a logged blocklist drop or IPS blocked alert action, the solid trace ends at the earlier of 25% of the symbolic curve or 45 SVG units from its start with a green shield; the dashed full curve indicates the estimated peer, not traffic that reached it. For unknown IPS action the trace ends with a cyan detection glyph, not a shield or a delivery verdict. Unknown/internal direction, missing peers and unmapped countries do not animate. Thermal memory and persistent origin markers remain inbound-only, including in reduced motion. The existing per-family and shared arc limits, density, reset, no-replay and visibility rules apply to both directions together. No new data collection or backend changes beyond the patch version.

### Feel Foundation & Security Operations (010d.1.5)

The Situation Room route accepts the saved choice or an explicit source; the older source=live alias still selects combined Live. Each source has its own validated browser-local `feel` preference (`command-center` default, `security-operations`); Settings saves immediately, reload the wallboard to apply. Reset restores the default. The other room settings remain source-local and shared across Feel. The selected Feel supplies its recommended composition, not a customizable layout. The heading identifies the Feel; the original optional IPFire wordmark remains unchanged. Country flags use a local SVG sprite (Twemoji artwork; see LICENSES.md) in both Feel rankings and the merged event feed. Unsupported region codes remain text-only. The wide Security Operations map uses the remaining stage height and width at its original 2:1 aspect ratio, with the key outside the stage.

Security Operations uses the same SVG map, effects, single selected-source transport and existing 15-second activity report. The five KPI retain their real meanings, including received messages (not a protection family). Coverage is receiver observation over the selected period, not protection effectiveness; family-specific coverage remains visible. Trend and spectrum reuse the report's completed UTC buckets: line gaps are not joined, hollow points/outlined cells denote partial observation, dashed cells denote missing data and observed zero is distinct. The common trend scale is counts, not rates. Spectrum intensity is relative within each family, not a cross-family rate comparison. The mix donut uses session record shares, not a count of unique attacks. Rankings remain the latest up to 100 firewall records, including unknown groups; percentages use that sample denominator. The five newest entries are selected from bounded retained family records and available DNS minute aggregates (labeled as such), never exposing DNS domain or client strings. No new server data, transport, dependency or schema. No extra historical ranking queries. Narrow views scroll; practical TV verification remains necessary.

**010d.1.5 fourth TV refinement:** Security Operations has its own cartographic palette and SOC symbols; the selected display anchor is not a verdict. The hand-authored approximate urban anchors are decorative, not measured illumination, population, or traffic. They are clipped to the existing solar night geometry on the same UTC-minute tick, only in Security Operations when Day & Night is enabled. No additional timer, network, storage or dependency. The map reset restores zoom/pan (disabled at the default extent), never clears observation history. The wide unzoomed key overlays Antarctica; zoom/fullscreen retain the separate key.


### Sentinel projected silhouette light (010d.1.6-fix17.1)

The Sentinel sea and its static two-stroke edge light share the same closed perimeter generated by the existing full-world projection, including the projected Arctic and Antarctic edges. The edge light is drawn above land and night shading, below the projector and event markers. The larger circular clip remains unchanged for event geometry. The contour is rebuilt only on projection changes and removed in flat map mode; no new animation, filter, network request or data path.

### Sentinel final refinements (010d.1.6-fix16)

Sentinel observation badges prefer the latest fully observed adjacent pair and may fall back at most two bucket positions within the latest four completed report buckets. An asterisk marks the earlier pair; the tooltip gives the precise UTC end and both counts. If no comparable pair exists, show unavailable. Intelligence Briefing retains the stricter latest-pair criterion. A source-local period report that arrives before the first event snapshot is not discarded by the visual reset; transport interruption and visibility still clear stale trend data. The shared repeated-IPS fact groups by SID as before, uses the latest available logged signature name, retains SID in scope and falls back to SID if no name is available. The visible count is reserved separately from the bounded name display. No external lookup. Sentinel country shares include their country code (or `?` for unknown), and compact feed columns allocate more width to action details. The globe limb is a static narrow SVG gradient and line, only in globe mode, without changing projection or event geometry.

### Sentinel precision instruments (010d.1.6-fix15)

The default origin marker fade is now 15 seconds for both Situation Room sources, regardless of Feel. Explicit browser-local values remain unchanged; resetting the corresponding preferences restores the new default. Thermal memory is still independent.

Sentinel observation badges and briefing activity comparisons use the same adjacent completed-bucket calculation. Each comparison requires two fully observed buckets of equal duration in the selected report ending at its reported window end, using the appropriate receiver, protection or DNS coverage. The arrow shows the difference in logged record counts, not a session increment, rate change, risk or safety assessment. Incomplete, unavailable or nonadjacent reports do not produce a trend. The report's bucket duration is visible; no additional requests are made.

The Sentinel feed retains its semantic table with shorter visible country codes, local flags and compact actions; full country and action text remain in accessible labels and titles. DNS aggregate minute semantics and endpoint masking are unchanged. Country and port constellations use the same recent firewall sample. The port highlight is a short opacity-only pulse for matching currently displayed groups on new records, at most once per second, with no queue or replay. It respects motion, visibility and pause. The prior approved regional globe, projector and receiver coverage timeline are retained. The other Feel keep their existing presentation. Residual lag reported on a loaded TV client is a deferred measurement issue, not a claim of resolved client performance. Native Docker, physical TV and final CI acceptance remain separate gates.

### Sentinel regional globes and polar silhouettes (010d.1.6-fix9)

Sentinel uses a custom rounded pseudocylindrical full-world projection, not a physical 3D globe or the literal Winkel Tripel projection. The central meridian is fixed at 0°, 120° E or 90° W according to the selected destination's representative longitude (Atlantic by default; west of 30° W uses Americas, from 60° E uses Asia-Pacific). The view does not rotate in response to traffic. Country rings are translated and clipped at the selected seam before projection; countries crossing that seam may appear in two parts on opposite edges. The same transform drives country anchors, all map effects and the geometric solar horizon. The flat World map remains available for the original flat view.

The polar treatment highlights the bundled Greenland and Antarctica outlines. The Arctic sea-ice silhouette is static decorative geometry, not measured or historical sea-ice extent. It has no role in observations or heat memory. The sphere, foreground light lift and pedestal remain local SVG/CSS. Night shade remains tied to display UTC; its opacity is reduced only in Sentinel globe mode. No new timers, dependencies, assets or network operations.

### Sentinel polar reveal and vertical world compression (010d.1.6-fix8)

Sentinel keeps the same circular Hammer full-world projection as fix7, but slightly compresses projected latitude so the Arctic and Antarctica stay visible inside the decorative sphere. The geometry is intentionally stylized rather than geodetically correct. The same projected points still drive land, mapped peers, destination, heat recency, solar shading and symbolic event paths, so no source semantics or limits change.

### Sentinel full-world projection and visible projector lift (010d.1.6-fix7)

Sentinel now uses a fixed circular Hammer world projection instead of an orthographic hemisphere. All mapped country representative points remain visible simultaneously, including the USA, Sweden and Australia. The projection deliberately distorts shape; the flat World map remains available. Natural Earth rings use the existing date-line seam. Night shading and terminator are clipped at that seam before projection. Geographic associations, direction, local DNS effects, heat recency and event limits are unchanged. Destination changes do not redraw or rotate geography. The static foreground lift and projector emitter are decorative, not data. Protection trend lines are unfilled and partial points hollow.

### Sentinel globe focus and neon markers (010d.1.6-fix5)

This refinement keeps the same lightweight SVG-only Sentinel implementation, but pushes three specific sketch-alignment details further: globe framing for far-east/far-south destinations, stronger origin/arrival beacons, and a brighter projector lift beneath the globe.

The globe remains a decorative hemisphere rather than a fully accurate camera model. The centering math now follows the selected destination more strongly when it is geographically far from Europe, which keeps destinations such as Australia visible more often without changing data scope, routing claims or the **World map** fallback.

The Top countries centerpiece now uses a more globe-like core with star accents behind it, while arrival/origin markers on the map receive additional concentric rings to better resemble the approved Sentinel / Futuristic sketch. No new dependencies, external assets, timers or network activity are introduced.

### Sentinel faux full-world globe and stronger halo (010d.1.6-fix6)

This refinement keeps Sentinel on the same lightweight SVG stack, but deliberately cheats further for sketch fidelity. The globe now renders a faint back-side land layer inside the disk, so users retain more global context in globe mode instead of losing Australia or the Americas completely when the decorative center shifts.

This is an intentional visual affordance, not a claim of true 3D visibility or geographic accuracy. The front-facing land layer, event markers and all retained data semantics remain unchanged, and the **World map** toggle still provides the unambiguous all-peers view.

The projector base is also brightened again with a stronger central lift and wider luminous rings under the globe, in response to review against the approved Sentinel sketch. No new dependencies, no remote assets, and no extra timers or storage are introduced.

### Sentinel / Futuristic visual polish (010d.1.6-fix4)

This follow-up keeps Sentinel on the same lightweight local SVG stack, but pushes the approved sketch further: brighter starfield treatment, stronger projector halos, a more translucent observation clock plate, more saturated thermal colors and clearer neon chart points. No WebGL, new APIs, remote assets or extra timers are introduced.

The globe-centering bias is reduced so eastern/southern destinations such as Australia still keep more of the world readable on the visible hemisphere. This remains a decorative projection choice rather than geographic accuracy beyond the bundled Natural Earth paths. The **World map** control still shows all mapped peers.

Port nodes and their list entries now use ranked accent colors, helping the right-hand instrument read closer to the sketch. Sentinel destination/origin glyphs receive stronger halo treatment, and the under-globe lift effect is reinforced both in the SVG scene and pedestal treatment. All existing scopes, privacy protections, event caps and source-local preferences remain unchanged.

### Sentinel / Futuristic visual rebuild (010d.1.6-fix3)

Sentinel uses a free-standing globe scene with local SVG sphere shading, a decorative atmospheric rim, fixed instrument ticks and a static projection pedestal behind its observation clock. These decorations are not measurements. Simulated night lights remain approximate city anchors; they are not measured illumination. No photorealistic imagery, extra animation loop or external resource is required. Active event rings use the existing bounded event groups and fade lifecycle, with reduced decorative detail at high activity. The World map switch removes the globe rim and pedestal; both map layers retain synchronized view boxes.

The left bank contains observation metrics, recent country nodes and receiver observation coverage. The right bank contains protection trend, recent port groups, the privacy-masked merged feed and briefing. A single bottom bank groups the four family-specific spectrum histograms, actual event color key and session protection record mix. Each spectrum group uses its own relative count scale and chronological completed buckets; groups must not be interpreted as a shared scale or a continuous timeline across families. The coverage strip mirrors the observed receiver percentage, not protection efficacy. Detailed source status and recency notes remain in Map details. The existing map key moves into fullscreen and back without duplication. All data scopes, privacy protections, limits and browser-local source preferences remain unchanged. The compact logo layout preserves the original logo and clear space. Native Docker, physical TV and CI acceptance remain separate gates.

### Sentinel / Futuristic (010d.1.6-fix1)

Sentinel remains the lightweight SVG-based feel, but the first fix patch strengthens the approved visual identity: sharper beveled HUD panels, a more holographic globe pedestal, brighter glow treatment and more sketch-like constellation widgets. The fix intentionally avoids new data sources, external assets, WebGL or heavier animation systems.

### Sentinel / Futuristic (010d.1.6)

Sentinel is a third source-local Feel (`sentinel`), using a compact observation column, circular local flag nodes, an orthographic globe, the shared protection charts, recent feed, port constellation, briefing, and record-mix instrument. Country-node areas above a readability floor reflect the top five retained firewall groups; shares use the entire retained sample, including unknown countries (shown as a question-mark node). Activity periods, per-family observation gaps and session totals retain their existing meanings. The geographic globe is a local vector projection of the bundled Natural Earth paths. It faces the selected destination from the west, or the Atlantic by default. Far-side representative points are not plotted on the front hemisphere: use the **World map** control to see all mapped peers. The projection switch is temporary and does not change Settings, source, filters, counts or recency. Changing projection clears current animations without replaying records. The same two synchronized SVG layers, bounded event transport, density limits, heat/fade, motion preferences, zoom/pan, fullscreen and UTC-minute solar update apply. Static simulated urban lights reuse the existing approximate city anchors, clipped to geometric night; they are not observed traffic or measured light. No WebGL, external assets, new backend data, requests, schema or dependencies. The visual reference is an illustration, not a source of numeric values. The wallboard is a vector interpretation, not a photorealistic globe. Test on the intended TV and verify native Docker/CI before acceptance.

### Sentinel contour halo correction (010d.1.6-fix17)
- Moved the Sentinel globe halo from an outer rim to a clipped inner edge light so the glow follows the visible globe instead of a separate ring around it.

### Sentinel dramatic contour halo (010d.1.6-fix17.2)
- Strengthened the approved projected Sentinel globe halo with layered static contour light and a brighter blue-white core, while keeping the halo aligned to the true projected silhouette.

### Sentinel balanced contour light (010d.1.6-fix17.3)

Reduce the width of all four static contour strokes and dim the middle latitudes more strongly than the poles. The projected silhouette, event clip, projector and map animation code are unchanged. Shared arc-animation lag is now reported on both desktop and TV, across all Feel; profile the common animation and rendering workload in a separate follow-up after Sentinel acceptance, before further Feel development. Do not infer the cause from NAS CPU alone.

### Sentinel cinematic refinement (010d.1.6-fix18)

The Sentinel-only visual pass keeps the accepted rounded full-world projection (three central meridians) and the fix17.3 contour paths and stroke widths. A static atmospheric gradient follows that same world outline; a second static gradient adds depth inside it. The two SVG view boxes remain synchronized. Existing simulated night-city anchors are slightly brighter; their count and geographic meaning are unchanged. A wider central column, smaller projector gap, revised panel lighting, header, typography and brighter existing event rings are presentation changes only. No new timers, filters, animations, external assets, data collection or dependencies. The shared arc-performance investigation remains a separate milestone. Validate the composition with long counters, missing data, Live/Demo, zoom, flat map, reduced motion and physical TV before accepting this patch.

### Sentinel optical refinement (010d.1.6-fix19)

Replace the wide fix18 atmosphere stroke with faint narrow outer contour strokes and a brighter thin core on the same projected world perimeter. Directional gradients model illustrative depth, not terrain or measured illumination. The existing approximate city anchors remain night-clipped; smaller warm glows and cores reduce visual clutter. HUD edge and corner lighting is concentrated on the existing panel shapes; the header and event beams use more restrained light. No change to layout dimensions, projector geometry, map projections, event types, motion scheduling, source data or other Feel. Validate the visual result on desktop and TV; shared animation profiling remains separate.

### Sentinel static surface and zoom (010d.1.6-fix20)

Sentinel uses a local, decorative vector surface texture derived from the existing projected country outlines, illustrative static cloud haze and deterministic simulated city-light clusters. These are not satellite imagery, measured terrain, actual clouds or illumination. The existing regional full-world projection and event coordinate system remain unchanged. At wide wallboard sizes, zoom uses the available center-stage width for both synchronized SVG layers. Cropping at the actual viewport boundary is expected at high magnification. The decorative projector is hidden while zoomed; the observation clock stays visible. Reset restores the default globe composition. No new dependencies, external requests or animation loops.

### Sentinel earth surface emphasis (010d.1.6-fix20.1)

Keep the fix20 local-only approach but make it visually explicit. Sentinel now layers stronger static biome tinting, contour-style relief patterns and clipped decorative terrain masses over the projected land shapes, plus clearer mist-like cloud bands and denser deterministic city-light clusters. These remain illustrative presentation assets only: no satellite imagery, live weather, measured terrain, traffic intensity or new external files. Heat colors are slightly more translucent so the surface treatment is still legible. Validate the globe on both desktop and TV with live heat activity, day/night shading, zoom and reduced motion.

### Sentinel Satellite Earth (010d.1.6-fix21)

Replace the illustrative surface art in fix20.1 with NASA Blue Marble (December 2004), NASA Black Marble (2016) and a static Solar System Scope cloud texture. The 1024 x 1024 WebP images are preprojected for each of the three existing central meridians using the inverse of `globeProjection`; the tiny folded polar seam uses the equatorward branch. The exact existing projected perimeter clips the images. Land borders and heat remain dynamic SVG; heat is more translucent in globe mode. The calculated terminator and historical night-light mask have a small static blur updated by the existing minute tick; no animation filter or new timer. The flat map and other Feel retain their simulated lights and existing rendering. Credits and license details are in LICENSES.md. Cloud imagery is illustrative; none of these raster layers reflects current weather, illumination or threat observations.

Maintainer preparation (Debian, once): install `python3-numpy` and `python3-pil`. Download the three original JPEG files from the exact URLs in `tools/prepare-sentinel-earth.py` (also in LICENSES.md), outside the repository. Run `python3 tools/prepare-sentinel-earth.py ../sentinel-earth-source/day.jpg ../sentinel-earth-source/night.jpg ../sentinel-earth-source/cloud.jpg`. Review nine generated WebP layers and `web/satellite/manifest.json`, including hashes and licensing, before building. All ten generated files must be committed with the patch after acceptance; normal Docker/Go builds and CI then run without downloading or converting imagery. The original source JPEGs are not required at runtime; retain them locally for reproducibility. No Python dependencies on QNAP.

Acceptance: verify the nine local asset routes and geographic alignment for Atlantic, Americas and Asia-Pacific, day/night off/line/shade, heat, Live/Demo, zoom/pan/reset/fullscreen, no external browser requests, other Feel, visual readability and client performance on desktop and TV. Compare the static blur and decoded texture cost separately from NAS CPU. No change to data storage or receiver configuration.

### Sentinel Satellite Earth cinematic finish (010d.1.6-fix21.1)

Retain the nine fix21 WebP assets and their manifest byte for byte; no texture regeneration is required. Reduce cloud opacity by about 28%, apply static color and alpha adjustments to the existing rasters, and strengthen the narrow layered atmosphere and directional depth without a broad opaque rim. The decorative dial has 24 ticks and 12 labels, 0 degrees at the top, independent of geographic coordinates or compass bearings; hide it while zoomed. Existing day/night mask, event geometry, source data, and animation scheduling are unchanged. Verify client performance on desktop and TV because static raster compositing still has a cost.

### Sentinel halo and day-night contrast (010d.1.6-fix21.2)

Keep the fix21.1 satellite assets and instrument ring, but push the globe finish one step further. The Earth now has a stronger yet still soft halo through an outer veil and brighter layered limb strokes, plus slightly deeper static sphere shading. Day/night separation is more cinematic by brightening the daytime texture grade, increasing the night-side shade opacity and using a slightly softer twilight blur. No new assets, no texture regeneration, no new timers, and no data or projection changes. Validate the effect on desktop and TV in Live and Demo, especially around the limb, terminator legibility and the balance between dark night oceans and visible historical city lights.

### 010d.1.7-fix1 — shared layout performance

Sentinel now always uses the accepted satellite globe; earlier descriptions of its optional flat-map switch are historical. The broad outer halo veil is removed, with the perimeter light retained. Situation Room isolates local layout using layout-only containment, retains identical marker nodes and avoids redundant status and chart DOM writes. Briefing flight uses asynchronous IntersectionObserver rectangles (no synchronous geometry query); the panel remains available when flight measurement is unsupported or suppressed. No transport or storage changes.

### 010d.1.7-fix2 — retained wallboard DOM

The fix1 TV traces still show document-wide layout cost (about 5.70 s for the main frame in SOC Burst and 2.82 s in Sentinel Normal). These are separate workloads, not a controlled comparison. Reconcile only the currently visible bounded rank, constellation and feed nodes. Matching display keys consume one node per occurrence; they are not record IDs or deduplication. No detached-node cache, new polling, or new containment rule. Measure equivalent workloads again before selecting additional layout changes.


## 012i — licensing, credits and plain-text wallboard label

The public `/credits` route is embedded and served locally under the same HTTP restrictions as the dashboard, without Admin. It has no background requests to attribution sites. Settings → General stores one validated browser-local Situation Room label (default IPFire, 10 UTF-16 code units maximum) for both sources and all Feels. The label is rendered as text, never HTML. Reset restores IPFire; the obsolete logo preference has no effect. The product name and Demo markings remain unchanged.

Docker builds retain the Go toolchain notices and installed runtime package inventory alongside the existing project source archive and Debian copyright notices. See [LICENSES.md](LICENSES.md) for audited provenance, scope and remaining per-image source-distribution checks. No new runtime dependency or background operation.

**012i-fix1:** Setup Guide, About and Licenses and credits are public read-only routes, linked from Admin login and cross-linked from each information page. One set of embedded HTML fragments supplies both the public pages and their Settings sections. Troubleshooting links to System Status and Data & Storage still require Admin when configured. Public information requests never query instance configuration or history.

## 012j — native distribution tests

CI uses native Linux amd64 and arm64 runners and common immutable base image indexes. The runtime remains a single non-root container with no new operational dependencies or background work. Build-stage and runtime package inventories, normalized project source, build references and file checksums are recorded under /usr/share/threatmap. Review per-platform scanning and exact dependency source availability reports before considering publication. See [DISTRIBUTION.md](DISTRIBUTION.md).

## 012j.1 — package updates and history connection hardening

Build and runtime stages upgrade already installed base packages using the configured signed Debian stable/security repositories before installing the required libraries. Local builds may reuse APT layers; refresh the cache for a new security review without changing the configured distribution. The history connection enables SQLite defensive mode, disables trusted schemas and limits attached databases to zero before any query, including on reopen. An existing database needs no migration for these settings. Run the normal race-enabled Go suites and native CI; do not treat a clean scanner result as proof of security. See [DISTRIBUTION.md](DISTRIBUTION.md) for the 012j baseline and follow-up evidence.

## 012j.3 — security review and source collection verification

The [dependency review](SECURITY-REVIEW.md) is tied to the exact 012j.2-fix1 CI evidence, not a future image. Run `sh tests/distribution.test.sh` for the offline source verification and archive tests. Collect and verify candidate-specific source packages on the build host as described in [DISTRIBUTION.md](DISTRIBUTION.md). There is no runtime or database change in this maintenance patch.

## 012k — distribution filesystem and build input checks

The final image is a single filesystem layer copied from the installed Debian runtime, not a static binary. Keep its explicit runtime metadata and volume ownership; native CI checks both. The new package-notice test is part of `sh tests/distribution.test.sh`. Native CI emits runtime and build source availability separately. See [DISTRIBUTION.md](DISTRIBUTION.md) and [LICENSES.md](LICENSES.md). No registry publishing is enabled.

## 012l — manual registry preflight

Normal main CI retains the existing native tests and evidence. The separate
**Release preflight (no publication)** workflow accepts a candidate version
and runs the same CI at the selected main commit. It uses a pinned registry
image on loopback only; the two native jobs independently verify the exact
scanned image, and a final job assembles an offline index plan. Run
`node --test tests/release-index.test.cjs` for offline index checks.
There is no package-write permission, GHCR authentication, image upload
or change to database, security configuration or runtime dependencies.
See [DISTRIBUTION.md](DISTRIBUTION.md).


## Screen protection (012n)

Two independent General browser preferences, `pixelShift` and `idleDimming`,
store validated minute intervals (zero = off) under the existing versioned
local storage namespace. Fix1 adds `dimmingStrength` (10–100% in steps of
10, default 30%). Reset General clears all three. No API/server state
or cross-device sync; reload other views after saving.

The shared controller is loaded only by Dashboard and Situation Room.
It cycles nine positions within ±3 CSS pixels by changing opposite
padding edges with a constant total. This preserves the map projection,
SVG layer alignment and hit testing; Dashboard reserves an extra 3px at
each vertical edge while enabled. The underlying body or fullscreen map
has its own base padding. No full-page transform, filter or animation.
An idle guard defers moving for ten seconds after interaction; sustained
pointer gestures also defer both protections. A fixed black overlay dims the visible surface without changing data
processing. Below 100%, trusted input restores brightness and the original
event still reaches its target. At 100% the blank overlay intercepts hit
testing and window capture consumes trusted wake events and their associated
release, repeated key and compatibility click events. A fresh deliberate
gesture works normally after the display has had a short paint grace period.
No extra timer is required. This is a browser-level blackout, not hardware
display power control. Hidden/BFCache pages clear protection state and timers, then
start a fresh inactivity interval when shown. Reduced-motion suppresses
pixel shifting but not independently enabled dimming. With both off,
no protection timer or event listener is installed; with either on,
at most one scheduled timer is used, no additional HTTP requests.
The settings persist only for this browser/origin.

Automated acceptance: `node --test tests/*.test.cjs` includes simulated
timers, preference validation/reset, event handling, fullscreen target
changes, visibility and page lifecycle. Native integration CI checks the
asset and view entry points. Practical acceptance: use the one-minute
choices for both options; reload Live and Demo, then each Situation Room
Feel. Wait without input; confirm the small shift and dimming, then move
the pointer or press a key. At 100%, focus a button before blackout and
check that the first Enter/Space press (including release/repeat) only wakes;
test a touch/click without preceding pointer movement and ensure the wake
gesture does not zoom, navigate or activate the hidden control. Confirm that
a subsequent visible gesture works and that 10% and 100% both persist. Repeat map fullscreen, zoom/pan (including the Sentinel globe), browser fullscreen, small/large viewports,
reduced motion, hidden tab/resume and both disabled. Check labels, DEMO
marks, controls, map layers, contrast and lack of unintended scrollbars,
and compare steady-state CPU/RAM. A physical display test is needed;
this is not a burn-in guarantee or a substitute for panel protection.


## Display usability review (012o)

Screen protection preferences are read when a display loads; the General
section explicitly reminds operators to reload any already-open Dashboard
or Situation Room, including after changing only dimming strength.
The browser-local storage model is unchanged.

Zoom in, then Tab to the map and use the arrow keys to pan ten percent of
the current view per keypress. The existing view bounds and synchronized
Situation Room motion layer apply to keyboard and pointer panning alike.
The map enters the tab order only while zoomed; Reset map returns focus
to Zoom in when the reset button was focused. Touch dragging on a zoomed
map pans it in both directions. An unzoomed map still permits normal page
scrolling. Reduced motion is independent of these deliberate interactions.
The map's zoomed state and pan hint also apply in fullscreen.

Practical release check: use both Dashboard sources and each Situation
Room Feel at 1920×1080 and narrow/mobile widths. Confirm DEMO labeling,
legibility (including the Dashboard light/system themes), keyboard focus,
zoom/pan/reset, map fullscreen and deep links. Verify UTC, destination
and observation clocks with an active and paused source. Test reduced
motion, and verify that the one-minute practical test of
screen protection uses reloaded displays after preference changes.
Physical TV checks and representative active Sentinel motion remain
operator acceptance checks, not inferred from source tests.


## Build identity (012p)

`cmd/threatmap/version.go` defines the development patch and default development version
(`1.3.0-dev`). Docker embeds its version argument, source revision and exact
project-source archive SHA-256 using the Go linker. Version reporting is
independent of environment variables, GeoIP, storage and server startup.
The build validates version/revision/hash syntax and requires a known
revision and hash for release-labelled executables. It does not infer a
clean Git commit from a dirty tree.

In a local development container, run `/threatmap --version` and inspect
`/usr/share/threatmap/build-info.tsv`; the archive SHA-256 must match
`source.tar.gz`. About (public and Admin) and System Status (Admin) must
show matching version, patch, revision, archive hash and platform.
For a source-only Go build the archive hash and revision may be unknown.
CI compares both binary identities, their exact executable hash, image
labels, TSV, HTTP responses and the actual source archive. The offline
index verification additionally requires the same source hash and patch
across both architectures. See [DISTRIBUTION.md](DISTRIBUTION.md) for the
separate future staging and release gates.

## Project presentation (012q)

README images depict the synthetic Demo only. Do not capture Live views or
publish private addresses, hostnames, firewall logs, credentials or other
operator information. Keep the visible DEMO marker and describe actual
screen content in alt text. Promotional captures are documentation assets,
not application assets; they must not be added to the web embed or served
by the runtime asset routes. Store the six WebP files in `docs/screenshots/`:
three wallboard captures and three consecutive Dashboard sections. Retain
DEMO labels, source attribution and image proportions. The README uses
a nine-second looping Sentinel Demo GIF (1280 × 686, 12 frames/s) as its
main image, linked to the original still WebP. The clip is visibly labelled
as a recording, not live traffic. Keep the still-image alternative and
avoid distracting cuts or flashes. Include the GIF in the Dockerfile's
explicit documentation COPY so archived README links and source rebuilds
remain complete; never add it to the embedded web directory. The other
captures remain in an expandable section, with the remaining Dashboard
details under a second expandable section. Preserve the existing map, flag and satellite
credits in [LICENSES.md](LICENSES.md) and [MAP-DATA.md](MAP-DATA.md).

The new FAQ, contribution guidelines and security policy are included in
the build's source archive. Check the README and documentation links after
changing headings, and verify that example shell commands are directly
copyable. Private vulnerability reporting must be enabled and checked by
the repository owner before publication. Source-build instructions remain
the default until a public image has actually been approved and verified.

## 012r — Exact-image retention rehearsal and review gate

The manual preflight now seals and re-verifies exact native registry
objects and the scanned archive outside the public evidence directory.
The two-platform index checks the receipt identity against the scanner
report. Normal CI still has read-only permissions and does not upload
image bytes. Runner-local bundles are disposable; durable private
staging remains a separately authorized step. Run
`node --test tests/release-index.test.cjs` to test the seal, byte identity,
wrong/missing/extra files, layer diff ID and scanner/package comparison
logic on synthetic fixtures without Docker or network access. The full
native preflight is required to exercise actual registry transfer.
See [DISTRIBUTION.md](DISTRIBUTION.md#012r--exact-native-bundle-verification-no-publication).

## 012t — Private staging verification

The common native tests now live in `.github/workflows/native-ci.yml`.
The CI and preflight wrappers call the same commit with read-only
permissions; only the separate owner-confirmed staging wrapper grants
package-write permission. The native workflow includes a synthetic local
Docker carrier import/copy check. Run `node --test tests/private-staging.test.cjs`
for offline command-boundary, privacy and receipt tests. These mock GitHub
and Docker and never contact GHCR. The exact metadata API request and
its error and response-shape handling are tested offline (012t-fix1).
Real bundle integrity is independently
covered by `tests/release-index.test.cjs` and the registry rehearsal.
See [DISTRIBUTION.md](DISTRIBUTION.md#012t--private-ghcr-bundle-retention-manual-no-public-release)
for required maintainer setup and the separate private retrieval run.

### 012u delivery tools

The maintainer-side `tools/release-delivery.cjs` tool uses the retained
native bundles, independently hashed index artifact and already downloaded
source inputs. It does not rebuild or publish an image. Use the private
backup and loopback registry rehearsal described in
[DISTRIBUTION.md](DISTRIBUTION.md#offline-source-collection-and-exact-delivery-rehearsal-012u).
The Node tests cover descriptor transfers and fail-closed paths with a
mock registry transport; an actual local Docker registry round trip is a
separate integration check. Ordinary CI still has no publication permissions.

### 012v license and source review

The [candidate licensing review](LICENSE-REVIEW.md) records the exact
RC1 notice checks and remaining stable-release obligations. The unchanged
map/flag inputs are pinned by `docs/MAP-ASSET-SHA256SUMS` and tested in
the distribution check. Future intentional changes require an updated
provenance review. The maintainer source collector also preserves native
build records; original 012u seals remain historical. No promotion or
new runtime dependency is introduced.

### 012w source-aware scanner review

The maintainer-only `tools/release-review.cjs` now groups scanner records
by the exact installed source/version and advisory ID in addition to
the unmodified record-level delta. A Debian package must map uniquely
to its installed binary/version in the native inventory. Unit tests
cover architecture suffixes, binary-only rebuilds, duplicates, changes
inside groups, missing/ambiguous mappings and non-Debian findings.
Both original retained RC1 evidence sets were compared against 012s.
This is offline review tooling; application runtime and package
versions are unchanged. See [SECURITY-REVIEW.md](SECURITY-REVIEW.md)
for the current review record and remaining approval requirements.


### 012x first-release tooling

See [RELEASE.md](RELEASE.md) for the stable-only export, private final
package transfer, independent Skopeo read-back and public source checks.
All transfer operations are maintainer initiated; unit tests use
synthetic evidence and mocked metadata/downloads. The independently
sealed RC1 can rehearse Skopeo between two disposable loopback registries
without any GHCR access. Skopeo is not shipped in the application.
The merged release Compose model is tested to remove the build
configuration while preserving all other runtime service settings.

### Automated release preparation

Patch 013a extends the manual private staging workflow with optional
`prepare_delivery`. Normal CI does not collect or publish release
artifacts. Run `node --test tests/automated-delivery.test.cjs` to test
source selection and missing-input handling without network or Docker.
See [Release](RELEASE.md) for the rehearsal procedure. The helper also
accepts local already-verified native bundles and the exact published
1.0.0 source archive for offline regression testing.

### Automated stable publication (013b)

The owner can release a tested main commit by pushing a new stable v-tag. Use the manual dispatch of the same workflow for a no-publication rehearsal. See [RELEASE.md](RELEASE.md). Run `node --test tests/automated-publish.test.cjs tests/release-delivery.test.cjs tests/private-staging.test.cjs` to test publication ordering, event guards and advisory scan reporting without public writes.


## 015a — Multiple firewall receiver

The single UDP listener resolves the normalized transport address against
at most ten immutable configured slots before forwarding or parsing.
All accepted records enter the existing bounded aggregate Live store once;
each firewall uses its own WAN interface, protected boundaries and WAN
observation. Session receive/match counters are kept in a fixed-size
array and exposed with ID/name in Live status; detailed network boundaries
are only present in Admin Settings. No new sockets, queues, workers,
GeoIP instances or per-firewall database files. Demo does not enter this
path. New live parsed records carry firewall_id; missing/zero is unknown
for historical Live records, never an actual firewall. The next milestone
will introduce per-firewall time series and report selection. See
[installation](INSTALL.md#multiple-ipfire-firewalls-optional) for config
and [history](HISTORY.md) for v7 migration. Do not reassign existing slots.

## 015b — Scoped Live reports

Each configured Live slot owns a bounded recent-record view with its own
session counters and stream snapshot, populated from the already parsed
and classified record. The combined view and one history writer still
receive each record once. No independent listener, updater, publisher
thread or queue per slot. The existing Live publisher visits subscribed
slot hubs only; all Live event responses share one semaphore, and all
Live/SSE clients and history requests retain their existing shared limits.
One Live sampler records per-slot counters in completed minutes. Minute
records remain bounded by configured slots (max ten) and the existing
seven-day ring; Demo has no slot entries. Scope is an immutable route
binding, not arbitrary request SQL. Tests cover sparse IDs, independent
session buffers, filtered history/period statistics, transactional
migration and minute persistence. The browser remains combined Live or Demo
until the next milestone; see [history](HISTORY.md#schema-v8-015b) for APIs
and coverage semantics.


## Display source selection (015c)

The server renders the enabled source choices using configured slot IDs and
escaped names. A host-local, non-authentication cookie stores just `0`,
`1`–`10` or `demo`; it is not an environment variable or an Admin session.
The server validates it on every unqualified view request. An unavailable
saved choice falls back to the enabled default; invalid or unavailable
explicit choices never render a streaming page. Reset General selects the
default. Explicit bookmarks remain pinned on reload.

The rendered document fixes `data-source` (Live or Demo) and
`data-firewall-id` (zero or a configured slot). A shared browser scope helper
constructs the API prefix for SSE, fallback polling, activity, history and
statistics. The response identity is validated before rendering; switching
views loads a new document rather than retaining stale events. No extra
polling, server receiver, DB or schema migration is introduced. History and
activity for a numbered slot exclude older unattributed records and show
that storage diagnostics apply to the shared Live database.


### 016a — Situation Room Skins

Keep Skin separate from Feel, data source, layout and data-driven Wow effects.
`preferences.js` owns the validated catalogue and room-local Skin settings;
`skins.js` selects an original artwork painter and mounts the common header
slot. `skins.css` owns peripheral decoration and motion. The existing header
isolation keeps the decoration behind the contents; the outer gutter layer
is behind all panels and has no pointer events. None mounts nothing. No
changes to maps, event colours, document flow, network, storage or telemetry.

Aurora paints two 960×192 Canvas 2D textures once (about 1.41 MiB of raw RGBA
pixels, excluding browser overhead). Each uses layered, translucent vertical
rays and a folded curve. CSS moves the textures slowly with `transform` only;
there are no redraw loops, timers or extra requests. Canvas failures leave a
static CSS glow. Intensity is relative to the safe visual ceiling; it is not
an unrestricted opacity overlay. Static mode, visibility, fullscreen and
page lifecycle suppress animation. Print suppresses decoration. As of
022a-fix2, reduced motion supplies only an unset motion default; forced
colours no longer switch off decorations or override the Skin style.
The fullscreen map stays unskinned.

To add a Skin, extend the catalogue, register a bounded painter and supply
its decorative CSS variables and optional transform animation. Reuse the
header slot and lifecycle; do not attach decorative effects to event layers
or overwrite semantic colours. Future light Feels can select the lower
`data-skin-tone=light` ceiling and must be visually checked for contrast.
A future Skin requiring other surfaces should extend the shared slot contract
rather than modifying individual Feels. Artwork is original project code
under the project license, not a downloaded image or remote service.

Test all three Feels, Live and Demo, None, maximum intensity, reduced motion,
static/slow controls, fullscreen, dimming and mobile/TV layouts. Verify no
skin nodes on None, no per-frame drawing, and no new API traffic. Check client
GPU/CPU separately from NAS usage. Do not claim compatibility with unbuilt Feels.

### 016b — Winter

Winter demonstrates reuse of the Skin catalogue, shared slot and motion
lifecycle without changing individual Feels. The static ice crystals and
slow snowfall are two separate Canvas 2D layers. The painter derives the
texture aspect once from the header and clamps the tile height to 24–96
pixels. Both textures are 960 pixels wide; the snow texture contains two
identical vertical tiles and translates down by one tile every 28 seconds.
Neither texture exceeds the existing Aurora 960×192 allocation limit.
The snowfall helper is deterministic and reusable (for example for the
future Christmas Skin), with a fixed 42 flakes per tile, no DOM particles,
no per-frame painting or timer, and no data-driven randomness. The header
clips the snow and the original Skin safety ceilings remain unchanged.

The shared renderer now accepts an optional painter-specific size function
and marks each canvas with its logical layer index. Keep this explicit
identity even if an individual canvas fails. The CSS-only ambient fallback
remains visible if Canvas 2D is unavailable. At resize, the artwork scales
with the header; a reload recreates aspect-matched textures. Use the existing
static and slow-motion control, pause rules and local source preferences.
No new server configuration or dependencies are required.

### 016c — Christmas

Christmas uses the shared Skin registry, snowy texture sizing and the same
vertical tiling and motion lifecycle as Winter. Its static header layer
contains deterministic hand-drawn evergreen sprigs, seven hanging stars
and a small row of gold beads; the CSS perimeter supplies warm accents.
It introduces no new assets, animation loop, third texture or event
overlap. The original maximum opacity and texture limits remain unchanged.

The preference catalogue exposes which Skins support snow. The room-local
`skinSnow` preference is validated as a boolean string, defaults to true
and resets with the other Situation Room preferences. The Snowfall row is
only shown for Winter and Christmas, and motion is disabled in Settings
when snowfall is off. At initialization a disabled snow layer is not
allocated or painted. Each source shares this preference between the two
snowy Skins, independently of the other source. Static mode instead
preserves the snow texture without animation. None and Aurora remain
unchanged, as do the map and all individual Feels.


### 016d — Enhanced Skins

`skinStyle` is a validated room-local browser preference with three values:
`subtle` (default for existing and new installations), `medium` and `extreme`.
It resets with the remaining Situation Room settings. Style controls which
surfaces receive decorative paint; `skinIntensity` remains the relative
strength. None still creates no canvas or listeners. Settings uses three
fieldsets: Appearance, Map & animation, Statistics & information, with one
reset per source. Only Appearance has Skin controls; Snowfall remains
conditional and independent of the selected style.

The shared CSS contract now takes palette tokens (`--skin-face-top`,
`--skin-face-bottom`, `--skin-edge-color`, `--skin-haze-color`,
`--skin-second-color`) and a static `--skin-extreme-ornament` background.
Medium uses dark coordinated gradients and side/bottom frame accents.
Extreme adds original CSS corner motifs, a stronger header and map-shell
lighting; the actual map SVG, event layers, controls, semantic family colours,
source identifiers and stale indicators are not recoloured. The Sentinel
adapter sets its existing `--hud-surface` and `--hud-light` tokens instead of
creating rectangular panels; stale edge paint retains priority. New dark
Feels can reuse the rectangular surface classes or supply a shape adapter.
A light Feel should set `data-skin-tone=light` and define/test an appropriate
light palette before enabling expanded panel decoration. Older clients without
`color-mix` retain the original panel appearance.

Extreme can allocate at most one extra Canvas 2D atmosphere behind all
wallboard content: a 960×192 Aurora curtain, or for Winter and Christmas
with Snowfall on, a bounded 640×720 snow texture (96 flakes per tile,
48-second CSS translation). Panels remain static. Other styles keep the
two original bounded header textures. Snowfall off omits both
snow layers, static mode retains still imagery, and hidden/fullscreen
rules use the shared lifecycle (see 022a-fix2 for explicit preferences). Print
and map-only fullscreen do not receive the new decorative surfaces.
No external assets, JS animation loop, per-panel canvases, new API traffic,
server configuration or new dependencies. The expanded Skin surfaces must
be checked in every real Feel and on TV/mobile layouts before claiming
visual acceptance; separate client performance from server resource usage.


### 016e — Immersive Skins

The 016d Extreme repeated CSS ornaments are replaced by one static scene per
Skin. Three new original generated WebP images (1600 × 900, 278,000 bytes
combined) live in `web/skin-art`; provenance is in its ARTWORK.md. The Go
asset test verifies their exact hashes, size budget, MIME and explicit routes.
They are included in the Docker build and corresponding source archive.
Only the selected Extreme scene is referenced by a rendered CSS background.
No third-party imagery is copied, no browser requests leave ThreatMap, and
no generation or conversion software is required at build or runtime.

The four reusable slots are the scene/atmosphere (`--skin-scene`, existing
motion texture), materials (face/glass tokens), lighting/decorations (scene,
frame and haze), and the existing motion lifecycle. One viewport scene lies
behind all instruments. Dark glass surfaces reveal the spatially corresponding
part of the imagery; dense data cards and footer have darker backings.
Medium retains opaque material surfaces with a richer tint, and Subtle is
unchanged. No repeated corner icons, per-card image, filter, layout change,
or recolouring of semantic data. Sentinel still uses the existing HUD face
and edge slots. Future light Feels opt out until their palettes are reviewed.

In Extreme with colour-mix support, the original header canvases are not
allocated. Only the one existing bounded atmosphere can be painted; Aurora
has a lower opacity so the static scene remains primary, and the optional
snowfall setting still controls the entire snow effect. Legacy browsers and
light Feels use the original header artwork. Reduced motion, forced colours,
fullscreen and page visibility retain their existing handling. The scene
is not part of the map-only fullscreen subtree. On narrow portrait screens,
fit the scene's full width near the top rather than cropping its edges.
Check all current Feels on actual large and small displays before accepting
the visual balance; the contrast scrim and glass are intentionally adjustable.


### 016f — Refined Medium skins

Medium reuses the 016e scene assets and renders the selected image once in
the viewport's existing decorative layer. A radial veil fades the central
art into the Feel background. The higher-transmission point of each selected
instrument's radial material fades into an opaque tint toward the interior.
The shared role selectors and local origin token allow future Feels to
reuse the palette without repeating motifs or creating another image layer.
Sentinel retains its clipped HUD surfaces; its combined bottom strip stays
opaque. Data-heavy panels, map paint and footer legibility are preserved.
The header keeps its original animation on top of a softly tinted face.

The existing relative intensity scales scene visibility and glass transmission.
Medium is independent of Extreme and Subtle; no changes to the motion
lifecycle, preferences, data, assets or server APIs. Colour-mix support is
required for the new materials; light Feels, forced colours and print retain
the existing fallback. Narrow screens fit the scene near the top. Review the
actual visuals on TV and desktop across all three current Feels; the automated
checks enforce structure and resource limits, not perceptual contrast.


### 017a — Persistent display profiles

The five preference scopes in `web/preferences.js` are captured with validated defaults, including the browser's reduced-motion preference for unset map animation and Skin motion (Skin motion since 022a-fix2). The server independently validates allowed scopes, fields and values before persisting a versioned JSON file at `/data/display-profiles.json`. IDs use lowercase ASCII letters, digits and single internal hyphens (1–40 characters). The store is bounded to 32 profiles, 8 KiB per management request, and 128 KiB on disk. Writes use same-directory private temporary files, flush and atomic rename. Failure to load existing data prevents profile edits rather than overwriting it; ordinary displays are unaffected.

`GET /api/display-profiles` lists profiles for Admin; `POST /api/display-profiles` accepts explicit create/replace/delete commands and requires the non-simple `X-ThreatMap-Profiles: 1` header and the existing Admin/origin boundary. Viewing a profile through `settings=<id>` embeds escaped, non-executable JSON in the HTML before preference initialization, so no additional network request, browser storage access or server update is required. Each page uses a disposable in-memory preference store. Missing fields use existing display defaults. Invalid or unavailable profile links fail explicitly. The source and view query parameters remain independent; existing browser-local settings and links are unchanged.

When adding a display preference, update the snapshot schema, server-side allowlist, and tests together. Never include a server setting, credential or Demo generator action. Existing sparse profiles fall back to application defaults. Test persistence, access boundaries, malformed profiles, data source isolation and browser-local preference isolation. Docker CI runs the native and JavaScript suites for both architectures.


### 017a-fix1 — Release read reliability

Transient network errors and HTTP 408/429/500/502/503/504 during read-only release verification are retried up to four attempts (2, 4 and 8 seconds of backoff). Newly published release metadata and source assets also tolerate transient HTTP 404. Each interrupted asset stream restarts from the public URL and computes the full size and SHA-256 again. Verification failures such as bad digests, unknown redirects, access denial or an occupied tag are not retried as successful publication. No public write is automatically repeated. The publishing log names each phase and each anonymous source asset, with safe error categories rather than signed URLs, credentials or arbitrary network error messages. If a release is incomplete after publishing its source, keep its tag and use a new version instead of overwriting published evidence.


### 017a-fix2 — Display profile feedback

The name field checks the loaded profile list and offers an explicitly confirmed update for existing names. A stale list must never result in an implicit overwrite: the API still distinguishes create and replace. Save, management and link feedback are separate live status regions next to their controls. A successful write followed by a failed list refresh is reported as saved with a refresh warning, not as a failed write. No API, persistence or link format change.

### 017a-fix3 — Source-independent display profiles and staging retry

Named profiles now store three scopes: `general`, `dashboard` and `situationroom`. Saving or replacing a profile captures the browser preferences for the source currently selected in General (Demo or Live, including numbered firewalls). The link builder source is independent. A linked display maps the same saved scopes into both Live and Demo in its disposable preference store; normal browser-local settings remain separate. Version 1 profile files are validated and converted in memory, preferring each Live scope and falling back to Demo if missing. The file is written as version 2 only on an explicit successful Admin change. Names and links are retained; changing the chosen appearance requires updating the profile. Older builds cannot read the version 2 file.

Private carrier uploads retry GHCR’s `unknown blob` response at most three times with increasing delays (5, 10 and 15 seconds), using the same imported image and tag. Check package privacy again before each retry. Permission and other errors fail immediately. A receipt requires a successful push and valid digest, and independent retrieval and bundle verification remain mandatory.

## User documentation and contextual help (018a)

The [user guide](USER-GUIDE.md) is the user-facing reference for Settings,
views, display profiles and interpreting counts. Keep its top-level section
anchors stable: the Settings help links open those exact GitHub sections in
a new tab. They are ordinary links and do not fetch external content until
a user follows them. Update the guide alongside preference or UI changes;
keep install commands in [INSTALL.md](INSTALL.md), release automation in
[RELEASE.md](RELEASE.md) and asset provenance in [LICENSES.md](LICENSES.md).
The Docker source archive includes the guide. The distribution and preference
tests check the artwork inventory and help-link contract.

## Visual documentation (018b)

Only reviewed synthetic Demo captures, non-sensitive display settings and
local documentation assets belong in `docs/screenshots/`. Keep the README
short: use linked static thumbnails for every Feel and place full-size
examples in the [Feel Gallery](FEEL-GALLERY.md), with animations first and
expandable stills for all seven Feels. Keep Skin comparisons and
usage instructions in the User Guide. Preserve
original asset terms and attribution, update the
[screenshot inventory](screenshots/README.md) and its checksums, and include
each exact file in the Dockerfile source selection. The documentation and
distribution tests verify links, inventory, and bytes. Screenshots are
packaged as project source, not loaded by the application at runtime.


## Threat Operations / Tactical (019a–019a-fix5)

The fourth Feel uses `tactical` in the shared preference and display-profile
validation. It reuses the established source-local activity, recent lists,
observation telemetry, map renderer and Skin materials. The coverage
needle reflects observed receiver time, not protection quality. The
briefing uses logged signature names when available; the Tactical layout
renders the rotating factual text below recent events, not over the map.

Only Tactical requests `watch=1` on the existing scoped activity endpoint.
The optional `watch` object contains `from`, `to`, `as_of` and twelve five-minute
`buckets`. The server aligns the end to the most recent completed UTC
five-minute boundary and reuses the activity tracker with the same firewall
scope (or Demo store). Ordinary period reports and retention are unchanged.
The client validates alignment and bucket order, reverses the buckets for
newest-first display and normalizes counts within each family by its peak
(with a floor of one). Nonzero opacity is 0.16 + 0.84 × intensity^4.5;
observed zero, missing and partial coverage remain distinct. The normal
15-second activity refresh can wake just after a boundary; a confirmed
adjacent bucket update animates a 30° clockwise step. A five-second sweep
and countdown use the server clock sample. No additional polling loop,
schema, event queue or server task is introduced.

Map motion reuses a bounded numerical arc-length table. Six short contact
dashes travel with the head; three bright and three fading. For Tactical
only, line/circle intersections with five decorative destination rings are
computed once per active arc, limited to two crossings per ring and to the
actual head travel cutoff. A radar-green 700 ms flash is created at each
crossing and is removed with existing animation lifecycle cleanup. The DNS
local half-loop crosses the inner two rings and retains its local barrier;
no DNS geography is inferred. Existing animation caps, reduced motion,
source resets, page visibility and fullscreen controls still apply.
No new runtime dependencies or external services.

### 022a-fix2 — User-controlled display preferences

The resolved map and Skin motion preferences are initialized once per
document from a saved value or, only when unset, the reduced-motion
default. Profile snapshots and Feel rotations preserve the same resolved
values. All display-specific animation rules follow the chosen state,
including inline Dashboard highlights. Skin style, snowfall, pixel shift
and rotation transitions are not vetoed by operating-system preferences.
Browser-managed forced colours and native View Transition availability
remain outside the application's control; unsupported crossfade uses fade.
Retain existing print suppression, idle/input safety and hidden/fullscreen
lifecycle rules. No change to source streams, storage or capture limits.

### Canopy snapshot continuity

Event snapshots expose `as_of` (server UTC snapshot clock); an initial SSE subscriber receives a current clock even without new events. The optional Demo state includes `paused_at` while paused. Living Canopy uses these references to restore only retained records within Thermal memory duration without making them fresh or replaying animations.


### Forest Observatory (019f-fix5–fix7)

Living Canopy rearranges shared Situation Room instruments instead of
duplicating data or requests. Its side panels fit wide wallboards, with
normal page scrolling on small viewports and a bounded chronological
feed of up to twelve observations. The standard activity report supplies
twelve five-minute buckets for the last hour; each family has its own
count scale. Fully observed buckets form smooth curves, partially
observed counts appear as separate open markers, and missing observations
remain gaps. No special one-minute request option remains. Thermal memory,
session totals and selected-period chart/rate scopes are independent.
