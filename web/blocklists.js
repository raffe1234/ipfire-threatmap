// SPDX-FileCopyrightText: 2026 raffe1234
// SPDX-License-Identifier: AGPL-3.0-or-later
(function () {
  'use strict';
  const fields=['list','direction','peer','country','asn'];
  function value(e,f){return f==='peer'?e.external_peer:f==='country'?e.location?.country:f==='asn'?e.location?.asn?'AS'+e.location.asn:undefined:e[f];}
  function groups(events,f){
    const counts=new Map();for(const e of events){const key=value(e,f)||'unknown';counts.set(key,(counts.get(key)||0)+1);}
    return [...counts].sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0])).slice(0,5);
  }
  function filter(events,search,dir){search=search.toLowerCase();return events.filter(e=>(!dir||e.direction===dir)&&(!search||e.list.toLowerCase().includes(search)||(e.external_peer||'').includes(search)));}
  const direction=e=>({inbound:'Inbound',outbound:'Outbound'})[e.direction]||'Unknown';
  function details(e){return [['Blocklist',e.list],['Direction',direction(e)],['Input interface',e.in||'—'],['Output interface',e.out||'—'],['Protocol',e.protocol],['Source IP',e.source],['Destination IP',e.destination],['Source port',e.source_port??'—'],['Destination port',e.destination_port??'—'],['ICMP type',e.icmp_type??'—'],['ICMP code',e.icmp_code??'—'],['WAN-facing peer',e.external_peer||'—'],['Peer country',e.location?.country_name||e.location?.country||'—'],['Peer ASN',e.location?.asn??'—'],['Peer organization',e.location?.organization||'—'],['Peer network',e.location?.network||'—'],['Action','Logged drop'],['Received',new Date(e.time).toLocaleString()]];}
  if(typeof module!=='undefined'&&module.exports){module.exports={groups,filter,details};return;}
  const el=id=>document.getElementById('blocklist-'+id),fmt=n=>Number(n).toLocaleString();
  const source=document.documentElement.dataset.source;
  const rowLimit=Number(window.threatMapPreferences().read(source,'rows','10'));
  const demoPrefix=source==='demo'?'DEMO · Simulated traffic · ':'';
  let previous=null,current=[];
  function fillGroups(prefix,values,empty){
    for(const f of fields){const list=el(prefix+f);list.replaceChildren();const entries=values(f);
      for(const [key,n] of entries){const li=document.createElement('li'),label=document.createElement('span'),count=document.createElement('span');label.textContent=key;count.textContent=fmt(n);li.append(label,count);list.append(li);}
      if(!entries.length){const li=document.createElement('li');li.textContent=empty;list.append(li);}
    }
  }
  function showDetails(e){const dl=el('detail-fields');dl.replaceChildren();for(const [name,v] of details(e)){const dt=document.createElement('dt'),dd=document.createElement('dd');dt.textContent=name;dd.textContent=String(v??'—');dl.append(dt,dd);}el('details').hidden=false;el('close-details').focus();}
  function closeDetails(){if(el('details').contains(document.activeElement))el('heading').focus();el('details').hidden=true;el('detail-fields').replaceChildren();}
  function row(e,withDetails){const tr=document.createElement('tr');for(const v of [new Date(e.time).toLocaleString(),e.list,direction(e),e.external_peer||'—',e.location?.country||'Unknown',e.protocol,e.destination_port??'—']){const td=document.createElement('td');td.textContent=v;tr.append(td);}
    if(withDetails){const td=document.createElement('td'),button=document.createElement('button');button.type='button';button.className='event-button';button.textContent='Details';button.setAttribute('aria-label','Details: '+e.list);button.addEventListener('click',()=>showDetails(e));td.append(button);tr.append(td);}return tr;}
  function renderRows(){const visible=filter(current,el('search').value,el('filter-direction').value);el('events').replaceChildren(...visible.slice(0,rowLimit).map(e=>row(e,true)));el('shown').textContent=`Showing ${Math.min(rowLimit,visible.length)} of ${visible.length} filtered drops (${current.length} retained).`;}
  el('close-details').addEventListener('click',closeDetails);el('search').addEventListener('input',renderRows);el('filter-direction').addEventListener('change',renderRows);
  function render(data,reset){if(!data)return;if(reset)closeDetails();if(!reset&&previous===data.total)return;previous=data.total;current=data.events;
    el('total').textContent=fmt(data.total);el('inbound').textContent=fmt(current.filter(e=>e.direction==='inbound').length);el('outbound').textContent=fmt(current.filter(e=>e.direction==='outbound').length);el('unknown').textContent=fmt(current.filter(e=>e.direction==='unknown').length);
    el('status').textContent=demoPrefix+(data.last?'Last received blocklist drop: '+new Date(data.last).toLocaleString():source==='demo'?'No simulated blocklist drops in this session.':'No blocklist drops received in this session. Configuration and coverage are unknown.');
    fillGroups('top-',f=>groups(current,f),'No drops received');renderRows();}
  function history(d){const panel=el('history-content'),status=el('history-status');panel.hidden=!d?.enabled||!d.blocklists||d.blocklists.unavailable;if(panel.hidden){status.textContent=!d?'Blocklist history temporarily unavailable.':!d.enabled?'Blocklist history disabled.':'Blocklist history unavailable.';return;}
    const h=d.blocklists;status.textContent=demoPrefix+`${new Date(d.from).toLocaleString()} – ${new Date(d.to).toLocaleString()} · Saved logs only; retention, rate limits, downtime and dropped writes may limit coverage.`+(h.write_error?' · Write error':'')+(h.dropped_since_start?' · '+fmt(h.dropped_since_start)+' drops not saved since startup':'')+(h.pending?' · '+fmt(h.pending)+' pending':'');
    el('history-total').textContent=fmt(h.total);const chart=el('history-chart');chart.replaceChildren();const max=Math.max(1,...h.buckets.map(b=>b.count));for(const b of h.buckets){const bar=document.createElement('div');bar.className='history-bar';bar.style.height=(100*b.count/max)+'%';bar.title=new Date(b.start).toLocaleString()+': '+fmt(b.count)+' saved drops';chart.append(bar);}chart.setAttribute('aria-label',h.buckets.map(b=>new Date(b.start).toLocaleString()+': '+fmt(b.count)).join('; '));
    el('history-rows').replaceChildren(...h.recent.map(e=>row(e,false)));}
  function statistics(d,message){const panel=el('period-groups'),status=el('period-status');panel.hidden=!d?.blocklists||d.blocklists.unavailable;if(panel.hidden){status.textContent=message||'Blocklist rankings unavailable; retry at next refresh.';return;}
    status.textContent=demoPrefix+`Analyzed ${fmt(d.blocklists.analyzed)} saved blocklist drops · ${new Date(d.from).toLocaleString()} – ${new Date(d.to).toLocaleString()}. Updated ${new Date().toLocaleString()}.`;
    fillGroups('period-',f=>(d.blocklists.groups[f]||[]).map(g=>[g.label,g.count]),'No saved drops');}
  window.threatMapBlocklists={render,history,statistics};
})();
