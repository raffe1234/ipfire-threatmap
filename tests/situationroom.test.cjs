// SPDX-FileCopyrightText: 2026 raffe1234
// SPDX-License-Identifier: AGPL-3.0-or-later
const test=require('node:test'), assert=require('node:assert/strict');
const {densityTracker,recentRows,totals,protectionMix,newProtectionRecord}=require('../web/situationroom.js');
const {preferences}=require('../web/preferences.js');
test('density tracks actual changes with bounded decay and hysteresis',()=>{
 const t=densityTracker();assert.equal(t.update(0),'Quiet');assert.equal(t.update(1000,3),'Quiet');assert.equal(t.update(2000,3),'Normal');assert.equal(t.update(3000,40),'High Activity');assert.equal(t.update(12000),'High Activity');assert.equal(t.update(13000),'Quiet');t.reset();assert.equal(t.update(14000),'Quiet');
});
test('wallboard feeds omit private addresses and DNS names and keep observed minute zeros',()=>{
 const d={received:5,total:1,events:[{time:'2026-01-01T00:00:00Z',source:'192.0.2.1',rule:'DROP_INPUT',protocol:'TCP',port:'443'}],ips:{total:1,events:[]},blocklists:{total:1,events:[]},dns:{total:1,domain_details:true,client_details:true,events:[{time:'2026-01-01T00:00:00Z',domain:'secret.test',client:'192.0.2.2'}]}};
 assert.equal(totals(d).received,5);assert.doesNotMatch(JSON.stringify(recentRows('matched',d,[])),/192\.0\.2/);assert.doesNotMatch(JSON.stringify(recentRows('dns',d,[])),/secret|192\.0\.2/);
 d.dns.domain_details=d.dns.client_details=false;assert.match(recentRows('dns',d,[{start:'2026-01-01T00:00:00Z',dns:0}])[0][1],/^0 logged/);
});
test('destination shared while room resets leave General intact',()=>{const m=new Map(),p=preferences({getItem:k=>m.get(k),setItem:(k,v)=>m.set(k,v),removeItem:k=>m.delete(k)},new Set(['SE','US','LU']));p.write('live','destination','SE');p.write('room-live','destination','US');assert.equal(p.read('live','destination',''),'US');assert.equal(p.read('room-demo','destination',''),'US');p.reset('room-live');assert.equal(p.read('room-live','destination',''),'US');p.reset('general');assert.equal(p.read('room-demo','destination',''),'LU');});

test('session mix excludes receiver counts, handles no records and missing data',()=>{
 const counts={received:155,matched:57,blocklists:4,ips:36,dns:7};const mix=protectionMix(counts);
 assert.deepEqual(mix.map(f=>f.family),['matched','blocklists','ips','dns']);assert.equal(mix[0].percent,100*57/104);assert.equal(mix.reduce((n,f)=>n+f.count,0),104);assert.ok(Math.abs(mix.reduce((n,f)=>n+f.percent,0)-100)<1e-10);
 const empty={matched:0,blocklists:0,ips:0,dns:0};assert.ok(protectionMix(empty).every(f=>f.count===0&&f.percent===null));assert.equal(protectionMix({...empty,dns:1})[0].percent,0);assert.equal(protectionMix({...empty,dns:1})[3].percent,100);
 assert.ok(protectionMix({...empty,dns:undefined}).every(f=>f.percent===null&&f.count===null));
});
test('all protection session deltas reset the clock, but receiver-only changes do not',()=>{
 const {observationClock}=require('../web/situationroom.js'),c=observationClock(),base={received:100,matched:1,blocklists:2,ips:3,dns:4};
 assert.equal(newProtectionRecord({...base,received:101},base),false);
 for(const [i,f] of ['matched','blocklists','ips','dns'].entries()){
  const next={...base,[f]:base[f]+1};assert.equal(newProtectionRecord(next,base),true);c.update(i*10000,{fresh:newProtectionRecord(next,base)});assert.equal(c.read(i*10000).value,'00:00:00');
 }
 assert.equal(newProtectionRecord(base,base),false);c.update(40000,{reset:true,fresh:true});assert.equal(c.read(40000).value,'—');
});
test('IPS preview uses actual signature, action and direction, DNS signals distinguish zero and hits',()=>{
 const d={ips:{events:[{time:'2026-01-01T00:00:00Z',signature:'ET Example signature',action:'blocked',direction:'inbound',source:'192.0.2.1',destination:'192.0.2.2'},{time:'2026-01-01T00:00:01Z',sid:123,action:'unknown',direction:'outbound'}]},dns:{domain_details:false,client_details:false,events:[]}};
 const ips=recentRows('ips',d,[]);assert.deepEqual(ips[0],[d.ips.events[0].time,'Blocked: ET Example signature',null,'Inbound']);assert.equal(ips[1][1],'Unknown action: SID 123');assert.equal(ips[1][3],'Outbound');assert.doesNotMatch(JSON.stringify(ips),/192\.0\.2/);
 assert.deepEqual(recentRows('dns',d,[{start:'a',dns:0},{start:'b',dns:2}]).map(r=>r[2]),['zero','hit']);assert.deepEqual(recentRows('dns',d,[]),[]);
 d.dns.domain_details=true;d.dns.events=[{time:'a',domain:'private.test'}];assert.deepEqual(recentRows('dns',d,[]),[['a','Logged rule hit · details hidden','hit']]);
});

test('observation clock counts display reception only and clears on reset, pause and loss',()=>{
 const {observationClock,observationAge}=require('../web/situationroom.js');const c=observationClock();
 c.update(1000,{reset:true,fresh:true});assert.equal(c.read(5000).value,'—');
 c.update(6000,{fresh:true});assert.equal(c.read(6000).value,'00:00:00');assert.equal(c.read(3667000).value,'01:01:01');
 c.update(3668000,{fresh:true});assert.equal(c.read(3668000).value,'00:00:00');
 c.update(3669000,{paused:true,fresh:true});assert.deepEqual(c.read(3670000),{value:'—',note:'Demo paused'});
 c.update(3671000);assert.equal(c.read(3672000).value,'—');c.update(3673000,{fresh:true});c.clear('Observation unavailable');assert.equal(c.read(3674000).note,'Observation unavailable');
 assert.equal(observationAge(1000,2000),'Timestamp ahead of display clock');assert.equal(observationAge(3000,1000),'2s ago');assert.equal(observationAge(3000,NaN),'Not observed');
});
test('constellation is bounded and keeps actual recent port counts, including unknown',()=>{
 const {portNodes,briefingFacts}=require('../web/situationroom.js'),{groups}=require('../web/stats.js');
 const sample=[...Array(6).fill({protocol:'TCP',port:'443',location:{country:'SE'}}),...Array(3).fill({protocol:'UDP',port:'443'}),{protocol:'ICMP'},...['1','2','3','4','5','6'].map(port=>({protocol:'TCP',port}))];
 const ports=groups(sample,'port'),nodes=portNodes(ports);assert.equal(nodes.length,5);assert.equal(nodes[0].label,'443');assert.equal(nodes[0].count,9);assert.ok(nodes[0].r>nodes[1].r);assert.ok(nodes.some(n=>n.label==='No port'&&n.count===1));assert.deepEqual(portNodes([]),[]);
 const d={received:16,events:sample,ips:{events:[]},blocklists:{events:[]}};assert.equal(briefingFacts(d,null,{groups}).find(f=>f.topic==='Port concentration').text,'Port 443: 56% of sample');
 const tied={...d,events:[{location:{country:'SE'}},{location:{country:'DE'}}]};assert.deepEqual(briefingFacts(tied,null,{groups}),[]);assert.deepEqual(briefingFacts({...d,events:[]},null,{groups}),[]);
});

test('relative port node sizes remain bounded and separated for equal and unequal counts',()=>{
 const {portNodes}=require('../web/situationroom.js');const groups=[100,50,10,2,1].map((count,i)=>({key:String(i),label:String(i),known:true,count}));const n=portNodes(groups);
 assert.equal(n[0].r,30);assert.ok(n[4].r<16);assert.ok(n.every((p,i)=>!i||p.r<n[i-1].r));
 for(const a of portNodes(groups.map(g=>({...g,count:1})))){assert.ok(a.x-a.r>=0&&a.x+a.r<=240&&a.y-a.r>=0&&a.y+a.r<=184);assert.ok(Math.hypot(a.x-120,a.y-94)>a.r+17);for(const b of portNodes(groups.map(g=>({...g,count:1}))))if(a.key!==b.key)assert.ok(Math.hypot(a.x-b.x,a.y-b.y)>a.r+b.r);}
});
test('briefing rotates noteworthy patterns without repeating timestamps or exposing private fields',()=>{
 const {briefingFacts,briefingRotation}=require('../web/situationroom.js'),stats=require('../web/stats.js');
 const d={received:12,events:Array.from({length:12},()=>({protocol:'TCP',port:'443',source:'192.0.2.1',location:{country:'SE'}})),ips:{events:Array.from({length:3},()=>({sid:123,action:'blocked',source:'192.0.2.2'}))},blocklists:{events:[]},dns:{events:[{domain:'private.test'}]}};
 const facts=briefingFacts(d,null,stats),r=briefingRotation();assert.equal(facts.length,3);assert.doesNotMatch(JSON.stringify(facts),/192\.0\.2|private\.test/);
 assert.deepEqual(Array.from({length:3},()=>r.next(facts)),facts);assert.equal(r.next(facts),null);
 assert.equal(r.next(facts.map(f=>({...f,scope:f.scope+' changed timestamp'}))),null);
 d.received=13;assert.equal(r.next(briefingFacts(d,null,stats)),null);assert.equal(r.next([]),null);assert.equal(r.next(facts).topic,'Country concentration');r.clear();assert.equal(r.next(facts).topic,'Country concentration');
});
test('briefing detects real bucket changes only with full family-specific observations',()=>{
 const {briefingFacts}=require('../web/situationroom.js'),stats=require('../web/stats.js'),d={events:[],ips:{events:[]},blocklists:{events:[]}};
 const activity={requested_seconds:600,to:'2026-01-01T00:10:00Z',buckets:[{start:'2026-01-01T00:00:00Z',observed_seconds:300,protection_observed_seconds:300,dns_observed_seconds:0,matched:4,ips:18,blocklists:0,dns:0},{start:'2026-01-01T00:05:00Z',observed_seconds:300,protection_observed_seconds:300,dns_observed_seconds:300,matched:12,ips:3,blocklists:2,dns:12}]};
 const facts=briefingFacts(d,activity,stats);assert.deepEqual(facts.map(f=>f.topic),['Firewall activity rise','IPS activity fall']);assert.match(facts[0].scope,/5-min buckets/);
 activity.buckets[1].observed_seconds=240;assert.deepEqual(briefingFacts(d,activity,stats).map(f=>f.topic),['IPS activity fall']);
 activity.buckets[1].start='2026-01-01T00:06:00Z';assert.deepEqual(briefingFacts(d,activity,stats),[]);
});
test('destination clock uses named IANA zone with DST and never substitutes display time',()=>{
 const {destinationClock}=require('../web/situationroom.js');const winter=new Date('2026-01-01T12:00:00Z'),summer=new Date('2026-07-01T12:00:00Z');
 assert.equal(destinationClock('SE').label,'SE · Stockholm');assert.equal(destinationClock('SE').format(winter),'13:00:00');assert.equal(destinationClock('SE').format(summer),'14:00:00');
 assert.equal(destinationClock('US').label,'US · New York');assert.equal(destinationClock('US').format(winter),'07:00:00');assert.equal(destinationClock('').format(winter),'—');assert.equal(destinationClock('AQ').format(winter),'—');assert.equal(destinationClock('__proto__').format(winter),'—');
});
test('briefing interval settings are bounded, room-local and resettable',()=>{
 const m=new Map(),p=preferences({getItem:k=>m.get(k),setItem:(k,v)=>m.set(k,v),removeItem:k=>m.delete(k)},new Set());assert.equal(p.read('room-live','briefingInterval','10'),'10');assert.equal(p.write('room-live','briefingInterval','30'),true);assert.equal(p.write('room-live','briefingInterval','1'),false);assert.equal(p.read('room-demo','briefingInterval','10'),'10');p.reset('room-live');assert.equal(p.read('room-live','briefingInterval','10'),'10');
});

