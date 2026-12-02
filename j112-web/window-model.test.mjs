import test from 'node:test';
import assert from 'node:assert/strict';
import { sheetTarget, createSheetRegistry, sheetMenu, legacyVersionCaption } from './window-model.mjs';
const access={origin:'http://127.0.0.1:44196',allowedPages:['/lab','/lab/home','/lab/login','/lab/j110','/lab/commdept']};
test('sheet targets require same origin, an authenticated allowed page, and no nested shell/login',()=>{
  assert.deepEqual(sheetTarget('/lab/j110?document=JAN123&_kdtSheet=1',access),{key:'/lab/j110',path:'/lab/j110?document=JAN123'});
  for(const value of ['https://example.com/lab','http://localhost:44196/lab','javascript:alert(1)','/api/lab/session','/lab/home','/lab/login','/lab/i020'])assert.equal(sheetTarget(value,access),null,value);
});
test('native same program activation does not create or reload another instance',()=>{
  const model=createSheetRegistry(),first=model.open({key:'/lab/j110',path:'/lab/j110?document=FIRST'},'잔업신청');
  assert.equal(first.created,true);const again=model.open({key:'/lab/j110',path:'/lab/j110?document=OTHER'},'다른 이름');
  assert.equal(again.created,false);assert.equal(model.size,1);assert.equal(again.sheet,first.sheet);assert.equal(again.sheet.path,'/lab/j110?document=FIRST');
});
test('creation order and active sheet order are independent; closing returns to last active',()=>{
  const model=createSheetRegistry();for(const key of ['A','B','C'])model.open({key,path:key},key);
  model.activate('A');assert.deepEqual(model.list().map(row=>row.key),['A','B','C']);model.remove('A');assert.equal(model.active,'C');
  model.remove('C');assert.equal(model.active,'B');model.remove('B');assert.equal(model.active,undefined);assert.equal(model.size,0);
});
test('only first nine sheets are inline and More Windows appears beyond nine',()=>{
  const rows=Array.from({length:10},(_,i)=>({key:String(i)}));assert.equal(sheetMenu(rows.slice(0,9)).more,false);
  assert.equal(sheetMenu(rows).more,true);assert.deepEqual(sheetMenu(rows).visible,rows.slice(0,9));
});
test('expired/logout state can clear all window references without persisting private form values',()=>{
  const model=createSheetRegistry();model.open({key:'A',path:'A'},'A');model.clear();assert.deepEqual(model.list(),[]);assert.equal(model.active,undefined);assert.equal(model.activate('A'),false);
});
test('About uses only the measured native INI timestamp and original display mask',()=>{
  assert.equal(legacyVersionCaption(),'Ver.2023/06/16 11:45:13');assert.equal(legacyVersionCaption('web-2026'),'');
});
