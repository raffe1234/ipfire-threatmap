// SPDX-FileCopyrightText: 2026 raffe1234
// SPDX-License-Identifier: AGPL-3.0-or-later
(function () {
  'use strict';
  function validID(id){return typeof id==='string'&&id.length<=40&&id===id.trim()&&/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id);}
  function displayLink(origin,id,view,source,kind='profile'){
    if(!validID(id)||!['dashboard','situationroom'].includes(view)||!/^(?:0|[1-9]|10|demo)$/.test(source))return '';
    if(kind==='rotation'&&view!=='situationroom')return '';
    return origin+'/?'+new URLSearchParams({view,source,[kind==='rotation'?'rotation':'settings']:id});
  }
  function init({doc,win,fetchProfiles,prefs,kind='profile'}){
    const isRotation=kind==='rotation', noun=kind;
    const el=id=>doc.getElementById(isRotation?id.replace(/^profile-/,'rotation-'):id);
    const name=el('profile-name'), picker=el('profile-picker'), view=el('profile-view'), source=el('profile-source'), link=el('profile-link');
    const create=el('profile-create'),replace=el('profile-replace'),remove=el('profile-delete'),copy=el('profile-copy'),open=el('profile-open');
    const message=(id,text)=>{el(id).textContent=text;};
    const saveStatus='profile-save-status',managementStatus='profile-management-status',linkStatus='profile-message';
    let busy=false,loaded=false;
    for(const option of el('display-source').options){
      const o=doc.createElement('option');o.value=option.value;o.textContent=option.textContent;source.append(o);
    }
    source.value=el('display-source').value;
    const settingsSource=()=>el('display-source').value==='demo'?'demo':'live';
    const settingsLabel=()=>settingsSource()==='demo'?'Demo':'Live';
    const playlist=()=>prefs.readRotation('room-'+settingsSource());
    const canSave=()=>{if(!isRotation)return true;const config=playlist();return (config[config.mode]||[]).length>=2;};
    const exists=id=>loaded&&Array.from(picker.options).some(o=>o.value===id);
    function sync(){
      const savingFrom='Using '+settingsLabel()+' settings (General → Data source) for all linked data sources.';
      if(el('profile-save-source').textContent!==savingFrom)message('profile-save-source',savingFrom);
      const updating=exists(name.value);
      create.textContent=updating?'Update '+noun:isRotation?'Save current rotation':'Save current settings';
      const hint=!loaded?'':!canSave()?'Configure a rotation with at least two entries in Settings → Situation Room first.':!validID(name.value)?'Enter a valid '+noun+' name.':updating?'This '+noun+' already exists. Updating it keeps its existing links.':'A new '+noun+' will be created.';
      if(el('profile-name-state').textContent!==hint)el('profile-name-state').textContent=hint;
      const selected=loaded&&validID(picker.value);
      create.disabled=busy||!loaded||!validID(name.value)||!canSave();
      picker.disabled=busy||!selected;
      remove.disabled=busy||!selected;
      replace.disabled=remove.disabled||!canSave();
      view.disabled=source.disabled=busy||!selected;
      link.value=selected?displayLink(win.location.origin,picker.value,view.value,source.value,kind):'';
      copy.disabled=busy||!link.value;
      open.hidden=busy||!link.value;
      if(link.value)open.href=link.value;else open.removeAttribute('href');
    }
    async function request(command){
      const c=new AbortController(),timeout=setTimeout(()=>c.abort(),10000);
      try{
        const response=await fetchProfiles('/api/display-'+noun+'s',{cache:'no-store',credentials:'same-origin',signal:c.signal,...(command?{method:'POST',headers:{'Content-Type':'application/json','X-ThreatMap-Profiles':'1'},body:JSON.stringify(command)}:{})});
        if(response.status===401){win.location.href='/admin/login?next=settings';throw Error('Admin sign-in required.');}
        if(!response.ok){
          const error=Error((await response.text()).trim().slice(0,200)||'Request failed.');
          error.status=response.status;throw error;
        }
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
      busy=true;loaded=false;sync();
      message(saveStatus,'');message(linkStatus,'');
      message(managementStatus,'Loading '+noun+'s…');
      try{const count=await refresh();message(managementStatus,count?count+' saved '+noun+(count===1?'':'s')+'.':'No saved '+noun+'s yet.');}
      catch(e){message(managementStatus,'Could not load '+noun+'s: '+e.message);}
      finally{busy=false;sync();}
    }
    async function change(action,id,status){
      if(busy||!loaded||!validID(id)||(action!=='delete'&&!canSave()))return;
      message(status,'');
      if(action!=='create'&&!win.confirm(action==='replace'?'Update "'+id+'" with the current '+settingsLabel()+(isRotation?' rotation':' display settings')+'? Its existing links will use the updated '+noun+' after reload.':'Delete "'+id+'"? Links to this '+noun+' will stop working.')){
        message(status,'Cancelled. '+(isRotation?'Rotation':'Profile')+' unchanged.');
        return;
      }
      busy=true;sync();
      message(status===saveStatus?managementStatus:saveStatus,'');message(linkStatus,'');
      const verb=action==='delete'?'Deleting':action==='replace'?'Updating':'Saving';
      message(status,verb+' "'+id+'"…');
      try{
        const command={action,id};
        if(action!=='delete'){
          const settings=prefs.snapshot(settingsSource(),win.matchMedia('(prefers-reduced-motion: reduce)').matches);
          if(isRotation){
            const config=playlist(),mode=config.mode;
            command.rotation={settings,config:{mode,[mode]:config[mode],[mode+'Options']:prefs.rotationOptions(config)}};
          }else command.settings=settings;
        }
        await request(command);
        const outcome=action==='delete'?'Deleted "'+id+'".':action==='replace'?'Updated "'+id+'". Reload displays using this '+noun+' to apply changes.':'Saved "'+id+'". Your '+noun+' is ready to use.';
        loaded=false;
        try{
          await refresh(id);
          message(status,outcome);
          if(status===saveStatus)message(managementStatus,'');
        }catch(e){
          message(status,outcome+' Could not reload the '+noun+' list. Use Refresh list.');
        }
      }catch(e){
        message(status,e.status?'Could not '+(action==='replace'?'update':action==='delete'?'delete':'save')+' "'+id+'": '+e.message+' Refresh the list if needed.':'Could not confirm the change to "'+id+'". Refresh the list before trying again.');
      }finally{busy=false;sync();}
    }
    name.addEventListener('input',()=>{message(saveStatus,'');sync();});
    for(const node of [picker,view,source])node.addEventListener('change',()=>{message(linkStatus,'');sync();});
    create.addEventListener('click',()=>change(exists(name.value)?'replace':'create',name.value,saveStatus));
    replace.addEventListener('click',()=>change('replace',picker.value,managementStatus));
    remove.addEventListener('click',()=>change('delete',picker.value,managementStatus));
    el('profile-refresh').addEventListener('click',load);
    copy.addEventListener('click',async()=>{
      if(!link.value)return;
      link.focus();link.select();
      try{
        if(win.navigator.clipboard){await win.navigator.clipboard.writeText(link.value);message(linkStatus,'Link copied.');return;}
      }catch{}
      try{if(doc.execCommand('copy')){message(linkStatus,'Link copied.');return;}}catch{}
      message(linkStatus,'Link selected. Copy it with Ctrl+C or your browser menu.');
    });
    sync();
    return {load};
  }
  if(typeof module!=='undefined'&&module.exports){module.exports={validID,displayLink,init};return;}
  const controllers={};
  window.threatMapDisplayProfiles=(kind='profile')=>{
    controllers[kind]??=init({doc:document,win:window,fetchProfiles:(...args)=>fetch(...args),prefs:window.threatMapPreferences(),kind});
    controllers[kind].load();
  };
})();
