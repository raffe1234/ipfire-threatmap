// SPDX-FileCopyrightText: 2026 raffe1234
// SPDX-License-Identifier: AGPL-3.0-or-later
const test=require('node:test'),assert=require('node:assert/strict');
const {startScreenProtection}=require('../web/screen-protection.js');
const {preferences}=require('../web/preferences.js');

function fixture({shift='0',dim='0',strength,reduced=false,hidden=false,rotation}={}){
  const data=new Map(),p=preferences({getItem:k=>data.get(k),setItem:(k,v)=>data.set(k,v),removeItem:k=>data.delete(k)},new Set());
  p.write('general','pixelShift',shift);p.write('general','idleDimming',dim);
  if(strength!==undefined)data.set('ipfire-threatmap.v1.dimmingStrength',strength);
  function events(obj={}){
    const listeners=new Map();
    return Object.assign(obj,{listeners,addEventListener(name,fn){assert.ok(!listeners.has(name),'duplicate listener '+name);listeners.set(name,fn);},fire(name,event={}){const e={type:name,isTrusted:true,preventDefault(){this.prevented=true;},stopImmediatePropagation(){this.stopped=true;},...event};listeners.get(name)?.(e);return e;}});
  }
  function element(){
    const css=new Map(),attrs=new Map();
    return {css,attrs,children:[],style:{setProperty:(k,v)=>css.set(k,v),removeProperty:k=>css.delete(k)},
      setAttribute:(k,v)=>attrs.set(k,v),removeAttribute:k=>attrs.delete(k),
      append(child){child.remove();this.children.push(child);child.parent=this;},
      remove(){if(this.parent){this.parent.children.splice(this.parent.children.indexOf(this),1);this.parent=null;}}};
  }
  const body=element(),map=element(),motion=events({matches:reduced});
  const doc=events({body,fullscreenElement:null,hidden,getElementById:id=>{assert.equal(id,'map-panel');return map;},createElement:tag=>{assert.equal(tag,'div');return element();}});
  const timers=new Map();let time=0,id=0,sets=0;
  const win=events({matchMedia:s=>{assert.equal(s,'(prefers-reduced-motion: reduce)');return motion;},performance:{now:()=>time},
    setTimeout(fn,delay){assert.ok(delay>0);sets++;timers.set(++id,{fn,at:time+delay});return id;},clearTimeout:id=>timers.delete(id)});
  function advance(ms){
    const end=time+ms;
    for(;;){
      const next=[...timers].sort((a,b)=>a[1].at-b[1].at)[0];
      if(!next||next[1].at>end)break;
      assert.ok(timers.size<=1,'one bounded timer');
      time=next[1].at;timers.delete(next[0]);next[1].fn();
    }
    time=end;
  }
  function offset(el=body){return [el.css.get('--screen-shift-x'),el.css.get('--screen-shift-y')];}
  function fullscreen(value){doc.fullscreenElement=value?map:null;doc.fire('fullscreenchange');}
  function visibility(value){doc.hidden=value;doc.fire('visibilitychange');}
  function dimmed(el=body){return el.children.some(c=>c.className==='screen-protection-dim');}
  startScreenProtection(win,doc,p,rotation);
  return {p,body,map,motion,doc,win,timers,advance,offset,fullscreen,visibility,dimmed,sets:()=>sets};
}

