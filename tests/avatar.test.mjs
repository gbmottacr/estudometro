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
});import {resolveMascot,mascotImage} from '../src/mascots.js';
test('Lista individual libera os estágios de Senku e mantém Gon legado',()=>{
  const profile={unlocked_avatars:['senku','gon']};
  for(let stage=0;stage<4;stage++)assert.equal(mascotImage(resolveMascot(profile,'senku'),stage),'./assets/avatar/senku-'+(stage+1)+'.png');
  assert.equal(resolveMascot(profile,'gon'),'gon');
  assert.equal(resolveMascot({can_use_gon:true},'gon'),'gon');
  for(const row of [{can_use_gon:true},{unlocked_avatars:'senku'},{is_admin:true},null])
    assert.equal(resolveMascot(row,'senku'),'frog');
  assert.equal(resolveMascot(profile,'unknown'),'frog');
});
test('Estágios recebidos na lista de amigos têm fallback local e a preferência mantém ID estável',async()=>{
  const {settingKey}=await import('../src/sync-model.js');
  assert.equal(settingKey('00000000-0000-4000-8000-000000000016'),'sessionMascot');
  assert.equal(settingKey('00000000-0000-4000-8000-000000000007'),'avatarLimits');
  assert.equal(mascotImage('senku',99),'./assets/avatar/senku-1.png');
  assert.equal(mascotImage('desconhecido',0),'./assets/avatar/frog-0-base.svg');
});
test('Gon exige permissão individual booleana e seleção explícita',()=>{
  assert.equal(resolveMascot(true,'gon'),'gon');
  for(const admin of [false,null,undefined,'true',1])assert.equal(resolveMascot(admin,'gon'),'frog');
  for(const value of ['frog','outro',null])assert.equal(resolveMascot(true,value),'frog');
});

import {readFileSync} from 'node:fs';
import {mascotSelector} from '../src/mascots.js';
test('Perfil determina acesso sem depender de is_admin e palco identifica o mascote',()=>{
 const source=readFileSync(new URL('../index.html',import.meta.url),'utf8');
 assert.match(source,/id="sessionAvatar" data-mascot="frog"/);
 const make=()=>({style:{},append(){},classList:{toggle(){}},setAttribute(){},after(){},querySelector:()=>make(),querySelectorAll:()=>[],closest:()=>make()});
 const doc=Object.getOwnPropertyDescriptor(globalThis,'document'),storage=Object.getOwnPropertyDescriptor(globalThis,'localStorage');
 Object.defineProperty(globalThis,'document',{configurable:true,value:{createElement:make,querySelector:make}});
 Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem:()=>'gon'}});
 try{let active;const picker=mascotSelector(value=>active=value);
 for(const [profile,expected] of [[{can_use_gon:true,is_admin:false},'gon'],[{can_use_gon:false,is_admin:true},'frog'],[{},'frog']]){
 picker.profile('owner',{id:'owner',...profile});assert.equal(active,expected)}
 picker.profile(null,null);assert.equal(active,'frog');
 }finally{for(const [name,descriptor] of [['document',doc],['localStorage',storage]]){if(descriptor)Object.defineProperty(globalThis,name,descriptor);else delete globalThis[name]}}
});
