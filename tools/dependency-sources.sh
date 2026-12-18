#!/bin/sh
# SPDX-FileCopyrightText: 2026 raffe1234
# SPDX-License-Identifier: AGPL-3.0-or-later
# Run as root only inside a disposable ThreatMap image container.
# Checks/downloads exact Debian-format source versions from signed APT repositories.
# No source lookup or download occurs during normal application execution.
set -eu
[ "$#" -ge 1 ] && [ "$#" -le 2 ] || { echo "Usage: dependency-sources.sh check | download OUTPUT_DIRECTORY" >&2; exit 2; }
mode=$1
case "$mode" in
    check) [ "$#" -eq 1 ] || exit 2 ;;
    download) [ "$#" -eq 2 ] && [ -d "$2" ] || exit 2 ;;
    *) exit 2 ;;
esac
inventory=/usr/share/threatmap/packages.tsv
[ -f /.dockerenv ] && [ "$(id -u)" -eq 0 ] && [ -s "$inventory" ] || {
    echo "Use a disposable ThreatMap container with its installed package inventory." >&2; exit 2;
}
# Use the existing trusted keyrings, but request only source indexes.
# These modifications are confined to the disposable container.
for f in /etc/apt/sources.list.d/*.sources; do
    [ -f "$f" ] || continue
    sed -i 's/^Types:.*$/Types: deb-src/' "$f"
done
for f in /etc/apt/sources.list /etc/apt/sources.list.d/*.list; do
    [ -f "$f" ] || continue
    sed -i 's/^deb /deb-src /' "$f"
done
apt-get update -o APT::Update::Error-Mode=any >&2
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT HUP INT TERM
# Record each distinct source package/version, not one row for every binary.
cut -f3,4 "$inventory" | LC_ALL=C sort -u > "$tmp/pairs"
tab=$(printf '\t')
printf 'source_package\tsource_version\tstatus\n'
missing=0
while IFS="$tab" read -r name version; do
    # Debian package names and version strings must not be interpreted as options or paths.
    printf '%s\n' "$name" | grep -Eq '^[a-z0-9][a-z0-9+.-]*$' || exit 2
    printf '%s\n' "$version" | grep -Eq '^[0-9][a-zA-Z0-9.+:~_-]*$' || exit 2
    apt-cache showsrc --only-source "$name" > "$tmp/records" 2>/dev/null || true
    if awk -v p="$name" -v v="$version" '
        /^Package: / {pkg=$2}
        /^Version: / {if (pkg==p && $2==v) found=1}
        END {exit !found}
    ' "$tmp/records"; then
        if [ "$mode" = download ]; then
            dir="$2/$name=$version"
            mkdir "$dir"
            # APT validates source file hashes from its authenticated indexes.
            (cd "$dir" && apt-get source --download-only --only-source "$name=$version" >&2)
            # Require a downloaded .dsc, not just a successful command.
            found=0
            for dsc in "$dir"/*.dsc; do [ ! -f "$dsc" ] || found=1; done
            [ "$found" -eq 1 ] || exit 1
            (cd "$dir" && sha256sum -- * > "$tmp/hashes" && cp "$tmp/hashes" SHA256SUMS)
            printf '%s\t%s\tdownloaded\n' "$name" "$version"
        else
            printf '%s\t%s\tindexed\n' "$name" "$version"
        fi
    else
        printf '%s\t%s\tmissing\n' "$name" "$version"
        missing=1
    fi
done < "$tmp/pairs"
# A check reports gaps, but a collection must not claim completeness with gaps.
[ "$mode" = check ] || [ "$missing" -eq 0 ]
