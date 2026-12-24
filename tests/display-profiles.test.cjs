// SPDX-FileCopyrightText: 2026 raffe1234
// SPDX-License-Identifier: AGPL-3.0-or-later
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const {preferences,profileStorage}=require('../web/preferences.js');
const {validID,displayLink,init}=require('../web/display-profiles.js');
const countries=new Set(['SE','FI','ES']);

test('snapshot captures selected source settings in three source-independent scopes',()=>{
  const storage=profileStorage({}),prefs=preferences(storage,countries);
  prefs.write('general','dimmingStrength','100');
  prefs.write('room-demo','feel','sentinel');prefs.write('room-demo','skin','christmas');
  prefs.write('room-demo','skinStyle','medium');prefs.write('room-demo','destination','FI');
  prefs.write('room-demo','thermalDuration','900');prefs.write('live','period','7d');
  prefs.write('room-live','feel','security-operations');
  const snapshot=prefs.snapshot('demo',true);
  assert.deepEqual(Object.keys(snapshot),['general','dashboard','situationroom']);
  assert.deepEqual(Object.values(snapshot).map(v=>Object.keys(v).length),[5,8,14]);
  assert.equal(snapshot.general.dimmingStrength,'100');
  assert.equal(snapshot.situationroom.feel,'sentinel');
  assert.equal(snapshot.situationroom.destination,'FI');
  assert.equal(snapshot.situationroom.animate,'false');
  assert.equal(snapshot.situationroom.skinMotion,'still');
  assert.equal(snapshot.situationroom.skinStyle,'medium');
  assert.equal(snapshot.situationroom.thermalDuration,'900');
  assert.equal(snapshot.dashboard.period,'24h');
  assert.equal(snapshot.dashboard.overviewExpanded,'0');
  const live=prefs.snapshot('live');
  assert.equal(live.situationroom.feel,'security-operations');
  assert.equal(live.situationroom.skin,'none');
  assert.equal(live.dashboard.period,'7d');
  for(const saved of [live,snapshot]){
    const p=preferences(profileStorage(saved),countries);
    assert.deepEqual(p.snapshot('live'),saved);
    assert.deepEqual(p.snapshot('demo'),saved);
  }
  assert.throws(()=>prefs.snapshot('2'));
});
test('profile snapshots preserve explicit animation preferences on devices with the opposite reduced-motion default',()=>{
 const prefs=preferences(profileStorage({}),countries);
 for(const source of ['live','demo']){
  prefs.write(source,'animate','false');
  prefs.write('room-'+source,'animate','true');
  prefs.write('room-'+source,'skinMotion','slow');prefs.write('room-'+source,'skinStyle','extreme');prefs.write('room-'+source,'skinSnow','true');prefs.write('general','pixelShift','5');
  const snapshot=prefs.snapshot(source,true);
  assert.equal(snapshot.dashboard.animate,'false');
  assert.equal(snapshot.situationroom.animate,'true');
  assert.equal(snapshot.situationroom.skinMotion,'slow');assert.equal(snapshot.situationroom.skinStyle,'extreme');assert.equal(snapshot.situationroom.skinSnow,'true');assert.equal(snapshot.general.pixelShift,'5');
  for(const viewSource of ['live','demo']){
   const p=preferences(profileStorage(snapshot),countries);
   assert.equal(p.snapshot(viewSource,false).dashboard.animate,'false');
   assert.equal(p.snapshot(viewSource,true).situationroom.animate,'true');
   assert.equal(p.snapshot(viewSource,true).situationroom.skinMotion,'slow');assert.equal(p.snapshot(viewSource,true).situationroom.skinStyle,'extreme');assert.equal(p.snapshot(viewSource,true).general.pixelShift,'5');
  }
 }
});
test('profile page uses a single disposable store and never accesses localStorage',()=>{
  const dataset={displayProfile:'christmas-tv',displayPreferences:JSON.stringify({'general':{theme:'light'},'situationroom':{feel:'sentinel',destination:'FI'}})};
  const document={documentElement:{dataset}},window={};
  const forbidden=()=>{throw Error('localStorage accessed');};
  vm.runInNewContext(fs.readFileSync('web/preferences.js','utf8'),{window,document,localStorage:{getItem:forbidden,setItem:forbidden,removeItem:forbidden},threatMapWorld:[['FI','Finland']]});
  assert.equal(dataset.theme,'light');
  const p=window.threatMapPreferences();
  assert.equal(p.read('room-demo','feel','command-center'),'sentinel');
  assert.equal(p.read('room-demo','destination',''),'FI');
  assert.equal(p.read('room-live','feel','command-center'),'sentinel');
  assert.equal(p.read('room-live','destination',''),'FI');
  assert.equal(p.read('room-live','skin','none'),'none');
  assert.equal(p.write('demo','period','7d'),true);
  assert.equal(window.threatMapPreferences().read('demo','period','24h'),'7d');
  assert.equal(JSON.parse(dataset.displayPreferences).demo,undefined);
});
test('old saved profiles keep distinct destinations on actual Dashboard and Situation Room pages',()=>{
 const snapshot=JSON.stringify({dashboard:{destination:'DE'},situationroom:{destination:'FI'}});
 for(const [view,expected] of [[undefined,'DE'],['situationroom','FI']]){
   const dataset={view,source:'live',displayProfile:'legacy',displayPreferences:snapshot};
   const document={documentElement:{dataset}},window={matchMedia:()=>({matches:false})};
   const forbidden=()=>{throw Error('localStorage accessed');};
   vm.runInNewContext(fs.readFileSync('web/preferences.js','utf8'),{window,document,location:{search:''},URLSearchParams,localStorage:{getItem:forbidden,setItem:forbidden,removeItem:forbidden},threatMapWorld:[['DE','Germany'],['FI','Finland'],['LU','Luxembourg']]});
   assert.equal(window.threatMapPreferences().read('general','destination','LU'),expected);
 }
});
test('link uses explicit scope and validated name',()=>{
  assert.equal(displayLink('http://lan:8098','saved','dashboard','0'),'http://lan:8098/?view=dashboard&source=0&settings=saved');
  assert.equal(displayLink('http://lan:8098','christmas-tv','situationroom','demo'),'http://lan:8098/?view=situationroom&source=demo&settings=christmas-tv');
  for(const id of ['','../x','x&foo','a--b','A','a'.repeat(41)])assert.equal(validID(id),false);
  assert.equal(displayLink('http://lan','saved','settings','1'),'');
  assert.equal(displayLink('http://lan','saved','dashboard','11'),'');
});
test('Settings creates, replaces, links and deletes a profile with explicit Admin requests',async()=>{
  function element(value=''){
    return {value,options:[],handlers:{},append(o){this.options.push(o);},replaceChildren(){this.options=[];},addEventListener(k,fn){this.handlers[k]=fn;},removeAttribute(k){delete this[k];},focus(){},select(){}};
  }
  const elements=new Map(),el=id=>{if(!elements.has(id))elements.set(id,element());return elements.get(id);};
  el('profile-name').value='saved';el('profile-view').value='situationroom';
  el('display-source').value='2';el('display-source').options=[{value:'0',textContent:'All'},{value:'2',textContent:'#2 Backup'},{value:'demo',textContent:'Demo'}];
  let confirmUpdate=true,failPost=false,failList=false;
  const items=new Map(),commands=[],confirmations=[],win={location:{origin:'http://lan:8098'},navigator:{},confirm:message=>{confirmations.push(message);return confirmUpdate;},matchMedia:()=>({matches:false})};
  const doc={getElementById:el,createElement:()=>element(),execCommand:()=>true};
  const prefs=preferences(profileStorage({}),countries);
  const api=async(url,options)=>{
    assert.equal(url,'/api/display-profiles');assert.equal(options.credentials,'same-origin');
    if(options.method==='POST'){
      assert.equal(options.headers['X-ThreatMap-Profiles'],'1');
      const command=JSON.parse(options.body);commands.push(command);
      if(failPost)return {ok:false,status:409,text:async()=>'Name already exists.'};
      if(command.action==='delete')items.delete(command.id);else items.set(command.id,command.settings);
      return {ok:true,status:204};
    }
    if(failList)return {ok:false,status:503,text:async()=>'Storage unavailable.'};
    return {ok:true,status:200,json:async()=>Array.from(items,([id,settings])=>({id,settings}))};
  };
  const controller=init({doc,win,fetchProfiles:api,prefs});
  await controller.load();
  assert.equal(el('profile-create').disabled,false);
  assert.equal(el('profile-create').textContent,'Save current settings');
  await el('profile-create').handlers.click();
  assert.equal(commands[0].action,'create');
  assert.match(el('profile-save-source').textContent,/Using Live settings/);
  assert.match(el('profile-save-status').textContent,/Saved "saved"/);
  assert.equal(el('profile-create').textContent,'Update profile');
  assert.match(el('profile-name-state').textContent,/already exists/);
  assert.equal(el('profile-link').value,'http://lan:8098/?view=situationroom&source=2&settings=saved');
  el('profile-source').value='demo';el('profile-source').handlers.change();
  assert.match(el('profile-link').value,/source=demo/);
  prefs.write('room-demo','feel','sentinel');
  // Link source is independent of the source used for saving.
  assert.equal(commands[0].settings.situationroom.feel,'command-center');
  el('display-source').value='demo';
  el('profile-source').value='0';el('profile-source').handlers.change();
  // The actual reported workflow: edit settings and return without editing the name.
  await controller.load();
  assert.equal(el('profile-create').textContent,'Update profile');
  assert.match(el('profile-save-source').textContent,/Using Demo settings/);
  confirmUpdate=false;
  await el('profile-create').handlers.click();
  assert.equal(commands.length,1);
  assert.match(el('profile-save-status').textContent,/Cancelled.*unchanged/);
  assert.match(confirmations.at(-1),/Update "saved"/);
  assert.notEqual(items.get('saved').situationroom.feel,'sentinel');
  confirmUpdate=true;
  await el('profile-create').handlers.click();
  assert.equal(commands[1].action,'replace');
  assert.equal(commands[1].settings.situationroom.feel,'sentinel');
  assert.match(el('profile-save-status').textContent,/Updated "saved".*Reload/);
  assert.match(el('profile-link').value,/settings=saved$/);
  // Preserve the alternative explicit management action and local feedback.
  prefs.write('room-demo','skin','aurora');
  await el('profile-replace').handlers.click();
  assert.equal(commands[2].settings.situationroom.skin,'aurora');
  assert.match(el('profile-management-status').textContent,/Updated "saved"/);
  assert.equal(el('profile-save-status').textContent,'');
  el('profile-name').value='another';el('profile-name').handlers.input();
  assert.equal(el('profile-create').textContent,'Save current settings');
  failPost=true;
  await el('profile-create').handlers.click();
  assert.equal(commands[3].action,'create');
  assert.match(el('profile-save-status').textContent,/Could not save "another": Name already exists/);
  assert.equal(items.has('another'),false);
  failPost=false;
  // A successful POST followed by a failed list request is not a failed save.
  failList=true;
  await el('profile-create').handlers.click();
  assert.equal(items.has('another'),true);
  assert.match(el('profile-save-status').textContent,/Saved "another".*Could not reload/);
  assert.equal(el('profile-create').disabled,true);
  failList=false;
  await controller.load();
  assert.equal(el('profile-create').textContent,'Update profile');
  el('profile-picker').value='another';el('profile-picker').handlers.change();
  await el('profile-delete').handlers.click();
  assert.equal(commands[5].action,'delete');
  assert.match(el('profile-management-status').textContent,/Deleted "another"/);
  assert.equal(el('profile-create').textContent,'Save current settings');
  await el('profile-delete').handlers.click();
  assert.equal(commands[6].action,'delete');
  assert.equal(el('profile-link').value,'');
  assert.equal(el('profile-copy').disabled,true);
});

