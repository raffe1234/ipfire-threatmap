# CI resolves immutable multi-platform references once for both native builds.
# Mutable defaults remain convenient for local development and Compose.
ARG GO_BASE_IMAGE=golang:1.26-trixie
ARG RUNTIME_BASE_IMAGE=debian:trixie-slim
FROM ${GO_BASE_IMAGE} AS build
WORKDIR /src
# Debian stable currently ships libloc 0.9.18, which has a known lookup bug.
# Use IPFire's signed package repository (see https://www.ipfire.org/location/install).
# Refresh installed base packages as well as requested dependencies. Stay on
# the configured signed Debian stable/security repositories.
RUN apt-get update -o APT::Update::Error-Mode=any && apt-get upgrade -y --with-new-pkgs --no-remove --no-install-recommends \
    && apt-get install -y --no-install-recommends ca-certificates curl gnupg xz-utils \
    && curl --fail --location --retry 3 --max-time 120 \
       https://repo.ipfire.org/debian/libloc/master/E4D20FA6FAA108D54ABDFC6541836ADF9D5E2AD9.asc \
       -o /usr/share/keyrings/libloc.asc \
    && fingerprint="$(gpg --batch --show-keys --with-colons /usr/share/keyrings/libloc.asc | awk -F: '$1=="pub"{n++} $1=="fpr" && n==1 && !seen++{print $10} END{if(n!=1)exit 1}')" \
    && test "$fingerprint" = E4D20FA6FAA108D54ABDFC6541836ADF9D5E2AD9 \
    && echo 'deb [signed-by=/usr/share/keyrings/libloc.asc] https://repo.ipfire.org/debian/libloc/master trixie main' > /etc/apt/sources.list.d/libloc.list \
    && apt-get update -o APT::Update::Error-Mode=any && apt-get install -y --no-install-recommends libloc-dev location libsqlite3-dev \
    && version="$(dpkg-query -W -f='${Version}' libloc-dev)" \
    && dpkg --compare-versions "$version" ge 0.9.19 \
    && for pkg in libloc1t64 libloc1; do \
         if [ "$(dpkg-query -W -f='${db:Status-Status}' "$pkg" 2>/dev/null || true)" = installed ]; then \
           runtime_version="$(dpkg-query -W -f='${Version}' "$pkg")"; \
           if [ "$runtime_version" = "$version" ]; then printf '%s=%s\n' "$pkg" "$runtime_version" > /libloc-runtime-package; break; fi; \
         fi; \
       done \
    && test -s /libloc-runtime-package \
    && printf 'libsqlite3-0=%s\n' "$(dpkg-query -W -f='${Version}' libsqlite3-0)" > /sqlite-runtime-package \
    && test "$(dpkg-query -W -f='${Version}' libsqlite3-dev)" = "$(dpkg-query -W -f='${Version}' libsqlite3-0)" \
    && location --version \
    && for spec in "libloc-dev=$version" "location=$(dpkg-query -W -f='${Version}' location)" "$(cat /libloc-runtime-package)"; do \
         printf '\n=== %s ===\n' "$spec"; \
         apt-cache policy "${spec%%=*}" && apt-cache show "$spec" || exit 1; \
       done > /libloc-build-metadata.txt \
    && rm -rf /var/lib/apt/lists/*
COPY go.mod *.go ./
COPY web/country-flags.svg web/credits.html web/setup.html web/about.html web/situationroom.html web/situationroom.js web/situationroom.css web/index.html web/dashboard.js web/demo-controls.html web/demo-controls.js web/world-data.js web/map.js web/live.js web/stats.js web/history.js web/ips.js web/blocklists.js web/dns.js web/activity.js web/overview.js web/settings.html web/preferences.js web/settings.js web/theme.css ./web/
COPY web/satellite/*.webp web/satellite/manifest.json ./web/satellite/
COPY tools/prepare-sentinel-earth.py tools/archive-source.sh tools/dependency-sources.sh ./tools/
COPY LICENSE README.md CHANGELOG.md Dockerfile compose.yaml .env.example .dockerignore .gitignore ./
COPY docs/INSTALL.md docs/DEVELOPMENT.md docs/MAP-DATA.md docs/LICENSES.md docs/MIT-THROUGH-007.txt docs/HISTORY.md docs/DISTRIBUTION.md ./docs/
COPY tests/situationroom.test.cjs tests/live.test.cjs tests/map.test.cjs tests/stats.test.cjs tests/preferences.test.cjs tests/activity.test.cjs tests/history.test.cjs tests/ips.test.cjs tests/blocklists.test.cjs tests/dns.test.cjs tests/overview.test.cjs tests/distribution.test.sh ./tests/
COPY .github/workflows/ci.yml ./.github/workflows/
# Archive only the project source/build files; never include .env, .git or runtime data.
RUN awk '/^(#|$|THREATMAP_IP=$|IPFIRE_IP=$)/ { next } { print "Keep local values in .env, not .env.example"; exit 1 }' .env.example
RUN sh tools/archive-source.sh /threatmap-source.tar.gz
RUN CGO_ENABLED=1 go build -buildvcs=false -tags libloc -trimpath -ldflags="-s -w" -o /threatmap .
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

FROM ${RUNTIME_BASE_IMAGE}
ARG GO_BASE_IMAGE
ARG RUNTIME_BASE_IMAGE
ARG SOURCE_REVISION=unknown
LABEL io.github.raffe1234.ipfire-threatmap.license="AGPL-3.0-or-later" \
      org.opencontainers.image.documentation="https://github.com/raffe1234/ipfire-threatmap/blob/main/docs/LICENSES.md" \
      org.opencontainers.image.source="https://github.com/raffe1234/ipfire-threatmap" \
      org.opencontainers.image.revision="$SOURCE_REVISION"
COPY --from=build /sqlite-runtime-package /sqlite-runtime-package
RUN apt-get update -o APT::Update::Error-Mode=any && apt-get upgrade -y --with-new-pkgs --no-remove --no-install-recommends \
    && apt-get install -y --no-install-recommends ca-certificates xz-utils "$(cat /sqlite-runtime-package)" && rm -rf /var/lib/apt/lists/*
COPY --from=build /usr/share/keyrings/libloc.asc /usr/share/keyrings/libloc.asc
COPY --from=build /etc/apt/sources.list.d/libloc.list /etc/apt/sources.list.d/libloc.list
COPY --from=build /libloc-runtime-package /libloc-runtime-package
RUN apt-get update -o APT::Update::Error-Mode=any && apt-get install -y --no-install-recommends "$(cat /libloc-runtime-package)" \
    && test "$(cat /sqlite-runtime-package)" = "libsqlite3-0=$(dpkg-query -W -f='${Version}' libsqlite3-0)" \
    && mkdir -p /usr/share/threatmap \
    && spec="$(cat /libloc-runtime-package)" \
    && (printf '=== %s ===\n' "$spec" && apt-cache policy "${spec%%=*}" && apt-cache show "$spec") > /usr/share/threatmap/libloc-runtime-metadata.txt \
    && rm -rf /var/lib/apt/lists/*
COPY --from=build /threatmap /threatmap
COPY --from=build /threatmap-source.tar.gz /usr/share/threatmap/source.tar.gz
COPY --from=build /src/LICENSE /usr/share/threatmap/LICENSE
COPY --from=build /go-notices/ /usr/share/threatmap/licenses/go/
COPY --from=build /build-packages.tsv /usr/share/threatmap/build-packages.tsv
COPY --from=build /libloc-build-metadata.txt /usr/share/threatmap/libloc-build-metadata.txt
# Binary package, version, source package, source version, architecture (TSV).
RUN dpkg-query -W -f='${db:Status-Status}\t${binary:Package}\t${Version}\t${source:Package}\t${source:Version}\t${Architecture}\n' \
    | awk -F '\t' '$1 == "installed" {sub(/^[^\t]*\t/, ""); print}' \
    | LC_ALL=C sort > /usr/share/threatmap/packages.tsv \
    && test -s /usr/share/threatmap/packages.tsv
# Internal inspection files only; no runtime configuration, secrets or history.
RUN (test "$SOURCE_REVISION" = unknown || printf '%s\n' "$SOURCE_REVISION" | grep -Eq '^[0-9a-f]{40}$') \
    && printf 'source_revision\t%s\ngo_base\t%s\nruntime_base\t%s\nplatform\tlinux/%s\n' \
       "$SOURCE_REVISION" "$GO_BASE_IMAGE" "$RUNTIME_BASE_IMAGE" "$(dpkg --print-architecture)" > /usr/share/threatmap/build-info.tsv \
    && cd /usr/share/threatmap \
    && sha256sum source.tar.gz LICENSE build-info.tsv build-packages.tsv packages.tsv licenses/go/build.txt \
       libloc-build-metadata.txt libloc-runtime-metadata.txt /threatmap > SHA256SUMS
COPY --from=build /var/lib/location/signing-key.pem /var/lib/location/signing-key.pem
RUN mkdir -p /data /history /demo-history && chown 65532:65532 /data /history /demo-history && chmod 0700 /data /history /demo-history
USER 65532:65532
EXPOSE 1514/udp 8098/tcp
ENTRYPOINT ["/threatmap"]
