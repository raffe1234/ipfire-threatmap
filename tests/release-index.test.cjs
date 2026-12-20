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
const { createBundle, verifyBundle } = require('../tools/release-bundle.cjs');
const { compareEvidence } = require('../tools/release-review.cjs');
const { gzipSync } = require('node:zlib');
const { execFileSync } = require('node:child_process');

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
    const diff = sha(options.savedLayer || arch);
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
        config: { digest: id, size: Buffer.byteLength(cfgBytes),
            mediaType: options.media === docker ? 'application/vnd.docker.container.image.v1+json' : 'application/vnd.oci.image.config.v1+json' },
        layers: [{ digest: sha(options.registryLayer || 'layer-' + arch), size: options.registryLayer?.length || 12,
            mediaType: options.media === docker ? 'application/vnd.docker.image.rootfs.diff.tar.gzip' : 'application/vnd.oci.image.layer.v1.tar+gzip' }] };
    const bytes = JSON.stringify(manifest);
    let scan = sha('scan-' + arch).slice(7);
    if (options.archive) {
        const archiveContents = path.join(path.dirname(options.archive), 'archive-contents');
        fs.mkdirSync(path.join(archiveContents, 'blobs/sha256'), { recursive: true });
        const configPath = 'blobs/sha256/' + id.slice(7);
        const layerPath = 'blobs/sha256/' + diff.slice(7);
        fs.writeFileSync(path.join(archiveContents, configPath), cfgBytes);
        fs.writeFileSync(path.join(archiveContents, layerPath), options.archiveLayer || options.savedLayer);
        fs.writeFileSync(path.join(archiveContents, 'manifest.json'), JSON.stringify([{ Config: configPath, Layers: [layerPath] }]));
        execFileSync('tar', ['-cf', options.archive, '-C', archiveContents, 'manifest.json', configPath, layerPath]);
        scan = sha(fs.readFileSync(options.archive)).slice(7);
    }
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
    if (!options.archive) json('retention-receipt.json', {
        version, revision, architecture: arch, manifest_digest: sha(bytes), config_digest: id,
        layer_digest: manifest.layers[0].digest, diff_id: diff, scanned_archive_sha256: scan,
        vulnerability_report_sha256: sha(fs.readFileSync(path.join(dir, 'vulnerabilities.json'))).slice(7),
        bundle_digest: sha('bundle-' + arch), files: 20, bytes: 10000,
    });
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

test('rejects a missing retention receipt and an altered scan report or layer identity', t => {
    const dirs = pair(t);
    const file = path.join(dirs[1], 'retention-receipt.json');
    const original = fs.readFileSync(file);
    fs.unlinkSync(file);
    assert.throws(() => buildIndex(version, revision, ...dirs));
    fs.writeFileSync(file, original);
    const receipt = JSON.parse(original);
    receipt.layer_digest = sha('different layer');
    fs.writeFileSync(file, JSON.stringify(receipt));
    assert.throws(() => buildIndex(version, revision, ...dirs));
    fs.writeFileSync(file, original);
    fs.appendFileSync(path.join(dirs[1], 'vulnerabilities.json'), ' ');
    assert.throws(() => buildIndex(version, revision, ...dirs));
});

function bundleFixture(t, opts = {}) {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'threatmap-bundle-'));
    t.after(() => fs.rmSync(root, { recursive: true, force: true }));
    const evidence = path.join(root, 'evidence'), archive = path.join(root, 'scanned.tar');
    const layer = path.join(root, 'layer.gz'), bundle = path.join(root, 'bundle');
    const savedLayer = Buffer.from('synthetic uncompressed layer');
    const registryLayer = gzipSync(opts.badDiff ? 'different filesystem' : savedLayer);
    fs.writeFileSync(layer, registryLayer);
    fixture(evidence, 'amd64', { archive, savedLayer, registryLayer,
        archiveLayer: opts.badArchiveLayer ? Buffer.from('different saved filesystem') : undefined, ...opts });
    const create = (destination = bundle) => createBundle(destination, version, revision, 'amd64', evidence, archive, layer);
    const verify = receipt => verifyBundle(bundle, version, revision, 'amd64', receipt.bundle_digest);
    return { evidence, archive, layer, bundle, create, verify };
}

