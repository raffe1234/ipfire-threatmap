# Install and operate IPFire ThreatMap

[Quick start (Docker run)](../README.md#quick-start-docker-run-with-real-data) · [Quick start (Compose)](../README.md#quick-start-docker-compose) · [User guide](USER-GUIDE.md) · [Platform status](#platform-status) · [Without Compose](#run-without-compose) · [Variables](#configuration-reference) · [Troubleshooting](#troubleshooting) · [FAQ](FAQ.md)

Prefer a verified published image from GitHub Releases; building from source is optional. Choose one installation method. Use a trusted LAN address with a stable lease. In the examples, `192.168.1.10` is the Docker host and `192.168.1.1` is the firewall. Replace both before starting. Never use your public WAN address as the Docker bind address.

## Platform status

The following is cumulative test and release coverage, not a compatibility guarantee.
The distributed application targets Linux containers. Choose the published
image only when the matching [GitHub Release](https://github.com/raffe1234/ipfire-threatmap/releases)
announces it as available, or build from source.

| Environment | Evidence so far |
| --- | --- |
| Debian 13, linux/amd64 | Source builds, clean Compose installation, signed GeoIP bootstrap, separate history volumes, offline backup/restore and rollback tested on the development host. |
| QNAP TS-653A, linux/amd64 | Repeated practical Docker runs using Qnet, real IPFire syslog, signed GeoIP and persistent history. |
| Native linux/arm64 | Native CI builds, application tests and verified multi-platform releases. No independent physical ARM device installation verified yet. |
| Ubuntu, other Linux distributions, other NAS hosts | Installation starting points; not independently validated on each platform. |
| Windows 11 / Docker Desktop (Linux containers) | Address rewriting observed with 1.17.0. Direct PowerShell installation of 1.17.2 with default any-sender reception verified using real IPFire syslog relayed from QNAP, without a configured sender IP or Windows firewall changes. |
| macOS | Installation starting point; not independently validated. |
| linux/arm/v7, 32-bit or other CPU targets | No supported build target or test coverage established. |

A recent successful run of native CI does not establish compatibility with a
particular NAS, TV browser or firewall configuration. Test your own UDP
sender path and saved-volume permissions before relying on Live data.

## Prepare the host

A terminal runs commands. Git downloads the configuration and source. Docker runs a published image as a container, or builds an image from source. Compose reads `compose.yaml` and your private `.env` to configure the container. Named volumes keep data across container replacements.

For separate firewall views, prefer a network that preserves UDP sender addresses. Any-sender reception is the default for trusted LANs. The project has been exercised on an amd64 QNAP with Qnet, built on Debian, and tested on Windows 11 with Docker Desktop. See the platform table above for coverage. Test reception on your particular network before relying on Live.

### Debian 13

On a fresh system using Debian packages:

```sh
sudo apt update
sudo apt install git docker.io docker-compose
sudo systemctl enable --now docker
sudo docker version
sudo docker compose version
```

If Docker already works, check the package source first. Leave a working engine installed.

```sh
apt-cache policy docker.io docker-ce docker-ce-cli docker-compose docker-compose-plugin
```

- With Debian's `docker.io` on Debian 13, use `sudo apt install docker-compose`. The [Debian package](https://packages.debian.org/trixie/amd64/docker-compose/filelist) provides the CLI plugin.
- With Docker Engine from [Docker's Debian repository](https://docs.docker.com/engine/install/debian/), use `sudo apt install docker-compose-plugin` from that repository.
- If neither package source matches, follow the instructions for your installation. Avoid mixing engine packages. For a manually installed plugin, compare `docker compose version` with `sudo docker compose version`. A plugin in your home directory may be unavailable to root.

### Ubuntu

On a fresh host, install Git with `sudo apt update` and `sudo apt install git`. Follow [Docker Engine for Ubuntu](https://docs.docker.com/engine/install/ubuntu/) through its apt repository setup and package installation, including Buildx and the Compose plugin. If Docker already works, check its origin with `apt-cache policy docker.io docker-ce docker-compose-v2 docker-compose-plugin`. Use the Compose package from the same source. For Docker's own repository use [the plugin instructions](https://docs.docker.com/compose/install/linux/).

### Windows 11

1. Follow [Docker Desktop for Windows](https://docs.docker.com/desktop/setup/install/windows-install/) and enable the WSL 2 backend with Linux containers. Start Docker Desktop and enable integration for your WSL distribution.
2. Open the distribution's terminal. On Debian or Ubuntu in WSL, install Git with `sudo apt update` and `sudo apt install git`. Keep the clone in your Linux home directory.
3. Run `docker version` and `docker compose version` there. Follow [Try Demo](../README.md#try-demo) and open the localhost URL in Windows. Use the same terminal for the Linux commands below.

### Windows PowerShell

With Docker Desktop running in Linux-container mode, you can also use
PowerShell directly (without a WSL terminal or Git clone). Follow the
[complete Windows quick start](../README.md#quick-start-windows-powershell)
and choose direct `-e` options (no file) or a private `.env` file. Both
configure the host address and GeoIP setting (Admin password and single-firewall sender IP are optional) and run Docker on one line. Unlike
Bash, PowerShell uses the backtick for line continuation; a trailing space
after a backtick breaks continuation. A single line avoids this issue.
See [PowerShell parsing](https://learn.microsoft.com/en-us/powershell/module/microsoft.powershell.core/about/about_parsing).

The published containers run Linux, not Windows. Windows firewall rules
and Docker Desktop networking may affect UDP port forwarding and sender
addresses; confirm actual accepted syslog before relying on Live data.
See [Receiver diagnostics](#receiver-diagnostics) to check packet delivery
and sender preservation inside the application without a packet capture.
Default any-sender reception handles rewritten transport addresses once
UDP reaches the application. Windows 11 / Docker Desktop rewrote the sender
address in a 1.17.0 test. Version 1.17.2 was then installed using the direct,
file-free PowerShell example with real IPFire logs relayed from QNAP; no
configured sender IP or Windows firewall changes were needed. A different
installation or network may still require host-side troubleshooting.

If `docker version` shows only the client, start Docker Desktop and confirm
that its Linux engine responds before creating the container. If reception
works but ordinary firewall drops do not appear, check the
[WAN interface setting](#wan-interface-mismatch); reinstalling Docker
Desktop is not necessary to change that setting.

### macOS

Install [Docker Desktop for Mac](https://docs.docker.com/desktop/setup/install/mac-install/) for your processor, launch it and wait for the engine. Open Terminal and run `git --version`. Complete the developer tools installation if prompted. Check `docker version` and `docker compose version`, then try [Demo](../README.md#try-demo).

Docker Desktop includes Compose. Its virtual network and host firewall can affect published ports and the UDP sender address. A working browser page confirms only HTTP. Check **Last accepted syslog** with actual firewall traffic. Any-sender reception tolerates a rewritten source. Individual firewall attribution still requires distinct configured transport addresses.

### QNAP and other NAS devices

Use Container Station or a compatible Docker engine. Check the CPU architecture and available ports.
Choose a verified published version; for example, pull `ghcr.io/raffe1234/ipfire-threatmap:1.18.2` directly for a supported architecture and skip the local build. For source builds,
save NAS resources by building on another Linux machine matching the NAS architecture. For an amd64 NAS, run these commands from the cloned project on the build host:

```sh
docker build --platform linux/amd64 -t ipfire-threatmap:local .
docker save -o ../ipfire-threatmap.tar ipfire-threatmap:local
```

Transfer the tar file to the NAS. In its directory run `docker load -i ipfire-threatmap.tar` and check `docker image inspect ipfire-threatmap:local --format '{{.Os}}/{{.Architecture}}'`. Expect `linux/amd64` for this example. Skip the build below.

For ordinary bridge networking use the port mappings below. For Qnet with a dedicated container address, use your existing Qnet network and an unused reserved LAN IP. For example, replace **both** `-p` options with `--network=lan-qnet --ip=192.168.1.15 -e SYSLOG_PORT=514` and omit the host `THREATMAP_IP` setting. Replace the example network name with the actual name from `docker network ls`. Point IPFire and the browser at the container address. Confirm that your network permits the unprivileged user to bind UDP 514. Keep the normal security restrictions.

## Start with Compose

1. Check `git --version`, `docker version` and `docker compose version`. If needed, use `sudo` for Docker commands throughout. Run the remaining commands as your normal user.
2. Follow [Quick start](../README.md#quick-start-docker-compose). Run commands in the directory containing `compose.yaml`. For example, open the copied file with `nano .env`, edit the two address lines, press Ctrl+O, Enter and Ctrl+X. Lines starting with `#` are comments. Remove the initial `#` and space to enable an option.
3. Check **Settings → System Status** for a recent accepted message and a verified GeoIP database. Open [Quick start (usage)](../README.md#quick-start-usage) for Dashboard and TV links.

Shell variables override the Compose file's `.env` values. Keep passwords in the private file and single-quote literal dollar signs there. Use `docker compose config --quiet` to avoid printing secrets. The Compose check may create volumes and a temporary container. The application check reads configured Admin and TLS files but opens no databases or listeners. It cannot verify port availability, database permissions, downloads or firewall delivery.

## Published image

The matching version-specific [GitHub Release](https://github.com/raffe1234/ipfire-threatmap/releases)
must announce that the image is publicly available before following this path.
Use the configuration files from that same Git tag. A published binary is
available on GHCR for linux/amd64 and linux/arm64 only after both are verified.

Follow the published-image steps in [Quick start](../README.md#3-check-and-start).
`compose.release.yaml` uses Compose's `!reset` merge tag to clear the
local build; use Compose v2.26 or newer, or direct Docker if your engine
does not support the merge. The example overlay defaults to 1.18.2, never `latest`. Explicitly set `THREATMAP_IMAGE` to the selected release's versioned or immutable image in your private `.env`; use that release's matching configuration. The pull step is explicit and startup uses the
already pulled image. For reproducible deployments, set
`THREATMAP_IMAGE` in `.env` to the exact `immutable_image` value in the
release's `release.json` (an index digest). Inspect the selected native
image with `docker compose -f compose.yaml -f compose.release.yaml images`.
After starting, check `/threatmap --version` in the container against the
release revision and platform, then confirm syslog and GeoIP as usual.

Always pass `-f compose.yaml -f compose.release.yaml` for operations on
this installation, plus any existing private override file (last), and
keep the same Compose project name. Do not mix the source-build and
published-image command paths inadvertently: the project and volumes are
the same. Check the version and backup procedure before updating; select
a published compatible version or exact digest and explicitly pull it before
recreating the service. No automatic updates are configured.

## Run without Compose

This example starts Live and a paused Demo on a Linux bridge network. It assumes a fresh installation and free host ports. History is off and automatic GeoIP updates are on. Without a password, administration is open to everyone who can reach the app. For restricted administration, add a password file as explained below before starting.

For the published-image example (no Git clone or local build required):

```sh
docker pull ghcr.io/raffe1234/ipfire-threatmap:1.18.2
```

Use the selected published version or its immutable release digest. Wait for
a successful pull before creating or replacing a container.

If building from source instead, clone the project and run the build in its
directory:

```sh
git clone https://github.com/raffe1234/ipfire-threatmap.git
cd ipfire-threatmap
docker build -t ipfire-threatmap:local .
```

Use `ipfire-threatmap:local` as the image name in the following command only
for that source-build alternative.

Adjust both occurrences of the Docker host address in the port mappings and the host environment value. Use the IPFire settings in [step 1](../README.md#1-prepare-ipfire).

```sh
docker run -d --name ipfire-threatmap \
  --restart unless-stopped --stop-timeout 30 \
  --read-only --cap-drop ALL --security-opt no-new-privileges:true \
  -p 192.168.1.10:514:1514/udp \
  -p 192.168.1.10:8098:8098/tcp \
  -e THREATMAP_IP=192.168.1.10 \
  -e GEOIP_AUTO_UPDATE=true \
  -v threatmap-data:/data \
  -v threatmap-history:/history \
  -v threatmap-demo-history:/demo-history \
  ghcr.io/raffe1234/ipfire-threatmap:1.18.2
docker logs --tail=30 ipfire-threatmap
docker exec ipfire-threatmap /threatmap --check-config
```

Open `http://192.168.1.10:8098` with the actual host address. Check `docker stats --no-stream ipfire-threatmap` for a resource snapshot. Compose normally prefixes volume names with the project name. Switching deployment methods without matching the existing volume names can make saved data appear missing.

### Docker options

Place Docker options before the image name. Arguments after the image name go to ThreatMap.

| Option | Purpose |
| --- | --- |
| `-d`, `--name` | Run in the background and assign a name for logs and maintenance. |
| `--restart unless-stopped`, `--stop-timeout 30` | Restart automatically unless manually stopped. Allow 30 seconds for shutdown. |
| `--rm` | Remove a temporary container on exit. Use for checks or Demo without a restart policy. |
| `-p HOST_IP:HOST_PORT:CONTAINER_PORT/PROTOCOL` | Publish only on the chosen host address. Specify UDP explicitly for syslog. |
| `--network`, `--ip` | Select a Docker network and optionally a fixed address on a compatible network. |
| `--dns` | Optional resolver address. Use a trusted resolver if Docker defaults cannot resolve update hosts. |
| `-e NAME=value`, `--env-file FILE` | Set a value or read a private file with one NAME=value per line. Explicit values override file entries. Direct Docker files use literal values. Avoid copying Compose quoting or substitutions. |
| `-v NAME:PATH` | Mount persistent named storage. Use distinct named volumes for Live and Demo. |
| `--mount type=bind,source=/srv/threatmap/private,target=/private,readonly` | Mount an existing host directory for password or TLS files. Keep secrets outside the source tree. |
| `--read-only` | Make the container filesystem read-only except for writable mounts. |
| `--cap-drop ALL` | Drop Linux capabilities. The standard image runs as UID and GID 65532. |
| `--security-opt no-new-privileges:true` | Prevent processes gaining privileges when executing a program. |

## Configuration reference

Use the exact names below. Switches take `true` or `false`. Compose forwards the first three tables through [.env.example](../.env.example) and [compose.yaml](../compose.yaml). Direct Docker uses the same values through `-e`, with exceptions noted. Blank optional entries are unset.

### Receiver and data

| Variable | Default | Example or effect |
| --- | --- | --- |
| `THREATMAP_IP` | Required by Compose | `192.168.1.10` binds both published ports. Optional with direct Docker, where `-p` controls binding. Also used for relay loop checks. |
| `SYSLOG_ACCEPT_ANY_SENDER` | true | Accept any reachable UDP sender for observation on trusted networks. Set false for configured-sender-only reception. No sender authentication. |
| `IPFIRE_IP` | Optional for single-firewall Live | Actual transport sender IP, required for strict reception and forwarding. No port or CIDR. |
| `WAN_INTERFACE` | `red0` | Match IPFire's logged interface, e.g. `ppp0`. |
| `PROTECTED_WAN_IPS` | Empty | Up to 32 comma-separated protected WAN addresses for IPS direction, e.g. `192.0.2.10`. |
| `PROTECTED_NETWORKS` | Empty | Up to 32 protected CIDRs, e.g. `192.168.1.0/24,10.20.0.0/16`. Include relevant VLANs and VPNs. |
| `SYSLOG_RELAY_ENABLED` | false | Forward raw datagrams from explicitly configured senders before parsing; unconfigured datagrams are never forwarded. Never create a forwarding loop. |
| `SYSLOG_RELAY_TARGETS` | Empty | Up to four trusted endpoints, e.g. `192.168.1.20:514,[2001:db8::20]:5514`. Required when forwarding. |
| `DNS_DOMAIN_DETAILS` | false | Expose logged DNS names to Viewers and include them in enabled history. |
| `DNS_CLIENT_DETAILS` | false | Independently expose client addresses. Leave both off for aggregate-only Live DNS. |
| `GEOIP_AUTO_UPDATE` | Compose true, direct false | Download and verify the signed location database. |
| `GEOIP_UPDATE_INTERVAL` | `168h` | Duration from `1h` to `720h`, e.g. `24h`. |
| `GEOIP_FILE` | Automatic updates use `/data/location.db` | With updates off, supply a signed database path or leave blank for no lookup. |

### Multiple IPFire firewalls (optional)

Use a published image of version 1.1.0 or later (set `THREATMAP_IMAGE` explicitly when using the prebuilt Compose overlay), or build this source.
A single container can attribute syslog to up to ten configured transport IP
addresses. Existing installations with `IPFIRE_IP`, `WAN_INTERFACE`,
`PROTECTED_WAN_IPS` and `PROTECTED_NETWORKS` still work unchanged as firewall
1. For numbered mode, leave all four legacy variables empty and set the
numbered variables in your private `.env` (or pass them with Docker `-e`):

```dotenv
FIREWALL_1_IP=192.168.1.1
FIREWALL_1_NAME=Home
FIREWALL_1_PROTECTED_NETWORKS=192.168.1.0/24
FIREWALL_2_IP=10.10.0.1
FIREWALL_2_NAME=Remote
FIREWALL_2_WAN_INTERFACE=ppp0
FIREWALL_2_PROTECTED_NETWORKS=10.10.0.0/24
# FIREWALL_2_PROTECTED_WAN_IPS=...
```

Each slot 1–10 requires an IP; names are optional (default: Firewall N,
maximum 64 UTF-8 bytes), WAN interface defaults to red0, and protected WAN
addresses/networks each use the same format and limits as the legacy
options. Numbers are stable and may have gaps. Do not reuse a number for
a different firewall while retaining its history. Each configured IP must
be unique, including IPv4-mapped IPv6 aliases. Route syslog over trusted
networks or VPNs; the IP is the actual UDP transport sender seen by the
container, not the hostname or packet SRC in a message. NAT or an upstream
relay that collapses multiple senders into one address cannot preserve their
identity. Configure each firewall to send to the same ThreatMap UDP port. In default any-sender mode, unconfigured traffic is accepted: in single-firewall mode it belongs to the sole slot by assumption; in multi-firewall mode it appears only in All firewalls, without a site assignment or site-specific protected networks. If WAN interface names differ, inbound firewall drops are recognized using configured WAN names without attributing a site; ambiguous blocklist/IPS direction stays unknown. No dynamic sender slots are created. Set `SYSLOG_ACCEPT_ANY_SENDER=false` to reject unconfigured senders.

Settings → General → Data source lets you select All firewalls, a configured
slot by name, or Demo for both Dashboard and Situation Room. Use
`?view=dashboard&source=0` or `?view=situationroom&source=0` for combined
Live, `source=1` through `source=10` for individual configured slots, and
`source=demo` for synthetic data. Explicit links do not change the browser's
saved selection. Individual session events, streaming, history, statistics and
completed-minutes activity are also available under `/api/live/1/` through
`/api/live/10/` for configured slots (0 means combined). Demo remains
separate. See [history](HISTORY.md#schema-v8-015b) for the schema upgrade.

Optional decorative Skins (1.4.0+) are configured in **Settings → Situation Room → Appearance**. Select None (default), Aurora, Winter (1.5.0+) or Christmas (1.6.0+), then Skin style (1.7.0+): Subtle (original appearance, default), Medium (peripheral artwork and selected glass-like instruments, 1.9.0+), or Extreme (continuous themed scene and glass panels, 1.8.0+). Select intensity and motion independently. Winter and Christmas also share an optional Snowfall setting, enabled by default. These are local browser preferences, require no server environment variables, and do not change the selected source. Reload open views to apply them.

### Display profiles (1.10.0+)

Entering an existing profile name changes **Save current settings** to **Update profile**. Confirm the replacement before it is saved; status and error messages appear beside the relevant controls. Reload linked displays to apply the updated settings.

Choose the source in Settings → General, configure Dashboard and Situation Room, then save or update a profile in Settings → Display Profiles. For example, `/?view=situationroom&source=demo&settings=christmas-tv` and `/?view=situationroom&source=2&settings=christmas-tv` use the same Situation Room appearance with different data. The link's data source does not affect what is saved. Existing profiles use their previous Live settings, or Demo settings when the corresponding Live scope was absent. Their names and links remain valid; update from the desired source to change the appearance. No Admin session is needed to view a profile; creating, replacing and deleting profiles require Settings access. A profile link does not change browser-local preferences, change the selected source cookie, or start Demo.

Profiles are stored in `/data/display-profiles.json` (up to 32 names). The standard named data volume already supports this; custom bind mounts must permit the application's container user (UID/GID 65532) to create and replace files in `/data`. Retaining that volume retains profiles. No new environment variables are required. The file upgrades to format 2 on the next explicit profile change; pre-1.10.3 versions cannot read format 2. If the file cannot be read or written, ordinary displays continue working; check the logs and storage permissions before attempting to save again. Profile changes take effect after reloading the linked display.

### Saved rotations (1.16.0+)

Configure a rotation in Situation Room and save it under Settings → Saved
Rotations. The link's `rotation=name` parameter loads the saved playlist
and its ordinary settings independently of the browser. The explicit
`source` selects the data; it is not saved with the rotation. Rotation
management requires Admin access. The named rotation is stored in
`/data/display-rotations.json` (up to 32 names) under the same permissions
as profiles. Retain the data volume to preserve both files; no new
environment variable or volume is required. See the [TV workflow](USER-GUIDE.md#save-a-rotation-for-a-tv).


### Access

| Variable | Default | Example or effect |
| --- | --- | --- |
| `ADMIN_PASSWORD` | Empty | Optional shared password with no application length policy. Docker administrators can inspect environment values. |
| `ADMIN_PASSWORD_FILE` | Empty | Alternative readable password file, e.g. `/private/admin`. Only one password source may be set. |
| `HTTPS_CERT_FILE` | Empty | PEM certificate chain, e.g. `/private/fullchain.pem`. Supply both TLS files. |
| `HTTPS_KEY_FILE` | Empty | Matching private key, e.g. `/private/privkey.pem`. HTTPS replaces HTTP on 8098. Manage renewal externally. |
| `HTTP_ALLOWED_NETWORKS` | Unrestricted | Up to 32 comma-separated peer CIDRs, e.g. `192.168.1.0/24`. Applies to the immediate peer. |
| `HTTP_ALLOWED_HOSTS` | No allowlist | Exact Host values including port, e.g. `192.168.1.10:8098,threatmap.lan:8098`. |
| `HTTP_PUBLIC_ORIGIN` | Empty | For an existing HTTPS proxy only, e.g. `https://map.example.org`. Preserve Host and restrict backend access. Incompatible with native TLS. |

For a password file, create a private directory outside the project, give UID 65532 read access to the file and traversal access to its directory, and set `ADMIN_PASSWORD_FILE=/private/admin`. Mount the directory with the bind option above or create a private `compose.override.yaml` beside `compose.yaml`:

```yaml
services:
  threatmap:
    volumes:
      - /srv/threatmap/private:/private:ro
```

Use a dedicated directory containing only the required files. The certificate and password paths refer to files inside the container. See [Admin](DEVELOPMENT.md#admin-access-012a) and [HTTPS](DEVELOPMENT.md#http-security-012b).

### History and Demo

| Variable | Default | Example or effect |
| --- | --- | --- |
| `HISTORY_ENABLED` | false | Save Live history, or synthetic history in standalone Demo. |
| `RETENTION_DAYS` | 7 | 1–365 days while storage is enabled. |
| `HISTORY_MAX_ROWS` | 250000 | 1–1000000 rows, also subject to storage limits. |
| `DEMO_ENABLED` | true | Set false for Live only. Combined Demo starts paused. |
| `DEMO_HISTORY_ENABLED` | false | Save synthetic events in combined mode, separately from Live. |
| `DEMO_RETENTION_DAYS` | 7 | 1–365 days for combined Demo. |
| `DEMO_HISTORY_MAX_ROWS` | 250000 | 1–1000000 rows for combined Demo. |

### Direct Docker or custom service configuration

The stock Compose service does not pass these variables from `.env`.

| Variable | Default | Effect |
| --- | --- | --- |
| `DEMO_MODE` | false | true runs only synthetic traffic with no UDP or GeoIP. Keep `DEMO_ENABLED=true`. Use unprefixed history settings and a separate volume. |
| `SYSLOG_PORT` | 1514 | Container UDP port 1–65535. Match the published target port or use 514 for a dedicated Qnet address. |
| `HISTORY_DIR` | `/history` | Existing private writable directory for Live or standalone Demo. |
| `DEMO_HISTORY_DIR` | `/demo-history` | Separate directory for combined Demo. |

## Apply changes

For Compose, edit the private `.env` and run the following in the project directory.
For a published-image installation add `-f compose.yaml -f compose.release.yaml`
to **every** Compose command here, and explicitly pull a new version before
recreating if upgrading. For a source installation rebuild first with
`docker compose build threatmap` if you updated the source. Keep a backup of the existing configuration and [history](HISTORY.md#example-backup-restore-and-rollback-with-compose) before upgrading. The history guide includes a tested separate-volume recovery example for Compose.

```sh
docker compose config --quiet
docker compose run --rm --no-deps threatmap --check-config
```

After `Configuration OK`:

```sh
docker compose up -d --no-build
docker compose logs --tail=30 threatmap
```

A restart alone retains old environment values. For direct Docker, record the old image, options and volume names. Stop the container with `docker stop -t 30 ipfire-threatmap`, remove only the stopped container with `docker rm ipfire-threatmap` and repeat your complete run command with the changed options. Keep the previous image for rollback. Never run two writers against the same history volume.

## Troubleshooting

| Symptom | First check |
| --- | --- |
| `compose is not a docker command` or `unknown flag: --env-file` | Run `docker compose version` before checking the YAML. See [Debian](#debian-13) or the relevant platform above. Direct Docker remains available. |
| Docker shows only a client or permission denied | Start Docker and check access to the engine. On Linux try `sudo docker version`. |
| Port already allocated | Check host UDP 514 and TCP 8098. An existing syslog server may need to relay a copy. |
| Connection refused | Check logs and allow time for startup. Run `curl -fsS http://192.168.1.10:8098/healthz` with the correct host and scheme. Expect `ok`. |
| HTTP 401 or 403 | Sign in for protected Settings. Check peer CIDR, Host including port and proxy origin for denials. |
| UDP active but no messages | Check **Settings → System Status → Receiver diagnostics**. See [diagnostic interpretation](#receiver-diagnostics) before changing any configuration. |
| Received syslog or blocklists increase, but Firewall is zero | Compare the logged ingress interface with the configured WAN interface. See [WAN interface mismatch](#wan-interface-mismatch). |
| IPS logs in IPFire but no IPS alerts in ThreatMap | Compare fresh alerts after receiver startup. See [IPS alerts not counted](#ips-alerts-not-counted). |
| Messages arrive but map is blank | Select a destination, verify GeoIP, check the WAN interface and confirm matching drop logs. Some events have no geographic peer. |
| Demo is quiet | In Settings → General select Demo, then **Resume demo**. Opening a wallboard leaves the generator paused. |
| Missing history | Confirm the correct source, period, volume and history switch. Inspect **Data & Storage** before changing permissions or restoring files. |

### Receiver diagnostics

In **Settings → System Status**, select **Refresh status** and inspect
**Receiver diagnostics (Live only)**. Refresh again after expected
IPFire traffic. Unlike the public status API, this Admin settings
snapshot distinguishes transport rejection from absence of UDP reads.

| Observation | Next check |
| --- | --- |
| UDP datagrams processed stays at zero | Traffic has not been processed by the application. Check the IPFire logging destination, Windows/Linux host firewall, UDP publishing (normally host 514 to container 1514), and Docker networking. A listening host port is not proof of container delivery. |
| Unknown sender counter increases | In strict mode, datagrams reach ThreatMap, but their UDP sender address does not match a configured firewall/relay. Compare the latest unknown sender IP and rejection time with the expected traffic. Docker Desktop or a relay may change that address. |
| Accepted · unconfigured sender increases | Any-sender mode accepts the datagrams; the transport address does not identify a configured sender. With multiple slots the combined-only counter increases. |
| Oversized rejection counter increases | A datagram exceeded the 8192-byte receiver limit. The limit still applies before sender filtering or parsing; the message is not truncated and accepted. |
| Accepted syslog increases, but matched firewall drops do not | Transport works. Check the IPFire log format, [WAN interface](#wan-interface-mismatch), protection family and rules. Not every accepted syslog message is a firewall drop. |

| Suricata-tagged messages stays at zero | No recognized Suricata/Reporter transport tag was observed. This does not exclude other formats or prove that IPFire sent nothing. Check remote logging and newly generated IPS alerts. |
| Suricata-tagged messages increase, but parsed IPS alerts do not | Suricata status messages or an unsupported alert format may be reaching the receiver. If local IPS Logs show fresh alerts, check whether Reporter syslog output is enabled using [IPS troubleshooting](#ips-alerts-not-counted). The difference is not necessarily lost alerts. IPS parsing does not require the WAN interface name; protected networks determine direction. |
| Possible WAN interface mismatch | A recognized drop on a different RED/PPP-like interface was seen for an attributed firewall. Verify against the actual WAN interface in IPFire. The latest candidate and its count are shown, never applied automatically. |
| Accepted · no recognized event | Accepted messages did not match any supported event parser; routine syslog messages are included. |

These are in-memory session counters, reset on restart. They count
datagrams handled by the UDP receive path; packets dropped upstream or
in the OS socket queue cannot be measured here. Accepted plus both
rejection categories equals total datagrams processed in a snapshot.
Transport addresses are not authenticated identities. Default any-sender
reception accepts logs on a trusted LAN, including via Docker Desktop NAT.
Other hosts able to reach the port can inject misleading observations or
create load. Do not expose UDP 514 to the internet. Use strict mode for
restricted reception; a shared NAT address cannot distinguish firewalls.
Only explicitly configured sender addresses are ever eligible for relay.

Rejected packets do not enter event parsing, relay, history, coverage
or the normal accepted counts. Only a fixed set of counters, timestamps
and the latest unknown sender address are retained. No rejected message
contents, individual sender history or automatic per-packet logging.
The information is available in Admin Settings only (if no Admin
password is configured, Settings is open). For support, share the
receiver diagnostic rows after redacting sensitive addresses if needed,
not full environment dumps or private logs.

### WAN interface mismatch

Ordinary Firewall events are matched against the configured inbound WAN
interface, which defaults to `red0`. IPFire installations using PPPoE may
instead log incoming Internet drops on `ppp0`. Blocklist events can still
be counted when the interface is wrong, but their direction may be unknown
and map paths may be missing.

1. In IPFire, open **Logs → Firewall Logs** and inspect the **Iface**
   column for recent inbound Internet drops (for example, `DROP_INPUT`
   or `DROP_HOSTILE`). Use the actual external ingress interface, not
   simply the interface appearing most often in all logs.
2. In ThreatMap, check **Settings → System Status → Receiver diagnostics** for a possible mismatch, and **Protected networks**
   for the configured WAN interface.
3. If the two differ, keep your current Docker options and volumes and
   change only the interface setting. For example, if it is `ppp0`:
   - Direct Docker (Linux or PowerShell): add `-e WAN_INTERFACE=ppp0` before
     the image name. Keep the whole PowerShell run command on one line.
   - Docker with `--env-file .env` or Compose: set `WAN_INTERFACE=ppp0`
     in the private `.env`.
   - Numbered firewall slots: set the corresponding
     `FIREWALL_n_WAN_INTERFACE` instead of the single-firewall setting.
4. [Apply changes](#apply-changes) by recreating the container; a simple
   restart will not apply changed environment settings. Wait for fresh
   inbound drop messages.

A user confirmed ordinary firewall drops appeared after changing the
interface from `red0` to `ppp0` on 1.17.2. Match your own logged interface;
do not change IPFire's network configuration or firewall policies for ThreatMap.

### IPS alerts not counted

The receiver does not retrieve existing IPFire logs. Check for an alert
generated **after** ThreatMap started and compare it with the IPS count
in the Live view. Select the correct source and observation period. An
enabled IPS or historical entries in IPFire's IPS Log Viewer do not prove
a new Reporter message has been received.

If fresh alerts remain missing, check the installed IPFire Core Update
and the [IPS / Suricata setup notes](../README.md#ips--suricata). Supported
Reporter messages are counted independently of the configured WAN interface.
Protected WAN addresses and networks are optional for direction
classification; they are not required to count supported IPS alerts.
Suricata status messages (including rule reloads and flowbit warnings)
are separate from alerts exported by `suricata-reporter`. A user on
Core Update 207 reported new local IPS alerts and Suricata-tagged
messages reaching ThreatMap, but zero parsed IPS alerts. The Reporter
syslog setting was disabled.

On IPFire itself, use this read-only command from a shell:

```sh
sed -n '/^\[syslog\]/,/^\[/p' /var/ipfire/suricata/reporter.conf
```

Check for `enabled = true` under `[syslog]`. If the setting is disabled
or missing, use **Firewall → Intrusion Prevention** and save the existing
IPS settings without changing zones or rules. Recheck the section.
This restored the enabled setting on Core Updates 206 and 207 (the
latter based on the user's report). Then wait for a fresh alert and
refresh **Settings → System Status → Receiver diagnostics (Live only)**
to check **Parsed IPS alerts**. If it stays at zero, further diagnosis
is needed; the enabled setting alone does not establish delivery.

Remote export of the expected compact Reporter format was independently
verified on Core Update 206; successful alert reception after re-saving
on Core Update 207 is still unconfirmed. Do not manually edit the
autogenerated configuration, enable extra IPS zones or generate test
attacks just to populate the display.
