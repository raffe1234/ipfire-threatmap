// SPDX-FileCopyrightText: 2026 raffe1234
// SPDX-License-Identifier: AGPL-3.0-or-later
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { stableVersion, reportRows, checkPublicPackage, requireUnusedImage, requireUnused, transfer, restore } =
    require('../tools/automated-publish.cjs');

const { retryRead, retryableStatus, readFailureKind } = require('../tools/release-publish.cjs');
const immediateRetry = (label, read) => retryRead(label, read, async () => {});

const release = { record: { version: '1.0.1', git_tag: 'v1.0.1' },
    plan: { index: { mediaType: 'application/vnd.docker.distribution.manifest.list.v2+json' } } };
const metadata = { id: 18180889, name: 'ipfire-threatmap', owner: { login: 'raffe1234' },
    package_type: 'container', visibility: 'public' };
const missing = () => Response.json({ errors: [{ code: 'MANIFEST_UNKNOWN' }] }, { status: 404 });

test('stable tag version is explicit, never old version, RC, development or malformed tag', () => {
    for (const version of ['1.0.1', '1.1.0', '2.0.0']) stableVersion(version);
    for (const version of ['1.0.0', '0.9.9', 'v1.0.1', '1.0.1-rc.1', '1.0.1-dev', '1.00.1',
        '1.0.1\n', 'latest', '1.0.1/other']) assert.throws(() => stableVersion(version));
});

test('release context allows only owner manual rehearsal or matching stable tag', () => {
    const script = path.resolve(__dirname, '../tools/release-context.sh');
    const base = { ...process.env, GITHUB_REPOSITORY: 'raffe1234/ipfire-threatmap',
        GITHUB_ACTOR: 'raffe1234', GITHUB_TRIGGERING_ACTOR: 'raffe1234', STAGING_CONFIRMATION: 'STAGE PRIVATELY',
        GITHUB_EVENT_NAME: 'push', GITHUB_REF: 'refs/tags/v1.0.1',
        GITHUB_WORKFLOW_REF: 'raffe1234/ipfire-threatmap/.github/workflows/release.yml@refs/tags/v1.0.1' };
    const run = (version, env = {}) => spawnSync('bash', [script, version], { env: { ...base, ...env } }).status;
    assert.equal(run('1.0.1'), 0);
    assert.notEqual(run('1.0.2'), 0);
    for (const extra of [{ GITHUB_ACTOR: 'other' }, { GITHUB_TRIGGERING_ACTOR: 'other' },
        { GITHUB_WORKFLOW_REF: 'raffe1234/ipfire-threatmap/.github/workflows/ci.yml@refs/tags/v1.0.1' },
        { GITHUB_REPOSITORY: 'other/ipfire-threatmap' }, { STAGING_CONFIRMATION: '' },
        { GITHUB_EVENT_NAME: 'workflow_dispatch' }, { GITHUB_REF: 'refs/heads/main' }]) {
        assert.notEqual(run('1.0.1', extra), 0);
    }
    const manual = { GITHUB_EVENT_NAME: 'workflow_dispatch', GITHUB_REF: 'refs/heads/main',
        GITHUB_WORKFLOW_REF: 'raffe1234/ipfire-threatmap/.github/workflows/release.yml@refs/heads/main' };
    assert.equal(run('1.0.1', manual), 0);
    assert.notEqual(run('1.0.0', manual), 0);
    assert.notEqual(run('1.0.1-rc.1', manual), 0);
    assert.equal(run('1.0.1-rc.1', { ...manual,
        GITHUB_WORKFLOW_REF: 'raffe1234/ipfire-threatmap/.github/workflows/release-staging.yml@refs/heads/main' }), 0);
});

