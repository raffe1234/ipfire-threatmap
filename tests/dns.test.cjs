// SPDX-FileCopyrightText: 2026 raffe1234
// SPDX-License-Identifier: AGPL-3.0-or-later
const test=require('node:test');
const assert=require('node:assert/strict');
const {groups}=require('../web/dns.js');
test('DNS rankings count only retained enabled fields, including repeats, and cap at five',()=>{
  const events=[{domain:'a.test'},{domain:'a.test'},{domain:'b.test'},{client:'192.0.2.1'},...Array.from({length:10},(_,i)=>({domain:`z${i}.test`}))];
  assert.deepEqual(groups(events,'domain').slice(0,2),[['a.test',2],['b.test',1]]);
  assert.equal(groups(events,'domain').length,5);
  assert.deepEqual(groups(events,'client'),[['192.0.2.1',1]]);
  assert.deepEqual(groups([{}],'domain'),[]);
});
