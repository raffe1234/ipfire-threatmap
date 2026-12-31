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
const { verify, rehearse, sourcePairs, readIndexZip, checkLoopback, requireEmptyLoopback } = require('../tools/release-delivery.cjs');

const sha = bytes => 'sha256:' + crypto.createHash('sha256').update(bytes).digest('hex');
const bytes = value => Buffer.from(JSON.stringify(value));
async function fixture(t, version = '1.0.0-rc.1') {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'threatmap-delivery-'));
    t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
    fs.mkdirSync(path.join(dir, 'registry/blobs/sha256'), { recursive: true });
    fs.mkdirSync(path.join(dir, 'receipts'));
    const identity = { version, revision: 'a'.repeat(40), source_digest: sha('project-source'), run_id: '1234' };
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
        const descriptor = { ...blob(bytes({ schemaVersion: 2, mediaType: manifestType, config, layers }), manifestType), platform: { architecture, os: 'linux' } };
        fs.writeFileSync(path.join(dir, 'receipts/retention-' + architecture + '.json'), bytes({
            version, revision: identity.revision, architecture, manifest_digest: descriptor.digest,
            config_digest: config.digest, layer_digest: layers[0].digest,
            scanned_archive_sha256: sha('archive').slice(7), vulnerability_report_sha256: sha('report').slice(7),
            bundle_digest: sha('bundle-' + architecture),
        }));
        return descriptor;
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

const { releasePlan, exportRelease, checkMetadata, checkVersions, checkPackage, checkSource, checkTag, readPublicTagRefs, retryRead, retryableStatus,
    localRef, withAuth, stage } = require('../tools/release-publish.cjs');

test('stable export contains only exact approved source, index, release identity and checksums; rejects RC', async t => {
    const rc = await fixture(t);
    await assert.rejects(releasePlan(rc.dir, rc.seal), /first stable version/);
    await assert.rejects(stage(rc.dir, rc.seal, '123', sha('bootstrap'), 'http://127.0.0.1:5500',
        'http://127.0.0.1:5501', 'STAGE FINAL PRIVATELY', 'unused'), /first stable version/);
    const stable = await fixture(t, '1.0.0');
    const release = await releasePlan(stable.dir, stable.seal);
    const out = path.join(stable.dir, '..', 'export-' + path.basename(stable.dir));
    t.after(() => fs.rmSync(out, { recursive: true, force: true }));
    assert.equal(release.record.image, 'ghcr.io/raffe1234/ipfire-threatmap:1.0.0');
    assert.equal(release.record.immutable_image, 'ghcr.io/raffe1234/ipfire-threatmap@' + stable.identity.index_digest);
    await exportRelease(stable.dir, stable.seal, out);
    assert.deepEqual(fs.readdirSync(out).sort(), release.assets.map(a => a.name).sort());
    for (const item of release.assets) {
        const data = fs.readFileSync(path.join(out, item.name));
        assert.equal(sha(data), item.digest);
        assert.equal(data.length, item.size);
    }
    await assert.rejects(exportRelease(stable.dir, stable.seal, out), /EEXIST/);
    await assert.rejects(stage(stable.dir, stable.seal, '123', sha('bootstrap'), '', '', 'wrong', 'unused'));
});

