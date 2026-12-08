// SPDX-FileCopyrightText: 2026 raffe1234
// SPDX-License-Identifier: AGPL-3.0-or-later
(function () {
  'use strict';
  function groups(events, field) {
    const counts=new Map();
    for(const e of events){if(e[field])counts.set(e[field],(counts.get(e[field])||0)+1);}
    return [...counts].sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0])).slice(0,5);
  }
  if(typeof module!=='undefined'&&module.exports){module.exports={groups};return;}
  const el=id=>document.getElementById('dns-'+id),source=document.documentElement.dataset.source;
  const demo=source==='demo',prefix=demo?'DEMO · ':'';
  const fmt=n=>Number(n).toLocaleString();
  let previous,privacy={domain_details:false,client_details:false};
  function row(e){
    const tr=document.createElement('tr');
    for(const v of [new Date(e.time).toLocaleString(),privacy.domain_details?e.domain||'—':'Disabled',privacy.client_details?e.client||'—':'Disabled']){
      const td=document.createElement('td');td.textContent=v;tr.append(td);
    }
    return tr;
  }
  function render(d,reset){
    if(!d)return;
    if(!reset&&previous===d.total)return;
    previous=d.total;privacy=d;
    el('total').textContent=fmt(d.total);
    el('status').textContent=prefix+(d.last?'Last logged rule hit: '+new Date(d.last).toLocaleString():'No matching logs received in this session.')+(demo?'':' IPFire configuration and coverage are not inferred from logs.');
    el('privacy').textContent=prefix+(demo?'Fictional domain and client details.':!d.domain_details&&!d.client_details?'Aggregate only · Domain and client details disabled.':`Domain details: ${d.domain_details?'enabled':'disabled'} · Client details: ${d.client_details?'enabled':'disabled'}.`);
    el('details').hidden=!d.domain_details&&!d.client_details;
    el('rows').replaceChildren();el('top-domain').replaceChildren();el('top-client').replaceChildren();
    if(!el('details').hidden){
      const events=d.events.slice(0,100);
      el('scope').textContent=`Latest ${events.length} of at most 100 detailed hits retained. Rankings use the same recent buffer, not the selected activity or history period.`;
      el('rows').replaceChildren(...events.map(row));
      for(const field of ['domain','client']){
        const list=el('top-'+field);el('top-'+field+'-panel').hidden=!d[field+'_details'];
        if(!d[field+'_details'])continue;
        for(const [name,n] of groups(events,field)){const li=document.createElement('li'),label=document.createElement('span'),count=document.createElement('span');label.textContent=name;count.textContent=fmt(n);li.append(label,count);list.append(li);}
        if(!list.children.length){const li=document.createElement('li');li.textContent='No details received';list.append(li);}
      }
    }
  }
  function history(d){
    const h=d?.dns, panel=el('history-panel');
    el('history-rows').replaceChildren();
    panel.hidden=!d?.enabled||!h;
    if(panel.hidden)return;
    // The server omits disabled fields; the history response is independent of
    // SSE ordering. Display text only, and never link to the logged name.
    const rows=h.unavailable?[]:h.recent;
    for(const e of rows){const tr=document.createElement('tr');for(const v of [new Date(e.time).toLocaleString(),e.domain||'—',e.client||'—']){const td=document.createElement('td');td.textContent=v;tr.append(td);}el('history-rows').append(tr);}
    el('history-status').textContent=prefix+(h.unavailable?'DNS detail history temporarily unavailable.':'Latest 20 saved detailed hits in the selected history period; not the aggregate total.')+(h.pending?' · '+fmt(h.pending)+' pending':'')+(h.dropped_since_start?' · '+fmt(h.dropped_since_start)+' not saved since startup':'')+(h.write_error?' · Write error':'');
  }
  window.threatMapDNS={render,history};
})();