for (const media of [oci, docker]) {
    test('seals and re-verifies exact retained bytes for ' + media, async t => {
        const f = bundleFixture(t, { media });
        const receipt = await f.create();
        assert.deepEqual(await f.verify(receipt), receipt);
        assert.equal(receipt.scanned_archive_sha256, sha(fs.readFileSync(f.archive)).slice(7));
        const retained = path.join(f.bundle, 'blobs/sha256', receipt.layer_digest.slice(7));
        assert.deepEqual(fs.readFileSync(retained), fs.readFileSync(f.layer));
        assert(!fs.existsSync(path.join(f.evidence, 'blobs')));
        await assert.rejects(() => f.create(), /EEXIST/);
    });
}

for (const [label, opts] of [['registry diff ID mismatch', { badDiff: true }],
    ['scanned archive diff ID mismatch', { badArchiveLayer: true }]]) {
    test('refuses to seal ' + label, async t => {
        const f = bundleFixture(t, opts);
        await assert.rejects(() => f.create());
        assert(!fs.existsSync(path.join(f.bundle, 'bundle.json')));
    });
}

for (const mutation of ['layer', 'manifest', 'config', 'archive', 'report', 'extra-file', 'symlink', 'missing', 'seal']) {
    test('rejects altered, added or missing bundle content: ' + mutation, async t => {
        const f = bundleFixture(t);
        const receipt = await f.create();
        const blobs = path.join(f.bundle, 'blobs/sha256');
        const targets = {
            layer: path.join(blobs, receipt.layer_digest.slice(7)),
            manifest: path.join(blobs, receipt.manifest_digest.slice(7)),
            config: path.join(blobs, receipt.config_digest.slice(7)),
            archive: path.join(f.bundle, 'scanned-image.tar'),
            report: path.join(f.bundle, 'evidence/vulnerabilities.json'),
            seal: path.join(f.bundle, 'bundle.json'),
        };
        if (targets[mutation]) fs.appendFileSync(targets[mutation], 'changed');
        else if (mutation === 'extra-file') fs.writeFileSync(path.join(f.bundle, 'extra'), 'unexpected');
        else if (mutation === 'symlink') fs.symlinkSync(f.archive, path.join(f.bundle, 'link'));
        else fs.unlinkSync(targets.layer);
        await assert.rejects(() => f.verify(receipt));
    });
}
test('rejects scan archive changes and placement under public evidence', async t => {
    const f = bundleFixture(t);
    await assert.rejects(() => f.create(path.join(f.evidence, 'private-bundle')), /outside public evidence/);
    fs.appendFileSync(f.archive, 'changed');
    await assert.rejects(() => f.create());
});

function reviewPair(t) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'threatmap-review-'));
    t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
    const baseline = path.join(dir, 'old'), candidate = path.join(dir, 'new');
    for (const target of [baseline, candidate]) {
        fixture(target, 'amd64');
        for (const name of ['packages.tsv', 'build-packages.tsv']) {
            fs.writeFileSync(path.join(target, name), 'sample\t1.0\tsample\t1.0\tamd64\n');
        }
        fs.writeFileSync(path.join(target, 'trivy-db-sha256.txt'), sha('scanner db').slice(7) + '  db\n');
    }
    function findings(dir, rows) {
        const bytes = JSON.stringify({ Results: [{ Type: 'debian', Vulnerabilities: rows }, { Type: 'gobinary' }] });
        fs.writeFileSync(path.join(dir, 'vulnerabilities.json'), bytes);
        const file = path.join(dir, 'retention-receipt.json');
        const receipt = JSON.parse(fs.readFileSync(file));
        receipt.vulnerability_report_sha256 = sha(bytes).slice(7);
        fs.writeFileSync(file, JSON.stringify(receipt));
    }
    return { baseline, candidate, findings };
}
test('review compares all record changes, duplicate records, packages and available fixes', t => {
    const { baseline, candidate, findings } = reviewPair(t);
    const original = { PkgName: 'sample', InstalledVersion: '1.0', VulnerabilityID: 'TEST-1', Severity: 'LOW' };
    const newFinding = { ...original, Severity: 'HIGH', FixedVersion: '1.1' };
    findings(baseline, [original, original]);
    findings(candidate, [original, newFinding, { ...original, VulnerabilityID: 'TEST-2', Severity: 'UNKNOWN' }]);
    fs.appendFileSync(path.join(candidate, 'packages.tsv'), 'extra\t1.1\textra\t1.1\tamd64\n');
    const review = compareEvidence(baseline, candidate);
    assert.equal(review.status, 'manual-review-required');
    assert.equal(review.findings.unchanged, 1);
    assert.equal(review.findings.added.length, 2);
    assert.equal(review.findings.removed.length, 1);
    assert.equal(review.runtime_packages.added.length, 1);
    assert.equal(review.current_high_critical_with_fix.length, 1);
    assert.equal(review.current_findings.length, 3);
});
test('review remains manual even with identical reports, rejects altered candidate evidence', t => {
    const { baseline, candidate } = reviewPair(t);
    const review = compareEvidence(baseline, candidate);
    assert.equal(review.status, 'manual-review-required');
    assert.equal(review.findings.added.length, 0);
    fs.appendFileSync(path.join(candidate, 'vulnerabilities.json'), ' ');
    assert.throws(() => compareEvidence(baseline, candidate));
});

