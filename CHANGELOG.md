# Changelog

Development patch numbers are milestones, not semantic versions or published release tags.

## Patch 010d.1.5 — Feel Foundation & Security Operations

- Add independent, validated Live/Demo Situation Room Feel preferences: Command Center (default) and Security Operations. Use a distinct grid composition, common map and existing observation instruments; preserve the optional original IPFire wordmark, map controls, thermal memory, day/night and outbound behavior.
- Security Operations adds a coverage gauge, session record mix donut, recent country/port bars, observed protection trend and activity spectrum, telemetry and a merged privacy-masked recent feed. No additional polling, storage, server aggregation or dependency. Country/port rankings remain recent firewall only; period charts use selected completed activity buckets, expose partial/missing data and never estimate missing counts. DNS aggregate rows are not individual events.
- Add country flags to both Feel rankings (local Unicode glyphs, platform font dependent) and simplify Command Center heading.
- First follow-up refinement within the same milestone: keep the "Last accepted syslog" status on a fixed two-line row, enlarge the Security Operations map composition by moving telemetry below coverage and trend below activity mix, and render flag glyphs with an explicit emoji font stack while retaining country names/codes for fallback.

- Second TV refinement within the same milestone: replace font-dependent flags with 258 local SVG symbols (Twemoji artwork, CC BY 4.0) and fit the Security Operations map to the actual available stage in both dimensions, retaining projection and synchronized motion layers. Keep the map key outside the stage.
- Third TV refinement within the same milestone: compact the Security Operations observation/country and briefing/KPI/port rows; place the observation clock label and elapsed value side by side, retain the two-line syslog age, and scale compact wide-screen typography with available viewport height as well as width. Keep the footer, map key, flags, and all instruments; allow scrolling when content cannot fit rather than clipping it.

- Fourth TV refinement: larger Security Operations KPI typography, lower map key over Antarctica at wide unzoomed sizes, briefing near its destination panel, vertically balanced trend, explicit default reset state, brighter family-colored SOC symbols and static simulated urban lights clipped to the geometric night side. No change to thermal recency, source data or motion limits.
- Fifth TV refinement: stabilize the Security Operations wallboard against height jitter from live text changes by reserving space for the map key, footer coverage line, country list and trend chart; keep the two lower rows visually steady on TV. Replace the inbound SOC origin glyphs with shield and crosshair-style symbols that better fit the Security Operations feel, without changing map semantics, reset behavior or thermal memory.

- Sixth TV refinement: give KPI observation coverage its own line in the wide Security Operations layout so the transient session delta cannot push coverage onto a new row and move the map or counters. Preserve the delta and all coverage information.

## Patch 010d.1.4 — Outbound Interception

- Animate newly observed mapped outbound IPS alerts and blocklist drops from the selected display anchor in both analysis and Situation Room maps. Directional double chevrons distinguish outbound events; logged drops and blocked IPS actions stop near the anchor with a green shield and a dashed symbolic peer guide. Unknown IPS actions use a detection glyph, not a confirmed stop. Inbound-only thermal memory and retained origin markers, shared arc limits, motion preferences and source isolation remain unchanged. No new transport, schema or dependency.

## Patch 010d.1.3 — Living Earth: Day & Night

- Add a Situation Room-only geometric day/night horizon based on the display clock in UTC. Independent Live/Demo preferences: Off, Terminator only and Subtle shading (default). The fixed SVG layer follows map zoom and fullscreen, stays below event symbols, and updates at most once per UTC minute using the existing visible-view clock. No transition animation, replay, weather inference, external service, extra timer, request, schema or dependency.

## Patch 010d.1.2 — Wow Instruments

- Add independent Situation Room thermal memory duration preferences (off, 1, 5, 15, 30 or 60 minutes; 5 minutes default). Newly received mapped inbound firewall, IPS and blocklist records share one bounded recency indicator per country; DNS, unknown and outbound peers are excluded. No replay or inferred risk.
- Add a monotonic observation clock for new firewall drops received by this display; startup, reconnect, hidden/stale transport and paused Demo do not invent elapsed time. Remote receipt timestamps ahead of the display clock are explicitly identified; the application does not synchronize clocks.
- Replace the wallboard port bars with a bounded five-node constellation using the same recent firewall group counts (including no-port/unknown), plus a deterministic country/port briefing refreshed at most once per 15 seconds outside baselines. No new data requests, dependencies or schema changes.

