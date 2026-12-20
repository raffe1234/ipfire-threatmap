// SPDX-FileCopyrightText: 2026 raffe1234
// SPDX-License-Identifier: AGPL-3.0-or-later
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { inventory } = require('../tools/release-bundle.cjs');
const { verify, rehearse, sourcePairs, readIndexZip } = require('../tools/release-delivery.cjs');

const sha = bytes => 'sha256:' + crypto.createHash('sha256').update(bytes).digest('hex');
const bytes = value => Buffer.from(JSON.stringify(value));
async function fixture(t) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'threatmap-delivery-'));
    t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
    fs.mkdirSync(path.join(dir, 'registry/blobs/sha256'), { recursive: true });
    fs.mkdirSync(path.join(dir, 'receipts'));
    const identity = { version: '1.0.0-rc.1', revision: 'a'.repeat(40) };
    const blob = (value, mediaType) => {
        const digest = sha(value);
        fs.writeFileSync(path.join(dir, 'registry/blobs/sha256', digest.slice(7)), value);
        return { digest, size: value.length, mediaType };
    };
    const manifestType = 'application/vnd.docker.distribution.manifest.v2+json';
    const manifests = ['amd64', 'arm64'].map(architecture => {
        const config = blob(bytes({ architecture, os: 'linux', config: { Labels: {
            'org.opencontainers.image.version': identity.version,
            'org.opencontainers.image.revision': identity.revision,
        } } }), 'application/vnd.docker.container.image.v1+json');
        const layers = [blob(Buffer.from('test-layer-' + architecture), 'application/vnd.docker.image.rootfs.diff.tar.gzip')];
        return { ...blob(bytes({ schemaVersion: 2, mediaType: manifestType, config, layers }), manifestType), platform: { architecture, os: 'linux' } };
    });
    const index = bytes({ schemaVersion: 2, mediaType: 'application/vnd.docker.distribution.manifest.list.v2+json', manifests });
    for (const name of ['registry/index.json', 'receipts/index.json']) fs.writeFileSync(path.join(dir, name), index);
    fs.writeFileSync(path.join(dir, 'receipts/index-artifact.zip'), 'test-zip');
    fs.writeFileSync(path.join(dir, 'source-delivery.tar.gz'), 'test-source');
    identity.index_digest = sha(index);
    identity.index_artifact = sha('test-zip');
    const seal = bytes({ format: 'threatmap-delivery-v1', identity, files: await inventory(dir) });
    fs.writeFileSync(path.join(dir, 'bundle.json'), seal);
    return { dir, seal: sha(seal), identity };
}
function fakeRegistry({ existing = false, foreign = false, corrupt = false } = {}) {
    const objects = new Map(), writes = [];
    let counter = 0;
    const request = async (url, opts) => {
        assert.equal(url.origin, 'http://127.0.0.1:5500');
        assert.equal(opts.redirect, 'manual');
        const p = url.pathname;
        if (opts.method === 'POST') {
            assert(p.endsWith('/blobs/uploads/'));
            const next = foreign ? 'http://192.0.2.1/upload' : p + (++counter) + '?_state=token';
            return new Response(null, { status: 202, headers: { location: next } });
        }
        if (opts.method === 'PUT') {
            let data;
            if (Buffer.isBuffer(opts.body)) data = opts.body;
            else { const chunks = []; for await (const chunk of opts.body) chunks.push(chunk); data = Buffer.concat(chunks); }
            const digest = sha(data);
            if (p.includes('/blobs/uploads/')) {
                assert.equal(url.searchParams.get('digest'), digest);
                assert.equal(url.searchParams.get('_state'), 'token');
                objects.set(p.split('/uploads/')[0] + '/' + digest, data);
            } else {
                objects.set(p, data);
                objects.set(p.substring(0, p.lastIndexOf('/') + 1) + digest, data);
            }
            writes.push(p);
            return new Response(null, { status: 201 });
        }
        const data = objects.get(p);
        if (!data) return new Response(null, { status: existing ? 200 : 404 });
        return new Response(corrupt ? Buffer.from('different') : data, { status: 200 });
    };
    return { request, writes };
}
test('verified delivery transfers every blob and native manifest before the index', async t => {
    const { dir, seal, identity } = await fixture(t);
    const plan = await verify(dir, seal);
    assert.deepEqual(plan.identity, identity);
    const fake = fakeRegistry();
    const receipt = await rehearse(dir, seal, 'http://127.0.0.1:5500', fake.request);
    assert.equal(receipt.result, 'loopback-exact-bytes-verified');
    assert.equal(receipt.index_digest, identity.index_digest);
    assert.equal(fake.writes.length, 7);
    assert(fake.writes.at(-1).endsWith('/manifests/1.0.0-rc.1'));
});
test('refuse external endpoints, pre-existing tags, redirected uploads and byte changes', async t => {
    const { dir, seal } = await fixture(t);
    for (const endpoint of ['https://ghcr.io', 'http://localhost:5500', 'http://127.0.0.1:5500/other',
        'http://127.0.0.1:5500@192.0.2.1']) {
        await assert.rejects(rehearse(dir, seal, endpoint, () => assert.fail('Unexpected network request')), /loopback/);
    }
    for (const scenario of [{ existing: true }, { foreign: true }, { corrupt: true }]) {
        const fake = fakeRegistry(scenario);
        await assert.rejects(rehearse(dir, seal, 'http://127.0.0.1:5500', fake.request));
        assert(!fake.writes.some(p => p.endsWith('/manifests/1.0.0-rc.1')));
    }
});
test('refuse changed, missing or surplus delivery files and wrong independent seal', async t => {
    const { dir, seal } = await fixture(t);
    await assert.rejects(verify(dir, 'sha256:' + '0'.repeat(64)), /seal mismatch/);
    const extra = path.join(dir, 'extra');
    fs.writeFileSync(extra, 'extra');
    await assert.rejects(verify(dir, seal), /missing or changed/);
    fs.rmSync(extra);
    const source = path.join(dir, 'source-delivery.tar.gz');
    fs.writeFileSync(source, 'changed');
    await assert.rejects(verify(dir, seal), /missing or changed/);
    fs.rmSync(source);
    await assert.rejects(verify(dir, seal), /missing or changed/);
});
test('reject unsafe source path and index artifact mismatch before reading content', async t => {
    const { dir } = await fixture(t);
    const file = path.join(dir, 'packages.tsv');
    fs.writeFileSync(file, 'a\t1\tfoo\t1:2.1-3\tamd64\na\t1\tfoo\t1:2.1-3\tarm64\n');
    assert.deepEqual(sourcePairs(file), ['foo=1:2.1-3']);
    fs.writeFileSync(file, 'a\t1\t../foo\t1\tamd64\n');
    assert.throws(() => sourcePairs(file), /Invalid package inventory/);
    assert.throws(() => readIndexZip(file, 'sha256:' + '0'.repeat(64), dir), /artifact digest mismatch/);
});

