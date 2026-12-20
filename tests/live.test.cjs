// SPDX-FileCopyrightText: 2026 raffe1234
// SPDX-License-Identifier: AGPL-3.0-or-later

const {test}=require('node:test');
const assert=require('node:assert/strict');
const {startLive}=require('../web/live.js');

class FakeSource {
  constructor(url){this.url=url;this.readyState=0;FakeSource.instance=this;}
  addEventListener(name,fn){assert.equal(name,'snapshot-v1');this.receive=fn;}
  open(){this.readyState=1;this.onopen();}
  send(data){this.receive({data:JSON.stringify(data)});}
  error(state){this.readyState=state;this.onerror();}
  close(){this.readyState=2;this.closed=true;}
}
const snap=(total,events=[],received=total)=>({total,received,events});
function setup(EventSource=FakeSource,fetch=()=>{throw Error('unexpected fetch')}){
  const updates=[],statuses=[],timers=new Map();let id=0;
  const stop=startLive({EventSource,fetch,schedule:(fn,delay)=>{timers.set(++id,{fn,delay});return id;},cancel:i=>timers.delete(i),apply:(data,meta)=>updates.push({data,...meta}),status:s=>statuses.push(s)});
  return {stop,updates,statuses,timers};
}

test('initial snapshot, duplicate packets, counters and burst use sequence positions',()=>{
  const {stop,updates,statuses,timers}=setup();const s=FakeSource.instance;
  assert.equal(s.url,'/api/stream');s.open();
  const packet={time:'same',source:'192.0.2.1'};
  s.send(snap(1,[packet]));assert.equal(updates.at(-1).reset,true);assert.deepEqual(updates.at(-1).fresh,[]);
  s.send(snap(2,[packet,packet]));assert.deepEqual(updates.at(-1).fresh,[packet]);
  s.send(snap(2,[packet,packet],3));assert.equal(updates.at(-1).changed,false);assert.deepEqual(updates.at(-1).fresh,[]);
  const recent=Array.from({length:100},(_,i)=>({port:i}));s.send(snap(150,recent));assert.deepEqual(updates.at(-1).fresh,recent.slice().reverse());
  assert.equal(statuses.at(-1),'Live · Connected');assert.equal(timers.size,0);
  stop();assert.equal(s.closed,true);
});

test('native reconnect and server restart establish a baseline without replay',()=>{
  const {stop,updates,statuses}=setup();const s=FakeSource.instance;s.open();s.send(snap(10,[{}]));
  s.error(0);assert.equal(statuses.at(-1),'Reconnecting…');s.open();s.send(snap(20,[{}]));assert.equal(updates.at(-1).reset,true);assert.deepEqual(updates.at(-1).fresh,[]);
  s.send(snap(0));assert.equal(updates.at(-1).reset,true);assert.match(statuses.at(-1),/Waiting for IPFire logs/);
  stop();
});

test('terminal SSE error switches to one polling loop and cleanup stops it',async()=>{
  let requests=0;
  const fetch=async(url)=>{assert.equal(url,'/api/events');requests++;return {ok:true,json:async()=>snap(4,[{}])};};
  const {stop,updates,statuses,timers}=setup(FakeSource,fetch);const s=FakeSource.instance;s.open();s.send(snap(2,[{}]));s.error(2);
  await new Promise(setImmediate);assert.equal(s.closed,true);assert.equal(requests,1);assert.equal(updates.at(-1).reset,true);assert.equal(statuses.at(-1),'Polling fallback');
  assert.equal(timers.size,1);assert.equal([...timers.values()][0].delay,2000);stop();assert.equal(timers.size,0);
});

test('unsupported SSE falls back and aborts in-flight polling on cleanup',async()=>{
  let signal;
  const fetch=async(url,options)=>{signal=options.signal;return new Promise((resolve,reject)=>signal.addEventListener('abort',()=>reject(Error('aborted')),{once:true}));};
  const {stop,timers}=setup(null,fetch);assert.equal(signal.aborted,false);stop();assert.equal(signal.aborted,true);
  await new Promise(setImmediate);assert.equal(timers.size,0);
});

