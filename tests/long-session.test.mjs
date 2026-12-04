import test from 'node:test';
import assert from 'node:assert/strict';
import {longSessionDue,trimActive,elapsedActive} from '../src/long-session.js';
test('Aviso usa tempo ativo e respeita a confirmação',()=>{
 const h=3600000,s={id:'s',start:0,pauses:[{start:h,end:2*h}]};
 assert.equal(longSessionDue(s,4*h,3),false);
 assert.equal(longSessionDue(s,5*h,3),true);
 assert.equal(longSessionDue(s,5*h,3,{id:'s',elapsed:4*h}),false);
 const r=trimActive(s,5*h,2*h);
 assert.equal(r.end,3*h);assert.equal(elapsedActive(r.session,r.end),2*h);
 assert.deepEqual(trimActive(s,5*h,h).session.pauses,[]);
 assert.throws(()=>trimActive(s,5*h,6*h));
});