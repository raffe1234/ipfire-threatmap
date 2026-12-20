// SPDX-FileCopyrightText: 2026 raffe1234
// SPDX-License-Identifier: AGPL-3.0-or-later
'use strict';

// Preserve registry bytes and the scanned archive outside public evidence.
// No registry client, credentials, network access or publication.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { execFileSync, spawn } = require('node:child_process');
const { once } = require('node:events');
const { pipeline } = require('node:stream/promises');
const { Writable } = require('node:stream');
const { createGunzip } = require('node:zlib');
const { nativeDescriptor } = require('./release-index.cjs');

const digest = value => 'sha256:' + crypto.createHash('sha256').update(value).digest('hex');
const isDigest = value => typeof value === 'string' && /^sha256:[0-9a-f]{64}$/.test(value);
const blobName = value => {
    assert(isDigest(value), 'Invalid blob digest');
    return 'blobs/sha256/' + value.slice(7);
};
const json = file => JSON.parse(fs.readFileSync(file, 'utf8'));
const regular = file => assert(fs.lstatSync(file).isFile(), 'Not a regular file: ' + file);
const safeName = name => /^[a-zA-Z0-9._+~:-]+$/.test(name) && name !== '.' && name !== '..';

async function hashStream(stream, gunzip = false) {
    const hash = crypto.createHash('sha256');
    let size = 0;
    const sink = new Writable({ write(chunk, encoding, cb) {
        size += chunk.length;
        hash.update(chunk);
        cb();
    } });
    if (gunzip) await pipeline(stream, createGunzip(), sink);
    else await pipeline(stream, sink);
    return { digest: 'sha256:' + hash.digest('hex'), size };
}

async function hashFile(file, gunzip = false) {
    regular(file);
    return hashStream(fs.createReadStream(file), gunzip);
}

// Hash every regular file and reject extra objects, links and ambiguous names.
async function inventory(directory, relative = '') {
    assert(fs.lstatSync(directory).isDirectory(), 'Not a directory: ' + directory);
    const entries = [];
    for (const name of fs.readdirSync(directory).sort()) {
        assert(safeName(name), 'Unsafe bundle name: ' + name);
        const child = path.join(directory, name);
        const logical = relative + name;
        const stat = fs.lstatSync(child);
        if (!relative && name === 'bundle.json') {
            assert(stat.isFile(), 'Invalid bundle manifest');
            continue;
        }
        if (stat.isDirectory()) entries.push(...await inventory(child, logical + '/'));
        else entries.push({ path: logical, ...await hashFile(child) });
    }
    return entries;
}

function identity(version, revision, arch) {
    assert(version.length <= 100 && /^(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)(-rc\.[1-9][0-9]*)?$/.test(version) && !/\s/.test(version));
    assert(/^[0-9a-f]{40}$/.test(revision) && revision.length === 40);
    assert(['amd64', 'arm64'].includes(arch));
    return { version, revision, architecture: arch };
}

async function hashTarMember(archive, member, gunzip) {
    const child = spawn('tar', ['-xOf', archive, '--', member], { stdio: ['ignore', 'pipe', 'inherit'] });
    const [result, [code]] = await Promise.all([hashStream(child.stdout, gunzip), once(child, 'close')]);
    assert.equal(code, 0, 'Unable to verify archive layer');
    return result;
}

async function verifyContents(directory, id, files) {
    const evidence = path.join(directory, 'evidence');
    const native = nativeDescriptor(evidence, id.architecture, id.version, id.revision);
    const receipt = json(path.join(evidence, 'registry-receipt.json'));
    const manifest = json(path.join(evidence, 'registry-manifest.json'));
    const config = json(path.join(evidence, 'registry-config.json'));
    const layer = manifest.layers[0];
    const configTypes = {
        'application/vnd.docker.distribution.manifest.v2+json': 'application/vnd.docker.container.image.v1+json',
        'application/vnd.oci.image.manifest.v1+json': 'application/vnd.oci.image.config.v1+json',
    };
    const layerTypes = {
        'application/vnd.docker.distribution.manifest.v2+json': 'application/vnd.docker.image.rootfs.diff.tar.gzip',
        'application/vnd.oci.image.manifest.v1+json': 'application/vnd.oci.image.layer.v1.tar+gzip',
    };
    assert.equal(manifest.config.mediaType, configTypes[manifest.mediaType]);
    assert.equal(layer.mediaType, layerTypes[manifest.mediaType]);
    const records = new Map(files.map(file => [file.path, file]));
    const check = (name, expectedDigest, expectedSize) => {
        const file = records.get(name);
        assert(file, 'Missing bundle object: ' + name);
        assert.equal(file.digest, expectedDigest, 'Changed bundle object: ' + name);
        if (expectedSize !== undefined) assert.equal(file.size, expectedSize, 'Incorrect object size: ' + name);
        return file;
    };
    const descriptor = native.descriptor;
    check(blobName(descriptor.digest), descriptor.digest, descriptor.size);
    check(blobName(manifest.config.digest), manifest.config.digest, manifest.config.size);
    check(blobName(layer.digest), layer.digest, layer.size);
    assert.equal(files.filter(file => file.path.startsWith('blobs/')).length, 3, 'Unexpected registry objects');
    const archive = path.join(directory, 'scanned-image.tar');
    const scanned = check('scanned-image.tar', 'sha256:' + receipt.scanned_archive_sha256);

    // Check both the saved archive and registry layer against the tested
    // image's config and the uncompressed filesystem diff ID. Docker's
    // compressed registry layer need not equal the original saved tar member.
    const readMember = member => execFileSync('tar', ['-xOf', archive, '--', member], { maxBuffer: 1024 * 1024 });
    const saved = JSON.parse(readMember('manifest.json'));
    assert.equal(saved.length, 1, 'Expected exactly one saved image');
    const entry = saved[0];
    assert.match(entry.Config, /^(blobs\/sha256\/)?[0-9a-f]{64}(\.json)?$/);
    assert.equal(digest(readMember(entry.Config)), manifest.config.digest);
    assert.equal(entry.Layers.length, 1);
    const member = entry.Layers[0];
    assert.match(member, /^(blobs\/sha256\/[0-9a-f]{64}|[0-9a-f]{64}\/layer\.tar)$/);
    const diffID = config.rootfs.diff_ids[0];
    const savedLayer = entry.LayerSources?.[member.startsWith('blobs/') ? 'sha256:' + member.split('/').pop() : diffID];
    let compressed = false;
    if (savedLayer) {
        assert(['application/vnd.oci.image.layer.v1.tar', 'application/vnd.oci.image.layer.v1.tar+gzip',
            'application/vnd.docker.image.rootfs.diff.tar.gzip'].includes(savedLayer.mediaType), 'Unsupported saved layer type');
        compressed = savedLayer.mediaType.endsWith('gzip');
    }
    assert.equal((await hashTarMember(archive, member, compressed)).digest, diffID, 'Saved layer differs from tested image');
    assert.equal((await hashFile(path.join(directory, blobName(layer.digest)), true)).digest, diffID,
        'Registry layer differs from tested image');
    // Bind the receipt to a specific scan report, not only the image tar.
    const scan = records.get('evidence/vulnerabilities.json');
    assert(scan && scan.size > 0);
    return {
        ...id, manifest_digest: descriptor.digest, config_digest: manifest.config.digest,
        layer_digest: layer.digest, diff_id: diffID, scanned_archive_sha256: scanned.digest.slice(7),
        vulnerability_report_sha256: scan.digest.slice(7),
    };
}

