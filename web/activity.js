// SPDX-FileCopyrightText: 2026 raffe1234
// SPDX-License-Identifier: AGPL-3.0-or-later
(function () {
  'use strict';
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
  if(typeof module!=='undefined'&&module.exports){module.exports={rate};return;}
  const el=id=>document.getElementById(id),source=document.documentElement.dataset.source,prefs=window.threatMapPreferences();
  const period=prefs.read(source,'activityPeriod','1h'),unit=prefs.read(source,'rateUnit','auto');
  const periodLabel=({'1h':'Last hour','24h':'Last 24 hours','7d':'Last 7 days'})[period];
  el('activity-coverage').textContent=periodLabel+' · Loading activity…';
  let previous={},timer,controller,generation=0,stopped=false;
  const fmt=n=>n.toLocaleString(), label=u=>({sec:'second',min:'minute',hour:'hour',day:'day'})[u];
  function clear(message){
    for(const field of ['received','matched','dns']){
      el('activity-'+field+'-rate').textContent='—';el('activity-'+field+'-total').textContent='—';el('activity-'+field+'-minute').textContent='—';
      el('activity-'+field+'-trend').replaceChildren();el('activity-'+field+'-trend').setAttribute('aria-label','Activity unavailable');
    }
    el('activity-coverage').textContent=periodLabel+' · '+message;
    el('dns-coverage').textContent=periodLabel+' · '+message;
  }
  function render(d){
    for(const field of ['received','matched','dns']){
      const observed=field==='dns'?d.dns_observed_seconds:d.observed_seconds;
      const minuteObserved=field==='dns'?d.last_minute.dns_observed_seconds:d.last_minute.observed_seconds;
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
        const bucketObserved=field==='dns'?b.dns_observed_seconds:b.observed_seconds;
        const bar=document.createElement('span');bar.className='activity-bar'+(!bucketObserved?' missing':bucketObserved<bucketSeconds?' partial':'');
        if(bucketObserved)bar.style.height=Math.max(3,100*b[field]/peak)+'%';
        const desc=new Date(b.start).toLocaleString()+': '+(bucketObserved?fmt(b[field])+' observed in '+bucketObserved/60+' min':'no observation');
        bar.title=desc;descriptions.push(desc);chart.append(bar);
      }
      chart.setAttribute('aria-label',descriptions.join('; '));
    }
    const coverage=d.observed_seconds/d.requested_seconds*100;
    el('activity-coverage').textContent=periodLabel+' · '+(d.observed_seconds?`${fmt(d.observed_seconds/60)} of ${fmt(d.requested_seconds/60)} minutes observed (${coverage.toLocaleString(undefined,{maximumFractionDigits:1})}%).`:'No completed observed minutes yet.')+' '+(coverage<100?'Partial coverage; totals are observed counts only. ':'')+(d.persistent?'Local persistence enabled. ':'Memory only; restart clears activity. ')+(d.pending?'Persistence pending. ':'')+(d.write_error?'Activity storage write error. ':'')+(d.lost_minutes_since_start?`${fmt(d.lost_minutes_since_start)} completed minutes not saved since startup. `:'')+'Window ends '+new Date(d.to).toLocaleString()+'.';
    const dnsCoverage=d.dns_observed_seconds/d.requested_seconds*100;
    el('dns-coverage').textContent=periodLabel+' · '+(d.dns_observed_seconds?`${fmt(d.dns_observed_seconds/60)} of ${fmt(d.requested_seconds/60)} completed minutes observed (${dnsCoverage.toLocaleString(undefined,{maximumFractionDigits:1})}%).`:'No completed DNS observation minutes yet.')+' '+(d.persistent?'Local minute persistence enabled. ':'Memory only; restart clears activity. ')+(d.pending?'Persistence pending. ':'')+(d.write_error?'Activity storage write error. ':'')+(d.lost_minutes_since_start?'Some completed minutes not saved. ':'')+'Counts are received log hits only; missing and pre-011b minutes are not zero. Window ends '+new Date(d.to).toLocaleString()+'.';
  }
  async function refresh(){
    clearTimeout(timer);controller?.abort();const g=++generation;
    if(stopped||document.hidden)return;
    const c=controller=new AbortController(),timeout=setTimeout(()=>c.abort(),8000);
    try{
      const r=await fetch('/api/'+source+'/activity?period='+encodeURIComponent(period),{cache:'no-store',signal:c.signal});
      if(!r.ok)throw Error('Activity unavailable');const d=await r.json();
      if(d.mode!==source||d.period!==period)throw Error('Wrong activity source or period');
      if(g===generation&&!stopped&&!document.hidden)render(d);
    }catch{if(g===generation&&!stopped&&!document.hidden)clear('Activity temporarily unavailable; retrying.');}
    finally{clearTimeout(timeout);if(g===generation&&!stopped&&!document.hidden)timer=setTimeout(refresh,15000);}
  }
  document.addEventListener('visibilitychange',()=>{if(document.hidden){generation++;clearTimeout(timer);controller?.abort();}else{clear('Refreshing activity…');refresh();}});
  window.addEventListener('pagehide',()=>{stopped=true;generation++;clearTimeout(timer);controller?.abort();});
  refresh();
})();
