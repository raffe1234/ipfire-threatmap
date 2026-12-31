// SPDX-FileCopyrightText: 2026 raffe1234
// SPDX-License-Identifier: AGPL-3.0-or-later
'use strict';

// First stable release only. This maintainer tool never creates a Git tag,
// release or public package, changes visibility, deletes anything remotely,
// or publishes to an already public registry package.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');
const { verify, checkLoopback, requireEmptyLoopback } = require('./release-delivery.cjs');

const version = '1.0.0';
const tag = 'v' + version;
const project = 'raffe1234/ipfire-threatmap';
const repository = 'ghcr.io/' + project;
const packagePath = 'https://api.github.com/user/packages/container/ipfire-threatmap';
const sha = bytes => 'sha256:' + crypto.createHash('sha256').update(bytes).digest('hex');
const isDigest = value => typeof value === 'string' && /^sha256:[0-9a-f]{64}$/.test(value);
const jsonBytes = value => Buffer.from(JSON.stringify(value, null, 2) + '\n');

async function releasePlan(directory, seal, expectedVersion = version) {
    const plan = await verify(directory, seal);
    const id = plan.identity;
    assert(/^(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)$/.test(expectedVersion) && !/\s/.test(expectedVersion) && expectedVersion.length <= 100);
    assert.equal(id.version, expectedVersion, 'Only the exact first stable version or explicitly selected stable version may be promoted');
    const version = expectedVersion;
    const tag = 'v' + version;
    const releaseBase = 'https://github.com/' + project + '/releases/download/' + tag + '/';
    const sourceName = 'ipfire-threatmap-' + version + '-source.tar.gz';
    assert.match(id.revision, /^[0-9a-f]{40}$/);
    assert.match(id.run_id, /^[0-9]+$/);
    assert(isDigest(id.source_digest));
    const native = plan.manifests.map(({ descriptor, blobs }) => {
        const arch = descriptor.platform.architecture;
        const receipt = JSON.parse(fs.readFileSync(path.join(directory, 'receipts/retention-' + arch + '.json')));
        for (const [k,v] of Object.entries({ version, revision: id.revision, architecture: arch,
            manifest_digest: descriptor.digest, config_digest: blobs[0].digest, layer_digest: blobs[1].digest }))
            assert.equal(receipt[k], v, 'Native receipt mismatch: ' + k);
        assert(isDigest(receipt.bundle_digest));
        for (const key of ['scanned_archive_sha256', 'vulnerability_report_sha256'])
            assert.match(receipt[key], /^[0-9a-f]{64}$/);
        return { architecture: arch, manifest_digest: descriptor.digest, config_digest: blobs[0].digest,
            layer_digest: blobs[1].digest, bundle_digest: receipt.bundle_digest,
            scan_archive_sha256: receipt.scanned_archive_sha256, scan_report_sha256: receipt.vulnerability_report_sha256 };
    });
    const files = JSON.parse(fs.readFileSync(path.join(directory, 'bundle.json'))).files;
    const source = files.find(f => f.path === 'source-delivery.tar.gz');
    const record = {
        version, git_tag: tag, revision: id.revision, native_run_id: id.run_id,
        image: repository + ':' + version, immutable_image: repository + '@' + id.index_digest,
        index_digest: id.index_digest, project_source_digest: id.source_digest,
        source_delivery: { name: sourceName, url: releaseBase + sourceName, digest: source.digest, size: source.size },
        delivery_digest: seal, native,
    };
    const release = jsonBytes(record);
    const sums = Buffer.from([source.digest.slice(7) + '  ' + sourceName,
        id.index_digest.slice(7) + '  index.json', sha(release).slice(7) + '  release.json', ''].join('\n'));
    const assets = [
        { name: sourceName, digest: source.digest, size: source.size },
        { name: 'index.json', digest: id.index_digest, size: plan.indexBytes.length, bytes: plan.indexBytes },
        { name: 'release.json', digest: sha(release), size: release.length, bytes: release },
        { name: 'SHA256SUMS', digest: sha(sums), size: sums.length, bytes: sums },
    ];
    return { plan, record, assets };
}