- Refine after the first TV trial (same milestone): fade source markers per country and family using the selected thermal duration (five-minute marker fade when heat is off), enlarge relative port node and text differences, stabilize the observation clock below its panel heading, and give local facts a dedicated briefing instrument with optional timed heads-up presentation. No new transport or external news.

- Further TV refinement: show destination civil time in a named representative IANA zone with automatic DST and explicit unavailable state, retain UTC; consolidate session/coverage labels and use the actual free wallboard space for the undistorted world map. Move verbose map diagnostics into Map details and use a compact lower map key. Briefing now highlights meaningful retained-sample patterns and fully observed bucket changes instead of latest-record rotation. No new data paths.

- Third TV refinement: clock resets on new records from any of the four protection families; separate per-room origin marker fade preference; green drop/blocked-action arrival shields, actual IPS signature and direction in recent rows, and distinct DNS zero/hit colors. Replace redundant coverage rings with session record shares (not unique attacks), retaining per-family observed-minute coverage in activity cards.

## Patch 010d.1.1 — Wow Foundation

- Refine the Situation Room map with local cartographic gradients, ocean and Antarctica labels, and a bounded 60-second thermal recency indicator for newly observed mapped firewall drops. Heat indicates recency, not risk or an exact period count; initial and reconnect snapshots never seed heat.
- Add source-family origin symbols and arrival shields only for logged drops or IPS blocked actions; unknown IPS actions receive a detection symbol. Retain the symbolic DNS barrier, existing geometry, family caps, motion settings and Live/Demo separation. Outbound animation remains deferred.
- Refine activity instruments, coverage rings (missing coverage stays unavailable), and static panel accents. No additional stream, polling, dependencies, storage or data contracts. Day/night, new widgets and skins remain separate.

## Patch 010d.1

- Introduce the Command Center wallboard composition: IPFire | Situation Room branding, five horizontal activity instruments, unobstructed map, independent observation and ranking panels, and four recent feeds. Keep settings and source navigation outside the passive display.
- Refine the local dark blue palette and map detail. Preserve source-specific counts, coverage, privacy, event colors, motion and existing transport. No API, schema or dependency changes other than the reported development patch number. Add the optional, unmodified IPFire inverted wordmark from the supplied official branding assets; text-only is the default, with separate Live and Demo wallboard preferences. Public redistribution rights remain to be confirmed.

## Patch 010d

- Add a map-first Situation Room wallboard with explicit source links, five activity metrics, recent country/port rankings, source status, four compact privacy-conscious feeds, and local/UTC clocks. Reuse existing activity, map and transport; no schema or dependency changes.
- Add separate Live and Demo wallboard preferences. Limit visual effects by family, coalesce session counter highlights, and adapt geographic animation duration to recent observed activity. No replay queue, synthetic Live traffic or changes to underlying counts; DNS keeps its approved symbolic effect.
- Keep recent rankings independent of completed-minute totals; hide detailed addresses and DNS names in wallboard presentation (not API authorization). Outbound effects, selectable styles, customizable layout and dedicated kiosk controls remain deferred.

## Patch 011d

- Unify Live and Demo into a five-card Security Overview with a common activity period, source-specific observation coverage, trends and session totals. Preserve the map and all existing protection metrics without combining unlike counts.
- Add three-row recent previews for Firewall, IPS, IP Address Blocklists and DNS Firewall. Independently expandable, source-local details retain filters, recent statistics and saved history. Aggregate-only DNS shows completed observed minutes, not invented event details. Make DNS privacy prominent, distinguish reception from protection configuration, and document unsupported Location Block in Settings.
- Add IPS and blocklist completed-minute counts with a transactional schema v6 migration; pre-011d minutes remain unobserved for those families. Reuse the bounded activity queue, retention and source-specific SQLite files. Pause browser transport and report requests when hidden, and history requests when all detail sections are closed. Improve native persistent demo-history CI diagnostics and use Burst with a longer bounded wait.

## Patch 011b.1

- Follow-up (011b.1-fix): extend the DNS effect to a three-second lifetime, with a longer rising half-loop, a straight barrier revealed at 80% of travel, and a slower fade after impact. Preserve the shared motion limits.
- Add a short purple symbolic DNS rule-hit arc from the selected display destination to a local barrier in Live and Demo, driven solely by new aggregate session hits, independent of detail privacy. No geographic DNS endpoint, lookup, response verdict, or historical replay.
- Reuse the map motion engine and shared 20-arc budget; coalesce bursts to at most one active DNS effect, without a queue or displacement of geographic arcs. Honor animation and reduced-motion preferences, clear effects on reset/hidden tab, and rebaseline the existing transport on return. No API, database or dependency changes.

