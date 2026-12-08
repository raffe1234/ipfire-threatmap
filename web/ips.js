// SPDX-FileCopyrightText: 2026 raffe1234
// SPDX-License-Identifier: AGPL-3.0-or-later
(function () {
  'use strict';
  function groups(events, field) {
    const counts=new Map();
    for(const e of events){const value=field==='peer'?e.external_peer:field==='country'?e.location?.country:e[field];const key=String(value===undefined||value===null||value===''?'unknown':value);counts.set(key,(counts.get(key)||0)+1);}
    return [...counts].sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0])).slice(0,5);
  }
  function direction(e){return ({inbound:"Inbound",outbound:"Outbound",internal:"Internal"})[e.direction]||"Unknown";}
  function details(e) {
    return [['Signature',e.signature],['Signature ID',e.sid],['Generator ID',e.gid],['Revision',e.revision],['Classification',e.category],['Priority',e.priority],['Protocol',e.protocol],['Source IP',e.source],['Destination IP',e.destination],['Source port',e.source_port??'—'],['Destination port',e.destination_port??'—'],['ICMP code',e.icmp_code??'—'],['ICMP type',e.icmp_type??'—'],['Direction',direction(e)],['External peer',e.external_peer??'—'],['Peer country',e.location?.country_name??'—'],['Peer ASN',e.location?.asn??'—'],['Peer organization',e.location?.organization??'—'],['Peer network',e.location?.network??'—'],['Action',e.action==='blocked'?'Blocked':'Unknown'],['Packet verdict','Unavailable'],['Received',new Date(e.time).toLocaleString()]];
  }
  if(typeof module!=='undefined'&&module.exports){module.exports={groups,details,direction};return;}
  const el=id=>document.getElementById(id);
  const fmt=n=>Number(n).toLocaleString();
  let previous=null, selected=null, current=[];
  const source=document.documentElement.dataset.source;
  const rowLimit=Number(window.threatMapPreferences().read(source,'rows','10'));
  function renderRows(){
    const search=el('ips-search').value.toLowerCase(), action=el('ips-filter-action').value, dir=el('ips-filter-direction').value;
    const visible=current.filter(e=>(!action||e.action===action)&&(!dir||(e.direction||'unknown')===dir)&&(!search||e.signature.toLowerCase().includes(search)||String(e.sid).includes(search)));
    const rows=el('ips-events'); rows.replaceChildren();
    for(const e of visible.slice(0,rowLimit)){
      const tr=document.createElement('tr');
      for(const value of [new Date(e.time).toLocaleTimeString(),e.signature,e.priority,direction(e),e.action==='blocked'?'Blocked':'Unknown']){
        const td=document.createElement('td');td.textContent=value;tr.append(td);
      }
      const td=document.createElement('td'),button=document.createElement('button');button.type='button';button.className='ips-details-button';button.textContent='Details';
      button.setAttribute('aria-label','Details: '+e.signature);button.addEventListener('click',()=>showDetails(e));td.append(button);tr.append(td);rows.append(tr);
    }
    el('ips-shown').textContent=`Showing ${Math.min(rowLimit,visible.length)} of ${visible.length} filtered alerts (${current.length} retained).`;
  }
  function showDetails(e){
    selected=e;const dl=el('ips-detail-fields');dl.replaceChildren();
    for(const [name,value] of details(e)){const dt=document.createElement('dt'),dd=document.createElement('dd');dt.textContent=name;dd.textContent=String(value??'—');dl.append(dt,dd);}
    el('ips-details').hidden=false;el('ips-close-details').focus();
  }
  function closeDetails(){if(selected&&el('ips-details').contains(document.activeElement))el('ips-heading').focus();selected=null;el('ips-details').hidden=true;el('ips-detail-fields').replaceChildren();}
  el('ips-close-details').addEventListener('click',closeDetails);
  el('ips-search').addEventListener('input',renderRows);el('ips-filter-action').addEventListener('change',renderRows);el('ips-filter-direction').addEventListener('change',renderRows);
  function render(data, reset){
    if(!data)return;
    if(reset)closeDetails();
    if(!reset&&previous===data.total)return;
    previous=data.total;current=data.events;
    el('ips-total').textContent=fmt(data.total);el('ips-blocked').textContent=fmt(data.blocked);el('ips-unknown').textContent=fmt(data.total-data.blocked);
    el('ips-status').textContent=data.last?'Last received alert: '+new Date(data.last).toLocaleString():'No IPS alerts received in this session. Configuration and coverage are unknown.';
    for(const field of ['signature','category','priority','direction','peer','country']){
      const list=el('ips-top-'+field);list.replaceChildren();
      for(const [key,n] of groups(current,field)){const li=document.createElement('li'),label=document.createElement('span'),count=document.createElement('span');label.textContent=key;count.textContent=fmt(n);li.append(label,count);list.append(li);}
      if(!current.length){const li=document.createElement('li');li.textContent='No alerts received';list.append(li);}
    }
    renderRows();
  }
  function history(d){
    const panel=el('ips-history-content'),status=el('ips-history-status');
    panel.hidden=!d?.enabled||!d.ips||d.ips.unavailable;
    if(panel.hidden){status.textContent=!d?'IPS history temporarily unavailable.':!d.enabled?'IPS history disabled.':'IPS history unavailable.';return;}
    const h=d.ips;
    status.textContent=`${new Date(d.from).toLocaleString()} – ${new Date(d.to).toLocaleString()} · Saved alerts only; retention, downtime and dropped writes may limit coverage.`+(h.write_error?' · Write error':'')+(h.dropped_since_start?' · '+fmt(h.dropped_since_start)+' alerts not saved since startup':'')+(h.pending?' · '+fmt(h.pending)+' pending':'');
    el('ips-history-total').textContent=fmt(h.total);el('ips-history-blocked').textContent=fmt(h.blocked);el('ips-history-unknown').textContent=fmt(h.total-h.blocked);
    const chart=el('ips-history-chart');chart.replaceChildren();const max=Math.max(1,...h.buckets.map(b=>b.count));
    for(const b of h.buckets){const bar=document.createElement('div');bar.className='history-bar';bar.style.height=(100*b.count/max)+'%';bar.title=new Date(b.start).toLocaleString()+': '+fmt(b.count)+' saved alerts';chart.append(bar);}
    chart.setAttribute('aria-label',h.buckets.map(b=>new Date(b.start).toLocaleString()+': '+fmt(b.count)).join('; '));
    const rows=el('ips-history-rows');rows.replaceChildren();
    for(const e of h.recent){const tr=document.createElement('tr');for(const v of [new Date(e.time).toLocaleString(),e.signature,e.priority,direction(e),e.action==='blocked'?'Blocked':'Unknown']){const td=document.createElement('td');td.textContent=v;tr.append(td);}rows.append(tr);}
  }
  function statistics(d,message){
    const panel=el('ips-period-groups'),status=el('ips-period-status');
    panel.hidden=!d?.ips||d.ips.unavailable;
    if(panel.hidden){status.textContent=message||'IPS rankings unavailable; retry at next refresh.';return;}
    status.textContent=`Analyzed ${fmt(d.ips.analyzed)} saved IPS alerts · ${new Date(d.from).toLocaleString()} – ${new Date(d.to).toLocaleString()}. Updated ${new Date().toLocaleString()}.`;
    for(const field of ['signature','sid','category','priority','action','direction','peer','country']){
      const list=el('ips-period-'+field);list.replaceChildren();
      for(const g of (d.ips.groups[field]||[])){const li=document.createElement('li'),label=document.createElement('span'),count=document.createElement('span');label.textContent=g.label;count.textContent=fmt(g.count);li.append(label,count);list.append(li);}
      if(!(d.ips.groups[field]||[]).length){const li=document.createElement('li');li.textContent='No saved alerts';list.append(li);}
    }
  }
  window.threatMapIPS={render,history,statistics};
})();
