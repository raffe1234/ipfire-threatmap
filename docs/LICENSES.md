# Licensing and source distribution

See [the 012v candidate review and 018a asset follow-up](LICENSE-REVIEW.md)
for historical RC1 evidence and current artwork inventory. Versioned public
releases include the verified corresponding source collection; see
[automated releases](RELEASE.md). The development reviews below remain
historical, not a new security or legal clearance.

Project-owned IPFire ThreatMap code is Copyright (c) 2026 raffe1234 and licensed under the GNU Affero General Public License, version 3 or (at your option) any later version (SPDX: AGPL-3.0-or-later). See [LICENSE](../LICENSE). The previous MIT notice is retained in [MIT-THROUGH-007.txt](MIT-THROUGH-007.txt) for code already released under that license; it is not an alternative license grant for new changes.

AGPL permits commercial use and sale. Distributors must comply with its corresponding-source requirements; operators of modified versions interacting with users over a network must prominently offer those users the corresponding source of their version at no charge (section 13). See https://www.gnu.org/licenses/agpl-3.0.html.

## Source offer

Docker builds package a snapshot of the project's source files, tests, build files, documentation and license notices at `/usr/share/threatmap/source.tar.gz`. The dashboard links to `GET /source`, which serves that fixed file. The link does not depend on the latest state of the upstream repository. The archive is built from the same source tree as the binary and does not include `.env`, Git metadata, runtime databases or logs. Keep private data out of source directories. Do not mount private data over the source archive. A direct Go build does not automatically package this archive; operators distributing or deploying modified builds must supply the actual corresponding source, not merely a link to unmodified upstream code.

## Third-party components

- Country flag artwork (`web/country-flags.svg`): Twemoji, copyright Twitter, Inc. and other contributors, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Source: https://github.com/twitter/twemoji, via Mozilla [twemoji-colr v0.7.0](https://github.com/mozilla/twemoji-colr) (visual design license: https://github.com/mozilla/twemoji-colr/blob/master/LICENSE.md). Converted from the local COLR/CPAL vector layers into SVG symbols, with bounds and coordinate transforms adapted for browser display. 258 region flags; no font or third-party code distributed. Artwork retains CC BY 4.0 and is not relicensed under AGPL.

