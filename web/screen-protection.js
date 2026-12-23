// SPDX-FileCopyrightText: 2026 raffe1234
// SPDX-License-Identifier: AGPL-3.0-or-later
(function () {
  'use strict';
  // Small, discrete offsets in CSS pixels. Never transform the map or canvas.
  const offsets=[[0,0],[3,0],[3,3],[0,3],[-3,3],[-3,0],[-3,-3],[0,-3],[3,-3]];
  const idleGuard=10000;
  function startScreenProtection(win,doc,prefs,rotation){
    const shiftInterval=Number(prefs.read('general','pixelShift','0'))*60000;
    const dimInterval=Number(prefs.read('general','idleDimming','0'))*60000;
    if(!shiftInterval&&!dimInterval)return;
    const strength=Number(prefs.read('general','dimmingStrength','30'));
    const blackout=dimInterval>0&&strength===100;
    const motion=win.matchMedia('(prefers-reduced-motion: reduce)');
    const map=doc.getElementById('map-panel');
    const now=()=>win.performance.now();
    const held=new Set();
    let timer=null,active=false,pageAway=false,lastActivity=0,nextShift=0,index=0,target=null,overlay=null;
    let carry=rotation?.protectionHandoff;
    if(rotation){
      rotation.captureProtection=()=>({idle:Math.max(0,now()-lastActivity),shiftInterval,shiftDelay:Math.max(0,nextShift-now()),index});
      rotation.protectionHandoff=null;
    }
    function dimmed(value){
      if(rotation){rotation.isDimmed=value;rotation.onProtectionChange?.(value);}
    }
    const canShift=()=>shiftInterval>0&&!motion.matches;
    const surface=()=>map&&doc.fullscreenElement===map?map:doc.body;
    function clearShift(){
      if(!target)return;
      target.removeAttribute('data-screen-shift');
      target.style.removeProperty('--screen-shift-x');
      target.style.removeProperty('--screen-shift-y');
      target=null;
    }
    function renderShift(){
      if(!active||!canShift()){clearShift();return;}
      const next=surface();
      if(target!==next){clearShift();target=next;}
      const [x,y]=offsets[index];
      target.style.setProperty('--screen-shift-x',x+'px');
      target.style.setProperty('--screen-shift-y',y+'px');
      target.setAttribute('data-screen-shift','');
    }
    function dim(){
      if(!overlay){
        overlay=doc.createElement('div');
        overlay.className='screen-protection-dim';
        overlay.setAttribute('aria-hidden','true');
        overlay.style.setProperty('--screen-dim-strength',String(strength/100));
        if(blackout)overlay.setAttribute('data-screen-blackout','');
      }
      surface().append(overlay);dimmed(true);
    }
    function brighten(){
      if(overlay){overlay.remove();overlay=null;dimmed(false);}
    }
    function clearTimer(){if(timer!==null){win.clearTimeout(timer);timer=null;}}
    function schedule(){
      clearTimer();
      if(!active)return;
      const t=now();
      let due=Infinity;
      if(canShift())due=Math.min(due,Math.max(nextShift,lastActivity+idleGuard));
      if(dimInterval&&!overlay)due=Math.min(due,lastActivity+dimInterval);
      // Avoid shifting or dimming during a sustained pointer gesture.
      if(held.size)due=Math.max(due,t+idleGuard);
      if(Number.isFinite(due))timer=win.setTimeout(tick,Math.max(1,due-t));
    }
    function tick(){
      timer=null;
      if(!active)return;
      const t=now();
      if(!held.size){
        if(canShift()&&t>=nextShift&&t-lastActivity>=idleGuard){
          index=(index+1)%offsets.length;
          nextShift=t+shiftInterval;
          renderShift();
        }
        if(dimInterval&&!overlay&&t-lastActivity>=dimInterval)dim();
      }
      schedule();
    }
    function activity(event){
      if(!active||!event.isTrusted)return;
      if(event.type==='pointerdown')held.add(event.pointerId);
      if(event.type==='pointerup'||event.type==='pointercancel'||(event.type==='pointermove'&&event.buttons===0))held.delete(event.pointerId);
      lastActivity=now();
      // Pointer moves only update the deadline; no per-event timer churn.
      if(overlay){brighten();schedule();}
    }
    // At 100%, the opaque overlay intercepts hit testing. Capture the wake
    // gesture before application handlers and consume its release/click too.
    // A new deliberate gesture can interact as soon as the screen is visible.
    const wakePointers=new Set(),wakeKeys=new Set();
    let wakeTouch=false,wakeMouse=false,clickGuardUntil=0,visibleAfter=0;
    function clearWake(){
      wakePointers.clear();wakeKeys.clear();wakeTouch=false;wakeMouse=false;clickGuardUntil=0;visibleAfter=0;
    }
    function blackoutInput(event){
      if(!active||!event.isTrusted)return;
      const t=now(),type=event.type,waking=!!overlay;
      const id=event.pointerId,key=event.code||event.key;
      // Allow a short paint grace period after waking so an immediate
      // down following a hover cannot activate something still unseen.
      if(waking)visibleAfter=t+100;
      let consume=waking||t<visibleAfter;
      if(type==='pointerdown'){
        // A fresh down with the same ID recovers from a lost release.
        wakePointers.delete(id);
        if(consume||wakePointers.size||wakeTouch){wakePointers.add(id);consume=true;}
        else{clickGuardUntil=0;wakeMouse=false;}
      }else if(type==='pointermove'){
        if(consume&&event.buttons)wakePointers.add(id);
        if(wakePointers.has(id)){
          consume=true;
          if(event.buttons===0){wakePointers.delete(id);clickGuardUntil=t+750;}
        }
      }else if(type==='pointerup'||type==='pointercancel'){
        if(wakePointers.delete(id)||consume||t<clickGuardUntil){consume=true;clickGuardUntil=t+750;}
      }else if(type==='keydown'){
        if(consume||wakeKeys.has(key)){wakeKeys.add(key);consume=true;}
        else if(!wakePointers.size&&!wakeTouch)clickGuardUntil=0;
      }else if(type==='keyup'){
        if(wakeKeys.delete(key)||consume){consume=true;clickGuardUntil=t+750;}
      }else if(type==='touchstart'){
        if(consume||wakePointers.size||wakeTouch){wakeTouch=true;consume=true;}
        else clickGuardUntil=0;
      }else if(type==='touchmove'||type==='touchend'||type==='touchcancel'){
        if(wakeTouch||wakePointers.size||consume){
          consume=true;
          if(type!=='touchmove'&&!event.touches?.length){wakeTouch=false;clickGuardUntil=t+750;}
        }
      }else if(type==='mousedown'){
        if(consume||wakePointers.size||wakeTouch||t<clickGuardUntil){wakeMouse=true;consume=true;}
        else wakeMouse=false;
      }else if(type==='mouseup'){
        if(wakeMouse||wakePointers.size||wakeTouch||consume||t<clickGuardUntil){
          wakeMouse=false;consume=true;clickGuardUntil=t+750;
        }
      }else if(['click','auxclick','dblclick','contextmenu','mousemove'].includes(type)){
        // Compatibility mouse/click events can follow a suppressed pointer,
        // touch or key gesture. No extra timer, and a fresh down clears this.
        if(wakePointers.size||wakeKeys.size||wakeTouch||wakeMouse||t<clickGuardUntil)consume=true;
        if(waking)clickGuardUntil=t+750;
      }
      if(consume){event.preventDefault();event.stopImmediatePropagation();}
      // Do not change the usual idle semantics for otherwise unhandled
      // compatibility events. Suppressed events count as real activity.
      if(consume||['pointermove','pointerdown','pointerup','pointercancel','wheel','keydown','touchstart','mousemove'].includes(type))activity(event);
    }
    function pause(){
      active=false;clearTimer();held.clear();clearWake();brighten();clearShift();
    }
    function resume(){
      if(active||pageAway||doc.hidden)return;
      active=true;lastActivity=now();nextShift=lastActivity+shiftInterval;index=0;
      // Preserve idle time and the shift phase across automatic display
      // changes only. A manual open/reload retains ordinary reset semantics.
      if(carry){
        if(Number.isFinite(carry.idle)&&carry.idle>=0)lastActivity-=Math.min(carry.idle,3600000);
        if(carry.shiftInterval===shiftInterval&&Number.isInteger(carry.index)&&carry.index>=0&&carry.index<offsets.length&&Number.isFinite(carry.shiftDelay)&&carry.shiftDelay>=0){
          index=carry.index;nextShift=now()+Math.min(carry.shiftDelay,shiftInterval);
        }
        carry=null;
      }
      renderShift();
      if(dimInterval&&now()-lastActivity>=dimInterval)dim();
      schedule();
    }
    function motionChanged(){
      index=0;nextShift=now()+shiftInterval;
      renderShift();schedule();
    }
    function fullscreenChanged(){
      if(!active)return;
      renderShift();
      if(overlay)dim();
    }
    if(blackout){
      for(const name of ['pointermove','pointerdown','pointerup','pointercancel','wheel','keydown','keyup','touchstart','touchmove','touchend','touchcancel','click','auxclick','dblclick','contextmenu','mousedown','mouseup','mousemove'])
        win.addEventListener(name,blackoutInput,{capture:true,passive:false});
    }else{
      for(const name of ['pointermove','pointerdown','pointerup','pointercancel','wheel','keydown','touchstart'])
        doc.addEventListener(name,activity,{capture:true,passive:true});
    }
    win.addEventListener('blur',()=>{held.clear();clearWake();});
    doc.addEventListener('fullscreenchange',fullscreenChanged);
    doc.addEventListener('visibilitychange',()=>{if(doc.hidden)pause();else resume();});
    win.addEventListener('pagehide',()=>{pageAway=true;pause();});
    win.addEventListener('pageshow',()=>{pageAway=false;resume();});
    if(motion.addEventListener)motion.addEventListener('change',motionChanged);
    else motion.addListener?.(motionChanged);
    resume();
  }
  if(typeof module!=='undefined'&&module.exports){module.exports={startScreenProtection};return;}
  startScreenProtection(window,document,window.threatMapPreferences(),window.threatMapRotationState);
  window.threatMapStartRotation?.();
})();