async function exportRelease(directory, seal, out, expectedVersion = version) {
    const release = await releasePlan(directory, seal, expectedVersion);
    fs.mkdirSync(out, { mode: 0o700 });
    for (const asset of release.assets) {
        const file = path.join(out, asset.name);
        if (asset.bytes) fs.writeFileSync(file, asset.bytes, { flag: 'wx' });
        else {
            fs.copyFileSync(path.join(directory, 'source-delivery.tar.gz'), file, fs.constants.COPYFILE_EXCL);
            await checkStream(fs.createReadStream(file), asset);
        }
    }
    return release.record;
}

function checkMetadata(metadata, expectedId) {
    assert.match(expectedId, /^[1-9][0-9]*$/);
    assert(metadata && metadata.name === 'ipfire-threatmap' && metadata.owner?.login === 'raffe1234' &&
        metadata.package_type === 'container' && metadata.visibility === 'private' &&
        Number.isSafeInteger(metadata.id) && String(metadata.id) === expectedId,
    'Final package is missing, changed or not private');
}

// GitHub may expose child manifests as untagged versions. Require the exact
// tagged index, reject all other IDs/tags except its known children, and
// separately verify the actual registry bytes including both children.
function checkVersions(versions, release, mode, bootstrap) {
    assert(Array.isArray(versions) && versions.length < 100);
    assert(['bootstrap', 'transferred', 'ready'].includes(mode));
    if (mode !== 'ready') assert(isDigest(bootstrap));
    const expected = new Map(release.record.native.map(n => [n.manifest_digest, []]));
    expected.set(release.record.index_digest, [version]);
    if (mode !== 'ready') {
        assert(!expected.has(bootstrap), 'Invalid bootstrap digest');
        expected.set(bootstrap, ['bootstrap']);
    }
    if (mode === 'bootstrap') {
        expected.clear();
        expected.set(bootstrap, ['bootstrap']);
    }
    const seen = new Set();
    for (const row of versions) {
        assert(!seen.has(row.name) && expected.has(row.name) && row.metadata?.package_type === 'container',
            'Unexpected final package version');
        assert.deepEqual(row.metadata.container?.tags, expected.get(row.name), 'Unexpected final package tags');
        seen.add(row.name);
    }
    if (mode !== 'ready') assert(seen.has(bootstrap), 'Expected only the approved bootstrap before release');
    if (mode !== 'bootstrap') assert(seen.has(release.record.index_digest), 'Stable index missing');
}