- IPFire name: used to identify the supported firewall, not to imply affiliation. As of 012i the optional IPFire wordmark has been removed from the current source and container build. The Situation Room uses a configurable plain-text label instead. Earlier Git history and development images may still contain the original asset; deleting it now does not rewrite those copies.
- IPFire Location data: CC BY-SA 4.0, IPFire Project (https://location.ipfire.org/). The data license is unchanged. The database is fetched separately at runtime.
- libloc: LGPL-2.1-or-later, IPFire Project. The native container dynamically links the shared library; Debian package license notices are retained. From 012j.2 the library is built from the pinned upstream release with its Debian packaging. The exact source package (including its upstream test fixture under CC BY-SA 4.0) is retained separately in CI/build evidence, not in the runtime image. See [DISTRIBUTION.md](DISTRIBUTION.md) for retrieval and integrity checks.
- Natural Earth map geometry: public domain; see [MAP-DATA.md](MAP-DATA.md). This data retains its original status.
- IANA time zone database (2025b): public-domain representative country zone mapping from zone.tab, adapted with explicit representative cities; see https://www.iana.org/time-zones and [DEVELOPMENT.md](DEVELOPMENT.md). Browser time zone rules remain external to the bundled mapping.
- SQLite upstream core: public domain (https://www.sqlite.org/copyright.html). Dynamically linked system library; Debian packaging and patches have separate terms (see installed package copyright).
- Go: BSD-style license and bundled standard-library components with their own notices. From 012i the exact build toolchain's LICENSE, PATENTS, build metadata and standard-library notice files are installed under `/usr/share/threatmap/licenses/go/`. See https://go.dev/LICENSE.
- Debian runtime and other packaged components retain their own licenses. Package notices remain in `/usr/share/doc/<package>/copyright` and `/usr/share/common-licenses/`. From 012i, `/usr/share/threatmap/packages.tsv` records each installed binary package, version, source package, source version and architecture. The inventory is not itself a source bundle or complete SBOM.

The public local `/credits` page provides asset and software attribution without requiring Admin or making background external requests. The included archive covers ThreatMap's project source, not the complete corresponding source of all third-party packages. The public versioned release also includes the verified corresponding source collection with exact runtime dependency sources and build information. Preserve notices and replacement/relinking rights as applicable. The source checks and technical inventories are not a legal clearance.

## Immersive Skin artwork (016e)

The three original AI-generated decorative scenes in `web/skin-art` were
created for this project, not sourced from the reference photographs.
The scenes are used at Medium and Extreme styles. The bundled WebP assets and their provenance notes are included in the
project source archive and distributed with ThreatMap under AGPL-3.0-or-later
to the extent rights apply. No external asset requests or image generation
are required to run the application. See [ARTWORK.md](../web/skin-art/ARTWORK.md)
for creation details and exact file hashes.

## Documentation captures

The README, User Guide and screenshot gallery show project-maintainer
captures of the actual application using synthetic Demo data, explicitly
labelled aggregate Live data, or its display profile controls. They are documentation assets distributed with
the project; the underlying map, flags, satellite imagery and other artwork
retain their original terms and attribution. See
[the screenshot inventory](screenshots/README.md) for capture provenance,
encoding details and SHA-256 checksums. No new third-party scene or
external service is introduced by the gallery.

## Sentinel satellite imagery (fix21)

- Day surface: NASA Earth Observatory, Blue Marble: Next Generation with Topography, December 2004; Reto Stöckli, NASA Goddard Space Flight Center; https://science.nasa.gov/earth/earth-observatory/blue-marble-next-generation/base-topography/ — https://assets.science.nasa.gov/content/dam/science/esd/eo/images/bmng/bmng-topography/december/world.topo.200412.3x5400x2700.jpg
- Night lights: NASA Earth Observatory, Black Marble 2016 grayscale, Suomi NPP VIIRS, Miguel Román/NASA GSFC and Joshua Stevens; https://science.nasa.gov/earth/earth-observatory/earth-at-night/maps/ — https://assets.science.nasa.gov/content/dam/science/esd/eo/images/imagerecords/144000/144897/BlackMarble_2016_01deg_gray.jpg
- NASA imagery reuse and attribution: https://science.nasa.gov/earth/faq/ and https://www.nasa.gov/nasa-brand-center/images-and-media/. NASA imagery remains subject to its original rights and notices; no endorsement is implied.
- Cloud art: Solar System Scope, sample atmosphere (NASA-derived and artistically modified), https://solarsystemscope.com/textures/; source record https://commons.wikimedia.org/wiki/File:Solarsystemscope_texture_2k_earth_clouds.jpg, original https://upload.wikimedia.org/wikipedia/commons/e/ed/Solarsystemscope_texture_2k_earth_clouds.jpg. Creative Commons Attribution 4.0 International, https://creativecommons.org/licenses/by/4.0/. The three cloud layers retain CC BY 4.0. No claim of current cloud observations.

All layers have been resized, reprojected and color/alpha-adjusted for display. The source archive includes the generated layers, SHA-256 manifest and offline preparation code. Asset generation is a maintainer task; installed users do not download imagery from external sites. No NASA or Solar System Scope endorsement is implied.

## 012i distribution review (development)

The 012h.2-fix1 linux/amd64 test image archive was inspected against Git commit `6ecf45b`. Its embedded source archive matched all 106 tracked files byte for byte, and contained no extra files. The image configuration digest was `sha256:612dd53a762d05ffb9ad11823fce7da4601589d73a253343944df2628878ebbf`. The Go 1.26.12 executable declared no external Go modules and dynamically required libloc, SQLite and libc. The image had 82 installed Debian-format packages, including libloc1 0.9.20-2.build-68.1 and libsqlite3-0 3.46.1-7+deb13u2. The Go notices were missing in that image; 012i adds the build-toolchain notices and a per-image package inventory. These observations describe that inspected image only, not future builds or platforms.

The original day, night and cloud JPEGs in the maintainer's offline asset directory matched the recorded SHA-256 digests in the satellite manifest. The nine derived WebP layers are checked by the existing asset test. Exact upstream Natural Earth fixture revision remains unrecorded (see MAP-DATA.md). Twemoji provenance is recorded above; retain the artwork-specific attribution and changes. The synthetic Demo country mix is assigned locally, not imported from a threat ranking.

**Open release checks (012j and release review):**

- Preserve the exact build inputs (including toolchain and base image versions/digests, architecture, build instructions and package versions) and establish a reliable way to provide the applicable corresponding source for each distributed binary, not just links to current upstream trees. Confirm package-specific source, notices and replacement/relinking obligations, including libloc, Debian packaging/patches and other copyleft dependencies. Verify against each intended image/platform before public binary publication.
- Verify availability of the matching original upstream flag source and Natural Earth fixture revision where recoverable; preserve recorded provenance and transformation details.
- Recheck imagery reuse guidance and original credits for the intended public distribution and promotional use. NASA guidance is not a blanket license for all imagery or third-party material. The bundled static cloud art remains CC BY 4.0.
- Retain the IPFire Location attribution and data license when redistributing data or derived datasets as applicable; the database itself is not shipped with the current image.
- Review historical public copies of the retired wordmark separately if necessary; no Git history rewrite is performed by this patch.

This is a technical inventory and attribution review of a development preview, not a legal clearance or approval for public binary release.

## 012j distribution evidence

Native amd64 and arm64 test builds now record the source revision (or unknown for local builds), base references, build and runtime package inventories, and file hashes. The project archive is normalized and verified in CI. The disposable APT source availability audit checks exact runtime source package versions; the optional maintainer collector attempts verified downloads. Missing or unavailable sources and unresolved material vulnerability findings remain release blockers. The complete necessary source collection, matching Go source, exact package/build inputs and rights review must still be retained for each release image. No registry publication takes place. See [DISTRIBUTION.md](DISTRIBUTION.md).

## 012k build-input and asset review (development)

This is a technical review of the preserved 012j.2 NAS image and the
012j.2-fix1 native CI evidence, not clearance for publication or a new
candidate. The old image includes superseded binaries in its base layer
(see [DISTRIBUTION.md](DISTRIBUTION.md)); 012k changes the final image to
a single runtime filesystem layer so its installed inventory better
matches the distributed contents. It does not erase historical images.

### Packages and build materials

The preserved AMD64 and ARM64 build inventories contain 302 and 303
binary-package rows respectively (180 and 181 unique source/version pairs).
There are 57 runtime source/version pairs in each; all are included in
both build inventories. The build-only difference is 123 and 124 pairs,
respectively; the additional ARM64 source is binutils-gold. The union
of 181 build source/version pairs was checked against the maintainer's
cached Debian source indexes on 2026-12-18: 180 were present and libloc
was separately retained and verified. This is historical evidence, not
proof that those exact versions are still indexed at release time.
The 57 runtime source packages and official Go 1.26.12 source archive
were downloaded and verified on the build host, with a retained backup.
All 82 installed runtime package names in the inspected AMD64 image
had nonempty Debian copyright files that could be hashed (including shared documentation links).

The [AGPLv3](https://www.gnu.org/licenses/agpl-3.0.html) corresponding
source definition in section 1 includes necessary build/installation
scripts and related sources, but distinguishes unmodified general-purpose
tools and system libraries from the work's corresponding source. This
distinction is not a blanket exemption for other packages distributed
inside an image. Apply each distributed package's license separately.
In particular:

- Preserve exact ThreatMap source, Dockerfile, libloc preparation script,
  project and third-party notices, exact libloc package source and its
  original upstream archive, Debian packaging/patches and build inputs.
- Preserve the exact Go source and its notices, native SQLite and libc
  source (including headers), linked libraries and any applicable runtime
  support code. GCC runtime components have their own licensing and
  [runtime library exception](https://gcc.gnu.org/onlinedocs/libstdc%2B%2B/manual/license.html);
  do not apply the exception indiscriminately to other files.
- Keep the build inventory and base/platform digests, including compiler,
  linker (binutils), Linux headers, make, autoconf, packaging and libloc
  build/test dependencies. These are separately identifiable. The actual
  compiler, test tools and ancillary build tools are not shipped in the
  final runtime image. Preserve necessary material in the build recipe
  and exact version records; verify source availability and any applicable
  obligations for them. If a necessary input is missing, resolve it before
  approval rather than silently substituting versions.
- The [LGPL 2.1](https://www.gnu.org/licenses/old-licenses/lgpl-2.1.html)
  library distribution and combined-work terms (including sections 4 and
  6) require appropriate notices, matching library source and appropriate
  means to modify/relink or replace the shared library, as applicable.
  ThreatMap links libloc dynamically and the full project build recipe is
  included. The normal read-only runtime does not prevent the operator
  from building a replacement image or mounting an interface-compatible
  library over the actual installed library file. Do not impose restrictions
  on debugging or replacement permitted by the library license. Native CI
  exercises a read-only mount of a byte-identical compatible shared object
  at its recorded library path with a real signed GeoIP lookup. This
  demonstrates the mount mechanism, not compatibility with arbitrary
  modified libraries.
- For a replacement, determine the actual library file from
  `/usr/share/threatmap/libloc-library-SHA256SUMS` in the exact image.
  Build a compatible library for the same architecture and SONAME from
  the matching sources, then use a read-only file bind mount targeting
  that file with the normal container options, or rebuild the image from
  the modified source and packaging. Do not treat a modified image as the
  original verified image; its original file hashes no longer attest to
  the replacement. Provide the modified version's corresponding source
  when required. Never disable database signature verification for this.

### Asset evidence

The existing local credits identify the adapted artwork, including
license links and changes. The following checks were performed on
2026-12-18:

- [Natural Earth terms](https://www.naturalearthdata.com/about/terms-of-use/)
  identify its vector/raster data as public domain. The bundled geometry
  origin is the pyogrio fixture described in [MAP-DATA.md](MAP-DATA.md).
  The exact upstream geometry revision remains unrecorded; do not claim
  reproducibility from an arbitrarily downloaded modern dataset.
- [Mozilla twemoji-colr v0.7.0 release](https://github.com/mozilla/twemoji-colr/releases/tag/v0.7.0)
  identifies the Twemoji 14 repertoire (tag commit prefix `c0460fd`);
  its [visual-design license](https://github.com/mozilla/twemoji-colr/blob/master/LICENSE.md)
  identifies CC BY 4.0. The transformed SVG artwork is attributed and
  retains CC BY 4.0. The original exact local font bytes and conversion
  input hash could not be independently recovered in this review. No
  claim of byte-for-byte regeneration is made.
- The original local day, night and cloud JPEGs matched all three input
  hashes in `web/satellite/manifest.json`. The two NASA source pages
  identify the Blue Marble and Black Marble maps. NASA's
  [Earth science reuse FAQ](https://science.nasa.gov/earth/faq/) and
  [media guidelines](https://www.nasa.gov/nasa-brand-center/images-and-media/)
  describe reuse with acknowledgment and exceptions for protected
  third-party material, and prohibit implying endorsement. Retain the
  original credits, do not use NASA insignia and treat promotional use
  separately from factual visualizations.
- The [Wikimedia Commons cloud file record](https://commons.wikimedia.org/wiki/File:Solarsystemscope_texture_2k_earth_clouds.jpg)
  identifies Solar System Scope and CC BY 4.0. Retain its license link,
  creator credit and indication of changes; the nine derived textures
  remain identified in their manifest and credits. The archived original
  images are maintainer build materials, not extra runtime files.

Retain the original asset files where available, including their recorded
hashes, and review the exact candidate's media and source offer. If unresolved
provenance prevents a confident rights decision, recover the matching input
or replace the affected asset in a separate reviewed patch. No additional
third-party branding, remote asset loading or data files are introduced here.
The retained source collection and package notice checks do not substitute
for a final per-component license decision or a durable public source offer.

## Published version-specific source downloads

For any publicly distributed version, see
[GitHub Releases](https://github.com/raffe1234/ipfire-threatmap/releases)
for the corresponding source collection, `release.json`, exact index and
`SHA256SUMS`. These identify the specific binary index and native manifests;
the current main branch and the image's embedded project archive alone
are not the complete release source collection. Only use the downloads
for the exact version and source revision of the published binary.
