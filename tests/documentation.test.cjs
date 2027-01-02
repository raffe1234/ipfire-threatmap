// SPDX-FileCopyrightText: 2026 raffe1234
// SPDX-License-Identifier: AGPL-3.0-or-later
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const root = path.join(__dirname, '..');

test('every documentation capture is referenced, reviewed and explicitly included in the Docker source', () => {
  const relative = 'docs/screenshots';
  const dir = path.join(root, relative);
  const files = fs.readdirSync(dir).sort();
  const images = files.filter(name => /\.(webp|gif)$/.test(name));
  assert.deepEqual(files, [...images, 'README.md', 'SHA256SUMS'].sort());

  const referenced = new Set();
  for (const doc of ['README.md', 'docs/USER-GUIDE.md', 'docs/FEEL-GALLERY.md']) {
    const markdown = fs.readFileSync(path.join(root, doc), 'utf8');
    for (const [, href] of markdown.matchAll(/\]\(((?:docs\/)?screenshots\/[^\s)]+\.(?:webp|gif))\)/g)) {
      const file = path.posix.normalize(path.posix.join(path.posix.dirname(doc), href));
      assert.ok(file.startsWith(relative + '/'), file);
      assert.ok(fs.existsSync(path.join(root, file)), file);
      referenced.add(path.posix.basename(file));
    }
  }
  assert.deepEqual([...referenced].sort(), images);

  const manifest = fs.readFileSync(path.join(dir, 'SHA256SUMS'), 'utf8').trim().split('\n');
  const names = new Set();
  for (const line of manifest) {
    const match = /^([a-f0-9]{64})  ([a-z0-9-]+\.(?:webp|gif))$/.exec(line);
    assert.ok(match, line);
    const [, digest, name] = match;
    assert.ok(!names.has(name), name);
    names.add(name);
    assert.equal(crypto.createHash('sha256').update(fs.readFileSync(path.join(dir, name))).digest('hex'), digest, name);
  }
  assert.deepEqual([...names].sort(), images);

  const dockerfile = fs.readFileSync(path.join(root, 'Dockerfile'), 'utf8');
  const copy = dockerfile.split('\n').find(line => line.startsWith('COPY docs/screenshots/'));
  assert.ok(copy, 'missing documentation capture COPY');
  assert.deepEqual(copy.split(/\s+/).slice(1, -1).sort(), files.map(name => relative + '/' + name).sort());
  assert.match(dockerfile, /^COPY .*tests\/documentation\.test\.cjs /m);
});

