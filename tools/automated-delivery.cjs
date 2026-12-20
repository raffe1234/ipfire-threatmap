// SPDX-FileCopyrightText: 2026 raffe1234
// SPDX-License-Identifier: AGPL-3.0-or-later
'use strict';

// Preparation only: no credentials, GitHub Release or public image writes.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { execFileSync } = require('node:child_process');
const { prepare, sourcePairs, readIndexZip } = require('./release-delivery.cjs');
const { verifyBundle } = require('./release-bundle.cjs');

const baselineDigest = 'sha256:9e46886225f72a25e4a6bb8c46cf37650ca47fa95860ad1a62e652733c28afc9';
const baselineURL = 'https://github.com/raffe1234/ipfire-threatmap/releases/download/v1.0.0/ipfire-threatmap-1.0.0-source.tar.gz';
const arches = ['amd64', 'arm64'];
const digest = file => 'sha256:' + execFileSync('sha256sum', [file], { encoding: 'utf8' }).slice(0, 64);
const read = file => fs.readFileSync(file, 'utf8');
const audit = path.join(__dirname, 'dependency-sources.sh');
const run = (command, args) => execFileSync(command, args, { stdio: ['ignore', 'ignore', 'inherit'] });
const download = (url, file) => run('curl', ['--fail', '--location', '--silent', '--show-error',
    '--retry', '3', '--max-time', '600', '--proto', '=https', '--proto-redir', '=https', '-o', file, url]);

function extractBaseline(archive, target) {
    assert.equal(digest(archive), baselineDigest, 'Published baseline source collection digest mismatch');
    // Only the pinned, previously reviewed collection can be extracted.
    run('tar', ['-xzf', archive, '-C', target, './debian', './go', './earth', './collection.json']);
}

function compilerVersion(evidence) {
    const versions = evidence.map(dir => read(path.join(dir, 'build.txt')).split('\n')[0]
        .match(/^\/threatmap: (go[0-9]+\.[0-9]+\.[0-9]+)$/)?.[1]);
    assert(versions[0] && versions.every(v => v === versions[0]), 'Native Go versions differ or are unsupported');
    return versions[0];
}

function selectGoDigest(releases, version) {
    assert.match(version, /^go[0-9]+\.[0-9]+\.[0-9]+$/);
    const matches = releases.filter(r => r.version === version).flatMap(r => r.files)
        .filter(f => f.kind === 'source' && f.filename === version + '.src.tar.gz');
    assert.equal(matches.length, 1, 'Expected one official Go source archive');
    assert.match(matches[0].sha256, /^[0-9a-f]{64}$/);
    return 'sha256:' + matches[0].sha256;
}

function sourceRows(evidence) {
    const pairs = new Map();
    for (const dir of evidence) {
        const file = path.join(dir, 'packages.tsv');
        sourcePairs(file); // Validate every source name/version before using paths.
        for (const row of read(file).trimEnd().split('\n')) {
            const columns = row.split('\t');
            pairs.set(columns[2] + '=' + columns[3], row);
        }
    }
    return pairs;
}

function restoreLibloc(retained, evidence, pairs) {
    for (const pair of pairs.keys()) {
        if (!pair.startsWith('libloc=')) continue;
        const version = pair.slice('libloc='.length);
        const dir = path.join(retained, pair);
        // The freshly built source package, not version equality alone,
        // determines the exact locally rebuilt libloc source.
        const first = path.join(evidence[0], 'libloc/source');
        const manifest = path.join(evidence[0], 'libloc-source-SHA256SUMS');
        for (const e of evidence) {
            const m = path.join(e, 'libloc-source-SHA256SUMS');
            run('sh', [audit, 'verify-libloc', path.join(e, 'libloc/source'), m, version]);
            run('sh', [audit, 'verify-libloc', first, m, version]);
        }
        fs.rmSync(dir, { recursive: true, force: true });
        fs.mkdirSync(dir);
        for (const line of read(manifest).trimEnd().split('\n')) {
            const filename = line.trim().split(/\s+/)[1]; // already strictly validated
            fs.copyFileSync(path.join(first, filename), path.join(dir, filename));
        }
        fs.copyFileSync(manifest, path.join(dir, 'SHA256SUMS'));
    }
}

