// SPDX-FileCopyrightText: 2026 raffe1234
// SPDX-License-Identifier: AGPL-3.0-or-later
'use strict';

// Tag releases use the exact source-only artifact and retained native bytes.
// No PAT, package visibility changes, deletion, latest image tag or rebuild.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { verifyBundle, hashFile } = require('./release-bundle.cjs');
const { verify, readIndexZip, rehearse, checkLoopback, requireEmptyLoopback } = require('./release-delivery.cjs');
const { releasePlan, exportRelease, checkTag, checkSource, retryRead, retryableStatus, readFailureKind, localRef, withAuth, copyBack } = require('./release-publish.cjs');

const project = 'raffe1234/ipfire-threatmap';
const repository = 'ghcr.io/' + project;
const packageID = 18180889; // Existing public package verified at the 1.0.0 launch.
const arches = ['amd64', 'arm64'];
const severities = ['CRITICAL', 'HIGH', 'MEDIUM', 'LOW', 'UNKNOWN'];
const names = ['source-delivery.tar.gz', 'bundle.json', 'index-receipts.zip', 'preparation.json'];
const read = file => fs.readFileSync(file, 'utf8');
const json = file => JSON.parse(read(file));
const isDigest = value => typeof value === 'string' && /^sha256:[0-9a-f]{64}$/.test(value);
const copy = (from, to) => fs.copyFileSync(from, to, fs.constants.COPYFILE_EXCL);
function stableVersion(version) {
    assert(typeof version === 'string' && version.length <= 100 && !/\s/.test(version) &&
        /^[1-9][0-9]*\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)$/.test(version) && version !== '1.0.0',
    'Only new stable versions after 1.0.0 are supported');
}

// Restore the exact sealed delivery on the separate publishing runner. Public
// artifacts contain only source and digest receipts; image bytes come from the
// independently verified private carriers, not a rebuild or another run.
async function restore(prepared, backup, out, version, revision, runId) {
    assert.match(revision, /^[0-9a-f]{40}$/);
    assert.match(runId, /^[0-9]+$/);
    assert.deepEqual(fs.readdirSync(prepared).sort(), [...names, 'SHA256SUMS'].sort(), 'Unexpected prepared artifact files');
    const sums = read(path.join(prepared, 'SHA256SUMS')).trimEnd().split('\n');
    assert.equal(sums.length, names.length);
    for (const name of names) {
        const { digest } = await hashFile(path.join(prepared, name));
        assert(sums.includes(digest.slice(7) + '  ' + name), 'Prepared artifact checksum mismatch: ' + name);
    }
    const receipt = json(path.join(prepared, 'preparation.json'));
    assert.equal(receipt.version, version);
    assert.equal(receipt.revision, revision);
    assert.equal(receipt.run_id, runId);
    assert(isDigest(receipt.delivery_digest) && isDigest(receipt.index_artifact));
    assert.equal((await hashFile(path.join(prepared, 'bundle.json'))).digest, receipt.delivery_digest);
    fs.mkdirSync(out, { mode: 0o700 });
    try {
        const receipts = path.join(out, 'receipts');
        const blobs = path.join(out, 'registry/blobs/sha256');
        fs.mkdirSync(receipts);
        fs.mkdirSync(blobs, { recursive: true });
        readIndexZip(path.join(prepared, 'index-receipts.zip'), receipt.index_artifact, receipts);
        const index = json(path.join(receipts, 'index.json'));
        copy(path.join(receipts, 'index.json'), path.join(out, 'registry/index.json'));
        for (const arch of arches) {
            const native = json(path.join(receipts, 'retention-' + arch + '.json'));
            const carrier = json(path.join(receipts, 'staging-' + arch + '.json'));
            assert.equal(carrier.run_id, runId);
            const directory = path.join(backup, arch);
            assert.deepEqual(await verifyBundle(directory, version, revision, arch, native.bundle_digest), native);
            const match = index.manifests.filter(d => d.platform?.architecture === arch);
            assert.equal(match.length, 1);
            const descriptor = match[0];
            assert.equal(descriptor.digest, native.manifest_digest);
            const manifest = json(path.join(directory, 'evidence/registry-manifest.json'));
            for (const item of [descriptor, manifest.config, ...manifest.layers]) {
                assert(isDigest(item.digest));
                const file = item.digest.slice(7);
                const dest = path.join(blobs, file);
                if (!fs.existsSync(dest)) copy(path.join(directory, 'blobs/sha256', file), dest);
            }
        }
        for (const name of ['source-delivery.tar.gz', 'bundle.json'])
            copy(path.join(prepared, name), path.join(out, name));
        const plan = await verify(out, receipt.delivery_digest);
        for (const key of ['version', 'revision', 'run_id', 'index_digest', 'index_artifact', 'source_digest'])
            assert.equal(plan.identity[key], receipt[key], 'Prepared delivery identity mismatch: ' + key);
        return receipt.delivery_digest;
    } catch (error) {
        fs.rmSync(out, { recursive: true, force: true });
        throw error;
    }
}

