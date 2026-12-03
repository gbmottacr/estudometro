import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
const script=readFileSync(new URL('../src/theme.js',import.meta.url),'utf8');
test('Tema inicial, preferência válida e fallback também atualizam a cor do navegador',()=>{
  for(const [stored,name,color] of [
    [null,'default','#141514'],['default','default','#141514'],['purple-pink','purple-pink','#15101c'],['forest-dark','forest-dark','#151715'],
    ['paper-light','paper-light','#f6f5f0'],['midnight-oled','midnight-oled','#07080b'],
    ['constructor','default','#141514']
  ]){
    const root={dataset:{}},meta={};
    runInNewContext(script,{window:{addEventListener(){}},localStorage:{getItem:()=>stored},
      document:{documentElement:root,querySelector:()=>meta,querySelectorAll:()=>[]}});
    assert.equal(root.dataset.theme,name);assert.equal(meta.content,color);
  }
});
