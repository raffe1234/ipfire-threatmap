// SPDX-FileCopyrightText: 2026 raffe1234
// SPDX-License-Identifier: AGPL-3.0-or-later

const test=require('node:test');
const assert=require('node:assert/strict');
const {groups,filter,details}=require('../web/blocklists.js');
const {mapInboundPeers}=require('../web/map.js');
const a={list:'CIARMY',direction:'inbound',external_peer:'192.0.2.10',location:{country:'SE',asn:64512},destination_port:0,icmp_code:0,time:'2026-12-08T10:00:00Z'};
const b={...a,list:'DSHIELD',direction:'outbound',external_peer:'198.51.100.10',location:null};
test('Blocklist groups are independent of filters and preserve duplicate events',()=>{
 assert.deepEqual(groups([a,a,b],'list'),[['CIARMY',2],['DSHIELD',1]]);
 assert.deepEqual(groups([a,a,b],'asn'),[['AS64512',2],['unknown',1]]);
 assert.deepEqual(groups([a,b],'country'),[['SE',1],['unknown',1]]);
 assert.deepEqual(filter([a,a,b],'dshield','outbound'),[b]);
 assert.deepEqual(filter([a,a,b],'192.0.2','inbound'),[a,a]);
});
test('Blocklist details preserve zero fields, peer direction and action',()=>{
 const d=Object.fromEntries(details(a));assert.equal(d['Destination port'],0);assert.equal(d['ICMP code'],0);assert.equal(d['Source port'],'—');assert.equal(d.Action,'Logged drop');
 assert.equal(Object.fromEntries(details(b)).Direction,'Outbound');
});
test('Blocklist map excludes outgoing, unknown, and non-geolocated peers',()=>{
 assert.deepEqual(mapInboundPeers([a,b,{...a,direction:'unknown'},{...a,location:null},{...a,external_peer:''}]),[a]);
});