function apiHeaders(token = '') {
    return { Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28',
        'User-Agent': 'IPFire-ThreatMap-release-review', ...(token ? { Authorization: 'Bearer ' + token } : {}) };
}
// Read-only operations can fail when GitHub's API or release CDN briefly
// disconnects. Retry complete reads (including streams), never a remote write
// or a failed integrity assertion. Log only known labels/status/error codes,
// never the signed asset URL, response body, token or fetch error message.
class TemporaryReadError extends Error {
    constructor(status, rateLimit = false, minimumDelay = 0) {
        super('Temporary HTTP ' + status + (rateLimit ? ' (rate limit)' : ''));
        this.name = 'TemporaryReadError';
        this.status = status;
        this.rateLimit = rateLimit;
        this.minimumDelay = minimumDelay;
    }
}
// Only examine a bounded error prefix, and never print it. A generic 403
// (permissions, policy, etc.) is not evidence of a rate limit.
async function githubRateMessage(response) {
    if (!response.body) return false;
    const reader = response.body.getReader(), chunks = [];
    let size = 0;
    try {
        while (size < 8192) {
            const { done, value } = await reader.read();
            if (done) break;
            const chunk = value.subarray(0, 8192 - size);
            chunks.push(Buffer.from(chunk));
            size += chunk.length;
        }
        const body = Buffer.concat(chunks).toString('utf8');
        try {
            const message = JSON.parse(body)?.message;
            return typeof message === 'string' && /(?:rate limit (?:exceeded|reached)|secondary rate limit|abuse detection)/i.test(message);
        } catch { return false; }
    } catch { return false; }
    finally { try { await reader.cancel(); } catch {} reader.releaseLock(); }
}
function retryAfterMs(value, now) {
    if (!value) return null;
    if (/^\d+$/.test(value)) return Number(value) * 1000;
    const date = Date.parse(value);
    return Number.isFinite(date) ? Math.max(0, date - now) : null;
}
async function retryableStatus(response, retryMissing = false, githubMetadata = false, now = Date.now()) {
    if (githubMetadata && [403, 429].includes(response.status)) {
        const exhausted = response.headers.get('x-ratelimit-remaining') === '0';
        const after = retryAfterMs(response.headers.get('retry-after'), now);
        const reset = response.headers.get('x-ratelimit-reset');
        const limited = exhausted || after !== null || response.status === 429 || await githubRateMessage(response);
        if (limited) {
            // Do not retry a known exhausted primary quota before its reset.
            // If the server supplies no valid reset, fail closed instead.
            const resetDelay = exhausted
                ? (reset && /^\d+$/.test(reset) ? Math.max(0, Number(reset) * 1000 - now) + 1000 : Infinity)
                : 0;
            const minimum = Math.max(resetDelay, after ?? 0);
            try { await response.body?.cancel(); } catch {}
            throw new TemporaryReadError(response.status, true, minimum);
        }
    }
    if ([408, 429, 500, 502, 503, 504].includes(response.status) || (retryMissing && response.status === 404)) {
        try { await response.body?.cancel(); } catch {}
        throw new TemporaryReadError(response.status);
    }
}
function readFailureKind(error) {
    if (error instanceof TemporaryReadError) return 'HTTP ' + error.status + (error.rateLimit ? ' (rate limit)' : '');
    const name = ['TypeError', 'TimeoutError', 'AbortError'].includes(error?.name) ? error.name : 'Error';
    const code = error?.cause?.code || error?.code;
    return name + (typeof code === 'string' && /^(?:UND_ERR_[A-Z_]+|ECONNRESET|ECONNREFUSED|ETIMEDOUT|EAI_AGAIN|ENOTFOUND|EPIPE)$/.test(code) ? ' (' + code + ')' : '');
}
// Newly published source metadata can remain temporarily invisible to
// anonymous readers. Allow up to 170 seconds of backoff on HTTP 404 only.
// Ordinary read failures keep the short four-attempt budget. Confirmed
// GitHub rate limits have a separate, bounded backoff that honors the server.
const visibilityDelays = [5000, 10000, 20000, 30000, 45000, 60000];
const rateDelays = [60000, 120000, 240000], rateBudget = 420000;
async function retryRead(label, read, wait = ms => new Promise(resolve => setTimeout(resolve, ms)), retryVisibility = false) {
    let rateRetries = 0, rateWaited = 0;
    for (let attempt = 1; ; attempt++) {
        try { return await read(); }
        catch (error) {
            if (!(error instanceof TemporaryReadError) && !['TypeError', 'TimeoutError', 'AbortError'].includes(error?.name)) throw error;
            if (error instanceof TemporaryReadError && error.rateLimit) {
                const delay = Math.max(rateDelays[rateRetries] ?? Infinity, error.minimumDelay);
                if (rateRetries >= rateDelays.length || delay > rateBudget - rateWaited) {
                    console.error(label + ': rate-limit retry budget exhausted (HTTP ' + error.status + '); stopping without another request');
                    throw error;
                }
                rateRetries++;
                rateWaited += delay;
                console.error(label + ': HTTP ' + error.status + ' rate limit; waiting ' + Math.ceil(delay / 1000) + ' seconds (retry ' + rateRetries + '/' + rateDelays.length + ')');
                await wait(delay);
                continue;
            }
            const delayedVisibility = retryVisibility && error instanceof TemporaryReadError && error.status === 404;
            const delays = delayedVisibility ? visibilityDelays : [2000, 4000, 8000];
            if (attempt > delays.length) {
                console.error(label + ': failed after ' + attempt + ' attempts (' + readFailureKind(error) + ')');
                throw error;
            }
            console.error(label + ': attempt ' + attempt + ' failed (' + readFailureKind(error) + '); retrying read');
            await wait(delays[attempt - 1]);
        }
    }
}
async function api(url, token, request = fetch, retry = retryRead, retryMissing = false) {
    // All callers supply fixed GitHub API paths. Log no URL or credentials.
    return retry(retryMissing ? 'Release metadata read' : 'GitHub metadata read', async () => {
        const headers = apiHeaders(token);
        if (retryMissing) headers['Cache-Control'] = 'no-cache';
        const r = await request(url, { headers, redirect: 'error', signal: AbortSignal.timeout(60000) });
        await retryableStatus(r, retryMissing, true);
        assert.equal(r.status, 200, 'GitHub metadata request failed: ' + r.status);
        assert(!r.headers.get('link')?.includes('rel="next"'), 'Unexpected additional metadata pages');
        return r.json();
    }, undefined, retryMissing);
}

