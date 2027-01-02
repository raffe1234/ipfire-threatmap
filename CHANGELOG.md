# Changelog

## Documentation after 1.23.9 (019f-docs7)

- Replace the Tactical Demo animation with a longer clean recording and refresh its still and README thumbnail. No runtime or image version changes.

## Documentation after 1.23.9 (019f-docs6)

- Complete the seven-Feel animated gallery with a trimmed Tactical recording of 1.23.9 and a higher-resolution Nexus / Orbit recording of the updated synthetic traffic mix. Refresh both static previews and README thumbnails. No runtime or image version changes.

## Patch 019a-fix7 — Tactical instrument balance (1.23.9)

- On taller wide displays, give the Tactical Watch Ring and Recent Events more room, with a larger ring, more readable event rows and additional width for action details. Retain the compact layout on shorter displays and normal scrolling as a safety fallback.

## Patch 019a-fix6 — Tactical refinement (1.23.8)

- Identify the Tactical wallboard with a two-line Threat Operations / Tactical heading instead of the generic ThreatMap label. Fit the console to wide displays with height-aware type, a bounded Watch Ring and compact event rows, retaining normal document scrolling when content does not fit. No changes to observations, rotation or Watch Ring semantics.

## Documentation after 1.23.7 (019f-docs5)

- Add animated Command Center and Security Operations Demo recordings to the Feel Gallery, retaining their static alternatives and README thumbnails. Tactical remains a still-image example. No runtime or image version changes.

## Documentation after 1.23.7 (019f-docs4)

- Show the four available Demo animations directly in the Feel Gallery, with expandable still-image alternatives. Keep README thumbnails static and retain the three still-only Feels. No runtime or image version changes.

## Documentation after 1.23.7 (019f-docs3)

- Add a dedicated Feel Gallery for all seven Situation Room layouts, with linked static Demo thumbnails in the README and existing full-size captures and animations on the gallery page. Keep Skin examples separate and retain User Guide instructions and Live captures. No runtime or image version changes.

## Documentation after 1.23.7 (019f-docs2)

- Replace the Threat Wall / Minimal Live still in the README with an animated synthetic Demo capture. Retain the Live still in the User Guide and add the animation, provenance and source inventory. No runtime or image version changes.

## Documentation after 1.23.7 (019f-docs)

- Add the maintainer’s animated Forest Observatory Demo capture to the README and User Guide gallery, with recorded provenance, SHA-256 and exact source inventory. Complete the Living Canopy documentation without changing the runtime or image version.

## Patch 019f-fix7 — Smooth Forest Observatory curves (1.23.7)

- Restore standard five-minute activity buckets in the last-hour Living Canopy curves for Live and Demo. Keep the compact scroll-free wallboard and open markers for partially observed buckets. Remove the unused minute-resolution request option; longer periods and all other Feels retain their existing resolution.

## Patch 019f-fix6 — Forest Observatory fit and activity detail (1.23.6)

- Fit the four charts and protection mix within the wallboard, with a compact two-line recent feed that adapts to available space. Small viewports retain normal page scrolling.
- Request bounded one-minute UTC history for the last-hour Living Canopy curves in Live and Demo; preserve missing intervals and mark partially observed longer buckets without connecting them. Totals and rates use the same observed minutes. Other Feels retain their existing chart resolution.

## Patch 019f-fix5 — Forest Observatory (1.23.5)

- Give Living Canopy a dedicated forest/sage composition: intelligence briefing, enlarged protection mix and four smooth session-counter charts on the left; source status, received messages and chronological observations on the right. Shared UTC history buckets retain gaps, with labelled independent count scales. The geographic tree, memory and motion engines remain unchanged.

## Patch 019f-fix4 — Living Canopy rotation support (1.23.4)

- Accept Threat Tree / Living Canopy in server-validated named Feel rotations and Display Profiles. Check browser/server Feel parity and exercise ordered and shuffled rotation playback.

## Patch 019f-fix3 — Canopy Continuity (1.23.3)

- Restore recent retained canopy tips at their original server-relative receipt age when opening, changing settings or reconnecting; never renew expired or invalid records. Snapshot clocks are current for new SSE subscribers even when the hub is idle; existing subscribers receive no extra replay. Paused Demo snapshots include their pause reference. Recovery is limited to the bounded retained rings and requires no browser traffic storage.

## Patch 019f-fix2 — Seasonal Decay (1.23.2)

- Living Canopy now tracks bounded individual country/family/port tips from fresh delivered observations using the selected Thermal memory duration. Tips turn brown, thin and fade independently; the last visible tip sets the parent’s age. Portless observations maintain family activity; DNS remains local. Thermal memory Off shows the retained tree. Stable occupied tip slots, monotonic observation age and source/reconnect reset avoid replay and clock-skew revival.

## Patch 019f-fix1 — Organic Branching (1.23.1)

- Refine Living Canopy with a single tapered trunk, deterministic asymmetric branch heights, activity-scaled country flags, circular family and port tips, wider logical layout under dense traffic, and subtle optional canopy sway. Signal paths follow the same branch curves; fading and revival retain the existing observed-country lifecycle.

## Patch 019f — Threat Tree / Living Canopy (1.23.0)

- Add a seventh Situation Room Feel with a bottom-root geographic hierarchy, observed country flags, protection families and destination ports. Retained group growth, withering and revival, direction-aware event lights and local DNS root pulse reuse existing source data, theme and motion controls.
- Bound the tree to twelve countries and three observed ports per family, expose omitted-country scope, and retain the independent Live/Demo, profile, rotation, Skin and screen-protection contracts.

## Documentation after 1.22.0 (019e-docs)

- Show only the animated Nexus / Orbit Demo capture in the README gallery; retain the documented Live still in the User Guide. No runtime or image version changes.

## Patch 019e — Realistic Demo Traffic (1.22.0)

- Shuffle synthetic country leaders per session with a bounded heavy-head, recurring-middle and long-tail distribution. Give each country a recurring high destination port alongside common TCP/UDP ports and occasional ephemeral variation. Preserve demo-only data, pause/speed/reset, protocol semantics and existing display layouts.

- Add the original animated Nexus / Orbit Demo recording to the README and User Guide, distinguishing the pre-019e capture from the new generator. Record provenance and SHA-256, and include the file in the exact source inventory.

## Patch 019d-fix4 — Nexus subpixel label rendering (1.21.4)

- Render moving Nexus country names, counts and port numbers from bounded high-resolution Canvas label tiles, positioned at fractional coordinates on a transparent overlay aligned to the SVG orbit. Reuse unchanged glyphs and retain only visible labels; preserve the SVG labels for static, print, forced-colors and unavailable Canvas rendering. No external resources, additional animation loop or security policy change.

## Patch 019d-fix3 — Refine Nexus links and orbit cadence (1.21.3)

- Restore fine structural links and port outlines while retaining the contrast-aware Light/Dark ink over Skin scenery. Keep event trails and heartbeat colors unchanged.
- Use a refresh-aligned, bounded paint deadline for Nexus and unquantized country transforms, with finer curve path coordinates. Keep the six-minute orbit, existing collision-aware packing and motion controls.

## Patch 019d-fix2 — Nexus link contrast (1.21.2)

- Separate Nexus structural link and satellite border ink from faint panel borders. Use contrast-aware neutral strokes in Light and Dark, including over Skin artwork, while keeping the event signal colors, orbit motion and decorative scene intact.

## Patch 019d-fix1 — Light Skin materials and steadier Nexus motion (1.21.1)

- Restore Medium and Extreme scenery and atmospheric layers in Light using pale, readable skin material tokens and a light scene veil. Retain the dark materials, intensity, snowfall and motion settings.
- Preserve clear existing Nexus country anchors and port satellites before allocating new ones, avoid redundant SVG reconciliation across unchanged rolling windows, and paint the orbit on a display-aligned cadence without advancing its clock during a snapshot render.

## Patch 019d — Shared light and dark Feel palettes (1.21.0)