function reportRows(report) {
    assert(Array.isArray(report.Results), 'Missing scanner report');
    const findings = report.Results.flatMap(result => result.Vulnerabilities || []);
    return severities.map(severity => {
        const rows = findings.filter(row => (severities.includes(row.Severity) ? row.Severity : 'UNKNOWN') === severity);
        const fixes = rows.filter(row => row.FixedVersion);
        return [severity, rows.length, new Set(rows.map(row => row.VulnerabilityID)).size,
            fixes.length, new Set(fixes.map(row => row.VulnerabilityID)).size];
    });
}

function notes(release, backup, complete) {
    const record = release.record;
    const lines = [
        '# IPFire ThreatMap ' + record.version, '',
        complete ? 'The AMD64 and ARM64 images and corresponding source collection have been verified.' :
            'The corresponding source collection is published first. Container publication and anonymous verification are pending.',
        '', 'Install: `docker pull ' + record.image + '`',
        '', 'Immutable image: `' + record.immutable_image + '`', '',
        'See the README and installation guide for configuration. With the prebuilt Compose overlay, set THREATMAP_IMAGE in .env to the versioned or immutable image above.', '',
        '## Vulnerability scan (advisory only)', '',
        'Findings are informational, not release blockers or an assessment of exploitability. Keep your installation up to date.',
    ];
    for (const arch of arches) {
        const rows = reportRows(json(path.join(backup, arch, 'evidence/vulnerabilities.json')));
        lines.push('', '### Linux/' + arch, '', '| Severity | Findings | Unique IDs | With a fix | Unique IDs with a fix |',
            '| --- | ---: | ---: | ---: | ---: |', ...rows.map(row => '| ' + row.join(' | ') + ' |'));
    }
    lines.push('', 'The exact source collection, image metadata and SHA-256 checksums are attached.',
        '', 'IPFire ThreatMap is an independent open-source project licensed under AGPL-3.0-or-later.', '');
    return lines.join('\n');
}

function checkPublicPackage(value) {
    assert(value?.id === packageID && value.name === 'ipfire-threatmap' && value.owner?.login === 'raffe1234' &&
        value.package_type === 'container' && value.visibility === 'public', 'Existing public package identity or visibility changed');
}
const headers = token => ({ Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28',
    'User-Agent': 'IPFire-ThreatMap-release', Authorization: 'Bearer ' + token });
const options = token => ({ headers: headers(token), redirect: 'error', signal: AbortSignal.timeout(60000) });

