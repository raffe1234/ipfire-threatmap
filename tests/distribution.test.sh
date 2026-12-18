#!/bin/sh
# SPDX-FileCopyrightText: 2026 raffe1234
# SPDX-License-Identifier: AGPL-3.0-or-later
set -eu
script=$(pwd)/tools/archive-source.sh
source_audit=$(pwd)/tools/dependency-sources.sh
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT HUP INT TERM
mkdir "$tmp/src"
cd "$tmp/src"
# A synthetic Docker source tree. No actual user files are used.
for dir in web docs tests tools .github/workflows .git secrets; do mkdir -p "$dir"; done
for file in go.mod main.go web/index.html LICENSE README.md CHANGELOG.md Dockerfile compose.yaml \
    .env.example .dockerignore .gitignore docs/INSTALL.md tests/demo.test.cjs tools/archive-source.sh .github/workflows/ci.yml; do
    printf '%s\n' "$file" > "$file"
done
printf 'private\n' > .env
printf 'private\n' > .git/config
printf 'private\n' > private.sqlite3
printf 'private\n' > secrets/password
sh "$script" "$tmp/one.tar.gz"
# Change mtime and checkout write bits, but not contents.
find . -type f -exec touch -t 200001010000 {} +
find . -type f -exec chmod 0664 {} +
sh "$script" "$tmp/two.tar.gz"
cmp "$tmp/one.tar.gz" "$tmp/two.tar.gz"
tar -tzf "$tmp/one.tar.gz" | grep -v '/$' | LC_ALL=C sort > "$tmp/actual"
printf '%s\n' go.mod main.go web/index.html LICENSE README.md CHANGELOG.md Dockerfile compose.yaml \
    .env.example .dockerignore .gitignore docs/INSTALL.md tests/demo.test.cjs tools/archive-source.sh .github/workflows/ci.yml \
    | LC_ALL=C sort > "$tmp/expected"
cmp "$tmp/expected" "$tmp/actual"
printf 'changed\n' > main.go
sh "$script" "$tmp/two.tar.gz"
if cmp -s "$tmp/one.tar.gz" "$tmp/two.tar.gz"; then
    echo "Source archive did not change after source edit" >&2
    exit 1
fi
echo "Source archive normalization, content changes and private root-file exclusion: OK"


# Synthetic retained source-package evidence: never treat a missing, altered,
# mismatched or incomplete source package as available.
mkdir "$tmp/libloc"
version=0.9.20-1+threatmap1
dsc="libloc_$version.dsc"
original=libloc_0.9.20.orig.tar.gz
packaging="libloc_$version.debian.tar.xz"
printf 'Source: libloc\nVersion: %s\n' "$version" > "$tmp/libloc/$dsc"
printf 'upstream source\n' > "$tmp/libloc/$original"
printf 'packaging\n' > "$tmp/libloc/$packaging"
(cd "$tmp/libloc" && sha256sum "$original" "$dsc" "$packaging") > "$tmp/manifest"
sh "$source_audit" verify-libloc "$tmp/libloc" "$tmp/manifest" "$version"
reject() {
    if sh "$source_audit" verify-libloc "$tmp/libloc" "$1" "$2"; then
        echo 'Invalid libloc source evidence accepted' >&2
        exit 1
    fi
}
reject "$tmp/manifest" 0.9.20-1+threatmap2
head -n 2 "$tmp/manifest" > "$tmp/incomplete-manifest"
reject "$tmp/incomplete-manifest" "$version"
printf 'tampered\n' >> "$tmp/libloc/$original"
reject "$tmp/manifest" "$version"
rm "$tmp/libloc/$packaging"
reject "$tmp/manifest" "$version"
echo "Retained libloc source evidence: valid source accepted, invalid evidence rejected"