- Extend General color theme to all six Situation Room Feels. Original and Dark retain the native dark palettes; Light uses shared semantic color roles with individual Feel accents and Follow System switches with the OS. Preserve flags, layout, data, motion preferences and the Dashboard map canvas. Recolor map gradients, live SVG event signals, Minimal dots, Sentinel instruments and Tactical gauges without page-wide filters. Use light-safe skin decoration on light palettes.

- Include the maintainer’s genuine 1.20.8 Nexus / Orbit Live capture in the README and User Guide, with screenshot provenance, checksums and source-package inventory.

## Patch 019c-fix5 — Calmer, varied Nexus orbit (1.20.8)

- Slow the living orbit to one revolution per six minutes and broaden the preferred country radii, with a modest outward bias for busy clusters. Preserve stable, collision-checked positions, the existing event light and heartbeat timing, and the responsive desktop grid. Test every port placement window across a complete turn.

## Patch 019c-fix4.1 — Nexus grid proportions (1.20.7)

- Correct the desktop grid to use consistent 11:65:24 fractional shares for counters, orbit and recent panels. Preserve the responsive orbit, minimum counter width and stacked narrow-screen layout. Add a regression test for the column rule.

## Patch 019c-fix4 — Nexus layout refinement (1.20.6)

- Narrow the Nexus counter column to approximately 11% on wide displays, retain the right-hand recent panels, and give the orbit and chart the released space. Adapt the SVG viewport and ellipse to available width, retaining round flags, upright text and collision-checked placement when resized or fullscreen. Keep other Feels and data handling unchanged.

## Patch 019c-fix3.2 — Isolated public source verification (1.20.5)

- Avoid anonymous GitHub REST API quota failures in the automated release: resolve the exact public tag using isolated unauthenticated Git and read release metadata with the existing Actions token. Verify every source attachment anonymously by exact size and SHA-256, with no credential forwarding or change to the no-overwrite guard.
- Keep Living Orbit unchanged. The 1.20.4 release attempt stopped before source publication because the anonymous API rate-limit reset could not be accommodated by its bounded retry budget.

## Patch 019c-fix3.1 — Release metadata retry (1.20.4)

- Preserve Living Orbit unchanged. The 1.20.3 attempt published its source release but stopped during anonymous source metadata verification (HTTP 403); no binary publication was attempted after that failure.
- Distinguish evidenced GitHub API rate limits from ordinary forbidden responses. Respect Retry-After and primary quota reset headers, apply bounded exponential read backoff, and stop if the required wait exceeds the budget. Keep anonymous source verification, exact asset checks and the no-overwrite release guard intact.

## Patch 019c-fix3 — Living Orbit (1.20.3)

- Add a steady three-minute elliptical orbit with upright country clusters, more pronounced activity-based flag sizes and compact placement. Country footprints are checked across a complete turn; satellites are fitted in rolling, collision-checked windows with stable slots when possible. Dense displays may compact nodes or omit individual port bubbles to preserve space.
- Add a faint decorative bidirectional heartbeat per visible link, replaced by a brighter family-coloured, double-ended fading event light while a selected observation is in flight. Draw actual curve segments rather than normalized CSS dash offsets; maintain outbound direction and local DNS. Pause the bounded browser animation when motion is disabled, hidden, stale or Demo is paused.

## Patch 019c-fix2 — Adaptive Orbit (1.20.2)

- Pack up to 32 retained country groups across an adaptive outer and inner orbit, prioritizing visible country labels before allocating up to ten observed port satellites per country. Use bounded collision probes, preserve existing clear locations, vary port bubble size with relative frequency, and report excluded country records accurately. The safety limits are not guaranteed visible counts.
- Keep existing data sources, signal trails, motion preferences, shared palette, recent panels and activity chart unchanged.

## Patch 019c-fix1 — Organic Orbit & Signal Trails (1.20.1)

- Expand Nexus to up to 16 retained country groups, with bounded footprint-aware angular and radial placement, port fans that avoid labels and nearby clusters, and stable positions for unchanged cluster footprints. Use familiar short country names for selected long official names.
- Replace short three-segment trails with longer symmetric tapered signals, retaining direction, source-family colours, motion preferences and local DNS effects.

## Patch 019c — Nexus / Orbit (1.20.0)

- Add an orbital Situation Room Feel with up to 12 retained mapped country groups, round local flags, observed TCP/UDP port satellites, directional signals, local DNS pulse, two clocks, session totals and four recent event lists. Country positions redistribute smoothly on membership changes with bounded animation.
- Reuse the selected-source activity chart, privacy-preserving recent rows, profiles and rotations. Add Original to General color theme and shared palette tokens for Nexus Light/Dark/System; existing Feels retain their native palette.

## Patch 019b-docs — Threat Wall / Minimal visual documentation (main only)

- Showcase the maintainer’s real 1.19.1 Live capture in the README and User Guide, distinguishing it from synthetic Demo captures. Document moving fade trails, live session totals, selected-period rates and chart, and the country ranking. Update screenshot provenance, checksums and source-package inventory.
- Documentation only; the published 1.19.1 image and tag are unchanged.

## Patch 019b-fix1 — Threat Wall refinements (1.19.1)

- Move the fading rear of geographic trails along the curve and clear inbound light before arrival, instead of leaving a fixed illuminated origin.
- Show compact live session counters in Minimal; retain selected-period rates and chart, with explicit scope. Enlarge the country ranking and place each bar underneath its name and count.

## Patch 019b — Threat Wall / Minimal (1.19.0)

- Add a fifth Situation Room Feel with a dark dotted atlas, quiet counters, top five countries, a destination clock, and four smooth activity curves on a shared count scale.
- Fade inbound paths before the estimated destination; retain local DNS symbols and outbound direction, without counter or rank pulses. Keep incomplete chart buckets as gaps, and map details and controls accessible on hover or focus.
- Integrate with existing Live/Demo preferences, profiles, rotations, skins and screen protection. No new API, storage or external dependencies.

## Patch 022a-ips-docs — IPS Reporter troubleshooting (main only)

- Explain how to check the IPFire Reporter syslog configuration, distinguish Suricata status messages from IPS alerts, and re-save existing IPS settings if Reporter syslog is disabled. Record the reported Core Update 207 configuration recovery without claiming verified alert delivery.
- Documentation only; no application, version, image or tag changes.

## Patch 022a-fix2 — User-controlled appearance and screen protection (1.18.2)

- Honor explicit Skin motion, Snowfall, Skin style, pixel shift and rotation transition preferences regardless of system reduced-motion or forced-colour signals; remove the remaining Dashboard event-highlight media override.
- For unset map animation and Skin motion, use reduced motion as the initial default, including in profile/rotation snapshots. Retain the browser-native crossfade capability fallback, hidden/fullscreen safeguards, print styling and browser-managed contrast rendering.

## Patch 022a-fix1 — Explicit map animation preferences (1.18.1)

- Use reduced motion only as the initial default when no map-animation preference is saved. Explicit On or Off, including saved profiles and rotations, controls map paths, local DNS effects, event highlights and Feel-specific map effects without a second operating-system veto.
- Keep independent skin motion, screen protection and display rotation transitions unchanged. Update the display guide and release examples.

## Patch 022a-docs — Display preferences and animation troubleshooting (main only)

- Make Situation Room map, statistics and appearance settings easier to find and explain all available values, visual effects and reset behavior.
- Document separate Dashboard and Situation Room preferences, Live/Demo scopes, saved profiles and rotations, and reduced-motion accessibility troubleshooting, including Windows 11.
- Documentation only; the published 1.18.0 image and tag are unchanged.

## Patch 022a — Shared destination and receiver diagnostics (1.18.0)

