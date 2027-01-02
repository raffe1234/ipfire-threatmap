# IPFire ThreatMap

**Your firewall works quietly in the background. Why not watch it at work?**

IPFire ThreatMap is as much about the cool factor as it is about visibility.
It brings otherwise invisible firewall activity to life on your desktop,
a spare monitor or a TV. It doesn't add another layer of protection —
it's simply a fun way to show others how hard your firewall works to help
keep you safe.

A self-hosted dashboard and TV wallboard for IPFire security logs. Watch
firewall drops, IPS alerts, IP Address Blocklist drops and DNS Firewall
activity as they arrive. One Docker container serves the Dashboard,
Situation Room and a completely separate synthetic Demo.

**Trusted LAN only · Linux containers · Open source.**
IPFire ThreatMap is an independent community project, not an official IPFire
component. See [GitHub Releases](https://github.com/raffe1234/ipfire-threatmap/releases)
for published versioned images, checksums and corresponding source collections.
Published images support Linux AMD64 and ARM64. Start with a published version if available; building from source is optional.

[Try Demo](#try-demo) · [Install (Docker run)](#quick-start-docker-run-with-real-data) · [Windows PowerShell](#quick-start-windows-powershell) · [Install (Compose)](#quick-start-docker-compose) · [First use](#quick-start-usage) · [Direct links](#direct-links) · [User guide](docs/USER-GUIDE.md) · [Installation guide](docs/INSTALL.md) · [FAQ](docs/FAQ.md) · [Support](#support-and-contributing)

## What it does

- **Dashboard:** geographic visualization, recent events, activity rates and per-source reports for supported native IPFire syslog formats.
- **Situation Room:** seven wallboard Feels (Command Center, Security Operations, Sentinel / Futuristic, Threat Operations / Tactical, Threat Wall / Minimal, Nexus / Orbit and Threat Tree / Living Canopy), with direct links for a second monitor or TV. Optional Skins add decorative northern lights (Aurora), frost and snowfall (Winter), or evergreen branches and gold stars (Christmas) independently of Feel, with Subtle, Medium and Extreme styles.
- **Multiple firewalls:** observe up to ten configured IPFire senders together or select one firewall at a time.
- **Display Profiles:** save a named appearance and open it on a TV or kiosk with a direct link, independently of the chosen data source.
- **Demo:** explore synthetic activity without a firewall or GeoIP download. Live and Demo data stay separate.
- **Local operation:** optional bounded SQLite history, automatic signed GeoIP database updates, browser-local preferences and optional screen protection. No external frontend, telemetry, SSH access to the firewall or firewall-rule control.

Locations are estimates, not actual network routes or attacker locations;
a logged drop is not proof of an attack. See [scope and safety](#scope-and-safety)
before installing.

## See it in action

*Threat Tree / Living Canopy (1.23.0, refined in 1.23.7):* a living geographic hierarchy from the firewall root to observed country, family and port branches, with a tapered trunk, asymmetric limbs, circular port tips, gentle canopy sway, independent port-tip ageing tied to Thermal memory duration, fading parents, snapshot-based restoration after tab changes and symbolic event lights. DNS remains local. Forest Observatory adds a dedicated forest/sage palette, an intelligence briefing, protection mix, four independent smooth activity curves and a chronological event feed around the unchanged tree.

*Threat Tree / Living Canopy — animated synthetic Demo capture (1.23.7, Forest Observatory). The branches grow and wither, and symbolic event lights follow the hierarchy. This is a recording, not a live feed or a geographic threat ranking.*

[![Animated Threat Tree Living Canopy showing a forest-green wallboard, country branches, fading port tips, activity curves and simulated observations.](docs/screenshots/threat-tree-demo.gif)](docs/screenshots/threat-tree-demo.gif)

*New in [1.19.0](https://github.com/raffe1234/ipfire-threatmap/releases/tag/v1.19.0), refined in [1.19.1](https://github.com/raffe1234/ipfire-threatmap/releases/tag/v1.19.1) — Threat Wall / Minimal.* A black dotted atlas with moving fade trails, quiet live session counters, a top-five country ranking and a four-colour activity chart. Designed for a clean, full-screen TV wallboard.

*Threat Wall / Minimal — animated synthetic Demo capture. Moving event lights and country counts represent fictional observations, not actual network routes or a threat ranking.*

[![Animated Threat Wall Minimal showing a dotted world map, fading event trails, simulated session counters, country ranking and smooth activity curves.](docs/screenshots/threat-wall-demo.gif)](docs/screenshots/threat-wall-demo.gif)

*Nexus / Orbit (1.20.0, refined in 1.20.8):* an orbital relationship view with country flags, observed port satellites, adaptive placement of up to 32 countries and ten ports per country, a six-minute living orbit with varied radii and a wider responsive canvas, neutral heartbeat and double-ended fading event signals and recent protection records. All seven Feels support Original, Light, Dark and Follow System in Settings → General; each retains its distinct layout and native dark palette.

*Nexus / Orbit — animated synthetic Demo capture (recorded before 019e). The motion is a wallboard animation, not evidence of actual traffic or measured geographic threats.*

[![Animated Nexus Orbit demo showing country flags, port satellites and simulated event activity.](docs/screenshots/nexus-orbit-demo.gif)](docs/screenshots/nexus-orbit-demo.gif)

*Situation Room — Sentinel / Futuristic. Animated Demo recording (9-second loop), not a live feed.* [View the still image instead.](docs/screenshots/sentinel-demo.webp)

[![Animated Sentinel Situation Room showing a satellite-style globe, simulated event paths, counters and activity charts.](docs/screenshots/sentinel-demo-preview.gif)](docs/screenshots/sentinel-demo.webp)

*Introduced in [1.13.5](https://github.com/raffe1234/ipfire-threatmap/releases/tag/v1.13.5) — Threat Operations / Tactical.* A maritime-inspired console with a five-minute activity-sector Watch Ring, a receiver coverage needle and short radar-style map echoes.

[![Threat Operations Tactical Situation Room showing the receiver coverage needle, dark maritime map with simulated event echoes, Watch Ring, rankings and observation telemetry.](docs/screenshots/tactical-demo.webp)](docs/screenshots/tactical-demo.webp)

All event captures on this page show synthetic Demo activity. No capture is a country threat ranking.

### Make it yours

Choose a Feel (layout) and a Skin (decorative theme) independently to match
your screen or the season. Click any example for the full-size capture.

| Aurora · Sentinel | Winter · Command Center | Christmas · Security Operations |
| :---: | :---: | :---: |
| [![Aurora curtains surround a Sentinel globe with simulated activity.](docs/screenshots/aurora-sentinel-extreme-demo.webp)](docs/screenshots/aurora-sentinel-extreme-demo.webp) | [![Frosted panels frame the Command Center world map.](docs/screenshots/winter-command-center-extreme-demo.webp)](docs/screenshots/winter-command-center-extreme-demo.webp) | [![Evergreen branches and golden lights decorate Security Operations.](docs/screenshots/christmas-security-operations-extreme-demo.webp)](docs/screenshots/christmas-security-operations-extreme-demo.webp) |

All three examples use the Extreme style. Prefer a quieter display?
See the [full Skin gallery and Subtle, Medium and Extreme comparison](docs/USER-GUIDE.md#skin-gallery).
Save your favourite combination as a [Display Profile](docs/USER-GUIDE.md#display-profiles)
and open its link directly on a TV.

**Display Rotation:** Automatically cycle through selected Situation Room Feels or saved Display Profiles, with individual display times, configurable or shuffled order and optional fade, crossfade or dramatic transitions. Save a named rotation and copy its direct TV link; no browser-specific setup is needed on the TV. See [the User Guide](docs/USER-GUIDE.md#display-rotation).

<details>
<summary>See Command Center, Security Operations and Dashboard</summary>

### Command Center

![Command Center Situation Room with a flat world map, recent simulated events and protection activity counters.](docs/screenshots/command-center-demo.webp)

### Security Operations

![Security Operations Situation Room with a glowing world map, observation coverage, event feed and protection trend charts.](docs/screenshots/security-operations-demo.webp)

### Dashboard

[![Demo Dashboard with the synthetic activity overview, per-minute rates and world map.](docs/screenshots/dashboard-demo.webp)](docs/screenshots/dashboard-demo.webp)

The scrollable Dashboard also includes recent event details, stored history
and reports for individual protection sources. The following two captures
continue down the same Demo page.

<details>
<summary>See the rest of the Dashboard</summary>

**Recent firewall events and statistics (Demo)**

[![Demo Dashboard showing recent synthetic firewall events, protocol and port filters, country and network statistics, and the start of stored history.](docs/screenshots/dashboard-events-demo.webp)](docs/screenshots/dashboard-events-demo.webp)

**Period statistics and protection feeds (Demo)**

[![Demo Dashboard showing stored firewall statistics for the selected period, followed by recent synthetic IPS, blocklist and DNS Firewall activity.](docs/screenshots/dashboard-history-demo.webp)](docs/screenshots/dashboard-history-demo.webp)

</details>

</details>

Screenshots and the animated preview are real application captures; some are resized or cropped for documentation.
See [map and flag credits](docs/LICENSES.md#third-party-components), [Sentinel imagery credits](docs/LICENSES.md#sentinel-satellite-imagery-fix21) and [Skin artwork credits](docs/LICENSES.md#immersive-skin-artwork-016e).

## Try Demo

No IPFire, Compose, GeoIP download or real traffic required. Install [Docker](docs/INSTALL.md#prepare-the-host).
If [GitHub Releases](https://github.com/raffe1234/ipfire-threatmap/releases) lists
the 1.23.7 container as publicly available, run:

```sh
docker pull ghcr.io/raffe1234/ipfire-threatmap:1.23.7
docker run --rm --name threatmap-demo --read-only --cap-drop ALL \
  --security-opt no-new-privileges:true -e DEMO_MODE=true \
  -p 127.0.0.1:8099:8098 ghcr.io/raffe1234/ipfire-threatmap:1.23.7
```

Otherwise install Git and run the source-build alternative in a Linux or
macOS terminal, or a WSL terminal on Windows. If you already have the
source, start at the build step in the project directory.

```sh
git clone https://github.com/raffe1234/ipfire-threatmap.git
cd ipfire-threatmap
docker build -t ipfire-threatmap:demo .
docker run --rm --name threatmap-demo --read-only --cap-drop ALL \
  --security-opt no-new-privileges:true -e DEMO_MODE=true \
  -p 127.0.0.1:8099:8098 ipfire-threatmap:demo
```

Open [Demo Dashboard](http://127.0.0.1:8099/?view=dashboard&source=demo) or [Situation Room Demo](http://127.0.0.1:8099/?view=situationroom&source=demo) on the Docker host. Synthetic events start automatically. No UDP listener opens. Leave the terminal running and press Ctrl+C to stop. Keep Live settings and volumes separate.

## Quick start (Docker run with real data)

For a single IPFire firewall and a Linux Docker host on a trusted LAN.
No Git clone, Docker Compose or local build required. On Windows, see the
[PowerShell example](#quick-start-windows-powershell). Choose **either**
this method or the Compose installation below, not both.

1. Install [Docker](docs/INSTALL.md#prepare-the-host) if you do not already
   have a working engine. Reserve a LAN address for the host and ensure
   UDP 514 and TCP 8098 are free.

2. In IPFire, open **Logs → Log Settings**, enable remote logging and set
   the syslog server to your Docker host's LAN address (UDP 514). Save
   the settings and enable logging for the firewall drops you want to see.
   Nothing needs to be installed on IPFire itself. Check the **Iface**
   column in **Logs → Firewall Logs** for recent inbound Internet drops.
   ThreatMap defaults to `red0`; if your WAN interface is instead `ppp0`
   (for example with PPPoE), add `-e WAN_INTERFACE=ppp0` to the Docker run
   command below, before the image name. See [WAN interface troubleshooting](docs/INSTALL.md#wan-interface-mismatch).
   If you already use a syslog server, see [forwarding](#optional-syslog-forwarding) first.

3. Pull the published image (Linux AMD64 or ARM64). Wait for the pull to
   succeed before continuing. Use `sudo` for Docker commands if required.

   ```sh
   docker pull ghcr.io/raffe1234/ipfire-threatmap:1.23.7
   ```

4. Start ThreatMap. Replace all three occurrences of `192.168.1.10` with
   your Docker host's LAN address. This example enables automatic signed GeoIP updates;
   history is off and the optional Demo starts paused.

   **Trusted LAN only:** without an Admin password, anyone who can reach
   the app can change Settings and control Demo. Viewer access is
   anonymous. HTTP is unencrypted. For restricted administration,
   see [access options](docs/INSTALL.md#access) before starting.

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
     ghcr.io/raffe1234/ipfire-threatmap:1.23.7
   ```

   Allow a few seconds for startup, then check:

   ```sh
   docker logs --tail=30 ipfire-threatmap
   docker exec ipfire-threatmap /threatmap --check-config
   ```

   Open `http://192.168.1.10:8098` (using your host address) and check
   **Settings → System Status → Last accepted syslog** and GeoIP signature
   verification. The first database download may take a little longer.
   By default the receiver accepts any sender reaching UDP 514. Use only a trusted LAN; logs and sender identities are not authenticated.

5. See [Quick start (usage)](#quick-start-usage) for Dashboard and
   Situation Room, or the [Docker options](docs/INSTALL.md#docker-options)
   and [configuration reference](docs/INSTALL.md#configuration-reference)
   for history, multiple firewalls, QNAP networking and other settings.

## Quick start (Windows PowerShell)

If you use Docker Desktop on Windows, start it with Linux containers and
open PowerShell. The Linux examples above use a backslash for line
continuation, which PowerShell does not support. Use one continuous
command line instead. See [Windows setup](docs/INSTALL.md#windows-powershell)
for details. Live syslog reception without a configured sender IP has
been tested on Windows 11 / Docker Desktop with version 1.17.2.
Test the actual UDP sender path on your own network.

Complete [IPFire remote logging setup](#quick-start-docker-run-with-real-data).
Pull the published image and wait for the pull to succeed:

```powershell
docker pull ghcr.io/raffe1234/ipfire-threatmap:1.23.7
```

Choose **one** of the two equivalent Docker run methods below. Both use the
same named volumes, ports and security options. They assume a new installation.

### Option A — without an .env file

Replace all three occurrences of `192.168.1.10` with the Windows Docker
host's LAN address. Run the entire Docker command on one line.
No `.env` file or Admin password is needed for this trusted-LAN example.

```powershell
docker run -d --name ipfire-threatmap --restart unless-stopped --stop-timeout 30 --read-only --cap-drop ALL --security-opt no-new-privileges:true -p 192.168.1.10:514:1514/udp -p 192.168.1.10:8098:8098/tcp -e THREATMAP_IP=192.168.1.10 -e GEOIP_AUTO_UPDATE=true -v threatmap-data:/data -v threatmap-history:/history -v threatmap-demo-history:/demo-history ghcr.io/raffe1234/ipfire-threatmap:1.23.7
```

Without an Admin password, anyone who can reach the app can change Settings
and control Demo. See [access options](docs/INSTALL.md#access) to restrict
administration.

### Option B — with an .env file

In PowerShell, create a private working folder and open a configuration file:

```powershell
New-Item -ItemType Directory -Path "$HOME/ipfire-threatmap" -Force
Set-Location "$HOME/ipfire-threatmap"
notepad .env
```

Save the following plain text as `.env` (not `.env.txt`). Replace the
example host IP. An Admin password is optional; if you set one, keep the file private and do not commit it to Git.

```dotenv
THREATMAP_IP=192.168.1.10
GEOIP_AUTO_UPDATE=true
```

Replace both host addresses in the port mappings with your actual Docker
host LAN address. Run the entire `docker run` command as one line from
the folder containing the file.

```powershell
docker run -d --name ipfire-threatmap --restart unless-stopped --stop-timeout 30 --read-only --cap-drop ALL --security-opt no-new-privileges:true -p 192.168.1.10:514:1514/udp -p 192.168.1.10:8098:8098/tcp --env-file .env -v threatmap-data:/data -v threatmap-history:/history -v threatmap-demo-history:/demo-history ghcr.io/raffe1234/ipfire-threatmap:1.23.7
```

### Verify startup (both options)

```powershell
docker logs --tail=30 ipfire-threatmap
docker exec ipfire-threatmap /threatmap --check-config
```

Visit `http://192.168.1.10:8098` using your actual host IP. Sign in to
**Settings → System Status → Receiver diagnostics**, refresh the status
after IPFire sends logs, and compare UDP datagrams processed, accepted
syslog messages and unknown-sender rejections. Check **Last accepted
syslog** and GeoIP signature verification. A reachable web page does
not prove that UDP arrives or that Docker Desktop preserves the sender
address. See [receiver troubleshooting](docs/INSTALL.md#receiver-diagnostics).

If received syslog and blocklist counts increase but Firewall remains
at zero, check the **Iface** column in IPFire's Firewall Logs. For a WAN
interface named `ppp0` instead of the default `red0`, add
`-e WAN_INTERFACE=ppp0` before the image name in Option A, or
`WAN_INTERFACE=ppp0` in the private `.env` in Option B.
See [WAN interface troubleshooting](docs/INSTALL.md#wan-interface-mismatch).

Use only a trusted LAN. Docker Desktop may rewrite the sender address;
default any-sender reception handles the rewritten address once UDP reaches
the application. No Windows firewall changes were needed in the verified test.
For strict reception, set `SYSLOG_ACCEPT_ANY_SENDER=false` and specify the
actual transport sender. HTTP is unencrypted, and Docker administrators
can inspect container environment variables. See
[access options](docs/INSTALL.md#access) for password files and restrictions.

For an existing container, preserve the current options and volumes and
follow [Apply changes](docs/INSTALL.md#apply-changes) instead of starting
a second container with the same name.

## Quick start (Docker Compose)

Use the prebuilt Docker image for a normal installation (no local build).
Choose a version with verified image availability in
[GitHub Releases](https://github.com/raffe1234/ipfire-threatmap/releases)
and use the Compose configuration from its Git tag. The worked example below
uses 1.23.7; if you choose a different published version, use its tag and
matching image reference. If no suitable published image is available, use the
source-build alternative.

Use a Linux Docker host on a trusted LAN. Reserve its LAN address and keep
UDP 514 and TCP 8098 free. Pulling images, building from source and automatic
location updates need DNS and outbound HTTPS. New to Docker or missing
Compose? See the [installation guide for Debian, Ubuntu, Windows, macOS and QNAP](docs/INSTALL.md)
or [use docker run](docs/INSTALL.md#run-without-compose).

### 1. Prepare IPFire

1. Note the LAN addresses of the Docker host (example `192.168.1.10`) and IPFire (example `192.168.1.1`).
2. In IPFire, open **Logs → Log Settings**. Enable remote logging, enter the Docker host address as the receiver and save. Use UDP 514. If a log server already receives these logs, [plan forwarding](#optional-syslog-forwarding) before changing its destination.
3. Enable logging for the firewall drops you want to see. Confirm the WAN interface name (usually `red0`). For additional feeds see [IPS](#ips--suricata), [blocklists](#ip-address-blocklists) and [DNS Firewall](#dns-firewall).

### 2. Check Docker and get the matching configuration

Run on the Docker host. Check that Docker reports a server and Compose prints a version before continuing. If Docker requires elevated permissions, prefix each Docker command with `sudo`.

```sh
docker version
docker compose version
```

For the published-image example, use the matching Git tag (Compose v2.26 or newer
recommended):

```sh
git clone --branch v1.23.7 --depth 1 https://github.com/raffe1234/ipfire-threatmap.git
cd ipfire-threatmap
```

For a development source build instead:

```sh
git clone https://github.com/raffe1234/ipfire-threatmap.git
cd ipfire-threatmap
```

For either method:

```sh
cp -n .env.example .env
chmod 600 .env
```

Already cloned the project? For a published image, use the matching Git tag/configuration; for a source build, use your existing directory. Keep your private `.env` and existing Compose project name when updating. Edit **.env** in a text editor. Replace the host address with your own address. The public [.env.example](.env.example) ships in the source download and must stay free of private values.

```dotenv
THREATMAP_IP=192.168.1.10
```

For a published-image installation, explicitly select the version in the same private
`.env` file:

```dotenv
THREATMAP_IMAGE=ghcr.io/raffe1234/ipfire-threatmap:1.23.7
```

If IPFire logs inbound Internet drops on a WAN interface other than
`red0`, set `WAN_INTERFACE` in `.env` to its actual name (for example,
`WAN_INTERFACE=ppp0`). For multiple firewalls, use [numbered firewall configuration](docs/INSTALL.md#multiple-ipfire-firewalls-optional). Optionally set `ADMIN_PASSWORD` before starting. **Without a password, everyone who can reach the app can use Settings and control Demo.** Viewer access is always anonymous. HTTP is unencrypted. See [access and storage options](docs/INSTALL.md#configuration-reference).

### 3. Check and start

Choose **one** method.

**Published image (recommended; no local build)**

```sh
docker compose -f compose.yaml -f compose.release.yaml config --quiet
docker pull "$(docker compose -f compose.yaml -f compose.release.yaml config --images)"
docker compose -f compose.yaml -f compose.release.yaml run --rm --no-deps threatmap --check-config
```

Wait for a successful pull and `Configuration OK`. Then:

```sh
docker compose -f compose.yaml -f compose.release.yaml up -d --no-build
docker compose -f compose.yaml -f compose.release.yaml logs --tail=30 threatmap
```

The overlay removes the build configuration. It uses the same service,
ports, security restrictions and named volumes; it never silently builds
or pulls another version on startup. If you want an immutable image
reference, copy the `immutable_image` value from the release's
`release.json` into `THREATMAP_IMAGE` in your private `.env` and use the
same commands. Use the same Compose files on subsequent operations.
If the release is not available, stop here and use the source path
instead. See [operating a published image](docs/INSTALL.md#published-image).

**Source build**

```sh
docker compose config --quiet
docker compose build threatmap
docker compose run --rm --no-deps threatmap --check-config
```

The first command should be silent. Wait for a successful build and `Configuration OK`. On the first build, Docker downloads the Go and Debian bases and builds the native location library; this can take several minutes. A warning is expected if you chose open administration. Fix errors before continuing.

```sh
docker compose up -d --no-build
docker compose logs --tail=30 threatmap
```

Look for UDP **1514** and HTTP **8098** inside the container. Docker forwards host UDP **514** to **1514**. Compose creates named volumes automatically. Allow a few seconds for startup and longer for the first signed GeoIP download.

## Quick start (usage)

1. **Verify reception.** Open `http://192.168.1.10:8098` with your host address. In **Settings → System Status**, check **Last accepted syslog** and GeoIP signature verification. An active listener alone cannot confirm delivery. If no syslog is accepted, check [Receiver diagnostics](docs/INSTALL.md#receiver-diagnostics).
2. **Watch Live.** In **Settings → General**, select All firewalls or a configured firewall, then choose the destination country in General or using the Dashboard map control. The default is Luxembourg; the ordinary Live and Demo views share this preference.
3. **Explore Demo.** Choose Demo in General and select **Resume demo** in the Shared Demo generator. Sign in if prompted. Changes affect all Demo viewers. The Live feed continues independently.
4. **Set up a TV.** Configure Situation Room (Feel, optional Skin, map and statistics). Save a named Display Profile and copy a direct link, or configure the TV browser itself.
5. **Keep history if needed.** Storage starts disabled. See [history settings](#optional-stored-history) and [how to apply changes](docs/INSTALL.md#apply-changes).

For explanations of every setting, TV examples and the meaning of the
statistics, see the [user guide](docs/USER-GUIDE.md). The **?** links in
Settings open the relevant sections in a new tab.

### Direct links

Append one of these paths to the server address, for example `http://192.168.1.10:8098/?view=situationroom&source=demo`.

| View | Path |
| --- | --- |
| Dashboard · selected source | `/?view=dashboard` (or `/`) |
| Dashboard · all firewalls | `/?view=dashboard&source=0` |
| Dashboard · firewall 1 | `/?view=dashboard&source=1` |
| Dashboard · Demo | `/?view=dashboard&source=demo` |
| Situation Room · selected source | `/?view=situationroom` |
| Situation Room · all firewalls | `/?view=situationroom&source=0` |
| Situation Room · firewall 1 | `/?view=situationroom&source=1` |
| Situation Room · Demo | `/?view=situationroom&source=demo` |
| Situation Room · Demo with saved profile | `/?view=situationroom&source=demo&settings=christmas-tv` |
| Dashboard · all firewalls with saved profile | `/?view=dashboard&source=0&settings=saved` |
| Situation Room · all firewalls with saved rotation | `/?view=situationroom&source=0&rotation=tv` |
| Situation Room · Demo with saved rotation | `/?view=situationroom&source=demo&rotation=tv` |
| Settings | `/?view=settings` |

Choose **Settings → General → Data source** once for both displays. The choices reflect the configured firewall names and slots (1–10); **All firewalls** is the combined Live feed, including older unattributed history. Demo is separate. The browser remembers the selection with a display-only cookie for this host. Reload unqualified open views after changing the selection. Explicit links override the saved choice without changing it; unavailable explicit sources show an unavailable page instead of silently switching. The older `?view=live`, `?view=demo`, `source=live` and `/view=live|demo` bookmarks remain supported.

### Display Profiles

Select Live or Demo in **Settings → General**, configure the appearance,
then save a named profile in **Settings → Display Profiles**. A profile stores
one Dashboard and one Situation Room appearance, including General settings.
The same appearance works for any data source in the link. Copy its direct
link to a TV or kiosk. To change it, update the existing profile and reload
the linked displays. Profiles persist in the existing data volume.

See the [step-by-step examples](docs/USER-GUIDE.md#display-profiles) for
creating, updating, deleting and sharing profiles. Display Profile links do
not start Demo or replace another browser's ordinary preferences.

### Saved Rotations

Configure Feel or Display Profiles rotation in **Settings → Situation Room**,
then select **Save rotation and create TV link** to open **Saved Rotations**.
Save a name and choose a source for the link; the playlist, individual
durations, order, transition and ordinary preferences are stored on the
server. A profile rotation references its named profiles. Open the link on
any browser without changing its local preferences. Update or delete the
saved rotation without changing other profiles or history.
See [Save a rotation for a TV](docs/USER-GUIDE.md#save-a-rotation-for-a-tv).

### Settings pages

| Page | Direct path | Help |
| --- | --- | --- |
| General | `/?view=settings#general` | [Data source, Demo, screen protection](docs/USER-GUIDE.md#general) |
| Dashboard | `/?view=settings#dashboard` | [Dashboard options](docs/USER-GUIDE.md#dashboard) |
| Situation Room | `/?view=settings#situation-room` | [Feels, Skins, map and statistics](docs/USER-GUIDE.md#situation-room) |
| Display Profiles | `/?view=settings#display-profiles` | [Saved displays and links](docs/USER-GUIDE.md#display-profiles) |
| Saved Rotations | `/?view=settings#display-rotations` | [Rotation links](docs/USER-GUIDE.md#save-a-rotation-for-a-tv) |
| Data & Storage | `/?view=settings#storage` | [Storage status](docs/USER-GUIDE.md#data--storage) |
| System Status | `/?view=settings#system` | [Status and troubleshooting](docs/USER-GUIDE.md#system-status) |
| Setup Guide | `/?view=settings#setup` | [Installation guide](docs/INSTALL.md) |
| About | `/?view=settings#about` | [Release versions](https://github.com/raffe1234/ipfire-threatmap/releases) |
| Licenses and credits | `/?view=settings#credits` | [Attribution](docs/LICENSES.md) |

Settings save ordinary display preferences in the current browser. Reload
open displays to apply changes. All Live sources share the Live appearance;
Demo has its own ordinary display preferences. Named Display Profiles apply
the same saved appearance to any linked source. Server configuration remains
read-only.

## Scope and safety

- **Keep access local.** Use a trusted LAN or management VLAN. Exclude guest networks; restrict UDP to your sender if strict reception is required. Do not expose the service to the internet. Anyone with Viewer access can read event data, IP addresses, enabled history and optional DNS details through the UI and APIs.
- **Protect administration.** An optional password restricts Settings and shared Demo controls. HTTP carries credentials and sessions in clear text. You can supply your own certificate or configure a trusted proxy. See [HTTP security](docs/DEVELOPMENT.md#http-security-012b). Use synthetic Demo data for public screenshots and recordings.
- **Understand the counters.** A packet, an IPS alert and a DNS rule hit measure different things. A drop alone does not establish an attack. Session counters reset at restart. Activity uses completed UTC minutes over 1h, 24h or 7d. Missing observations differ from an observed zero. Recent table filters leave the map and statistics unchanged.
- **Understand the map.** Locations estimate network geography. Arcs are illustrative. Country, ASN and organization lookups use a local IPFire Location database. ThreatMap sends no per-IP lookup requests.
- **Understand the limits.** ThreatMap observes logs without changing firewall rules or requiring SSH. UDP can lose messages and sender filtering cannot authenticate them. The supported parsers cover specific formats. Location Block counters lack a verified native export. Silence cannot establish whether a protection feature is enabled.

## Optional syslog forwarding

By default, ThreatMap does not forward any logs. Configure the actual transport sender (`IPFIRE_IP` or numbered slots) before enabling forwarding, and use only explicitly trusted receivers. When using the published-image overlay, include both Compose files as above:

```sh
export SYSLOG_RELAY_ENABLED=true
export SYSLOG_RELAY_TARGETS=192.168.1.20:514,192.168.1.21:514
docker compose up -d
```

These are example destinations, not defaults. Configure up to four literal IPv4 `IP:port` or IPv6 `[IP]:port` endpoints. Accepted UDP datagrams from configured transport senders (up to 8192 bytes), including logs not matched by ThreatMap, are offered for forwarding unchanged before parsing. Unconfigured senders are received for observation only. Demo never forwards. See **Settings > System status > Syslog forwarding** for per-target counters and last local send. `Sent` does not prove remote delivery or persistence. UDP is unencrypted and best effort; logs may contain sensitive information. Use trusted LAN destinations and network access controls. There is no browser-based configuration or test-send endpoint.

For audit-critical logging, prefer **IPFire → existing log server → ThreatMap** (a one-way copy). Set `IPFIRE_IP` to the upstream server's transport address instead of the firewall's address and leave ThreatMap forwarding disabled unless an acyclic downstream route is deliberately configured. By default ThreatMap accepts any reachable sender for observation. Only explicitly configured transport senders are eligible for forwarding. For strict reception, set `SYSLOG_ACCEPT_ANY_SENDER=false`. Up to ten configured firewall slots are supported; sender identity is not authenticated. A shared relay address cannot distinguish different firewalls. Never forward back to an upstream server. See [relay details and limits](docs/DEVELOPMENT.md#syslog-relay-010c). IPFire's [remote logging documentation](https://www.ipfire.org/docs/configuration/logs/logsettings) recommends UDP.

## IPS / Suricata

IPFire Core Update 206 with Suricata 8.0.8 has been verified to export compact `local5.warning` Reporter alerts through the existing remote UDP syslog route. Enable IPS on the desired zones and save the IPS settings in the IPFire web interface. On the tested installation, the configuration generator enabled Reporter syslog regardless of zone selection. No firewall agent or additional port is required.

**IPS logs visible in IPFire but missing from ThreatMap?**

Suricata's internal status messages (such as rule reloads and flowbit warnings) are not IPS alerts. IPFire's local IPS Log Viewer may contain new alerts even when its separate `suricata-reporter` syslog output is disabled. This disabled setting has also been reported on Core Update 207.

1. On IPFire itself, via SSH or its local console, check the Reporter configuration (read-only):

   ```sh
   sed -n '/^\[syslog\]/,/^\[/p' /var/ipfire/suricata/reporter.conf
   ```

   The `[syslog]` section should contain:

   ```ini
   [syslog]
   enabled = true
   ```

2. If the setting is disabled or missing, open **Firewall → Intrusion Prevention** in IPFire and save your existing IPS settings again without changing the configured zones or rules. Check the configuration again. Re-saving enabled Reporter syslog in both the maintainer's Core Update 206 installation and the reported Core Update 207 case.
3. Wait for a new, naturally occurring IPS alert. In ThreatMap, open **Settings → System Status → Receiver diagnostics (Live only)** and refresh the status. Check whether **Parsed IPS alerts** increases. An increase in **Suricata-tagged messages** alone does not confirm that an actual alert was received.

Do not manually edit the autogenerated Reporter configuration, enable RED solely for ThreatMap or generate test attacks. Reapply the same check if alerts stop after an IPFire update. Actual alert export on Core Update 207 after re-saving has not yet been confirmed, and GREEN-only export has not been independently tested.

ThreatMap receives new alert messages only; it does not import historical
IPS logs from IPFire. If the IPS count is zero, wait for a fresh alert
after starting the receiver and compare the two views. A WAN interface
mismatch does not prevent a supported IPS Reporter alert from being counted.
See [IPS troubleshooting](docs/INSTALL.md#ips-alerts-not-counted).

ThreatMap counts received IPS alerts separately from firewall drops. `[Drop]` represents blocked alert action; an absent marker is unknown, not necessarily allowed. The compact transport does not provide original event time, interface, reliable direction or independent packet verdict. IPS uses receipt time. Optional protected-network configuration enables boundary-relative direction classification and local GeoIP for external peers. Classified inbound and outbound IPS alerts with a known map country animate in their respective symbolic directions, separately from firewall drops. The recent list shows full signatures; details include addresses and supported protocol fields. Optional history stores both endpoint IPs, signatures and available direction/peer/location metadata locally (trusted LAN only). See [IPS history limits and rollback](docs/HISTORY.md#ips-alerts-011).

### Protected networks

Set the following optional environment variables at container creation (or in the Compose `.env`). Use your actual values; these are illustrative addresses, not discovery defaults.

```sh
PROTECTED_WAN_IPS=192.0.2.10,2001:db8:10::1
PROTECTED_NETWORKS=10.10.0.0/24,10.20.0.0/24,fd00:20::/64
```

Each list supports up to 32 comma-separated entries. WAN entries are individual IPs; networks are canonical IPv4/IPv6 CIDRs, including all relevant LAN, wireless, VLAN and VPN prefixes. Empty lists disable matching for those entries. Invalid entries fail Live startup; Demo-only ignores Live configuration. Settings shows the effective lists and the latest public destination observed in matched compact WAN `DROP_INPUT` messages (empty OUT). This is only an onboarding hint, not proof of WAN ownership or automatic configuration. Confirm the address in IPFire, especially after DHCP changes, and recreate the container with updated configuration. There is no external IP lookup, polling or automatic firewall access.

Inbound means only the destination matches the configured boundary and the source is eligible as an external peer; outbound is the reverse. Internal means both match; unknown covers neither match and unclassified special/private endpoints. Configure all protected prefixes, including globally routed local IPv6 prefixes, to avoid misclassification. These are endpoint-based estimates, not the ingress interface, connection initiator or proof of compromise. GeoIP uses the existing local database only for eligible inbound/outbound peers; map country selection remains a display preference. Old stored alerts remain unchanged. The shared map retains its 20-arc budget, cyan squares distinguish inbound IPS alerts from firewall packet circles; outbound uses double chevrons, and internal and unknown directions remain in reports and details. An outbound blocked action stops near the display anchor; unknown action uses a detection glyph.



## IP Address Blocklists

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

Set `HISTORY_ENABLED=true` to save matched packet records, IPS alerts, blocklist drops and completed-minute aggregate activity totals in a dedicated local SQLite volume. The default retention is 7 days and at most 250,000 records. Choose 1 hour, 24 hours, 7 days or 30 days in the history panel; each family reports only its saved records. Period statistics refresh automatically (five minutes by default, configurable per source in Settings) for up to the newest 10,000 saved packets in the selected window; larger windows explicitly show the analyzed subset. Storage is off by default, including in demo mode. In combined operation `DEMO_HISTORY_ENABLED=true` independently enables synthetic history at `/demo-history`; live history still uses `/history`. In demo-only mode the original `HISTORY_*` settings apply. See [history configuration, backup, deletion and privacy](docs/HISTORY.md) before enabling it. For Compose, edit `.env` and [apply the change](docs/INSTALL.md#apply-changes).

## Development

```sh
go vet ./...
go test -race ./...
node --test tests/*.test.cjs
docker build --target test -t threatmap-native-test .
```

Go and Node tests require no live firewall; native history tests require CGO and the SQLite development library (`libsqlite3-dev` on Debian/Ubuntu); the Docker target tests native libloc integration. See [development notes](docs/DEVELOPMENT.md), [changelog](CHANGELOG.md) and [map data provenance](docs/MAP-DATA.md).

## Support and contributing

- For usage questions, start with the [user guide](docs/USER-GUIDE.md). For installation questions, start with the [FAQ](docs/FAQ.md), [tested platform status](docs/INSTALL.md#platform-status) and [troubleshooting](docs/INSTALL.md#troubleshooting).
- Report ordinary bugs or suggest improvements through [GitHub Issues](https://github.com/raffe1234/ipfire-threatmap/issues). Include the version, development patch, source revision and platform from About, reproduction steps and expected/actual behavior. Use synthetic examples only; remove credentials, addresses, domain names and private logs.
- For suspected vulnerabilities, follow the [security policy](SECURITY.md) rather than posting exploit details in a public issue.
- Read [contributing guidelines](CONTRIBUTING.md) before proposing changes. Community support is best effort; there is no guaranteed response time.

For an exact build identity use About, Settings → System Status or
`/threatmap --version` inside the container. See [distribution preparation](docs/DISTRIBUTION.md) for versioning and release evidence.

## License and data attribution

The local **Setup Guide** (`/setup`), **About** (`/about`) and **Licenses and credits** (`/credits`) pages are available without Admin from the login page. The same information is available in Settings, and the dashboard links directly to the credits. The project is independent; the optional official IPFire wordmark is no longer bundled. Settings → General allows a plain-text Situation Room label (default IPFire, up to 10 characters).

ThreatMap's own code is licensed under the [GNU Affero General Public License, version 3 or later](LICENSE) (`AGPL-3.0-or-later`). Copyright © 2026 raffe1234. The project is committed to remaining open source. Docker builds include an archive of the project's build-time source code, available directly from the dashboard's Source link. See [licensing and source distribution](docs/LICENSES.md). Native amd64/arm64 development builds and release evidence are described in [distribution preparation](docs/DISTRIBUTION.md). For a published image, the version-specific release includes the corresponding
source collection and checksums; use the [release downloads](https://github.com/raffe1234/ipfire-threatmap/releases)
rather than an unversioned source snapshot. IPFire Location data is [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) (IPFire Project); libloc is LGPL-2.1-or-later. Natural Earth map data and the SQLite upstream core are public domain. Docker builds retain Go notices and an installed-package inventory. These components retain their own licenses. See the linked development and map data notes for details. The automated release workflow verifies native tests, exact runtime source delivery and public readback. Dependency scanner findings are advisory, not a security certification. See [release process](docs/RELEASE.md).
