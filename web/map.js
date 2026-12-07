// SPDX-FileCopyrightText: 2026 raffe1234
// SPDX-License-Identifier: AGPL-3.0-or-later

/* Lightweight local SVG map; no external dependencies. */
(function () {
  'use strict';
  const colors = {DROP_INPUT:'#ff4569', DROP_HOSTILE:'#d78bfa', DROP_FORWARD:'#ffb34e'};
  const key = e => JSON.stringify([e.time,e.source,e.rule,e.protocol,e.port]);
  function freshEvents(previous, events) {
    // Snapshot is newest first. Count duplicates rather than treating a key as unique.
    const counts = new Map();
    for (const e of previous) counts.set(key(e),(counts.get(key(e))||0)+1);
    const result = [];
    for (const e of events) {
      const k=key(e), n=counts.get(k)||0;
      if(n) counts.set(k,n-1); else result.push(e);
    }
    return result.reverse();
  }
  function curve(a,b) {
    const dx=b[0]-a[0],dy=b[1]-a[1],distance=Math.hypot(dx,dy);
    if(distance<1) return `M${a[0]},${a[1]}c-45,-48 45,-48 0,0`;
    const lift=Math.min(145,Math.max(14,distance*.25));
    return `M${a[0]},${a[1]}Q${(a[0]+b[0])/2},${Math.max(4,(a[1]+b[1])/2-lift)} ${b[0]},${b[1]}`;
  }
  function project(lon,lat) {return [(lon+180)*1000/360,(90-lat)*500/180];}
  function validLocation(code) {return typeof code==='string' && /^[A-Z]{2}$/.test(code);}
  // Start each event on its own clock, independent of the SVG document timeline.
  function startArcMotion(path,glow,dot,schedule,cancel) {
    const length=path.getTotalLength(),duration=1800;
    let frame=null,start=null;
    for(const line of [path,glow])line.setAttribute('stroke-dasharray',`${length} ${length}`);
    function draw(progress){
      const distance=length*progress,point=path.getPointAtLength(distance);
      for(const line of [path,glow])line.setAttribute('stroke-dashoffset',String(length-distance));
      dot.setAttribute('cx',String(point.x));dot.setAttribute('cy',String(point.y));
    }
    function tick(now){
      if(start===null)start=now;
      const progress=Math.min(1,Math.max(0,(now-start)/duration));
      draw(progress);
      frame=progress<1?schedule(tick):null;
    }
    draw(0);frame=schedule(tick);
    return ()=>{if(frame!==null){cancel(frame);frame=null;}};
  }
  if(typeof module!=='undefined' && module.exports) {module.exports={freshEvents,curve,project,validLocation,startArcMotion};return;}
  const el=id=>document.getElementById(id);
  const ns='http://www.w3.org/2000/svg';
  const svg=(tag,attrs={})=>{const node=document.createElementNS(ns,tag);for(const [k,v] of Object.entries(attrs))node.setAttribute(k,String(v));return node;};
  const map=el('world-map'), land=el('map-land'), markers=el('map-markers'), arcs=el('map-arcs'), target=el('map-target');
  const select=el('map-destination'), animate=el('map-animate'), note=el('map-note');
  const countries=new Map(), shapes=new Map();
  for(const [code,name,x,y,path] of threatMapWorld) {
    if(code) countries.set(code,{name,point:[x,y]});
    if(!path)continue;
    const shape=svg('path',{d:path,class:'country-shape','fill-rule':'evenodd'});
    const title=svg('title');title.textContent=name;shape.append(title);land.append(shape);
    if(code)shapes.set(code,shape);
  }
  for(const [code,c] of [...countries].sort((a,b)=>a[1].name.localeCompare(b[1].name))) {
    const option=document.createElement('option');option.value=code;option.textContent=c.name;select.append(option);
  }
  const read=k=>{try{return localStorage.getItem('ipfire-threatmap.map.'+(document.documentElement.dataset.source==='demo'?'demo.':'')+k)}catch{return null}};
  const save=(k,v)=>{try{localStorage.setItem('ipfire-threatmap.map.'+(document.documentElement.dataset.source==='demo'?'demo.':'')+k,v)}catch{}};
  const saved=read('destination');if(countries.has(saved))select.value=saved;
  const motion=window.matchMedia('(prefers-reduced-motion: reduce)');
  animate.checked=read('animate')===null?!motion.matches:read('animate')==='true';
  let previous=null, current=[], active=[], view=[0,0,1000,500];
  const MAX_ARCS=20, LIFETIME=4200;
  function removeArc(item){clearTimeout(item.timer);item.stopMotion();item.node.remove();}
  function clearArcs(){for(const item of active)removeArc(item);active=[];}
  function destination(){return countries.get(select.value)?.point;}
  function renderTarget(){
    target.replaceChildren();const p=destination();if(!p)return;
    target.append(svg('circle',{cx:p[0],cy:p[1],r:12,class:'target-ring'}),svg('circle',{cx:p[0],cy:p[1],r:4,class:'target-dot'}));
    const t=svg('title');t.textContent='Selected destination: '+countries.get(select.value).name;target.append(t);
    map.classList.toggle('motion-off',!animate.checked||motion.matches);
  }
  function renderMarkers(events){
    const counts=new Map();let unmapped=0;
    for(const e of events){const c=e.location?.country;if(!validLocation(c)||!countries.has(c)){unmapped++;continue}const item=counts.get(c)||{count:0,rule:e.rule};item.count++;counts.set(c,item);}
    for(const [code,shape] of shapes){shape.classList.toggle('country-active',counts.has(code));}
    markers.replaceChildren();
    for(const [code,item] of counts){const c=countries.get(code),[x,y]=c.point;const dot=svg('circle',{cx:x,cy:y,r:Math.min(7,2.2+Math.sqrt(item.count)),fill:colors[item.rule]||'#ff4569',class:'source-dot'});const title=svg('title');title.textContent=`${c.name}: ${item.count} recent blocked packets`;dot.append(title);markers.append(dot);}
    note.textContent=(destination()?'Arcs show new mapped events; dots show the recent snapshot. ':'Choose a destination country to enable arcs. ')+`${counts.size} mapped countries · ${unmapped} of ${events.length} recent packets not mapped.`;
  }
  function addArc(e){
    const a=countries.get(e.location?.country)?.point,b=destination();if(!a||!b)return;
    if(active.length>=MAX_ARCS)removeArc(active.shift());
    const d=curve(a,b), color=colors[e.rule]||'#ff4569', group=svg('g');
    const glow=svg('path',{d,stroke:color,class:'event-glow'}),path=svg('path',{d,stroke:color,class:'event-arc'});
    const dot=svg('circle',{r:3.3,fill:color,class:'travel-dot'});
    group.append(glow,path,dot);arcs.append(group);
    const stopMotion=startArcMotion(path,glow,dot,requestAnimationFrame.bind(window),cancelAnimationFrame.bind(window));
    const item={node:group,stopMotion,timer:setTimeout(()=>{removeArc(item);active=active.filter(x=>x!==item);},LIFETIME)};active.push(item);
  }
  function update(events,fresh,reset=false){
    current=Array.isArray(events)?events:[];
    renderMarkers(current);
    if(reset)clearArcs();
    if(!reset && previous!==null && animate.checked && !motion.matches && destination()){
      const additions=(fresh??freshEvents(previous,current)).slice(-MAX_ARCS);for(const e of additions)addArc(e);
    }
    previous=current.slice();
  }
  select.addEventListener('change',()=>{save('destination',select.value);clearArcs();renderTarget();renderMarkers(current);});
  animate.addEventListener('change',()=>{save('animate',String(animate.checked));clearArcs();renderTarget();});
  motion.addEventListener?.('change',()=>{clearArcs();renderTarget();});
  function setView(x,y,w,h){view=[Math.max(0,Math.min(1000-w,x)),Math.max(0,Math.min(500-h,y)),w,h];map.setAttribute('viewBox',view.join(' '));}
  function zoom(factor){const [x,y,w,h]=view,nw=Math.max(250,Math.min(1000,w*factor)),nh=nw/2;setView(x+(w-nw)/2,y+(h-nh)/2,nw,nh);}
  el('map-zoom-in').addEventListener('click',()=>zoom(.75));
  el('map-zoom-out').addEventListener('click',()=>zoom(1/.75));
  el('map-reset').addEventListener('click',()=>setView(0,0,1000,500));
  let drag=null;
  map.addEventListener('pointerdown',e=>{if(view[2]===1000||e.button!==0)return;drag=[e.clientX,e.clientY,...view];map.setPointerCapture(e.pointerId);});
  map.addEventListener('pointermove',e=>{if(!drag)return;const rect=map.getBoundingClientRect(),scale=Math.min(rect.width/drag[4],rect.height/drag[5]);setView(drag[2]-(e.clientX-drag[0])/scale,drag[3]-(e.clientY-drag[1])/scale,drag[4],drag[5]);});
  for(const ev of ['pointerup','pointercancel','lostpointercapture'])map.addEventListener(ev,()=>{drag=null});
  const full=el('map-fullscreen');if(!el('map-panel').requestFullscreen)full.hidden=true;
  full.addEventListener('click',async()=>{try{if(document.fullscreenElement)await document.exitFullscreen();else await el('map-panel').requestFullscreen();}catch{note.textContent='Fullscreen is unavailable in this browser.';}});
  document.addEventListener('fullscreenchange',()=>{full.textContent=document.fullscreenElement?'Exit fullscreen':'Fullscreen';});
  window.addEventListener('pagehide',clearArcs);
  renderTarget();renderMarkers([]);
  window.threatMapUpdate=update;
}());