test('briefing handles real recurring protection records and storage warnings without invented risk',()=>{
 const {briefingFacts}=require('../web/situationroom.js'),stats=require('../web/stats.js');
 const d={events:Array.from({length:3},()=>({rule:'DROP_HOSTILE'})),ips:{events:[{sid:11,action:'blocked',direction:'outbound'},{sid:11,action:'unknown'},{sid:11,action:'unknown'}]},blocklists:{events:[{list:'CIARMY',direction:'outbound'},{list:'CIARMY'},{list:'CIARMY'}]}};
 const facts=briefingFacts(d,{write_error:true,lost_minutes_since_start:2},stats);
 assert.deepEqual(facts.map(f=>f.topic),['Storage warning','Storage gap','Hostile-rule matches','Repeated IPS signature','Repeated blocklist matches','Outbound IPS observations','Outbound blocklist observations']);
 assert.match(facts.find(f=>f.topic==='Repeated IPS signature').scope,/1 marked blocked action/);
 assert.doesNotMatch(JSON.stringify(facts),/attacks prevented|system safe|risk score/i);
});

test('country flags use a local SVG sprite and reject unsupported codes',()=>{
 const {countryFlag}=require('../web/situationroom.js'),fs=require('node:fs');
 const svg=fs.readFileSync(require('node:path').join(__dirname,'../web/country-flags.svg'),'utf8');
 const ids=[...svg.matchAll(/<symbol id="([A-Z]{2})"/g)].map(m=>m[1]);
 assert.equal(ids.length,258);assert.equal(new Set(ids).size,ids.length);
 for(const c of ids)assert.equal(countryFlag(c),'/assets/country-flags.svg#'+c);
 for(const c of ['SE','US','FR','GB','PL','BG','AR'])assert.ok(ids.includes(c));
 for(const c of ['','XX','ZZ','XD','QQ','se','<script>','../US',null])assert.equal(countryFlag(c),'');
 assert.doesNotMatch(svg,/<(?:script|image|foreignObject)\b|\bhref=|\bonload=/i);
});
test('Security Operations charts preserve family-specific coverage, partial and true zero',()=>{
 const {activitySeries}=require('../web/situationroom.js');
 const d={requested_seconds:600,buckets:[{start:'2026-01-01T00:00:00Z',observed_seconds:300,protection_observed_seconds:60,dns_observed_seconds:0,matched:0,ips:2,blocklists:0,dns:0},{start:'2026-01-01T00:05:00Z',observed_seconds:0,protection_observed_seconds:0,dns_observed_seconds:300,matched:0,ips:0,blocklists:0,dns:0}]};
 const s=Object.fromEntries(activitySeries(d).map(x=>[x.family,x.points]));
 assert.equal(s.matched[0].count,0);assert.equal(s.matched[0].full,true);assert.equal(s.matched[1].count,null);
 assert.equal(s.ips[0].count,2);assert.equal(s.ips[0].full,false);assert.equal(s.blocklists[0].count,0);assert.equal(s.blocklists[0].full,false);
 assert.equal(s.dns[0].count,null);assert.equal(s.dns[1].count,0);assert.equal(s.dns[1].full,true);
 assert.ok(activitySeries(null).every(s=>s.points.length===0));
});
test('merged feed takes newest five, masks DNS details and identifies aggregate minutes',()=>{
 const {mergedRows}=require('../web/situationroom.js');
 const events=Array.from({length:6},(_,i)=>({time:`2026-01-01T00:00:0${9-i}Z`,source:'192.0.2.1',rule:'DROP_INPUT',protocol:'TCP',port:'443',location:{country:'SE',country_name:'Sweden'}}));
 const d={events,ips:{events:[]},blocklists:{events:[]},dns:{events:[],domain_details:false,client_details:false}};
 const rows=mergedRows(d,[{start:'2026-01-01T00:01:00Z',dns:0}]);assert.equal(rows.length,5);assert.equal(rows[0].aggregate,true);assert.match(rows[0].detail,/0 logged rule hits/);assert.equal(rows[1].code,'SE');assert.ok(rows.every((r,i)=>i===0||rows[i-1].stamp>=r.stamp));assert.doesNotMatch(JSON.stringify(rows),/192\.0\.2\.1/);
 d.dns={domain_details:true,client_details:true,events:[{time:'2026-01-01T00:01:01Z',domain:'private.test',client:'192.0.2.2'}]};const detail=mergedRows(d,[]);assert.equal(detail[0].aggregate,false);assert.doesNotMatch(JSON.stringify(detail),/private\.test|192\.0\.2\.2/);
});

test('Sentinel country constellation uses top five real groups, sample denominator and bounded node area',()=>{
 const {countryNodes}=require('../web/situationroom.js');
 const groups=[30,25,15,12,8,7,3].map((count,i)=>({key:i===2?'v:':'v:'+['US','SE','XX','FR','CN','JP','PL'][i],label:i===2?'Unknown':'Country '+i,count,known:i!==2}));
 const nodes=countryNodes(groups,100);assert.equal(nodes.length,5);assert.equal(nodes[0].code,'US');assert.equal(nodes[0].share,30);assert.equal(nodes[2].code,'');assert.equal(nodes[2].share,15);assert.equal(nodes.reduce((n,p)=>n+p.share,0),90);assert.equal(nodes[0].r,25);assert.ok(nodes.every((p,i)=>!i||p.r<nodes[i-1].r));assert.deepEqual(countryNodes([],0),[]);
 for(const p of countryNodes(groups.map(g=>({...g,count:1})),7)){assert.ok(p.x-p.r>=0&&p.x+p.r+4.5<=340&&p.y-p.r-4.5>=0&&p.y+p.r+4.5<=174);assert.ok(Math.hypot(p.x-170,p.y-95)>p.r+35);}
});

test('receiver coverage timeline distinguishes full, partial and unobserved UTC buckets',()=>{
 const {receiverCoverage}=require('../web/situationroom.js');
 const buckets=[{start:'a',observed_seconds:300,received:0},{start:'b',observed_seconds:120,received:50},{start:'c',observed_seconds:0,received:0}];
 assert.deepEqual(receiverCoverage({requested_seconds:900,buckets}),[{start:'a',observed:300,duration:300},{start:'b',observed:120,duration:300},{start:'c',observed:0,duration:300}]);
 assert.deepEqual(receiverCoverage(null),[]);assert.deepEqual(receiverCoverage({requested_seconds:0,buckets}),[]);
});


test('Sentinel metric trends compare adjacent completed fully observed buckets, not session totals',()=>{
 const {metricTrend}=require('../web/situationroom.js');
 const a={start:'2026-01-01T00:00:00Z',observed_seconds:300,protection_observed_seconds:300,dns_observed_seconds:300,received:21,matched:4,ips:18,blocklists:0,dns:0};
 const b={...a,start:'2026-01-01T00:05:00Z',received:14,matched:12,ips:3,blocklists:0,dns:5};
 const report={requested_seconds:600,to:'2026-01-01T00:10:00Z',buckets:[a,b]};
 assert.deepEqual(metricTrend(report,'received'),{duration:300,previous:21,current:14,diff:-7});
 assert.equal(metricTrend(report,'matched').diff,8);assert.equal(metricTrend(report,'ips').diff,-15);
 assert.equal(metricTrend(report,'blocklists').diff,0);assert.equal(metricTrend(report,'dns').diff,5);
 assert.equal(metricTrend(null,'received'),null);assert.equal(metricTrend(report,'other'),null);
 b.protection_observed_seconds=240;assert.equal(metricTrend(report,'ips'),null);assert.equal(metricTrend(report,'blocklists'),null);assert.equal(metricTrend(report,'received').diff,-7);
 b.dns_observed_seconds=0;assert.equal(metricTrend(report,'dns'),null);
 b.observed_seconds=0;assert.equal(metricTrend(report,'received'),null);
 b.observed_seconds=300;b.received=-1;assert.equal(metricTrend(report,'received'),null);
 b.received=14;b.start='2026-01-01T00:06:00Z';assert.equal(metricTrend(report,'received'),null);
 b.start='2026-01-01T00:05:00Z';report.to='2026-01-01T00:11:00Z';assert.equal(metricTrend(report,'received'),null);
});
test('Sentinel compact feed avoids duplicate country text without exposing private endpoints',()=>{
 const {mergedRows}=require('../web/situationroom.js');
 const time='2026-01-01T00:00:00Z',location={country:'SE',country_name:'Sweden'};
 const d={events:[{time,source:'192.0.2.1',rule:'DROP_INPUT',protocol:'TCP',port:'443',location}],ips:{events:[]},blocklists:{events:[{time,direction:'inbound',list:'DSHIELD',location}]},dns:{events:[],domain_details:false,client_details:false}};
 const rows=mergedRows(d,[]);assert.equal(rows[0].compact,'DROP_INPUT · TCP 443');assert.match(rows[0].detail,/Sweden/);
 assert.equal(rows[1].compact,'Inbound · DSHIELD');assert.equal(rows[1].country,'Sweden');assert.doesNotMatch(JSON.stringify(rows),/192\.0\.2/);
});