- Move Destination country to General, shared by ordinary Dashboard and Situation Room in Live and Demo, with Luxembourg as the default. Keep the Dashboard quick selector synchronized across ordinary open tabs. Migrate existing valid choices; saved profiles and named rotations retain their own settings.
- Add Admin-only session counters for Suricata-tagged messages, parsed IPS alerts and accepted messages without recognized events; report possible RED/PPP WAN interface mismatches per attributed firewall. No raw syslog storage or change to accepted event formats.

## Patch 021b-docs — Installation and troubleshooting documentation (main only)

- Record practical Windows 11 / Docker Desktop reception of real IPFire syslog in 1.17.2 with default any-sender mode.
- Explain how to diagnose and configure a WAN interface mismatch (`ppp0` versus `red0`) and how to check for newly received IPS Reporter alerts rather than historical IPFire log entries.
- Documentation only; the published 1.17.2 image and tag are unchanged.

## Patch 021b-fix1 — Release visibility retry (1.17.2)

- Recover from the incomplete 1.17.1 source-only publication with a new version, retaining the existing release/tag and verified 1.17.0 image. Give newly published anonymous release metadata a bounded longer HTTP 404 retry window and request cache revalidation. Keep exact source, digest and anonymous image verification mandatory; no remote writes are retried. ThreatMap receiver functionality is unchanged.

## Patch 021b — Flexible Syslog Receiver (1.17.1)

- Accept any reachable syslog sender by default on trusted LANs, including Docker Desktop transports that rewrite source addresses. Make the single-firewall sender IP optional; explicit strict mode retains configured-sender filtering.
- Retain configured multi-firewall attribution; unconfigured traffic in multi-firewall installations appears only in combined Live observations. No dynamic sender slots or site-specific inference. Only configured senders can be relayed; rejected and oversized traffic remain excluded from forwarding and parsing.
- Expose the receiver policy and unconfigured/combined-only session counters in Admin diagnostics. Simplify Linux and Windows direct installation examples without mandatory passwords or environment files.

## Patch 021a — Receiver Diagnostics & Troubleshooting (1.17.0)

- Add read-only Live receiver diagnostics to Admin System Status: total processed UDP datagrams, accepted messages, unknown sender and oversized rejections, and latest observation times and unknown transport address. Session-only fixed-size metadata; preserve the existing sender and size checks, public API, relay, activity and history semantics.
- Provide Windows PowerShell direct Docker run examples both with and without an environment file, with masked Admin password input for the file-free example, and explain how to diagnose UDP forwarding and sender preservation.

## Patch 020c — Saved rotation links and PowerShell quick start (1.16.0)

- Separate playback order and transition controls for both Feel and Display Profiles rotation.
- Save up to 32 named rotations in the existing data volume and create source-independent Situation Room links for TVs and kiosks. Keep static profiles and browser preferences independent; validate playlist entries and restrict management to Admin.
- Add a complete single-line Windows PowerShell installation example with a private environment file, address configuration, Admin password and UDP verification guidance.

## Patch 020b — Shuffle and smooth display transitions (1.15.0)

- Shuffle selected Feels or Display Profiles once per round without immediate repeats when the selection is unchanged. Preserve individual durations and the manual order.
- Add four optional rotation transitions: direct (default), fade through black, browser-native crossfade with fade fallback, and dramatic title-card fade. Respect reduced motion and suspend pending changes during screen protection or fullscreen.
- Reserve two lines each for the Tactical Intelligence Briefing summary and scope to prevent layout movement.

## Patch 020a — Display Rotation (1.14.0)

- Add ordered Feel and Display Profiles rotation to Situation Room Appearance, with independently selected entries and display durations, source-local browser preferences and a static Feel fallback. Profile rotation uses each saved appearance without modifying profiles or the data source.
- Keep ordinary profile links static. Skip unavailable rotation profiles; stop safely if fewer than two are available. Pause rotation on hidden tabs, element fullscreen and idle dimming; preserve screen protection state during automatic navigation. No extra concurrent data streams or changes to history.

## Documentation after 1.13.5 (019a-docs)

- Mark Threat Operations / Tactical complete and highlight the real Demo screenshot and Watch Ring in the public overview. Clarify the ring’s data and motion semantics in the guide, FAQ and developer notes. Documentation only; the published 1.13.5 image and tag stay unchanged.

## Patch 019a-fix5 — Complete Tactical DNS echoes and showcase the Feel (1.13.5)

- Give the symbolic local DNS half-loop the same radar-green 700 ms ring echoes as geographic arcs, only where its moving head crosses the displayed rings. Preserve the barrier and local-only semantics.
- Add the maintainer’s real Tactical Demo capture to the README gallery and source archive. Align the versioned installation examples and Compose defaults with the 1.13.5 release.

## Patch 019a-fix4 — Sharpen Tactical radar echoes and Watch Ring contrast (1.13.4)

- Use a bright radar-green ring echo for every geographical arc, with a sharper stroke and the same 700 ms fade. Family trail colours and intersection timing remain unchanged.
- Increase the nonlinear Watch Ring contrast while preserving the original per-family normalization, observed-zero, missing and partial states.

## Patch 019a-fix3 — Refine Tactical echoes and briefing names (1.13.3)

- Reserve two lines beneath the receiver’s last-observation label so a clock-skew message does not shift adjacent instruments. Use the actual logged IPS signature name in the shared Intelligence Briefing scope when available.
- Apply the Tactical fading dash trail to the symbolic local DNS effect without changing its barrier or meaning. Briefly illuminate the exact crossed section of a destination ring as a geographic arc passes it; reuse the existing motion and cleanup, respect motion settings and keep the reticle decorative.

## Patch 019a-fix2 — Balance Tactical columns and show observation telemetry (1.13.2)

- Narrow the receiver and KPI column and widen the Watch Ring and recent-events column while retaining the map’s share of the wallboard width.
- Move the existing Observation telemetry panel from Map details into the central rankings row, between Top countries and Top ports. Reuse its existing source-local statistics and update cycle; stack the panels on smaller screens.

## Patch 019a-fix1 — Refine Tactical layout and instruments (1.13.1)

- Narrow the right column, centre the two header clocks and give the map more room by compacting the country and port rankings. Hide the unused SVG constellation correctly and use thicker, proportionate bars.
- Improve Watch Ring contrast using a monotonic relative-activity curve without changing its observation windows, sweep, sector progression or meaning. Preserve missing, partial and observed-zero distinctions.
- Place the existing Intelligence Briefing below recent events, with inline text and scope but no heading or map animation. Indicate actual connected/receiver states and add fixed amber coverage scale bands at 0–20%, 20–80% and 80–100%.

## Patch 019a — Threat Operations / Tactical (1.13.0)

- Add the fourth Situation Room Feel: dark olive maritime console with Receiver coverage needle, Watch Ring, compact recent event feed, country/port rankings and a focused world map. Keep browser preferences, named profiles, skins and data source independent.
- Watch Ring shows four families across twelve completed fixed five-minute UTC buckets. Add opt-in watch data to the existing scoped activity response; preserve the rolling KPI windows, coverage and source isolation. The five-second radar sweep counts down from 60; a confirmed new bucket rotates the ring clockwise by one sector. Respect missing/partial/zero data and reduced motion.
- Use six short moving contact dashes (three bright, three fading), distinct family symbols, destination rings and a bounded factual contact identification. Keep local DNS and outbound blocking semantics; no new dependencies, storage format or external services.
- Extend regression tests for fixed watch intervals, per-firewall and Demo separation, preferences, profiles and bounded map trails. Retain the previous published image and screenshot gallery until practical acceptance.

## Patch 018c — Direct Docker quick start (documentation; included in 1.13.0)

- Add a direct Docker quick start for Live syslog reception to the README, with links to the existing platform, access and configuration guides. No standalone image release was needed; the documentation was included in 1.13.0.

## Patch 018b — Screenshot gallery and visual documentation (1.12.0)

