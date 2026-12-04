import {backupDocument} from './backup.js';
import {openStorage} from './storage.js';
import {subject} from './model.js';
import {recordedSession, dailySummary} from './history-model.js';
import {splitByLocalDay, startOfDay, startOfWeek, endOfDay} from './dates.js';

const key = 'estudometro-test-pending';
const result = document.querySelector('#result');
const button = document.querySelector('#run');
function equal(actual, expected, message) {
  if (JSON.stringify(actual) !== JSON.stringify(expected)) throw Error(message);
}
async function run() {
  button.disabled = true;
  const pending = JSON.parse(sessionStorage.getItem(key));
  const name = pending?.name ?? 'estudometro-test-' + crypto.randomUUID();
  let db;
  try {
    const legacySubject=subject('Antiga','#123456','📚');
    const legacySession=recordedSession({subjectId:legacySubject.id,start:1,end:1001,focus:4,note:'Registro anterior'});
    const legacyActive={...legacySession,id:'rascunho',end:null,duration:null};
    if (!pending) {
      // Reproduz o esquema anterior e verifica a sobrevivência de um registro.
      await new Promise((resolve, reject) => {
        const old = indexedDB.open(name, 1);
        old.onupgradeneeded = () => {
          old.result.createObjectStore('sessions', {keyPath: 'id'}).put(legacySession);
          old.result.createObjectStore('subjects', {keyPath: 'id'}).put(legacySubject);
          old.result.createObjectStore('active').put(legacyActive,'current');
          old.result.createObjectStore('settings').put('claro', 'tema');
        };
        old.onerror = () => reject(old.error);
        old.onsuccess = () => { old.result.close(); resolve(); };
      });
    }
    db = await openStorage(name);
    equal(await db.getSetting('tema'), 'claro', 'A migração perdeu um ajuste.');
    if (pending) {
      equal(await db.getSessions(), [pending.session], 'Histórico alterado após recarga.');
      equal(await db.getActive(), undefined, 'Sessão em andamento após commit.');
      const start = new Date(2024, 6, 1, 9).getTime();
      const details = {subjectId:pending.session.subjectId,start,end:start+60000,focus:3,note:'Teste'};
      const manual = recordedSession(details);
      async function checkSummary(minutes, count, scores) {
        const summary = dailySummary(await db.getSessions(), startOfDay(start));
        equal([summary.days.get(startOfDay(start)) ?? 0,summary.count,summary.scores],
          [minutes*60000,count,scores], 'Resumo incorreto após alteração do histórico.');
      }
      await db.commitHistory(manual.id, undefined, manual);
      await checkSummary(1,1,[3]);
      const edited = recordedSession({...details,end:start+120000,focus:5,note:'Revisão'}, manual);
      await db.commitHistory(manual.id,manual,edited);
      await checkSummary(2,1,[5]);
      equal((await db.getSessions()).find(s=>s.id===manual.id),edited,'Edição incompleta.');
      await db.commitHistory(edited.id,edited,null);
      await checkSummary(0,0,[]);
      equal(await db.getSessions(),[pending.session],'Exclusão alterou outra sessão.');
      result.textContent = 'PASSOU — persistência após recarga, migração, datas, transações, criação, edição, exclusão e resumo do dia.';
      console.info(result.textContent);
      return;
    }
    const migrated=await db.snapshot();
    equal(migrated.subjects,[legacySubject],'Matéria alterada ao migrar.');
    equal(migrated.sessions,[legacySession],'Sessão alterada ao migrar.');
    equal(migrated.active,legacyActive,'Sessão ativa alterada ao migrar.');
    await db.saveGoals(90,700);
    await db.saveExam({id:'evento',name:'Prova',date:'2026-01-01',time:'',icon:'📖',color:'#123456',createdAt:1,updatedAt:1});
    const original=await db.snapshot(),backup=JSON.parse(JSON.stringify(backupDocument(original,Date.now())));
    await db.clearAll();await db.restore(backup,true);await db.restore(backup,false);
    equal(await db.snapshot(),original,'Ida e volta do banco alterou os dados.');
    await db.clearAll();await db.saveSetting('tema','claro');
    const math = subject('Matemática', '#eac89b', '📐');
    await db.saveSubject(math);
    const midnight = new Date(2025, 4, 15).getTime();
    const min = 60000;
    const active = await db.startSession(math.id, midnight - 30 * min);
    await db.setPaused(active.id, true, midnight - 10 * min);
    await db.setPaused(active.id, false, midnight + 10 * min);
    const before = await db.getActive();
    const end = midnight + 60 * min;
    // Um ID ocupado faz add() falhar depois de delete() ter sido enfileirado.
    const conflict = {...before, end, duration: 70 * min};
    await db.saveSession(conflict);
    let rejected = false;
    try { await db.finishSession(active.id, end, 4, 'Revisão'); }
    catch (error) { rejected = error.name === 'ConstraintError'; }
    equal(rejected, true, 'Era esperada uma colisão de IDs.');
    equal(await db.getActive(), before, 'O rollback perdeu o registro ativo.');
    equal(await db.getSessions(), [conflict], 'O rollback alterou o histórico.');
    await db.deleteSession(conflict.id);
    const session = await db.finishSession(active.id, end, 4, 'Revisão');
    equal(session.duration, 70 * min, 'Duração incorreta.');
    equal(splitByLocalDay(session), [
      {day: startOfDay(active.start), duration: 20 * min},
      {day: midnight, duration: 50 * min}
    ], 'Divisão na meia-noite incorreta.');
    equal(endOfDay(active.start), midnight, 'Fim do dia incorreto.');
    equal(startOfWeek(midnight, 0), new Date(2025, 4, 11).getTime(), 'Semana com domingo incorreta.');
    equal(startOfWeek(midnight, 1), new Date(2025, 4, 12).getTime(), 'Semana com segunda incorreta.');
    sessionStorage.setItem(key, JSON.stringify({name, session}));
    db.close();
    location.reload();
    return;
  } catch (error) {
    result.textContent = 'FALHOU — ' + error.message;
    console.error(result.textContent);
  } finally {
    db?.close();
    if (pending || !sessionStorage.getItem(key)) {
      sessionStorage.removeItem(key);
      indexedDB.deleteDatabase(name);
      button.disabled = false;
    }
  }
}
button.onclick = run;
if (sessionStorage.getItem(key) || location.search === '?executar') run();
