const test=require('node:test');
const assert=require('node:assert/strict');
const {groups,details}=require('../web/ips.js');
test('IPS groups preserve full signature and count distinct alerts',()=>{
 const events=[{signature:'<script> & text'},{signature:'Same prefix A'},{signature:'Same prefix A'},{signature:'Same prefix B'}];
 assert.deepEqual(groups(events,'signature'),[['Same prefix A',2],['<script> & text',1],['Same prefix B',1]]);
});
test('IPS details distinguish zero ICMP code and unknown action',()=>{
 const d=Object.fromEntries(details({time:'2026-12-08T10:00:00Z',icmp_code:0,icmp_type:8,action:'unknown'}));
 assert.equal(d['ICMP code'],0);assert.equal(d['Source port'],'—');assert.equal(d.Action,'Unknown');assert.equal(d['Packet verdict'],'Unavailable');
});

test('IPS peer and country groups preserve missing metadata and priority zero',()=>{
 const e={external_peer:'192.0.2.1',direction:'inbound',location:{country:'SE'},priority:0};
 assert.deepEqual(groups([e,{}],'peer'),[['192.0.2.1',1],['unknown',1]]);
 assert.deepEqual(groups([e,{}],'country'),[['SE',1],['unknown',1]]);
 assert.deepEqual(groups([e],'priority'),[['0',1]]);
 assert.equal(Object.fromEntries(details(e)).Direction,'Inbound');
});