- Showcase three combinations of Feel and Skin on the README and add an expandable User Guide gallery of all nine Extreme combinations, plus a Christmas style comparison and the Display Profiles selector.
- Use twelve reviewed, compact WebP captures supplied by the maintainer; preserve the existing Demo screenshots, Sentinel animation and image attribution. Verify the screenshot inventory and package every referenced asset in the corresponding source archive.
- No new runtime assets, UI behavior, configuration keys or data migrations.

## Patch 018a-fix1 — Align native CI with the revised Setup Guide (1.11.1)

- Update the native HTTP smoke test and its Go regression checks to verify the published-image Compose commands in the actual served Setup Guide. The old check expected source-build instructions, causing both 1.11.0 release jobs to fail after startup.
- Use the next unused version, 1.11.1, in the prebuilt installation examples and build identity. Do not move the failed 1.11.0 tag. No changes to receiver, stored data, display preferences or profile behavior.

## Patch 018a — Documentation and contextual help (1.11.0)

- Add a detailed User Guide and accessible Settings help links for General, Dashboard, Situation Room, Display Profiles, Data & Storage, System Status and Setup Guide; link the guide from About and README.
- Refresh installation, prebuilt Compose defaults, Demo instructions, multi-firewall and profile examples, release automation and support documentation for the current application.
- Recheck skin artwork provenance and source archive inclusion; preserve existing license terms, images and historical evidence. Screenshots will be refreshed separately.

## Patch 017a-fix3 — Source-independent profiles and resilient staging

- Save one Dashboard and one Situation Room appearance per named profile, using the current source selected under General. Links can select Live, a firewall or Demo without changing the saved appearance.
- Retain existing profile names and links by reading version 1 profiles with Live settings preferred; switch to version 2 only on explicit updates. Browser-local preferences remain independent.
- Retry transient GHCR `unknown blob` failures during private carrier uploads, preserving the original carrier and all independent integrity checks.

## Patch 017a-fix2 — Clear display profile save and update feedback

- Show **Update profile** when the entered profile name already exists, with explicit confirmation before replacement. New names continue to create profiles.
- Show save, update, cancellation and error feedback beside the corresponding controls, and distinguish a successful write from a subsequent list refresh failure. Existing links and profile storage are unchanged.

## Patch 017a-fix1 — Release read reliability

- Retry transient GitHub metadata, public source asset and registry availability reads up to four attempts with bounded backoff. Restart interrupted asset downloads from the anonymous public URL and verify all bytes again.
- Log release phases, asset names and safe error categories, without logging signed URLs or credentials. Integrity and authorization checks still fail closed; publication writes are never automatically repeated.
- Publish the next version (1.10.1) without moving the incomplete 1.10.0 release tag. The display profile implementation is unchanged.

## Patch 017a — Persistent display profiles

- Add Settings → Display Profiles to save, replace, delete and share named snapshots of General, Dashboard and Situation Room display preferences, including both Live and Demo settings.
- Add independent `settings=<profile-name>` direct links for TVs and kiosks. Profiles apply for the lifetime of the loaded document without changing browser preferences or source cookies.
- Persist up to 32 validated profiles in the existing writable data volume using atomic file replacement; keep management behind the existing Admin boundary.
- Keep Demo generator controls, server configuration, credentials and history outside profiles.

## Patch 016f — Refined Medium skins

- Give Medium a distinct atmosphere: reveal the existing local Skin scene near the perimeter and through selected instrument faces, fading it into the Feel’s opaque materials. Keep dense readouts and the map paint unchanged.
- Use spatially aligned artwork and localized glass, not repeated ornaments. Preserve Subtle and Extreme, the existing header motion and independent intensity controls. No extra assets, canvas layers, timers, data requests or dependencies.
- Report development patch 016f and default version 1.9.0-dev.

## Patch 016e — Immersive Skins

- Replace repeated Extreme corner motifs with three original, locally bundled scene images: irregular winter frost, natural evergreen and gold Christmas ornaments, and flowing aurora curtains.
- Reveal one continuous scene through the wallboard's tinted glass materials and map surround; denser readouts use a darker face. Preserve Subtle and refine Medium without changing the map, Feel layouts, event colours or source scope.
- In supported dark Feels, Extreme replaces the header canvases with the scene and at most one existing bounded animated atmosphere. No remote requests, added dependencies or per-panel animation.
- Report development patch 016e and default version 1.8.0-dev.

## Patch 016d — Enhanced Skins

- Add independent Subtle (default), Medium and Extreme Skin styles. Existing preferences retain the original Subtle appearance. Medium adds coordinated panel faces and frames; Extreme adds ornaments and the decorative map surround.
- Reuse the same palette and surface contract for Aurora, Winter and Christmas, including Sentinel’s clipped faces and edges. Keep family colours, status, map data, and fullscreen controls unchanged. Extreme Skins reuse one bounded background atmosphere (Aurora curtain or optional snow), with no per-frame drawing or new requests.
- Group Situation Room preferences under Appearance, Map & animation and Statistics & information. Keep live/demo display preferences separate and retain intensity, motion and optional snowfall.
- Report development patch 016d and default version 1.7.0-dev.

## Patch 016c — Add Christmas Skin

- Add an optional Christmas Skin with original evergreen boughs, hanging gold stars, small gold beads and a warm peripheral glow, independently of Feel and source. No music, flashing lights or automatic seasonal switching.
- Reuse the bounded snowfall texture, aspect sizing, header slot and motion lifecycle from Winter. Add a source-local Snowfall on/off preference for both snowy Skins, defaulting to on; omit the snow layer entirely when disabled. Aurora and None are unaffected.
- Report development patch 016c and default version 1.6.0-dev.

## Patch 016b — Add Winter Skin

- Add an optional Winter Skin with frost crystals, icy peripheral glow and sparse snowfall in the Situation Room header, independently of Feel and source. No holiday-specific symbols or automatic seasonal switching.
- Reuse the shared Skin preferences, motion lifecycle and bounded artwork slot. Draw a deterministic, seamless snow texture once for use by Winter and future Skins; retain static mode and reduced-motion support.
- Identify art layers explicitly so a missing canvas cannot change the role of another layer. No new runtime dependencies, requests, timers or event/map overlays.
- Report development patch 016b and default version 1.5.0-dev.

## Patch 016a — Add reusable Situation Room Skins and Aurora

- Add optional local Skin, intensity and motion preferences independently of Feel, with None as the default and separate Live/Demo choices.
- Add original procedural Aurora curtains in the header and peripheral glow without changing map, event colours, layouts or controls.
- Paint two bounded textures once and use slow compositor-friendly movement; support static mode, reduced motion, forced colours and hidden/fullscreen pause. No network assets or new runtime dependencies.
- Report development patch 016a and default version 1.4.0-dev.

## Patch 015c — Select firewall or Demo in Settings

- Choose All firewalls, any configured numbered firewall, or Demo in Settings → General. Dashboard and all Situation Room Feels use that choice; explicit source links override it without modifying it.
- Consolidate Dashboard and Situation Room preference pages; preserve independent Live/Demo preferences and move the shared Demo generator to General. Keep synthetic traffic clearly marked.
- Route snapshots, SSE/polling, activity, history and period rankings to the selected scope; reject incorrect source IDs. Label shared Live storage and retain older unattributed history in All firewalls.
- Preserve existing Live/Demo bookmarks and report development patch 015c and default version 1.3.0-dev.

## Patch 015b-fix1 — Read-only history migration

- Keep SQLite temporary migration data in memory while upgrading a populated v7 database; restore the normal setting after the transactional v8 upgrade. Preserve history, durable WAL and the read-only container root.
- Include SQLite extended result codes and migration-stage diagnostics in errors. Add a native-container regression using 250,000 v7 records and no writable temporary filesystem.
- Report development patch 015b-fix1 and default version 1.2.1-dev.

## Patch 015b — Per-firewall history and statistics

