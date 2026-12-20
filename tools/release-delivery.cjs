// SPDX-FileCopyrightText: 2026 raffe1234
// SPDX-License-Identifier: AGPL-3.0-or-later
'use strict';

// Maintainer-only offline collection and loopback registry rehearsal.
// No credentials, external registry writes or release approval.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');
const { verifyBundle, inventory } = require('./release-bundle.cjs');
const { buildIndex } = require('./release-index.cjs');

const arches = ['amd64', 'arm64'];
const sha = bytes => 'sha256:' + crypto.createHash('sha256').update(bytes).digest('hex');
const isDigest = value => typeof value === 'string' && /^sha256:[0-9a-f]{64}$/.test(value);
const read = file => fs.readFileSync(file);
const json = file => JSON.parse(read(file));
const write = (file, value) => fs.writeFileSync(file, JSON.stringify(value, null, 2) + '\n', { flag: 'wx' });
const blob = (directory, digest) => {
    assert(isDigest(digest), 'Invalid object digest');
    return path.join(directory, 'registry/blobs/sha256', digest.slice(7));
};
const copy = (from, to) => fs.copyFileSync(from, to, fs.constants.COPYFILE_EXCL);
const indexNames = ['index.json', ...arches.map(a => 'staging-' + a + '.json'),
    ...arches.map(a => 'retention-' + a + '.json')];

function readIndexZip(zip, expected, target) {
    assert(isDigest(expected) && sha(read(zip)) === expected, 'Index artifact digest mismatch');
    const names = execFileSync('unzip', ['-Z1', zip], { encoding: 'utf8' }).trimEnd().split('\n');
    assert.deepEqual(names.sort(), [...indexNames, 'SHA256SUMS'].sort(), 'Unexpected index artifact members');
    const get = name => execFileSync('unzip', ['-p', zip, name], { maxBuffer: 1024 * 1024 });
    const sums = get('SHA256SUMS').toString().trimEnd().split('\n');
    for (const name of indexNames) {
        const bytes = get(name);
        assert(sums.includes(sha(bytes).slice(7) + '  ' + name), 'Index member digest mismatch: ' + name);
        fs.writeFileSync(path.join(target, name), bytes, { flag: 'wx' });
    }
    assert.equal(sums.length, indexNames.length);
    copy(zip, path.join(target, 'index-artifact.zip'));
}

function sourcePairs(file) {
    const rows = read(file).toString().trimEnd().split('\n').map(line => line.split('\t'));
    assert(rows.length && rows.every(r => r.length === 5 && /^[a-z0-9][a-z0-9+.-]*$/.test(r[2]) &&
        /^[0-9][a-zA-Z0-9.+:~_-]*$/.test(r[3])), 'Invalid package inventory');
    return [...new Set(rows.map(r => r[2] + '=' + r[3]))].sort();
}

// Only explicitly selected records from the sealed public CI evidence are
// copied. In particular do not copy arbitrary environment files or logs.
function preserveBuildRecords(evidence, target, arch) {
    assert(arches.includes(arch));
    const versionRows = sourcePairs(path.join(evidence, 'packages.tsv')).filter(p => p.startsWith('libloc='));
    assert.equal(versionRows.length, 1, 'Expected one libloc source version');
    const version = versionRows[0].slice('libloc='.length);
    assert.match(version, /^[0-9][a-zA-Z0-9.+~_-]*$/);
    const stem = 'libloc_' + version + '_' + arch;
    const info = read(path.join(evidence, 'libloc', stem + '.buildinfo'));
    const changes = read(path.join(evidence, 'libloc', stem + '.changes'));
    for (const record of [info, changes]) {
        const lines = record.toString().split('\n');
        assert(lines.includes('Source: libloc') && lines.includes('Version: ' + version), 'libloc source identity mismatch');
        assert(lines.some(line => line.startsWith('Architecture: ') && line.split(/\s+/).includes(arch)), 'libloc architecture mismatch');
    }
    const checksums = changes.toString().split('Checksums-Sha256:\n')[1]?.split(/\n(?=[^ ])/)[0] || '';
    const infoEntry = checksums.trim().split('\n').map(line => line.trim().split(/\s+/))
        .filter(row => row[2] === stem + '.buildinfo');
    assert.deepEqual(infoEntry, [[sha(info).slice(7), String(info.length), stem + '.buildinfo']], 'libloc buildinfo checksum mismatch');
    const runtime = read(path.join(evidence, 'libloc-runtime-metadata.txt')).toString().trimEnd().split('\n');
    const match = runtime.filter(line => line.startsWith('runtime_deb_sha256\t'));
    assert.equal(match.length, 1);
    const runtimeHash = match[0].split('\t')[1];
    assert.match(runtimeHash, /^[0-9a-f]{64}$/);
    const runtimeEntry = checksums.trim().split('\n').map(line => line.trim().split(/\s+/))
        .filter(row => row[2] === 'libloc1_' + version + '_' + arch + '.deb');
    assert.equal(runtimeEntry.length, 1);
    assert.equal(runtimeEntry[0][0], runtimeHash, 'libloc runtime package checksum mismatch');
    for (const name of ['build-info.tsv', 'build.txt', 'packages.tsv', 'build-packages.tsv',
        'build-only-source-pairs.tsv', 'package-notices.tsv', 'libloc-source-SHA256SUMS',
        'libloc-library-SHA256SUMS', 'libloc-build-metadata.txt', 'libloc-runtime-metadata.txt',
        'source-audit-status.txt', 'build-source-audit-status.txt', 'source-availability.tsv',
        'build-source-availability.tsv', 'go-index.json', 'go-platform-digest.txt',
        'runtime-index.json', 'runtime-platform-digest.txt']) copy(path.join(evidence, name), path.join(target, name));
    fs.writeFileSync(path.join(target, stem + '.buildinfo'), info, { flag: 'wx' });
    fs.writeFileSync(path.join(target, stem + '.changes'), changes, { flag: 'wx' });
}

