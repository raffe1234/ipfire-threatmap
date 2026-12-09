// SPDX-FileCopyrightText: 2026 raffe1234
// SPDX-License-Identifier: AGPL-3.0-or-later
(function () {
  'use strict';
  const families=['matched','ips','blocklists','dns'];
  const time=t=>new Date(t).toLocaleString(undefined,{hourCycle:'h23'});
  const privacyLabel=(d,demo)=>demo?'Privacy: Fictional details':!d.domain_details&&!d.client_details?'Privacy: Aggregate only':`Privacy: ${d.domain_details?'Domain details':''}${d.domain_details&&d.client_details?' + ':''}${d.client_details?'Client details':''}`;
  function previewRows(family,d,minutes=[]){
    const events=(family==='matched'?d.events:d[family]?.events)||[];
    if(family==='dns'&&!d.dns?.domain_details&&!d.dns?.client_details)return minutes.slice(0,3).map(b=>[new Date(b.start).toISOString().slice(0,16).replace('T',' ')+' UTC',`${b.dns} logged rule hits`,'Complete minute']);
    return events.slice(0,3).map(e=>{
      const country=e.location?.country_name||e.location?.country;
      if(family==='matched')return [time(e.time),e.source+(country?' · '+country:''),e.rule,e.protocol+(e.port?' / '+e.port:'')];
      if(family==='ips')return [time(e.time),e.signature,({inbound:'Inbound',outbound:'Outbound',internal:'Internal'})[e.direction]||'Unknown',e.action==='blocked'?'Blocked action':'Unknown'];
      if(family==='blocklists')return [time(e.time),e.list,(e.external_peer||'—')+(country?' · '+country:''),({inbound:'Inbound',outbound:'Outbound',internal:'Internal'})[e.direction]||'Unknown'];
      return [time(e.time),d.dns.domain_details?e.domain||'—':'Domain details disabled',d.dns.client_details?e.client||'—':'Client details disabled'];
    });
  }
  if(typeof module!=='undefined'&&module.exports){module.exports={previewRows,privacyLabel};return;}
  window.threatMapOverviewHelpers={previewRows,privacyLabel};
  if(document.documentElement.dataset.view==='situationroom')return;
  const el=id=>document.getElementById(id),source=document.documentElement.dataset.source,prefs=window.threatMapPreferences();
  const handlers=new Map(), listeners=[], panels=Object.fromEntries(families.map(f=>[f,el('overview-'+f+'-details')]));
  let latest=null,minutes=[],minutesAvailable=false,dnsMinutesKey='',lastRendered=new Map(),lastPulse=new Map();
  const isOpen=f=>panels[f].open, anyOpen=()=>families.some(isOpen);
  const onOpen=(f,fn)=>handlers.set(f,fn);
  const onToggle=fn=>listeners.push(fn);
  const mask=Number(prefs.read(source,'overviewExpanded','0'));
  families.forEach((f,i)=>{
    const p=panels[f];p.open=Boolean(mask&(1<<i));
    p.querySelector('summary').textContent=p.open?'Hide details & statistics':'Show details & statistics';
    // Native details preserves keyboard access and allows independent sections.
    let wasOpen=p.open;
    p.addEventListener('toggle',()=>{
      p.querySelector('summary').textContent=p.open?'Hide details & statistics':'Show details & statistics';
      if(wasOpen===p.open)return;wasOpen=p.open;
      prefs.write(source,'overviewExpanded',String(families.reduce((n,k,j)=>n+(isOpen(k)?1<<j:0),0)));
      if(p.open){renderDetails(f,true);handlers.get(f)?.();}
      listeners.forEach(fn=>fn(f,p.open));
    });
  });
  function renderDetails(f,reset){
    if(!latest||!isOpen(f))return;
    if(f==='ips')window.threatMapIPS.render(latest.ips,reset);
    if(f==='blocklists')window.threatMapBlocklists.render(latest.blocklists,reset);
    if(f==='dns')window.threatMapDNS.render(latest.dns,reset);
  }
  const canPulse=()=>!document.hidden&&el('map-animate').checked&&!window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  function rows(f,pulse=false){
    const body=el('overview-'+f+'-rows'), values=previewRows(f,latest,minutes),key=JSON.stringify([values,f==='dns'?minutesAvailable:null]);
    if(lastRendered.get(f)===key&&!pulse)return;
    lastRendered.set(f,key);
    const now=performance.now(),showPulse=pulse&&canPulse()&&now-(lastPulse.get(f)??-Infinity)>=1000;
    if(showPulse)lastPulse.set(f,now);
    const result=values.map((row,i)=>{
      const tr=document.createElement('tr');if(!i&&showPulse)tr.className='new-hit';
      for(const value of row){const td=document.createElement('td');td.textContent=value;tr.append(td);}return tr;
    });
    if(!result.length){const tr=document.createElement('tr'),td=document.createElement('td');td.colSpan=f==='dns'?3:4;td.textContent=f==='dns'&&!latest.dns?.domain_details&&!latest.dns?.client_details?(minutesAvailable?'No completed DNS observation minutes yet.':'DNS activity unavailable or loading.'):'No matching events in this session.';tr.append(td);result.push(tr);}
    body.replaceChildren(...result);
  }
  function text(id,value){const node=el(id);if(node.textContent!==value)node.textContent=value;}
  function render(d,delta){
    latest=d;
    for(const f of families){
      const item=f==='matched'?{total:d.total,last:d.events[0]?.time}:d[f];
      if(!item)continue;
      if(f!=='matched')text('overview-'+f+'-session',Number(item.total).toLocaleString());
      text('overview-'+f+'-status',item.last?'Last matching log: '+time(item.last):source==='demo'?'No simulated events in this session.':'No matching logs in this session. IPFire configuration unknown.');
      if(f==='dns'){
        text('overview-privacy',privacyLabel(item,source==='demo'));
        if(!item.domain_details&&!item.client_details)text('overview-dns-status',(item.last?'Last logged rule hit: '+time(item.last):'No logged rule hits in this session.')+' · Latest completed observed minutes (retained)');
      }
      const changed=f==='matched'?delta.changed:f==='ips'?delta.ipsChanged:f==='blocklists'?delta.blocklistsChanged:delta.reset||delta.freshDNS;
      const fresh=f==='matched'?delta.fresh.length>0:f==='ips'?delta.freshIPS.length>0:f==='blocklists'?delta.freshBlocklists.length>0:delta.freshDNS;
      if(changed){rows(f,fresh&&(f!=='dns'||item.domain_details||item.client_details));renderDetails(f,delta.reset);}
    }
  }
  function activity(report){
    minutes=report?.dns_recent||[];minutesAvailable=Boolean(report);const key=JSON.stringify([minutes,minutesAvailable]);
    if(latest&&key!==dnsMinutesKey&&!latest.dns?.domain_details&&!latest.dns?.client_details)rows('dns');
    dnsMinutesKey=key;
  }
  function transport(status){
    // Keep last known rows visible, but do not label them as current on a failed connection.
    const stale=/unreachable|reconnecting|invalid|unavailable|retrying|paused while hidden/i.test(status);
    for(const f of families)panels[f].closest('.overview-flow').classList.toggle('snapshot-stale',stale);
  }
  window.threatMapOverview={isOpen,anyOpen,onOpen,onToggle,render,activity,transport};
})();
