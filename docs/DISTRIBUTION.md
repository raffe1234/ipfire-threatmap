# Distribution and historical preparation

**Current workflow:** versioned public releases have been published since 1.0.0. For current releases, see [automated releases](RELEASE.md). The historical steps below describe development and the first launch; their manual risk-approval requirements are superseded by the 013b advisory scan policy. Valid scan evidence, native test results, exact corresponding source and verified distribution remain required.

At the beginning of distribution preparation, ThreatMap was not yet a published container product. Patch 012j prepares and tests two native Linux builds; it does not push an image, create a release, tag a version, or establish platform support beyond verified tests. The published Git repository was the source-build installation method during this preparation phase.

## Native test matrix

CI resolves the multi-platform index digests for the official Go and Debian bases once, before both native jobs. It builds and runs on GitHub-hosted Linux x86-64 and ARM64 runners, not QEMU. Each job runs the existing Go, JavaScript, Compose, configuration, receiver, isolation, persistent SQLite history, signed IPFire Location and managed database tests. It checks the actual runner and image architectures, runtime user, entrypoint, project source archive, licensing notices and the exact libloc and SQLite library versions against the build-stage inventory. ARMv7 and Raspberry Pi devices are not tested by this matrix.

The runtime and test images are built separately, using the same resolved base references and Docker build cache. Ordinary main CI performs no registry login or push; release and retention jobs use the established staging workflow. Ordinary CI uses read-only repository permissions and commit-pinned actions. The scanner is run against a saved local image archive, not given the Docker socket. Only the evidence artifacts (not the image or a live database) are uploaded to Actions.

## Identifying a build

The Dockerfile accepts these build arguments:

| Argument | Local default | CI |
| --- | --- | --- |
| `GO_BASE_IMAGE` | `golang:1.26-trixie` | Multi-platform index digest |
| `RUNTIME_BASE_IMAGE` | `debian:trixie-slim` | Multi-platform index digest |
| `SOURCE_REVISION` | `unknown` | Checked-out full Git commit |
| `IMAGE_VERSION` | `1.20.6-dev` | Development version or explicit preflight candidate |

Do not label a modified or uncommitted source tree with a clean commit hash. The archive is authoritative for the actual project files in a local build. Build arguments containing base references must be exact immutable references for release builds; a tag alone is not a recorded digest.

The following files are stored under `/usr/share/threatmap/` in every runtime image:

- `source.tar.gz`: project files, tests, build and installation instructions and license notices, independently checked against the Git tree in CI. The archive uses sorted paths within directories, fixed mtime and owner/group, normalized write permissions and gzip without a timestamp. This normalizes source-archive metadata; the archive changes when the source bytes change. CI rebuilds the archive from its extracted contents using the same build tools and compares it byte for byte. `/source` serves the same bytes.
- `build-info.tsv`: product version, development patch, source revision, SHA-256 of the exact project archive, build and runtime base references, and native platform. The OCI source, version and revision labels agree with the executable and inventory. The custom project-license label describes the application; third-party notices and licenses remain separate.
- `build-packages.tsv` and `packages.tsv`: installed build-stage and runtime binary packages, binary version, source package, source version, architecture. These are inventories, not source bundles.
- `licenses/go/build.txt`: the executable's Go toolchain and build metadata. The Go and runtime package license notices remain in the image.
- `libloc-build-metadata.txt` and `libloc-runtime-metadata.txt`: the pinned source URL, upstream and local package version, architecture and hashes of the actual native packages built from source, including the identical library package installed in both stages.
- `libloc-source-SHA256SUMS`: hashes of the exact corresponding Debian source package files, retained in the build stage and CI evidence. `libloc-library-SHA256SUMS`: hashes of the installed shared object and public database verification key, checked in both stages.
- `SHA256SUMS`: checksums of the application executable, project archive, project license, inventories, build information, libloc metadata and Go build report. These allow integrity checks of these specific files; they are not a signature or independent authenticity proof.

Run these against the exact image you intend to examine:

```sh
docker run --rm --network none --read-only ipfire-threatmap:local --version
docker run --rm --network none --read-only --entrypoint /bin/cat ipfire-threatmap:local /usr/share/threatmap/build-info.tsv
docker run --rm --network none --read-only --entrypoint /bin/sh ipfire-threatmap:local -ec 'cd /usr/share/threatmap && sha256sum -c SHA256SUMS'
```

Builds resolve APT packages from the current signed repositories. Since 012j.1 both stages also refresh already installed Debian base packages via an upgrade before installing required dependencies, without allowing removals. APT layer cache can keep previously resolved versions: a new candidate security review needs fresh APT layers, even if the base digest did not change. The source-built libloc binary package and installed shared object must match the build stage exactly; SQLite runtime versions must also match. Debian package updates, Go toolchain updates, dependency source availability, compiler and image layer metadata can change between runs. Even pinned base references do not imply bit-identical executable or Docker images: exact package inventories and source bytes must be retained, and later release reproduction requires retained package artifacts or suitable immutable snapshots. The local mutable defaults are intentional; test and release candidates must be identified separately.

## Per-platform evidence

Each successful CI run retains a `distribution-evidence-linux-amd64` and `distribution-evidence-linux-arm64` Actions artifact for 30 days. They include the project archive, SHA-256 manifest, build and runtime inventories, Go information, base and scanner indexes with selected platform manifest digests, local image inspection record and scanner report. The saved image tar's SHA-256 identifies what the scanner examined; the tar itself is not uploaded. Artifacts from a failed run may be incomplete. No GHCR manifest or published image digest exists for these local builds.

The Trivy scan uses a versioned scanner image resolved to a digest and its current vulnerability database. The DB metadata and file SHA-256 are retained with the report. The report includes all severities, unfixed findings and detected packages. Scanner errors fail the test job. Vulnerability findings are reported rather than silently filtered; HIGH and CRITICAL findings generate workflow warnings, including a separate warning when a fix is reported. The `vulnerability-review.tsv` artifact counts package-level findings, unique vulnerability IDs, findings with reported fixed versions and unique IDs with reported fixed versions per severity. Unknown severity is retained; unique counts are not added across severities as a risk score. A successful development test run is not a security clearance. Review all material findings and scanner coverage per architecture before release, including libraries from third-party APT repositories whose advisories may not be represented in the scanner database. A report containing no findings is not proof of absence of vulnerabilities.

