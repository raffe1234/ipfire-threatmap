# IPFire ThreatMap

Lightweight, real-time dashboard for firewall drops and IPS alerts reported by an IPFire firewall. An independent community project, not an official IPFire product.

**Status:** development preview. Build locally from source; prebuilt multi-architecture images are not available yet.

Live and Demo provide a Security Overview with five comparable activity cards and four compact recent protection feeds. Expand a feed for its full filters, statistics and saved history. Counts have different meanings and are not added into a threat total. DNS detail collection is opt-in in Live; Location Block is not supported because no native syslog export has been verified.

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

Open <http://localhost:8099> on the Docker host. For a remote NAS, bind port 8099 to the host's trusted LAN address instead of `127.0.0.1`, or use an SSH tunnel. Do not mount the live data volume or pass the live `.env` file. The demo can run alongside a real instance on a different host port. No UDP port is opened in demo mode and no external database is used. It generates synthetic data, not actual network traffic; optional local history can be enabled in a separate volume. All viewers of one demo share the controls; resetting clears the demo session counters and live ring, not optional stored history. `DEMO_MODE` is off by default and cannot be changed through the UI. Viewer access requires no login. Set an optional Admin password to restrict shared Demo controls and Settings. Without one, anyone who can reach the app can use both. Keep it on a trusted LAN.

## Quick start (Docker Compose)

Install Docker and Docker Compose on a trusted LAN host, with UDP port 514 and TCP port 8098 available. Docker builds need access to the base images and IPFire's signed package repository. For a new installation on Linux, clone the project and create a private configuration file. Keep an existing `.env` when upgrading.

```sh
git clone https://github.com/raffe1234/ipfire-threatmap.git
cd ipfire-threatmap
cp -n .env.example .env
chmod 600 .env
```

Edit **.env** in a text editor. Use the actual Docker host and IPFire LAN addresses. Leave `.env.example` unchanged because the container serves it in its public source archive. Shell variables override values in `.env`.

```dotenv
THREATMAP_IP=192.168.1.10
IPFIRE_IP=192.168.1.1
```

