// SPDX-FileCopyrightText: 2026 raffe1234
// SPDX-License-Identifier: AGPL-3.0-or-later
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const {preferences,profileStorage}=require('../web/preferences.js');
const {validID,displayLink,init}=require('../web/display-profiles.js');
const countries=new Set(['SE','FI','ES']);

test('snapshot captures complete settings in all five scopes, excluding source and server controls',()=>{
  const storage=profileStorage({}),prefs=preferences(storage,countries);
  prefs.write('general','dimmingStrength','100');
  prefs.write('room-demo','feel','sentinel');prefs.write('room-demo','skin','christmas');
  prefs.write('room-demo','skinStyle','medium');prefs.write('room-demo','destination','FI');
  prefs.write('room-demo','thermalDuration','900');prefs.write('live','period','7d');
  const snapshot=prefs.snapshot(true);
  assert.deepEqual(Object.keys(snapshot),['general','live','demo','room-live','room-demo']);
  assert.deepEqual(Object.values(snapshot).map(v=>Object.keys(v).length),[5,8,8,14,14]);
  assert.equal(snapshot.general.dimmingStrength,'100');
  assert.equal(snapshot['room-demo'].feel,'sentinel');
  assert.equal(snapshot['room-demo'].destination,'FI');
  assert.equal(snapshot['room-demo'].animate,'false');
  assert.equal(snapshot['room-demo'].skinStyle,'medium');
  assert.equal(snapshot['room-demo'].thermalDuration,'900');
  assert.equal(snapshot['room-live'].skin,'none');
  assert.equal(snapshot.live.period,'7d');
  assert.equal(snapshot.demo.period,'24h');
  assert.equal(snapshot.demo.overviewExpanded,'0');
});
test('profile page uses a single disposable store and never accesses localStorage',()=>{
  const dataset={displayProfile:'christmas-tv',displayPreferences:JSON.stringify({'general':{theme:'light'},'room-demo':{feel:'sentinel',destination:'FI'}})};
  const document={documentElement:{dataset}},window={};
  const forbidden=()=>{throw Error('localStorage accessed');};
  vm.runInNewContext(fs.readFileSync('web/preferences.js','utf8'),{window,document,localStorage:{getItem:forbidden,setItem:forbidden,removeItem:forbidden},threatMapWorld:[['FI','Finland']]});
  assert.equal(dataset.theme,'light');
  const p=window.threatMapPreferences();
  assert.equal(p.read('room-demo','feel','command-center'),'sentinel');
  assert.equal(p.read('room-demo','destination',''),'FI');
  assert.equal(p.read('room-live','skin','none'),'none');
  assert.equal(p.write('demo','period','7d'),true);
  assert.equal(window.threatMapPreferences().read('demo','period','24h'),'7d');
  assert.equal(JSON.parse(dataset.displayPreferences).demo,undefined);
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
  const items=new Map(),commands=[],win={location:{origin:'http://lan:8098'},navigator:{},confirm:()=>true,matchMedia:()=>({matches:false})};
  const doc={getElementById:el,createElement:()=>element(),execCommand:()=>true};
  const prefs=preferences(profileStorage({}),countries);
  const api=async(url,options)=>{
    assert.equal(url,'/api/display-profiles');assert.equal(options.credentials,'same-origin');
    if(options.method==='POST'){
      assert.equal(options.headers['X-ThreatMap-Profiles'],'1');
      const command=JSON.parse(options.body);commands.push(command);
      if(command.action==='delete')items.delete(command.id);else items.set(command.id,command.settings);
      return {ok:true,status:204};
    }
    return {ok:true,status:200,json:async()=>Array.from(items,([id,settings])=>({id,settings}))};
  };
  const controller=init({doc,win,fetchProfiles:api,prefs});
  await controller.load();
  assert.equal(el('profile-create').disabled,false);
  await el('profile-create').handlers.click();
  assert.equal(commands[0].action,'create');
  assert.equal(el('profile-link').value,'http://lan:8098/?view=situationroom&source=2&settings=saved');
  el('profile-source').value='demo';el('profile-source').handlers.change();
  assert.match(el('profile-link').value,/source=demo/);
  prefs.write('room-demo','feel','sentinel');
  await el('profile-replace').handlers.click();
  assert.equal(commands[1].settings['room-demo'].feel,'sentinel');
  await el('profile-delete').handlers.click();
  assert.equal(commands[2].action,'delete');assert.equal(el('profile-link').value,'');
  assert.equal(el('profile-copy').disabled,true);
});
