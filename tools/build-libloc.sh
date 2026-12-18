#!/bin/sh
# SPDX-FileCopyrightText: 2026 raffe1234
# SPDX-License-Identifier: AGPL-3.0-or-later
# Build the upstream release with its own Debian packaging, not a floating APT
# master build. This runs as root only inside the Docker build stage.
set -eu

version=0.9.20
package_version=0.9.20-1+threatmap1
source_archive=libloc_${version}.orig.tar.gz
source_url=https://source.ipfire.org/source-2.x/libloc-${version}.tar.gz
source_sha256=222260d6f900dcec736671011037904e25be615df870b16a3163829be9432de0

mkdir /tmp/libloc-build
cd /tmp/libloc-build
curl --fail --location --retry 3 --max-time 180 "$source_url" -o "$source_archive"
printf '%s  %s\n' "$source_sha256" "$source_archive" | sha256sum -c -
tar -xzf "$source_archive"
cd "libloc-$version"
test "$(dpkg-parsechangelog --show-field Version)" = "$version-1"

# The sole source-package change is a distinct local rebuild revision. Keep
# the original upstream tarball and full Debian packaging as corresponding source.
{
    printf '%s\n' "libloc ($package_version) unstable; urgency=medium" '' \
        '  * Rebuild the upstream release with its Debian packaging for ThreatMap.' '' \
        ' -- ThreatMap build <build@threatmap.invalid>  Fri, 18 Dec 2026 12:00:00 +0000' ''
    cat debian/changelog
} > changelog.new
mv changelog.new debian/changelog
cd ..
dpkg-source -b "libloc-$version"
dsc=libloc_${package_version}.dsc
debian_archive=libloc_${package_version}.debian.tar.xz
# Build from the generated source package, not the original work tree.
dpkg-source -x "$dsc" build-tree
cd build-tree
apt-get build-dep -y --no-install-recommends .
dpkg-buildpackage --build=binary -us -uc
cd ..

arch=$(dpkg --print-architecture)
runtime_deb=libloc1_${package_version}_${arch}.deb
dev_deb=libloc-dev_${package_version}_${arch}.deb
test "$(dpkg-deb -f "$runtime_deb" Version)" = "$package_version"
test "$(dpkg-deb -f "$runtime_deb" Architecture)" = "$arch"
test "$(dpkg-deb -f "$dev_deb" Version)" = "$package_version"
apt-get install -y --no-install-recommends "$PWD/$runtime_deb" "$PWD/$dev_deb"
test "$(dpkg-query -W -f='${Version}' libloc1)" = "$package_version"
test "$(dpkg-query -W -f='${Version}' libloc-dev)" = "$package_version"

# Keep the exact native .deb for the final image and the source package for
# extraction by CI. The upstream archive includes a test database; neither
# the archive nor that database needs to be installed in the runtime image.
cp "$runtime_deb" /libloc-runtime.deb
mkdir -p /libloc-evidence/source /var/lib/location
cp "$source_archive" "$dsc" "$debian_archive" /libloc-evidence/source/
cp "libloc_${package_version}_${arch}.buildinfo" \
   "libloc_${package_version}_${arch}.changes" /libloc-evidence/
(cd /libloc-evidence/source && sha256sum "$source_archive" "$dsc" "$debian_archive") > /libloc-source-SHA256SUMS
install -m 0644 build-tree/data/signing-key.pem /var/lib/location/signing-key.pem
# Record the exact shared object (not the symlinks) and the verification key.
library=$(dpkg-query -L libloc1 | grep -E '^/usr/lib/[^/]+/libloc\.so\.[0-9]+\.[0-9]+\.[0-9]+$')
test -f "$library" && test ! -L "$library"
sha256sum "$library" /var/lib/location/signing-key.pem > /libloc-library-SHA256SUMS
{
    printf 'source_url\t%s\nsource_version\t%s\npackage_version\t%s\narchitecture\t%s\n' \
        "$source_url" "$version" "$package_version" "$arch"
    printf 'runtime_deb_sha256\t%s\n' "$(sha256sum "$runtime_deb" | cut -d ' ' -f1)"
    printf 'development_deb_sha256\t%s\n' "$(sha256sum "$dev_deb" | cut -d ' ' -f1)"
} > /libloc-build-metadata.txt

cd /
rm -rf /tmp/libloc-build
