# Documentation captures

[Project overview](../../README.md) · [Feel Gallery](../FEEL-GALLERY.md) · [User guide and Skin gallery](../USER-GUIDE.md#skin-gallery) · [Licenses and credits](../LICENSES.md)

These are screenshots and animations of IPFire ThreatMap, not
illustrative mockups. Event visualizations use synthetic Demo data except
for the explicitly labelled Threat Wall and Nexus / Orbit Live captures. Neither source
represents a country's real threat level. The
Display Profiles screenshot shows Demo preferences and the independent
display-link source selector; no link address is visible.

## Capture inventory

The original Dashboard, unskinned Situation Room and Sentinel animation
captures were supplied for patches 012q–012s and remain unchanged.

The maintainer captured the following examples on 2026-12-21 for 018b.
Each Skin wallboard was resized proportionally to 1920 × 1080 with FFmpeg
using Lanczos scaling and encoded with libwebp quality 83 (compression
level 6). The Display Profiles capture retains its original resolution
and uses WebP quality 91 for text readability. Metadata was not copied.
Original PNG captures remain outside the repository. No events, charts,
text or UI were added or altered in the captures.

| Capture file | Original capture |
| --- | --- |
| `aurora-command-center-extreme-demo.webp` | `018-aurora-cc-e.png` |
| `aurora-security-operations-extreme-demo.webp` | `018-aurora-so-e.png` |
| `aurora-sentinel-extreme-demo.webp` | `018-aurora-s-e.png` |
| `winter-command-center-extreme-demo.webp` | `018-winter-cc-e.png` |
| `winter-security-operations-extreme-demo.webp` | `018-winter-so-e.png` |
| `winter-sentinel-extreme-demo.webp` | `018-winter-s-e.png` |
| `christmas-command-center-extreme-demo.webp` | `018-christmas-cc-e.png` |
| `christmas-security-operations-extreme-demo.webp` | `018-christmas-so-e.png` |
| `christmas-sentinel-extreme-demo.webp` | `018-christmas-s-e.png` |
| `christmas-security-operations-subtle-demo.webp` | `018-christmas-so-s.png` |
| `christmas-security-operations-medium-demo.webp` | `018-christmas-so-m.png` |
| `display-profiles-demo.webp` | `018-Display-Profiles.png` |

The maintainer supplied `tactical-demo.webp` on 2026-12-22 for 019a-fix5.
It was a real 2048 × 1152 Demo capture from 1.13.4, retained as supplied
until replaced by a frame from the 1.23.9 recording in 019f-docs6.
The original remains in Git history.

The maintainer supplied `threat-wall-live.webp` on 2026-12-31 for
019b-docs. It is a real 2048 × 1152 Live (all firewalls) capture of
Threat Wall / Minimal from 1.19.1, retained as supplied without re-encoding
or modifying the UI. It shows aggregate counts, country-level associations
and activity trends; no individual log records or addresses are visible.

The maintainer supplied `nexus-orbit-live.webp` on 2027-01-01. It is a real
2048 × 1152 Live (all firewalls) capture of Nexus / Orbit from 1.20.8,
retained as supplied without re-encoding or modifying the UI. It shows
23 retained country groups, observed port satellites, session totals,
activity curves and recent firewall, blocklist, IPS and DNS summaries.
No individual IP addresses are visible.

The maintainer supplied `nexus-orbit-demo.gif` on 2027-01-01 as an
animated 748 × 421 GIF89a recording (94 frames) of synthetic Demo activity.
It was extracted without re-encoding from the uploaded ZIP archive. The
recording predated patch 019e and was replaced in 019f-docs6 by a larger
recording of the updated synthetic distribution. The original remains in
Git history. No real firewall events or addresses are represented.

The maintainer supplied `film-2027-01-02_13.26.00.mkv` on 2027-01-02,
a 3072 × 1728 recording of the completed 1.23.7 Forest Observatory in
synthetic Demo mode. The full video was converted to
`threat-tree-demo.gif` at 1152 × 648, 10 fps (96 frames, 9.6 seconds,
2,006,459 bytes), using Lanczos scaling, a 128-colour adaptive palette
and ordered dithering with a continuous loop. Audio and source metadata
were omitted. No UI, events or text were added or altered. Sampled frames
show the explicit Demo labels, the one-minute Thermal memory and
five-minute activity buckets; no real firewall events or IP addresses
are represented. The original MKV is kept outside the repository.

The maintainer supplied `film-2027-01-02_13.42.00.mkv` on 2027-01-02,
a 3072 × 1728 recording of Threat Wall / Minimal in synthetic Demo mode.
The full video was converted to `threat-wall-demo.gif` at 1152 × 648,
10 fps (96 frames, 9.6 seconds, 627,944 bytes), using Lanczos scaling,
a 128-colour adaptive palette and ordered dithering with a continuous
loop. Audio and source metadata were omitted. No UI, events or text
were added or altered. The recording is visibly labelled Demo; no real
firewall events or IP addresses are represented. The original MKV is
kept outside the repository.

## Feel thumbnails (019f-docs3)

The seven 480 × 270 WebP thumbnails are reduced-size versions of the
synthetic Demo captures. Each uses Lanczos scaling with aspect ratio preserved,
WebP quality 83 and no source metadata. For animations, the first frame was
extracted; no new observation or graphic was introduced.

| Thumbnail | Source capture |
| --- | --- |
| `command-center-thumb.webp` | `command-center-demo.webp` |
| `security-operations-thumb.webp` | `security-operations-demo.webp` |
| `sentinel-thumb.webp` | `sentinel-demo.webp` |
| `tactical-thumb.webp` | `tactical-demo.gif` |
| `threat-wall-thumb.webp` | `threat-wall-demo.gif` |
| `nexus-orbit-thumb.webp` | `nexus-orbit-demo.gif` |
| `threat-tree-thumb.webp` | `threat-tree-demo.gif` |

The three `*-demo-still.webp` images for Threat Wall, Nexus and Threat Tree
are first-frame extracts from their corresponding Demo GIFs, at the GIF’s
original dimensions, encoded as WebP quality 91 with no source metadata.
They provide full-size static alternatives to the animations.

## Command Center and Security Operations animations (019f-docs5)

The maintainer supplied two 3072 × 1728 recordings on 2027-01-02, both
visibly labelled synthetic Demo. The full videos were converted to
1152 × 648 GIFs, 10 fps (96 frames, 9.6 seconds), using Lanczos scaling,
a 128-colour adaptive palette, ordered dithering and a continuous loop.
Audio and source metadata were omitted. Sampled frames show no real
firewall records or IP addresses. Original MKVs remain outside the
repository; no UI, events or text were added or altered.

| GIF | Source recording | Bytes |
| --- | --- | ---: |
| `command-center-demo.gif` | `film-2027-01-02_14.32.20.mkv` | 2,137,194 |
| `security-operations-demo.gif` | `film-2027-01-02_14.31.00.mkv` | 2,423,972 |

Existing static captures and README thumbnails remain unchanged.
Tactical retains its existing still image.

The exact bundled files are listed in [SHA256SUMS](SHA256SUMS); verify
from this directory with `sha256sum -c SHA256SUMS`.

## Attribution

Documentation captures are project material; the underlying components
retain their original attribution and terms: Natural Earth map data
(public domain), Twemoji flags (CC BY 4.0), NASA Earth imagery, Solar
System Scope cloud artwork (CC BY 4.0) and the project-specific generated
Skin artwork. See [the full component notices](../LICENSES.md) and
[Skin provenance](../../web/skin-art/ARTWORK.md). The images are not evidence
of endorsement by IPFire or the imagery providers.

## Nexus / Orbit and Tactical recordings (019f-docs6)

The maintainer supplied two 3072 × 1728 recordings on 2027-01-02,
visibly labelled synthetic Demo. Both use the same 1152 × 648, 10 fps
format as the newer gallery animations, with Lanczos scaling, a 128-colour
adaptive palette, ordered dithering and a continuous loop. Audio and source
metadata were omitted. The Tactical recording begins 3.5 seconds into the
original to remove the desktop taskbar and temporary fullscreen exit
control; the rest of the capture is unchanged. The entire Nexus recording
uses the updated synthetic traffic distribution. Original MKVs remain
outside the repository; no UI, events or text were added or altered.

| GIF | Source recording | Frames | Duration | Bytes |
| --- | --- | ---: | ---: | ---: |
| `nexus-orbit-demo.gif` | `film-2027-01-02_14.46.40.mkv` | 96 | 9.6 s | 5,391,217 |
| `tactical-demo.gif` | `film-2027-01-02_15.29.54.mkv` (1.23.9) | 58 | 5.8 s | 1,424,944 |

At 019f-docs6, the Tactical still, Nexus still and both corresponding README
thumbnails were derived from the first retained GIF frames. The Tactical
assets were superseded in 019f-docs7; the earlier versions remain in Git
history.

## Tactical replacement recording (019f-docs7)

The maintainer supplied `film-2027-01-02_15.39.54.mkv` on 2027-01-02,
a 3072 × 1728 synthetic Demo recording of Tactical 1.23.9. The first
10.3 seconds of the 10.5-second source were retained; the final 0.2
seconds were omitted to exclude the desktop taskbar. No introduction
was removed. The replacement `tactical-demo.gif` is 1152 × 648, 10 fps
(103 frames, 10.3 seconds, 2,189,432 bytes), with Lanczos scaling, a
128-colour adaptive palette, ordered dithering and a continuous loop.
Audio and source metadata were omitted. The still and README thumbnail
are derived from its first frame. The recording is visibly labelled
Demo; no real firewall records, UI changes or new artwork are introduced.
The source MKV remains outside the repository.
