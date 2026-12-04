# Development preview

This is an initial receiver, not yet a geographic threat map. It has no external Go module dependencies, no event persistence, and only retains the last 100 matching packets. Its counters reset on restart. It accepts UDP syslog only from the configured firewall LAN IP (source address filtering is not authentication). It currently matches kernel/klogd DROP_INPUT, DROP_FORWARD and DROP_HOSTILE records on the configured WAN interface (default red0). Both timestamped legacy syslog and compact forwarded messages such as `<4>kernel: DROP_INPUT ...` are accepted. Full RFC5424 parsing, other block types and Suricata alerts are not yet supported. Private/local IPs are filtered, but not every special-purpose IP range is excluded yet.

## Run on a trusted LAN

Install Docker with Compose. In the repository directory, set the actual addresses:

```sh
export NAS_IP=192.168.1.10
export IPFIRE_IP=192.168.1.1
docker compose up -d --build
```

Open `http://192.168.1.10:8098`. In IPFire, enable remote logging under Logs > Log Settings and use the NAS LAN address. IPFire sends UDP syslog on port 514. Enable firewall logging for dropped input/forward packets if required. If port 514 is already occupied on the NAS, stop and resolve the conflict before proceeding. The host must preserve the UDP sender address through Docker networking. QNAP Qnet with a separate container IP has been verified; see below.

Keep both ports restricted to trusted LAN hosts; restrict UDP 514 to IPFire at the network firewall as well. The development web interface is unauthenticated and must not be exposed to the internet or untrusted clients. Do not publish actual firewall logs. No raw syslog or destination addresses are stored.

## Tests

CI runs gofmt, go vet, Go tests with the race detector, and a Docker build. Actual IPFire and QNAP integration must be tested separately.

## Optional native IPFire Location (004a)

The Docker image dynamically links libloc from IPFire's signed Debian package repository (minimum 0.9.19) (LGPL-2.1-or-later). It includes the official public verification key from the `location` package but not Python or the database. IPFire Location data is CC BY-SA 4.0 (IPFire Project, https://location.ipfire.org/). The library package copyright and license notices are retained in the runtime image. The corresponding library source is available from https://www.ipfire.org/location/install; the shared library can be replaced by a compatible version. ThreatMap's own code remains MIT.

Download and decompress the official database outside the repository. Mount it read-only and set `GEOIP_FILE=/geoip/location.db`. Without this variable the application behaves as before. If set but the database cannot be opened or verified, startup fails explicitly. Do not edit or truncate a mapped file in place. Updates and hot reload are not implemented yet; replace the file outside the container and recreate the container to load it.

For normal Compose installations, add a local override file (do not commit paths specific to your machine):

```yaml
services:
  threatmap:
    environment:
      GEOIP_FILE: /geoip/location.db
    volumes:
      - ./path-to-db/location.db:/geoip/location.db:ro
```

On QNAP installations with a pre-existing Qnet network, the same image can be built with `docker build --network=host -t ipfire-threatmap-threatmap .` if the build network cannot resolve Debian mirrors. Use the existing Qnet network and an unused static address; mount the database and set the environment variable as above. No changes to IPFire are required.

Offline verification before deployment: run the image with `--network none`, a read-only database mount, `GEOIP_FILE`, and the argument `--check-geoip 8.8.8.8 2001:4860:4860::8888`. The command exits after printing database status and lookup results. Native tests run in the Docker `test` stage; pure Go tests can run without libloc. CI also checks a signed public database in the final image. Country/ASN data is approximate; a hostile database flag is distinct from the firewall's DROP_HOSTILE rule. The API adds optional `location` to matching events and `geoip` metadata to the snapshot.

## Recent event display

The dashboard shows 10 rows by default. Choose 10, 25, 50, or 100 rows; the preference is saved locally in the browser when local storage is available. The API, receiver counters and in-memory capacity of 100 events are unchanged.

## libloc compatibility

The Docker build requires libloc 0.9.19 or newer to avoid the known lookup backtracking defect in 0.9.18. The upstream IPFire APT repository is scoped to its published signing key, and the final image uses the same package version as the build stage. The CI smoke test still requires both IPv4 and IPv6 lookups from the signed database. See https://www.ipfire.org/location/install for upstream package and source information. Automatic database updates are not implemented yet.