test('Sentinel badges use the newest adjacent fully observed pair, explicitly aged and bounded',()=>{
 const {metricTrend,displayMetricTrend}=require('../web/situationroom.js');
 const buckets=Array.from({length:6},(_,i)=>({start:new Date(Date.UTC(2026,0,1,0,i*5)).toISOString(),observed_seconds:300,protection_observed_seconds:300,dns_observed_seconds:300,received:i*2,matched:i,ips:i,blocklists:i,dns:i}));
 const report={requested_seconds:1800,to:'2026-01-01T00:30:00Z',buckets};
 assert.equal(displayMetricTrend(report,'received').offset,0);
 buckets[5].observed_seconds=240;
 assert.equal(metricTrend(report,'received'),null);
 assert.deepEqual(displayMetricTrend(report,'received'),{duration:300,previous:6,current:8,diff:2,offset:1,end:'2026-01-01T00:25:00.000Z'});
 assert.equal(displayMetricTrend(report,'ips').offset,0);
 buckets[4].observed_seconds=0;
 assert.equal(displayMetricTrend(report,'received').offset,2);
 buckets[3].observed_seconds=0;
 assert.equal(displayMetricTrend(report,'received'),null); // older full pair is outside the bound
 assert.equal(displayMetricTrend(null,'received'),null);
 buckets[4].observed_seconds=300;buckets[5].observed_seconds=300;
 assert.equal(displayMetricTrend(report,'received').offset,0);
 buckets[5].start='2026-01-01T00:26:00Z';
 assert.equal(metricTrend(report,'received'),null);
});

test('shared IPS briefing uses newest available signature name in text and scope, and retains count',()=>{
 const {briefingFacts}=require('../web/situationroom.js'),stats=require('../web/stats.js');
 const d={events:[],ips:{events:[{sid:2402000,signature:' ',action:'blocked'},{sid:2402000,signature:'ET DROP Dshield Block Listed Source group 1'},{sid:2402000,signature:'Earlier rule name'},{sid:99,signature:'Other alert'}]},blocklists:{events:[]}};
 const repeated=()=>briefingFacts(d,null,stats).find(f=>f.topic==='Repeated IPS signature');
 assert.equal(repeated().text,'ET DROP Dshield Block Listed Source group 1 · 3 alerts');
 assert.match(repeated().scope,/ET DROP Dshield Block Listed Source group 1 · 1 marked blocked action/);
 assert.doesNotMatch(repeated().scope,/SID 2402000/);
 d.ips.events[1].signature='';d.ips.events[2].signature='';
 assert.equal(repeated().text,'SID 2402000 · 3 alerts');
});

test('pulse restart alternates keyframe classes and cleanup removes both without layout reads',()=>{
 const {restartPulse,clearPulse}=require('../web/situationroom.js');
 const classes=new Set(),node={classList:{contains:n=>classes.has(n),add:(...ns)=>ns.forEach(n=>classes.add(n)),remove:(...ns)=>ns.forEach(n=>classes.delete(n))},get offsetWidth(){throw Error('forced layout');}};
 for(const name of ['counter-pulse','period-change']){
  restartPulse(node,name);assert.deepEqual([...classes],[name]);
  restartPulse(node,name);assert.deepEqual([...classes],[name+'-alt']);
  restartPulse(node,name);assert.deepEqual([...classes],[name]);
  restartPulse(node,name);clearPulse(node,name);assert.equal(classes.size,0);
 }
});

test('briefing uses delivered post-layout rectangles and disconnects on completion or cancellation',()=>{
 const {observeBriefingFlight}=require('../web/situationroom.js');
 let instance;class Observer{constructor(cb){this.cb=cb;this.targets=[];this.disconnected=false;instance=this;}observe(n){this.targets.push(n);}disconnect(){this.disconnected=true;}}
 const popup={},target={},results=[];
 const entry=(target,boundingClientRect)=>({target,boundingClientRect});
 const a=entry(popup,{left:150,top:220,width:200,height:100}),b=entry(target,{left:500,top:320,width:150,height:40});
 let stop=observeBriefingFlight(Observer,popup,target,x=>results.push(x));assert.deepEqual(instance.targets,[popup,target]);
 instance.cb([a]);assert.equal(results.length,0);instance.cb([b]);assert.deepEqual(results,[{dx:350,dy:100,scale:.4}]);assert.equal(instance.disconnected,true);
 instance.cb([a,b]);stop();assert.equal(results.length,1);
 stop=observeBriefingFlight(Observer,popup,target,x=>results.push(x));stop();instance.cb([a,b]);assert.equal(results.length,1);assert.equal(instance.disconnected,true);
});

test('briefing flight rejects non-rendered rectangles and preserves fit',()=>{
 const {briefingFlightGeometry}=require('../web/situationroom.js');
 assert.deepEqual(briefingFlightGeometry({left:150,top:220,width:200,height:100},{left:500,top:320,width:150,height:40}),{dx:350,dy:100,scale:.4});
 assert.equal(briefingFlightGeometry({width:0,height:0},null),null);
 assert.equal(briefingFlightGeometry({width:10,height:20},{width:0,height:20}),null);
});

test('bounded reconciliation reuses matching rows without reattaching a shifted feed',()=>{
 const {reconcileChildren}=require('../web/situationroom.js');
 const parent={children:[],moves:0,get firstElementChild(){return this.children[0]||null;},insertBefore(node,before){this.moves++;node.remove();const i=before===null?this.children.length:this.children.indexOf(before);assert.ok(i>=0);this.children.splice(i,0,node);}};
 const create=item=>({value:item,remove(){const i=parent.children.indexOf(this);if(i>=0)parent.children.splice(i,1);},get nextElementSibling(){return parent.children[parent.children.indexOf(this)+1]||null;}});
 const render=items=>reconcileChildren(parent,items,item=>item.key,create,(node,item)=>{node.value=item;});
 render([{key:'a',n:1},{key:'b',n:2},{key:'b',n:2}]);const [a,b,c]=parent.children;assert.notEqual(b,c);
 parent.moves=0;render([{key:'x',n:3},{key:'a',n:4},{key:'b',n:2}]);assert.equal(parent.moves,1);assert.equal(parent.children[1],a);assert.equal(parent.children[2],b);assert.equal(a.value.n,4);assert.ok(!parent.children.includes(c));
 parent.moves=0;render([{key:'x',n:3},{key:'a',n:4},{key:'b',n:2}]);assert.equal(parent.moves,0);
 render([{key:'b',n:9},{key:'a',n:1}]);assert.deepEqual(parent.children,[b,a]);assert.equal(b.value.n,9);
 render([]);assert.equal(parent.children.length,0);
});

test('text and attribute updates retain existing text nodes and skip identical writes',()=>{
 const {setText,setAttr}=require('../web/situationroom.js');
 let writes=0,attrs=new Map();const text={nodeType:3,data:'old'};
 const n={childNodes:[text],firstChild:text,get textContent(){return text.data;},set textContent(v){throw Error('replaced existing text node');},getAttribute(k){return attrs.get(k)??null;},setAttribute(k,v){writes++;attrs.set(k,v);}};
 setText(n,'old');setText(n,123);assert.equal(text.data,'123');assert.equal(n.firstChild,text);
 setAttr(n,'width',10);setAttr(n,'width',10);setAttr(n,'width',20);assert.equal(writes,2);assert.equal(attrs.get('width'),'20');
});

test('Tactical watch has four independent 12-sector series, newest first, with observed zero and partial coverage',()=>{
 const {watchRing,watchCountdown,watchSector}=require('../web/situationroom.js');
 const end=Date.parse('2026-12-22T14:25:00Z'),from=end-3600000;
 const buckets=Array.from({length:12},(_,i)=>({start:new Date(from+i*300000).toISOString(),matched:i,ips:i+1,blocklists:i+2,dns:i+3,observed_seconds:300,protection_observed_seconds:300,dns_observed_seconds:300}));
 buckets[11].observed_seconds=0;buckets[10].protection_observed_seconds=120;buckets[11].dns=0;
 const report={from:new Date(from).toISOString(),to:new Date(end).toISOString(),as_of:new Date(end+137000).toISOString(),buckets};
 const w=watchRing(report);assert.equal(w.series.length,4);assert.ok(w.series.every(r=>r.points.length===12));
 assert.equal(w.series[0].points[0].count,null);assert.equal(w.series[0].points[11].count,0);
 assert.equal(w.series[1].points[1].full,false);
 assert.equal(w.series[3].points[0].count,0);assert.equal(w.series[3].points[0].full,true);
 assert.equal(watchCountdown(end,end),60);assert.equal(watchCountdown(end,end+5000),59);assert.equal(watchCountdown(end,end+295000),1);assert.equal(watchCountdown(end,end+300000),0);assert.equal(watchCountdown(end,end+400000),0);
 assert.equal(watchRing({...report,to:new Date(end+60000).toISOString()}),null);
 assert.equal(watchRing({...report,buckets:buckets.slice(1)}),null);
 assert.equal(new Set(Array.from({length:12},(_,i)=>watchSector(104,i))).size,12);
});

test('Tactical watch contrast is monotonic, bounded and stronger than the preceding scale',()=>{
 const {watchOpacity}=require('../web/situationroom.js');
 const values=Array.from({length:11},(_,i)=>watchOpacity(i/10));
 assert.equal(values[0],.16);assert.equal(values.at(-1),1);
 assert.ok(values.every((v,i)=>!i||v>values[i-1]));
 assert.ok(watchOpacity(.5)<.22);assert.ok(watchOpacity(.8)<.5);assert.ok(watchOpacity(.9)<.7);
 assert.ok(values.slice(0,-1).every((v,i)=>v<.18+.82*Math.pow(i/10,2.5)));
 assert.equal(watchOpacity(-1),.16);assert.equal(watchOpacity(2),1);
});
test('Tactical gauge scale covers one semicircle in three contiguous calibrated bands',()=>{
 const {gaugeBand}=require('../web/situationroom.js');
 const bands=[[0,20],[20,80],[80,100]].map(([start,end])=>gaugeBand(start,end));
 assert.match(bands[0],/^M10\.000 58\.000 A50 50 0 0 1 /);
 assert.match(bands[2],/110\.000 58\.000$/);
 for(let i=0;i<2;i++)assert.equal(bands[i].split(' A50 50 0 0 1 ')[1],bands[i+1].split(' A50 50 0 0 1 ')[0].slice(1));
});
test('Tactical receiver lights require a valid current transport and unpaused Demo',()=>{
 const {tacticalStatusLights}=require('../web/situationroom.js');
 assert.deepEqual(tacticalStatusLights('Connected',true),{connected:true,receiver:true});
 assert.deepEqual(tacticalStatusLights('Connected · Waiting for IPFire logs',true),{connected:true,receiver:true});
 assert.deepEqual(tacticalStatusLights('Polling fallback',false),{connected:false,receiver:false});
 assert.deepEqual(tacticalStatusLights('Polling fallback',true),{connected:true,receiver:true});
 assert.deepEqual(tacticalStatusLights('Connected · Demo paused',true,true),{connected:true,receiver:false});
 for(const s of ['Connecting…','Reconnecting…','Stream unavailable · Polling fallback','Server unreachable · Retrying','Invalid live snapshot · Waiting for update','Paused while hidden']){
  assert.deepEqual(tacticalStatusLights(s,true),{connected:false,receiver:false});
 }
});