function collectMissing(retained, evidence, pairs, scratch, execute = run) {
    const missing = [...pairs].filter(([pair]) => !fs.existsSync(path.join(retained, pair)));
    if (!missing.length) return 0;
    assert(missing.every(([pair]) => !pair.startsWith('libloc=')), 'Missing retained libloc');
    const base = evidence.map(dir => read(path.join(dir, 'build-info.tsv')).split('\n')
        .find(line => line.startsWith('runtime_base\t'))?.split('\t')[1]);
    assert(/^debian:trixie-slim@sha256:[0-9a-f]{64}$/.test(base[0]) &&
        base.every(ref => ref === base[0]), 'Native Debian base indexes differ or are unsupported');
    const inventory = path.join(scratch, 'missing.tsv');
    fs.writeFileSync(inventory, missing.map(([, row]) => row).join('\n') + '\n');
    // Use the candidate's common pinned Debian base and signed APT source
    // indexes. Never execute a native candidate or any downloaded sources.
    // The existing dependency collector downloads exactly the missing pairs.
    // Return ownership even on errors so the runner can discard scratch data.
    execute('docker', ['run', '--rm', '--platform', 'linux/amd64', '--user', '0:0',
        '--security-opt', 'no-new-privileges:true', '--entrypoint', '/bin/sh',
        '-v', audit + ':/audit.sh:ro',
        '-v', inventory + ':/usr/share/threatmap/packages.tsv:ro',
        '-v', retained + ':/out', base[0], '-ec',
        'trap \'chown -R "$1:$2" /out\' EXIT; sh /audit.sh download /out',
        'sh', String(process.getuid()), String(process.getgid())]);
    return missing.length;
}

async function automate(backup, zip, expectedZip, baseline, out) {
    [backup, zip, baseline, out] = [backup, zip, baseline, out].map(p => path.resolve(p));
    assert(!fs.existsSync(out), 'Delivery directory already exists');
    const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'threatmap-auto-'));
    try {
        const receipts = path.join(scratch, 'receipts');
        fs.mkdirSync(receipts);
        readIndexZip(zip, expectedZip, receipts);
        const first = JSON.parse(read(path.join(receipts, 'retention-amd64.json')));
        for (const arch of arches) {
            const receipt = JSON.parse(read(path.join(receipts, 'retention-' + arch + '.json')));
            assert.deepEqual(await verifyBundle(path.join(backup, arch), first.version,
                first.revision, arch, receipt.bundle_digest), receipt);
        }
        if (!fs.existsSync(baseline)) {
            // Fixed URL and digest; never use an unpinned cache or latest release.
            download(baselineURL, baseline);
        }
        extractBaseline(baseline, scratch);
        const evidence = arches.map(arch => path.join(backup, arch, 'evidence'));
        const retained = path.join(scratch, 'debian');
        const pairs = sourceRows(evidence);
        restoreLibloc(retained, evidence, pairs);
        const fetched = collectMissing(retained, evidence, pairs, scratch);
        // Keep the published package-directory permissions reproducible.
        // Scratch itself remains private (0700); tar extraction under umask
        // 077 would otherwise strip the original group/other search bits.
        for (const pair of pairs.keys()) {
            const directory = path.join(retained, pair);
            assert(fs.lstatSync(directory).isDirectory(), 'Invalid source package directory');
            fs.chmodSync(directory, 0o755);
        }
        const version = compilerVersion(evidence);
        const goArchive = path.join(scratch, 'go', version + '.src.tar.gz');
        const metadata = JSON.parse(read(path.join(scratch, 'collection.json')));
        let goDigest;
        if (metadata.go_version === version && fs.existsSync(goArchive)) {
            goDigest = metadata.go_source;
            assert.equal(digest(goArchive), goDigest, 'Retained Go source digest mismatch');
        } else {
            const index = path.join(scratch, 'go-index.json');
            download('https://go.dev/dl/?mode=json&include=all', index);
            goDigest = selectGoDigest(JSON.parse(read(index)), version);
            download('https://go.dev/dl/' + version + '.src.tar.gz', goArchive);
            assert.equal(digest(goArchive), goDigest, 'Downloaded Go source digest mismatch');
        }
        // The original collector validates every .dsc, the Go VERSION and
        // hash, the exact libloc manifest, Earth source hashes, index and
        // native blobs again before sealing the delivery.
        const result = await prepare(backup, zip, expectedZip, retained, goArchive,
            goDigest, path.join(scratch, 'earth'), out);
        return { ...result, baseline_source: baselineDigest, runtime_source_pairs: pairs.size,
            downloaded_debian_pairs: fetched };
    } finally {
        fs.rmSync(scratch, { recursive: true, force: true });
    }
}

if (require.main === module) {
    process.umask(0o077);
    const args = process.argv.slice(2);
    if (args.length !== 5) {
        console.error('Usage: automated-delivery.cjs BACKUP INDEX_ZIP SHA256:HASH BASELINE_ARCHIVE OUT');
        process.exitCode = 2;
    } else {
        automate(...args).then(result => console.log(JSON.stringify(result, null, 2)))
            .catch(error => { console.error(error); process.exitCode = 1; });
    }
}
module.exports = { extractBaseline, compilerVersion, selectGoDigest, sourceRows, collectMissing };