The disposable source-audit container enables source indexes using the same signed APT repositories as the runtime image. It reports exact source package/version pairs as `indexed`, `retained` (the local libloc source package verified against the image manifest) or `missing`, without downloading other package sources. If the audit cannot run, the artifact says `unavailable`. Missing or unavailable is a release blocker, not a functional-test failure. Index presence is evidence of current availability, not durable source retention or proof of licensing compliance.

As a preliminary check, the actual 012i-fix1 amd64 image used on the maintainer's NAS (configuration digest `sha256:687c9e868ed247b02f4df598672e3d96aae391bd348143257c386abbb84cf684`) contained all 109 project files matching commit `8ccb8fe`, and 82 installed packages mapping to 57 distinct source package/version pairs. The maintainer's Debian host's existing local APT source indexes contained 56 of those pairs; the exact IPFire libloc source `0.9.20-2.build-68.1` was not in those cached indexes. This is not a check of the signed IPFire repository source index and does not establish that the source is unavailable upstream. The new per-image audit is intended to check the actual configured repositories.

## 012j audit baseline and follow-up

Native CI run [47](https://github.com/raffe1234/ipfire-threatmap/actions/runs/50285617094), revision `e9015c9db6533b3bb160d91e142f61057059efc5`, produced identical vulnerability findings on amd64 and arm64: 0 CRITICAL, 53 HIGH (16 unique IDs), 76 MEDIUM, 73 LOW, and 18 UNKNOWN package-level findings per image. The two artifacts matched the published artifact SHA-256s, both contained the same 113 tracked project files, and the scanner found no Go binary vulnerabilities. There were 21 findings with reported fixes (11 distinct IDs), including five HIGH records (three distinct IDs) in glibc, libzstd and shadow. The current Debian security tracker confirmed fixes for [glibc](https://security-tracker.debian.org/tracker/CVE-2026-136270), [libzstd](https://security-tracker.debian.org/tracker/CVE-2026-124851) and [shadow](https://security-tracker.debian.org/tracker/CVE-2026-150246). These counts and versions describe the December 18, 2026 scan, not subsequent builds.

012j.1 addresses available package upgrades and reduces SQLite attack surface without changing the database schema. ThreatMap uses fixed queries with bound data and private history files, and does not expose a SQL console, full-text-search tables, session changesets or database upload. The runtime does not install the SQLite command-line shell. Review unfixed SQLite findings (including malformed database and WAL files) using the [Debian tracker](https://security-tracker.debian.org/tracker/source-package/sqlite3) and [SQLite guidance](https://www.sqlite.org/security.html); defensive mode and trusted-schema restrictions reduce exposure but do not fix library CVEs. Other material findings, including unknown severity and third-party scanner coverage, still require review against the actual installed packages, reachable functionality and supported deployment modes. Do not suppress or automatically waive the remaining findings.

Both 012j native source audits found 56 of 57 runtime source package/version pairs in the configured indexes. The only missing pair was IPFire `libloc 0.9.20-2.build-70.1`; the log showed the IPFire repository InRelease but no retrieved IPFire Sources index. This is a confirmed gap in the checked indexes, not proof that the upstream project has lost the source. IPFire offers the upstream release archive and Git repository at [IPFire Location](https://www.ipfire.org/location/install); a release tag alone does not establish correspondence to the master repository's exact binary build. Do not substitute a different build or mark the source audit complete. Use the retained package metadata from the next candidate build to request or identify its exact source revision, Debian packaging/patches and build inputs from IPFire, and preserve the matching source files with verified provenance. If that cannot be established, evaluate a verified tagged-source or source-package build in a separate tested step; the publication gate stays closed. Source collection for all other required dependency versions remains necessary.

## 012j.2: libloc from pinned upstream source

IPFire publishes the [0.9.20 release archive](https://source.ipfire.org/source-2.x/libloc-0.9.20.tar.gz). Its SHA-256 recorded from the maintainer's HTTPS download is `222260d6f900dcec736671011037904e25be615df870b16a3163829be9432de0`. The archive contains the library, tests, Debian packaging, license notices and upstream database fixture. The archive's public signing key matches the key in the previously inspected 012j.1 image. The hash pins the downloaded bytes; it is not an independent upstream signature verification.

`tools/build-libloc.sh` verifies that hash before extracting and creates a Debian source package from the unmodified upstream tarball plus its original Debian packaging, adding only a local rebuild changelog entry (`0.9.20-1+threatmap1`). It compiles from the extracted source package using signed Debian stable build dependencies and the upstream Debian rules, including their tests. The build and runtime stages install the same actual native library package. The build stage retains the source package, `.buildinfo` and `.changes`; native CI exports them to the per-platform evidence and checks their correspondence to the final image. The runtime has no source-built Python/Lua/Perl binding, CLI, upstream APT repository, compiler or test database. SQLite and the signed managed GeoIP flow are unchanged.

This solves the specific moving-master source traceability problem by changing the binary we build, not by accepting an unverified source for the previous binary. Patch numbering and the local package revision identify the build; the local version is not a Debian or IPFire security update. Review upstream releases/advisories explicitly, because an OS vulnerability scanner may not cover this locally built library. The other release gates remain in place.

To preserve the source materials for a local build, extract from the exact test image built alongside the runtime image. Run on the Docker build host, from the project directory (replace the development tag only when building a different candidate):

```sh
mkdir -p distribution-evidence/libloc
docker run --rm --network none --read-only --entrypoint /bin/tar threatmap-native-test:012j.2 -C /libloc-evidence -cf - . | tar -xf - -C distribution-evidence/libloc
docker run --rm --network none --read-only --entrypoint /bin/cat ipfire-threatmap-threatmap:012j.2 /usr/share/threatmap/libloc-source-SHA256SUMS > distribution-evidence/libloc-source-SHA256SUMS
sh tools/dependency-sources.sh verify-libloc "$PWD/distribution-evidence/libloc/source" "$PWD/distribution-evidence/libloc-source-SHA256SUMS" 0.9.20-1+threatmap1
```

Keep these materials with their exact candidate image, not just the transient CI run. The upstream fixture is part of the unmodified corresponding source archive with its own data license; it is not copied into the runtime filesystem or used for normal GeoIP lookups. A successful availability audit is not a complete dependency-source collection or legal clearance.

## Collect corresponding third-party sources before publication

Preserve the exact candidate image, its inventories, immutable base references, image identity, project source archive and license notices. Preserve the relevant source packages and build materials alongside them. The maintainer can attempt to download the exact installed runtime source versions into a fresh local directory using the candidate image; this is a development/maintainer task, not part of normal operation:

```sh
mkdir dependency-sources
docker run --rm --user 0:0 --security-opt no-new-privileges:true \
  --entrypoint /bin/sh \
  -v "$PWD/tools/dependency-sources.sh:/audit.sh:ro" \
  -v "$PWD/dependency-sources:/sources" \
  -v "$PWD/distribution-evidence/libloc/source:/libloc-source:ro" \
  ipfire-threatmap:local /audit.sh download /sources
```

This disposable container changes its own APT source configuration, requests authenticated source indexes and downloads exact versions with APT verification, and copies the retained libloc source-package files only after verifying them against the candidate image manifest. Each downloaded source package has a separate directory and SHA-256 manifest; an unavailable version or failed download prevents successful collection. The output may be large and is not included in the running image. Use a fresh directory; inspect any incomplete output before retrying. Do not mount private or system directories into it. If current indexes do not hold the matching packages, obtain the exact source through the original provider or a trusted package snapshot and validate its provenance; do not substitute a newer version. The local libloc source package must be present and match the exact candidate image; no source is substituted for a missing version. The collector does not resolve every redistribution or corresponding-source obligation.

For Go, preserve the matching version's upstream source archive and verified release checksum (see https://go.dev/dl/); compare with the recorded toolchain in `licenses/go/build.txt`. Review the build-stage package inventory for necessary build inputs, including patches and compiler/linker materials, and confirm any copyleft requirements and replacement/relinking rights. Keep these records with the exact distributed image/manifest, not only a transient CI run. The project archive and APT inventories alone do not satisfy all third-party requirements. See [LICENSES.md](LICENSES.md) for asset provenance and unresolved rights questions.

## 012j.3: review and offline preservation

See [SECURITY-REVIEW.md](SECURITY-REVIEW.md) for all 99 distinct findings from
the green 012j.2-fix1 native run, including residual risks. This maintenance
patch does not change application behavior or the runtime patch identifier;
the existing tested 012j.2 image need not be redeployed just to collect sources.
A subsequent actual release candidate needs fresh evidence and its own review.

Store the exact image's inventory and libloc source manifest with the source
collection. Download to a fresh directory on a Linux build host with
sufficient free space (Debian version strings may contain colons, which
some SMB clients disallow in path components). Preserve the collector's
exit status and report. After collecting, verify offline with:

```sh
sh tools/dependency-sources.sh verify /path/to/collected-sources /path/to/packages.tsv /path/to/libloc-source-SHA256SUMS
```

This checks each distinct inventoried source package and version, requires
exactly one matching descriptor and all its SHA-256 payload files, verifies
the per-package manifest against the descriptor and file contents, and compares
libloc against the image's independent manifest. It fails on missing,
inconsistent, altered, unexpected files within a required package directory,
or incomplete packages. It checks only the inventoried pairs, not unrelated
directories. It does not authenticate a self-consistent replaced Debian
package: that provenance comes from authenticated APT indexes and trusted
retention of the original evidence. Retain the report, inventory, original
CI ZIPs, image identity, exact source collection and Go archive together
outside the repository; hash the final archive before copying/backing it up.

For the reviewed candidate, the recorded Go version is 1.26.12 on both
architectures. The [official Go downloads page](https://go.dev/dl/) lists
`go1.26.12.src.tar.gz` with SHA-256
`7ba849c2d7d0c485c79be44670a3693106e6c16adb373d8d50f92f5bd1003c01`.
Retrieve and verify the actual archive; the checksum alone is not the source.
The same native CI run has 57 distinct runtime source/version pairs on both
architectures (56 Debian, one retained libloc). Compare candidate inventories
before sharing a source collection across architectures. This runtime-source
collection does not include every build-stage dependency or satisfy all
corresponding-source, notices, provenance or other license obligations by
itself.

## 012k: only the delivered filesystem is distributed

A final installed-package inventory can miss bytes in older OCI layers.
Inspection of the saved 012j.2 NAS amd64 image
(configuration digest `sha256:3a2a1a0cf5eb854385c9787f2f028573a4c63457562ea9d963b63c8d18fec006`)
found 78 installed packages in the base layer and 82 in the final package
database. Seven binary packages had been upgraded between those layers,
including libc6/libc-bin, libssl3t64/openssl-provider-legacy, libzstd1,
login.defs and passwd. The previous source versions (glibc
2.41-12+deb13u5, openssl 3.5.9-1~deb13u1, libzstd
1.5.7+dfsg-1 and shadow 1:4.17.4-2) remained in the original base
layer; the final-image runtime inventory did not enumerate those old
versions. Do not treat the 012j.3 runtime-source collection as covering
all bytes of that older, layered development image.

From 012k the Debian runtime is prepared in a named intermediate stage.
The final scratch stage copies its complete final filesystem in one layer
and re-establishes the runtime metadata. This is still a Debian-based
CGO application with dynamic libraries, shell, APT, certificates, xz,
copyright notices and the package database; it is not a statically linked
scratch binary. Source archive, UID/GID, directory ownership/modes and
read-only operation must remain intact. CI requires one root filesystem
layer and verifies the native runtime, signed GeoIP, private volume
ownership, complete source snapshot and package notices before accepting
the build. The local Docker cache may retain earlier stages; those stages
are not part of the final image. Do not publish intermediate build/test
images or old development images as release artifacts.

Native CI now also records:

- `package-notices.tsv`: the exact copyright-file hash for every installed
  runtime binary package (shared Debian documentation directories are
  permitted; missing or empty notices fail the job). This is an integrity
  and presence check, not an automated interpretation of license terms.
- `build-source-availability.tsv`, `build-source-availability.log` and
  `build-source-audit-status.txt`: the distinct exact source package/version
  pairs in the build stage, using its own authenticated APT indexes and
  internally retained libloc source.
- `build-only-source-pairs.tsv`: differences between the build and runtime
  source/version sets. Missing build inputs require review before release;
  not every installed build-only package is a distributed component or
  legally required corresponding source.

To run the build-stage audit on the build host, using the matching
native test image:

```sh
docker run --rm --user 0:0 --security-opt no-new-privileges:true \
  --entrypoint /bin/sh threatmap-native-test:012k \
  /src/tools/dependency-sources.sh check-build
```

The optional `download-build OUTPUT_DIRECTORY` mode collects those exact
source packages into a fresh mounted directory in the same manner as
the runtime collector. Verify the resulting collection offline with
`verify` and the matching `build-packages.tsv` and libloc source manifest.
This can be substantially larger than the runtime collection. Assess what
is necessary for the release, rather than automatically distributing a
build stage containing unrelated tooling. Preserve the original build
recipe, toolchain version, native builds, base image digests, exact
inventories and any relevant required sources or immutable package
snapshots. An availability check is not a guarantee of later retrieval.

### Retain and compare the candidate

The maintainer's 012j.2 evidence collection verified all 57 runtime
source/version pairs plus Go 1.26.12. It is a useful local archive,
not approval of 012k or any later candidate. Compare exact source pairs
and libloc manifest to a new candidate; reuse only unchanged source
packages, verify the full candidate collection, collect changed or
missing versions, and verify its actual Go toolchain. Retain the exact
candidate OCI manifests/image digests, binary archives and per-platform
evidence for the intended distribution; rebuilding after the review
requires a new review. A saved Docker archive hash is not a registry
manifest digest.

For a final release, provide a durable matching source download next
to the image (not just a CI artifact with 30-day retention or a link
to main). Keep per-platform immutable identity, checksums, approved
source materials and a reviewed security report. Use versioned releases,
no automatically published development tags, and never distribute a
copy of a test container with mounted user data. The separate GHCR
workflow and exact publishing/availability mechanism remain a later
explicit decision; current pushes and manual CI runs cannot publish.
See [LICENSES.md](LICENSES.md) for the build-input and rights review.

## Manual registry rehearsal (012l)

In GitHub Actions, choose **Release preflight (no publication)**, select
the main branch and enter a candidate version such as `1.0.0-rc.1`.
The version is embedded in the binary, OCI image label and temporary registry tag, not a Git tag or a release. This applies from 012p; the 012l evidence below predates embedded versions. Ordinary main pushes and ordinary manual CI do not
perform this transfer. The preflight uses the full native CI test and scan
workflow at the same commit, with the same base and scanner indexes across
both architectures. Each runner also resolves the same pinned registry index.

After successful tests and the image scan, the runner verifies that the
saved scan archive contains the same image config digest as the tested
image, then transfers this exact image (no rebuild) into a temporary registry
bound to 127.0.0.1. It retrieves the manifest by tag and digest, independently
checks the raw config and compressed layer bytes and sizes, pulls by digest
and runs the packaged checksum verification. The local Docker daemon may
reuse layers on pull; checking the registry blob separately avoids relying
on that cache. The temporary registry is removed afterwards. The workflow
has read-only repository permissions, no package-write permission and no
GHCR authentication. It does not publish a ThreatMap image externally.

The per-platform evidence additionally includes:

- `registry-manifest.json` and `registry-config.json`: exact JSON bytes
  returned by the local registry.
- `registry-receipt.json`: corresponding manifest/config digests, candidate
  version, revision, architecture, registry input and scan archive SHA-256.

The final job reads both native artifacts from the same workflow run and
checks the receipts, manifest/config digests, platform, binary/OCI/TSV version and source
revision, shared development patch, shared inputs and identical project source. From 012p, it also compares the recorded source SHA-256 with the actual retained archive and the CLI output (`version.txt`). `release-preflight-index`
contains the offline OCI index or Docker manifest list and its checksum.
It is an index plan, not an index stored in a registry. Both registry
instances are separate and temporary; their image blobs and scan archives
are not uploaded as artifacts. The plan cannot be pulled from GHCR or used
as proof that a future independently rebuilt image has the same digest.

A green preflight confirms the rehearsal only. Missing source versions,
incomplete retained sources and material vulnerability findings still
require review before release. A real release must preserve the exact
reviewed image blobs and corresponding source, and demonstrate that the
published index resolves to those same manifests. The publication workflow
and permission change require separate explicit approval.

## Verified development rehearsal (012l)

Evidence recorded on 2026-12-18; this is not approval of a public binary.
The [manual preflight run 50320859124](https://github.com/raffe1234/ipfire-threatmap/actions/runs/50320859124)
used revision `79ea58209636e83d60b60e3b5d2cd7a91a25ea32` and the rehearsal
label `0.1.0-rc.1`. Both native runner tests and registry round trips
passed. The downloaded ZIP files matched the run's artifact SHA-256 values:

| Artifact | SHA-256 |
| --- | --- |
| linux/amd64 evidence | `45d517c9ac041aa11720860cead50073622595c42c80820835dff17462892828` |
| linux/arm64 evidence | `e12851e38a6a96a76746bccc5e04176611004f4c362a68df8c75c9cc328f54c8` |
| Offline index evidence | `a324b3271f5807529640e811c81554e9f285561204bcc4f662b73e3255c8ad48` |

The downloaded two-platform index was independently regenerated from the
native receipts and matched byte for byte
(SHA-256 `3d48178c2fd73f49ec5519b37137f6e548e2f5b87a18d4791b0c55f8ff74c9f5`).
Both project source archives matched all 120 files in the clean checkout.
The prior retained source collection was successfully reverified against
each architecture's exact 57 runtime source/version pairs and retained
libloc manifest. The Go source archive matches the recorded Go 1.26.12
toolchain. The build source audits were indexed-or-retained on both
architectures (123/124 build-only pairs on amd64/arm64 respectively);
this does not mean every build source has been downloaded. See the
[security review update](SECURITY-REVIEW.md#012l-preflight-delta).

Practical verification on Linux amd64 used a fresh Git clone and Docker
Compose 2.26.1 on Debian 13:

- Configuration checked and the stock service built successfully using
  the same resolved base indexes as the CI rehearsal. All three named
  volumes were created automatically. The missing GeoIP database was
  downloaded in seven seconds in this test, then its signature and IPv4/
  IPv6 lookups were verified. No manual data-directory setup was needed.
- HTTP health, Admin-controlled Demo and Live UDP ingestion were checked.
  The Live test used a loopback synthetic syslog datagram from inside the
  container: this verifies parsing and storage, not external sender
  preservation on every Docker network. Separately, the existing QNAP
  amd64 test received actual IPFire syslog and passed health, GeoIP and
  all eleven packaged checksum checks (steady sample: 0.22% CPU, 25.79 MiB).
- A stopped Compose instance was backed up (about 40 MiB, config plus all
  three data directories), checksums verified and restored to new local
  named volumes. The offline archive comparison passed. The archive had
  directory mode 0700, database mode 0600 and UID/GID 65532; the original
  volumes were retained. Recovery started with one saved synthetic Live
  record and 13 Demo records, no pending writes or write errors, and no
  container restart. The immediate HTTP request before readiness was
  retried after startup.
- On the restored volumes, 012k opened both histories, saved a second
  synthetic Live record, and 012l subsequently showed two Live records
  and 13 Demo records with no pending writes or write errors. The test
  used the known-compatible schema, not a destructive database downgrade.

The locally built Debian image config was
`sha256:02d42c9747e9e0f269934a5c6c6e45f5fab01d211f5ecc87e048022748c02bb3`;
the NAS-tested local 012l config was
`sha256:743d4d677e1ebaae1aadeb7b963323a1842a0197723cf97cf0193df73746d295`.
These were separate builds, not the preflight registry image digests.
The recovery procedure is documented in [HISTORY.md](HISTORY.md#example-backup-restore-and-rollback-with-compose).
No private test archives or configuration files are published. ARM64 is
native CI-tested, not separately operated on the maintainer's hardware.
The rehearsal's image blobs were not retained or published in a registry;
the offline index cannot be used to pull the release.

## 012p: build identities and release procedure (not authorization)

The intended first stable release is **1.0.0**. Development builds currently
report `1.0.0-dev`, along with the independent patch identifier (for example
`012p`), full source revision when supplied, archive SHA-256 when packaged,
and Go platform. About and Settings → System Status use the same immutable
metadata as `/threatmap --version`; the latter returns before reading any
runtime configuration, starting listeners or opening data stores. No host
name, paths, secrets, IP addresses or runtime settings enter the public
build identity. A direct, non-Docker Go build can report unknown archive
hash and revision; a release-labelled build must supply both. An arbitrary
build argument is an assertion by the builder, not proof of Git provenance.
Native CI compares the actual archived files against the clean checked-out
commit and verifies that the exact executable built in the test stage is
in the scanned runtime image. A source hash identifies project bytes, not
the runtime image, a Git commit or an attestation.

### Version and candidate policy

- Keep development builds and ordinary CI labelled `1.0.0-dev`. A modified
  working tree uses `SOURCE_REVISION=unknown`, never the parent commit.
- Manually rehearse `1.0.0-rc.1` (or later `-rc.N`) from an exact clean
  commit. This gives a candidate label, not a release or publication.
- The intended final immutable release tag is `v1.0.0` in Git and
  `ghcr.io/raffe1234/ipfire-threatmap:1.0.0` in GHCR. A stable version
  requires a fresh build labelled `1.0.0`, even if the source commit is
  identical to the accepted RC. Changing the embedded version changes the
  binary: repeat the complete identity, test, source and security gates
  for the exact stable image. Never simply retag an RC as stable.
- Subsequent maintenance: compatible fixes use 1.0.1, compatible features
  use 1.1.0 and breaking changes use 2.0.0. Do not overwrite an existing
  public version tag. A `latest` alias is optional and separately approved.

### Exact-image and source hand-off plan

The manual preflight before 012r intentionally discarded registry layers
after the loopback rehearsal. Since 012r it seals a native bundle on each
disposable runner (see below), but neither its uploaded receipt nor its
offline index can pull anything or be promoted as-is. The next distribution
step must durably preserve the **exact**
tested/scanned manifests and blobs per platform, including their raw bytes,
media types, lengths, SHA-256 digests, image configuration and layer
digests, and the same two-platform index. Do not rebuild after review or
assume re-pushing a Docker archive reproduces the manifest. Keep the
scanned image archive hash and manifest/config correspondence as evidence;
if any transfer rewrites a manifest, stop and review the new identity.

Proposed controlled procedure, requiring separate operator approval:

1. Use a manual, narrowly scoped GHCR staging workflow on the chosen clean
   commit, with package-write permission only in the explicitly authorized
   publishing job. Normal CI and this preflight remain read-only and have
   no registry credentials. Verify the staging destination is private
   before any transfer; never use public repository Actions artifacts as
   private binary storage. Use a dedicated staging package rather than
   accumulating candidate images in a package that will become public.
2. Run native amd64/arm64 builds, tests, scan, source audits and loopback
   verification on the exact bytes to retain. Transfer those blobs, not
   a rebuilt image, to the private staging destination and verify both
   platform manifests, configs and layers by digest and byte length.
   Preserve the checked two-platform index, per-platform receipts, sealed
   inventory, exact project and dependency materials and scan evidence.
3. Before release, collect and verify complete matching source materials:
   the exact project archive, required upstream Go source, exact Debian
   runtime source packages, retained libloc rebuild source package,
   necessary build/install and replacement materials, applicable notices
   and asset/license evidence. Record hashes and version pairs; review
   what additional corresponding source is necessary. A successful
   index-availability audit or the application's `/source` endpoint
   alone does not establish that the dependency-source obligations are
   satisfied. Retain the full reviewed materials outside short-lived CI
   artifacts. Plan a durable versioned source download alongside the
   release, with source checksums and platform inventory mapped to the
   exact published index and manifests.
4. Review the freshly captured vulnerability reports, package versions,
   upstream libloc coverage and residual risks in [SECURITY-REVIEW.md](SECURITY-REVIEW.md).
   Missing evidence, missing corresponding source, unresolved material
   risks or unreviewed changes are blockers. Do not suppress findings to
   make a release gate green. Record the operator's explicit approval
   of the exact stable index and source collection.
5. After approval, copy the exact reviewed manifest/config/layer bytes
   and index into the final package by digest and verify they remain
   identical. Do not expose earlier staging images. Verify final package
   access and visibility explicitly before any public transition. After
   public approval, pull anonymously by version and digest for both
   platforms, compare digests and repeat relevant installation checks.
   Publish the matching durable source materials and documentation.
   Promotion, Git tag, GitHub Release and a version alias are separate
   intentional actions, not consequences of pushing main.

Refer to GitHub's [Container registry documentation](https://docs.github.com/en/packages/working-with-a-github-packages-registry/working-with-the-container-registry)
and [package visibility and access controls](https://docs.github.com/en/packages/learn-github-packages/configuring-a-packages-access-control-and-visibility)
when implementing and reviewing that later workflow. Public container
packages support anonymous pulls; the entire package's visibility and
permissions must be verified, not assumed from repository visibility.
No credentials, package-write permissions, uploads to GHCR, stable tags
or publication have been added by 012p.

## Next distribution step (separate decision)

Before any public image:

- review each native CI result, source availability, complete required source collection and all material scanner findings;
- confirm the exact release candidate against the successful clean-install and recovery/rollback baseline above; repeat relevant checks if application, storage or runtime behavior changes;
- establish a separate explicitly triggered GHCR workflow with minimal registry permissions, immutable image/manifest digests, release-version labels, source materials, retention and rollback instructions;
- confirm that development tags and ordinary main pushes cannot publish an image;
- update the public quick-start instructions only when a verified image exists; approve the release and its platform claims separately.

No public image build or publication is authorized by this document.

### Verified 012p rehearsal (development evidence only)

[Run 50478980295](https://github.com/raffe1234/ipfire-threatmap/actions/runs/50478980295)
completed native amd64/arm64 tests and verified the versioned registry
round trip for `1.0.0-rc.1` at revision
`c578f2f23dade4467072501791c21e47ca72de6f`. All three downloaded ZIP hashes
matched the run's artifact digests. Both source archives matched all 124
tracked project files byte for byte and shared SHA-256
`a2eaffdeba76184500eca741912d32429e70e1539046108b20f4fc21f8c673bf`.
The same source hash was reported by the NAS-tested local
`1.0.0-dev` build; this is not a claim that the executable or images match.

The version reports, registry manifests, configuration hashes and offline
two-platform index matched the downloaded evidence. Index SHA-256:
`e36fd8c6561bfef84490c70cdd0f4f0a250bcc04cd9fc11ca88433f83f845937`.
Both architecture jobs reported indexed-or-retained runtime and build source
availability, and 82 runtime package notices. The collected evidence does
not include all the bytes of either runtime image or all dependency source
archives; the CI rehearsal does not retain those images for later promotion.
See [security review](SECURITY-REVIEW.md#012p-rehearsal-scan-delta) for the
scanner delta. This run authorizes neither a release nor registry publication.

## 012r — Exact native bundle verification (no publication)

The manual **Release preflight (no publication)** workflow now builds a
runner-local bundle after the native tests, scan and loopback registry
round trip. It retains the original registry manifest, configuration and
compressed layer bytes at their content-addressed paths, the exact saved
Docker archive used by the scanner, and a copy of the native evidence.
No image is rebuilt for the bundle. The verifier checks the manifest
descriptors, SHA-256 digests, byte lengths and the uncompressed layer
diff ID against both the saved archive and native image configuration.
The supported formats are the current single-layer Docker v2 and OCI
manifests with a gzip-compressed registry layer. Other formats fail closed.

The bundle is stored separately from the evidence directory. A
`bundle.json` inventory seals every regular file by relative path, length
and SHA-256, including the unmodified scan report and project source.
A second offline verification requires the expected bundle digest. Only
after verification succeeds is the small `retention-receipt.json`
copied to the public distribution-evidence artifact. The index job
checks both receipts against the native manifest, image and scan
identities before constructing the same two-platform index plan.

**Important:** this is a retention rehearsal, not durable retention or
release approval. The image bundle is still on a disposable Actions
runner and is lost when that job ends. The artifact contains no runnable
image archive or image layer and is not private image storage. The
bundles must be transferred and verified against a separately approved
private destination **during the same native run** before the runners
are discarded. Do not retry a build and treat its new manifest as the
previously reviewed one. Verification of a bundle with a trusted
expected digest checks byte identity, not a cryptographic signature
or the trustworthiness of the build runner.

For later use on a trusted host with an already retained bundle, the
offline verifier accepts the bundle directory, version, exact revision,
architecture and the bundle digest from its independently retained
receipt. Run `node tools/release-bundle.cjs` without arguments for the
syntax. It does not import images, contact a registry or publish files.
Keep the bundle outside source/build context and outside any public
artifact. The existing `distribution-evidence/` ignore rules cover a
local maintenance subdirectory of that name.

### Verified existing source collection

A maintainer-side inspection on 2026-12-19 of the saved 012q-fix1
linux/amd64 development image (configuration digest
`sha256:6d6c6fe8822ed2e3acf4ae628890fdb02f250367417ff389ddead2107059af95`)
found that the runtime and build package inventories, Go build metadata
and libloc source manifest were byte-identical to the inspected 012p
amd64 evidence. Its 57 runtime source/version pairs match the retained
012j.2 collection, which was verified again with
`tools/dependency-sources.sh verify`. The saved Go 1.26.12 source
archive SHA-256 also matched the previously recorded
`7ba849c2d7d0c485c79be44670a3693106e6c16adb373d8d50f92f5bd1003c01`.
These checks establish correspondence for that local inventory, not
security clearance or source completeness for the next native/stable
build. Do not fetch replacement archives merely because the development
patch number changes; first compare exact version pairs and hashes.

### Compare scanner and package evidence

Use `node tools/release-review.cjs BASELINE_EVIDENCE CANDIDATE_EVIDENCE`
with two extracted, independently verified per-platform evidence
directories from the same architecture. The 012p rehearsal is the
previous recorded comparison baseline (see its exact artifact identities
above). For a candidate, the script requires its native retention
receipt and verifies it against the scan report and manifest. Run it
once per architecture. The JSON report records every added/removed
package record, every added/removed vulnerability record (including
changes in severity, fixed version, affected version or status), counts,
all current findings and the corresponding source-audit states. Duplicate
scanner records are preserved. Since 012w, the output also includes
`source_findings` (group delta) and `current_source_findings`, grouped
by ecosystem, exact installed source package/version and advisory ID.
Debian binary names and binary-only rebuild versions are mapped through
the runtime inventory; missing or ambiguous mappings fail rather than
guessing a source. Each group retains its full scanner records, including
differences in severity, status, installed binary version or fixes.
Non-Debian findings are kept in their original scanner ecosystem. The
group counts are for review convenience, not vulnerability suppression.
Missing or changed evidence fails the comparison. This is a mechanical delta from a historical review, not a
claim that unchanged findings are safe or removed findings are fixed.

Before approval, inspect both current reports, upstream advisories,
material package changes, fixes and residual risks, verify all necessary
matching source materials, and retain the exact images and evidence.
Record the actual candidate and stable-release decisions separately.
The script always reports `manual-review-required`; it cannot authorize
publication. See [SECURITY-REVIEW.md](SECURITY-REVIEW.md#012r-review-gate).

### Private staging preparation

A future separate manual workflow may transfer verified blobs to a
dedicated private GHCR staging package. Before implementing/using the
transfer, the maintainer must authorize that destination, establish and
verify package visibility and permissions independently of this public
repository, and confirm private retention of the sealed bundle and scan
evidence. The staged package must never be made public. Its final
manifest/index bytes must be preserved through any later promotion.
Review GitHub's [package permissions and visibility documentation](https://docs.github.com/en/packages/learn-github-packages/about-permissions-for-github-packages).
No new registry credentials, package-write permissions, GHCR push,
Git tag or release are introduced by 012r. Until durable private
retention is in place, the release gate remains closed.

## 012t — Private GHCR bundle retention (manual, no public release)

This section supersedes the future-staging preparation notes in 012r.

The 012s preflight at revision
`f7bf965b6232a9f2ed912d24aea0a0b991e37743` assembled a byte-identical
offline index from the two native receipts. Both archives matched all
136 tracked files and each other; the existing 57 runtime source/version
pairs verified again for both architectures, as did the retained Go
1.26.12 source archive. The downloaded artifacts contained evidence
and receipts, not the actual retained native bytes.

### One-time maintainer configuration (not automatic)

Use the dedicated package `ghcr.io/raffe1234/ipfire-threatmap-staging`.
It must exist before staging and must remain **private**, with separate
package permissions (do not inherit access from the public source repo).
If necessary, create the package manually with an entirely harmless
placeholder image, not project binaries. Authenticate for this one-time
bootstrap locally using a short-lived classic PAT limited to packages,
never paste it into a workflow or commit it. An account owner can verify
the package under GitHub Packages settings and grant the public source
repository Actions **Write** access to this specific private package,
without granting general public pull access. Check that unauthenticated
pulls fail and that the package is explicitly Private. Do not convert
this package to public, link it to a public visibility policy, or reuse
the public distribution package name. Review the current package
storage/transfer allowance before starting.

Set repository Actions variable `THREATMAP_STAGING_PACKAGE_ID` to the
numeric ID of the exact approved package returned by the authenticated
GitHub Packages API (`GET /user/packages/container/ipfire-threatmap-staging`;
verify owner, name and visibility). The staging workflow uses the short-lived
`GITHUB_TOKEN` with package-write permission, **not** a stored PAT.
The first staging attempt returned HTTP 400 on the package list endpoint;
012t-fix1 uses the exact package lookup instead. If the Actions token
cannot read the private package metadata, the guard fails closed before
building; resolve API access rather than bypassing the check.

### Manual retention

1. Run ordinary CI on main and verify success. The small synthetic
   local carrier test verifies the Docker import/create/copy format
   without contacting any registry. The normal CI and existing
   no-publication preflight wrappers grant only contents-read.
2. On Actions select **Retain private candidate bundles (no public
   release)**, branch main, version `1.0.0-rc.1`, and type
   `STAGE PRIVATELY`. Only the repository owner can initiate this path.
   Never change package visibility during the run. There is no push
   trigger, public image tag, release, or Git tag in this workflow.
3. The common native workflow reuses the full tests, scan, registry
   rehearsal and bundle seal. For each architecture it checks the
   authorized package identity and private visibility before building,
   immediately before the transport push and after it. Non-runnable
   carrier images hold the whole verified bundle directory; the carrier
   digest is **not** the native image digest. Original registry blobs,
   saved scan archive, evidence and seal remain unchanged inside.
   Tags contain the unique Actions run ID, attempt and architecture,
   never a public version or latest. The platform-specific receipts
   bind the carrier digest to the corresponding existing bundle seal.
4. The independent index runner pulls both carriers by immutable
   digest (even the arm64 carrier is only copied, never executed),
   extracts the sealed directories and re-runs the offline bundle
   verifier. It also checks private visibility again. Only then does
   the final index artifact include both staging and retention receipts.
   A failed or partial run is not an approved candidate. Do not rerun
   only failed jobs or reuse tags: start a new full manual run instead.
5. Download and preserve the final index artifact, both evidence
   artifacts and their hashes locally. It contains the exact index
   and both private carrier digest references; keep this record
   independent of the public Actions retention window. The index can
   also be reconstructed byte-for-byte from the retrieved native
   bundles plus the verified retention receipts. Keep the staging
   package private and do not delete the carriers until the retained
   bytes have been backed up and the release process is complete.

For a later trusted-host backup, use the saved staging receipt's exact
`repository@carrier_digest` and architecture with an authenticated
`docker pull --platform`. Create, but never start, a container with
`docker create --platform ... --entrypoint /not-a-runnable-image`,
copy its `/threatmap-native-bundle/.` directory to a new private
directory with `docker cp`, then remove the stopped container.
Invoke `node tools/release-bundle.cjs verify DIR VERSION REVISION ARCH BUNDLE_DIGEST`
using the independently retained receipt and compare the resulting
receipt before treating it as a valid backup. There is no need to
rebuild or execute a transported image.

Only the receipts and existing evidence cross the public artifact
boundary, not the carrier images or their original layer archives.
A visibility check is a point-in-time guard; the package owner must
maintain its privacy throughout and after the operation. Native jobs
in the separately opted-in staging workflow inherit package-write
permission; no PAT or package-write permission is supplied by the
ordinary CI/preflight callers. The actual private GHCR round trip
requires maintainer setup and a successful manual run; mocked local
tests cannot establish registry availability or package access.
See [package access and visibility](https://docs.github.com/en/packages/learn-github-packages/configuring-a-packages-access-control-and-visibility)
and [container authentication](https://docs.github.com/en/packages/working-with-a-github-packages-registry/working-with-the-container-registry).
No public promotion mechanism or release approval is implemented here.

## Offline source collection and exact-delivery rehearsal (012u)

After a successful private retention run, use an ordinary maintainer host
with Node.js (22 or later), GNU tar, unzip and the saved native bundles.
No registry credential is required. Do not copy the candidate image
archives to public CI artifacts.

```sh
node tools/release-delivery.cjs prepare BACKUP INDEX_ZIP sha256:INDEX_ARTIFACT_HASH \
  RUNTIME_SOURCE_DIRECTORY GO_SOURCE_ARCHIVE sha256:GO_SOURCE_HASH \
  ORIGINAL_EARTH_IMAGE_DIRECTORY NEW_DELIVERY_DIRECTORY
node tools/release-delivery.cjs verify DELIVERY_DIRECTORY sha256:DELIVERY_SEAL
```

Supply the index ZIP hash from the independent Actions artifact record,
and the exact Go source hash from the official Go distribution page.
The backup must contain the two untouched native bundle directories
(`amd64`, `arm64`). The retained runtime-source directory must contain
the exact source/version pairs in both inventories, each in its own
`source=version` directory with a descriptor, its payloads and checksums.
The original Earth inputs must be named `day.jpg`, `night.jpg`, and
`cloud.jpg`, matching the hashes in the embedded satellite manifest.
A missing or mismatching input aborts collection. A new output directory
is required; existing directories are never overwritten.

The delivery contains:

- `source-delivery.tar.gz`: the unchanged embedded project archive,
  verified runtime Debian source packages (including locally built
  libloc and its packaging), matching Go source, retained original Earth
  inputs, two native inventories and offline verification records.
- `registry/index.json` and `registry/blobs/sha256/`: original index,
  native manifests, configs and compressed layers, all byte-for-byte
  identical to the independently verified candidate.
- `receipts/`: the original index artifact and extracted receipts,
  checked against the native bundles. Preserve the original native
  bundles and scan archives separately; the delivery does not replace them.
- `bundle.json`: the sealed file inventory. Record the printed
  `delivery_digest` independently of the directory and verify it before
  each use. A self-generated hash is not an independent authorization.

The Debian source descriptors/payloads and exact libloc package are
validated using the offline source verifier. Authentication of Debian
sources was established at their original signed-APT download, not by
checking a locally regenerated checksum. Build-only source/version pairs
are inventoried but not collected by this tool. Original Natural Earth
revision and original Twemoji conversion/font inputs remain unresolved;
the archived generated assets and notices are preserved. This is a
candidate-specific source collection, **not** a determination that all
corresponding-source or licensing obligations are satisfied.

### Rehearse delivery without publication

Start a fresh local registry with its port bound to 127.0.0.1 only,
using the same registry image digest recorded in the native receipt.
Then run:

```sh
node tools/release-delivery.cjs rehearse DELIVERY_DIRECTORY sha256:DELIVERY_SEAL \
  http://127.0.0.1:5500
```

The maintainer-only tool refuses any non-loopback endpoint, redirect,
foreign upload location or existing destination version tag. It uploads
raw config and layer bytes, then their native manifests by digest, and
finally the original multi-platform index. It retrieves each uploaded
object and checks SHA-256 and length, including the index by both tag
and immutable digest. No Docker load/save, rebuild or manifest conversion
is used for this transfer. Pull each architecture by the resulting index
digest and compare native config IDs against the receipts; no need to
execute arm64 on an amd64 host. Stop the disposable registry after testing.

A successful rehearsal is **not** a GHCR publication or guarantee that GHCR
will accept the exact manifest format. A separate destination-specific,
privately verified promotion step and explicit release approval remain
required. Do not retag an RC image as a stable version: build and retain
the exact stable-version images, repeat source and security review and
then deliver those same bytes. This patch adds no external upload
capability, credentials, Actions permissions or publication triggers.

## 012v — Complete the source delivery review

The actual RC1 loopback rehearsal passed with both native config IDs
matching the original receipts. On Docker engines that cannot store two
platforms under one index reference, pull the second architecture by its
native manifest digest instead, and compare its config ID to the receipt.
Do not remove the working application to perform this test.

See [LICENSE-REVIEW.md](LICENSE-REVIEW.md) for the candidate-specific
license, notices and source review. The collection tool now carries the
native base manifests and platform digests, source availability tables,
libloc library and package metadata and matching `.buildinfo`/`.changes`
records from the original sealed evidence. Previous independently sealed
deliveries remain historical and are not rewritten. Prepare each future
candidate in a new directory, recording its new seal. The stable public
source offer must be a durable, freely accessible version-specific release
attachment linked from the actual binary distribution page. Verify it by
anonymous download and checksum before authorizing binary publication.

## 012w — RC1 security review

The RC1 source/version grouping and the current upstream checks are
recorded in [SECURITY-REVIEW.md](SECURITY-REVIEW.md#012w--rc1-upstream-and-exposure-review-2026-12-20).
These support continuing with Debian stable, not final release approval.
For the stable candidate, repeat the comparison against the retained
RC1 evidence for **each** native architecture, review all current findings
and upstream status, and record the precise new manifests, scan hashes,
source delivery seal and maintainer risk decision before publication.


## 012x — Stable delivery and controlled publication

See [RELEASE.md](RELEASE.md) for the first stable release procedure.
The new maintainer tool exports only exact source attachments from the
independently sealed stable delivery, and uses Skopeo to copy the
original index and both native images with digest preservation.
A loopback-to-loopback rehearsal, separately authorized private final
package transfer, independent read-back and anonymous source and image
verification are distinct operations. The tool checks the exact
private final package identity and permitted versions before and
after transfer; it cannot change visibility or create releases/tags.
The original private staging package remains private. Ordinary CI has
no new package-write permissions. No public image is released by 012x.

The explicit `compose.release.yaml` overlay clears local builds while
preserving the same service, storage paths, environment and hardening;
CI checks the merged configuration without a registry pull. The
instructions remain conditional on the actual independently verified
public image and support a source build until then.

### Automated source preparation (013a)

The optional preparation stage uses the SHA-256-pinned public 1.0.0
source collection to retain exact source versions across builds, verifies
the newly built libloc source against both native manifests, downloads
missing exact Debian pairs from authenticated APT indexes and checks
any new Go source against official release metadata. All inputs are
verified by the existing delivery collector. It retains source-only
rehearsal artifacts, not public runnable images. See [Release](RELEASE.md)
for the operator procedure. This does not automatically approve new
vulnerability findings or publish a release.

### Automated stable release (013b)

A new owner-pushed stable version tag invokes the complete verified delivery pipeline. A separate runner restores the exact sealed delivery from private native carriers and the prepared source-only artifact, publishes the corresponding source release before the public image, and checks anonymous readback. See [RELEASE.md](RELEASE.md) for intent, rehearsal, package access and failure handling. Scanner findings at all severities are advisory; no finding or fix count causes a release failure.


#### Transient publication read failures

The automated publisher retries transient read failures up to four attempts with bounded backoff, including interrupted anonymous asset downloads. It rechecks exact source bytes anonymously from the public URL before image publication. The public Git tag is resolved with isolated unauthenticated Git; automated release metadata uses the existing Actions token, not the anonymous REST quota. It does not retry publication writes, accept integrity mismatches or overwrite an existing version. Inspect the logged release phase and asset name if a run still fails. A source-only release with pending container verification is not a completed Docker distribution. Keep the existing tag and publish a new version; do not move a public tag or replace its source assets.

## 017a-fix3 — Transient private staging uploads

A GHCR `unknown blob` error during a private carrier push triggers up to three retries with 5, 10 and 15 second delays. The same imported carrier and run/architecture tag are used, package privacy is rechecked, and only the successful push output supplies the carrier digest. Exhausted retries or other errors stop the job without a staging receipt. The independent runner must still pull by digest and verify the exact sealed bundle. No change to public release authorization or advisory vulnerability reporting.
