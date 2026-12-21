#!/bin/sh
# SPDX-FileCopyrightText: 2026 raffe1234
# SPDX-License-Identifier: AGPL-3.0-or-later
set -eu
# Changes to the reviewed local map/flag data require an explicit provenance update.
sha256sum -c docs/MAP-ASSET-SHA256SUMS
(
    cd web/skin-art
    sed -n '/^[0-9a-f]\{64\}  .*\.webp$/p' ARTWORK.md | sha256sum -c -
)
(
    cd docs/screenshots
    sha256sum -c SHA256SUMS
)
script=$(pwd)/tools/archive-source.sh
source_audit=$(pwd)/tools/dependency-sources.sh
notice_audit=$(pwd)/tools/package-notices.sh
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT HUP INT TERM
mkdir "$tmp/src"
cd "$tmp/src"
# A synthetic Docker source tree. No actual user files are used.
for dir in cmd/threatmap web docs docs/screenshots tests tools .github/workflows .git secrets; do mkdir -p "$dir"; done
for file in go.mod cmd/threatmap/main.go cmd/threatmap/version.go web/assets.go web/assets_test.go web/index.html LICENSE README.md CHANGELOG.md SECURITY.md CONTRIBUTING.md Dockerfile compose.yaml compose.release.yaml \
    .env.example .dockerignore .gitignore docs/INSTALL.md docs/USER-GUIDE.md tests/demo.test.cjs tools/archive-source.sh .github/workflows/ci.yml .github/workflows/native-ci.yml .github/workflows/release-preflight.yml .github/workflows/release-staging.yml .github/workflows/release.yml; do
    printf '%s\n' "$file" > "$file"
done
# Exercise a nested binary documentation asset, not a real screenshot.
printf '\000\001\002\377' > docs/screenshots/demo.webp
printf 'private\n' > .env
printf 'private\n' > .git/config
printf 'private\n' > private.sqlite3
printf 'private\n' > cmd/threatmap/.env
printf 'private\n' > cmd/threatmap/private.sqlite3
printf 'private\n' > secrets/password
sh "$script" "$tmp/one.tar.gz"
# Change mtime and checkout write bits, but not contents.
find . -type f -exec touch -t 200001010000 {} +
find . -type f -exec chmod 0664 {} +
sh "$script" "$tmp/two.tar.gz"
cmp "$tmp/one.tar.gz" "$tmp/two.tar.gz"
tar -tzf "$tmp/one.tar.gz" | grep -v '/$' | LC_ALL=C sort > "$tmp/actual"
printf '%s\n' go.mod cmd/threatmap/main.go cmd/threatmap/version.go web/assets.go web/assets_test.go web/index.html LICENSE README.md CHANGELOG.md SECURITY.md CONTRIBUTING.md Dockerfile compose.yaml compose.release.yaml \
    .env.example .dockerignore .gitignore docs/INSTALL.md docs/USER-GUIDE.md docs/screenshots/demo.webp tests/demo.test.cjs tools/archive-source.sh .github/workflows/ci.yml .github/workflows/native-ci.yml .github/workflows/release-preflight.yml .github/workflows/release-staging.yml .github/workflows/release.yml \
    | LC_ALL=C sort > "$tmp/expected"
cmp "$tmp/expected" "$tmp/actual"
tar -xOzf "$tmp/one.tar.gz" docs/USER-GUIDE.md | cmp - docs/USER-GUIDE.md
tar -xOzf "$tmp/one.tar.gz" docs/screenshots/demo.webp | cmp - docs/screenshots/demo.webp
printf 'changed\n' > cmd/threatmap/main.go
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

