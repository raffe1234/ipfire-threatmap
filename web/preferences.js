// SPDX-FileCopyrightText: 2026 raffe1234
// SPDX-License-Identifier: AGPL-3.0-or-later
(function () {
  'use strict';
  const themes=['dark','light','system'], rows=['1','3','5','10','25','50','100'], periods=['1h','24h','7d','30d'], statisticsIntervals=['15','30','60','300','900','2700','7200','21600','43200','86400'];
  const skinChoices=[['none','None (default)'],['aurora','Aurora'],['winter','Winter'],['christmas','Christmas']], skinIntensities=['20','40','60','80','100'], skinStyles=[['subtle','Subtle (default)'],['medium','Medium'],['extreme','Extreme']];
  const feelChoices=[['command-center','Command Center (default)'],['security-operations','Security Operations'],['sentinel','Sentinel / Futuristic'],['tactical','Threat Operations / Tactical']];
  const rotationMinutes=[1,2,5,10,15,20,30,60];
  const profileID=id=>typeof id==='string'&&id.length<=40&&id===id.trim()&&/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id);
  const feelID=id=>feelChoices.some(([value])=>id===value);
  const rotationKey=scope=>{
    if(!['room-live','room-demo'].includes(scope))throw Error('Invalid rotation scope');
    return 'ipfire-threatmap.v1.'+scope+'.rotation';
  };
  function rotationConfig(value){
    const config={mode:'off',feel:[],profiles:[]};
    if(!value||!['off','feel','profiles'].includes(value.mode))return config;
    config.mode=value.mode;
    for(const mode of ['feel','profiles']){
      const rows=value[mode],seen=new Set(),valid=mode==='feel'?feelID:profileID;
      if(!Array.isArray(rows)||rows.length>32)continue;
      for(const row of rows){
        if(!row||!valid(row.id)||seen.has(row.id)||!rotationMinutes.includes(row.minutes))continue;
        seen.add(row.id);config[mode].push({id:row.id,minutes:row.minutes});
      }
    }
    return config;
  }
  function rotationURL(source,config,after){
    const q=new URLSearchParams({view:'situationroom',source});
    const rows=config[config.mode];
    if(!rows||rows.length<2)return '/?'+q;
    const index=(rows.findIndex(row=>row.id===after)+1)%rows.length;
    if(config.mode==='feel')q.set('rotation-feel',rows[index].id);
    else q.set('rotation-profiles',[...rows.slice(index),...rows.slice(0,index)].map(row=>row.id).join(','));
    return '/?'+q;
  }
  function rotationStep(config,dataset,query){
    const rows=config[config.mode];
    const state={config,entry:null,profile:false,pending:false,message:''};
    if(dataset.view!=='situationroom'||(dataset.displayProfile&&!dataset.rotationResult))return state;
    if(config.mode==='off')return state;
    if(rows.length<2){state.message='Display rotation needs at least two selected entries. Showing the saved Feel.';return state;}
    if(config.mode==='feel'){
      state.entry=rows.find(row=>row.id===query.get('rotation-feel'))||rows[0];
      return state;
    }
    // A profile response belongs to this playlist only if its requested order
    // is a cyclic permutation of the browser's current selection.
    const requested=query.get('rotation-profiles')?.split(',')||[];
    const first=rows.findIndex(row=>row.id===requested[0]);
    const same=first>=0&&requested.length===rows.length&&requested.every((id,i)=>id===rows[(first+i)%rows.length].id);
    if(same&&dataset.rotationResult){
      state.entry=rows.find(row=>row.id===dataset.displayProfile)||null;
      if(dataset.rotationResult==='ready'&&state.entry){state.profile=true;return state;}
      state.entry=null;state.message='Display Profiles rotation needs at least two available profiles. Showing the saved Feel.';return state;
    }
    state.pending=true;
    return state;
  }
  const skinHasSnow=skin=>skin==='winter'||skin==='christmas';
  const validWallboardLabel=value=>typeof value==='string'&&value.length<=10&&value===value.trim()&&/^[\p{L}\p{N}][\p{L}\p{M}\p{N} ._-]*$/u.test(value);
  // Retain the 009/010 keys as the compatibility schema. New keys are versioned.
  const dashboardDefaults={destination:'',animate:'true',rows:'10',period:'24h',activityPeriod:'1h',rateUnit:'auto',statisticsInterval:'300',overviewExpanded:'0'};
  const roomDefaults={destination:'',animate:'true',activityPeriod:'1h',rateUnit:'auto',thermalDuration:'300',markerDuration:'15',briefingInterval:'10',dayNight:'shade',feel:'command-center',skin:'none',skinStyle:'subtle',skinIntensity:'60',skinMotion:'slow',skinSnow:'true'};
  const defaults={general:{theme:'dark',wallboardLabel:'IPFire',pixelShift:'0',idleDimming:'0',dimmingStrength:'30'},live:dashboardDefaults,demo:dashboardDefaults,'room-live':roomDefaults,'room-demo':roomDefaults};
  const owns=(obj,k)=>Object.prototype.hasOwnProperty.call(obj,k);
  const key=(source,field)=>{
    if(!owns(defaults,source)||!owns(defaults[source],field))throw Error('Invalid preference scope or field');
    if(source==='general')return 'ipfire-threatmap.v1.'+field;
    if(source.startsWith('room-'))return 'ipfire-threatmap.v1.'+source+'.'+field;
    const demo=source==='demo';
    if(field==='rows')return 'ipfire-threatmap.row-limit'+(demo?'.demo':'');
    if(field==='destination'||field==='animate')return 'ipfire-threatmap.map.'+(demo?'demo.':'')+field;
    return 'ipfire-threatmap.v1.'+source+'.'+field;
  };
  // A profile document has its own disposable preference store. Quick controls
  // can still work, but never change localStorage or the server snapshot.
  function profileStorage(profile){
    const values=new Map();
    for(const [scope,fields] of Object.entries(defaults)){
      for(const field of Object.keys(fields)){
        const profileScope=scope==='general'?'general':scope.startsWith('room-')?'situationroom':'dashboard';
        const value=profile?.[profileScope]?.[field];
        if(typeof value==='string')values.set(key(scope,field),value);
      }
    }
    return {getItem:k=>values.get(k)??null,setItem:(k,v)=>values.set(k,v),removeItem:k=>values.delete(k)};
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
      return field==='destination'&&(value===''||countries.has(value));
    }
    function read(source,field,fallback){const k=key(source,field);try{const v=storage.getItem(k);return valid(field,v)?v:fallback;}catch{return fallback;}}
    function write(source,field,value){const k=key(source,field);if(!valid(field,value))return false;try{storage.setItem(k,value);return true;}catch{return false;}}
    function readRotation(scope){
      const k=rotationKey(scope);
      try{const raw=storage.getItem(k);return rotationConfig(raw&&raw.length<=4096?JSON.parse(raw):null);}catch{return rotationConfig(null);}
    }
    function writeRotation(scope,config){
      const k=rotationKey(scope);
      try{storage.setItem(k,JSON.stringify(rotationConfig(config)));return true;}catch{return false;}
    }
    function reset(source){if(!owns(defaults,source))throw Error('Invalid preference source');let ok=true;for(const field of Object.keys(defaults[source])){const k=key(source,field);try{storage.removeItem(k);}catch{ok=false;}}if(source.startsWith('room-'))try{storage.removeItem(rotationKey(source));}catch{ok=false;}return ok;}
    function snapshot(source,reducedMotion=false){
      if(!['live','demo'].includes(source))throw Error('Invalid profile source');
      const scopes={general:'general',dashboard:source,situationroom:'room-'+source};
      return Object.fromEntries(Object.entries(scopes).map(([target,scope])=>[target,Object.fromEntries(Object.entries(defaults[scope]).map(([field,fallback])=>[field,read(scope,field,field==='animate'?String(!reducedMotion):fallback)]))]));
    }
    return {read,write,reset,snapshot,readRotation,writeRotation,feelChoices,rotationMinutes,validWallboardLabel,skinChoices,skinStyles,skinIntensities,skinHasSnow};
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
  if(typeof module!=='undefined'&&module.exports){module.exports={preferences,profileStorage,themes,rows,periods,statisticsIntervals,sourceScope,saveDisplaySource,rotationConfig,rotationStep,rotationURL};return;}
  // Theme is loaded before the body, even if storage is denied.
  let storage={getItem:k=>localStorage.getItem(k),setItem:(k,v)=>localStorage.setItem(k,v),removeItem:k=>localStorage.removeItem(k)};
  const dataset=document.documentElement.dataset;
  let rotation;
  if(dataset.view==='situationroom'){
    const ordinary=preferences(storage,new Set(typeof threatMapWorld==='undefined'?[]:threatMapWorld.map(c=>c[0]).filter(Boolean)));
    const scope=sourceScope(dataset),room='room-'+scope.source;
    rotation=rotationStep(ordinary.readRotation(room),dataset,new URLSearchParams(location.search));
    const source=scope.source==='demo'?'demo':String(scope.firewallId);
    rotation.url=after=>rotationURL(source,rotation.config,after);
    // Feel rotation uses a disposable snapshot, just like a named profile.
    if(rotation.entry&&rotation.config.mode==='feel'){
      const snapshot=ordinary.snapshot(scope.source,window.matchMedia('(prefers-reduced-motion: reduce)').matches);
      snapshot.situationroom.feel=rotation.entry.id;
      storage=profileStorage(snapshot);
    }
    window.threatMapRotationState=rotation;
  }
  if(dataset.displayProfile&&(!dataset.rotationResult||rotation?.profile)){
    let profile;
    try{profile=JSON.parse(document.documentElement.dataset.displayPreferences);}catch{}
    storage=profileStorage(profile);
  }
  window.threatMapPreferences=()=>preferences(storage,new Set(typeof threatMapWorld==='undefined'?[]:threatMapWorld.map(c=>c[0]).filter(Boolean)));
  window.threatMapSourceScope=()=>sourceScope(document.documentElement.dataset);
  window.threatMapSaveDisplaySource=value=>saveDisplaySource(document,value,location.protocol==='https:');
  document.documentElement.dataset.theme=window.threatMapPreferences().read('general','theme','dark');
})();