test('Minimal curves share a scale, preserve zero and split missing and partial buckets',()=>{
 const {minimalActivityPaths}=require('../web/situationroom.js');
 const bucket=(matched,observed=60)=>({matched,observed_seconds:observed,blocklists:2,ips:4,protection_observed_seconds:observed,dns:0,dns_observed_seconds:observed});
 const paths=minimalActivityPaths({requested_seconds:300,buckets:[bucket(10),bucket(0),bucket(7,30),bucket(1,0),bucket(5)]});
 assert.deepEqual(paths.map(x=>x.family),['matched','blocklists','ips','dns']);
 assert.equal(paths[0].runs.length,2);
 assert.match(paths[0].runs[0].line,/^M109.6 9C.* 91$/);
 assert.match(paths[0].runs[1].line,/ 50h1$/);
 assert.equal(paths[0].runs[1].area,'');
 assert.match(paths[3].runs[0].line,/^M109.6 91C.* 91$/);
 assert.ok(minimalActivityPaths(null).every(s=>!s.runs.length));
});
test('Minimal is a source-specific Feel available in profile snapshots',()=>{
 const m=new Map(),p=preferences({getItem:k=>m.get(k),setItem:(k,v)=>m.set(k,v),removeItem:k=>m.delete(k)},new Set(['LU']));
 assert.equal(p.write('room-live','feel','threat-wall'),true);
 assert.equal(p.snapshot('live').situationroom.feel,'threat-wall');
 assert.equal(p.snapshot('demo').situationroom.feel,'command-center');
});

test('Minimal promotes the live session node without replacing the period writer',()=>{
 const {useMinimalSessionCounter}=require('../web/situationroom.js');
 const parent=[],period={textContent:'100',after(node){parent.splice(parent.indexOf(this)+1,0,node);}},session={textContent:'123'};
 parent.push(period);
 useMinimalSessionCounter(period,session);
 assert.equal(period.hidden,true);
 assert.deepEqual(parent,[period,session]);
 period.textContent='105';
 session.textContent='124';
 assert.equal(parent[1].textContent,'124');
 assert.equal(parent[0].textContent,'105');
});

test('Nexus uses bounded mapped retained groups, ports and stable finite positions',()=>{
 const {nexusGroups,nexusLayout,nexusPeers}=require('../web/situationroom.js');
 const firewall=(code,port='443')=>({location:{country:code,country_name:code},protocol:'TCP',port});
 const d={events:[firewall('US'),firewall('US','22'),firewall('DE'),firewall('ZZ')],ips:{events:[{location:{country:'US'},external_peer:'peer',direction:'outbound',protocol:'TCP',destination_port:80},{location:{country:'DE'},direction:'internal'}]},blocklists:{events:[]}};
 assert.equal(nexusPeers(d).length,4);
 const grouped=nexusGroups(d);assert.equal(grouped.nodes[0].code,'US');assert.equal(grouped.nodes[0].label,'United States');assert.equal(grouped.nodes[0].count,3);assert.equal(grouped.nodes[0].ports.length,3);
 const a=nexusLayout(grouped.nodes),b=nexusLayout(grouped.nodes,a);assert.equal(a.length,2);
 for(const p of b){assert.ok(Number.isFinite(p.x)&&Number.isFinite(p.y));assert.ok(p.x>0&&p.x<1000&&p.y>0&&p.y<700);}
 assert.ok(Math.abs(a[0].x-b[0].x)<.001);assert.ok(Math.abs(a[0].y-b[0].y)<.001);
 const codes='US DE FR GB SE DK NO FI PL ES IT PT CN JP AU CA BR AR AT BE CH CZ HK IN KR MX NL NZ RO SG TW ZA CA IL ID'.split(' ');
 const many=nexusGroups({events:[...codes.map(code=>firewall(code)),...Array.from({length:15},(_,i)=>firewall('US',String(100+i)))],ips:{events:[]},blocklists:{events:[]}});
 assert.equal(many.nodes.length,32);assert.equal(many.omitted,new Set(codes).size-32);assert.equal(many.countries,new Set(codes).size);
 assert.equal(many.nodes[0].code,'US');assert.equal(many.nodes[0].ports.length,10);
 assert.deepEqual(many.nodes[0].ports.map(p=>p[0]),Array.from({length:10},(_,i)=>String(100+i)));
 assert.deepEqual(nexusLayout([]),[]);
});

test('Nexus organic placement fits sixteen country clusters including port fans and name bounds',()=>{
 const {nexusLayout,nexusBoxes,nexusOverlap}=require('../web/situationroom.js');
 const names=['Poland','United States','United Kingdom','Canada','Netherlands','France','Belgium','Singapore','Bulgaria','Germany','Hong Kong','Argentina','Czechia','South Korea','Australia','United Arab Emirates'];
 const groups=names.map((label,i)=>({code:String(i),label,count:Math.max(1,80-i*5),ports:[['443',1],['65535',2],['22',3]]}));
 const placed=nexusLayout(groups);
 assert.equal(placed.length,16);
 assert.ok(new Set(placed.map(p=>Math.round(p.depth*100))).size>3);
 const gaps=placed.map((p,i)=>(placed[(i+1)%placed.length].angle-p.angle+Math.PI*2)%(Math.PI*2));
 assert.ok(Math.max(...gaps)-Math.min(...gaps)>.05);
 const boxes=placed.map(p=>nexusBoxes(p));
 for(let i=0;i<boxes.length;i++){
  for(const a of boxes[i]){
   assert.ok(a.left>=8&&a.right<=992&&a.top>=8&&a.bottom<=692);
   const x=Math.max(a.left,Math.min(500,a.right)),y=Math.max(a.top,Math.min(350,a.bottom));
   assert.ok(Math.hypot(x-500,y-350)>=128);
   for(let j=0;j<i;j++)for(const b of boxes[j])assert.equal(nexusOverlap(a,b),0);
  }
  for(const a of boxes[i].slice(3))for(const b of boxes[i].slice(0,3))assert.equal(nexusOverlap(a,b),0);
 }
 // New events that do not change footprint update data in place.
 const next=nexusLayout(groups.map(g=>({...g,count:g.count*2,ports:g.ports.map(([port,count])=>[port,count*2])})),placed);
 assert.deepEqual(next.map(p=>[p.code,p.x,p.y,p.satellites]),placed.map(p=>[p.code,p.x,p.y,p.satellites]));
 assert.equal(next[0].count,160);assert.equal(next[0].ports[0][0],'443');
 const changed=nexusLayout(groups.map(g=>({...g,ports:[['53',3],['80',2],['443',1]]})),next);
 assert.deepEqual(changed.map(p=>[p.code,p.x,p.y]),next.map(p=>[p.code,p.x,p.y]));
 assert.equal(changed[0].ports[0][0],'53');
});

test('Nexus layout stays bounded after membership changes and signals taper at both ends',()=>{
 const {nexusLayout,nexusBoxes,nexusOverlap,nexusTrailProfile}=require('../web/situationroom.js');
 const all=Array.from({length:16},(_,i)=>({code:String(i),label:'Country '+i,count:16-i,ports:Array.from({length:i%4},(_,j)=>[String(j+1),1])}));
 let prior=nexusLayout(all.slice(0,5));
 for(const groups of [all.slice(0,12),all.slice(3),all.slice(0,16),all.slice(0,2)]){
  prior=nexusLayout(groups,prior);assert.equal(prior.length,groups.length);
  for(let i=0;i<prior.length;i++)for(let j=0;j<i;j++)for(const a of nexusBoxes(prior[i]))for(const b of nexusBoxes(prior[j]))assert.equal(nexusOverlap(a,b),0);
 }
 assert.deepEqual(nexusTrailProfile,[...nexusTrailProfile].reverse());
 assert.ok(nexusTrailProfile[0][0]<nexusTrailProfile[3][0]);
 assert.ok(nexusTrailProfile[0][1]<nexusTrailProfile[3][1]);
});

test('Nexus adaptive orbit grows to 32 countries and allocates up to ten ports without collisions',()=>{
 const {nexusLayout,nexusBoxes,nexusOverlap}=require('../web/situationroom.js');
 const names=['Poland','United States','United Kingdom','Canada','Netherlands','France','Belgium','Singapore','Bulgaria','Germany','Hong Kong','Argentina','Czechia','South Korea','Australia','United Arab Emirates','Sweden','China','Japan','Thailand','South Africa','Switzerland','Romania','Spain','Portugal','Italy','New Zealand','Indonesia','Saudi Arabia','Mexico','India','Brazil'];
 const groups=names.map((label,i)=>({code:String(i),label,count:Math.max(1,100-i*3),ports:Array.from({length:10},(_,j)=>[String(j+65520),10-j])}));
 function check(placed){
  for(const [i,p] of placed.entries()){
   assert.equal(p.ports.length,p.satellites.length);assert.ok(p.ports.length<=10);
   const boxes=nexusBoxes(p);
   for(const [j,a] of boxes.entries()){
    assert.ok(a.left>=8&&a.right<=992&&a.top>=8&&a.bottom<=692);
    const x=Math.max(a.left,Math.min(500,a.right)),y=Math.max(a.top,Math.min(350,a.bottom));
    assert.ok(Math.hypot(x-500,y-350)>=128);
    for(const q of placed.slice(0,i))for(const b of nexusBoxes(q))assert.equal(nexusOverlap(a,b),0);
    if(j>=3)for(const b of boxes.slice(0,j))assert.equal(nexusOverlap(a,b),0);
   }
  }
 }
 const sparse=nexusLayout(groups.slice(0,4));check(sparse);
 assert.ok(sparse.every(p=>p.ports.length===10));
 assert.ok(sparse[0].satellites[0].r>sparse[0].satellites[9].r);
 const full=nexusLayout(groups);check(full);assert.equal(full.length,32);
 assert.ok(full.reduce((total,p)=>total+p.ports.length,0)>48);
 assert.ok(full.some(p=>p.ports.length<10));assert.ok(full.some(p=>p.depth<.65));
 // Sequentially add and expire countries and ports as live records change.
 let prior=sparse;
 for(const next of [groups.slice(0,16),groups,groups.slice(4),groups.slice(0,8),groups]){
  prior=nexusLayout(next,prior);check(prior);assert.equal(prior.length,next.length);
 }
 const noPorts=nexusLayout(groups.map(g=>({...g,ports:[]})),prior);check(noPorts);
 assert.ok(noPorts.every(p=>p.satellites.length===0));
});

