// SPDX-FileCopyrightText: 2026 raffe1234
// SPDX-License-Identifier: AGPL-3.0-or-later

const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const script=fs.readFileSync(require('node:path').join(__dirname,'../web/history.js'),'utf8');
const fields=['country','source','asn','organization','network','port','rule','protocol'];
function fixture(interval='300',source='demo',expanded=null,firewallId=0){
  const nodes=new Map(), calls=[], handlers={}, timers=new Map();let sequence=0;
  const create=()=>({hidden:true,value:'',textContent:'',children:[],style:{},handlers:{},
    append(...children){this.children.push(...children)},replaceChildren(){this.children=[]},setAttribute(){},addEventListener(k,f){this.handlers[k]=f}});
  const el=id=>{if(!nodes.has(id))nodes.set(id,create());return nodes.get(id)};
  const window={threatMapSourceScope:()=>require('../web/preferences.js').sourceScope({source,firewallId}),threatMapPreferences:()=>({read:(s,f,d)=>{assert.equal(s,source);return f==='statisticsInterval'?interval:d;},write(){}}),addEventListener(k,f){handlers[k]=f}};
  if(expanded){window.threatMapOverview={isOpen:f=>expanded.has(f),anyOpen:()=>expanded.size>0,onToggle:fn=>handlers.toggle=fn};}
  const document={hidden:false,getElementById:el,createElement:create,documentElement:{dataset:{source}},addEventListener(k,f){handlers[k]=f}};
  const fetch=(url,options)=>new Promise(resolve=>calls.push({url,options,resolve:data=>resolve({ok:true,json:async()=>data}),fail:()=>resolve({ok:false})}));
  vm.runInNewContext(script,{window,document,fetch,AbortController,setTimeout:(fn,ms)=>{timers.set(++sequence,{fn,ms});return sequence;},clearTimeout:id=>timers.delete(id)});
  const fire=ms=>{const entry=[...timers].find(([,t])=>t.ms===ms);assert.ok(entry,'timer '+ms);timers.delete(entry[0]);entry[1].fn();};
  return {el,calls,handlers,timers,fire,document};
}
const tick=()=>new Promise(resolve=>setImmediate(resolve));
const history=(overrides={})=>({enabled:true,mode:'demo',period:'24h',buckets:[],recent:[],...overrides});
const report=(period='24h',overrides={})=>({enabled:true,mode:'demo',period,from:'2026-01-01T00:00:00Z',to:'2026-01-02T00:00:00Z',stored_in_period:15000,analyzed:10000,distinct_ips:2,distinct_countries:1,unknown_countries:3,groups:Object.fromEntries(fields.map(f=>[f,[{label:'<literal>',count:3}]])),...overrides});

