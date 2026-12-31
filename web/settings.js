// SPDX-FileCopyrightText: 2026 raffe1234
// SPDX-License-Identifier: AGPL-3.0-or-later
(function () {
  'use strict';
  const el=id=>document.getElementById(id), prefs=window.threatMapPreferences();
  const motion=window.matchMedia('(prefers-reduced-motion: reduce)');
  const countries=threatMapWorld.filter(c=>c[0]).map(c=>[c[0],c[1]]).sort((a,b)=>a[1].localeCompare(b[1]));
  const fields=[['animate','Map animations',[['true','On'],['false','Off']],()=>String(!motion.matches)],['rows','Recent event rows',['1','3','5','10','25','50','100'].map(v=>[v,v]),()=> '10'],['period','Default history period',[['1h','Last hour'],['24h','Last 24 hours'],['7d','Last 7 days'],['30d','Last 30 days']],()=> '24h'],['activityPeriod','Activity period',[['1h','Last hour'],['24h','Last 24 hours'],['7d','Last 7 days']],()=> '1h'],['rateUnit','Activity rate display',[['auto','Automatic'],['sec','Per second'],['min','Per minute'],['hour','Per hour'],['day','Per day']],()=> 'auto'],['thermalDuration','Thermal memory duration',[['0','Off'],['60','1 minute'],['300','5 minutes (default)'],['900','15 minutes'],['1800','30 minutes'],['3600','1 hour']],()=> '300'],['markerDuration','Origin marker fade duration',[['15','15 seconds (default)'],['30','30 seconds'],['60','1 minute'],['300','5 minutes'],['900','15 minutes'],['1800','30 minutes'],['3600','1 hour']],()=> '15'],['briefingInterval','Intelligence briefing interval',[['0','Off'],['10','10 seconds (default)'],['20','20 seconds'],['30','30 seconds'],['60','1 minute']],()=> '10'],['dayNight','Day & Night Earth',[['off','Off'],['line','Terminator only'],['shade','Subtle shading (default)']],()=> 'shade'],['feel','Feel',prefs.feelChoices,()=> 'command-center'],['statisticsInterval','Period statistics refresh',[['15','15 seconds'],['30','30 seconds'],['60','1 minute'],['300','5 minutes (default)'],['900','15 minutes'],['2700','45 minutes'],['7200','2 hours'],['21600','6 hours'],['43200','12 hours'],['86400','24 hours']],()=> '300']];
  const skinFields=[['skin','Skin',prefs.skinChoices,()=> 'none'],['skinStyle','Skin style',prefs.skinStyles,()=> 'subtle'],['skinIntensity','Skin intensity',prefs.skinIntensities.map(v=>[v,v+'%'+(v==='60'?' (default)':'')]),()=> '60'],['skinMotion','Skin motion',[['still','Static'],['slow','Slow drift']],()=>motion.matches?'still':'slow'],['skinSnow','Snowfall',[['true','On (default)'],['false','Off']],()=> 'true']];
  function message(ok){el('preference-message').textContent=ok?'Browser preferences saved. Reload other open views to apply changes.':'Could not save all preferences. Browser storage may be blocked or full.';}
  function theme(){el('theme').value=prefs.read('general','theme','original');document.documentElement.dataset.theme=el('theme').value;}
  theme();el('theme').addEventListener('change',()=>{message(prefs.write('general','theme',el('theme').value));theme();});
  const destinationSelect=el('destination-country');
  for(const [code,name] of countries){const option=document.createElement('option');option.value=code;option.textContent=name;destinationSelect.append(option);}
  function loadDestination(){destinationSelect.value=prefs.read('general','destination','LU');}
  loadDestination();
  destinationSelect.addEventListener('change',()=>{message(prefs.write('general','destination',destinationSelect.value));loadDestination();});
  window.addEventListener('storage',e=>{if(e.key==='ipfire-threatmap.v1.destination'||e.key===null)loadDestination();});
  const label=el('wallboard-label'), sourcePicker=el('display-source');
  let selectedSource=sourcePicker.value;
  function loadLabel(){label.value=prefs.read('general','wallboardLabel','IPFire');}
  loadLabel();
  label.addEventListener('change',()=>{
    const value=label.value.trim()||'IPFire';
    if(!prefs.validWallboardLabel(value)){
      el('preference-message').textContent='Use 1–10 characters, starting with a letter or number (letters, numbers, spaces, dots, hyphens and underscores).';
      loadLabel();return;
    }
    message(prefs.write('general','wallboardLabel',value));loadLabel();
  });
  const protectionControls=[['pixel-shift','pixelShift','0'],['idle-dimming','idleDimming','0'],['dimming-strength','dimmingStrength','30']].map(([id,field,fallback])=>{
    const select=el(id),load=()=>{select.value=prefs.read('general',field,fallback);};
    load();select.addEventListener('change',()=>{message(prefs.write('general',field,select.value));load();});
    return load;
  });
  el('reset-general').addEventListener('click',()=>{const ok=prefs.reset('general');chooseSource(sourcePicker.options[0]?.value||selectedSource,ok);theme();loadLabel();loadDestination();protectionControls.forEach(load=>load());});
  const rotationEditors=new Map();
  for(const source of ['live','demo','room-live','room-demo']){
    const controls=[],skinControls=new Map(),roomControls=new Map();
    let rotationEditor;
    const room=source.startsWith('room-'), group=el(source+'-preferences');
    // Group actual controls, not just headings inserted into a flat list.
    const definitions=room?[
      ['Appearance',['feel',...skinFields.map(([field])=>field)]],
      ['Map & animation',['animate','thermalDuration','markerDuration','dayNight']],
      ['Statistics & information',['activityPeriod','rateUnit','briefingInterval']]
    ]:[['',['animate','rows','period','activityPeriod','rateUnit','statisticsInterval']]];
    const allFields=new Map([...fields,...skinFields].map(field=>[field[0],field]));
    const applicable=[],groups=new Map();
    for(const [title,keys] of definitions){
      let section=group;
      if(title){
        section=document.createElement('fieldset');const heading=document.createElement('legend');
        section.className='preference-group';heading.textContent=title;section.append(heading);group.append(section);
      }
      for(const key of keys){groups.set(key,section);applicable.push(allFields.get(key));}
    }
    const syncSkin=()=>{
      if(!room)return;
      const profileMode=prefs.readRotation(source).mode==='profiles';
      for(const [field,control] of roomControls)if(field!=='feel')control.disabled=profileMode;
      const skin=prefs.read(source,'skin','none'),enabled=skin!=='none'&&!profileMode;
      const snowy=prefs.skinHasSnow(skin),snowOn=prefs.read(source,'skinSnow','true')==='true';
      skinControls.get('skinIntensity').select.disabled=!enabled;
      skinControls.get('skinStyle').select.disabled=!enabled;
      skinControls.get('skinMotion').select.disabled=!enabled||(snowy&&!snowOn);
      const snow=skinControls.get('skinSnow');snow.wrapper.hidden=!snowy;snow.select.disabled=!snowy||profileMode;
    };
    for(const [field,label,options,fallback] of applicable){
      const wrapper=document.createElement('label'), select=document.createElement('select');wrapper.className='field';wrapper.append(document.createTextNode(label));
      const choices=room&&field==='feel'?[...options,['rotation-feel','Display Feel rotation'],['rotation-profiles','Display Profiles rotation']]:options;
      for(const [value,name] of choices){const option=document.createElement('option');option.value=value;option.textContent=name;select.append(option);}
      wrapper.append(select);
      groups.get(field).append(wrapper);
      if(['skinStyle','skinIntensity','skinMotion','skinSnow'].includes(field))skinControls.set(field,{select,wrapper});
      if(room)roomControls.set(field,select);
      const load=()=>{
        const mode=room&&field==='feel'?prefs.readRotation(source).mode:'off';
        select.value=mode!=='off'?'rotation-'+mode:prefs.read(source,field,fallback());
      };load();controls.push(load);
      if(room&&field==='feel'){
        const panel=document.createElement('div');panel.className='rotation-editor';groups.get(field).append(panel);
        rotationEditor=window.threatMapRotationEditor({doc:document,prefs,scope:source,panel,onSave:ok=>{message(ok);load();syncSkin();},fetchProfiles:options=>fetch('/api/display-profiles',options)});
        rotationEditors.set(source,rotationEditor);
      }
      select.addEventListener('change',()=>{
        if(room&&field==='feel'){
          if(select.value.startsWith('rotation-'))rotationEditor.mode(select.value.slice(9));
          else {
            const ok=prefs.write(source,field,select.value);
            rotationEditor.mode('off');if(!ok)message(false);
          }
        }else message(prefs.write(source,field,select.value));
        load();syncSkin();
      });
    }
    syncSkin();
    el('reset-'+source).addEventListener('click',()=>{message(prefs.reset(source));controls.forEach(load=>load());rotationEditor?.sync();syncSkin();});
  }
  function list(id,rows){const dl=el(id);dl.replaceChildren();for(const [label,value] of rows){const dt=document.createElement('dt'),dd=document.createElement('dd');dt.textContent=label;dd.textContent=value;dl.append(dt,dd);}}
  const date=v=>v?new Date(v).toLocaleString():'Not reported';
  const yes=v=>v?'Yes':'No';
  const storage=h=>!h?.enabled?[['History',h?'Disabled':'Source unavailable']]:[['History','Enabled'],['Retention',h.retention_days+' days'],['Maximum rows',h.max_rows],['Approximate size',typeof h.bytes==='number'?(h.bytes/1048576).toFixed(2)+' MiB':'Unavailable'],['Pending writes',h.pending],['Dropped since startup',h.dropped_since_start],['Write error',yes(h.write_error)]];
  function render(d){
    const l=d.live.status,m=d.demo.status,g=d.live.geoip,u=g?.updates,r=d.live.receiver;
    list('build-status',[['Version',d.version],['Development patch',d.patch],['Source revision',d.source_revision],['Source archive SHA-256',d.source_sha256],['Platform',d.platform],['HTTP listener port',d.http_port],['Configuration','Environment-based · read-only']]);
    const firewalls=l.firewalls||[];
    const receiverRows=[['Source','Enabled'],['UDP listener',l.udp_listening?'Active':'Inactive'],['Container UDP port',r?.port??'Not reported'],['Sender policy',r?.accept_any_sender?'Any reachable sender · trusted LAN only':'Configured transport senders only'],['Configured transport senders',r?.configured_senders??firewalls.length],['Last accepted syslog',date(l.last_received)]];
    for(const f of firewalls){
      const prefix='#'+f.id+' · '+f.name+' · ';
      receiverRows.push([prefix+'Received / matched',f.received+' / '+f.matched],[prefix+'Last accepted syslog',date(f.last_received)]);
    }
    list('live-status',l.enabled?receiverRows:[['Source','Disabled']]);
    const rx=d.live.receiver_diagnostics;
    list('receiver-diagnostics',rx?[
      ['UDP datagrams processed',rx.datagrams],
      ['Accepted syslog messages',rx.accepted],
      ['Suricata-tagged messages',rx.suricata_messages??0],
      ['Parsed IPS alerts',rx.ips_parsed??0],
      ['Accepted · no recognized event',rx.unmatched??0],
      ['Other / unrecognized Suricata messages',rx.suricata_unrecognized??0],
      ...(rx.wan_mismatches||[]).map(m=>['#'+m.firewall_id+' · Possible WAN interface mismatch',m.observed+' (configured '+m.configured+'; '+m.count+' observations)']),
      ['Accepted · unconfigured sender',rx.accepted_unconfigured??0],
      ['Accepted · combined only',rx.unattributed??0],
      ['Last accepted unconfigured IP',rx.last_unconfigured_sender||'Not observed'],
      ['Last accepted unconfigured sender',date(rx.last_unconfigured_at)],
      ['Rejected · unknown sender',rx.rejected_unknown_sender],
      ['Rejected · oversized datagram',rx.rejected_oversized],
      ['Maximum datagram size',rx.max_datagram_bytes+' bytes'],
      ['Last UDP datagram',date(rx.last_datagram)],
      ['Last accepted syslog',date(rx.last_accepted)],
      ['Last unknown sender IP',rx.last_unknown_sender||'Not observed'],
      ['Last unknown sender rejection',date(rx.last_unknown_at)],
      ['Last oversized rejection',date(rx.last_oversized_at)]
    ]:[['Receiver',l.enabled?'Diagnostics unavailable':'Live disabled']]);
    el('receiver-diagnostics-hint').textContent=!rx?'':!rx.datagrams?'No UDP datagrams have reached the application since startup. Check remote logging, host firewall and UDP port forwarding.':!rx.accepted?'UDP datagrams reach ThreatMap, but none have passed the transport checks. Review the rejection counters.':rx.rejected_unknown_sender?'Syslog is being accepted, but some datagrams were rejected from unconfigured sender addresses.':rx.rejected_oversized?'Syslog is being accepted, but some datagrams exceeded the size limit.':rx.unattributed?'Unconfigured senders are accepted in All firewalls without a site assignment.':rx.accepted_unconfigured?'Unconfigured senders are accepted; the single-firewall assignment is an assumption, not verified identity.':'Syslog is being accepted. Check per-firewall matched counts for inbound firewall drops.';
    const protectedRows=[];
    const appendProtected=(prefix,p,wan)=>{
      const c=p?.candidate;
      protectedRows.push([prefix+'WAN interface',wan||'Not reported'],[prefix+'Configured WAN addresses',p.wan_addresses.join(', ')||'Not configured'],[prefix+'Protected networks',p.networks.join(', ')||'Not configured'],[prefix+'Observed WAN destination (hint)',c?.address||'Not observed'],[prefix+'Consecutive matching observations',c?.consecutive??'—'],[prefix+'Last observed',date(c?.last)]);
    };
    for(const f of d.live.firewalls||[])appendProtected('#'+f.id+' · '+f.name+' · ',f.protected_networks,f.wan_interface);
    if(!protectedRows.length&&d.live.protected_networks)appendProtected('',d.live.protected_networks,r?.wan_interface);
    if(protectedRows.length)protectedRows.push(['External IP lookup','Disabled · no external service']);
    list('protected-status',protectedRows.length?protectedRows:[['Source','Unavailable']]);
    const relay=d.live.relay;
    const relayRows=[['Forwarding',!relay?'Live source unavailable':relay.enabled?'Enabled · UDP · configured senders only':'Disabled']];
    for(const [i,t] of (relay?.targets||[]).entries()){
      const prefix='Target '+(i+1)+' · ';
      relayRows.push([prefix+'Destination',t.destination],[prefix+'Status',t.send_error?'Send error':t.last_success?'Local send succeeded':'Waiting for traffic'],[prefix+'Enqueued / sent',t.enqueued+' / '+t.sent],[prefix+'Send errors',t.send_errors],[prefix+'Queue / rate drops',t.queue_drops+' / '+t.rate_drops],[prefix+'Queued',t.pending],[prefix+'Last attempt',date(t.last_attempt)],[prefix+'Last local send',date(t.last_success)],[prefix+'Last error',t.last_error||'None reported']);
    }
    list('relay-status',relayRows);
    list('demo-status',[['Source',m.enabled?(m.paused?'Paused':'Running'):'Disabled'],['UDP / GeoIP','Not used']]);
    list('geo-status',g?[['Database',g.enabled?'Available':'Unavailable / disabled'],['Signature verified',yes(g.verified)],['Database created',date(g.created)],['Automatic updates',yes(u?.auto_update)],['Update interval',r?.geoip_update_interval||'Not enabled'],['Update result',u?.updating?'Checking…':u?.update_result||'Not reported'],['Last check',date(u?.last_check)],['Next check',date(u?.next_check)],['Last installed',date(u?.last_update)]]:[['GeoIP','Live source disabled']]);
    const activity=a=>a?[['Activity retention ceiling',a.retained_minutes+' minutes'],['Activity persistence',a.persistent?'Enabled':'Memory only'],['Activity pending minutes',a.pending],['Activity minutes not saved',a.lost_minutes_since_start],['Activity write error',yes(a.write_error)]]:[];
    const security=(a,label,plural)=>a?[[plural+' this session',a.total],['Last '+label,date(a.last)],[label+' history pending',a.history_pending],[label+' history dropped',a.history_dropped],[label+' history write error',yes(a.history_error)]]:[];
    const dns=(a,demo=false)=>a?[['DNS privacy',demo?'Fictional details':a.domain_details?(a.client_details?'Domain & client details':'Domain details'):a.client_details?'Client details':'Aggregate only'],['DNS rule hits this session',a.total],['Last DNS rule hit',date(a.last)],['DNS domain details',yes(a.domain_details)],['DNS client details',yes(a.client_details)],['DNS detail history pending',a.history_pending],['DNS details not saved',a.history_dropped],['DNS detail history write error',yes(a.history_error)]]:[];
    list('live-storage',[...storage(d.live.history),...activity(d.live.activity),...security(d.live.ips,'IPS alert','IPS alerts'),...security(d.live.blocklists,'Blocklist drop','Blocklist drops'),...dns(d.live.dns)]);list('demo-storage',[...storage(d.demo.history),...activity(d.demo.activity),...security(d.demo.ips,'IPS alert','IPS alerts'),...security(d.demo.blocklists,'Blocklist drop','Blocklist drops'),...dns(d.demo.dns,true)]);
  }
  let controller=null,stopped=false;
  const links=Array.from(document.querySelectorAll('.sections a'));
  const picker=el('section-picker');
  for(const link of links){
    const option=document.createElement('option');
    option.value=link.hash;
    option.textContent=link.textContent;
    picker.append(option);
  }
  picker.addEventListener('change',()=>{location.hash=picker.value;});
  const panel=el('shared-generator');
  const login=()=>location.replace('/admin/login?next=settings'+location.hash);
  const generator=window.threatMapDemoControls({admin:true,expired:login,refresh});

  function updateGenerator(state,description){
    el('generator-body').hidden=!state;
    el('generator-status').textContent=description;
    generator.render(state);
  }

  async function refresh(){
    if(stopped)return;
    controller?.abort();
    const c=controller=new AbortController();
    const timeout=setTimeout(()=>c.abort(),8000);
    el('refresh-status').disabled=true;
    el('status-message').textContent='Loading…';
    try{
      const response=await fetch('/api/settings',{cache:'no-store',signal:c.signal});
      if(stopped||controller!==c)return;
      if(response.status===401){login();return;}
      if(!response.ok)throw Error('Status unavailable');
      const d=await response.json();
      if(stopped||controller!==c)return;
      render(d);
      const state=d.demo.generator;
      updateGenerator(state,state?(state.paused?'Paused':'Running'):'Demo is disabled on this server.');
      el('status-message').textContent='Snapshot received '+new Date().toLocaleString();
    }catch{
      if(stopped||controller!==c)return;
      for(const id of ['build-status','live-status','receiver-diagnostics','protected-status','relay-status','demo-status','geo-status','live-storage','demo-storage'])list(id,[['Status','Unavailable']]);
      el('receiver-diagnostics-hint').textContent='';
      updateGenerator(null,'Demo controls unavailable.');
      el('status-message').textContent='Status unavailable. Use Refresh status to retry.';
    }finally{
      clearTimeout(timeout);
      if(controller===c){controller=null;el('refresh-status').disabled=false;}
    }
  }

  function sourcePanels(){
    const demo=selectedSource==='demo';
    for(const source of ['live','demo','room-live','room-demo']){
      el(source+'-options').hidden=source.endsWith('demo')!==demo;
    }
    const description=demo?'Demo display preferences.':'Live display preferences are shared by all firewalls.';
    el('dashboard-preference-scope').textContent=description;
    el('room-preference-scope').textContent=description;
    for(const [scope,editor] of rotationEditors)editor.activate(currentPage()==='situation-room'&&scope===(demo?'room-demo':'room-live'));
    panel.hidden=!(currentPage()==='general'&&demo);
    el('snapshot').hidden=!(currentPage()==='storage'||currentPage()==='system'||!panel.hidden);
  }
  function chooseSource(value,otherSaved=true){
    const saved=Array.from(sourcePicker.options).some(o=>o.value===value)&&window.threatMapSaveDisplaySource(value);
    if(saved)selectedSource=value;
    sourcePicker.value=selectedSource;
    message(saved&&otherSaved);
    if(!saved)el('preference-message').textContent='Could not save the data source. Browser cookies may be blocked.';
    sourcePanels();
    if(!panel.hidden){updateGenerator(null,'Loading…');refresh();}
  }
  sourcePicker.addEventListener('change',()=>chooseSource(sourcePicker.value));
  function currentPage(){
    const hash=({'#live':'#dashboard','#demo':'#dashboard','#room-live':'#situation-room','#room-demo':'#situation-room'})[location.hash]||location.hash;
    return (links.find(link=>link.hash===hash)||links[0]).hash.slice(1);
  }
  function showPage(event){
    const id=currentPage(), current=links.find(link=>link.hash==='#'+id);
    for(const link of links){
      el(link.hash.slice(1)).hidden=link!==current;
      if(link===current)link.setAttribute('aria-current','page');
      else link.removeAttribute('aria-current');
    }
    picker.value=current.hash;
    el('preference-message').textContent='';
    document.title=current.textContent+' · Settings · IPFire ThreatMap';
    const status=id==='storage'||id==='system';
    el('preference-message').hidden=status||['display-profiles','display-rotations','setup','about','credits'].includes(id);
    sourcePanels();
    if(!panel.hidden)updateGenerator(null,'Loading…');
    if(status||!panel.hidden)refresh();
    if(id==='display-profiles'||id==='display-rotations')window.threatMapDisplayProfiles?.(id==='display-rotations'?'rotation':'profile');
    if(event&&document.activeElement!==picker){
      const heading=el(id).querySelector('h2');
      heading.tabIndex=-1;
      heading.focus({preventScroll:true});
    }
    window.scrollTo(0,0);
  }
  el('refresh-status').addEventListener('click',refresh);
  window.addEventListener('hashchange',showPage);
  window.addEventListener('pagehide',()=>{stopped=true;controller?.abort();generator.stop();rotationEditors.forEach(editor=>editor.stop());});
  window.addEventListener('pageshow',e=>{if(e.persisted)location.reload();});
  showPage();
})();
