// SPDX-FileCopyrightText: 2026 raffe1234
// SPDX-License-Identifier: AGPL-3.0-or-later
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { extractBaseline, compilerVersion, selectGoDigest, sourceRows, collectMissing } =
    require('../tools/automated-delivery.cjs');

function fixture(t) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'auto-delivery-test-'));
    t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
    const evidence = ['amd64', 'arm64'].map(a => path.join(dir, a));
    for (const e of evidence) {
        fs.mkdirSync(e);
        fs.writeFileSync(path.join(e, 'build.txt'), '/threatmap: go1.26.12\n');
        fs.writeFileSync(path.join(e, 'build-info.tsv'), 'runtime_base\tdebian:trixie-slim@sha256:' + 'a'.repeat(64) + '\n');
    }
    const retained = path.join(dir, 'retained');
    fs.mkdirSync(retained);
    return { dir, evidence, retained };
}
test('reject a changed baseline archive before extraction', t => {
    const { dir } = fixture(t);
    const archive = path.join(dir, 'wrong.tar.gz');
    fs.writeFileSync(archive, 'not the pinned baseline');
    assert.throws(() => extractBaseline(archive, dir), /digest mismatch/);
    assert(!fs.existsSync(path.join(dir, 'debian')));
});
test('both native compiler versions must match exactly', t => {
    const { evidence } = fixture(t);
    assert.equal(compilerVersion(evidence), 'go1.26.12');
    fs.writeFileSync(path.join(evidence[1], 'build.txt'), '/threatmap: go1.26.13\n');
    assert.throws(() => compilerVersion(evidence), /versions differ/);
});
test('select only an exact official Go source checksum', () => {
    const version = 'go1.26.13';
    const file = { kind: 'source', filename: version + '.src.tar.gz', sha256: 'b'.repeat(64) };
    const releases = [{ version, files: [file, { ...file, kind: 'archive' }] }];
    assert.equal(selectGoDigest(releases, version), 'sha256:' + file.sha256);
    assert.throws(() => selectGoDigest(releases, 'go1.26.12'), /Expected one/);
    assert.throws(() => selectGoDigest([{ version, files: [file, file] }], version), /Expected one/);
    assert.throws(() => selectGoDigest([{ version, files: [{ ...file, sha256: 'invalid' }] }], version));
});
test('source union reuses exact cached pairs and only requests missing versions', t => {
    const { dir, evidence, retained } = fixture(t);
    fs.writeFileSync(path.join(evidence[0], 'packages.tsv'), 'one\t1\tone\t1\tamd64\n');
    fs.writeFileSync(path.join(evidence[1], 'packages.tsv'), 'one\t1\tone\t1\tarm64\ntwo\t2\ttwo\t2\tarm64\n');
    const pairs = sourceRows(evidence);
    assert.equal(pairs.size, 2);
    fs.mkdirSync(path.join(retained, 'one=1'));
    const count = collectMissing(retained, evidence, pairs, dir, (cmd, args) => {
        assert.equal(cmd, 'docker');
        assert(args.includes('debian:trixie-slim@sha256:' + 'a'.repeat(64)));
        assert(args.includes(dir + '/missing.tsv:/usr/share/threatmap/packages.tsv:ro'));
        assert.equal(fs.readFileSync(path.join(dir, 'missing.tsv'), 'utf8'), 'two\t2\ttwo\t2\tarm64\n');
    });
    assert.equal(count, 1);
    fs.mkdirSync(path.join(retained, 'two=2'));
    assert.equal(collectMissing(retained, evidence, pairs, dir, () => assert.fail('Unexpected download')), 0);
});
test('reject incompatible source or native base identities before a download', t => {
    const { dir, evidence, retained } = fixture(t);
    fs.writeFileSync(path.join(evidence[0], 'packages.tsv'), 'one\t1\t../one\t1\tamd64\n');
    fs.writeFileSync(path.join(evidence[1], 'packages.tsv'), 'one\t1\tone\t1\tarm64\n');
    assert.throws(() => sourceRows(evidence), /Invalid package inventory/);
    fs.writeFileSync(path.join(evidence[0], 'packages.tsv'), 'one\t1\tone\t1\tamd64\n');
    fs.writeFileSync(path.join(evidence[1], 'build-info.tsv'), 'runtime_base\tdebian:trixie-slim@sha256:' + 'b'.repeat(64) + '\n');
    assert.throws(() => collectMissing(retained, evidence, sourceRows(evidence), dir,
        () => assert.fail('Unexpected download')), /base indexes differ/);
    assert.throws(() => collectMissing(retained, evidence, new Map([['libloc=1', '']]), dir,
        () => assert.fail('Unexpected download')), /Missing retained libloc/);
});
