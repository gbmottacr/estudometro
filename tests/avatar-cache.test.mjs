import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {setupUpdates} from '../src/pwa-update.js';
const root=new URL('../',import.meta.url);
test('Atualização instalada mostra o aviso, aguarda o botão e recarrega ao trocar o controlador',async()=>{
  const workers=new EventTarget(),reg=new EventTarget(),page=new EventTarget(),installing=new EventTarget();
  const received=[],banner={hidden:true},button={};let reloads=0;
  workers.controller={};workers.register=async()=>reg;
  reg.update=async()=>{};reg.installing=installing;
  await setupUpdates({workers,page,banner,button,version:'anterior',reload:()=>reloads++,unavailable:assert.fail});
  assert.equal(banner.hidden,true);
  reg.waiting={postMessage:m=>received.push(m.type)};
  installing.dispatchEvent(new Event('statechange'));
  assert.equal(banner.hidden,false);assert.equal(reloads,0);
  button.onclick();assert.deepEqual(received,['APPLY_UPDATE']);assert.equal(reloads,0);
  workers.dispatchEvent(new Event('controllerchange'));assert.equal(reloads,1);
});
test('Avatar e ícones distribuídos estão disponíveis no cache',()=>{
 const sw=readFileSync(new URL('sw.js',root),'utf8'),assets=JSON.parse(sw.match(/const assets = (\[[\s\S]*?\]);/)[1]);
 const avatar=readFileSync(new URL('src/mascots.js',root),'utf8');
 for(const file of ['frog-0-base','frog-1-focused','frog-2-legend','frog-3-legend-blue']){
   const path='assets/avatar/'+file+'.svg';
   assert.ok(avatar.includes(file));assert.ok(assets.includes(path));
   assert.match(readFileSync(new URL(path,root),'utf8'),/viewBox="0 0 1024 1024"/);
 }
 for(let i=1;i<=4;i++){const file='gon-'+i+'.png';assert.ok(avatar.includes(file));assert.ok(assets.includes('assets/avatar/'+file));assert.equal(readFileSync(new URL('assets/avatar/'+file,root)).toString('ascii',1,4),'PNG');}
 for(let i=1;i<=4;i++){
   const path='./assets/avatar/senku-'+i+'.png';
   assert.ok(assets.includes(path));
   const png=readFileSync(new URL(path,root));
   assert.equal(png.toString('ascii',1,4),'PNG');
   assert.equal(png[25],6,'PNG com transparência RGBA');
 }
 assert.ok(assets.includes('assets/icon-source.svg'));
 for(const file of ['favicon','brand-white','apple-touch-icon','app-192','app-512','app-192-maskable','app-512-maskable'])assert.ok(assets.includes('icons/'+file+'.png'));
});