test('statistics start automatically, use source-specific URL, cap and default five-minute interval',async()=>{
  const {el,calls,fire,timers}=fixture();assert.equal(calls.length,1);assert.match(calls[0].url,/\/api\/demo\/history/);
  calls[0].resolve(history());await tick();assert.equal(calls[1].url,'/api/demo/statistics?period=24h');
  calls[1].resolve(report());await tick();
  assert.match(el('period-stats-status').textContent,/do not represent the full period/);
  assert.match(el('period-stats-status').textContent,/Updated/);
  assert.equal(el('period-stats-content').hidden,false);
  assert.equal(el('period-top-country').children[0].children[0].textContent,'<literal>');
  fire(15000);calls[2].resolve(history());await tick();assert.equal(calls.length,3);
  assert.equal([...timers.values()].filter(t=>t.ms===300000).length,1);
  fire(300000);calls[3].resolve(report('24h',{stored_in_period:3,analyzed:3}));await tick();
  assert.match(el('period-stats-status').textContent,/Analyzed all 3 saved packets/);
});
test('period changes and page exit invalidate old results; wrong sources and errors retry',async()=>{
  const {el,calls,handlers,fire}=fixture('30');calls[0].resolve(history());await tick();
  el('history-period').value='1h';el('history-period').handlers.change();assert.equal(calls[1].options.signal.aborted,true);
  calls[1].resolve(report());await tick();assert.equal(el('period-stats-content').hidden,true);
  calls[2].resolve(history({period:'1h'}));await tick();calls[3].resolve(report('1h',{mode:'live'}));await tick();
  assert.match(el('period-stats-status').textContent,/unavailable/);
  fire(30000);calls[4].fail();await tick();assert.equal(el('period-stats-content').hidden,true);
  fire(30000);handlers.pagehide();assert.equal(calls[5].options.signal.aborted,true);
  calls[5].resolve(report('1h'));await tick();assert.equal(el('period-stats-content').hidden,true);
});
test('refresh preserves timestamped snapshot on failure and pauses when hidden',async()=>{
  const {el,calls,handlers,fire,document,timers}=fixture('900','live');calls[0].resolve(history({mode:'live'}));await tick();
  assert.equal(calls[1].url,'/api/live/statistics?period=24h');calls[1].resolve(report('24h',{mode:'live'}));await tick();
  fire(900000);calls[2].fail();await tick();assert.match(el('period-stats-status').textContent,/showing previous snapshot/);assert.equal(el('period-stats-content').hidden,false);
  assert.ok([...timers.values()].some(t=>t.ms===60000));document.hidden=true;handlers.visibilitychange();assert.ok(![...timers.values()].some(t=>t.ms===60000));
  document.hidden=false;handlers.visibilitychange();assert.equal(calls[3].url,'/api/live/history?period=24h');
  document.hidden=true;handlers.visibilitychange();assert.equal(calls[3].options.signal.aborted,true);
  calls[3].resolve(history({mode:'live'}));await tick();assert.equal(calls.length,4);
  assert.match(el('history-status').textContent,/paused/);
});
test('disabled history never starts statistics; history and statistics do not overlap in a view',async()=>{
  const {calls,fire,timers}=fixture('15');calls[0].resolve(history({enabled:false}));await tick();assert.equal(calls.length,1);
  fire(15000);calls[1].resolve(history());await tick();assert.equal(calls.length,3);
  fire(15000);assert.equal(calls.length,3);assert.ok([...timers.values()].some(t=>t.ms===1000));
  calls[2].resolve(report());await tick();fire(1000);assert.equal(calls.length,4);
  // The stats timer expires while history is running; the history completion starts it.
  fire(15000);assert.equal(calls.length,4);calls[3].resolve(history());await tick();assert.equal(calls.length,5);
});

test('closed overview defers history and DNS-only expansion skips rankings',async()=>{
 const open=new Set(),{calls,el,handlers,timers}=fixture('300','demo',open);
 assert.equal(calls.length,0);assert.match(el('history-status').textContent,/paused/);
 open.add('dns');handlers.toggle('dns',true);assert.equal(calls.length,1);
 calls[0].resolve(history());await tick();assert.equal(calls.length,1);
 open.add('ips');handlers.toggle('ips',true);assert.equal(calls.length,2);
 calls[1].resolve(history());await tick();assert.equal(calls.length,3);assert.match(calls[2].url,/statistics/);
 open.delete('ips');handlers.toggle('ips',false);open.delete('dns');handlers.toggle('dns',false);
 assert.equal(calls[2].options.signal.aborted,true);calls[2].resolve(report());await tick();assert.equal(calls.length,3);
 assert.equal(timers.size,0);
});

test('history distinguishes unavailable size from a measured zero',async()=>{
  for(const [bytes,label] of [[undefined,'Unavailable'],[null,'Unavailable'],[0,'0.00 MiB'],[1572864,'1.50 MiB']]){
    const {el,calls}=fixture();
    calls[0].resolve(history({bytes}));await tick();
    assert.equal(el('history-bytes').textContent,label);
  }
});

test('numbered history and rankings reject aggregate or wrong-slot reports',async()=>{
 const {calls,el,fire}=fixture('300','live',null,3);
 assert.equal(calls[0].url,'/api/live/3/history?period=24h');
 calls[0].resolve(history({mode:'live'}));await tick();
 assert.equal(el('history-content').hidden,true);assert.equal(calls.length,1);
 fire(15000);calls[1].resolve(history({mode:'live',firewall_id:3,shared_storage:true}));await tick();
 assert.equal(el('history-content').hidden,false);assert.match(el('history-scope').textContent,/shared Live storage/);
 assert.equal(calls[2].url,'/api/live/3/statistics?period=24h');
 calls[2].resolve(report('24h',{mode:'live',firewall_id:1}));await tick();
 assert.equal(el('period-stats-content').hidden,true);
 fire(60000);calls[3].resolve(report('24h',{mode:'live',firewall_id:3}));await tick();
 assert.equal(el('period-stats-content').hidden,false);
});
