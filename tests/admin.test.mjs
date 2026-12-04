import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { renderDiagnostics } from '../src/diagnostics.js';
import {
  saveOwnProfile,
  readOwnProfile,
  localSignOut,
  modeKey,
} from '../src/account-state.js';
function memory() {
  const values = new Map();
  return {
    getItem: (k) => values.get(k) ?? null,
    setItem: (k, v) => values.set(k, v),
    removeItem: (k) => values.delete(k),
  };
}
test('Logout local limpa credenciais mesmo quando a rede e o service worker ficam pendentes',async t=>{
  const storage=memory(),never=new Promise(()=>{});
  for(const [key,value] of Object.entries({
    localStorage:storage,sessionStorage:memory(),navigator:{onLine:true,serviceWorker:{getRegistration:()=>never}}
  })){
    const descriptor=Object.getOwnPropertyDescriptor(globalThis,key);
    Object.defineProperty(globalThis,key,{value,configurable:true});
    t.after(()=>descriptor?Object.defineProperty(globalThis,key,descriptor):delete globalThis[key]);
  }
  storage.setItem(modeKey,'a');storage.setItem('estudometro-auth','token');
  let scope,stopped=false;
  await localSignOut({auth:{signOut:options=>{scope=options.scope;return never},stopAutoRefresh:()=>{stopped=true}}},5);
  assert.equal(scope,'local');assert.ok(stopped);
  assert.equal(storage.getItem(modeKey),null);assert.equal(storage.getItem('estudometro-auth'),null);
});
function documentFixture() {
  const nodes = new Map();
  function createElement() {
    const node = {
      append(...children) {
        for (const child of children) nodes.set(child.id, child);
        node.children = children;
      },
      prepend(child) {
        nodes.set(child.id, child);
      },
      remove() {
        nodes.delete(node.id);
        for (const child of node.children ?? []) nodes.delete(child.id);
      },
    };
    return node;
  }
  nodes.set('settings', createElement());
  return { getElementById: (k) => nodes.get(k) ?? null, createElement };
}
test('Diagnóstico e cópia só existem no DOM para a própria conta com booleano true', () => {
  assert.doesNotMatch(
    readFileSync(new URL('../index.html', import.meta.url), 'utf8'),
    /id="(?:diagnostics|diagnosticList|copyDiagnostic)"/,
  );
  const doc = documentFixture();
  for (const [owner, row, visible] of [
    ['a', { id: 'a', is_admin: true }, true],
    ['a', { id: 'a', is_admin: false }, false],
    ['a', { id: 'a', is_admin: 'true' }, false],
    ['b', { id: 'a', is_admin: true }, false],
    ['guest', { id: 'guest', is_admin: true }, false],
    [null, null, false],
  ]) {
    renderDiagnostics(doc, owner, row);
    for (const id of ['diagnostics', 'diagnosticList', 'copyDiagnostic'])
      assert.equal(!!doc.getElementById(id), visible);
  }
});
test('Logout com dados mantidos descarta o perfil e a troca de conta começa sem privilégio', async (t) => {
  const storage = memory();
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: storage,
  });
  Object.defineProperty(globalThis, 'sessionStorage', {
    configurable: true,
    value: memory(),
  });
  t.after(() => {
    delete globalThis.localStorage;
    delete globalThis.sessionStorage;
  });
  storage.setItem(modeKey, 'a');
  saveOwnProfile('a', { id: 'a', is_admin: true });
  assert.equal(readOwnProfile('a').is_admin, true);
  assert.equal(readOwnProfile('b'), null);
  await localSignOut({
    auth: { signOut: async () => {}, stopAutoRefresh() {} },
  });
  assert.equal(readOwnProfile('a'), null);
  storage.setItem(modeKey, 'b');
  saveOwnProfile('b', { id: 'a', is_admin: true });
  assert.equal(readOwnProfile('b'), null);
  saveOwnProfile('b', { id: 'b' });
  assert.equal(readOwnProfile('b').is_admin, false);
});
