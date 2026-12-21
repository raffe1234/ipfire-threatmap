// SPDX-FileCopyrightText: 2026 raffe1234
// SPDX-License-Identifier: AGPL-3.0-or-later
(function () {
  'use strict';
  // Decorative artwork is independent of Feel, source, map and event data.
  // Paint bounded textures once; CSS may move them, never redraw them per frame.
  const width=960,height=192;
  function aurora(ctx,layer){
    const upper=layer===0, phase=upper ? .7 : 2.5;
    for(let i=0;i<width;i+=2){
      const x=i/(width-1), angle=x*Math.PI*2;
      const fold=Math.sin(angle*1.35+phase)+.35*Math.sin(angle*3.1-phase)+.15*Math.sin(angle*5.7+phase);
      const base=height*((upper ? .61 : .82)+.12*fold);
      const extent=height*(.35+.14*Math.sin(angle*1.8+phase)+.06*Math.sin(angle*11+phase));
      const lean=12*Math.sin(angle*2.7+phase);
      const envelope=Math.pow(Math.sin(Math.PI*x),.38);
      const ray=(.52+.30*Math.sin(angle*37+phase)+.18*Math.cos(angle*71-phase))*envelope;
      const alpha=(upper ? .91 : .68)*Math.max(0,ray);
      const gradient=ctx.createLinearGradient(0,base-extent,0,base+height*.09);
      gradient.addColorStop(0,'rgba(104,72,173,0)');
      gradient.addColorStop(.24,`rgba(116,73,170,${alpha*.38})`);
      gradient.addColorStop(.53,`rgba(33,123,142,${alpha*.58})`);
      gradient.addColorStop(.83,`rgba(70,196,141,${alpha})`);
      gradient.addColorStop(.92,`rgba(96,210,165,${alpha*.65})`);
      gradient.addColorStop(1,'rgba(42,160,119,0)');
      ctx.fillStyle=gradient;
      ctx.beginPath();
      ctx.moveTo(i+lean-2,base-extent);ctx.lineTo(i+lean+4,base-extent);
      ctx.lineTo(i+3,base+height*.09);ctx.lineTo(i-2,base+height*.09);
      ctx.closePath();ctx.fill();
    }
  }
  // Deterministic decorative textures, independent of event-data randomness.
  function seededRandom(seed){
    let state=seed>>>0;
    return ()=>{state=(Math.imul(1664525,state)+1013904223)>>>0;return state/4294967296;};
  }
  function iceCrystal(ctx,x,y,radius,phase){
    // Sixfold ice crystals, with two short branch pairs on each arm.
    ctx.beginPath();
    for(let arm=0;arm<6;arm++){
      const a=phase+arm*Math.PI/3, dx=Math.cos(a),dy=Math.sin(a);
      ctx.moveTo(x,y);ctx.lineTo(x+radius*dx,y+radius*dy);
      for(const t of [.43,.71])for(const side of [-1,1]){
        const bx=x+radius*t*dx,by=y+radius*t*dy,angle=a+side*Math.PI/3;
        ctx.moveTo(bx,by);ctx.lineTo(bx+radius*.24*Math.cos(angle),by+radius*.24*Math.sin(angle));
      }
    }
    ctx.stroke();
  }
  function winterFrost(ctx,w,h){
    const random=seededRandom(216);
    // Frost grows inward from the two edges. The centre remains quiet for text.
    for(const side of [0,1])for(let n=0;n<12;n++){
      const x=5+n*n*1.1+random()*11, y=n%2===0?0:h;
      const r=h*(.22+random()*.32)*(1-n/18);
      ctx.lineWidth=.55+random()*.4;
      ctx.strokeStyle=n%3===0?'rgba(234,250,255,.92)':'rgba(164,217,241,.72)';
      iceCrystal(ctx,side?w-x:x,y,r,random()*Math.PI/3);
    }
    // A few fine frost crystals on the long edges, without covering the centre.
    for(let n=0;n<14;n++){
      const x=(n+.5)*w/14+(random()-.5)*18;
      ctx.lineWidth=.55;ctx.strokeStyle='rgba(190,229,248,.58)';
      iceCrystal(ctx,x,n%2===0?0:h,h*(.12+random()*.12),random()*Math.PI/3);
    }
  }
  function snowfall(ctx,w,h,seed=217,count=42){
    // Two identical vertical tiles. The CSS translation of exactly one tile
    // loops seamlessly, with no particle elements, redraws or JS timers.
    const tile=h/2, random=seededRandom(seed);
    for(let i=0;i<count;i++){
      const x=random()*w,y=random()*tile,r=.48+random()*1.04;
      const alpha=.42+random()*.54;
      ctx.fillStyle=`rgba(232,249,255,${alpha})`;
      for(const offset of [-tile,0,tile,tile*2]){
        ctx.beginPath();ctx.arc(x,y+offset,r,0,Math.PI*2);ctx.fill();
      }
    }
  }
  function winter(ctx,layer,w,h){
    if(layer===0)winterFrost(ctx,w,h);
    else snowfall(ctx,w,h);
  }
  function pineSprig(ctx,x,y,length,angle,needle){
    const dx=Math.cos(angle),dy=Math.sin(angle);
    // Warm stem and tapering evergreen needles, painted as two paths.
    ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(x+length*dx,y+length*dy);
    ctx.strokeStyle='rgba(198,166,100,.88)';ctx.lineWidth=.85;ctx.stroke();
    ctx.beginPath();
    for(let i=1;i<=16;i++){
      const t=i/17,bx=x+length*t*dx,by=y+length*t*dy;
      for(const side of [-1,1]){
        const a=angle+side*.98,r=needle*(1-.65*t);
        ctx.moveTo(bx,by);ctx.lineTo(bx+r*Math.cos(a),by+r*Math.sin(a));
      }
    }
    ctx.strokeStyle='rgba(90,183,120,.95)';ctx.lineWidth=.9;ctx.stroke();
  }
  function hangingStar(ctx,x,y,r){
    ctx.beginPath();ctx.moveTo(x,0);ctx.lineTo(x,y-r);
    ctx.strokeStyle='rgba(222,181,96,.72)';ctx.lineWidth=.6;ctx.stroke();
    ctx.beginPath();
    for(let i=0;i<10;i++){
      const a=i*Math.PI/5-Math.PI/2,d=i%2===0?r:r*.44;
      const px=x+d*Math.cos(a),py=y+d*Math.sin(a);
      if(i===0)ctx.moveTo(px,py);else ctx.lineTo(px,py);
    }
    ctx.closePath();ctx.fillStyle='rgba(255,215,132,.95)';ctx.fill();
  }
  function christmasGarland(ctx,w,h){
    const random=seededRandom(2412);
    // Evergreen boughs and fine hanging stars are decorative, not indicators.
    // Leave the central part of the header quiet for the actual wallboard text.
    for(const side of [0,1])for(let n=0;n<5;n++){
      const angle=.08+n*.17;
      const x=side?w-2:2,y=h*(.02+n*.033);
      const length=Math.min(w*.17,h*(3.6-n*.43));
      pineSprig(ctx,x,y,length,side?Math.PI-angle:angle,h*(.18+random()*.045));
    }
    for(let n=0;n<7;n++){
      const x=w*(.14+n*.12)+(random()-.5)*12;
      const r=h*(.085+random()*.045),y=h*(.23+random()*.19);
      hangingStar(ctx,x,y,r);
    }
    // A restrained line of small gold beads; no flashing or additional animation.
    for(let n=0;n<18;n++){
      const x=w*(n+.5)/18,y=h*(.05+random()*.055);
      ctx.beginPath();ctx.arc(x,y,.6+random()*.55,0,Math.PI*2);
      ctx.fillStyle='rgba(255,223,151,.84)';ctx.fill();
    }
  }
  function christmas(ctx,layer,w,h){
    if(layer===0)christmasGarland(ctx,w,h);
    else snowfall(ctx,w,h,2412);
  }
  function snowySize(header,layer){
    // Match the header aspect once to keep the flakes circular on wide TVs.
    // The total height is capped at 192: no larger than an Aurora texture.
    const ratio=header.clientWidth>0&&header.clientHeight>0?header.clientHeight/header.clientWidth:64/width;
    const tile=Math.max(24,Math.min(96,Math.round(width*ratio)));
    return [width,tile*(layer===0?1:2)];
  }
  // Shared slot, lifecycle and resource limits; individual skins only supply
  // their painter, optional texture sizing, decorative CSS and motion.
  // Extreme may supply one shared atmosphere, also painted just once.
  function snowAtmosphere(body,seed){
    const ratio=body.clientWidth>0?body.clientHeight/body.clientWidth:9/16;
    return {kind:'snow',width:640,height:2*Math.max(180,Math.min(360,Math.round(640*ratio))),paint:(ctx,w,h)=>snowfall(ctx,w,h,seed,96)};
  }
  const painters=new Map([
    ['aurora',{paint:aurora,atmosphere:()=>({kind:'aurora',width,height,paint:ctx=>aurora(ctx,0)})}],
    ['winter',{paint:winter,size:snowySize,atmosphere:body=>snowAtmosphere(body,218)}],
    ['christmas',{paint:christmas,size:snowySize,atmosphere:body=>snowAtmosphere(body,2413)}]
  ]);
  function startSkin(win,doc,prefs){
    const root=doc.documentElement;
    if(root.dataset.view!=='situationroom')return;
    const room='room-'+root.dataset.source;
    if(!['room-live','room-demo'].includes(room))return;
    const skin=prefs.read(room,'skin','none');
    const artwork=painters.get(skin);
    if(!artwork)return; // None does not allocate layers or register listeners.
    const header=doc.querySelector('.wall-header');
    if(!header)return;
    const intensity=Number(prefs.read(room,'skinIntensity','60'));
    const style=prefs.read(room,'skinStyle','subtle');
    const snowy=prefs.skinHasSnow(skin),snowOn=prefs.read(room,'skinSnow','true')==='true';
    if(snowy)root.dataset.skinSnow=snowOn?'on':'off';
    root.style.setProperty('--skin-intensity',String(intensity/100));
    root.dataset.skin=skin;
    // The immersive scene replaces the header illustration. Keep the
    // old bounded header painter as a fallback for older or light Feels.
    const immersive=style==='extreme'&&root.dataset.skinTone!=='light'&&
      win.CSS?.supports?.('color','color-mix(in srgb,black,white)')===true;
    const slot=doc.createElement('div');
    slot.className='skin-header-art';slot.setAttribute('aria-hidden','true');
    // Canvas 2D may be unavailable; the decorative CSS glow remains usable.
    for(let layer=0;!immersive&&layer<2;layer++){
      if(layer===1&&snowy&&!snowOn)continue;
      const canvas=doc.createElement('canvas');
      [canvas.width,canvas.height]=artwork.size?artwork.size(header,layer):[width,height];
      canvas.setAttribute('data-skin-layer',String(layer));
      try{
        const ctx=canvas.getContext('2d');
        if(ctx){artwork.paint(ctx,layer,canvas.width,canvas.height);slot.append(canvas);}
      }catch{ /* Decoration must not prevent a usable wallboard. */ }
    }
    header.prepend(slot);
    // One shared atmospheric texture behind all wallboard content, never
    // a particle overlay or a per-panel canvas. Snowfall off omits it.
    if(immersive&&(!snowy||snowOn)&&doc.body&&artwork.atmosphere){
      const atmosphere=doc.createElement('div'),canvas=doc.createElement('canvas'),spec=artwork.atmosphere(doc.body);
      atmosphere.className='skin-atmosphere';atmosphere.setAttribute('aria-hidden','true');atmosphere.setAttribute('data-skin-atmosphere',spec.kind);
      canvas.width=spec.width;canvas.height=spec.height;
      try{
        const ctx=canvas.getContext('2d');
        if(ctx){spec.paint(ctx,canvas.width,canvas.height);atmosphere.append(canvas);doc.body.prepend(atmosphere);}
      }catch{ /* Same CSS-only fallback as the header. */ }
    }
    const moving=(!snowy||snowOn)&&prefs.read(room,'skinMotion','slow')==='slow';
    const motion=win.matchMedia('(prefers-reduced-motion: reduce)');
    const contrast=win.matchMedia('(forced-colors: active)');
    let away=false;
    function update(){
      root.dataset.skinStyle=contrast.matches?'subtle':style;
      root.dataset.skinMotion=moving&&!doc.hidden&&!away&&!motion.matches&&!contrast.matches&&!doc.fullscreenElement?'slow':'still';
    }
    doc.addEventListener('visibilitychange',update);
    doc.addEventListener('fullscreenchange',update);
    win.addEventListener('pagehide',()=>{away=true;update();});
    win.addEventListener('pageshow',()=>{away=false;update();});
    for(const media of [motion,contrast]){
      if(media.addEventListener)media.addEventListener('change',update);
      else media.addListener?.(update);
    }
    update();
  }
  if(typeof module!=='undefined'&&module.exports){module.exports={startSkin,aurora,winter,christmas,snowySize,snowfall};return;}
  startSkin(window,document,window.threatMapPreferences());
})();
