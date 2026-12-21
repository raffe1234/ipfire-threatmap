// SPDX-FileCopyrightText: 2026 raffe1234
// SPDX-License-Identifier: AGPL-3.0-or-later
(function () {
  'use strict';
  const themes=['dark','light','system'], rows=['1','3','5','10','25','50','100'], periods=['1h','24h','7d','30d'], statisticsIntervals=['15','30','60','300','900','2700','7200','21600','43200','86400'];
  const skinChoices=[['none','None (default)'],['aurora','Aurora'],['winter','Winter'],['christmas','Christmas']], skinIntensities=['20','40','60','80','100'], skinStyles=[['subtle','Subtle (default)'],['medium','Medium'],['extreme','Extreme']];
  const skinHasSnow=skin=>skin==='winter'||skin==='christmas';
  const validWallboardLabel=value=>typeof value==='string'&&value.length<=10&&value===value.trim()&&/^[\p{L}\p{N}][\p{L}\p{M}\p{N} ._-]*$/u.test(value);
  // Retain the 009/010 keys as the compatibility schema. New keys are versioned.
  function preferences(storage, countries) {
    const validSource=s=>['live','demo','room-live','room-demo'].includes(s);
    const key=(source,field)=>{
      if(source==='general'&&['theme','wallboardLabel','pixelShift','idleDimming','dimmingStrength'].includes(field))return 'ipfire-threatmap.v1.'+field;
      if(!validSource(source))throw Error('Invalid preference source');
      if(source.startsWith('room-')){
        if(!['destination','animate','activityPeriod','rateUnit','thermalDuration','markerDuration','briefingInterval','dayNight','feel','skin','skinStyle','skinIntensity','skinMotion','skinSnow'].includes(field))throw Error('Invalid Situation Room preference');
        return 'ipfire-threatmap.v1.'+source+'.'+field;
      }
      const demo=source==='demo';
      if(field==='rows')return 'ipfire-threatmap.row-limit'+(demo?'.demo':'');
      if(field==='destination'||field==='animate')return 'ipfire-threatmap.map.'+(demo?'demo.':'')+field;
      if(['period','activityPeriod','rateUnit','statisticsInterval','overviewExpanded'].includes(field))return 'ipfire-threatmap.v1.'+source+'.'+field;
      throw Error('Invalid preference field');
    };
    function valid(field,value){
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
      if(field==='feel')return ['command-center','security-operations','sentinel'].includes(value);
      if(field==='dayNight')return ['off','line','shade'].includes(value);
      if(field==='briefingInterval')return ['0','10','20','30','60'].includes(value);
      if(field==='markerDuration')return ['15','30','60','300','900','1800','3600'].includes(value);
      if(field==='thermalDuration')return ['0','60','300','900','1800','3600'].includes(value);
      if(field==='animate')return value==='true'||value==='false';
      return field==='destination'&&(value===''||countries.has(value));
    }
    function read(source,field,fallback){const k=key(source,field);try{const v=storage.getItem(k);return valid(field,v)?v:fallback;}catch{return fallback;}}
    function write(source,field,value){const k=key(source,field);if(!valid(field,value))return false;try{storage.setItem(k,value);return true;}catch{return false;}}
    function reset(source){const fields=source==='general'?['theme','wallboardLabel','pixelShift','idleDimming','dimmingStrength']:source.startsWith('room-')?['destination','animate','activityPeriod','rateUnit','thermalDuration','markerDuration','briefingInterval','dayNight','feel','skin','skinStyle','skinIntensity','skinMotion','skinSnow']:['destination','animate','rows','period','activityPeriod','rateUnit','statisticsInterval','overviewExpanded'];let ok=true;for(const field of fields){const k=key(source,field);try{storage.removeItem(k);}catch{ok=false;}}return ok;}
    return {read,write,reset,validWallboardLabel,skinChoices,skinStyles,skinIntensities,skinHasSnow};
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
  if(typeof module!=='undefined'&&module.exports){module.exports={preferences,themes,rows,periods,statisticsIntervals,sourceScope,saveDisplaySource};return;}
  // Theme is loaded before the body, even if storage is denied.
  const storage={getItem:k=>localStorage.getItem(k),setItem:(k,v)=>localStorage.setItem(k,v),removeItem:k=>localStorage.removeItem(k)};
  window.threatMapPreferences=()=>preferences(storage,new Set(typeof threatMapWorld==='undefined'?[]:threatMapWorld.map(c=>c[0]).filter(Boolean)));
  window.threatMapSourceScope=()=>sourceScope(document.documentElement.dataset);
  window.threatMapSaveDisplaySource=value=>saveDisplaySource(document,value,location.protocol==='https:');
  document.documentElement.dataset.theme=window.threatMapPreferences().read('general','theme','dark');
})();