test('Nexus living orbit keeps countries and rolling satellite windows clear for a full turn',()=>{
 const {nexusLayout,nexusBoxes,nexusOverlap,nexusOrbitPoint,nexusTurnMs,nexusPortHorizon,nexusClearance}=require('../web/situationroom.js');
 const names=['Poland','United States','Canada','Germany','United Kingdom','France','Netherlands','Singapore','Belgium','Bulgaria','Russia','Hong Kong','Pakistan','Vanuatu','India'];
 const counts=[76,37,15,11,7,9,6,4,6,3,2,1,1,1,1];
 const groups=names.map((label,i)=>({code:String(i),label,count:counts[i],ports:Array.from({length:Math.min(counts[i],10)},(_,j)=>[String(j+65520),1])}));
 let previous=[];
 for(let step=0;step<24;step++){
  const phase=step*Math.PI/12,placed=nexusLayout(groups,previous,true,undefined,phase);
  assert.equal(placed.length,15);
  assert.ok(placed.reduce((sum,p)=>sum+p.ports.length,0)>48);
  assert.ok(placed[0].r>placed.at(-1).r*1.5);
  if(previous.length)assert.deepEqual(placed.map(p=>[p.code,p.x,p.y]),previous.map(p=>[p.code,p.x,p.y]));
  for(const delta of [0,.5,1]){
   const at=phase+delta*nexusPortHorizon/nexusTurnMs*2*Math.PI;
   const projected=placed.map(p=>({...p,...nexusOrbitPoint(p,at)}));
   for(const [i,p] of projected.entries()){
    const boxes=nexusBoxes(p);
    for(const [j,a] of boxes.entries()){
     assert.ok(a.left>=8&&a.right<=992&&a.top>=8&&a.bottom<=692);
     const x=Math.max(a.left,Math.min(500,a.right)),y=Math.max(a.top,Math.min(350,a.bottom));
     assert.ok(Math.hypot(x-500,y-350)>=nexusClearance);
     if(j>=3)for(const b of boxes.slice(0,j))assert.equal(nexusOverlap(a,b),0);
     for(const q of projected.slice(0,i))for(const b of nexusBoxes(q))assert.equal(nexusOverlap(a,b),0);
    }
   }
  }
  previous=placed;
 }
 const p=previous[0],end=nexusOrbitPoint(p,2*Math.PI);
 assert.ok(Math.abs(end.x-p.x)<.001&&Math.abs(end.y-p.y)<.001);
 assert.equal(nexusTurnMs,360000);
});

test('Nexus lights are bounded curve segments, heartbeat stays on link and event covers both ends',()=>{
 const {nexusCurve,nexusSegment,nexusLightSegments,nexusHeartbeat,nexusSignalMs,nexusTrailProfile}=require('../web/situationroom.js');
 const c=nexusCurve({x:250,y:200,r:25});
 assert.equal(nexusSegment(c,-1,0),'');assert.equal(nexusSegment(c,1,2),'');
 assert.match(nexusSegment(c,.1,.2),/^M[-\d. ]+ Q[-\d. ]+$/);
 assert.equal(nexusLightSegments(c,.5,nexusTrailProfile,.26).filter(Boolean).length,7);
 assert.equal(nexusLightSegments(c,-.13,nexusTrailProfile,.26).filter(Boolean).length,0);
 assert.equal(nexusLightSegments(c,1.13,nexusTrailProfile,.26).filter(Boolean).length,0);
 for(let t=0;t<20000;t+=100)assert.ok(nexusHeartbeat('PL',t)>=.1&&nexusHeartbeat('PL',t)<=.9);
 assert.equal(nexusSignalMs,2100);
});

test('Nexus viewport expands without distorting nodes and reflows on resize or fullscreen',()=>{
 const {nexusViewWidth,nexusGeometry,nexusLayout,nexusBoxes,nexusOverlap,nexusOrbitPoint,nexusTurnMs,nexusPortHorizon,nexusClearance}=require('../web/situationroom.js');
 assert.equal(nexusViewWidth(0,0),1000);
 assert.equal(nexusViewWidth(900,700),1000);
 assert.equal(nexusViewWidth(1239,700),1225);
 assert.equal(nexusViewWidth(1920,850),1500);
 const names=['Poland','United States','Canada','Germany','United Kingdom','France','Netherlands','Singapore','Belgium','Bulgaria','Russia','Hong Kong','Pakistan','Vanuatu','India'];
 const counts=[76,37,15,11,7,9,6,4,6,3,2,1,1,1,1];
 const groups=names.map((label,i)=>({code:String(i),label,count:counts[i],ports:Array.from({length:Math.min(counts[i],10)},(_,j)=>[String(j+65520),1])}));
 const defaultLayout=nexusLayout(groups,[],true);
 let previous=defaultLayout;
 for(const width of [1225,1500,1000]){
  const geo=nexusGeometry(width);
  for(let step=0;step<24;step++){
   const phase=step*Math.PI/12,placed=nexusLayout(groups,previous,true,undefined,phase,geo);
   assert.equal(placed.length,groups.length);
   assert.deepEqual(placed.map(p=>p.r),defaultLayout.map(p=>p.r));
   assert.ok(placed.reduce((sum,p)=>sum+p.ports.length,0)>48);
   for(const delta of [0,.5,1]){
    const at=phase+delta*nexusPortHorizon/nexusTurnMs*2*Math.PI;
    const projected=placed.map(p=>({...p,...nexusOrbitPoint(p,at,geo)}));
    for(const [i,p] of projected.entries()){
     const boxes=nexusBoxes(p);
     for(const [j,a] of boxes.entries()){
      assert.ok(a.left>=geo.left&&a.right<=geo.right&&a.top>=8&&a.bottom<=692);
      const x=Math.max(a.left,Math.min(500,a.right)),y=Math.max(a.top,Math.min(350,a.bottom));
      assert.ok(Math.hypot(x-500,y-350)>=nexusClearance);
      if(j>=3)for(const b of boxes.slice(0,j))assert.equal(nexusOverlap(a,b),0);
      for(const q of projected.slice(0,i))for(const b of nexusBoxes(q))assert.equal(nexusOverlap(a,b),0);
     }
    }
   }
   previous=placed;
  }
 }
 const wide=nexusLayout(groups,defaultLayout,true,undefined,0,nexusGeometry(1500));
 assert.ok(Math.max(...wide.map(p=>p.x))-Math.min(...wide.map(p=>p.x))>
  Math.max(...defaultLayout.map(p=>p.x))-Math.min(...defaultLayout.map(p=>p.x)));
 const staticWide=nexusLayout(groups,[],false,undefined,0,nexusGeometry(1500));
 assert.equal(staticWide.length,groups.length);
 for(const p of staticWide)for(const b of nexusBoxes(p))assert.ok(b.left>=-242&&b.right<=1242&&b.top>=8&&b.bottom<=692);
});

test('Nexus desktop grid gives the orbit 65 of 100 fractional shares',()=>{
 const css=require('node:fs').readFileSync(require('node:path').join(__dirname,'../web/situationroom.css'),'utf8');
 const rule=css.match(/:is\(\[data-feel=nexus\],\[data-feel=threat-tree\]\) \.wall-main\{[^}]*grid-template-columns:([^;]+);/);
 assert.ok(rule);
 // All three shares must use the same flex unit; 11fr beside 1fr
 // would reserve most of the available space for the counter column.
 assert.equal(rule[1],'minmax(10rem,11fr) minmax(0,65fr) minmax(0,24fr)');
});

test('Nexus six-minute orbit maintains varied radii and clear clusters through every port window',()=>{
 const {nexusLayout,nexusGeometry,nexusOrbitPoint,nexusBoxes,nexusOverlap,nexusTurnMs,nexusPortWindowMs,nexusPortHorizon,nexusClearance}=require('../web/situationroom.js');
 const names=['Poland','United States','Canada','United Kingdom','France','Germany','Netherlands','Singapore','Israel','Hong Kong','Ethiopia','Bulgaria','China','Andorra','South Korea','Brazil'];
 const counts=[78,74,27,26,23,18,10,6,4,4,4,3,2,1,1,1];
 const groups=names.map((label,i)=>({code:String(i),label,count:counts[i],ports:Array.from({length:Math.min(counts[i],10)},(_,j)=>[String(j+65520),1])}));
 const geometry=nexusGeometry(1225);
 let previous=[],retained=0,relocated=0;
 for(let ms=0;ms<nexusTurnMs;ms+=nexusPortWindowMs){
  const phase=ms/nexusTurnMs*2*Math.PI;
  const placed=nexusLayout(groups,previous,true,undefined,phase,geometry);
  assert.equal(placed.length,groups.length);
  assert.ok(Math.min(...placed.map(p=>p.depth))<=.65);
  assert.ok(Math.max(...placed.map(p=>p.depth))>=.90);
  assert.ok(placed.reduce((sum,p)=>sum+p.ports.length,0)>=80);
  if(previous.length){
   assert.deepEqual(placed.map(p=>[p.code,p.x,p.y]),previous.map(p=>[p.code,p.x,p.y]));
   for(const p of placed){
    const prior=previous.find(q=>q.code===p.code);
    p.ports.forEach(([port],i)=>{
     const j=prior.ports.findIndex(([id])=>id===port);if(j<0)return;
     retained++;
     const a=prior.satellites[j],b=p.satellites[i];
     if(Math.hypot(a.x-b.x,a.y-b.y)>.001)relocated++;
    });
   }
  }
  for(const delta of [0,.5,1]){
   const at=phase+delta*nexusPortHorizon/nexusTurnMs*2*Math.PI;
   const projected=placed.map(p=>({...p,...nexusOrbitPoint(p,at,geometry)}));
   for(const [i,p] of projected.entries()){
    const boxes=nexusBoxes(p);
    for(const [j,a] of boxes.entries()){
     assert.ok(a.left>=geometry.left&&a.right<=geometry.right&&a.top>=8&&a.bottom<=692);
     const x=Math.max(a.left,Math.min(500,a.right)),y=Math.max(a.top,Math.min(350,a.bottom));
     assert.ok(Math.hypot(x-500,y-350)>=nexusClearance);
     if(j>=3)for(const b of boxes.slice(0,j))assert.equal(nexusOverlap(a,b),0);
     for(const q of projected.slice(0,i))for(const b of nexusBoxes(q))assert.equal(nexusOverlap(a,b),0);
    }
   }
  }
  previous=placed;
 }
 assert.ok(retained>20000);
 assert.ok(relocated/retained<.02,`${relocated}/${retained} retained ports relocated`);
});