function collectSources(directory, evidence, retained, goArchive, goDigest, assets, identity) {
    const project = path.join(directory, 'project');
    const sources = path.join(directory, 'debian');
    const metadata = path.join(directory, 'metadata');
    const raw = path.join(directory, 'earth');
    for (const dir of [project, sources, metadata, raw, path.join(directory, 'go')]) fs.mkdirSync(dir);
    const archive = path.join(evidence[0], 'source.tar.gz');
    copy(archive, path.join(project, 'source.tar.gz'));
    assert.equal(sha(read(path.join(project, 'source.tar.gz'))), identity.source_digest);
    const compilerVersion = e => read(path.join(e, 'build.txt')).toString().split('\n')[0].match(/^\/threatmap: (go[0-9.]+)$/)?.[1];
    const goVersion = compilerVersion(evidence[0]);
    assert(goVersion && goVersion === compilerVersion(evidence[1]),
        'Native Go versions differ or are unsupported');
    assert(isDigest(goDigest) && sha(read(goArchive)) === goDigest, 'Go source digest mismatch');
    assert.equal(execFileSync('tar', ['-xOf', goArchive, 'go/VERSION'], { encoding: 'utf8' }).split('\n')[0], goVersion);
    copy(goArchive, path.join(directory, 'go', goVersion + '.src.tar.gz'));
    assert.equal(sha(read(path.join(directory, 'go', goVersion + '.src.tar.gz'))), goDigest);
    const pairs = [...new Set(evidence.flatMap(e => sourcePairs(path.join(e, 'packages.tsv'))))].sort();
    const verify = (dir, e) => execFileSync('sh', [path.join(__dirname, 'dependency-sources.sh'), 'verify',
        dir, path.join(e, 'packages.tsv'), path.join(e, 'libloc-source-SHA256SUMS')], { stdio: ['ignore', 'pipe', 'pipe'] });
    for (const e of evidence) verify(retained, e);
    for (const pair of pairs) fs.cpSync(path.join(retained, pair), path.join(sources, pair),
        { recursive: true, errorOnExist: true, force: false });
    for (let i = 0; i < arches.length; i++) {
        const target = path.join(metadata, arches[i]);
        fs.mkdirSync(target);
        fs.writeFileSync(path.join(target, 'verified-runtime-sources.tsv'), verify(sources, evidence[i]));
        preserveBuildRecords(evidence[i], target, arches[i]);
    }
    const manifest = JSON.parse(execFileSync('tar', ['-xOf', archive, 'web/satellite/manifest.json']));
    const expected = Object.values(manifest.sources);
    assert.equal(expected.length, 3);
    const found = ['day.jpg', 'night.jpg', 'cloud.jpg'].map(name => {
        const from = path.join(assets, name);
        assert(fs.lstatSync(from).isFile());
        copy(from, path.join(raw, name));
        return sha(read(path.join(raw, name))).slice(7);
    });
    assert.deepEqual(found.sort(), expected.sort(), 'Earth source files differ from recorded inputs');
    fs.writeFileSync(path.join(directory, 'README.txt'), [
        'IPFire ThreatMap source collection', '',
        'project/source.tar.gz is the exact project build source from both retained native images.',
        'See its LICENSE, docs/LICENSES.md, docs/DISTRIBUTION.md and Dockerfile for notices and build instructions.',
        'debian/ holds exact runtime source package versions, including local libloc packaging.',
        'Each source package has a descriptor and checksums; go/ holds the compiler source.',
        'earth/ contains the original retained Sentinel image inputs; see the project map-data notices.',
        'metadata/ contains the native inventories, base manifests, libloc build records and offline source verification results.',
        'Review build records for unintended private data before public release.',
        'collection.json identifies the candidate and explicitly records remaining limitations.',
        'This collection is not release approval. Build-only source inputs are inventoried, not collected.',
        '',
    ].join('\n'));
    write(path.join(directory, 'collection.json'), { ...identity, go_version: goVersion, go_source: goDigest,
        runtime_source_pairs: pairs, earth_sources: manifest.sources,
        limitations: ['Build-only source versions are inventoried, not collected by this tool.',
            'Original Natural Earth revision and original Twemoji conversion/font inputs are not independently retained.',
            'This collection is not a legal determination or publication approval.'] });
}

