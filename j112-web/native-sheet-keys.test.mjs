import test from 'node:test';
import assert from 'node:assert/strict';
import { nativeSheetCommand, installNativeSheetKeys } from './native-sheet-keys.mjs';

test('original ancestor function keys use F6 for query and F12 for Confirm', () => {
  for (const [key, expected] of Object.entries({F2:'i',F3:'m',F4:'d',F6:'q',F9:'c',F12:'s'}))
    assert.equal(nativeSheetCommand({key}), expected);
  for (const key of ['F1','F5','F7','F8','F10','F11','Enter','Escape'])
    assert.equal(nativeSheetCommand({key}), null);
});

test('modified, consumed and composing keys cannot trigger a sheet command', () => {
  for (const flag of ['defaultPrevented','isComposing','altKey','ctrlKey','shiftKey','metaKey'])
    assert.equal(nativeSheetCommand({key:'F12',[flag]:true}), null);
  assert.equal(nativeSheetCommand({key:'F2',repeat:true}),'i');
});

test('toolbar permissions, hidden state and popup ownership gate keyboard dispatch', () => {
  let handler, calls=0, prevented=0, popup=false;
  const button={disabled:false,getAttribute:()=> 's',closest:()=>false,
    getClientRects:()=>[{}],click:()=>calls++};
  const doc={addEventListener:(_,fn)=>{assert.equal(handler,undefined);handler=fn;},
    querySelector:()=>popup,querySelectorAll:()=>[button]};
  installNativeSheetKeys(doc);installNativeSheetKeys(doc);
  const event=()=>({key:'F12',target:{closest:()=>false},preventDefault:()=>prevented++});
  handler(event());assert.equal(calls,1);assert.equal(prevented,1);
  button.disabled=true;handler(event());assert.equal(calls,1);button.disabled=false;
  popup=true;handler(event());assert.equal(calls,1);popup=false;
  button.closest=()=>true;handler(event());assert.equal(calls,1);button.closest=()=>false;
  button.getClientRects=()=>[];handler(event());assert.equal(calls,1);button.getClientRects=()=>[{}];
  handler({...event(),target:{closest:()=>true}});assert.equal(calls,1);
});
