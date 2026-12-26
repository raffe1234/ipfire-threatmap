# Frequently asked questions

[Project overview](../README.md) · [Installation guide](INSTALL.md) · [History and recovery](HISTORY.md) · [User guide](USER-GUIDE.md)

## Can I try it without an IPFire firewall?

Yes. Use [Try Demo](../README.md#try-demo) for a standalone synthetic
installation with no Live receiver or GeoIP download. In a combined
installation, Demo starts paused; select Demo in Settings → General and resume it using the shared Demo generator. The
generator is shared across Demo viewers, but it never uses Live data.

## Is there a Docker image I can pull?

Check [GitHub Releases](https://github.com/raffe1234/ipfire-threatmap/releases)
for a published container version for Linux amd64 or arm64. Use the matching versioned
image and configuration from the installation guide, or build from source
if no public image is listed. Native amd64 and arm64 CI, private staging
and registry rehearsals are not public image releases. See
[platform status](INSTALL.md#platform-status) and [distribution preparation](DISTRIBUTION.md).

## Does ThreatMap change my firewall or block attacks?

No. It observes received syslog datagrams. It does not configure rules,
scan remote IPs, access IPFire through SSH or manage its protection features.
A firewall drop, IPS alert, blocklist drop and DNS Firewall rule hit are
different measurements; none proves that an attacker is present.

## Why is the map blank, or a protection feed quiet?

Check **Settings → System Status** for a fresh accepted syslog timestamp and
a signed GeoIP database, then select a destination country in the relevant
display settings. Only eligible events with geographic data draw map paths.
Ensure IPFire logs the desired feed, the configured WAN interface matches the records. Individual firewall attribution and strict reception require matching transport sender addresses.
UDP logging may be incomplete; quiet feeds do not prove protection is disabled
or that no activity occurred. See [troubleshooting](INSTALL.md#troubleshooting)
and the [supported protection sources](../README.md#scope-and-safety).
Location Block counters have no verified native syslog export and are not
supported as a separate feed.

## Docker receives UDP but ThreatMap shows zero accepted messages. Why?

Open **Settings → System Status → Receiver diagnostics** and refresh.
If unknown-sender rejections increase, the application received UDP
from an unconfigured transport address; Docker Desktop or another
relay may have changed the sender IP. If the total stays zero, check
the forwarding path to the container. Default any-sender mode handles Docker Desktop source rewriting without changing host firewall rules. Strict mode is available where needed. A shared transport address cannot distinguish multiple firewalls. See [receiver diagnostics](INSTALL.md#receiver-diagnostics).

## Why do I see blocklist events but no ordinary firewall drops?

Check the **Iface** column of recent inbound Internet drops in IPFire
against the configured WAN interface in ThreatMap's System Status.
The default is `red0`; a PPPoE installation may use `ppp0`. If so,
set `WAN_INTERFACE=ppp0` and recreate the container with its existing
options and volumes. With numbered firewalls, use the relevant
`FIREWALL_n_WAN_INTERFACE` setting. See [WAN interface troubleshooting](INSTALL.md#wan-interface-mismatch).
Blocklist counts can increase even if the configured interface is wrong.

## Why are existing IPS alerts not shown in ThreatMap?

ThreatMap receives new syslog messages; it does not import old IPFire
logs. Wait for a fresh IPS alert after startup and check whether it is
counted in Live. A WAN interface mismatch does not prevent supported IPS
Reporter alerts from being counted. If fresh alerts are visible in IPFire
but ThreatMap only receives Suricata status messages, check that the
separate Reporter syslog output is enabled. Saving the existing IPS
settings in IPFire can regenerate that configuration without manually
editing it. See [IPS troubleshooting](INSTALL.md#ips-alerts-not-counted)
for the read-only check and verification steps.

## What do the arcs and origin countries mean?

GeoIP estimates the network's geographic association using a local signed
IPFire Location database. Arcs are symbolic, not measured network routes.
A country association does not identify an attacker or their real location.
Demo country weights and addresses are fictional and do not represent a
country's real-world threat level.

## What does the Tactical Watch Ring show?

The four rings show firewall, blocklist, IPS and DNS activity in twelve
completed five-minute UTC buckets, newest at twelve o’clock. Older buckets
move clockwise. Intensity is relative within each family, not a risk score
or a comparison of protection quality. Dark means observed zero, dashed
means missing observation, and dotted means partial coverage. The sweep
and green map echoes are visual effects, not physical radar measurements.
See [Situation Room](USER-GUIDE.md#situation-room).

## Can I use a TV or a different browser?

Choose a source in Settings → General, configure the appearance, and save a
[display profile](USER-GUIDE.md#display-profiles). Open its generated link on
the TV, for example `/?view=situationroom&source=demo&settings=tv`. The same
profile works with any enabled source and on another browser. A link does not
start a paused shared Demo generator. To cycle appearances on a TV, save a
[rotation](USER-GUIDE.md#save-a-rotation-for-a-tv) and use a link such as
`/?view=situationroom&source=0&rotation=tv`. Without a profile or saved
rotation link, preferences are local to the browser. Reload displays after changes. Optional pixel shift and
automatic dimming reduce some risks of long-running displays but do not
guarantee protection from screen wear. Use the display's own protection and
sleep schedule too.

## Can I display multiple firewalls?

Yes, configure up to ten numbered IPFire transport senders in the same
container. Choose All firewalls or an individual named slot in Settings →
General. Keep slot IDs stable so stored records retain their meaning. See
[multi-firewall configuration](INSTALL.md#multiple-ipfire-firewalls-optional).

## Is it safe to expose ThreatMap to the public internet?

No. The intended deployment is a trusted LAN or management VLAN. Viewer
access is anonymous: anyone who can reach the app can view events and enabled
history. An Admin password protects Settings and shared Demo controls, not
Viewer data. HTTP is unencrypted; configure appropriate network access
restrictions and HTTPS where needed. See [access configuration](INSTALL.md#access)
and [scope and safety](../README.md#scope-and-safety).

## Where is historical data kept?

History is optional and disabled by default. When enabled, Live and Demo
write to distinct local SQLite storage with retention and row limits.
Compose automatically creates separate named data and history volumes.
The data volume also holds saved display profiles and rotations independently of history.
Preserve those volumes and your private configuration when updating; back
up before replacing a version. See [history, backup and recovery](HISTORY.md).
Never publish real event histories, even when requesting support.

## Why does About show an unknown source revision?

Local builds may not supply a Git revision. The source archive hash identifies
the packaged project source; it is not the container image digest.
A build-labelled release candidate or stable version requires both a full
source revision and the source archive hash. See [build identity](DEVELOPMENT.md#build-identity-012p).
