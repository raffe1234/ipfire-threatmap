# IPFire ThreatMap

Lightweight, real-time dashboard for blocked inbound packets reported by an IPFire firewall. An independent community project, not an official IPFire product.

**Status:** development preview. Build locally from source; prebuilt multi-architecture images are not available yet.

## Features

- Optional bounded UDP syslog forwarding to existing log servers, disabled by default.
- Receives IPFire UDP syslog and matches inbound DROP_INPUT, DROP_HOSTILE and DROP_FORWARD records on the configured WAN interface.
- Live world map with country-level source estimates, selectable destination, animated arcs, zoom and fullscreen.
- Native IPFire Location lookup (country, ASN, organization, network and flags) with signed automatic database updates.
- Server-Sent Events with polling fallback; no external frontend dependencies or per-IP lookup requests.
- Recent statistics, top countries, source IPs, ASNs, networks, destination ports and rules; filterable packet table and details.

- Optional local SQLite history, rolling time windows, traffic chart and automatic retention.
- One application with independent Live and Demo sources; demo-only and live-only startup options. Fictional demo traffic and shared pause, speed, country and reset controls.

## Try the demo (no firewall or GeoIP database required)

```sh
docker build -t ipfire-threatmap:demo .
docker run --rm --name threatmap-demo --read-only --cap-drop ALL \
  --security-opt no-new-privileges:true -e DEMO_MODE=true \
  -p 127.0.0.1:8099:8098 ipfire-threatmap:demo
```

Open <http://localhost:8099> on the Docker host. For a remote NAS, bind port 8099 to the host's trusted LAN address instead of `127.0.0.1`, or use an SSH tunnel. Do not mount the live data volume or pass the live `.env` file. The demo can run alongside a real instance on a different host port. No UDP port is opened in demo mode and no external database is used. It generates synthetic data, not actual network traffic; optional local history can be enabled in a separate volume. All viewers of one demo share the controls; resetting clears the demo session counters and live ring, not optional stored history. `DEMO_MODE` is off by default and cannot be changed through the UI. The UI remains unauthenticated; keep it on a trusted LAN.

## Quick start (Docker Compose)

Install Docker and Docker Compose on a trusted LAN host, with UDP port 514 and TCP port 8098 available. Docker builds need access to the base images and IPFire's signed package repository. Set the actual LAN addresses in place of these examples:

```sh
git clone https://github.com/raffe1234/ipfire-threatmap.git
cd ipfire-threatmap
export THREATMAP_IP=192.168.1.10
export IPFIRE_IP=192.168.1.1
docker compose up -d --build
```

`THREATMAP_IP` selects the Docker host LAN address for both published ports. An explicit non-empty value is required.

In IPFire, enable remote logging under **Logs > Log Settings** and enter the Docker host LAN address (UDP 514). Enable relevant firewall drop logging if needed. The default WAN interface is `red0`; set `WAN_INTERFACE` if yours differs. The receiver must see the actual firewall source address, so check that your Docker network preserves it.

Open `http://192.168.1.10:8098` (use your Docker host LAN address), choose your destination country and wait for matching packets. Live and Demo run in the same container by default; Demo starts paused and selecting its view never starts generation. Use `?view=live` or `?view=demo` for direct links. Settings provides browser-local theme, separate Live/Demo display preferences (including recent event rows), read-only status and setup guidance. Situation Room remains a placeholder. Set `DEMO_ENABLED=false` for live-only operation. Compose enables signed GeoIP database updates and stores the database in a dedicated named volume. The first download needs outbound HTTPS and DNS. See [development and installation notes](docs/DEVELOPMENT.md) for QNAP/Qnet, offline GeoIP and troubleshooting.

## Scope and safety

