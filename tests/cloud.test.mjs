import test from 'node:test';
import assert from 'node:assert/strict';
import {
  journalEntry,
  incomingWins,
  pendingAfterAck,
  wire,
  settingKey,
} from '../src/sync-model.js';
import { databaseName, needsSwitch, validName } from '../src/account-state.js';
test('Fila offline, reenvio idempotente, empate, conflito e exclusão lógica', () => {
  const row = { id: 'a', createdAt: 1, updatedAt: 2 },
    a = journalEntry('sessions', 'a', undefined, row, 3);
  assert.equal(a.dirty, 1);
  assert.deepEqual(wire('u', a), wire('u', a));
  assert.equal(incomingWins(a, a), false);
  const deletion = journalEntry('sessions', 'a', row, undefined, 3, a);
  assert.ok(incomingWins(a, deletion));
  assert.equal(incomingWins(deletion, a), false);
  assert.equal(wire('u', deletion).payload, null);
  assert.ok(wire('u', deletion).deleted_at);
  assert.equal(pendingAfterAck(deletion, a).dirty, 1);
  assert.equal(pendingAfterAck(a, a).dirty, 0);
  assert.equal(
    journalEntry('subjects', 'a', null, { isExample: true }, 4),
    undefined,
  );
  assert.equal(
    settingKey(journalEntry('settings', 'dailyMinutes', 90, 100, 4).id),
    'dailyMinutes',
  );
});
test('Arquivos locais separados entre duas contas e modo sem conta', () => {
  assert.ok(needsSwitch('a', 'b'));
  assert.equal(needsSwitch('a', 'a'), false);
  assert.equal(new Set(['guest', 'a', 'b'].map(databaseName)).size, 3);
});
test('Username Unicode, reservados, invisíveis e espaços', () => {
  for (const name of ['José_42', '杏子.山', 'ab-c']) assert.ok(validName(name));
  for (const name of ['admin', 'a b', 'ab\u200b', 'ab\u3164', 'aa'])
    assert.equal(validName(name), false);
});
