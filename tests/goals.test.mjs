import test from 'node:test';
import assert from 'node:assert/strict';
import {globalGoals} from '../src/goals.js';
const day=n=>+new Date(2026,0,n),h=3600000;
test('Metas diárias e semanais seguem o dia local e o começo da semana',()=>{
 const values=new Map([[day(3),h],[day(4),2*h],[day(5),h]]);
 const sunday=globalGoals(values,day(4),0,120,840);
 assert.equal(sunday.daily.fraction,1);assert.equal(sunday.weekly.actual,2*h);
 const monday=globalGoals(values,day(5),1,120,840);
 assert.equal(monday.daily.fraction,.5);assert.equal(monday.weekly.actual,h);
 assert.equal(globalGoals(values,day(5),0,120,840).weekly.actual,3*h);
 assert.equal(globalGoals(values,day(6),0,120,840).daily.actual,0);
});
test('Barra cheia mantém o percentual realizado acima de 100%',()=>{
 const p=globalGoals(new Map([[day(5),2*h]]),day(5),1,60,420).daily;
 assert.equal(p.fraction,1);assert.equal(p.percent,200);
});