async function checkDestination(token, request = fetch, retry = retryRead) {
    assert(token && !/\s/.test(token), 'GitHub Actions token required');
    await retry('Final package metadata', async () => {
        const metadata = await request('https://api.github.com/user/packages/container/ipfire-threatmap', options(token));
        await retryableStatus(metadata, false, true);
        assert.equal(metadata.status, 200, 'Cannot inspect final package');
        checkPublicPackage(await metadata.json());
    });
}
async function requireUnused(release, token, request = fetch, retry = retryRead) {
    assert(token && !/\s/.test(token), 'GitHub Actions token required');
    await checkDestination(token, request, retry);
    // Authenticated list includes drafts. Refuse an existing release rather
    // than deleting, replacing, or silently merging assets on retries.
    for (let page = 1; ; page++) {
        const more = await retry('Existing release metadata', async () => {
            const result = await request('https://api.github.com/repos/' + project + '/releases?per_page=100&page=' + page, options(token));
            await retryableStatus(result, false, true);
            assert.equal(result.status, 200, 'Cannot inspect existing releases');
            const releases = await result.json();
            assert(Array.isArray(releases) && releases.length <= 100);
            assert(!releases.some(row => row.tag_name === release.record.git_tag), 'GitHub Release already exists (possibly a draft)');
            return result.headers.get('link')?.includes('rel="next"');
        });
        if (!more) break;
        assert(page < 10000, 'Too many release pages to verify');
    }
    // Query the actual public registry, not a stale package list. A failed
    // authentication/network request is not evidence of an unused image tag.
    await requireUnusedImage(release, request, retry);
}

async function requireUnusedImage(release, request = fetch, retry = retryRead) {
    await retry('GHCR image tag availability', async () => {
        const auth = await request('https://ghcr.io/token?service=ghcr.io&scope=repository:raffe1234/ipfire-threatmap:pull',
            { redirect: 'error', signal: AbortSignal.timeout(60000) });
        await retryableStatus(auth);
        assert.equal(auth.status, 200, 'Cannot obtain anonymous registry read access');
        const bearer = (await auth.json()).token;
        assert(typeof bearer === 'string' && bearer && !/\s/.test(bearer));
        const response = await request('https://ghcr.io/v2/' + project + '/manifests/' + release.record.version, {
            headers: { Authorization: 'Bearer ' + bearer, Accept: [release.plan.index.mediaType,
                'application/vnd.oci.image.index.v1+json', 'application/vnd.oci.image.manifest.v1+json',
                'application/vnd.docker.distribution.manifest.v2+json'].join(', ') },
            redirect: 'error', signal: AbortSignal.timeout(60000),
        });
        // A 404 is expected here, but it must explicitly say MANIFEST_UNKNOWN.
        await retryableStatus(response);
        if (response.status !== 404) {
            await response.body?.cancel();
            assert.equal(response.status, 404, 'Image version already exists or could not be verified as absent');
        }
        const body = await response.json();
        assert(Array.isArray(body.errors) && body.errors.some(e => e.code === 'MANIFEST_UNKNOWN'),
            'Registry did not confirm an unused image version');
    });
}

function gh(args) {
    execFileSync('gh', [...args, '--repo', project], { stdio: ['ignore', 2, 2] });
}
function publishSource(release, out, pending) {
    const tag = release.record.git_tag;
    gh(['release', 'create', tag, '--verify-tag', '--draft', '--title', 'IPFire ThreatMap ' + release.record.version,
        '--notes', pending, ...release.assets.map(asset => path.join(out, asset.name))]);
    gh(['release', 'edit', tag, '--draft=false', '--latest=false']);
}

async function verifyPublicImage(release, back) {
    await withAuth('', (skopeo, auth) => copyBack(release, back, skopeo, auth, true));
}

async function copyPublicImage(release, from, token) {
    // All remote writes are constrained to the existing public repository and
    // the verified version. No mutable aliases. The workflow serializes tags.
    await checkDestination(token);
    await withAuth(token, (skopeo, auth) => skopeo(['copy', '--all', '--preserve-digests', '--authfile', auth,
        '--src-tls-verify=false', '--src-no-creds', '--dest-tls-verify=true',
        localRef(from, '@' + release.record.index_digest), 'docker://' + release.record.image]));
}

async function rehearseTransfer(release, from, back) {
    await withAuth('', (skopeo, auth) => skopeo(['copy', '--all', '--preserve-digests', '--authfile', auth,
        '--src-no-creds', '--dest-no-creds', '--src-tls-verify=false', '--dest-tls-verify=false',
        localRef(from, '@' + release.record.index_digest), localRef(back, ':' + release.record.version)]));
    await checkLoopback(release.plan, back);
}