- Add bounded independent session rings and selected Live event, SSE, history, activity and period statistics endpoints for each configured firewall, with slot 0 as the combined view. Existing combined URLs and Demo remain unchanged.
- Migrate both history files to schema v8. Index attributed records, retain unattributed older records in combined Live history, and persist per-firewall completed minute counts alongside existing aggregate counts. No historical minute estimates.
- Keep one Live database, bounded storage/queues, shared request budgets and one Live receiver, publisher and sampler. Expose shared storage diagnostics explicitly.
- Report development patch 015b and default version 1.2.0-dev. Source selection in the browser follows in 015c.

## Patch 015a — Receive multiple IPFire firewalls

- Accept up to ten explicitly configured transport senders in one Live receiver, with fixed numbered slots, optional names, per-firewall WAN interfaces and protected networks. Preserve the existing single-firewall environment configuration. Reject ambiguous configuration, duplicate senders and relay targets that match any sender.
- Attribute newly parsed firewall, IPS, blocklist and opt-in DNS detail records to the configured slot. Retain the combined Live feed and activity history, with independent per-firewall session receive/match counts and WAN hints. System Status lists the configured firewalls; Demo remains separate.
- Migrate history to schema v7 to preserve the DNS detail slot; old records remain unattributed. Per-firewall period statistics, source selection and direct links are not yet available.
- Report development patch 015a and default version 1.1.0-dev.

## Patch 014a — Organize Go application sources

- Move the executable and its Go tests to `cmd/threatmap/`; keep the Go module at the repository root and the browser assets in `web/`, embedded by the small `web` package.
- Update Docker, native CI and corresponding-source archives for the new layout. Verify embedded asset bytes and archive contents. No changes to application behavior, web assets, configuration or data formats.
- Report development patch 014a and default development version 1.0.3-dev; use an unused stable version for the next release rehearsal.

## Patch 013b — Automated versioned releases

- Add owner-triggered stable Git-tag releases and a manual no-publication rehearsal. Build and test both native architectures, retain private carriers, prepare corresponding source and independently reconstruct the sealed delivery on the publishing runner.
- Publish a complete version-specific source release before copying the exact multi-platform bytes to the existing public GHCR package. Verify anonymous source and image readback; refuse existing versions, changed destinations, non-main revisions and invalid tags. No personal token, visibility change or mutable image alias.
- Scanner findings and reported fixes are advisory, regardless of severity. Invalid or missing test, scan or source evidence and failed integrity/transfer checks still stop the workflow. No runtime application changes.

## Patch 013a — Automate release preparation (no publication)

- Prepare and seal corresponding source automatically on the independent staging runner, using the checksum-pinned 1.0.0 source collection and exact candidate evidence. Download new runtime source pairs from signed Debian indexes and new Go source from official release metadata.
- Retain the prepared source archive and receipts, not public image bytes. Ordinary CI and the published 1.0.0 release are unchanged. This rehearsal is not tag-triggered publication or risk approval. No runtime changes.

## Patch 012x — Prepare first stable distribution and installation

- Add a versioned prebuilt-image Compose overlay and conditional release installation instructions, preserving source builds, named volumes and runtime hardening.
- Export candidate-specific public source attachments and add digest-preserving Skopeo loopback rehearsal, explicitly private final-package transfer and independent anonymous-source/image verification.
- Keep publication and package visibility changes explicit and separate; ordinary CI remains read-only. Report development patch 012x. No public image or release has been created.

## Patch 012w — Review RC1 dependency risks and group scanner evidence

- Compare exact retained RC1 scanner findings with the current Debian stable/security, Go and IPFire upstream records; document outstanding residual risks and the required stable-candidate decision.
- Add source/version/advisory grouping to the offline evidence comparison without suppressing or merging away scanner records. Fail on missing or ambiguous Debian inventory mappings and preserve non-Debian findings.
- No runtime, package version, build identifier or registry publication changes.

## Patch 012v — Review licensing and strengthen source delivery

- Record the actual RC1 runtime copyright and Go notice checks, asset provenance and build-only input assessment, distinguishing rights from historical regeneration limits.
- Pin reviewed map and flag bytes, clarify the public no-warranty notice, and retain exact native base and libloc build records in future source deliveries. Verify libloc buildinfo and runtime package hashes against the sealed changes record.
- Specify durable, version-specific public source delivery and the remaining stable-version review gates. No changed art, runtime behavior, dependency versions, data schema or public publication.

## Patch 012u — Offline delivery collection and exact registry rehearsal

- Assemble a sealed candidate-specific source collection and byte-identical native registry objects from independently verified retained bundles.
- Rehearse transferring the original blobs, manifests and two-platform index to a dedicated loopback registry only; verify downloaded bytes and refuse existing tags and external endpoints.
- Record the RC1 evidence and remaining source and security review gates. No public promotion, external registry credentials, runtime feature, dependency, data schema or development build identifier change.

## Patch 012t — Prepare private candidate retention

- Add a friendly README introduction explaining the wallboard's purpose as visibility and enjoyment, not additional protection.
- Keep ordinary CI and no-publication preflight read-only; a separate owner-only manual workflow can retain exact sealed native bundles in an explicitly authorized existing private GHCR package. Store non-runnable carriers, then retrieve both immutable carrier digests on a separate runner and re-verify the original bundle bytes.
- Fix the private staging metadata lookup after the container package list API returned HTTP 400 for the Actions token. Query the exact package, distinguish request failures from invalid metadata and retain all fail-closed checks.
- Record the 012s preflight evidence comparison. No public image, release tag, registry visibility changes or application behavior changes; complete source and security review and separate publication approval remain required.

## Patch 012s — Animated Sentinel README preview

- Show a compact, looping Sentinel recording from synthetic Demo traffic, with a clearly labelled still-image alternative.
- Preserve the GIF in the corresponding project source archive, without adding it to the application web assets. No application behavior, runtime dependencies, data schema or development build identifier change.

## Patch 012r — Exact-image retention rehearsal and security evidence

- Seal and independently verify the exact native registry blobs, scanned image archive and evidence in a runner-local bundle; include only verified receipts in public Actions artifacts and validate them before assembling the index.
- Add offline per-platform scanner/package comparisons with mandatory manual review. Durable private staging, full corresponding-source collection and release approval remain separate gates. No publication, runtime feature, new dependency or data schema change.

## Patch 012q — Project presentation and public documentation

- Clarify the project overview, source-build quick start, tested platform coverage, FAQ, contribution guidelines and private vulnerability reporting policy. Fix copy/paste line continuations in the direct Docker example.
- Add six compact, genuine Demo screenshots covering the full Dashboard and all three Situation Room Feels to the README. Include the documentation and captures in the exact build source archive. No new runtime feature, dependency, access permission, publication or data schema change.

## Patch 012p — Consistent build identity and versioned release plan

- Report the intended product development version (1.0.0-dev), independent development patch, build-supplied source revision, source-archive SHA-256 and platform in About, System Status and the configuration-independent `--version` command.
- Embed identity in the exact native executable, align OCI metadata and packaged inspection records, and verify the corresponding source and binary identity in CI and both preflight receipts. Set the manual rehearsal default to 1.0.0-rc.1.
- Document the exact-image/source-retention, security review and separately approved GHCR staging/publication procedure. No publication workflow, registry credentials, package-write permission, new protection source or data schema changes.

## Patch 012o — Display usability and accessibility review

- Clarify that changes to browser-local screen protection, including dimming strength, require reloading open Dashboard and Situation Room views.
- Enable keyboard panning after zoom in all maps, preserve focus when resetting zoom and allow touch to pan a zoomed map without scrolling the page. Unzoomed maps leave normal page scrolling available.
- Keep existing data, projections, motion limits, visual composition and deployment settings unchanged.

## Patch 012n — Optional screen protection

- Add independent, browser-local pixel shift and inactivity dimming under Settings → General (both off by default). Apply to Live/Demo dashboards and all Situation Room Feels, including map-only fullscreen.
- Move content within bounded padding offsets without transforming map layers. Respect reduced motion, defer during interaction, and suspend protection timers while hidden. Dimming uses a configurable 10–100% black overlay (30% default) and restores brightness on user input.
- Test preference persistence/reset, bounded timing, input, fullscreen and page lifecycle. No server settings, database, new network requests or runtime dependencies; these options reduce risk but do not guarantee prevention of burn-in.
- Fix1: allow independent dimming strength; the fully black setting intercepts the wake gesture and its release/click to avoid activating hidden controls.

