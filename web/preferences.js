// SPDX-FileCopyrightText: 2026 raffe1234
// SPDX-License-Identifier: AGPL-3.0-or-later
(function () {
  'use strict';
  const themes=['original','dark','light','system'], rows=['1','3','5','10','25','50','100'], periods=['1h','24h','7d','30d'], statisticsIntervals=['15','30','60','300','900','2700','7200','21600','43200','86400'];
  const skinChoices=[['none','None (default)'],['aurora','Aurora'],['winter','Winter'],['christmas','Christmas']], skinIntensities=['20','40','60','80','100'], skinStyles=[['subtle','Subtle (default)'],['medium','Medium'],['extreme','Extreme']];
  const feelChoices=[['command-center','Command Center (default)'],['security-operations','Security Operations'],['sentinel','Sentinel / Futuristic'],['tactical','Threat Operations / Tactical'],['threat-wall','Threat Wall / Minimal'],['nexus','Nexus / Orbit'],['threat-tree','Threat Tree / Living Canopy']];
  const rotationMinutes=[1,2,5,10,15,20,30,60];
  const profileID=id=>typeof id==='string'&&id.length<=40&&id===id.trim()&&/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id);
  const feelID=id=>feelChoices.some(([value])=>id===value);
  const rotationKey=scope=>{
    if(!['room-live','room-demo'].includes(scope))throw Error('Invalid rotation scope');
    return 'ipfire-threatmap.v1.'+scope+'.rotation';
  };
  const transitions=['direct','fade','crossfade','dramatic'];
  function rotationOptions(config,mode=config.mode){
    const value=config[mode+'Options'];
    return {shuffle:value?.shuffle===true,transition:transitions.includes(value?.transition)?value.transition:'direct'};
  }
  function rotationConfig(value){
    const config={mode:'off',feel:[],profiles:[]};
    if(!value||!['off','feel','profiles'].includes(value.mode))return config;
    config.mode=value.mode;
    for(const mode of ['feel','profiles']){
      const options=rotationOptions(value,mode);
      if(options.shuffle||options.transition!=='direct')config[mode+'Options']=options;
      const rows=value[mode],seen=new Set(),valid=mode==='feel'?feelID:profileID;
      if(!Array.isArray(rows)||rows.length>32)continue;
      for(const row of rows){
        if(!row||!valid(row.id)||seen.has(row.id)||!rotationMinutes.includes(row.minutes))continue;
        seen.add(row.id);config[mode].push({id:row.id,minutes:row.minutes});
      }
    }
    return config;
  }
  function sameSelection(order,ids){
    return order.length===ids.length&&new Set(order).size===ids.length&&order.every(id=>ids.includes(id));
  }
  // Fisher–Yates per round. Avoid repeating the last displayed item at the
  // next round boundary, including when a selected profile is unavailable.
  function shuffled(ids,after,available=ids,random=Math.random){
    const order=[...ids];
    for(let i=order.length-1;i>0;i--){
      const j=Math.floor(random()*(i+1));[order[i],order[j]]=[order[j],order[i]];
    }
    const first=order.findIndex(id=>available.includes(id));
    if(first>=0&&order[first]===after){
      const other=order.findIndex(id=>id!==after&&available.includes(id));
      if(other>=0)[order[first],order[other]]=[order[other],order[first]];
    }
    return order;
  }
  function rotationURL(source,config,after,round,available,random=Math.random,name){
    const q=new URLSearchParams({view:'situationroom',source});
    if(profileID(name))q.set('rotation',name);
    const rows=config[config.mode];
    if(!rows||rows.length<2)return '/?'+q;
    const ids=rows.map(row=>row.id),options=rotationOptions(config);
    let order=ids,index;
    if(options.shuffle){
      order=round&&sameSelection(round,ids)?round:shuffled(ids,after,available||ids,random);
      const eligible=available?.length>=2?available:ids;
      index=order.findIndex((id,i)=>i>order.indexOf(after)&&eligible.includes(id));
      if(index<0){order=shuffled(ids,after,eligible,random);index=order.findIndex(id=>eligible.includes(id));}
      q.set('rotation-order',order.join(','));
    }else index=(ids.indexOf(after)+1)%ids.length;
    if(config.mode==='feel')q.set('rotation-feel',order[index]);
    else q.set('rotation-profiles',[...order.slice(index),...order.slice(0,index)].join(','));
    return '/?'+q;
  }
  function rotationStep(config,dataset,query,random=Math.random){
    const rows=config[config.mode];
    const state={config,entry:null,profile:false,pending:false,message:''};
    if(dataset.view!=='situationroom'||(dataset.displayProfile&&!dataset.rotationResult))return state;
    if(config.mode==='off')return state;
    if(rows.length<2){state.message='Display rotation needs at least two selected entries. Showing the saved Feel.';return state;}
    const ids=rows.map(row=>row.id),options=rotationOptions(config);
    state.transition=options.transition;
    const requestedOrder=query.get('rotation-order')?.split(',')||[];
    const validOrder=options.shuffle&&sameSelection(requestedOrder,ids);
    const order=options.shuffle?(validOrder?requestedOrder:shuffled(ids,undefined,ids,random)):ids;
    if(options.shuffle)state.order=order;
    if(config.mode==='feel'){
      const id=!options.shuffle||validOrder?query.get('rotation-feel'):null;
      state.entry=rows.find(row=>row.id===id)||rows.find(row=>row.id===order[0]);
      return state;
    }
    // A profile response belongs to this playlist only if its requested order
    // is a cyclic permutation of the current (possibly shuffled) round.
    const requested=query.get('rotation-profiles')?.split(',')||[];
    const first=order.indexOf(requested[0]);
    const same=(!options.shuffle||validOrder)&&first>=0&&requested.length===order.length&&requested.every((id,i)=>id===order[(first+i)%order.length]);
    if(same&&dataset.rotationResult){
      state.entry=rows.find(row=>row.id===dataset.displayProfile)||null;
      if(dataset.rotationResult==='ready'&&state.entry){
        state.profile=true;
        const available=(dataset.rotationAvailable||'').split(',').filter(id=>ids.includes(id));
        if(available.length>=2&&available.includes(state.entry.id))state.available=[...new Set(available)];
        return state;
      }
      state.entry=null;state.message='Display Profiles rotation needs at least two available profiles. Showing the saved Feel.';return state;
    }
    state.pending=true;
    return state;
  }
  const skinHasSnow=skin=>skin==='winter'||skin==='christmas';
  const validWallboardLabel=value=>typeof value==='string'&&value.length<=10&&value===value.trim()&&/^[\p{L}\p{N}][\p{L}\p{M}\p{N} ._-]*$/u.test(value);
  // Retain the 009/010 keys as the compatibility schema. New keys are versioned.
  const dashboardDefaults={destination:'LU',animate:'true',rows:'10',period:'24h',activityPeriod:'1h',rateUnit:'auto',statisticsInterval:'300',overviewExpanded:'0'};
  const roomDefaults={destination:'LU',animate:'true',activityPeriod:'1h',rateUnit:'auto',thermalDuration:'300',markerDuration:'15',briefingInterval:'10',dayNight:'shade',feel:'command-center',skin:'none',skinStyle:'subtle',skinIntensity:'60',skinMotion:'slow',skinSnow:'true'};
  const defaults={general:{destination:'LU',theme:'original',wallboardLabel:'IPFire',pixelShift:'0',idleDimming:'0',dimmingStrength:'30'},live:dashboardDefaults,demo:dashboardDefaults,'room-live':roomDefaults,'room-demo':roomDefaults};
  const owns=(obj,k)=>Object.prototype.hasOwnProperty.call(obj,k);
  const key=(source,field)=>{
    if(!owns(defaults,source)||!owns(defaults[source],field))throw Error('Invalid preference scope or field');
    if(field==='destination')return 'ipfire-threatmap.v1.destination';
    if(source==='general')return 'ipfire-threatmap.v1.'+field;
    if(source.startsWith('room-'))return 'ipfire-threatmap.v1.'+source+'.'+field;
    const demo=source==='demo';
    if(field==='rows')return 'ipfire-threatmap.row-limit'+(demo?'.demo':'');
    if(field==='animate')return 'ipfire-threatmap.map.'+(demo?'demo.':'')+field;
    return 'ipfire-threatmap.v1.'+source+'.'+field;
  };
  // A profile document has its own disposable preference store. Quick controls
  // can still work, but never change localStorage or the server snapshot.
  function profileStorage(profile,view='situationroom'){
    const values=new Map();
    for(const [scope,fields] of Object.entries(defaults)){
      for(const field of Object.keys(fields)){
        const profileScope=scope==='general'?'general':scope.startsWith('room-')?'situationroom':'dashboard';
        if(field==='destination')continue;
        const value=profile?.[profileScope]?.[field];
        if(typeof value==='string')values.set(key(scope,field),value);
      }
    }
    const destination=[profile?.[view]?.destination,profile?.[view==='dashboard'?'situationroom':'dashboard']?.destination].find(v=>typeof v==='string'&&/^[A-Z]{2}$/.test(v));
    values.set(key('general','destination'),destination||'LU');
    return {isolated:true,getItem:k=>values.get(k)??null,setItem:(k,v)=>values.set(k,v),removeItem:k=>values.delete(k)};
  }
  function preferences(storage, countries) {
    function valid(field,value){
      if(typeof value!=='string')return false;
      if(field==='theme')return themes.includes(value);
      if(field==='wallboardLabel')return validWallboardLabel(value);
      if(field==='pixelShift')return ['0','1','5','10'].includes(value);
      if(field==='idleDimming')return ['0','1','5','15','30','60'].includes(value);
      if(field==='dimmingStrength')return ['10','20','30','40','50','60','70','80','90','100'].includes(value);
      if(field==='overviewExpanded')return /^(?:[0-9]|1[0-5])$/.test(value);
      if(field==='rows')return rows.includes(value);
      if(field==='period')return periods.includes(value);
      if(field==='activityPeriod')return ['1h','24h','7d'].includes(value);
      if(field==='statisticsInterval')return statisticsIntervals.includes(value);
      if(field==='rateUnit')return ['auto','sec','min','hour','day'].includes(value);
      if(field==='skin')return skinChoices.some(([id])=>id===value);
      if(field==='skinStyle')return skinStyles.some(([id])=>id===value);
      if(field==='skinIntensity')return skinIntensities.includes(value);
      if(field==='skinMotion')return ['still','slow'].includes(value);
      if(field==='skinSnow')return value==='true'||value==='false';
      if(field==='feel')return feelID(value);
      if(field==='dayNight')return ['off','line','shade'].includes(value);
      if(field==='briefingInterval')return ['0','10','20','30','60'].includes(value);
      if(field==='markerDuration')return ['15','30','60','300','900','1800','3600'].includes(value);
      if(field==='thermalDuration')return ['0','60','300','900','1800','3600'].includes(value);
      if(field==='animate')return value==='true'||value==='false';
      return field==='destination'&&countries.has(value);
    }
    function read(source,field,fallback){
      const k=key(source,field);
      if(field==='destination'){
        try{
          const current=storage.getItem(k);
          if(valid(field,current))return current;
          if(!storage.isolated&&!current){
            for(const legacy of ['ipfire-threatmap.map.destination','ipfire-threatmap.v1.room-live.destination','ipfire-threatmap.map.demo.destination','ipfire-threatmap.v1.room-demo.destination']){
              const value=storage.getItem(legacy);
              if(valid(field,value)){try{storage.setItem(k,value);}catch{}return value;}
            }
          }
        }catch{}
        return 'LU';
      }
      try{const v=storage.getItem(k);return valid(field,v)?v:fallback;}catch{return fallback;}
    }
    function write(source,field,value){const k=key(source,field);if(!valid(field,value))return false;try{storage.setItem(k,value);return true;}catch{return false;}}
    function readRotation(scope){
      const k=rotationKey(scope);
      try{const raw=storage.getItem(k);return rotationConfig(raw&&raw.length<=4096?JSON.parse(raw):null);}catch{return rotationConfig(null);}
    }
    function writeRotation(scope,config){
      const k=rotationKey(scope);
      try{storage.setItem(k,JSON.stringify(rotationConfig(config)));return true;}catch{return false;}
    }
    function reset(source){if(!owns(defaults,source))throw Error('Invalid preference source');let ok=true;for(const field of Object.keys(defaults[source])){const k=key(source,field);try{if(field==='destination'){if(source==='general')storage.setItem(k,'LU');}else storage.removeItem(k);}catch{ok=false;}}if(source.startsWith('room-'))try{storage.removeItem(rotationKey(source));}catch{ok=false;}return ok;}
    function snapshot(source,reducedMotion=false){
      if(!['live','demo'].includes(source))throw Error('Invalid profile source');
      const scopes={general:'general',dashboard:source,situationroom:'room-'+source};
      return Object.fromEntries(Object.entries(scopes).map(([target,scope])=>[target,Object.fromEntries(Object.entries(defaults[scope]).filter(([field])=>target!=='general'||field!=='destination').map(([field,fallback])=>[field,read(scope,field,field==='animate'?String(!reducedMotion):field==='skinMotion'&&reducedMotion?'still':fallback)]))]));
    }
    return {isolated:!!storage.isolated,read,write,reset,snapshot,readRotation,writeRotation,feelChoices,rotationMinutes,rotationOptions,validWallboardLabel,skinChoices,skinStyles,skinIntensities,skinHasSnow};
  }
  // The server fixes the scope for the lifetime of the document. Never
  // substitute an aggregate response if a numbered firewall is selected.
  function sourceScope(dataset){
    const source=dataset.source;
    const firewallId=Number(dataset.firewallId||0);
    if(!['live','demo'].includes(source)||!Number.isInteger(firewallId)||firewallId<0||firewallId>10||(source==='demo'&&firewallId!==0))throw Error('Invalid display scope');
    const prefix='/api/'+source+(firewallId?'/'+firewallId:'');
    const matches=data=>(data?.firewall_id??0)===firewallId;
    return {source,firewallId,prefix,matches};
  }
  // The browser sends the chosen scope with unqualified view requests.
  // This is a display-only cookie, distinct from the HttpOnly Admin session.
  function saveDisplaySource(doc, value, secure){
    if(!/^(?:0|[1-9]|10|demo)$/.test(value))return false;
    const name='threatmap_display_source';
    try{
      doc.cookie=name+'='+value+'; Path=/; Max-Age=31536000; SameSite=Lax'+(secure?'; Secure':'');
      return doc.cookie.split(';').some(c=>c.trim()===name+'='+value);
    }catch{return false;}
  }
  function roomColorMode(theme,systemLight){return theme==='light'||(theme==='system'&&systemLight)?'light':'dark';}
  if(typeof module!=='undefined'&&module.exports){module.exports={roomColorMode,preferences,profileStorage,themes,rows,periods,statisticsIntervals,sourceScope,saveDisplaySource,rotationConfig,rotationStep,rotationURL,rotationOptions,shuffled};return;}
  // Theme is loaded before the body, even if storage is denied.
  let storage={getItem:k=>localStorage.getItem(k),setItem:(k,v)=>localStorage.setItem(k,v),removeItem:k=>localStorage.removeItem(k)};
  const dataset=document.documentElement.dataset;
  let rotation;
  if(dataset.view==='situationroom'){
    let namedConfig;
    if(dataset.rotationName){
      let saved;
      try{saved=JSON.parse(dataset.rotationSettings);namedConfig=rotationConfig(JSON.parse(dataset.rotationConfig));}catch{namedConfig=rotationConfig(null);}
      storage=profileStorage(saved);
    }
    const ordinary=preferences(storage,new Set(typeof threatMapWorld==='undefined'?[]:threatMapWorld.map(c=>c[0]).filter(Boolean)));
    const scope=sourceScope(dataset),room='room-'+scope.source;
    rotation=rotationStep(namedConfig||ordinary.readRotation(room),dataset,new URLSearchParams(location.search));
    const source=scope.source==='demo'?'demo':String(scope.firewallId);
    rotation.url=after=>rotationURL(source,rotation.config,after,rotation.order,rotation.available,Math.random,dataset.rotationName);
    // Feel rotation uses a disposable snapshot, just like a named profile.
    if(rotation.entry&&rotation.config.mode==='feel'){
      const snapshot=ordinary.snapshot(scope.source,window.matchMedia('(prefers-reduced-motion: reduce)').matches);
      snapshot.situationroom.feel=rotation.entry.id;
      storage=profileStorage(snapshot);
    }
    window.threatMapRotationState=rotation;
    window.threatMapPrepareRotation?.();
  }
  if(dataset.displayProfile&&(!dataset.rotationResult||rotation?.profile)){
    let profile;
    try{profile=JSON.parse(document.documentElement.dataset.displayPreferences);}catch{}
    storage=profileStorage(profile,dataset.view==='situationroom'?'situationroom':'dashboard');
  }
  window.threatMapPreferences=()=>preferences(storage,new Set(typeof threatMapWorld==='undefined'?[]:threatMapWorld.map(c=>c[0]).filter(Boolean)));
  window.threatMapSourceScope=()=>sourceScope(document.documentElement.dataset);
  window.threatMapSaveDisplaySource=value=>saveDisplaySource(document,value,location.protocol==='https:');
  document.documentElement.dataset.theme=window.threatMapPreferences().read('general','theme','original');
  if(dataset.view==='situationroom'){
    const system=window.matchMedia('(prefers-color-scheme: light)');
    const applyRoomColor=()=>{
      const mode=roomColorMode(dataset.theme,system.matches);
      dataset.roomColor=mode;
      dataset.skinTone=mode;
    };
    applyRoomColor();
    if(dataset.theme==='system'){
      if(system.addEventListener)system.addEventListener('change',applyRoomColor);
      else if(system.addListener)system.addListener(applyRoomColor);
    }
  }
})();