const operations = { requireUnused, checkTag, publishSource,
    checkSource: (release, token) => {
        assert(token && !/\s/.test(token), 'GitHub Actions token required for release metadata');
        return checkSource(release, fetch, retryRead, token);
    }, requireUnusedImage,
    copyPublicImage, verifyPublicImage, rehearseTransfer, finish: (release, complete) =>
        gh(['release', 'edit', release.record.git_tag, '--notes', complete, '--latest']) };

async function transfer(release, out, from, back, pending, complete, publish, token, ops = operations) {
    // Report the exact phase even when the underlying error contains only
    // a generic TypeError. Do not retry publication or remote writes.
    const step = async (label, operation) => {
        console.error('Release phase: ' + label);
        try { return await operation(); }
        catch (error) {
            console.error('Release phase failed: ' + label + ' (' + readFailureKind(error) + ')');
            throw error;
        }
    };
    await step('check unused release and image version', () => ops.requireUnused(release, token));
    if (!publish) {
        await step('local registry rehearsal', () => ops.rehearseTransfer(release, from, back));
        return 'rehearsal-verified-no-publication';
    }
    await step('verify source tag', () => ops.checkTag(release));
    await step('publish source release', () => ops.publishSource(release, out, pending));
    await step('verify public source assets', () => ops.checkSource(release, token));
    // Recheck the version immediately before registry write; no replacement.
    await step('recheck unused image version', () => ops.requireUnusedImage(release));
    await step('publish exact image', () => ops.copyPublicImage(release, from, token));
    await step('verify public image readback', () => ops.verifyPublicImage(release, back));
    await step('finalize release notes', () => ops.finish(release, complete));
    return 'public-source-and-image-verified';
}

async function execute(mode, delivery, seal, backup, out, version, revision, runId, from, back) {
    assert(['rehearse', 'publish'].includes(mode));
    stableVersion(version);
    const publish = mode === 'publish';
    // The operator cannot accidentally use the public path in a manual run.
    execFileSync('bash', [path.join(__dirname, 'release-context.sh'), version]);
    assert.equal(process.env.GITHUB_WORKFLOW_REF,
        project + '/.github/workflows/release.yml@' + process.env.GITHUB_REF);
    assert.equal(process.env.GITHUB_EVENT_NAME, publish ? 'push' : 'workflow_dispatch');
    assert.equal(process.env.GITHUB_REF, publish ? 'refs/tags/v' + version : 'refs/heads/main');
    assert.equal(revision, process.env.GITHUB_SHA);
    assert.equal(runId, process.env.GITHUB_RUN_ID);
    const release = await releasePlan(delivery, seal, version);
    assert.equal(release.record.revision, revision);
    assert.equal(release.record.native_run_id, runId);
    assert.notEqual(new URL(from).origin, new URL(back).origin);
    localRef(from, ':' + version);
    localRef(back, ':' + version);
    await exportRelease(delivery, seal, out, version);
    const pending = notes(release, backup, false);
    const complete = notes(release, backup, true);
    await requireEmptyLoopback(release.plan, from);
    await requireEmptyLoopback(release.plan, back);
    await rehearse(delivery, seal, from);
    const result = await transfer(release, out, from, back, pending, complete, publish, process.env.GH_TOKEN);
    return { ...release.record, result };
}

if (require.main === module) {
    process.umask(0o077);
    (async () => {
        const [mode, ...args] = process.argv.slice(2);
        let result;
        if (mode === 'restore' && args.length === 6) result = await restore(...args);
        else if (['rehearse', 'publish'].includes(mode) && args.length === 9) result = await execute(mode, ...args);
        else throw Error('Usage: automated-publish.cjs restore PREPARED BACKUP OUT VERSION REVISION RUN_ID | rehearse|publish DELIVERY SEAL BACKUP OUT VERSION REVISION RUN_ID FROM_LOOPBACK BACK_LOOPBACK');
        console.log(typeof result === 'string' ? result : JSON.stringify(result, null, 2));
    })().catch(error => {
        // Do not reflect signed download URLs or credentials in logs.
        console.error('Automated release stopped: ' + (error.code === 'ERR_ASSERTION' ? error.message : error.name));
        process.exitCode = 1;
    });
}
module.exports = { restore, reportRows, notes, stableVersion, checkPublicPackage, requireUnusedImage, requireUnused, transfer };