## Patch 012m — Document verified installation and recovery

- Record the 012l two-platform registry rehearsal, retained source re-verification, clean Compose installation, automatic signed GeoIP bootstrap, offline three-volume restore and compatible 012k/012l rollback.
- Document operator backup, separate-volume recovery and binary rollback commands; keep source histories, configuration, file ownership and previous images intact.
- Record the security-review delta (103 distinct scanner IDs, including four new SQLite/FTS5 findings). No runtime, schema, version identifier or publication-permission change. Release approval remains separate.

## Patch 012l — Rehearse native registry distribution without publishing

- Add a manually triggered preflight that reuses the full native CI build, integration tests, source audits and image scan. Ordinary CI still does not push an image.
- Verify exact scanned image identity, registry manifest/config/layer contents and digest-based pull on an ephemeral loopback-only registry on each native runner. Validate a two-platform offline index plan from both receipts.
- Record candidate version labels and registry evidence; retain no image archives in GitHub artifacts. No GHCR login, package-write permission, public registry publication or release approval.

## Patch 012k — Prepare a clean distribution filesystem and build evidence

- Copy the fully installed Debian runtime into one final filesystem layer, leaving superseded base-layer binaries and removed installation files out of the delivered image. Preserve the native shared libraries, package database, copyright files, runtime user and volume ownership.
- Audit every installed runtime package copyright notice; check exact runtime and build-stage source availability separately and record build-only source/version pairs in native CI. Exercise the shared-library replacement mount using the signed GeoIP database.
- Review retained source and asset evidence and document the outstanding candidate, source-delivery and publication checks. No registry login, image push, new application dependency or database change.

## Patch 012j.3 — Review dependency security and verify retained sources

- Record the 012j.2-fix1 native CI scan baseline and triage all 99 distinct vulnerability IDs against installed packages and application use, including residual native-library and stored-data risks. Keep all scanner findings visible and public release gated.
- Add an offline verifier for the exact runtime source-package inventory: require each descriptor and its complete hashed payload, and match retained libloc bytes to the image manifest. Test valid, incomplete, altered and mismatched collections.
- Document candidate-specific source retention and remaining publication checks. No application behavior, runtime dependencies, patch identifier or database changes.

## Patch 012j.2 — Build libloc from pinned upstream source

- Build the verified libloc 0.9.20 release with its upstream Debian packaging and a distinct local rebuild revision. Install the same native shared-library package in both stages; retain its public GeoIP verification key and existing dynamic linking.
- Preserve the exact corresponding Debian source package, native build records and SHA-256 manifests in CI evidence; verify them against the image. No upstream master APT repository, Python bindings or test database in the runtime image.
- Distinguish retained local source from sources in authenticated APT indexes; missing or changed source materials remain release blockers. No application, database schema or public-release changes.
- CI follow-up: compare the running settings API patch identifier against the checked-out Go source instead of retaining a previous development version. All other integration assertions are unchanged.

## Patch 012j.1 — Package security updates and history hardening

- Refresh installed Debian base packages in both build and runtime stages; retain signed stable/security sources and exact native library version checks.
- Apply SQLite defensive mode, disable trusted schemas before the first query and disallow attached databases on each history connection. Preserve existing schema, retention and Live/Demo separation.
- Record libloc binary package index metadata and hashes, check build/runtime library hash agreement in native CI, and distinguish scanner records, unique findings and reported fixes. Exact libloc corresponding source and remaining material findings still require release review.

## Patch 012j — Native distribution test builds

- Test Linux amd64 and arm64 on native CI runners using shared immutable base references. Preserve existing full receiver, history, signed GeoIP and source archive checks.
- Normalize the project source archive; record actual build and runtime package inventories, base references, source revision and file checksums. Match runtime libloc and SQLite versions to the build stage.
- Retain per-architecture project source, image inspection, source availability and vulnerability reports for review. No image is uploaded or pushed; missing source versions and material findings remain release blockers.

## Patch 012i-fix1 — Public information navigation

- Make Setup Guide, About and Licenses and credits available without Admin authentication, with links on the login page and between the public information pages.
- Add Licenses and credits as a Settings section; render the same embedded content in public and Admin views. Keep settings, status and shared Demo controls protected.

## Patch 012i — Licensing and credits

- Remove the official IPFire wordmark asset, route and logo-specific settings/layout rules; use a shared, browser-local plain-text Situation Room label (default IPFire, maximum 10 characters).
- Add a public local Licenses and credits page with map, artwork, imagery and runtime attribution.
- Package the exact Go build toolchain notices and installed runtime package/source version inventory; strengthen CI archive and notice checks.
- Document the development image audit and remaining public distribution checks; no dependency, receiver or storage changes.

## Patch 012h.2 — Demo country mix

- Generate synthetic traffic from 100 mapped countries; source countries are always randomly selected.
- Shuffle synthetic country weights per Demo session, with occasional strong leaders. Reset reshuffles the mix and keeps saved history.
- Preserve existing synthetic network assignments and keep blocklist peers IPv4-only.
- Remove manual source-country selection and its API command in fix1; retain destination, pause, speed and reset controls.

## Patch 012h — Installation and first use

- Guide new users from IPFire remote logging to their first verified event and a bookmarked wallboard.
- Document Compose troubleshooting, OS-specific setup, direct Docker deployment, options and environment defaults.
- Update the in-app Setup Guide and include the installation manual in the build source archive.

## Patch 012g — Installation and configuration checks

- Add a public Compose template, password and GeoIP file path options, and a 30-second shutdown grace period.
- Validate receiver options and both active history configurations before opening either database or starting GeoIP updates.
- Add an offline `--check-config` command, receiver tests and CI checks for new installations.

## Patch 012f — Settings pages and shared Demo controls

- Split Settings into nine bookmarkable pages with browser history, a responsive page selector and separate Live and Demo wallboard preferences.
- Reuse the Dashboard Demo generator on both Demo settings pages. Fetch the current state from the Admin settings snapshot without opening a stream.
- Move supported protection sources to About. Link directly to the appropriate display settings from the recent events table.

## Patch 012e — Dashboard navigation and direct links

- Combine Live and Demo under Dashboard. Switch sources beside Security Overview and show only enabled sources.
- Open Situation Room with the dashboard's explicit source. Keep the wallboard free of navigation and mark Demo dashboard tabs clearly.
- Accept `/view=live` and `/view=demo` as shortcuts to the corresponding query URLs.

## Patch 012d — Private SQLite files and reliable history status

- Check database and recovery files before opening history. Refuse symbolic links, non-regular files, group or other permissions, and recovery files without a database.
- Report unavailable storage size consistently on the dashboard and in Settings. Include the rollback journal when present.
- Warn at startup when Viewers can read Live DNS details. Keep existing data, retention rules and schema unchanged.

## Patch 012c — Bound event responses and validate request periods

- Limit concurrent event snapshot responses per source, including short URLs. Return HTTP 503 with a retry hint when busy.
- Reject malformed queries and duplicate period values in activity, history and statistics.
- Bound the firewall drop parser to the receiver size limit and retain only the first values of the four relevant fields.

## Patch 012b-fix1 — Native Admin form compatibility

- Use `Referrer-Policy: same-origin` so native same-origin login/logout form submissions retain their Origin header; keep rejecting absent, null and mismatched origins. Cross-origin referrers remain suppressed.

## Patch 012b — Optional HTTPS and HTTP security

