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
  edit.mode('feel');assert.equal(calls,0);assert.equal(rows().length,4);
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
