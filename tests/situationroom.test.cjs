// SPDX-FileCopyrightText: 2026 raffe1234
// SPDX-License-Identifier: AGPL-3.0-or-later
const test=require('node:test'), assert=require('node:assert/strict');
const {densityTracker,recentRows,totals,coveragePercent}=require('../web/situationroom.js');
const {preferences}=require('../web/preferences.js');
test('density tracks actual changes with bounded decay and hysteresis',()=>{
 const t=densityTracker();assert.equal(t.update(0),'Quiet');assert.equal(t.update(1000,3),'Quiet');assert.equal(t.update(2000,3),'Normal');assert.equal(t.update(3000,40),'High Activity');assert.equal(t.update(12000),'High Activity');assert.equal(t.update(13000),'Quiet');t.reset();assert.equal(t.update(14000),'Quiet');
});
test('wallboard feeds omit private addresses and DNS names and keep observed minute zeros',()=>{
 const d={received:5,total:1,events:[{time:'2026-01-01T00:00:00Z',source:'192.0.2.1',rule:'DROP_INPUT',protocol:'TCP',port:'443'}],ips:{total:1,events:[]},blocklists:{total:1,events:[]},dns:{total:1,domain_details:true,client_details:true,events:[{time:'2026-01-01T00:00:00Z',domain:'secret.test',client:'192.0.2.2'}]}};
 assert.equal(totals(d).received,5);assert.doesNotMatch(JSON.stringify(recentRows('matched',d,[])),/192\.0\.2/);assert.doesNotMatch(JSON.stringify(recentRows('dns',d,[])),/secret|192\.0\.2/);
 d.dns.domain_details=d.dns.client_details=false;assert.match(recentRows('dns',d,[{start:'2026-01-01T00:00:00Z',dns:0}])[0][1],/^0 logged/);
});
test('room preferences independent and reset isolated',()=>{const m=new Map(),p=preferences({getItem:k=>m.get(k),setItem:(k,v)=>m.set(k,v),removeItem:k=>m.delete(k)},new Set(['SE','US']));p.write('live','destination','SE');p.write('room-live','destination','US');p.write('room-demo','destination','SE');assert.equal(p.read('live','destination',''),'SE');assert.equal(p.read('room-live','destination',''),'US');p.reset('room-live');assert.equal(p.read('room-live','destination',''),'');assert.equal(p.read('room-demo','destination',''),'SE');});

test("wallboard coverage distinguishes missing observations from partial and complete coverage",()=>{assert.equal(coveragePercent(0,3600),null);assert.equal(coveragePercent(undefined,3600),null);assert.equal(coveragePercent(1800,3600),50);assert.equal(coveragePercent(3600,3600),100);assert.equal(coveragePercent(3601,3600),null);assert.equal(coveragePercent(1,0),null);});