- Keep HTTP and anonymous Viewer access as defaults; support user-provided TLS certificates on port 8098 and an explicit HTTPS reverse-proxy origin. Never trust forwarded headers.
- Add optional TCP-peer CIDR and exact Host allowlists, cross-site API protection, referrer and permissions policies; move dashboard JavaScript into a local asset and remove inline scripts from CSP.
- No changes to password policy, syslog, data collection, storage schema or dependencies.

## Patch 012a-fix1 — Optional Admin password policy

- Remove application password length and complexity requirements; bound login requests relative to the configured password rather than a fixed credential length.
- With no password, allow Settings and shared Demo controls without login and show explicit startup and Settings warnings. Preserve configured-password sessions, throttling, same-origin checks, Viewer links and read-only server configuration.

## Patch 012a — Admin authentication and anonymous Viewer access

- Keep Live, Demo, Situation Room, viewer data APIs, health and corresponding source accessible on a trusted LAN without login. Require Admin for Settings, its API and shared Demo commands.
- Configure a unique Admin password through environment or a read-only password file; missing credentials originally disabled Admin (superseded by 012a-fix1). Add bounded in-memory sessions, login throttling, same-origin form checks and logout. No new dependencies, storage schema or firewall changes.
- Preserve direct links and browser-local preferences; display a login link and disable Demo controls for anonymous viewers. Document the unencrypted HTTP LAN boundary; optional HTTPS is deferred to the next patch.

## Patch 010d.1.7-fix2 — Retained wallboard instruments and feeds

- Retain bounded ranking rows, country flag nodes, constellation geometry and protection-mix segments; update changed text, attributes and bar widths in place. Preserve rank-change pulses.
- Retain matching visible feed rows, including duplicate observations, without retaining removed records or changing masking, ordering or empty states.
- Preserve existing layout isolation; avoid speculative size containment or visual changes while profiling remaining document-wide layout work.

## Patch 010d.1.7-fix1 — Shared layout performance and Sentinel cleanup

- Isolate map and instrument layout without paint clipping or fixed size containment. Retain unchanged origin marker nodes, status lines and activity charts; avoid redundant global motion-state writes.
- Use post-layout IntersectionObserver rectangles for briefing flight instead of synchronous geometry reads. Keep the briefing panel available if the optional flight cannot be measured.
- Keep Sentinel on its approved circular full-world satellite projection; remove the flat-map switch and broad outer halo veil, retaining the luminous perimeter, dial and projector. Other maps and data contracts are unchanged.

## Patch 010d.1.7 — Shared animation performance

- Precompute bounded numerical arc-length tables for the existing quadratic and cubic map paths across all Feel and ordinary maps. Reuse geometry for travel, tangent and outbound interception without live SVG geometry reads.
- Restart instrument pulses with alternating equivalent CSS keyframes rather than synchronous layout reads. Preserve pulse timing, reduced motion and Sentinel styling.
- Measure briefing flight geometry together after a rendering opportunity; cancel pending work on hide and retain the existing flight animation. No data, transport, storage, projection or visual-design changes.

## Patch 010d.1.6-fix21.2 — Sentinel halo and day-night contrast

- Strengthen the Sentinel globe halo with a softer outer veil, brighter layered limb lighting and slightly deeper static sphere shading, without changing projection, zoom behavior or event geometry.
- Increase day/night separation by brightening the daytime Earth texture, darkening the night-side shade and softening the twilight mask, while preserving the existing local satellite assets and cloud intensity from fix21.1.

## Patch 010d.1.6-fix21.1 — Sentinel Satellite Earth cinematic finish

- Reduce decorative cloud opacity from 0.57 to 0.41, enrich the existing historical night lights and daytime color grade, and refine static atmospheric and sphere lighting.
- Accentuate HUD corners and replace 60 ticks with a closer 24-tick decorative dial labeled every 30 degrees. Hide the dial during map zoom. Preserve all bundled satellite assets, projection, data scopes and other Feel.

## Patch 010d.1.6-fix21 — Sentinel Satellite Earth

- Replace illustrative terrain and simulated globe city clusters with preprojected historical NASA surface and night-light rasters and static Solar System Scope cloud art, preserving the approved full-world coordinates.
- Retain vector event overlays and zoom; use transparent globe heat and a softened calculated terminator. All textures are local, with source credits and reproducible offline generation; no runtime dependencies or external imagery requests.

## Patch 010d.1.6-fix20.1 — Sentinel earth surface emphasis

- Strengthen the Sentinel globe with more visible local surface art: layered biome tinting, contour-style relief lines, clipped terrain color masses and denser deterministic city-light clusters, while keeping all data local, illustrative and static.
- Make the decorative cloud haze intentionally visible and soften event-heat dominance so the surface treatment can still be perceived under active countries. No new requests, dependencies or animation loops.

## Patch 010d.1.6-fix20 — Sentinel globe texture and zoom correction

- Use the available center-stage width when zooming Sentinel, with synchronized SVG layers and a separate observation clock. Hide the decorative projector during zoom and restore it on reset; cropping at the actual stage boundary remains intentional. Preserve the flat World map behavior.
- Add local decorative surface overlays (not measured terrain), subtle mist-like cloud haze, denser simulated urban-light clusters, a softer atmosphere falloff, more concentrated panel edge lighting and a more compact futuristic header, without new requests, data collection or animation loops.

## Patch 010d.1.6-fix19 — Sentinel optical refinement

- Replace the broad atmosphere band with narrow layered perimeter lighting, refine directional sphere shading and sharpen the existing simulated night-city anchors.
- Concentrate HUD light at corners and edges, refine the header and slim event beams while keeping the fix18 layout, projection, projector and event semantics. No new moving effects or data paths.

## Patch 010d.1.6-fix18 — Sentinel cinematic refinement

- Give Sentinel a wider center stage, closer globe/projector composition, static atmosphere and spherical shading on the existing full-world outline.
- Refine glass panels, header, text hierarchy and existing origin/impact rings without new animation or data paths. Preserve the approved projection, contour and other Feel.

## Patch 010d.1.6-fix17.3 — Sentinel balanced contour light

- Narrow all four static silhouette strokes and reduce their intensity, especially on the sides; retain a subtle brighter polar edge and the approved projected contour.
- Defer shared arc-animation performance profiling until after Sentinel acceptance: intermittent client lag has been reported in all Feel on both desktop and TV.

## Patch 010d.1.6-fix17.2 — Sentinel dramatic contour halo

- Strengthened the approved projected Sentinel globe halo with layered static contour light: a soft aura, a broader cyan glow and a brighter blue-white core along the real projected silhouette.
- Preserved the approved contour geometry, map projection, projector and all other Sentinel instruments.

## Patch 010d.1.6-fix17.1 — Sentinel projected silhouette light

- Use the projected world perimeter (including both polar edges) for the sea background and static contour light, rather than the larger circular event clip. Draw the contour above the map and below the projector and event markers; clear it in flat map mode.
- Preserve the approved projection, event geometry, source data and other Feel styles.

## Patch 010d.1.6-fix17 — Sentinel contour halo correction

- Refined the Sentinel globe halo so the glow sits on the visible globe edge instead of outside the sphere.
- Kept the existing fix16 instrument refinements unchanged while preserving the approved map projection and projector.

Development patch numbers are milestones, not semantic versions or published release tags.

## Patch 010d.1.6-fix16 — Sentinel final refinements

- Add country codes beside constellation shares and allocate more of the Sentinel feed to action details.
- Use the latest available logged IPS signature name in shared briefing facts, retaining the SID in scope and a SID fallback; keep counts visible for long names.
- Keep strict complete-bucket comparisons for briefing; Sentinel badges may use an explicitly marked earlier adjacent fully observed pair within the latest four buckets. Never interpret gaps as zero; retain a fresh period report through the initial snapshot and motion-only reset.
- Add a thin static local SVG limb highlight to the approved globe, without changing projection, animation, or other Feel styles.

## Patch 010d.1.6-fix15 — Sentinel precision instruments