test('shared light instrument roles are scoped to Situation Room and cover all native fallbacks',()=>{
 const fs=require('node:fs'),path=require('node:path');
 const read=name=>fs.readFileSync(path.join(__dirname,'../web',name),'utf8');
 const theme=read('theme.css'),room=read('situationroom.css'),map=read('map.js'),html=read('situationroom.html'),js=read('situationroom.js');
 const definitions=new Set([...theme.matchAll(/--room-light-([\w-]+):/g)].map(m=>m[1]));
 for(const file of [room,map,html,js]){
  for(const [,role] of file.matchAll(/var\(--room-light-([\w-]+)[,)]/g))assert.ok(definitions.has(role),role);
 }
 assert.match(theme,/:root\[data-view=situationroom\]\[data-room-color=light\]\{\s*color-scheme:light/);
 for(const feel of ['command-center','security-operations','sentinel','tactical','threat-wall'])assert.ok(theme.includes(`[data-room-color=light][data-feel=${feel}]`),feel);
 for(const selector of ['#minimal-dots-base','#sentinel-sea','#room-land','#sentinel-country-core-fill','#map-night-shade'])assert.ok(room.includes(selector),selector);
 assert.match(room,/--bg:var\(--room-light-surface,#000\)/);
 assert.match(room,/--bg:var\(--room-light-surface,#01040a\)/);
 assert.match(room,/--bg:var\(--theme-surface\)/); // Nexus remains on its original shared palette.
 assert.doesNotMatch(room,/(?:filter|backdrop-filter):[^;{}]*invert\(/);
});

test('light theme primary text, muted text and event colors contrast with the main light surfaces',()=>{
 const css=require('node:fs').readFileSync(require('node:path').join(__dirname,'../web/theme.css'),'utf8');
 const block=css.match(/:root\[data-theme=light\]\{(--theme-surface:[^}]+)\}/);
 assert.ok(block);
 const palette=Object.fromEntries([...block[1].matchAll(/--theme-([\w-]+):(#\w+)/g)].map(m=>[m[1],m[2]]));
 const luminance=hex=>{
  const h=hex.length===4?hex.slice(1).replace(/./g,c=>c+c):hex.slice(1);
  const c=[0,2,4].map(i=>parseInt(h.slice(i,i+2),16)/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4);
  return c[0]*.2126+c[1]*.7152+c[2]*.0722;
 };
 const contrast=(a,b)=>(Math.max(luminance(a),luminance(b))+.05)/(Math.min(luminance(a),luminance(b))+.05);
 for(const role of ['text','muted','accent','firewall','blocklists','ips','dns']){
  for(const bg of ['surface','panel'])assert.ok(contrast(palette[role],palette[bg])>=4.5,`${role} on ${bg}`);
 }
 for(const feel of ['command-center','security-operations','sentinel','tactical','threat-wall']){
  const rule=css.match(new RegExp(`\\[data-room-color=light\\]\\[data-feel=${feel}\\]\\{([^}]+)\\}`))[1];
  const colors=Object.fromEntries([...rule.matchAll(/--room-light-([\w-]+):(#\w+)/g)].map(m=>[m[1],m[2]]));
  assert.ok(contrast(colors.accent,colors.surface||palette.surface)>=4.5,feel);
  assert.ok(contrast(colors.accent,colors.panel||palette.panel)>=4.5,feel);
 }
});


test('Nexus keeps stable anchors through rank changes and reuses the visible SVG for identical rolling-window layouts',()=>{
 const {nexusLayout,nexusGeometry,nexusOrbitPoint}=require('../web/situationroom.js');
 const geo=nexusGeometry(1225);
 const groups=['PL','US','FR','CA','DE','NL'].map((code,i)=>({code,label:code,count:10,ports:[[String(20+i),1],[String(80+i),1]]}));
 const a=nexusLayout(groups,[],true,undefined,0,geo);
 const b=nexusLayout([...groups].reverse(),a,true,undefined,.02,geo);
 assert.deepEqual(b.map(p=>[p.code,p.x,p.y]),a.map(p=>[p.code,p.x,p.y]));
 for(const p of b){const q=a.find(p0=>p0.code===p.code);assert.deepEqual(p.satellites,q.satellites);}
 const js=require('node:fs').readFileSync(require('node:path').join(__dirname,'../web/situationroom.js'),'utf8');
 assert.match(js,/const next=nexusPaintDeadline\(now,nexusNextPaint\)/);
 assert.match(js,/setAttr\(d.contact,'transform',nexusTransform\(p\)\)/);
 assert.match(js,/transform:nexusTransform\(position\)/);
 assert.match(js,/needsPacking&&rendered.get\('nexus-paint'\)!==paintKey/);
 assert.match(js,/paintNexus\(now,nexusMotionAllowed\(\),false\)/);
 assert.match(js,/const position=nexusOrbitPoint\(p,nexusPhase,nexusGeometryState\)/);
});


test('Nexus country and port links remain distinct over light skin artwork and dark surfaces',()=>{
 const css=require('node:fs').readFileSync(require('node:path').join(__dirname,'../web/situationroom.css'),'utf8');
 const dark=css.match(/:root:is\(\[data-feel=nexus\],\[data-feel=threat-tree\]\)\{--nexus-link-ink:(#[0-9a-f]{6})\}/)[1];
 const light=css.match(/:root:is\(\[data-feel=nexus\],\[data-feel=threat-tree\]\)\[data-room-color=light\]\{--nexus-link-ink:(#[0-9a-f]{6})\}/)[1];
 const luminance=hex=>{const values=[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4);return values[0]*.2126+values[1]*.7152+values[2]*.0722;};
 const contrast=(a,b)=>(Math.max(luminance(a),luminance(b))+.05)/(Math.min(luminance(a),luminance(b))+.05);
 // Include representative pale and muted midtone scenery as well as solid backgrounds.
 for(const bg of ['#f4f7fa','#ffffff','#b8c5c6','#a8b6bc'])assert.ok(contrast(light,bg)>=3,`Light link on ${bg}`);
 for(const bg of ['#09111b','#111e2a','#1c3023'])assert.ok(contrast(dark,bg)>=3,`Dark link on ${bg}`);
 assert.match(css,/\.nexus-port-link,\.nexus-link\)\{fill:none;stroke:var\(--nexus-link-ink\);stroke-width:1;/);
 assert.match(css,/\.nexus-link\{stroke-width:1\.15\}/);
 assert.match(css,/\.nexus-port-face\{fill:var\(--panel\);stroke:var\(--nexus-link-ink\)/);
 assert.match(css,/\.nexus-heartbeat\{stroke:var\(--accent\)\}/);
});


test('Nexus refresh cadence tolerates 60 Hz jitter and bounds faster displays without catch-up paints',()=>{
 const {nexusPaintDeadline,nexusTransform,nexusOrbitPoint,nexusTurnMs}=require('../web/situationroom.js');
 const jitter=[0,.8,-.4,.4,-1.2,.2,0];
 function simulate(hz,seconds=10){
  let next=null,painted=0,lastPaint=-1,maxGap=0;
  for(let i=0;i<hz*seconds;i++){
   const now=i*1000/hz+jitter[i%jitter.length];
   const deadline=nexusPaintDeadline(now,next);
   if(deadline===null)continue;
   if(lastPaint>=0)maxGap=Math.max(maxGap,now-lastPaint);
   next=deadline;lastPaint=now;painted++;
  }
  return {painted,maxGap};
 }
 assert.equal(simulate(60).painted,600);
 assert.ok(simulate(60).maxGap<20);
 assert.equal(simulate(30).painted,300);
 for(const hz of [90,120,144]){
  const {painted,maxGap}=simulate(hz);
  assert.ok(painted>=598&&painted<=601,`${hz} Hz: ${painted}`);
  assert.ok(maxGap<35);
 }
 const first=nexusPaintDeadline(0,null);
 assert.equal(nexusPaintDeadline(5,first),null);
 assert.ok(nexusPaintDeadline(1000,first)>999);
 // No position quantization: initial rendering and animation share a transform.
 const p=nexusOrbitPoint({x:810,y:350},1/nexusTurnMs*2*Math.PI);
 assert.equal(nexusTransform(p),`translate(${p.x} ${p.y})`);
 assert.notEqual(nexusTransform(p),nexusTransform({x:810,y:350}));
});

test('Nexus label overlay matches centered SVG viewBox and bounds high-DPI canvas pixels',()=>{
 const {nexusLabelViewport}=require('../web/situationroom.js');
 const normal=nexusLabelViewport(1000,700,1000,1);
 assert.deepEqual(normal,{width:1000,height:700,sx:1,sy:1,tx:0,ty:0,rasterScale:3});
 const wide=nexusLabelViewport(1500,700,1500,1);
 assert.equal(500*wide.sx+wide.tx,750);
 assert.equal(350*wide.sy+wide.ty,350);
 const letter=nexusLabelViewport(1000,800,1000,2);
 assert.equal(letter.tx,0);
 assert.equal(letter.ty,100);
 assert.equal(500*letter.sx+letter.tx,1000);
 assert.equal(350*letter.sy+letter.ty,800);
 const huge=nexusLabelViewport(7680,4320,1500,3);
 assert.ok(huge.width*huge.height<=4e6);
 assert.ok(huge.width<=4096&&huge.height<=4096);
 assert.equal(nexusLabelViewport(0,700,1000,1),null);
});

test('Nexus raster labels stay attached to fractional country and port coordinates and cache only visible glyphs',()=>{
 const {nexusLabels,nexusLabelRenderer,nexusLabelViewport,nexusGeometry,nexusOrbitPoint}=require('../web/situationroom.js');
 const draws=[],glyphs=[];
 function canvas(){
  const c={setTransform(){},clearRect(){},measureText(text){return {width:text.length*8,actualBoundingBoxAscent:10,actualBoundingBoxDescent:2};},
   fillText(text,x,y){glyphs.push({text,x,y,color:this.fillStyle,font:this.font});},
   drawImage(...args){draws.push(args);}};
  return {width:0,height:0,getContext:()=>c};
 }
 const surface=canvas(),renderer=nexusLabelRenderer(surface,canvas),view=nexusLabelViewport(1000,700,1000),geo=nexusGeometry();
 const palette={family:'system-ui',weight:'600',text:'#fff',muted:'#aaa'};
 const p={code:'PL',label:'Poland',count:10,x:810,y:350,r:30,scale:1,ports:[['443',3],['80',1]],satellites:[{x:50,y:0,r:14},{x:-30,y:-40,r:14}]};
 assert.deepEqual(nexusLabels(p).map(({kind,text,y,size,dx,dy})=>[kind,text,y,size,dx,dy]),[
  ['country-label','Poland',15,14,0,30],['country-count','10',30,13,0,30],
  ['port-label','443',3,9,50,0],['port-label','80',3,9,-30,-40]]);
 assert.ok(renderer.prepare([p],view,palette));
 assert.equal(glyphs.length,4);
 assert.ok(renderer.paint(.001,geo));assert.equal(draws.length,4);
 const first=draws.slice(),point=nexusOrbitPoint(p,.001,geo);
 // Canvas tile top/left depends on measured font; relative positions do not.
 const labelCenter=first[0][1]+first[0][3]/2,portCenter=first[2][1]+first[2][3]/2;
 assert.ok(Math.abs(labelCenter-point.x)<1e-8);
 assert.ok(Math.abs(portCenter-point.x-50)<1e-8);
 assert.ok(renderer.paint(.002,geo));assert.equal(glyphs.length,4);
 assert.notEqual(draws[4][1],first[0][1]);assert.notEqual(draws[4][2],first[0][2]);
 assert.ok(renderer.prepare([{...p,count:11}],view,palette));assert.equal(glyphs.length,5);
 assert.equal(glyphs.at(-1).text,'11');
 assert.ok(renderer.prepare([p],view,palette));assert.equal(glyphs.length,6); // evicted old count
 assert.ok(renderer.prepare([p],view,{...palette,muted:'#222'}));assert.equal(glyphs.length,7);
 assert.equal(glyphs.at(-1).color,'#222');
 assert.equal(renderer.prepare([],view,palette),false);assert.equal(renderer.paint(0,geo),false);
 const unsupported=nexusLabelRenderer({getContext:()=>null},canvas);
 assert.equal(unsupported.prepare([p],view,palette),false);
 const failed=nexusLabelRenderer(surface,()=>({getContext:()=>null}));
 assert.equal(failed.prepare([p],view,palette),false);assert.equal(failed.paint(0,geo),false);
});

test('Nexus raster overlay is decorative and leaves native labels visible for static, print and forced colors',()=>{
 const fs=require('node:fs'),path=require('node:path');
 const read=name=>fs.readFileSync(path.join(__dirname,'../web',name),'utf8');
 const css=read('situationroom.css'),js=read('situationroom.js');
 assert.match(js,/canvas\.id='nexus-label-layer';canvas\.hidden=true;canvas\.setAttribute\('aria-hidden','true'\)/);
 assert.match(js,/nexusLabelLayer\.reset\(\);showNexusLabels\(false\)/);
 assert.match(js,/if\(motion\)paintNexusLabels\(\);else showNexusLabels\(false\)/);
 assert.match(css,/#nexus-label-layer\{[^}]*pointer-events:none/);
 assert.match(css,/#nexus-orbit\.nexus-raster-labels \.nexus-contact text\{opacity:0\}/);
 assert.match(css,/@media print,\(forced-colors:active\)\{[^}]*#nexus-label-layer\{display:none!important\}/);
 assert.match(css,/#nexus-orbit\.nexus-raster-labels \.nexus-contact text\{opacity:1\}/);
});

test('Living Canopy groups observed peers into bounded geographic and family branches',()=>{
 const {treeGroups,treeLayout,treeRoute,treeLimit}=require('../web/situationroom.js');
 const fw=(code,port='443',protocol='TCP')=>({location:{country:code,country_name:code},port,protocol});
 const data=treeGroups({events:[fw('SE'),fw('SE','22'),fw('SE','0'),fw('SE','53','ICMP'),fw('US')],ips:{events:[{location:{country:'SE'},external_peer:true,direction:'outbound',destination_port:80,protocol:'TCP'},{location:{country:'SE'},direction:'internal',destination_port:123,protocol:'UDP'}]},blocklists:{events:[]}});
 assert.equal(data.nodes.length,2);
 const se=data.nodes.find(g=>g.code==='SE');assert.equal(se.region,'Northern Europe');assert.equal(se.continent,'Europe');assert.equal(se.count,5);
 assert.deepEqual(se.families.matched.ports,[['22',1],['443',1]]);
 assert.deepEqual(se.families.ips.ports,[['80',1]]);
 const layout=treeLayout(data.nodes);
 assert.equal(layout.nodes.find(n=>n.id==='root').y,648);
 assert.ok(layout.nodes.find(n=>n.id==='g:SE').y<layout.nodes.find(n=>n.id==='r:Europe:Northern Europe').y);
 assert.equal(layout.nodes.find(n=>n.id==='dns').parent,'root');
 assert.ok(treeRoute(layout,{code:'SE',family:'matched',port:'443'}).startsWith('M600 648'));
 assert.equal(treeRoute(layout,{code:'SE',family:'blocklists',port:'443'}),'');
 assert.ok(treeRoute(layout,{family:'dns'}));
 const crowded=treeGroups({events:'SE US NL IN PK DE FR GB CN JP AU DK NO FI PL ES'.split(' ').map(c=>fw(c))});
 assert.equal(crowded.nodes.length,treeLimit);assert.equal(crowded.omitted,4);
 const graph=treeLayout(crowded.nodes);assert.ok(graph.nodes.every(n=>n.x>=0&&n.x<=graph.width));
 assert.equal(new Set(graph.nodes.map(n=>n.id)).size,graph.nodes.length);
 for(const edge of graph.edges)assert.ok(graph.nodes.some(n=>n.id===edge.id));
});

test('organic canopy tapers one shared trunk, keeps stable lanes and links each port directly to its family',()=>{
 const {treeLayout,treeRibbon,treeRoute}=require('../web/situationroom.js');
 const countries=['SE','NO','GB','DE','FR','PL','US','CA','CN','JP','AU','IN'];
 const groups=countries.map((code,i)=>({code,label:code,continent:i<6?'Europe':i<8?'North America':'Asia',region:i<6?'Northern Europe':i<8?'Northern America':'Eastern Asia',count:10+i*i,families:Object.fromEntries(['matched','blocklists','ips'].map(f=>[f,{count:3,ports:[['443',3],['65535',2],['22',1]]}]))}));
 const graph=treeLayout(groups,800),byID=new Map(graph.nodes.map(n=>[n.id,n]));
 assert.equal(graph.width,50+36*44);
 assert.equal(byID.get('trunk').parent,'root');
 assert.ok(graph.nodes.filter(n=>n.kind==='continent').every(n=>n.parent==='trunk'));
 assert.equal(graph.nodes.filter(n=>n.kind==='country').length,12);
 assert.ok(new Set(graph.nodes.filter(n=>n.kind==='country').map(n=>n.y)).size>5);
 assert.ok(byID.get('g:IN').radius>byID.get('g:SE').radius);
 const tips=graph.nodes.filter(n=>n.kind==='port');
 assert.equal(tips.length,108);
 for(const n of tips){
   assert.equal(byID.get(n.parent).kind,'family');
   assert.ok(n.x>=13&&n.x<=graph.width-13&&n.y>=13);
   assert.ok(n.y<byID.get(n.parent).y);
   for(const other of tips)if(other!==n)assert.ok(Math.hypot(n.x-other.x,n.y-other.y)>=26);
   const edge=graph.edges.find(e=>e.id===n.id);
   assert.ok(treeRibbon(edge).endsWith('Z'));
   assert.ok(!treeRibbon(edge).includes('NaN'));
   assert.equal(treeRibbon(edge,0),'');
   assert.notEqual(treeRibbon(edge,.5,.5),treeRibbon(edge));
   assert.ok(treeRoute(graph,{code:n.codes[0],family:n.family,port:n.label}).endsWith(edge.segment));
 }
 assert.deepEqual(treeLayout([...groups].reverse(),800),graph);
});

test('seasonal decay independently ages each port and the final visible child determines parent age',()=>{
 const {treeMemory,treeAppearance,treeObservationClock}=require('../web/situationroom.js');
 const m=treeMemory(60000),p=(port,family='matched',code='SE')=>({code,label:code,family,port});
 m.observe([p('22'),p('443')],0);
 m.observe([p('443')],20000);
 let g=m.groups(50000),t=g.times;
 assert.equal(t.get('g:SE:matched:22'),0);
 assert.equal(t.get('g:SE:matched:443'),20000);
 assert.equal(t.get('g:SE'),20000);
 assert.equal(t.get('r:Europe:Northern Europe'),20000);
 assert.equal(t.get('trunk'),20000);
 assert.equal(treeAppearance(t.get('g:SE:matched:22'),50000,60000).warmth,0);
 assert.ok(treeAppearance(t.get('g:SE:matched:22'),50000,60000).opacity<1);
 assert.ok(treeAppearance(t.get('g:SE:matched:443'),50000,60000).warmth>0);
 g=m.groups(60000);
 assert.deepEqual(g.nodes[0].families.matched.ports,[['443',2]]);
 assert.equal(g.times.get('g:SE'),g.times.get('g:SE:matched:443'));
 assert.deepEqual(m.groups(80000).nodes,[]);
 // Renew just this port; a distinct family with the same port ages independently.
 m.observe([p('22'),p('22','ips'),p(null,'blocklists')],90000);
 m.observe([p('22','matched')],140000);
 g=m.groups(150000);
 assert.ok(!g.nodes[0].families.ips&&!g.nodes[0].families.blocklists);
 assert.equal(g.times.get('g:SE:matched:22'),140000);
 assert.equal(treeAppearance(140000,140000,60000).warmth,1);
 m.clear();assert.deepEqual(m.groups(150000).nodes,[]);
 // Portless traffic also maintains a real family/country branch.
 m.observe([p('22'),p(null,'ips')],160000);m.observe([p(null,'ips')],210000);
 g=m.groups(220000);assert.equal(g.nodes[0].families.ips.ports.length,0);assert.equal(g.times.get('g:SE'),210000);
 const off=treeMemory(0);off.observe([p('22')],0);assert.equal(off.groups(0).countries,0);
 const clock=treeObservationClock();assert.equal(clock.update(100,true),0);assert.equal(clock.update(200,true),100);
 assert.equal(clock.update(300,false),200);assert.equal(clock.update(5000,false),200);
 assert.equal(clock.update(6000,true),200);assert.equal(clock.update(6100,true),300);
 clock.reset();assert.equal(clock.read(),0);
});

test('thermal memory preserves occupied port slots until expiry and bounds active tip keys',()=>{
 const {treeMemory}=require('../web/situationroom.js');
 const p=port=>({code:'SE',label:'Sweden',family:'matched',port:String(port)});
 const m=treeMemory(60000);
 m.observe([p(22),p(80),p(443)],0);
 assert.equal(m.groups(0).nodes[0].families.matched.ports.length,3);
 m.observe([p(9999)],10000);
 assert.ok(!m.groups(10000).nodes[0].families.matched.ports.some(([port])=>port==='9999'));
 assert.deepEqual(m.groups(60000).nodes[0].families.matched.ports,[['9999',1]]);
 const capped=treeMemory(60000,3);capped.observe([p(1),p(2),p(3),p(4)],0);
 assert.deepEqual(capped.groups(0).nodes[0].families.matched.ports.map(([port])=>port),['2','3','4']);
 // Hidden countries cannot keep the visible trunk warm.
 const h=treeMemory(60000);h.observe([p(22),p(22)],0);h.observe([{...p(1),code:'US',label:'US'}],20000);
 assert.equal(h.groups(25000,1).times.get('trunk'),0);
});

test('canopy reconstructs still-living tips after reconnect without renewing old observations',()=>{
 const {treeMemory,treeAppearance,treeSnapshotReference,nexusPeers}=require('../web/situationroom.js');
 const asOf=Date.parse('2027-01-01T14:00:00Z');
 const e=(port,age,code='SE')=>({port:String(port),protocol:'TCP',time:new Date(asOf-age).toISOString(),location:{country:code}});
 const snapshot={as_of:new Date(asOf).toISOString(),events:[e(443,5000),e(22,50000),e(443,20000),e(23,60000),e(99,61000),e(80,-120000),{...e(81,1000),time:'invalid'}]};
 const m=treeMemory(60000);
 m.restore(nexusPeers(snapshot),0,treeSnapshotReference(snapshot));
 let g=m.groups(0);
 assert.deepEqual(g.nodes[0].families.matched.ports,[['443',2],['22',1]]);
 assert.equal(g.times.get('g:SE:matched:22'),-50000);
 assert.equal(g.times.get('g:SE:matched:443'),-5000);
 assert.equal(treeAppearance(g.times.get('g:SE:matched:22'),0,60000).warmth,0);
 assert.ok(treeAppearance(g.times.get('g:SE:matched:22'),0,60000).opacity<1);
 assert.equal(g.times.get('g:SE'),-5000);
 // A tab switch 11 seconds later does not give the old port a new lifetime.
 const resumed={...snapshot,as_of:new Date(asOf+11000).toISOString()};
 m.restore(nexusPeers(resumed),0,treeSnapshotReference(resumed),true);
 g=m.groups(0);assert.deepEqual(g.nodes[0].families.matched.ports,[['443',2]]);
 assert.equal(g.times.get('g:SE:matched:443'),-16000);
 assert.deepEqual(m.groups(44000).nodes,[]);
 // When already paused, reopening uses the server's frozen pause reference.
 const paused={...snapshot,as_of:new Date(asOf+3600000).toISOString(),demo:{paused:true,paused_at:snapshot.as_of}};
 assert.equal(treeSnapshotReference(paused),asOf);
 m.restore(nexusPeers(paused),0,treeSnapshotReference(paused));
 assert.equal(m.groups(0).nodes[0].count,3);
 m.restore(nexusPeers(snapshot),0,NaN);assert.deepEqual(m.groups(0).nodes,[]);
});

test('Forest Observatory smooth curves use explicit independent family scales and preserve gaps',()=>{
 const {minimalActivityPaths}=require('../web/situationroom.js');
 const bucket=(matched,blocklists,ips,dns,observed=60,dnsObserved=60)=>({matched,blocklists,ips,dns,observed_seconds:observed,protection_observed_seconds:observed,dns_observed_seconds:dnsObserved});
 const report={requested_seconds:300,buckets:[bucket(100,10,5,0),bucket(50,5,0,2),bucket(90,9,3,1,30,0),bucket(0,0,0,0,0,0),bucket(20,2,1,0)]};
 const forest=minimalActivityPaths(report,true),nexus=minimalActivityPaths(report);
 assert.deepEqual(forest.map(x=>x.peak),[100,10,5,2]);
 assert.deepEqual(nexus.map(x=>x.peak),[100,100,100,100]);
 assert.deepEqual(forest.map(x=>x.runs.length),[2,2,2,2]);
 assert.equal(forest[0].runs[1].area,'');
 assert.match(forest[3].runs[0].line,/^M109.6 91C.* 9$/);
 assert.ok(minimalActivityPaths(null,true).every(x=>!x.runs.length));
 const zero=minimalActivityPaths({requested_seconds:60,buckets:[bucket(0,0,0,0)]},true);
 assert.ok(zero.every(x=>x.peak===1&&x.runs[0].line.endsWith('91h1')));
});

test('Forest Observatory moves shared instruments, uses the chronological feed and leaves Nexus chart separate',()=>{
 const fs=require('node:fs'),js=fs.readFileSync('web/situationroom.js','utf8'),css=fs.readFileSync('web/situationroom.css','utf8');
 assert.match(js,/left\.prepend\(brief,mix\)/);
 assert.match(js,/right\.querySelector\('\.source-status'\)\.after\(received\)/);
 assert.match(js,/if\(tree\)renderOpsFeed\(\);else if\(nexus\)rows\('dns'\)/);
 assert.match(js,/minimalActivityPaths\(d,true\)/);
 assert.match(js,/minimalActivityPaths\(d\)\)/);
 assert.match(js,/if\(\(nexus&&!tree\)\|\|minimal\|\|!latest\)return/);
 assert.match(css,/\[data-feel=threat-tree\] \.minimal-center\{grid-template-rows:minmax\(0,1fr\)\}/);
 assert.match(css,/\[data-feel=threat-tree\]\[data-room-color=light\]\{--bg:#eef2e9/);
});

test('Forest Observatory includes observed partial counts without connecting gaps and fits whole feed rows',()=>{
 const {minimalActivityPaths,forestFeedLimit}=require('../web/situationroom.js');
 const bucket=(count,seconds)=>({matched:count,blocklists:count,ips:count,dns:count,observed_seconds:seconds,protection_observed_seconds:seconds,dns_observed_seconds:seconds});
 const report={requested_seconds:900,buckets:[bucket(0,300),bucket(32,60),bucket(0,0)]};
 const forest=minimalActivityPaths(report,true),nexus=minimalActivityPaths(report);
 assert.ok(forest.every(x=>x.peak===32&&x.runs.length===1&&x.partial.length===1&&x.partial[0].count===32&&x.partial[0].observed===60));
 assert.ok(nexus.every(x=>x.peak===1&&x.partial.length===0));
 const minute=minimalActivityPaths({requested_seconds:180,buckets:[bucket(0,60),bucket(0,0),bucket(7,60)]},true);
 assert.ok(minute.every(x=>x.peak===7&&x.runs.length===2&&!x.partial.length));
 assert.equal(forestFeedLimit(260,40),6);
 assert.equal(forestFeedLimit(800,40),12);
 assert.equal(forestFeedLimit(35,40),1);
});


test('Tactical heading and compact wide-screen layout keep normal scroll as fallback',()=>{
 const fs=require('node:fs'),path=require('node:path');
 const read=name=>fs.readFileSync(path.join(__dirname,'../web',name),'utf8');
 const js=read('situationroom.js'),css=read('situationroom.css');
 const tactical=js.slice(js.indexOf("  if(tactical){\n    write('feel-title'"),js.indexOf('  if(minimal||nexus){'));
 assert.match(tactical,/write\('feel-title','THREAT OPERATIONS'\)/);
 assert.match(tactical,/document\.querySelector\('\.ops-product'\)\.hidden=true/);
 assert.match(tactical,/tacticalTitle\.textContent='TACTICAL'/);
 assert.match(tactical,/el\('feel-title'\)\.append\(' ',tacticalTitle\)/);
 assert.match(css,/\[data-feel=tactical\] \.tactical-title\{display:block;color:var\(--accent\)/);
 const start=css.indexOf('@media(min-width:1251px) and (min-height:720px) and (min-aspect-ratio:4/3){');
 assert.ok(start>=0);
 const block=css.slice(start,css.indexOf('\n@media',start+1));
 assert.match(block,/font-size:clamp\(13px,min\(\.86vw,1\.42vh\),28px\)/);
 assert.match(block,/\[data-feel=tactical\] body\{[^}]*grid-template-rows:auto minmax\(min-content,1fr\) auto/);
 assert.match(block,/#watch-ring-svg\{width:min\(100%,31vh\)/);
 assert.match(block,/\.map-panel:not\(:fullscreen\) \.map-stage\{container-type:size/);
 assert.doesNotMatch(block,/overflow(?:-y)?:\s*(?:hidden|clip)/);
 assert.match(css,/\[data-feel=tactical\] body\{height:auto;min-height:100vh/);
 assert.match(css,/@media\(max-width:1250px\),\(max-aspect-ratio:4\/3\)\{[\s\S]*?\[data-feel=tactical\] \.wall-main\{grid-template-columns:minmax\(0,1fr\)/);
});

test('Tactical taller wide displays enlarge the ring and event feed without clipping',()=>{
 const css=require('node:fs').readFileSync(require('node:path').join(__dirname,'../web/situationroom.css'),'utf8');
 const compact=css.indexOf('@media(min-width:1251px) and (min-height:720px) and (min-aspect-ratio:4/3){');
 const tall=css.indexOf('@media(min-width:1501px) and (min-height:900px) and (min-aspect-ratio:4/3){');
 const narrow=css.indexOf('@media(max-width:1250px),(max-aspect-ratio:4/3){',tall);
 assert.ok(compact>=0&&tall>compact&&narrow>tall);
 const block=css.slice(tall,narrow);
 assert.ok(block.includes('grid-template-columns:minmax(0,13fr) minmax(0,61fr) minmax(0,26fr)'));
 assert.ok(block.includes('#watch-ring-svg{width:min(100%,36vh)}'));
 assert.ok(block.includes('.ops-feed table{font-size:.84rem}'));
 assert.ok(block.includes('.ops-feed :is(td,th){padding:.25rem .15rem;line-height:1.3}'));
 assert.ok(block.includes('.ops-feed th:nth-child(4){width:43%}'));
 assert.doesNotMatch(block,/overflow(?:-y)?:\s*(?:hidden|clip)/);
});
