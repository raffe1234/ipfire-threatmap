// SPDX-FileCopyrightText: 2026 raffe1234
// SPDX-License-Identifier: AGPL-3.0-or-later
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const {preferences,rotationConfig,rotationStep,rotationURL}=require('../web/preferences.js');
const {editor,scheduler,start,takeHandoff}=require('../web/display-rotation.js');
const feel=[{id:'tactical',minutes:1},{id:'sentinel',minutes:15}],profiles=[{id:'night',minutes:5},{id:'day',minutes:10},{id:'wall',minutes:30}];
const config=mode=>({mode,feel,profiles});
const dataset={view:'situationroom',source:'live',firewallId:'2'};
const params=url=>new URL(url,'http://lan').searchParams;
function fixture(){
  const data=new Map(),storage={getItem:k=>data.get(k),setItem:(k,v)=>data.set(k,v),removeItem:k=>data.delete(k)};
  return {data,storage,p:preferences(storage,new Set(['SE','FI']))};
}
test('rotations are validated, limited, source-local and excluded from profile snapshots',()=>{
  const {p,data}=fixture();
  assert.equal(p.readRotation('room-live').mode,'off');
  p.writeRotation('room-live',config('profiles'));
  p.writeRotation('room-demo',config('feel'));
  assert.deepEqual(p.readRotation('room-live'),config('profiles'));
  assert.deepEqual(p.readRotation('room-demo'),config('feel'));
  p.write('room-live','feel','tactical');
  assert.equal(p.write('room-live','feel','rotation-profiles'),false);
  assert.equal(p.snapshot('live').situationroom.feel,'tactical');
  assert.equal(Object.keys(p.snapshot('live').situationroom).includes('rotation'),false);
  p.reset('room-live');assert.equal(p.readRotation('room-live').mode,'off');assert.equal(p.readRotation('room-demo').mode,'feel');
  data.set('ipfire-threatmap.v1.room-live.rotation','x'.repeat(4097));assert.equal(p.readRotation('room-live').mode,'off');
  assert.throws(()=>p.readRotation('general'));
  assert.deepEqual(rotationConfig({mode:'profiles',feel:[...feel,{id:'tactical',minutes:5},{id:'unknown',minutes:5}],profiles:[{id:'a\n',minutes:5},{id:'../secret',minutes:5},{id:'valid',minutes:0},{id:'valid',minutes:60}]}),{mode:'profiles',feel,profiles:[{id:'valid',minutes:60}]});
  assert.deepEqual(rotationConfig({mode:'profiles',profiles:Array(33).fill(profiles[0])}).profiles,[]);
});
test('backend profile and rotation Feel allowlist matches the browser choices',()=>{
  const {p}=fixture();
  const go=fs.readFileSync('cmd/threatmap/display_profiles.go','utf8');
  const match=go.match(/"feel": "([^"]+)"/);
  assert.ok(match,'server Feel allowlist missing');
  assert.deepEqual(match[1].split(' ').sort(),p.feelChoices.map(([id])=>id).sort());
});
test('all supported Feels, including Living Canopy, survive ordered and shuffled rotations',()=>{
  const {p}=fixture(),rows=p.feelChoices.map(([id])=>({id,minutes:1}));
  for(const shuffle of [false,true]){
    const cfg=rotationConfig({mode:'feel',feel:rows,feelOptions:{shuffle,transition:'direct'}});
    assert.equal(cfg.feel.length,rows.length);
    let query=new URLSearchParams(),seen=[];
    const random=()=>0.42;
    for(let i=0;i<rows.length;i++){
      const state=rotationStep(cfg,dataset,query,random);
      seen.push(state.entry.id);
      query=params(rotationURL('2',cfg,state.entry.id,state.order,undefined,random,'tv'));
      assert.equal(query.get('rotation'),'tv');
    }
    assert.deepEqual(shuffle?seen.sort():seen,shuffle?rows.map(r=>r.id).sort():rows.map(r=>r.id));
  }
});
test('Feel steps follow order and wrap, preserving exact source',()=>{
  for(const source of ['0','2','10','demo']){
    const first=rotationStep(config('feel'),dataset,new URLSearchParams());
    assert.deepEqual(first.entry,feel[0]);
    const url=rotationURL(source,config('feel'),first.entry.id);
    assert.equal(params(url).get('source'),source);assert.equal(params(url).get('view'),'situationroom');
    const second=rotationStep(config('feel'),dataset,params(url));
    assert.deepEqual(second.entry,feel[1]);
    assert.equal(params(rotationURL(source,config('feel'),second.entry.id)).get('rotation-feel'),'tactical');
  }
  assert.equal(rotationStep({...config('feel'),feel:[feel[0]]},dataset,new URLSearchParams()).entry,null);
  assert.equal(rotationStep(config('feel'),{...dataset,view:'dashboard'},new URLSearchParams()).entry,null);
  assert.equal(rotationStep(config('feel'),{...dataset,displayProfile:'night'},new URLSearchParams()).entry,null);
});
test('profile rotation accepts only matching playlist response, skips missing entries and stops with fewer than two',()=>{
  const cfg=config('profiles');
  assert.equal(rotationStep(cfg,dataset,new URLSearchParams()).pending,true);
  const first=params(rotationURL('demo',cfg));
  assert.equal(first.get('rotation-profiles'),'night,day,wall');
  const actual=rotationStep(cfg,{...dataset,rotationResult:'ready',displayProfile:'day'},first);
  assert.equal(actual.profile,true);assert.equal(actual.entry.id,'day');
  assert.equal(params(rotationURL('demo',cfg,actual.entry.id)).get('rotation-profiles'),'wall,night,day');
  const failed=rotationStep(cfg,{...dataset,rotationResult:'unavailable'},first);
  assert.equal(failed.pending,false);assert.equal(failed.entry,null);assert.match(failed.message,/at least two available/);
  assert.equal(rotationStep(cfg,{...dataset,displayProfile:'night'},first).pending,false);
  assert.equal(rotationStep(cfg,{...dataset,rotationResult:'ready',displayProfile:'night'},params('/?rotation-profiles=night,wall,day')).pending,true);
  assert.equal(rotationStep(config('off'),{...dataset,rotationResult:'ready',displayProfile:'night'},first).profile,false);
});
test('actual preferences bootstrap isolates rotation steps, including ordinary direct profile links',()=>{
  const {p,storage,data}=fixture();
  p.writeRotation('room-live',config('feel'));p.write('room-live','destination','SE');p.write('room-live','skin','winter');
  p.write('room-live','feel','command-center');
  const source=fs.readFileSync('web/preferences.js','utf8');
  function boot(extra,query){
    const document={documentElement:{dataset:{...dataset,...extra}}};
    const window={matchMedia:()=>({matches:false})};
    vm.runInNewContext(source,{document,window,localStorage:storage,location:{search:query,protocol:'http:'},URLSearchParams,threatMapWorld:[['SE'],['FI']]});
    return window;
  }
  const rotating=boot({},'?rotation-feel=sentinel');
  const prefs=rotating.threatMapPreferences();
  assert.equal(prefs.read('room-live','feel',''),'sentinel');assert.equal(prefs.read('room-live','skin',''),'winter');
  assert.equal(prefs.read('room-live','destination',''),'SE');
  prefs.write('room-live','destination','FI');assert.equal(p.read('room-live','destination',''),'SE');
  assert.equal(p.read('room-live','feel',''),'command-center');
  p.writeRotation('room-live',config('profiles'));
  const snapshot=JSON.stringify({general:{theme:'light'},situationroom:{feel:'tactical',destination:'FI',skin:'aurora'}});
  const direct=boot({displayProfile:'night',displayPreferences:snapshot},'?settings=night');
  assert.equal(direct.threatMapRotationState.entry,null);assert.equal(direct.threatMapPreferences().read('room-live','destination',''),'FI');
  const profile=boot({rotationResult:'ready',displayProfile:'day',displayPreferences:snapshot},'?rotation-profiles=night,day,wall');
  assert.equal(profile.threatMapPreferences().read('general','theme',''),'light');
  assert.equal(profile.threatMapPreferences().read('room-live','destination',''),'FI');
  p.writeRotation('room-live',config('off'));
  const ignored=boot({rotationResult:'ready',displayProfile:'day',displayPreferences:snapshot},'?rotation-profiles=night,day,wall');
  assert.equal(ignored.threatMapPreferences().read('room-live','destination',''),'SE');
  assert.equal(data.get('ipfire-threatmap.v1.room-live.feel'),'command-center');
});
function clock(){
  let time=0,id=0;const timers=new Map();
  function events(obj){const handlers=new Map();return Object.assign(obj,{fire(name){handlers.get(name)?.();},addEventListener(name,fn){handlers.set(name,fn);}});}
  const win=events({performance:{now:()=>time},setTimeout(fn,delay){timers.set(++id,{fn,at:time+delay});return id;},clearTimeout:id=>timers.delete(id)});
  const doc=events({hidden:false,fullscreenElement:null});
  function tick(ms){
    const end=time+ms;
    for(const [id,timer] of [...timers])if(timer.at<=end){time=timer.at;timers.delete(id);timer.fn();}
    time=end;
  }
  return {win,doc,timers,tick};
}
test('scheduler pauses and resumes remaining visible time, with no catch-up or extra timers',()=>{
  const {win,doc,timers,tick}=clock();let count=0;
  const timer=scheduler({win,doc,delay:60000,advance:()=>count++});
  tick(10000);doc.hidden=true;doc.fire('visibilitychange');assert.equal(timers.size,0);
  tick(3600000);doc.hidden=false;doc.fire('visibilitychange');assert.equal(timers.size,1);
  tick(10000);doc.fullscreenElement={};doc.fire('fullscreenchange');tick(80000);assert.equal(count,0);
  doc.fullscreenElement=null;doc.fire('fullscreenchange');tick(10000);timer.protection(true);tick(80000);assert.equal(count,0);
  timer.protection(false);tick(10000);win.fire('pagehide');tick(80000);assert.equal(count,0);
  win.fire('pageshow');tick(19999);assert.equal(count,0);tick(1);assert.equal(count,1);
  tick(300000);doc.fire('visibilitychange');assert.equal(timers.size,0);assert.equal(count,1);
});
test('navigation replaces history, pins source, saves screen protection once and manual reload uses clean URL',()=>{
  const {win,doc,tick}=clock(),status={},data=new Map(),replaced=[],clean=[];
  const path='/?view=situationroom&source=2&rotation-feel=tactical',url=new URL(path,'http://lan');
  Object.assign(win,{location:{href:url.href,pathname:url.pathname,search:url.search,replace:path=>replaced.push(path)},history:{replaceState:(state,title,path)=>clean.push(path)},sessionStorage:{getItem:k=>data.get(k),setItem:(k,v)=>data.set(k,v),removeItem:k=>data.delete(k)}});
  doc.getElementById=()=>status;
  const state={entry:feel[0],url:after=>rotationURL('2',config('feel'),after),captureProtection:()=>({idle:45000})};
  start(win,doc,state);assert.deepEqual(clean,['/?view=situationroom&source=2']);
  tick(60000);assert.equal(replaced.length,1);assert.equal(params(replaced[0]).get('rotation-feel'),'sentinel');
  win.location.search=new URL(replaced[0],'http://lan').search;
  assert.deepEqual(takeHandoff(win),{idle:45000});assert.equal(takeHandoff(win),null);
});
test('editor handles checkboxes, individual durations, order and profile availability',async()=>{
  const {p}=fixture();
  function node(tag){return {tag,children:[],handlers:{},append(...nodes){this.children.push(...nodes)},replaceChildren(){this.children=[]},addEventListener(k,v){this.handlers[k]=v},setAttribute(){},focus(){}};}
  const doc={createElement:node,createTextNode:v=>v},panel=node('div');
  let items=[],calls=0;
  const edit=editor({doc,prefs:p,scope:'room-live',panel,onSave:ok=>assert.equal(ok,true),fetchProfiles:async()=>{calls++;return {ok:true,json:async()=>items};}});
  const rows=()=>panel.children.filter(n=>n.className==='rotation-row');
  const check=(row,value)=>{const box=row.children[0].children[0];box.checked=value;box.handlers.change();};
  edit.activate(true);assert.equal(panel.hidden,true);
  edit.mode('feel');assert.equal(calls,0);assert.equal(rows().length,7);
  check(rows()[3],true);check(rows()[3],true);
  assert.equal(p.readRotation('room-live').feel.length,2);
  const duration=rows()[0].children[1];duration.value='15';duration.handlers.change();
  rows()[1].children[2].children[0].handlers.click();
  assert.deepEqual(p.readRotation('room-live').feel.map(r=>r.minutes),[5,15]);
  edit.mode('profiles');await new Promise(setImmediate);assert.equal(calls,1);assert.equal(rows().length,0);
  assert.ok(panel.children.some(n=>n.textContent?.includes('Create at least two')));
  items=[{id:'night'},{id:'day'}];panel.children[2].children[2].handlers.click();await new Promise(setImmediate);
  check(rows()[0],true);check(rows()[1],true);assert.equal(p.readRotation('room-live').profiles.length,2);
  edit.mode('feel');assert.equal(p.readRotation('room-live').feel.length,2);edit.mode('off');assert.equal(panel.hidden,true);
});