async function checkPackage(release, id, mode, bootstrap, token, request = fetch) {
    assert(token && !/\s/.test(token), 'Supply GHCR_TOKEN privately');
    checkMetadata(await api(packagePath, token, request), id);
    checkVersions(await api(packagePath + '/versions?per_page=100&state=active', token, request), release, mode, bootstrap);
    checkMetadata(await api(packagePath, token, request), id);
}

async function checkStream(stream, asset) {
    const hash = crypto.createHash('sha256');
    let size = 0;
    for await (const chunk of stream) {
        size += chunk.length;
        assert(size <= asset.size, 'Download exceeds expected size: ' + asset.name);
        hash.update(chunk);
    }
    assert.equal(size, asset.size, 'Incorrect size: ' + asset.name);
    assert.equal('sha256:' + hash.digest('hex'), asset.digest, 'Incorrect digest: ' + asset.name);
}
// Verify actual public Git access without the runner's checkout credentials,
// credential helpers, token environment, global config or .netrc. A fresh
// private HOME/cwd avoids inheriting authentication from actions/checkout.
function readPublicTagRefs(tag, run = execFileSync) {
    assert.match(tag, /^v[0-9]+\.[0-9]+\.[0-9]+$/);
    const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'threatmap-public-git-'));
    const ref = 'refs/tags/' + tag;
    try {
        return run('git', ['-c', 'credential.helper=', '-c', 'http.extraHeader=',
            '-c', 'http.followRedirects=false', 'ls-remote', '--exit-code',
            'https://github.com/' + project + '.git', ref, ref + '^{}'], {
            cwd: temp, encoding: 'utf8', timeout: 60000, maxBuffer: 65536,
            stdio: ['ignore', 'pipe', 'pipe'],
            env: { PATH: process.env.PATH || '/usr/bin:/bin', HOME: temp, XDG_CONFIG_HOME: temp,
                LANG: 'C', LC_ALL: 'C', GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: '/dev/null',
                GIT_CONFIG_SYSTEM: '/dev/null', GIT_CONFIG_COUNT: '0',
                GIT_TERMINAL_PROMPT: '0', GIT_ASKPASS: '/bin/false', SSH_ASKPASS: '/bin/false' },
        });
    } catch (error) {
        // Do not surface arbitrary Git stderr or inherited process details.
        if (error?.code === 'ETIMEDOUT' || /(?:Could not resolve host|Failed to connect|Connection (?:reset|timed out)|Operation timed out|returned error: (?:408|500|502|503|504))/i.test(String(error?.stderr || '')))
            throw new TypeError('Anonymous Git transport interrupted');
        if (error?.status === 2) throw new Error('Public source tag not found');
        throw new Error('Anonymous Git tag lookup failed');
    } finally { fs.rmSync(temp, { recursive: true, force: true }); }
}
async function checkTag(release, readRefs = readPublicTagRefs, retry = retryRead) {
    const tag = release.record.git_tag, ref = 'refs/tags/' + tag;
    assert.match(tag, /^v[0-9]+\.[0-9]+\.[0-9]+$/);
    assert.match(release.record.revision, /^[0-9a-f]{40}$/);
    const rows = new Map();
    const output = await retry('Anonymous Git tag read', () => readRefs(tag));
    for (const line of String(output).trimEnd().split('\n')) {
        const match = /^([0-9a-f]{40})\t(.+)$/.exec(line);
        assert(match && [ref, ref + '^{}'].includes(match[2]) && !rows.has(match[2]),
            'Unexpected public Git tag response');
        rows.set(match[2], match[1]);
    }
    assert(rows.has(ref), 'Public source tag not found');
    // Lightweight tags report the commit directly; annotated tags include
    // a peeled object. The expected digest is the already verified commit.
    assert.equal(rows.get(ref + '^{}') ?? rows.get(ref), release.record.revision, 'Public source tag has wrong revision');
}
async function checkSource(release, request = fetch, retry = retryRead, token = '', readRefs = readPublicTagRefs) {
    assert(typeof token === 'string' && !/\s/.test(token), 'Invalid release metadata token');
    await checkTag(release, readRefs, retry);
    const tag = release.record.git_tag;
    const base = 'https://api.github.com/repos/' + project;
    const releaseBase = 'https://github.com/' + project + '/releases/download/' + tag + '/';
    // The Actions token is confined to this fixed API endpoint, never used
    // for the Git proof or the subsequent downloads (including redirects).
    const metadata = await api(base + '/releases/tags/' + tag, token, request, retry, true);
    assert(metadata.tag_name === tag && metadata.draft === false && metadata.prerelease === false,
        'Matching public release source offer missing');
    for (const asset of release.assets) {
        const matching = metadata.assets.filter(a => a.name === asset.name);
        assert.equal(matching.length, 1, 'Public release asset missing or ambiguous: ' + asset.name);
        const url = releaseBase + asset.name;
        assert.equal(matching[0].browser_download_url, url);
        assert.equal(matching[0].size, asset.size);
        // A retry starts at the public URL, obtains a fresh signed redirect,
        // and hashes the entire asset again. Never retry a size/digest mismatch,
        // an unsafe redirect, or an authentication/permission failure.
        console.error('Verifying anonymous source asset: ' + asset.name);
        await retry('Source asset ' + asset.name, async () => {
            let target = new URL(url);
            // No credentials even on redirects. Follow only HTTPS GitHub asset hosts.
            for (let i = 0; ; i++) {
                assert(i < 6 && target.protocol === 'https:' && !target.username && !target.password && !target.port &&
                    (target.hostname === 'github.com' || target.hostname.endsWith('.githubusercontent.com')),
                    'Unexpected source-download redirect');
                const r = await request(target, { redirect: 'manual', signal: AbortSignal.timeout(600000) });
                if ([301, 302, 303, 307, 308].includes(r.status)) {
                    const location = r.headers.get('location');
                    await r.body?.cancel();
                    assert(location);
                    target = new URL(location, target);
                    continue;
                }
                await retryableStatus(r, true);
                assert.equal(r.status, 200, 'Anonymous source download failed: ' + asset.name);
                await checkStream(r.body, asset);
                break;
            }
        });
        console.error('Verified anonymous source asset: ' + asset.name);
    }
}

