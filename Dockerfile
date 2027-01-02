# CI resolves immutable multi-platform references once for both native builds.
# Mutable defaults remain convenient for local development and Compose.
ARG GO_BASE_IMAGE=golang:1.26-trixie
ARG RUNTIME_BASE_IMAGE=debian:trixie-slim
ARG SOURCE_REVISION=unknown
ARG IMAGE_VERSION=1.23.9-dev
FROM ${GO_BASE_IMAGE} AS build
WORKDIR /src
# Debian stable currently ships libloc 0.9.18, which has a known lookup bug.
# Build a pinned upstream release with its own Debian packaging and preserve
# the exact source package. Only the matching native library enters runtime.
COPY tools/build-libloc.sh /tmp/build-libloc.sh
RUN apt-get update -o APT::Update::Error-Mode=any && apt-get upgrade -y --with-new-pkgs --no-remove --no-install-recommends \
    && apt-get install -y --no-install-recommends ca-certificates curl xz-utils build-essential dpkg-dev libsqlite3-dev \
    && sh /tmp/build-libloc.sh \
    && printf 'libsqlite3-0=%s\n' "$(dpkg-query -W -f='${Version}' libsqlite3-0)" > /sqlite-runtime-package \
    && test "$(dpkg-query -W -f='${Version}' libsqlite3-dev)" = "$(dpkg-query -W -f='${Version}' libsqlite3-0)" \
    && rm -rf /var/lib/apt/lists/* /tmp/build-libloc.sh
COPY go.mod ./
COPY cmd/threatmap/*.go ./cmd/threatmap/
COPY web/assets.go web/assets_test.go ./web/
COPY web/country-flags.svg web/credits.html web/setup.html web/about.html web/situationroom.html web/situationroom.js web/situationroom.css web/skins.css web/skins.js web/index.html web/dashboard.js web/demo-controls.html web/demo-controls.js web/world-data.js web/map.js web/live.js web/stats.js web/history.js web/ips.js web/blocklists.js web/dns.js web/activity.js web/overview.js web/settings.html web/preferences.js web/screen-protection.js web/settings.js web/display-profiles.js web/display-rotation.js web/theme.css ./web/
COPY web/satellite/*.webp web/satellite/manifest.json ./web/satellite/
COPY web/skin-art/*.webp web/skin-art/ARTWORK.md ./web/skin-art/
COPY tools/prepare-sentinel-earth.py tools/archive-source.sh tools/dependency-sources.sh tools/build-libloc.sh tools/package-notices.sh tools/registry-preflight.sh tools/release-index.cjs tools/release-bundle.cjs tools/release-review.cjs tools/private-staging.sh tools/release-delivery.cjs tools/release-publish.cjs tools/automated-delivery.cjs tools/release-context.sh tools/automated-publish.cjs ./tools/
COPY LICENSE README.md CHANGELOG.md SECURITY.md CONTRIBUTING.md Dockerfile compose.yaml compose.release.yaml .env.example .dockerignore .gitignore ./
COPY docs/INSTALL.md docs/USER-GUIDE.md docs/FEEL-GALLERY.md docs/DEVELOPMENT.md docs/MAP-DATA.md docs/MAP-ASSET-SHA256SUMS docs/LICENSES.md docs/LICENSE-REVIEW.md docs/MIT-THROUGH-007.txt docs/HISTORY.md docs/DISTRIBUTION.md docs/SECURITY-REVIEW.md docs/RELEASE.md docs/FAQ.md ./docs/
COPY docs/screenshots/README.md docs/screenshots/SHA256SUMS docs/screenshots/aurora-command-center-extreme-demo.webp docs/screenshots/aurora-security-operations-extreme-demo.webp docs/screenshots/aurora-sentinel-extreme-demo.webp docs/screenshots/christmas-command-center-extreme-demo.webp docs/screenshots/christmas-security-operations-extreme-demo.webp docs/screenshots/christmas-security-operations-medium-demo.webp docs/screenshots/christmas-security-operations-subtle-demo.webp docs/screenshots/christmas-sentinel-extreme-demo.webp docs/screenshots/command-center-demo.gif docs/screenshots/command-center-demo.webp docs/screenshots/command-center-thumb.webp docs/screenshots/dashboard-demo.webp docs/screenshots/dashboard-events-demo.webp docs/screenshots/dashboard-history-demo.webp docs/screenshots/display-profiles-demo.webp docs/screenshots/nexus-orbit-demo-still.webp docs/screenshots/nexus-orbit-demo.gif docs/screenshots/nexus-orbit-live.webp docs/screenshots/nexus-orbit-thumb.webp docs/screenshots/security-operations-demo.gif docs/screenshots/security-operations-demo.webp docs/screenshots/security-operations-thumb.webp docs/screenshots/sentinel-demo-preview.gif docs/screenshots/sentinel-demo.webp docs/screenshots/sentinel-thumb.webp docs/screenshots/tactical-demo.gif docs/screenshots/tactical-demo.webp docs/screenshots/tactical-thumb.webp docs/screenshots/threat-tree-demo-still.webp docs/screenshots/threat-tree-demo.gif docs/screenshots/threat-tree-thumb.webp docs/screenshots/threat-wall-demo-still.webp docs/screenshots/threat-wall-demo.gif docs/screenshots/threat-wall-live.webp docs/screenshots/threat-wall-thumb.webp docs/screenshots/winter-command-center-extreme-demo.webp docs/screenshots/winter-security-operations-extreme-demo.webp docs/screenshots/winter-sentinel-extreme-demo.webp ./docs/screenshots/
COPY tests/situationroom.test.cjs tests/live.test.cjs tests/map.test.cjs tests/stats.test.cjs tests/preferences.test.cjs tests/documentation.test.cjs tests/display-profiles.test.cjs tests/display-rotation.test.cjs tests/screen-protection.test.cjs tests/skins.test.cjs tests/activity.test.cjs tests/history.test.cjs tests/ips.test.cjs tests/blocklists.test.cjs tests/dns.test.cjs tests/overview.test.cjs tests/distribution.test.sh tests/release-index.test.cjs tests/private-staging.test.cjs tests/release-delivery.test.cjs tests/automated-delivery.test.cjs tests/automated-publish.test.cjs ./tests/
COPY .github/workflows/ci.yml .github/workflows/native-ci.yml .github/workflows/release-preflight.yml .github/workflows/release-staging.yml .github/workflows/release.yml ./.github/workflows/
# Archive only the project source/build files; never include .env, .git or runtime data.
RUN awk '/^(#|$|THREATMAP_IP=$|IPFIRE_IP=$)/ { next } { print "Keep local values in .env, not .env.example"; exit 1 }' .env.example
RUN sh tools/archive-source.sh /threatmap-source.tar.gz
# Introduce identity arguments after the expensive dependency/archive layers.
ARG SOURCE_REVISION
ARG IMAGE_VERSION
ARG GO_BASE_IMAGE
ARG RUNTIME_BASE_IMAGE
RUN set -eu; \
    case "$IMAGE_VERSION" in ''|*[!0-9a-z.-]*) exit 1 ;; esac; \
    case "$SOURCE_REVISION" in unknown) ;; ''|*[!0-9a-f]*) exit 1 ;; esac; \
    source_hash=$(sha256sum /threatmap-source.tar.gz | cut -d ' ' -f1); \
    CGO_ENABLED=1 go build -buildvcs=false -tags libloc -trimpath \
       -ldflags="-s -w -X main.buildVersion=$IMAGE_VERSION -X main.buildRevision=$SOURCE_REVISION -X main.buildSourceSHA256=$source_hash" -o /threatmap ./cmd/threatmap; \
    /threatmap --version > /version.txt; \
    patch=$(sed -n 's/^Development patch: //p' /version.txt); \
    test -n "$patch"; \
    printf 'version\t%s\npatch\t%s\nsource_revision\t%s\nsource_sha256\t%s\ngo_base\t%s\nruntime_base\t%s\nplatform\tlinux/%s\n' \
       "$IMAGE_VERSION" "$patch" "$SOURCE_REVISION" "$source_hash" "$GO_BASE_IMAGE" "$RUNTIME_BASE_IMAGE" "$(dpkg --print-architecture)" > /build-info.tsv
# Record the build toolchain and installed packages separately from runtime packages.
RUN dpkg-query -W -f='${db:Status-Status}\t${binary:Package}\t${Version}\t${source:Package}\t${source:Version}\t${Architecture}\n' \
    | awk -F '\t' '$1 == "installed" {sub(/^[^\t]*\t/, ""); print}' \
    | LC_ALL=C sort > /build-packages.tsv \
    && test -s /build-packages.tsv

# Keep notices from the exact Go toolchain that built the executable, including
# bundled standard-library components. Do not copy build-only command sources.
RUN mkdir -p /go-notices \
    && go version -m /threatmap > /go-notices/build.txt \
    && cd "$(go env GOROOT)" && cp LICENSE PATENTS /go-notices/ \
    && find src -path src/cmd -prune -o -type f \( -name LICENSE -o -name PATENTS -o -name NOTICE -o -name COPYING \) \
       -exec cp --parents -t /go-notices/ {} +

FROM build AS test
RUN test -z "$(gofmt -l .)" && go vet -tags libloc ./... && go test -race -tags libloc ./... && sh tests/distribution.test.sh

FROM ${RUNTIME_BASE_IMAGE} AS runtime
COPY --from=build /sqlite-runtime-package /sqlite-runtime-package
COPY --from=build /libloc-runtime.deb /tmp/libloc-runtime.deb
COPY --from=build /libloc-build-metadata.txt /usr/share/threatmap/libloc-build-metadata.txt
COPY --from=build /libloc-source-SHA256SUMS /usr/share/threatmap/libloc-source-SHA256SUMS
COPY --from=build /libloc-library-SHA256SUMS /usr/share/threatmap/libloc-library-SHA256SUMS
COPY --from=build /var/lib/location/signing-key.pem /var/lib/location/signing-key.pem
RUN apt-get update -o APT::Update::Error-Mode=any && apt-get upgrade -y --with-new-pkgs --no-remove --no-install-recommends \
    && apt-get install -y --no-install-recommends ca-certificates xz-utils "$(cat /sqlite-runtime-package)" /tmp/libloc-runtime.deb \
    && test "$(cat /sqlite-runtime-package)" = "libsqlite3-0=$(dpkg-query -W -f='${Version}' libsqlite3-0)" \
    && test "$(dpkg-query -W -f='${Version}' libloc1)" = "$(dpkg-deb -f /tmp/libloc-runtime.deb Version)" \
    && hash="$(sha256sum /tmp/libloc-runtime.deb | cut -d ' ' -f1)" \
    && printf 'runtime_deb_sha256\t%s\n' "$hash" > /usr/share/threatmap/libloc-runtime-metadata.txt \
    && grep -Fx "$(cat /usr/share/threatmap/libloc-runtime-metadata.txt)" /usr/share/threatmap/libloc-build-metadata.txt \
    && sha256sum -c /usr/share/threatmap/libloc-library-SHA256SUMS \
    && rm -rf /var/lib/apt/lists/* /tmp/libloc-runtime.deb /sqlite-runtime-package
COPY --from=build /threatmap /threatmap
COPY --from=build /threatmap-source.tar.gz /usr/share/threatmap/source.tar.gz
COPY --from=build /src/LICENSE /usr/share/threatmap/LICENSE
COPY --from=build /go-notices/ /usr/share/threatmap/licenses/go/
COPY --from=build /build-packages.tsv /usr/share/threatmap/build-packages.tsv
COPY --from=build /build-info.tsv /usr/share/threatmap/build-info.tsv
# Binary package, version, source package, source version, architecture (TSV).
RUN dpkg-query -W -f='${db:Status-Status}\t${binary:Package}\t${Version}\t${source:Package}\t${source:Version}\t${Architecture}\n' \
    | awk -F '\t' '$1 == "installed" {sub(/^[^\t]*\t/, ""); print}' \
    | LC_ALL=C sort > /usr/share/threatmap/packages.tsv \
    && test -s /usr/share/threatmap/packages.tsv
# Internal inspection files only; no runtime configuration, secrets or history.
RUN cd /usr/share/threatmap \
    && test "$(awk -F '\t' '$1 == "platform" {print $2}' build-info.tsv)" = "linux/$(dpkg --print-architecture)" \
    && test "$(awk -F '\t' '$1 == "source_sha256" {print $2}' build-info.tsv)" = "$(sha256sum source.tar.gz | cut -d ' ' -f1)" \
    && sha256sum source.tar.gz LICENSE build-info.tsv build-packages.tsv packages.tsv licenses/go/build.txt \
       libloc-build-metadata.txt libloc-runtime-metadata.txt libloc-source-SHA256SUMS libloc-library-SHA256SUMS /threatmap > SHA256SUMS
RUN mkdir -p /data /history /demo-history && chown 65532:65532 /data /history /demo-history && chmod 0700 /data /history /demo-history
# Ship only the final root filesystem. Earlier Debian layers can still
# contain upgraded binaries and deleted package files; neither those layers
# nor build-stage artifacts should be distributed with the final image.
# This is a Debian runtime copied into a single layer, not a static binary.
FROM scratch
ARG SOURCE_REVISION
ARG IMAGE_VERSION
COPY --from=runtime / /
ENV PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin
LABEL io.github.raffe1234.ipfire-threatmap.license="AGPL-3.0-or-later" \
      org.opencontainers.image.title="IPFire ThreatMap" \
      org.opencontainers.image.documentation="https://github.com/raffe1234/ipfire-threatmap/blob/main/docs/INSTALL.md" \
      org.opencontainers.image.source="https://github.com/raffe1234/ipfire-threatmap" \
      org.opencontainers.image.revision="$SOURCE_REVISION" \
      org.opencontainers.image.version="$IMAGE_VERSION"
USER 65532:65532
EXPOSE 1514/udp 8098/tcp
ENTRYPOINT ["/threatmap"]