test('all scanner severities and available fixes are reported without blocking', () => {
    const rows = reportRows({ Results: [{ Vulnerabilities: [
        { Severity: 'CRITICAL', VulnerabilityID: 'one', FixedVersion: '2' },
        { Severity: 'CRITICAL', VulnerabilityID: 'one' },
        { Severity: 'HIGH', VulnerabilityID: 'two' },
        { Severity: 'LOW', VulnerabilityID: 'three', FixedVersion: '2' },
        { Severity: 'other', VulnerabilityID: 'four' },
    ] }, {}] });
    assert.deepEqual(rows, [['CRITICAL', 2, 1, 1, 1], ['HIGH', 1, 1, 0, 0], ['MEDIUM', 0, 0, 0, 0],
        ['LOW', 1, 1, 1, 1], ['UNKNOWN', 1, 1, 0, 0]]);
});

test('only the existing public package can be selected', () => {
    checkPublicPackage(metadata);
    for (const changed of [{ id: 1 }, { name: 'ipfire-threatmap-staging' }, { visibility: 'private' },
        { owner: { login: 'other' } }, { package_type: 'npm' }]) {
        assert.throws(() => checkPublicPackage({ ...metadata, ...changed }));
    }
});

test('registry tag absence requires an explicit manifest unknown result', async () => {
    const check = response => requireUnusedImage(release, async (url, opts) => {
        if (url.startsWith('https://ghcr.io/token?')) {
            assert(!opts.headers?.Authorization);
            return Response.json({ token: 'anonymous-read' });
        }
        assert.equal(url, 'https://ghcr.io/v2/raffe1234/ipfire-threatmap/manifests/1.0.1');
        assert.equal(opts.headers.Authorization, 'Bearer anonymous-read');
        return response;
    }, immediateRetry);
    await check(missing());
    for (const status of [200, 401, 403, 429, 500]) await assert.rejects(check(new Response(null, { status })));
    await assert.rejects(check(Response.json({ errors: [{ code: 'NAME_UNKNOWN' }] }, { status: 404 })));
});

test('guard rejects draft or published release even on a later page, and rejects API failure', async () => {
    const request = (existing = false, fail = false) => async (url, opts) => {
        if (url.includes('/user/packages/')) {
            assert.equal(opts.headers.Authorization, 'Bearer dummy');
            return Response.json(metadata);
        }
        if (url.includes('/releases?')) {
            if (fail) return new Response(null, { status: 403 });
            if (url.endsWith('page=1')) return Response.json([{ tag_name: 'v1.0.0' }], {
                headers: { Link: '<https://api.github.com/next>; rel="next"' },
            });
            return Response.json(existing ? [{ tag_name: 'v1.0.1', draft: true }] : []);
        }
        if (url.includes('/token?')) return Response.json({ token: 'anon' });
        return missing();
    };
    await requireUnused(release, 'dummy', request());
    await assert.rejects(requireUnused(release, 'dummy', request(true)), /already exists/);
    await assert.rejects(requireUnused(release, 'dummy', request(false, true)), /Cannot inspect/);
});

test('real path publishes source before image; rehearsal never invokes a remote write', async () => {
    const called = [];
    const sequence = ['requireUnused', 'checkTag', 'publishSource', 'checkSource', 'requireUnusedImage',
        'copyPublicImage', 'verifyPublicImage', 'finish', 'rehearseTransfer'];
    const ops = Object.fromEntries(sequence.map(key => [key, async (...args) => { if (key === 'checkSource') assert.equal(args[1], 'dummy'); called.push(key); }]));
    const go = publish => transfer(release, 'out', 'from', 'back', 'pending', 'complete', publish, 'dummy', ops);
    assert.equal(await go(false), 'rehearsal-verified-no-publication');
    assert.deepEqual(called, ['requireUnused', 'rehearseTransfer']);
    called.length = 0;
    assert.equal(await go(true), 'public-source-and-image-verified');
    assert.deepEqual(called, sequence.slice(0, -1));
    for (const failed of ['requireUnused', 'checkTag', 'publishSource', 'checkSource', 'requireUnusedImage', 'copyPublicImage', 'verifyPublicImage']) {
        called.length = 0;
        const original = ops[failed];
        ops[failed] = async () => { called.push(failed); throw Error('failed'); };
        await assert.rejects(go(true), /failed/);
        assert.deepEqual(called, sequence.slice(0, sequence.indexOf(failed) + 1));
        ops[failed] = original;
    }
});

