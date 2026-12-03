import test from 'node:test';
import assert from 'node:assert/strict';
import {saveProfile} from '../src/profile-save.js';

const values={username:'maria',display_name:'Maria Silva',bio:'Bio em edição',profile_visibility:'friends',share_level:'totals'};
function backend(failure){
  const calls=[];
  const api={
    storage:{from:()=>({upload:async(path)=>{calls.push(['foto',path]);return {error:failure}}})},
    from:()=>({update:changes=>({eq:(key,id)=>({select:()=>({single:async()=>{
      calls.push(['perfil',changes,key,id]);return {data:{id,...changes}};
    }})})})})
  };
  return {api,calls};
}
test('Salvar envia a foto e os campos editados do mesmo formulário',async()=>{
  const {api,calls}=backend();
  const row=await saveProfile(api,'dona',values,new Blob(['foto']));
  assert.deepEqual(calls,[['foto','dona/avatar'],['perfil',{...values,avatar_path:'dona/avatar'},'id','dona']]);
  assert.equal(row.bio,values.bio);
});
test('Salvar só o nome e a bio mantém o avatar existente',async()=>{
  const {api,calls}=backend();
  await saveProfile(api,'dona',values);
  assert.deepEqual(calls,[['perfil',values,'id','dona']]);
});
test('Falha de upload chega ao formulário e permite tentar de novo',async()=>{
  const {api,calls}=backend(Error('Sem conexão'));
  await assert.rejects(saveProfile(api,'dona',values,new Blob()),/Sem conexão/);
  assert.deepEqual(calls,[['foto','dona/avatar']]);
});
