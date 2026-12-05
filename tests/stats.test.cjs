// SPDX-FileCopyrightText: 2026 raffe1234
// SPDX-License-Identifier: AGPL-3.0-or-later

const {test}=require('node:test');
const assert=require('node:assert/strict');
const {summarize,filterEvents,filterOptions,countryLabel,details}=require('../web/stats.js');
const packet=(source,location,extra={})=>({source,location,time:'2026-12-05T12:00:00Z',rule:'DROP_INPUT',protocol:'TCP',port:'443',...extra});
const pl={country:'PL',country_name:'Poland',asn:64512,organization:'Example',network:'192.0.2.0/24',hostile:false,anycast:false,anonymous_proxy:false};
const rows=[packet('192.0.2.1',pl),packet('192.0.2.1',{...pl,organization:'Older name'},{protocol:'UDP'}),packet('198.51.100.1',{country:'GB',asn:64512,network:'198.51.100.0/24'},{rule:'DROP_HOSTILE',port:'22'}),packet('203.0.113.1',undefined,{protocol:'ICMP',port:''})];
test('empty snapshot has no groups or distinct counts',()=>{
  const s=summarize([]);assert.equal(s.size,0);assert.equal(s.distinctIPs,0);assert.equal(s.distinctCountries,0);assert.equal(s.unknownCountries,0);assert.deepEqual(s.groups.country,[]);
});
test('counts packets, distinct values, unknowns, ASN identity and combined ports',()=>{
  const s=summarize(rows);assert.equal(s.size,4);assert.equal(s.distinctIPs,3);assert.equal(s.distinctCountries,2);assert.equal(s.unknownCountries,1);
  assert.deepEqual(s.groups.country.map(x=>[x.key,x.count]),[['v:PL',2],['v:',1],['v:GB',1]]);
  assert.equal(s.groups.asn[0].label,'AS64512 · Example');assert.equal(s.groups.asn[0].count,3);assert.equal(s.groups.port[0].count,2);assert.equal(s.groups.port[0].key,'v:443');assert.equal(s.groups.network[0].count,2);
  assert.equal(s.groups.rule[0].count,3);assert.match(countryLabel(rows[2]),/United Kingdom \(GB\)/);
});
test('filters combine with AND, preserve order, distinguish all and unknown',()=>{
  assert.deepEqual(filterEvents(rows,{country:'v:PL',protocol:'v:UDP',port:'v:443'}),[rows[1]]);
  assert.deepEqual(filterEvents(rows,{country:'v:',port:'v:'}),[rows[3]]);
  assert.deepEqual(filterEvents(rows,{country:'v:SE'}),[]);assert.deepEqual(filterEvents(rows,{}),rows);
});
test('new snapshot replaces prior groups without accumulating history',()=>{
  const events=Array.from({length:100},(_,i)=>packet('192.0.2.'+(i+1),pl));
  const s=summarize(events);assert.equal(s.distinctIPs,100);assert.equal(s.groups.country[0].count,100);
  const next=summarize([packet('198.51.100.1',undefined),...events.slice(0,99)]);assert.equal(next.size,100);assert.equal(next.groups.country[0].count,99);assert.equal(next.unknownCountries,1);
  assert.ok(!next.groups.source.some(x=>x.key==='v:192.0.2.100'));assert.equal(s.groups.country[0].count,100);
});
test('details distinguish GeoIP flag from firewall rule and missing metadata',()=>{
  const known=Object.fromEntries(details(rows[0]));assert.equal(known['GeoIP hostile flag'],'No');assert.equal(known['Firewall rule'],'DROP_INPUT');assert.equal(known['Network prefix'],'192.0.2.0/24');
  const missing=Object.fromEntries(details(rows[3]));assert.equal(missing['GeoIP hostile flag'],'Unknown');assert.equal(missing['Destination port'],'—');assert.equal(missing['ASN'],'Unknown');
});

test('filter choices preserve an evicted value without duplicating its suffix',()=>{
  const protocol=summarize(rows).groups.protocol;
  assert.deepEqual(filterOptions(protocol,'v:UDP').find(x=>x[0]==='v:UDP'),['v:UDP','UDP']);
  const noUDP=summarize([rows[0]]).groups.protocol;
  assert.deepEqual(filterOptions(noUDP,'v:UDP','UDP').at(-1),['v:UDP','UDP (not in buffer)']);
  assert.deepEqual(filterOptions(noUDP,'v:UDP','UDP (not in buffer)').at(-1),['v:UDP','UDP (not in buffer)']);
  assert.deepEqual(filterOptions(protocol,'v:UDP','UDP (not in buffer)').find(x=>x[0]==='v:UDP'),['v:UDP','UDP']);
});
test('special unknown country codes are not distinct countries',()=>{
  const s=summarize(['XX','ZZ','XD'].map(code=>packet('192.0.2.1',{country:code})));
  assert.equal(s.distinctCountries,0);assert.equal(s.unknownCountries,3);
});