test('restoration refuses changed source-only artifact before creating output', async t => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'restore-reject-'));
    t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
    const out = path.join(dir, 'out');
    await assert.rejects(restore(dir, dir, out, '1.0.1', 'a'.repeat(40), '123'), /Unexpected prepared/);
    for (const name of ['source-delivery.tar.gz', 'bundle.json', 'index-receipts.zip', 'preparation.json'])
        fs.writeFileSync(path.join(dir, name), 'changed');
    fs.writeFileSync(path.join(dir, 'SHA256SUMS'), Array(4).fill('invalid').join('\n'));
    await assert.rejects(restore(dir, dir, out, '1.0.1', 'a'.repeat(40), '123'), /checksum mismatch/);
    assert(!fs.existsSync(out));
});

test('read retries are bounded, omit sensitive error messages, and never retry integrity assertions', async () => {
    let calls = 0;
    const delays = [];
    const hidden = new TypeError('https://release-assets.githubusercontent.com/file?secret=hidden',
        { cause: Object.assign(new Error('private data'), { code: 'UND_ERR_SOCKET' }) });
    assert.equal(readFailureKind(hidden), 'TypeError (UND_ERR_SOCKET)');
    assert(!readFailureKind(hidden).includes('secret'));
    assert.equal(await retryRead('test read', async () => {
        if (++calls < 3) throw hidden;
        return 'verified';
    }, async ms => { delays.push(ms); }), 'verified');
    assert.equal(calls, 3);
    assert.deepEqual(delays, [2000, 4000]);

    calls = 0;
    await assert.rejects(retryRead('broken read', async () => { calls++; throw hidden; }, async () => {}), TypeError);
    assert.equal(calls, 4);

    calls = 0;
    await assert.rejects(retryRead('digest check', async () => {
        calls++;
        assert.equal('wrong', 'correct', 'Digest mismatch');
    }, async () => { assert.fail('Integrity error must not retry'); }), /Digest mismatch/);
    assert.equal(calls, 1);
});

test('GHCR retries transient read errors, still requires a genuine unused-tag response', async () => {
    let tokens = 0, manifests = 0;
    await requireUnusedImage(release, async url => {
        if (url.includes('/token?')) { tokens++; return Response.json({ token: 'anon' }); }
        if (++manifests === 1) return new Response(null, { status: 503 });
        return missing();
    }, immediateRetry);
    assert.equal(tokens, 2);
    assert.equal(manifests, 2);
});


test('public release visibility retries missing metadata for a bounded longer window only', async () => {
    let calls = 0;
    const waits = [];
    await assert.rejects(retryRead('public metadata', async () => {
        calls++;
        await retryableStatus(new Response(null, { status: 404 }), true);
    }, async ms => { waits.push(ms); }, true), /Temporary HTTP 404/);
    assert.equal(calls, 7);
    assert.deepEqual(waits, [5000, 10000, 20000, 30000, 45000, 60000]);
    calls = 0; waits.length = 0;
    await assert.rejects(retryRead('public metadata unavailable', async () => {
        calls++;
        await retryableStatus(new Response(null, { status: 503 }), true);
    }, async ms => { waits.push(ms); }, true), /Temporary HTTP 503/);
    assert.equal(calls, 4);
    assert.deepEqual(waits, [2000, 4000, 8000]);
    calls = 0;
    await assert.rejects(retryRead('public metadata mismatch', async () => {
        calls++;
        assert.fail('Wrong revision');
    }, async () => assert.fail('Must not retry'), true), /Wrong revision/);
    assert.equal(calls, 1);
});
