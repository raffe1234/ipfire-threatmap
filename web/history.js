// SPDX-FileCopyrightText: 2026 raffe1234
// SPDX-License-Identifier: AGPL-3.0-or-later

(() => {
  'use strict';
  const el=id=>document.getElementById(id);
  let timer, controller, generation=0, stopped=false;
  const fmt=n=>Number(n).toLocaleString();
  function render(d){
    el('history-content').hidden=!d.enabled;
    if(!d.enabled){el('history-status').textContent='History disabled (session data only).';return;}
    el('history-status').textContent=(d.mode==='demo'?'DEMO · Synthetic history':'Live · Local history')+(d.write_error?' · Storage write error':'')+(d.dropped_since_start?' · '+fmt(d.dropped_since_start)+' packets not saved since startup':'')+(d.pending?' · '+fmt(d.pending)+' queued':'');
    el('history-scope').textContent=`Retention: ${d.retention_days} days; at most ${fmt(d.max_rows)} records, subject to disk limit. Only saved packets are counted; missing history is not proof of no traffic. Live counters are independent.`;
    el('history-total').textContent=fmt(d.total);el('history-stored').textContent=fmt(d.stored);el('history-bytes').textContent=(d.bytes/1048576).toFixed(2)+' MiB';
    const chart=el('history-chart');chart.replaceChildren();
    const max=Math.max(1,...d.buckets.map(b=>b.count));
    for(const b of d.buckets){const bar=document.createElement('div');bar.className='history-bar';bar.style.height=(100*b.count/max)+'%';bar.title=new Date(b.start).toLocaleString()+': '+fmt(b.count)+' saved packets';chart.append(bar);}
    chart.setAttribute('aria-label',d.buckets.map(b=>new Date(b.start).toLocaleString()+': '+fmt(b.count)).join('; '));
    el('history-range').textContent=new Date(d.from).toLocaleString()+' – '+new Date(d.to).toLocaleString()+' · Peak bucket: '+fmt(Math.max(0,...d.buckets.map(b=>b.count)))+' · Oldest stored: '+(d.oldest?new Date(d.oldest).toLocaleString():'none');
    const rows=el('history-rows');rows.replaceChildren();
    for(const e of d.recent){const tr=document.createElement('tr');for(const v of [new Date(e.time).toLocaleString(),e.source,e.location?.country_name||e.location?.country||'Unknown',e.rule,e.protocol,e.port||'—']){const td=document.createElement('td');td.textContent=v;tr.append(td);}rows.append(tr);}
  }
  async function refresh(){
    clearTimeout(timer);controller?.abort();const g=++generation;const request=controller=new AbortController();const timeout=setTimeout(()=>request.abort(),8000);
    try{const r=await fetch('/api/'+document.documentElement.dataset.source+'/history?period='+encodeURIComponent(el('history-period').value),{cache:'no-store',signal:request.signal});if(!r.ok)throw Error('history unavailable');const d=await r.json();if(d.enabled&&d.mode!==document.documentElement.dataset.source)throw Error('Wrong history source');if(g===generation&&!stopped)render(d);}
    catch{if(g===generation&&!stopped){el('history-status').textContent='History temporarily unavailable; retrying.';el('history-content').hidden=true;}}
    finally{clearTimeout(timeout);if(g===generation&&!stopped)timer=setTimeout(refresh,15000);}
  }
  // The script is loaded after the history markup.
  const prefs=window.threatMapPreferences(), source=document.documentElement.dataset.source;
  el('history-period').value=prefs.read(source,'period','24h');
  el('history-period').addEventListener('change',()=>{prefs.write(source,'period',el('history-period').value);refresh();});
  window.addEventListener('pagehide',()=>{stopped=true;generation++;clearTimeout(timer);controller?.abort();});
  // Restored pages reload in index.html to discard stale source data.
  refresh();
})();
