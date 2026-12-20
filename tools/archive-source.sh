#!/bin/sh
# SPDX-FileCopyrightText: 2026 raffe1234
# SPDX-License-Identifier: AGPL-3.0-or-later
# Run in the explicitly selected Docker build source tree (see Dockerfile).
# This archive does not contain build metadata or runtime data.
set -eu
[ "$#" -eq 1 ] || { echo "Usage: archive-source.sh OUTPUT.tar.gz" >&2; exit 2; }
# Normalize archive metadata; preserve executable bits, not checkout umask or mtime.
temp=$(mktemp -d)
trap 'rm -rf "$temp"' EXIT HUP INT TERM
export LC_ALL=C
tar --sort=name --format=gnu --mtime=@0 --owner=0 --group=0 --numeric-owner \
    --mode='u+rw,go+r,go-w' -cf "$temp/source.tar" \
    go.mod cmd/threatmap/*.go web LICENSE README.md CHANGELOG.md SECURITY.md CONTRIBUTING.md Dockerfile compose.yaml compose.release.yaml \
    .env.example .dockerignore .gitignore docs tests tools .github/workflows/ci.yml .github/workflows/native-ci.yml .github/workflows/release-preflight.yml .github/workflows/release-staging.yml .github/workflows/release.yml
gzip -n -9c "$temp/source.tar" > "$1"
