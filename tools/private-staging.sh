#!/bin/bash
# SPDX-FileCopyrightText: 2026 raffe1234
# SPDX-License-Identifier: AGPL-3.0-or-later
# A private, non-runnable carrier for exact sealed native bundles. Never use
# Docker tag/push on the tested runtime image itself or publish a release.
set -euo pipefail

repository=ghcr.io/raffe1234/ipfire-threatmap-staging
script_dir=$(cd "$(dirname "$0")" && pwd)
[[ "${GITHUB_REPOSITORY:-}" = raffe1234/ipfire-threatmap ]]
[[ "${GITHUB_EVENT_NAME:-}" = workflow_dispatch && "${GITHUB_REF:-}" = refs/heads/main ]]
[[ "${GITHUB_WORKFLOW_REF:-}" = raffe1234/ipfire-threatmap/.github/workflows/release-staging.yml@refs/heads/main ]]
[[ "${GITHUB_ACTOR:-}" = raffe1234 && "${GITHUB_TRIGGERING_ACTOR:-}" = raffe1234 ]]
[[ "${STAGING_CONFIRMATION:-}" = 'STAGE PRIVATELY' ]]
[[ "${STAGING_PACKAGE_ID:-}" =~ ^[1-9][0-9]*$ ]]
[[ "${GITHUB_RUN_ID:-}" =~ ^[1-9][0-9]*$ && "${GITHUB_RUN_ATTEMPT:-}" =~ ^[1-9][0-9]*$ ]]
test -n "${GH_TOKEN:-}"

check_private() {
    # Query the exact package instead of listing the user's packages. The
    # container list endpoint returned HTTP 400 for the Actions installation
    # token. A failed request must not be interpreted as a metadata response.
    local metadata
    if ! metadata=$(gh api --method GET 'user/packages/container/ipfire-threatmap-staging'); then
        echo 'Unable to read staging package metadata with the Actions token; refusing transfer.' >&2
        return 1
    fi
    # Require exactly one object, including its original numeric ID, owner,
    # name, type and private visibility. Never create or push to a new package
    # on an API or validation failure.
    if ! printf '%s\n' "$metadata" | jq -es --arg id "$STAGING_PACKAGE_ID" '
          if length == 1 and (.[0] | type == "object") then
            .[0] | .name == "ipfire-threatmap-staging" and
            .package_type == "container" and .visibility == "private" and
            (.owner | type == "object") and .owner.login == "raffe1234" and
            (.id | type == "number") and (.id | tostring) == $id
          else false end' >/dev/null; then
        echo 'Private staging package is missing, changed, not private or has invalid metadata; refusing transfer.' >&2
        return 1
    fi
}
if [[ "$#" = 1 && "$1" = check ]]; then
    check_private
    echo 'Approved staging package exists and is private.'
    exit 0
fi
[[ "$#" = 6 && ( "$1" = store || "$1" = retrieve ) ]]
mode=$1
version=$2
revision=$3
arch=$4
bundle=$5
evidence=$6
[[ "$version" =~ ^(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)(-rc\.[1-9][0-9]*)?$ && ${#version} -le 100 ]]
[[ "$revision" =~ ^[0-9a-f]{40}$ && "$revision" = "$GITHUB_SHA" ]]
[[ "$arch" = amd64 || "$arch" = arm64 ]]
tag="bundle-$GITHUB_RUN_ID-$GITHUB_RUN_ATTEMPT-$arch"
reference="$repository:$tag"
seal=$(jq -er '.bundle_digest | select(test("^sha256:[0-9a-f]{64}$"))' "$evidence/retention-receipt.json")
check_private
temporary=$(mktemp -d)
container=''
cleanup() {
    if [ -n "$container" ]; then docker rm -f "$container" >/dev/null || true; fi
    rm -rf "$temporary"
}
trap cleanup EXIT
umask 077
export DOCKER_CONFIG="$temporary/docker-config"
mkdir "$DOCKER_CONFIG"

verify_bundle() {
    node "$script_dir/release-bundle.cjs" verify "$bundle" "$version" "$revision" "$arch" "$seal" > "$temporary/receipt.json"
    cmp "$temporary/receipt.json" "$evidence/retention-receipt.json"
}

# The carrier is just a transport envelope. Original registry blobs, scan
# archive and evidence are untouched and remain recoverable by content hash.
if [ "$mode" = store ]; then
    [[ "$(basename "$bundle")" = threatmap-native-bundle ]]
    test ! -e "$evidence/staging-receipt.json"
    verify_bundle
    tar -C "$(dirname "$bundle")" -cf "$temporary/carrier.tar" threatmap-native-bundle
    docker import --platform "linux/$arch" "$temporary/carrier.tar" "$reference" >/dev/null
    # Re-check immediately before transferring, and again after transfer.
    check_private
    printf '%s' "$GH_TOKEN" | docker login ghcr.io -u "$GITHUB_ACTOR" --password-stdin >/dev/null
    docker push "$reference" | tee "$temporary/push.log"
    carrier=$(awk -v tag="$tag:" '$1 == tag && $2 == "digest:" { print $3 }' "$temporary/push.log")
    [[ "$carrier" =~ ^sha256:[0-9a-f]{64}$ ]]
    check_private
    jq -n --arg package_id "$STAGING_PACKAGE_ID" --arg repository "$repository" \
      --arg tag "$tag" --arg digest "$carrier" --arg version "$version" \
      --arg revision "$revision" --arg arch "$arch" --arg seal "$seal" \
      --arg run "$GITHUB_RUN_ID" --arg attempt "$GITHUB_RUN_ATTEMPT" \
      '{format:1,package_id:$package_id,repository:$repository,tag:$tag,carrier_digest:$digest,
        version:$version,revision:$revision,architecture:$arch,bundle_digest:$seal,run_id:$run,run_attempt:$attempt}' \
      > "$temporary/staging-receipt.json"
    cp "$temporary/staging-receipt.json" "$evidence/staging-receipt.json"
    echo "Private carrier stored for linux/$arch; independent retrieval still required."
else
    test ! -e "$bundle"
    carrier=$(jq -er --arg package_id "$STAGING_PACKAGE_ID" --arg repository "$repository" \
      --arg tag "$tag" --arg version "$version" --arg revision "$revision" --arg arch "$arch" \
      --arg seal "$seal" --arg run "$GITHUB_RUN_ID" --arg attempt "$GITHUB_RUN_ATTEMPT" '
      select(.format == 1 and .package_id == $package_id and .repository == $repository and
        .tag == $tag and .version == $version and .revision == $revision and .architecture == $arch and
        .bundle_digest == $seal and .run_id == $run and .run_attempt == $attempt) |
      .carrier_digest | select(test("^sha256:[0-9a-f]{64}$"))' "$evidence/staging-receipt.json")
    printf '%s' "$GH_TOKEN" | docker login ghcr.io -u "$GITHUB_ACTOR" --password-stdin >/dev/null
    # Never execute the carrier. Pull its immutable digest on the separate
    # runner, copy the sealed directory from a stopped container, then verify.
    docker pull --platform "linux/$arch" "$repository@$carrier"
    container=$(docker create --platform "linux/$arch" --entrypoint /not-a-runnable-image "$repository@$carrier")
    mkdir -m 700 "$bundle"
    docker cp "$container:/threatmap-native-bundle/." "$bundle"
    verify_bundle
    check_private
    echo "Retrieved and verified exact private native bundle for linux/$arch."
fi