test('disabled by default: no timers, DOM modifications or listeners',()=>{
  const f=fixture();f.advance(3600000);
  assert.equal(f.timers.size,0);assert.equal(f.doc.listeners.size,0);
  assert.equal(f.body.attrs.size,0);assert.equal(f.body.children.length,0);
});
test('pixel shift cycles bounded offsets and preserves separate dimming choice',()=>{
  const f=fixture({shift:'1'});
  assert.deepEqual(f.offset(),['0px','0px']);const positions=new Set();
  for(let i=0;i<9;i++){
    f.advance(60000);const xy=f.offset();
    positions.add(xy.join(','));assert.ok(xy.every(v=>Math.abs(parseFloat(v))<=3));
    assert.equal(f.dimmed(),false);
  }
  assert.equal(positions.size,9);assert.deepEqual(f.offset(),['0px','0px']);
});
test('inactivity dims; only trusted input restores; mouse activity does not churn timers',()=>{
  const f=fixture({dim:'1'});
  assert.equal(f.body.attrs.size,0);
  for(let i=0;i<15;i++){f.advance(1000);f.doc.fire('pointermove');}
  assert.equal(f.sets(),1);
  f.advance(59999);assert.equal(f.dimmed(),false);f.advance(1);
  assert.equal(f.dimmed(),true);assert.equal(f.timers.size,0);
  const overlay=f.body.children[0];assert.equal(overlay.attrs.get('aria-hidden'),'true');
  f.doc.fire('keydown',{isTrusted:false});assert.equal(f.dimmed(),true);
  f.doc.fire('keydown');assert.equal(f.dimmed(),false);
  f.advance(60000);assert.equal(f.dimmed(),true);
  f.doc.fire('touchstart');assert.equal(f.dimmed(),false);
});
test('dimming opacity follows every allowed strength with invalid values falling back to 30%',()=>{
  for(const strength of [...Array.from({length:10},(_,i)=>String((i+1)*10)),'999','0','bad',undefined]){
    const f=fixture({dim:'1',strength});f.advance(60000);
    const overlay=f.body.children[0],value=f.p.read('general','dimmingStrength','30');
    assert.equal(overlay.css.get('--screen-dim-strength'),String(Number(value)/100));
    assert.equal(overlay.attrs.has('data-screen-blackout'),value==='100');
  }
  const disabled=fixture({strength:'100'});disabled.advance(60000);
  assert.equal(disabled.win.listeners.size,0);assert.equal(disabled.dimmed(),false);
});
function blocked(event){assert.equal(event.prevented,true);assert.equal(event.stopped,true);}
function allowed(event){assert.equal(event.prevented,undefined);assert.equal(event.stopped,undefined);}
test('100%: first pointer gesture wakes without down, drag, release or click reaching controls',()=>{
  const f=fixture({dim:'1',strength:'100'});f.advance(60000);assert.equal(f.dimmed(),true);
  allowed(f.win.fire('pointerdown',{pointerId:1,isTrusted:false}));assert.equal(f.dimmed(),true);
  blocked(f.win.fire('pointerdown',{pointerId:1,buttons:1}));assert.equal(f.dimmed(),false);
  blocked(f.win.fire('pointermove',{pointerId:1,buttons:1}));
  f.advance(3000);blocked(f.win.fire('pointerup',{pointerId:1,buttons:0}));
  blocked(f.win.fire('click',{pointerId:1}));blocked(f.win.fire('auxclick',{pointerId:1}));
  // A second deliberate click is allowed (even inside compatibility window).
  allowed(f.win.fire('pointerdown',{pointerId:1,buttons:1}));
  allowed(f.win.fire('pointerup',{pointerId:1,buttons:0}));
  allowed(f.win.fire('click',{pointerId:1}));assert.equal(f.timers.size,1);
});
test('100%: consumes first key including repeats, release and a following activation click',()=>{
  const f=fixture({dim:'1',strength:'100'});f.advance(60000);
  blocked(f.win.fire('keydown',{code:'Space'}));assert.equal(f.dimmed(),false);
  f.advance(2000);blocked(f.win.fire('keydown',{code:'Space',repeat:true}));
  blocked(f.win.fire('keyup',{code:'Space'}));blocked(f.win.fire('click',{detail:0}));
  allowed(f.win.fire('keydown',{code:'Space'}));allowed(f.win.fire('keyup',{code:'Space'}));
  allowed(f.win.fire('click',{detail:0}));
});
test('100%: consumes touch and compatibility events, then allows a fresh touch',()=>{
  const f=fixture({dim:'1',strength:'100'});f.advance(60000);
  blocked(f.win.fire('pointerdown',{pointerId:4,buttons:1}));
  blocked(f.win.fire('touchstart',{touches:[{}]}));f.advance(3000);
  blocked(f.win.fire('touchmove',{touches:[{}]}));
  blocked(f.win.fire('pointerup',{pointerId:4,buttons:0}));
  blocked(f.win.fire('touchend',{touches:[]}));
  blocked(f.win.fire('mousedown'));blocked(f.win.fire('mouseup'));blocked(f.win.fire('click'));
  allowed(f.win.fire('pointerdown',{pointerId:5,buttons:1}));
  allowed(f.win.fire('touchstart',{touches:[{}]}));
  allowed(f.win.fire('pointerup',{pointerId:5,buttons:0}));allowed(f.win.fire('touchend',{touches:[]}));
});
test('100%: compatibility mouse-only held gesture suppresses release and click',()=>{
  const f=fixture({dim:'1',strength:'100'});f.advance(60000);
  blocked(f.win.fire('mousedown'));assert.equal(f.dimmed(),false);
  f.advance(3000);blocked(f.win.fire('mouseup'));blocked(f.win.fire('click'));
  f.advance(750);allowed(f.win.fire('mousedown'));allowed(f.win.fire('mouseup'));allowed(f.win.fire('click'));
});
test('100%: hover wakes, protects immediate pre-paint click, then allows visible input',()=>{
  const f=fixture({dim:'1',strength:'100'});f.advance(60000);
  blocked(f.win.fire('pointermove',{pointerId:1,buttons:0}));assert.equal(f.dimmed(),false);
  blocked(f.win.fire('pointerdown',{pointerId:1,buttons:1}));
  blocked(f.win.fire('pointerup',{pointerId:1,buttons:0}));blocked(f.win.fire('click'));
  f.advance(100);allowed(f.win.fire('pointerdown',{pointerId:1,buttons:1}));
  allowed(f.win.fire('pointerup',{pointerId:1,buttons:0}));allowed(f.win.fire('click'));
});
test('100%: fullscreen wake, page cleanup, and non-pointer activation',()=>{
  const f=fixture({shift:'1',dim:'1',strength:'100'});f.advance(60000);f.fullscreen(true);
  assert.equal(f.dimmed(f.map),true);blocked(f.win.fire('wheel'));assert.equal(f.dimmed(f.map),false);
  f.advance(60000);blocked(f.win.fire('click',{detail:0}));assert.equal(f.dimmed(f.map),false);
  f.visibility(true);assert.equal(f.timers.size,0);f.visibility(false);
  allowed(f.win.fire('pointerdown',{pointerId:2,buttons:1}));allowed(f.win.fire('pointerup',{pointerId:2}));
  allowed(f.win.fire('click'));
});
test('less than 100%: wake leaves the original gesture alone',()=>{
  const f=fixture({dim:'1',strength:'90'});f.advance(60000);
  allowed(f.doc.fire('pointerdown',{pointerId:1}));assert.equal(f.dimmed(),false);
  allowed(f.doc.fire('pointerup',{pointerId:1}));allowed(f.doc.fire('click'));
});
test('shift waits for idle and both protections avoid sustained gestures',()=>{
  const f=fixture({shift:'1',dim:'1'});
  f.advance(59000);f.doc.fire('pointerdown',{pointerId:8});
  f.advance(90000);assert.deepEqual(f.offset(),['0px','0px']);assert.equal(f.dimmed(),false);
  f.doc.fire('pointerup',{pointerId:8});
  f.advance(10000);assert.deepEqual(f.offset(),['3px','0px']);assert.equal(f.dimmed(),false);
  f.advance(50000);assert.equal(f.dimmed(),true);
});
test('fullscreen transfers state to the map and returns it to whole-page viewing',()=>{
  const f=fixture({shift:'1',dim:'1'});
  f.advance(60000);assert.deepEqual(f.offset(),['3px','0px']);assert.equal(f.dimmed(),true);
  f.fullscreen(true);assert.deepEqual(f.offset(),[undefined,undefined]);assert.equal(f.dimmed(),false);
  assert.deepEqual(f.offset(f.map),['3px','0px']);assert.equal(f.dimmed(f.map),true);
  f.doc.fire('wheel');assert.equal(f.dimmed(f.map),false);
  f.fullscreen(false);assert.deepEqual(f.offset(f.map),[undefined,undefined]);assert.deepEqual(f.offset(),['3px','0px']);
  assert.equal(f.map.attrs.size,0);assert.equal(f.timers.size,1);
});
test('visibility and page lifecycle clear state and resume once with fresh deadlines',()=>{
  const f=fixture({shift:'1',dim:'1',hidden:true});assert.equal(f.timers.size,0);
  f.visibility(false);f.advance(60000);assert.equal(f.dimmed(),true);
  f.visibility(true);assert.equal(f.dimmed(),false);assert.equal(f.body.attrs.size,0);assert.equal(f.timers.size,0);
  f.advance(3600000);f.visibility(false);f.doc.fire('visibilitychange');assert.equal(f.timers.size,1);
  f.advance(60000);f.win.fire('pagehide');assert.equal(f.timers.size,0);assert.equal(f.body.attrs.size,0);
  f.doc.fire('visibilitychange');assert.equal(f.timers.size,0);f.win.fire('pageshow');f.win.fire('pageshow');
  assert.equal(f.timers.size,1);assert.deepEqual(f.offset(),['0px','0px']);assert.equal(f.dimmed(),false);
});
test('pixel shift and dimming follow their explicit settings regardless of OS motion preferences',()=>{
  const f=fixture({shift:'1',dim:'1',reduced:true});
  assert.deepEqual(f.offset(),['0px','0px']);
  f.advance(60000);assert.equal(f.dimmed(),true);assert.deepEqual(f.offset(),['3px','0px']);
  f.motion.matches=false;f.motion.fire('change');assert.deepEqual(f.offset(),['3px','0px']);
  f.advance(60000);assert.deepEqual(f.offset(),['3px','3px']);
  f.motion.matches=true;f.motion.fire('change');assert.deepEqual(f.offset(),['3px','3px']);assert.equal(f.dimmed(),true);
  assert.equal(f.timers.size,1);assert.equal(f.motion.listeners.size,0);
  const off=fixture({shift:'0',dim:'1',reduced:true});off.advance(60000);assert.equal(off.body.attrs.size,0);assert.equal(off.dimmed(),true);
});
test('document entry points load the same controller, Settings does not',()=>{
  const fs=require('node:fs');
  for(const name of ['index.html','situationroom.html']){
    const html=fs.readFileSync('web/'+name,'utf8');
    assert.equal((html.match(/src="\/assets\/screen-protection\.js"/g)||[]).length,1);
    assert.ok(html.indexOf('/assets/preferences.js')<html.indexOf('/assets/screen-protection.js'));
  }
  assert.doesNotMatch(fs.readFileSync('web/settings.html','utf8'),/src="\/assets\/screen-protection\.js"/);
});

test('automatic rotation carries idle and shift state and pauses while dimmed',()=>{
  const flags=[],rotation={protectionHandoff:{idle:45000,shiftInterval:60000,shiftDelay:15000,index:2},onProtectionChange:v=>flags.push(v)};
  const f=fixture({shift:'1',dim:'1',rotation});
  assert.deepEqual(f.offset(),['3px','3px']);
  assert.equal(rotation.protectionHandoff,null);
  assert.equal(rotation.captureProtection().idle,45000);
  f.advance(15000);assert.equal(f.dimmed(),true);assert.deepEqual(flags,[true]);
  f.doc.fire('keydown');assert.equal(f.dimmed(),false);assert.deepEqual(flags,[true,false]);
  assert.equal(rotation.captureProtection().idle,0);
});
