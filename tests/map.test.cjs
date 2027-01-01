// SPDX-FileCopyrightText: 2026 raffe1234
// SPDX-License-Identifier: AGPL-3.0-or-later

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const {freshEvents,curve,project,validLocation,arcGeometry,startArcMotion} = require('../web/map.js');
const event = n => ({time:String(n),source:'192.0.2.1',rule:'DROP_INPUT',protocol:'TCP',port:'443'});
test('new events only, oldest first; unchanged snapshot does not replay',()=>{
  assert.deepEqual(freshEvents([event(2),event(1)],[event(4),event(3),event(2)]),[event(3),event(4)]);
  assert.deepEqual(freshEvents([event(2)],[event(2)]),[]);
});
test('identical events counted independently',()=>assert.deepEqual(freshEvents([event(1)],[event(1),event(1)]),[event(1)]));
test('normal and same-country arcs are finite',()=>{
  assert.match(curve([10,20],[30,40]),/^M10,20Q/);
  assert.match(curve([10,20],[10,20]),/^M10,20C/);
  assert.deepEqual(project(0,0),[500,250]);
});
test('country code checks',()=>{assert.equal(validLocation('SE'),true);assert.equal(validLocation(''),false);assert.equal(validLocation(null),false);});
test('bundled world data has unique usable codes and finite points',()=>{
  const data=vm.runInNewContext(fs.readFileSync('web/world-data.js','utf8')+'\nthreatMapWorld');
  const codes=data.filter(x=>x[0]).map(x=>x[0]);
  assert.equal(new Set(codes).size,codes.length);
  for(const c of ['SE','PL','FR','GB','US','HK','SG'])assert.ok(codes.includes(c));
  for(const [,name,x,y,path] of data){assert.ok(name && Number.isFinite(x) && Number.isFinite(y));assert.ok(x>=0&&x<=1000&&y>=0&&y<=500);assert.ok(path===''||path.startsWith('M'));}
});
test('row options remain available in Settings including compact view',()=>{
  const {rows}=require('../web/preferences.js');
  assert.deepEqual(rows,['1','3','5','10','25','50','100']);
  const script=fs.readFileSync('web/dashboard.js','utf8');
  assert.match(script,/preferences.read\(dataSource,'rows','10'\)/);
});

test('arc starts at source even late in document life and travels to destination',()=>{
  const element=()=>({attrs:{},setAttribute(k,v){this.attrs[k]=v;}});
  const path=Object.assign(element(),{getAttribute:()=>'M10,20Q60,20 110,20'});
  const glow=element(),dot=element();let pending,id=0,arrivals=0;
  const stop=startArcMotion(path,glow,dot,fn=>{pending=fn;return ++id;},()=>{pending=null;},()=>{arrivals++;});
  assert.equal(dot.attrs.cx,'10');assert.equal(path.attrs['stroke-dashoffset'],'100');
  pending(60000); // An event arriving long after page load still starts at source.
  assert.equal(dot.attrs.cx,'10');
  pending(60900);assert.equal(dot.attrs.cx,'60');assert.equal(glow.attrs['stroke-dashoffset'],'50');assert.equal(arrivals,0);
  pending(61800);assert.equal(dot.attrs.cx,'110');assert.equal(path.attrs['stroke-dashoffset'],'0');
  assert.equal(arrivals,1);pending(63000);assert.equal(arrivals,1);
  stop();
});
test('removing an arc cancels its pending animation frame',()=>{
  const element={setAttribute(){}};let cancelled,pending,arrivals=0;
  const path={...element,getAttribute:()=>'M0,0Q0,0 5,0'};
  const stop=startArcMotion(path,element,element,fn=>{pending=fn;return 42;},id=>{cancelled=id;},()=>{arrivals++;});
  stop();stop();assert.equal(cancelled,42);pending(10000);assert.equal(arrivals,0);
});

// Bounding the control points bounds the entire Bezier by its convex hull.
function geometry(a,b){
  const d=curve(a,b);
  assert.match(d,/^M[^QC]+[QC]/);
  const numbers=d.match(/-?\d+(?:\.\d+)?(?:e[+-]?\d+)?/gi).map(Number);
  assert.ok(numbers.length===(d.includes('C')?8:6));
  assert.deepEqual(numbers.slice(0,2),a);
  assert.deepEqual(numbers.slice(-2),b);
  for(let i=0;i<numbers.length;i++)assert.ok(Number.isFinite(numbers[i])&&numbers[i]>=-1e-8&&numbers[i]<=(i%2?500:1000)+1e-8,d);
  return numbers;
}
function rise(a,b){
  const [,,x,y]=geometry(a,b);
  const dx=b[0]-a[0],dy=b[1]-a[1];
  const offset=[x-(a[0]+b[0])/2,y-(a[1]+b[1])/2];
  return Math.abs(dx*offset[1]-dy*offset[0])/Math.hypot(dx,dy)/2;
}
test('short arcs have a visible perpendicular rise in both directions and long arcs are capped',()=>{
  for(const [a,b] of [[[500,100],[505,100]],[[500,100],[500,105]],[[500,100],[505,103]],[[20,2],[60,2]],[[20,498],[60,498]],[[1,200],[1,205]],[[999,200],[999,205]]]){
    assert.ok(Math.abs(rise(a,b)-40)<1e-8);
    assert.ok(Math.abs(rise(b,a)-40)<1e-8);
    const [,,x,y]=geometry(a,b),[,,rx,ry]=geometry(b,a);
    assert.ok(Math.hypot(x-rx,y-ry)<1e-8);
  }
  assert.ok(Math.abs(rise([5,250],[995,250])-90)<1e-8);
});
test('coincident and nearly coincident points have a visible loop, including map corners',()=>{
  for(const a of [[500,250],[0,0],[1000,0],[0,500],[1000,500],[0,250],[500,0],[1000,250],[500,500]]){
    const [,,x1,y1,x2,y2]=geometry(a,a);
    assert.ok(Math.hypot(.375*(x1+x2-2*a[0]),.375*(y1+y2-2*a[1]))>50);
    assert.ok(Math.hypot(x1-x2,y1-y2)>80);
  }
  assert.ok(curve([500,250],[500.5,250]).includes('C'));
  geometry([500,250],[500.5,250]);
});
test('all bundled country pairs have finite bounded geometry and at least 40 units of rise for non-loops',()=>{
  const points=vm.runInNewContext(fs.readFileSync('web/world-data.js','utf8')+'\nthreatMapWorld').filter(p=>p[0]).map(p=>[p[2],p[3]]);
  for(const a of points)for(const b of points){
    if(Math.hypot(b[0]-a[0],b[1]-a[1])<1)geometry(a,b);
    else{const h=rise(a,b);assert.ok(h>=40-1e-8&&h<=90+1e-8);}
  }
});
test('extreme synthetic corner and date-line chords remain bounded even when the desired bend cannot fit',()=>{
  for(const [a,b] of [[[0,0],[1,1]],[[1000,500],[999,499]],[[0,0],[1000,500]],[[999,150],[1,160]],[[1,160],[999,150]]])geometry(a,b);
});