function localRef(endpoint, suffix) {
    assert(/^http:\/\/127\.0\.0\.1:[1-9][0-9]{0,4}$/.test(endpoint), 'Dedicated loopback registry required');
    const url = new URL(endpoint);
    assert(url.port, 'Explicit non-default loopback port required');
    return 'docker://' + url.host + '/threatmap-delivery-rehearsal' + suffix;
}
function withAuth(token, callback, run = execFileSync) {
    const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'threatmap-publish-'));
    const auth = path.join(temp, 'auth.json');
    fs.writeFileSync(auth, '{}\n', { mode: 0o600 });
    const env = { ...process.env };
    delete env.GHCR_TOKEN;
    delete env.GH_TOKEN;
    delete env.GITHUB_TOKEN;
    // Explicit auth file; no token in process arguments or printed commands.
    const skopeo = (args, input) => run('skopeo', args, {
        env, input, stdio: [input ? 'pipe' : 'ignore', 2, 2],
    });
    return (async () => {
        try {
            if (token) skopeo(['login', '--authfile', auth, '--username', 'raffe1234', '--password-stdin', 'ghcr.io'], token + '\n');
            return await callback(skopeo, auth);
        } finally { fs.rmSync(temp, { recursive: true, force: true }); }
    })();
}

async function copyBack(release, endpoint, skopeo, auth, anonymous = false) {
    const local = localRef(endpoint, ':' + release.record.version);
    await requireEmptyLoopback(release.plan, endpoint);
    skopeo(['copy', '--all', '--preserve-digests', '--authfile', auth, '--src-tls-verify=true',
        '--dest-tls-verify=false', '--dest-no-creds', ...(anonymous ? ['--src-no-creds'] : []),
        'docker://' + release.record.image, local]);
    await checkLoopback(release.plan, endpoint);
}