async function prepare(backup, zip, expectedZip, retained, goArchive, goDigest, assets, out) {
    // All paths absolute so tar and the offline source verifier cannot be
    // affected by their working directory. Require a new delivery directory.
    [backup, zip, retained, goArchive, assets, out] = [backup, zip, retained, goArchive, assets, out].map(p => path.resolve(p));
    fs.mkdirSync(out, { mode: 0o700 });
    const scratch = fs.mkdtempSync(path.join(out, '.prepare-'));
    try {
        const indexDirectory = path.join(out, 'receipts');
        fs.mkdirSync(indexDirectory);
        readIndexZip(zip, expectedZip, indexDirectory);
        const first = json(path.join(indexDirectory, 'retention-amd64.json'));
        const { version, revision } = first;
        const evidence = arches.map(arch => path.join(backup, arch, 'evidence'));
        const staging = [];
        for (const arch of arches) {
            const receipt = json(path.join(indexDirectory, 'retention-' + arch + '.json'));
            const carrier = json(path.join(indexDirectory, 'staging-' + arch + '.json'));
            assert.equal(carrier.format, 1);
            assert.equal(carrier.repository, 'ghcr.io/raffe1234/ipfire-threatmap-staging');
            assert.match(carrier.package_id, /^[0-9]+$/);
            assert.match(carrier.run_id, /^[0-9]+$/);
            assert.match(carrier.run_attempt, /^[0-9]+$/);
            assert.equal(carrier.tag, 'bundle-' + carrier.run_id + '-' + carrier.run_attempt + '-' + arch);
            assert(isDigest(carrier.carrier_digest));
            for (const [k, v] of Object.entries({ version, revision, architecture: arch, bundle_digest: receipt.bundle_digest }))
                assert.equal(carrier[k], v);
            staging.push(carrier);
            const verified = await verifyBundle(path.join(backup, arch), version, revision, arch, receipt.bundle_digest);
            assert.deepEqual(verified, receipt, 'Retained receipt differs from original artifact');
            const localEvidence = path.join(scratch, arch);
            fs.cpSync(path.join(backup, arch, 'evidence'), localEvidence, { recursive: true });
            write(path.join(localEvidence, 'retention-receipt.json'), receipt);
        }
        for (const key of ['package_id', 'run_id', 'run_attempt']) assert.equal(staging[0][key], staging[1][key]);
        const index = buildIndex(version, revision, ...arches.map(a => path.join(scratch, a)));
        const indexBytes = read(path.join(indexDirectory, 'index.json'));
        assert.deepEqual(indexBytes, Buffer.from(JSON.stringify(index) + '\n'), 'Reconstructed index differs');
        fs.mkdirSync(path.join(out, 'registry/blobs/sha256'), { recursive: true });
        copy(path.join(indexDirectory, 'index.json'), path.join(out, 'registry/index.json'));
        for (let i = 0; i < arches.length; i++) {
            const descriptor = index.manifests[i];
            const manifest = json(path.join(evidence[i], 'registry-manifest.json'));
            for (const d of [descriptor, manifest.config, ...manifest.layers]) {
                const from = path.join(backup, arches[i], 'blobs/sha256', d.digest.slice(7));
                if (!fs.existsSync(blob(out, d.digest))) copy(from, blob(out, d.digest));
            }
        }
        const identity = { version, revision, index_digest: sha(indexBytes), index_artifact: expectedZip,
            source_digest: sha(read(path.join(evidence[0], 'source.tar.gz'))), run_id: staging[0].run_id };
        const source = path.join(scratch, 'source');
        fs.mkdirSync(source);
        collectSources(source, evidence, retained, goArchive, goDigest, assets, identity);
        // GNU tar, normalized metadata and gzip timestamp. Preserve nested
        // source packages byte-for-byte; never unpack or execute their contents.
        execFileSync('tar', ['--sort=name', '--format=gnu', '--mtime=@0', '--owner=0', '--group=0',
            '--numeric-owner', '--mode=u+rw,go+r,go-w', '-czf', path.join(out, 'source-delivery.tar.gz'), '-C', source, '.'],
            { stdio: ['ignore', 'ignore', 'inherit'] });
        fs.rmSync(scratch, { recursive: true });
        const files = await inventory(out);
        write(path.join(out, 'bundle.json'), { format: 'threatmap-delivery-v1', identity, files });
        const seal = sha(read(path.join(out, 'bundle.json')));
        await verify(out, seal);
        return { ...identity, delivery_digest: seal, bytes: files.reduce((total, f) => total + f.size, 0) };
    } catch (error) {
        fs.rmSync(out, { recursive: true, force: true });
        throw error;
    }
}

