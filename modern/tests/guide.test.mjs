import test from 'node:test';import assert from 'node:assert/strict';import { build } from 'esbuild';
const bundle=await build({entryPoints:['src/guide-model.ts'],bundle:true,write:false,format:'esm'});
const {guideCells,readGuideFilters,writeGuideFilters}=await import('data:text/javascript;base64,'+Buffer.from(bundle.outputFiles[0].text).toString('base64'));
test('guide clips programme blocks to the same time axis, preserves gaps and ignores invalid/outside schedules',()=>{
 const cells=guideCells([{s:-20,e:20,t:'left'},{s:40,e:60,t:'middle'},{s:80,e:130,t:'right'},{s:-10,e:0},{s:100,e:120},{s:20,e:10},{s:NaN,e:30}],0,100);
 assert.deepEqual(cells.map(({left,width})=>[left,width]),[[0,20],[40,20],[80,20]]);
 assert.equal(cells[2].programme.e,130,'details keep the actual end time');
});
test('guide applies channel time shifts before filtering the visible window',()=>{
 const cells=guideCells([{s:0,e:60,t:'shifted'}],60,120,60);assert.equal(cells.length,1);assert.equal(cells[0].left,0);assert.equal(cells[0].width,100);assert.equal(cells[0].programme.s,60);
});
test('guide category, favourite-only and search preferences are isolated per profile',()=>{
 const storage=new Map();globalThis.localStorage={getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v)};
 writeGuideFilters('a',{group:'France HD',favourites:true,search:'News'});assert.deepEqual(readGuideFilters('a'),{group:'France HD',favourites:true,search:'News'});assert.deepEqual(readGuideFilters('b'),{group:'',favourites:false,search:''});
 storage.set('superstation.modern.guide.a','broken');assert.deepEqual(readGuideFilters('a'),{group:'',favourites:false,search:''});delete globalThis.localStorage;
});