Choose the [optional settings](docs/DEVELOPMENT.md#compose-configuration) before starting. Check each command before continuing. Expect `Configuration OK` from the configuration check. A warning about open administration is expected if you leave the password unset.

```sh
docker compose config --quiet
docker compose build threatmap
docker compose run --rm --no-deps threatmap --check-config
docker compose up -d --no-build
docker compose logs --tail=30 threatmap
```

The check validates configuration before the receiver starts. It cannot confirm port availability, storage permissions, GeoIP downloads or firewall connectivity. After startup, look for the UDP and HTTP listeners in the logs. On a slow NAS, allow time for history to open. Verify **Settings → System Status → Last accepted syslog** after IPFire sends a message.

For optional Admin protection, configure `ADMIN_PASSWORD` in a private, untracked `.env` file before creating the container. Choose your own password; there is no application password length or complexity policy and no default password. Without a password, Settings and shared Demo controls are accessible to anyone who can reach the instance; startup logs and Settings show a warning. See [Admin access](docs/DEVELOPMENT.md#admin-access-012a) for password-file configuration and limitations.

In IPFire, enable remote logging under **Logs > Log Settings** and enter the Docker host LAN address (UDP 514). Enable relevant firewall drop logging if needed. The default WAN interface is `red0`; set `WAN_INTERFACE` if yours differs. The receiver must see the actual firewall source address, so check that your Docker network preserves it.

Open `http://192.168.1.10:8098` (use your Docker host LAN address), choose your destination country and wait for matching packets. Live and Demo run in the same container by default; Demo starts paused and selecting its view never starts generation. Choose **Live** or **Demo** beside **Security Overview** on the Dashboard. The **Situation Room** link opens the same source. Settings provides browser-local theme, separate Live/Demo display preferences (including recent event rows), read-only status and setup guidance. Situation Room provides a passive wallboard with independent browser preferences for Live and Demo. Choose Command Center (default), Security Operations or Sentinel / Futuristic in Settings; all share the five activity instruments and data, with distinct recommended compositions. Sentinel uses a satellite-inspired globe with automatic region selection. Open it from Settings or directly, using `?view=situationroom&source=live` or `?view=situationroom&source=demo`. The default selects Live when available, otherwise Demo in demo-only mode. Opening the wallboard never starts Demo. Set `DEMO_ENABLED=false` for live-only operation. Compose enables signed GeoIP database updates and stores the database in a dedicated named volume. The first download needs outbound HTTPS and DNS. See [development and installation notes](docs/DEVELOPMENT.md) for QNAP/Qnet, offline GeoIP and troubleshooting.

### Direct links

Append one of these paths to the server address, for example `http://192.168.1.10:8098/?view=situationroom&source=demo`.

| View | Path |
| --- | --- |
| Dashboard · Live | `/?view=live` |
| Dashboard · Demo | `/?view=demo` |
| Situation Room · Live | `/?view=situationroom&source=live` |
| Situation Room · Demo | `/?view=situationroom&source=demo` |
| Settings | `/?view=settings` |

The root page, Settings navigation and `/?view=situationroom` use Live when available and Demo in demo-only mode. An explicit link to a disabled source shows an unavailable page. The shortcuts `/view=live` and `/view=demo` redirect to the dashboard links above.

### Settings pages

Choose a page from the sidebar or the page selector on small screens. Bookmark the current URL to return directly to that page.

| Page | Path |
| --- | --- |
| General | `/?view=settings#general` |
| Live display | `/?view=settings#live` |
| Demo display | `/?view=settings#demo` |
| Situation Room Live | `/?view=settings#room-live` |
| Situation Room Demo | `/?view=settings#room-demo` |
| Data & Storage | `/?view=settings#storage` |
| System Status | `/?view=settings#system` |
| Setup Guide | `/?view=settings#setup` |
| About and supported protection sources | `/?view=settings#about` |

Display preferences save in this browser. Reload other open views to apply them. Each wallboard has its own Feel and display settings. The Demo generator is shared across viewers. Changes to speed, source country and pause state affect everyone watching Demo. Resetting the Demo session preserves saved history. Use **Refresh status** to see changes made in another window.

## Scope and safety

- Activity displays observed totals and average rates for the last 1h, 24h or 7d of completed UTC minutes, plus the last completed minute and immediate session counters. Change the activity period and rate unit in the source-specific Settings section. Missing coverage is not zero. The map uses the recent 100 matched firewall packets and up to 100 recent IPS alerts separately; recent statistics are source-family specific; table filters do not affect activity, map or statistics.
- Blocked packets are not necessarily attacks. Geolocation estimates network registration/location, not the physical location of an attacker or a real packet route.
- UDP syslog and live snapshots are best effort. Source-address filtering is not authentication.
- **Trusted LAN only.** Designed for a second monitor, TV or local security wallboard. Viewer access to Live, Demo, history and their APIs is anonymous, including any enabled sensitive details. Settings and shared Demo controls require Admin login only when a password is configured. HTTP is the default and is unencrypted, including the Admin password and session. Optional HTTPS with your own certificate, HTTP network and Host restrictions, and an existing HTTPS reverse proxy are described in [HTTP security](docs/DEVELOPMENT.md#http-security-012b). Restrict UDP to IPFire and optionally restrict HTTP to a trusted LAN or management VLAN, excluding guest networks. Never expose ThreatMap to the public internet or publish real logs or screenshots containing sensitive information.
- IPS supports the verified compact Reporter format; full RFC5424 support is not implemented.

## Optional syslog forwarding

By default, ThreatMap does not forward any logs. Enable forwarding only to explicitly trusted receivers:

```sh
export SYSLOG_RELAY_ENABLED=true
export SYSLOG_RELAY_TARGETS=192.168.1.20:514,192.168.1.21:514
docker compose up -d
```

These are example destinations, not defaults. Configure up to four literal IPv4 `IP:port` or IPv6 `[IP]:port` endpoints. All accepted UDP datagrams (up to 8192 bytes), including logs not matched by ThreatMap, are offered for forwarding unchanged before parsing. Demo never forwards. See **Settings > System status > Syslog forwarding** for per-target counters and last local send. `Sent` does not prove remote delivery or persistence. UDP is unencrypted and best effort; logs may contain sensitive information. Use trusted LAN destinations and network access controls. There is no browser-based configuration or test-send endpoint.

For audit-critical logging, prefer **IPFire → existing log server → ThreatMap** (a one-way copy). Set `IPFIRE_IP` to the upstream server's transport address instead of the firewall's address and leave ThreatMap forwarding disabled unless an acyclic downstream route is deliberately configured. ThreatMap accepts exactly one configured transport sender; it does not authenticate it. Never forward back to an upstream server. See [relay details and limits](docs/DEVELOPMENT.md#syslog-relay-010c). IPFire's [remote logging documentation](https://www.ipfire.org/docs/configuration/logs/logsettings) recommends UDP.

### IPS / Suricata (011)

IPFire Core Update 206 with Suricata 8.0.8 has been verified to export compact `local5.warning` Reporter alerts through the existing remote UDP syslog route. Enable IPS on the desired zones and save the IPS settings in the IPFire web interface; the installed configuration generator enables Reporter syslog unconditionally. RED is not required by that generator. If IPS alerts stop after an update, check for fresh alerts in IPS Logs and save the IPS settings again if appropriate. This was verified on one installation; other versions and GREEN-only export after saving have not been independently tested. Do not edit the autogenerated Reporter configuration or enable RED solely for ThreatMap. No firewall agent or additional port is required.

ThreatMap counts received IPS alerts separately from firewall drops. `[Drop]` represents blocked alert action; an absent marker is unknown, not necessarily allowed. The compact transport does not provide original event time, interface, reliable direction or independent packet verdict. IPS uses receipt time. Optional protected-network configuration enables boundary-relative direction classification and local GeoIP for external peers. Classified inbound and outbound IPS alerts with a known map country animate in their respective symbolic directions, separately from firewall drops. The recent list shows full signatures; details include addresses and supported protocol fields. Optional history stores both endpoint IPs, signatures and available direction/peer/location metadata locally (trusted LAN only). See [IPS history limits and rollback](docs/HISTORY.md#ips-alerts-011).

#### Protected networks

Set the following optional environment variables at container creation (or in the Compose `.env`). Use your actual values; these are illustrative addresses, not discovery defaults.

```sh
PROTECTED_WAN_IPS=192.0.2.10,2001:db8:10::1
PROTECTED_NETWORKS=10.10.0.0/24,10.20.0.0/24,fd00:20::/64
```

Each list supports up to 32 comma-separated entries. WAN entries are individual IPs; networks are canonical IPv4/IPv6 CIDRs, including all relevant LAN, wireless, VLAN and VPN prefixes. Empty lists disable matching for those entries. Invalid entries fail Live startup; Demo-only ignores Live configuration. Settings shows the effective lists and the latest public destination observed in matched compact WAN `DROP_INPUT` messages (empty OUT). This is only an onboarding hint, not proof of WAN ownership or automatic configuration. Confirm the address in IPFire, especially after DHCP changes, and recreate the container with updated configuration. There is no external IP lookup, polling or automatic firewall access.

Inbound means only the destination matches the configured boundary and the source is eligible as an external peer; outbound is the reverse. Internal means both match; unknown covers neither match and unclassified special/private endpoints. Configure all protected prefixes, including globally routed local IPv6 prefixes, to avoid misclassification. These are endpoint-based estimates, not the ingress interface, connection initiator or proof of compromise. GeoIP uses the existing local database only for eligible inbound/outbound peers; map country selection remains a display preference. Old stored alerts remain unchanged. The shared map retains its 20-arc budget, cyan squares distinguish inbound IPS alerts from firewall packet circles; outbound uses double chevrons, and internal and unknown directions remain in reports and details. An outbound blocked action stops near the display anchor; unknown action uses a detection glyph.



### IP Address Blocklists (011a)

Enable desired lists and logging in IPFire under **Firewall > IP Address Blocklists**, and keep remote logging enabled. ThreatMap uses the existing receiver with the configured `WAN_INTERFACE` (default `red0`). IPFire Core Update 206 was verified to match inbound source addresses and outbound destination addresses on RED, with a rate-limited `BLKLST_<list-ID>` LOG rule immediately followed by DROP. The parser supports the observed compact `<4>kernel: BLKLST_` IPv4 log format; no additional IPFire software or list downloads are required. IPv6 blocklist logging was not present on the verified installation.

Only received log records are counted, not all blocked packets, unique attackers or connections. The verified LOG limit is 10/second per list's shared DROP chain; UDP may also lose records. No received records does not establish that the feature is disabled or inactive. Direction comes from `IN` and `OUT` relative to the configured WAN; ambiguous interfaces remain unknown. The WAN-facing peer is the source for inbound and the destination for outbound. Special/reserved or configured protected peer addresses remain visible in reports but are excluded from GeoIP. Yellow diamonds depict eligible mapped inbound blocklist drops; outbound drops use yellow double chevrons and a symbolic stop near the display anchor, under the existing shared animation limit. Outbound support is based on installed rules and synthetic tests; real outbound logs remain unverified. Separate recent, saved-period and synthetic demo reports are available; the same read-only Settings and history refresh apply. See [blocklist history and rollback](docs/HISTORY.md#ip-address-blocklists-011a).

## DNS Firewall

On IPFire 2.29 Core Update 206 with Knot Resolver 6.4.2, enable the desired lists under **Firewall > DNS Firewall** and use the existing remote syslog configuration. IPFire explicitly enables client/name logging for RPZ files. The supported compact format is `<28>kresd[PID]: [rules ] => local data applied, user: 192.0.2.30, name: example.test.`. These are **logged rule hits**, not verified DNS response codes, all blocked requests, unique domains or infections. The observed message does not identify a list/category or query type; manually blocked domains and alternative formats are not verified. Other configurations that log local-data rules may emit the same message. No extra software or DNS queries from ThreatMap are needed.

Live defaults to aggregate-only collection. The session total includes each accepted matching log, even repeats. Rates, totals and trends use the existing Settings activity period (1h/24h/7d) and completed observed minutes; a zero received count does not prove DNS Firewall is enabled or that no queries were blocked. History, when enabled, saves aggregate counts; the initial partial minute, gaps and pre-upgrade minutes are not invented. New logged rule hits can trigger a purple symbolic local half-loop from the selected display destination to a barrier at its apex in Live and Demo. The effect uses aggregate counts only, does not identify a query destination or DNS response verdict, and coalesces bursts within the shared map animation budget. It requires a selected destination and enabled motion; historical hits are not replayed.

Optional detail configuration (both default to false):

```ini
DNS_DOMAIN_DETAILS=false
DNS_CLIENT_DETAILS=false
```

Enable either only when needed: the corresponding field appears in the recent details/API/SSE and, if history is enabled, bounded saved details. The other field is omitted. Details may reveal browsing activity; restrict access to the trusted LAN. Disabling a field stops new collection and hides it in API responses after recreation, but does not erase previously saved data or copies; old rows expire normally. Never publish live data. The opt-in raw Syslog Relay still forwards accepted datagrams unchanged before parsing, including DNS information. Demo always uses fictional documentation addresses and `.test` names, independent of Live privacy choices. There is no domain lookup, link or raw DNS log persistence in the DNS integration. See [history](docs/HISTORY.md) for retention and rollback.

## Optional stored history

Anyone with Viewer access can read enabled history through the dashboard and API. A startup warning identifies enabled Live DNS detail fields and whether history is on. The warning contains no domain names or client addresses.

Use dedicated local volumes. History startup stops if SQLite files have group or other permissions, are symbolic links or are not regular files. If recovery files remain without the database, check the volume and [restore the complete file set](docs/HISTORY.md#privacy-and-maintenance) before restarting.

Set `HISTORY_ENABLED=true` to save matched packet records, IPS alerts, blocklist drops and completed-minute aggregate activity totals in a dedicated local SQLite volume. The default retention is 7 days and at most 250,000 records. Choose 1 hour, 24 hours, 7 days or 30 days in the history panel; each family reports only its saved records. Period statistics refresh automatically (five minutes by default, configurable per source in Settings) for up to the newest 10,000 saved packets in the selected window; larger windows explicitly show the analyzed subset. Storage is off by default, including in demo mode. In combined operation `DEMO_HISTORY_ENABLED=true` independently enables synthetic history at `/demo-history`; live history still uses `/history`. In demo-only mode the original `HISTORY_*` settings apply. See [history configuration, backup, deletion and privacy](docs/HISTORY.md) before enabling it. For Compose, set `HISTORY_ENABLED=true` before `docker compose up -d --build`.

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