test('shuffle retains manual order and uses complete non-repeating rounds',()=>{
  const {p}=fixture(),cfg={...config('feel'),feelOptions:{shuffle:true,transition:'dramatic'}};
  cfg.feel=[...feel,{id:'command-center',minutes:2},{id:'security-operations',minutes:5}];
  p.writeRotation('room-live',cfg);assert.deepEqual(p.readRotation('room-live'),cfg);
  assert.deepEqual(p.rotationOptions(cfg),{shuffle:true,transition:'dramatic'});
  const random=()=>0.5;
  let state=rotationStep(cfg,dataset,new URLSearchParams(),random),seen=[];
  for(let i=0;i<12;i++){
    seen.push(state.entry.id);
    const query=params(rotationURL('2',cfg,state.entry.id,state.order,state.available,random));
    state=rotationStep(cfg,dataset,query,random);
  }
  for(let i=0;i<12;i+=4)assert.equal(new Set(seen.slice(i,i+4)).size,4);
  for(let i=1;i<seen.length;i++)assert.notEqual(seen[i],seen[i-1]);
  assert.deepEqual(cfg.feel.map(row=>row.id),['tactical','sentinel','command-center','security-operations']);
  assert.deepEqual(p.rotationOptions({...cfg,feelOptions:{shuffle:'yes',transition:'invalid'}}),{shuffle:false,transition:'direct'});
});
test('shuffle skips unavailable profiles, checks round membership and preserves exact source',()=>{
  const cfg={...config('profiles'),profilesOptions:{shuffle:true,transition:'crossfade'}};
  const order=['night','day','wall'],available=['night','wall'];
  const query=params(rotationURL('demo',cfg,'night',order,available,()=>0));
  assert.equal(query.get('rotation-profiles'),'wall,night,day');assert.equal(query.get('source'),'demo');
  const state=rotationStep(cfg,{...dataset,rotationResult:'ready',displayProfile:'wall',rotationAvailable:'wall,night'},query);
  assert.equal(state.entry.id,'wall');assert.deepEqual(state.available,['wall','night']);
  const next=params(rotationURL('demo',cfg,state.entry.id,state.order,state.available,()=>0));
  assert.equal(next.get('rotation-profiles').split(',')[0],'night');
  assert.equal(rotationStep(cfg,{...dataset,rotationResult:'ready',displayProfile:'wall'},params('/?rotation-order=wall,wall,day&rotation-profiles=wall,night,day')).pending,true);
});
test('transitions respect the selected effect regardless of reduced motion and detect native crossfade fallback',()=>{
  const {transitionMode}=require('../web/display-rotation.js');
  const win={matchMedia:()=>({matches:false})};
  assert.equal(transitionMode(win,'crossfade'),'fade');
  Object.assign(win,{onpageswap:null,onpagereveal:null,CSS:{supports:()=>true}});
  assert.equal(transitionMode(win,'crossfade'),'crossfade');
  assert.equal(transitionMode(win,'dramatic'),'dramatic');
  win.matchMedia=()=>({matches:true});for(const mode of ['direct','fade','crossfade','dramatic'])assert.equal(transitionMode(win,mode),mode);
  delete win.onpageswap;assert.equal(transitionMode(win,'crossfade'),'fade');
});
test('dramatic curtain waits, cancels and restarts when hidden; retains source and cleans marker',()=>{
  const {win,doc,tick}=clock(),status={},phases=[],replaced=[],clean=[];
  const path='/?view=situationroom&source=2&rotation-feel=tactical&rotation-order=tactical,sentinel&rotation-transition=dramatic',url=new URL(path,'http://lan');
  Object.assign(win,{location:{href:url.href,pathname:url.pathname,search:url.search,replace:path=>replaced.push(path)},history:{replaceState:(state,title,path)=>clean.push(path)},matchMedia:()=>({matches:true})});
  doc.getElementById=()=>status;
  const state={entry:feel[0],transition:'dramatic',url:after=>rotationURL('2',config('feel'),after)};
  const visual={phase:v=>phases.push(v),reveal(){},beforeNavigation(){}};
  start(win,doc,state,visual);assert.deepEqual(clean,['/?view=situationroom&source=2']);
  tick(60000);assert.deepEqual(phases,['dramatic']);tick(200);
  doc.hidden=true;doc.fire('visibilitychange');assert.equal(phases.at(-1),'');tick(2000);assert.equal(replaced.length,0);
  doc.hidden=false;doc.fire('visibilitychange');assert.equal(phases.at(-1),'dramatic');
  tick(999);assert.equal(replaced.length,0);tick(1);assert.equal(replaced.length,1);
  assert.equal(params(replaced[0]).get('rotation-transition'),'dramatic');assert.equal(params(replaced[0]).get('source'),'2');
});
test('Tactical reserves two bounded lines for both briefing texts',()=>{
  const css=fs.readFileSync('web/situationroom.css','utf8');
  assert.match(css,/\[data-feel=tactical\] \.tactical-briefing-copy\{[^}]*height:2\.5em[^}]*-webkit-line-clamp:2/);
  assert.match(css,/\[data-feel=tactical\] \.ops-feed \.briefing-scope\{[^}]*height:2\.5em[^}]*-webkit-line-clamp:2/);
});

