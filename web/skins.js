// SPDX-FileCopyrightText: 2026 raffe1234
// SPDX-License-Identifier: AGPL-3.0-or-later
(function () {
  'use strict';
  // Decorative artwork is independent of Feel, source, map and event data.
  // Paint two small textures once; CSS may move them, never redraw them per frame.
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
  // Add future artwork painters here. All share the same bounded header slot
  // and lifecycle. CSS owns the ambient colours and optional layer motion.
  const painters=new Map([['aurora',aurora]]);
  function startSkin(win,doc,prefs){
    const root=doc.documentElement;
    if(root.dataset.view!=='situationroom')return;
    const room='room-'+root.dataset.source;
    if(!['room-live','room-demo'].includes(room))return;
    const skin=prefs.read(room,'skin','none');
    const paint=painters.get(skin);
    if(!paint)return; // None does not allocate layers or register listeners.
    const header=doc.querySelector('.wall-header');
    if(!header)return;
    const intensity=Number(prefs.read(room,'skinIntensity','60'));
    root.style.setProperty('--skin-intensity',String(intensity/100));
    root.dataset.skin=skin;
    const slot=doc.createElement('div');
    slot.className='skin-header-art';slot.setAttribute('aria-hidden','true');
    // Canvas 2D may be unavailable; the decorative CSS glow remains usable.
    for(let layer=0;layer<2;layer++){
      const canvas=doc.createElement('canvas');canvas.width=width;canvas.height=height;
      try{
        const ctx=canvas.getContext('2d');
        if(ctx){paint(ctx,layer);slot.append(canvas);}
      }catch{ /* Decoration must not prevent a usable wallboard. */ }
    }
    header.prepend(slot);
    const moving=prefs.read(room,'skinMotion','slow')==='slow';
    const motion=win.matchMedia('(prefers-reduced-motion: reduce)');
    const contrast=win.matchMedia('(forced-colors: active)');
    let away=false;
    function update(){root.dataset.skinMotion=moving&&!doc.hidden&&!away&&!motion.matches&&!contrast.matches&&!doc.fullscreenElement?'slow':'still';}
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
  if(typeof module!=='undefined'&&module.exports){module.exports={startSkin,aurora};return;}
  startSkin(window,document,window.threatMapPreferences());
})();
