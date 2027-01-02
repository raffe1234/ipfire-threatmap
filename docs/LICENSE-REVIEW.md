# Release licensing and source review — 012v

This is a technical maintainer review, not legal advice or authorization to
publish. Reviewed 2026-12-19 against the **retained internal RC1**, not a
future stable binary. It supplements the historical observations in
[LICENSES.md](LICENSES.md) and the separate [security review](SECURITY-REVIEW.md).
The stable version must have its own exact source collection and evidence.

## 018a artwork inventory follow-up

The existing Aurora, Winter and Christmas scene WebP files remain unchanged.
Their exact hashes match [ARTWORK.md](../web/skin-art/ARTWORK.md); the scene
art is used at Medium and Extreme styles. No new image, font, animation or
third-party dependency is introduced by this documentation patch. The
existing Demo screenshots and Sentinel GIF are unchanged; new screenshots
will be reviewed separately. Project artwork provenance and third-party
license terms remain unchanged. The manual approval procedure in the older
review is historical; current releases use [RELEASE.md](RELEASE.md).

## 018b documentation capture follow-up

The gallery adds twelve actual maintainer-supplied documentation captures:
eleven wallboards visibly labelled Demo and one Display Profiles screen
with Demo selected and the address field covered by the dropdown. The
second supplied profile capture was not included because it showed the
test installation address. No Live traffic, credentials or private
addresses are included in these new captures. The map, flags, satellite
imagery and generated Skin scenes retain their existing attribution and
terms. No new underlying artwork is introduced. See the
[screenshot inventory](screenshots/README.md) for provenance and checksums.

## 019f-docs — Forest Observatory capture follow-up

The new animated Living Canopy capture is maintainer-supplied footage
of version 1.23.7, visibly labelled Demo. It reuses the existing project
UI and flag artwork; no new underlying artwork, real firewall records,
audio or external dependency is added. See the [screenshot inventory](screenshots/README.md)
for conversion details and checksums. Existing attribution and terms remain
unchanged.

## 019f-docs2 — Threat Wall capture follow-up

The maintainer-supplied animated Threat Wall / Minimal capture is visibly
labelled Demo and uses the existing map artwork and UI. No new artwork,
real firewall records, audio or external dependency is added. See the
[screenshot inventory](screenshots/README.md) for conversion details and
checksums. Existing attribution and terms remain unchanged.

## 019f-docs3 — Separate Feel Gallery

Static previews and thumbnails are derived only from existing reviewed
Demo captures. No new artwork, real firewall records or external
dependencies are added. See the [screenshot inventory](screenshots/README.md)
for provenance and checksums. Existing attribution and terms remain unchanged.

## 019f-docs5 — Command Center and Security Operations recordings

The two maintainer-supplied animations are labelled synthetic Demo and
reuse the existing UI and artwork. No new artwork, real firewall records,
audio or external dependencies are added. See the [screenshot inventory](screenshots/README.md)
for provenance and checksums. Existing attribution and terms remain unchanged.

## 019f-docs6 — Nexus / Orbit and Tactical recordings

The maintainer-supplied recordings are visibly labelled synthetic Demo.
The Tactical introduction was trimmed to omit the desktop taskbar and
fullscreen exit control. The updated captures and previews reuse existing
UI and artwork; no new artwork, real firewall records, audio or external
dependencies are added. See the [screenshot inventory](screenshots/README.md)
for provenance and checksums. Existing attribution and terms remain unchanged.

## 019f-docs7 — Tactical replacement recording

The longer maintainer-supplied synthetic Demo recording replaces the
previous Tactical animation and its previews. The final 0.2 seconds
were omitted to exclude the desktop taskbar. No new artwork, real
firewall records, audio or external dependencies are added. Existing
attribution and terms remain unchanged.

## Verified candidate (historical)

- Version: `1.0.0-rc.1`; revision
  `af73f06dec820b741c9c0d80436d4b21c3915f64`.