## Patch 011b

- Add a separate DNS Firewall family for verified compact Knot Resolver 6.4.2 RPZ-rule syslog from IPFire Core Update 206. Counts are logged local-data rule applications, not a DNS response verdict, complete blocked queries or unique threats. No new transport, agent, lookups or map events.
- Default Live to aggregate-only metrics. Independently opt in to domain and client details using `DNS_DOMAIN_DETAILS` and `DNS_CLIENT_DETAILS`; no raw DNS storage. Demo is fictional and independent. Add read-only status, recent optional rankings/details, completed-minute rates, trends and coverage using the existing activity API and refresh.
- Transactionally migrate optional history from v4 to v5, preserving prior records and explicitly excluding pre-011b minutes from DNS coverage. Store aggregate minute counts and bounded optional detail records separately within each existing source database. Reuse queues, writer, SSE and disk ceiling; document privacy, retention and rollback limits.

## Patch 011a

- Add a separate IP Address Blocklists family for verified compact IPv4 kernel `BLKLST_` logs, with bounded list IDs, strict endpoint/port validation, interface-based inbound/outbound/unknown direction and WAN-facing peer details. Reuse protected-network exclusions and local GeoIP; no list downloads, additional receiver, or firewall changes. Counts are logged drops, not complete blocked traffic.
- Add isolated Live/Demo session rings, recent filters, list/peer/country/ASN/direction groups, yellow inbound map diamonds and arcs within the shared 20-arc budget, read-only Settings status and source-specific history/period reports. Preserve firewall, IPS, relay and activity-counter semantics.
- Transactionally upgrade optional history from schema v3 to v4; retain existing records and add a separate 128-item queue/batch and 10,000-row blocklist ceiling per source. Reuse existing writer, query gate, SSE and refresh interval. Document rollback and verification limits; extend regression and native CI smoke tests.

## Patch 011

- Add optional multiple WAN addresses and protected IPv4/IPv6 CIDRs, a passive WAN destination hint in read-only Settings, boundary-relative IPS direction, local external-peer GeoIP and separate inbound IPS map markers/arcs. Extend recent and saved rankings without schema changes or historical reclassification; no external IP service.

- Fix IPS panel layout so headings, filters, tables, scope notes and rankings stack vertically, with full-width responsive ranking grids.

- Add separate IPS ingestion for verified IPFire Suricata Reporter compact UDP syslog, receipt-time alerts, blocked/unknown action, strict field bounds and no direction without explicit network configuration or independent packet verdict. Preserve firewall counters and raw relay behavior.
- Add separate Live/Demo IPS rings, session counts, signature-first recent table with details and filters, saved-period totals/trend/rankings and read-only Settings status. Reuse existing transport and history refresh; synthetic alerts never enter Live.
- Add bounded IPS queue and table within each optional history database; transactional schema v2 to v3 upgrade, no backfill, 10,000 IPS rows at most per source, shared existing file limit. Document rollback and privacy. No new dependencies or firewall software.

## Patch 010c

- Add opt-in Live-only asynchronous UDP syslog forwarding before parsing, with literal destinations, bounded per-target queues, shared rate budget, local loop checks and independent send/error/drop counters.
- Expose read-only relay status in Settings; retain the single explicit transport-source filter, raw payload bytes and complete demo separation. Document both relay topologies and UDP best-effort limitations; no database or dependency changes.

## Patch 010b.2

- Add automatically refreshed stored-period statistics with separate live/demo endpoints, exact saved-row totals, bounded newest-10,000 analysis, top-five groups and explicit subset/coverage labels.
- Preserve the recent 100-packet statistics, history trend, table filters and schema v2; no new dependencies. Configure the per-source refresh interval in Settings (default five minutes); pause statistics polling in hidden tabs and retry transient failures automatically.

## Patch 010b.1

- Centralize activity period and rate unit in Settings; show the selected period in the existing coverage note, without extra dashboard controls or links.

- Add independent activity counters for accepted syslog/simulated messages and matched drops, with completed-minute coverage, observed totals, average rates, last-minute counts and trends (1h, 24h, 7d).
- Add automatic rate units with hysteresis and manual unit/period preferences per browser and source. Keep session counters independent of activity history and demo reset.
- Keep up to 10,080 observed UTC minutes per source in memory; persist aggregates only when history is enabled, inside the existing source-specific SQLite file and disk ceiling. Upgrade schema v1 to v2 transactionally; no historical counts are inferred from old event records.
- Distinguish missing coverage, startup, clock gaps and activity storage errors from observed zero; add targeted tests and API smoke checks.

