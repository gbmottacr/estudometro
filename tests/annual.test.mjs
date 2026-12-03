import test from 'node:test';
import assert from 'node:assert/strict';
import {annualHeatmap} from '../src/stats.js';
test('Calendário anual reparte pausas na virada do ano, filtra matéria e inclui dias vazios',()=>{
  const d=(n,h=0)=>+new Date(2026,0,n,h), m=60000;
  const s={subjectId:'a',start:d(1)-30*m,end:d(1)+40*m,pauses:[{start:d(1)-5*m,end:d(1)+5*m}]};
  const cells=annualHeatmap([s,{...s,subjectId:'b'}],d(2,12),'a',0);
  assert.equal(new Date(cells[0].day).getDay(),0);
  assert.deepEqual(cells.slice(-3).map(v=>v.value/m),[25,35,0]);
  assert.equal(cells.at(-2).level,4);
});