test('profile status regions follow the relevant controls in Settings',()=>{
  const html=fs.readFileSync('web/settings.html','utf8');
  assert.match(html,/id="profile-create"[^>]*>[^<]+<\/button>\s*<p id="profile-save-status" role="status">/);
  assert.match(html,/id="profile-refresh"[^>]*>[^<]+<\/button><\/div>\s*<p id="profile-management-status" role="status">/);
  assert.match(html,/id="profile-open"[^>]*>[^<]+<\/a><\/div>\s*<p id="profile-message" role="status">/);
});

test('saved rotation manager captures only the active configuration and creates an independent link',async()=>{
  function element(value=''){
    return {value,options:[],handlers:{},append(o){this.options.push(o);},replaceChildren(){this.options=[];},addEventListener(k,fn){this.handlers[k]=fn;},removeAttribute(k){delete this[k];},focus(){},select(){}};
  }
  const elements=new Map(),el=id=>{if(!elements.has(id))elements.set(id,element());return elements.get(id);};
  el('rotation-name').value='tv';el('rotation-view').value='situationroom';
  el('display-source').value='demo';el('display-source').options=[{value:'0',textContent:'All'},{value:'demo',textContent:'Demo'}];
  const saved=new Map(),commands=[];
  const doc={getElementById:el,createElement:()=>element()};
  const win={location:{origin:'http://lan:8098'},navigator:{},confirm:()=>true,matchMedia:()=>({matches:false})};
  const prefs=preferences(profileStorage({}),countries);
  const api=async(url,options)=>{
    assert.equal(url,'/api/display-rotations');
    if(options.method==='POST'){
      assert.equal(options.headers['X-ThreatMap-Profiles'],'1');
      const command=JSON.parse(options.body);commands.push(command);
      if(command.action==='delete')saved.delete(command.id);else saved.set(command.id,command.rotation);
      return {ok:true,status:204};
    }
    return {ok:true,json:async()=>Array.from(saved.keys(),id=>({id}))};
  };
  const controller=init({doc,win,prefs,fetchProfiles:api,kind:'rotation'});
  await controller.load();
  assert.equal(el('rotation-create').disabled,true);
  const feel=[{id:'tactical',minutes:1},{id:'sentinel',minutes:5}],profiles=[{id:'day',minutes:2},{id:'night',minutes:15}];
  prefs.writeRotation('room-demo',{mode:'feel',feel,profiles,feelOptions:{shuffle:false,transition:'fade'}});
  prefs.write('room-demo','skin','winter');
  await controller.load();
  await el('rotation-create').handlers.click();
  assert.deepEqual(commands[0].rotation.config,{mode:'feel',feel,feelOptions:{shuffle:false,transition:'fade'}});
  assert.equal(commands[0].rotation.settings.situationroom.skin,'winter');
  assert.equal(el('rotation-link').value,'http://lan:8098/?view=situationroom&source=demo&rotation=tv');
  el('rotation-source').value='0';el('rotation-source').handlers.change();
  assert.equal(el('rotation-link').value,'http://lan:8098/?view=situationroom&source=0&rotation=tv');
  prefs.writeRotation('room-demo',{mode:'profiles',feel,profiles,profilesOptions:{shuffle:true,transition:'dramatic'}});
  await controller.load();
  await el('rotation-replace').handlers.click();
  assert.deepEqual(commands[1].rotation.config,{mode:'profiles',profiles,profilesOptions:{shuffle:true,transition:'dramatic'}});
  await el('rotation-delete').handlers.click();
  assert.equal(commands[2].action,'delete');assert.equal(el('rotation-link').value,'');
  assert.equal(displayLink('http://lan','tv','dashboard','0','rotation'),'');
});
