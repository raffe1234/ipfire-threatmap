// SPDX-FileCopyrightText: 2026 raffe1234
// SPDX-License-Identifier: AGPL-3.0-or-later
'use strict';

// Assemble an offline index plan, never upload any image or registry object.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const digest = bytes => 'sha256:' + crypto.createHash('sha256').update(bytes).digest('hex');
const isDigest = value => typeof value === 'string' && /^sha256:[0-9a-f]{64}$/.test(value);
const versionPattern = /^(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)(-rc\.[1-9][0-9]*)?$/;
const media = {
    'application/vnd.oci.image.manifest.v1+json': 'application/vnd.oci.image.index.v1+json',
    'application/vnd.docker.distribution.manifest.v2+json': 'application/vnd.docker.distribution.manifest.list.v2+json',
};

function nativeDescriptor(directory, arch, version, revision) {
    const read = name => fs.readFileSync(path.join(directory, name));
    const json = name => JSON.parse(read(name));
    const receipt = json('registry-receipt.json');
    assert.equal(receipt.version, version);
    assert.equal(receipt.revision, revision);
    assert.equal(receipt.architecture, arch);
    assert.match(receipt.registry_image, /^docker\.io\/library\/registry:3@sha256:[0-9a-f]{64}$/);

    const manifestBytes = read('registry-manifest.json');
    const manifest = JSON.parse(manifestBytes);
    const configBytes = read('registry-config.json');
    const config = JSON.parse(configBytes);
    const inspect = json('image-inspect.json');
    assert.equal(inspect.length, 1);
    assert.equal(receipt.manifest_digest, digest(manifestBytes));
    assert.equal(receipt.config_digest, digest(configBytes));
    assert.equal(receipt.config_digest, inspect[0].Id);
    assert.equal(manifest.schemaVersion, 2);
    assert(Object.hasOwn(media, manifest.mediaType), 'Unsupported image manifest type');
    assert.equal(manifest.config.digest, receipt.config_digest);
    assert.equal(manifest.config.size, configBytes.length);
    assert.equal(manifest.layers.length, 1);
    assert(isDigest(manifest.layers[0].digest));
    assert(Number.isSafeInteger(manifest.layers[0].size) && manifest.layers[0].size > 0);
    assert.equal(config.os, 'linux');
    assert.equal(config.architecture, arch);
    assert.equal(inspect[0].Architecture, arch);
    assert.equal(inspect[0].Os, 'linux');
    assert.equal(config.config.Labels['org.opencontainers.image.version'], version);
    assert.equal(config.config.Labels['org.opencontainers.image.revision'], revision);
    assert.equal(config.config.Labels['org.opencontainers.image.source'], 'https://github.com/raffe1234/ipfire-threatmap');
    assert.equal(config.config.Labels['org.opencontainers.image.title'], 'IPFire ThreatMap');
    assert.equal(config.config.User, '65532:65532');
    assert.deepEqual(config.config.Entrypoint, ['/threatmap']);
    assert.equal(config.rootfs.diff_ids.length, 1);
    assert(isDigest(config.rootfs.diff_ids[0]));
    assert.deepEqual(config.rootfs.diff_ids, inspect[0].RootFS.Layers);
    assert.match(receipt.scanned_archive_sha256, /^[0-9a-f]{64}$/);
    assert.equal(read('scanned-image-sha256.txt').toString().split(/\s+/)[0], receipt.scanned_archive_sha256);
    // Availability and scan evidence must exist. Their results are not release approval.
    for (const name of ['source-audit-status.txt', 'build-source-audit-status.txt']) {
        assert(['indexed-or-retained', 'missing', 'unavailable'].includes(read(name).toString().trim()));
    }
    const scan = json('vulnerabilities.json');
    for (const type of ['debian', 'gobinary']) {
        assert(scan.Results.some(result => result.Type === type), 'Missing scanner result: ' + type);
    }
    const infoRows = read('build-info.tsv').toString().trimEnd().split('\n').map(line => line.split('\t'));
    assert(infoRows.every(row => row.length === 2), 'Malformed build identity');
    const info = Object.fromEntries(infoRows);
    assert.equal(infoRows.length, 7);
    assert.equal(Object.keys(info).length, infoRows.length, 'Duplicate build identity field');
    assert.equal(info.version, version);
    assert.match(info.patch, /^\d{3}[a-z][a-z0-9.-]*$/);
    assert.equal(info.source_revision, revision);
    assert.equal(info.platform, 'linux/' + arch);
    const sourceDigest = digest(read('source.tar.gz'));
    assert.equal(info.source_sha256, sourceDigest.slice(7));
    const expectedVersion = `IPFire ThreatMap ${version}\nDevelopment patch: ${info.patch}\nSource revision: ${revision}\nSource archive SHA-256: ${info.source_sha256}\nPlatform: linux/${arch}\n`;
    assert.equal(read('version.txt').toString(), expectedVersion, 'CLI identity differs from evidence');
    assert.match(info.go_base, /^golang:1\.26-trixie@sha256:[0-9a-f]{64}$/);
    assert.match(info.runtime_base, /^debian:trixie-slim@sha256:[0-9a-f]{64}$/);
    const scanner = json('scanner-index.json');
    assert(isDigest(scanner.digest));
    return {
        descriptor: {
            mediaType: manifest.mediaType,
            digest: receipt.manifest_digest,
            size: manifestBytes.length,
            platform: { architecture: arch, os: 'linux' },
        },
        common: { go: info.go_base, runtime: info.runtime_base, scanner: scanner.digest,
            registry: receipt.registry_image, source: sourceDigest, patch: info.patch },
    };
}