async function verifyBundle(directory, version, revision, arch, expectedSeal) {
    const id = identity(version, revision, arch);
    assert(isDigest(expectedSeal), 'Expected bundle manifest digest is required');
    const file = path.join(directory, 'bundle.json');
    regular(file);
    const bytes = fs.readFileSync(file);
    assert.equal(digest(bytes), expectedSeal, 'Bundle manifest digest mismatch');
    const seal = JSON.parse(bytes);
    assert.equal(seal.format, 1);
    const files = await inventory(directory);
    assert.deepEqual(files, seal.files, 'Bundle files are incomplete or changed');
    const receipt = await verifyContents(directory, id, files);
    assert.deepEqual(seal.identity, receipt, 'Bundle identity mismatch');
    return { ...receipt, bundle_digest: expectedSeal, files: files.length, bytes: files.reduce((total, f) => total + f.size, 0) };
}

async function createBundle(directory, version, revision, arch, evidence, archive, layerFile) {
    const id = identity(version, revision, arch);
    assert(!path.resolve(directory).startsWith(path.resolve(evidence) + path.sep) &&
        path.resolve(directory) !== path.resolve(evidence), 'Bundle must be outside public evidence');
    const native = nativeDescriptor(evidence, arch, version, revision);
    const manifest = json(path.join(evidence, 'registry-manifest.json'));
    assert.equal(manifest.layers.length, 1);
    // Inspect before copying: only regular evidence files, no symlinks.
    await inventory(evidence);
    regular(archive);
    regular(layerFile);
    fs.mkdirSync(directory, { mode: 0o700 });
    fs.mkdirSync(path.join(directory, 'blobs/sha256'), { recursive: true, mode: 0o700 });
    fs.cpSync(evidence, path.join(directory, 'evidence'), { recursive: true, errorOnExist: true, force: false });
    for (const [source, target] of [
        [path.join(evidence, 'registry-manifest.json'), blobName(native.descriptor.digest)],
        [path.join(evidence, 'registry-config.json'), blobName(manifest.config.digest)],
        [layerFile, blobName(manifest.layers[0].digest)],
        [archive, 'scanned-image.tar'],
    ]) fs.copyFileSync(source, path.join(directory, target), fs.constants.COPYFILE_EXCL);
    const files = await inventory(directory);
    const receipt = await verifyContents(directory, id, files);
    const bytes = JSON.stringify({ format: 1, identity: receipt, files }, null, 2) + '\n';
    fs.writeFileSync(path.join(directory, 'bundle.json'), bytes, { flag: 'wx', mode: 0o600 });
    return { ...receipt, bundle_digest: digest(bytes), files: files.length, bytes: files.reduce((total, f) => total + f.size, 0) };
}

if (require.main === module) {
    (async () => {
        const [mode, directory, version, revision, arch, ...rest] = process.argv.slice(2);
        let result;
        if (mode === 'create' && rest.length === 3) result = await createBundle(directory, version, revision, arch, ...rest);
        else if (mode === 'verify' && rest.length === 1) result = await verifyBundle(directory, version, revision, arch, ...rest);
        else throw Error('Usage: release-bundle.cjs create DIR VERSION REVISION ARCH EVIDENCE SCANNED_TAR LAYER | verify DIR VERSION REVISION ARCH BUNDLE_DIGEST');
        process.stdout.write(JSON.stringify(result, null, 2) + '\n');
    })().catch(error => { console.error(error); process.exitCode = 1; });
}

module.exports = { createBundle, verifyBundle, inventory, hashFile };