test('the visual documentation covers every Skin and Feel, style comparisons and display profiles', () => {
  const guide = fs.readFileSync(path.join(root, 'docs/USER-GUIDE.md'), 'utf8');
  for (const skin of ['aurora', 'winter', 'christmas']) {
    for (const feel of ['command-center', 'security-operations', 'sentinel']) {
      assert.ok(guide.includes(`screenshots/${skin}-${feel}-extreme-demo.webp`));
    }
  }
  for (const style of ['subtle', 'medium', 'extreme']) {
    assert.ok(guide.includes(`screenshots/christmas-security-operations-${style}-demo.webp`));
  }
  assert.ok(guide.includes('screenshots/display-profiles-demo.webp'));
  assert.ok(guide.includes('screenshots/tactical-demo.webp'));
  assert.ok(guide.includes('screenshots/tactical-demo.gif'));
  assert.ok(guide.includes('screenshots/threat-wall-live.webp'));
  assert.ok(guide.includes('screenshots/threat-wall-demo.gif'));
  assert.match(guide, /Threat Wall \/ Minimal — animated synthetic Demo recording/);
  assert.ok(guide.includes('screenshots/nexus-orbit-live.webp'));
  assert.ok(guide.includes('screenshots/nexus-orbit-demo.gif'));
  assert.ok(guide.includes('screenshots/threat-tree-demo.gif'));
  assert.match(guide, /Threat Tree \/ Living Canopy — animated synthetic Demo recording \(1\.23\.7\)/);
  assert.match(guide, /Nexus \/ Orbit — real Live capture/);
  assert.match(guide, /Threat Wall \/ Minimal — real Live capture/);
  const readme = fs.readFileSync(path.join(root, 'README.md'), 'utf8');
  assert.ok(guide.includes('FEEL-GALLERY.md'));
  const gallery = fs.readFileSync(path.join(root, 'docs/FEEL-GALLERY.md'), 'utf8');
  assert.match(readme, /More may come\.\.\./);
  assert.ok(!/docs\/screenshots\/[^)]+\.gif/.test(readme), 'README should not embed animations');
  assert.ok(!readme.includes('docs/screenshots/threat-wall-live.webp'));
  assert.ok(!readme.includes('docs/screenshots/nexus-orbit-live.webp'));
  const feels = [
    ['Command Center', 'command-center'],
    ['Security Operations', 'security-operations'],
    ['Sentinel / Futuristic', 'sentinel'],
    ['Threat Operations / Tactical', 'tactical'],
    ['Threat Wall / Minimal', 'threat-wall'],
    ['Nexus / Orbit', 'nexus-orbit'],
    ['Threat Tree / Living Canopy', 'threat-tree'],
  ];
  const headings = [...gallery.matchAll(/^## (.+)$/gm)].map(([, heading]) => heading);
  assert.deepEqual(headings, feels.map(([heading]) => heading));
  for (const [heading, key] of feels) {
    const anchor = heading.toLowerCase().replace(/\//g, '').replace(/ /g, '-');
    assert.ok(readme.includes(`(docs/screenshots/${key}-thumb.webp)](docs/FEEL-GALLERY.md#${anchor})`), heading);
    assert.ok(gallery.includes(`](#${anchor})`), heading);
  }
  const animatedFeels = [
    ['Command Center', 'command-center-demo.gif', 'command-center-demo.webp'],
    ['Security Operations', 'security-operations-demo.gif', 'security-operations-demo.webp'],
    ['Sentinel / Futuristic', 'sentinel-demo-preview.gif', 'sentinel-demo.webp'],
    ['Threat Operations / Tactical', 'tactical-demo.gif', 'tactical-demo.webp'],
    ['Threat Wall / Minimal', 'threat-wall-demo.gif', 'threat-wall-demo-still.webp'],
    ['Nexus / Orbit', 'nexus-orbit-demo.gif', 'nexus-orbit-demo-still.webp'],
    ['Threat Tree / Living Canopy', 'threat-tree-demo.gif', 'threat-tree-demo-still.webp'],
  ];
  for (const [heading, animation, still] of animatedFeels) {
    const section = gallery.split(`## ${heading}\n`)[1].split('\n## ')[0];
    const [visible, collapsed] = section.split('<details>');
    assert.ok(visible.includes(`](screenshots/${animation})`), heading);
    assert.ok(!visible.includes(`](screenshots/${still})`), heading);
    assert.ok(collapsed.startsWith('\n<summary>View the still image</summary>'), heading);
    assert.ok(collapsed.includes(`](screenshots/${still})`), heading);
    assert.ok(!collapsed.includes(`](screenshots/${animation})`), heading);
  }
  assert.equal((gallery.match(/<details>/g) || []).length, animatedFeels.length);
  for (const file of ['command-center-demo.webp', 'security-operations-demo.webp', 'sentinel-demo.webp', 'tactical-demo.webp', 'threat-wall-demo-still.webp', 'nexus-orbit-demo-still.webp', 'threat-tree-demo-still.webp']) {
    assert.ok(gallery.includes(`screenshots/${file}`), file);
  }
  assert.match(gallery, /Nexus \/ Orbit — animated synthetic Demo capture \(with the updated synthetic traffic mix\)/);
  for (const name of ['nexus-orbit-demo.gif', 'tactical-demo.gif']) {
    const gif = fs.readFileSync(path.join(root, 'docs/screenshots', name));
    assert.equal(gif.subarray(0, 6).toString(), 'GIF89a');
    assert.equal(gif.readUInt16LE(6), 1152);
    assert.equal(gif.readUInt16LE(8), 648);
  }
  assert.ok(gallery.includes('USER-GUIDE.md#skin-gallery'));
  const dockerfile = fs.readFileSync(path.join(root, 'Dockerfile'), 'utf8');
  assert.match(dockerfile, /^COPY .*docs\/FEEL-GALLERY\.md .*\.\/docs\//m);
});

test('PowerShell quick start uses a single-line Docker command with the same ports, volumes and safety flags',()=>{
  const readme=fs.readFileSync(path.join(root,'README.md'),'utf8');
  const section=readme.split('## Quick start (Windows PowerShell)')[1].split('## Quick start (Docker Compose)')[0];
  const runs=section.split('\n').filter(line=>line.trim().startsWith('docker run -d'));
  assert.equal(runs.length,2);
  for(const run of runs){
    for(const arg of ['--restart unless-stopped','--stop-timeout 30','--read-only','--cap-drop ALL','--security-opt no-new-privileges:true','-p 192.168.1.10:514:1514/udp','-p 192.168.1.10:8098:8098/tcp','-v threatmap-data:/data','-v threatmap-history:/history','-v threatmap-demo-history:/demo-history'])assert.ok(run.includes(arg),arg);
    assert.ok(!run.includes('\\'));
  }
  assert.ok(runs[0].includes('-e THREATMAP_IP=192.168.1.10 -e GEOIP_AUTO_UPDATE=true'));
  assert.ok(!runs[0].includes('--env-file'));
  assert.ok(runs[1].includes('--env-file .env'));
  assert.ok(!runs[0].includes("ADMIN_PASSWORD"));
  assert.ok(!runs[0].includes("IPFIRE_IP"));
  assert.ok(section.includes("SYSLOG_ACCEPT_ANY_SENDER=false"));
  assert.ok(section.includes('THREATMAP_IP=192.168.1.10'));
  assert.ok(section.includes('Last accepted'));
  assert.ok(section.includes('Receiver diagnostics'));
});
