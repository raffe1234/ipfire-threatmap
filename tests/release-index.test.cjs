// SPDX-FileCopyrightText: 2026 raffe1234
// SPDX-License-Identifier: AGPL-3.0-or-later
'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { buildIndex } = require('../tools/release-index.cjs');

const version = '1.0.0-rc.1';
const revision = 'a'.repeat(40);
const sha = bytes => 'sha256:' + crypto.createHash('sha256').update(bytes).digest('hex');
const oci = 'application/vnd.oci.image.manifest.v1+json';
const docker = 'application/vnd.docker.distribution.manifest.v2+json';
const registry = 'docker.io/library/registry:3@' + sha('registry');

function fixture(dir, arch, options = {}) {
    fs.mkdirSync(dir, { recursive: true });
    const write = (name, value) => fs.writeFileSync(path.join(dir, name), value);
    const json = (name, value) => write(name, JSON.stringify(value));
    const diff = sha(arch);
    const cfg = { os: 'linux', architecture: options.configArch || arch,
        config: { User: '65532:65532', Entrypoint: ['/threatmap'], Labels: {
            'org.opencontainers.image.version': options.version || version,
            'org.opencontainers.image.revision': options.revision || revision,
            'org.opencontainers.image.source': 'https://github.com/raffe1234/ipfire-threatmap',
            'org.opencontainers.image.title': 'IPFire ThreatMap',
        } }, rootfs: { diff_ids: [diff] } };
    const cfgBytes = JSON.stringify(cfg);
    const id = sha(cfgBytes);
    const manifest = { schemaVersion: 2, mediaType: options.media || oci,
        config: { digest: id, size: Buffer.byteLength(cfgBytes) },
        layers: [{ digest: sha('layer-' + arch), size: 12 }] };
    const bytes = JSON.stringify(manifest);
    const scan = sha('scan-' + arch).slice(7);
    write('registry-config.json', cfgBytes);
    write('registry-manifest.json', bytes);
    json('registry-receipt.json', { version, revision, architecture: arch, manifest_digest: sha(bytes),
        config_digest: id, scanned_archive_sha256: scan, registry_image: registry });
    json('image-inspect.json', [{ Id: id, Architecture: arch, Os: 'linux', RootFS: { Layers: [diff] } }]);
    write('scanned-image-sha256.txt', scan + '  archive.tar\n');
    write('source-audit-status.txt', 'indexed-or-retained\n');
    write('build-source-audit-status.txt', 'missing\n');
    json('vulnerabilities.json', { Results: [{ Type: 'debian' }, { Type: 'gobinary' }] });
    const patch = options.patch || '012p';
    const source = options.source || 'same bytes';
    const hash = sha(source).slice(7);
    write('build-info.tsv', 'version\t' + (options.infoVersion || version) + '\npatch\t' + patch +
        '\nsource_revision\t' + revision + '\nsource_sha256\t' + (options.infoHash || hash) + '\ngo_base\tgolang:1.26-trixie@' + sha(options.go || 'go') +
        '\nruntime_base\tdebian:trixie-slim@' + sha('debian') + '\nplatform\tlinux/' + arch + '\n');
    write('version.txt', 'IPFire ThreatMap ' + version + '\nDevelopment patch: ' + patch +
        '\nSource revision: ' + revision + '\nSource archive SHA-256: ' + hash + '\nPlatform: linux/' + arch + '\n');
    json('scanner-index.json', { digest: sha('scanner') });
    write('source.tar.gz', source);
}

function pair(t, a = {}, b = {}) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'threatmap-index-'));
    t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
    const amd64 = path.join(dir, 'amd64'), arm64 = path.join(dir, 'arm64');
    fixture(amd64, 'amd64', a);
    fixture(arm64, 'arm64', b);
    return [amd64, arm64];
}

test('builds exact ordered OCI descriptors from both native receipts', t => {
    const dirs = pair(t);
    const index = buildIndex(version, revision, ...dirs);
    assert.equal(index.mediaType, 'application/vnd.oci.image.index.v1+json');
    assert.deepEqual(index.manifests.map(m => m.platform.architecture), ['amd64', 'arm64']);
    index.manifests.forEach((descriptor, i) => {
        const bytes = fs.readFileSync(path.join(dirs[i], 'registry-manifest.json'));
        assert.equal(descriptor.digest, sha(bytes));
        assert.equal(descriptor.size, bytes.length);
    });
});

test('accepts a matching Docker manifest list', t => {
    const index = buildIndex(version, revision, ...pair(t, { media: docker }, { media: docker }));
    assert.equal(index.mediaType, 'application/vnd.docker.distribution.manifest.list.v2+json');
});

for (const [label, opts] of [
    ['wrong architecture', { configArch: 'amd64' }],
    ['wrong version label', { version: '0.2.0' }],
    ['wrong revision label', { revision: 'b'.repeat(40) }],
    ['different base', { go: 'different' }],
    ['different project source', { source: 'changed' }],
    ['different development patch', { patch: '012q' }],
    ['wrong build-info version', { infoVersion: '1.0.0' }],
    ['wrong source archive hash', { infoHash: '0'.repeat(64) }],
    ['mixed manifest types', { media: docker }],
    ['unsupported media type', { media: 'application/json' }],
]) {
    test('rejects ' + label, t => assert.throws(() => buildIndex(version, revision, ...pair(t, {}, opts))));
}

for (const name of ['registry-manifest.json', 'registry-config.json', 'scanned-image-sha256.txt']) {
    test('rejects changed ' + name, t => {
        const dirs = pair(t);
        const file = path.join(dirs[1], name);
        if (name.endsWith('.json')) fs.appendFileSync(file, ' ');
        else fs.writeFileSync(file, 'bad\n');
        assert.throws(() => buildIndex(version, revision, ...dirs));
    });
}
test('rejects missing scan evidence', t => {
    const dirs = pair(t);
    fs.unlinkSync(path.join(dirs[1], 'vulnerabilities.json'));
    assert.throws(() => buildIndex(version, revision, ...dirs));
});
test('rejects changed or missing CLI identity and duplicate build-info fields', t => {
    const dirs = pair(t);
    const file = path.join(dirs[1], 'version.txt');
    const original = fs.readFileSync(file);
    fs.appendFileSync(file, 'changed\n');
    assert.throws(() => buildIndex(version, revision, ...dirs));
    fs.unlinkSync(file);
    assert.throws(() => buildIndex(version, revision, ...dirs));
    fs.writeFileSync(file, original);
    fs.appendFileSync(path.join(dirs[1], 'build-info.tsv'), 'version\t' + version + '\n');
    assert.throws(() => buildIndex(version, revision, ...dirs));
});
test('rejects duplicate native input and invalid versions or revisions', t => {
    const dirs = pair(t);
    assert.throws(() => buildIndex(version, revision, dirs[0], dirs[0]));
    for (const invalid of ['', 'latest', 'v0.1.0', '00.1.0', '0.1.0-rc.0', '0.1.0\n', '0.1.0;echo hi']) {
        assert.throws(() => buildIndex(invalid, revision, ...dirs));
    }
    assert.throws(() => buildIndex(version, 'unknown', ...dirs));
});
