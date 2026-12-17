// SPDX-FileCopyrightText: 2026 raffe1234
// SPDX-License-Identifier: AGPL-3.0-or-later
'use strict';

// Dashboard supplies stream snapshots. Settings refreshes its Admin snapshot
// after each accepted command and never opens an event stream.
window.threatMapDemoControls = function ({admin, expired, refresh}) {
  const el=id=>document.getElementById(id);
  const controls=el('demo-controls'), message=el('demo-message');
  const pause=el('demo-pause'), speed=el('demo-speed'), country=el('demo-country');
  let state=null, pending=null, stopped=false;

  function render(next){
    state=next;
    controls.disabled=!state||!admin||!!pending;
    if(!state||pending)return;
    pause.textContent=state.paused?'Resume demo':'Pause demo';
    speed.value=state.speed;
    country.value=state.country;
  }

  async function send(action,value=''){
    if(stopped||!state||pending||!admin)return;
    const controller=pending=new AbortController();
    const timeout=setTimeout(()=>controller.abort(),5000);
    controls.disabled=true;
    message.textContent='';
    try{
      const response=await fetch('/api/demo/control',{
        method:'POST',headers:{'Content-Type':'application/json','X-ThreatMap-Demo':'1'},
        body:JSON.stringify({action,value}),signal:controller.signal
      });
      if(stopped)return;
      if(response.status===401){
        admin=false;
        message.textContent='Admin session expired. Sign in again.';
        expired();
        return;
      }
      if(!response.ok)throw Error('Demo unavailable');
      if(refresh)await refresh();
      if(action==='reset')message.textContent='Demo session reset. Saved history is unchanged.';
    }catch{
      if(!stopped)message.textContent='Demo control request failed. Check the connection and try again.';
    }finally{
      clearTimeout(timeout);
      pending=null;
      if(!stopped)render(state);
    }
  }
  pause.addEventListener('click',()=>send(state?.paused?'resume':'pause'));
  el('demo-reset').addEventListener('click',()=>send('reset'));
  speed.addEventListener('change',()=>send('speed',speed.value));
  country.addEventListener('change',()=>send('country',country.value));
  return {render,stop(){stopped=true;pending?.abort();}};
};
