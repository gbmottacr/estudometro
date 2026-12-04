import {questionRecord,validateQuestion} from './question-model.js';
import {pauseAtDeadline} from './study-block.js';
import {track,replication} from './journal.js';
import {trimActive} from './long-session.js';
import {mergeData,validateBackup} from './backup.js';
import {draft, complete} from './model.js';

// Cada função representa uma versão. O upgrade inteiro é transacional.
const migrations = [
  db => {
    for (const name of ['subjects', 'sessions']) db.createObjectStore(name, {keyPath: 'id'});
    db.createObjectStore('active');
    db.createObjectStore('settings');
  },
  (_, tx) => {
    const sessions = tx.objectStore('sessions');
    sessions.createIndex('byStart', 'start');
    sessions.createIndex('bySubject', 'subjectId');
  },
  db => db.createObjectStore('exams', {keyPath:'id'}),
  db=>{db.createObjectStore('journal',{keyPath:['table','id']}).createIndex('dirty','dirty');db.createObjectStore('syncMeta')},
  db=>db.createObjectStore('question_logs',{keyPath:'id'})
];

export function openStorage(name = 'estudometro') {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(name, migrations.length);
    request.onupgradeneeded = event => {
      for (const migrate of migrations.slice(event.oldVersion))
        migrate(request.result, request.transaction);
    };
    let blocked=false;request.onblocked=()=>{blocked=true;reject(Error('Feche as outras abas do Estudômetro e tente novamente.'))};
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      if(blocked){db.close();return}
      db.onversionchange = () => db.close();
      resolve(repository(db));
    };
  });
}

