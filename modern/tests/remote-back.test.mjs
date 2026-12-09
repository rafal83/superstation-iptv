import test from 'node:test';import assert from 'node:assert/strict';import { build } from 'esbuild';
const bundle=await build({entryPoints:['src/remote-back.ts'],bundle:true,write:false,format:'esm'});
const {isBackKey}=await import('data:text/javascript;base64,'+Buffer.from(bundle.outputFiles[0].text).toString('base64'));
test('all supported TV and desktop Back keys are recognized',()=>{for(const key of ['Escape','GoBack','BrowserBack','Back','Backspace'])assert.equal(isBackKey({key},null),true);for(const keyCode of [4,8,27,461,10009])assert.equal(isBackKey({key:'Unidentified',keyCode},null),true);assert.equal(isBackKey({key:'Enter'},null),false);});
test('Backspace edits text but exits from non-text controls',()=>{const text={matches:()=>true},range={matches:()=>false};assert.equal(isBackKey({key:'Backspace',keyCode:8},text),false);assert.equal(isBackKey({key:'Backspace',keyCode:8},range),true);assert.equal(isBackKey({key:'GoBack',keyCode:10009},text),true);});