test('private package guard allows only exact approved bootstrap, stable index and known native manifests', async t => {
    const f = await fixture(t, '1.0.0');
    const release = await releasePlan(f.dir, f.seal);
    const meta = { id: 123, name: 'ipfire-threatmap', owner: { login: 'raffe1234' }, package_type: 'container', visibility: 'private' };
    const row = (name, tags = []) => ({ name, metadata: { package_type: 'container', container: { tags } } });
    const boot = sha('bootstrap'), bootstrap = row(boot, ['bootstrap']);
    const index = row(release.record.index_digest, ['1.0.0']);
    const child = row(release.record.native[0].manifest_digest);
    checkMetadata(meta, '123');
    for (const changed of [{ visibility: 'public' }, { id: 124 }, { name: 'ipfire-threatmap-staging' }, { owner: { login: 'other' } }])
        assert.throws(() => checkMetadata({ ...meta, ...changed }, '123'), /not private/);
    checkVersions([bootstrap], release, 'bootstrap', boot);
    checkVersions([bootstrap, index, child], release, 'transferred', boot);
    checkVersions([index, child], release, 'ready', '');
    assert.throws(() => checkVersions([bootstrap, index], release, 'bootstrap', boot));
    assert.throws(() => checkVersions([bootstrap, index], release, 'ready', ''));
    assert.throws(() => checkVersions([index, row(sha('other'))], release, 'ready', ''));
    assert.throws(() => checkVersions([index, row(child.name, ['latest'])], release, 'ready', ''));
    assert.throws(() => checkVersions([child], release, 'ready', ''));
    assert.throws(() => checkVersions([index, index], release, 'ready', ''));
    let requests = 0;
    await checkPackage(release, '123', 'bootstrap', boot, 'token', async (url, opts) => {
        requests++;
        assert.equal(opts.headers.Authorization, 'Bearer token');
        assert.equal(opts.redirect, 'error');
        assert(url.startsWith('https://api.github.com/user/packages/container/ipfire-threatmap'));
        return Response.json(url.includes('/versions?') ? [bootstrap] : meta);
    });
    assert.equal(requests, 3);
    await assert.rejects(checkPackage(release, '123', 'bootstrap', boot, 'token',
        async () => new Response(null, { status: 403 })), /metadata request failed/);
    await assert.rejects(checkPackage(release, '123', 'bootstrap', boot, 'token',
        async () => Response.json(meta, { headers: { Link: '<https://api.github.com/next>; rel="next"' } })), /additional metadata/);
});

const tagProof = (release, scenario = {}) => tag => {
    assert.equal(tag, release.record.git_tag);
    const ref = 'refs/tags/' + tag, revision = scenario.wrongRevision ? 'b'.repeat(40) : release.record.revision;
    return scenario.annotated ? 'c'.repeat(40) + '\t' + ref + '\n' + revision + '\t' + ref + '^{}\n' : revision + '\t' + ref + '\n';
};

test('only REST release metadata is authenticated; Git proof and every exact source asset remain public', async t => {
    const f = await fixture(t, '1.0.0');
    const release = await releasePlan(f.dir, f.seal);
    const prefix = 'https://github.com/raffe1234/ipfire-threatmap/releases/download/v1.0.0/';
    const assets = release.assets.map(a => ({ name: a.name, size: a.size, browser_download_url: prefix + a.name }));
    const fake = (scenario = {}) => async (target, options) => {
        const url = String(target);
        if (url.includes('/releases/tags/')) {
            assert.equal(options.headers.Authorization, 'Bearer existing-actions-token');
            assert.equal(options.redirect, 'error');
            return Response.json({
                tag_name: 'v1.0.0', draft: !!scenario.draft, prerelease: false, assets: scenario.missing ? assets.slice(1) : assets,
            });
        }
        assert(!options.headers?.Authorization);
        if (url.startsWith(prefix)) return new Response(null, { status: 302, headers: { Location:
            scenario.foreign ? 'http://127.0.0.1:9999/private' : 'https://release-assets.githubusercontent.com/' + url.slice(prefix.length) } });
        const asset = release.assets.find(a => url.endsWith('/' + a.name));
        assert(asset);
        const data = asset.bytes || fs.readFileSync(path.join(f.dir, 'source-delivery.tar.gz'));
        return new Response(scenario.corrupt ? Buffer.from('wrong') : data);
    };
    const check = (scenario = {}) => checkSource(release, fake(scenario), retryRead, 'existing-actions-token', tagProof(release, scenario));
    await check();
    await check({ annotated: true });
    for (const scenario of [{ wrongRevision: true }, { draft: true }, { missing: true }, { foreign: true }, { corrupt: true }])
        await assert.rejects(check(scenario));
});

