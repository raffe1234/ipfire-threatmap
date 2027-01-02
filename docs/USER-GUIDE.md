# IPFire ThreatMap — User guide

[Overview](../README.md) · [Feel Gallery](FEEL-GALLERY.md) · [Install and operate](INSTALL.md) · [FAQ](FAQ.md) · [Releases](https://github.com/raffe1234/ipfire-threatmap/releases)

This guide describes the current interface. The Settings help links open this
guide on GitHub in a new tab; the display itself works on your LAN without
GitHub access. Older versions can differ; use the documentation in their
version-specific Git tag.

- [Getting started](#getting-started)
- [General and Demo controls](#general)
- [Dashboard](#dashboard)
- [Situation Room: Feels, Skins and map options](#situation-room)
  - [Appearance](#appearance)
  - [Map & animation](#map--animation)
  - [Statistics & information](#statistics--information)
  - [Troubleshooting map animations](#troubleshooting-map-animations)
  - [Display rotation](#display-rotation)
  - [Skin gallery](#skin-gallery)
- [Display Profiles and TV links](#display-profiles)
- [Saved Rotations and TV links](#save-a-rotation-for-a-tv)
- [Understanding the statistics](#understanding-the-statistics)
- [Data & Storage](#data--storage)
- [System Status](#system-status)

## Getting started

Choose a source in **Settings → General**, then open **Dashboard** or
**Situation Room**. Dashboard is the scrollable analysis view; Situation
Room is the large-screen wallboard. You can have both open at once.

On a combined installation, select **Demo** in General and choose **Resume demo**
to start the synthetic generator. No real traffic is used. On an installation
started with `DEMO_MODE=true`, Demo starts running and Live is unavailable.
See [Try Demo](../README.md#try-demo) for a temporary local demonstration.

Settings require Admin access when a password is configured. Viewers need
no sign-in. Keep the application on a trusted LAN: anonymous viewers can
read event data and enabled history, not just the wallboard.

## General

Open **Settings → General**. These options apply to both displays.

| Setting | Default | What it does |
| --- | --- | --- |
| Data source | Live / all firewalls, or Demo when Live is unavailable | Select the aggregate Live feed, a numbered firewall or synthetic Demo. |
| Destination country | Luxembourg | Shared visual map destination and representative local clock for ordinary Live and Demo displays. Choose your country here or from the Dashboard map. Not a WAN or GeoIP configuration. |
| Color theme | Original | Original, Dark, Light or Follow System. All Situation Room Feels support the shared theme selection; Original and Dark preserve their current native dark palettes. Dashboard map retains its dark canvas. |
| Situation Room label | IPFire | A plain-text label of 1–10 characters, shared by every Feel and source in this browser. Leave blank for IPFire. |
| Pixel shift | Off | Move display content by up to 3 CSS pixels while idle, every 1, 5 or 10 minutes. |
| Automatic dimming | Off | Dim after 1, 5, 15, 30 or 60 minutes without input. |
| Dimming strength | 30% | Opacity of the black overlay, from 10% to 100% in 10% steps. Has no effect unless dimming is enabled. |

Preferences save automatically in this browser for this server address.
Ordinary open tabs synchronize destination changes; reload other displays
for other changes. On upgrade, the first valid old destination is migrated
in this order: Live Dashboard, Live Situation Room, Demo Dashboard, Demo
Situation Room. A browser-local Feel rotation picks up shared changes at
its next step. Saved profiles and named rotations keep their saved
destination; older profiles may have different destinations for each view.
**Reset general preferences**
restores the defaults (including Luxembourg) and selects the first available source. It does not
change server configuration, profiles or history.

### Choosing data sources

- **All firewalls** combines all accepted Live observations, including
  unassigned observations in multi-firewall installations when any-sender
  reception is enabled.
- A numbered firewall shows only observations attributed to that configured
  slot. Administrators define its name and sender IP at container creation,
  not in Settings. Up to ten slots can be configured.
- **Demo** is completely separate from Live. The same Dashboard and
  Situation Room interface is populated with synthetic data.
- The current choice is shared by unqualified Dashboard and Situation Room
  links in the browser. Explicit `source=` links override that choice for
  the opened document without changing it.
- Ordinary browser display preferences are shared among Live firewalls but
  separate from Demo. Destination, General appearance and screen protection are common
  to both. See [Display Profiles](#display-profiles) for reusable appearances.

In a single-firewall installation, use the available Live source. A slot not
configured by the administrator is unavailable; an explicit link does not
quietly fall back to another firewall. Older unattributed Live history is
visible only under All firewalls. Do not reuse a numbered slot for another
firewall if you need to preserve the meaning of its existing history.

### Shared Demo generator

This section appears in General when Demo is selected. If Admin access is
protected, you must sign in to change it.

| Control | Effect |
| --- | --- |
| Resume demo / Pause demo | Start or stop the shared synthetic activity. |
| Speed | Slow (about one generation cycle per 3 seconds), Normal (about one per second, default), Fast (about five per second) or Burst (up to five generation cycles every 200 ms). Individual cycles can produce different records. |
| Reset demo session | Clear recent synthetic events and session counters, and select new fictional country weights. Saved history stays intact. |

Changes affect everyone viewing Demo on this server. Each session uses
fictional weighted country selection from a set of 100 countries. A busy
country in Demo is not a real-world threat ranking. Set the destination
country in General (shared with Live).

### Screen protection

For a TV or OLED display, you might try pixel shift every 5 minutes, dimming
after 15 minutes, and 30% dimming strength. At 100%, the view is intentionally
black until pointer movement, touch or a key press wakes it; the wake gesture
is consumed so it does not activate a hidden control. Data collection and
display updates continue. These are browser-level effects, not hardware
brightness or sleep controls. Pixel shift and dimming follow their selected
settings independently of system reduced motion.

Neither option guarantees protection against image retention or burn-in.
Use the display's own protection and sleep settings too. ThreatMap does not
request a screen wake lock. Reload already opened Dashboard or Situation
Room pages after changing these settings, including dimming strength.

## Dashboard

Open **Settings → Dashboard**. Select the data source in General before
editing. All Live firewalls share Live display preferences; Demo has its own.

| Setting | Default | What it does |
| --- | --- | --- |
| Map animations | On, or Off with reduced motion when no preference is saved | Draw animated paths and effects for eligible events. Explicit On or Off takes precedence over system reduced motion. Turn off on a slower browser or for less movement. |
| Recent event rows | 10 | Choose 1, 3, 5, 10, 25, 50 or 100 rows for the recent firewall event display. |
| Default history period | Last 24 hours | Initial period for stored history and period statistics: 1h, 24h, 7d or 30d. Requires enabled history for persisted results. |
| Activity period | Last hour | Show observed activity over 1h, 24h or 7d. |
| Activity rate display | Automatic | Let the application select a useful unit, or use per second, minute, hour or day. |
| Period statistics refresh | 5 minutes | Refresh stored-period statistics every 15s, 30s, 1m, 5m, 15m, 45m, 2h, 6h, 12h or 24h. Does not change the receiver's collection rate. |

Open the Dashboard to see Security Overview, the map, recent firewall
events, protocol and destination-port distributions, and IPS, IP Address
Blocklists and DNS Firewall sections. Scroll to the optional stored
history and period statistics. Expand the protection sections you need;
their open state is also saved for this browser/source.

Use the recent event filters for focused inspection. They filter the table,
not the incoming feed, map or overall statistics. Recent lists contain at
most 100 retained records, not all records for a specified time period.
Use history for longer windows. If history is disabled, use the live
recent lists and in-memory activity; historical queries cannot reconstruct
events received while storage was disabled.

The **Animate** checkbox beside the Dashboard map changes the Dashboard
Map animations preference for that Live/Demo scope. It does not change
Situation Room animations. If enabled animations are not visible, see
[Troubleshooting map animations](#troubleshooting-map-animations).

**Reset Dashboard preferences** restores this source's display defaults
without deleting data. Reload the open Dashboard after changes.

## Situation Room

Open **Settings → Situation Room**. It is designed primarily for a large
16:9 screen or TV. Changes apply after reloading the display. Data source
selection and ordinary browser preferences work as for Dashboard. The
Situation Room has its own animation and activity settings, independent
of the Dashboard. Use **Settings → General → Destination country** to
choose the representative location for both ordinary views. The default
is Luxembourg; the destination is a visual setting, not a firewall address.

### Appearance

| Setting | Default | What it does |
| --- | --- | --- |
| Feel | Command Center | Choose a static wallboard layout or automatic display rotation. |
| Skin | None | Optional decorative theme, independent of Feel. |
| Skin style | Subtle | Subtle decorates the header and outer edges; Medium adds peripheral artwork and selected panels; Extreme uses a full themed scene visible through translucent panels. |
| Skin intensity | 60% | Relative strength of the chosen style: 20%, 40%, 60%, 80% or 100%. |
| Skin motion | Slow drift, or Static with reduced motion when no preference is saved | Choose Slow drift or Static. Independent of map animations; a saved selection takes precedence over system reduced motion. |
| Snowfall | On | Available for Winter and Christmas. On shows snow (animated with Slow drift, still with Static); Off removes decorative snow and disables motion for those Skins. |

With Skin set to None, decorative options are unavailable. Snowfall is
specific to Winter and Christmas. For a clearly visible change, try
Winter or Christmas with **Extreme** style and **100%** intensity.
Reload the wallboard. Skin decoration and map activity are independent.

### Map & animation

These settings control the Situation Room map for the selected Live or
Demo scope. Select your source in General before changing them.

| Setting | Default | Options and effect |
| --- | --- | --- |
| Map animations | On, or Off with reduced motion when no preference is saved | **On:** show moving event paths and transient effects for eligible new events. **Off:** stop those effects while the live map, counters and event lists continue to update. An explicit On or Off takes precedence over system reduced motion. |
| Thermal memory duration | 5 minutes | Off, 1 minute, 5 minutes, 15 minutes, 30 minutes or 1 hour. Recent mapped inbound firewall, IPS and blocklist activity leaves a fading country heat colour. Longer durations retain activity visually for longer. Off disables this heat layer. The colour reflects relative recent observations, not severity, risk or geographic attribution of DNS traffic. |
| Origin marker fade duration | 15 seconds | 15 seconds, 30 seconds, 1 minute, 5 minutes, 15 minutes, 30 minutes or 1 hour. Controls how long newly observed inbound origin markers persist and fade on the map. This does not change the duration of moving event paths or the retention of logs. |
| Day & Night Earth | Subtle shading | Off disables day/night lighting; Terminator only draws the day/night boundary; Subtle shading also shades the night side. Illustrative astronomical lighting is separate from traffic heat and does not show real weather or live satellite imagery. |

With animations enabled, a moving symbol and coloured path can represent
a newly received firewall drop, blocklist drop or IPS alert with a known
peer country. Inbound paths travel toward the selected destination;
eligible outbound protection events are shown in the opposite direction.
DNS rule hits use a symbolic local effect, not a path to another country.
A shield represents a logged blocking action, not proof of an attack
or successful protection. Colours and symbols refer to the event family
(see the map legend), not a threat rating. Paths are illustrative country
estimates, not actual network routes. Depending on the Feel, selected
events also produce transient panel highlights or radar echoes.

Thermal memory and origin markers are display effects, not historical
storage or activity aggregation settings. They can still show recent
observations with event-path animation switched off. Try a 15-minute
thermal memory and a 60-second marker fade on a quiet network. Shorter
durations are useful on busy networks where old markers could obscure
new activity.

Zoom in/out, use Reset map to return to the original view, or open map
fullscreen for an undecorated map. The map can be panned with mouse,
touch or keyboard. Fullscreen depends on the browser's support.

### Statistics & information

| Setting | Default | Options and effect |
| --- | --- | --- |
| Activity period | Last hour | Last hour, Last 24 hours or Last 7 days. Changes the observation window used for activity totals, rates and applicable charts. It does not change collection or retention. Recent lists remain bounded samples; Tactical's Watch Ring always represents twelve completed five-minute UTC buckets. |
| Activity rate display | Automatic | Automatic selects a suitable rate unit; Per second, Per minute, Per hour or Per day fixes the unit. Rates are calculated over observed time, not simply divided by the entire selected period when coverage is incomplete. Changing the unit does not change the collected event count. |
| Intelligence briefing interval | 10 seconds | Off, 10 seconds, 20 seconds, 30 seconds or 1 minute. Sets how often available factual summaries rotate. Off disables the briefing; this does not disable IPS, blocklists, DNS or firewall collection. Placement and presentation depend on the Feel. |

**Reset Situation Room preferences** restores the ordinary display defaults
and removes the browser-local rotation selections for the selected Live or
Demo scope. It does not reset General settings (including the destination
country), Dashboard preferences, stored profiles or saved rotations,
statistics or history. Reload the open Situation Room afterward.

See [Understanding the statistics](#understanding-the-statistics) for
coverage, rate and chart meanings.

### Troubleshooting map animations

If the Situation Room header says **Map animation: Off**, even though
Map animations is set to On, check these items:

1. Open **Settings → General** and select the source you are viewing
   (Live or Demo). In **Settings → Situation Room → Map & animation**,
   set **Map animations** to On. Dashboard has a separate setting.
2. Reload the open Situation Room or use Open Situation Room in Settings.
   Test the ordinary display, without a `settings=` profile or
   `rotation=` saved rotation in its URL. For example,
   `/?view=situationroom&source=0` opens the ordinary All firewalls
   view; use a fixed Feel for this test. Saved profiles and profile
   rotations use their own saved animation preferences.
3. On version 1.18.1 or later, a saved On or Off controls map
   animation independently of the operating system. If no preference
   has been saved, the browser's reduced-motion setting supplies the
   initial default when opening the display. You do not need to
   change Windows or browser accessibility settings. Version 1.18.0
   and earlier also enforced reduced motion after an explicit On;
   upgrade if affected.
4. Keep the display visible. The enabled header reports Quiet, Normal
   or High Activity with selected events (limited during high activity).
   This indicates animation is allowed, not that there is an event
   moving right now. Wait for fresh eligible events. Historical log
   entries and the initial snapshot are not replayed as animations,
   entries without mapped peers may not produce paths, and activity
   limits prevent every event from being animated during bursts.

To see an example without waiting for real firewall traffic, switch to
Demo in General, resume the generator if paused, enable Map animations
for the Demo Situation Room and reload it. Wait for newly generated
observations. Demo controls are shared across viewers: pause it afterward
only if appropriate, and select Live again when finished. Do not change
firewall configuration just to test visual effects.

If animations remain Off, report the exact header text, source, Feel,
whether a profile or rotation is active, the application version and the Map animations setting.
From version 1.18.2, ThreatMap also honors the chosen Skin style, Skin
motion, Snowfall, screen protection and rotation transition settings.
The system's reduced-motion preference provides initial defaults for
unset Map animations and Skin motion only; it does not override a saved
choice. Choose Off / Static / Direct switch for less motion. Color theme
follows the operating system only when Follow System is selected. Browser-level
accessibility rendering (such as forced colours) can still change
displayed colours, and native browser capability limits still apply.

### Feels and Skins

Use Settings → General → Color theme for every Feel. Original preserves
the native design; Dark uses the same native dark palette for the current
seven Feels, Light adapts surfaces and semantic event colors to a lighter
background, and Follow System follows the OS. Reload separately opened
views after saving the preference; a running Follow System view reacts to
OS changes. Native country flags and the deliberate black rotation curtain
are not inverted. Light uses coordinated pale skin materials and a light scene veil for
Medium and Extreme, with denser backing behind small data text. Saved display profiles retain their theme.

**Feels**

Explore all seven layouts in the [Feel Gallery](FEEL-GALLERY.md), with screenshots and animated Demo recordings.

- **Command Center:** classic overview with the map and compact operational panels.
- **Security Operations:** flat world map, dense monitoring panels, trend
  chart and activity spectrum.
- **Sentinel / Futuristic:** satellite-style globe and instrument-inspired
  panels. Earth imagery is historical and illustrative, not live satellite video.
- **Threat Operations / Tactical:** dark olive maritime console with a Threat Operations / Tactical heading,
  receiver coverage needle, fading map echoes and Watch Ring. On wide
  displays the typography and ring size adapt to the viewport height; taller wide
  displays devote more space to the Watch Ring and recent event details.
  Narrower or shorter displays retain normal document scrolling. Each of four concentric
  rings holds twelve completed five-minute UTC buckets, newest at twelve
  o’clock and older clockwise. Colour intensity is relative to each family's
  observed counts, not a threat rating; dark segments represent observed zero,
  dashed gaps missing observation and dotted segments partial coverage.
  The sweep makes one clockwise revolution every five seconds and the
  counter counts remaining sweeps from 60 to 0 per five-minute interval.
  The ring advances by 30° only when the next completed interval is
  received. The Watch Ring covers the last twelve completed aligned
  five-minute intervals independently of the selected KPI period.
  The resolved Map animations setting also controls the sweep.
  The higher-contrast ring colours use a nonlinear scale within each family,
  not a severity scale. The coverage gauge has fixed amber scale bands at
  0–20%, 20–80% and 80–100%; the needle and percentage indicate observed time.
  Green receiver indicators identify a verified current transport snapshot
  and active listener (or running Demo generator), not protection quality.
  Intelligence Briefing appears as quiet rotating text below recent events,
  with its scope retained and no map animation. Observation telemetry sits
  between Top countries and Top ports beneath the map, showing the existing
  statistics for the selected source. The map shows country estimates, not
  actual network routes. Short radar-green echoes on the five decorative destination rings fade
  over 700 ms where the animated head crosses a ring, including the two
  inner rings crossed by the symbolic local DNS half-loop. They are not distance measurements or
  additional detections; the DNS effect retains its local barrier and
  does not indicate a geographic endpoint.
- **Threat Wall / Minimal:** a black dotted world map with moving light trails.
  Each trail fades from its moving rear towards its head; incoming light
  fades before the estimated destination. The five large counters show
  the current source session and update without pulses or counting animations.
  Session totals reset when that session is reset or the container restarts.
  The smaller rates and four smooth chart lines use the selected activity
  period. Firewall, blocklist, IPS and DNS activity share a count scale;
  incomplete or missing buckets remain blank and observed zeros remain at
  the baseline. Top countries shows up to five groups from recent retained
  firewall records, with country names, counts and relative bars underneath
  each name. No flags or Top ports panel are displayed. Dot colours reflect
  recent country activity, not severity; DNS effects are symbolic local hits.
  Map controls and explanations are available on hover, keyboard focus or
  touch. The destination clock is the only clock, and Demo stays explicitly
  marked.

<details>
<summary>Threat Operations / Tactical — animated synthetic Demo recording (1.23.9)</summary>

[![Animated Threat Operations Tactical with its coverage gauge, radar-style map, Watch Ring and recent events.](screenshots/tactical-demo.gif)](screenshots/tactical-demo.gif)

[View the still image](screenshots/tactical-demo.webp).

Unskinned wallboard, synthetic Demo activity. [See all Feels](FEEL-GALLERY.md) or [Skins](#skin-gallery).

</details>

<details>
<summary>Threat Wall / Minimal — animated synthetic Demo recording</summary>

[![Animated Threat Wall Minimal with simulated counters, dotted atlas with fading trails, country ranking and four smooth activity curves.](screenshots/threat-wall-demo.gif)](screenshots/threat-wall-demo.gif)

Unskinned wallboard, synthetic Demo activity. The animation is a recording,
not a live feed or a geographic threat ranking.

</details>

<details>
<summary>Threat Wall / Minimal — real Live capture (1.19.1)</summary>

[![Threat Wall Minimal showing live counters, dotted atlas with fading trails, country ranking and four smooth activity curves.](screenshots/threat-wall-live.webp)](screenshots/threat-wall-live.webp)

Unskinned wallboard, Live (all firewalls). The large values are session totals;
the rates and chart in this example cover the last hour. Country associations
are estimates, not actual network routes or a threat ranking.

</details>

**Skins**

| Skin | Character |
| --- | --- |
| None | Original Feel with no decorative Skin. |
| Aurora | Northern lights, green and violet glow. |
| Winter | Frost, dark glass, ice crystals and optional snow. |
| Christmas | Evergreen branches, warm gold ornaments and optional snow. |

**Skin styles**

- **Subtle:** decorative header and outer edges.
- **Medium:** peripheral artwork and selected glass-like panels; dense
  readouts remain opaque and the artwork fades toward the centre.
- **Extreme:** continuous themed scene visible through translucent panels.

Try Security Operations with Winter, Subtle, 60% for a restrained display;
or Sentinel with Christmas, Extreme, 100% for a festive TV. If parts of
the interface become difficult to read, reduce intensity or choose
Subtle. Protection-family colours remain data-driven. Skins are local
artwork, not network events or live weather. The selected style is not
replaced and decoration is not switched off by ThreatMap in forced-colour
mode; the browser may still adjust colours or backgrounds. Motion follows
the saved choice and pauses while hidden or in map-only fullscreen.
Decorations are omitted in print.

#### Threat Tree / Living Canopy

Forest Observatory uses a dedicated forest/sage palette. The left column combines Intelligence Briefing, Protection Activity Mix and four session counters over smooth activity history curves. Rates and curves use the selected activity period; each curve has its own labelled count scale. Last-hour curves group completed UTC minutes into five-minute buckets. For all periods, partial observed counts are shown as open markers, and only fully observed buckets are connected. Gaps remain missing, not zero. The right column combines receiver status, received messages and as many recent observations as fit (up to twelve, in time order). Small screens use normal page scrolling. The wallboard fits its side panels without internal scrollbars on wide displays; Thermal memory controls the tree independently of the activity-chart period.

Select Threat Tree / Living Canopy under Situation Room → Appearance → Feel. The firewall is the bottom root of a geographic grouping of newly observed mapped firewall, blocklist and IPS records (retained records when Thermal memory is Off). Geography is an illustrative display taxonomy, not actual network routes. Up to 12 countries are selected by activity, with up to three observed TCP/UDP destination ports per family; omitted countries remain counted in the heading. The counts in the thermal view sum observations since each active tip first appeared, including active tips not currently shown, and are not a rolling total. FW, BL and IPS identify the three protection families. DNS is a separate local branch; no invented country or port. Counts may overlap and are not unique attacks.

A common tapered trunk opens into asymmetric limbs, with activity-scaled country flags and round family and port tips. The canvas reserves space for dense port groups. A subtle 48-second sway is decorative and respects the resolved Map animations preference. Opening or reconnecting (including after a tab change or Settings navigation) restores still-living observations from the retained event rings at their original age using the server snapshot clock; new delivered observations then grow or refresh branches. Restoration is limited to the retained records, so after a gap or high throughput some previously displayed tips or counts may differ. No activity is written to browser storage. A paused Demo snapshot uses the server pause reference. Each country/family/destination-port tip has its own age, measured from the last newly observed matching record against Thermal memory duration. A tip loses its colour, turns brown, thins and disappears at the end of the selected duration; new matching records refresh it. The parent takes the age of its most recent visible child (or portless family activity), so the last tip and its parent wither together. Occupied port slots stay until expiry, with new tips filling vacancies; the display memory is bounded to 1,024 tip keys. Restoring a retained snapshot does not renew expired tips or replay event lights. Thermal memory Off shows retained records without withering. This does not indicate a threat ending. Selected fresh events produce short family-coloured light flows along their symbolic hierarchy, inward or outward according to the observed direction; local DNS and inward signals give the root a brief pulse. Animations stop when disabled, hidden, stale or Demo is paused. Original, Dark, Light, Follow System and Skins use the shared palette and wallboard controls. The diagram does not assert delivery, risk or exact location.

<details>
<summary>Threat Tree / Living Canopy — animated synthetic Demo recording (1.23.7)</summary>

[![Animated Forest Observatory with living geographic branches, fading port tips, protection activity mix, four smooth five-minute curves and a chronological Demo feed.](screenshots/threat-tree-demo.gif)](screenshots/threat-tree-demo.gif)

Unskinned forest-green wallboard with one-minute Thermal memory and a last-hour activity period. The 9.6-second recording shows synthetic observations; the branches are illustrative relationships, not actual network routes or a threat ranking.

</details>

#### Nexus / Orbit

Select Nexus / Orbit under Situation Room → Appearance → Feel. Country groups combine retained mapped firewall, IPS and blocklist records; counts may overlap and are not unique attacks. Up to 32 countries and ten observed TCP/UDP destination ports per country can be shown, subject to available space. The adaptive orbit prioritizes country flags and names, then allocates satellites in port-frequency order across countries. Port bubble sizes reflect relative frequency within each country; larger country flags reflect greater retained activity. With Map animations enabled, the clusters make a slow six-minute elliptical orbit with varied country radii and upright labels. A compact counter column leaves more room for the orbit; the ellipse adapts to wider display areas without stretching flags or text. Country positions are checked for a full turn; port slots adapt to available space along the way and dense displays may use smaller nodes. Omitted country record counts are shown in the orbit heading. A faint decorative heartbeat moves in both directions along idle links; selected real event signals temporarily replace it with a brighter source-coloured impulse that fades at both ends. Motion stops when disabled, hidden, stale or Demo is paused. DNS is local. Recent lists show up to five records (or completed DNS minutes when details are disabled). Session totals and selected-period rates/chart have different scopes. Set General → Color theme to Original, Light, Dark or Follow System. All seven Feels support these choices.

<details>
<summary>Nexus / Orbit — real Live capture (1.20.8)</summary>

[![Nexus Orbit displaying country flags and port satellites around the firewall, session counters, activity chart and recent records.](screenshots/nexus-orbit-live.webp)](screenshots/nexus-orbit-live.webp)

Unskinned wallboard, Live (all firewalls), 23 of 23 retained country groups. This Original dark capture predates the shared colour palettes. Country associations are estimates, not actual network routes or a threat ranking.

</details>

<details>
<summary>Nexus / Orbit — animated synthetic Demo recording</summary>

[![Animated Nexus Orbit with simulated Demo activity, synthetic country nodes and port satellites.](screenshots/nexus-orbit-demo.gif)](screenshots/nexus-orbit-demo.gif)

Maintainer-supplied recording with the updated synthetic traffic mix. Synthetic observations only; its country distribution is not a threat ranking.

</details>

### Display rotation

In **Settings → Situation Room → Appearance → Feel**, choose one of the
following instead of a fixed Feel:

- **Display Feel rotation:** select at least two Feels. The same ordinary
  settings (Skin, destination, map animation, period and other preferences)
  apply to every step.
- **Display Profiles rotation:** select at least two existing
  [Display Profiles](#display-profiles). Each uses its own saved General and
  Situation Room preferences. The overridden Situation Room fields are
  disabled while this mode is selected, but their saved values are retained.
  If there are not enough profiles, create them in Display Profiles and
  return to the rotation settings. Refresh list if names have changed.

Check each entry to include it; use the up and down buttons to set its
position and choose a duration of 1, 2, 5, 10, 15, 20, 30 or 60 minutes
(default 5). The sequence repeats after the last entry. Choose **Playback order → Shuffle** to show every
selected entry once per round in a fresh random order, without repeating the
last entry at a round boundary when the available selection is unchanged.
The manual order is retained and its arrows are disabled during shuffle.
Live and Demo
have separate playlists; Live shares its playlist across all firewall
slots. Rotation is off by default. Choose a fixed Feel to stop it;
the previous playlists remain available until reset.

Open or reload the ordinary Situation Room to start from the first entry (or a new shuffled round).
An explicit `settings=profile-name` link always displays that static profile,
even when rotation is enabled in the browser. Saving a profile captures the
underlying ordinary settings and static Feel, not the playlist itself.
Dashboard is unaffected. Rotation never changes the selected source or
starts the Demo generator.

Choose **Transition** independently of **Playback order**, for both Feel and Display Profiles rotation (selected order or shuffle):

- **Direct switch (default):** reload without a visual effect.
- **Fade through black:** fade out over 650 ms, then reveal the new view.
- **Crossfade:** use the browser's same-origin cross-document View Transition
  API to dissolve the old snapshot into the new view over 800 ms. Browsers
  without the required API use Fade through black; a browser may also skip
  a native transition (for example during a slow navigation).
- **Dramatic – Situation Room Rotating:** quickly fade out, briefly show the
  title, then fade in the new view.

The selected transition takes precedence over system reduced motion.
The effects apply only to automatic
changes, not ordinary links. No second live map or data stream is created.

Each automatic change reloads the wallboard using its existing source and
the next appearance. In-view adjustments are temporary, and map zoom and
transient animations restart. A hidden tab, element fullscreen (including
map-only fullscreen) or an idle-dimmed display pauses the remaining time;
after becoming visible, leaving fullscreen or waking the display, the
remaining time resumes without catching up on skipped steps. Browser
window fullscreen (for example F11 or kiosk mode) is not element fullscreen.
Screen protection idle time and pixel-shift phase are carried through automatic
changes where applicable. If that protected state cannot be saved in the tab's
session storage, rotation stops rather than repeatedly resetting protection.
Protection settings may themselves differ between named profiles.

If a selected profile has been deleted, the next change skips it. If fewer
than two selected entries remain available, or profile storage is unavailable,
the ordinary saved Feel is shown with a status message in the footer.
Fix the playlist and reload to try again. No history or profile data is
modified by rotation.

### Save a rotation for a TV

An ordinary rotation uses browser-local preferences. To use the same
playlist on a TV or kiosk without configuring that browser:

1. Choose Live or Demo in **Settings → General**. Configure the rotation in
   **Situation Room → Appearance → Feel**, with at least two selected
   entries, individual durations, playback order and transition.
2. Select **Save rotation and create TV link**, or open **Settings → Saved
   Rotations**. Enter a name such as `tv` and choose **Save current rotation**.
3. Select the saved rotation and the desired data source, then copy its URL.
   For example, `/?view=situationroom&source=0&rotation=tv` displays all
   firewalls, while `/?view=situationroom&source=demo&rotation=tv` displays
   simulated data with the same playlist.
4. Open the link on the TV. No Admin session or existing browser
   preferences are needed. Playback keeps the selected source and the
   rotation name in the address, even when the appearance changes.

The server stores up to 32 named rotations in the existing data volume.
Feel rotations save their shared ordinary settings. Profile rotations
reference named Display Profiles, so changes to a referenced profile
appear when it is displayed again. If a profile is unavailable, the
normal missing-profile behavior applies; the fallback is the saved Feel
of the rotation. No credentials, source choice or generator state is saved.

To change a playlist, configure it again in Situation Room and update the
existing rotation name in Saved Rotations. The URL stays the same. Reload
the TV to apply the new configuration immediately. Deleting a rotation
invalidates its link but does not delete referenced profiles or history.
A missing or invalid saved rotation shows an explicit error. Do not
combine `rotation=` and `settings=`: static profile links remain static.

### Skin gallery

Every Skin works with every Feel. The images below are real application
captures of **synthetic Demo activity**; they do not represent real traffic,
country threat rankings or live sky and weather conditions. All examples
in the following three groups use the Extreme style and showcase the three
original Feels. Tactical, Threat Wall / Minimal, Nexus / Orbit and Threat Tree /
Living Canopy are shown separately above without Skins; all four are also available in the
[Feel Gallery](FEEL-GALLERY.md).
Click a Skin image to open its full-size 1920 × 1080 capture.

<details>
<summary>Aurora — three original Feels</summary>

**Command Center**

[![Command Center with the Aurora Skin, Extreme style, showing simulated events.](screenshots/aurora-command-center-extreme-demo.webp)](screenshots/aurora-command-center-extreme-demo.webp)

**Security Operations**

[![Security Operations with the Aurora Skin, Extreme style, showing simulated events.](screenshots/aurora-security-operations-extreme-demo.webp)](screenshots/aurora-security-operations-extreme-demo.webp)

**Sentinel**

[![Sentinel with the Aurora Skin, Extreme style, showing simulated events.](screenshots/aurora-sentinel-extreme-demo.webp)](screenshots/aurora-sentinel-extreme-demo.webp)

</details>

<details>
<summary>Winter — three original Feels</summary>

**Command Center**

[![Command Center with the Winter Skin, Extreme style, showing simulated events.](screenshots/winter-command-center-extreme-demo.webp)](screenshots/winter-command-center-extreme-demo.webp)

**Security Operations**

[![Security Operations with the Winter Skin, Extreme style, showing simulated events.](screenshots/winter-security-operations-extreme-demo.webp)](screenshots/winter-security-operations-extreme-demo.webp)

**Sentinel**

[![Sentinel with the Winter Skin, Extreme style, showing simulated events.](screenshots/winter-sentinel-extreme-demo.webp)](screenshots/winter-sentinel-extreme-demo.webp)

</details>

<details>
<summary>Christmas — three original Feels</summary>

**Command Center**

[![Command Center with the Christmas Skin, Extreme style, showing simulated events.](screenshots/christmas-command-center-extreme-demo.webp)](screenshots/christmas-command-center-extreme-demo.webp)

**Security Operations**

[![Security Operations with the Christmas Skin, Extreme style, showing simulated events.](screenshots/christmas-security-operations-extreme-demo.webp)](screenshots/christmas-security-operations-extreme-demo.webp)

**Sentinel**

[![Sentinel with the Christmas Skin, Extreme style, showing simulated events.](screenshots/christmas-sentinel-extreme-demo.webp)](screenshots/christmas-sentinel-extreme-demo.webp)

</details>

#### Compare Skin styles

The same Feel and Skin can be understated or immersive. These separate
Demo captures all use Security Operations and Christmas. The displayed
events differ because the synthetic generator was running; the style,
not the incoming activity, determines the decoration.

<details>
<summary>Compare Subtle, Medium and Extreme</summary>

**Subtle** — Header and outer edges only.

[![Christmas Subtle on Security Operations with simulated activity.](screenshots/christmas-security-operations-subtle-demo.webp)](screenshots/christmas-security-operations-subtle-demo.webp)

**Medium** — Selected panels and peripheral artwork.

[![Christmas Medium on Security Operations with simulated activity.](screenshots/christmas-security-operations-medium-demo.webp)](screenshots/christmas-security-operations-medium-demo.webp)

**Extreme** — A themed backdrop visible through translucent panels.

[![Christmas Extreme on Security Operations with simulated activity.](screenshots/christmas-security-operations-extreme-demo.webp)](screenshots/christmas-security-operations-extreme-demo.webp)

</details>

For a permanent display choose the level and intensity that keep the
data readable. [Artwork and capture credits](screenshots/README.md).

## Display Profiles

Profiles make it easy to configure a display from your computer and use the
same appearance on a TV, a kiosk browser or another device. They are stored
on the server in its writable data volume, not in the TV's browser.

<details>
<summary>See Display Profiles and the data source selector</summary>

[![Settings Display Profiles with contextual help, a saved Christmas profile, and the open selector listing all firewalls, individual slots, and Demo.](screenshots/display-profiles-demo.webp)](screenshots/display-profiles-demo.webp)

This capture shows Demo selected in General and the independent source
selector for a display link. Click the question mark next to the section
heading to open this part of the guide.

</details>

### Create a profile for a TV

1. In **Settings → General**, select the source whose current preferences
   you want to capture (Live or Demo).
2. Configure **General**, **Dashboard** and **Situation Room** as desired.
   For example, choose Finland in General, and Sentinel, Christmas, Medium
   and a 15-minute thermal memory in Situation Room.
3. Open **Display Profiles**. Confirm that the displayed source
   (Using Live settings / Using Demo settings) is the intended one.
4. Give the profile a name, for example `christmas-tv`, and choose
   **Save current settings**. Use 1–40 lowercase ASCII letters, digits
   and single internal hyphens; up to 32 profile names are supported.
5. Under **Display link**, select the profile, view and data source and
   copy or open the link. Bookmark it on your TV.

Using the example server `http://192.168.1.10:8098`:

| Display | Path |
| --- | --- |
| Situation Room, all firewalls | `/?view=situationroom&source=0&settings=christmas-tv` |
| Situation Room, firewall 2 | `/?view=situationroom&source=2&settings=christmas-tv` |
| Situation Room, Demo | `/?view=situationroom&source=demo&settings=christmas-tv` |
| Dashboard, all firewalls | `/?view=dashboard&source=0&settings=christmas-tv` |

The same profile has the same appearance for any chosen data source.
Dashboard and Situation Room have their own settings within the profile.
Profiles do not choose a source, a view or a rotation; the URL chooses the source and view. They do
not start Demo, change server configuration, save credentials or contain
history. Anyone who can reach the server can open a valid profile link,
without an Admin session. The receiving browser's ordinary preferences
remain unchanged. In-view adjustments are temporary.

### Update or delete a profile

Change the ordinary preferences in the originating browser, keeping the
intended source selected in General. Enter the existing name and choose
**Update profile**, or select it from Saved profiles and use **Replace
with current settings**. Confirm the change and check the save feedback.
There is no need to change existing URLs. Reload the linked displays
afterwards. **Refresh list** reloads names if another administrator has
made a change.

**Delete profile** removes the saved appearance; its old links then fail
explicitly. It does not remove any live or synthetic data. Missing,
invalid or unavailable profile links show an error instead of loading
an unintended appearance.

### Direct links without profiles

Omit `&settings=christmas-tv` to use that browser's ordinary preferences.
Use `source=0` for aggregate Live, `source=1` through `source=10` for
configured firewall slots, or `source=demo`. Omit `source` to use the
browser's selected source. Legacy Live and Demo bookmarks remain supported.
See the [link reference](../README.md#direct-links).

## Understanding the statistics

Traffic is observed from IPFire logs, not measured by an independent
network sensor. The same traffic can produce records in several protection
families. The following counts are not counts of unique attacks:

| Family | What is counted |
| --- | --- |
| Received syslog | Accepted syslog datagrams, including unmatched messages. By default any reachable sender is accepted; separate firewall views include only traffic assigned to that slot. |
| Firewall | Logged matched inbound firewall drops. |
| IP Address Blocklists | Logged matched blocklist drops, with direction when known. |
| IPS / Suricata | Supported Reporter alerts; an alert is not necessarily a blocking action. |
| DNS Firewall | Logged matched DNS rule hits, shown as completed-minute aggregates for activity. |

**Session counters** describe the current receiver session and reset when it
restarts. The Demo reset also resets its synthetic session. **Activity period**
uses completed UTC minutes and observed counts over the selected 1h, 24h or
7d window. Rates are averages over observed minutes, not an instantaneous
measurement, forecast or estimate for unobserved time.

**Observation coverage** describes which minutes were observed by the
receiver, not whether IPFire was reachable for every packet. An observed
zero is different from missing data. For example, 30 events in 30 observed
minutes of a one-hour window is 1 per observed minute, with 50% coverage,
not proof of 60 events in the whole hour. Without history, coverage is
limited to the running application; with history, saved minute totals can
span restarts. A numbered firewall has no individual coverage for minutes
that predate per-firewall recording.

**Protection activity mix** compares the session family totals.
The **Protection trend** and **Activity spectrum** chart observed time
buckets; partial and missing observations are identified separately.
**Top countries** and **Top ports** use the recent retained firewall
sample. A value of 25% in a list of 100 records represents 25 of those
records, not 25% of all threats. Period statistics use the selected window
of stored records, with analysis limits indicated in the UI.

The **Observation clock** is time since the last new protection record
reached this display, not time since the last attack. The **Intelligence
briefing** summarizes available observations. It is not a risk verdict.

Map arcs illustrate events between estimated geographic associations and
the configured destination. They are not actual network routes. Heat,
markers and other effects show recent mapped activity, not risk. DNS
symbols represent local rule activity rather than remote attack paths.
No per-IP external lookup is used. Missing location information or a
missing destination can prevent a path from appearing.

See [supported protection sources and limitations](../README.md#scope-and-safety)
and [local history](HISTORY.md) for precise storage, coverage and
privacy rules.

## Data & Storage

Open **Settings → Data & Storage** to inspect the independent Live and
Demo SQLite stores. History must be explicitly enabled through container
configuration; Settings cannot change it.

| Label | Meaning |
| --- | --- |
| History | Enabled, disabled or source unavailable. |
| Retention | Configured age limit in days. |
| Maximum rows | Configured record limit; see the family-specific storage rules. |
| Approximate size | Database and sidecar sizes, not a host disk-usage forecast. |
| Pending writes | Items waiting to be written. |
| Dropped since startup | Items dropped from the write path since start. |
| Write error | A reported write problem that warrants checking logs and storage. |

All numbered Live firewalls share one Live database and retention limits;
Demo has separate storage. Preserve the data volume for GeoIP, display
profiles and saved rotations, and both history volumes if you want to
keep their contents.
For changing retention, backup/restore, upgrades and recovery see
[History and privacy](HISTORY.md) and [Installation guide](INSTALL.md).

## System Status

Open **Settings → System Status** and choose **Refresh status** for a fresh
snapshot. This page is read-only and does not request event history.

- **Build identity:** Version, development patch, source revision,
  archive hash and platform identify the running build. Include these
  in support reports, but never include private logs or credentials.
- **Live receiver:** An active listener only means the UDP socket is
  open. Confirm recent accepted syslog for every configured firewall.
  Received and matched counts differ because not every log is a
  supported protection record. If blocklists are counted but inbound
  firewall drops are not, compare the [logged WAN interface](INSTALL.md#wan-interface-mismatch)
  with the configured one (for example, `ppp0` instead of `red0`).
  IPS counts require new supported Reporter alerts; ThreatMap does not
  import existing IPFire IPS logs.
- **Receiver diagnostics:** Live session UDP datagrams, accepted syslog,
  unconfigured-sender acceptances, combined-only counts, strict-mode unknown-sender and oversized rejections, latest observation times and transport addresses. These are read-only,
  in-memory Admin diagnostics. Suricata-tagged messages, parsed IPS alerts,
  other/unrecognized Suricata messages and accepted messages without a
  recognized event help distinguish format and delivery issues. Possible
  RED/PPP WAN mismatches are hints for attributed firewalls, not automatic
  changes. No rejected message enters parsing,
  history or relay. Sender addresses are not authenticated; default acceptance is for trusted LANs, not an identity verification. See [how to interpret the counters](INSTALL.md#receiver-diagnostics).
- **Protected networks:** Check the configured WAN interface, WAN
  addresses and internal networks per slot. The observed WAN
  destination is a suggestion, not automatically trusted or used to
  change configuration. Previously stored alerts are not reclassified.
- **Syslog forwarding:** When enabled, datagrams from explicitly configured transport senders are offered
  to explicitly configured trusted downstream receivers. Sent indicates
  local OS acceptance, not delivery. Demo is never forwarded.
- **GeoIP:** Check that a database is available with a verified signature,
  and review its creation time, last/next update and result. The first
  automatic download can take longer than application startup.
- **Demo engine:** Check whether synthetic activity is running or paused.
  Change its controls under General with Demo selected.

If HTTP works but Live is quiet, check the last accepted syslog timestamp,
Receiver diagnostics, sender filtering, IPFire's log settings and UDP network path before
diagnosing map or history settings. See [Troubleshooting](INSTALL.md#troubleshooting).

## Installation and further reading

- [Installation and configuration reference](INSTALL.md)
- [Frequently asked questions](FAQ.md)
- [Local history, retention, privacy and recovery](HISTORY.md)
- [Licensing and asset credits](LICENSES.md)
- [Community support and contributing](../README.md#support-and-contributing)