- Activity displays observed totals and average rates for the last 1h, 24h or 7d of completed UTC minutes, plus the last completed minute and immediate session counters. Change the activity period and rate unit in the source-specific Settings section. Missing coverage is not zero. The map and recent statistics still use the last 100 matching packets; table filters do not affect activity, map or statistics.
- Blocked packets are not necessarily attacks. Geolocation estimates network registration/location, not the physical location of an attacker or a real packet route.
- UDP syslog and live snapshots are best effort. Source-address filtering is not authentication.
- **Trusted LAN only.** The HTTP UI and API have no authentication or TLS. Restrict HTTP and UDP at your network firewall; never expose them to the internet or publish real logs or screenshots containing source IPs.
- No Suricata integration or full RFC5424 support yet.

## Optional syslog forwarding

By default, ThreatMap does not forward any logs. Enable forwarding only to explicitly trusted receivers:

```sh
export SYSLOG_RELAY_ENABLED=true
export SYSLOG_RELAY_TARGETS=192.168.1.20:514,192.168.1.21:514
docker compose up -d
```

These are example destinations, not defaults. Configure up to four literal IPv4 `IP:port` or IPv6 `[IP]:port` endpoints. All accepted UDP datagrams (up to 8192 bytes), including logs not matched by ThreatMap, are offered for forwarding unchanged before parsing. Demo never forwards. See **Settings > System status > Syslog forwarding** for per-target counters and last local send. `Sent` does not prove remote delivery or persistence. UDP is unencrypted and best effort; logs may contain sensitive information. Use trusted LAN destinations and network access controls. There is no browser-based configuration or test-send endpoint.

For audit-critical logging, prefer **IPFire → existing log server → ThreatMap** (a one-way copy). Set `IPFIRE_IP` to the upstream server's transport address instead of the firewall's address and leave ThreatMap forwarding disabled unless an acyclic downstream route is deliberately configured. ThreatMap accepts exactly one configured transport sender; it does not authenticate it. Never forward back to an upstream server. See [relay details and limits](docs/DEVELOPMENT.md#syslog-relay-010c). IPFire's [remote logging documentation](https://www.ipfire.org/docs/configuration/logs/logsettings) recommends UDP.

## Optional stored history

Set `HISTORY_ENABLED=true` to save matched packet records and completed-minute aggregate activity totals in a dedicated local SQLite volume. The default retention is 7 days and at most 250,000 records. Choose 1 hour, 24 hours, 7 days or 30 days in the history panel; the view reports only saved packets. Period statistics refresh automatically (five minutes by default, configurable per source in Settings) for up to the newest 10,000 saved packets in the selected window; larger windows explicitly show the analyzed subset. Storage is off by default, including in demo mode. In combined operation `DEMO_HISTORY_ENABLED=true` independently enables synthetic history at `/demo-history`; live history still uses `/history`. In demo-only mode the original `HISTORY_*` settings apply. See [history configuration, backup, deletion and privacy](docs/HISTORY.md) before enabling it. For Compose, set `HISTORY_ENABLED=true` before `docker compose up -d --build`.

## Development

```sh
go vet ./...
go test -race ./...
node --test tests/*.test.cjs
docker build --target test -t threatmap-native-test .
```

Go and Node tests require no live firewall; native history tests require CGO and the SQLite development library (`libsqlite3-dev` on Debian/Ubuntu); the Docker target tests native libloc integration. See [development notes](docs/DEVELOPMENT.md), [changelog](CHANGELOG.md) and [map data provenance](docs/MAP-DATA.md). Issues and contributions are welcome; use synthetic or anonymized log examples and never commit `.env`, secrets or local databases.

## License and data attribution

ThreatMap's own code is licensed under the [GNU Affero General Public License, version 3 or later](LICENSE) (`AGPL-3.0-or-later`). Copyright © 2026 raffe1234. The project is committed to remaining open source. Docker builds include an archive of the project's build-time source code, available directly from the dashboard's Source link. See [licensing and source distribution](docs/LICENSES.md). IPFire Location data is [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) (IPFire Project); libloc is LGPL-2.1-or-later. Natural Earth map data and SQLite are public domain. These components retain their own licenses. See the linked development and map data notes for details. Distribution compliance for a future public container release remains to be reviewed.