## Patch 010b

- Centralize recent-event row count in Settings; retain saved values and accessible focus when closing packet details.
- Require THREATMAP_IP as the Compose host bind address without a legacy fallback.
- Bound CI startup probes and retry transient connection resets before running integration assertions.

- Add a non-streaming Settings and onboarding page with dark/light/system theme, separate Live/Demo display preferences and scoped resets; preserve existing browser keys.
- Expose an allowlisted read-only settings snapshot with effective receiver, GeoIP and storage health, without querying history or exposing event records.
- Document standard Compose named volumes, demo-only and IPFire setup; defer writable server configuration and Situation Room controls.

## Patch 010a

- Make short map arcs more visible with a perpendicular midpoint rise of 40–90 map units where space permits, and use larger inward-facing loops for coincident locations.
- Keep curves within the world map, retain source-to-destination travel and add a single arrival pulse; stop decorative motion when the tab is hidden or motion is disabled.
- Preserve the 20-event animation cap, map controls, source isolation and history. Add geometry and animation lifecycle tests.

## Patch 010

- Run independent live and synthetic engines behind one HTTP server; combined demo starts paused, while demo-only compatibility and live-only startup remain available.
- Add source-specific events, SSE, history and status endpoints, retain legacy aliases, and share the 16-client SSE budget. Add source session IDs and last accepted live syslog time.
- Add Live/Demo navigation, direct links and explicit Settings/Situation Room placeholders; isolate browser preferences and use a fresh document on view changes.
- Keep separate opt-in history mounts and schema v1; document migration, rollback, failure policy and combined resource ceilings. Add isolation and restart tests.

## Patch 009

- Add opt-in SQLite history, separate live/demo databases, bounded asynchronous batch writes, WAL, age/row limits and a main database size ceiling.
- Add historical packet counts, rolling periods, trend chart, recent stored packets and storage health reporting; keep the existing live ring and API unchanged.
- Add graceful SIGTERM flushing, history configuration, privacy/backup/purge instructions and SQLite tests.
- Simplify README license wording; retain the historical MIT notice in documentation.

## Patch 008

- Add an isolated, opt-in demo process with documentation IP addresses, private-use ASNs and explicitly fictional location metadata; no UDP listener or GeoIP access.
- Demonstrate the existing map, packet details, statistics, SSE and polling using synthetic snapshots.
- Add shared pause/resume, four bounded speeds, source-country selection and reset controls; publish state changes and reset generations over the existing stream.
- Add demo startup instructions and automated isolation/control tests. Live API snapshots retain their existing fields.

## Patch 007-license

- License project-owned code under AGPL-3.0-or-later; preserve the historical MIT notice and third-party data licenses.
- Add a dashboard source link and package a build-time project source archive in the Docker image.

## Patch 007

- Add recent-snapshot statistics and top-five lists for countries, source IPs, ASNs/organizations, networks, destination ports and firewall rules.
- Show distinct source IPs, distinct known countries and packets without country information.
- Add table-only filters for country, rule, protocol and destination port; packet details and rule colors.
- Clarify startup counters versus the last 100 retained packets; keep the map and live transport unchanged.
- Expand README and start this changelog. License unchanged.

## Patch 006 — 2026-12-05

- Add Server-Sent Events with bounded clients, coalesced snapshots, heartbeats, reconnect and JSON polling fallback.
- Preserve the existing JSON endpoint, map settings and signed database updates.

## Patch 005 / 005-fix — 2026-12-04

- Add local Natural Earth world map, selectable destination, zoom, pan, fullscreen, animation and reduced-motion support.
- Add 1/3/5 row options and correct source-to-destination animation timing.

## Patch 004b

- Add automatic signed IPFire Location database updates, bounded downloads, atomic replacement and recovery using a persistent data directory.

## Patch 004a / 004a-fix

- Integrate native IPFire Location (libloc) with signature verification, country, ASN, organization, prefix and flags.
- Use IPFire's signed package repository with libloc >= 0.9.19 and matching build/runtime library versions; retain IPv4/IPv6 lookup tests.
- Add persistent table row preferences and improve table layout.

## Patch 003

- Accept compact forwarded syslog with a leading PRI field and support DROP_HOSTILE; add parser regression tests.

## Patch 002

- Make the syslog UDP port configurable, with default 1514 and port validation.

## Patch 001

- Initial Go UDP syslog receiver, bounded recent-event buffer, HTTP dashboard and CI.

The proposed DB-IP patch 004 was never applied; IPFire Location was selected instead.