async function verify(directory, expected) {
    const bytes = read(path.join(directory, 'bundle.json'));
    assert(isDigest(expected) && sha(bytes) === expected, 'Delivery seal mismatch');
    const seal = JSON.parse(bytes);
    assert.equal(seal.format, 'threatmap-delivery-v1');
    assert.deepEqual(await inventory(directory), seal.files, 'Delivery files missing or changed');
    const indexBytes = read(path.join(directory, 'registry/index.json'));
    assert.equal(sha(indexBytes), seal.identity.index_digest);
    assert.deepEqual(indexBytes, read(path.join(directory, 'receipts/index.json')));
    assert.equal(sha(read(path.join(directory, 'receipts/index-artifact.zip'))), seal.identity.index_artifact);
    const index = JSON.parse(indexBytes);
    assert.equal(index.schemaVersion, 2);
    assert.deepEqual(index.manifests.map(d => d.platform), arches.map(architecture => ({ architecture, os: 'linux' })));
    const files = new Map(seal.files.map(f => [f.path, f]));
    const needed = new Set();
    function check(d) {
        const file = blob(directory, d.digest);
        const relative = path.relative(directory, file);
        const record = files.get(relative);
        assert(record && record.digest === d.digest && record.size === d.size, 'Invalid descriptor: ' + relative);
        needed.add(relative);
        return file;
    }
    const manifests = index.manifests.map(d => {
        const manifest = json(check(d));
        assert.equal(manifest.mediaType, d.mediaType);
        assert.equal(manifest.layers.length, 1);
        const config = json(check(manifest.config));
        assert.equal(config.architecture, d.platform.architecture);
        assert.equal(config.os, 'linux');
        assert.equal(config.config.Labels['org.opencontainers.image.version'], seal.identity.version);
        assert.equal(config.config.Labels['org.opencontainers.image.revision'], seal.identity.revision);
        manifest.layers.forEach(check);
        return { descriptor: d, blobs: [manifest.config, ...manifest.layers] };
    });
    assert.equal(seal.files.filter(f => f.path.startsWith('registry/blobs/')).length, needed.size);
    assert(files.get('source-delivery.tar.gz')?.size > 0);
    return { identity: seal.identity, index, indexBytes, manifests };
}

const repo = '/v2/threatmap-delivery-rehearsal';
function loopbackClient(endpoint, request = fetch) {
    assert(/^http:\/\/127\.0\.0\.1:[1-9][0-9]{0,4}$/.test(endpoint), 'Only a dedicated IPv4 loopback registry is supported');
    const origin = new URL(endpoint).origin;
    const send = async (url, options, status) => {
        const target = new URL(url, origin);
        assert.equal(target.origin, origin, 'Registry upload must remain on loopback');
        const result = await request(target, { ...options, redirect: 'manual', signal: AbortSignal.timeout(600000) });
        assert.equal(result.status, status, options.method + ' ' + target.pathname + ' failed');
        if (status !== 200) await result.body?.cancel();
        return result;
    };
    const get = async (url, descriptor) => {
        const response = await send(url, { method: 'GET', headers: { Accept: descriptor.mediaType } }, 200);
        const hash = crypto.createHash('sha256');
        let size = 0;
        for await (const chunk of response.body) { hash.update(chunk); size += chunk.length; }
        assert.equal('sha256:' + hash.digest('hex'), descriptor.digest, 'Registry returned changed bytes');
        assert.equal(size, descriptor.size);
    };
    return { origin, send, get };
}

