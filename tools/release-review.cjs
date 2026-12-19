// SPDX-FileCopyrightText: 2026 raffe1234
// SPDX-License-Identifier: AGPL-3.0-or-later
'use strict';

// Compare recorded evidence, not vulnerability exploitability. No findings
// are suppressed, no external service is contacted and no release is approved.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { nativeDescriptor, verifyRetentionReceipt } = require('./release-index.cjs');

const hash = bytes => crypto.createHash('sha256').update(bytes).digest('hex');
const hashPattern = /^[0-9a-f]{64}$/;
const severities = ['CRITICAL', 'HIGH', 'MEDIUM', 'LOW', 'UNKNOWN'];

function readEvidence(directory, candidate) {
    const read = name => fs.readFileSync(path.join(directory, name));
    const info = Object.fromEntries(read('build-info.tsv').toString().trimEnd().split('\n').map(line => line.split('\t')));
    assert(['linux/amd64', 'linux/arm64'].includes(info.platform));
    assert(/^[0-9a-f]{40}$/.test(info.source_revision));
    assert(hashPattern.test(info.source_sha256));
    const arch = info.platform.slice(6);
    const descriptor = nativeDescriptor(directory, arch, info.version, info.source_revision).descriptor;
    if (candidate) verifyRetentionReceipt(directory, descriptor, info.version, info.source_revision, arch);
    const packages = name => read(name).toString().trimEnd().split('\n').map(line => {
        const [binary, version, source, source_version, architecture, ...extra] = line.split('\t');
        assert(binary && version && source && source_version && architecture && !extra.length, 'Invalid package inventory');
        return { binary, version, source, source_version, architecture };
    });
    const runtime = packages('packages.tsv'), build = packages('build-packages.tsv');
    const scanBytes = read('vulnerabilities.json');
    const report = JSON.parse(scanBytes);
    for (const type of ['debian', 'gobinary']) assert(report.Results.some(result => result.Type === type), 'Missing scan coverage: ' + type);
    const findings = report.Results.flatMap(result => (result.Vulnerabilities || []).map(v => {
        // Preserve the record-level installed binary name and version.
        // Entries for different binary packages from one source are not merged.
        assert(v.PkgName && v.InstalledVersion && v.VulnerabilityID && result.Type, 'Incomplete finding');
        return {
            type: result.Type, package: v.PkgName, installed: v.InstalledVersion, id: v.VulnerabilityID,
            severity: v.Severity || 'UNKNOWN', fixed: v.FixedVersion || '', status: v.Status || '',
        };
    }));
    const sourceAudit = name => {
        const status = read(name).toString().trim();
        assert(['indexed-or-retained', 'missing', 'unavailable'].includes(status), 'Invalid source audit status');
        return status;
    };
    const scannerDB = read('trivy-db-sha256.txt').toString().split(/\s+/)[0];
    const scanArchive = read('scanned-image-sha256.txt').toString().split(/\s+/)[0];
    assert(hashPattern.test(scannerDB) && hashPattern.test(scanArchive));
    const identity = {
        version: info.version, patch: info.patch, revision: info.source_revision, platform: info.platform,
        source_sha256: info.source_sha256, scanned_image_sha256: scanArchive, scan_report_sha256: hash(scanBytes),
        scanner_db_sha256: scannerDB, runtime_source_audit: sourceAudit('source-audit-status.txt'),
        build_source_audit: sourceAudit('build-source-audit-status.txt'),
    };
    if (candidate) {
        const receipt = JSON.parse(read('retention-receipt.json'));
        identity.bundle_digest = receipt.bundle_digest;
        identity.manifest_digest = receipt.manifest_digest;
    }
    return { identity, runtime, build, findings };
}

// Compare record multisets, including repeated scanner rows. Version,
// classification, status or fix changes are shown as removed/added records.
function delta(before, after) {
    const counts = values => {
        const result = new Map();
        for (const value of values) {
            const key = JSON.stringify(value);
            result.set(key, (result.get(key) || 0) + 1);
        }
        return result;
    };
    const a = counts(before), b = counts(after);
    const added = [], removed = [];
    let unchanged = 0;
    for (const key of [...new Set([...a.keys(), ...b.keys()])].sort()) {
        const old = a.get(key) || 0, current = b.get(key) || 0;
        unchanged += Math.min(old, current);
        for (let i = old; i < current; i++) added.push(JSON.parse(key));
        for (let i = current; i < old; i++) removed.push(JSON.parse(key));
    }
    return { unchanged, added, removed };
}

function compareEvidence(baseline, candidate) {
    const from = readEvidence(baseline, false), to = readEvidence(candidate, true);
    assert.equal(from.identity.platform, to.identity.platform, 'Compare the same native architecture');
    const findings = to.findings;
    const severity = [...new Set([...severities, ...findings.map(f => f.severity)])];
    return {
        status: 'manual-review-required',
        baseline: from.identity, candidate: to.identity,
        runtime_packages: delta(from.runtime, to.runtime),
        build_packages: delta(from.build, to.build),
        findings: delta(from.findings, findings),
        current_summary: severity.map(name => {
            const rows = findings.filter(f => f.severity === name);
            return { severity: name, records: rows.length, unique_ids: new Set(rows.map(f => f.id)).size,
                records_with_fix: rows.filter(f => f.fixed).length };
        }),
        current_high_critical_with_fix: findings.filter(f => ['HIGH', 'CRITICAL'].includes(f.severity) && f.fixed),
        // A missing source audit, package delta or new finding is not silently
        // accepted; the full scanner report remains mandatory evidence.
        current_findings: findings,
    };
}

if (require.main === module) {
    assert.equal(process.argv.length, 4, 'Usage: release-review.cjs BASELINE_EVIDENCE CANDIDATE_EVIDENCE');
    process.stdout.write(JSON.stringify(compareEvidence(...process.argv.slice(2)), null, 2) + '\n');
}
module.exports = { compareEvidence };
