// SPDX-FileCopyrightText: 2026 raffe1234
// SPDX-License-Identifier: AGPL-3.0-or-later
'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const script = path.resolve(__dirname, '../tools/private-staging.sh');
const sha = 'a'.repeat(40);
const seal = 'sha256:' + 'b'.repeat(64);
const carrier = 'sha256:' + 'c'.repeat(64);
const repo = 'ghcr.io/raffe1234/ipfire-threatmap-staging';
const tag = 'bundle-42-1-amd64';
const version = '1.0.0-rc.1';
const privatePackage = { id: 123, name: 'ipfire-threatmap-staging', package_type: 'container',
    owner: { login: 'raffe1234' }, visibility: 'private' };

function setup(t) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'threatmap-staging-'));
    t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
    const bin = path.join(dir, 'bin'), evidence = path.join(dir, 'evidence');
    const bundle = path.join(dir, 'threatmap-native-bundle'), restored = path.join(dir, 'restored');
    for (const p of [bin, evidence, bundle]) fs.mkdirSync(p);
    const write = (name, value) => fs.writeFileSync(name, value);
    const pkg = path.join(dir, 'packages.json'), log = path.join(dir, 'docker.log');
    write(pkg, JSON.stringify(privatePackage));
    write(log, '');
    const expected = JSON.stringify({ bundle_digest: seal }) + '\n';
    write(path.join(evidence, 'retention-receipt.json'), expected);
    write(path.join(bundle, 'receipt.json'), expected);
    write(path.join(bundle, 'payload'), 'exact bytes\n');
    const exe = (name, contents) => {
        const f = path.join(bin, name);
        write(f, '#!/bin/bash\nset -euo pipefail\n' + contents + '\n');
        fs.chmodSync(f, 0o700);
    };
    exe('gh', 'test "$#" = 4; test "$1 $2 $3 $4" = "api --method GET user/packages/container/ipfire-threatmap-staging"; cat "$PACKAGE_FIXTURE"; test "${FAIL_API:-}" != yes');
    // Keep the real bundle verifier covered by release-index.test.cjs; this
    // mock additionally requires the copied payload and returns its receipt.
    exe('node', 'test "$2" = verify; test "$(cat "$3/payload")" = "exact bytes"; cat "$3/receipt.json"');
    exe('sleep', 'echo "$*" >> "$DOCKER_LOG"');
    exe('docker', [
        'printf "%s\\n" "$*" >> "$DOCKER_LOG"',
        'case "$1" in',
        'login) cat >/dev/null ;;',
        'import) cp "$4" "$REMOTE_CARRIER"; test "$5" = "' + repo + ':' + tag + '" ;;',
        'push) test "$2" = "' + repo + ':' + tag + '"; n=$(grep -c "^push " "$DOCKER_LOG"); if [ "${FAIL_PUSH:-}" = denied ]; then echo "denied: write_package" >&2; exit 1; fi; if [ "$n" -le "${UNKNOWN_BLOB_ATTEMPTS:-0}" ]; then echo "unknown blob" >&2; exit 1; fi; echo "' + tag + ': digest: ' + carrier + ' size: 529" ;;',
        'pull) test "$4" = "' + repo + '@' + carrier + '" ;;',
        'create) test "$6" = "' + repo + '@' + carrier + '"; echo fake-container ;;',
        'cp) tar -xf "$REMOTE_CARRIER" -C "$3" --strip-components=1; if [ "${ALTER_PAYLOAD:-}" = yes ]; then echo wrong > "$3/payload"; fi ;;',
        'rm) ;;',
        '*) exit 12 ;; esac',
    ].join('\n'));
    const env = { ...process.env, PATH: bin + ':' + process.env.PATH,
        GITHUB_REPOSITORY: 'raffe1234/ipfire-threatmap', GITHUB_EVENT_NAME: 'workflow_dispatch',
        GITHUB_REF: 'refs/heads/main',
        GITHUB_WORKFLOW_REF: 'raffe1234/ipfire-threatmap/.github/workflows/release-staging.yml@refs/heads/main',
        GITHUB_ACTOR: 'raffe1234', GITHUB_TRIGGERING_ACTOR: 'raffe1234',
        GITHUB_RUN_ID: '42', GITHUB_RUN_ATTEMPT: '1', GITHUB_SHA: sha,
        STAGING_CONFIRMATION: 'STAGE PRIVATELY', STAGING_PACKAGE_ID: '123', GH_TOKEN: 'synthetic-only',
        PACKAGE_FIXTURE: pkg, DOCKER_LOG: log, REMOTE_CARRIER: path.join(dir, 'carrier.tar') };
    const run = (args, extra = {}) => spawnSync('bash', [script, ...args],
        { env: { ...env, ...extra }, encoding: 'utf8' });
    return { run, pkg, log, evidence, bundle, restored,
        store: ['store', version, sha, 'amd64', bundle, evidence],
        retrieve: ['retrieve', version, sha, 'amd64', restored, evidence] };
}

test('private staging guard rejects ordinary CI, wrong actor, branch or confirmation before Docker', t => {
    const f = setup(t);
    for (const extra of [
        { GITHUB_EVENT_NAME: 'push' }, { GITHUB_REF: 'refs/heads/other' },
        { GITHUB_WORKFLOW_REF: 'raffe1234/ipfire-threatmap/.github/workflows/ci.yml@refs/heads/main' },
        { GITHUB_ACTOR: 'other' }, { GITHUB_TRIGGERING_ACTOR: 'other' },
        { STAGING_CONFIRMATION: '' }, { STAGING_PACKAGE_ID: '' },
        { GITHUB_REPOSITORY: 'other/ipfire-threatmap' }, { GH_TOKEN: '' },
    ]) assert.notEqual(f.run(f.store, extra).status, 0, JSON.stringify(extra));
    assert.equal(fs.readFileSync(f.log, 'utf8'), '');
});