- [Private retention run 50517571215](https://github.com/raffe1234/ipfire-threatmap/actions/runs/50517571215).
- Two-platform index:
  `sha256:4309ba49d5312f3a53a82927cc729bbd18b2b2d905d59d629ed72c45fadd7ef7`.
- Common project archive SHA-256:
  `9cb08e31310ccf443f588d5a605c34fba64a2a73f984f876c6bfe4d37e7cd287`.
- Original 012u delivery seal (keep this historical delivery unchanged):
  `sha256:d169c473b62b21897cdbeca851db6c183c848ae7a338ce32d7da75780c1a3dae`.
  The operator independently generated that seal and successfully transferred
  the exact index, native manifests, configs and layers to a loopback
  registry. Both native image IDs matched on pull; no public publication.

The actual retained single filesystem layer of each native manifest was
read offline. All 82 package copyright files per architecture matched the
recorded `package-notices.tsv` SHA-256 entries (57 distinct notice hashes
per architecture, not 57 license types). All 12 retained Go LICENSE/PATENTS
files per architecture matched their corresponding files in the exact
Go 1.26.12 upstream source archive. The 57 runtime source/version pairs
for each architecture are included in the verified offline source collection
(including libloc). These are concrete candidate-specific checks, not a
license identifier assigned by a scanner.

## Artwork, geographic data and documentation captures

| Material | Rights and treatment | Evidence / remaining limitation |
| --- | --- | --- |
| Natural Earth country geometry | Public-domain data; retain credit voluntarily | [Upstream terms](https://www.naturalearthdata.com/about/terms-of-use/) cover all versions of the Natural Earth raster/vector data on its site. The transformed JS geometry from pyogrio's fixture is the editable data used by ThreatMap; the old fixture's exact upstream revision and original conversion process are not recovered. |
| Twemoji flags | CC BY 4.0, attribution and change description retained; not AGPL-licensed artwork | [Twemoji project](https://github.com/twitter/twemoji), [graphics license](https://github.com/twitter/twemoji/blob/master/LICENSE-GRAPHICS), [Mozilla conversion project notice](https://github.com/mozilla/twemoji-colr/blob/master/LICENSE.md). Existing source record identifies v0.7.0. The transformed SVG is editable; original local font bytes and conversion script are not recovered. No font or Mozilla converter code ships. |
| IANA country-zone mapping | Public-domain zone data, adapted locally | [2025b license](https://data.iana.org/time-zones/tzdb-2025b/LICENSE). Only the representative mapping is bundled, not a separate tzdb distribution. Browser supplies civil-time rules. |
| Blue Marble / Black Marble | Original NASA credits and reuse conditions preserved | [Day source](https://science.nasa.gov/earth/earth-observatory/blue-marble-next-generation/base-topography/), [night source](https://science.nasa.gov/earth/earth-observatory/earth-at-night/maps/), [Earth science reuse FAQ](https://science.nasa.gov/earth/faq/) and [media guidelines](https://www.nasa.gov/nasa-brand-center/images-and-media/). No NASA insignia or endorsement. Review any new promotional use independently. |
| Cloud layer | Solar System Scope, CC BY 4.0; changes credited, no weather claim | [Original file record](https://commons.wikimedia.org/wiki/File:Solarsystemscope_texture_2k_earth_clouds.jpg). All three original Sentinel JPEGs are retained and hash-checked; the generated layers and preparation script are included. |
| README images and animation | Project's own captures of the Demo UI, with embedded third-party visual material retaining its terms | Use the same attribution and no-endorsement rules. Keep the explicit Demo labels; no real user logs or addresses in future captures. |
| IPFire name / Location | Plain-text identification only, database CC BY-SA 4.0 | Runtime download of independently licensed data, not a bundled database. The old optional wordmark is absent from the current source/image; this does not change older Git history. |

[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/legalcode) requires
retention of the relevant attribution, license reference and indication of
modifications; it does not mandate distribution of a particular original
font or artwork-editing tool. Likewise an unrecorded Natural Earth dataset
revision is a reproducibility limitation, not itself a restriction in
Natural Earth's published terms. The existing editable SVG and JS data
remain included as-is, with their documented provenance. No exact
regeneration or independent recovery of the original inputs is claimed.
On this evidence, no asset replacement is proposed solely to recover
historical input hashes. If credible contradictory rights evidence emerges,
stop distribution and review or replace the affected material.

`MAP-ASSET-SHA256SUMS` pins the unchanged map and flag files present
in both RC1 and 012v. The distribution test checks the hashes. For a future
intentional change, review origin, terms, attribution and transformations
before updating the hashes. The separate satellite manifest covers its
existing originals and derivative image hashes; never refresh either
manifest simply to conceal an unexpected change.

## Installed packages, build inputs and rights

The governing terms are per component, not a universal AGPL grant over
the container. Consult the actual notices and sources preserved with each
image. Important groups:

| Component | Treatment |
| --- | --- |
| ThreatMap's project code | AGPL-3.0-or-later; historical MIT notice for previously released code; exact editable source, scripts, tests and instructions included. The local Source offer is kept independent of repository HEAD. |
| Go / standard library, GCC runtime | Exact Go source and notices preserved; GCC runtime source (gcc-14) is covered by retained runtime inventory. Check relevant notices and runtime exception for the actual files, not a blanket exception. |
| libloc, libc and SQLite | Runtime source packages and Debian patches/headers retained. libloc is LGPL-2.1-or-later and dynamically linked; provide matching source, notice and means to replace/rebuild compatible shared library. SQLite core public domain, Debian changes retain own terms. glibc contains material under multiple terms. |
| Other runtime binaries and libraries | Preserve their individual Debian copyright files (including copyleft, permissive and other component terms), exact source versions and patches. GPL utilities are separately distributed programs; their own source obligations are not waived by ThreatMap's license. This also covers Berkeley DB (including Sleepycat-covered code), OpenSSL components, ca-certificates (including MPL-covered material), and the other installed dependencies. Do not equate package-wide copyright notices with the license of every individual file. |

The retained build inventories list 180/181 distinct source/version pairs:
57 runtime pairs (all collected) and 123/124 build-only pairs.
The ARM64-only extra pair is binutils-gold. The build-only lists include
ordinary compiler/linker and system-interface development inputs (binutils,
linux headers, etc.), package construction and generation tools
(autotools, make, dpkg-dev dependencies), test/documentation tools
and their transitive libraries. There is no separate build/test image in
the final single-layer runtime distribution. The exact build scripts,
Go source, libc/SQLite/libloc/GCC runtime sources, native library
dependencies and libloc packaging are preserved. Ordinary unmodified
build tools are not automatically part of the covered work merely
because they were installed in its build environment. See AGPL section 1
(in [LICENSE](../LICENSE)) and LGPL 2.1 sections 4 and 6
([license](https://www.gnu.org/licenses/old-licenses/lgpl-2.1.html)).
This is not a blanket exemption for code copied or linked into a work;
if a tool, generated payload or additional library is actually incorporated,
verify and retain its applicable source. In particular the build-only
inventory alone cannot establish that all required corresponding source
is present or make a bit-for-bit reproducible build promise. Do not publish
build/test images under the runtime-source collection.

012v improves the collection by including original native `.buildinfo`
and `.changes` metadata for the exact libloc package, the native base
manifests/digests, linked library checksums and runtime/build source
availability tables. The collector binds the buildinfo SHA-256 and
libloc1 package SHA-256 to the recorded changes metadata and refuses
a mismatched source version or architecture. This preserves relevant
rebuild information; it does not download all build-only tools, declare
legal compliance, or alter any previously sealed delivery.

## Conditions before an actual public release

1. Retain the exact stable-version native images, sealed evidence and
   source collection; compare changes to this RC1 review. Recheck all
   actual package notices, libloc and linked-library replacement rights,
   asset provenance, new package/tool inputs and security findings. If
   incorporated required material is missing, collect it before release.
2. Expose the stable candidate's exact corresponding-source collection
   free of charge, without a GitHub account or container pull requirement.
   Use a version-specific durable GitHub Release attachment (not an
   expiring Actions artifact), with its independently recorded SHA-256,
   exact revision, index digest and both native manifest digests.
   Link directly to the source attachment from the binary distribution
   page and release notes; preserve equivalent access while offering
   the binaries. Section 6 of AGPL addresses object-code distribution;
   this release-source route supplements the local section 13 project
   source offer, not replaces it. Check the actual anonymous download
   and checksum, not just that a link exists. If download hosting changes,
   update every distribution offer; do not rely on an expired URL.
3. Publish only the source archive, reviewed public evidence and approved
   binaries. Do not publish the entire private delivery directory, staging
   credentials, image backups, internal notes or private logs. Inspect
   build metadata and the source archive for unintended private data
   before any publication. Preserve the private originals and seals offline.
4. Do not restrict allowed replacement, modification or debugging of
   LGPL libraries. Keep the compatible-library replacement instructions
   from the previous review and preserve the applicable license notices.
5. The maintainer must separately approve any public transfer, accept
   remaining reproducibility limitations with the recorded evidence,
   and decide residual security risks on the actual stable candidate.
   A green CI run, a matching source checksum and this review do not
   authorize publication. Obtain legal advice if license interpretation
   or rights remain materially uncertain.
