import 'fake-indexeddb/auto';
import assert from 'node:assert/strict';
import { openStorage } from '../src/storage.js';
import { wire } from '../src/sync-model.js';
globalThis.dispatchEvent = () => true;
const owner = crypto.randomUUID(),
  a = await openStorage('estudometro-account-' + owner),
  b = await openStorage('estudometro-account-' + crypto.randomUUID());
const subject = {
  id: crypto.randomUUID(),
  name: 'A',
  color: '#123456',
  icon: 'A',
  archived: false,
  createdAt: Date.now(),
  updatedAt: Date.now(),
};
await a.saveSubject(subject);
await a.startSession(subject.id, Date.now() - 10000);
assert.equal((await a.replication.pending()).length, 1);
const active = await a.getActive();
await a.finishSession(active.id, Date.now(), 4, 'nota');
await a.saveGoals(120, 840);
const batch = await a.replication.pending();
assert.equal(batch.length, 4);
for (const [i, entry] of batch.entries()) {
  await a.replication.ack(entry);
  await b.replication.apply(entry.table, [
    { ...wire(owner, entry), revision: i + 1 },
  ]);
}
assert.deepEqual(await b.getSessions(), await a.getSessions());
assert.equal(await b.getSetting('dailyMinutes'), 120);
await a.deleteSession(active.id);
const [deleted] = await a.replication.pending();
assert.equal(deleted.payload, null);
await b.replication.apply('sessions', [
  { ...wire(owner, deleted), revision: 7 },
]);
assert.equal((await b.getSessions()).length, 0);
await a.clearAll();
assert.equal((await a.replication.pending()).length, 4);
// Encerramento em outra abertura respeita o instante em que o bloco chegou a zero.
const started=Date.now()-200000;
const block=await a.startSession(subject.id,started,60000);
await a.setPaused(block.id,true,started+20000);
await a.setPaused(block.id,false,started+50000);
const reopened=await openStorage(a.name);
assert.equal((await reopened.getActive()).targetDurationMs,60000);
assert.ok(await reopened.expireBlock(block.id,started+150000));
assert.equal((await reopened.getActive()).pauses.at(-1).start,started+90000);
assert.equal(await a.expireBlock(block.id,started+160000),false);
await reopened.continueFree(block.id,started+170000);
assert.equal((await a.getActive()).mode,'free');
const completed=await a.finishSession(block.id,started+180000,4,'');
assert.equal(completed.duration,70000);
const question = { subject_id:subject.id, subject_name:'A', total_questions:8, correct_answers:5 };
const manualId = await a.saveQuestion({...question, logged_at:new Date().toISOString()});
const session = await a.startSession(subject.id,started);
await assert.rejects(a.finishSession(session.id,started+1000,4,'',undefined,{...question,correct_answers:9}));
assert.equal((await reopened.getActive()).id,session.id);
await a.finishSession(session.id,started+1000,4,'',undefined,question);
const questions = (await reopened.snapshot()).question_logs;
assert.equal(questions.length,2);
assert.equal(questions.find(q=>q.id===manualId).topic,'Geral');
assert.equal(questions.find(q=>q.session_id===session.id).logged_at,new Date(started+1000).toISOString());
const pendingQuestions=(await a.replication.pending()).filter(e=>e.table==='question_logs');
assert.equal(pendingQuestions.length,2);
await a.replication.ack(pendingQuestions[0]);
assert.equal((await reopened.snapshot()).question_logs.find(q=>q.id===pendingQuestions[0].id).synced,true);
const manual=questions.find(q=>q.id===manualId);
await a.changeQuestion(manual,{correct_answers:6});
const updated=(await reopened.snapshot()).question_logs.find(q=>q.id===manualId);
assert.equal(updated.correct_answers,6);
await a.changeQuestion(updated,null);
assert.ok(!(await reopened.snapshot()).question_logs.some(q=>q.id===manualId));
assert.equal((await a.replication.pending()).find(e=>e.id===manualId).payload,null);
reopened.close();
a.close();
b.close();
console.log(
  'Commits locais, metas, réplica, finalização e exclusões passaram em IndexedDB simulado.',
);