test('missing, public, changed ID, wrong owner and API failure all fail before upload', t => {
    const f = setup(t);
    for (const metadata of [null, [], [privatePackage], { message: 'Invalid argument' },
        { ...privatePackage, visibility: 'public' }, { ...privatePackage, visibility: 'internal' },
        { ...privatePackage, id: 124 }, { ...privatePackage, id: '123' },
        { ...privatePackage, owner: { login: 'other' } }, { ...privatePackage, owner: null },
        { ...privatePackage, name: 'other' }, { ...privatePackage, package_type: 'npm' }]) {
        fs.writeFileSync(f.pkg, JSON.stringify(metadata));
        assert.notEqual(f.run(f.store).status, 0);
    }
    for (const invalid of ['', 'not JSON', JSON.stringify(privatePackage) + '\n' + JSON.stringify(privatePackage)]) {
        fs.writeFileSync(f.pkg, invalid);
        assert.notEqual(f.run(f.store).status, 0);
    }
    fs.writeFileSync(f.pkg, JSON.stringify(privatePackage));
    const failed = f.run(f.store, { FAIL_API: 'yes' });
    assert.notEqual(failed.status, 0);
    assert.match(failed.stderr, /Unable to read staging package metadata/);
    assert.doesNotMatch(failed.stderr, /jq: error/);
    assert.equal(fs.readFileSync(f.log, 'utf8'), '');
});

test('stores an exact sealed directory in a uniquely tagged carrier, retrieves by digest without executing', t => {
    const f = setup(t);
    assert.equal(f.run(['check']).status, 0);
    const stored = f.run(f.store);
    assert.equal(stored.status, 0, stored.stderr);
    const file = path.join(f.evidence, 'staging-receipt.json');
    const receipt = JSON.parse(fs.readFileSync(file, 'utf8'));
    assert.equal(receipt.carrier_digest, carrier);
    assert.equal(receipt.bundle_digest, seal);
    assert.equal(receipt.tag, tag);
    assert.notEqual(f.run(f.store).status, 0, 'must not overwrite receipt');
    const retrieved = f.run(f.retrieve);
    assert.equal(retrieved.status, 0, retrieved.stderr);
    assert.equal(fs.readFileSync(path.join(f.restored, 'payload'), 'utf8'), 'exact bytes\n');
    const log = fs.readFileSync(f.log, 'utf8');
    assert.match(log, /pull --platform linux\/amd64 ghcr\.io\/raffe1234\/ipfire-threatmap-staging@sha256:/);
    assert.match(log, /create --platform linux\/amd64 --entrypoint \/not-a-runnable-image/);
    assert.doesNotMatch(log, /^run /m);
});

test('rejects altered carrier receipt, lost privacy and changed extracted payload', t => {
    const f = setup(t);
    assert.equal(f.run(f.store).status, 0);
    const file = path.join(f.evidence, 'staging-receipt.json');
    const receipt = JSON.parse(fs.readFileSync(file, 'utf8'));
    for (const change of [{ repository: 'ghcr.io/other/package' }, { bundle_digest: 'wrong' },
        { run_attempt: '2' }, { architecture: 'arm64' }, { carrier_digest: 'latest' }]) {
        fs.writeFileSync(file, JSON.stringify({ ...receipt, ...change }));
        assert.notEqual(f.run(f.retrieve).status, 0);
        assert.equal(fs.existsSync(f.restored), false);
    }
    fs.writeFileSync(file, JSON.stringify(receipt));
    fs.writeFileSync(f.pkg, JSON.stringify({ ...privatePackage, visibility: 'public' }));
    assert.notEqual(f.run(f.retrieve).status, 0);
    fs.writeFileSync(f.pkg, JSON.stringify(privatePackage));
    assert.notEqual(f.run(f.retrieve, { ALTER_PAYLOAD: 'yes' }).status, 0);
});

test('private carrier retries unknown blob with the same tag and import; verifies receipt after success', t => {
    const f = setup(t);
    const result = f.run(f.store, { UNKNOWN_BLOB_ATTEMPTS: '2' });
    assert.equal(result.status, 0, result.stderr);
    const log = fs.readFileSync(f.log, 'utf8');
    assert.equal(log.match(/^import /gm).length, 1);
    assert.equal(log.match(/^push /gm).length, 3);
    assert.match(result.stderr, /retrying private carrier push/);
    const receipt = JSON.parse(fs.readFileSync(path.join(f.evidence, 'staging-receipt.json'), 'utf8'));
    assert.equal(receipt.carrier_digest, carrier);
    assert.equal(f.run(f.retrieve).status, 0);
});

test('private carrier fails closed after bounded retries and does not retry permission errors', t => {
    for (const [extra, expected] of [[{ UNKNOWN_BLOB_ATTEMPTS: '10' }, 4], [{ FAIL_PUSH: 'denied' }, 1]]) {
        const f = setup(t);
        const result = f.run(f.store, extra);
        assert.notEqual(result.status, 0);
        const log = fs.readFileSync(f.log, 'utf8');
        assert.equal(log.match(/^push /gm).length, expected);
        assert.equal(log.match(/^import /gm).length, 1);
        assert.equal(fs.existsSync(path.join(f.evidence, 'staging-receipt.json')), false);
    }
});
