// SPDX-FileCopyrightText: 2026 raffe1234
// SPDX-License-Identifier: AGPL-3.0-or-later

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const {freshEvents,curve,project,validLocation,startArcMotion} = require('../web/map.js');
const event = n => ({time:String(n),source:'192.0.2.1',rule:'DROP_INPUT',protocol:'TCP',port:'443'});
test('new events only, oldest first; unchanged snapshot does not replay',()=>{
  assert.deepEqual(freshEvents([event(2),event(1)],[event(4),event(3),event(2)]),[event(3),event(4)]);
  assert.deepEqual(freshEvents([event(2)],[event(2)]),[]);
});
test('identical events counted independently',()=>assert.deepEqual(freshEvents([event(1)],[event(1),event(1)]),[event(1)]));
test('normal and same-country arcs are finite',()=>{
  assert.match(curve([10,20],[30,40]),/^M10,20Q/);
  assert.match(curve([10,20],[10,20]),/^M10,20c/);
  assert.deepEqual(project(0,0),[500,250]);
});
test('country code checks',()=>{assert.equal(validLocation('SE'),true);assert.equal(validLocation(''),false);assert.equal(validLocation(null),false);});
test('bundled world data has unique usable codes and finite points',()=>{
  const data=vm.runInNewContext(fs.readFileSync('web/world-data.js','utf8')+'\nthreatMapWorld');
  const codes=data.filter(x=>x[0]).map(x=>x[0]);
  assert.equal(new Set(codes).size,codes.length);
  for(const c of ['SE','PL','FR','GB','US','HK','SG'])assert.ok(codes.includes(c));
  for(const [,name,x,y,path] of data){assert.ok(name && Number.isFinite(x) && Number.isFinite(y));assert.ok(x>=0&&x<=1000&&y>=0&&y<=500);assert.ok(path===''||path.startsWith('M'));}
});
test('row options default to ten, support compact view',()=>{
  const html=fs.readFileSync('web/index.html','utf8');
  assert.match(html,/const rowOptions=\[1,3,5,10,25,50,100\]/);
  assert.match(html,/<option value="10" selected>/);
});

test('arc starts at source even late in document life and travels to destination',()=>{
  const element=()=>({attrs:{},setAttribute(k,v){this.attrs[k]=v;}});
  const path=Object.assign(element(),{getTotalLength:()=>100,getPointAtLength:d=>({x:10+d,y:20})});
  const glow=element(),dot=element();let pending,id=0;
  const stop=startArcMotion(path,glow,dot,fn=>{pending=fn;return ++id;},()=>{pending=null;});
  assert.equal(dot.attrs.cx,'10');assert.equal(path.attrs['stroke-dashoffset'],'100');
  pending(60000); // An event arriving long after page load still starts at source.
  assert.equal(dot.attrs.cx,'10');
  pending(60900);assert.equal(dot.attrs.cx,'60');assert.equal(glow.attrs['stroke-dashoffset'],'50');
  pending(61800);assert.equal(dot.attrs.cx,'110');assert.equal(path.attrs['stroke-dashoffset'],'0');
  stop();
});
test('removing an arc cancels its pending animation frame',()=>{
  const element={setAttribute(){}};let cancelled;
  const path={...element,getTotalLength:()=>5,getPointAtLength:()=>({x:0,y:0})};
  const stop=startArcMotion(path,element,element,()=>42,id=>{cancelled=id;});
  stop();assert.equal(cancelled,42);
});
