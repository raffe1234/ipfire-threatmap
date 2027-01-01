# Automated releases

Versioned public releases use this automated procedure (introduced in 013b),
not the one-time manual launch workflow. A manual
dispatch is a rehearsal, never publication.

## Normal release

After normal development and green main CI, choose the next unused stable
version and tag a tested commit on main. For illustration only, if 1.12.1 is unused:

```sh
git tag -a v1.12.1 -m "IPFire ThreatMap 1.12.1"
git push origin refs/tags/v1.12.1
```

The **Release (tag or no-publication rehearsal)** workflow validates the
owner, newly created stable tag, main ancestry and revision. It runs both
native builds and tests, stages exact native bytes in the established
private carrier package, collects and verifies corresponding source, and
reconstructs the sealed delivery on a separate runner. The publishing
runner verifies the new version is unused in both GitHub Releases (including
drafts) and the existing public GHCR package. It publishes the versioned
source archive, index, release metadata and checksums first, verifies their
anonymous download, copies the exact native manifests and index with preserved
digests, then reads both native objects back anonymously. Only after these
checks does the release description announce verified image availability.

The workflow uses the built-in Actions token for GitHub REST release metadata. The public Git tag is checked using an isolated, credential-free Git lookup, and every public source attachment is still downloaded anonymously and verified by size and SHA-256. No token is sent to Git or asset URLs. The existing public container
package (ID 18180889) must grant the ipfire-threatmap repository **Write**
access under **Manage Actions access** if it does not already inherit this
permission. The private staging package and its existing
`THREATMAP_STAGING_PACKAGE_ID` repository variable remain unchanged.
There are no new personal tokens, local dependency backups, manual file
downloads, package visibility changes or image aliases. Do not tag from a
fork, move tags, or push multiple release tags concurrently. The workflow
serializes its own releases; do not make competing manual registry writes.

Vulnerability findings are advisory at every severity, including reported
available fixes. The native summaries and release notes show the counts
without filtering. A failed scanner or missing/malformed scan evidence
still stops the workflow: informational findings and a missing scan are
different. Build/test/integrity errors, inability to collect exact runtime
source and failed transfer/verification also stop it. A green run is not
a security certification; keep installations updated and on trusted networks.

The prebuilt Compose overlay is pinned to 1.23.1 in this source revision.
For installation use the selected public release and explicitly set
`THREATMAP_IMAGE` (prefer the `immutable_image` reference in its release.json).
A tag event is the maintainer’s publication request; there is no separate
manual risk sign-off for advisory scanner findings.

## Rehearse without publishing

Run the release workflow manually from main with an unused stable candidate
version. It performs the identical native preparation and
source export and copies the full multi-platform index between two fresh
loopback registries. It checks final public package identity and unused
version, but does not push an image or create a release. The final
`release-result` artifact records the digest and result. This exercises the
local transfer, not the live public-write permission or publication API.

## Failure and retry

Transient private carrier uploads (including GHCR unknown-blob errors) and
verification reads have bounded retries. Newly published release metadata has a separate HTTP 404 visibility window (seven attempts, 170 seconds of total backoff) and requests cache revalidation. Confirmed GitHub API rate limits (HTTP 403 or 429 with rate-limit evidence) receive up to three read retries using 60/120/240-second backoff, honoring longer Retry-After or primary-quota reset waits within a total seven-minute budget. A primary reset that is missing or beyond the remaining budget stops the release without another request; an ordinary HTTP 403 is not retried. Other read failures keep the existing short retry budget. Do not force-push release tags or
change existing package versions.
If the workflow fails before a release or image is created, correct the cause
and rerun **all jobs**, or choose a new version if retained artifacts from
the previous attempt conflict. Rerunning only a failed job may reject
receipts from an earlier attempt. Once a draft or public
source release exists (or an image tag exists), a new attempt refuses
to overwrite it. Inspect the partial state before deciding how to proceed.
A failed public-image transfer may leave untagged blobs or a versioned
image; source is already available in that case, but the release notes
will still mark binary verification as pending. Do not claim success
until anonymous readback has passed. Prefer a new version rather than
replacing published bytes. Retain the public source assets for each
published image for its distribution lifetime.