test('invalid live snapshot resets the next valid baseline',()=>{
  const {stop,updates,statuses}=setup();const s=FakeSource.instance;s.open();s.send(snap(1,[{}]));
  s.receive({data:'not json'});assert.match(statuses.at(-1),/Invalid live snapshot/);
  s.send(snap(2,[{},{}]));assert.equal(updates.at(-1).reset,true);assert.deepEqual(updates.at(-1).fresh,[]);stop();
});

test('demo state updates and generation resets are recognized even after counters catch up',()=>{
  const {stop,updates,statuses}=setup();const s=FakeSource.instance;s.open();
  const demo=(total,generation,paused=false)=>({...snap(total,[{}]),demo:{generation,paused,speed:'normal'}});
  s.send(demo(2,0));assert.equal(statuses.at(-1),'Live · Connected · Demo running');
  s.send(demo(2,0,true));assert.equal(updates.at(-1).changed,false);assert.match(statuses.at(-1),/Demo paused/);
  s.send(demo(4,1));assert.equal(updates.at(-1).reset,true);assert.deepEqual(updates.at(-1).fresh,[]);
  s.send(snap(5,[{}]));assert.equal(updates.at(-1).reset,true);stop();
});

test('explicit demo endpoint rejects live snapshots and restart establishes baseline',()=>{
  const updates=[],statuses=[];
  const stop=startLive({EventSource:FakeSource,fetch:()=>{},schedule:setTimeout,cancel:clearTimeout,apply:(data,meta)=>updates.push(meta),status:s=>statuses.push(s),sourceName:'demo'});
  const s=FakeSource.instance;assert.equal(s.url,'/api/demo/stream');s.open();s.send(snap(1,[{}]));assert.equal(updates.length,0);
  s.send({...snap(1,[{}]),session:'first',demo:{generation:0}});assert.equal(updates.at(-1).reset,true);
  s.send({...snap(3,[{},{}]),session:'second',demo:{generation:0}});assert.equal(updates.at(-1).reset,true);assert.deepEqual(updates.at(-1).fresh,[]);stop();
});

test('IPS-only updates use separate counter, preserve duplicate alerts and do not replay on reconnect/reset',()=>{
 const {stop,updates}=setup();const s=FakeSource.instance;s.open();
 const alert={sid:1,direction:'inbound'};
 const withIPS=(n,events)=>({...snap(0,[],n),ips:{total:n,events}});
 s.send(withIPS(1,[alert]));assert.deepEqual(updates.at(-1).freshIPS,[]);
 s.send(withIPS(3,[alert,alert,alert]));assert.equal(updates.at(-1).changed,false);assert.equal(updates.at(-1).ipsChanged,true);assert.deepEqual(updates.at(-1).freshIPS,[alert,alert]);
 s.send(withIPS(3,[alert,alert,alert]));assert.equal(updates.at(-1).ipsChanged,false);
 s.error(0);s.open();s.send(withIPS(4,[alert]));assert.deepEqual(updates.at(-1).freshIPS,[]);
 s.send(withIPS(0,[]));assert.equal(updates.at(-1).reset,true);stop();
});

test('Blocklist-only updates preserve duplicate logs and do not replay on reconnect/reset',()=>{
 const {stop,updates}=setup();const s=FakeSource.instance;s.open();
 const drop={list:'DSHIELD',direction:'inbound'};
 const withDrops=(n,events)=>({...snap(0,[],n),blocklists:{total:n,events}});
 s.send(withDrops(1,[drop]));assert.deepEqual(updates.at(-1).freshBlocklists,[]);
 s.send(withDrops(3,[drop,drop,drop]));assert.equal(updates.at(-1).changed,false);assert.equal(updates.at(-1).blocklistsChanged,true);assert.deepEqual(updates.at(-1).freshBlocklists,[drop,drop]);
 s.send(withDrops(3,[drop,drop,drop]));assert.equal(updates.at(-1).blocklistsChanged,false);
 s.error(0);s.open();s.send(withDrops(4,[drop]));assert.deepEqual(updates.at(-1).freshBlocklists,[]);
 s.send(withDrops(0,[]));assert.equal(updates.at(-1).reset,true);stop();
});