test('review groups Debian binary rebuilds by the exact installed source and preserves duplicates', t => {
    const { baseline, candidate, findings } = reviewPair(t);
    const row = { PkgName: 'libsample', InstalledVersion: '1:2.0+b1', VulnerabilityID: 'TEST-1', Severity: 'LOW' };
    const other = { ...row, PkgName: 'sample-tools:amd64', InstalledVersion: '1:2.0', Severity: 'HIGH', FixedVersion: '1:2.1' };
    for (const dir of [baseline, candidate]) {
        fs.writeFileSync(path.join(dir, 'packages.tsv'),
            'libsample:amd64\t1:2.0+b1\tsample\t1:2.0\tamd64\n' +
            'sample-tools:amd64\t1:2.0\tsample\t1:2.0\tamd64\n');
    }
    findings(baseline, [row, other, row]);
    findings(candidate, [other, row, row]);
    const review = compareEvidence(baseline, candidate);
    const [group] = review.current_source_findings;
    assert.equal(review.current_source_findings.length, 1);
    assert.equal(review.source_findings.unchanged, 1);
    assert.equal(review.source_findings.added.length, 0);
    assert.equal(group.source, 'sample');
    assert.equal(group.source_version, '1:2.0');
    assert.deepEqual(group.severities, ['HIGH', 'LOW']);
    assert.equal(group.records, 3);
    assert.equal(group.records_with_fix, 1);
    assert.equal(group.scanner_records.length, 3);
    findings(candidate, [row, row, { ...other, FixedVersion: '' }]);
    const changed = compareEvidence(baseline, candidate);
    assert.equal(changed.source_findings.added.length, 1);
    assert.equal(changed.source_findings.removed.length, 1);
});

test('review rejects absent, wrong-version and ambiguous Debian inventory mappings', t => {
    const { baseline, candidate, findings } = reviewPair(t);
    const row = { PkgName: 'sample', InstalledVersion: '1.0', VulnerabilityID: 'TEST-1', Severity: 'HIGH' };
    findings(candidate, [row]);
    for (const inventory of [
        'other\t1.0\tsample\t1.0\tamd64\n',
        'sample\t1.1\tsample\t1.1\tamd64\n',
        'sample\t1.0\tsample\t1.0\tarm64\n',
        'sample\t1.0\tsample\t1.0\tamd64\nsample:amd64\t1.0\tsample\t1.0\tamd64\n',
    ]) {
        fs.writeFileSync(path.join(candidate, 'packages.tsv'), inventory);
        assert.throws(() => compareEvidence(baseline, candidate), /Cannot uniquely map Debian scanner record/);
    }
});

test('review retains non-Debian findings without inventing a Debian source', t => {
    const { baseline, candidate } = reviewPair(t);
    const bytes = JSON.stringify({ Results: [{ Type: 'debian' }, { Type: 'gobinary', Vulnerabilities: [
        { PkgName: 'stdlib', InstalledVersion: '1.26.12', VulnerabilityID: 'GO-TEST', Severity: 'HIGH' },
    ] }] });
    fs.writeFileSync(path.join(candidate, 'vulnerabilities.json'), bytes);
    const file = path.join(candidate, 'retention-receipt.json');
    const receipt = JSON.parse(fs.readFileSync(file));
    receipt.vulnerability_report_sha256 = sha(bytes).slice(7);
    fs.writeFileSync(file, JSON.stringify(receipt));
    const [group] = compareEvidence(baseline, candidate).current_source_findings;
    assert.equal(group.type, 'gobinary');
    assert.equal(group.source, 'stdlib');
    assert.equal(group.source_version, '1.26.12');
    assert.equal(group.records, 1);
});
