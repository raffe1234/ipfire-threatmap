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
    const slots=[[120,32],[208,74],[182,154],[58,154],[32,74]],top=groups.slice(0,5),max=top[0]?.count||1;
    return top.map((g,i)=>({x:slots[i][0],y:slots[i][1],r:Math.sqrt(15*15+g.count/max*(30*30-15*15)),label:g.known?g.label:'No port',count:g.count,key:g.key}));
  }
  function countryNodes(groups,total){
    const slots=[[170,30],[75,78],[265,78],[100,143],[240,143]],top=groups.slice(0,5),max=top[0]?.count||1;
    return top.map((g,i)=>({x:slots[i][0],y:slots[i][1],r:Math.sqrt(12*12+g.count/max*(25*25-12*12)),code:g.known?g.key.slice(2):'',label:g.label,count:g.count,share:total>0?100*g.count/total:0}));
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
      for(const [field,label] of [['matched','Firewall'],['ips','IPS'],['blocklists','Blocklists'],['dns','DNS Firewall']]){
        const trend=metricTrend(activity,field);if(!trend)continue;
        const {duration,previous:a,current:b}=trend;
        if(Math.abs(b-a)<5||Math.max(a,b)<2*Math.min(a,b))continue;
        const start=Date.parse(activity.buckets.at(-1).start);
        add(`${label} activity ${b>a?'rise':'fall'}`,`${a.toLocaleString()} → ${b.toLocaleString()} ${field==='ips'?'alerts':field==='dns'?'rule hits':'logged drops'}`,`Two fully observed ${duration/60}-min buckets · ${new Date(start).toISOString().slice(11,16)} UTC latest start`);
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
    if(signature&&signature[1]>=3){
      const matching=ips.filter(e=>e.sid===signature[0]),blocked=matching.filter(e=>e.action==='blocked').length;
      // Events are newest first. Use the latest nonempty logged name, never an external lookup.
      const name=matching.find(e=>typeof e.signature==='string'&&e.signature.trim())?.signature.trim();
      add('Repeated IPS signature',`${name||'SID '+signature[0]} · ${signature[1]} alerts`,`Recent IPS · ${name?name+' · ':''}${blocked} marked blocked action · ${ips.length} retained`);
    }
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
  function recentRows(f,d,minutes,limit=3){
    if(f==='dns'){
      // Wallboard deliberately omits domain/client strings even if enabled.
      if(!d.dns.domain_details&&!d.dns.client_details)return minutes.slice(0,limit).map(b=>[b.start,`${b.dns} logged rule hits · completed UTC minute`,b.dns===0?'zero':b.dns>0?'hit':null]);
      return d.dns.events.slice(0,limit).map(e=>[e.time,'Logged rule hit · details hidden','hit']);
    }
    const events=f==='matched'?d.events:d[f].events;
    return events.slice(0,limit).map(e=>{
      const country=e.location?.country_name||e.location?.country||'Unknown country';
      const direction=({inbound:'Inbound',outbound:'Outbound',internal:'Internal'})[e.direction]||'Unknown direction';
      const text=f==='matched'?`${country} · ${e.rule} · ${e.protocol}${e.port?' '+e.port:''}`:f==='ips'?`${e.action==='blocked'?'Blocked':'Unknown action'}: ${e.signature?.trim()||'SID '+(e.sid??'—')}`:`${direction} · ${e.list} · ${country}`;
      return f==='ips'?[e.time,text,null,direction]:[e.time,text];
    });
  }
  // The new presentation consumes the same bounded reports and snapshots.
  const familyLabels={matched:'Firewall',blocklists:'Blocklists',ips:'IPS',dns:'DNS Firewall'};
  const coverageField=f=>f==='dns'?'dns_observed_seconds':f==='matched'||f==='received'?'observed_seconds':'protection_observed_seconds';
  // Compare only the two latest adjacent, fully observed report buckets.
  // Never interpret positive deltas of cumulative session counters as a trend.
  function metricTrend(report,field,offset=0){
    const buckets=report?.buckets||[],duration=report?.requested_seconds/buckets.length;
    if(!fields.includes(field)||!Number.isSafeInteger(duration)||duration<=0||!Number.isSafeInteger(offset)||offset<0||buckets.length<offset+2)return null;
    const a=buckets.at(-2-offset),b=buckets.at(-1-offset),start=Date.parse(b.start),end=Date.parse(report.to);
    if(start-Date.parse(a.start)!==duration*1000||end-start!==duration*(offset+1)*1000)return null;
    const coverage=coverageField(field);
    if(a[coverage]!==duration||b[coverage]!==duration||![a[field],b[field]].every(n=>Number.isSafeInteger(n)&&n>=0))return null;
    return {duration,previous:a[field],current:b[field],diff:b[field]-a[field]};
  }
  // Wallboard badges may show a recent earlier comparable pair, explicitly marked.
  // Never skip a gap between the compared buckets; never search past the last four buckets.
  // Briefing continues to use metricTrend's strict latest pair.
  function displayMetricTrend(report,field){
    for(let offset=0;offset<=2;offset++){
      const trend=metricTrend(report,field,offset);
      if(trend)return {...trend,offset,end:new Date(Date.parse(report.to)-offset*trend.duration*1000).toISOString()};
    }
    return null;
  }
  // Small declarative SVG trees: match semantic keys where order changes,
  // otherwise by tag and position. Only changed attributes/text reach the DOM.
  function svgSpec(tag,attrs={},text){return {tag,attrs,textContent:text,children:[],key:null,append(...children){this.children.push(...children);}};}
  function syncSvg(parent,items){
    reconcileChildren(parent,items,(item,i)=>item.key===null?`slot:${i}:${item.tag}`:`key:${item.tag}:${item.key}`,
      item=>document.createElementNS('http://www.w3.org/2000/svg',item.tag),(node,item)=>{
        for(const attr of Array.from(node.attributes))if(!Object.hasOwn(item.attrs,attr.name))node.removeAttribute(attr.name);
        for(const [name,value] of Object.entries(item.attrs))setAttr(node,name,value);
        if(item.textContent!==undefined)setText(node,item.textContent);
        else syncSvg(node,item.children);
      });
  }
  // The local SVG sprite is the allowlist; unsupported codes stay text-only.
  const flagCodes=new Set('AC AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BV BW BY BZ CA CC CD CF CG CH CI CK CL CM CN CO CP CR CU CV CW CX CY CZ DE DG DJ DK DM DO DZ EA EC EE EG EH ER ES ET EU FI FJ FK FM FO FR GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW GY HK HM HN HR HT HU IC ID IE IL IM IN IO IQ IR IS IT JE JM JO JP KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA RE RO RS RU RW SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ TA TC TD TF TG TH TJ TK TL TM TN TO TR TT TV TW TZ UA UG UM UN US UY UZ VA VC VE VG VI VN VU WF WS XK YE YT ZA ZM ZW'.split(' '));
  function countryFlag(code){return flagCodes.has(code)?'/assets/country-flags.svg#'+code:'';}
  // Nexus uses only the bounded retained records supplied by the selected source.
  // Country counts are records, not unique attacks; DNS never acquires a peer.
  const nexusLimit=32,nexusPortLimit=10;
  const sentinelPortPalette=['var(--room-light-ips,#63f4ff)','var(--room-light-warning,#ffe05e)','var(--room-light-dns,#b892ff)','var(--room-light-success,#57ffc2)','var(--room-light-firewall,#ff8cbb)'];
  function nexusPeers(d){
    const peers=[];
    for(const family of ['matched','blocklists','ips']){
      for(const e of (family==='matched'?d.events:d[family]?.events)||[]){
        const code=e.location?.country;
        if(!/^[A-Z]{2}$/.test(code||'')||(!countryFlag(code)))continue;
        if(family!=='matched'&&(!e.external_peer||!['inbound','outbound'].includes(e.direction)))continue;
        const port=family==='matched'?e.port:e.destination_port;
        peers.push({code,label:nexusName(code,e.location.country_name||code),family,direction:family==='matched'?'inbound':e.direction,
          stamp:Date.parse(e.time),port:/^(TCP|UDP)$/i.test(e.protocol||'')&&/^\d{1,5}$/.test(String(port??''))&&Number(port)<=65535?String(Number(port)):null});
      }
    }
    return peers;
  }
  function nexusGroups(d,limit=nexusLimit){
    const groups=new Map();
    for(const p of nexusPeers(d)){
      if(!groups.has(p.code))groups.set(p.code,{code:p.code,label:p.label,count:0,ports:new Map()});
      const g=groups.get(p.code);g.count++;
      if(p.port!==null)g.ports.set(p.port,(g.ports.get(p.port)||0)+1);
    }
    const ordered=[...groups.values()].sort((a,b)=>b.count-a.count||a.code.localeCompare(b.code));
    limit=Math.max(0,Math.min(nexusLimit,limit));
    return {nodes:ordered.slice(0,limit).map(g=>({...g,ports:[...g.ports].sort((a,b)=>b[1]-a[1]||Number(a[0])-Number(b[0])).slice(0,nexusPortLimit)})),omitted:ordered.slice(limit).reduce((n,g)=>n+g.count,0),countries:ordered.length};
  }
  // Country grouping is geographic display metadata, not network topology.
  const treeRegions=new Map();
  for(const [continent,region,codes] of [
    ['Europe','Northern Europe','AX DK EE FO FI GB GG IE IM IS JE LT LV NO SE SJ'],
    ['Europe','Western Europe','AT BE CH DE FR LI LU MC NL'],
    ['Europe','Southern Europe','AD AL BA ES GI GR HR IT ME MK MT PT RS SI SM VA XK'],
    ['Europe','Eastern Europe','BG BY CZ HU MD PL RO RU SK UA'],
    ['Asia','Eastern Asia','CN HK JP KP KR MN MO TW'],
    ['Asia','South-East Asia','BN ID KH LA MM MY PH SG TH TL VN'],
    ['Asia','Southern Asia','AF BD BT IN IR LK MV NP PK'],
    ['Asia','Central Asia','KZ KG TJ TM UZ'],
    ['Asia','Western Asia','AE AM AZ BH CY GE IL IQ JO KW LB OM PS QA SA SY TR YE'],
    ['Africa','Northern Africa','DZ EG EH LY MA SD TN'],
    ['Africa','Western Africa','BF BJ CI CV GH GM GN GW LR ML MR NE NG SH SL SN TG'],
    ['Africa','Eastern Africa','BI KM DJ ER ET KE MG MU MW MZ RE RW SC SO SS TZ UG YT ZM ZW'],
    ['Africa','Middle Africa','AO CD CF CG CM GA GQ ST TD'],
    ['Africa','Southern Africa','BW LS NA SZ ZA'],
    ['North America','Northern America','BM CA GL PM US'],
    ['North America','Central America','BZ CR GT HN MX NI PA SV'],
    ['North America','Caribbean','AG AI AW BB BL BQ BS CU CW DM DO GD GP HT JM KN KY LC MF MQ MS PR SX TC TT VC VG VI'],
    ['South America','South America','AR BO BR CL CO EC FK GF GY PE PY SR UY VE'],
    ['Oceania','Australia & NZ','AU NF NZ'],
    ['Oceania','Melanesia','FJ NC PG SB VU'],
    ['Oceania','Micronesia','FM GU KI MH MP NR PW'],
    ['Oceania','Polynesia','AS CK NU PF PN TK TO TV WF WS'],
    ['Antarctica','Antarctica','AQ BV GS HM TF']
  ])for(const code of codes.split(' '))treeRegions.set(code,[continent,region]);
  const treeLimit=12,treePortLimit=3,treeGrowMs=850,treeSignalMs=2600;
  const treeFamilyLabel={matched:'FW',blocklists:'BL',ips:'IPS',dns:'DNS'};
  function treeGroups(d,limit=treeLimit){
    const groups=new Map();
    for(const p of nexusPeers(d)){
      if(!groups.has(p.code)){
        const [continent,region]=treeRegions.get(p.code)||['Other','Other'];
        groups.set(p.code,{code:p.code,label:p.label,continent,region,count:0,families:{}});
      }
      const g=groups.get(p.code);g.count++;
      const f=g.families[p.family]??={count:0,ports:new Map()};f.count++;
      if(p.port!==null&&Number(p.port)>0)f.ports.set(p.port,(f.ports.get(p.port)||0)+1);
    }
    const ordered=[...groups.values()].sort((a,b)=>b.count-a.count||a.code.localeCompare(b.code));
    const nodes=ordered.slice(0,Math.min(treeLimit,Math.max(0,limit))).map(g=>({...g,families:Object.fromEntries(Object.entries(g.families).map(([k,f])=>[k,{count:f.count,ports:[...f.ports].sort((a,b)=>b[1]-a[1]||Number(a[0])-Number(b[0])).slice(0,treePortLimit)}]))}));
    return {nodes,countries:ordered.length,omitted:ordered.slice(nodes.length).reduce((sum,g)=>sum+g.count,0)};
  }
  // Thermal memory is local to this display and selected source. Fresh
  // delivered observations refresh tips; a baseline may only restore records
  // at their original server-relative ages. Portless events retain family activity.
  const treeMemoryLimit=1024;
  function treeMemory(duration,capacity=treeMemoryLimit){
    const leaves=new Map(),slots=new Map();
    const prune=now=>{for(const [id,p] of leaves)if(now-p.last>=duration)leaves.delete(id);};
    function observe(peers,now){
      if(duration<=0)return;
      prune(now);
      for(const p of peers){
        const port=Number(p.port)>0?p.port:null,id='g:'+p.code+':'+p.family+(port===null?'':':'+port);
        const previous=leaves.get(id);
        // Insertion order represents last receipt; cap memory independently
        // of the number of countries, ports or events in the incoming stream.
        leaves.delete(id);leaves.set(id,{...p,port,last:now,count:(previous?.count??0)+1});
        if(leaves.size>capacity)leaves.delete(leaves.keys().next().value);
      }
    }
    function groups(now,limit=treeLimit){
      prune(now);
      const countries=new Map(),times=new Map(),activeFamilies=new Set();
      const touch=(id,last)=>times.set(id,Math.max(times.get(id)??-Infinity,last));
      for(const p of leaves.values()){
        if(!countries.has(p.code)){
          const [continent,region]=treeRegions.get(p.code)||['Other','Other'];
          countries.set(p.code,{code:p.code,label:p.label,continent,region,count:0,families:{}});
        }
        const g=countries.get(p.code),f=g.families[p.family]??={count:0,ports:[],portless:-Infinity};
        g.count+=p.count;f.count+=p.count;
        if(p.port===null)f.portless=Math.max(f.portless,p.last);else f.ports.push(p);
      }
      const ordered=[...countries.values()].sort((a,b)=>b.count-a.count||a.code.localeCompare(b.code));
      const nodes=ordered.slice(0,Math.min(treeLimit,Math.max(0,limit))),visible=new Set(nodes.map(g=>g.code));
      for(const g of ordered){
        const gid='g:'+g.code;
        for(const [family,f] of Object.entries(g.families)){
          const fid=gid+':'+family;activeFamilies.add(fid);
          // Keep the existing live tips in their slots until they expire.
          // New ports fill vacancies instead of making fading tips flicker.
          const byPort=new Map(f.ports.map(p=>[p.port,p]));
          const selected=(slots.get(fid)||[]).filter(port=>byPort.has(port));
          for(const p of [...f.ports].sort((a,b)=>b.last-a.last||b.count-a.count||Number(a.port)-Number(b.port))){
            if(selected.length>=treePortLimit)break;
            if(!selected.includes(p.port))selected.push(p.port);
          }
          slots.set(fid,selected);
          const recent=selected.map(port=>byPort.get(port));
          const last=Math.max(f.portless,...recent.map(p=>p.last));
          if(visible.has(g.code)&&Number.isFinite(last)){
            touch(fid,last);touch(gid,last);touch('r:'+g.continent+':'+g.region,last);touch('c:'+g.continent,last);touch('trunk',last);
          }
          if(visible.has(g.code))for(const p of recent)touch(fid+':'+p.port,p.last);
          g.families[family]={count:f.count,ports:recent.map(p=>[p.port,p.count])};
        }
      }
      for(const id of slots.keys())if(!activeFamilies.has(id))slots.delete(id);
      return {nodes,countries:ordered.length,omitted:ordered.slice(nodes.length).reduce((sum,g)=>sum+g.count,0),times};
    }
    function restore(peers,now,asOf,preserveSlots=false){
      leaves.clear();if(!preserveSlots)slots.clear();
      if(duration<=0||!Number.isFinite(asOf))return;
      // Server receipt stamps and its own snapshot clock avoid client clock
      // skew. No old or invalid/future timestamps are made "fresh" on resume.
      const recent=peers.filter(p=>Number.isFinite(p.stamp)&&p.stamp<=asOf&&asOf-p.stamp<duration).sort((a,b)=>a.stamp-b.stamp);
      for(const p of recent)observe([p],now-(asOf-p.stamp));
      prune(now);
    }
    return {observe,restore,groups,clear(){leaves.clear();slots.clear();}};
  }
  function treeAppearance(last,now,duration){
    const life=duration>0&&Number.isFinite(last)?Math.max(0,Math.min(1,1-(now-last)/duration)):1;
    // Keep tips visibly brown before they disappear; parents use precisely
    // the most recent visible child, so the final tip and parent fade together.
    const warmth=Math.max(0,Math.min(1,(life-.2)/.55)),opacity=Math.min(1,life/.22);
    return {life,warmth,opacity,width:.22+.78*life};
  }
  function treeSnapshotReference(d){
    const asOf=Date.parse(d.as_of),pausedAt=d.demo?.paused?Date.parse(d.demo.paused_at):NaN;
    return Number.isFinite(pausedAt)&&Number.isFinite(asOf)?Math.min(asOf,pausedAt):asOf;
  }
  function treeObservationClock(){
    let elapsed=0,previous=null;
    return {update(now,running){if(previous!==null)elapsed+=Math.max(0,now-previous);previous=running?Math.max(previous??now,now):null;return elapsed;},
      read:()=>elapsed,reset(){elapsed=0;previous=null;}};
  }
  // Stable, asymmetric growing space: geographic siblings share a sector,
  // while each country's family lanes reserve independent space for its tips.
  // Positions depend on keys rather than random values or a running simulation.
  function treeVariation(key){
    let h=2166136261;
    for(const c of key)h=Math.imul(h^c.charCodeAt(0),16777619);
    return ((h>>>0)%1001)/500-1;
  }
  function treeLayout(groups,width=1200){
    const sorted=[...groups].slice(0,treeLimit).sort((a,b)=>a.continent.localeCompare(b.continent)||a.region.localeCompare(b.region)||a.code.localeCompare(b.code));
    const weights=sorted.map(g=>Math.max(1,Object.keys(g.families).length)),total=weights.reduce((a,b)=>a+b,0)||1;
    // At high density expand the logical canvas rather than overlap port faces.
    width=Math.max(width,50+total*44);
    const nodes=[],edges=[],byID=new Map(),add=(id,parent,x,y,kind,label,count,codes=[],extra={})=>{
      const n={id,parent,x,y,kind,label,count,codes,...extra};nodes.push(n);byID.set(id,n);return n;
    };
    add('root',null,width/2,648,'root','',0);
    add('dns','root',width/2+Math.min(width*.37,360),605,'dns','Local DNS',0);
    if(sorted.length)add('trunk','root',width/2+treeVariation('trunk')*20,570,'trunk','',sorted.reduce((sum,g)=>sum+(g.visualCount??g.count),0),sorted.map(g=>g.code));
    let x=25;
    for(let i=0;i<sorted.length;i++){
      const g=sorted[i],span=(width-50)*weights[i]/total,mid=x+span/2,region='r:'+g.continent+':'+g.region,continent='c:'+g.continent;
      if(!byID.has(continent))add(continent,'trunk',mid,492+treeVariation(continent)*22,'continent',g.continent,0,[]);
      if(!byID.has(region))add(region,continent,mid,399+treeVariation(region)*18,'region',g.region,0,[]);
      for(const id of [continent,region]){
        const n=byID.get(id);n.x=(n.x*n.codes.length+mid)/(n.codes.length+1);n.codes.push(g.code);n.count+=g.count;
        n.visualCount=(n.visualCount||0)+(g.visualCount??g.count);n.span=(n.span||0)+span;
      }
      const cy=272+treeVariation(g.code)*31,cx=mid+treeVariation('x:'+g.code)*Math.min(22,Math.max(0,span/2-29));
      const radius=Math.min(27,span/2-5,13+Math.sqrt(g.visualCount??g.count)*1.25);
      const country=add('g:'+g.code,region,cx,cy,'country',g.label,g.count,[g.code],{code:g.code,span,radius,visualCount:g.visualCount??g.count});
      const families=Object.keys(treeFamilyLabel).filter(f=>f!=='dns'&&g.families[f]);
      const lane=span/Math.max(1,families.length);
      families.forEach((f,j)=>{
        const id=country.id+':'+f,fx=x+lane*(j+.5),fy=cy-91+treeVariation(id)*11;
        const family=add(id,country.id,fx,fy,'family',treeFamilyLabel[f],g.families[f].count,[g.code],{family:f,visualCount:g.families[f].visualCount??g.families[f].count});
        const ports=g.families[f].ports,spread=Math.min(36,lane/2-16);
        ports.forEach(([port,count],k)=>{
          // Wide lanes fan into a crown; narrow lanes stagger the tips so
          // neighbouring country/family faces cannot collide.
          const side=ports.length===1?treeVariation(id+':'+port):k===0?-1:k===1?1:0;
          const px=fx+side*spread;
          const py=lane>=94?fy-46-(k===2?36:0)-Math.abs(treeVariation(id+':'+port))*12:fy-39-k*31;
          add(family.id+':'+port,family.id,px,py,'port',port,count,[g.code],{family:f,bend:lane<94&&k>0?(k===1?1:-1)*Math.min(22,lane/2-2):0});
        });
      });
      x+=span;
    }
    for(const n of nodes)if(n.parent){
      const p=byID.get(n.parent),dy=n.y-p.y,dx=n.x-p.x;
      // The first control follows the branch's ascent; lean into the
      // destination without forcing every limb into the same S curve.
      const lean=treeVariation(n.id),bend=n.bend??lean*Math.min(22,Math.abs(dy)*.19);
      const curve=[[p.x,p.y],[p.x+dx*.22+bend,p.y+dy*.57],[n.x-dx*.13+bend,n.y-dy*.27],[n.x,n.y]];
      const segment='C'+curve.slice(1).map(pt=>pt.join(' ')).join(' ');
      const count=n.visualCount??n.count;
      const caps={trunk:20,continent:13,region:8,country:6,family:4,port:2.1,dns:1.6};
      const base=Math.min(caps[n.kind],Math.max(n.kind==='trunk'?8:1.1,1+Math.sqrt(count)*.85));
      edges.push({id:n.id,codes:n.codes,kind:n.kind,count,curve,base,d:`M${p.x} ${p.y} ${segment}`,segment});
    }
    return {nodes,edges,width};
  }
  // Sample the cubic centreline into a bounded tapered ribbon. Signals use
  // the exact same centreline, so they follow the branch as it changes.
  function treeRibbon(edge,progress=1,vigor=1){
    if(progress<=0||vigor<=0)return '';
    const [a,b,c,d]=edge.curve,left=[],right=[];
    for(let i=0;i<=16;i++){
      const t=progress*i/16,u=1-t;
      const x=u*u*u*a[0]+3*u*u*t*b[0]+3*u*t*t*c[0]+t*t*t*d[0];
      const y=u*u*u*a[1]+3*u*u*t*b[1]+3*u*t*t*c[1]+t*t*t*d[1];
      const dx=3*u*u*(b[0]-a[0])+6*u*t*(c[0]-b[0])+3*t*t*(d[0]-c[0]);
      const dy=3*u*u*(b[1]-a[1])+6*u*t*(c[1]-b[1])+3*t*t*(d[1]-c[1]);
      const length=Math.hypot(dx,dy)||1;
      const half=edge.base*(.32+.68*(1-t))*(.2+.8*vigor)/2;
      left.push([x-dy/length*half,y+dx/length*half]);
      right.push([x+dy/length*half,y-dx/length*half]);
    }
    return 'M'+left.concat(right.reverse()).map(pt=>pt.map(v=>v.toFixed(2)).join(' ')).join('L')+'Z';
  }
  function treeRoute(layout,peer){
    const id=peer.family==='dns'?'dns':'g:'+peer.code+':'+peer.family;
    const byID=new Map(layout.nodes.map(n=>[n.id,n])),edges=new Map(layout.edges.map(e=>[e.id,e]));
    let n=byID.get(id+':'+peer.port)||byID.get(id);
    if(!n)return '';
    const route=[];
    while(n.parent){const edge=edges.get(n.id);if(!edge)return '';route.unshift(edge.segment);n=byID.get(n.parent);}
    return 'M'+n.x+' '+n.y+' '+route.join(' ');
  }
  // Discrete, bounded packing in the existing 1000 x 700 orbit. Countries
  // have priority over satellites; neither labels nor nodes may overlap.
  const nexusName=(code,label)=>({US:'United States',GB:'United Kingdom',RU:'Russia',KR:'South Korea',KP:'North Korea',TW:'Taiwan',CZ:'Czechia',VN:'Vietnam'}[code]||label);
  const nexusDisplayName=label=>label.length>18?label.slice(0,17)+'…':label;
  const nexusBox=(x,y,w,h)=>({left:x-w/2,right:x+w/2,top:y-h/2,bottom:y+h/2});
  const nexusOverlap=(a,b)=>Math.max(0,Math.min(a.right,b.right)-Math.max(a.left,b.left))*Math.max(0,Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top));
  const nexusPortBox=(p,s)=>nexusBox(p.x+s.x,p.y+s.y,2*s.r+6,2*s.r+6);
  function nexusBoxes(p){
    const scale=p.scale??1,labelWidth=Math.max(36,Array.from(nexusDisplayName(p.label)).length*8.4)*scale;
    return [nexusBox(p.x,p.y,2*p.r+6,2*p.r+6),
      nexusBox(p.x,p.y+p.r+10*scale,labelWidth+6,18*scale),
      nexusBox(p.x,p.y+p.r+25*scale,40*scale,16*scale),
      ...p.satellites.map(s=>nexusPortBox(p,s))];
  }
  // A small fixed spatial grid bounds collision probes even in dense views.
  function nexusSpace(geometry=nexusDefaultGeometry){
    const cells=new Map(),cell=48;
    function keys(b){
      const ids=[];
      for(let x=Math.floor(b.left/cell);x<=Math.floor(b.right/cell);x++)
        for(let y=Math.floor(b.top/cell);y<=Math.floor(b.bottom/cell);y++)ids.push(x+','+y);
      return ids;
    }
    function fits(b){
      if(b.left<geometry.left||b.right>geometry.right||b.top<8||b.bottom>692)return false;
      const x=Math.max(b.left,Math.min(500,b.right)),y=Math.max(b.top,Math.min(350,b.bottom));
      if(Math.hypot(x-500,y-350)<128)return false;
      for(const id of keys(b))for(const other of cells.get(id)||[])if(nexusOverlap(b,other)>0)return false;
      return true;
    }
    function add(b,spokeOwner){if(spokeOwner!==undefined)b.spokeOwner=spokeOwner;for(const id of keys(b)){if(!cells.has(id))cells.set(id,[]);cells.get(id).push(b);}}
    // Avoid placing a satellite whose spoke would run through another
    // country's bubble or any label. Own satellites can share a spoke;
    // render all spokes behind the satellite faces.
    function clearSpoke(p,s){
      const x=p.x,y=p.y,dx=s.x,dy=s.y;
      const bounds={left:Math.min(x,x+dx),right:Math.max(x,x+dx),top:Math.min(y,y+dy),bottom:Math.max(y,y+dy)};
      for(const id of keys(bounds))for(const b of cells.get(id)||[]){
        if(b.spokeOwner===p.code)continue;
        let lo=0,hi=1;
        for(const [origin,delta,min,max] of [[x,dx,b.left,b.right],[y,dy,b.top,b.bottom]]){
          if(Math.abs(delta)<.00001){if(origin<min||origin>max){lo=2;break;}continue;}
          const a=(min-origin)/delta,c=(max-origin)/delta;
          lo=Math.max(lo,Math.min(a,c));hi=Math.min(hi,Math.max(a,c));
        }
        if(lo<=hi)return false;
      }
      return true;
    }
    return {fits,add,clearSpoke};
  }
  // Every anchor follows the same phase on an ellipse. Its local boxes keep
  // their screen orientation. Test the complete sweep, not just frame zero.
  const nexusClearance=112,nexusTurnMs=360000;
  // Expand in SVG units, rather than stretching circles or glyphs. Quantize
  // widths to avoid rebuilding the packing for every pixel of a resize.
  function nexusViewWidth(width,height){
    return width>0&&height>0?Math.max(1000,Math.min(1500,Math.floor(width/height*700/25)*25)):1000;
  }
  function nexusGeometry(width=1000){
    const extra=(width-1000)/2;
    return {width,left:8-extra,right:992+extra,rx:402+extra,ry:274};
  }
  const nexusDefaultGeometry=nexusGeometry();
  function nexusResizeGeometry(svg){return nexusGeometry(nexusViewWidth(svg.clientWidth,svg.clientHeight));}
  function nexusOrbitPoint(p,phase,geometry=nexusDefaultGeometry){
    const c=Math.cos(phase),s=Math.sin(phase),x=(p.x-500)/geometry.rx,y=(p.y-350)/geometry.ry;
    return {x:500+geometry.rx*(x*c-y*s),y:350+geometry.ry*(x*s+y*c)};
  }
  // Keep the cadence anchored to the refresh timeline rather than the last
  // paint: small rAF timing variations must not skip a whole 60 Hz frame.
  // Limit higher-refresh displays to about 60 paints per second.
  const nexusPaintInterval=1000/60;
  function nexusPaintDeadline(now,next){
    if(next===null)return now+nexusPaintInterval;
    if(now<next-2)return null;
    return next+nexusPaintInterval*Math.max(1,Math.floor((now-next)/nexusPaintInterval)+1);
  }
  const nexusTransform=({x,y})=>`translate(${x} ${y})`;
  // One label model feeds both the accessible SVG and the optional raster layer.
  function nexusLabels(p){
    const scale=p.scale??1,make=(kind,text,y,size,dx=0,dy=0)=>({kind,text:String(text),y:y*scale,size:size*scale,dx,dy});
    const name=make('country-label',nexusDisplayName(p.label),15,14,0,p.r);
    const count=make('country-count',p.count.toLocaleString(),30,13,0,p.r);
    return [name,count,...p.ports.map(([port],i)=>{
      const {x,y}=p.satellites[i];return make('port-label',port,3,9,x,y);
    })];
  }
  // Match SVG's default xMidYMid meet, including letterboxing and a wider
  // viewBox. Bound the overlay even on large high-DPI screens.
  function nexusLabelViewport(cssWidth,cssHeight,viewWidth,dpr=1){
    if(!(cssWidth>0&&cssHeight>0&&viewWidth>0))return null;
    const ratio=Math.min(Math.max(1,dpr||1),2,Math.sqrt(4e6/(cssWidth*cssHeight)),4096/cssWidth,4096/cssHeight);
    const width=Math.max(1,Math.floor(cssWidth*ratio)),height=Math.max(1,Math.floor(cssHeight*ratio));
    const scale=Math.min(cssWidth/viewWidth,cssHeight/700),rx=width/cssWidth,ry=height/cssHeight;
    return {width,height,sx:scale*rx,sy:scale*ry,
      tx:(cssWidth/2-500*scale)*rx,ty:(cssHeight/2-350*scale)*ry,
      rasterScale:Math.min(4,Math.max(3,Math.ceil(scale*ratio*1.5)))};
  }
  // Paint glyphs once at several times their nominal SVG resolution, then
  // translate those pixels with fractional coordinates, not moving font runs.
  // No data URLs, DOM images, external resources or additional frame loop.
  function nexusLabelRenderer(canvas,createCanvas){
    let ctx=null,cache=new Map(),groups=[],viewport=null;
    try{ctx=canvas.getContext('2d');}catch{}
    function reset(){cache.clear();groups=[];viewport=null;}
    function prepare(positions,view,palette){
      if(!ctx||ctx.isContextLost?.()||!view||!palette?.family||!palette.weight||!palette.text||!palette.muted||!positions.length){reset();return false;}
      const next=new Map(),entries=[];
      let pixels=0;
      try{
        for(const p of positions){
          const labels=[];
          for(const label of nexusLabels(p)){
            const font=palette.weight+' '+label.size+'px '+palette.family,color=label.kind==='country-count'?palette.muted:palette.text,
              key=JSON.stringify([label.text,font,color,view.rasterScale]);
            let tile=next.get(key)??cache.get(key);
            if(!tile){
              const image=createCanvas(),c=image.getContext('2d');
              if(!c)throw new Error('Canvas text unavailable');
              c.font=font;c.textAlign='center';c.textBaseline='alphabetic';
              const scale=view.rasterScale,metrics=c.measureText(label.text),
                half=Math.ceil(Math.max(metrics.width/2,metrics.actualBoundingBoxLeft??0,metrics.actualBoundingBoxRight??0)+3),
                top=Math.ceil(Math.max(label.size*1.3,metrics.actualBoundingBoxAscent??0)+3),
                bottom=Math.ceil(Math.max(label.size*.6,metrics.actualBoundingBoxDescent??0)+3);
              if(half*2*scale>1024||(top+bottom)*scale>256)throw new Error('Label exceeds raster bounds');
              image.width=half*2*scale;image.height=(top+bottom)*scale;
              c.setTransform(scale,0,0,scale,0,0);c.font=font;c.fillStyle=color;c.textAlign='center';c.textBaseline='alphabetic';
              c.fillText(label.text,half,top);
              tile={image,half,top,width:half*2,height:top+bottom,pixels:image.width*image.height};
            }
            if(!next.has(key)){pixels+=tile.pixels;if(next.size>=nexusLimit*(2+nexusPortLimit)||pixels>4e6)throw new Error('Label cache exceeds bounds');next.set(key,tile);}
            labels.push({...label,tile});
          }
          entries.push({p,labels});
        }
        if(canvas.width!==view.width)canvas.width=view.width;
        if(canvas.height!==view.height)canvas.height=view.height;
      }catch{reset();return false;}
      // Retain only glyphs involved in the new visible snapshot.
      cache=next;groups=entries;viewport=view;return true;
    }
    function paint(phase,geometry){
      if(!ctx||ctx.isContextLost?.()||!viewport)return false;
      try{
        const {width,height,sx,sy,tx,ty}=viewport;
        ctx.setTransform(1,0,0,1,0,0);ctx.clearRect(0,0,width,height);
        ctx.setTransform(sx,0,0,sy,tx,ty);ctx.imageSmoothingEnabled=true;
        for(const {p,labels} of groups){
          const point=nexusOrbitPoint(p,phase,geometry);
          for(const {dx,dy,y,tile} of labels)ctx.drawImage(tile.image,point.x+dx-tile.half,point.y+dy+y-tile.top,tile.width,tile.height);
        }
        return true;
      }catch{reset();return false;}
    }
    if(canvas.addEventListener)canvas.addEventListener('contextlost',()=>reset());
    return {prepare,paint,reset};
  }
  function nexusSweepBox(b,p){
    return {p,left:b.left-p.x,right:b.right-p.x,top:b.top-p.y,bottom:b.bottom-p.y};
  }
  function nexusEllipseHits(d2,l,r,t,b,geometry){
    const nearest=(a,z)=>a>0?a:z<0?z:0;
    const min=(nearest(l,r)/geometry.rx)**2+(nearest(t,b)/geometry.ry)**2;
    const max=(Math.max(Math.abs(l),Math.abs(r))/geometry.rx)**2+(Math.max(Math.abs(t),Math.abs(b))/geometry.ry)**2;
    return d2>=min&&d2<=max;
  }
  function nexusOrbitSpace(geometry){
    const occupied=[];
    function fits(b,p){
      const a=nexusSweepBox(b,p),x=(p.x-500)/geometry.rx,y=(p.y-350)/geometry.ry,d=Math.hypot(x,y);
      if(500-geometry.rx*d+a.left<geometry.left||500+geometry.rx*d+a.right>geometry.right||
         350-geometry.ry*d+a.top<8||350+geometry.ry*d+a.bottom>692)return false;
      // The central circle is contained in this normalized ellipse; keeping
      // the box outside it guarantees clearance at all angles.
      const offset=Math.hypot(Math.max(Math.abs(a.left),Math.abs(a.right))/geometry.rx,
        Math.max(Math.abs(a.top),Math.abs(a.bottom))/geometry.ry);
      if(d-offset<nexusClearance/geometry.ry)return false;
      for(const q of occupied){
        if(p.code===q.p.code){
          if(a.left<q.right&&a.right>q.left&&a.top<q.bottom&&a.bottom>q.top)return false;
          continue;
        }
        const dx=(p.x-q.p.x)/geometry.rx,dy=(p.y-q.p.y)/geometry.ry;
        if(nexusEllipseHits(dx*dx+dy*dy,q.left-a.right,q.right-a.left,q.top-a.bottom,q.bottom-a.top,geometry))return false;
      }
      return true;
    }
    function add(b,p){occupied.push(nexusSweepBox(b,p));}
    return {fits,add,clearSpoke:()=>true};
  }
  // Ports may select new slots as the orbit turns. Reserve their complete
  // next short sweep, with a conservative sub-pixel curvature margin.
  const nexusPortWindowMs=1200,nexusPortHorizon=1600;
  function nexusWindowSpace(phase,geometry){
    const occupied=[],end=phase+nexusPortHorizon/nexusTurnMs*2*Math.PI;
    function project(b,p){
      const a=nexusOrbitPoint(p,phase,geometry),z=nexusOrbitPoint(p,end,geometry),local=nexusSweepBox(b,p);
      return {...local,x:a.x,y:a.y,dx:z.x-a.x,dy:z.y-a.y};
    }
    function fits(b,p){
      const a=project(b,p),pad=Math.max(.35,geometry.rx*1.04*((end-phase)**2)/8+.15);
      const l=a.x+Math.min(0,a.dx)+a.left-pad,r=a.x+Math.max(0,a.dx)+a.right+pad,
        t=a.y+Math.min(0,a.dy)+a.top-pad,z=a.y+Math.max(0,a.dy)+a.bottom+pad;
      if(l<geometry.left||r>geometry.right||t<8||z>692||Math.hypot(Math.max(l,Math.min(500,r))-500,Math.max(t,Math.min(350,z))-350)<nexusClearance)return false;
      for(const q of occupied){
        let lo=0,hi=1;
        for(const [origin,delta,min,max] of [[a.x-q.x,a.dx-q.dx,q.left-a.right-2*pad,q.right-a.left+2*pad],
          [a.y-q.y,a.dy-q.dy,q.top-a.bottom-2*pad,q.bottom-a.top+2*pad]]){
          if(Math.abs(delta)<.00001){if(origin<min||origin>max){lo=2;break;}continue;}
          const u=(min-origin)/delta,v=(max-origin)/delta;lo=Math.max(lo,Math.min(u,v));hi=Math.min(hi,Math.max(u,v));
        }
        if(lo<=hi)return false;
      }
      return true;
    }
    return {fits,add:(b,p)=>occupied.push(project(b,p))};
  }
  const nexusAngleDistance=(a,b)=>Math.atan2(Math.sin(a-b),Math.cos(a-b));
  const nexusPortRadius=(count,max)=>max<=1?14:13+2*Math.round(2*Math.sqrt(count/max));
  function nexusLayout(groups,previous=[],rotating=false,scaleOverride,phase=0,geometry=nexusDefaultGeometry){
    const bounded=groups.slice(0,nexusLimit),n=bounded.length;
    if(!n)return [];
    const max=Math.max(...bounded.map(g=>g.count),1),base=n>24?15:n>16?17:n>9?19:25,scale=scaleOverride??(previous.size===n&&previous.rotating===rotating?previous.scale:undefined)??(rotating?(n>24?.72:n>16?.82:n>9?.90:1):1);
    const items=bounded.map(g=>({...g,r:Math.round((base+2*Math.round((n>24?14:n>16?18:n>9?22:24)*Math.sqrt(g.count/max)/2))*scale),
      portMax:Math.max(1,...g.ports.map(([,count])=>count))}));
    const byCode=new Map(items.map(g=>[g.code,g]));
    const shape=JSON.stringify([geometry.width,rotating,rotating?phase:0,items.map(g=>[g.code,g.label,g.r,scale,g.ports.map(([port,count])=>[port,nexusPortRadius(count,g.portMax)])])]);
    // Reuse the entire packing when only displayed counts have changed.
    // The non-enumerable signature belongs to this snapshot, not global state.
    function packed(positions){Object.defineProperties(positions,{shape:{value:shape},scale:{value:scale},size:{value:n},rotating:{value:rotating},width:{value:geometry.width}});return positions;}
    if(previous.shape===shape)return packed(previous.map(p=>{
      const g=byCode.get(p.code),counts=new Map(g.ports);
      return {...p,count:g.count,ports:p.ports.map(([port])=>[port,counts.get(port)])};
    }));
    const old=new Map(previous.map(p=>[p.code,p])),space=nexusSpace(geometry),sweep=rotating?nexusOrbitSpace(geometry):null,placed=[];
    const fits=(b,p)=>sweep?sweep.fits(b,p):space.fits(b);
    const add=(b,p,owner)=>sweep?sweep.add(b,p):space.add(b,owner);
    // The outer orbit handles the first sixteen countries. Further countries
    // prefer the gaps of an inner orbit. Both may use the whole annular area.
    const outer=Math.min(n,16),inner=n-outer;
    // Place established country anchors before newcomers. A rank change or
    // new record should not evict an otherwise clear existing cluster.
    const order=items.map((g,i)=>({g,i}));
    const priorOrder=new Map(previous.map((p,i)=>[p.code,i]));
    if(rotating)order.sort((a,b)=>(priorOrder.get(a.g.code)??nexusLimit)-(priorOrder.get(b.g.code)??nexusLimit));
    for(const {g,i} of order){
      const {r}=g;
      const prior=old.get(g.code);
      const want=i<outer?-Math.PI/2+i*2*Math.PI/outer:-Math.PI/2+(i-outer+.5)*2*Math.PI/inner;
      // Vary preferred radii substantially instead of lining countries up on
      // one ellipse. Busy clusters get a modest outward bias for their ports.
      // Actual radii still depend on full-sweep collision and edge clearance.
      const depth=i<outer?.70+.18*Math.sin(i*2.4)+.075*Math.sqrt(g.count/max):.58+.09*Math.sin(i*2.4);
      const make=(angle,depth)=>({code:g.code,label:g.label,count:g.count,r,scale,angle,depth,x:500+Math.cos(angle)*geometry.rx*depth,y:350+Math.sin(angle)*geometry.ry*depth,ports:[],satellites:[]});
      let p=null;
      // Preserve previously clear locations, regardless of count/order changes.
      if(prior){
        const candidate=make(prior.angle,prior.depth);
        if(previous.width===geometry.width){candidate.x=prior.x;candidate.y=prior.y;}
        if(nexusBoxes(candidate).every(b=>fits(b,candidate)))p=candidate;
      }
      if(!p){
        const candidates=[];
        for(const d of [depth,.48,.56,.64,.72,.80,.88,.96,1.04]){
          for(let a=0;a<64;a++){
            const angle=want+a*Math.PI/32,choice=make(angle,d);
            const cost=Math.abs(nexusAngleDistance(angle,want))*125+Math.abs(d-depth)*185+
              (prior?Math.hypot(choice.x-prior.x,choice.y-prior.y)*.18:0);
            candidates.push({choice,cost});
          }
        }
        candidates.sort((a,b)=>a.cost-b.cost);
        // Prefer breathing space for ports; fall back to the real node footprint.
        for(const pad of rotating?[4,0]:[12,0]){
          for(const {choice} of candidates){
            const boxes=nexusBoxes(choice);
            if(boxes.every(b=>fits({left:b.left-pad,right:b.right+pad,top:b.top-pad,bottom:b.bottom+pad},choice))){p=choice;break;}
          }
          if(p)break;
        }
      }
      // Never overlap to force a country into a full orbit. The scope reports
      // any excluded country records, including groups above the safety limit.
      if(p){placed.push(p);nexusBoxes(p).forEach((b,j)=>add(b,p,j===0?p.code:undefined));}
    }
    if(rotating&&placed.length<n&&scale>.72)return nexusLayout(groups,previous,true,Math.max(.72,Math.round((scale-.09)*100)/100),phase,geometry);
    const portSpace=rotating?nexusWindowSpace(phase,geometry):null;
    if(portSpace)for(const p of placed)for(const b of nexusBoxes(p))portSpace.add(b,p);
    const placedPorts=new Map(placed.map(p=>[p.code,new Set()]));
    const portFits=(p,s)=>{
      const distance=Math.hypot(s.x,s.y);
      return distance>=p.r+s.r+7&&s.y/distance<=.48&&(portSpace?portSpace.fits(nexusPortBox(p,s),p):fits(nexusPortBox(p,s),p)&&space.clearSpoke(p,s));
    };
    function addPort(p,entry,s){
      p.ports.push(entry);p.satellites.push(s);placedPorts.get(p.code).add(entry[0]);
      if(portSpace)portSpace.add(nexusPortBox(p,s),p);else add(nexusPortBox(p,s),p,p.code);
    }
    // Reserve all still-clear existing satellites before allocating any new
    // ones. Otherwise a single moved port can displace an entire chain of
    // already visible neighbors every rolling window.
    if(rotating)for(const p of placed){
      const g=byCode.get(p.code),prior=old.get(p.code);if(!prior)continue;
      const current=new Map(g.ports);
      for(const [j,[port]] of prior.ports.entries()){
        const count=current.get(port);if(count===undefined||!prior.satellites[j])continue;
        const s={...prior.satellites[j],r:Math.round(nexusPortRadius(count,g.portMax)*scale)};
        if(portFits(p,s))addPort(p,[port,count],s);
      }
    }
    // Round-robin allocation gives each country a chance at its highest-ranked
    // observed port before spending space on another country's lower ranks.
    for(let i=0;i<nexusPortLimit;i++){
      for(const p of placed){
        const g=byCode.get(p.code),entry=g.ports[i];if(!entry||placedPorts.get(p.code).has(entry[0]))continue;
        const radius=Math.round(nexusPortRadius(entry[1],g.portMax)*scale),prior=old.get(p.code);
        const candidates=[];
        const same=prior?.ports.findIndex(([port])=>port===entry[0]);
        if(same>=0&&prior.satellites[same])candidates.push({...prior.satellites[same],r:radius});
        if(prior?.satellites[i]&&same!==i)candidates.push({...prior.satellites[i],r:radius});
        const point=rotating?nexusOrbitPoint(p,phase,geometry):p,outward=Math.atan2(point.y-350,point.x-500);
        // Try the close ring before the wider ring. Skip the downward label
        // sector so port spokes do not run through the name and count.
        for(const distance of [p.r+radius+13*scale,p.r+radius+39*scale,p.r+radius+61*scale]){
          for(let j=0;j<32;j++){
            const angle=outward+(j%2?1:-1)*Math.ceil(j/2)*Math.PI/16;
            if(Math.sin(angle)>.48)continue;
            candidates.push({x:Math.cos(angle)*distance,y:Math.sin(angle)*distance,r:radius});
          }
        }
        const s=candidates.find(s=>portFits(p,s));
        if(s)addPort(p,entry,s);
      }
    }
    return packed(placed);
  }
  // Draw actual quadratic sub-curves rather than relying on normalized SVG
  // dash offsets; the same geometry serves both the heartbeat and event light.
  const nexusTrailProfile=[[.10,1.15],[.29,1.7],[.64,2.4],[1,3.3],[.64,2.4],[.29,1.7],[.10,1.15]];
  const nexusSignalMs=2100;
  function nexusCurve(p){
    const dx=500-p.x,dy=350-p.y,len=Math.hypot(dx,dy),ux=dx/len,uy=dy/len;
    const a=[p.x+ux*(p.r+2),p.y+uy*(p.r+2)],b=[500-ux*67,350-uy*67];
    return {a,b,mid:[(a[0]+b[0])/2-uy*20,(a[1]+b[1])/2+ux*20]};
  }
  const nexusPath=({a,b,mid})=>{const pair=v=>v.map(x=>x.toFixed(3)).join(' ');return `M${pair(a)} Q${pair(mid)} ${pair(b)}`;};
  function nexusSegment({a,b,mid},start,end){
    const t=Math.max(0,start),u=Math.min(1,end);
    if(u-t<.000001)return '';
    const at=v=>a.map((x,i)=>(1-v)**2*x+2*v*(1-v)*mid[i]+v*v*b[i]);
    const p=at(t),q=at(u),m=p.map((x,i)=>x+(u-t)*((1-t)*(mid[i]-a[i])+t*(b[i]-mid[i])));
    const pair=v=>v.map(x=>x.toFixed(3)).join(' ');
    return `M${pair(p)} Q${pair(m)} ${pair(q)}`;
  }
  function nexusLightSegments(curve,progress,profile,length){
    const step=length/profile.length;
    return profile.map((_,i)=>nexusSegment(curve,progress+(i-profile.length/2)*step,progress+(i+1-profile.length/2)*step));
  }
  function nexusHeartbeat(code,ms){
    const seed=code.charCodeAt(0)*31+code.charCodeAt(1),period=7400+(seed%3200);
    const t=((ms+seed*137)%period)/period;
    return .1+.8*(1-Math.abs(2*t-1));
  }
  function writeStatusLines(id,label,value){
    const node=el(id);
    if(node.children.length===2&&node.firstElementChild.className==='status-label'&&node.lastElementChild.className==='status-value'){
      if(node.firstElementChild.textContent!==label)node.firstElementChild.textContent=label;
      if(node.lastElementChild.textContent!==value)node.lastElementChild.textContent=value;
      return;
    }
    const head=document.createElement('span'),tail=document.createElement('span');
    head.className='status-label';
    tail.className='status-value';
    head.textContent=label;
    tail.textContent=value;
    node.replaceChildren(head,tail);
  }
  // Reconcile only the currently displayed, bounded rows. Duplicate display
  // keys consume separate existing nodes; this never deduplicates records.
  const childKeys=new WeakMap();
  function reconcileChildren(parent,items,keyOf,create,update){
    const available=new Map(),old=Array.from(parent.children);
    for(const node of old){const key=childKeys.get(node);if(!available.has(key))available.set(key,[]);available.get(key).push(node);}
    const wanted=items.map((item,i)=>{
      const key=keyOf(item,i),node=available.get(key)?.shift()||create(item,i);
      childKeys.set(node,key);update(node,item,i);return node;
    });
    const keep=new Set(wanted);
    for(const node of old)if(!keep.has(node))node.remove();
    let cursor=parent.firstElementChild;
    for(const node of wanted){if(node!==cursor)parent.insertBefore(node,cursor);cursor=node.nextElementSibling;}
  }
  function setText(node,value){
    value=String(value);
    if(node.textContent===value)return;
    if(node.childNodes.length===1&&node.firstChild.nodeType===3)node.firstChild.data=value;
    else node.textContent=value;
  }
  function setAttr(node,name,value){value=String(value);if(node.getAttribute(name)!==value)node.setAttribute(name,value);}
  const styleValues=new WeakMap();
  function setStyle(node,name,value){
    let values=styleValues.get(node);if(!values){values=new Map();styleValues.set(node,values);}
    if(values.get(name)!==value){node.style.setProperty(name,value);values.set(name,value);}
  }
  const countryLabels=new WeakMap();
  function setCountryLabel(node,code,label){
    const flag=countryFlag(code),previous=countryLabels.get(node);
    if(previous?.flag===flag){if(previous.text.data!==label)previous.text.data=label;}
    else{
      const text=document.createTextNode(label);
      if(flag){
        const marker=document.createElementNS('http://www.w3.org/2000/svg','svg');
        marker.setAttribute('class','country-flag');marker.setAttribute('aria-hidden','true');marker.setAttribute('focusable','false');
        const use=document.createElementNS('http://www.w3.org/2000/svg','use');
        use.setAttribute('href',flag);use.setAttribute('width','100%');use.setAttribute('height','100%');marker.append(use);
        node.replaceChildren(marker,' ',text);
      }else node.replaceChildren(text);
      countryLabels.set(node,{flag,text});
    }
    if(node.title!==label)node.title=label;
  }
  function sentinelMetricIcons(){
    const icons={
      received:'<path d="M3 5H21M3 12H21M3 19H21"/><path d="M6 8.5H8.5M6 15.5H8.5M15.5 8.5H18M12.5 15.5H18"/>',
      matched:'<path d="M12 2L19 6V12Q19 18 12 22Q5 18 5 12V6Z"/><path d="M12 7V13M12 17V17.5"/>',
      blocklists:'<path d="M4 7H20M4 12H20M4 17H16"/><path d="M17 15L20 18M20 15L17 18"/>',
      ips:'<path d="M12 2V7M12 17V22M2 12H7M17 12H22"/><path d="M8 8H16V16H8Z"/><path d="M12 9.5V14.5M9.5 12H14.5"/>',
      dns:'<path d="M5 7Q5 3 12 3Q19 3 19 7Q19 11 12 11Q5 11 5 7Z"/><path d="M5 7V17Q5 21 12 21Q19 21 19 17V7"/><path d="M9 15H15"/>'
    };
    Object.entries(icons).forEach(([key,markup])=>{const icon=el('metric-'+key)?.querySelector('.metric-icon');if(icon)icon.innerHTML=markup;});
  }
  function sentinelLegendGlyphs(){
    const entries=[
      ['DROP_INPUT','firewall'],
      ['DROP_HOSTILE','hostile'],
      ['DROP_FORWARD','forward'],
      ['IPS alerts','ips'],
      ['Blocklists','blocklists'],
      ['DNS (local rule hit)','dns'],
      ['Destination','destination']
    ];
    document.querySelectorAll('.map-legend span').forEach((node,index)=>{
      const item=entries[index];if(!item)return;
      node.innerHTML='';
      const glyph=document.createElement('i');glyph.className='legend-glyph legend-'+item[1];glyph.setAttribute('aria-hidden','true');
      if(item[1]==='destination')glyph.innerHTML='<svg viewBox="-12 -12 24 26" focusable="false"><path d="M0 -11L9 -6V1Q8 8 0 12Q-8 8 -9 1V-6Z M-3 1L-1 4 4 -2"/></svg>';
      const label=document.createElement('span');label.textContent=item[0];
      node.append(glyph,label);
    });
  }
  function activitySeries(report){
    const buckets=report?.buckets||[],duration=buckets.length?report.requested_seconds/buckets.length:0;
    return protectionFields.map(f=>({family:f,points:buckets.map(b=>{
      const observed=b[coverageField(f)],valid=Number.isSafeInteger(b[f])&&b[f]>=0&&observed>0&&observed<=duration;
      return {start:b.start,count:valid?b[f]:null,observed:valid?observed:0,full:valid&&observed===duration};
    })}));
  }
  // A common count scale; no interpolated extrema or connection across
  // missing/partial buckets. Cubic controls stay within adjacent values.
  function useMinimalSessionCounter(total,session){
    // Keep the period node available to activity.js; only the live session
    // counter is visible in Minimal. Both writers retain their own DOM IDs.
    total.hidden=true;total.after(session);
  }
  function forestFeedLimit(height,rowHeight){
    return rowHeight>0?Math.max(1,Math.min(12,Math.floor(height/rowHeight))):12;
  }
  function minimalActivityPaths(report,independent=false){
    const series=activitySeries(report),length=series[0].points.length;
    const commonPeak=Math.max(1,...series.flatMap(s=>s.points.filter(p=>p.full).map(p=>p.count)));
    const x=i=>12+976*(i+.5)/Math.max(1,length);
    return series.map(({family,points})=>{
      const peak=independent?Math.max(1,...points.filter(p=>p.count!==null).map(p=>p.count)):commonPeak,y=n=>91-82*n/peak;
      const runs=[],partial=[];let run=[];
      for(let i=0;i<points.length;i++){
        const p=points[i];
        if(p.full)run.push([x(i),y(p.count)]);
        else {
          if(run.length){runs.push(run);run=[];}
          if(independent&&p.count!==null)partial.push({x:x(i),y:y(p.count),count:p.count,observed:p.observed,start:p.start});
        }
      }
      if(run.length)runs.push(run);
      return {family,peak,partial,runs:runs.map(points=>{
        const [firstX,firstY]=points[0],last=points.at(-1);
        let line=`M${firstX} ${firstY}`;
        if(points.length===1)line+=`h1`;
        for(let i=1;i<points.length;i++){
          const [a,b]=points[i-1],[c,d]=points[i],mid=(a+c)/2;
          line+=`C${mid} ${b} ${mid} ${d} ${c} ${d}`;
        }
        return {line,area:points.length>1?`${line}L${last[0]} 91H${firstX}Z`:''};
      })};
    });
  }
  // Coverage is observed receiver time, not link quality. Each cell represents
  // one real completed UTC report bucket; missing time is never invented.
  function receiverCoverage(report){
    const buckets=report?.buckets||[],duration=buckets.length?report.requested_seconds/buckets.length:0;
    if(!Number.isFinite(duration)||duration<=0)return [];
    return buckets.map(b=>({start:b.start,observed:Number.isFinite(b.observed_seconds)&&b.observed_seconds>0&&b.observed_seconds<=duration?b.observed_seconds:0,duration}));
  }
  // The watch uses fixed, completed UTC buckets independently of the KPI
  // period. Position 0 is newest; history moves clockwise, never by replay.
  function watchRing(report){
    const from=Date.parse(report?.from),end=Date.parse(report?.to),asOf=Date.parse(report?.as_of);
    if(!Number.isFinite(asOf)||!Number.isFinite(end)||end%300000!==0||asOf<end||end-from!==3600000||report?.buckets?.length!==12)return null;
    if(!report.buckets.every((b,i)=>Date.parse(b.start)===from+i*300000))return null;
    const series=activitySeries({requested_seconds:3600,buckets:report.buckets});
    return {from,end,asOf,series:series.map(({family,points})=>{
      const peak=Math.max(1,...points.map(p=>p.count??0));
      return {family,points:points.slice().reverse().map(p=>({...p,intensity:p.count===null?0:p.count/peak}))};
    })};
  }
  // Contrast curve: keep low nonzero activity distinguishable from neutral
  // observed-zero sectors, but give larger counts a much brighter face.
  function watchOpacity(intensity){return .16+.84*Math.pow(Math.max(0,Math.min(1,intensity)),4.5);}
  function gaugeBand(start,end){
    const point=p=>[60-50*Math.cos(Math.PI*p/100),58-50*Math.sin(Math.PI*p/100)].map(n=>n.toFixed(3));
    const [x,y]=point(start),[x2,y2]=point(end);
    return `M${x} ${y} A50 50 0 0 1 ${x2} ${y2}`;
  }
  // Neither an initial polling attempt nor a stale snapshot is an active link.
  function tacticalStatusLights(status,hasSnapshot,demoPaused=false){
    const connected=hasSnapshot&&/^(Connected|Polling fallback)(?:$| · )/.test(status);
    return {connected,receiver:connected&&!demoPaused};
  }
  function watchCountdown(end,now){return Math.max(0,Math.min(60,Math.ceil((end+300000-now)/5000)));}
  function watchSector(radius,index){
    const point=angle=>[120+radius*Math.sin(angle*Math.PI/180),120-radius*Math.cos(angle*Math.PI/180)];
    const [x,y]=point(index*30+1),[x2,y2]=point((index+1)*30-1);
    return `M${x.toFixed(3)} ${y.toFixed(3)} A${radius} ${radius} 0 0 1 ${x2.toFixed(3)} ${y2.toFixed(3)}`;
  }
  function mergedRows(d,minutes,limit=5){
    const items=[];
    for(const f of protectionFields){
      const rows=recentRows(f,d,minutes,limit),aggregate=f==='dns'&&!d.dns.domain_details&&!d.dns.client_details;
      const records=f==='matched'?d.events:d[f].events;
      rows.forEach(([time,detail,signal,direction],i)=>{
        const stamp=Date.parse(time);if(!Number.isFinite(stamp))return;
        const location=aggregate?null:records[i]?.location;
        const record=aggregate?null:records[i];
        const compact=f==='matched'&&record?`${record.rule} · ${record.protocol}${record.port?' '+record.port:''}`:f==='blocklists'&&record?`${({inbound:'Inbound',outbound:'Outbound',internal:'Internal'})[record.direction]||'Unknown direction'} · ${record.list}`:direction?`${direction} · ${detail}`:detail;
        items.push({family:f,time,stamp,aggregate,detail:direction?`${direction} · ${detail}`:detail,compact,country:location?.country_name||location?.country||'—',code:location?.country||''});
      });
    }
    return items.sort((a,b)=>b.stamp-a.stamp).slice(0,limit);
  }
  // Alternate identical keyframes to restart an active pulse without a
  // synchronous style/layout read, even when updates arrive in one task.
  function restartPulse(node,name){
    const alternate=name+'-alt',next=node.classList.contains(name)?alternate:name;
    node.classList.remove(name,alternate);node.classList.add(next);
  }
  function clearPulse(node,name){node.classList.remove(name,name+'-alt');}
  // IntersectionObserver supplies post-layout rectangles without synchronous
  // geometry reads, even if a snapshot invalidates layout before this callback.
  function briefingFlightGeometry(popup,target){
    if(!popup?.width||!popup?.height||!target?.width||!target?.height)return null;
    return {dx:target.left-popup.left,dy:target.top-popup.top,scale:Math.min(1,target.width/popup.width,target.height/popup.height)};
  }
  function observeBriefingFlight(Observer,popup,target,callback){
    let active=true;const boxes=new Map();
    const observer=new Observer(entries=>{
      if(!active)return;
      for(const entry of entries)boxes.set(entry.target,entry.boundingClientRect);
      if(!boxes.has(popup)||!boxes.has(target))return;
      const flight=briefingFlightGeometry(boxes.get(popup),boxes.get(target));
      stop();callback(flight);
    });
    function stop(){if(active){active=false;observer.disconnect();boxes.clear();}}
    observer.observe(popup);observer.observe(target);return stop;
  }
  if(typeof module!=='undefined'&&module.exports){module.exports={treeGroups,treeLayout,treeRibbon,treeRoute,treeMemory,treeAppearance,treeSnapshotReference,treeObservationClock,treeLimit,treeMemoryLimit,treeGrowMs,nexusViewWidth,nexusGeometry,nexusGroups,nexusLayout,nexusPeers,nexusBoxes,nexusOverlap,nexusTrailProfile,nexusOrbitPoint,nexusPaintDeadline,nexusTransform,nexusLabels,nexusLabelViewport,nexusLabelRenderer,nexusTurnMs,nexusClearance,nexusPortWindowMs,nexusPortHorizon,nexusCurve,nexusSegment,nexusLightSegments,nexusHeartbeat,nexusSignalMs,useMinimalSessionCounter,minimalActivityPaths,forestFeedLimit,densityTracker,recentRows,totals,protectionMix,newProtectionRecord,observationClock,observationAge,portNodes,countryNodes,briefingFacts,briefingRotation,destinationClock,countryFlag,activitySeries,receiverCoverage,watchRing,watchOpacity,gaugeBand,tacticalStatusLights,watchCountdown,watchSector,mergedRows,metricTrend,displayMetricTrend,restartPulse,clearPulse,observeBriefingFlight,briefingFlightGeometry,reconcileChildren,setText,setAttr,setCountryLabel,svgSpec,syncSvg};return;}
  const el=id=>document.getElementById(id),source=document.documentElement.dataset.source;
  const observation=observationClock(),rotation=briefingRotation();let lastBriefing=-Infinity,headsupTimer=null,stopHeadsupFlight=null;
  const tracker=densityTracker();
  let treeFeedLimit=12,latest=null,minutes=[],activityAvailable=false,stop=null,clockTimer=null,stopped=false,baseline=true,lastRanks=0,rankDirty=false,lastPortPulse=-Infinity;
  const lastPulse={},deltaTimers={},pendingDelta={},rendered=new Map();let previousActivity=null;
  const fmt=n=>n.toLocaleString(), clock=(d,utc=false)=>d.toLocaleTimeString(undefined,{hourCycle:'h23',...(utc?{timeZone:'UTC'}:{})});
  const write=(id,value)=>setText(el(id),value);
  const prefs=window.threatMapPreferences(), room='room-'+source;
  const feel=prefs.read(room,'feel','command-center'),sentinel=feel==='sentinel',ops=feel==='security-operations',tactical=feel==='tactical',minimal=feel==='threat-wall',tree=feel==='threat-tree',nexus=feel==='nexus'||tree,instruments=ops||sentinel||tactical;
  document.documentElement.dataset.feel=feel;
  if(instruments){
    document.querySelectorAll('.ops-only').forEach(n=>n.hidden=false);
    write('feel-title','SECURITY OPERATIONS');write('observation-title','Observation');write('ports-title','Top ports');write('port-key','Share of retained firewall records');
    if(ops||tactical)el('port-constellation').setAttribute('hidden','');el('rank-port').classList.remove('visually-hidden');
    el('ops-feed-label').textContent=source==='demo'?'DEMO · Simulated observations':'LIVE · Logged observations';
  }
  if(sentinel){
    write('feel-title','/ Sentinel');write('observation-title','Source status');write('ports-title','Top destination ports');
    write('port-key','Node size: retained count · share of all retained firewall records');
    const countryNote=document.createElement('p');countryNote.className='country-note';countryNote.textContent='Top five groups · share of retained records · ? = unknown';document.querySelector('.countries').append(countryNote);
    sentinelMetricIcons();
    sentinelLegendGlyphs();
    document.querySelector('.map-short-note').firstChild.textContent='Country estimates, not routes · » Outbound · Shield: destination · Impact rings: logged drop / IPS blocked action · DNS: local symbol';
    // Rearrange shared instruments, without duplicating any IDs, data or refresh work.
    const main=document.querySelector('.wall-main');
    const makeColumn=(name,nodes)=>{const column=document.createElement('div');column.className='sentinel-column '+name;column.append(...nodes);return column;};
    const cards=document.querySelector('.activity-cards'),heading=document.createElement('h3');heading.textContent='Observation';heading.className='sentinel-observation-heading';cards.prepend(heading);
    const status=document.querySelector('.source-status'),clock=status.querySelector('.observation-clock'),map=el('map-panel');
    map.insertBefore(clock,map.querySelector('.map-key'));
    // The Sentinel composition uses the same instruments, but the globe is a
    // free-standing scene. Diagnostics stay accessible in Map details.
    const tagline=document.createElement('span');tagline.className='sentinel-tagline';tagline.textContent='Network observation & protection';document.querySelector('.wall-header').append(tagline);
    map.querySelector('.map-details > div').append(status);
    status.append(el('sr-density')); // keep diagnostics, remove header crowding
    const projector=document.createElement('div');projector.className='sentinel-projector';
    const pedestal=document.createElementNS('http://www.w3.org/2000/svg','svg');pedestal.setAttribute('viewBox','0 0 480 116');pedestal.setAttribute('preserveAspectRatio','none');pedestal.setAttribute('aria-hidden','true');pedestal.setAttribute('class','sentinel-pedestal');
    // Fixed decorative geometry, no additional animation or data.
    pedestal.innerHTML=`<defs>
      <linearGradient id="sentinel-base-metal" x2="0" y2="1"><stop stop-color="#185b8c"/><stop offset=".35" stop-color="#071b30"/><stop offset=".8" stop-color="#123957"/><stop offset="1" stop-color="#020916"/></linearGradient>
      <radialGradient id="sentinel-base-lift"><stop stop-color="#ffffff"/><stop offset=".12" stop-color="var(--room-light-panel,#aaffff)" stop-opacity=".96"/><stop offset=".35" stop-color="var(--room-light-ips,#25e7ff)" stop-opacity=".65"/><stop offset=".7" stop-color="var(--room-light-accent,#167fff)" stop-opacity=".24"/><stop offset="1" stop-color="var(--room-light-accent,#167fff)" stop-opacity="0"/></radialGradient>
      <linearGradient id="sentinel-beam" x1="0" y1="1" x2="0" y2="0"><stop stop-color="var(--room-light-ips,#2ff2ff)" stop-opacity=".65"/><stop offset="1" stop-color="var(--room-light-ips,#26acff)" stop-opacity="0"/></linearGradient>
      </defs>
      <ellipse cx="240" cy="95" rx="225" ry="18" fill="var(--room-light-shadow,#020610)"/>
      <path d="M16 68A224 39 0 0 0 464 68V88A224 26 0 0 1 16 88Z" fill="url(#sentinel-base-metal)" stroke="var(--room-light-line,#246baf)"/>
      <ellipse cx="240" cy="67" rx="224" ry="34" fill="var(--room-light-recess,#061629)" stroke="var(--room-light-accent,#326ec4)" stroke-width="2"/>
      <ellipse cx="240" cy="63" rx="210" ry="29" fill="none" stroke="var(--room-light-dns,#b49aff)" stroke-width="1.7" class="pedestal-violet"/>
      <ellipse cx="240" cy="58" rx="187" ry="26" fill="var(--room-light-raised,#071b34)" stroke="var(--room-light-ips,#3ceeff)" stroke-width="2.5" class="pedestal-glow"/>
      <ellipse cx="240" cy="52" rx="158" ry="22" fill="url(#sentinel-base-lift)" stroke="var(--room-light-ips,#70f7ff)" stroke-width="1.4" class="pedestal-glow"/>
      <ellipse cx="240" cy="46" rx="135" ry="19" fill="none" stroke="var(--room-light-ips,#2abfff)" stroke-width="1.4" class="pedestal-glow"/>
      <path d="M215 44L158 -18L182 -18L232 44Z M248 44L298 -18L322 -18L265 44Z M233 44L222 -18H258L247 44Z" fill="url(#sentinel-beam)" opacity=".55"/>
      <ellipse cx="240" cy="33" rx="204" ry="25" fill="none" stroke="var(--room-light-dns,#b698ff)" stroke-width="1.2" class="pedestal-violet"/>
      <ellipse cx="240" cy="17" rx="183" ry="17" fill="none" stroke="var(--room-light-ips,#6cf8ff)" stroke-width="1.3" class="pedestal-glow"/>
      <ellipse cx="240" cy="35" rx="146" ry="38" fill="url(#sentinel-base-lift)"/>
      <ellipse cx="240" cy="37" rx="88" ry="8" fill="url(#sentinel-base-lift)" class="pedestal-emitter"/>
      <ellipse cx="240" cy="37" rx="28" ry="2.4" fill="var(--room-light-panel,#e6ffff)" class="pedestal-emitter"/>
      <path d="M37 78Q70 98 118 101 M362 101Q410 98 443 78" fill="none" stroke="var(--room-light-warning,#ffb34e)" stroke-width="2.5" class="pedestal-violet"/>
      <path d="M29 70Q50 84 78 90 M402 90Q430 84 451 70" fill="none" stroke="var(--room-light-ips,#9efcff)" stroke-width="3" class="pedestal-glow"/>`;
    projector.append(pedestal,clock);map.insertBefore(projector,map.querySelector('.map-key'));
    const key=map.querySelector('.map-key');map.querySelector('.map-details > div').append(key.querySelector('.thermal-key'),key.querySelector('.marker-key'));const legend=document.createElement('section');legend.className='ocean sentinel-legend';const legendTitle=document.createElement('h3');legendTitle.textContent='Event color legend';legend.append(legendTitle,key);
    // Fullscreen keeps the same legend, not a second copy of its data.
    document.addEventListener('fullscreenchange',()=>{if(document.fullscreenElement===map)map.append(key);else legend.append(key);});
    const left=makeColumn('sentinel-left',[cards,document.querySelector('.countries'),document.querySelector('.ops-coverage')]);
    const center=makeColumn('sentinel-center',[map]);
    const right=makeColumn('sentinel-right',[document.querySelector('.ops-trend'),document.querySelector('.ports'),document.querySelector('.ops-feed'),el('briefing-panel')]);
    const bottom=makeColumn('sentinel-bottom',[document.querySelector('.ops-spectrum'),legend,document.querySelector('.activity-mix')]);
    document.querySelectorAll('.wall-side').forEach(n=>n.remove());
    document.querySelector('.ops-telemetry').hidden=true;
    main.append(left,center,right,bottom);
    el('ops-coverage-gauge').setAttribute('viewBox','0 0 120 120');
    for(const path of el('ops-coverage-gauge').querySelectorAll('path'))path.setAttribute('d','M60 10 A50 50 0 1 1 59.99 10');
    const coverage=el('ops-coverage-gauge'),coverageFace=document.createElement('div');coverageFace.className='sentinel-coverage-face';coverage.before(coverageFace);coverageFace.append(coverage,el('ops-coverage-value'));
    const coverageStrip=document.createElement('div');coverageStrip.className='sentinel-coverage-strip';coverageStrip.setAttribute('role','img');coverageStrip.setAttribute('aria-label','Receiver observation timeline unavailable');el('ops-coverage-note').after(coverageStrip);
    const coverageStatus=document.createElement('p');coverageStatus.className='sentinel-coverage-status';coverageStatus.id='ops-coverage-status';coverageStatus.textContent='Observation unavailable';coverageStrip.after(coverageStatus);
    const telemetry=document.createElement('p');telemetry.id='sentinel-receiver-age';telemetry.className='sentinel-receiver-age';telemetry.textContent='Waiting for observations';coverageStatus.after(telemetry);
    const ticks=document.createElementNS('http://www.w3.org/2000/svg','circle');ticks.setAttribute('cx','60');ticks.setAttribute('cy','60');ticks.setAttribute('r','57');ticks.setAttribute('class','sentinel-coverage-ticks');coverage.prepend(ticks);
    for(const field of fields){
      const badge=document.createElement('span');badge.className='metric-trend-badge';badge.id='trend-'+field;badge.textContent='—';badge.title='Waiting for comparable completed activity buckets';
      el('metric-'+field).querySelector('.metric-values').append(badge);
    }
    const country=el('country-constellation');country.setAttribute('viewBox','-20 0 380 174');country.removeAttribute('hidden');
    const trendNote=document.createElement('span');trendNote.className='sentinel-trend-note';trendNote.id='sentinel-trend-note';trendNote.textContent='Trend · latest two completed buckets';heading.append(trendNote);
    const columns=document.createElement('colgroup');
    for(let i=0;i<4;i++)columns.append(document.createElement('col'));
    document.querySelector('.ops-feed table').prepend(columns);
    const donut=el('ops-donut');for(const r of [30,47]){const ring=document.createElementNS('http://www.w3.org/2000/svg','circle');ring.setAttribute('cx','50');ring.setAttribute('cy','50');ring.setAttribute('r',r);ring.setAttribute('class','sentinel-mix-detail');donut.prepend(ring);}el('rank-country').classList.add('visually-hidden');
  }
  const wallboardLabel=prefs.read('general','wallboardLabel','IPFire');
  let watchState=null,watchReceived=0,watchRunning=false,watchSweepAnimation=null;
  if(tactical){
    write('feel-title','THREAT OPERATIONS');
    document.querySelector('.ops-product').hidden=true;
    const tacticalTitle=document.createElement('span');
    tacticalTitle.className='tactical-title';tacticalTitle.textContent='TACTICAL';
    el('feel-title').append(' ',tacticalTitle);
    write('observation-title','Receiver');write('ports-title','Top ports');
    write('port-key','Bars: share of retained firewall records');
    const main=document.querySelector('.wall-main'),map=el('map-panel');
    const status=document.querySelector('.source-status'),coverage=document.querySelector('.ops-coverage'),cards=document.querySelector('.activity-cards');
    const details=map.querySelector('.map-details > div');
    status.insertBefore(el('sr-transport'),el('sr-receiver'));
    const header=document.querySelector('.wall-header'),clocks=document.createElement('div');
    clocks.className='tactical-clocks';
    clocks.append(...header.querySelectorAll('.clock'));
    header.insertBefore(clocks,header.querySelector('.wall-state'));
    for(const f of fields){
      const metric=el('metric-'+f),definition=metric.querySelector('p');
      metric.querySelector('h2').title=definition.textContent;
      metric.append(el('activity-'+f+'-coverage'));
    }
    for(const node of [status.querySelector('.observation-clock'),el('sr-geo'),el('sr-storage'),el('sr-privacy')])details.append(node);
    // Retain original shared markup and IDs; only move visible instruments.
    const makeColumn=(name,nodes)=>{const column=document.createElement('div');column.className='tactical-column '+name;column.append(...nodes);return column;};
    const telemetry=document.querySelector('.ops-telemetry');
    telemetry.querySelector('h3').textContent='Observation telemetry';
    const rankings=makeColumn('tactical-rankings',[document.querySelector('.countries'),telemetry,document.querySelector('.ports')]);
    const watch=el('tactical-watch');watch.hidden=false;
    const feed=document.querySelector('.ops-feed');feed.querySelector('h3').firstChild.textContent='Recent events ';
    const briefing=el('briefing-panel');briefing.classList.remove('ocean');
    briefing.querySelector('h3').hidden=true;
    briefing.setAttribute('aria-label','Intelligence briefing');
    const copy=document.createElement('div');copy.className='tactical-briefing-copy';
    copy.append(el('briefing-topic'),el('briefing-text'));briefing.prepend(copy);
    feed.append(briefing);
    main.prepend(makeColumn('tactical-left',[status,coverage,cards]),makeColumn('tactical-center',[map,rankings]),makeColumn('tactical-right',[watch,feed]));
    document.querySelectorAll('.wall-side,.ops-trend,.ops-spectrum').forEach(n=>n.hidden=true);
    coverage.querySelector('h3').textContent='Receiver coverage';
    const gauge=el('ops-coverage-gauge');gauge.setAttribute('viewBox','0 0 120 70');
    const NS='http://www.w3.org/2000/svg',needle=document.createElementNS(NS,'path');
    // Fixed, calibrated scale: the needle (not the colour bands) reports
    // observed coverage. The scale remains visible if observations are absent.
    for(const [start,end,shade] of [[0,20,'low'],[20,80,'mid'],[80,100,'high']]){
      const band=document.createElementNS(NS,'path');
      band.setAttribute('d',gaugeBand(start,end));band.setAttribute('class','tactical-gauge-band '+shade);
      band.setAttribute('aria-hidden','true');gauge.append(band);
    }
    needle.id='tactical-needle';needle.setAttribute('d','M60 58L13 58');needle.setAttribute('class','tactical-needle');needle.setAttribute('visibility','hidden');
    const ticks=document.createElementNS(NS,'path');ticks.setAttribute('class','tactical-gauge-ticks');
    let tickPaths='';
    for(let i=0;i<=10;i++){let a=Math.PI*i/10;tickPaths+=`M${60-44*Math.cos(a)} ${58-44*Math.sin(a)}L${60-39*Math.cos(a)} ${58-39*Math.sin(a)} `;}
    ticks.setAttribute('d',tickPaths);gauge.append(ticks,needle);
    const hub=document.createElementNS(NS,'circle');hub.setAttribute('cx','60');hub.setAttribute('cy','58');hub.setAttribute('r','3');hub.setAttribute('class','tactical-gauge-hub');gauge.append(hub);
    const legend=map.querySelector('.map-legend');legend.replaceChildren();
    for(const [glyph,label,f] of [['■','Firewall','matched'],['◆','Blocklists','blocklists'],['▲','IPS','ips'],['◉','DNS local','dns'],['●','Destination','received']]){
      const span=document.createElement('span'),b=document.createElement('b');b.className='source-'+f;b.textContent=glyph;span.append(b,' '+label);legend.append(span);
    }
    const note=map.querySelector('.map-short-note');note.firstChild.textContent='Country estimates, not routes · » Outbound · Shield: logged drop / IPS blocked action · DNS: local symbol';
    const detailNote=details.querySelector('small');detailNote.textContent='Country estimates, not routes. The destination reticle is decorative, not a distance scale. Short ring echoes mark intersections with animated map arcs, not actual detections. Fading dashes indicate direction of logged events symbolically; a dashed guide indicates only the estimated peer. Shield: documented blocking action. DNS: local symbol, not a remote endpoint.';
  }
  if(minimal||nexus){
    write('feel-title',tree?'THREAT TREE / LIVING CANOPY':nexus?'NEXUS / ORBIT':'THREAT WALL');
    document.querySelector('.ops-product').hidden=false;
    const header=document.querySelector('.wall-header'),main=document.querySelector('.wall-main'),map=el('map-panel');
    header.querySelector('.wall-brand').after(el('feel-title'));
    el('utc-clock').parentElement.hidden=!nexus;
    const cards=document.querySelector('.activity-cards'),countries=document.querySelector('.countries');
    const left=document.createElement('div'),center=document.createElement('div');
    left.className='minimal-left';center.className='minimal-center';
    const coverage=document.createElement('p');coverage.id='minimal-coverage';coverage.setAttribute('role','status');
    coverage.textContent='Session totals · Waiting for period rates…';
    left.append(cards,coverage);if(!nexus)left.append(countries);
    const trend=document.querySelector('.ops-trend');trend.hidden=false;
    el('ops-trend-chart').setAttribute('viewBox','0 0 1000 112');
    center.append(map,trend);
    main.prepend(left,center);
    document.querySelectorAll('.wall-side,.flows,.ops-spectrum').forEach(n=>n.hidden=true);
    if(nexus){
      const right=document.createElement('aside');right.className='nexus-right';
      const status=document.querySelector('.source-status');status.insertBefore(el('sr-transport'),el('sr-receiver'));
      right.append(status,...fields.slice(1).map(f=>el('flow-'+f)));main.append(right);
      const stage=document.createElement('section');stage.className='nexus-stage ocean';stage.id='nexus-stage';stage.setAttribute('aria-label','Observed country relationships');
      const heading=document.createElement('div');heading.className='nexus-heading';
      const scope=document.createElement('p');scope.id='nexus-scope';scope.textContent='Waiting for observations';
      const controls=document.createElement('div');controls.className='nexus-controls';
      const details=document.createElement('details'),summary=document.createElement('summary'),note=document.createElement('p');
      summary.textContent=tree?'Tree details':'Orbit details';note.textContent=tree?'Geographic groups, not network routes or unique attacks. Thermal memory sets the time since a tip was last newly observed; individual ports and their last active parent wither together. Opening or reconnecting restores only recent retained observations at their original server-relative age; no old or expired tips are renewed. Restore is limited to the retained event rings. Counts are observations since each active tip appeared, including active tips not displayed, not a rolling total. Up to 12 countries and three observed TCP/UDP ports per family; other active tips may be omitted. Thermal memory Off shows retained records without withering. Lights show selected observations, not delivery or severity. DNS is local. The four charts use individual record-count scales; incomplete UTC buckets are omitted.':'Country estimates, not routes. Counts are retained mapped firewall, blocklist and IPS records (may overlap); ports are observed TCP/UDP destination ports. Up to 32 countries and 10 ports per country; visible nodes depend on available space throughout the orbit. Port bubble size reflects relative port frequency within that country. The slow orbit and neutral heartbeat are decorative, not traffic; coloured lights represent selected new observations. DNS is local. Motion shows selected new records; not delivery or severity.';
      details.append(summary,note);
      const fullscreen=document.createElement('button');fullscreen.type='button';fullscreen.textContent='Fullscreen';fullscreen.addEventListener('click',()=>{if(document.fullscreenElement===stage)document.exitFullscreen();else stage.requestFullscreen?.().catch(()=>{});});
      controls.append(details,fullscreen);heading.append(scope,controls);
      const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');svg.id='nexus-orbit';svg.setAttribute('viewBox','0 0 1000 700');svg.setAttribute('role','img');svg.setAttribute('aria-label','Waiting for observations');
      const viewport=document.createElement('div');viewport.className='nexus-viewport';
      const canvas=document.createElement('canvas');canvas.id='nexus-label-layer';canvas.hidden=true;canvas.setAttribute('aria-hidden','true');
      viewport.append(svg,canvas);stage.append(heading,viewport);center.prepend(stage);map.hidden=true;
      const mark=document.createElement('small');mark.className='nexus-source';mark.textContent=el('source-mark').textContent;stage.append(mark);
    }
    map.querySelector('.map-details small').textContent='Country estimates, not routes. Dot colours show recent country activity, not severity. Pink: firewall; amber: blocklists; cyan: IPS; violet: symbolic local DNS rule hits. Outbound chevrons identify estimated peers, not delivered traffic. Large counters show the current source session; rates and the chart use the selected activity period. The chart uses one count scale and UTC buckets for all four protection families; missing and partial buckets are omitted.';
    // Keep controls reachable on focus/touch; in map-only fullscreen DEMO
    // remains visible independently of the page header.
    el('world-map').setAttribute('aria-label','Estimated country-level observations, not network routes. Dots are decorative; DNS is a symbolic local hit.');
    for(const f of fields){
      const metric=el('metric-'+f),heading=metric.querySelector('h2'),definition=metric.querySelector('p');
      heading.title=definition.textContent;
      const label={received:source==='demo'?'Simulated messages':'Received messages',matched:'Firewall drops',blocklists:'Blocklist drops',ips:'IPS alerts',dns:'DNS rule hits'}[f];
      heading.replaceChildren(document.createTextNode(label));
      useMinimalSessionCounter(el('activity-'+f+'-total'),el('session-'+f));
      metric.title=definition.textContent+' · Session total; rate for selected activity period.';
    }
  }
  if(tree){
    const left=document.querySelector('.minimal-left'),right=document.querySelector('.nexus-right'),cards=document.querySelector('.activity-cards');
    const mix=document.querySelector('.activity-mix'),brief=el('briefing-panel'),feed=document.querySelector('.ops-feed');
    mix.querySelector('.ops-donut').hidden=false;
    left.prepend(brief,mix);
    const received=el('metric-received');right.querySelector('.source-status').after(received);
    // Keep the existing recent-list writers and nodes available, but show only
    // the shared chronological feed in this Feel.
    for(const f of protectionFields)el('flow-'+f).hidden=true;
    feed.hidden=false;feed.querySelector('h3').firstChild.textContent='Recent activity ';
    write('ops-feed-label',source==='demo'?'DEMO · Simulated observations':'LIVE · Logged observations');
    right.append(feed);
    document.querySelector('.ops-trend').hidden=true;
    const axis=document.createElement('p');axis.id='tree-activity-axis';axis.className='tree-activity-axis';
    left.insertBefore(axis,el('minimal-coverage'));
    for(const f of protectionFields){
      const metric=el('metric-'+f),rate=el('activity-'+f+'-rate'),heading=metric.querySelector('h2');
      const chart=document.createElementNS('http://www.w3.org/2000/svg','svg');
      chart.id='tree-chart-'+f;chart.setAttribute('viewBox','0 0 1000 100');chart.setAttribute('preserveAspectRatio','none');
      chart.setAttribute('role','img');chart.setAttribute('aria-label','Activity unavailable');
      chart.setAttribute('class','tree-activity-chart');
      const cap=document.createElement('small');cap.className='tree-chart-scale';cap.id='tree-scale-'+f;
      const label=document.createElement('small');label.className='tree-session-caption';label.textContent='Session records';
      heading.append(rate);metric.append(chart,cap,label);
    }
    el('minimal-coverage').textContent='Session totals · Waiting for activity report';
    el('nexus-stage').setAttribute('aria-label','Observed geographic tree relationships');
  }
  write('brand-text',wallboardLabel);
  document.title=wallboardLabel+' | '+(tree?'Threat Tree / Living Canopy':nexus?'Nexus / Orbit':minimal?'Threat Wall / Minimal':tactical?'Threat Operations / Tactical':sentinel?'Sentinel':ops?'Security Operations':'Command Center');
  const thermalDuration=Number(prefs.read(room,'thermalDuration','300'));
  const briefingInterval=1000*Number(prefs.read(room,'briefingInterval','10'));
  const markerDuration=Number(prefs.read(room,'markerDuration','15'));
  write('marker-description',`Inbound origin fade: ${markerDuration<60?markerDuration+' s':markerDuration/60+' min'} · new observations`);
  write('thermal-description',thermalDuration===0?'Thermal memory: Off':`Heat: ${thermalDuration/60} min · mapped inbound firewall, IPS & blocklists · recency, not risk`);
  if(thermalDuration===0)el('thermal-description').previousElementSibling.hidden=true;
  const period=prefs.read(room,'activityPeriod','1h');
  write('sr-period','Activity: '+({'1h':'Last hour','24h':'Last 24 hours','7d':'Last 7 days'})[period]);
  let destinationCode=null,destinationTime;
  function renderDestination(date){const code=el('map-destination').value;if(code!==destinationCode){destinationCode=code;destinationTime=destinationClock(code);write('destination-clock-zone',destinationTime.label);if(minimal)el('destination-clock').title=destinationTime.label;el('destination-required').hidden=Boolean(code);}write('destination-clock',destinationTime.format(date));}
  function mode(now,count=0){const value=tracker.update(now,count),root=document.documentElement;if(root.dataset.density!==value)root.dataset.density=value;if(sentinel){const state=canPulse()&&!root.classList.contains('snapshot-stale')&&!(source==='demo'&&latest?.demo?.paused)?'on':'off';if(root.dataset.sentinelMotion!==state)root.dataset.sentinelMotion=state;}write('sr-density',canPulse()?'Map animation: '+value+(value==='High Activity'?' · limited':'')+' · selected events':'Map animation: Off');}
  function updateAge(){
    if(!latest)return;
    const d=latest,last=source==='demo'?[d.events[0]?.time,d.ips.last,d.blocklists.last,d.dns.last].filter(Boolean).map(Date.parse).filter(Number.isFinite).sort((a,b)=>b-a)[0]:Date.parse(d.last_received);
    const label=source==='demo'?'Last synthetic match':'Last accepted syslog';
    if(!Number.isFinite(last)){if(sentinel)write('sentinel-receiver-age',label+': not observed');writeStatusLines('sr-last',label,'Not observed');el('sr-last').removeAttribute('title');return;}
    const age=observationAge(Date.now(),last);
    if(sentinel)write('sentinel-receiver-age',label+': '+age);
    writeStatusLines('sr-last',label,age);const node=el('sr-last'),title=new Date(last).toISOString()+' · server receipt time';if(node.title!==title)node.title=title;
  }
  function renderObservation(now){const {value,note}=observation.read(now);write('observation-clock',value);const node=el('observation-clock'),state=value==='—'?'unknown':value==='00:00:00'?'hit':'elapsed';if(node.dataset.state!==state)node.dataset.state=state;write('observation-clock-note',note);}
  function hideHeadsup(){
    clearTimeout(headsupTimer);stopHeadsupFlight?.();stopHeadsupFlight=null;
    const popup=el('briefing-headsup');popup.hidden=true;popup.classList.remove('briefing-measuring');
  }
  function writeBriefingText(id,topic,text){
    const node=el(id),match=topic==='Repeated IPS signature'&&text.match(/^(.*)( · \d+ alerts)$/s);
    if(node.title===text&&node.textContent===text&&node.classList.contains('briefing-signature')===Boolean(match))return;
    node.classList.toggle('briefing-signature',Boolean(match));
    node.title=text;
    if(!match){node.textContent=text;return;}
    const name=document.createElement('span'),count=document.createElement('span');
    name.className='briefing-signature-name';name.textContent=match[1];
    count.className='briefing-signature-count';count.textContent=match[2];
    node.replaceChildren(name,count);
  }
  function writeBriefingScope(scope){write('briefing-scope',scope);if(tactical)el('briefing-scope').title=scope;}
  function displayBriefing(topic,text,scope,headsUp=false){
    hideHeadsup();write('briefing-topic',topic);writeBriefingText('briefing-text',topic,text);writeBriefingScope(scope);
    if(nexus||minimal||tactical||!headsUp||!window.IntersectionObserver||!canPulse()||el('map-panel').classList.contains('zoomed')||document.fullscreenElement)return;
    write('headsup-topic',topic);writeBriefingText('headsup-text',topic,text);write('headsup-scope',scope);
    const popup=el('briefing-headsup');popup.classList.add('briefing-measuring');popup.hidden=false;
    headsupTimer=setTimeout(hideHeadsup,1000); // bounded even if observation is suppressed
    stopHeadsupFlight=observeBriefingFlight(window.IntersectionObserver,popup,el('briefing-panel'),flight=>{
      clearTimeout(headsupTimer);
      stopHeadsupFlight=null;
      if(!canPulse()||el('map-panel').classList.contains('zoomed')||document.fullscreenElement){hideHeadsup();return;}
      if(!flight){hideHeadsup();return;}
      popup.style.setProperty('--briefing-dx',`${flight.dx}px`);
      popup.style.setProperty('--briefing-dy',`${flight.dy}px`);
      popup.style.setProperty('--briefing-scale',String(flight.scale));
      popup.classList.remove('briefing-measuring');
      headsupTimer=setTimeout(hideHeadsup,3200);
    });
  }
  function renderBriefing(now,reset=false){
    if((nexus&&!tree)||minimal||!latest)return;
    if(!briefingInterval){displayBriefing('Observation','Briefing disabled in Settings','Selected source');return;}
    if(source==='demo'&&latest.demo.paused){rotation.clear();lastBriefing=-Infinity;displayBriefing('Demo paused','No new synthetic observations','DEMO · selected source');return;}
    if(now-lastBriefing<briefingInterval)return;
    lastBriefing=now;
    const facts=briefingFacts(latest,previousActivity,window.threatMapStats);
    const fact=rotation.next(facts);
    if(!facts.length){displayBriefing('Monitoring','No noteworthy patterns in current sample','Selected source · local observations');return;}
    if(!fact){
      const current=facts.find(f=>f.topic===el('briefing-topic').textContent&&f.text===el('briefing-text').textContent);
      if(current)writeBriefingScope(current.scope);
      else displayBriefing('Monitoring','No new noteworthy pattern','Selected source · local observations');
      return;
    }
    displayBriefing(fact.topic,fact.text,fact.scope,!reset&&!tactical);
  }
  function watchMotion(now){
    if(!tactical)return;
    const running=Boolean(watchState&&canPulse()&&!document.fullscreenElement&&!document.documentElement.classList.contains('snapshot-stale')&&!(source==='demo'&&latest?.demo?.paused));
    const estimate=watchState?watchState.asOf+Math.max(0,now-watchReceived):NaN;
    const count=watchState?watchCountdown(watchState.end,estimate):null;
    write('watch-next',count===null?'—':String(count).padStart(2,'0'));
    write('watch-next-note',count===0?'Awaiting report':'5-sec sweeps');
    if(running!==watchRunning){
      watchRunning=running;
      const sweep=el('watch-sweep');
      sweep.classList.toggle('running',running);
      watchSweepAnimation?.cancel();watchSweepAnimation=null;
      if(running&&sweep.animate){
        watchSweepAnimation=sweep.animate([{transform:'rotate(0deg)'},{transform:'rotate(360deg)'}],{duration:5000,iterations:Infinity,easing:'linear'});
        watchSweepAnimation.currentTime=(estimate%5000+5000)%5000;
      }
    }
  }
  function renderWatch(report,now){
    if(!tactical)return;
    const next=watchRing(report?.watch),end=watchState?.end;
    const svg=el('watch-sectors'),key=JSON.stringify(next?.series||null);
    if(rendered.get('watch-ring')!==key){
      rendered.set('watch-ring',key);
      const series=next?.series||protectionFields.map(family=>({family,points:Array.from({length:12},()=>({count:null,observed:0,full:false,intensity:0}))}));
      const shift=next&&end!==undefined&&next.end-end===300000&&canPulse()&&!document.fullscreenElement&&!document.documentElement.classList.contains('snapshot-stale')&&!(source==='demo'&&latest?.demo?.paused);
      const nodes=[];
      for(const [i,{family,points}] of series.entries())for(const [j,p] of points.entries()){
        const state=p.count===null?'missing':p.count===0?'zero':'active';
        const partial=p.count!==null&&!p.full;
        const path=svgNode('path',{d:watchSector(104-i*19,j),class:`watch-cell source-${family} ${state}`+(partial?' partial':'')+(j===0&&shift&&p.count>0?' watch-new':''),'stroke-opacity':state==='active'?watchOpacity(p.intensity):1});
        const title=svgNode('title',{});title.textContent=`${familyLabels[family]} · ${p.start||'—'} · ${p.count===null?'No observation':fmt(p.count)+' records / '+p.observed/60+' min observed'}`;path.append(title);nodes.push(path);
      }
      svg.replaceChildren(...nodes);
      // The newest sector enters at 12 o'clock; the preceding sectors rotate
      // clockwise one slot. Only animate an adjacent confirmed bucket update.
      if(shift)svg.animate?.([{transform:'rotate(-30deg)'},{transform:'rotate(0deg)'}],{duration:420,easing:'cubic-bezier(.3,.85,.25,1)'});
      el('watch-ring-svg').setAttribute('aria-label',next?'Last hour · 12 fixed UTC buckets per protection family, newest at twelve o’clock, older clockwise. Relative family activity; missing dashed, partial dotted, zero dark.':'Watch Ring data unavailable');
    }
    watchState=next;watchReceived=now;
    const date=ms=>new Date(ms).toISOString().slice(5,16).replace('T',' ');
    write('watch-period',next?date(next.from)+' → '+date(next.end)+' UTC':'Activity unavailable');
    // Rephase after a fresh server clock sample, while avoiding a per-frame
    // JavaScript loop. CSS animation period remains exactly five seconds.
    watchMotion(now);
    if(watchSweepAnimation&&next)watchSweepAnimation.currentTime=(next.asOf%5000+5000)%5000;
  }
  function tick(){const d=new Date(),now=performance.now();if(!nexus)window.threatMapSolarTick(d.getTime());renderDestination(d);write('utc-clock',clock(d,true));if(instruments)write('ops-date',d.toISOString().slice(0,10)+' UTC');mode(now);renderObservation(now);watchMotion(now);if(!document.documentElement.classList.contains('snapshot-stale')){updateAge();renderBriefing(now);if(!nexus)window.threatMapHeatTick(now);if(tree&&latest&&!baseline&&thermalDuration>0)renderTree(latest);if(latest&&rankDirty)ranks(latest,false,now);for(const f of fields)flushPulse(f,now);}}
  function clearEffects(keepActivity=false){if(nexus)stopNexusMotion();if(tactical&&!keepActivity)renderWatch(null,performance.now());if(sentinel){document.documentElement.dataset.sentinelMotion='off';document.querySelectorAll('.sentinel-port-pulse').forEach(n=>n.remove());}hideHeadsup();window.threatMapClearRoomEffects();for(const f of fields){clearTimeout(deltaTimers[f]);write('delta-'+f,'');clearPulse(el('metric-'+f),'counter-pulse');delete lastPulse[f];delete pendingDelta[f];clearPulse(el('metric-'+f),'period-change');}tracker.reset();if(!keepActivity){previousActivity=null;updateMetricTrends(null);if(minimal||nexus)renderMinimalActivity(null);}}
  function canPulse(){return !document.hidden&&el('map-animate').checked;}
  function flushPulse(f,now){
    const delta=pendingDelta[f]||0;if(nexus||minimal||!canPulse()){delete pendingDelta[f];return;}
    if(!delta||now-(lastPulse[f]??-Infinity)<1000)return;
    delete pendingDelta[f];
    lastPulse[f]=now;const card=el('metric-'+f);restartPulse(card,'counter-pulse');write('delta-'+f,'+'+fmt(delta));
    clearTimeout(deltaTimers[f]);deltaTimers[f]=setTimeout(()=>{clearPulse(card,'counter-pulse');write('delta-'+f,'');},1250);
  }
  function updateMetricTrends(report){
    if(!sentinel)return;
    const count=report?.buckets?.length||0,duration=count?report.requested_seconds/count/60:0;
    write('sentinel-trend-note',duration>0?`Trend · ${duration}-min · * earlier pair`:'Trend · completed buckets');
    for(const field of fields){
      const badge=el('trend-'+field),result=displayMetricTrend(report,field),diff=result?.diff;
      const trend=!result?'unavailable':diff>0?'up':diff<0?'down':'steady';
      badge.dataset.trend=trend;
      badge.textContent=(trend==='up'?`↑ ${fmt(diff)}`:trend==='down'?`↓ ${fmt(Math.abs(diff))}`:trend==='steady'?'→ steady':'—')+(result?.offset?'*':'');
      badge.title=result?`${fmt(result.previous)} → ${fmt(result.current)} records; two fully observed ${result.duration/60}-min UTC buckets ending ${result.end}${result.offset?' (earlier comparable pair)':''}`:'No comparable fully observed adjacent pair in the last four completed buckets';
      badge.setAttribute('aria-label',badge.title);
    }
  }
  function rows(f){
    if(!latest)return;
    const data=recentRows(f,latest,minutes,nexus?5:3),utc=f==='dns'&&!latest.dns.domain_details&&!latest.dns.client_details;
    const empty=utc?(activityAvailable?'No completed DNS observations':'DNS activity unavailable or loading'):'No matching events this session';
    const items=data.length?data.map(row=>({row,utc})):[{empty}];
    const key=JSON.stringify(items);if(rendered.get(f)===key)return;rendered.set(f,key);
    reconcileChildren(el('flow-'+f+'-rows'),items,item=>JSON.stringify(item),item=>{
      const li=document.createElement('li');
      if(!item.row){li.textContent=item.empty;return li;}
      const [t,label,signal,direction]=item.row,time=document.createElement('time'),span=document.createElement('span'),date=new Date(t);
      time.dateTime=t;time.title=date.toISOString();time.textContent=clock(date,item.utc)+(item.utc?' UTC':'');span.textContent=label;span.title=label;li.append(time,span);
      if(signal)li.dataset.signal=signal;if(direction){const suffix=document.createElement('small');suffix.className='ips-direction';suffix.textContent=direction;li.append(suffix);}return li;
    },()=>{});
  }

  function renderCountries(groups,total){
    const svg=el('country-constellation'),nodes=countryNodes(groups,total),children=[],defs=svgSpec('defs',{}),svgNode=svgSpec;
    if(svg.hasAttribute('hidden'))svg.removeAttribute('hidden');
    setAttr(svg,'aria-label',nodes.length?nodes.map(p=>`${p.label}: ${fmt(p.count)} records, ${p.share.toFixed(1)}%`).join('; '):'No recent firewall records');
    if(!nodes.length){const empty=svgNode('text',{x:170,y:87,class:'country-node-label'});empty.textContent='No recent firewall records';syncSvg(svg,[empty]);return;}
    const coreFill=svgNode('radialGradient',{id:'sentinel-country-core-fill',cx:'44%',cy:'34%',r:'72%'});
    coreFill.append(svgNode('stop',{'stop-color':'#7df6ff'}),svgNode('stop',{offset:'.42','stop-color':'#1b6ca0'}),svgNode('stop',{offset:'1','stop-color':'#061220'}));
    const coreGlow=svgNode('radialGradient',{id:'sentinel-country-core-glow',cx:'50%',cy:'49%',r:'58%'});
    coreGlow.append(svgNode('stop',{offset:'0','stop-color':'#6ee8ff','stop-opacity':'.42'}),svgNode('stop',{offset:'.58','stop-color':'#2b7ec9','stop-opacity':'.18'}),svgNode('stop',{offset:'1','stop-color':'#09121d','stop-opacity':'0'}));
    const nebula=svgNode('radialGradient',{id:'sentinel-country-nebula',cx:'50%',cy:'45%',r:'70%'});
    nebula.append(svgNode('stop',{offset:'0','stop-color':'#3bcfff','stop-opacity':'.18'}),svgNode('stop',{offset:'.48','stop-color':'#18477a','stop-opacity':'.1'}),svgNode('stop',{offset:'1','stop-color':'#04101d','stop-opacity':'0'}));
    defs.append(coreFill,coreGlow,nebula);
    children.push(svgNode('ellipse',{cx:170,cy:93,rx:160,ry:84,class:'country-nebula'}));
    for(const [sx,sy,r] of [[16,16,.8],[27,39,.65],[33,121,.7],[48,78,.8],[59,19,.7],[76,31,.9],[94,146,.65],[102,58,.85],[112,72,1.3],[125,105,1],[143,59,.9],[171,70,1.1],[184,93,1.4],[164,115,1],[135,119,.85],[198,28,.85],[215,118,.75],[224,55,.7],[242,37,.9],[259,102,.7],[276,145,.85],[287,26,.75],[292,114,.82]])children.push(svgNode('circle',{cx:sx+20,cy:sy,r,class:'country-core-star'}));
    for(const [rx,ry,angle] of [[60,26,-12],[108,36,9],[149,48,-10]])children.push(svgNode('ellipse',{cx:170,cy:95,rx,ry,transform:`rotate(${angle} 170 95)`,class:'country-orbit'}));
    for(const [i,p] of nodes.entries()){const link=svgNode('line',{x1:170,y1:95,x2:p.x,y2:p.y,class:'port-link country-link'});link.key='link:'+groups[i].key;children.push(link);}
    const core=svgNode('g',{transform:'translate(170 95) scale(1.13) translate(-150 -88)'});
    core.append(
      svgNode('circle',{cx:150,cy:88,r:47,class:'country-core-aura'}),
      svgNode('ellipse',{cx:150,cy:93,rx:34,ry:15,class:'country-core-shadow'}),
      svgNode('circle',{cx:150,cy:88,r:31,class:'country-core-space'}),
      svgNode('circle',{cx:150,cy:88,r:27,class:'country-core-halo'}),
      svgNode('circle',{cx:150,cy:88,r:20,class:'country-core-shell'}),
      svgNode('path',{d:'M145 74C149 72 154 73 156 76C154 80 149 82 145 83C142 81 142 77 145 74Z M139 84C144 81 149 81 152 83C152 87 149 91 145 93C141 91 139 88 139 84Z M153 86C158 85 161 88 161 92C157 95 152 95 149 92C149 89 150 87 153 86Z',class:'country-core-land'}),
      svgNode('path',{d:'M145 97C149 95 152 96 154 99C152 102 148 104 145 104C143 101 143 99 145 97Z',class:'country-core-land faint'}),
      svgNode('ellipse',{cx:150,cy:88,rx:11.5,ry:19,class:'country-core-grid'}),
      svgNode('path',{d:'M131 88H169 M136 80H164 M136 96H164',class:'country-core-grid'}),
      svgNode('path',{d:'M137 74C145 69 158 70 164 79',class:'country-core-highlight'})
    );
    core.key='core';children.push(core);
    nodes.forEach((p,i)=>{
      const g=svgNode('g',{}),clip=svgNode('clipPath',{id:'sentinel-flag-'+i}),flag=countryFlag(p.code),r=p.r;
      g.key=groups[i].key;clip.key=groups[i].key;
      clip.append(svgNode('circle',{cx:p.x,cy:p.y,r:r-2.5}));defs.append(clip);
      g.append(
        svgNode('circle',{cx:p.x,cy:p.y,r:r+4.5,class:'country-node-halo'}),
        svgNode('circle',{cx:p.x,cy:p.y,r,class:'country-node'}),
        svgNode('circle',{cx:p.x,cy:p.y,r:r-1.2,class:'country-flag-ring'})
      );
      if(flag){const clipped=svgNode('g',{'clip-path':`url(#sentinel-flag-${i})`});clipped.append(svgNode('use',{href:flag,x:p.x-r*1.35,y:p.y-r*1.35,width:r*2.7,height:r*2.7}));g.append(clipped);}
      else{const label=svgNode('text',{x:p.x,y:p.y+4,class:'country-node-label'});label.textContent=p.code||'?';g.append(label);}
      const textNode=svgNode('text',{x:p.x+(i===1||i===3?-1:1)*(r+6),y:p.y+4,class:'country-node-share','text-anchor':i===1||i===3?'end':'start'});textNode.textContent=(p.code||'?')+' '+p.share.toLocaleString(undefined,{maximumFractionDigits:1})+'%';
      const title=svgNode('title',{});title.textContent=`${p.label}: ${fmt(p.count)} of ${fmt(total)} retained records`;g.append(textNode,title);children.push(g);
    });
    syncSvg(svg,[defs,...children]);
  }
  function renderPorts(groups){
    const svg=el('port-constellation'),node=svgSpec;
    const palette=sentinelPortPalette;
    const nodes=portNodes(groups),children=[];
    if(svg.hidden!==!nodes.length)svg.hidden=!nodes.length;const empty=el('port-empty');if(empty.hidden!==Boolean(nodes.length))empty.hidden=Boolean(nodes.length);
    if(nodes.length){
      for(const [i,p] of nodes.entries()){const link=node('line',{x1:120,y1:94,x2:p.x,y2:p.y,class:'port-link',style:`--port-accent:${palette[i%palette.length]}`});link.key='link:'+p.key;children.push(link);}
      if(sentinel){
        const defs=node('defs',{}),glow=node('radialGradient',{id:'sentinel-port-hub-glow'});
        glow.append(node('stop',{'stop-color':'#75eaff','stop-opacity':'.32'}),node('stop',{offset:'1','stop-color':'#75eaff','stop-opacity':'0'}));defs.append(glow);
        children.unshift(defs,node('circle',{cx:120,cy:94,r:47,fill:'url(#sentinel-port-hub-glow)'}));
        const halo=node('circle',{cx:120,cy:94,r:25,class:'country-node-halo'}),orbit=node('circle',{cx:120,cy:94,r:21,class:'sentinel-port-orbit'});halo.key='hub-halo';orbit.key='hub-orbit';children.push(halo,orbit);
      }
      const hub=node('circle',{cx:120,cy:94,r:17,class:'port-hub'}),mark=node('path',{d:sentinel?'M108 90L120 84 132 90 120 96Z M108 96L120 102 132 96':'M110 88H130 M110 94H130 M110 100H130',class:'port-hub-mark'});hub.key='hub';mark.key='hub-mark';children.push(hub,mark);
      for(const [i,p] of nodes.entries()){
        const accent=palette[i%palette.length],g=node('g',{style:`--port-accent:${accent}`});if(sentinel)g.append(node('circle',{cx:p.x,cy:p.y,r:p.r+3,class:'sentinel-port-orbit'}));g.append(
          node('circle',{cx:p.x,cy:p.y,r:p.r,class:'port-node'}),
          node('text',{x:p.x,y:p.y-2,class:'port-label','font-size':Math.min(p.label.length>5?11:15,9+(p.r-15)*.4)+'px'},p.label),
          node('text',{x:p.x,y:p.y+Math.min(14,p.r*.48),class:'port-count','font-size':(9+(p.r-15)*.33)+'px'},fmt(p.count))
        );g.key=p.key;if(sentinel){g.attrs['data-port-key']=p.key;g.append(node('title',{},`${p.label}: ${fmt(p.count)} retained firewall records`));}children.push(g);
      }
    }
    syncSvg(svg,children);
  }
  function pulsePorts(fresh,now){
    if(!sentinel||!canPulse()||document.documentElement.dataset.sentinelMotion!=='on'||(source==='demo'&&latest?.demo?.paused)||now-lastPortPulse<1000||!fresh?.length)return;
    const keys=new Set(window.threatMapStats.groups(fresh,'port').filter(g=>g.known).map(g=>g.key));
    const nodes=[...el('port-constellation').querySelectorAll('[data-port-key]')].filter(n=>keys.has(n.dataset.portKey));
    if(!nodes.length)return;
    lastPortPulse=now;
    for(const n of nodes){
      const old=n.querySelector('.sentinel-port-pulse');old?.remove();
      const ring=n.querySelector('.port-node'),pulse=ring.cloneNode(false);pulse.setAttribute('class','sentinel-port-pulse');pulse.addEventListener('animationend',()=>pulse.remove(),{once:true});n.append(pulse);
    }
  }
  function ranks(d,reset,now){
    if(!reset&&now-lastRanks<1000)return;
    lastRanks=now;rankDirty=false;
    for(const f of minimal?['country']:['country','port']){
      const allGroups=window.threatMapStats.groups(d.events,f);if(instruments&&f==='country')write('ops-countries',fmt(allGroups.filter(g=>g.known).length));const groups=allGroups.slice(0,5),key=JSON.stringify([d.events.length,groups]);if(rendered.get('rank-'+f)===key)continue;
      const list=el('rank-'+f),prior=new Map([...list.children].map((n,i)=>[n.dataset.key,i]));rendered.set('rank-'+f,key);
      const items=groups.length?groups:[null];
      reconcileChildren(list,items,g=>g?'rank:'+g.key:'empty',g=>{
        const li=document.createElement('li');
        if(!g){li.textContent='No recent packets';return li;}
        li.dataset.key=g.key;li.append(document.createElement('span'),document.createElement('b'),document.createElement('i'));return li;
      },(li,g,i)=>{
        if(!g)return;
        const [label,count,bar]=li.children;
        if(sentinel&&f==='port')setStyle(li,'--port-accent',sentinelPortPalette[i%5]);
        if(!minimal&&f==='country'&&g.known)setCountryLabel(label,g.key.slice(2),g.label);
        else{setText(label,g.label);if(label.title!==g.label)label.title=g.label;}
        const share=100*g.count/d.events.length;
        setText(count,fmt(g.count)+(instruments?' · '+share.toLocaleString(undefined,{maximumFractionDigits:1})+'%':''));
        setStyle(bar,'width',(instruments?share:100*g.count/groups[0].count)+'%');
        if(!minimal&&!reset&&canPulse()&&prior.get(g.key)!==i)restartPulse(li,'rank-change');else if(li.classList.contains('rank-change')||li.classList.contains('rank-change-alt'))clearPulse(li,'rank-change');
      });
      setText(list.parentElement.querySelector('.rank-scope'),`Recent firewall · ${d.events.length}/100 retained${f==='port'?' · TCP/UDP':''}`);
      if(f==='country'&&sentinel)renderCountries(groups,d.events.length);
      if(f==='port'){if(ops||tactical){const empty=el('port-empty');if(empty.hidden!==Boolean(groups.length))empty.hidden=Boolean(groups.length);}else renderPorts(groups);}
    }
  }
  function apply(d,delta){
    const reset=delta.reset||baseline,now=performance.now(),next=totals(d),old=latest?totals(latest):next;
    // Period reports are source-local, not session counters; a fresh report may arrive before the baseline snapshot.
    if(reset){clearEffects(true);rendered.clear();}baseline=false;
    for(const f of fields){
      write('session-'+f,fmt(next[f]));
      const diff=reset?0:next[f]-old[f];
      if(!nexus&&!minimal&&!reset&&next[f]>old[f]){pendingDelta[f]=(pendingDelta[f]||0)+diff;flushPulse(f,now);}
    }
    mode(now,reset?0:fields.slice(1).reduce((n,f)=>n+Math.max(0,next[f]-old[f]),0));
    latest=d;
    renderMix(next);if(instruments||tree)renderOpsSnapshot(d);
    observation.update(now,{reset,paused:source==='demo'&&d.demo.paused,fresh:newProtectionRecord(next,old)});renderObservation(now);
    if(reset){lastBriefing=-Infinity;rotation.clear();}
    renderBriefing(now,reset);
    if(!nexus&&(reset||delta.changed||delta.ipsChanged||delta.blocklistsChanged)){window.threatMapUpdate(d.events,delta.fresh,reset,d.ips.events,delta.freshIPS,d.blocklists.events,delta.freshBlocklists);}
    if(!nexus&&!reset&&delta.freshDNS)window.threatMapDNSHit(true);
    if(nexus)renderNexus(d,delta,reset);
    if(!instruments&&!minimal&&!tree)for(const f of fields.slice(1))rows(f);
    if(!nexus&&(reset||delta.changed)){rankDirty=true;ranks(d,reset,now);}
    if(!nexus&&!minimal&&!reset&&delta.changed)pulsePorts(delta.fresh,now);
    write('sr-receiver',source==='demo'?(d.demo.paused?'Demo generator: Paused':'Demo generator: Running'):'UDP listener: Active · '+(d.last_received?'Logs observed':'Waiting for logs'));
    updateAge();
    write('sr-geo',source==='demo'?'GeoIP: Fictional associations':'GeoIP: '+(d.geoip.enabled?(d.geoip.verified?'Verified':'Unverified'):'Unavailable'));
    write('sr-privacy',window.threatMapOverviewHelpers.privacyLabel(d.dns,source==='demo')+' · details hidden');
    const wasStale=document.documentElement.classList.contains('snapshot-stale');
    document.documentElement.classList.remove('snapshot-stale');
    if(nexus){if(wasStale&&!tree)refreshNexusLabels();startNexusMotion();}
    if(sentinel&&(reset||wasStale))updateMetricTrends(previousActivity);
    if(tactical)watchMotion(now);
  }
  function status(s){write('sr-transport',s);if(tactical||nexus){
    const lights=tacticalStatusLights(s,Boolean(latest),source==='demo'&&latest?.demo?.paused);
    setAttr(el('sr-transport'),'data-active',lights.connected);
    setAttr(el('sr-receiver'),'data-active',lights.receiver);
  }const stale=/unreachable|reconnecting|invalid|unavailable|retrying|hidden/i.test(s);document.documentElement.classList.toggle('snapshot-stale',stale);if(stale){if(tree)treeClock.update(performance.now(),false);if(sentinel)write('sentinel-receiver-age','Last receipt unavailable · stale');clearEffects();baseline=true;observation.clear('Observation unavailable');renderObservation(performance.now());displayBriefing('Observation interrupted','Last snapshot retained','Waiting for transport');}}
  const svgNode=(tag,attrs)=>{const n=document.createElementNS('http://www.w3.org/2000/svg',tag);for(const [k,v] of Object.entries(attrs))n.setAttribute(k,v);return n;};
  function renderOpsSnapshot(d){
    write('ops-geo',source==='demo'?'Fictional associations':d.geoip.enabled?`${d.geoip.created||'Date unavailable'} · ${d.geoip.verified?'Verified':'Unverified'}`:'Unavailable');
    renderOpsFeed();
  }
  function renderOpsFeed(){
    if(!latest)return;
    const rows=mergedRows(latest,minutes,tree?treeFeedLimit:tactical?10:5),key=JSON.stringify(rows);if(rendered.get('ops-feed')===key)return;rendered.set('ops-feed',key);
    reconcileChildren(el('ops-feed-rows'),rows.length?rows:[null],r=>r?JSON.stringify(r):'empty',r=>{
      const tr=document.createElement('tr');
      if(!r){const td=document.createElement('td');td.colSpan=4;td.textContent='No recent observations';tr.append(td);return tr;}
      tr.className='source-'+r.family;
      const values=[clock(new Date(r.stamp),r.aggregate)+(r.aggregate?' UTC':''),familyLabels[r.family]+(r.aggregate?' · minute':''),r.country,r.detail];
      values.forEach((value,i)=>{const td=document.createElement('td');
        if(i===2&&r.code&&r.country)setCountryLabel(td,r.code,sentinel||tactical?r.code:r.country);
        else if((sentinel||tactical)&&i===1){const glyph=document.createElement('span');glyph.className='sentinel-feed-glyph';glyph.setAttribute('aria-hidden','true');td.append(glyph,r.family==='dns'?(r.aggregate?'DNS · min':'DNS'):familyLabels[r.family]);}
        else td.textContent=(sentinel||tactical)&&i===3?r.compact:value;
        td.title=i===0?new Date(r.stamp).toISOString():(value||'');
        if((sentinel||tactical)&&(i===1||i===2||i===3))td.setAttribute('aria-label',value);
        tr.append(td);});return tr;},()=>{});
  }
  let nexusPositions=[],nexusSignals=[],nexusDrawables=[],nexusFrame=0,nexusPhase=0,nexusElapsed=0,nexusLastTick=null,nexusNextPaint=null,nexusDNS=null,nexusBucket=-1,nexusRotationMode=null,nexusGeometryState=nexusDefaultGeometry;
  const nexusLabelLayer=nexus&&!tree?nexusLabelRenderer(el('nexus-label-layer'),()=>document.createElement('canvas')):null;
  const nexusForcedColors=nexus&&!tree&&window.matchMedia?.('(forced-colors: active)');
  // The graph uses the existing relationship wallboard shell, but has its own
  // fixed hierarchical layout. One bounded RAF animates only tree effects.
  const treeThermal=treeMemory(thermalDuration*1000),treeClock=treeObservationClock();
  let treeRecency=new Map(),treeBirth=new Map(),treeIdentity='',treeGraph=treeLayout([]),treeKey='',treeFrame=0,treeLast=null,treeSignals=[],treeTime=0,treePaintAt=0,treeVisuals=[],treeLights=[],treeRootPulse=null;
  function stopTreeMotion(){
    if(treeFrame)cancelAnimationFrame(treeFrame);
    treeFrame=0;treeLast=null;treeSignals=[];treePaintAt=0;
    el('nexus-orbit').classList.remove('tree-sway');
    for(const light of treeLights)setAttr(light,'visibility','hidden');
    if(treeRootPulse)setAttr(treeRootPulse,'visibility','hidden');
  }
  function paintTree(){
    const now=treeClock.read();
    for(const {item,element,edge} of treeVisuals){
      const look=treeAppearance(treeRecency.get(item.id),now,thermalDuration*1000);
      const grow=nexusMotionAllowed()?Math.min(1,Math.max(0,(now-(treeBirth.get(item.id)??-treeGrowMs))/treeGrowMs)):1;
      const opacity=look.opacity*grow;
      setAttr(element,'opacity',opacity.toFixed(3));
      const warm=Math.round(look.warmth*100),cold=100-warm;
      if(edge){
        const step=Math.round(look.width*100),progress=Math.round(grow*100),key=[step,progress,warm].join(':');
        if(item.paintStep!==key){
          item.paintStep=key;
          setAttr(element,'d',treeRibbon(item,progress/100,step/100));
          setAttr(element,'style',`--tree-life:${warm}%;`);
        }
      }else setAttr(element,'style',`--tree-life:${warm}%;--tree-cold:${cold}%;`);
    }
    treeSignals=treeSignals.filter(s=>treeTime-s.time<treeSignalMs+500);
    let pulse=null;
    for(let i=0;i<treeLights.length;i++){
      const group=treeLights[i],signal=treeSignals[i];
      if(!signal){setAttr(group,'visibility','hidden');continue;}
      const progress=Math.min(1,(treeTime-signal.time)/treeSignalMs);
      if(progress>=.96&&signal.direction!=='outbound')pulse={family:signal.family,alpha:Math.max(0,1-(treeTime-signal.time-treeSignalMs*.96)/600)};
      const route=treeRoute(treeGraph,signal);
      if(!route||progress>=1){setAttr(group,'visibility','hidden');continue;}
      setAttr(group,'visibility','visible');setAttr(group,'style','stroke:'+nexusColors[signal.family]);
      const head=signal.direction==='outbound'?progress:1-progress;
      [...group.children].forEach((path,j)=>{
        const offset=(j-2)*.034;
        setAttr(path,'d',route);setAttr(path,'stroke-dashoffset',String(-(head+offset)));
      });
    }
    if(treeRootPulse){
      setAttr(treeRootPulse,'visibility',pulse?'visible':'hidden');
      if(pulse){setAttr(treeRootPulse,'style','stroke:'+nexusColors[pulse.family]);setAttr(treeRootPulse,'opacity',pulse.alpha);setAttr(treeRootPulse,'stroke-width',String(2+3*pulse.alpha));}
    }
  }
  function treeGrowing(){return [...treeBirth.values()].some(t=>treeClock.read()-t<treeGrowMs);}
  function treeClockRunning(d=latest){return !document.hidden&&!document.documentElement.classList.contains('snapshot-stale')&&!(source==='demo'&&d?.demo?.paused);}
  function startTreeMotion(){
    if(!nexusMotionAllowed()||treeFrame)return;
    el('nexus-orbit').classList.add('tree-sway');
    if(!treeSignals.length&&!treeGrowing())return;
    treeFrame=requestAnimationFrame(treeTick);
  }
  function treeTick(now){
    treeFrame=0;
    if(!nexusMotionAllowed()){stopTreeMotion();return;}
    if(treeLast===null)treeLast=now;
    const dt=Math.max(0,Math.min(100,now-treeLast));treeLast=now;treeTime+=dt;
    treeClock.update(now,treeClockRunning());
    if(now>=treePaintAt){treePaintAt=now+32;paintTree();}
    if(treeSignals.length||treeGrowing())startTreeMotion();else{treeLast=null;paintTree();}
  }
  function renderTree(d,delta={},reset=false){
    const svg=el('nexus-orbit'),motion=nexusMotionAllowed(),rect=svg.getBoundingClientRect(),width=Math.max(800,Math.min(1800,Math.round((rect.height?rect.width/rect.height:12/7)*700/20)*20)),limit=Math.min(treeLimit,Math.max(4,Math.floor(width/100)));
    const identity=JSON.stringify([source,d.firewall_id??0,d.session??'',d.demo?.generation??null]);
    const sameIdentity=identity===treeIdentity;
    if(reset){stopTreeMotion();treeClock.reset();treeBirth.clear();treeKey='';treeIdentity=identity;}
    const now=treeClock.update(performance.now(),treeClockRunning(d)),fresh=reset?[]:nexusPeers({events:delta.fresh,ips:{events:delta.freshIPS},blocklists:{events:delta.freshBlocklists}});
    if(reset)treeThermal.restore(nexusPeers(d),now,treeSnapshotReference(d),sameIdentity);else treeThermal.observe(fresh,now);
    const data=thermalDuration>0?treeThermal.groups(now,limit):treeGroups(d,limit),groups=data.nodes;
    treeRecency=data.times??new Map();
    const current=new Set(groups.map(g=>g.code));
    const key=JSON.stringify([groups,width]);
    if(key!==treeKey){
      treeKey=key;treeGraph=treeLayout(groups,width);
      const previousBirth=treeBirth;treeBirth=new Map(treeGraph.nodes.filter(n=>!['root','dns'].includes(n.kind)).map(n=>[n.id,previousBirth.get(n.id)??(motion&&!reset?now:now-treeGrowMs)]));
      setAttr(svg,'viewBox',`0 0 ${treeGraph.width} 700`);
      const node=svgSpec,defs=node('defs'),children=[defs],canopy=node('g',{class:'tree-canopy'}),faces=node('g');canopy.key='canopy';faces.key='faces';
      for(const e of treeGraph.edges){const p=node('path',{class:'tree-branch','data-tree-kind':e.kind,'data-tree-edge':e.id,d:treeRibbon(e)});p.key='edge-'+e.id;(e.kind==='dns'?children:canopy.children).push(p);}
      for(const n of treeGraph.nodes){
        if(n.kind==='trunk')continue;
        const g=node('g',{class:'tree-'+n.kind,'data-tree-node':n.id,transform:`translate(${n.x} ${n.y})`});g.key=n.id;
        const text=(label,y,cls='')=>node('text',{y,class:cls},label);
        if(n.kind==='root'){
          g.append(node('rect',{x:-105,y:-29,width:210,height:57,rx:25,class:'tree-root-face'}),node('path',{d:'M-82 -13L-70 -8V2Q-72 12 -82 16Q-92 12 -94 2V-8Z',class:'nexus-shield'}),node('text',{x:10,y:-1,class:'tree-root-title'},wallboardLabel),node('text',{x:10,y:15,class:'tree-root-subtitle'},'FIREWALL'));
        }else if(n.kind==='country'){
          const r=n.radius,clip=node('clipPath',{id:'tree-flag-'+n.code});clip.key=n.code;clip.append(node('circle',{r:r-2}));defs.append(clip);
          g.append(node('circle',{r,class:'nexus-country-face'}));
          const flag=node('g',{'clip-path':`url(#tree-flag-${n.code})`});flag.append(node('use',{href:countryFlag(n.code),x:-r*1.6,y:-r*1.6,width:3.2*r,height:3.2*r}));g.append(flag);
          const max=Math.max(5,Math.floor((n.span-22)/7));g.append(text(n.label.length>max?n.label.slice(0,max-1)+'…':n.label,r+12,'tree-country-name'),text(String(n.count),r+25,'tree-count'),node('title',{},n.label+' · '+(n.count+(thermalDuration>0?' active-tip observations':' retained mapped records'))));
        }else if(n.kind==='family'||n.kind==='port'){
          const label=n.label,r=n.kind==='port'?13:15;
          g.append(node('circle',{r,class:'tree-family-face',style:'--tree-family-color:'+nexusColors[n.family]}),text(label,3.2,'tree-small'),node('title',{},(n.kind==='family'?{FW:'Firewall',BL:'Blocklist',IPS:'IPS'}[label]:'Destination port '+label)+' · '+(n.count+(thermalDuration>0?' active-tip observations':' retained records'))));
        }else{
          const max=Math.max(6,Math.floor(((n.span||100)-12)/6.5)),title=n.label.length>max?n.label.slice(0,max-1)+'…':n.label,wide=n.kind==='dns'?84:Math.min(126,Math.max(42,title.length*6.4+14));
          g.append(node('rect',{x:-wide/2,y:-13,width:wide,height:26,rx:10,class:'tree-geo-face'}),text(title,4,'tree-region-label'),node('title',{},n.label+(n.kind==='dns'?' · Local rule hits':' · '+n.count+(thermalDuration>0?' active-tip observations':' retained mapped records'))));
        }
        (n.kind==='root'||n.kind==='dns'?children:faces.children).push(g);
      }
      const lightGroup=node('g',{class:'tree-lights','aria-hidden':'true'});lightGroup.key='lights';
      for(let i=0;i<8;i++){const g=node('g',{visibility:'hidden'});g.key='signal-'+i;for(const [opacity,w] of [[.12,2],[.4,3],[1,4],[.4,3],[.12,2]])g.append(node('path',{pathLength:'1','stroke-dasharray':'.042 1.1','stroke-opacity':opacity,'stroke-width':w}));lightGroup.append(g);}
      canopy.append(lightGroup,faces);children.splice(2,0,canopy);
      const pulse=node('rect',{x:treeGraph.width/2-110,y:614,width:220,height:67,rx:29,class:'tree-root-pulse',visibility:'hidden'});pulse.key='pulse';children.push(pulse);
      syncSvg(svg,children);
      const nodeElements=new Map([...svg.querySelectorAll('[data-tree-node]')].map(e=>[e.dataset.treeNode,e]));
      const edgeElements=new Map([...svg.querySelectorAll('[data-tree-edge]')].map(e=>[e.dataset.treeEdge,e]));
      treeVisuals=[...treeGraph.nodes.filter(item=>item.kind!=='trunk').map(item=>({item,element:nodeElements.get(item.id),edge:false})),...treeGraph.edges.map(item=>({item,element:edgeElements.get(item.id),edge:true}))];
      treeLights=[...svg.querySelector('.tree-lights').children];treeRootPulse=svg.querySelector('.tree-root-pulse');
    }
    if(!reset&&motion){
      if(delta.freshDNS)fresh.push({family:'dns',direction:'inbound'});
      for(const peer of fresh){
        if(treeSignals.length>=8)break;
        if(!treeRoute(treeGraph,peer)||peer.code&&!current.has(peer.code)||treeSignals.some(s=>s.code===peer.code&&s.family===peer.family))continue;
        treeSignals.push({...peer,time:treeTime});
      }
    }
    write('nexus-scope',`${thermalDuration>0?'Active tips · '+thermalDuration/60+' min memory':'Retained mapped records'} · ${data.nodes.length}/${data.countries} countries${data.omitted?' · '+fmt(data.omitted)+' other observations':''}`);
    setAttr(svg,'aria-label',data.nodes.length?data.nodes.map(n=>n.label+': '+n.count).join('; '):(thermalDuration>0?'Waiting for newly observed activity; local DNS':'No retained mapped records; local DNS'));
    if(!motion)stopTreeMotion();paintTree();startTreeMotion();
  }
  function showNexusLabels(visible){
    const svg=el('nexus-orbit'),canvas=el('nexus-label-layer');
    if(canvas.hidden===visible){svg.classList.toggle('nexus-raster-labels',visible);canvas.hidden=!visible;}
  }
  function paintNexusLabels(){
    showNexusLabels(nexusMotionAllowed()&&!nexusForcedColors?.matches&&nexusLabelLayer.paint(nexusPhase,nexusGeometryState));
  }
  function refreshNexusLabels(draw=true){
    if(!nexusMotionAllowed()||nexusForcedColors?.matches||!nexusPositions.length){nexusLabelLayer.reset();showNexusLabels(false);return;}
    const svg=el('nexus-orbit'),rect=svg.getBoundingClientRect(),
      view=nexusLabelViewport(rect.width,rect.height,nexusGeometryState.width,window.devicePixelRatio),
      name=svg.querySelector('.nexus-country-label'),count=svg.querySelector('.nexus-country-count');
    if(!name||!count){nexusLabelLayer.reset();showNexusLabels(false);return;}
    const style=getComputedStyle(name),palette={family:style.fontFamily,weight:style.fontWeight,text:style.fill,muted:getComputedStyle(count).fill};
    if(nexusLabelLayer.prepare(nexusPositions,view,palette)){if(draw)paintNexusLabels();}else showNexusLabels(false);
  }
  const heartbeatProfile=[[.10,1.3],[.30,2.1],[.10,1.3]];
  const nexusColors={matched:'var(--security-firewall)',blocklists:'var(--security-blocklists)',ips:'var(--security-ips)',dns:'var(--security-dns)'};
  function nexusMotionAllowed(){return canPulse()&&!document.documentElement.classList.contains('snapshot-stale')&&!(source==='demo'&&latest?.demo?.paused);}
  function stopNexusMotion(){
    if(tree){stopTreeMotion();return;}
    if(nexusFrame)cancelAnimationFrame(nexusFrame);
    nexusFrame=0;nexusLastTick=null;nexusNextPaint=null;nexusSignals=[];
    nexusLabelLayer.reset();showNexusLabels(false);
    for(const d of nexusDrawables){setAttr(d.idle,'visibility','hidden');setAttr(d.trail,'visibility','hidden');}
    if(nexusDNS)setAttr(nexusDNS,'visibility','hidden');
  }
  function paintNexus(now,motion,advance=true){
    if(motion&&advance){
      if(nexusLastTick!==null)nexusElapsed+=Math.min(120,Math.max(0,now-nexusLastTick));
      nexusLastTick=now;nexusPhase=(nexusElapsed%nexusTurnMs)/nexusTurnMs*2*Math.PI;
    }
    nexusSignals=nexusSignals.filter(s=>now-s.time<nexusSignalMs);
    const active=new Map(nexusSignals.filter(s=>s.code).map(s=>[s.code,s]));
    for(const d of nexusDrawables){
      const p={...d.p,...nexusOrbitPoint(d.p,nexusPhase,nexusGeometryState)},curve=nexusCurve(p);
      setAttr(d.contact,'transform',nexusTransform(p));
      setAttr(d.link,'d',nexusPath(curve));
      const signal=motion?active.get(p.code):null;
      setAttr(d.idle,'visibility',motion&&!signal?'visible':'hidden');
      setAttr(d.trail,'visibility',signal?'visible':'hidden');
      if(!motion)continue;
      if(signal){
        const t=Math.max(0,Math.min(1,(now-signal.time)/nexusSignalMs)),progress=signal.direction==='outbound'?1.13-1.26*t:-.13+1.26*t;
        const paths=nexusLightSegments(curve,progress,nexusTrailProfile,.26);
        setAttr(d.trail,'style','stroke:'+nexusColors[signal.family]);
        for(let i=0;i<paths.length;i++)setAttr(d.trail.children[i],'d',paths[i]);
        setAttr(d.trail,'opacity',Math.min(1,t*12,(1-t)*12));
      }else{
        const paths=nexusLightSegments(curve,nexusHeartbeat(p.code,nexusElapsed),heartbeatProfile,.19);
        for(let i=0;i<paths.length;i++)setAttr(d.idle.children[i],'d',paths[i]);
      }
    }
    if(motion)paintNexusLabels();else showNexusLabels(false);
    const dns=motion?nexusSignals.find(s=>s.family==='dns'):null;
    if(nexusDNS){
      setAttr(nexusDNS,'visibility',dns?'visible':'hidden');
      if(dns){const t=(now-dns.time)/nexusSignalMs;setAttr(nexusDNS,'r',71+18*t);setAttr(nexusDNS,'opacity',Math.max(0,1-t));}
    }
  }
  function nexusTick(now){
    if(!nexusMotionAllowed()){stopNexusMotion();return;}
    const next=nexusPaintDeadline(now,nexusNextPaint);
    if(next!==null){
      nexusNextPaint=next;paintNexus(now,true);
      if(latest&&Math.floor(nexusElapsed/nexusPortWindowMs)!==nexusBucket){
        renderNexus(latest,{fresh:[],freshIPS:[],freshBlocklists:[]},false);
      }
    }
    if(nexusDrawables.length||nexusSignals.length)nexusFrame=requestAnimationFrame(nexusTick);else{nexusFrame=0;nexusLastTick=null;nexusNextPaint=null;}
  }
  function startNexusMotion(){
    if(tree){startTreeMotion();return;}
    if(!nexusMotionAllowed()||nexusFrame||(!nexusDrawables.length&&!nexusSignals.length))return;
    nexusLastTick=null;nexusNextPaint=null;nexusFrame=requestAnimationFrame(nexusTick);
  }
  function renderNexus(d,delta,reset){
    if(tree){renderTree(d,delta,reset);return;}
    const svg=el('nexus-orbit'),data=nexusGroups(d),rotating=el('map-animate').checked;
    if(reset||nexusRotationMode!==rotating){nexusRotationMode=rotating;nexusPositions=[];nexusSignals=[];nexusPhase=0;nexusElapsed=0;nexusLastTick=null;}
    const geometry=nexusResizeGeometry(svg);
    if(geometry.width!==nexusGeometryState.width){
      nexusGeometryState=geometry;
      setAttr(svg,'viewBox',`${(1000-geometry.width)/2} 0 ${geometry.width} 700`);
    }
    nexusBucket=rotating?Math.floor(nexusElapsed/nexusPortWindowMs):0;
    const phase=(nexusBucket*nexusPortWindowMs%nexusTurnMs)/nexusTurnMs*2*Math.PI,key=JSON.stringify([data,rotating,nexusBucket,geometry.width]);
    const needsPacking=reset||rendered.get('nexus-groups')!==key;
    if(needsPacking){nexusPositions=nexusLayout(data.nodes,nexusPositions,rotating,undefined,phase,geometry);rendered.set('nexus-groups',key);}
    // A window advance is not a visual change if all placements still fit.
    // Keep the existing SVG nodes, transforms and active light paths intact.
    const paintKey=needsPacking?JSON.stringify([data.countries,data.omitted,data.nodes.map(p=>[p.code,p.count]),nexusPositions,geometry.width]):null;
    const changed=reset||(needsPacking&&rendered.get('nexus-paint')!==paintKey);
    if(changed)rendered.set('nexus-paint',paintKey);
    const now=performance.now();
    nexusSignals=nexusSignals.filter(s=>now-s.time<nexusSignalMs);
    if(!reset&&nexusMotionAllowed()){
      const fresh=nexusPeers({events:delta.fresh,ips:{events:delta.freshIPS},blocklists:{events:delta.freshBlocklists}});
      const visible=new Set(nexusPositions.map(p=>p.code)),active=new Set(nexusSignals.map(s=>s.code));
      for(const p of fresh){
        if(!visible.has(p.code)||active.has(p.code)||nexusSignals.length>=8)continue;
        nexusSignals.push({...p,time:now});active.add(p.code);
      }
      if(delta.freshDNS&&!nexusSignals.some(s=>s.family==='dns'))nexusSignals.push({family:'dns',time:now});
    }
    if(!changed){refreshNexusLabels();startNexusMotion();return;}
    const node=svgSpec,children=[],defs=node('defs');
    const core=node('g',{class:'nexus-core'});core.key='core';
    for(const r of [78,94,110])core.append(node('circle',{cx:500,cy:350,r,class:'nexus-ring'}));
    core.append(node('circle',{cx:500,cy:350,r:64,class:'nexus-core-face'}),node('path',{d:'M500 307L520 315V331Q520 344 500 353Q480 344 480 331V315Z',class:'nexus-shield'}),node('text',{x:500,y:374,class:'nexus-core-name'},wallboardLabel),node('text',{x:500,y:393,class:'nexus-core-label'},'FIREWALL'));
    for(const p of nexusPositions){
      const group=node('g',{'data-nexus-link':p.code});group.key='link-'+p.code;
      group.append(node('path',{class:'nexus-link',d:nexusPath(nexusCurve({...p,...nexusOrbitPoint(p,nexusPhase,nexusGeometryState)}))}));
      const idle=node('g',{class:'nexus-heartbeat',visibility:'hidden'}),trail=node('g',{class:'nexus-event-light',visibility:'hidden'});
      for(const [opacity,width] of heartbeatProfile)idle.append(node('path',{'stroke-opacity':opacity,'stroke-width':width}));
      for(const [opacity,width] of nexusTrailProfile)trail.append(node('path',{'stroke-opacity':opacity,'stroke-width':width*1.6}));
      group.append(idle,trail);children.push(group);
    }
    const dns=node('circle',{cx:500,cy:350,r:71,class:'nexus-dns-pulse',visibility:'hidden'});dns.key='dns';children.push(dns,core);
    for(const p of nexusPositions){
      const position=nexusOrbitPoint(p,nexusPhase,nexusGeometryState);
      const g=node('g',{class:'nexus-contact','data-nexus-contact':p.code,transform:nexusTransform(position)});g.key=p.code;
      const clip=node('clipPath',{id:'nexus-flag-'+p.code});clip.key=p.code;clip.append(node('circle',{cx:0,cy:0,r:p.r-3}));defs.append(clip);
      g.append(node('circle',{r:p.r,class:'nexus-country-face'}));
      const flag=node('g',{'clip-path':`url(#nexus-flag-${p.code})`});flag.append(node('use',{href:countryFlag(p.code),x:-p.r*1.6,y:-p.r*1.6,width:p.r*3.2,height:p.r*3.2}));g.append(flag);
      const labels=nexusLabels(p),text=label=>node('text',{x:0,y:label.y+(label.kind==='port-label'?0:label.dy),class:'nexus-'+label.kind,style:`font-size:${label.size}px`},label.text);
      g.append(text(labels[0]),text(labels[1]),node('title',{},p.label+': '+fmt(p.count)+' retained mapped records'));
      const portLinks=[],portBubbles=[];
      p.ports.forEach(([port,count],i)=>{
        const {x:sy,y:ty,r}=p.satellites[i];
        const link=node('line',{x1:sy*p.r/Math.hypot(sy,ty),y1:ty*p.r/Math.hypot(sy,ty),x2:sy,y2:ty,class:'nexus-port-link'});link.key='port-link-'+port;
        const bubble=node('g',{class:'nexus-port',style:`transform:translate(${sy}px,${ty}px)`});bubble.key='port-'+port;
        bubble.append(node('circle',{r,class:'nexus-port-face'}),text(labels[i+2]),node('title',{},port+': '+count+' records'));
        portLinks.push(link);portBubbles.push(bubble);
      });
      g.append(...portLinks,...portBubbles);children.push(g);
    }
    const shown=new Set(nexusPositions.map(p=>p.code)),omitted=data.omitted+data.nodes.filter(p=>!shown.has(p.code)).reduce((sum,p)=>sum+p.count,0);
    syncSvg(svg,[defs,...children]);write('nexus-scope',`Retained mapped records · ${nexusPositions.length}/${data.countries} countries${omitted?' · '+fmt(omitted)+' other records':''}`);
    setAttr(svg,'aria-label',nexusPositions.length?nexusPositions.map(p=>p.label+': '+p.count).join('; '):'No retained mapped records');
    const links=new Map([...svg.querySelectorAll('[data-nexus-link]')].map(e=>[e.dataset.nexusLink,e]));
    const contacts=new Map([...svg.querySelectorAll('[data-nexus-contact]')].map(e=>[e.dataset.nexusContact,e]));
    nexusDrawables=nexusPositions.map(p=>{const [link,idle,trail]=links.get(p.code).children;return {p,link,idle,trail,contact:contacts.get(p.code)};});
    nexusDNS=svg.querySelector('.nexus-dns-pulse');
    refreshNexusLabels(false);paintNexus(now,nexusMotionAllowed(),false);startNexusMotion();
  }
  function renderMinimalActivity(d){
    const coverage=el('minimal-coverage'),svg=el('ops-trend-chart');
    const name=({'1h':'Last hour','24h':'Last 24 hours','7d':'Last 7 days'})[period];
    coverage.textContent=d?`Session totals · Rates/chart: ${name} · ${fmt(d.observed_seconds/60)}/${fmt(d.requested_seconds/60)} min observed`:`Session totals · ${name} rates/chart unavailable`;
    coverage.title=el('activity-coverage').textContent;
    if(tree){
      const length=d?.buckets?.length||0,from=Date.parse(d?.from),to=Date.parse(d?.to);
      const time=t=>new Date(t).toISOString().slice(period==='1h'?11:5,16).replace('T',' ');
      write('tree-activity-axis',length&&Number.isFinite(from)&&Number.isFinite(to)?`${time(from)} → ${time(to)} UTC · ${d.requested_seconds/length/60}-min buckets`:'Activity history unavailable');
      coverage.textContent=d?`Session totals · ${name} · ${fmt(d.observed_seconds/60)}/${fmt(d.requested_seconds/60)} min observed · Individual scales (records/bucket) · gaps: missing · open marks: partial`:`Session totals · ${name} activity unavailable`;
      const key=JSON.stringify([d?.from,d?.to,d?.requested_seconds,d?.buckets]);
      if(rendered.get('tree-charts')===key)return;
      rendered.set('tree-charts',key);
      for(const {family,peak,runs,partial} of minimalActivityPaths(d,true)){
        const chart=el('tree-chart-'+family),id='tree-fill-'+family,defs=svgNode('defs',{}),gradient=svgNode('linearGradient',{id,x1:'0%',x2:'0%',y1:'0%',y2:'100%',gradientUnits:'objectBoundingBox'});
        gradient.append(svgNode('stop',{offset:0,'stop-color':'var(--source-color)','stop-opacity':.40}),svgNode('stop',{offset:1,'stop-color':'var(--source-color)','stop-opacity':.02}));defs.append(gradient);
        const hasData=runs.length||partial.length;
        const nodes=hasData?[defs,svgNode('path',{d:'M12 91H988',class:'tree-chart-baseline'})]:[];
        for(const {line,area} of runs){
          if(area)nodes.push(svgNode('path',{d:area,fill:`url(#${id})`}));
          nodes.push(svgNode('path',{d:line,class:'tree-chart-line'}));
        }
        for(const p of partial){
          const mark=svgNode('path',{d:`M${p.x-6} ${p.y}l6 -4 6 4 -6 4Z`,class:'tree-chart-partial'});
          const title=svgNode('title',{});title.textContent=`${p.start} · ${fmt(p.count)} records in ${p.observed/60} observed min (partial)`;mark.append(title);nodes.push(mark);
        }
        chart.replaceChildren(...nodes);chart.parentElement.title=el('activity-'+family+'-coverage').textContent+' · Session total; rate for selected activity period.';write('tree-scale-'+family,hasData?'0–'+fmt(peak):'No data');
        chart.setAttribute('aria-label',hasData?`${familyLabels[family]} · ${name} · independent count scale 0–${peak} records per UTC bucket; partial counts shown as open marks, missing data omitted`:'No observed activity buckets');
      }
      return;
    }
    const key=JSON.stringify([d?.from,d?.to,d?.requested_seconds,d?.buckets]);
    if(rendered.get('minimal-chart')===key)return;
    rendered.set('minimal-chart',key);
    const nodes=[];
    if(d?.buckets?.length){
      const defs=svgNode('defs',{});
      for(const {family,runs} of minimalActivityPaths(d)){
        const id='minimal-fill-'+family,gradient=svgNode('linearGradient',{id,x1:'0%',x2:'0%',y1:'0%',y2:'100%',gradientUnits:'objectBoundingBox'});
        gradient.append(svgNode('stop',{offset:0,'stop-color':'var(--source-color)','stop-opacity':.25}),svgNode('stop',{offset:1,'stop-color':'var(--source-color)','stop-opacity':0}));
        gradient.setAttribute('class','source-'+family);defs.append(gradient);
        for(const {line,area} of runs){
          if(area)nodes.push(svgNode('path',{d:area,fill:`url(#${id})`,class:'minimal-area'}));
          nodes.push(svgNode('path',{d:line,class:'minimal-series source-'+family}));
        }
      }
      nodes.unshift(defs);
      nodes.push(svgNode('path',{d:'M12 91H988',class:'minimal-baseline'}));
      const from=Date.parse(d.from),to=Date.parse(d.to);
      if(Number.isFinite(from)&&Number.isFinite(to))for(const [i,t] of [from,(from+to)/2,to].entries()){
        const label=svgNode('text',{x:[12,500,988][i],y:108,'text-anchor':['start','middle','end'][i],class:'minimal-time'});
        label.textContent=new Date(t).toISOString().slice(period==='1h'?11:5,16).replace('T',' ');
        nodes.push(label);
      }
    }
    svg.replaceChildren(...nodes);
    svg.setAttribute('aria-label',d?.buckets?.length?`${name} · ${d.requested_seconds/d.buckets.length/60}-min UTC buckets · common record-count scale · Firewall, blocklists, IPS and DNS · incomplete buckets omitted`:'Activity unavailable');
  }
  function renderOpsActivity(d){
    const coverage=(field)=>d?.[field]?`${(100*d[field]/d.requested_seconds).toLocaleString(undefined,{maximumFractionDigits:1})}%`:'—';
    const percent=tactical&&d?.requested_seconds>0?100*d.observed_seconds/d.requested_seconds:d?.observed_seconds?100*d.observed_seconds/d.requested_seconds:null;
    write('ops-coverage-value',percent===null?'—':percent===0?'0%':coverage('observed_seconds'));el('ops-coverage-gauge').setAttribute('aria-label',percent===null?'Receiver observation coverage unavailable':(percent===0?'0%':coverage('observed_seconds'))+' receiver observation coverage');
    el('ops-coverage-arc').setAttribute('stroke-dasharray',`${percent??0} 100`);
    if(tactical){
      const needle=el('tactical-needle');
      needle.setAttribute('visibility',percent===null?'hidden':'visible');
      needle.setAttribute('transform',`rotate(${(percent??0)*1.8} 60 58)`);
      renderWatch(d,performance.now());
    }
    if(sentinel){
      const strip=document.querySelector('.sentinel-coverage-strip'),cells=receiverCoverage(d),key=JSON.stringify(cells);
      if(rendered.get('receiver-coverage')!==key){
        rendered.set('receiver-coverage',key);strip.classList.toggle('unavailable',!cells.length);
        strip.replaceChildren(...cells.map(({start,observed,duration})=>{
          const cell=document.createElement('i');cell.style.setProperty('--observed',`${100*observed/duration}%`);
          cell.className=observed===0?'missing':observed===duration?'full':'partial';
          cell.title=`${start} · ${fmt(observed/60)} / ${fmt(duration/60)} min observed`;return cell;
        }));
        strip.setAttribute('aria-label',cells.length?`Receiver observation · ${cells[0].duration/60}-min UTC buckets, oldest to newest; ${cells.filter(c=>c.observed===0).length} missing, ${cells.filter(c=>c.observed>0&&c.observed<c.duration).length} partial`:'Receiver observation timeline unavailable');
      }
      write('ops-coverage-status',cells.length?`${cells[0].duration/60}-min UTC · oldest → newest · dashed: missing, partial fill`:'Observation unavailable');
    }
    write('ops-coverage-note',d?`${fmt(d.observed_seconds/60)} / ${fmt(d.requested_seconds/60)} min observed · receiver`:'Activity unavailable');
    write('ops-rate',d?el('activity-received-rate').textContent:'—');
    write('ops-storage',!d?'Unavailable':d.write_error?'Write error':d.lost_minutes_since_start?'Storage gap':d.persistent?'Persistent':'Memory only');
    write('ops-protection-coverage',coverage('protection_observed_seconds'));write('ops-dns-coverage',coverage('dns_observed_seconds'));
    if(tactical){renderOpsFeed();return;}
    const series=activitySeries(d),length=series[0].points.length,scope=d&&length?`${period} · ${d.requested_seconds/length/60}-min UTC buckets · observed counts`:'Activity unavailable';
    write('ops-trend-scope',scope);write('ops-spectrum-scope',scope);write('ops-trend-time',d&&length?`${new Date(d.from).toISOString().slice(5,16).replace('T',' ')} → ${new Date(d.to).toISOString().slice(5,16).replace('T',' ')} UTC`:'—');write('ops-spectrum-time',el('ops-trend-time').textContent);
    const chartKey=JSON.stringify([scope,series]);
    if(rendered.get('ops-charts')===chartKey){renderOpsFeed();return;}
    rendered.set('ops-charts',chartKey);
    const svg=el('ops-trend-chart'),spectrum=el('ops-spectrum-chart'),nodes=[],lanes=[];
    const peak=2*Math.ceil(Math.max(1,...series.flatMap(s=>s.points.map(p=>p.count??0)))/2);
    for(let i=0;i<3;i++){const y=9+i*38;nodes.push(svgNode('line',{x1:35,x2:353,y1:y,y2:y,class:'ops-gridline'}));const label=svgNode('text',{x:2,y:y+4,class:'ops-axis'});label.textContent=fmt(Math.round(peak*(2-i)/2));nodes.push(label);}
    for(const {family,points} of series){
      let path='',connected=false;const lane=document.createElement('div');lane.className='ops-lane source-'+family;
      const label=document.createElement('span');label.textContent=familyLabels[family];lane.append(label);
      const cells=document.createElement('div');cells.className='ops-cells';const max=Math.max(1,...points.map(p=>p.count??0));
      points.forEach((p,i)=>{const x=35+318*(i/Math.max(1,length-1)),y=85-76*(p.count??0)/peak;
        if(p.count===null)connected=false;
        else if(p.full){path+=`${connected?'L':'M'}${x} ${y} `;connected=true;nodes.push(svgNode('circle',{cx:x,cy:y,r:1.9,class:'source-'+family+' ops-point'}));}
        else{connected=false;nodes.push(svgNode('circle',{cx:x,cy:y,r:2.6,class:'source-'+family+' ops-partial-point'}));}
        const cell=document.createElement('i');cell.className=p.count===null?'missing':!p.full?'partial':p.count===0?'zero':'';
        if(p.count!==null)cell.style.setProperty('--intensity',String(p.count/max));
        cell.title=`${p.start} · ${p.count===null?'No observation':fmt(p.count)+' records / '+p.observed/60+' min observed'}`;cells.append(cell);
      });
      if(path)nodes.push(svgNode('path',{d:path,class:'source-'+family+' ops-series'}));lane.append(cells);lanes.push(lane);
    }
    svg.replaceChildren(...(length?nodes:[]));svg.setAttribute('aria-label',length?scope+' · common count scale · gaps not connected; hollow points partial':'Activity unavailable');
    spectrum.replaceChildren(...(length?lanes:[]));spectrum.setAttribute('aria-label',length?scope+' · relative intensity by family; missing and partial marked':'Activity unavailable');
    renderOpsFeed();
  }
  function renderMix(counts){
    const key=JSON.stringify(protectionFields.map(f=>counts[f]));if(rendered.get('mix')===key)return;rendered.set('mix',key);
    const mix=protectionMix(counts);
    if((instruments||tree)&&!tactical){const donut=el('ops-donut');let offset=0,cursor=donut.querySelector('.ops-donut-segment');
      for(const {family,percent} of mix){
        let segment=donut.querySelector('.ops-donut-segment.source-'+family);
        if(!(percent>0)){if(segment===cursor)cursor=segment?.nextElementSibling||null;segment?.remove();continue;}
        if(!segment){segment=svgNode('circle',{cx:50,cy:50,r:39,pathLength:100,transform:'rotate(-90 50 50)',class:'source-'+family+' ops-donut-segment'});}
        if(segment!==cursor)donut.insertBefore(segment,cursor);cursor=segment.nextElementSibling;
        setAttr(segment,'stroke-dasharray',`${percent} ${100-percent}`);setAttr(segment,'stroke-dashoffset',-offset);offset+=percent;
      }
      write('ops-mix-total',mix.every(m=>m.count!==null)?fmt(mix.reduce((n,m)=>n+m.count,0)):'—');
    }
    for(const {family,count,percent} of mix){
      const meter=el('mix-'+family),ring=el('mix-ring-'+family);
      if(meter.hidden!==(percent===null))meter.hidden=percent===null;if(meter.value!==(percent??0))meter.value=percent??0;
      setAttr(ring,'stroke-dasharray',`${percent??0} 100`);
      ring.parentElement.classList.toggle('coverage-unavailable',percent===null);
      write('mix-'+family+'-value',percent===null?'—':percent.toLocaleString(undefined,{maximumFractionDigits:1})+'%');
      write('mix-'+family+'-count',count===null?'—':fmt(count)+' records');
    }
  }
  window.threatMapOverview={activity(d){
    if((!nexus||tree)&&!minimal&&!d&&(/ activity (rise|fall)$/.test(el('briefing-topic').textContent)||['Storage warning','Storage gap'].includes(el('briefing-topic').textContent)))displayBriefing('Activity unavailable','Waiting for a fresh activity report','Selected source');
    if(!nexus&&!minimal&&d&&previousActivity&&canPulse())for(const f of fields){const coverage=f==='dns'?'dns_observed_seconds':f==='ips'||f==='blocklists'?'protection_observed_seconds':'observed_seconds';if(d[coverage]&&previousActivity[coverage]&&d[f]!==previousActivity[f]){const card=el('metric-'+f);restartPulse(card,'period-change');}}
    previousActivity=d;updateMetricTrends(document.documentElement.classList.contains('snapshot-stale')?null:d);minutes=d?.dns_recent||[];activityAvailable=Boolean(d);if(minimal||nexus)renderMinimalActivity(d);if(tree)renderOpsFeed();else if(nexus)rows('dns');else if(instruments)renderOpsActivity(d);else if(!minimal)rows('dns');write('sr-storage','Activity storage: '+(!d?'Unavailable':d.write_error?'Write error':d.lost_minutes_since_start?'Minutes not saved':d.persistent?'Persistent':'Memory only'));}};
  function start(){if(stopped||document.hidden||stop)return;baseline=true;tick();clockTimer=setInterval(tick,1000);stop=window.threatMapLive({EventSource:window.EventSource,fetch:window.fetch.bind(window),schedule:setTimeout,cancel:clearTimeout,apply,status,sourceName:source,scope:window.threatMapSourceScope()});}
  function pause(){stop?.();stop=null;clearInterval(clockTimer);clearEffects();status('Paused while hidden');}
  document.addEventListener('visibilitychange',()=>document.hidden?pause():start());
  window.addEventListener('pagehide',()=>{stopped=true;pause();});
  window.addEventListener('pageshow',e=>{if(e.persisted)location.reload();});
  el('map-animate').addEventListener('change',()=>{if(nexus){stopNexusMotion();if(latest){if(tree)renderTree(latest);else renderNexus(latest,{fresh:[],freshIPS:[],freshBlocklists:[]},true);}}if(sentinel)document.querySelectorAll('.sentinel-port-pulse').forEach(n=>n.remove());mode(performance.now());if(tactical)watchMotion(performance.now());});
  document.addEventListener('fullscreenchange',()=>{hideHeadsup();if(tactical)watchMotion(performance.now());});
  window.addEventListener('resize',hideHeadsup);
  if(tree){
    const table=document.querySelector('.ops-feed table');
    const stacked=window.matchMedia('(max-width:1050px),(max-aspect-ratio:4/3),(max-height:720px)');
    const resizeFeed=()=>{
      if(stopped||document.hidden)return;
      const limit=stacked.matches?12:forestFeedLimit(table.clientHeight,2.5*parseFloat(getComputedStyle(document.documentElement).fontSize));
      if(limit!==treeFeedLimit){treeFeedLimit=limit;renderOpsFeed();}
    };
    const resize=()=>{if(!stopped&&!document.hidden&&latest)renderTree(latest,{},false);resizeFeed();};
    if(typeof ResizeObserver==='function'){const svg=el('nexus-orbit'),observer=new ResizeObserver(entries=>{if(entries.some(e=>e.target===svg))resize();else resizeFeed();});observer.observe(svg);observer.observe(table);window.addEventListener('pagehide',()=>observer.disconnect());}
    else{window.addEventListener('resize',resize);document.addEventListener('fullscreenchange',resize);}
  }else if(nexus){
    const svg=el('nexus-orbit');
    const resize=()=>{
      if(stopped||document.hidden||!latest)return;
      if(nexusResizeGeometry(svg).width!==nexusGeometryState.width)
        renderNexus(latest,{fresh:[],freshIPS:[],freshBlocklists:[]},false);
      else refreshNexusLabels();
    };
    if(typeof MutationObserver==='function'){
      const observer=new MutationObserver(()=>{if(!document.hidden&&!stopped)refreshNexusLabels();});
      observer.observe(document.documentElement,{attributes:true,attributeFilter:['data-room-color','data-theme','data-skin','data-skin-tone','data-skin-style','data-skin-intensity']});
      window.addEventListener('pagehide',()=>observer.disconnect());
    }
    const refresh=()=>{if(!document.hidden&&!stopped)refreshNexusLabels();};
    nexusForcedColors?.addEventListener?.('change',refresh);
    document.fonts?.ready.then(refresh);
    window.addEventListener('pagehide',()=>{nexusForcedColors?.removeEventListener?.('change',refresh);nexusLabelLayer.reset();});
    if(typeof ResizeObserver==='function'){
      const observer=new ResizeObserver(resize);observer.observe(svg);
      window.addEventListener('pagehide',()=>observer.disconnect());
    }else{
      window.addEventListener('resize',resize);
      document.addEventListener('fullscreenchange',resize);
    }
  }
  for(const id of ['map-zoom-in','map-zoom-out','map-reset','map-animate'])el(id).addEventListener('click',hideHeadsup);
  start();
})();