// A small DOM/scheduler double checks the map's event lifecycle without
// requiring a browser or adding a frontend dependency to the build.
function mapHarness(room=false,thermalDuration='60',markerDuration='300',dayNight='shade',feel='command-center',extraWorld=[],destinationPrefs=null,animationPrefs={}){
  function element(tag){
    const handlers=new Map(), classes=new Set();
    return {tag,children:[],attrs:{},dataset:{},style:{setProperty(){}},value:'',checked:true,
      classList:{contains(c){return classes.has(c);},add(c){classes.add(c);},toggle(c,on){if(on)classes.add(c);else classes.delete(c);}},
      setAttribute(k,v){this.attrs[k]=v;if(k==='id')nodes.set(v,this);},getAttribute(k){return this.attrs[k]??null;},removeAttribute(k){delete this.attrs[k];},
      get firstChild(){return this.children[0]||null;},get firstElementChild(){return this.firstChild;},get parentElement(){return this.parent||null;},
      querySelector(selector){for(const node of this.children){if(selector.startsWith('.')?node.attrs.class?.split(' ').includes(selector.slice(1)):node.tag===selector)return node;const child=node.querySelector(selector);if(child)return child;}return null;},
      get nextSibling(){return this.parent?.children[this.parent.children.indexOf(this)+1]||null;},
      insertBefore(node,before){node.remove();const i=before===null?this.children.length:this.children.indexOf(before);assert.ok(i>=0);node.parent=this;this.children.splice(i,0,node);},
      append(...nodes){for(const node of nodes)this.insertBefore(node,null);},
      replaceChildren(...nodes){for(const node of this.children)node.parent=null;this.children=[];this.append(...nodes);},
      remove(){if(this.parent){this.parent.children=this.parent.children.filter(x=>x!==this);this.parent=null;}},
      addEventListener(name,fn){handlers.set(name,fn);},fire(name,event){handlers.get(name)?.(event);},
      setPointerCapture(){},getBoundingClientRect(){return {width:1000,height:500};},
      getTotalLength(){throw Error('live SVG length read');},getPointAtLength(){throw Error('live SVG point read');}};
  }
  const nodes=new Map(), frames=new Map(), timers=new Map();let id=0;
  const el=name=>{if(!nodes.has(name))nodes.set(name,element());return nodes.get(name);};
  if(feel==='sentinel'){
    const map=el('world-map'),shade=element('g');
    shade.append(el('map-night-shade'),el('map-terminator'));
    map.append(element('defs'),el('map-land'),shade,el('map-markers'),el('map-target'),el('map-arcs'));
  }
  const document=Object.assign(element(),{hidden:false,documentElement:{dataset:{source:animationPrefs.source||'demo',view:room?'situationroom':'',density:'High Activity'}},getElementById:name=>name==='sentinel-globe-background'?nodes.get(name)||null:el(name),querySelector:selector=>el(selector),createElementNS:(_ns,tag)=>element(tag),createElement:element});
  const motion=Object.assign(element(),{matches:!!animationPrefs.reduced});
  const window=Object.assign(element(),{threatMapPreferences:()=>({isolated:destinationPrefs?.isolated,read:(source,key,fallback)=>key==='animate'?(animationPrefs.saved?.[source]??fallback):key==='destination'&&destinationPrefs?destinationPrefs.value:key==='thermalDuration'?thermalDuration:key==='markerDuration'?markerDuration:key==='dayNight'?dayNight:key==='feel'?feel:fallback,write:(source,key,value)=>{if(key==='destination'&&destinationPrefs)destinationPrefs.value=value;if(key==='animate'){animationPrefs.saved??={};animationPrefs.saved[source]=value;}return true;}}),matchMedia:()=>motion,requestAnimationFrame:fn=>{frames.set(++id,fn);return id;},cancelAnimationFrame:i=>frames.delete(i)});
  vm.runInNewContext(fs.readFileSync('web/map.js','utf8'),{document,window,performance:{now:()=>1000},requestAnimationFrame:window.requestAnimationFrame,cancelAnimationFrame:window.cancelAnimationFrame,threatMapWorld:[['DE','Germany',530,110,'M0,0'],['PL','Poland',550,110,'M0,0'],...extraWorld],localStorage:{getItem:()=>null,setItem(){}},setTimeout:(fn,delay)=>{fn.delay=delay;timers.set(++id,fn);return id;},clearTimeout:i=>timers.delete(i)});
  if(!destinationPrefs){el('map-destination').value='DE';el('map-destination').fire('change');}
  const e={location:{country:'PL'},rule:'DROP_INPUT'};
  const add=(n=1,reset=false)=>window.threatMapUpdate([e],Array(n).fill(e),reset);
  return {el,document,window,motion,frames,timers,add,arcs:el('map-arcs')};
}
test('default destination is available immediately and shared changes redraw only ordinary maps',()=>{
 const countries=[['LU','Luxembourg',540,113,'M0,0']];
 const pref={value:'LU'};
 const h=mapHarness(false,'60','300','shade','command-center',countries,pref);
 assert.equal(h.el('map-destination').value,'LU');
 assert.ok(h.el('map-target').children.length);
 h.el('map-destination').value='DE';h.el('map-destination').fire('change');assert.equal(pref.value,'DE');
 pref.value='PL';h.window.fire('storage',{key:'ipfire-threatmap.v1.destination'});assert.equal(h.el('map-destination').value,'PL');
 const isolated={value:'LU',isolated:true};
 const saved=mapHarness(true,'60','300','shade','command-center',countries,isolated);
 isolated.value='DE';saved.window.fire('storage',{key:'ipfire-threatmap.v1.destination'});assert.equal(saved.el('map-destination').value,'LU');
});
test('map lifecycle caps arcs, clears motion on reset, controls, hidden tab and pagehide',()=>{
  const h=mapHarness();
  const count=n=>{assert.equal(h.arcs.children.length,n);assert.equal(h.frames.size,n);assert.equal(h.timers.size,n);};
  h.add(1);count(0); // First snapshot is never replayed.
  h.add(30);count(20);
  h.add(7);count(20); // Eviction cancels both the frame and expiry timer.
  h.add(1,true);count(0);
  h.add(1,true);count(0);
  h.add();count(1);
  const expiry=[...h.timers.values()][0];expiry();count(0);
  h.add();count(1);h.el('map-destination').fire('change');count(0);
  h.add();count(1);h.el('map-animate').checked=false;h.el('map-animate').fire('change');count(0);
  h.add();count(0);assert.equal(h.el('map-markers').children.length,1);
  h.el('map-animate').checked=true;h.el('map-animate').fire('change');h.add();count(1);
  h.motion.matches=true;h.motion.fire('change');count(1);h.add();count(2);
  h.motion.matches=false;h.motion.fire('change');h.add();count(3);
  h.document.hidden=true;h.document.fire('visibilitychange');count(0);h.add(20);count(0);
  h.document.hidden=false;h.document.fire('visibilitychange');h.add(0);count(0);
  h.add();count(1);h.window.fire('pagehide');count(0);
});


