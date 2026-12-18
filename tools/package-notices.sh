#!/bin/sh
# SPDX-FileCopyrightText: 2026 raffe1234
# SPDX-License-Identifier: AGPL-3.0-or-later
# Read-only audit of copyright files in a Debian-format package inventory.
# Run on a trusted image or synthetic test fixture. Symlinked Debian
# documentation directories are normal; the file contents are hashed.
set -eu
[ "$#" -eq 2 ] && [ -s "$1" ] && [ -d "$2" ] || {
    echo 'Usage: package-notices.sh PACKAGES.tsv DOC_DIRECTORY' >&2
    exit 2
}
inventory=$1
docs=$2
awk -F '\t' '
    NF!=5 || $1 !~ /^[a-z0-9][a-z0-9+.-]*(:[a-z0-9-]+)?$/ ||
    $2 !~ /^[0-9][a-zA-Z0-9.+:~_-]*$/ || seen[$1]++ {bad=1}
    END {exit (bad || !NR)}
' "$inventory" || exit 1
tab=$(printf '\t')
printf 'binary_package\tbinary_version\tcopyright_sha256\n'
while IFS="$tab" read -r package version source source_version arch || [ -n "$package" ]; do
    file="$docs/${package%%:*}/copyright"
    if [ ! -f "$file" ] || [ ! -s "$file" ]; then
        printf 'Missing package copyright notice: %s\n' "$package" >&2
        exit 1
    fi
    hash=$(sha256sum -- "$file")
    printf '%s\t%s\t%s\n' "$package" "$version" "${hash%% *}"
done < "$inventory"
