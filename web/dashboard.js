// SPDX-FileCopyrightText: 2026 raffe1234
// SPDX-License-Identifier: AGPL-3.0-or-later
const el=id=>document.getElementById(id);
const dataSource=document.documentElement.dataset.source;
const preferences=window.threatMapPreferences();
let latestEvents=[];
const rowLimit=Number(preferences.read(dataSource,'rows','10'));
const stats=window.threatMapStats;
const filters=Object.fromEntries(stats.filterFields.map(field=>[field,'']));
function showDetails(event){
  const fields=stats.details(event).flatMap(([name,value])=>{const dt=document.createElement('dt'),dd=document.createElement('dd');dt.textContent=name;dd.textContent=value;return [dt,dd]});
  el('detail-fields').replaceChildren(...fields);el('packet-details').hidden=false;el('close-details').focus();
}
function closeDetails(){if(el('packet-details').contains(document.activeElement))el('recent-events-heading').focus();el('packet-details').hidden=true;el('detail-fields').replaceChildren();}
el('close-details').addEventListener('click',closeDetails);
function renderStatistics(){
  const summary=stats.summarize(latestEvents);
  el('stats-size').textContent=summary.size;
  el('distinct-ips').textContent=summary.distinctIPs;
  el('distinct-countries').textContent=summary.distinctCountries;
  el('unknown-countries').textContent=summary.unknownCountries;
  for(const field of ['country','source','asn','network','port','rule']){
    const items=summary.groups[field].slice(0,5).map(group=>{const li=document.createElement('li'),label=document.createElement('span'),count=document.createElement('span');label.textContent=group.label;count.textContent=group.count;li.append(label,count);return li});
    if(!items.length){const li=document.createElement('li');li.textContent='No packets yet';items.push(li);}
    el('top-'+field).replaceChildren(...items);
  }
  for(const field of stats.filterFields){
    const select=el('filter-'+field),selected=filters[field];
    const options=stats.filterOptions(summary.groups[field],selected,select.selectedOptions[0]?.textContent);
    const previous=[...select.options].map(o=>[o.value,o.textContent]);
    // Avoid replacing an open select for unchanged options.
    if(JSON.stringify(previous)!==JSON.stringify(options))select.replaceChildren(...options.map(([key,label])=>new Option(label,key)));
    select.value=selected;
  }
}
function renderEvents(){
  const matching=stats.filterEvents(latestEvents,filters),visible=matching.slice(0,rowLimit);
  const rows=visible.map(e=>{const tr=document.createElement('tr');for(const [i,v] of [new Date(e.time).toLocaleString(undefined,{hourCycle:'h23'}),e.source,stats.countryLabel(e),e.location?.asn?('AS'+e.location.asn+(e.location.organization?' · '+e.location.organization:'')):'—',e.rule,e.protocol,e.port||'—'].entries()){const td=document.createElement('td');td.textContent=v;if(i===4&&Object.prototype.hasOwnProperty.call(stats.ruleClasses,e.rule))td.className=stats.ruleClasses[e.rule];tr.append(td)}const td=document.createElement('td'),button=document.createElement('button');button.type='button';button.className='event-button';button.textContent='View';button.setAttribute('aria-label','View packet from '+e.source);button.addEventListener('click',()=>showDetails(e));td.append(button);tr.append(td);return tr});
  if(!rows.length){const tr=document.createElement('tr'),td=document.createElement('td');td.colSpan=8;td.className='empty-row';td.textContent=latestEvents.length?'No packets match the filters.':'Waiting for matching packets.';tr.append(td);rows.push(tr);}
  el('events').replaceChildren(...rows);
  el('shown').textContent=visible.length;
  el('available').textContent=matching.length;
  el('retained').textContent=latestEvents.length;
}
for(const field of stats.filterFields)el('filter-'+field).addEventListener('change',()=>{filters[field]=el('filter-'+field).value;renderStatistics();renderEvents();});
el('clear-filters').addEventListener('click',()=>{for(const field of stats.filterFields)filters[field]='';renderStatistics();renderEvents();});
window.threatMapOverview.onOpen('matched',()=>{renderStatistics();renderEvents();});
let demoState=null, demoPending=false, demoController=null;
let demoAdmin=document.documentElement.dataset.admin==='true';
el('demo-access').hidden=demoAdmin;
function renderDemo(state){
  demoState=state||null;
  el('demo-panel').hidden=!demoState;
  el('demo-map-mark').hidden=!demoState;
  el('received-label').textContent=demoState?'Simulated messages':'Received syslog messages';
  el('total-label').textContent=demoState?'Simulated inbound drops':'Matched inbound drops';
  el('geoip-attribution').textContent=demoState?'Demo locations are fictional; no IPFire Location database is used.':'Geolocation data: IPFire Project · CC BY-SA 4.0 · location.ipfire.org. Approximate network location, not the physical location of an attacker.';
  if(!demoState)return;
  el('demo-controls').disabled=demoPending||!demoAdmin;
  el('demo-pause').textContent=demoState.paused?'Resume demo':'Pause demo';
  if(!demoPending){el('demo-speed').value=demoState.speed;el('demo-country').value=demoState.country;}
}
async function demoCommand(action,value=''){
  if(!demoState||demoPending||!demoAdmin)return;
  demoPending=true;el('demo-controls').disabled=true;el('demo-message').textContent='';
  const controller=demoController=new AbortController(),timeout=setTimeout(()=>controller.abort(),5000);
  try{
    const response=await fetch('/api/demo/control',{method:'POST',headers:{'Content-Type':'application/json','X-ThreatMap-Demo':'1'},body:JSON.stringify({action,value}),signal:controller.signal});
    if(response.status===401){demoAdmin=false;el('demo-access').hidden=false;el('demo-message').textContent='Admin session expired. Sign in again.';return;}
    if(!response.ok)throw Error('HTTP '+response.status);
  }catch{el('demo-message').textContent='Demo control request failed. Check the connection and try again.';}
  finally{clearTimeout(timeout);demoController=null;demoPending=false;renderDemo(demoState);}
}
el('demo-pause').addEventListener('click',()=>demoCommand(demoState?.paused?'resume':'pause'));
el('demo-reset').addEventListener('click',()=>demoCommand('reset'));
el('demo-speed').addEventListener('change',()=>demoCommand('speed',el('demo-speed').value));
el('demo-country').addEventListener('change',()=>demoCommand('country',el('demo-country').value));
function applySnapshot(data,{reset,changed,fresh,ipsChanged,freshIPS,blocklistsChanged,freshBlocklists,freshDNS}){
  renderDemo(data.demo);
  window.threatMapOverview.render(data,{reset,changed,fresh,ipsChanged,freshIPS,blocklistsChanged,freshBlocklists,freshDNS});
  el('receiver-status').textContent=data.demo?'Synthetic source · No UDP or GeoIP access':'Last receiver report: UDP listener active · Last accepted syslog: '+(data.last_received?new Date(data.last_received).toLocaleString():'none since startup')+' · Not a firewall connectivity check';
  el('geoip').textContent=data.demo?'Demo location metadata · Simulated, not verified':data.geoip?.enabled?'IPFire Location · Signature verified · '+data.geoip.created:'GeoIP disabled';const u=data.geoip?.updates;el('geoip-updates').textContent=u?('Automatic updates · '+(u.updating?'Checking…':(u.update_result||'Waiting for first check'))+(u.last_check?' · Last check: '+new Date(u.last_check).toLocaleString():'')+(u.next_check?' · Next check: '+new Date(u.next_check).toLocaleString():'')+(u.last_update?' · Last installed: '+new Date(u.last_update).toLocaleString():'')):'';el('received').textContent=data.received;el('total').textContent=data.total;
  if(changed){
    if(reset)closeDetails();
    latestEvents=data.events;if(window.threatMapOverview.isOpen('matched')){renderStatistics();renderEvents();}
  }
  if((changed||ipsChanged||blocklistsChanged)&&window.threatMapUpdate)window.threatMapUpdate(data.events,fresh,reset,data.ips?.events??[],freshIPS,data.blocklists?.events??[],freshBlocklists);
  window.threatMapDNSHit?.(freshDNS);
}
let stopLive;
function connect(){stopLive=window.threatMapLive({EventSource:window.EventSource,fetch:window.fetch.bind(window),schedule:setTimeout,cancel:clearTimeout,sourceName:dataSource,apply:applySnapshot,status:text=>{el('status').textContent='Browser transport: '+text;window.threatMapOverview.transport(text);}});}
if(!document.hidden)connect();
// Suspend this page's transport, not server ingestion. On return the first
// current snapshot is a baseline, never a replay of hidden-tab events.
document.addEventListener('visibilitychange',()=>{
  if(document.hidden){stopLive?.();stopLive=undefined;el('status').textContent='Browser transport: Paused while hidden';window.threatMapOverview.transport('Paused while hidden');}
  else if(!stopLive)connect();
});
window.addEventListener('pagehide',()=>{stopLive?.();demoController?.abort();});
window.addEventListener('pageshow',event=>{if(event.persisted)location.reload();});