// Only a receipt can cross the public artifact boundary. The native job
// has independently verified its runner-local bytes; this job verifies
// that the receipt belongs to exactly the selected evidence, not that
// the image is still available for promotion.
function verifyRetentionReceipt(directory, descriptor, version, revision, arch) {
    const read = name => fs.readFileSync(path.join(directory, name));
    const json = name => JSON.parse(read(name));
    const receipt = json('retention-receipt.json');
    const manifest = json('registry-manifest.json');
    const config = json('registry-config.json');
    assert.equal(receipt.version, version);
    assert.equal(receipt.revision, revision);
    assert.equal(receipt.architecture, arch);
    assert.equal(receipt.manifest_digest, descriptor.digest);
    assert.equal(receipt.config_digest, manifest.config.digest);
    assert.equal(receipt.layer_digest, manifest.layers[0].digest);
    assert.equal(receipt.diff_id, config.rootfs.diff_ids[0]);
    assert.equal(receipt.scanned_archive_sha256, json('registry-receipt.json').scanned_archive_sha256);
    assert.equal(receipt.vulnerability_report_sha256, digest(read('vulnerabilities.json')).slice(7));
    assert(isDigest(receipt.bundle_digest));
    assert(Number.isSafeInteger(receipt.files) && receipt.files > 3);
    assert(Number.isSafeInteger(receipt.bytes) && receipt.bytes > manifest.layers[0].size);
}

function buildIndex(version, revision, amd64, arm64) {
    assert(typeof version === 'string' && version.length <= 100 && versionPattern.test(version) &&
        !/\s/.test(version), 'Invalid candidate version');
    assert(typeof revision === 'string' && /^[0-9a-f]{40}$/.test(revision) && revision.length === 40, 'Invalid revision');
    const a = nativeDescriptor(amd64, 'amd64', version, revision);
    const b = nativeDescriptor(arm64, 'arm64', version, revision);
    verifyRetentionReceipt(amd64, a.descriptor, version, revision, 'amd64');
    verifyRetentionReceipt(arm64, b.descriptor, version, revision, 'arm64');
    assert.deepEqual(a.common, b.common, 'Native builds must share source and resolved inputs');
    assert.notEqual(a.descriptor.digest, b.descriptor.digest, 'Duplicate manifest');
    assert.equal(a.descriptor.mediaType, b.descriptor.mediaType, 'Mixed manifest types');
    return { schemaVersion: 2, mediaType: media[a.descriptor.mediaType], manifests: [a.descriptor, b.descriptor] };
}

if (require.main === module) {
    assert.equal(process.argv.length, 6, 'Usage: release-index.cjs VERSION REVISION AMD64_EVIDENCE ARM64_EVIDENCE');
    process.stdout.write(JSON.stringify(buildIndex(...process.argv.slice(2))) + '\n');
}

module.exports = { buildIndex, nativeDescriptor, verifyRetentionReceipt };
