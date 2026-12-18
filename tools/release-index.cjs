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
    const info = Object.fromEntries(read('build-info.tsv').toString().trimEnd().split('\n').map(line => line.split('\t')));
    assert.equal(info.source_revision, revision);
    assert.equal(info.platform, 'linux/' + arch);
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
            registry: receipt.registry_image, source: digest(read('source.tar.gz')) },
    };
}

function buildIndex(version, revision, amd64, arm64) {
    assert(typeof version === 'string' && version.length <= 100 && versionPattern.test(version) &&
        !/\s/.test(version), 'Invalid candidate version');
    assert(typeof revision === 'string' && /^[0-9a-f]{40}$/.test(revision) && revision.length === 40, 'Invalid revision');
    const a = nativeDescriptor(amd64, 'amd64', version, revision);
    const b = nativeDescriptor(arm64, 'arm64', version, revision);
    assert.deepEqual(a.common, b.common, 'Native builds must share source and resolved inputs');
    assert.notEqual(a.descriptor.digest, b.descriptor.digest, 'Duplicate manifest');
    assert.equal(a.descriptor.mediaType, b.descriptor.mediaType, 'Mixed manifest types');
    return { schemaVersion: 2, mediaType: media[a.descriptor.mediaType], manifests: [a.descriptor, b.descriptor] };
}

if (require.main === module) {
    assert.equal(process.argv.length, 6, 'Usage: release-index.cjs VERSION REVISION AMD64_EVIDENCE ARM64_EVIDENCE');
    process.stdout.write(JSON.stringify(buildIndex(...process.argv.slice(2))) + '\n');
}

module.exports = { buildIndex };