function repository(db) {
  const owner=db.name.startsWith('estudometro-account-')?db.name.slice('estudometro-account-'.length):null;
  // Só resolve após o commit. Erros de escrita abortam a transação inteira.
  function raw(stores, mode, work) {
    return new Promise((resolve, reject) => {
      const tx = db.transaction(stores, mode);
      let request;
      tx.oncomplete = () => resolve(request?.result);
      tx.onerror=()=>reject(tx.error||Error('Falha na operação de armazenamento.'));
      tx.onabort = () => reject(tx.error ?? new Error('Transação cancelada.'));
      try { request = work(tx); }
      catch (error) { tx.abort(); reject(error); }
    });
  }
  function run(stores,mode,work){
    const names=[].concat(stores);
    if(!db.name.startsWith('estudometro-account-')||mode!=='readwrite'||!names.some(n=>['subjects','sessions','settings','question_logs','exams'].includes(n)))return raw(stores,mode,work);
    return raw([...new Set([...names,'journal'])],mode,tx=>work(track(tx))).then(result=>{globalThis.dispatchEvent(new Event('local-write'));return result});
  }
  const read = (store, key) => run(store, 'readonly', tx =>
    key === undefined ? tx.objectStore(store).getAll() : tx.objectStore(store).get(key));
  const put = (store, value, key) => run(store, 'readwrite', tx => tx.objectStore(store).put(value, key));

  // Ler e alterar sob a mesma trava impede que duas abas finalizem o mesmo registro.
  function changeActive(stores, transform) {
    let result, failure;
    return run(stores, 'readwrite', tx => {
      const active = tx.objectStore('active');
      const request = active.get('current');
      request.onsuccess = () => {
        try { result = transform(request.result, active, tx); }
        catch (error) { failure = error; tx.abort(); }
      };
    }).then(() => result, error => { throw failure ?? error; });
  }
  function databaseSnapshot(replacement,replaceAll=false){
    const stores=['subjects','sessions','exams','question_logs','active','settings'];
    let result,failure;
    return run(stores,replacement?'readwrite':'readonly',tx=>{
      const tables=Object.fromEntries(stores.map(name=>[name,tx.objectStore(name)]));
      const requests=Object.fromEntries(stores.slice(0,4).map(name=>[name,tables[name].getAll()]));
      const active=tables.active.get('current'),keys=tables.settings.getAllKeys(),values=tables.settings.getAll();
      values.onsuccess=()=>{
        try{
          result=Object.fromEntries(Object.entries(requests).map(([name,r])=>[name,r.result]));
          result.active=active.result ?? null;
          result.settings=keys.result.map((key,i)=>[key,values.result[i]]);
          if(!replacement)return;
          const data=replaceAll?replacement:mergeData(result,replacement);
          if(replaceAll)for(const store of Object.values(tables))store.clear();
          for(const name of ['subjects','sessions','exams'])for(const row of data[name])tables[name].put(row);
          if(data.active){
            tables.sessions.delete(data.active.id);
            tables.active.put(data.active,'current');
          }else tables.active.delete('current');
          for(const q of data.question_logs??[])tables.question_logs.put({...q,user_id:owner,synced:false});
          for(const [key,value] of data.settings)tables.settings.put(value,key);
        }catch(error){failure=error;tx.abort();}
      };
    }).then(()=>result,error=>{throw failure ?? error;});
  }
  function requireCurrent(current, id) {
    if (!current || current.id !== id) throw new Error('A sessão em andamento mudou.');
  }
  return {
    replication:replication(raw),
    name:db.name,
    close: () => db.close(),
    clearAll:()=>run(['subjects','sessions','settings','question_logs','exams','active'],'readwrite',tx=>{
      for(const name of ['subjects','sessions','settings','question_logs','exams','active'])tx.objectStore(name).clear();
    }),
    snapshot:()=>databaseSnapshot(),
    restore:(data,replaceAll)=>databaseSnapshot(validateBackup(data),replaceAll),
    saveQuestion:fields=>put('question_logs',questionRecord(fields,owner)),
    async changeQuestion(original,fields){
      const next=fields?validateQuestion({...original,...fields,updated_at:new Date().toISOString(),synced:false}):null;
      let conflict=false;
      await run('question_logs','readwrite',tx=>{
        const store=tx.objectStore('question_logs'),req=store.get(original.id);
        req.onsuccess=()=>{
          if(req.result?.updated_at!==original.updated_at){conflict=true;tx.abort();return}
          if(next)store.put(next);else store.delete(original.id);
        };
      }).catch(error=>{if(conflict)throw Error('A bateria mudou em outro aparelho ou aba. Abra o registro novamente.');throw error});
    },
    getExams: () => read('exams'),
    saveExam: value => put('exams',value),
    deleteExam: id => run('exams','readwrite',tx=>tx.objectStore('exams').delete(id)),
    getSessions: () => read('sessions'),
    insertExamples(subjects,sessions) {
      return run(['subjects','sessions','question_logs'],'readwrite',tx=>{
        const store=tx.objectStore('sessions');
        const request=store.getAll();
        request.onsuccess=()=>{
          if(request.result.some(s=>s.isExample))return;
          for(const s of subjects)tx.objectStore('subjects').add(s);
          for(const s of sessions)store.add(s);
          for(const subject of subjects)tx.objectStore('question_logs').add(questionRecord({subject_id:subject.id,subject_name:subject.name,logged_at:new Date().toISOString(),total_questions:10,correct_answers:8,is_sample:true},owner));
        };
      });
    },
    removeExamples() {
      return run(['subjects','sessions','active','question_logs'],'readwrite',tx=>{
        const qs=tx.objectStore('question_logs'),rows=qs.getAll();rows.onsuccess=()=>{for(const q of rows.result)if(q.is_sample)qs.delete(q.id)};
        const records=tx.objectStore('sessions'), subjects=tx.objectStore('subjects');
        const sessions=records.getAll(), active=tx.objectStore('active').get('current'), courses=subjects.getAll();
        courses.onsuccess=()=>{
          const keep=new Set([active.result?.subjectId,...rows.result.filter(q=>!q.is_sample).map(q=>q.subject_id)]);
          for(const s of sessions.result) {
            if(s.isExample)records.delete(s.id);
            else keep.add(s.subjectId);
          }
          for(const s of courses.result)if(s.isExample && !keep.has(s.id))subjects.delete(s.id);
        };
      });
    },
    async commitHistory(id, original, replacement) {
      let conflict = false;
      await run('sessions', 'readwrite', tx => {
        const store = tx.objectStore('sessions');
        const request = store.get(id);
        request.onsuccess = () => {
          // A conferência e a escrita compartilham a trava entre abas.
          if (JSON.stringify(request.result) !== JSON.stringify(original)) {
            conflict = true;
            tx.abort();
          } else if (replacement) store.put(replacement);
          else store.delete(id);
        };
      }).catch(error => {
        if (conflict) throw Error('Esta sessão mudou em outra aba. Feche a janela e abra a sessão novamente.');
        throw error;
      });
    },
    saveSession: value => put('sessions', value),
    deleteSession: id => run('sessions', 'readwrite', tx => tx.objectStore('sessions').delete(id)),
    getSubjects: () => read('subjects'),
    saveSubject: value => put('subjects', value),
    removeSubject: id => changeActive(['active', 'subjects'], (current, _, tx) => {
      if (current?.subjectId === id) throw Error('Finalize a sessão antes de excluir a matéria.');
      tx.objectStore('subjects').delete(id);
    }),
    getSetting: key => read('settings', key),
    saveGoals(daily,weekly){
      return run('settings','readwrite',tx=>{
        const store=tx.objectStore('settings');store.put(daily,'dailyMinutes');store.put(weekly,'weeklyMinutes');
      });
    },
    saveSetting: (key, value) => put('settings', value, key),
    getActive: () => read('active', 'current'),
    startSession: (subjectId, start, targetDurationMs=null) => changeActive(['active'], (current, active) => {
      if (current) throw new Error('Já existe uma sessão em andamento.');
      const value = draft(subjectId, start);
      if(targetDurationMs!==null && (!Number.isSafeInteger(targetDurationMs)||targetDurationMs<=0))throw Error('Duração inválida.');
      value.mode=targetDurationMs===null?'free':'countdown';value.targetDurationMs=targetDurationMs;
      active.add(value, 'current');
      return value;
    }),
    expireBlock: (id,now)=>changeActive(['active'],(current,store)=>{
      if(current?.id===id && pauseAtDeadline(current,now)){store.put(current,'current');return true}
      return false;
    }),
    continueFree: (id,now)=>changeActive(['active'],(current,store)=>{
      requireCurrent(current,id);if(!current.blockDone)return;
      current.mode='free';current.targetDurationMs=null;current.blockDone=false;
      current.pauses.at(-1).end=now;current.updatedAt=now;store.put(current,'current');
    }),
    setPaused: (id, paused, time = Date.now()) => changeActive(['active'], (current, active) => {
      requireCurrent(current, id);
      if(pauseAtDeadline(current,time)){active.put(current,'current');return current}
      if(current.blockDone)return current;
      const last = current.pauses.at(-1);
      if ((last?.end === null) === paused) return current;
      if (time < (last?.end ?? last?.start ?? current.start)) throw new Error('Horário inválido.');
      if (paused) current.pauses.push({start: time, end: null});
      else last.end = time;
      current.updatedAt = time;
      active.put(current, 'current');
      return current;
    }),
    finishSession: (id, end, focus, note, desired, questions) => changeActive(questions?['active','sessions','question_logs']:['active', 'sessions'], (current, active, tx) => {
      requireCurrent(current, id);
      pauseAtDeadline(current,end);
      const trimmed=desired===undefined?{session:current,end}:trimActive(current,end,desired);
      const session = complete(trimmed.session, trimmed.end, focus, note);
      active.delete('current');
      tx.objectStore('sessions').add(session);
      if(questions)tx.objectStore('question_logs').add(questionRecord({...questions,session_id:id,logged_at:new Date(session.end).toISOString(),is_sample:!!session.isExample},owner));
      return session;
    })
  };
}
