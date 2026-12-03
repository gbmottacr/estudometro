import test from 'node:test';
import assert from 'node:assert/strict';
import {avatarProgress,validAvatarLimits} from '../src/stats.js';
import {elapsedActive} from '../src/long-session.js';
test('Limites exatos e evolução dentro do estágio',()=>{
  for(const [minutes,stage] of [[0,0],[29.999,0],[30,1],[119.999,1],[120,2],[239.999,2],[240,3],[600,3]])assert.equal(avatarProgress(minutes).stage,stage);
  assert.equal(avatarProgress(75).intensity,.5);
  assert.equal(avatarProgress(360).intensity,1);
  assert.equal(avatarProgress(20,[10,20,30]).stage,2);
  assert.equal(validAvatarLimits([10,10,30]),false);
});
test('Sessão atravessa a meia-noite, pausa e reabre com o mesmo estágio',()=>{
  const midnight=+new Date(2026,10,2),min=60000;
  const s={start:midnight-40*min,pauses:[{start:midnight,end:null}]};
  const current=(session,now)=>avatarProgress(session?elapsedActive(session,now)/min:0);
  assert.deepEqual(current(s,midnight+200*min),current(s,midnight));
  assert.equal(current(s,midnight+200*min).stage,1);
  const restored=JSON.parse(JSON.stringify(s));restored.pauses[0].end=midnight+200*min;
  assert.equal(current(restored,midnight+280*min).stage,2);
  assert.equal(current(null,midnight+281*min).stage,0);
});