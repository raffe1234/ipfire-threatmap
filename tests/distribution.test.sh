#!/bin/sh
# SPDX-FileCopyrightText: 2026 raffe1234
# SPDX-License-Identifier: AGPL-3.0-or-later
set -eu
script=$(pwd)/tools/archive-source.sh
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