test('explicit animation settings win over reduced motion in all four display scopes and Feels',()=>{
 for(const source of ['live','demo'])for(const room of [false,true])for(const feel of room?['command-center','security-operations','sentinel','tactical','threat-wall']:['command-center']){
  const scope=room?'room-'+source:source;
  for(const [saved,reduced,expected] of [[undefined,true,false],[undefined,false,true],['true',true,true],['false',false,false],['false',true,false]]){
   const config={source,reduced,saved:saved===undefined?{}:{[scope]:saved}};
   const h=mapHarness(room,'60','300','shade',feel,[],null,config);
   assert.equal(h.el('map-animate').checked,expected,scope+' '+feel);
   assert.equal(h.document.documentElement.dataset.mapMotion,expected?'on':'off');
   assert.equal(h.el('world-map').classList.contains('motion-off'),!expected);
   h.add();h.add();h.window.threatMapDNSHit(true);
   assert.equal(h.arcs.children.length,expected?2:0);
   h.el('map-animate').checked=!expected;h.el('map-animate').fire('change');
   assert.equal(config.saved[scope],String(!expected));
   h.motion.matches=!reduced;h.motion.fire('change');
   h.add();h.window.threatMapDNSHit(true);
   assert.equal(h.arcs.children.length,expected?0:2);
   assert.equal(h.document.documentElement.dataset.mapMotion,expected?'off':'on');
  }
 }
});
test('map and wallboard visual effects obey the resolved preference, not the OS media query',()=>{
 const map=fs.readFileSync('web/map.js','utf8'),room=fs.readFileSync('web/situationroom.js','utf8'),overview=fs.readFileSync('web/overview.js','utf8');
 assert.equal((map.match(/prefers-reduced-motion/g)||[]).length,1,'only initial default');
 assert.doesNotMatch(room+overview,/prefers-reduced-motion|motion\.matches/);
 assert.match(room,/function canPulse\(\)\{return !document.hidden&&el\('map-animate'\).checked/);
 const css=fs.readFileSync('web/situationroom.css','utf8'),theme=fs.readFileSync('web/theme.css','utf8');
 assert.doesNotMatch(theme,/prefers-reduced-motion/);
 assert.doesNotMatch(css,/prefers-reduced-motion/);
 assert.match(css,/@view-transition\{navigation:auto\}/);
 const dashboard=fs.readFileSync('web/index.html','utf8');assert.doesNotMatch(dashboard,/prefers-reduced-motion/);assert.match(dashboard,/data-map-motion=off[^{}]*\.new-hit/);
 for(const cls of ['counter-pulse','period-change','room-arrived','briefing-headsup','sentinel-impact-rings','sentinel-port-pulse','tactical-ring-flash','watch-new'])assert.match(css,new RegExp('data-map-motion=off[^{}]*'+cls));
});

test('zoom, pan and repeated reset preserve arc geometry and restore the world view',()=>{
  const h=mapHarness(),map=h.el('world-map');h.add();h.add();
  const path=h.arcs.children[0].children[1],d=path.attrs.d;
  h.el('map-zoom-in').fire('click');assert.equal(map.attrs.viewBox,'125 62.5 750 375');
  map.fire('pointerdown',{button:0,clientX:500,clientY:250,pointerId:1});
  map.fire('pointermove',{clientX:600,clientY:300});
  assert.equal(map.attrs.viewBox,'50 25 750 375');
  map.fire('pointerup');
  map.fire('pointermove',{clientX:700,clientY:400});assert.equal(map.attrs.viewBox,'50 25 750 375');
  h.el('map-reset').fire('click');h.el('map-reset').fire('click');
  assert.equal(map.attrs.viewBox,'0 0 1000 500');assert.equal(path.attrs.d,d);
});

test('zoomed maps support bounded keyboard panning, touch and reset focus in every view',()=>{
  for(const [room,feel] of [[false,''],[true,'command-center'],[true,'security-operations'],[true,'sentinel']]){
    const h=mapHarness(room,'60','300','shade',feel),map=h.el('world-map'),reset=h.el('map-reset'),zoom=h.el('map-zoom-in');
    const base=map.attrs.viewBox;
    let prevented=0;
    const press=(key,modifiers={})=>map.fire('keydown',{key,...modifiers,preventDefault(){prevented++;}});
    assert.equal(map.attrs.tabindex,'-1');assert.equal(h.el('map-pan-help').hidden,true);
    press('ArrowRight');assert.equal(prevented,0);assert.equal(map.attrs.viewBox,base);
    zoom.fire('click');
    assert.equal(map.attrs.tabindex,'0');assert.equal(h.el('map-panel').classList.contains('zoomed'),true);assert.equal(h.el('map-pan-help').hidden,false);
    const [x,y,w,height]=map.attrs.viewBox.split(' ').map(Number);
    for(const key of ['Tab','Escape'])press(key);
    press('ArrowLeft',{ctrlKey:true});press('ArrowDown',{shiftKey:true});press('ArrowUp',{altKey:true});press('ArrowRight',{metaKey:true});
    assert.equal(prevented,0);assert.equal(map.attrs.viewBox,[x,y,w,height].join(' '));
    map.fire('pointerdown',{pointerType:'touch',button:0,pointerId:1,clientX:300,clientY:100});
    map.fire('pointermove',{pointerType:'touch',clientX:350,clientY:150});
    const scale=Math.min(1000/w,500/height);
    assert.deepEqual(map.attrs.viewBox.split(' ').map(Number),[x-50/scale,y-50/scale,w,height]);
    map.fire('pointermove',{pointerType:'touch',clientX:300,clientY:100});map.fire('pointerup');
    assert.equal(map.attrs.viewBox,[x,y,w,height].join(' '));
    press('ArrowRight');press('ArrowDown');
    assert.equal(prevented,2);assert.equal(map.attrs.viewBox,[x+w/10,y+height/10,w,height].join(' '));
    press('ArrowLeft');press('ArrowUp');assert.equal(map.attrs.viewBox,[x,y,w,height].join(' '));
    for(let i=0;i<20;i++){press('ArrowRight');press('ArrowDown');}
    const [bx,by,bw,bh]=base.split(' ').map(Number);
    assert.equal(map.attrs.viewBox,[bx+bw-w,by+bh-height,w,height].join(' '));
    if(room)assert.equal(h.el('map-motion-layer').attrs.viewBox,map.attrs.viewBox);
    for(let i=0;i<20;i++){press('ArrowLeft');press('ArrowUp');}
    assert.equal(map.attrs.viewBox,[bx,by,w,height].join(' '));
    if(room)assert.equal(h.el('map-motion-layer').attrs.viewBox,map.attrs.viewBox);
    h.document.activeElement=reset;zoom.focus=()=>{h.document.activeElement=zoom;};
    reset.fire('click');assert.equal(h.document.activeElement,zoom);assert.equal(reset.disabled,true);
    assert.equal(map.attrs.viewBox,base);assert.equal(map.attrs.tabindex,'-1');assert.equal(h.el('map-panel').classList.contains('zoomed'),false);assert.equal(h.el('map-pan-help').hidden,true);
    if(room)assert.equal(h.el('map-motion-layer').attrs.viewBox,base);
  }
  for(const file of ['web/index.html','web/situationroom.html']){
    const html=fs.readFileSync(file,'utf8');
    assert.match(html,/<svg id="world-map"[^>]+tabindex="-1" aria-describedby="map-pan-help"/);
    assert.match(html,/<p id="map-pan-help" hidden>[^<]+arrow keys/);
  }
  assert.match(fs.readFileSync('web/theme.css','utf8'),/#map-panel\.zoomed #world-map\{touch-action:none/);
});

test('only inbound IPS with external peer and country is eligible for the map',()=>{
 const {mapInboundPeers}=require('../web/map.js');
 const a={direction:'inbound',external_peer:'192.0.2.1',location:{country:'SE'}};
 assert.deepEqual(mapInboundPeers([a,{...a,direction:'outbound'},{...a,direction:'unknown'},{...a,direction:'internal'},{...a,external_peer:''},{...a,location:null},{...a,location:{country:''}}]),[a]);
});

test('blocklist and IPS arcs share the same 20-event cap with firewall arcs',()=>{
 const h=mapHarness();h.add();h.add(10);
 const a={time:'2026-12-08T10:00:00Z',direction:'inbound',external_peer:'192.0.2.1',location:{country:'PL'}};
 h.window.threatMapUpdate([],[],false,[a],Array(10).fill(a),[a],Array(10).fill(a));
 assert.equal(h.arcs.children.length,20);assert.equal(h.frames.size,20);assert.equal(h.timers.size,20);
 assert.equal(h.arcs.children.filter(g=>g.children.some(e=>e.textContent==='Inbound blocklist drop')).length,10);
 h.window.threatMapUpdate([],[],true,[],[],[],[]);assert.equal(h.arcs.children.length,0);
});

test('DNS half-loop ends at its apex with a perpendicular barrier and stays inside map',()=>{
 const {dnsGeometry}=require('../web/map.js');
 const points=vm.runInNewContext(fs.readFileSync('web/world-data.js','utf8')+'\nthreatMapWorld').filter(p=>p[0]).map(p=>[p[2],p[3]]);
 for(const a of [...points,[0,0],[1000,0],[0,500],[1000,500]]){
  const {d,b,barrier}=dnsGeometry(a), numbers=d.match(/-?\d+(?:\.\d+)?(?:e[+-]?\d+)?/gi).map(Number);
  assert.match(d,/^M.*C/);assert.equal(numbers.length,8);
  assert.deepEqual(numbers.slice(0,2),a);assert.deepEqual(numbers.slice(-2),b);
  assert.deepEqual(arcGeometry(d).ringCrossings(a).map(hit=>hit.radius),[25,55]);
  assert.ok(Math.abs(Math.hypot(b[0]-a[0],b[1]-a[1])-76.95)<1e-8);
  const w=barrier.match(/-?\d+(?:\.\d+)?(?:e[+-]?\d+)?/gi).map(Number);
  assert.match(barrier,/^M.*L/);assert.equal(w.length,4);
  for(const coords of [numbers,w])coords.forEach((v,i)=>assert.ok(v>=-1e-8&&v<=(i%2?500:1000)+1e-8));
  assert.ok(Math.hypot((w[0]+w[2])/2-b[0],(w[1]+w[3])/2-b[1])<1e-8);
  assert.ok(Math.abs((w[2]-w[0])*(b[0]-numbers[4])+(w[3]-w[1])*(b[1]-numbers[5]))<1e-8);
 }
 assert.ok(Math.abs(dnsGeometry([500,250]).b[1]-173.05)<1e-8);
});

test('DNS barrier is revealed at 80% of 1.3-second travel, then impact and bounded fade',()=>{
 const h=mapHarness();h.window.threatMapUpdate([],[],true);h.window.threatMapDNSHit(true);
 const effect=h.arcs.children[0], wall=effect.children[4], arrival=effect.children[5];
 const tick=now=>{const [id,fn]=[...h.frames.entries()][0];h.frames.delete(id);fn(now);};
 assert.equal([...h.timers.values()][0].delay,3000);
 tick(10000);tick(11039);assert.equal(wall.classList.contains('dns-barrier-visible'),false);
 tick(11040);assert.equal(wall.classList.contains('dns-barrier-visible'),true);
 assert.equal(effect.classList.contains('dns-arrived'),false);
 tick(11300);assert.equal(arrival.classList.contains('arrived'),true);
 assert.equal(effect.classList.contains('dns-arrived'),true);assert.equal(h.frames.size,0);
 h.window.threatMapDNSHit(true);assert.equal(h.arcs.children.length,1);
 [...h.timers.values()][0]();assert.equal(h.arcs.children.length,0);assert.equal(h.timers.size,0);
});

test('DNS effect uses one shared slot, never creates a marker and coalesces bursts without queue',()=>{
 const h=mapHarness(), hit=h.window.threatMapDNSHit;
 hit(true);assert.equal(h.arcs.children.length,0);
 h.window.threatMapUpdate([],[],true);hit(false);assert.equal(h.arcs.children.length,0);
 hit(true);const effect=h.arcs.children[0];assert.equal(effect.attrs.class,'dns-effect');
 assert.match(effect.children[2].attrs.d,/^M530,110C/);assert.equal(effect.children[4].attrs.class,'dns-barrier');
 for(let i=0;i<100;i++)hit(true);
 assert.equal(h.arcs.children.length,1);assert.equal(h.timers.size,1);assert.equal(h.frames.size,1);assert.equal(h.el('map-markers').children.length,0);
 [...h.timers.values()][0]();assert.equal(h.arcs.children.length,0);assert.equal(h.frames.size,0);assert.equal(h.timers.size,0);
 hit(false);assert.equal(h.arcs.children.length,0);hit(true);assert.equal(h.arcs.children.length,1);
 h.add(20);assert.equal(h.arcs.children.length,20);assert.equal(h.frames.size,20);assert.equal(h.timers.size,20);
 hit(true);assert.equal(h.arcs.children.length,20);assert.ok(!h.arcs.children.some(g=>g.attrs.class==='dns-effect'));
});

test('DNS effect respects reset, destination, hidden tab, motion preferences and page cleanup',()=>{
 const h=mapHarness(),hit=h.window.threatMapDNSHit;h.window.threatMapUpdate([],[],true);
 const count=n=>{assert.equal(h.arcs.children.length,n);assert.equal(h.frames.size,n);assert.equal(h.timers.size,n);};
 hit(true);count(1);h.window.threatMapUpdate([],[],true);count(0);
 hit(true);count(1);h.el('map-destination').value='';h.el('map-destination').fire('change');hit(true);count(0);
 h.el('map-destination').value='DE';h.el('map-destination').fire('change');hit(false);count(0);hit(true);count(1);
 h.el('map-animate').checked=false;h.el('map-animate').fire('change');hit(true);count(0);
 h.el('map-animate').checked=true;h.el('map-animate').fire('change');h.motion.matches=true;h.motion.fire('change');hit(true);count(1);
 h.motion.matches=false;h.motion.fire('change');hit(true);count(1);
 h.document.hidden=true;h.document.fire('visibilitychange');hit(true);count(0);
 h.document.hidden=false;h.document.fire('visibilitychange');hit(false);count(0);hit(true);count(1);
 h.window.fire('pagehide');count(0);
});

test('wallboard reserves family slots and DNS under burst, without queue',()=>{
 const h=mapHarness(true);h.add(1);const e={location:{country:'PL'},rule:'DROP_INPUT'},peer={location:{country:'PL'},direction:'inbound',external_peer:'192.0.2.1'};
 h.window.threatMapUpdate([e],Array(100).fill(e),false,[peer],Array(100).fill(peer),[peer],Array(100).fill(peer));
 assert.equal(h.arcs.children.length,18);h.window.threatMapDNSHit(true);assert.equal(h.arcs.children.length,19);
 h.window.threatMapDNSHit(true);h.add(100);assert.equal(h.arcs.children.length,19);
 assert.equal([...h.timers.values()].filter(fn=>fn.delay===2300).length,18);
 h.document.hidden=true;h.document.fire('visibilitychange');assert.equal(h.arcs.children.length,0);assert.equal(h.timers.size,0);
});


test('thermal recency decays on monotonic time, ignores unknown countries and clears on baseline',()=>{
 const {thermalMemory}=require('../web/map.js');const h=thermalMemory(new Set(['SE','PL']),60000);
 assert.equal(h.levels(0).size,0);
 h.observe([{location:{country:'SE'}},{location:{country:'XX'}},{}],1000);
 assert.deepEqual([...h.levels(1000)],[['SE',3]]);
 assert.equal(h.levels(15999).get('SE'),3);assert.equal(h.levels(16000).get('SE'),2);
 assert.equal(h.levels(36000).get('SE'),1);assert.equal(h.levels(61000).size,0);
 h.observe([{location:{country:'PL'}}],62000);h.observe([{location:{country:'PL'}}],70000);
 assert.equal(h.levels(70000).get('PL'),3);h.clear();assert.equal(h.levels(71000).size,0);
});
test('wallboard heat is new-only, expires, resets and clears on stale or hidden',()=>{
 const h=mapHarness(true),shape=h.el('map-land').children[1];
 h.add(1,true);assert.equal(shape.attrs['data-heat'],undefined);
 h.add();assert.equal(shape.attrs['data-heat'],3);
 h.window.threatMapHeatTick(16000);assert.equal(shape.attrs['data-heat'],2);
 h.window.threatMapHeatTick(61000);assert.equal(shape.attrs['data-heat'],undefined);
 h.add();h.window.threatMapClearRoomEffects();assert.equal(shape.attrs['data-heat'],undefined);assert.equal(h.arcs.children.length,0);
 h.add();h.document.hidden=true;h.document.fire('visibilitychange');assert.equal(shape.attrs['data-heat'],undefined);
 h.document.hidden=false;h.add(1,true);assert.equal(shape.attrs['data-heat'],undefined);
});
test('arrival shields are restricted to logged drops and blocked IPS actions',()=>{
 const {arrivalKind}=require('../web/map.js');
 for(const rule of ['DROP_INPUT','DROP_HOSTILE','DROP_FORWARD','BLOCKLIST'])assert.equal(arrivalKind({rule}),'shield');
 assert.equal(arrivalKind({rule:'IPS',action:'blocked'}),'shield');
 for(const action of ['unknown',undefined,'allowed'])assert.equal(arrivalKind({rule:'IPS',action}),'detection');
 assert.equal(arrivalKind({rule:'DNS'}),'detection');
 const h=mapHarness(true);h.add(0,true);
 const a={time:'2026-12-10T12:00:00Z',direction:'inbound',external_peer:'192.0.2.1',location:{country:'PL'},action:'unknown'};
 h.window.threatMapUpdate([],[],false,[a],[a]);
 const g=h.arcs.children[0];assert.equal(g.children.at(-2).attrs.class,'room-origin');assert.equal(g.children.at(-1).attrs.class,'room-intercept');
 assert.match(g.children.at(-1).children[1].attrs.d,/^M-8 -8/);assert.equal(g.children.at(-1).attrs.color,'var(--room-light-ips,#51d6ff)');
 h.window.threatMapUpdate([],[],false,[{...a,action:'blocked'}],[{...a,action:'blocked'}]);assert.equal(h.arcs.children.at(-1).children.at(-1).attrs.color,'var(--room-light-success,#86dcb0)');
 h.add();assert.equal(h.arcs.children.at(-1).children.at(-1).attrs.color,'var(--room-light-success,#86dcb0)');
});

test('thermal duration defaults to five minutes, scales decay and supports off',()=>{
 const {thermalMemory}=require('../web/map.js');const h=thermalMemory(new Set(['SE']));const e={location:{country:'SE'}};
 h.observe([e],1000);assert.equal(h.levels(75999).get('SE'),3);assert.equal(h.levels(76000).get('SE'),2);assert.equal(h.levels(176000).get('SE'),1);assert.equal(h.levels(301000).size,0);
 const long=thermalMemory(new Set(['SE']),3600000);long.observe([e],1000);assert.equal(long.levels(3600999).get('SE'),1);assert.equal(long.levels(3601000).size,0);
 const off=thermalMemory(new Set(['SE']),0);off.observe([e],1000);assert.equal(off.levels(1000).size,0);
});
test('wallboard heat includes fresh inbound IPS and blocklists, excludes DNS and outbound, and is independent of motion',()=>{
 const h=mapHarness(true,'300'),de=h.el('map-land').children[0],pl=h.el('map-land').children[1];
 const a={direction:'inbound',external_peer:'192.0.2.1',location:{country:'DE'},action:'unknown'}, b={...a,location:{country:'PL'}};
 h.window.threatMapUpdate([],[],true,[a],[a],[b],[b]);assert.equal(de.attrs['data-heat'],undefined);
 h.el('map-animate').checked=false;h.el('map-animate').fire('change');
 h.window.threatMapUpdate([],[],false,[a],[{...a,direction:'outbound'}],[b],[{...b,direction:'internal'}]);assert.equal(de.attrs['data-heat'],undefined);assert.equal(pl.attrs['data-heat'],undefined);
 h.window.threatMapDNSHit(true);assert.equal(de.attrs['data-heat'],undefined);
 h.window.threatMapUpdate([],[],false,[a],[a],[b],[b]);assert.equal(de.attrs['data-heat'],3);assert.equal(pl.attrs['data-heat'],3);assert.equal(h.arcs.children.length,0);
 h.window.threatMapHeatTick(76000);assert.equal(de.attrs['data-heat'],2);h.window.threatMapHeatTick(301000);assert.equal(pl.attrs['data-heat'],undefined);
});

test('origin marker memory fades independently by country and family, renews and expires',()=>{
 const {markerMemory}=require('../web/map.js'), m=markerMemory(new Set(['PL','DE']),60000), pl={location:{country:'PL'}};
 assert.equal(m.opacity('firewall','PL',0),0);
 m.observe('firewall',[pl],1000);assert.equal(m.opacity('firewall','PL',1000),1);
 m.observe('ips',[pl],31000);assert.equal(m.opacity('firewall','PL',31000),.5);assert.equal(m.opacity('ips','PL',31000),1);
 m.observe('firewall',[pl],51000);assert.equal(m.opacity('firewall','PL',51000),1);assert.equal(m.opacity('blocklists','PL',51000),0);
 m.prune(91000);assert.equal(m.opacity('ips','PL',91000),0);m.clear();assert.equal(m.opacity('firewall','PL',92000),0);
});
test('wallboard marker baseline stays invisible, new observations fade and stale clears',()=>{
 const h=mapHarness(true,'300','60');h.add(1,true);
 const markers=()=>h.el('map-markers').children;
 assert.equal(markers()[0].attrs.visibility,'hidden');h.add();assert.equal(markers()[0].attrs.opacity,'1');
 h.window.threatMapHeatTick(31000);assert.equal(markers()[0].attrs.opacity,'0.5');
 h.window.threatMapHeatTick(61000);assert.equal(markers()[0].attrs.visibility,'hidden');assert.equal(h.el('map-land').children[1].attrs['data-heat'],3);h.add();h.window.threatMapClearRoomEffects();assert.equal(markers()[0].attrs.visibility,'hidden');
});


test('solar position follows equinoxes, solstices and UTC rather than local civil time',()=>{
 const {solarPosition}=require('../web/map.js');
 const cases=[['2026-03-20T12:00:00Z',0,2],['2026-06-21T12:00:00Z',23.44,0],['2026-09-23T00:00:00Z',0,178],['2026-12-21T12:00:00Z',-23.44,0]];
 for(const [stamp,lat,lon] of cases){const p=solarPosition(Date.parse(stamp));assert.ok(Math.abs(p.lat-lat)<.5,stamp);assert.ok(Math.abs(Math.abs(p.lon)-lon)<3,stamp);}
 assert.deepEqual(solarPosition(Date.parse('2026-06-21T12:00:00Z')),solarPosition(Date.parse('2026-06-21T14:00:00+02:00')));
 assert.equal(solarPosition(NaN),null);
 const a=solarPosition(Date.parse('2026-06-21T12:00:00Z')),b=solarPosition(Date.parse('2026-06-21T13:00:00Z'));assert.ok(Math.abs(b.lon-a.lon+15)<.03);
});

test('solar geometry is bounded, wrapped and lies on the geometric horizon',()=>{
 const {solarPaths}=require('../web/map.js');const rad=Math.PI/180;
 for(const lat of [-23.44,-.01,-1e-7,0,1e-7,.01,23.44])for(const lon of [-180,-179,-90,0,90,179,180]){
  const {shade,terminator}=solarPaths({lon,lat});assert.doesNotMatch(shade+terminator,/NaN|Infinity/);assert.ok(shade.length<35000&&terminator.length<35000);assert.match(shade,/Z$/);assert.doesNotMatch(terminator,/Z/);
  for(const match of terminator.matchAll(/([+-]?\d+\.\d+),([+-]?\d+\.\d+)/g)){
   const x=Number(match[1]),y=Number(match[2]);assert.ok(x>=-1000&&x<=2000&&y>=0&&y<=500);
   const phi=(90-y*180/500)*rad,delta=lat*rad,h=(x*360/1000-180-lon)*rad;
   assert.ok(Math.abs(Math.sin(phi)*Math.sin(delta)+Math.cos(phi)*Math.cos(delta)*Math.cos(h))<.00002,`${lon},${lat}: ${x},${y}`);
  }
 }
});

test('solar layer uses existing clock, respects modes and hidden state, and survives clock steps',()=>{
 const time=Date.parse('2026-12-21T12:00:00Z');
 for(const mode of ['off','line','shade']){
  const h=mapHarness(true,'60','300',mode),shade=h.el('map-night-shade'),line=h.el('map-terminator');
  let writes=0;const set=line.setAttribute;line.setAttribute=function(k,v){writes++;set.call(this,k,v);};
  h.window.threatMapSolarTick(time);const original=line.attrs.d;
  assert.equal(Boolean(original),mode!=='off');assert.equal(Boolean(shade.attrs.d),mode==='shade');
  h.window.threatMapSolarTick(time+59000);assert.equal(writes,mode==='off'?0:1);
  h.document.hidden=true;h.window.threatMapSolarTick(time+60000);assert.equal(line.attrs.d,original);
  h.document.hidden=false;h.motion.matches=true;h.el('map-animate').checked=false;h.window.threatMapSolarTick(time+60000);assert.equal(writes,mode==='off'?0:2);
  if(mode!=='off')assert.notEqual(line.attrs.d,original);
  h.window.threatMapSolarTick(time);assert.equal(line.attrs.d,original);assert.equal(writes,mode==='off'?0:3);
  h.window.threatMapSolarTick(NaN);assert.equal(writes,mode==='off'?0:3);
  assert.equal(h.frames.size,0);assert.equal(h.timers.size,0);
 }
 assert.equal(mapHarness().window.threatMapSolarTick,undefined);
});

test('mapped peers require a classified direction, external peer and country; inbound subset is unchanged',()=>{
 const {mapPeers,mapInboundPeers}=require('../web/map.js');
 const a={direction:'outbound',external_peer:'192.0.2.1',location:{country:'PL'}},b={...a,direction:'inbound'};
 const events=[a,b,{...a,direction:'internal'},{...a,direction:'unknown'},{...a,external_peer:''},{...a,location:null},{...a,location:{country:'pl'}}];
 assert.deepEqual(mapPeers(events),[a,b]);assert.deepEqual(mapPeers(events,'outbound'),[a]);assert.deepEqual(mapInboundPeers(events),[b]);
});

test('outbound arrow follows the tangent and stops at the requested fraction, without revealing the rest of the trace',()=>{
 const node=()=>({attrs:{},setAttribute(k,v){this.attrs[k]=v;}}),path=Object.assign(node(),{getAttribute:()=>'M100,20Q50,20 0,20'}),glow=node(),dot=node();
 let frame,arrivals=0;
 startArcMotion(path,glow,dot,fn=>{frame=fn;return 1;},()=>{},()=>arrivals++,1000,undefined,true,.25);
 assert.equal(dot.attrs.transform,'translate(100 20) rotate(180)');frame(0);frame(500);
 assert.equal(path.attrs['stroke-dashoffset'],'87.5');assert.equal(dot.attrs.transform,'translate(87.5 20) rotate(180)');
 frame(1000);assert.equal(path.attrs['stroke-dashoffset'],'75');assert.equal(glow.attrs['stroke-dashoffset'],'75');assert.equal(dot.attrs.transform,'translate(75 20) rotate(180)');assert.equal(arrivals,1);
});

test('both map views show outbound direction and correct stop or detection, without inbound markers or heat',()=>{
 const a={direction:'outbound',external_peer:'192.0.2.1',location:{country:'PL'},time:'2026-12-11T08:00:00Z',action:'unknown'};
 for(const room of [false,true]){
  const h=mapHarness(room),blocked={...a,action:'blocked'};
  h.window.threatMapUpdate([],[],true,[a],[a],[a],[a]);assert.equal(h.arcs.children.length,0);
  h.window.threatMapUpdate([],[],false,[a,blocked],[a,blocked],[a],[a]);
  assert.equal(h.arcs.children.length,3);assert.equal(h.el('map-markers').children.length,0);assert.equal(h.el('map-land').children[1].attrs['data-heat'],undefined);
  assert.match(h.el('map-note').textContent,/IPS: 0 inbound \/ 2 outbound mapped/);
  for(const g of h.arcs.children){
   assert.equal(g.dataset.direction,'outbound');const find=c=>g.children.find(n=>n.attrs.class===c);
   assert.match(find('event-arc').attrs.d,/^M530,110.*550,110$/);
   assert.ok(find('outbound-arrow'));assert.equal(Boolean(find('outbound-guide')),g.children[0].textContent.includes('drop')||g.children[0].textContent.includes('blocked action'));
   const arrival=find('room-intercept'),blocked=Boolean(find('outbound-guide'));
   assert.equal(arrival.attrs.color,room?(blocked?'var(--room-light-success,#86dcb0)':'var(--room-light-ips,#51d6ff)'):(blocked?'#86dcb0':'#51d6ff'));const geo=arcGeometry(find('event-arc').attrs.d),stop=geo.at(blocked?Math.min(geo.length*.25,45):geo.length);assert.equal(arrival.attrs.transform,`translate(${stop.x} ${stop.y})`);
  }
  // Run the frame scheduler at start and arrival, then verify the solid trace.
  for(const [id,fn] of [...h.frames]){h.frames.delete(id);fn(0);}
  for(const [id,fn] of [...h.frames]){h.frames.delete(id);fn(2500);}
  for(const g of h.arcs.children){const path=g.children.find(n=>n.attrs.class==='event-arc');const len=arcGeometry(path.attrs.d).length,travel=g.children.some(n=>n.attrs.class==='outbound-guide')?Math.min(len*.25,45):len;assert.ok(Math.abs(Number(path.attrs['stroke-dashoffset'])-(len-travel))<1e-8);assert.ok(g.classList.contains('outbound-arrived'));assert.ok(g.children.at(-1).classList.contains('arrived'));}
  h.window.threatMapUpdate([],[],true,[a],[a]);assert.equal(h.arcs.children.length,0);assert.equal(h.timers.size,0);
 }
});

test('outbound effects exclude invalid geography and respect same-country, motion, destination and visibility lifecycle',()=>{
 const a={direction:'outbound',external_peer:'192.0.2.1',location:{country:'DE'},action:'blocked'},h=mapHarness(true);
 h.add(0,true);
 const send=events=>h.window.threatMapUpdate([],[],false,events,events);
 send([{...a,direction:'internal'},{...a,direction:'unknown'},{...a,location:{country:'XX'}},{...a,external_peer:''}]);assert.equal(h.arcs.children.length,0);
 send([a]);assert.match(h.arcs.children[0].children.find(n=>n.attrs.class==='event-arc').attrs.d,/^M530,110C.*530,110$/);
 h.motion.matches=true;h.motion.fire('change');send([a]);assert.equal(h.arcs.children.length,2);
 h.motion.matches=false;h.motion.fire('change');h.el('map-animate').checked=false;h.el('map-animate').fire('change');send([a]);assert.equal(h.arcs.children.length,0);
 h.el('map-animate').checked=true;h.el('map-animate').fire('change');h.el('map-destination').value='';h.el('map-destination').fire('change');send([a]);assert.equal(h.arcs.children.length,0);
 h.el('map-destination').value='DE';h.el('map-destination').fire('change');send([a]);assert.equal(h.arcs.children.length,1);
 h.document.hidden=true;h.document.fire('visibilitychange');send([a]);assert.equal(h.arcs.children.length,0);assert.equal(h.frames.size,0);assert.equal(h.timers.size,0);
 h.document.hidden=false;h.window.threatMapUpdate([],[],true,[a],[a]);assert.equal(h.arcs.children.length,0);send([a]);assert.equal(h.arcs.children.length,1);
 h.window.threatMapClearRoomEffects();assert.equal(h.arcs.children.length,0);
});

test('inbound and outbound share family and global limits, reserving room for DNS',()=>{
 const a={direction:'outbound',external_peer:'192.0.2.1',location:{country:'PL'},action:'blocked'},b={...a,direction:'inbound'},mixed=Array.from({length:100},(_,i)=>i%2?a:b);
 for(const room of [false,true]){
  const h=mapHarness(room),e={location:{country:'PL'},rule:'DROP_INPUT'};h.add(0,true);
  h.window.threatMapUpdate([e],Array(100).fill(e),false,mixed,mixed,mixed,mixed);
  assert.equal(h.arcs.children.length,room?18:20);assert.equal(h.frames.size,h.arcs.children.length);
  if(room){for(const family of ['firewall','ips','blocklists'])assert.equal(h.arcs.children.filter(g=>g.dataset.family===family).length,6);h.window.threatMapDNSHit(true);assert.equal(h.arcs.children.length,19);}
  h.window.fire('pagehide');assert.equal(h.arcs.children.length,0);assert.equal(h.frames.size,0);assert.equal(h.timers.size,0);
 }
});


test('Security Operations lights are bounded, clipped to night, and only update on existing minute tick',()=>{
 const t=Date.parse('2026-12-12T08:00:00Z');
 for(const feel of ['security-operations','command-center'])for(const mode of ['off','line','shade']){
  const h=mapHarness(true,'60','300',mode,feel),lights=h.el('ops-night-lights'),defs=h.el('ops-night-defs');
  const active=feel==='security-operations'&&mode!=='off';
  assert.equal(Boolean(lights.children.length),active);
  assert.ok(lights.children.length<=300);
  if(!active){h.window.threatMapSolarTick(t);assert.equal(defs.children.length,0);continue;}
  assert.equal(lights.attrs['clip-path'],'url(#ops-night-clip)');
  const clip=defs.children[0].children[0];let writes=0;const set=clip.setAttribute;clip.setAttribute=function(k,v){writes++;set.call(this,k,v);};
  h.window.threatMapSolarTick(t);assert.ok(clip.attrs.d.length>0);const initial=clip.attrs.d;
  h.window.threatMapSolarTick(t+1000);assert.equal(writes,1);
  h.document.hidden=true;h.window.threatMapSolarTick(t+60000);assert.equal(writes,1);
  h.document.hidden=false;h.window.threatMapSolarTick(t+60000);assert.equal(writes,2);assert.notEqual(clip.attrs.d,initial);
  assert.equal(h.frames.size,0);assert.equal(h.timers.size,0);
 }
});
test('SOC anchor, inbound glyphs and reset are local to presentation; reset preserves thermal observations',()=>{
 const h=mapHarness(true,'60','300','shade','security-operations');
 assert.equal(h.el('map-reset').disabled,true);
 assert.equal(h.el('map-target').children[0].attrs.class,'ops-anchor');
 h.add();h.add();assert.equal(h.arcs.children.length,1);
 assert.equal(h.el('map-markers').children[0].attrs.class,'ops-marker');
 assert.equal(h.arcs.children[0].children.find(n=>n.attrs.class==='event-arc').attrs.stroke,'var(--room-light-firewall,#ff365c)');
 h.el('map-zoom-in').fire('click');assert.equal(h.el('map-reset').disabled,false);
 h.el('map-reset').fire('click');assert.equal(h.el('map-reset').disabled,true);
 assert.equal(h.el('world-map').attrs.viewBox,'0 0 1000 500');assert.equal(h.el('map-motion-layer').attrs.viewBox,'0 0 1000 500');
 assert.equal(h.arcs.children.length,1);
 assert.equal(h.el('map-land').children[1].attrs['data-heat'],3);
});

const sentinelRegions=['atlantic','asia-pacific','americas'];
const sentinelWorld=vm.runInNewContext(fs.readFileSync('web/world-data.js','utf8')+'\nthreatMapWorld');
test('Sentinel three full-world orientations retain all countries and bring the selected region toward the centre',()=>{
 const {globeProjection,globeRegion,globePolarIce}=require('../web/map.js');
 const points=new Map(sentinelWorld.filter(r=>r[0]).map(r=>[r[0],[r[2],r[3]]]));
 for(const [code,region] of [['SE','atlantic'],['AU','asia-pacific'],['US','americas']]){
  assert.equal(globeRegion(points.get(code)),region);
  const g=globeProjection(region);
  assert.ok(Math.abs(g.point(...points.get(code))[0]-500)<30,code);
  for(const [id,p] of points){const [x,y]=g.point(...p);assert.ok(Math.hypot(x-500,y-250)<=213.000001,id);}
  for(let lon=-180;lon<=180;lon+=5)for(let lat=-90;lat<=90;lat+=5){const p=g.point(...project(lon,lat));assert.ok(Math.hypot(p[0]-500,p[1]-250)<=213.000001);}
  for(const lat of [-90,90])assert.ok(Math.abs(g.localPoint(500,project(0,lat)[1])[1]-250)>200);
  assert.match(globePolarIce(g),/^M.*Z$/);assert.doesNotMatch(globePolarIce(g),/NaN|Infinity/);
 }
 assert.equal(globeRegion(null),'atlantic');
});
test('Sentinel silhouette follows the projected seam and polar edges, not the event clip circle',()=>{
 const {globeProjection,globeSilhouette}=require('../web/map.js');
 for(const region of sentinelRegions){
  const g=globeProjection(region),d=globeSilhouette(g);
  assert.match(d,/^M[^M]+Z$/);assert.doesNotMatch(d,/NaN|Infinity/);
  const points=[...d.matchAll(/[ML](-?[\d.]+),(-?[\d.]+)/g)].map(m=>[+m[1],+m[2]]);
  assert.ok(points.length<=400);
  const close=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1])<.02;
  for(const [x,y] of [[0,0],[1000,0],[1000,500],[0,500],[0,250],[1000,250],[500,0],[500,500]]){
   assert.ok(points.some(p=>close(p,g.localPoint(x,y))),`${region}: ${x},${y}`);
  }
  for(const p of points)assert.ok(Math.hypot(p[0]-500,p[1]-250)<214);
  assert.equal(d,globeSilhouette(globeProjection('atlantic')));
 }
});
test('Sentinel shifted land geometry retains all bundled countries and clips polygons on the new seam',()=>{
 const {globeProjection,globeLand}=require('../web/map.js');
 for(const region of sentinelRegions){const g=globeProjection(region);
  for(const [code,name,,,path] of sentinelWorld){if(!path)continue;const d=globeLand(path,g);assert.ok(d.length,code||name);assert.doesNotMatch(d,/NaN|Infinity/);for(const m of d.matchAll(/[ML](-?[\d.]+),(-?[\d.]+)/g))assert.ok(Math.hypot(+m[1]-500,+m[2]-250)<=213.02,code);}
  const x=g.shift>0?g.shift:g.shift+1000,ring=`M${x-10},240L${x+10},240L${x+10},260L${x-10},260Z`;
  const d=globeLand(ring,g);assert.equal((d.match(/M/g)||[]).length,2);
  for(const part of d.match(/M[^Z]+Z/g)){const xs=[...part.matchAll(/[ML](-?[\d.]+),(-?[\d.]+)/g)].map(m=>+m[1]);assert.ok(Math.max(...xs)-Math.min(...xs)<20);}
 }
});
test('Sentinel solar geometry covers both day and night, including equinox and dateline',()=>{
 const {globeProjection,globeSolar}=require('../web/map.js');
 for(const region of sentinelRegions)for(const lon of [-180,-90,0,90,179])for(const lat of [-23,0,23]){
  const p=globeSolar({lon,lat},globeProjection(region));assert.match(p.shade,/^M.*Z$/);assert.match(p.terminator,/^M/);assert.doesNotMatch(p.shade+p.terminator,/NaN|Infinity/);
  for(const m of (p.shade+p.terminator).matchAll(/[ML](-?[\d.]+),(-?[\d.]+)/g))assert.ok(Math.hypot(+m[1]-500,+m[2]-250)<=213.02);
 }
});
test('Sentinel projected night polygons agree with the solar horizon in every orientation',()=>{
 const {globeProjection,globeSolar}=require('../web/map.js'),r=Math.PI/180;
 function contains(point,ring){
  let inside=false;
  for(let i=0,j=ring.length-1;i<ring.length;j=i++){
   const [x,y]=ring[i],[a,b]=ring[j];
   if((y>point[1])!==(b>point[1])&&point[0]<(a-x)*(point[1]-y)/(b-y)+x)inside=!inside;
  }
  return inside;
 }
 for(const region of sentinelRegions){const g=globeProjection(region);
  for(const lon of [-180,-110,-15,0,85,179])for(const lat of [-23.4,0,23.4]){
   const {shade}=globeSolar({lon,lat},g);
   const rings=(shade.match(/M[^Z]+Z/g)||[]).map(d=>[...d.matchAll(/[ML](-?[\d.]+),(-?[\d.]+)/g)].map(m=>[+m[1],+m[2]]));
   for(let x=-175;x<=175;x+=10)for(let y=-85;y<=85;y+=10){
    const solarDot=Math.sin(y*r)*Math.sin(lat*r)+Math.cos(y*r)*Math.cos(lat*r)*Math.cos((x-lon)*r);
    if(Math.abs(solarDot)<.025)continue;
    assert.equal(rings.some(ring=>contains(g.point(...project(x,y)),ring)),solarDot<0,`${region}: ${lon},${lat}: ${x},${y}`);
   }
  }
 }
});
test('Sentinel DNS local effect remains inside the disk even at the edge',()=>{
 const {globeDNS}=require('../web/map.js');
 for(const a of [[500,250],[724,250],[276,250],[500,26],[500,474]]){
  const {d,barrier}=globeDNS(a);for(const m of (d+' '+barrier).matchAll(/(-?[\d.]+),(-?[\d.]+)/g))assert.ok(Math.hypot(+m[1]-500,+m[2]-250)<=224.001);
 }
});
test('Sentinel curves remain inside the projected disk, including same-country loops',()=>{
 const {globeCurve}=require('../web/map.js');
 for(const a of [[500,250],[724,250],[500,26],[300,250]])for(const b of [[500,250],[724,250],[500,474],a]){
  const path=globeCurve(a,b),nums=[...path.matchAll(/-?\d+(?:\.\d+)?(?:e[+-]?\d+)?/gi)].map(m=>Number(m[0]));
  assert.equal(nums.length%2,0);assert.doesNotMatch(path,/NaN|Infinity/);
  for(let i=0;i<nums.length;i+=2)assert.ok(Math.hypot(nums[i]-500,nums[i+1]-250)<=224.000001,path);
 }
});

