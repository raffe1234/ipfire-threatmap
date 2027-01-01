// SPDX-FileCopyrightText: 2026 raffe1234
// SPDX-License-Identifier: AGPL-3.0-or-later
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const {preferences}=require('../web/preferences.js');
const {startSkin,aurora,snowySize,snowfall}=require('../web/skins.js');
function fixture({source='live',view='situationroom',feel='command-center',selected='aurora',style='subtle',motion='slow',snow='true',hidden=false,reduced=false,forced=false,context=true,headerWidth=1920,headerHeight=80,colorMix=true,tone}={}){
 const entries=new Map(), prefs=preferences({getItem:k=>entries.get(k),setItem:(k,v)=>entries.set(k,v),removeItem:k=>entries.delete(k)},new Set());
 prefs.write('room-'+source,'skin',selected);prefs.write('room-'+source,'skinStyle',style);if(motion!==null)prefs.write('room-'+source,'skinMotion',motion);prefs.write('room-'+source,'skinSnow',snow);
 let paints=0,strokes=0,arcs=0;
 function ctx(){return {createLinearGradient:()=>({addColorStop:(offset,color)=>{assert.ok(offset>=0&&offset<=1);assert.doesNotMatch(color,/NaN|Infinity/);}}),beginPath(){},moveTo(x,y){assert.ok(Number.isFinite(x)&&Number.isFinite(y))},lineTo(x,y){assert.ok(Number.isFinite(x)&&Number.isFinite(y))},closePath(){},fill(){paints++},stroke(){strokes++},arc(x,y,r){assert.ok([x,y,r].every(Number.isFinite)&&r>0);arcs++}};}
 const node=()=>({children:[],attrs:{},append(n){this.children.push(n)},prepend(n){this.children.unshift(n)},setAttribute(k,v){this.attrs[k]=v},getContext(){return (typeof context==='function'?context(this.attrs['data-skin-layer']):context)?ctx():null}});
 const header=Object.assign(node(),{clientWidth:headerWidth,clientHeight:headerHeight}),root={dataset:{view,source,feel,skinTone:tone},style:{setProperty(k,v){this[k]=v}}};
 const body=Object.assign(node(),{clientWidth:1920,clientHeight:1080});
 const doc={documentElement:root,body,hidden,handlers:{},querySelector:s=>{assert.equal(s,'.wall-header');return header},createElement:node,addEventListener(k,v){this.handlers[k]=v}};
 const media=matches=>({matches,addEventListener(k,v){this[k]=v}});
 const reducedMedia=media(reduced),forcedMedia=media(forced);
 const win={handlers:{},CSS:{supports:(property,value)=>property==='color'&&value==='color-mix(in srgb,black,white)'&&colorMix},matchMedia:s=>s.includes('reduced-motion')?reducedMedia:forcedMedia,addEventListener(k,v){this.handlers[k]=v}};
 return {prefs,entries,header,body,root,doc,win,reducedMedia,forcedMedia,paints:()=>paints,strokes:()=>strokes,arcs:()=>arcs,start:()=>startSkin(win,doc,prefs)};
}
test('Skin defaults, validation, per-room storage, Feel independence and reset',()=>{
 const {prefs,entries}=fixture({selected:'none'});
 assert.equal(prefs.read('room-demo','skin','none'),'none');assert.equal(prefs.read('room-live','skin','none'),'none');
 for(const field of ['skin','skinStyle','skinIntensity','skinMotion','skinSnow'])assert.throws(()=>prefs.write('live',field,'none'));
 for(const value of ['<svg>','Christmas','Winter','Aurora','constructor','__proto__'])assert.equal(prefs.write('room-live','skin',value),false);
 for(const value of ['0','101','1e2','60.0','true','99'])assert.equal(prefs.write('room-live','skinIntensity',value),false);
 assert.equal(prefs.write('room-live','skinMotion','true'),false);
 assert.equal(prefs.read('room-demo','skinSnow','true'),'true');
 assert.equal(prefs.read('room-demo','skinStyle','subtle'),'subtle');
 for(const invalid of ['Subtle','high','100','<bad>','__proto__'])assert.equal(prefs.write('room-live','skinStyle',invalid),false);
 assert.equal(prefs.write('room-live','skinStyle','extreme'),true);assert.equal(prefs.read('room-demo','skinStyle','subtle'),'subtle');
 for(const invalid of ['off','1','False','',false])assert.equal(prefs.write('room-live','skinSnow',invalid),false);
 assert.equal(prefs.write('room-live','skinSnow','false'),true);assert.equal(prefs.read('room-demo','skinSnow','true'),'true');
 assert.equal(prefs.write('room-live','skin','christmas'),true);assert.equal(prefs.read('room-live','skin','none'),'christmas');
 assert.equal(prefs.write('room-live','skin','aurora'),true);assert.equal(prefs.write('room-live','skinIntensity','100'),true);
 prefs.write('room-live','skinMotion','still');prefs.write('room-live','feel','sentinel');
 assert.equal(prefs.read('room-live','skin','none'),'aurora');assert.equal(prefs.read('room-demo','skin','none'),'none');
 assert.equal(prefs.write('room-demo','skin','winter'),true);prefs.reset('general');assert.equal(prefs.read('room-live','skin','none'),'aurora');
 prefs.reset('room-live');assert.equal(prefs.read('room-live','skinStyle','subtle'),'subtle');assert.equal(prefs.read('room-live','skin','none'),'none');assert.equal(prefs.read('room-live','skinIntensity','60'),'60');assert.equal(prefs.read('room-live','skinMotion','slow'),'slow');assert.equal(prefs.read('room-live','skinSnow','true'),'true');assert.equal(prefs.read('room-demo','skin','none'),'winter');
 entries.set('ipfire-threatmap.v1.room-live.skin','<bad>');assert.equal(prefs.read('room-live','skin','none'),'none');
});
test('None or non-Situation Room allocates no artwork or event listeners',()=>{
 for(const opts of [{selected:'none'},{selected:'none',style:'extreme'},{view:'dashboard'},{view:'settings'}]){const f=fixture(opts);f.start();assert.equal(f.header.children.length,0);assert.deepEqual(f.doc.handlers,{});assert.deepEqual(f.win.handlers,{});assert.equal(f.root.dataset.skin,undefined);assert.equal(f.root.dataset.skinStyle,undefined);assert.equal(f.body.children.length,0);}
});
test('All current Feels and both sources share the same bounded art and never change their data scope',()=>{
 for(const selected of ['aurora','winter','christmas'])for(const feel of ['command-center','security-operations','sentinel','tactical','future-feel'])for(const source of ['live','demo']){
  const f=fixture({selected,feel,source});f.root.dataset.firewallId=source==='live'?'2':'0';f.start();
  assert.equal(f.root.dataset.skin,selected);assert.equal(f.root.dataset.skinStyle,'subtle');assert.equal(f.body.children.length,0);assert.equal(f.root.dataset.feel,feel);assert.equal(f.root.dataset.source,source);assert.equal(f.root.dataset.firewallId,source==='live'?'2':'0');
  assert.equal(f.root.style['--skin-intensity'],'0.6');assert.equal(f.header.children.length,1);
  const [slot]=f.header.children;assert.equal(slot.className,'skin-header-art');assert.equal(slot.attrs['aria-hidden'],'true');assert.equal(slot.children.length,2);
  assert.deepEqual(slot.children.map(c=>c.attrs['data-skin-layer']),['0','1']);
  assert.ok(slot.children.every(c=>c.width===960&&c.height<=192));
  if(selected==='aurora'){assert.ok(slot.children.every(c=>c.height===192));assert.equal(f.paints(),960);assert.equal(f.root.dataset.skinSnow,undefined);}
  else{
   assert.deepEqual(slot.children.map(c=>c.height),[40,80]);assert.equal(f.root.dataset.skinSnow,'on');
   if(selected==='winter'){assert.equal(f.strokes(),38);assert.equal(f.arcs(),168);assert.equal(f.paints(),168);}
   else{assert.equal(f.strokes(),27);assert.equal(f.arcs(),186);assert.equal(f.paints(),193);}
  }
 }
});
test('Explicit skin motion survives OS changes; static, hidden, fullscreen and page lifecycle still pause',()=>{
 for(const selected of ['aurora','winter','christmas']){
 const f=fixture({selected});f.start();const n=f.paints(),strokes=f.strokes();assert.equal(f.root.dataset.skinMotion,'slow');
 f.doc.hidden=true;f.doc.handlers.visibilitychange();assert.equal(f.root.dataset.skinMotion,'still');f.doc.hidden=false;f.doc.handlers.visibilitychange();assert.equal(f.root.dataset.skinMotion,'slow');
 f.reducedMedia.matches=true;f.reducedMedia.change?.();assert.equal(f.root.dataset.skinMotion,'slow');f.reducedMedia.matches=false;f.reducedMedia.change?.();
 f.forcedMedia.matches=true;f.forcedMedia.change?.();assert.equal(f.root.dataset.skinMotion,'slow');f.forcedMedia.matches=false;f.forcedMedia.change?.();
 f.doc.fullscreenElement={};f.doc.handlers.fullscreenchange();assert.equal(f.root.dataset.skinMotion,'still');f.doc.fullscreenElement=null;f.doc.handlers.fullscreenchange();assert.equal(f.root.dataset.skinMotion,'slow');
 f.win.handlers.pagehide();assert.equal(f.root.dataset.skinMotion,'still');f.win.handlers.pageshow();assert.equal(f.root.dataset.skinMotion,'slow');assert.equal(f.paints(),n);assert.equal(f.strokes(),strokes);
 for(const opts of [{motion:'still'},{hidden:true},{motion:null,reduced:true}]){const s=fixture({...opts,selected});s.start();assert.equal(s.root.dataset.skinMotion,'still');}
 for(const opts of [{reduced:true},{forced:true},{motion:null,reduced:false}]){const s=fixture({...opts,selected});s.start();assert.equal(s.root.dataset.skinMotion,'slow');}
 }
});
test('Unavailable Canvas 2D keeps the lightweight CSS fallback',()=>{
 for(const selected of ['aurora','winter','christmas']){const f=fixture({selected,context:false});f.start();assert.equal(f.root.dataset.skin,selected);assert.equal(f.header.children[0].children.length,0);assert.equal(f.paints(),0);}
});
test('A missing frost canvas does not turn the snow layer into a static frost layer',()=>{
 const f=fixture({selected:'winter',context:layer=>layer==='1'});f.start();
 const layers=f.header.children[0].children;assert.equal(layers.length,1);assert.equal(layers[0].attrs['data-skin-layer'],'1');assert.equal(f.strokes(),0);assert.equal(f.arcs(),168);
});
test('Optional snow does not allocate or animate a second layer and does not change Aurora',()=>{
 for(const selected of ['winter','christmas']){
  const f=fixture({selected,snow:'false'});f.start();
  assert.equal(f.root.dataset.skinSnow,'off');assert.equal(f.root.dataset.skinMotion,'still');
  assert.deepEqual(f.header.children[0].children.map(c=>c.attrs['data-skin-layer']),['0']);
  assert.equal(f.strokes(),selected==='winter'?38:27);
  assert.equal(f.arcs(),selected==='winter'?0:18);assert.equal(f.paints(),selected==='winter'?0:25);
  f.doc.handlers.visibilitychange();assert.equal(f.root.dataset.skinMotion,'still');
 }
 const f=fixture({selected:'aurora',snow:'false'});f.start();
 assert.equal(f.root.dataset.skinSnow,undefined);assert.equal(f.root.dataset.skinMotion,'slow');assert.equal(f.header.children[0].children.length,2);
});
test('Snowy textures stay bounded at narrow, wide or unavailable header sizes',()=>{
 for(const [clientWidth,clientHeight,expected] of [[1920,80,40],[1920,20,24],[320,240,96],[0,0,64]]){
  const header={clientWidth,clientHeight};assert.deepEqual(snowySize(header,0),[960,expected]);assert.deepEqual(snowySize(header,1),[960,2*expected]);
 }
});
test('Snowfall is deterministic and tiles seamlessly with constant drawing work',()=>{
 const render=()=>{
  const dots=[];let circle;
  snowfall({beginPath(){},arc(x,y,r){circle={x,y,r}},fill(){dots.push({...circle,color:this.fillStyle})}},960,80);
  return dots;
 };
 const dots=render();assert.deepEqual(dots,render());assert.equal(dots.length,42*4);
 for(let i=0;i<dots.length;i+=4){
  const [a,b,c,d]=dots.slice(i,i+4);assert.equal(a.x,b.x);assert.equal(b.x,c.x);assert.equal(c.x,d.x);
  for(const copy of [a,c,d]){assert.equal(copy.color,b.color);assert.equal(copy.r,b.r);}
  assert.ok(Math.abs((b.y-a.y)-40)<1e-10&&Math.abs((c.y-b.y)-40)<1e-10&&Math.abs((d.y-c.y)-40)<1e-10);
 }
});
test('Skin assets are local, opt-in, decorative and present in the Situation Room only',()=>{
 const room=fs.readFileSync('web/situationroom.html','utf8'),dashboard=fs.readFileSync('web/index.html','utf8'),css=fs.readFileSync('web/skins.css','utf8');
 assert.match(room,/href="\/assets\/skins.css"/);assert.match(room,/src="\/assets\/skins.js"/);assert.doesNotMatch(dashboard,/\/assets\/skins\./);
 assert.match(css,/pointer-events:none/);assert.match(css,/z-index:-1/);assert.match(css,/skin-header-ceiling,\.32/);assert.doesNotMatch(css,/prefers-reduced-motion|forced-colors/);assert.match(css,/@media print/);assert.doesNotMatch(css,/https?:|@import|filter:|mix-blend-mode|--security-|#world-map|#map-motion-layer|\.country-shape/);
 assert.match(css,/@keyframes skin-aurora-drift\{from\{transform:/);
 assert.match(css,/\[data-skin-snow\] \.skin-header-art canvas\[data-skin-layer="1"\]/);assert.match(css,/\[data-skin=christmas\]/);assert.match(css,/top:-100%;height:200%/);assert.match(css,/@keyframes skin-snowfall\{from\{transform:translateY\(0\)\}to\{transform:translateY\(50%\)\}/);
 assert.match(fs.readFileSync('Dockerfile','utf8'),/web\/skins.css web\/skins.js/);
});


test('Skin style extends surfaces without multiplying header canvases or changing scope',()=>{
 for(const selected of ['aurora','winter','christmas'])for(const style of ['subtle','medium','extreme'])for(const feel of ['command-center','security-operations','sentinel','tactical','future-feel'])for(const source of ['live','demo']){
  const f=fixture({selected,style,feel,source});f.root.dataset.firewallId=source==='live'?'2':'0';f.start();
  assert.equal(f.root.dataset.skinStyle,style);assert.equal(f.root.dataset.skin,selected);assert.equal(f.root.dataset.source,source);assert.equal(f.root.dataset.feel,feel);assert.equal(f.root.dataset.firewallId,source==='live'?'2':'0');
  const ambient=style==='extreme';assert.equal(f.header.children[0].children.length,ambient?0:2);assert.equal(f.body.children.length,ambient?1:0);
  if(ambient){
   const [slot]=f.body.children;assert.equal(slot.className,'skin-atmosphere');assert.equal(slot.attrs['aria-hidden'],'true');assert.equal(slot.children.length,1);
   const [canvas]=slot.children;
   if(selected==='aurora'){
    assert.equal(slot.attrs['data-skin-atmosphere'],'aurora');assert.equal(canvas.width,960);assert.equal(canvas.height,192);assert.equal(f.paints(),480);
   }else{
    assert.equal(slot.attrs['data-skin-atmosphere'],'snow');assert.equal(canvas.width,640);assert.ok(canvas.height>=360&&canvas.height<=720);
    assert.equal(f.arcs(),96*4);
   }
  }
  const before=f.paints();f.doc.hidden=true;f.doc.handlers.visibilitychange();assert.equal(f.root.dataset.skinMotion,'still');f.doc.hidden=false;f.doc.handlers.visibilitychange();
  f.doc.fullscreenElement={};f.doc.handlers.fullscreenchange();assert.equal(f.root.dataset.skinMotion,'still');f.doc.fullscreenElement=null;f.doc.handlers.fullscreenchange();
  f.forcedMedia.matches=true;f.forcedMedia.change?.();assert.equal(f.root.dataset.skinStyle,style);assert.equal(f.root.dataset.skinMotion,'slow');
  f.forcedMedia.matches=false;f.forcedMedia.change?.();assert.equal(f.root.dataset.skinStyle,style);assert.equal(f.paints(),before);
 }
});
test('Extreme snowfall follows settings, static mode and the CSS-only fallback',()=>{
 for(const selected of ['winter','christmas']){
  const off=fixture({selected,style:'extreme',snow:'false'});off.start();assert.equal(off.body.children.length,0);assert.equal(off.header.children[0].children.length,0);assert.equal(off.root.dataset.skinMotion,'still');
  const still=fixture({selected,style:'extreme',motion:'still'});still.start();assert.equal(still.body.children.length,1);assert.equal(still.root.dataset.skinMotion,'still');
  const unavailable=fixture({selected,style:'extreme',context:false});unavailable.start();assert.equal(unavailable.body.children.length,0);assert.equal(unavailable.root.dataset.skinStyle,'extreme');
  const contrast=fixture({selected,style:'extreme',forced:true});contrast.start();assert.equal(contrast.root.dataset.skinStyle,'extreme');assert.equal(contrast.root.dataset.skinMotion,'slow');
 }
});
test('Enhanced CSS shares panel paint, respects Sentinel shape and stale states, and excludes fullscreen map',()=>{
 const css=fs.readFileSync('web/skins.css','utf8');
 assert.match(css,/--skin-face-weight:78%/);assert.match(css,/--skin-face-weight:100%/);
 assert.match(css,/--skin-panel-paint:radial-gradient/);assert.match(css,/--skin-data-paint:radial-gradient/);assert.doesNotMatch(css,/skin-panel-ornament|skin-extreme-ornament|repeating-conic-gradient/);assert.match(css,/--hud-surface:var\(--skin-panel-paint\)/);
 assert.match(css,/:not\(\.snapshot-stale\).*--hud-light/s);
 assert.match(css,/\.map-panel:not\(:fullscreen\)/);assert.doesNotMatch(css,/\.map-panel:fullscreen\s*\{/);
 assert.match(css,/:not\(\.map-panel \*\)/);assert.match(css,/border-inline-color:var\(--skin-frame\)/);assert.doesNotMatch(css,/border-top-color:/);
 assert.match(css,/\[data-skin-style=extreme\] \.skin-atmosphere\{display:block\}/);assert.match(css,/\[data-skin-atmosphere=aurora\] canvas/);assert.match(css,/\[data-skin-atmosphere=snow\] canvas/);
 assert.match(css,/@media print\{\.skin-atmosphere\{display:none!important\}\}/);
});

test('Extreme scene works in both tones; unsupported clients retain original art',()=>{
 for(const selected of ['aurora','winter','christmas']){
  const immersive=fixture({selected,style:'extreme'});immersive.start();
  assert.equal(immersive.header.children[0].children.length,0);
  assert.equal(immersive.body.children.length,1);
  const light=fixture({selected,style:'extreme',tone:'light'});light.start();
  assert.equal(light.header.children[0].children.length,0);assert.equal(light.body.children.length,1);
  for(const opts of [{colorMix:false},{colorMix:false,tone:'light'}]){
   const fallback=fixture({selected,style:'extreme',...opts});fallback.start();
   assert.equal(fallback.header.children[0].children.length,2);
   assert.equal(fallback.body.children.length,0);
  }
 }
});
test('Original scene is one local untiled viewport background, with no asset URLs in panel paint',()=>{
 const css=fs.readFileSync('web/skins.css','utf8');
 const urls=[...css.matchAll(/url\("([^"]+)"\)/g)].map(m=>m[1]).sort();
 assert.deepEqual(urls,['/assets/skin-art/aurora.webp','/assets/skin-art/christmas.webp','/assets/skin-art/winter.webp']);
 assert.equal((css.match(/var\(--skin-scene\)/g)||[]).length,2);
 assert.match(css,/\[data-skin-style=extreme\] body::before\{\s*background:linear-gradient\(var\(--skin-scene-veil,#0004\),var\(--skin-scene-veil,#0004\)\),var\(--skin-scene\) center\/cover no-repeat/);
 assert.match(css,/--skin-glass-top:calc\(100% - var\(--skin-intensity,\.6\) \* 28%\)/);
 assert.match(css,/--skin-glass-bottom:calc\(100% - var\(--skin-intensity,\.6\) \* 34%\)/);
 assert.match(css,/--skin-glass-dense:calc\(100% - var\(--skin-intensity,\.6\) \* 18%\)/);
 assert.match(css,/\[data-skin-style=extreme\] \.skin-header-art\{display:none\}/);
 assert.doesNotMatch(css,/background-attachment:fixed|backdrop-filter:|animation:[^;{}\n]*scene/);
});


test('Medium scene stays peripheral and only selected instrument faces reveal artwork',()=>{
 const css=fs.readFileSync('web/skins.css','utf8');
 const sceneRules=[...css.matchAll(/([^{}]+)\{([^{}]*var\(--skin-scene\)[^{}]*)\}/g)];
 assert.equal(sceneRules.length,2);
 const medium=sceneRules.find(m=>m[1].includes('[data-skin-style=medium]'));
 assert.ok(medium);assert.match(medium[1],/\[data-view=situationroom\].*\[data-skin-style=medium\].*body::before/s);
 assert.match(medium[2],/radial-gradient\(ellipse at 50% 48%,var\(--bg\) 25%/);
 assert.match(medium[2],/var\(--skin-scene\) center\/cover no-repeat/);
 assert.match(medium[2],/opacity:calc\(var\(--skin-intensity,\.6\) \* \.85\)/);
 const glassRules=[...css.matchAll(/([^{}]+)\{([^{}]*var\(--skin-medium-feature-paint\)[^{}]*)\}/g)];
 assert.equal(glassRules.length,2);
 for(const [,selector,body] of glassRules){
  assert.match(selector,/\[data-skin-style=medium\]/);assert.match(selector,/\.ocean:is\(\.source-status,\.ops-coverage,\.countries,\.ports,\.activity-mix\):not/);
  assert.doesNotMatch(selector,/\.metric|\.flow|\.ops-feed|\.ops-telemetry|\.ops-spectrum/);
  assert.match(body,/(?:background|--hud-surface):var\(--skin-medium-feature-paint\)/);
 }
 assert.ok(glassRules.some(m=>m[1].includes(':not(.sentinel-bottom)')));
 // The feature gradient must resolve its origin on the receiving panel, not
 // on the root before it inherits each role's origin.
 const paintDefinition=css.match(/([^{}]+)\{([^{}]*--skin-medium-feature-paint:[^{}]*)\}/);
 assert.match(paintDefinition[1],/\.ocean:is/);assert.match(paintDefinition[2],/var\(--skin-feature-origin,0% 0%\)/);
 assert.match(css,/--skin-medium-window:color-mix\(in srgb,var\(--skin-face-a\) calc\(100% - var\(--skin-intensity,\.6\) \* 40%\),transparent\)/);
 assert.match(css,/\[data-skin-style=medium\] footer\{\s*background:var\(--skin-face-b\)/);
 // Only Extreme changes the map shell. Medium does not allocate new canvases.
 assert.doesNotMatch(css,/[^{}]*\[data-skin-style=medium\][^{}]*\.map-panel:not\(:fullscreen\)[^{}]*\{/);
 for(const selected of ['aurora','winter','christmas'])for(const opts of [{},{colorMix:false},{tone:'light'},{reduced:true},{forced:true}]){
  const f=fixture({selected,style:'medium',...opts});f.start();assert.equal(f.header.children[0].children.length,2);assert.equal(f.body.children.length,0);
 }
});

test('all Skin styles, sources and Feels keep their chosen appearance under both system accessibility flags',()=>{
 for(const source of ['live','demo'])for(const feel of ['command-center','security-operations','sentinel','tactical','threat-wall','nexus'])
 for(const selected of ['aurora','winter','christmas'])for(const style of ['subtle','medium','extreme']){
  for(const [motion,snow,expected] of [['slow','true','slow'],['still','true','still'],[null,'true','still'],['slow','false',selected==='aurora'?'slow':'still']]){
   const f=fixture({source,feel,selected,style,motion,snow,reduced:true,forced:true});f.start();
   assert.equal(f.root.dataset.skinStyle,style);
   assert.equal(f.root.dataset.skinMotion,expected);
   assert.equal(f.root.dataset.skin,selected);
   if(selected!=='aurora')assert.equal(f.root.dataset.skinSnow,snow==='true'?'on':'off');
   if(style==='extreme'&&(selected==='aurora'||snow==='true'))assert.equal(f.body.children.length,1);
   f.reducedMedia.matches=false;f.reducedMedia.change?.();f.forcedMedia.matches=false;f.forcedMedia.change?.();
   assert.equal(f.root.dataset.skinStyle,style);assert.equal(f.root.dataset.skinMotion,expected);
  }
 }
});


test('Light skins use shared scene, glass and atmosphere with their own pale material tokens',()=>{
 const css=fs.readFileSync('web/skins.css','utf8');
 for(const name of ['aurora','winter','christmas']){
  assert.match(css,new RegExp('\\[data-skin='+name+'\\]\\[data-skin-tone=light\\]\\{--skin-face-top:#[a-f0-9]{6};--skin-face-bottom:#[a-f0-9]{6}'));
  for(const style of ['subtle','medium','extreme']){
   const f=fixture({selected:name,style,tone:'light'});f.start();
   assert.equal(f.root.dataset.skinStyle,style);assert.equal(f.body.children.length,style==='extreme'?1:0);
  }
 }
 assert.match(css,/--skin-feel-panel:var\(--room-light-panel\)/);
 assert.match(css,/--skin-scene-veil:#ffffff70/);
 assert.doesNotMatch(css,/:not\(\[data-skin-tone=light\]/);
 assert.doesNotMatch(css,/\[data-skin-tone=light\] .*skin-atmosphere\{display:none/);
});