test('public source retries interrupted streams and temporary HTTP failures from the original public URL', async t => {
    const f = await fixture(t, '1.0.0');
    const release = await releasePlan(f.dir, f.seal);
    const prefix = 'https://github.com/raffe1234/ipfire-threatmap/releases/download/v1.0.0/';
    const assets = release.assets.map(a => ({ name: a.name, size: a.size, browser_download_url: prefix + a.name }));
    const starts = new Map(), downloads = new Map(), waits = [];
    let metadataReads = 0;
    const source = release.assets[0];
    const request = async (target, options) => {
        const url = String(target);
        assert(!options.headers?.Authorization);
        if (url.includes('/releases/tags/')) {
            assert.equal(options.headers['Cache-Control'], 'no-cache');
            if (++metadataReads <= 4) return new Response(null, { status: 404 });
            return Response.json({ tag_name: 'v1.0.0', draft: false, prerelease: false, assets });
        }
        if (url.startsWith(prefix)) {
            const name = url.slice(prefix.length);
            starts.set(name, (starts.get(name) || 0) + 1);
            return new Response(null, { status: 302, headers: { Location: 'https://release-assets.githubusercontent.com/' + name } });
        }
        const asset = release.assets.find(a => url.endsWith('/' + a.name));
        assert(asset);
        const attempt = (downloads.get(asset.name) || 0) + 1;
        downloads.set(asset.name, attempt);
        if (asset === source && attempt === 1) return new Response(null, { status: 503 });
        if (asset === source && attempt === 2) {
            // Simulate a connection breaking during download, not just fetch.
            let started = false;
            return new Response(new ReadableStream({ pull(controller) {
                if (!started) { started = true; controller.enqueue(new Uint8Array([0])); }
                else controller.error(new TypeError('download interrupted'));
            }}));
        }
        const data = asset.bytes || fs.readFileSync(path.join(f.dir, 'source-delivery.tar.gz'));
        return new Response(data);
    };
    await checkSource(release, request, (label, action, _wait, visible) => retryRead(label, action, async ms => { waits.push(ms); }, visible), '', tagProof(release));
    assert.equal(metadataReads, 5);
    assert.equal(starts.get(source.name), 3);
    assert.equal(downloads.get(source.name), 3);
    for (const asset of release.assets.slice(1)) assert.equal(starts.get(asset.name), 1);
    assert.deepEqual(waits, [5000, 10000, 20000, 30000, 2000, 4000]);
});

test('registry readback is read-only and refuses a populated destination; auth file is temporary', async t => {
    const f = await fixture(t, '1.0.0');
    const release = await releasePlan(f.dir, f.seal);
    const fake = fakeRegistry();
    await requireEmptyLoopback(release.plan, 'http://127.0.0.1:5500', fake.request);
    await rehearse(f.dir, f.seal, 'http://127.0.0.1:5500', fake.request);
    const count = fake.writes.length;
    await checkLoopback(release.plan, 'http://127.0.0.1:5500', fake.request);
    assert.equal(fake.writes.length, count);
    await assert.rejects(requireEmptyLoopback(release.plan, 'http://127.0.0.1:5500', fake.request));
    for (const endpoint of ['https://ghcr.io', 'http://localhost:5500', 'http://127.0.0.1:5500/else', 'http://127.0.0.1:80'])
        assert.throws(() => localRef(endpoint, ':1.0.0'));
    let file;
    await withAuth('fake-secret', async (skopeo, auth) => {
        file = auth;
        assert(fs.existsSync(auth));
        skopeo(['copy', '--authfile', auth]);
    }, (program, args, opts) => {
        assert.equal(program, 'skopeo');
        assert(!args.some(a => a.includes('fake-secret')));
        assert(!opts.env.GHCR_TOKEN);
        if (args[0] === 'login') assert.equal(opts.input, 'fake-secret\n');
    });
    assert(!fs.existsSync(file));
});