test('all motion uses bounded geometry without SVG reads, preserving outbound stop and arrival',()=>{
  const element=()=>({attrs:{},setAttribute(k,v){this.attrs[k]=v;}});
  let frame,arrived=0;
  const path=Object.assign(element(),{getAttribute:()=>{throw Error('geometry must be reused');},getTotalLength:()=>{throw Error('SVG read');},getPointAtLength:()=>{throw Error('SVG read');}});
  const glow=element(),dot=element(),geo=arcGeometry('M0,0Q200,100 400,200');
  startArcMotion(path,glow,dot,fn=>{frame=fn;return 1;},()=>{},()=>arrived++,1000,undefined,true,.25,geo);
  frame(10000);frame(10500);assert.ok(Math.abs(+dot.attrs.transform.match(/translate\(([^ ]+)/)[1]-50)<1e-8);
  frame(11000);assert.ok(Math.abs(+dot.attrs.transform.match(/translate\(([^ ]+)/)[1]-100)<1e-8);
  assert.equal(arrived,1);assert.ok(Math.abs(+path.attrs['stroke-dashoffset']-geo.length*.75)<1e-8);
  assert.equal(path.attrs.pathLength,String(geo.length));
});


test('Sentinel decorative dial is sparse, clockwise and inside the default view',()=>{
 const {globeDial}=require('../web/map.js'),dial=globeDial();
 assert.equal(dial.length,24);
 assert.deepEqual(dial.filter(t=>t.major).map(t=>t.angle),Array.from({length:12},(_,i)=>i*30));
 assert.deepEqual(dial[0].label,[500,10]);
 for(const t of dial){
  for(const p of [t.start,t.end,...(t.label?[t.label]:[])]){
   assert.ok(p[0]>=250&&p[0]<=750&&p[1]>=0&&p[1]<=500);
   assert.ok(Math.hypot(p[0]-500,p[1]-250)>213);
  }
  assert.equal(!!t.label,t.major);
 }
});

test('numerical arc-length tables match high-resolution reference for flat and globe paths',()=>{
  const {dnsGeometry,globeCurve,globeDNS}=require('../web/map.js');
  const paths=[curve([500,250],[505,250]),curve([999,150],[1,160]),curve([0,0],[0,0]),curve([500,250],[500.5,250]),curve([0,0],[1000,500]),dnsGeometry([0,0]).d,globeCurve([500,250],[500,250]),globeCurve([300,250],[700,250]),globeDNS([500,250]).d];
  for(const d of paths){
    const n=d.match(/-?\d+(?:\.\d+)?(?:e[+-]?\d+)?/gi).map(Number),cubic=d.includes('C');
    const count=16384,positions=[],lengths=[0];
    for(let i=0;i<=count;i++){
      const t=i/count,u=1-t;
      // Independent de Casteljau evaluation.
      let p=[];for(let j=0;j<n.length;j+=2)p.push([n[j],n[j+1]]);
      while(p.length>1)p=p.slice(1).map((b,j)=>[u*p[j][0]+t*b[0],u*p[j][1]+t*b[1]]);
      positions.push(p[0]);if(i)lengths.push(lengths[i-1]+Math.hypot(p[0][0]-positions[i-1][0],p[0][1]-positions[i-1][1]));
    }
    assert.equal(n.length,cubic?8:6);
    const g=arcGeometry(d),ref=lengths[count];
    assert.ok(Math.abs(g.length-ref)<.03,`${d}: ${g.length-ref}`);
    assert.deepEqual(g.at(0),{x:n[0],y:n[1]});assert.deepEqual(g.at(g.length),{x:n.at(-2),y:n.at(-1)});
    for(let i=1;i<100;i++){
      const target=ref*i/100,j=lengths.findIndex(l=>l>=target),f=(target-lengths[j-1])/(lengths[j]-lengths[j-1]);
      const [x,y]=positions[j-1].map((v,k)=>v+f*(positions[j][k]-v)),p=g.at(g.length*i/100);
      assert.ok(Math.hypot(p.x-x,p.y-y)<.04,`${d}: ${i}%`);
    }
  }
  const zero=arcGeometry('M0,0Q0,0 0,0');assert.equal(zero.length,0);assert.deepEqual(zero.at(1),{x:0,y:0});
});


test('marker reconciliation preserves unchanged nodes, order and bounded current membership',()=>{
 const {reconcileMarkers}=require('../web/map.js');const children=[];let created=0,moves=0;
 const parent={get firstChild(){return children[0]||null;},insertBefore(node,before){moves++;node.remove();const index=before===null?children.length:children.indexOf(before);assert.ok(index>=0);children.splice(index,0,node);}};
 const item=(key,signature)=>({key,signature,create(){created++;return {key,signature,get nextSibling(){return children[children.indexOf(this)+1]||null;},remove(){const i=children.indexOf(this);if(i>=0)children.splice(i,1);}};}});
 let state=reconcileMarkers(parent,new Map(),[item('fw:SE','1'),item('ips:US','1')]);const first=children[0],second=children[1];assert.equal(created,2);assert.equal(moves,2);
 state=reconcileMarkers(parent,state,[item('fw:SE','1'),item('ips:US','1')]);assert.equal(created,2);assert.equal(moves,2);assert.equal(children[0],first);assert.equal(children[1],second);
 state=reconcileMarkers(parent,state,[item('ips:US','1'),item('fw:SE','2')]);assert.equal(children[0],second);assert.notEqual(children[1],first);assert.equal(created,3);
 state=reconcileMarkers(parent,state,[item('ips:US','1')]);assert.deepEqual(children,[second]);assert.equal(state.size,1);
 state=reconcileMarkers(parent,state,[]);assert.equal(state.size,0);assert.equal(children.length,0);
});

test('Tactical echo has three bright dashes and three decreasing tail segments, never outside the curve',()=>{
 const {tacticalTrail}=require('../web/map.js'),g=arcGeometry('M0,0Q50,0 100,0');
 assert.deepEqual(tacticalTrail(g,0),['','','','']);
 const trail=tacticalTrail(g,90);
 assert.equal((trail[0].match(/M/g)||[]).length,3);
 assert.deepEqual(trail.slice(1).map(s=>(s.match(/M/g)||[]).length),[1,1,1]);
 assert.match(trail[0],/^M85\.00 0\.00L90\.00 0\.00/);
 assert.equal(tacticalTrail(g,4).filter(Boolean).length,1);
 const h=mapHarness(true,'60','300','shade','tactical');
 h.add();h.add();
 assert.equal(h.arcs.children.length,1);
 assert.equal(h.arcs.children[0].children.filter(n=>n.attrs.class==='tactical-echo').length,4);
 assert.equal(h.arcs.children[0].children.find(n=>n.attrs.class==='event-arc').attrs.visibility,'hidden');
 assert.equal(h.el('ops-night-lights').children.length,0);
 h.document.hidden=true;h.document.fire('visibilitychange');
 assert.equal(h.arcs.children.length,0);assert.equal(h.frames.size,0);
});


test('Tactical ring crossings follow the bounded numerical arc and actual travel cutoff',()=>{
 const inbound=arcGeometry('M250,0Q125,0 0,0').ringCrossings([0,0]);
 assert.deepEqual(inbound.map(hit=>hit.radius),[190,135,90,55,25]);
 for(const hit of inbound){assert.ok(Math.abs(hit.distance-(250-hit.radius))<1e-8);assert.ok(Math.abs(hit.angle)<1e-8);}
 const outbound=arcGeometry('M0,0Q125,0 250,0');
 assert.deepEqual(outbound.ringCrossings([0,0],.18).map(hit=>hit.radius),[25]);
 assert.deepEqual(outbound.ringCrossings([0,0],.08),[]);
 const local=arcGeometry('M0,0Q100,0 0,0').ringCrossings([0,0]);
 assert.deepEqual(local.map(hit=>hit.radius),[25,25]);
 assert.ok(Math.abs(local[0].distance-25)<1e-8&&Math.abs(local[1].distance-75)<1e-8);
 assert.ok(!arcGeometry('M-40,25Q0,25 40,25').ringCrossings([0,0]).some(hit=>hit.radius===25));
});
test('Tactical ring echo is a short symmetric segment on its actual circle',()=>{
 const {reticleFlashPaths}=require('../web/map.js'),center=[530,110];
 for(const radius of [25,55,90,135,190]){
  const paths=reticleFlashPaths(center,radius,.7);
  assert.deepEqual(paths.map(p=>p.opacity),[.18,.48,1,.48,.18]);
  for(const path of paths){
   const parts=path.d.match(/^M(-?[\d.]+) (-?[\d.]+)A[\d.]+ [\d.]+ 0 0 1 (-?[\d.]+) (-?[\d.]+)$/);
   assert.ok(parts);
   for(const [x,y] of [[+parts[1],+parts[2]],[+parts[3],+parts[4]]])assert.ok(Math.abs(Math.hypot(x-center[0],y-center[1])-radius)<.01);
  }
 }
});
test('Tactical ring echoes appear once per crossed ring using only existing motion and lifetime',()=>{
 const h=mapHarness(true,'60','300','shade','tactical',[['US','United States',100,110,'M0,0']]);
 h.add(0,true);
 const e={location:{country:'US'},rule:'DROP_INPUT'};
 h.window.threatMapUpdate([e],[e],false);
 const g=h.arcs.children[0],geometry=arcGeometry(g.children.find(n=>n.attrs.class==='event-arc').attrs.d);
 const hits=geometry.ringCrossings([530,110]),flash=()=>g.children.filter(n=>n.attrs.class==='tactical-ring-flash');
 assert.equal(hits.length,5);assert.equal(flash().length,0);
 const frameAt=t=>{for(const [id,fn] of [...h.frames]){h.frames.delete(id);fn(t);}};
 frameAt(0);assert.equal(flash().length,0);
 const travel=1100;
 for(const [i,hit] of hits.entries()){
  frameAt(hit.distance/geometry.length*travel+1);
  assert.equal(flash().length,i+1);assert.equal(flash().at(-1).children.length,5);
  assert.equal(flash().at(-1).attrs.stroke,'var(--room-light-success,#64ff45)');
  assert.equal(h.frames.size,1);assert.equal(h.timers.size,1);
 }
 flash()[0].fire('animationend');assert.equal(flash().length,4);
 frameAt(travel);assert.equal(flash().length,4);assert.equal(h.frames.size,0);
 h.window.threatMapClearRoomEffects();assert.equal(h.arcs.children.length,0);assert.equal(h.timers.size,0);
});
test('Tactical DNS uses fading dashes, flashes only crossed rings and retains the local barrier',()=>{
 const h=mapHarness(true,'60','300','shade','tactical');
 h.add(0,true);h.window.threatMapDNSHit(true);h.window.threatMapDNSHit(true);
 assert.equal(h.arcs.children.length,1);const g=h.arcs.children[0];
 assert.equal(g.attrs.class,'dns-effect');
 assert.equal(g.children.filter(n=>n.attrs.class==='tactical-echo').length,4);
 assert.equal(g.children.find(n=>n.attrs.class==='event-arc').attrs.visibility,'hidden');
 const frameAt=t=>{for(const [id,fn] of [...h.frames]){h.frames.delete(id);fn(t);}};
 const geometry=arcGeometry(g.children.find(n=>n.attrs.class==='event-arc').attrs.d);
 const hits=geometry.ringCrossings([530,110]);
 const flash=()=>g.children.filter(n=>n.attrs.class==='tactical-ring-flash');
 assert.deepEqual(hits.map(hit=>hit.radius),[25,55]);
 frameAt(0);assert.equal(flash().length,0);
 for(const [i,hit] of hits.entries()){
  const time=hit.distance/geometry.length*1300;
  frameAt(time-1);assert.equal(flash().length,i);
  frameAt(time+1);assert.equal(flash().length,i+1);
  assert.equal(flash().at(-1).attrs.stroke,'var(--room-light-success,#64ff45)');
  assert.equal(flash().at(-1).children.length,5);
  assert.equal(h.frames.size,1);assert.equal(h.timers.size,1);
 }
 frameAt(1100);
 assert.ok(g.children.find(n=>n.attrs.class==='dns-barrier').classList.contains('dns-barrier-visible'));
 assert.ok(g.children.some(n=>n.attrs.class==='tactical-echo'&&n.attrs.d));
 assert.equal(flash().length,2);
 flash()[0].fire('animationend');assert.equal(flash().length,1);
 frameAt(1300);assert.ok(g.classList.contains('dns-arrived'));assert.equal(flash().length,1);
 h.document.hidden=true;h.document.fire('visibilitychange');assert.equal(h.arcs.children.length,0);assert.equal(h.timers.size,0);
});

test('Minimal incoming trajectories fade before arrival and retain bounded lifecycle',()=>{
 const {minimalHeadOpacity}=require('../web/map.js');
 assert.equal(minimalHeadOpacity(0),1);
 assert.ok(minimalHeadOpacity(.85)>0&&minimalHeadOpacity(.85)<1);
 assert.equal(minimalHeadOpacity(.96),0);
 assert.equal(minimalHeadOpacity(1),0);
 const h=mapHarness(true,'60','300','shade','threat-wall');
 h.add();h.add();
 const g=h.arcs.children[0],gradient=g.querySelector('linearGradient');
 assert.ok(gradient);
 assert.equal(gradient.children[0].attrs['stop-opacity'],'0');
 assert.equal(gradient.children.at(-1).attrs['stop-opacity'],'1');
 assert.match(g.querySelector('.event-arc').attrs.stroke,/^url\(#minimal-arc-/);
 h.add(0,true);
 assert.equal(h.arcs.children.length,0);
});

test('Minimal trail moves its transparent rear along the curve and clears before inbound arrival',()=>{
 const node=()=>({attrs:{},setAttribute(k,v){this.attrs[k]=v;}});
 const geo=arcGeometry('M0,0Q100,0 200,0'),path={...node(),getAttribute:()=> 'url(#trail)'},glow=node(),dot=node(),gradient=node();
 let frame,arrivals=0;
 startArcMotion(path,glow,dot,fn=>{frame=fn;return 1;},()=>{},()=>arrivals++,1000,undefined,false,1,geo,null,true,gradient);
 assert.equal(path.attrs['stroke-opacity'],'0');
 frame(1000);frame(1500);
 assert.equal(Number(gradient.attrs.x1),4);
 assert.equal(Number(gradient.attrs.x2),100);
 assert.equal(Number(path.attrs['stroke-dashoffset']),-4);
 frame(1800);
 assert.equal(Number(gradient.attrs.x1),64);
 assert.equal(Number(gradient.attrs.x2),160);
 assert.equal(Number(glow.attrs['stroke-dashoffset']),-64);
 assert.ok(Number(path.attrs['stroke-opacity'])<1);
 frame(1960);
 assert.equal(path.attrs['stroke-opacity'],'0');
 assert.equal(dot.attrs.opacity,'0');
 assert.equal(arrivals,0);
 frame(2000);assert.equal(arrivals,1);
});

test('room event palettes retain native fallback colors while using shared light family roles',()=>{
 const {roomEventPalette}=require('../web/map.js');
 const native={DROP_INPUT:'#ff4569',DROP_HOSTILE:'#d78bfa',DROP_FORWARD:'#ffb34e',IPS:'#51d6ff',BLOCKLIST:'#e9c34b',DNS:'#a78bfa'};
 const palette=roomEventPalette(native);
 assert.deepEqual(palette,{DROP_INPUT:'var(--room-light-firewall,#ff4569)',DROP_HOSTILE:'var(--room-light-hostile,#d78bfa)',DROP_FORWARD:'var(--room-light-forward,#ffb34e)',IPS:'var(--room-light-ips,#51d6ff)',BLOCKLIST:'var(--room-light-warning,#e9c34b)',DNS:'var(--room-light-dns,#a78bfa)'});
 const grouped=roomEventPalette(native,true);
 for(const rule of ['DROP_INPUT','DROP_HOSTILE','DROP_FORWARD'])assert.equal(grouped[rule],`var(--room-light-firewall,${native[rule]})`);
 assert.equal(grouped.IPS,palette.IPS);assert.equal(grouped.DNS,palette.DNS);
});
