import { tables, wire } from './sync-model.js';
import { checked, mode } from './account-state.js';
export function synchronizer(
  api,
  db,
  owner,
  report = () => {},
  refresh = () => {},
  syncProfile = () => {},
) {
  let flight,
    stopped = false,
    timer;
  const lastKey = 'estudo-sync:' + owner;
  async function transfer() {
    if (stopped || mode() !== owner) throw Error('Conta alterada.');
    if (!navigator.onLine) {
      report('Offline');
      throw Error('Sem conexão.');
    }
    const session = checked(await api.auth.getSession()).session;
    if (session?.user.id !== owner)
      throw Error('Entre novamente para sincronizar.');
    await syncProfile();
    const repo = db.replication;
    const valid = () => {
      if (stopped || mode() !== owner) throw Error('Conta alterada.');
    };
    let questionError;
    let sent = false,
      changed = false;
    while (true) {
      valid();
      const batch = (await repo.pending()).filter(e=>!questionError||e.table!=='question_logs');
      if (!batch.length) break;
      report('Pendente · enviando alterações');
      for (const entry of batch) {
        valid();
        if(entry.table==='question_logs'){
          if(questionError)continue;
          const table=api.from('question_logs');
          let response;
          if(entry.payload){
            const {synced,is_sample,...record}=entry.payload;
            response=await table.upsert({...record,user_id:owner},{onConflict:'id'});
          }else response=await table.delete().eq('user_id',owner).eq('id',entry.id);
          if(response.error){questionError=response.error;continue}
          await repo.ack(entry);sent=true;continue;
        }
        const response = await api
          .from(entry.table)
          .upsert(wire(owner, entry), { onConflict: 'user_id,id' });
        // Um registro de backup antigo pode exceder os limites atuais do servidor.
        // Conserve-o localmente e envie os demais; a próxima edição recoloca-o na fila.
        if (response.error && /^(23514|22)/.test(response.error.code)) {
          await repo.rejectEntry(entry);
          continue;
        }
        checked(response);
        await repo.ack(entry);
        sent = true;
      }
    }
    for (const table of tables) {
      while (true) {
        valid();
        const before = (await repo.cursor(table)) || 0;
        const rows = checked(
          await api
            .from(table)
            .select('id,created_at,updated_at,deleted_at,payload,revision')
            .eq('user_id', owner)
            .gt('revision', before)
            .order('revision')
            .limit(200),
        );
        if (!rows.length) break;
        valid();
        await repo.apply(table, rows);
        changed = true;
        if (rows.length < 200) break;
      }
    }
    valid();
    if(!questionError){
      const rows=[];let after;
      while(true){
        valid();let query=api.from('question_logs').select('*').eq('user_id',owner).order('id').limit(200);
        if(after)query=query.gt('id',after);
        const result=await query;if(result.error){questionError=result.error;break}
        rows.push(...result.data);if(result.data.length<200)break;after=rows.at(-1).id;
      }
      if(!questionError){valid();await repo.applyQuestions(rows);changed=true}
    }
    if(questionError){if(sent||changed)await refresh();throw questionError}
    if ((await repo.pending()).length) return transfer();
    if (changed || sent) await refresh();
    const rejected = await repo.rejectedCount();
    if (rejected)
      throw Error(
        rejected +
          ' registro(s) aguardam correção. Confira nomes, datas, duração e anotações importados.',
      );
    localStorage.setItem(lastKey, new Date().toISOString());
    report('Sincronizado');
  }
  function sync() {
    if (flight) return flight;
    flight = (
      navigator.locks
        ? navigator.locks.request('estudo-sync:' + owner, transfer)
        : transfer()
    )
      .catch((e) => {
        report(
          navigator.onLine
            ? 'Erro na sincronização'
            : 'Offline',
        );
        throw e;
      })
      .finally(() => {
        flight = null;
      });
    return flight;
  }
  const trigger = () => {
    sync().catch((e) => {
      if (navigator.onLine)
        globalThis.dispatchEvent(new CustomEvent('study-error', { detail: e }));
    });
  };
  function dirty() {
    clearTimeout(timer);
    timer = setTimeout(async () => {
      if ((await db.replication.pending()).length) {
        report(navigator.onLine ? 'Pendente' : 'Offline · pendente');
        if (navigator.onLine) trigger();
      }
    }, 350);
  }
  const offline = () => report('Offline');
  function start() {
    addEventListener('local-write', dirty);
    addEventListener('focus', trigger);
    addEventListener('online', trigger);
    addEventListener('offline', offline);
    const interval = setInterval(() => {
      if (!document.hidden) trigger();
    }, 300000);
    trigger();
    return () => {
      stopped = true;
      clearTimeout(timer);
      clearInterval(interval);
      removeEventListener('local-write', dirty);
      removeEventListener('focus', trigger);
      removeEventListener('online', trigger);
      removeEventListener('offline', offline);
    };
  }
  return { start, sync, last: () => localStorage.getItem(lastKey) };
}
