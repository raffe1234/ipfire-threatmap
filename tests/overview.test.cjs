// SPDX-FileCopyrightText: 2026 raffe1234
// SPDX-License-Identifier: AGPL-3.0-or-later
const test=require('node:test');
const assert=require('node:assert/strict');
const {previewRows,privacyLabel}=require('../web/overview.js');
const {coverageField,rate}=require('../web/activity.js');
const time='2026-12-08T10:00:00Z';
test('previews retain only three latest events, with source-specific fields',()=>{
  const e={time,source:'192.0.2.1',rule:'DROP_INPUT',protocol:'TCP',port:'443',signature:'<literal>',list:'DSHIELD',external_peer:'192.0.2.1',direction:'inbound',action:'blocked'};
  const events=Array.from({length:5},()=>e),d={events,ips:{events},blocklists:{events}};
  for(const family of ['matched','ips','blocklists'])assert.equal(previewRows(family,d).length,3);
  assert.equal(previewRows('ips',d)[0][1],'<literal>');
  assert.equal(previewRows('ips',d)[0][3],'Blocked action');
  assert.equal(previewRows('blocklists',d)[0][1],'DSHIELD');
  assert.equal(previewRows('blocklists',d)[0][2],'192.0.2.1');
  assert.equal(previewRows('blocklists',d)[0][3],'Inbound');
});
test('DNS preview uses observed minutes in aggregate mode and never reveals disabled detail fields',()=>{
  const event={time,domain:'secret.test',client:'192.0.2.1'},d={dns:{events:[event],domain_details:false,client_details:false}};
  const minutes=[{start:time,dns:0,dns_observed_seconds:60}];
  assert.deepEqual(previewRows('dns',d,minutes),[['2026-12-08 10:00 UTC','0 logged rule hits','Complete minute']]);
  assert.equal(privacyLabel(d.dns,false),'Privacy: Aggregate only');
  assert.equal(previewRows('dns',d,[]).length,0);
  d.dns.domain_details=true;
  assert.equal(previewRows('dns',d)[0][1],'secret.test');
  assert.equal(previewRows('dns',d)[0][2],'Client details disabled');
  d.dns.domain_details=false;d.dns.client_details=true;
  assert.equal(previewRows('dns',d)[0][1],'Domain details disabled');
  assert.equal(previewRows('dns',d)[0][2],'192.0.2.1');
  assert.equal(privacyLabel(d.dns,true),'Privacy: Fictional details');
});
test('new family coverage is independent of pre-upgrade activity',()=>{
  assert.equal(coverageField('matched'),'observed_seconds');
  assert.equal(coverageField('ips'),'protection_observed_seconds');
  assert.equal(coverageField('blocklists'),'protection_observed_seconds');
  assert.equal(coverageField('dns'),'dns_observed_seconds');
  assert.equal(rate(0,0,'auto'),null);assert.equal(rate(0,60,'min').value,0);
});