test('incoming curtain is initialized before reveal and native animation is restricted to automatic transitions',()=>{
  const {prepareTransitions}=require('../web/display-rotation.js');
  const handlers={},doc={documentElement:{dataset:{}}},win={location:{search:'?rotation-feel=tactical&rotation-transition=fade'},matchMedia:()=>({matches:true}),addEventListener:(name,fn)=>handlers[name]=fn};
  let skips=0;const event={viewTransition:{skipTransition(){skips++;}}};
  const visual=prepareTransitions(win,doc);
  assert.equal(doc.documentElement.dataset.rotationPhase,'arrival');visual.reveal();assert.equal(doc.documentElement.dataset.rotationPhase,'reveal');
  handlers.pagereveal(event);handlers.pageswap(event);assert.equal(skips,2);
  Object.assign(win,{onpageswap:null,onpagereveal:null,CSS:{supports:()=>true}});
  win.location.search='?rotation-feel=tactical&rotation-transition=crossfade';const cross=prepareTransitions(win,doc);
  handlers.pagereveal(event);assert.equal(skips,2);cross.beforeNavigation('crossfade');handlers.pageswap(event);assert.equal(skips,2);
  win.location.search='?settings=night&rotation-profiles=night,day&rotation-transition=crossfade';prepareTransitions(win,doc);handlers.pagereveal(event);assert.equal(skips,3);
});