test('final stage checks exact private metadata before any external write and reads back before success', async t => {
    const f = await fixture(t, '1.0.0');
    const operations = [];
    let blocked = true;
    const mock = {
        checkLoopback: async () => operations.push('origin'),
        requireEmptyLoopback: async () => operations.push('empty'),
        checkPackage: async (_r, id, mode, boot, token) => {
            assert.equal(id, '123');
            assert.equal(boot, sha('bootstrap'));
            assert.equal(token, 'dummy-token');
            operations.push(mode);
            if (blocked) throw Error('private guard failed');
        },
        withAuth: async (_token, callback) => callback(args => {
            operations.push('copy');
            assert.deepEqual(args, ['copy', '--all', '--preserve-digests', '--authfile', 'auth-file',
                '--src-tls-verify=false', '--src-no-creds', '--dest-tls-verify=true',
                'docker://127.0.0.1:5500/threatmap-delivery-rehearsal@' + f.identity.index_digest,
                'docker://ghcr.io/raffe1234/ipfire-threatmap:1.0.0']);
        }, 'auth-file'),
        copyBack: async () => operations.push('readback'),
    };
    const args = [f.dir, f.seal, '123', sha('bootstrap'), 'http://127.0.0.1:5500', 'http://127.0.0.1:5501',
        'STAGE FINAL PRIVATELY', 'dummy-token', mock];
    await assert.rejects(stage(...args), /private guard failed/);
    assert.deepEqual(operations, ['origin', 'empty', 'bootstrap']);
    blocked = false;
    operations.length = 0;
    const result = await stage(...args);
    assert.equal(result.result, 'private-final-package-exact-readback-verified');
    assert.deepEqual(operations, ['origin', 'empty', 'bootstrap', 'bootstrap', 'copy', 'transferred', 'readback', 'transferred']);
});

test('automated publication exports the explicitly selected new stable version without enabling the old first-release command', async t => {
    const f = await fixture(t, '1.0.1');
    await assert.rejects(releasePlan(f.dir, f.seal), /first stable version/);
    await assert.rejects(releasePlan(f.dir, f.seal, '1.0.2'), /explicitly selected/);
    const release = await releasePlan(f.dir, f.seal, '1.0.1');
    assert.equal(release.record.git_tag, 'v1.0.1');
    assert.equal(release.record.image, 'ghcr.io/raffe1234/ipfire-threatmap:1.0.1');
    assert.equal(release.record.source_delivery.url,
        'https://github.com/raffe1234/ipfire-threatmap/releases/download/v1.0.1/ipfire-threatmap-1.0.1-source.tar.gz');
    const prefix = 'https://github.com/raffe1234/ipfire-threatmap/releases/download/v1.0.1/';
    await checkSource(release, async (target, opts) => {
        const url = String(target);
        assert(!opts.headers?.Authorization);
        if (url.includes('/releases/tags/')) {
            assert(url.endsWith('/v1.0.1'));
            return Response.json({ tag_name: 'v1.0.1', draft: false, prerelease: false,
                assets: release.assets.map(a => ({ name: a.name, size: a.size, browser_download_url: prefix + a.name })) });
        }
        const item = release.assets.find(a => url === prefix + a.name);
        assert(item);
        return new Response(item.bytes || fs.readFileSync(path.join(f.dir, 'source-delivery.tar.gz')));
    }, retryRead, '', tagProof(release));
});

test('authenticated GitHub metadata still retries timeout and secondary 403', async () => {
    const revision = 'a'.repeat(40), release = { record: { git_tag: 'v1.20.4', revision }, assets: [] };
    const waits = [];
    let calls = 0;
    await checkSource(release, async (_url, options) => {
        assert.equal(options.headers.Authorization, 'Bearer existing-actions-token');
        calls++;
        if (calls === 1) throw new TypeError('simulated timeout', { cause: { code: 'ETIMEDOUT' } });
        if (calls === 2) return Response.json({ message: 'You have exceeded a secondary rate limit.' }, { status: 403 });
        return Response.json({ tag_name: 'v1.20.4', draft: false, prerelease: false, assets: [] });
    }, (label, action, _wait, visible) => retryRead(label, action, async ms => waits.push(ms), visible), 'existing-actions-token', tagProof(release));
    assert.equal(calls, 3);
    assert.deepEqual(waits, [2000, 60000]);
});