async function rehearseCopy(directory, seal, from, back) {
    const plan = await verify(directory, seal);
    assert.match(plan.identity.version, /^1\.0\.0(?:-rc\.[1-9][0-9]*)?$/);
    const origin = localRef(from, '@' + plan.identity.index_digest);
    const target = localRef(back, ':' + plan.identity.version);
    assert.notEqual(new URL(from).origin, new URL(back).origin, 'Read-back registry must be separate');
    await checkLoopback(plan, from);
    await requireEmptyLoopback(plan, back);
    await withAuth('', async (skopeo, auth) => {
        skopeo(['copy', '--all', '--preserve-digests', '--authfile', auth, '--src-no-creds', '--dest-no-creds',
            '--src-tls-verify=false', '--dest-tls-verify=false', origin, target]);
        await checkLoopback(plan, back);
    });
    return { ...plan.identity, result: 'loopback-skopeo-exact-readback-verified' };
}
async function stage(directory, seal, id, bootstrap, from, back, confirmation, token, ops = { checkLoopback, requireEmptyLoopback, checkPackage, withAuth, copyBack }) {
    assert.equal(confirmation, 'STAGE FINAL PRIVATELY');
    const release = await releasePlan(directory, seal);
    const origin = localRef(from, '@' + release.record.index_digest);
    localRef(back, ':' + version);
    assert.notEqual(new URL(from).origin, new URL(back).origin, 'Read-back registry must be separate');
    await ops.checkLoopback(release.plan, from);
    await ops.requireEmptyLoopback(release.plan, back);
    await ops.checkPackage(release, id, 'bootstrap', bootstrap, token);
    await ops.withAuth(token, async (skopeo, auth) => {
        await ops.checkPackage(release, id, 'bootstrap', bootstrap, token);
        skopeo(['copy', '--all', '--preserve-digests', '--authfile', auth,
            '--src-tls-verify=false', '--src-no-creds', '--dest-tls-verify=true', origin, 'docker://' + release.record.image]);
        await ops.checkPackage(release, id, 'transferred', bootstrap, token);
        await ops.copyBack(release, back, skopeo, auth);
        await ops.checkPackage(release, id, 'transferred', bootstrap, token);
    });
    return { ...release.record, result: 'private-final-package-exact-readback-verified' };
}
async function ready(directory, seal, id, back, token) {
    const release = await releasePlan(directory, seal);
    await checkPackage(release, id, 'ready', '', token);
    await checkSource(release);
    await withAuth(token, (skopeo, auth) => copyBack(release, back, skopeo, auth));
    await checkPackage(release, id, 'ready', '', token);
    return { ...release.record, result: 'verified-private-package-and-public-source-no-visibility-change' };
}
async function publicCheck(directory, seal, back) {
    const release = await releasePlan(directory, seal);
    await checkSource(release);
    await withAuth('', (skopeo, auth) => copyBack(release, back, skopeo, auth, true));
    return { ...release.record, result: 'anonymous-source-and-native-image-readback-verified' };
}
if (require.main === module) {
    process.umask(0o077);
    (async () => {
        const [mode, ...args] = process.argv.slice(2);
        let result;
        if (mode === 'export' && args.length === 3) result = await exportRelease(...args);
        else if (mode === 'plan' && args.length === 2) result = (await releasePlan(...args)).record;
        else if (mode === 'rehearse-copy' && args.length === 4) result = await rehearseCopy(...args);
        else if (mode === 'stage' && args.length === 7) result = await stage(...args, process.env.GHCR_TOKEN);
        else if (mode === 'ready' && args.length === 4) result = await ready(...args, process.env.GHCR_TOKEN);
        else if (mode === 'public-check' && args.length === 3) result = await publicCheck(...args);
        else throw Error('Usage: release-publish.cjs plan DIR SEAL | export DIR SEAL OUT | rehearse-copy DIR SEAL FROM_LOOPBACK BACK_LOOPBACK | stage DIR SEAL PACKAGE_ID BOOTSTRAP_DIGEST FROM_LOOPBACK BACK_LOOPBACK "STAGE FINAL PRIVATELY" | ready DIR SEAL PACKAGE_ID BACK_LOOPBACK | public-check DIR SEAL BACK_LOOPBACK');
        console.log(JSON.stringify(result, null, 2));
    })().catch(error => {
        // Never reflect tokens, request URLs with signed query strings or
        // remote response bodies in an operator-facing error.
        console.error('Release operation stopped: ' + (error.code === 'ERR_ASSERTION' ? error.message : error.name));
        process.exitCode = 1;
    });
}
module.exports = { releasePlan, exportRelease, checkMetadata, checkVersions, checkPackage, checkTag, readPublicTagRefs, checkSource, retryRead, retryableStatus, readFailureKind, localRef, withAuth, copyBack, stage };
