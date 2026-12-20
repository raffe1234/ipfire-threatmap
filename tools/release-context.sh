#!/bin/bash
# SPDX-FileCopyrightText: 2026 raffe1234
# SPDX-License-Identifier: AGPL-3.0-or-later
# Shared owner/repository/event guard for the private transport and release CI.
set -euo pipefail
version=${1:-}
[[ "$#" -le 1 ]]
[[ "${GITHUB_REPOSITORY:-}" = raffe1234/ipfire-threatmap ]]
[[ "${GITHUB_ACTOR:-}" = raffe1234 && "${GITHUB_TRIGGERING_ACTOR:-}" = raffe1234 ]]
[[ "${STAGING_CONFIRMATION:-}" = 'STAGE PRIVATELY' ]]
ref=${GITHUB_REF:-}
workflow=${GITHUB_WORKFLOW_REF:-}
stable='^[1-9][0-9]*\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)$'
if [[ "${GITHUB_EVENT_NAME:-}" = workflow_dispatch && "$ref" = refs/heads/main ]]; then
    if [[ "$workflow" = raffe1234/ipfire-threatmap/.github/workflows/release-staging.yml@refs/heads/main ]]; then
        [[ -z "$version" || ( "$version" =~ ^(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)(-rc\.[1-9][0-9]*)?$ && ${#version} -le 100 ) ]]
    else
        [[ "$workflow" = raffe1234/ipfire-threatmap/.github/workflows/release.yml@refs/heads/main ]]
        [[ -z "$version" || ( "$version" =~ $stable && "$version" != 1.0.0 && ${#version} -le 100 ) ]]
    fi
else
    [[ "${GITHUB_EVENT_NAME:-}" = push && "$ref" = refs/tags/v* ]]
    [[ "$workflow" = "raffe1234/ipfire-threatmap/.github/workflows/release.yml@$ref" ]]
    tag_version=${ref#refs/tags/v}
    [[ "$tag_version" =~ $stable && "$tag_version" != 1.0.0 && ${#tag_version} -le 100 ]]
    [[ -z "$version" || "$version" = "$tag_version" ]]
fi
