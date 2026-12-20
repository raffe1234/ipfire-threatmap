// SPDX-FileCopyrightText: 2026 raffe1234
// SPDX-License-Identifier: AGPL-3.0-or-later

(() => {
  'use strict';
  const el=id=>document.getElementById(id);
  let timer, controller, generation=0, stopped=false;
  let statsController, statsTimer, statsGeneration=0, historyEnabled=false, statsSnapshot='';
  const prefs=window.threatMapPreferences(), source=document.documentElement.dataset.source;
  const scope=window.threatMapSourceScope();
  const statsInterval=Number(prefs.read(source,'statisticsInterval','300'))*1000;
  const fields=['country','source','asn','organization','network','port','rule','protocol'];
  const fmt=n=>Number(n).toLocaleString();
  const overview=window.threatMapOverview, open=f=>overview?.isOpen(f)??true;
  const active=()=>!stopped&&!document.hidden&&(overview?.anyOpen()??true);
  const rankingsOpen=()=>['matched','ips','blocklists'].some(open);
  function render(d){
    if(open('ips'))window.threatMapIPS?.history(d);
    if(open('blocklists'))window.threatMapBlocklists?.history(d);
    if(open('dns'))window.threatMapDNS?.history(d);
    el('history-content').hidden=!d.enabled;
    if(!d.enabled){historyEnabled=false;clearStatistics('History disabled.');el('history-status').textContent='History disabled (session data only).';return;}
    el('history-status').textContent=(d.mode==='demo'?'DEMO · Synthetic history':'Live · Local history')+(d.shared_storage?' · Shared Live storage diagnostics':'')+(d.write_error?' · Storage write error':'')+(d.dropped_since_start?' · '+fmt(d.dropped_since_start)+' packets not saved since startup':'')+(d.pending?' · '+fmt(d.pending)+' queued':'');
    historyEnabled=true;
    if(!open('matched'))return;
    el('history-bytes-label').textContent=d.shared_storage?'Shared database files':'Database files';
    el('history-scope').textContent=`Retention: ${d.retention_days} days; at most ${fmt(d.max_rows)} records, subject to disk limit. Only saved packets are counted; missing history is not proof of no traffic. Session counters are independent.`+(d.shared_storage?' Storage size, retention limits, pending writes and write errors refer to shared Live storage. Older unattributed records are included only in All firewalls.':'');
    el('history-total').textContent=fmt(d.total);el('history-stored').textContent=fmt(d.stored);el('history-bytes').textContent=Number.isFinite(d.bytes)&&d.bytes>=0?(d.bytes/1048576).toFixed(2)+' MiB':'Unavailable';
    const chart=el('history-chart');chart.replaceChildren();
    const max=Math.max(1,...d.buckets.map(b=>b.count));
    for(const b of d.buckets){const bar=document.createElement('div');bar.className='history-bar';bar.style.height=(100*b.count/max)+'%';bar.title=new Date(b.start).toLocaleString()+': '+fmt(b.count)+' saved packets';chart.append(bar);}
    chart.setAttribute('aria-label',d.buckets.map(b=>new Date(b.start).toLocaleString()+': '+fmt(b.count)).join('; '));
    el('history-range').textContent=new Date(d.from).toLocaleString()+' – '+new Date(d.to).toLocaleString()+' · Peak bucket: '+fmt(Math.max(0,...d.buckets.map(b=>b.count)))+' · Oldest stored: '+(d.oldest?new Date(d.oldest).toLocaleString():'none');
    const rows=el('history-rows');rows.replaceChildren();
    for(const e of d.recent){const tr=document.createElement('tr');for(const v of [new Date(e.time).toLocaleString(),e.source,e.location?.country_name||e.location?.country||'Unknown',e.rule,e.protocol,e.port||'—']){const td=document.createElement('td');td.textContent=v;tr.append(td);}rows.append(tr);}
  }
  function cancelStatistics(){
    statsGeneration++;clearTimeout(statsTimer);statsTimer=undefined;
    statsController?.abort();statsController=undefined;
  }
  function clearStatistics(message='Waiting for history…'){
    window.threatMapIPS?.statistics(null,message);
    window.threatMapBlocklists?.statistics(null,message);
    cancelStatistics();statsSnapshot='';
    el('period-stats-content').hidden=true;el('period-stats-status').textContent=message;
  }
  function scheduleStatistics(delay){
    if(!active()||!historyEnabled||!rankingsOpen())return;
    statsTimer=setTimeout(()=>{statsTimer=undefined;calculateStatistics();},delay);
  }
  async function calculateStatistics(){
    if(!active()||!historyEnabled||!rankingsOpen()||statsController||controller)return;
    const g=++statsGeneration, period=el('history-period').value;
    const request=statsController=new AbortController();
    el('period-stats-status').textContent=statsSnapshot?statsSnapshot+' Refreshing…':'Calculating…';
    const timeout=setTimeout(()=>request.abort(),5000);
    let delay=statsInterval;
    try{
      const response=await fetch(scope.prefix+'/statistics?period='+encodeURIComponent(period),{cache:'no-store',signal:request.signal});
      if(!response.ok)throw Error('Statistics unavailable');
      const d=await response.json();
      if(g!==statsGeneration||stopped)return;
      if(!d.enabled||!scope.matches(d)||d.mode!==source||d.period!==period)throw Error('Wrong statistics source or period');
      const range=new Date(d.from).toLocaleString()+' – '+new Date(d.to).toLocaleString();
      const rankingScope=d.analyzed<d.stored_in_period
        ? 'Limited to newest '+fmt(d.analyzed)+' of '+fmt(d.stored_in_period)+' saved packets. Rankings and distinct counts do not represent the full period.'
        : 'Analyzed all '+fmt(d.analyzed)+' saved packets in this period.';
      statsSnapshot=range+' · '+rankingScope+(d.oldest_analyzed?' Oldest analyzed: '+new Date(d.oldest_analyzed).toLocaleString()+'.':'')+' Updated '+new Date().toLocaleString()+'. Retention, downtime or dropped writes may limit coverage.';
      if(open('matched')){
      el('period-stats-status').textContent=statsSnapshot;
      for(const field of ['ips','countries'])el('period-distinct-'+field).textContent=fmt(d['distinct_'+field]);
      el('period-unknown-countries').textContent=fmt(d.unknown_countries);
      for(const field of fields){
        const list=el('period-top-'+field);list.replaceChildren();
        for(const group of d.groups[field]){const li=document.createElement('li'),label=document.createElement('span'),count=document.createElement('span');label.textContent=group.label;count.textContent=fmt(group.count);li.append(label,count);list.append(li);}
        if(!d.groups[field].length){const li=document.createElement('li');li.textContent='No saved packets';list.append(li);}
      }
      el('period-stats-content').hidden=false;
      }
      if(open('ips'))window.threatMapIPS?.statistics(d);
      if(open('blocklists'))window.threatMapBlocklists?.statistics(d);
    }catch{if(g===statsGeneration&&!stopped){
      delay=Math.min(statsInterval,60000);
      window.threatMapIPS?.statistics(null,'IPS rankings temporarily unavailable; retrying.');
      window.threatMapBlocklists?.statistics(null,'Blocklist rankings temporarily unavailable; retrying.');
      el('period-stats-status').textContent=statsSnapshot?statsSnapshot+' Refresh failed; showing previous snapshot. Retrying automatically.':'Statistics temporarily unavailable; retrying automatically.';
      el('period-stats-content').hidden=!statsSnapshot;
    }}
    finally{clearTimeout(timeout);if(g===statsGeneration&&!stopped){statsController=undefined;scheduleStatistics(delay);}}
  }
  async function refresh(){
    clearTimeout(timer);
    if(!active())return;
    if(statsController){timer=setTimeout(refresh,1000);return;}
    controller?.abort();const g=++generation;const request=controller=new AbortController();const timeout=setTimeout(()=>request.abort(),8000);
    try{const r=await fetch(scope.prefix+'/history?period='+encodeURIComponent(el('history-period').value),{cache:'no-store',signal:request.signal});if(!r.ok)throw Error('history unavailable');const d=await r.json();if(!scope.matches(d)||(d.enabled&&(d.mode!==source||d.period!==el('history-period').value)))throw Error('Wrong history source');if(g===generation&&!stopped)render(d);}
    catch{if(g===generation&&!stopped){window.threatMapIPS?.history(null);window.threatMapBlocklists?.history(null);window.threatMapDNS?.history(null);el('history-status').textContent='History temporarily unavailable; retrying.';el('history-content').hidden=true;historyEnabled=false;cancelStatistics();}}
    finally{clearTimeout(timeout);if(g===generation&&active()){controller=undefined;timer=setTimeout(refresh,15000);if(historyEnabled&&statsTimer===undefined)calculateStatistics();}}
  }
  // The script is loaded after the history markup.
  el('history-period').value=prefs.read(source,'period','24h');
  el('history-period').addEventListener('change',()=>{prefs.write(source,'period',el('history-period').value);historyEnabled=false;clearStatistics();refresh();});
  function pauseReports(){generation++;clearTimeout(timer);controller?.abort();controller=undefined;cancelStatistics();}
  function resumeReports(){
    pauseReports();
    if(!active()){el('history-status').textContent=document.hidden?'History reports paused while tab is hidden.':'History reports paused · Expand details to load.';return;}
    historyEnabled=false;clearStatistics();
    el('history-content').hidden=true;
    window.threatMapIPS?.history(null);window.threatMapBlocklists?.history(null);window.threatMapDNS?.history(null);
    el('history-status').textContent='Refreshing history…';refresh();
  }
  overview?.onToggle((family,opened)=>{if(opened||!overview.anyOpen())resumeReports();});
  document.addEventListener('visibilitychange',()=>{
    if(document.hidden){pauseReports();el('history-status').textContent='History reports paused while tab is hidden.';}
    else resumeReports();
  });
  window.addEventListener('pagehide',()=>{stopped=true;pauseReports();});
  // Restored pages reload in index.html to discard stale source data.
  if(active())refresh();else el('history-status').textContent='History reports paused · Expand details to load.';
})();