- Default Situation Room origin marker fade to 15 seconds for both sources; retain explicit saved preferences and independent thermal memory.
- Compare the two latest adjacent fully observed completed report buckets per metric instead of cumulative session snapshot deltas; show unavailable for gaps, partial coverage or stale reports.
- Refine Sentinel country and port constellations, concise privacy-preserving event feed, briefing hierarchy and instrument details. Highlight a retained port node briefly on fresh matching records, bounded by the existing snapshot cadence and motion settings.
- Preserve the approved globe, projector, receiver timeline, data scopes and other feels. Residual TV-client animation lag is deferred for measured follow-up; no new dependencies, requests or server collection.

## Patch 010d.1.6-fix14 — Sentinel holographic Earth and receiver telemetry

- Keep the approved full-world projection and geometry; refine ocean, land, ice and illustrative city lighting, integrate the larger clock plate and use opacity-only projector motion respecting visibility and motion preferences.
- Move animation diagnostics to Map details. Remove expensive moving SVG filters and sample arc positions once with a bounded lookup table; retain existing direction, event caps, durations and source isolation.
- Separate the fixed destination shield from transient rings triggered by a logged blocking action. Fade impact rings independently of the shield; unknown IPS actions retain the detection symbol.
- Make receiver coverage a larger instrument with chronological completed UTC bucket segments (full, partial, missing) and actual last-receipt age, not a link-quality estimate. No new collection, polling, dependencies or schema.

## Patch 010d.1.6-fix13 — Sentinel cinematic finish

- Give Sentinel a translucent glass surface, thin asymmetric edges, a geometric header, clearer type hierarchy and more breathing room around the central globe. Remove the nested opaque country backdrop; keep the existing constellation geometry and data.
- Reserve primary and secondary observation rows and use neutral trend styling to avoid implying that more logged activity is good. Keep the existing snapshot-delta semantics for now; interval-based comparisons are a separate correction.
- Retain the approved globe projection, geographic layers, projector, existing controls, all metric scopes and other feels. No new dependencies, rendering loops, data collection or requests.

## Patch 010d.1.6-fix12 — Sentinel deep-space background

- Remove the decorative globe rim, atmosphere outline and surrounding blue wash. Keep the starfield, instrument ticks, polar silhouettes, regional projections and holographic lift intact.
- Darken the Sentinel background without changing the map's day/night settings, event markers or other feels.
- Synchronize the reported patch number and CI expectation after the visual follow-ups fix10 and fix11.

## Patch 010d.1.6-fix9 — Sentinel regional globes and polar silhouettes

- Replace the vertically stretched circular Hammer map with a rounded full-world projection and automatically choose one of three central meridians (Atlantic, Asia-Pacific or Americas) from the selected destination. Reclip country geometry at the selected seam; every bundled country anchor remains visible in each orientation.
- Bring the polar areas closer to the luminous rim, highlight Greenland and Antarctica, and add an explicitly illustrative Arctic ice silhouette. Darken the ocean, strengthen land contrast and reduce night shading so dark-side geography remains readable.
- Project land, heat, destination, observed peers, symbolic event paths, solar geometry and city anchors consistently. Retain the flat World map and existing projector, event limits and Live/Demo isolation. No new dependencies, requests or animation loops.

## Patch 010d.1.6-fix8 — Sentinel polar reveal and vertical world compression

- Compress Sentinel's circular full-world projection slightly on the vertical axis so the Arctic and Antarctica remain visible within the decorative sphere and the landmass reads less stretched. All countries, markers, heat, solar shading, target selection and event paths continue to use the same projected geometry.

## Patch 010d.1.6-fix7 — Sentinel full-world projection and visible projector lift

- Replace the orthographic hemisphere and overlapping back-side layer with a fixed circular Hammer projection of the entire world. The same geometry drives country shapes, mapped peers, destination, thermal memory and solar shading; destination changes no longer rotate the map. Retain the flat World map option.
- Place the bright lift flare in front of the sphere and add luminous pedestal rings and a visible central emitter. Static decorative geometry only; no new animation loop or requests.
- Restore unfilled protection trend lines and hollow partial points. Preserve the existing observation and interception semantics.

## Patch 010d.1.6-fix5 — Sentinel globe focus and neon markers

- Rebalance Sentinel's globe centering so distant destinations such as Australia stay visible more often on the decorative hemisphere while keeping the world-map fallback unchanged.
- Strengthen Sentinel arrival and origin markers with brighter concentric beacon rings so the map reads closer to the approved futuristic sketch.
- Increase the under-globe lift effect with a brighter projector pedestal and stronger central glow beneath the observation clock.
- Upgrade the Top countries centerpiece with a more globe-like core, tiny star accents and clearer visual separation from the surrounding orbit rings.

## Patch 010d.1.6-fix6 — Sentinel faux full-world globe and stronger halo

- Let Sentinel's globe cheat beyond a strict visible hemisphere by rendering a faint back-side land context layer, so Australia and the Americas can remain more readable together in globe mode.
- Reduce destination-follow bias further, keeping the selected country relevant without swinging the decorative globe so far that the opposite side disappears entirely.
- Strengthen the projector halo under the globe with a brighter central lift and wider luminous rings to better match the approved Sentinel sketch.
- Preserve the existing world-map fallback, privacy model, local-only SVG rendering and lightweight runtime profile.

## Patch 010d.1.6-fix4 — Sentinel visual polish

- Brighten the Sentinel globe scene with stronger neon heat colors, a denser starfield, luminous projector halos and clearer under-globe lift so the globe reads closer to the approved sketch without adding new data or dependencies.
- Soften the automatic globe centering so southern/eastern destinations such as Australia keep more global context visible on the hemisphere while retaining the existing World map fallback.
- Make the observation clock plate translucent, brighten trend points and series, give top destination ports per-node accent colors, and strengthen target/origin glyph glow across the map.
- Preserve all existing data scopes, privacy rules, event limits, transport and local-only SVG rendering.

## Patch 010d.1.6-fix3 — Sentinel visual rebuild

- Rebuild the Sentinel composition around a free-standing orthographic globe, layered SVG projection pedestal and integrated observation clock. Add luminous chamfered instrument frames, a shaded atmospheric limb and static instrument ticks, without decorative animation or additional requests.
- Move source diagnostics and detailed recency settings into Map details. Place the existing event legend between the activity spectrum and session record mix; the legend follows the map into fullscreen and returns on exit.
- Rework observation coverage, larger country/port instruments and the four family-specific spectrum groups using existing data. Preserve missing/partial/zero distinctions, sample scopes, privacy, source isolation and event limits. Preserve the Command Center port hub design.
- Keep the original optional IPFire wordmark with its clear space and compact the surrounding Sentinel instruments at TV heights. No schema, transport, dependency or data collection changes.

## Patch 010d.1.6-fix1 — Sentinel visual upgrade

- Reworked Sentinel styling to better match the selected holographic concept with brighter HUD panels, stronger neon glow and a more cinematic starfield backdrop.
- Upgraded the central globe presentation with a projected pedestal, stronger atmosphere glow and more pronounced map-stage lighting while keeping the lightweight SVG-based renderer.
- Improved the Country Constellation and Port Constellation visuals with a holographic core, brighter node halos and more sketch-like panel polish.
- Refined Sentinel instrument presentation, typography and chart treatment so the feel lands closer to the approved sketch without changing data collection.

## Patch 010d.1.6 — Sentinel / Futuristic

- Add a third independent Live/Demo Situation Room Feel, Sentinel / Futuristic, with a luminous geometric three-column wallboard, a locally projected orthographic globe, country and port constellations, observation clock, coverage ring, shared trend/spectrum, recent feed and session mix. No new server data, request, schema or dependency.
- The globe shows the visible hemisphere only; switch to World map to see all mapped peers. Projection changes clear current animations without replaying records or resetting recency. Both SVG layers share the zoom and view box; day/night is still calculated from display UTC. Rankings are unchanged in scope: top five of the retained firewall sample, percentages of the entire sample; missing data remains missing. Existing Feel remain unchanged.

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
