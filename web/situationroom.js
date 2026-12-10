// SPDX-FileCopyrightText: 2026 raffe1234
// SPDX-License-Identifier: AGPL-3.0-or-later
(function () {
  'use strict';
  const fields=['received','matched','blocklists','ips','dns'];
  const totals=d=>({received:d.received,matched:d.total,blocklists:d.blocklists.total,ips:d.ips.total,dns:d.dns.total});
  // Ten fixed one-second bins. No backlog, wall-clock jumps or per-event allocations.
  function densityTracker(){
    const bins=Array.from({length:10},()=>({second:-1,count:0}));let mode='Normal';
    function update(now,count=0){
      const second=Math.floor(now/1000),bin=bins[second%10];
      if(bin.second!==second){bin.second=second;bin.count=0;}
      bin.count+=count;
      const sum=bins.reduce((n,b)=>n+(b.second>=0&&second-b.second>=0&&second-b.second<10?b.count:0),0);
      if(sum>=40)mode='High Activity';
      else if(mode==='High Activity'&&sum>=20){}else if(sum<=2)mode='Quiet';
      else if(mode==='Quiet'&&sum<5){}else mode='Normal';
      return mode;
    }
    function reset(){for(const b of bins){b.second=-1;b.count=0;}mode='Normal';}
    return {update,reset};
  }
  function coveragePercent(observed,requested){
    if(!Number.isFinite(observed)||!Number.isFinite(requested)||observed<=0||requested<=0||observed>requested)return null;
    return 100*observed/requested;
  }
  function recentRows(f,d,minutes){
    if(f==='dns'){
      // Wallboard deliberately omits domain/client strings even if enabled.
      if(!d.dns.domain_details&&!d.dns.client_details)return minutes.slice(0,3).map(b=>[b.start,`${b.dns} logged rule hits · completed UTC minute`]);
      return d.dns.events.slice(0,3).map(e=>[e.time,'Logged rule hit · details hidden']);
    }
    const events=f==='matched'?d.events:d[f].events;
    return events.slice(0,3).map(e=>{
      const country=e.location?.country_name||e.location?.country||'Unknown country';
      const direction=({inbound:'Inbound',outbound:'Outbound',internal:'Internal'})[e.direction]||'Unknown direction';
      const text=f==='matched'?`${country} · ${e.rule} · ${e.protocol}${e.port?' '+e.port:''}`:f==='ips'?`${direction} · ${e.action==='blocked'?'Blocked action':'Unknown action'} · SID ${e.sid??'—'}`:`${direction} · ${e.list} · ${country}`;
      return [e.time,text];
    });
  }
  if(typeof module!=='undefined'&&module.exports){module.exports={densityTracker,recentRows,totals,coveragePercent};return;}
  const el=id=>document.getElementById(id),source=document.documentElement.dataset.source;
  const tracker=densityTracker(),motion=window.matchMedia('(prefers-reduced-motion: reduce)');
  let latest=null,minutes=[],activityAvailable=false,stop=null,clockTimer=null,stopped=false,baseline=true,lastRanks=0,rankDirty=false;
  const lastPulse={},deltaTimers={},pendingDelta={},rendered=new Map();let previousActivity=null;
  const fmt=n=>n.toLocaleString(), clock=(d,utc=false)=>d.toLocaleTimeString(undefined,{hourCycle:'h23',...(utc?{timeZone:'UTC'}:{})});
  const write=(id,value)=>{const n=el(id);if(n.textContent!==String(value))n.textContent=value;};
  const prefs=window.threatMapPreferences(), room='room-'+source;
  if(prefs.read(room,'showLogo','false')==='true'){
    const logo=el('brand-logo'),text=el('brand-text'),brand=el('brand-name');
    logo.addEventListener('load',()=>{text.hidden=true;logo.hidden=false;brand.classList.add('with-logo');},{once:true});
    logo.src='/assets/ipfire-logo-inverted.svg';
  }
  const period=prefs.read(room,'activityPeriod','1h');
  write('sr-period','Activity: '+({'1h':'Last hour','24h':'Last 24 hours','7d':'Last 7 days'})[period]);
  function mode(now,count=0){const value=tracker.update(now,count);document.documentElement.dataset.density=value;write('sr-density',canPulse()?'Map animation: '+value+(value==='High Activity'?' · limited':'')+' · selected events':'Map animation: Off');}
  function updateAge(){
    if(!latest)return;
    const d=latest,last=source==='demo'?[d.events[0]?.time,d.ips.last,d.blocklists.last,d.dns.last].filter(Boolean).map(Date.parse).filter(Number.isFinite).sort((a,b)=>b-a)[0]:Date.parse(d.last_received);
    const label=source==='demo'?'Last synthetic match: ':'Last accepted syslog: ';
    if(!Number.isFinite(last)){write('sr-last',label+'Not observed');el('sr-last').removeAttribute('title');return;}
    const seconds=Math.floor((Date.now()-last)/1000),age=seconds<0?'Clock difference':seconds<60?seconds+'s ago':seconds<3600?Math.floor(seconds/60)+'m '+seconds%60+'s ago':seconds<86400?Math.floor(seconds/3600)+'h '+Math.floor(seconds%3600/60)+'m ago':Math.floor(seconds/86400)+'d ago';
    write('sr-last',label+age);el('sr-last').title=new Date(last).toLocaleString();
  }
  function tick(){const d=new Date(),now=performance.now();write('local-clock',clock(d));write('utc-clock',clock(d,true));mode(now);updateAge();if(!document.documentElement.classList.contains('snapshot-stale')){window.threatMapHeatTick(now);if(latest&&rankDirty)ranks(latest,false,now);for(const f of fields)flushPulse(f,now);}}
  function clearEffects(){window.threatMapClearRoomEffects();for(const f of fields){clearTimeout(deltaTimers[f]);write('delta-'+f,'');el('metric-'+f).classList.remove('counter-pulse');delete lastPulse[f];delete pendingDelta[f];el('metric-'+f).classList.remove('period-change');}tracker.reset();previousActivity=null;}
  function canPulse(){return !motion.matches&&!document.hidden&&el('map-animate').checked;}
  function flushPulse(f,now){
    const delta=pendingDelta[f]||0;if(!canPulse()){delete pendingDelta[f];return;}
    if(!delta||now-(lastPulse[f]??-Infinity)<1000)return;
    delete pendingDelta[f];
    lastPulse[f]=now;const card=el('metric-'+f);card.classList.remove('counter-pulse');void card.offsetWidth;card.classList.add('counter-pulse');write('delta-'+f,'+'+fmt(delta));
    clearTimeout(deltaTimers[f]);deltaTimers[f]=setTimeout(()=>{card.classList.remove('counter-pulse');write('delta-'+f,'');},1250);
  }
  function rows(f){
    if(!latest)return;
    const data=recentRows(f,latest,minutes),key=JSON.stringify([data,activityAvailable]);if(rendered.get(f)===key)return;rendered.set(f,key);
    const nodes=data.map(([t,label])=>{const li=document.createElement('li'),time=document.createElement('time'),span=document.createElement('span');const utc=f==='dns'&&!latest.dns.domain_details&&!latest.dns.client_details,date=new Date(t);time.dateTime=t;time.title=date.toISOString();time.textContent=clock(date,utc)+(utc?' UTC':'');span.textContent=label;span.title=label;li.append(time,span);return li;});
    if(!nodes.length){const li=document.createElement('li');li.textContent=f==='dns'&&!latest.dns.domain_details&&!latest.dns.client_details?(activityAvailable?'No completed DNS observations':'DNS activity unavailable or loading'):'No matching events this session';nodes.push(li);}
    el('flow-'+f+'-rows').replaceChildren(...nodes);
  }
  function ranks(d,reset,now){
    if(!reset&&now-lastRanks<1000)return;
    lastRanks=now;rankDirty=false;
    for(const f of ['country','port']){
      const groups=window.threatMapStats.groups(d.events,f).slice(0,5),key=JSON.stringify([d.events.length,groups]);if(rendered.get('rank-'+f)===key)continue;
      const list=el('rank-'+f),prior=new Map([...list.children].map((n,i)=>[n.dataset.key,i]));rendered.set('rank-'+f,key);
      const items=groups.map((g,i)=>{const li=document.createElement('li'),label=document.createElement('span'),count=document.createElement('b'),bar=document.createElement('i');li.dataset.key=g.key;label.textContent=g.label;label.title=g.label;count.textContent=fmt(g.count);bar.style.width=100*g.count/groups[0].count+'%';li.append(label,count,bar);if(!reset&&canPulse()&&prior.get(g.key)!==i)li.className='rank-change';return li;});
      if(!items.length){const li=document.createElement('li');li.textContent='No recent packets';items.push(li);}list.replaceChildren(...items);
      list.previousElementSibling.textContent=`Recent firewall · ${d.events.length}/100 retained${f==='port'?' · TCP/UDP':''}`;
    }
  }
  function apply(d,delta){
    const reset=delta.reset||baseline,now=performance.now(),next=totals(d),old=latest?totals(latest):next;
    if(reset){clearEffects();rendered.clear();}baseline=false;
    for(const f of fields){write('session-'+f,fmt(next[f]));if(!reset&&next[f]>old[f]){pendingDelta[f]=(pendingDelta[f]||0)+next[f]-old[f];flushPulse(f,now);}}
    mode(now,reset?0:fields.slice(1).reduce((n,f)=>n+Math.max(0,next[f]-old[f]),0));
    latest=d;
    if(reset||delta.changed||delta.ipsChanged||delta.blocklistsChanged){window.threatMapUpdate(d.events,delta.fresh,reset,d.ips.events,delta.freshIPS,d.blocklists.events,delta.freshBlocklists);}
    if(!reset&&delta.freshDNS)window.threatMapDNSHit(true);
    for(const f of fields.slice(1))rows(f);
    if(reset||delta.changed){rankDirty=true;ranks(d,reset,now);}
    write('sr-receiver',source==='demo'?(d.demo.paused?'Demo generator: Paused':'Demo generator: Running'):'UDP listener: Active · '+(d.last_received?'Logs observed':'Waiting for logs'));
    updateAge();
    write('sr-geo',source==='demo'?'GeoIP: Fictional associations':'GeoIP: '+(d.geoip.enabled?(d.geoip.verified?'Verified':'Unverified'):'Unavailable'));
    write('sr-privacy',window.threatMapOverviewHelpers.privacyLabel(d.dns,source==='demo')+' · details hidden');
    document.documentElement.classList.remove('snapshot-stale');
  }
  function status(s){write('sr-transport',s);const stale=/unreachable|reconnecting|invalid|unavailable|retrying|hidden/i.test(s);document.documentElement.classList.toggle('snapshot-stale',stale);if(stale){clearEffects();baseline=true;}}
  function renderCoverage(d){
    for(const [id,field] of [["receiver","observed_seconds"],["protection","protection_observed_seconds"],["dns","dns_observed_seconds"]]){
      const meter=el("coverage-"+id),value=coveragePercent(d?.[field],d?.requested_seconds);
      meter.hidden=value===null;meter.value=value??0;
      const ring=el("ring-"+id);
      ring.setAttribute('stroke-dasharray',`${value??0} 100`);
      ring.parentElement.classList.toggle('coverage-unavailable',value===null);
      write("coverage-"+id+"-value",value===null?"—":value.toLocaleString(undefined,{maximumFractionDigits:1})+"%");
    }
  }
  window.threatMapOverview={activity(d){
    renderCoverage(d);
    if(d&&previousActivity&&canPulse())for(const f of fields){const coverage=f==='dns'?'dns_observed_seconds':f==='ips'||f==='blocklists'?'protection_observed_seconds':'observed_seconds';if(d[coverage]&&previousActivity[coverage]&&d[f]!==previousActivity[f]){const card=el('metric-'+f);card.classList.remove('period-change');void card.offsetWidth;card.classList.add('period-change');}}
    previousActivity=d;minutes=d?.dns_recent||[];activityAvailable=Boolean(d);rows('dns');write('sr-storage','Activity storage: '+(!d?'Unavailable':d.write_error?'Write error':d.lost_minutes_since_start?'Minutes not saved':d.persistent?'Persistent':'Memory only'));}};
  function start(){if(stopped||document.hidden||stop)return;baseline=true;tick();clockTimer=setInterval(tick,1000);stop=window.threatMapLive({EventSource:window.EventSource,fetch:window.fetch.bind(window),schedule:setTimeout,cancel:clearTimeout,apply,status,sourceName:source});}
  function pause(){stop?.();stop=null;clearInterval(clockTimer);clearEffects();status('Paused while hidden');}
  document.addEventListener('visibilitychange',()=>document.hidden?pause():start());
  window.addEventListener('pagehide',()=>{stopped=true;pause();});
  window.addEventListener('pageshow',e=>{if(e.persisted)location.reload();});
  motion.addEventListener?.('change',clearEffects);
  start();
})();