test('GitHub rate-limit backoff honors primary reset and Retry-After, and refuses premature retries', async () => {
    const now = 1000000;
    const cases = [
        { status: 403, headers: { 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': '1100' }, waits: [101000], success: true },
        { status: 403, headers: { 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': '1100', 'retry-after': '200' }, waits: [200000], success: true },
        { status: 429, headers: { 'retry-after': '90' }, waits: [90000], success: true },
        { status: 403, headers: { 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': '4600' }, waits: [], success: false },
        { status: 403, headers: { 'x-ratelimit-remaining': '0' }, waits: [], success: false },
    ];
    for (const scenario of cases) {
        const waits = [];let calls = 0;
        const run = retryRead('test metadata', async () => {
            if (++calls === 1) await retryableStatus(new Response(null, scenario), false, true, now);
            return 'verified';
        }, async ms => waits.push(ms));
        if (scenario.success) assert.equal(await run, 'verified');
        else await assert.rejects(run, /rate limit/);
        assert.equal(calls, scenario.success ? 2 : 1);
        assert.deepEqual(waits, scenario.waits);
    }
});

test('GitHub rate limiting is bounded and generic forbidden metadata fails immediately', async () => {
    const waits = [];let attempts = 0;
    await assert.rejects(retryRead('test metadata', async () => {
        attempts++;
        await retryableStatus(new Response(null, { status: 429 }), false, true);
    }, async ms => waits.push(ms)), /rate limit/);
    assert.equal(attempts, 4);
    assert.deepEqual(waits, [60000, 120000, 240000]);
    for (const response of [
        Response.json({ message: 'Resource not accessible by integration' }, { status: 403 }),
        new Response(null, { status: 403 }),
    ]) {
        let calls = 0;
        const release = { record: { git_tag: 'v1.20.4', revision: 'a'.repeat(40) }, assets: [] };
        await assert.rejects(checkSource(release, async () => {
            calls++;return response;
        }, (label, action, _wait, visible) => retryRead(label, action, async () => assert.fail('generic 403 must not retry'), visible), 'existing-actions-token', tagProof(release)), /metadata request failed: 403/);
        assert.equal(calls, 1);
    }
});

test('anonymous Git tag lookup isolates credentials, config, cwd and exact ref arguments', async () => {
    const revision = 'a'.repeat(40), release = { record: { git_tag: 'v1.20.5', revision } };
    let temp;
    const run = (binary, args, options) => {
        assert.equal(binary, 'git');
        assert.deepEqual(args, ['-c', 'credential.helper=', '-c', 'http.extraHeader=',
            '-c', 'http.followRedirects=false', 'ls-remote', '--exit-code',
            'https://github.com/raffe1234/ipfire-threatmap.git', 'refs/tags/v1.20.5', 'refs/tags/v1.20.5^{}']);
        temp = options.cwd;
        assert.equal(options.env.HOME, temp);
        assert.equal(options.env.XDG_CONFIG_HOME, temp);
        assert.equal(options.env.GIT_CONFIG_NOSYSTEM, '1');
        assert.equal(options.env.GIT_CONFIG_GLOBAL, '/dev/null');
        assert.equal(options.env.GIT_TERMINAL_PROMPT, '0');
        for (const key of ['GH_TOKEN', 'GITHUB_TOKEN', 'GHCR_TOKEN', 'GIT_CONFIG_PARAMETERS', 'GIT_DIR', 'HTTP_PROXY'])
            assert(!Object.hasOwn(options.env, key));
        assert.equal(options.env.GIT_CONFIG_COUNT, '0');
        assert.ok(fs.existsSync(temp));
        return tagProof(release, { annotated: true })('v1.20.5');
    };
    await checkTag(release, tag => readPublicTagRefs(tag, run));
    assert(!fs.existsSync(temp));
    const ref = 'refs/tags/v1.20.5', row = revision + '\t' + ref + '\n';
    for (const bad of ['', row + row, row + revision + '\trefs/tags/v1.20.6\n',
        'b'.repeat(40) + '\t' + ref + '\n',
        revision + '\t' + ref + '^{}\n',
        row + 'b'.repeat(40) + '\t' + ref + '^{}\n'])
        await assert.rejects(checkTag(release, () => bad));
    await assert.rejects(checkTag(release, tag => readPublicTagRefs(tag, () => {
        const error = new Error('simulated private response');error.status = 128;error.stderr = 'sensitive URL';throw error;
    })), /Anonymous Git tag lookup failed/);
});
