#!/bin/sh
# SPDX-FileCopyrightText: 2026 raffe1234
# SPDX-License-Identifier: AGPL-3.0-or-later
# Online check/download: run as root only inside a disposable image container.
# Offline verify modes run as an ordinary user on the build host.
# Checks/downloads exact Debian-format sources from signed APT repositories
# and a verified retained local libloc source package mounted at /libloc-source.
# No source lookup or download occurs during normal application execution.
set -eu
# Verify an exact, complete three-file Debian source package against the
# manifest emitted by the build that produced the image. Also usable on the
# host for offline verification (no APT, root or container required).
verify_libloc_source() (
    dir=$1
    manifest=$2
    version=$3
    printf '%s\n' "$version" | grep -Eq '^[0-9][a-zA-Z0-9.+~_-]*$' || return 1
    case "$manifest" in /*) ;; *) manifest="$PWD/$manifest" ;; esac
    dsc="libloc_$version.dsc"
    original="libloc_${version%-*}.orig.tar.gz"
    packaging="libloc_$version.debian.tar.xz"
    [ -s "$manifest" ] && [ -f "$dir/$dsc" ] || return 1
    awk -v d="$dsc" -v o="$original" -v p="$packaging" '
        NF != 2 || length($1) != 64 || $1 !~ /^[0-9a-f]+$/ {bad=1}
        {count[$2]++; n++}
        END {exit (bad || n!=3 || count[d]!=1 || count[o]!=1 || count[p]!=1)}
    ' "$manifest" || return 1
    grep -Fx "Source: libloc" "$dir/$dsc" >/dev/null || return 1
    grep -Fx "Version: $version" "$dir/$dsc" >/dev/null || return 1
    cd "$dir" && sha256sum -c "$manifest" >&2
)
# Offline completeness and integrity check, against the preserved candidate
# inventory. APT authenticity is established at download time, not by this
# check. Require the exact files listed by each .dsc, including their hashes.
verify_source_package() (
    dir=$1
    name=$2
    version=$3
    cd "$dir" || return 1
    [ -s SHA256SUMS ] || return 1
    # Reject symlinks, extra files and extra descriptors; accept only ordinary
    # source-package filenames. A source version may include a Debian epoch.
    set -- *.dsc
    [ "$#" -eq 1 ] && [ -f "$1" ] && [ ! -L "$1" ] || return 1
    dsc=$1
    printf '%s\n' "$dsc" | grep -Eq '^[A-Za-z0-9][A-Za-z0-9.+~_-]*\.dsc$' || return 1
    grep -Fx "Source: $name" "$dsc" >/dev/null || return 1
    grep -Fx "Version: $version" "$dsc" >/dev/null || return 1
    awk '
        /^Checksums-Sha256:$/ { section=1; next }
        /^[^ ]/ { section=0 }
        section && /^ / {
            if (NF!=3 || length($1)!=64 || $1 !~ /^[0-9a-f]+$/ ||
                $2 !~ /^[0-9]+$/ || $3 !~ /^[A-Za-z0-9][A-Za-z0-9.+~_-]*$/ ||
                seen[$3]++ || $3 ~ /\.dsc$/ || $3=="SHA256SUMS") exit 1
            print $1 "  " $3; n++
        }
        END {if (!n) exit 1}
    ' "$dsc" > "$tmp/payload" || return 1
    { cat "$tmp/payload"; sha256sum -- "$dsc"; } | LC_ALL=C sort > "$tmp/expected"
    LC_ALL=C sort SHA256SUMS > "$tmp/recorded"
    cmp -s "$tmp/expected" "$tmp/recorded" || return 1
    # Compare directory members to the expected descriptor, payload and manifest.
    for f in .[!.]* ..?* *; do
        [ -e "$f" ] || [ -L "$f" ] || continue
        [ -f "$f" ] && [ ! -L "$f" ] || return 1
        printf '%s\n' "$f"
    done > "$tmp/entries"
    LC_ALL=C sort "$tmp/entries" > "$tmp/actual"
    { cut -c67- "$tmp/expected"; printf '%s\n' SHA256SUMS; } | LC_ALL=C sort > "$tmp/names"
    cmp -s "$tmp/names" "$tmp/actual" || return 1
    # Check every expected file before hashing.
    while read -r hash file; do
        [ -f "$file" ] && [ ! -L "$file" ] || return 1
    done < "$tmp/expected"
    sha256sum -c "$tmp/expected" >&2
)
if [ "${1:-}" = verify ]; then
    [ "$#" -eq 4 ] || { echo "Usage: dependency-sources.sh verify SOURCE_DIRECTORY PACKAGES.tsv LIBLOC_MANIFEST" >&2; exit 2; }
    [ -d "$2" ] && [ -s "$3" ] && [ -s "$4" ] || exit 2
    tmp=$(mktemp -d)
    trap 'rm -rf "$tmp"' EXIT HUP INT TERM
    # Require valid inventory rows before using them to construct paths.
    awk -F '\t' 'NF!=5 || $3 !~ /^[a-z0-9][a-z0-9+.-]*$/ ||
        $4 !~ /^[0-9][a-zA-Z0-9.+:~_-]*$/ {exit 1}
        {print $3 "\t" $4}' "$3" > "$tmp/inventory" || exit 1
    LC_ALL=C sort -u "$tmp/inventory" > "$tmp/pairs"
    [ -s "$tmp/pairs" ] || exit 1
    tab=$(printf '\t')
    printf 'source_package\tsource_version\tstatus\n'
    failed=0
    while IFS="$tab" read -r name version; do
        dir="$2/$name=$version"
        if [ -d "$dir" ] && [ ! -L "$dir" ] &&
            verify_source_package "$dir" "$name" "$version" &&
            { [ "$name" != libloc ] || verify_libloc_source "$dir" "$4" "$version"; }; then
            printf '%s\t%s\tverified\n' "$name" "$version"
        else
            printf '%s\t%s\tinvalid-or-missing\n' "$name" "$version"
            failed=1
        fi
    done < "$tmp/pairs"
    exit "$failed"
fi
if [ "${1:-}" = verify-libloc ]; then
    [ "$#" -eq 4 ] || exit 2
    verify_libloc_source "$2" "$3" "$4"
    exit
fi
[ "$#" -ge 1 ] && [ "$#" -le 2 ] || {
    echo "Usage: dependency-sources.sh check | download OUTPUT_DIRECTORY | check-build | download-build OUTPUT_DIRECTORY" >&2
    exit 2
}
mode=$1
case "$mode" in
    check|check-build) [ "$#" -eq 1 ] || exit 2 ;;
    download|download-build) [ "$#" -eq 2 ] && [ -d "$2" ] || exit 2 ;;
    *) exit 2 ;;
esac
case "$mode" in
    *-build)
        # Exact build/test-stage inventory and locally generated source.
        inventory=/build-packages.tsv
        manifest=/libloc-source-SHA256SUMS
        retained=/libloc-evidence/source
        mode=${mode%-build}
        ;;
    *)
        inventory=/usr/share/threatmap/packages.tsv
        manifest=/usr/share/threatmap/libloc-source-SHA256SUMS
        retained=/libloc-source
        ;;
esac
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
    # A locally rebuilt libloc source package is not expected in Debian's
    # indexes. Require the exact retained source package AND the image manifest;
    # neither a version assertion nor a matching upstream tag is sufficient.
    if [ "$name" = libloc ]; then
        if verify_libloc_source "$retained" "$manifest" "$version"; then
            if [ "$mode" = download ]; then
                dir="$2/$name=$version"
                mkdir "$dir"
                while read -r hash file; do
                    cp "$retained/$file" "$dir/$file"
                done < "$manifest"
                cp "$manifest" "$dir/SHA256SUMS"
                (cd "$dir" && sha256sum -c SHA256SUMS >&2)
                printf '%s\t%s\tdownloaded\n' "$name" "$version"
            else
                printf '%s\t%s\tretained\n' "$name" "$version"
            fi
        else
            printf '%s\t%s\tmissing\n' "$name" "$version"
            missing=1
        fi
        continue
    fi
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
