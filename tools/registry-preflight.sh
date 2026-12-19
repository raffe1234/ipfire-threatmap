#!/bin/bash
# SPDX-FileCopyrightText: 2026 raffe1234
# SPDX-License-Identifier: AGPL-3.0-or-later
# Run only on a native CI runner. Never accept a destination registry as input.
set -euo pipefail

[ "$#" -eq 7 ] || { echo 'Usage: registry-preflight.sh REGISTRY_IMAGE VERSION ARCH REVISION EVIDENCE SCANNED_TAR BUNDLE' >&2; exit 2; }
registry_image=$1
version=$2
arch=$3
revision=$4
evidence=$5
archive=$6
bundle=$7
script_dir=$(cd "$(dirname "$0")" && pwd)
[[ "$registry_image" =~ ^docker\.io/library/registry:3@sha256:[0-9a-f]{64}$ ]]
[[ "$version" =~ ^(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)(-rc\.[1-9][0-9]*)?$ && ${#version} -le 100 ]]
[[ "$arch" = amd64 || "$arch" = arm64 ]]
[[ "$revision" =~ ^[0-9a-f]{40}$ ]]
# Match the exact previously tested AND scanned image; do not rebuild or retag
# from a mutable external location.
cd "$evidence"
sha256sum -c scanned-image-sha256.txt
archive_hash=$(sha256sum "$archive" | cut -d ' ' -f1)
test "$archive_hash" = "$(cut -d ' ' -f1 scanned-image-sha256.txt)"
image_id=$(docker image inspect ipfire-threatmap:ci --format '{{.Id}}')
[[ "$image_id" =~ ^sha256:[0-9a-f]{64}$ ]]
test "$image_id" = "$(jq -er '.[0].Id' image-inspect.json)"
archive_config=$(tar -xOf "$archive" manifest.json | jq -er 'select(length == 1) | .[0].Config')
[[ "$archive_config" =~ ^(blobs/sha256/)?[0-9a-f]{64}(\.json)?$ ]]
test "$image_id" = "sha256:$(tar -xOf "$archive" "$archive_config" | sha256sum | cut -d ' ' -f1)"

registry_id=''
temporary=$(mktemp -d)
cleanup() {
    if [ -n "$registry_id" ]; then docker rm -f "$registry_id" >/dev/null || true; fi
    rm -rf "$temporary"
}
trap cleanup EXIT
registry_id=$(docker run --rm -d --platform "linux/$arch" -p 127.0.0.1::5000 "$registry_image")
address=$(docker port "$registry_id" 5000/tcp)
[[ "$address" =~ ^127\.0\.0\.1:[0-9]{1,5}$ ]]
base="http://$address/v2"
fetch() {
    curl --noproxy '*' --fail --silent --show-error --connect-timeout 5 --max-time 120 "$@"
}
fetch --retry 20 --retry-all-errors --retry-delay 1 --retry-max-time 30 "$base/" >/dev/null
repository="$address/threatmap-rehearsal"
tag="$version-$arch"
docker tag ipfire-threatmap:ci "$repository:$tag"
docker push "$repository:$tag"
accept='Accept: application/vnd.oci.image.manifest.v1+json, application/vnd.docker.distribution.manifest.v2+json'
endpoint="$base/threatmap-rehearsal"
fetch -H "$accept" "$endpoint/manifests/$tag" > registry-manifest.json
manifest_digest="sha256:$(sha256sum registry-manifest.json | cut -d ' ' -f1)"
jq -e --arg image_id "$image_id" '
  .schemaVersion == 2 and
  (.mediaType == "application/vnd.oci.image.manifest.v1+json" or
   .mediaType == "application/vnd.docker.distribution.manifest.v2+json") and
  .config.digest == $image_id and (.layers | length) == 1 and
  (.layers[0].digest | test("^sha256:[0-9a-f]{64}$")) and
  (.layers[0].size | type == "number" and . > 0)
' registry-manifest.json >/dev/null
fetch -H "$accept" "$endpoint/manifests/$manifest_digest" > "$temporary/manifest.json"
cmp registry-manifest.json "$temporary/manifest.json"
fetch "$endpoint/blobs/$image_id" > registry-config.json
test "$image_id" = "sha256:$(sha256sum registry-config.json | cut -d ' ' -f1)"
test "$(wc -c < registry-config.json)" -eq "$(jq -er '.config.size' registry-manifest.json)"
jq -e --arg arch "$arch" --arg version "$version" --arg revision "$revision" '
  .os == "linux" and .architecture == $arch and
  .config.Labels["org.opencontainers.image.version"] == $version and
  .config.Labels["org.opencontainers.image.revision"] == $revision and
  (.rootfs.diff_ids | length) == 1
' registry-config.json >/dev/null
test "$(jq -c '.rootfs.diff_ids' registry-config.json)" = "$(jq -c '.[0].RootFS.Layers' image-inspect.json)"
# Verify the delivered compressed layer independently; the daemon may already
# have the layer cached when pulling the digest. Keep the layer outside the public evidence directory.
layer_digest=$(jq -er '.layers[0].digest' registry-manifest.json)
fetch "$endpoint/blobs/$layer_digest" > "$temporary/layer"
test "$layer_digest" = "sha256:$(sha256sum "$temporary/layer" | cut -d ' ' -f1)"
test "$(wc -c < "$temporary/layer")" -eq "$(jq -er '.layers[0].size' registry-manifest.json)"
docker pull --platform "linux/$arch" "$repository@$manifest_digest"
test "$image_id" = "$(docker image inspect "$repository@$manifest_digest" --format '{{.Id}}')"
docker run --rm --network none --read-only --cap-drop ALL --security-opt no-new-privileges:true \
    --entrypoint /bin/sh "$repository@$manifest_digest" -ec 'cd /usr/share/threatmap && sha256sum -c SHA256SUMS'
# Write the receipt only after all checks have succeeded.
jq -n --arg version "$version" --arg revision "$revision" --arg arch "$arch" \
    --arg manifest "$manifest_digest" --arg config "$image_id" --arg scan "$archive_hash" \
    --arg registry "$registry_image" \
    '{version:$version, revision:$revision, architecture:$arch, manifest_digest:$manifest,
      config_digest:$config, scanned_archive_sha256:$scan, registry_image:$registry}' > registry-receipt.json
echo "Verified linux/$arch registry manifest $manifest_digest (loopback only)"
# Seal the exact transferred bytes in a separate runner-local directory.
# Only the small receipt is eligible for public evidence; no image files.
node "$script_dir/release-bundle.cjs" create "$bundle" "$version" "$revision" "$arch" \
    "$evidence" "$archive" "$temporary/layer" > "$temporary/bundle-receipt.json"
seal=$(jq -er '.bundle_digest' "$temporary/bundle-receipt.json")
node "$script_dir/release-bundle.cjs" verify "$bundle" "$version" "$revision" "$arch" "$seal" > "$temporary/verified-receipt.json"
cmp "$temporary/bundle-receipt.json" "$temporary/verified-receipt.json"
cp "$temporary/verified-receipt.json" "$evidence/retention-receipt.json"
echo "Verified runner-local bundle $seal; no durable image storage or publication"