---

# Historical first stable release: controlled publication (1.0.0 only)

This procedure prepares **1.0.0** only. It is not approval to publish,
and none of its steps run on ordinary CI or on a main push. The private
`ipfire-threatmap-staging` package must always remain private. The final
package is a separate destination, `ghcr.io/raffe1234/ipfire-threatmap`.
The maintainer must authorize each public action separately. GitHub's
[visibility documentation](https://docs.github.com/en/packages/learn-github-packages/configuring-a-packages-access-control-and-visibility)
warns that a public package cannot be made private again.

## 1. Retain the exact stable candidate

- Commit release-facing source and documentation, pass normal native CI,
  and record the clean Git revision. Run **Retain private candidate bundles
  (no public release)** on main with version `1.0.0` and confirmation
  `STAGE PRIVATELY`. Do not retag an RC image.
- Download the three evidence artifacts and verify their independent
  hashes. Retrieve the two immutable private carriers, extract their
  original bundles without executing them, and verify both retention
  receipts. Preserve these files offline. Follow
  [DISTRIBUTION.md](DISTRIBUTION.md).
- Compare native reports with RC1 via `tools/release-review.cjs`. Inspect
  all changes, actual upstream fixes, material risks and scanner coverage;
  record the actual stable candidate's security assessment and explicit
  maintainer approval. Recheck all package/source versions, runtime
  licenses, build-input and asset provenance and completeness of the
  corresponding source offer. Do not copy previous approval to a new
  candidate automatically. Repeat applicable practical installation,
  recovery and NAS tests on the exact stable image.
- Use `release-delivery.cjs prepare` with the actual retained stable
  bundles, index artifact digest, source materials and Go source digest.
  Verify its seal independently and retain the original delivery.

No public tag/package/draft is required for these checks.

## 2. Prepare source-only release attachments

On the maintainer's Debian host, install Node, GNU tar/unzip and
[Skopeo](https://manpages.debian.org/trixie/skopeo/skopeo-copy.1.en.html)
(`sudo apt install skopeo` on Debian 13). Skopeo is a maintainer-only
tool, not a dependency of ThreatMap. Do not run these commands against
a user's installation or an existing public package.

In the checked-out project, using the independently recorded stable
delivery directory and seal:

```sh
node tools/release-publish.cjs plan DELIVERY_DIRECTORY sha256:DELIVERY_SEAL
node tools/release-publish.cjs export DELIVERY_DIRECTORY sha256:DELIVERY_SEAL NEW_SOURCE_OUTPUT_DIRECTORY
```

The export refuses RC/development versions and existing output
directories. It produces only these four files:

- `ipfire-threatmap-1.0.0-source.tar.gz`: the exact sealed source collection
  containing project source, required runtime dependency sources,
  retained build metadata and asset inputs.
- `index.json`: the original native index bytes, not a new index.
- `release.json`: version, revision, stable run ID, native manifest/config/layer
  digests, original scan report/archive digests, delivery seal and
  source archive identity. It includes the intended version and immutable
  index references. It is not a signature, approval or proof of publication.
- `SHA256SUMS`: checksums of the other three files.

Verify the files with `sha256sum -c SHA256SUMS` from the output directory.
Review the source collection (including build records) for inadvertent
private input, complete notices, source provenance and remaining
limitations. Retain the original sealed delivery separately; the public
attachments contain no original binary blobs, tokens, full scan
archives or mounted runtime data.

Only after approval of the exact source offer, create the Git tag
`v1.0.0` pointing to the actual stable build revision, and prepare
the matching GitHub Release. Never move an existing tag. Attach the
four files to that release. Initially describe the release as **source
available; binary distribution pending verification**, not as a
published image. A draft can be prepared privately but cannot satisfy
the anonymous source check. Do not publish the source offer until the
maintainer approves that public action.

## 3. Rehearse exact transfer (no external registry)

Use two new, empty registry containers bound to IPv4 loopback only, on
separate ports (for example 5500 and 5501); use the registry image digest
from the actual native receipt. The regular ThreatMap container is not
involved. With the verified delivery:

```sh
node tools/release-delivery.cjs rehearse DELIVERY_DIRECTORY sha256:DELIVERY_SEAL http://127.0.0.1:5500
node tools/release-publish.cjs rehearse-copy DELIVERY_DIRECTORY sha256:DELIVERY_SEAL http://127.0.0.1:5500 http://127.0.0.1:5501
```

The second command also works with retained RC1 for a safe tooling test.
It verifies the first registry by tag, index digest, native manifests
and all config/layer digests and sizes; uses Skopeo's
`copy --all --preserve-digests` from the exact digest to the second
registry; then verifies the complete native objects again. Both
endpoints are restricted to loopback, anonymous, with no external
destination or credentials. Stop only the disposable registries after
testing. A production destination may reject a format even when this
rehearsal succeeds; never fall back to a rewritten index, a rebuild or
a Docker tag/push of the tested runtime.

## 4. Private final destination — separately authorized

After review of the stable candidate and independently recorded seal:

- Establish a **new private** package named `ipfire-threatmap` in the
  maintainer's own namespace (not the private staging package). GitHub
  [defaults new container packages to private](https://docs.github.com/en/packages/working-with-a-github-packages-registry/working-with-the-container-registry).
  As with the staging bootstrap, use only a harmless non-runnable dummy
  tagged `bootstrap`, never a real candidate or user data. Check its
  visibility in the GitHub UI and record its actual package ID and
  bootstrap manifest digest. Do not use any existing final package
  containing candidate or unrelated images.
- Use a short-lived personal access token (classic) with the required
  read/write package access only. Supply it privately in exported
  `GHCR_TOKEN` on the maintainer host. Do not put it in a command line,
  file in the repo, chat, source archive or CI configuration. Keep the
  final package private, with no other writers or concurrent changes.
  The tool creates a temporary private Skopeo auth file and removes it
  on normal completion/failure. Clear the shell variable and revoke
  the token after the job; if the host is interrupted, check temporary
  credential cleanup as well.

After the exact stable delivery has been rehearsed in the first
registry, create a **fresh separate empty** read-back registry. Run only
with explicit private-transfer approval:

```sh
node tools/release-publish.cjs stage DELIVERY_DIRECTORY sha256:DELIVERY_SEAL PACKAGE_ID sha256:BOOTSTRAP_DIGEST http://127.0.0.1:5500 http://127.0.0.1:5501 'STAGE FINAL PRIVATELY'
```

The guard first verifies stable identity, the source registry bytes and
absence of expected objects in the read-back registry. It checks the
exact private final package ID, owner, type and active versions with the
GitHub REST API, allowing only the recorded bootstrap before transfer.
It refuses a public, changed, inaccessible or unexpected package, or an
existing release tag. The Skopeo copy uses HTTPS for GHCR and preserves
the index and both native images without recompression/conversion.
It reads the version tag back through Skopeo into the separate registry
and independently verifies all returned object lengths and digests.
It checks private package metadata and expected version/tag identities
before and after the transfer and read-back. The returned receipt is
`private-final-package-exact-readback-verified`, **not publication**.

No credential, visibility or release write is granted to ordinary CI.
The tool cannot change GitHub package visibility. It does not create,
delete or overwrite a GitHub Release or Git tag. A failed transfer can
leave partial bytes in the private package. Stop, keep it private and
inspect its versions before deciding how to recover. Do not rerun
against an existing final version. GitHub API eventual consistency
may require a later inspection; missing metadata must never be treated
as success.

## 5. Final pre-publication gate

After successful private read-back and source-offer approval, remove
only the harmless bootstrap version from the final package in GitHub's
UI; verify the exact ID before removal. Do not delete the package or
its stable versions, and never touch the original staging bundles.
Make the source-only GitHub release and the four attachments publicly
accessible if not already done. Record the actual reviewed stable
index, corresponding source archive digest, package ID and final
maintainer risk decision.

Use another fresh empty local read-back registry:

```sh
node tools/release-publish.cjs ready DELIVERY_DIRECTORY sha256:DELIVERY_SEAL PACKAGE_ID http://127.0.0.1:5501
```

This rechecks the private package active versions: only the exact
tagged index and, where listed, its expected untagged child manifests
may remain. It anonymously resolves the release Git tag to the exact
build revision, verifies all four publicly downloadable matching
attachments (including the full source archive bytes), reads the
private image back into the fresh registry and rechecks the package.
A green result does not itself assess risks, approve source licenses
or ensure no other maintainer changes the package concurrently.

**Stop and obtain explicit maintainer approval to make the exact
verified package public.** Only then use GitHub's Package settings to
change visibility of the final `ipfire-threatmap` package. This is a
package-wide, irreversible action; never change visibility of
`ipfire-threatmap-staging`. Do not create a `latest` alias.

## 6. Verify public availability and announce

Use the independently sealed delivery and a fresh empty loopback
read-back registry. Clear the private token before public checks:

```sh
unset GHCR_TOKEN
node tools/release-publish.cjs public-check DELIVERY_DIRECTORY sha256:DELIVERY_SEAL http://127.0.0.1:5501
```

Skopeo explicitly uses anonymous source access and verifies both native
platforms. The tool also re-verifies anonymous source downloads. Record
the returned receipt and independently test anonymous Docker pulls
using a fresh empty Docker client configuration; compare native config
IDs with `release.json`. Repeat the appropriate practical checks on the
target architecture. Do not execute arm64 on an amd64 host. A Docker
engine that cannot hold both architectures under one index reference
can pull each recorded native manifest digest separately.

Only once these checks pass, update the GitHub release description
to announce the publicly usable image. Link that version-specific
GitHub Release and source attachment from the final package description
or README displayed on its package page. It must remain accessible for
as long as the corresponding binary is offered. Verify the link without
being logged in. Maintain the independent source archive and receipts
outside transient CI artifacts. If any verification fails, do not
announce the image; investigate and disclose any already-public issue.
Never silently mutate a published tag.

## 7. Automated preparation rehearsal (013a)

For future versions, use **Retain private candidate bundles (no public
release)** on the repository's main branch. Enter the intended candidate
version (for rehearsal, e.g. `1.0.1-rc.1`), leave **prepare_delivery**
enabled, and enter `STAGE PRIVATELY`. No personal token or local archive
is needed. The established private staging package must remain private.

After both native builds and independent retrieval, the runner collects
the exact runtime source/version union. The previously released 1.0.0
source collection is fetched over HTTPS and verified against its pinned
SHA-256 before extraction. It supplies retained Debian, Go and Earth
source inputs. The locally built libloc source is taken from the new
sealed evidence and checked against both architectures. Any missing
Debian pairs are fetched using the pinned candidate Debian base and
authenticated APT source indexes; a missing exact version stops
preparation. Go version changes are resolved through official Go
release metadata and checked against the source archive checksum.
Altered existing sources, incompatible architecture metadata or changed
Earth inputs stop preparation rather than silently substitute files.

The existing delivery verifier checks the collection and native objects
and seals the result. The `prepared-release` artifact contains the source
archive, delivery manifest, local index receipt ZIP, preparation receipt
and checksums. The ZIP is the runner-generated index archive, not the
separate GitHub artifact ZIP. No native image bytes are included.
Temporary Actions artifacts are not the durable public source offer.
Native carriers remain in the private package. Review scanner evidence
and preparation status; no public tag, image, release or visibility change
is made by this workflow. For subsequent stable versions, use the automated tag workflow described above.
