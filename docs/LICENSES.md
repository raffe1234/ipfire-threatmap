# Licensing and source distribution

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

The public local `/credits` page provides asset and software attribution without requiring Admin or making background external requests. The included archive covers ThreatMap's project source, not the complete corresponding source of all third-party packages. Before public image distribution (GHCR or otherwise), review AGPL/LGPL and other package-specific obligations, provide the exact necessary dependency source and build information, and preserve notices and replacement/relinking rights as applicable. This is a development preview, not a complete distribution-compliance audit.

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