test('named rotation bootstrap ignores local preferences and preserves the named link on every step',()=>{
  const script=fs.readFileSync('web/preferences.js','utf8');
  const forbidden=()=>{throw Error('localStorage accessed');};
  function boot(mode,query='',extra={},feelRows=feel){
    const named={mode,[mode]:mode==='feel'?feelRows:profiles,[mode+'Options']:{shuffle:false,transition:'dramatic'}};
    const document={documentElement:{dataset:{...dataset,rotationName:'tv',rotationConfig:JSON.stringify(named),rotationSettings:JSON.stringify({general:{theme:'light'},situationroom:{skin:'winter',feel:'command-center',destination:'FI'}}),...extra}}};
    const window={matchMedia:()=>({matches:false})};
    vm.runInNewContext(script,{document,window,localStorage:{getItem:forbidden,setItem:forbidden,removeItem:forbidden},location:{search:query,protocol:'http:'},URLSearchParams,threatMapWorld:[['FI']]});
    return window;
  }
  const first=boot('feel'),state=first.threatMapRotationState;
  assert.equal(state.entry.id,'tactical');assert.equal(state.transition,'dramatic');
  assert.equal(first.threatMapPreferences().read('room-live','skin','none'),'winter');
  assert.equal(first.threatMapPreferences().read('room-live','destination',''),'FI');
  const next=state.url(state.entry.id);
  assert.equal(params(next).get('rotation'),'tv');assert.equal(params(next).get('source'),'2');
  assert.equal(boot('feel','?'+params(next)).threatMapRotationState.entry.id,'sentinel');
  const tree=boot('feel','?rotation-feel=threat-tree',{},[...feel,{id:'threat-tree',minutes:1}]);
  assert.equal(tree.threatMapRotationState.entry.id,'threat-tree');
  assert.equal(tree.threatMapPreferences().read('room-live','feel','command-center'),'threat-tree');
  const pending=boot('profiles').threatMapRotationState;
  assert.equal(pending.pending,true);
  const target=pending.url();
  assert.equal(params(target).get('rotation'),'tv');assert.equal(params(target).get('rotation-profiles'),'night,day,wall');
  const ready=boot('profiles','?'+params(target),{rotationResult:'ready',displayProfile:'night',rotationAvailable:'night,day',displayPreferences:JSON.stringify({situationroom:{skin:'aurora'}})});
  assert.equal(ready.threatMapRotationState.entry.id,'night');
  assert.equal(ready.threatMapPreferences().read('room-live','skin','none'),'aurora');
  const failed=boot('profiles','?'+params(target),{rotationResult:'unavailable'});
  assert.equal(failed.threatMapRotationState.entry,null);
  assert.equal(failed.threatMapPreferences().read('room-live','skin','none'),'winter');
});

