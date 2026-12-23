// SPDX-FileCopyrightText: 2026 raffe1234
// SPDX-License-Identifier: AGPL-3.0-or-later
(function () {
  'use strict';
  function editor({doc,prefs,scope,panel,onSave,fetchProfiles}){
    let config=prefs.readRotation(scope),available=null,loading=false,error=false,active=false,request=null;
    const node=(tag,text)=>{const n=doc.createElement(tag);if(text)n.textContent=text;return n;};
    function save(next,focus){
      const ok=prefs.writeRotation(scope,next);
      config=prefs.readRotation(scope);
      onSave(ok);
      render(focus);
    }
    function render(focus){
      const mode=config.mode,rows=config[mode]||[];
      panel.hidden=mode==='off';
      panel.replaceChildren();
      if(panel.hidden)return;
      const title=node('h3',mode==='feel'?'Feel rotation':'Display Profiles rotation');
      panel.append(title,node('p',mode==='feel'?'Selected Feels share the display settings below.':'Each profile uses its own saved General and Situation Room settings. The data source stays unchanged.'));
      if(mode==='profiles'){
        const links=node('div');links.className='links';
        const manage=node('a','Display Profiles');manage.href='#display-profiles';
        const help=node('a','How to create Display Profiles');help.href='https://github.com/raffe1234/ipfire-threatmap/blob/main/docs/USER-GUIDE.md#create-a-profile-for-a-tv';help.target='_blank';help.rel='noopener noreferrer';
        const refresh=node('button','Refresh list');refresh.type='button';refresh.disabled=loading;refresh.addEventListener('click',load);
        links.append(manage,help,refresh);panel.append(links);
        if(loading)panel.append(node('p','Loading profiles…'));
        else if(error)panel.append(node('p','Could not load the profile list. Refresh to retry.'));
        else if(available&&available.length<2)panel.append(node('p','Create at least two Display Profiles before using profile rotation.'));
      }
      const choices=mode==='feel'?prefs.feelChoices:(available||[]).map(id=>[id,id]);
      const labels=new Map(choices);
      const ids=[...rows.map(row=>row.id),...choices.map(([id])=>id).filter(id=>!rows.some(row=>row.id===id))];
      let toFocus,fallbackFocus;
      function remember(control,id,kind){if(focus?.id===id){if(focus.kind===kind)toFocus=control;if(kind==='check')fallbackFocus=control;}}
      for(const id of ids){
        const index=rows.findIndex(row=>row.id===id),selected=index>=0;
        const missing=mode==='profiles'&&available!==null&&!labels.has(id);
        const label=labels.get(id)||id;
        const line=node('div');line.className='rotation-row';
        const checkLabel=node('label'),check=node('input');check.type='checkbox';check.checked=selected;check.disabled=!selected&&rows.length>=32;
        checkLabel.append(check,doc.createTextNode(label+(missing?' (unavailable)':'')));
        check.addEventListener('change',()=>{
          if(check.disabled)return;
          const entries=check.checked?[...rows,{id,minutes:5}]:rows.filter(row=>row.id!==id);
          save({...config,[mode]:entries},{id,kind:'check'});
        });
        remember(check,id,'check');
        const duration=node('select');duration.disabled=!selected;duration.setAttribute('aria-label','Display duration for '+label);
        for(const minutes of prefs.rotationMinutes){const option=node('option',minutes+' min');option.value=String(minutes);duration.append(option);}
        duration.value=String(selected?rows[index].minutes:5);
        duration.addEventListener('change',()=>save({...config,[mode]:rows.map(row=>row.id===id?{id,minutes:Number(duration.value)}:row)},{id,kind:'duration'}));
        remember(duration,id,'duration');
        const buttons=node('div');buttons.className='rotation-order';
        for(const [delta,caption,direction] of [[-1,'↑','up'],[1,'↓','down']]){
          const button=node('button',caption);button.type='button';button.disabled=!selected||index+delta<0||index+delta>=rows.length;
          button.setAttribute('aria-label','Move '+label+' '+direction);
          button.addEventListener('click',()=>{
            if(button.disabled)return;
            const reordered=[...rows];[reordered[index],reordered[index+delta]]=[reordered[index+delta],reordered[index]];
            save({...config,[mode]:reordered},{id,kind:direction});
          });
          remember(button,id,direction);buttons.append(button);
        }
        line.append(checkLabel,duration,buttons);panel.append(line);
      }
      const count=mode==='profiles'&&available!==null?rows.filter(row=>labels.has(row.id)).length:rows.length;
      const minutes=rows.filter(row=>mode!=='profiles'||available===null||labels.has(row.id)).reduce((sum,row)=>sum+row.minutes,0);
      const status=node('p',count<2?'Select at least two available entries. Until then, the saved Feel is shown.':'Total rotation time: '+minutes+' min · repeats continuously.');
      status.setAttribute('role','status');panel.append(status);
      if(mode==='profiles'&&rows.length>=32)panel.append(node('p','32 selected profiles maximum. Remove an entry to select another.'));
      if(toFocus?.disabled)toFocus=fallbackFocus;
      toFocus?.focus?.();
    }
    async function load(){
      if(!active||config.mode!=='profiles'||loading)return;
      const controller=new AbortController();request=controller;loading=true;error=false;render();
      const timeout=setTimeout(()=>controller.abort(),10000);
      try{
        const response=await fetchProfiles({cache:'no-store',credentials:'same-origin',signal:controller.signal});
        if(!response.ok)throw Error('Profile list unavailable');
        const items=await response.json();
        if(!Array.isArray(items))throw Error('Invalid profile list');
        if(request===controller)available=[...new Set(items.slice(0,32).map(item=>item?.id).filter(id=>typeof id==='string'&&id.length<=40&&id===id.trim()&&/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id)))];
      }catch{if(request===controller){error=true;available=null;}}
      finally{clearTimeout(timeout);if(request===controller){request=null;loading=false;render();}}
    }
    function stop(){request?.abort();request=null;loading=false;}
    function sync(){
      config=prefs.readRotation(scope);
      if(config.mode!=='profiles')stop();
      render();
    }
    function activate(value){
      if(value===active)return;
      active=value;
      if(active){sync();load();}else stop();
    }
    function mode(value){
      stop();save({...config,mode:value});load();
    }
    render();
    return {sync,activate,mode,stop};
  }

  // One deadline per visible document. No catch-up, background rotation or
  // navigation out of map-only fullscreen / a dimmed display.
  function scheduler({win,doc,delay,advance}){
    let remaining=delay,deadline=0,timer=null,away=false,done=false,protectedDisplay=false;
    const now=()=>win.performance.now();
    function pause(){
      if(timer!==null){win.clearTimeout(timer);timer=null;remaining=Math.max(0,deadline-now());}
    }
    function sync(){
      if(done||away||doc.hidden||doc.fullscreenElement||protectedDisplay){pause();return;}
      if(timer!==null)return;
      deadline=now()+remaining;
      timer=win.setTimeout(()=>{
        timer=null;remaining=0;
        if(done||away||doc.hidden||doc.fullscreenElement||protectedDisplay)return;
        done=true;advance();
      },Math.max(1,remaining));
    }
    function protection(value){protectedDisplay=value;sync();}
    doc.addEventListener('visibilitychange',sync);
    doc.addEventListener('fullscreenchange',sync);
    win.addEventListener('pagehide',()=>{away=true;pause();});
    win.addEventListener('pageshow',()=>{away=false;sync();});
    sync();
    return {protection,stop(){done=true;pause();}};
  }

  const handoffKey='ipfire-threatmap.rotation-protection';
  function takeHandoff(win){
    try{
      const data=JSON.parse(win.sessionStorage.getItem(handoffKey)||'null');
      win.sessionStorage.removeItem(handoffKey);
      if(data?.path===win.location.pathname+win.location.search&&Date.now()-data.at>=0&&Date.now()-data.at<30000)return data.state;
    }catch{}
    return null;
  }
  function start(win,doc,state){
    if(!state)return;
    const status=doc.getElementById('rotation-status');
    function report(message){status.textContent=message;status.hidden=!message;}
    report(state.message);
    // Keep the address bookmarkable as an ordinary view. A manual reload
    // starts from the first entry; explicit settings= links stay untouched.
    const url=new URL(win.location.href);
    if(url.searchParams.has('rotation-feel')||url.searchParams.has('rotation-profiles')){
      url.searchParams.delete('rotation-feel');url.searchParams.delete('rotation-profiles');
      try{win.history.replaceState(null,'',url.pathname+url.search+url.hash);}catch{}
    }
    if(!state.entry&&!state.pending)return;
    function advance(){
      const path=state.url(state.entry?.id);
      if(state.captureProtection){
        try{
          win.sessionStorage.setItem(handoffKey,JSON.stringify({path,at:Date.now(),state:state.captureProtection()}));
        }catch{report('Rotation stopped: screen protection state could not be preserved.');return;}
      }
      win.location.replace(path);
    }
    const timer=scheduler({win,doc,delay:state.pending?0:state.entry.minutes*60000,advance});
    state.onProtectionChange=timer.protection;
    if(state.isDimmed)timer.protection(true);
  }
  if(typeof module!=='undefined'&&module.exports){module.exports={editor,scheduler,takeHandoff,start};return;}
  window.threatMapRotationEditor=editor;
  if(window.threatMapRotationState){
    const state=window.threatMapRotationState;
    const handoff=takeHandoff(window);
    state.protectionHandoff=(state.entry||state.pending)?handoff:null;
    window.threatMapStartRotation=()=>start(window,document,state);
  }
})();