test('source delivery preserves matching native libloc build records and base references', t => {
    const { preserveBuildRecords } = require('../tools/release-delivery.cjs');
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'threatmap-build-record-'));
    t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
    const evidence = path.join(dir, 'evidence'), target = path.join(dir, 'target');
    fs.mkdirSync(path.join(evidence, 'libloc'), { recursive: true });
    fs.mkdirSync(target);
    const version = '0.9.20-1+threatmap1', stem = 'libloc_' + version + '_amd64';
    const common = 'Source: libloc\nVersion: ' + version + '\nArchitecture: all amd64\n';
    const info = common + 'Environment:\n DEB_BUILD_OPTIONS="parallel=4"\n';
    const hash = 'a'.repeat(64);
    const changes = common + 'Checksums-Sha256:\n ' + sha(info).slice(7) + ' ' + Buffer.byteLength(info) + ' ' +
        stem + '.buildinfo\n ' + hash + ' 20 libloc1_' + version + '_amd64.deb\nFiles:\n';
    const put = (name, value) => fs.writeFileSync(path.join(evidence, name), value);
    for (const name of ['build-info.tsv', 'build.txt', 'build-packages.tsv', 'build-only-source-pairs.tsv',
        'package-notices.tsv', 'libloc-source-SHA256SUMS', 'libloc-library-SHA256SUMS',
        'libloc-build-metadata.txt', 'source-audit-status.txt', 'build-source-audit-status.txt',
        'source-availability.tsv', 'build-source-availability.tsv', 'go-index.json', 'go-platform-digest.txt',
        'runtime-index.json', 'runtime-platform-digest.txt']) put(name, name + '\n');
    put('packages.tsv', 'libloc1:amd64\t' + version + '\tlibloc\t' + version + '\tamd64\n');
    put('libloc-runtime-metadata.txt', 'runtime_deb_sha256\t' + hash + '\n');
    put('libloc/' + stem + '.buildinfo', info);
    put('libloc/' + stem + '.changes', changes);
    preserveBuildRecords(evidence, target, 'amd64');
    assert.equal(fs.readFileSync(path.join(target, stem + '.buildinfo'), 'utf8'), info);
    assert.equal(fs.readFileSync(path.join(target, stem + '.changes'), 'utf8'), changes);
    assert.equal(fs.readFileSync(path.join(target, 'go-index.json'), 'utf8'), 'go-index.json\n');
    assert(!fs.existsSync(path.join(target, 'libloc')));
    put('libloc/' + stem + '.buildinfo', info + 'Changed\n');
    assert.throws(() => preserveBuildRecords(evidence, target, 'amd64'), /buildinfo checksum mismatch/);
    put('libloc/' + stem + '.buildinfo', info);
    put('libloc-runtime-metadata.txt', 'runtime_deb_sha256\t' + 'b'.repeat(64) + '\n');
    assert.throws(() => preserveBuildRecords(evidence, target, 'amd64'), /runtime package checksum mismatch/);
    put('libloc-runtime-metadata.txt', 'runtime_deb_sha256\t' + hash + '\n');
    fs.rmSync(path.join(evidence, 'libloc', stem + '.changes'));
    assert.throws(() => preserveBuildRecords(evidence, target, 'amd64'), /ENOENT/);
});
