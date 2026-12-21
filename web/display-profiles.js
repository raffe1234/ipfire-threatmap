// SPDX-FileCopyrightText: 2026 raffe1234
// SPDX-License-Identifier: AGPL-3.0-or-later
(function () {
  'use strict';
  function validID(id){return typeof id==='string'&&id.length<=40&&id===id.trim()&&/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id);}
  function displayLink(origin,id,view,source){
    if(!validID(id)||!['dashboard','situationroom'].includes(view)||!/^(?:0|[1-9]|10|demo)$/.test(source))return '';
    return origin+'/?'+new URLSearchParams({view,source,settings:id});
  }
  function init({doc,win,fetchProfiles,prefs}){
    const el=id=>doc.getElementById(id);
    const name=el('profile-name'), picker=el('profile-picker'), view=el('profile-view'), source=el('profile-source'), link=el('profile-link');
    const create=el('profile-create'),replace=el('profile-replace'),remove=el('profile-delete'),copy=el('profile-copy'),open=el('profile-open');
    const message=text=>{el('profile-message').textContent=text;};
    let busy=false,loaded=false;
    for(const option of el('display-source').options){
      const o=doc.createElement('option');o.value=option.value;o.textContent=option.textContent;source.append(o);
    }
    source.value=el('display-source').value;
    function sync(){
      const selected=loaded&&validID(picker.value);
      create.disabled=busy||!loaded||!validID(name.value);
      picker.disabled=busy||!selected;
      replace.disabled=remove.disabled=busy||!selected;
      view.disabled=source.disabled=busy||!selected;
      link.value=selected?displayLink(win.location.origin,picker.value,view.value,source.value):'';
      copy.disabled=busy||!link.value;
      open.hidden=busy||!link.value;
      if(link.value)open.href=link.value;else open.removeAttribute('href');
    }
    async function request(command){
      const c=new AbortController(),timeout=setTimeout(()=>c.abort(),10000);
      try{
        const response=await fetchProfiles('/api/display-profiles',{cache:'no-store',credentials:'same-origin',signal:c.signal,...(command?{method:'POST',headers:{'Content-Type':'application/json','X-ThreatMap-Profiles':'1'},body:JSON.stringify(command)}:{})});
        if(response.status===401){win.location.href='/admin/login?next=settings';throw Error('Admin sign-in required.');}
        if(!response.ok)throw Error((await response.text()).trim().slice(0,200)||'Request failed.');
        return command?null:await response.json();
      }finally{clearTimeout(timeout);}
    }
    async function refresh(preferred=picker.value){
      const items=await request();
      picker.replaceChildren();
      for(const item of items){
        if(!validID(item.id))continue;
        const o=doc.createElement('option');o.value=item.id;o.textContent=item.id;picker.append(o);
      }
      picker.value=Array.from(picker.options).some(o=>o.value===preferred)?preferred:(picker.options[0]?.value||'');
      loaded=true;
      return items.length;
    }
    async function load(){
      if(busy)return;
      busy=true;loaded=false;sync();message('Loading profiles…');
      try{const count=await refresh();message(count?count+' saved profile'+(count===1?'':'s')+'.':'No saved profiles yet.');}
      catch(e){message('Could not load profiles: '+e.message);}
      finally{busy=false;sync();}
    }
    async function change(action){
      if(busy||!loaded)return;
      const id=action==='create'?name.value:picker.value;
      if(!validID(id))return;
      if(action!=='create'&&!win.confirm(action==='replace'?'Replace '+id+' with the current browser settings?':'Delete '+id+'? Links to this profile will stop working.'))return;
      busy=true;sync();message('Saving…');
      try{
        const command={action,id};
        if(action!=='delete')command.settings=prefs.snapshot(win.matchMedia('(prefers-reduced-motion: reduce)').matches);
        await request(command);
        loaded=false;
        await refresh(id);
        message(action==='delete'?'Profile deleted.':'Profile saved. Reload displays using this profile to apply changes.');
      }catch(e){message('Profile operation failed: '+e.message);}
      finally{busy=false;sync();}
    }
    name.addEventListener('input',sync);
    for(const node of [picker,view,source])node.addEventListener('change',sync);
    create.addEventListener('click',()=>change('create'));
    replace.addEventListener('click',()=>change('replace'));
    remove.addEventListener('click',()=>change('delete'));
    el('profile-refresh').addEventListener('click',load);
    copy.addEventListener('click',async()=>{
      if(!link.value)return;
      link.focus();link.select();
      try{
        if(win.navigator.clipboard){await win.navigator.clipboard.writeText(link.value);message('Link copied.');return;}
      }catch{}
      try{if(doc.execCommand('copy')){message('Link copied.');return;}}catch{}
      message('Link selected. Copy it with Ctrl+C or your browser menu.');
    });
    sync();
    return {load};
  }
  if(typeof module!=='undefined'&&module.exports){module.exports={validID,displayLink,init};return;}
  let controller;
  window.threatMapDisplayProfiles=()=>{
    controller??=init({doc:document,win:window,fetchProfiles:(...args)=>fetch(...args),prefs:window.threatMapPreferences()});
    controller.load();
  };
})();
