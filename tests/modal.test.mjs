import test from 'node:test';
import assert from 'node:assert/strict';
import {commitModal,updateViews} from '../src/modal-flow.js';

for(const fail of [false,true]){
  test(fail?'Falha no gráfico mantém o diálogo fechado e permite atualizar a lista':'Exclusão fecha após o commit e remove o item sem recarregar',async()=>{
    const records=new Map([[1,'Física']]), errors=[];
    let open=true,rows=[...records.values()];
    await commitModal(async()=>{assert.ok(open);records.delete(1);},()=>{assert.equal(records.size,0);open=false;});
    const ok=await updateViews({
      gráfico:()=>{assert.equal(open,false);if(fail)throw Error('Falha simulada');},
      lista:()=>{rows=[...records.values()];}
    },(name,error)=>errors.push([name,error.message]));
    assert.deepEqual(rows,[]);assert.equal(open,false);assert.equal(ok,!fail);
    assert.deepEqual(errors,fail?[['gráfico','Falha simulada']]:[]);
  });
}
test('Falha antes do commit mantém o formulário para correção',async()=>{
  let open=true;
  await assert.rejects(commitModal(()=>Promise.reject(Error('Falha na gravação')),()=>{open=false;}));
  assert.ok(open);
});