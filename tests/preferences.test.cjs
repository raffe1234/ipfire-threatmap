// SPDX-FileCopyrightText: 2026 raffe1234
// SPDX-License-Identifier: AGPL-3.0-or-later
const test=require('node:test'), assert=require('node:assert/strict');
const {preferences,sourceScope,saveDisplaySource}=require('../web/preferences.js');
function fixture(entries=[]){const data=new Map(entries);return {data,p:preferences({getItem:k=>data.get(k),setItem:(k,v)=>data.set(k,v),removeItem:k=>data.delete(k)},new Set(['SE','DE','LU']))};}
test('legacy destination migrated, shared across sources; other preferences independent',()=>{
 const {p,data}=fixture([['ipfire-threatmap.map.destination','SE'],['ipfire-threatmap.row-limit','25'],['ipfire-threatmap.map.demo.animate','false']]);
 assert.equal(p.read('live','destination',''),'SE');assert.equal(p.read('live','rows','10'),'25');assert.equal(p.read('demo','animate','true'),'false');
 assert.equal(p.write('demo','destination','DE'),true);assert.equal(p.read('live','destination',''),'DE');assert.equal(p.reset('demo'),true);assert.equal(data.get('ipfire-threatmap.v1.destination'),'DE');assert.equal(p.read('demo','destination',''),'DE');assert.equal(p.reset('general'),true);assert.equal(p.read('room-live','destination',''),'LU');
});
test('invalid values and denied storage fall back safely',()=>{
 const {p}=fixture([['ipfire-threatmap.row-limit','999'],['ipfire-threatmap.map.destination','ZZ'],['ipfire-threatmap.v1.theme','broken']]);
 assert.equal(p.read('live','rows','10'),'10');assert.equal(p.read('live','destination',''),'LU');assert.equal(p.read('general','theme','original'),'original');assert.equal(p.write('live','period','forever'),false);assert.equal(p.write('live','destination','ZZ'),false);
 const fail=()=>{throw Error('denied')};const denied=preferences({getItem:fail,setItem:fail,removeItem:fail},new Set());assert.equal(denied.read('general','theme','original'),'original');assert.equal(denied.write('general','theme','light'),false);assert.equal(denied.reset('live'),false);
});
test('theme and history period have independent resets',()=>{
 const {p}=fixture();p.write('general','theme','system');p.write('live','period','7d');p.write('demo','period','1h');p.reset('general');assert.equal(p.read('live','period','24h'),'7d');p.reset('live');assert.equal(p.read('demo','period','24h'),'1h');assert.equal(p.read('live','period','24h'),'24h');
});
test('screen protection is shared, validated, independently selectable and reset with General',()=>{
 const {p,data}=fixture([['ipfire-threatmap.v1.pixelShift','999'],['ipfire-threatmap.v1.idleDimming','true']]);
 assert.equal(p.read('general','pixelShift','0'),'0');assert.equal(p.read('general','idleDimming','0'),'0');
 assert.equal(p.write('general','pixelShift','5'),true);assert.equal(p.write('general','idleDimming','15'),true);
 assert.equal(p.write('general','idleDimming','999'),false);assert.equal(p.read('general','idleDimming','0'),'15');
 assert.throws(()=>p.write('live','pixelShift','1'));p.reset('demo');assert.equal(p.read('general','pixelShift','0'),'5');
 p.reset('general');assert.equal(p.read('general','pixelShift','0'),'0');assert.equal(p.read('general','idleDimming','0'),'0');
 assert.equal(data.has('ipfire-threatmap.v1.pixelShift'),false);
});
test('dimming strength is browser-global, bounded, defaults to thirty and resets independently',()=>{
 const {p,data}=fixture([['ipfire-threatmap.v1.dimmingStrength','101']]);
 assert.equal(p.read('general','dimmingStrength','30'),'30');
 for(const v of ['0','5','11','-10','110','1e2','100.0','true','<img>'])assert.equal(p.write('general','dimmingStrength',v),false);
 for(let v=10;v<=100;v+=10)assert.equal(p.write('general','dimmingStrength',String(v)),true);
 assert.equal(p.read('general','dimmingStrength','30'),'100');
 assert.equal(p.read('general','idleDimming','0'),'0');
 p.reset('room-demo');assert.equal(p.read('general','dimmingStrength','30'),'100');
 assert.throws(()=>p.write('live','dimmingStrength','10'));
 p.reset('general');assert.equal(p.read('general','dimmingStrength','30'),'30');
 assert.equal(data.has('ipfire-threatmap.v1.dimmingStrength'),false);
});
test('General explicitly explains the reload requirement for screen protection',()=>{
  const html=require('node:fs').readFileSync('web/settings.html','utf8');
  assert.match(html,/<h3>Screen protection<\/h3>[^]*?Reload any open Dashboard or Situation Room after changing screen protection, including Dimming strength\./);
});
test('Settings renders controls, saves per source and does not open event streams',async()=>{
 const vm=require('node:vm'),fs=require('node:fs');
 const {p}=fixture();const elements=new Map();
 function node(tag){return {tag,children:[],value:'',textContent:'',handlers:{},prepend(child){this.children.unshift(child)},append(...nodes){this.children.push(...nodes)},replaceChildren(){this.children=[]},setAttribute(){},addEventListener(name,fn){this.handlers[name]=fn}};}
 const el=id=>{if(!elements.has(id))elements.set(id,node());return elements.get(id);};
 const links=['general','dashboard','situation-room','storage','system','setup','about','credits'].map(key=>({
   hash:'#'+key,textContent:key,setAttribute(){this.current=true},removeAttribute(){this.current=false}
 }));
 const document={documentElement:{dataset:{}},getElementById:el,createElement:node,createTextNode:v=>v,querySelectorAll:()=>links};
 const sourcePicker=el('display-source');sourcePicker.options=['0','1','3','demo'].map(value=>({value}));sourcePicker.value='0';
 let savedSource='0',storageBlocked=false;
 const location={hash:'#system'},listeners={};
 const motion={matches:false};
 const window={threatMapPreferences:()=>p,threatMapSaveDisplaySource:value=>{if(storageBlocked)return false;savedSource=value;return true},matchMedia:()=>motion,scrollTo(){},addEventListener(k,v){listeners[k]=v}};
 const requests=[];
 let anySender=false;
 let diag={datagrams:15,accepted:12,suricata_messages:4,ips_parsed:1,suricata_unrecognized:3,unmatched:7,wan_mismatches:[{firewall_id:1,observed:'ppp0',configured:'red0',count:2}],rejected_unknown_sender:2,rejected_oversized:1,max_datagram_bytes:8192,last_unknown_sender:'192.0.2.99',last_unknown_at:'2026-12-23T12:00:00Z'},statusFailed=false;
 const fetch=async path=>{requests.push(path);if(statusFailed)return {ok:false,status:503};if(path==='/api/display-profiles')return {ok:true,json:async()=>[{id:'night'},{id:'day'}]};return {ok:true,json:async()=>({version:'1.0.0-dev',patch:'012p',source_revision:'unknown',source_sha256:'b'.repeat(64),platform:'linux/amd64',http_port:8098,live:{status:{enabled:true,udp_listening:true,firewalls:[{id:1,name:'Home',received:4,matched:2},{id:3,name:'Remote',received:8,matched:6}]},receiver:{port:1514,accept_any_sender:anySender,configured_senders:2},receiver_diagnostics:diag,firewalls:[{id:1,name:'Home',wan_interface:'red0',protected_networks:{wan_addresses:['8.8.8.8'],networks:['10.1.0.0/16']}},{id:3,name:'Remote',wan_interface:'ppp0',protected_networks:{wan_addresses:['1.0.0.1'],networks:['10.3.0.0/16'],candidate:{address:'1.0.0.1',consecutive:3}}}],geoip:{enabled:false},history:{enabled:false}},demo:{status:{enabled:true,paused:true},generator:{paused:true,speed:'normal'},history:{enabled:false}}})};};
 vm.runInNewContext(fs.readFileSync('web/demo-controls.js','utf8'),{window,document,fetch,AbortController,setTimeout,clearTimeout});
 vm.runInNewContext(fs.readFileSync('web/display-rotation.js','utf8'),{window,document,fetch,AbortController,setTimeout,clearTimeout});
 vm.runInNewContext(fs.readFileSync('web/settings.js','utf8'),{window,document,location,threatMapWorld:[['SE','Sweden'],['DE','Germany'],['LU','Luxembourg']],fetch,AbortController,setTimeout,clearTimeout,Date});
 await new Promise(resolve=>setImmediate(resolve));
 assert.deepEqual(requests,['/api/settings']);assert.match(el('status-message').textContent,/Snapshot received/);
 assert.deepEqual(el('build-status').children.slice(0,10).map(n=>n.textContent),['Version','1.0.0-dev','Development patch','012p','Source revision','unknown','Source archive SHA-256','b'.repeat(64),'Platform','linux/amd64']);assert.equal(el('live-preferences').children.length,6);
 const liveStatus=el('live-status').children.map(n=>n.textContent);
 assert.ok(liveStatus.includes('Configured transport senders only'));assert.ok(liveStatus.includes(2));
 assert.ok(liveStatus.includes('#1 · Home · Received / matched'));assert.ok(liveStatus.includes('4 / 2'));
 assert.ok(liveStatus.includes('#3 · Remote · Received / matched'));assert.ok(liveStatus.includes('8 / 6'));
 const diagnosticRows=()=>el('receiver-diagnostics').children.map(n=>String(n.textContent));
 assert.ok(diagnosticRows().includes('UDP datagrams processed'));
 assert.ok(diagnosticRows().includes('15'));
 assert.ok(diagnosticRows().includes('192.0.2.99'));assert.ok(diagnosticRows().includes('Suricata-tagged messages'));assert.ok(diagnosticRows().includes('ppp0 (configured red0; 2 observations)'));
 assert.match(el('receiver-diagnostics-hint').textContent,/unconfigured sender/);
 diag={datagrams:0,accepted:0,rejected_unknown_sender:0,rejected_oversized:0,max_datagram_bytes:8192};
 await el('refresh-status').handlers.click();
 assert.match(el('receiver-diagnostics-hint').textContent,/No UDP datagrams/);
 diag={...diag,datagrams:2,rejected_unknown_sender:2,last_unknown_sender:'192.0.2.100'};
 await el('refresh-status').handlers.click();
 assert.match(el('receiver-diagnostics-hint').textContent,/none have passed/);
 assert.ok(diagnosticRows().includes('192.0.2.100'));
 anySender=true; diag={datagrams:2,accepted:2,accepted_unconfigured:1,unattributed:1,rejected_unknown_sender:0,rejected_oversized:0,max_datagram_bytes:8192,last_unconfigured_sender:"172.17.0.1"};
 await el('refresh-status').handlers.click();
 assert.ok(diagnosticRows().includes("172.17.0.1"));
 assert.ok(diagnosticRows().includes("Accepted · combined only"));
 assert.match(el('receiver-diagnostics-hint').textContent,/All firewalls/);
 assert.ok(el('live-status').children.some(n=>n.textContent.includes?.("Any reachable sender")));
 statusFailed=true;
 await el('refresh-status').handlers.click();
 assert.deepEqual(diagnosticRows(),['Status','Unavailable']);
 assert.equal(el('receiver-diagnostics-hint').textContent,'');
 statusFailed=false;
 await el('refresh-status').handlers.click();
 const protectedStatus=el('protected-status').children.map(n=>n.textContent);
 assert.ok(protectedStatus.includes('#3 · Remote · WAN interface'));assert.ok(protectedStatus.includes('ppp0'));
 assert.ok(protectedStatus.includes('10.1.0.0/16'));assert.ok(protectedStatus.includes('10.3.0.0/16'));
 for(const link of links){
   const before=requests.length;
   location.hash=link.hash;listeners.hashchange();
   assert.deepEqual(links.filter(l=>l.current),[link]);
   assert.deepEqual(links.filter(l=>!el(l.hash.slice(1)).hidden),[link]);
   assert.equal(el('shared-generator').hidden,true);
   if(['#setup','#about','#credits'].includes(link.hash)){
     assert.equal(el('preference-message').hidden,true);
     assert.equal(el('snapshot').hidden,true);
     assert.equal(requests.length,before);
     assert.equal(document.title,link.textContent+' · Settings · IPFire ThreatMap');
   }
 }
 location.hash='#unknown';listeners.hashchange();assert.equal(el('general').hidden,false);
 sourcePicker.value='demo';sourcePicker.handlers.change();await new Promise(setImmediate);
 assert.equal(savedSource,'demo');assert.equal(el('shared-generator').hidden,false);assert.equal(el('generator-body').hidden,false);assert.equal(el('demo-pause').textContent,'Resume demo');
 assert.equal(el('live-options').hidden,true);assert.equal(el('demo-options').hidden,false);
 location.hash='#dashboard';listeners.hashchange();assert.equal(el('dashboard').hidden,false);assert.equal(el('shared-generator').hidden,true);
 location.hash='#room-demo';listeners.hashchange();assert.equal(el('situation-room').hidden,false);assert.equal(el('room-demo-options').hidden,false);
 location.hash='#general';listeners.hashchange();sourcePicker.value='3';sourcePicker.handlers.change();assert.equal(savedSource,'3');assert.equal(el('shared-generator').hidden,true);assert.equal(el('room-live-options').hidden,false);
 storageBlocked=true;sourcePicker.value='demo';sourcePicker.handlers.change();assert.equal(sourcePicker.value,'3');assert.match(el('preference-message').textContent,/cookies/);storageBlocked=false;
 location.hash='#situation-room';listeners.hashchange();assert.equal(el('situation-room').hidden,false);
 assert.ok(requests.every(path=>path==='/api/settings'));
 const select=el('destination-country');assert.equal(select.value,'LU');assert.ok(select.children.every(o=>o.value));select.value='SE';select.handlers.change();assert.equal(p.read('demo','destination',''),'SE');assert.equal(p.read('live','destination',''),'SE');p.write('live','destination','DE');listeners.storage({key:'ipfire-threatmap.v1.destination'});assert.equal(select.value,'DE');
 const activity=el('live-preferences').children[3],rate=el('demo-preferences').children[4];
 assert.equal(activity.children[0],'Activity period');assert.equal(rate.children[0],'Activity rate display');
 activity.children[1].value='7d';activity.children[1].handlers.change();rate.children[1].value='hour';rate.children[1].handlers.change();
 assert.equal(p.read('live','activityPeriod','1h'),'7d');assert.equal(p.read('demo','activityPeriod','1h'),'1h');assert.equal(p.read('demo','rateUnit','auto'),'hour');assert.equal(p.read('live','rateUnit','auto'),'auto');
 const interval=el('live-preferences').children[5];assert.equal(interval.children[0],'Period statistics refresh');assert.equal(interval.children[1].value,'300');assert.equal(interval.children[1].children.length,10);interval.children[1].value='15';interval.children[1].handlers.change();assert.equal(p.read('live','statisticsInterval','300'),'15');assert.equal(p.read('demo','statisticsInterval','300'),'300');
 const appearance=el('room-live-preferences').children[0],map=el('room-live-preferences').children[1],statistics=el('room-live-preferences').children[2];
 assert.deepEqual(el('room-live-preferences').children.map(group=>[group.tag,group.children[0].tag,group.children[0].textContent]),[['fieldset','legend','Appearance'],['fieldset','legend','Map & animation'],['fieldset','legend','Statistics & information']]);
 for(const source of ['room-live','room-demo']){
   const groups=el(source+'-preferences').children;
   assert.deepEqual(groups.map(group=>group.children.slice(1).filter(field=>field.className!=='rotation-editor').map(field=>field.children[0])),[
     ['Feel','Skin','Skin style','Skin intensity','Skin motion','Snowfall'],
     ['Map animations','Thermal memory duration','Origin marker fade duration','Day & Night Earth'],
     ['Activity period','Activity rate display','Intelligence briefing interval']
   ]);
 }
 assert.equal(statistics.children.length,4);
 const thermal=map.children[2];assert.equal(thermal.children[0],'Thermal memory duration');assert.equal(thermal.children[1].value,'300');thermal.children[1].value='900';thermal.children[1].handlers.change();assert.equal(p.read('room-live','thermalDuration','300'),'900');assert.equal(p.read('room-demo','thermalDuration','300'),'300');
 const marker=map.children[3];assert.equal(marker.children[0],'Origin marker fade duration');assert.equal(marker.children[1].value,'15');marker.children[1].value='30';marker.children[1].handlers.change();assert.equal(p.read('room-live','markerDuration','15'),'30');assert.equal(p.read('room-demo','markerDuration','15'),'15');
 const solar=map.children[4];assert.equal(solar.children[0],'Day & Night Earth');assert.equal(solar.children[1].value,'shade');assert.equal(solar.children[1].children.length,3);solar.children[1].value='line';solar.children[1].handlers.change();assert.equal(p.read('room-live','dayNight','shade'),'line');assert.equal(p.read('room-demo','dayNight','shade'),'shade');
 const feel=appearance.children[1];assert.equal(feel.children[0],'Feel');assert.equal(feel.children[1].value,'command-center');feel.children[1].value='security-operations';feel.children[1].handlers.change();assert.equal(p.read('room-live','feel','command-center'),'security-operations');assert.equal(p.read('room-demo','feel','command-center'),'command-center');
 const rotationPanel=appearance.children[2];assert.equal(rotationPanel.hidden,true);const skin=appearance.children[3],style=appearance.children[4],intensity=appearance.children[5],skinMotion=appearance.children[6],snow=appearance.children[7];
 assert.equal(style.children[0],'Skin style');assert.equal(style.children[1].value,'subtle');assert.equal(style.children[1].disabled,true);
 assert.equal(skin.children[0],'Skin');assert.equal(skin.children[1].value,'none');assert.equal(intensity.children[1].disabled,true);assert.equal(skinMotion.children[1].disabled,true);assert.equal(snow.children[0],'Snowfall');assert.equal(snow.hidden,true);assert.equal(snow.children[1].disabled,true);
 skin.children[1].value='aurora';skin.children[1].handlers.change();assert.equal(style.children[1].disabled,false);style.children[1].value='extreme';style.children[1].handlers.change();assert.equal(p.read('room-live','skinStyle','subtle'),'extreme');assert.equal(p.read('room-demo','skinStyle','subtle'),'subtle');assert.equal(intensity.children[1].disabled,false);assert.equal(skinMotion.children[1].disabled,false);assert.equal(snow.hidden,true);
 intensity.children[1].value='100';intensity.children[1].handlers.change();skinMotion.children[1].value='still';skinMotion.children[1].handlers.change();
 assert.equal(p.read('room-live','skin','none'),'aurora');assert.equal(p.read('room-live','skinIntensity','60'),'100');assert.equal(p.read('room-live','skinMotion','slow'),'still');
 assert.equal(p.read('room-demo','skin','none'),'none');assert.equal(p.read('room-live','feel','command-center'),'security-operations');
 assert.ok(skin.children[1].children.some(option=>option.value==='winter'&&option.textContent==='Winter'));
 skin.children[1].value='winter';skin.children[1].handlers.change();assert.equal(p.read('room-live','skin','none'),'winter');assert.equal(p.read('room-demo','skin','none'),'none');assert.equal(intensity.children[1].value,'100');
 assert.equal(snow.hidden,false);assert.equal(snow.children[1].value,'true');assert.equal(snow.children[1].disabled,false);
 assert.ok(skin.children[1].children.some(option=>option.value==='christmas'&&option.textContent==='Christmas'));
 skin.children[1].value='christmas';skin.children[1].handlers.change();
 snow.children[1].value='false';snow.children[1].handlers.change();assert.equal(p.read('room-live','skinSnow','true'),'false');assert.equal(p.read('room-demo','skinSnow','true'),'true');assert.equal(skinMotion.children[1].disabled,true);
 skin.children[1].value='aurora';skin.children[1].handlers.change();assert.equal(snow.hidden,true);assert.equal(skinMotion.children[1].disabled,false);
 skin.children[1].value='winter';skin.children[1].handlers.change();assert.equal(snow.hidden,false);assert.equal(snow.children[1].value,'false');assert.equal(skinMotion.children[1].disabled,true);
 assert.equal(el('room-live-preferences').children.length,3);
 feel.children[1].value='rotation-feel';feel.children[1].handlers.change();
 assert.equal(rotationPanel.hidden,false);assert.equal(p.readRotation('room-live').mode,'feel');assert.equal(p.read('room-live','feel','command-center'),'security-operations');assert.equal(skin.children[1].disabled,false);
 feel.children[1].value='rotation-profiles';feel.children[1].handlers.change();
 await new Promise(setImmediate);assert.equal(requests.at(-1),'/api/display-profiles');
 assert.equal(p.readRotation('room-live').mode,'profiles');
 assert.equal(skin.children[1].disabled,true);assert.equal(style.children[1].disabled,true);
 assert.equal(thermal.children[1].disabled,true);assert.equal(statistics.children[1].children[1].disabled,true);
 assert.equal(p.read('room-live','skin','none'),'winter');
 // Return to a static Feel without disturbing the other appearance settings.
 feel.children[1].value='security-operations';feel.children[1].handlers.change();assert.equal(rotationPanel.hidden,true);assert.equal(skin.children[1].disabled,false);assert.equal(thermal.children[1].disabled,false);
 assert.equal(style.children[1].value,'extreme');el('reset-room-live').handlers.click();assert.equal(style.children[1].value,'subtle');assert.equal(style.children[1].disabled,true);assert.equal(skin.children[1].value,'none');assert.equal(intensity.children[1].value,'60');assert.equal(intensity.children[1].disabled,true);assert.equal(skinMotion.children[1].value,'slow');assert.equal(snow.hidden,true);assert.equal(snow.children[1].value,'true');assert.equal(thermal.children[1].value,'300');assert.equal(marker.children[1].value,'15');assert.equal(solar.children[1].value,'shade');assert.equal(feel.children[1].value,'command-center');
 motion.matches=true;el('reset-room-live').handlers.click();
 assert.equal(skinMotion.children[1].value,'still');
 assert.equal(map.children[1].children[1].value,'false');
 skin.children[1].value='winter';skin.children[1].handlers.change();
 skinMotion.children[1].value='slow';skinMotion.children[1].handlers.change();
 map.children[1].children[1].value='true';map.children[1].children[1].handlers.change();
 assert.equal(p.snapshot('live',true).situationroom.skinMotion,'slow');
 assert.equal(p.snapshot('live',true).situationroom.animate,'true');
 motion.matches=false;el('reset-room-live').handlers.click();
 assert.equal(skinMotion.children[1].value,'slow');assert.equal(map.children[1].children[1].value,'true');

 const shift=el('pixel-shift'),dim=el('idle-dimming'),strength=el('dimming-strength');assert.equal(shift.value,'0');assert.equal(dim.value,'0');assert.equal(strength.value,'30');
 shift.value='5';shift.handlers.change();dim.value='15';dim.handlers.change();strength.value='100';strength.handlers.change();
 assert.equal(p.read('general','pixelShift','0'),'5');assert.equal(p.read('general','idleDimming','0'),'15');assert.equal(p.read('general','dimmingStrength','30'),'100');
 el('reset-general').handlers.click();assert.equal(savedSource,'0');assert.equal(shift.value,'0');assert.equal(dim.value,'0');assert.equal(strength.value,'30');
 const label=el('wallboard-label');assert.equal(label.value,'IPFire');
 label.value='My Network';label.handlers.change();assert.equal(p.read('general','wallboardLabel','IPFire'),'My Network');
 label.value='<img>';label.handlers.change();assert.equal(label.value,'My Network');assert.match(el('preference-message').textContent,/1–10/);
 label.value='';label.handlers.change();assert.equal(label.value,'IPFire');
 label.value='Älmhult';label.handlers.change();assert.equal(label.value,'Älmhult');el('reset-general').handlers.click();assert.equal(label.value,'IPFire');
 el('theme').value='light';el('theme').handlers.change();assert.equal(document.documentElement.dataset.theme,'light');
 el('reset-demo').handlers.click();assert.equal(p.read('demo','destination',''),'LU');assert.equal(p.read('general','theme','dark'),'light');
});