# Offline full-inventory verification: simulate an epoch and a native Debian
# package, plus libloc. No network, root, or real dependency downloads.
mkdir "$tmp/collection"
deb="$tmp/collection/sample=1:2.0-1"
loc="$tmp/collection/libloc=$version"
mkdir "$deb" "$loc"
printf 'sample package\n' > "$deb/sample_2.0.orig.tar.gz"
printf 'Debian patch\n' > "$deb/sample_2.0-1.debian.tar.xz"
printf 'upstream source\n' > "$loc/$original"
printf 'packaging\n' > "$loc/$packaging"
make_descriptor() (
    cd "$1"
    package=$2
    ver=$3
    descriptor=$4
    shift 4
    {
        printf 'Source: %s\nVersion: %s\nChecksums-Sha256:\n' "$package" "$ver"
        for file in "$@"; do
            hash=$(sha256sum "$file" | cut -d ' ' -f1)
            printf ' %s %s %s\n' "$hash" "$(wc -c < "$file")" "$file"
        done
        printf 'Files:\n'
    } > "$descriptor"
    sha256sum -- * > "$tmp/fixture-hashes"
    cp "$tmp/fixture-hashes" SHA256SUMS
)
make_descriptor "$deb" sample 1:2.0-1 sample_2.0-1.dsc sample_2.0.orig.tar.gz sample_2.0-1.debian.tar.xz
make_descriptor "$loc" libloc "$version" "$dsc" "$original" "$packaging"
cp "$loc/SHA256SUMS" "$tmp/image-libloc-manifest"
printf 'sample\t1:2.0-1\tsample\t1:2.0-1\tamd64\nsample-dev\t1:2.0-1\tsample\t1:2.0-1\tamd64\nlibloc1\t%s\tlibloc\t%s\tamd64\n' "$version" "$version" > "$tmp/packages.tsv"
verify_collection() {
    sh "$source_audit" verify "$tmp/collection" "$tmp/packages.tsv" "$tmp/image-libloc-manifest"
}
reject_collection() {
    if verify_collection; then
        echo 'Invalid source collection accepted' >&2
        exit 1
    fi
}
verify_collection
cp "$deb/SHA256SUMS" "$tmp/deb-hashes"
# Merely regenerating hashes cannot disguise a changed payload.
printf 'tampered\n' >> "$deb/sample_2.0.orig.tar.gz"
(cd "$deb" && sha256sum -- *.dsc *.tar.* > "$tmp/fixture-hashes" && cp "$tmp/fixture-hashes" SHA256SUMS)
reject_collection
printf 'sample package\n' > "$deb/sample_2.0.orig.tar.gz"
cp "$tmp/deb-hashes" "$deb/SHA256SUMS"
verify_collection
# Missing files, extras, symlinks, altered source metadata and an incomplete
# inventory pair all fail even if other source packages remain available.
mv "$deb/sample_2.0.orig.tar.gz" "$tmp/moved-source"
reject_collection
ln -s "$tmp/moved-source" "$deb/sample_2.0.orig.tar.gz"
reject_collection
rm "$deb/sample_2.0.orig.tar.gz"
mv "$tmp/moved-source" "$deb/sample_2.0.orig.tar.gz"
touch "$deb/.unexpected"
reject_collection
rm "$deb/.unexpected"
sed 's/Version: 1:2.0-1/Version: 1:2.0-2/' "$deb/sample_2.0-1.dsc" > "$tmp/wrong-dsc"
cp "$deb/sample_2.0-1.dsc" "$tmp/right-dsc"
cp "$tmp/wrong-dsc" "$deb/sample_2.0-1.dsc"
(cd "$deb" && sha256sum -- *.dsc *.tar.* > "$tmp/fixture-hashes" && cp "$tmp/fixture-hashes" SHA256SUMS)
reject_collection
cp "$tmp/right-dsc" "$deb/sample_2.0-1.dsc"
cp "$tmp/deb-hashes" "$deb/SHA256SUMS"
cp "$tmp/packages.tsv" "$tmp/original-inventory"
printf 'missing\t1\tmissing\t1\tamd64\n' >> "$tmp/packages.tsv"
reject_collection
cp "$tmp/original-inventory" "$tmp/packages.tsv"
# A new self-consistent source package is still not the image's libloc source.
printf 'different upstream\n' > "$loc/$original"
rm "$loc/SHA256SUMS"
make_descriptor "$loc" libloc "$version" "$dsc" "$original" "$packaging"
reject_collection
printf 'upstream source\n' > "$loc/$original"
rm "$loc/SHA256SUMS"
make_descriptor "$loc" libloc "$version" "$dsc" "$original" "$packaging"
verify_collection
echo 'Offline dependency source collection verification: OK'

# Runtime notice evidence includes each binary package, including multiarch
# names and Debian's shared documentation directories.
mkdir -p "$tmp/doc/sample" "$tmp/doc/libloc1"
printf 'sample copyright\n' > "$tmp/doc/sample/copyright"
printf 'libloc copyright\n' > "$tmp/doc/libloc1/copyright"
ln -s sample "$tmp/doc/sample-dev"
printf 'sample:amd64\t1:2.0-1\tsample\t1:2.0-1\tamd64\nsample-dev\t1:2.0-1\tsample\t1:2.0-1\tamd64\nlibloc1\t%s\tlibloc\t%s\tamd64\n' "$version" "$version" > "$tmp/notices-inventory"
sh "$notice_audit" "$tmp/notices-inventory" "$tmp/doc" > "$tmp/notices"
test "$(wc -l < "$tmp/notices")" -eq 4
test "$(awk -F '\t' '$1 == "sample:amd64" {print $3}' "$tmp/notices")" = "$(sha256sum "$tmp/doc/sample/copyright" | cut -d ' ' -f1)"
test "$(awk -F '\t' '$1 == "sample-dev" {print $3}' "$tmp/notices")" = "$(sha256sum "$tmp/doc/sample/copyright" | cut -d ' ' -f1)"
reject_notices() {
    if sh "$notice_audit" "$tmp/notices-inventory" "$tmp/doc"; then
        echo 'Invalid notice inventory accepted' >&2
        exit 1
    fi
}
: > "$tmp/doc/libloc1/copyright"
reject_notices
rm "$tmp/doc/libloc1/copyright"
reject_notices
printf 'libloc copyright\n' > "$tmp/doc/libloc1/copyright"
printf '../sample\t1\tsample\t1\tall\n' >> "$tmp/notices-inventory"
reject_notices
echo 'Runtime notice audit: valid and shared notices accepted, empty, missing and invalid entries rejected'
