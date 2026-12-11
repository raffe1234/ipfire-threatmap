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
  const protectionFields=fields.slice(1);
  function newProtectionRecord(next,previous){return protectionFields.some(f=>next[f]>previous[f]);}
  // Shares of log records, not unique attacks, safety or coverage.
  function protectionMix(counts){
    const values=protectionFields.map(f=>counts[f]);
    const total=values.reduce((sum,n)=>sum+n,0);
    const valid=values.every(n=>Number.isSafeInteger(n)&&n>=0)&&Number.isSafeInteger(total);
    return protectionFields.map((family,i)=>({family,count:valid?values[i]:null,percent:valid&&total>0?100*values[i]/total:null}));
  }
  // Measure reception in this display, not the age of a remote timestamp.
  // Monotonic time avoids false countdowns across NAS/browser clock skew.
  function observationClock(){
    let last=null, state='Waiting for a new protection record';
    function update(now,{reset=false,paused=false,fresh=false}={}){
      if(paused){last=null;state='Demo paused';}
      else if(reset){last=null;state='Waiting for a new protection record';}
      else if(fresh){last=now;state='Observing';}
      else if(state==='Demo paused'){state='Waiting for a new protection record';}
    }
    function clear(reason){last=null;state=reason;}
    function read(now){
      if(last===null||now<last)return {value:'—',note:state==='Observing'?'Observation unavailable':state};
      const seconds=Math.floor((now-last)/1000), pad=n=>String(n).padStart(2,'0');
      return {value:pad(Math.floor(seconds/3600))+':'+pad(Math.floor(seconds/60)%60)+':'+pad(seconds%60),note:'Since last new protection record reached this display'};
    }
    return {update,clear,read};
  }
  function observationAge(now,last){
    if(!Number.isFinite(last))return 'Not observed';
    const seconds=Math.floor((now-last)/1000);
    if(seconds<0)return 'Timestamp ahead of display clock';
    return seconds<60?seconds+'s ago':seconds<3600?Math.floor(seconds/60)+'m '+seconds%60+'s ago':seconds<86400?Math.floor(seconds/3600)+'h '+Math.floor(seconds%3600/60)+'m ago':Math.floor(seconds/86400)+'d ago';
  }
  // A fixed five-slot layout; node area above a legibility floor scales
  // with the count. Every displayed count is the actual retained group.
  function portNodes(groups){
    const slots=[[120,32],[187,76],[162,150],[78,150],[53,76]],top=groups.slice(0,5),max=top[0]?.count||1;
    return top.map((g,i)=>({x:slots[i][0],y:slots[i][1],r:Math.sqrt(15*15+g.count/max*(30*30-15*15)),label:g.known?g.label:'No port',count:g.count,key:g.key}));
  }
  // Representative civil time per country from public-domain IANA tzdb zone.tab (2025b).
  // Multi-zone countries use a named representative city, not a country-wide time.
  const destinationZones=Object.freeze({
    "AD":"Europe/Andorra","AE":"Asia/Dubai","AF":"Asia/Kabul","AG":"America/Antigua",
    "AI":"America/Anguilla","AL":"Europe/Tirane","AM":"Asia/Yerevan","AO":"Africa/Luanda",
    "AR":"America/Argentina/Buenos_Aires","AS":"Pacific/Pago_Pago","AT":"Europe/Vienna","AU":"Australia/Sydney",
    "AW":"America/Aruba","AX":"Europe/Mariehamn","AZ":"Asia/Baku","BA":"Europe/Sarajevo",
    "BB":"America/Barbados","BD":"Asia/Dhaka","BE":"Europe/Brussels","BF":"Africa/Ouagadougou",
    "BG":"Europe/Sofia","BH":"Asia/Bahrain","BI":"Africa/Bujumbura","BJ":"Africa/Porto-Novo",
    "BL":"America/St_Barthelemy","BM":"Atlantic/Bermuda","BN":"Asia/Brunei","BO":"America/La_Paz",
    "BQ":"America/Kralendijk","BR":"America/Sao_Paulo","BS":"America/Nassau","BT":"Asia/Thimphu",
    "BW":"Africa/Gaborone","BY":"Europe/Minsk","BZ":"America/Belize","CA":"America/Toronto",
    "CC":"Indian/Cocos","CD":"Africa/Kinshasa","CF":"Africa/Bangui","CG":"Africa/Brazzaville",
    "CH":"Europe/Zurich","CI":"Africa/Abidjan","CK":"Pacific/Rarotonga","CL":"America/Santiago",
    "CM":"Africa/Douala","CN":"Asia/Shanghai","CO":"America/Bogota","CR":"America/Costa_Rica",
    "CU":"America/Havana","CV":"Atlantic/Cape_Verde","CW":"America/Curacao","CX":"Indian/Christmas",
    "CY":"Asia/Nicosia","CZ":"Europe/Prague","DE":"Europe/Berlin","DJ":"Africa/Djibouti",
    "DK":"Europe/Copenhagen","DM":"America/Dominica","DO":"America/Santo_Domingo","DZ":"Africa/Algiers",
    "EC":"America/Guayaquil","EE":"Europe/Tallinn","EG":"Africa/Cairo","EH":"Africa/El_Aaiun",
    "ER":"Africa/Asmara","ES":"Europe/Madrid","ET":"Africa/Addis_Ababa","FI":"Europe/Helsinki",
    "FJ":"Pacific/Fiji","FK":"Atlantic/Stanley","FM":"Pacific/Chuuk","FO":"Atlantic/Faroe",
    "FR":"Europe/Paris","GA":"Africa/Libreville","GB":"Europe/London","GD":"America/Grenada",
    "GE":"Asia/Tbilisi","GF":"America/Cayenne","GG":"Europe/Guernsey","GH":"Africa/Accra",
    "GI":"Europe/Gibraltar","GL":"America/Nuuk","GM":"Africa/Banjul","GN":"Africa/Conakry",
    "GP":"America/Guadeloupe","GQ":"Africa/Malabo","GR":"Europe/Athens","GS":"Atlantic/South_Georgia",
    "GT":"America/Guatemala","GU":"Pacific/Guam","GW":"Africa/Bissau","GY":"America/Guyana",
    "HK":"Asia/Hong_Kong","HN":"America/Tegucigalpa","HR":"Europe/Zagreb","HT":"America/Port-au-Prince",
    "HU":"Europe/Budapest","ID":"Asia/Jakarta","IE":"Europe/Dublin","IL":"Asia/Jerusalem",
    "IM":"Europe/Isle_of_Man","IN":"Asia/Kolkata","IO":"Indian/Chagos","IQ":"Asia/Baghdad",
    "IR":"Asia/Tehran","IS":"Atlantic/Reykjavik","IT":"Europe/Rome","JE":"Europe/Jersey",
    "JM":"America/Jamaica","JO":"Asia/Amman","JP":"Asia/Tokyo","KE":"Africa/Nairobi",
    "KG":"Asia/Bishkek","KH":"Asia/Phnom_Penh","KI":"Pacific/Tarawa","KM":"Indian/Comoro",
    "KN":"America/St_Kitts","KP":"Asia/Pyongyang","KR":"Asia/Seoul","KW":"Asia/Kuwait",
    "KY":"America/Cayman","KZ":"Asia/Almaty","LA":"Asia/Vientiane","LB":"Asia/Beirut",
    "LC":"America/St_Lucia","LI":"Europe/Vaduz","LK":"Asia/Colombo","LR":"Africa/Monrovia",
    "LS":"Africa/Maseru","LT":"Europe/Vilnius","LU":"Europe/Luxembourg","LV":"Europe/Riga",
    "LY":"Africa/Tripoli","MA":"Africa/Casablanca","MC":"Europe/Monaco","MD":"Europe/Chisinau",
    "ME":"Europe/Podgorica","MF":"America/Marigot","MG":"Indian/Antananarivo","MH":"Pacific/Majuro",
    "MK":"Europe/Skopje","ML":"Africa/Bamako","MM":"Asia/Yangon","MN":"Asia/Ulaanbaatar",
    "MO":"Asia/Macau","MP":"Pacific/Saipan","MQ":"America/Martinique","MR":"Africa/Nouakchott",
    "MS":"America/Montserrat","MT":"Europe/Malta","MU":"Indian/Mauritius","MV":"Indian/Maldives",
    "MW":"Africa/Blantyre","MX":"America/Mexico_City","MY":"Asia/Kuala_Lumpur","MZ":"Africa/Maputo",
    "NA":"Africa/Windhoek","NC":"Pacific/Noumea","NE":"Africa/Niamey","NF":"Pacific/Norfolk",
    "NG":"Africa/Lagos","NI":"America/Managua","NL":"Europe/Amsterdam","NO":"Europe/Oslo",
    "NP":"Asia/Kathmandu","NR":"Pacific/Nauru","NU":"Pacific/Niue","NZ":"Pacific/Auckland",
    "OM":"Asia/Muscat","PA":"America/Panama","PE":"America/Lima","PF":"Pacific/Tahiti",
    "PG":"Pacific/Port_Moresby","PH":"Asia/Manila","PK":"Asia/Karachi","PL":"Europe/Warsaw",
    "PM":"America/Miquelon","PN":"Pacific/Pitcairn","PR":"America/Puerto_Rico","PS":"Asia/Gaza",
    "PT":"Europe/Lisbon","PW":"Pacific/Palau","PY":"America/Asuncion","QA":"Asia/Qatar",
    "RE":"Indian/Reunion","RO":"Europe/Bucharest","RS":"Europe/Belgrade","RU":"Europe/Moscow",
    "RW":"Africa/Kigali","SA":"Asia/Riyadh","SB":"Pacific/Guadalcanal","SC":"Indian/Mahe",
    "SD":"Africa/Khartoum","SE":"Europe/Stockholm","SG":"Asia/Singapore","SH":"Atlantic/St_Helena",
    "SI":"Europe/Ljubljana","SJ":"Arctic/Longyearbyen","SK":"Europe/Bratislava","SL":"Africa/Freetown",
    "SM":"Europe/San_Marino","SN":"Africa/Dakar","SO":"Africa/Mogadishu","SR":"America/Paramaribo",
    "SS":"Africa/Juba","ST":"Africa/Sao_Tome","SV":"America/El_Salvador","SX":"America/Lower_Princes",
    "SY":"Asia/Damascus","SZ":"Africa/Mbabane","TC":"America/Grand_Turk","TD":"Africa/Ndjamena",
    "TF":"Indian/Kerguelen","TG":"Africa/Lome","TH":"Asia/Bangkok","TJ":"Asia/Dushanbe",
    "TK":"Pacific/Fakaofo","TL":"Asia/Dili","TM":"Asia/Ashgabat","TN":"Africa/Tunis",
    "TO":"Pacific/Tongatapu","TR":"Europe/Istanbul","TT":"America/Port_of_Spain","TV":"Pacific/Funafuti",
    "TW":"Asia/Taipei","TZ":"Africa/Dar_es_Salaam","UA":"Europe/Simferopol","UG":"Africa/Kampala",
    "UM":"Pacific/Midway","US":"America/New_York","UY":"America/Montevideo","UZ":"Asia/Samarkand",
    "VA":"Europe/Vatican","VC":"America/St_Vincent","VE":"America/Caracas","VG":"America/Tortola",
    "VI":"America/St_Thomas","VN":"Asia/Ho_Chi_Minh","VU":"Pacific/Efate","WF":"Pacific/Wallis",
    "WS":"Pacific/Apia","YE":"Asia/Aden","YT":"Indian/Mayotte","ZA":"Africa/Johannesburg",
    "ZM":"Africa/Lusaka","ZW":"Africa/Harare"
  });
  function destinationClock(code){
    const zone=Object.hasOwn(destinationZones,code)?destinationZones[code]:null;
    if(!zone)return {label:code?`${code} · Time zone unavailable`:'Not selected',format:()=>'—'};
    try{const formatter=new Intl.DateTimeFormat(undefined,{timeZone:zone,hourCycle:'h23',hour:'2-digit',minute:'2-digit',second:'2-digit'});
      return {label:code+' · '+zone.split('/').at(-1).replaceAll('_',' '),format:date=>formatter.format(date)};
    }catch{return {label:`${code} · Time zone unavailable`,format:()=>'—'};}
  }
  // Only noteworthy patterns over bounded, explicitly scoped data. No external feed.
  function briefingFacts(d,activity,stats){
    const result=[];
    const add=(topic,text,scope)=>result.push({topic,text,scope});
    // Compare adjacent, equally sized, fully observed completed buckets only.
    if(activity){
      if(activity.write_error)add('Storage warning','Activity storage write error','Selected source · activity report');
      if(activity.lost_minutes_since_start>0)add('Storage gap',`${activity.lost_minutes_since_start} completed minutes not saved`,'Selected source · current session');
      const buckets=activity.buckets||[],duration=activity.requested_seconds/buckets.length;
      const prev=buckets.at(-2),last=buckets.at(-1),start=Date.parse(last?.start),before=Date.parse(prev?.start);
      if(prev&&last&&Number.isFinite(duration)&&duration>0&&start-before===duration*1000){
        for(const [field,label,coverage] of [['matched','Firewall','observed_seconds'],['ips','IPS','protection_observed_seconds'],['blocklists','Blocklists','protection_observed_seconds'],['dns','DNS Firewall','dns_observed_seconds']]){
          if(prev[coverage]!==duration||last[coverage]!==duration)continue;
          const a=prev[field],b=last[field];if(!Number.isSafeInteger(a)||!Number.isSafeInteger(b)||a<0||b<0)continue;
          if(Math.abs(b-a)<5||Math.max(a,b)<2*Math.min(a,b))continue;
          add(`${label} activity ${b>a?'rise':'fall'}`,`${a.toLocaleString()} → ${b.toLocaleString()} ${field==='ips'?'alerts':field==='dns'?'rule hits':'logged drops'}`,`Two fully observed ${duration/60}-min buckets · ${new Date(start).toISOString().slice(11,16)} UTC latest start`);
        }
      }
    }
    const count=d.events.length,scope=`Recent firewall · ${count} retained records`;
    const countries=stats.groups(d.events,'country'),ports=stats.groups(d.events,'port');
    for(const [groups,topic,prefix] of [[countries,'Country concentration',''],[ports,'Port concentration','Port ']]){
      const g=groups[0];if(count<10||!g?.known||g.count/count<.4||groups[1]?.count===g.count)continue;
      add(topic,`${prefix}${g.label}: ${Math.round(100*g.count/count)}% of sample`,`${g.count}/${count} records · recent firewall`);
    }
    const distinct=countries.filter(g=>g.known).length;
    if(count>=10&&distinct>=5)add('Geographic spread',`${distinct} known countries in sample`,scope);
    const hostile=d.events.filter(e=>e.rule==='DROP_HOSTILE').length;
    if(hostile>=3)add('Hostile-rule matches',`${hostile} of ${count} retained drops`,scope+' · DROP_HOSTILE');
    const repeated=(events,key)=>{const counts=new Map();for(const e of events){const id=key(e);if(id!==null&&id!==undefined&&id!=='')counts.set(id,(counts.get(id)||0)+1);}return [...counts].sort((a,b)=>b[1]-a[1]||String(a[0]).localeCompare(String(b[0])))[0];};
    const ips=d.ips.events,signature=repeated(ips,e=>Number.isSafeInteger(e.sid)&&e.sid>0?e.sid:null);
    if(signature&&signature[1]>=3){const blocked=ips.filter(e=>e.sid===signature[0]&&e.action==='blocked').length;add('Repeated IPS signature',`SID ${signature[0]} · ${signature[1]} alerts`,`Recent IPS · ${blocked} marked blocked action · ${ips.length} retained`);}
    const bl=d.blocklists.events,list=repeated(bl,e=>typeof e.list==='string'&&/^[A-Z0-9_]{1,21}$/.test(e.list)?e.list:null);
    if(list&&list[1]>=3)add('Repeated blocklist matches',`${list[0]} · ${list[1]} logged drops`,`Recent blocklists · ${bl.length} retained records`);
    const outbound=ips.filter(e=>e.direction==='outbound').length,blOut=bl.filter(e=>e.direction==='outbound').length;
    if(outbound)add('Outbound IPS observations',`${outbound} outbound ${outbound===1?'alert':'alerts'}`,`Recent IPS · protected-network-relative direction`);
    if(blOut)add('Outbound blocklist observations',`${blOut} outbound logged ${blOut===1?'drop':'drops'}`,`Recent blocklists · WAN-interface-relative direction`);
    return result;
  }
  function briefingRotation(){
    const shown=new Map();let cursor=0;
    return {next(facts){
      const available=new Set(facts.map(f=>f.topic));
      for(const topic of shown.keys())if(!available.has(topic))shown.delete(topic);
      for(let n=0;n<facts.length;n++){
        const i=(cursor+n)%facts.length,f=facts[i],key=f.text;
        if(shown.get(f.topic)===key)continue;
        shown.set(f.topic,key);cursor=(i+1)%facts.length;return f;
      }
      return null;
    },clear(){shown.clear();cursor=0;}};
  }
  function recentRows(f,d,minutes){
    if(f==='dns'){
      // Wallboard deliberately omits domain/client strings even if enabled.
      if(!d.dns.domain_details&&!d.dns.client_details)return minutes.slice(0,3).map(b=>[b.start,`${b.dns} logged rule hits · completed UTC minute`,b.dns===0?'zero':b.dns>0?'hit':null]);
      return d.dns.events.slice(0,3).map(e=>[e.time,'Logged rule hit · details hidden','hit']);
    }
    const events=f==='matched'?d.events:d[f].events;
    return events.slice(0,3).map(e=>{
      const country=e.location?.country_name||e.location?.country||'Unknown country';
      const direction=({inbound:'Inbound',outbound:'Outbound',internal:'Internal'})[e.direction]||'Unknown direction';
      const text=f==='matched'?`${country} · ${e.rule} · ${e.protocol}${e.port?' '+e.port:''}`:f==='ips'?`${e.action==='blocked'?'Blocked':'Unknown action'}: ${e.signature?.trim()||'SID '+(e.sid??'—')}`:`${direction} · ${e.list} · ${country}`;
      return f==='ips'?[e.time,text,null,direction]:[e.time,text];
    });
  }
  if(typeof module!=='undefined'&&module.exports){module.exports={densityTracker,recentRows,totals,protectionMix,newProtectionRecord,observationClock,observationAge,portNodes,briefingFacts,briefingRotation,destinationClock};return;}
  const el=id=>document.getElementById(id),source=document.documentElement.dataset.source;
  const observation=observationClock(),rotation=briefingRotation();let lastBriefing=-Infinity,headsupTimer=null;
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
  const thermalDuration=Number(prefs.read(room,'thermalDuration','300'));
  const briefingInterval=1000*Number(prefs.read(room,'briefingInterval','10'));
  const markerDuration=Number(prefs.read(room,'markerDuration','300'));
  write('marker-description',`Inbound origin fade: ${markerDuration<60?markerDuration+' s':markerDuration/60+' min'} · new observations`);
  write('thermal-description',thermalDuration===0?'Thermal memory: Off':`Heat: ${thermalDuration/60} min · mapped inbound firewall, IPS & blocklists · recency, not risk`);
  if(thermalDuration===0)el('thermal-description').previousElementSibling.hidden=true;
  const period=prefs.read(room,'activityPeriod','1h');
  write('sr-period','Activity: '+({'1h':'Last hour','24h':'Last 24 hours','7d':'Last 7 days'})[period]);
  let destinationCode=null,destinationTime;
  function renderDestination(date){const code=el('map-destination').value;if(code!==destinationCode){destinationCode=code;destinationTime=destinationClock(code);write('destination-clock-zone',destinationTime.label);el('destination-required').hidden=Boolean(code);}write('destination-clock',destinationTime.format(date));}
  function mode(now,count=0){const value=tracker.update(now,count);document.documentElement.dataset.density=value;write('sr-density',canPulse()?'Map animation: '+value+(value==='High Activity'?' · limited':'')+' · selected events':'Map animation: Off');}
  function updateAge(){
    if(!latest)return;
    const d=latest,last=source==='demo'?[d.events[0]?.time,d.ips.last,d.blocklists.last,d.dns.last].filter(Boolean).map(Date.parse).filter(Number.isFinite).sort((a,b)=>b-a)[0]:Date.parse(d.last_received);
    const label=source==='demo'?'Last synthetic match: ':'Last accepted syslog: ';
    if(!Number.isFinite(last)){write('sr-last',label+'Not observed');el('sr-last').removeAttribute('title');return;}
    const age=observationAge(Date.now(),last);
    write('sr-last',label+age);el('sr-last').title=new Date(last).toISOString()+' · server receipt time';
  }
  function renderObservation(now){const {value,note}=observation.read(now);write('observation-clock',value);el('observation-clock').dataset.state=value==='—'?'unknown':value==='00:00:00'?'hit':'elapsed';write('observation-clock-note',note);}
  function hideHeadsup(){clearTimeout(headsupTimer);el('briefing-headsup').hidden=true;}
  function displayBriefing(topic,text,scope,headsUp=false){
    hideHeadsup();write('briefing-topic',topic);write('briefing-text',text);write('briefing-scope',scope);
    if(!headsUp||!canPulse()||el('map-panel').classList.contains('zoomed')||document.fullscreenElement)return;
    write('headsup-topic',topic);write('headsup-text',text);write('headsup-scope',scope);
    const popup=el('briefing-headsup');popup.hidden=false;
    if(!popup.offsetWidth){popup.hidden=true;return;}
    // One geometry read per accepted message; CSS handles the entire flight.
    const canvas=popup.parentElement.getBoundingClientRect(),target=el('briefing-panel').getBoundingClientRect();
    popup.style.setProperty('--briefing-dx',`${target.left-canvas.left-popup.offsetLeft}px`);
    popup.style.setProperty('--briefing-dy',`${target.top-canvas.top-popup.offsetTop}px`);
    popup.style.setProperty('--briefing-scale',String(Math.min(1,target.width/popup.offsetWidth,target.height/popup.offsetHeight)));
    headsupTimer=setTimeout(hideHeadsup,3200);
  }
  function renderBriefing(now,reset=false){
    if(!latest)return;
    if(!briefingInterval){displayBriefing('Observation','Briefing disabled in Settings','Selected source');return;}
    if(source==='demo'&&latest.demo.paused){rotation.clear();lastBriefing=-Infinity;displayBriefing('Demo paused','No new synthetic observations','DEMO · selected source');return;}
    if(now-lastBriefing<briefingInterval)return;
    lastBriefing=now;
    const facts=briefingFacts(latest,previousActivity,window.threatMapStats);
    const fact=rotation.next(facts);
    if(!facts.length){displayBriefing('Monitoring','No noteworthy patterns in current sample','Selected source · local observations');return;}
    if(!fact){
      const current=facts.find(f=>f.topic===el('briefing-topic').textContent&&f.text===el('briefing-text').textContent);
      if(current)write('briefing-scope',current.scope);
      else displayBriefing('Monitoring','No new noteworthy pattern','Selected source · local observations');
      return;
    }
    displayBriefing(fact.topic,fact.text,fact.scope,!reset);
  }
  function tick(){const d=new Date(),now=performance.now();window.threatMapSolarTick(d.getTime());renderDestination(d);write('utc-clock',clock(d,true));mode(now);renderObservation(now);if(!document.documentElement.classList.contains('snapshot-stale')){updateAge();renderBriefing(now);window.threatMapHeatTick(now);if(latest&&rankDirty)ranks(latest,false,now);for(const f of fields)flushPulse(f,now);}}
  function clearEffects(){hideHeadsup();window.threatMapClearRoomEffects();for(const f of fields){clearTimeout(deltaTimers[f]);write('delta-'+f,'');el('metric-'+f).classList.remove('counter-pulse');delete lastPulse[f];delete pendingDelta[f];el('metric-'+f).classList.remove('period-change');}tracker.reset();previousActivity=null;}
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
    const nodes=data.map(([t,label,signal,direction])=>{const li=document.createElement('li'),time=document.createElement('time'),span=document.createElement('span');const utc=f==='dns'&&!latest.dns.domain_details&&!latest.dns.client_details,date=new Date(t);time.dateTime=t;time.title=date.toISOString();time.textContent=clock(date,utc)+(utc?' UTC':'');span.textContent=label;span.title=label;li.append(time,span);if(signal)li.dataset.signal=signal;if(direction){const suffix=document.createElement('small');suffix.className='ips-direction';suffix.textContent=direction;li.append(suffix);}return li;});
    if(!nodes.length){const li=document.createElement('li');li.textContent=f==='dns'&&!latest.dns.domain_details&&!latest.dns.client_details?(activityAvailable?'No completed DNS observations':'DNS activity unavailable or loading'):'No matching events this session';nodes.push(li);}
    el('flow-'+f+'-rows').replaceChildren(...nodes);
  }
  function renderPorts(groups){
    const svg=el('port-constellation'),ns='http://www.w3.org/2000/svg';
    const node=(tag,attrs,text)=>{const n=document.createElementNS(ns,tag);for(const [k,v] of Object.entries(attrs))n.setAttribute(k,v);if(text!==undefined)n.textContent=text;return n;};
    const nodes=portNodes(groups),children=[];
    svg.hidden=!nodes.length;el('port-empty').hidden=Boolean(nodes.length);
    if(nodes.length){
      for(const p of nodes)children.push(node('line',{x1:120,y1:94,x2:p.x,y2:p.y,class:'port-link'}));
      children.push(node('circle',{cx:120,cy:94,r:17,class:'port-hub'}),node('path',{d:'M110 88H130 M110 94H130 M110 100H130',class:'port-hub-mark'}));
      for(const p of nodes){
        const g=node('g',{});g.append(node('circle',{cx:p.x,cy:p.y,r:p.r,class:'port-node'}),node('text',{x:p.x,y:p.y-2,class:'port-label','font-size':Math.min(p.label.length>5?11:15,9+(p.r-15)*.4)+'px'},p.label),node('text',{x:p.x,y:p.y+Math.min(14,p.r*.48),class:'port-count','font-size':(9+(p.r-15)*.33)+'px'},fmt(p.count)));children.push(g);
      }
    }
    svg.replaceChildren(...children);
  }
  function ranks(d,reset,now){
    if(!reset&&now-lastRanks<1000)return;
    lastRanks=now;rankDirty=false;
    for(const f of ['country','port']){
      const groups=window.threatMapStats.groups(d.events,f).slice(0,5),key=JSON.stringify([d.events.length,groups]);if(rendered.get('rank-'+f)===key)continue;
      const list=el('rank-'+f),prior=new Map([...list.children].map((n,i)=>[n.dataset.key,i]));rendered.set('rank-'+f,key);
      const items=groups.map((g,i)=>{const li=document.createElement('li'),label=document.createElement('span'),count=document.createElement('b'),bar=document.createElement('i');li.dataset.key=g.key;label.textContent=g.label;label.title=g.label;count.textContent=fmt(g.count);bar.style.width=100*g.count/groups[0].count+'%';li.append(label,count,bar);if(!reset&&canPulse()&&prior.get(g.key)!==i)li.className='rank-change';return li;});
      if(!items.length){const li=document.createElement('li');li.textContent='No recent packets';items.push(li);}list.replaceChildren(...items);
      list.parentElement.querySelector('.rank-scope').textContent=`Recent firewall · ${d.events.length}/100 retained${f==='port'?' · TCP/UDP':''}`;
      if(f==='port')renderPorts(groups);
    }
  }
  function apply(d,delta){
    const reset=delta.reset||baseline,now=performance.now(),next=totals(d),old=latest?totals(latest):next;
    if(reset){clearEffects();rendered.clear();}baseline=false;
    for(const f of fields){write('session-'+f,fmt(next[f]));if(!reset&&next[f]>old[f]){pendingDelta[f]=(pendingDelta[f]||0)+next[f]-old[f];flushPulse(f,now);}}
    mode(now,reset?0:fields.slice(1).reduce((n,f)=>n+Math.max(0,next[f]-old[f]),0));
    latest=d;
    renderMix(next);
    observation.update(now,{reset,paused:source==='demo'&&d.demo.paused,fresh:newProtectionRecord(next,old)});renderObservation(now);
    if(reset){lastBriefing=-Infinity;rotation.clear();}
    renderBriefing(now,reset);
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
  function status(s){write('sr-transport',s);const stale=/unreachable|reconnecting|invalid|unavailable|retrying|hidden/i.test(s);document.documentElement.classList.toggle('snapshot-stale',stale);if(stale){clearEffects();baseline=true;observation.clear('Observation unavailable');renderObservation(performance.now());displayBriefing('Observation interrupted','Last snapshot retained','Waiting for transport');}}
  function renderMix(counts){
    const key=JSON.stringify(protectionFields.map(f=>counts[f]));if(rendered.get('mix')===key)return;rendered.set('mix',key);
    for(const {family,count,percent} of protectionMix(counts)){
      const meter=el('mix-'+family),ring=el('mix-ring-'+family);
      meter.hidden=percent===null;meter.value=percent??0;
      ring.setAttribute('stroke-dasharray',`${percent??0} 100`);
      ring.parentElement.classList.toggle('coverage-unavailable',percent===null);
      write('mix-'+family+'-value',percent===null?'—':percent.toLocaleString(undefined,{maximumFractionDigits:1})+'%');
      write('mix-'+family+'-count',count===null?'—':fmt(count)+' records');
    }
  }
  window.threatMapOverview={activity(d){
    if(!d&&(/ activity (rise|fall)$/.test(el('briefing-topic').textContent)||['Storage warning','Storage gap'].includes(el('briefing-topic').textContent)))displayBriefing('Activity unavailable','Waiting for a fresh activity report','Selected source');
    if(d&&previousActivity&&canPulse())for(const f of fields){const coverage=f==='dns'?'dns_observed_seconds':f==='ips'||f==='blocklists'?'protection_observed_seconds':'observed_seconds';if(d[coverage]&&previousActivity[coverage]&&d[f]!==previousActivity[f]){const card=el('metric-'+f);card.classList.remove('period-change');void card.offsetWidth;card.classList.add('period-change');}}
    previousActivity=d;minutes=d?.dns_recent||[];activityAvailable=Boolean(d);rows('dns');write('sr-storage','Activity storage: '+(!d?'Unavailable':d.write_error?'Write error':d.lost_minutes_since_start?'Minutes not saved':d.persistent?'Persistent':'Memory only'));}};
  function start(){if(stopped||document.hidden||stop)return;baseline=true;tick();clockTimer=setInterval(tick,1000);stop=window.threatMapLive({EventSource:window.EventSource,fetch:window.fetch.bind(window),schedule:setTimeout,cancel:clearTimeout,apply,status,sourceName:source});}
  function pause(){stop?.();stop=null;clearInterval(clockTimer);clearEffects();status('Paused while hidden');}
  document.addEventListener('visibilitychange',()=>document.hidden?pause():start());
  window.addEventListener('pagehide',()=>{stopped=true;pause();});
  window.addEventListener('pageshow',e=>{if(e.persisted)location.reload();});
  motion.addEventListener?.('change',clearEffects);
  document.addEventListener('fullscreenchange',hideHeadsup);
  window.addEventListener('resize',hideHeadsup);
  for(const id of ['map-zoom-in','map-zoom-out','map-reset','map-animate'])el(id).addEventListener('click',hideHeadsup);
  start();
})();