test('dashboard uses Settings row count independently for both sources and closes details safely',()=>{
 const vm=require('node:vm'),fs=require('node:fs');
 const html=fs.readFileSync('web/index.html','utf8');
 assert.doesNotMatch(html,/demo-controls|demo-access|source-switch/);
 assert.doesNotMatch(html,/id="row-limit"|class="row-control"/);
 assert.match(html,/id="recent-events-heading" tabindex="-1"/);
 const ids=new Set([...html.matchAll(/\bid="([^"]+)"/g)].map(m=>m[1]));
 const script=fs.readFileSync('web/dashboard.js','utf8');
 const {p}=fixture();p.write('live','rows','1');p.write('demo','rows','5');
 for(const source of ['live','demo']){
  const elements=new Map();let document,apply,connects=0,stops=0;const dnsSignals=[];
  function node(tag){return {tag,children:[],value:'',textContent:'',handlers:{},hidden:false,
   append(...nodes){this.children.push(...nodes)},replaceChildren(...nodes){this.children=nodes},
   get options(){return this.children},get selectedOptions(){return this.children.filter(n=>n.value===this.value)},
   setAttribute(){},addEventListener(name,fn){this.handlers[name]=fn},focus(){document.activeElement=this},
   contains(n){return n===this||this.children.some(c=>c.contains?.(n))}};}
  const el=id=>{assert.ok(ids.has(id),'Unknown element '+id);if(!elements.has(id))elements.set(id,node());return elements.get(id);};
  document={documentElement:{dataset:{source}},getElementById:el,createElement:node,activeElement:null,hidden:false,handlers:{},addEventListener(name,fn){this.handlers[name]=fn}};
  const window={threatMapPreferences:()=>p,threatMapSourceScope:()=>sourceScope(document.documentElement.dataset),threatMapStats:require('../web/stats.js'),threatMapOverview:{render(){},isOpen:()=>true,onOpen(){},transport(){}},threatMapLive:o=>{connects++;apply=o.apply;return ()=>{stops++}},threatMapDNSHit:signal=>dnsSignals.push(signal),fetch(){},addEventListener(){}};
  function Option(label,value){return {textContent:label,value};}
  vm.runInNewContext(script,{window,document,Option,setTimeout,clearTimeout,Date,AbortController});
  const events=Array.from({length:8},(_,i)=>({time:'2026-01-01T00:00:00Z',source:'192.0.2.'+(i+1),rule:'DROP_INPUT',protocol:'TCP',port:'443'}));
  apply({received:8,total:8,events,...(source==='demo'?{demo:{paused:false,speed:'normal'}}:{})},{reset:true,changed:true,fresh:[]});
  assert.equal(connects,1);document.hidden=true;document.handlers.visibilitychange();assert.equal(connects,1);assert.equal(stops,1);document.hidden=false;document.handlers.visibilitychange();assert.equal(connects,2);assert.equal(stops,1);
  apply({received:9,total:8,events},{reset:false,changed:false,freshDNS:true});assert.equal(dnsSignals.at(-1),true);
  assert.equal(el('shown').textContent,source==='live'?1:5);assert.equal(el('available').textContent,8);assert.equal(el('stats-size').textContent,8);
  el('events').children[0].children[7].children[0].handlers.click();
  // The fake DOM has no parsed parent-child links, so explicitly model focus inside details.
  el('packet-details').children=[el('close-details')];
  assert.equal(document.activeElement,el('close-details'));el('close-details').handlers.click();
  assert.equal(document.activeElement,el('recent-events-heading'));assert.equal(el('packet-details').hidden,true);
 }
});

test('statistics refresh preference validates and resets by source',()=>{
 const {p}=fixture();for(const v of ['15','30','60','300','900','2700','7200','21600','43200','86400'])assert.equal(p.write('live','statisticsInterval',v),true);
 for(const v of ['0','5','NaN','999999','-1'])assert.equal(p.write('live','statisticsInterval',v),false);
 assert.equal(p.write('demo','statisticsInterval','30'),true);p.reset('live');assert.equal(p.read('live','statisticsInterval','300'),'300');assert.equal(p.read('demo','statisticsInterval','300'),'30');
});

test('expanded security sections are source-local, bounded and reset with preferences',()=>{
 const {p}=fixture();assert.equal(p.write('live','overviewExpanded','15'),true);assert.equal(p.write('demo','overviewExpanded','2'),true);assert.equal(p.write('live','overviewExpanded','16'),false);assert.equal(p.write('live','overviewExpanded','-1'),false);p.reset('live');assert.equal(p.read('live','overviewExpanded','0'),'0');assert.equal(p.read('demo','overviewExpanded','0'),'2');
});

test('wallboard label is browser-global, validated and resettable',()=>{
 const {p}=fixture([['ipfire-threatmap.v1.room-live.showLogo','true']]);
 assert.equal(p.read('general','wallboardLabel','IPFire'),'IPFire');
 for(const v of ['IPFire','My Network','Älmhult','Site-1','abcdefghij','日本'])assert.equal(p.write('general','wallboardLabel',v),true);
 for(const v of ['', ' ', 'abcdefghijk','<script>','x\ny','x\u202ey',' trailing','trailing ',null])assert.equal(p.write('general','wallboardLabel',v),false);
 assert.equal(p.read('general','wallboardLabel','IPFire'),'日本');
 assert.throws(()=>p.write('room-live','wallboardLabel','Other'));
 assert.throws(()=>p.read('room-live','showLogo','false'));
 p.reset('room-demo');assert.equal(p.read('general','wallboardLabel','IPFire'),'日本');
 p.reset('general');assert.equal(p.read('general','wallboardLabel','IPFire'),'IPFire');
 const bad=fixture([['ipfire-threatmap.v1.wallboardLabel','<img>']]).p;
 assert.equal(bad.read('general','wallboardLabel','IPFire'),'IPFire');
});

test('thermal duration is bounded, independent per wallboard and resets to five minutes',()=>{
 const {p}=fixture();assert.equal(p.read('room-live','thermalDuration','300'),'300');for(const v of ['0','60','300','900','1800','3600'])assert.equal(p.write('room-live','thermalDuration',v),true);
 for(const v of ['-1','1','3601','NaN','999999'])assert.equal(p.write('room-live','thermalDuration',v),false);
 assert.throws(()=>p.write('live','thermalDuration','60'));assert.equal(p.read('room-demo','thermalDuration','300'),'300');p.reset('room-live');assert.equal(p.read('room-live','thermalDuration','300'),'300');
});

test('origin fade preference is independent of heat, source-local and bounded',()=>{
 const {p}=fixture();for(const v of ['15','30','60','300','900','1800','3600'])assert.equal(p.write('room-live','markerDuration',v),true);for(const v of ['0','14','3601','NaN'])assert.equal(p.write('room-live','markerDuration',v),false);
 assert.throws(()=>p.write('live','markerDuration','60'));p.write('room-live','thermalDuration','0');assert.equal(p.read('room-live','markerDuration','15'),'3600');assert.equal(p.read('room-demo','markerDuration','15'),'15');p.reset('room-live');assert.equal(p.read('room-live','markerDuration','15'),'15');
 const stored=fixture([['ipfire-threatmap.v1.room-live.markerDuration','300']]).p;assert.equal(stored.read('room-live','markerDuration','15'),'300');assert.equal(stored.read('room-demo','markerDuration','15'),'15');
});


test('day/night preference is room-only, validated and independently reset',()=>{
 const {p}=fixture([['ipfire-threatmap.v1.room-live.dayNight','invalid']]);
 assert.equal(p.read('room-live','dayNight','shade'),'shade');
 for(const v of ['off','line','shade'])assert.equal(p.write('room-live','dayNight',v),true);
 assert.equal(p.write('room-live','dayNight','bright'),false);assert.throws(()=>p.write('live','dayNight','off'));assert.throws(()=>p.write('demo','dayNight','line'));
 p.write('room-demo','dayNight','line');p.write('room-live','dayNight','off');p.reset('room-live');assert.equal(p.read('room-live','dayNight','shade'),'shade');assert.equal(p.read('room-demo','dayNight','shade'),'line');
});

test('Feel is validated, independent for Live and Demo wallboards and reset to Command Center',()=>{
 const {p}=fixture();assert.equal(p.read('room-live','feel','command-center'),'command-center');
 assert.equal(p.write('room-demo','feel','security-operations'),true);assert.equal(p.read('room-live','feel','command-center'),'command-center');
 assert.equal(p.write('room-demo','feel','unknown'),false);assert.equal(p.read('room-demo','feel','command-center'),'security-operations');
 assert.throws(()=>p.write('live','feel','security-operations'));assert.equal(p.reset('room-demo'),true);assert.equal(p.read('room-demo','feel','command-center'),'command-center');
});

test('Sentinel Feel is independently selectable and resettable',()=>{
 const {p}=fixture();assert.equal(p.write('room-live','feel','sentinel'),true);assert.equal(p.read('room-live','feel','command-center'),'sentinel');assert.equal(p.read('room-demo','feel','command-center'),'command-center');assert.equal(p.write('room-demo','feel','security-operations'),true);assert.equal(p.reset('room-live'),true);assert.equal(p.read('room-live','feel','command-center'),'command-center');assert.equal(p.read('room-demo','feel','command-center'),'security-operations');assert.throws(()=>p.write('demo','feel','sentinel'));
});

test('shared Demo controls guard Viewer, pending commands and expired Admin sessions',async()=>{
  const vm=require('node:vm'),fs=require('node:fs');
  const source=fs.readFileSync('web/demo-controls.js','utf8');
  for(const admin of [false,true]){
    const nodes=new Map(),requests=[];
    function el(id){
      if(!nodes.has(id))nodes.set(id,{addEventListener(key,fn){this[key]=fn;}});
      return nodes.get(id);
    }
    const window={},document={getElementById:el};
    const fetch=(path,options)=>new Promise(resolve=>requests.push({path,options,resolve}));
    vm.runInNewContext(source,{window,document,fetch,AbortController,setTimeout,clearTimeout});
    let expired=0,refreshes=0;
    const controls=window.threatMapDemoControls({admin,expired:()=>expired++,refresh:()=>refreshes++});
    controls.render({paused:true,speed:'normal'});
    assert.equal(el('demo-controls').disabled,!admin);
    const command=el('demo-pause').click();
    el('demo-reset').click();
    if(!admin){assert.equal(requests.length,0);continue;}
    assert.equal(requests.length,1);
    const first=requests[0];
    assert.equal(first.path,'/api/demo/control');
    assert.equal(first.options.method,'POST');
    assert.equal(first.options.headers['X-ThreatMap-Demo'],'1');
    assert.deepEqual(JSON.parse(first.options.body),{action:'resume',value:''});
    first.resolve({status:204,ok:true});await command;
    assert.equal(refreshes,1);
    assert.equal(nodes.has('demo-country'),false);
    el('demo-speed').value='fast';
    const change=el('demo-speed').change();
    assert.deepEqual(JSON.parse(requests[1].options.body),{action:'speed',value:'fast'});
    requests[1].resolve({status:401,ok:false});await change;
    assert.equal(expired,1);
    assert.equal(el('demo-controls').disabled,true);
    el('demo-pause').click();
    assert.equal(requests.length,2);
  }
});

test('display scope validates selected slot and does not accept another source',()=>{
 for(const id of [0,1,3,10]){
   const scope=sourceScope({source:'live',firewallId:String(id)});
   assert.equal(scope.prefix,id?'/api/live/'+id:'/api/live');
   assert.equal(scope.matches(id?{firewall_id:id}:{}),true);
   assert.equal(scope.matches({firewall_id:id===1?2:1}),false);
 }
 assert.equal(sourceScope({source:'demo'}).prefix,'/api/demo');
 for(const dataset of [{source:'other'},{source:'demo',firewallId:'1'},{source:'live',firewallId:'11'},{source:'live',firewallId:'bad'},{source:'live',firewallId:'-1'}])assert.throws(()=>sourceScope(dataset));
});
test('source cookie contains only the bounded source choice and fails safely when blocked',()=>{
 let cookie='';
 const doc={get cookie(){return cookie.split(';')[0]},set cookie(v){cookie=v}};
 assert.equal(saveDisplaySource(doc,'3',true),true);
 assert.equal(cookie,'threatmap_display_source=3; Path=/; Max-Age=31536000; SameSite=Lax; Secure');
 assert.equal(saveDisplaySource(doc,'demo',false),true);
 assert.equal(cookie,'threatmap_display_source=demo; Path=/; Max-Age=31536000; SameSite=Lax');
 assert.equal(saveDisplaySource(doc,'demo; admin=1',false),false);
 assert.equal(saveDisplaySource({get cookie(){return ''},set cookie(v){}},'1',false),false);
});

test('contextual help links have matching guide headings and packaged documentation',()=>{
 const fs=require('node:fs'),path=require('node:path');
 const read=f=>fs.readFileSync(path.join(__dirname,'..',f),'utf8');
 const guide=read('docs/USER-GUIDE.md'),settings=read('web/settings.html');
 const anchors=new Set([...guide.matchAll(/^## (.+)$/gm)].map(([,heading])=>heading.toLowerCase().replace(/[^a-z0-9 -]/g,'').replace(/ /g,'-')));
 const links=[...settings.matchAll(/<a class="help-link" href="https:\/\/github\.com\/raffe1234\/ipfire-threatmap\/blob\/main\/docs\/USER-GUIDE\.md#([a-z-]+)" target="_blank" rel="noopener noreferrer" aria-label="[^"]+" title="[^"]+">\?<\/a>/g)];
 assert.equal(links.length,6);
 for(const [,anchor] of links)assert.ok(anchors.has(anchor),anchor);
 assert.match(read('Dockerfile'),/^COPY .*docs\/USER-GUIDE\.md .*/m);
 assert.match(read('README.md'),/\(docs\/USER-GUIDE\.md\)/);
 assert.match(read('web/about.html'),/docs\/USER-GUIDE\.md/);
});

test('Tactical is independent by source and can be saved in a named profile',()=>{
 const {p}=fixture();
 assert.equal(p.write('room-live','feel','tactical'),true);
 assert.equal(p.snapshot('live').situationroom.feel,'tactical');
 assert.equal(p.read('room-demo','feel','command-center'),'command-center');
 p.reset('room-live');assert.equal(p.read('room-live','feel','command-center'),'command-center');
});

test('destination migration priority and saved profile isolation',()=>{
 const {p}=fixture([['ipfire-threatmap.map.destination',''],['ipfire-threatmap.v1.room-live.destination','DE'],['ipfire-threatmap.map.demo.destination','SE']]);
 assert.equal(p.read('general','destination',''),'DE');
 assert.equal(p.write('general','destination',''),false);
 const {profileStorage}=require('../web/preferences.js');
 const profile={dashboard:{destination:'DE'},situationroom:{destination:'SE'}};
 const ordinary=new Set(['LU','DE','SE']);
 assert.equal(preferences(profileStorage(profile,'dashboard'),ordinary).read('general','destination',''),'DE');
 assert.equal(preferences(profileStorage(profile),ordinary).read('general','destination',''),'SE');
 assert.equal(preferences(profileStorage({}),ordinary).read('general','destination',''),'LU');
});

test('all Situation Room Feels resolve explicit themes and follow system changes without rewriting preferences',()=>{
 const {roomColorMode}=require('../web/preferences.js');
 for(const systemLight of [false,true]){
  assert.equal(roomColorMode('original',systemLight),'dark');
  assert.equal(roomColorMode('dark',systemLight),'dark');
  assert.equal(roomColorMode('light',systemLight),'light');
  assert.equal(roomColorMode('system',systemLight),systemLight?'light':'dark');
 }
 const vm=require('node:vm'),fs=require('node:fs');
 const code=fs.readFileSync('web/preferences.js','utf8');
 for(const feel of ['command-center','security-operations','sentinel','tactical','threat-wall','nexus','threat-tree']){
  for(const theme of ['original','dark','light','system']){
   const {data}=fixture([['ipfire-threatmap.v1.theme',theme]]);
   const dataset={view:'situationroom',source:'live',feel},document={documentElement:{dataset}};
   let listener;
   const media={matches:false,addEventListener:(event,fn)=>{assert.equal(event,'change');listener=fn;}};
   const window={matchMedia:()=>media};
   const localStorage={getItem:k=>data.get(k),setItem:(k,v)=>data.set(k,v),removeItem:k=>data.delete(k)};
   vm.runInNewContext(code,{document,window,localStorage,location:{search:'',protocol:'http:'},URLSearchParams});
   assert.equal(dataset.theme,theme);
   assert.equal(dataset.roomColor,theme==='light'?'light':'dark');
   assert.equal(dataset.skinTone,dataset.roomColor);
   assert.equal(Boolean(listener),theme==='system');
   if(listener){
    media.matches=true;listener();assert.equal(dataset.roomColor,'light');assert.equal(dataset.skinTone,'light');
    media.matches=false;listener();assert.equal(dataset.roomColor,'dark');
   }
   assert.equal(data.get('ipfire-threatmap.v1.theme'),theme);
  }
 }
});
