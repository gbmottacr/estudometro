import test from 'node:test';
import assert from 'node:assert/strict';
import {calendarDays,examAgenda} from '../src/exams.js';
test('Contagem civil e passagem da meia-noite',()=>{
 const event={name:'Prova',date:'2026-01-01',time:'00:00'};
 assert.equal(calendarDays(event.date,+new Date(2025,11,31,23,59)),1);
 assert.equal(examAgenda([event],+new Date(2026,0,1)).upcoming[0].days,0);
 assert.equal(examAgenda([event],+new Date(2026,0,1,0,1)).past.length,1);
 assert.equal(examAgenda([{...event,time:''}],+new Date(2026,0,1,23,59)).upcoming.length,1);
 assert.equal(calendarDays(event.date,+new Date(2026,0,2)),-1);
});