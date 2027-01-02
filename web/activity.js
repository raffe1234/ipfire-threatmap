// SPDX-FileCopyrightText: 2026 raffe1234
// SPDX-License-Identifier: AGPL-3.0-or-later
(function () {
  'use strict';
  const fields=['received','matched','blocklists','ips','dns'];
  const coverageField=f=>f==='dns'?'dns_observed_seconds':f==='ips'||f==='blocklists'?'protection_observed_seconds':'observed_seconds';
  const units=['sec','min','hour','day'], seconds={sec:1,min:60,hour:3600,day:86400};
  function rate(count,observed,choice,previous){
    if(!observed)return null;
    const perSecond=count/observed;
    let unit=choice;
    if(choice==='auto'){
      const target=units.find(u=>perSecond*seconds[u]>=1)||'day';
      unit=units.includes(previous)?previous:target;
      if(units.indexOf(target)<units.indexOf(unit)){
        // Promote only above 1.15; demote below 0.85 to avoid flicker.
        unit=units.find(u=>perSecond*seconds[u]>=1.15)||unit;
      }else if(units.indexOf(target)>units.indexOf(unit)&&perSecond*seconds[unit]<0.85){
        unit=target;
      }
    }
    const value=perSecond*seconds[unit];
    return {unit,value,text:value>0&&value<0.01?'<0.01':value.toLocaleString(undefined,{maximumFractionDigits:2})};
  }
  if(typeof module!=='undefined'&&module.exports){module.exports={rate,coverageField};return;}
  const el=id=>document.getElementById(id),source=document.documentElement.dataset.source,prefs=window.threatMapPreferences();
  const scope=window.threatMapSourceScope();
  const preferenceSource=document.documentElement.dataset.view==='situationroom'?'room-'+source:source;
  const period=prefs.read(preferenceSource,'activityPeriod','1h'),unit=prefs.read(preferenceSource,'rateUnit','auto');
  const feel=preferenceSource.startsWith('room-')?prefs.read(preferenceSource,'feel','command-center'):null;
  const tactical=feel==='tactical',minuteDetail=feel==='threat-tree'&&period==='1h';
  const periodLabel=({'1h':'Last hour','24h':'Last 24 hours','7d':'Last 7 days'})[period];
  el('activity-coverage').textContent=periodLabel+' · Loading activity…';
  let previous={},timer,controller,generation=0,stopped=false;
  const fmt=n=>n.toLocaleString(), label=u=>({sec:'second',min:'minute',hour:'hour',day:'day'})[u];
  function clear(message){
    for(const field of fields){
      el('activity-'+field+'-rate').textContent='—';el('activity-'+field+'-total').textContent='—';el('activity-'+field+'-minute').textContent='—';
      el('activity-'+field+'-trend').replaceChildren();el('activity-'+field+'-trend').setAttribute('aria-label','Activity unavailable');
    }
    el('activity-coverage').textContent=periodLabel+' · '+message;
    window.threatMapOverview?.activity(null);
    for(const field of fields)el('activity-'+field+'-coverage').textContent=message;
  }
  function render(d){
    for(const field of fields){
      const observed=d[coverageField(field)];
      const minuteObserved=d.last_minute[coverageField(field)];
      el('activity-'+field+'-coverage').textContent=observed?`${fmt(observed/60)} / ${fmt(d.requested_seconds/60)} min observed (${(100*observed/d.requested_seconds).toLocaleString(undefined,{maximumFractionDigits:1})}%)`:'No completed observed minutes';
      const r=rate(d[field],observed,unit,previous[field]);
      if(r)previous[field]=r.unit;
      el('activity-'+field+'-rate').textContent=r?r.text+' / '+label(r.unit):'—';
      el('activity-'+field+'-total').textContent=observed?fmt(d[field]):'—';
      el('activity-'+field+'-minute').textContent=minuteObserved?fmt(d.last_minute[field]):'—';
      const chart=el('activity-'+field+'-trend');chart.replaceChildren();
      const peak=Math.max(1,...d.buckets.map(b=>b[field]));
      const descriptions=[];
      for(const b of d.buckets){
        const bucketSeconds=d.requested_seconds/d.buckets.length;
        const bucketObserved=b[coverageField(field)];
        const bar=document.createElement('span');bar.className='activity-bar'+(!bucketObserved?' missing':bucketObserved<bucketSeconds?' partial':'');
        if(bucketObserved)bar.style.height=Math.max(3,100*b[field]/peak)+'%';
        const desc=new Date(b.start).toLocaleString()+': '+(bucketObserved?fmt(b[field])+' observed in '+bucketObserved/60+' min':'no observation');
        bar.title=desc;descriptions.push(desc);chart.append(bar);
      }
      chart.setAttribute('aria-label',descriptions.join('; '));
    }
    const coverage=d.observed_seconds/d.requested_seconds*100;
    el('activity-coverage').textContent=periodLabel+' · '+(d.observed_seconds?`${fmt(d.observed_seconds/60)} of ${fmt(d.requested_seconds/60)} minutes observed (${coverage.toLocaleString(undefined,{maximumFractionDigits:1})}%).`:'No completed observed minutes yet.')+' '+(coverage<100?'Partial coverage; totals are observed counts only. ':'')+(d.persistent?'Local persistence enabled. ':'Memory only; restart clears activity. ')+(d.shared_storage?'Storage diagnostics apply to all Live firewalls. ':'')+(d.pending?'Persistence pending. ':'')+(d.write_error?'Activity storage write error. ':'')+(d.lost_minutes_since_start?`${fmt(d.lost_minutes_since_start)} completed minutes not saved since startup. `:'')+'Window ends '+new Date(d.to).toLocaleString()+'.';
    window.threatMapOverview?.activity(d);
  }
  async function refresh(){
    clearTimeout(timer);controller?.abort();const g=++generation;
    if(stopped||document.hidden)return;
    let nextDelay=15000;
    const c=controller=new AbortController(),timeout=setTimeout(()=>c.abort(),8000);
    try{
      const r=await fetch(scope.prefix+'/activity?period='+encodeURIComponent(period)+(tactical?'&watch=1':'')+(minuteDetail?'&resolution=minute':''),{cache:'no-store',signal:c.signal});
      if(!r.ok)throw Error('Activity unavailable');const d=await r.json();
      if(!scope.matches(d)||d.mode!==source||d.period!==period)throw Error('Wrong activity source or period');
      if(g===generation&&!stopped&&!document.hidden){
        render(d);
        // Keep the normal refresh cadence, but wake just after a real watch
        // boundary so its newest completed segment arrives promptly.
        if(tactical&&d.watch){
          const remaining=Date.parse(d.watch.to)+300000-Date.parse(d.watch.as_of);
          if(remaining>0)nextDelay=Math.min(nextDelay,remaining+1200);
        }
      }
    }catch{if(g===generation&&!stopped&&!document.hidden)clear('Activity temporarily unavailable; retrying.');}
    finally{clearTimeout(timeout);if(g===generation&&!stopped&&!document.hidden)timer=setTimeout(refresh,nextDelay);}
  }
  document.addEventListener('visibilitychange',()=>{if(document.hidden){generation++;clearTimeout(timer);controller?.abort();}else{clear('Refreshing activity…');refresh();}});
  window.addEventListener('pagehide',()=>{stopped=true;generation++;clearTimeout(timer);controller?.abort();});
  refresh();
})();
