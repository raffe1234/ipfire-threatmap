// SPDX-FileCopyrightText: 2026 raffe1234
// SPDX-License-Identifier: AGPL-3.0-or-later
const test=require('node:test'), assert=require('node:assert/strict');
const {rate}=require('../web/activity.js');
test('rates are based on observed seconds, distinguish no data from zero',()=>{
 assert.equal(rate(0,0,'auto'),null);assert.equal(rate(0,3600,'auto').value,0);
 assert.equal(rate(180,60,'auto').unit,'sec');assert.equal(rate(10,60,'auto').unit,'min');
 assert.equal(rate(2,3600,'auto').unit,'hour');assert.equal(rate(1,604800,'auto').unit,'day');
 assert.equal(rate(1,604800,'sec').text,'<0.01');assert.equal(rate(120,60,'hour').value,7200);
});
test('automatic units use hysteresis around thresholds',()=>{
 assert.equal(rate(61,60,'auto','min').unit,'min');assert.equal(rate(70,60,'auto','min').unit,'sec');
 assert.equal(rate(54,60,'auto','sec').unit,'sec');assert.equal(rate(50,60,'auto','sec').unit,'min');
 assert.equal(rate(62,3600,'auto','hour').unit,'hour');assert.equal(rate(70,3600,'auto','hour').unit,'min');
});
test('activity dashboards read Settings without duplicate controls and keep missing coverage distinct from zero',async()=>{
 const vm=require('node:vm'),fs=require('node:fs');
 const html=fs.readFileSync('web/index.html','utf8');
 assert.doesNotMatch(html,/id="activity-(period|unit|period-label|settings)"/);
 const ids=new Set([...html.matchAll(/\bid="([^"]+)"/g)].map(m=>m[1]));
 const {preferences}=require('../web/preferences.js');const data=new Map();
 const p=preferences({getItem:k=>data.get(k),setItem:(k,v)=>data.set(k,v),removeItem:k=>data.delete(k)},new Set());
 p.write('live','activityPeriod','7d');p.write('live','rateUnit','hour');
 p.write('demo','activityPeriod','1h');p.write('demo','rateUnit','auto');
 for(const [source,firewallId] of [['live',0],['live',3],['demo',0]]){
  const elements=new Map(),requests=[];let nextRefresh;
  const node=()=>({children:[],textContent:'',style:{},append(n){this.children.push(n)},replaceChildren(){this.children=[]},setAttribute(k,v){this[k]=v}});
  const el=id=>{assert.ok(ids.has(id),'Unknown element '+id);if(!elements.has(id))elements.set(id,node());return elements.get(id)};
  const document={documentElement:{dataset:{source}},getElementById:el,createElement:node,addEventListener(){},hidden:false};
  const period=source==='live'?'7d':'1h',requested=source==='live'?604800:3600;
  let payload={mode:source,firewall_id:firewallId,period,observed_seconds:60,requested_seconds:requested,received:120,matched:0,last_minute:{observed_seconds:60,received:120,matched:0},buckets:[{start:'2026-12-07T10:00:00Z',observed_seconds:0,received:0,matched:0},{start:'2026-12-07T10:05:00Z',observed_seconds:60,received:120,matched:0}],persistent:false,to:'2026-12-07T10:10:00Z'};
  const window={threatMapSourceScope:()=>require('../web/preferences.js').sourceScope({source,firewallId}),threatMapPreferences:()=>({read:p.read}),addEventListener(){}};
  const fetch=async path=>{requests.push(path);return {ok:true,json:async()=>payload}};
  vm.runInNewContext(fs.readFileSync('web/activity.js','utf8'),{document,window,fetch,AbortController,setTimeout:(fn,delay)=>{if(delay===15000)nextRefresh=fn;return 1},clearTimeout(){},Date});
  await new Promise(resolve=>setImmediate(resolve));
  assert.deepEqual(requests,['/api/'+source+(firewallId?'/'+firewallId:'')+'/activity?period='+period]);
  assert.ok(el('activity-coverage').textContent.startsWith((source==='live'?'Last 7 days':'Last hour')+' · '));
  assert.equal(el('activity-received-rate').textContent,source==='live'?(7200).toLocaleString()+' / hour':'2 / second');
  assert.equal(el('activity-matched-total').textContent,'0');assert.match(el('activity-coverage').textContent,/minutes observed/);assert.match(el('activity-received-trend').children[0].className,/missing/);
  if(firewallId){
    const original=payload;payload={...payload,firewall_id:1};await nextRefresh();
    assert.match(el('activity-coverage').textContent,/temporarily unavailable/);
    payload=original;
  }
  payload={...payload,observed_seconds:0,last_minute:{observed_seconds:0}};await nextRefresh();
  assert.equal(el('activity-received-rate').textContent,'—');assert.equal(el('activity-matched-total').textContent,'—');assert.match(el('activity-coverage').textContent,/No completed/);
  assert.ok(el('activity-coverage').textContent.startsWith((source==='live'?'Last 7 days':'Last hour')+' · '));
 }
});
test('activity preferences are source-specific and reset independently',()=>{
 const {preferences}=require('../web/preferences.js');const data=new Map();const p=preferences({getItem:k=>data.get(k),setItem:(k,v)=>data.set(k,v),removeItem:k=>data.delete(k)},new Set());
 assert.ok(p.write('live','activityPeriod','7d'));assert.ok(p.write('demo','rateUnit','sec'));assert.equal(p.read('demo','activityPeriod','1h'),'1h');assert.equal(p.write('live','activityPeriod','30d'),false);assert.equal(p.write('demo','rateUnit','year'),false);p.reset('live');assert.equal(p.read('live','activityPeriod','1h'),'1h');assert.equal(p.read('demo','rateUnit','auto'),'sec');
});

test('Tactical requests optional aligned Watch Ring from the same source and refreshes near a boundary',async()=>{
 const vm=require('node:vm'),fs=require('node:fs'),requests=[],delays=[],nodes=new Map();
 const make=()=>({children:[],textContent:'',style:{},append(n){this.children.push(n)},replaceChildren(){this.children=[]},setAttribute(){}});
 const doc={documentElement:{dataset:{source:'demo',view:'situationroom'}},getElementById(id){if(!nodes.has(id))nodes.set(id,make());return nodes.get(id)},createElement:make,addEventListener(){},hidden:false};
 const win={threatMapSourceScope:()=>({prefix:'/api/demo',matches:d=>!d.firewall_id}),threatMapPreferences:()=>({read:(scope,field,def)=>field==='feel'?'tactical':field==='activityPeriod'?'24h':def}),addEventListener(){}};
 const zero={received:0,matched:0,ips:0,blocklists:0,dns:0,observed_seconds:0,protection_observed_seconds:0,dns_observed_seconds:0};
 const report={...zero,mode:'demo',period:'24h',requested_seconds:86400,last_minute:zero,buckets:[{...zero,start:'2026-12-21T14:29:00Z'}],to:'2026-12-22T14:29:00Z',watch:{to:'2026-12-22T14:25:00Z',as_of:'2026-12-22T14:29:56Z'}};
 vm.runInNewContext(fs.readFileSync('web/activity.js','utf8'),{document:doc,window:win,fetch:async path=>{requests.push(path);return {ok:true,json:async()=>report}},AbortController,setTimeout:(fn,delay)=>{delays.push(delay);return 1},clearTimeout(){},Date});
 await new Promise(resolve=>setImmediate(resolve));
 assert.deepEqual(requests,['/api/demo/activity?period=24h&watch=1']);
 assert.ok(delays.includes(5200));assert.ok(doc.getElementById('activity-coverage').textContent.startsWith('Last 24 hours'));
});

test('Living Canopy requests minute detail only for last-hour reports with unchanged source scope',async()=>{
 const vm=require('node:vm'),fs=require('node:fs');
 for(const [source,view,feel,period,suffix] of [
  ['demo','situationroom','threat-tree','1h','&resolution=minute'],
  ['live','situationroom','threat-tree','1h','&resolution=minute'],
  ['demo','situationroom','threat-tree','24h',''],
  ['demo','situationroom','nexus','1h',''],
  ['live','overview','threat-tree','1h','']
 ]){
  const requests=[],nodes=new Map();
  const make=()=>({children:[],textContent:'',style:{},append(n){this.children.push(n)},replaceChildren(){this.children=[]},setAttribute(){}});
  const document={documentElement:{dataset:{source,view}},getElementById(id){if(!nodes.has(id))nodes.set(id,make());return nodes.get(id)},createElement:make,addEventListener(){},hidden:false};
  const window={threatMapSourceScope:()=>({prefix:'/api/'+source,matches:()=>true}),threatMapPreferences:()=>({read:(scope,field,def)=>field==='feel'?feel:field==='activityPeriod'?period:def}),addEventListener(){}};
  vm.runInNewContext(fs.readFileSync('web/activity.js','utf8'),{document,window,fetch:async path=>{requests.push(path);return {ok:false}},AbortController,setTimeout:()=>1,clearTimeout(){},Date});
  await new Promise(resolve=>setImmediate(resolve));
  assert.deepEqual(requests,['/api/'+source+'/activity?period='+period+suffix]);
 }
});