test('DNS-only aggregate hits coalesce and never replay on baseline, duplicate, session or generation reset',()=>{
 const {stop,updates}=setup();const s=FakeSource.instance;s.open();
 const dns=(n,session='one',demo)=>({...snap(0,[],n),session,demo,dns:{total:n,events:[],domain_details:false,client_details:false}});
 const send=(data,expected)=>{s.send(data);assert.equal(updates.at(-1).freshDNS,expected);};
 send(dns(10),false);send(dns(11),true);assert.equal(updates.at(-1).changed,false);
 send(dns(900),true);send(dns(900),false);
 s.error(0);s.open();send(dns(901),false);send(dns(902),true);
 send(dns(1000,'two'),false);send(dns(1,'two'),false);send(dns(2,'two'),true);
 send(dns(20,'demo',{generation:1}),false);send(dns(21,'demo',{generation:1}),true);
 send(dns(30,'demo',{generation:2}),false);send(dns(31,'demo',{generation:2}),true);
 stop();
});

test('DNS signal works with details and rejects invalid or missing snapshots without replay',()=>{
 const {stop,updates}=setup();const s=FakeSource.instance;s.open();
 const dns=n=>({...snap(0,[],n),dns:{total:n,events:[{domain:'a.test',client:'192.0.2.1'}],domain_details:true,client_details:true}});
 s.send(dns(1));s.send(dns(2));assert.equal(updates.at(-1).freshDNS,true);
 s.send({...dns(3),dns:{...dns(3).dns,total:-1}});s.send(dns(4));assert.equal(updates.at(-1).freshDNS,false);
 s.send(snap(0,[],4));s.send(dns(5));assert.equal(updates.at(-1).freshDNS,false);
 s.send(dns(6));assert.equal(updates.at(-1).freshDNS,true);stop();
});

test('DNS polling fallback derives new hits only after a baseline',async()=>{
 let n=10;
 const {stop,updates,timers}=setup(null,async()=>({ok:true,json:async()=>({...snap(0,[],n),dns:{total:n,events:[],domain_details:false,client_details:false}})}));
 await new Promise(setImmediate);assert.equal(updates.at(-1).freshDNS,false);
 n=100;[...timers.values()].find(t=>t.delay===2000).fn();await new Promise(setImmediate);assert.equal(updates.at(-1).freshDNS,true);stop();
});

test('numbered SSE and polling stay on the selected firewall and reject mixed snapshots',async()=>{
 const scope=require('../web/preferences.js').sourceScope({source:'live',firewallId:3});
 const updates=[],urls=[],statuses=[];
 const stop=startLive({EventSource:FakeSource,fetch:async url=>{urls.push(url);return {ok:true,json:async()=>({...snap(1,[{firewall_id:3}]),firewall_id:3})}},schedule:setTimeout,cancel:clearTimeout,apply:d=>updates.push(d),status:s=>statuses.push(s),sourceName:'live',scope});
 try{
   const s=FakeSource.instance;assert.equal(s.url,'/api/live/3/stream');s.open();
   s.send(snap(1,[{}]));assert.equal(updates.length,0);
   s.send({...snap(1,[{firewall_id:1}]),firewall_id:3});assert.equal(updates.length,0);
   s.send({...snap(1,[{firewall_id:3}]),firewall_id:3,ips:{total:1,events:[{firewall_id:1}]}});assert.equal(updates.length,0);
   s.send({...snap(1,[{firewall_id:3}]),firewall_id:3});assert.equal(updates.length,1);
   s.error(2);await new Promise(setImmediate);assert.deepEqual(urls,['/api/live/3/events']);assert.equal(updates.length,2);
 }finally{stop()}
});