test('each mode offers a separate transition control independently of playback order',()=>{
  const {p}=fixture();
  const fakeNode=tag=>({tag,children:[],handlers:{},append(...nodes){this.children.push(...nodes)},replaceChildren(){this.children=[]},addEventListener(k,v){this.handlers[k]=v},setAttribute(){},focus(){}});
  const doc={createElement:tag=>fakeNode(tag),createTextNode:text=>({textContent:text})};
  const panel=fakeNode('div');
  p.writeRotation('room-live',config('feel'));
  const edit=editor({doc,prefs:p,scope:'room-live',panel,onSave:()=>{},fetchProfiles:async()=>({ok:true,json:async()=>[]})});
  for(const mode of ['feel','profiles']){
    p.writeRotation('room-live',{...config(mode),[mode+'Options']:{shuffle:false,transition:'direct'}});
    edit.sync();
    const field=label=>panel.children.find(n=>n.textContent===label).children[0];
    const transition=field('Transition');transition.value='crossfade';transition.handlers.change();
    assert.equal(p.rotationOptions(p.readRotation('room-live')).transition,'crossfade');
    assert.equal(p.rotationOptions(p.readRotation('room-live')).shuffle,false);
    const order=field('Playback order');order.value='shuffle';order.handlers.change();
    assert.equal(p.rotationOptions(p.readRotation('room-live')).shuffle,true);
    assert.equal(field('Transition').value,'crossfade');
    assert.notEqual(field('Transition').disabled,true);
  }
});