async function checkLoopback(plan, endpoint, request = fetch) {
    const { get } = loopbackClient(endpoint, request);
    const d = { mediaType: plan.index.mediaType, digest: plan.identity.index_digest, size: plan.indexBytes.length };
    await get(repo + '/manifests/' + plan.identity.version, d);
    await get(repo + '/manifests/' + d.digest, d);
    for (const { descriptor, blobs } of plan.manifests) {
        await get(repo + '/manifests/' + descriptor.digest, descriptor);
        for (const item of blobs) await get(repo + '/blobs/' + item.digest, item);
    }
}

async function requireEmptyLoopback(plan, endpoint, request = fetch) {
    const { send } = loopbackClient(endpoint, request);
    // The operator must supply a newly started, empty registry. Checking
    // the tag alone cannot prove that the entire registry is empty.
    await send(repo + '/manifests/' + plan.identity.version,
        { method: 'GET', headers: { Accept: plan.index.mediaType } }, 404);
    await send(repo + '/manifests/' + plan.identity.index_digest, { method: 'GET', headers: { Accept: plan.index.mediaType } }, 404);
    for (const { descriptor, blobs } of plan.manifests) {
        await send(repo + '/manifests/' + descriptor.digest, { method: 'GET', headers: { Accept: descriptor.mediaType } }, 404);
        for (const item of blobs) await send(repo + '/blobs/' + item.digest, { method: 'GET' }, 404);
    }
}

async function rehearse(directory, expected, endpoint, request = fetch) {
    const { origin, send, get } = loopbackClient(endpoint, request);
    const plan = await verify(directory, expected);
    const tag = repo + '/manifests/' + plan.identity.version;
    await send(tag, { method: 'GET', headers: { Accept: plan.index.mediaType } }, 404);
    for (const { descriptor, blobs } of plan.manifests) {
        for (const d of blobs) {
            const start = await send(repo + '/blobs/uploads/', { method: 'POST' }, 202);
            const location = start.headers.get('location');
            assert(location, 'Missing upload location');
            const upload = new URL(location, origin);
            assert.equal(upload.origin, origin);
            assert(upload.pathname.startsWith(repo + '/blobs/uploads/'));
            upload.searchParams.set('digest', d.digest);
            await send(upload, { method: 'PUT', headers: { 'Content-Type': 'application/octet-stream',
                'Content-Length': String(d.size) }, body: fs.createReadStream(blob(directory, d.digest)), duplex: 'half' }, 201);
            await get(repo + '/blobs/' + d.digest, d);
        }
        await send(repo + '/manifests/' + descriptor.digest, { method: 'PUT', headers: { 'Content-Type': descriptor.mediaType },
            body: read(blob(directory, descriptor.digest)) }, 201);
        await get(repo + '/manifests/' + descriptor.digest, descriptor);
    }
    await send(tag, { method: 'PUT', headers: { 'Content-Type': plan.index.mediaType }, body: plan.indexBytes }, 201);
    await checkLoopback(plan, endpoint, request);
    return { ...plan.identity, endpoint, delivery_digest: expected, result: 'loopback-exact-bytes-verified' };
}

if (require.main === module) {
    process.umask(0o077);
    (async () => {
        const [mode, ...args] = process.argv.slice(2);
        let result;
        if (mode === 'prepare' && args.length === 8) result = await prepare(...args);
        else if (mode === 'verify' && args.length === 2) result = (await verify(...args)).identity;
        else if (mode === 'rehearse' && args.length === 3) result = await rehearse(...args);
        else throw Error('Usage: release-delivery.cjs prepare BACKUP INDEX_ZIP SHA256:HASH SOURCES GO_ARCHIVE SHA256:HASH EARTH_DIR OUT | verify DIR SHA256:SEAL | rehearse DIR SHA256:SEAL http://127.0.0.1:PORT');
        console.log(JSON.stringify(result, null, 2));
    })().catch(error => { console.error(error); process.exitCode = 1; });
}

module.exports = { prepare, verify, rehearse, sourcePairs, readIndexZip, preserveBuildRecords, checkLoopback, requireEmptyLoopback };
