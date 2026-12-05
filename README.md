# IPFire ThreatMap

Lightweight, real-time dashboard for blocked inbound packets reported by an IPFire firewall. An independent community project, not an official IPFire product.

**Status:** development preview. Build locally from source; prebuilt multi-architecture images are not available yet.

## Features

- Receives IPFire UDP syslog and matches inbound DROP_INPUT, DROP_HOSTILE and DROP_FORWARD records on the configured WAN interface.
- Live world map with country-level source estimates, selectable destination, animated arcs, zoom and fullscreen.
- Native IPFire Location lookup (country, ASN, organization, network and flags) with signed automatic database updates.
- Server-Sent Events with polling fallback; no external frontend dependencies or per-IP lookup requests.
- Recent statistics, top countries, source IPs, ASNs, networks, destination ports and rules; filterable packet table and details.

- Dedicated demo mode with fictional traffic and shared pause, speed, country and reset controls.

## Try the demo (no firewall or GeoIP database required)

```sh
docker build -t ipfire-threatmap:demo .
docker run --rm --name threatmap-demo --read-only --cap-drop ALL \
  --security-opt no-new-privileges:true -e DEMO_MODE=true \
  -p 127.0.0.1:8099:8098 ipfire-threatmap:demo
```

Open <http://localhost:8099> on the Docker host. For a remote NAS, bind port 8099 to the host's trusted LAN address instead of `127.0.0.1`, or use an SSH tunnel. Do not mount the live data volume or pass the live `.env` file. The demo can run alongside a real instance on a different host port. No UDP port is opened in demo mode and no external database is used. It generates only in-memory synthetic data, not actual network traffic. All viewers of one demo share the controls; resetting affects only that demo instance. `DEMO_MODE` is off by default and cannot be changed through the UI. The UI remains unauthenticated; keep it on a trusted LAN.

## Quick start (Docker Compose)

Install Docker and Docker Compose on a trusted LAN host, with UDP port 514 and TCP port 8098 available. Docker builds need access to the base images and IPFire's signed package repository. Set the actual LAN addresses in place of these examples:

```sh
git clone https://github.com/raffe1234/ipfire-threatmap.git
cd ipfire-threatmap
export NAS_IP=192.168.1.10
export IPFIRE_IP=192.168.1.1
docker compose up -d --build
```

In IPFire, enable remote logging under **Logs > Log Settings** and enter the NAS LAN address (UDP 514). Enable relevant firewall drop logging if needed. The default WAN interface is `red0`; set `WAN_INTERFACE` if yours differs. The receiver must see the actual firewall source address, so check that your Docker network preserves it.

Open `http://192.168.1.10:8098` (use your NAS address), choose your destination country and wait for matching packets. Compose enables signed GeoIP database updates and stores the database in a dedicated named volume. The first download needs outbound HTTPS and DNS. See [development and installation notes](docs/DEVELOPMENT.md) for QNAP/Qnet, offline GeoIP and troubleshooting.

## Scope and safety

- Counters are since receiver startup; statistics and map use the last 100 matching packets, not a 24-hour or lifetime history. Restart clears packet history and counters. Table filters do not affect the map or statistics.
- Blocked packets are not necessarily attacks. Geolocation estimates network registration/location, not the physical location of an attacker or a real packet route.
- UDP syslog and live snapshots are best effort. Source-address filtering is not authentication.
- **Trusted LAN only.** The HTTP UI and API have no authentication or TLS. Restrict HTTP and UDP at your network firewall; never expose them to the internet or publish real logs or screenshots containing source IPs.
- No persistent packet history, Suricata integration or full RFC5424 support yet.

## Development

```sh
go vet ./...
go test -race ./...
node --test tests/*.test.cjs
docker build --target test -t threatmap-native-test .
```

Go and Node tests require no live firewall; the Docker target tests native libloc integration. See [development notes](docs/DEVELOPMENT.md), [changelog](CHANGELOG.md) and [map data provenance](docs/MAP-DATA.md). Issues and contributions are welcome; use synthetic or anonymized log examples and never commit `.env`, secrets or local databases.

## License and data attribution

ThreatMap's own code is licensed under the [GNU Affero General Public License, version 3 or later](LICENSE) (`AGPL-3.0-or-later`). Copyright © 2026 raffe1234. Versions through development patch 007 were released under MIT; the [previous license notice](docs/MIT-THROUGH-007.txt) is preserved. The change does not revoke earlier grants or dual-license subsequent changes. Docker builds include an archive of the project's build-time source, available from the dashboard's Source link. See [licensing and source distribution](docs/LICENSES.md). IPFire Location data is [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) (IPFire Project); libloc is LGPL-2.1-or-later. Natural Earth map data is public domain. These components retain their own licenses. See the linked development and map data notes for details. Distribution compliance for a future public container release remains to be reviewed.
