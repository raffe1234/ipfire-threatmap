// SPDX-FileCopyrightText: 2026 raffe1234
// SPDX-License-Identifier: AGPL-3.0-or-later
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const {preferences}=require('../web/preferences.js');
const {startSkin,aurora}=require('../web/skins.js');
function fixture({source='live',view='situationroom',feel='command-center',selected='aurora',motion='slow',hidden=false,reduced=false,forced=false,context=true}={}){
 const entries=new Map(), prefs=preferences({getItem:k=>entries.get(k),setItem:(k,v)=>entries.set(k,v),removeItem:k=>entries.delete(k)},new Set());
 prefs.write('room-'+source,'skin',selected);prefs.write('room-'+source,'skinMotion',motion);
 let paints=0;
 function ctx(){return {createLinearGradient:()=>({addColorStop:(offset,color)=>{assert.ok(offset>=0&&offset<=1);assert.doesNotMatch(color,/NaN|Infinity/);}}),beginPath(){},moveTo(x,y){assert.ok(Number.isFinite(x)&&Number.isFinite(y))},lineTo(x,y){assert.ok(Number.isFinite(x)&&Number.isFinite(y))},closePath(){},fill(){paints++}};}
 const node=()=>({children:[],attrs:{},append(n){this.children.push(n)},prepend(n){this.children.unshift(n)},setAttribute(k,v){this.attrs[k]=v},getContext:()=>context?ctx():null});
 const header=node(),root={dataset:{view,source,feel},style:{setProperty(k,v){this[k]=v}}};
 const doc={documentElement:root,hidden,handlers:{},querySelector:s=>{assert.equal(s,'.wall-header');return header},createElement:node,addEventListener(k,v){this.handlers[k]=v}};
 const media=matches=>({matches,addEventListener(k,v){this[k]=v}});
 const reducedMedia=media(reduced),forcedMedia=media(forced);
 const win={handlers:{},matchMedia:s=>s.includes('reduced-motion')?reducedMedia:forcedMedia,addEventListener(k,v){this.handlers[k]=v}};
 return {prefs,entries,header,root,doc,win,reducedMedia,forcedMedia,paints:()=>paints,start:()=>startSkin(win,doc,prefs)};
}
test('Skin defaults, validation, per-room storage, Feel independence and reset',()=>{
 const {prefs,entries}=fixture({selected:'none'});
 assert.equal(prefs.read('room-demo','skin','none'),'none');assert.equal(prefs.read('room-live','skin','none'),'none');
 for(const field of ['skin','skinIntensity','skinMotion'])assert.throws(()=>prefs.write('live',field,'none'));
 for(const value of ['<svg>','winter','Aurora','constructor','__proto__'])assert.equal(prefs.write('room-live','skin',value),false);
 for(const value of ['0','101','1e2','60.0','true','99'])assert.equal(prefs.write('room-live','skinIntensity',value),false);
 assert.equal(prefs.write('room-live','skinMotion','true'),false);
 assert.equal(prefs.write('room-live','skin','aurora'),true);assert.equal(prefs.write('room-live','skinIntensity','100'),true);
 prefs.write('room-live','skinMotion','still');prefs.write('room-live','feel','sentinel');
 assert.equal(prefs.read('room-live','skin','none'),'aurora');assert.equal(prefs.read('room-demo','skin','none'),'none');
 prefs.write('room-demo','skin','aurora');prefs.reset('general');assert.equal(prefs.read('room-live','skin','none'),'aurora');
 prefs.reset('room-live');assert.equal(prefs.read('room-live','skin','none'),'none');assert.equal(prefs.read('room-live','skinIntensity','60'),'60');assert.equal(prefs.read('room-live','skinMotion','slow'),'slow');assert.equal(prefs.read('room-demo','skin','none'),'aurora');
 entries.set('ipfire-threatmap.v1.room-live.skin','<bad>');assert.equal(prefs.read('room-live','skin','none'),'none');
});
test('None or non-Situation Room allocates no artwork or event listeners',()=>{
 for(const opts of [{selected:'none'},{view:'dashboard'},{view:'settings'}]){const f=fixture(opts);f.start();assert.equal(f.header.children.length,0);assert.deepEqual(f.doc.handlers,{});assert.deepEqual(f.win.handlers,{});assert.equal(f.root.dataset.skin,undefined);}
});
test('All current Feels and both sources share the same bounded art and never change their data scope',()=>{
 for(const feel of ['command-center','security-operations','sentinel','future-feel'])for(const source of ['live','demo']){
  const f=fixture({feel,source});f.root.dataset.firewallId=source==='live'?'2':'0';f.start();
  assert.equal(f.root.dataset.skin,'aurora');assert.equal(f.root.dataset.feel,feel);assert.equal(f.root.dataset.source,source);assert.equal(f.root.dataset.firewallId,source==='live'?'2':'0');
  assert.equal(f.root.style['--skin-intensity'],'0.6');assert.equal(f.header.children.length,1);
  const [slot]=f.header.children;assert.equal(slot.className,'skin-header-art');assert.equal(slot.attrs['aria-hidden'],'true');assert.equal(slot.children.length,2);
  assert.ok(slot.children.every(c=>c.width===960&&c.height===192));assert.equal(f.paints(),960);
 }
});
test('Static mode, hidden tab, reduced motion, contrast, map fullscreen and navigation pause without repainting',()=>{
 const f=fixture();f.start();const n=f.paints();assert.equal(f.root.dataset.skinMotion,'slow');
 f.doc.hidden=true;f.doc.handlers.visibilitychange();assert.equal(f.root.dataset.skinMotion,'still');f.doc.hidden=false;f.doc.handlers.visibilitychange();assert.equal(f.root.dataset.skinMotion,'slow');
 f.reducedMedia.matches=true;f.reducedMedia.change();assert.equal(f.root.dataset.skinMotion,'still');f.reducedMedia.matches=false;f.reducedMedia.change();
 f.forcedMedia.matches=true;f.forcedMedia.change();assert.equal(f.root.dataset.skinMotion,'still');f.forcedMedia.matches=false;f.forcedMedia.change();
 f.doc.fullscreenElement={};f.doc.handlers.fullscreenchange();assert.equal(f.root.dataset.skinMotion,'still');f.doc.fullscreenElement=null;f.doc.handlers.fullscreenchange();assert.equal(f.root.dataset.skinMotion,'slow');
 f.win.handlers.pagehide();assert.equal(f.root.dataset.skinMotion,'still');f.win.handlers.pageshow();assert.equal(f.root.dataset.skinMotion,'slow');assert.equal(f.paints(),n);
 for(const opts of [{motion:'still'},{hidden:true},{reduced:true},{forced:true}]){const s=fixture(opts);s.start();assert.equal(s.root.dataset.skinMotion,'still');}
});
test('Unavailable Canvas 2D keeps the lightweight CSS fallback',()=>{
 const f=fixture({context:false});f.start();assert.equal(f.root.dataset.skin,'aurora');assert.equal(f.header.children[0].children.length,0);assert.equal(f.paints(),0);
});
test('Skin assets are local, opt-in, decorative and present in the Situation Room only',()=>{
 const room=fs.readFileSync('web/situationroom.html','utf8'),dashboard=fs.readFileSync('web/index.html','utf8'),css=fs.readFileSync('web/skins.css','utf8');
 assert.match(room,/href="\/assets\/skins.css"/);assert.match(room,/src="\/assets\/skins.js"/);assert.doesNotMatch(dashboard,/\/assets\/skins\./);
 assert.match(css,/pointer-events:none/);assert.match(css,/z-index:-1/);assert.match(css,/skin-header-ceiling,\.32/);assert.match(css,/prefers-reduced-motion:reduce/);assert.match(css,/forced-colors:active/);assert.doesNotMatch(css,/https?:|@import|filter:|mix-blend-mode|\.map-panel|--security-/);
 assert.match(css,/@keyframes skin-aurora-drift\{from\{transform:/);
 assert.match(fs.readFileSync('Dockerfile','utf8'),/web\/skins.css web\/skins.js/);
});
