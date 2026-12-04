import test from 'node:test';
import assert from 'node:assert/strict';
import {statistics,evolution,distribution,variation,cumulative,HOUR} from '../src/stats.js';
const at=(day,h=0,m=0)=>new Date(2025,0,day,h,m).getTime();
function session(start,end,pauses=[],subjectId='A'){
  return {start,end,pauses,subjectId,duration:end-start-pauses.reduce((s,p)=>s+p.end-p.start,0)};
}
test('Dias vazios mantêm zeros e não entram na média por dia estudado',()=>{
  const data=statistics([],{now:at(3,12),period:'7'});
  assert.deepEqual(data.series.map(r=>r.total),Array(7).fill(0));
  for(const key of ['total','count','dailyAverage','average','streak','record','forecast'])assert.equal(data[key],0);
  assert.equal(data.best,null);
});
test('Pausa atravessa a meia-noite; filtrar hoje recorta a sessão',()=>{
  const s=session(at(1,23,30),at(2,1),[{start:at(1,23,50),end:at(2,0,10)}]);
  const all=statistics([s],{now:at(2,12),period:'all'});
  assert.deepEqual(all.series.map(r=>r.total/60000),[20,50]);
  assert.equal(all.hourly[23]/60000,20);assert.equal(all.hourly[0]/60000,50);
  assert.equal(all.streak,2); assert.equal(all.series.at(-1).rolling,70*60000/7);
  const today=statistics([s],{now:at(2,12),period:'1'});
  assert.equal(today.count,1);assert.equal(today.longest,50*60000);
  assert.equal(today.best.day,at(2));
});
test('Virada de ano e início da semana configurável',()=>{
  const records=[session(at(-2,9),at(-2,10)),session(at(0,9),at(0,11)),session(at(1,10),at(1,11))];
  const data=statistics(records,{now:at(2,12),period:'all',firstDay:1});
  assert.equal(data.weekly.current,3*HOUR);
  const sunday=statistics(records,{now:at(2,12),period:'all',firstDay:0});
  assert.equal(sunday.weekly.current,4*HOUR);
  assert.equal(evolution(data.series,'week',1,120).at(-1).day,at(-1));
  assert.equal(evolution(data.series,'week',0,120).at(-1).day,at(-2));
});
test('Comparativo com base zero, filtro por matéria e previsão',()=>{
  assert.equal(variation(1,0),null);assert.equal(variation(0,0),0);assert.equal(variation(1,2),-50);
  const data=statistics([session(at(1,8),at(1,9)),session(at(2,8),at(2,10),[],'B')],{now:at(2,12),subjectId:'A'});
  assert.equal(data.total,HOUR);assert.equal(data.forecast,15.5*HOUR);
  assert.equal(data.dailyAverage,HOUR);assert.equal(data.streak,1);
});
test('Agrupamento em Outras e evolução acumulada conservam o total',()=>{
  assert.deepEqual(distribution(new Map([['a',90],['b',9],['c',1]]),10),[{id:'a',value:90},{id:null,value:10}]);
  const data=statistics([session(at(1,8),at(1,9)),session(at(2,8),at(2,10))],{now:at(2,12),period:'all'});
  const rows=cumulative(evolution(data.series,'day',1,120));assert.equal(rows.at(-1).subjects.get('A'),3*HOUR);
  assert.equal(rows.at(-1).goal,4*HOUR);
});
