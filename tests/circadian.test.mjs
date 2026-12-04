import test from 'node:test';
import assert from 'node:assert/strict';
import {hourlyDistribution} from '../src/stats.js';
const at=(h,m)=>new Date(2026,3,15,h,m).getTime();
test('Mesma hora e sessão definida pela conclusão',()=>{
 const d=hourlyDistribution([{completed_at:at(9,50),duration:20*60000}]);
 assert.equal(d.minutes[9],20);assert.equal(d.peak,9);
});
test('Cruza meia-noite, desconta pausa e recorta período',()=>{
 const session={start:at(23,30),end:at(25,10),pauses:[{start:at(24,10),end:at(24,20)}]};
 const d=hourlyDistribution([session]);assert.deepEqual([d.minutes[23],d.minutes[0],d.minutes[1]],[30,50,10]);assert.equal(d.peak,0);
 assert.equal(hourlyDistribution([session],at(24,0)).minutes[23],0);
});
test('90 minutos desde 14h30 e período vazio',()=>{
 const d=hourlyDistribution([{started_at:at(14,30),duration:5400000}]);assert.equal(d.minutes[14],30);assert.equal(d.minutes[15],60);assert.equal(d.peak,15);
 assert.deepEqual(hourlyDistribution([]),{minutes:Array(24).fill(0),peak:null});
});
