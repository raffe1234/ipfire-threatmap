# Licensing and source distribution

Project-owned IPFire ThreatMap code is Copyright (c) 2026 raffe1234 and licensed under the GNU Affero General Public License, version 3 or (at your option) any later version (SPDX: AGPL-3.0-or-later). See [LICENSE](../LICENSE). The previous MIT notice is retained in [MIT-THROUGH-007.txt](MIT-THROUGH-007.txt) for code already released under that license; it is not an alternative license grant for new changes.

AGPL permits commercial use and sale. Distributors must comply with its corresponding-source requirements; operators of modified versions interacting with users over a network must prominently offer those users the corresponding source of their version at no charge (section 13). See https://www.gnu.org/licenses/agpl-3.0.html.

## Source offer

Docker builds package a snapshot of the project's source files, tests, build files, documentation and license notices at `/usr/share/threatmap/source.tar.gz`. The dashboard links to `GET /source`, which serves that fixed file. The link does not depend on the latest state of the upstream repository. The archive is built from the same source tree as the binary and does not include `.env`, Git metadata, runtime databases or logs. Keep private data out of source directories. Do not mount private data over the source archive. A direct Go build does not automatically package this archive; operators distributing or deploying modified builds must supply the actual corresponding source, not merely a link to unmodified upstream code.

## Third-party components

- Country flag artwork (`web/country-flags.svg`): Twemoji, copyright Twitter, Inc. and other contributors, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Source: https://github.com/twitter/twemoji, via Mozilla [twemoji-colr v0.7.0](https://github.com/mozilla/twemoji-colr) (visual design license: https://github.com/mozilla/twemoji-colr/blob/master/LICENSE.md). Converted from the local COLR/CPAL vector layers into SVG symbols, with bounds and coordinate transforms adapted for browser display. 258 region flags; no font or third-party code distributed. Artwork retains CC BY 4.0 and is not relicensed under AGPL.

- IPFire inverted wordmark (`web/ipfire-logo-inverted.svg`): IPFire Project branding asset, unmodified, from https://www.ipfire.org/docs/press/branding. Not relicensed under AGPL. Optional display for development evaluation; confirm redistribution permission before public release or publication of this asset. The project is independent, not an official IPFire product.
- IPFire Location data: CC BY-SA 4.0, IPFire Project (https://location.ipfire.org/). The data license is unchanged. The database is fetched separately at runtime.
- libloc: LGPL-2.1-or-later, IPFire Project. The native container dynamically links the shared library; Debian package license notices are retained. The source and packaging information are available through https://www.ipfire.org/location/install.
- Natural Earth map geometry: public domain; see [MAP-DATA.md](MAP-DATA.md). This data retains its original status.
- SQLite: public domain (https://www.sqlite.org/copyright.html). Dynamically linked system library.
- Debian runtime and other packaged components retain their own licenses.

The included archive covers ThreatMap's project source, not the complete corresponding source of all third-party packages. Before public image distribution (GHCR or otherwise), review AGPL/LGPL and other package-specific obligations, provide the exact necessary dependency source and build information, and preserve notices and replacement/relinking rights as applicable. This is a development preview, not a complete distribution-compliance audit.
