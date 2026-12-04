import {
  journalEntry,
  tables,
  settingKey,
  incomingWins,
  pendingAfterAck,
} from './sync-model.js';
// Captura escrita + valor anterior na mesma transação da alteração visível.
export function track(tx) {
  const log = tx.objectStore('journal'),
    cache = new Map();
  function record(name, key, old, value) {
    const table = name === 'settings' ? 'user_settings' : name;
    const draft = journalEntry(name, key, old, value, Date.now());
    if (!draft) return;
    const token = table + '/' + draft.id;
    const req = log.get([table, draft.id]);
    req.onsuccess = () => {
      const entry = journalEntry(
        name,
        key,
        old,
        value,
        Date.now(),
        cache.get(token) || req.result,
      );
      cache.set(token, entry);
      log.put(entry);
    };
  }
  return {
    abort: () => tx.abort(),
    objectStore(name) {
      const store = tx.objectStore(name);
      if (!['settings', 'subjects', 'sessions', 'exams','question_logs'].includes(name))
        return store;
      return new Proxy(store, {
        get(obj, prop) {
          if (prop === 'clear')
            return () => {
              const keys = obj.getAllKeys(),
                rows = obj.getAll();
              rows.onsuccess = () =>
                rows.result.forEach((v, i) =>
                  record(name, keys.result[i], v, undefined),
                );
              return obj.clear();
            };
          if (['put', 'add', 'delete'].includes(prop))
            return (...args) => {
              const remove = prop === 'delete',
                value = remove ? undefined : args[0],
                key = remove ? args[0] : (args[1] ?? value.id);
              const prev = obj.get(key);
              prev.onsuccess = () => record(name, key, prev.result, value);
              return obj[prop](...args);
            };
          const v = obj[prop];
          return typeof v === 'function' ? v.bind(obj) : v;
        },
      });
    },
  };
}
export function replication(raw) {
  return {
    pending: () =>
      raw('journal', 'readonly', (tx) =>
        tx.objectStore('journal').index('dirty').getAll(1),
      ).then(rows=>rows.sort((a,b)=>Number(a.table==='question_logs')-Number(b.table==='question_logs')).slice(0,100)),
    applyQuestions: rows=>raw(['question_logs','journal'],'readwrite',tx=>{
      const store=tx.objectStore('question_logs'), log=tx.objectStore('journal');
      const remote=new Map(rows.map(q=>[q.id,{...q,is_sample:false,synced:true}]));
      const local=store.getAll(),entries=log.getAll();
      entries.onsuccess=()=>{
        const dirty=new Set(entries.result.filter(e=>e.table==='question_logs'&&e.dirty).map(e=>e.id));
        for(const q of local.result)if(!q.is_sample&&!dirty.has(q.id)&&!remote.has(q.id))store.delete(q.id);
        for(const q of remote.values())if(!dirty.has(q.id))store.put(q);
      };
    }),
    rejectedCount: () =>
      raw('journal', 'readonly', (tx) =>
        tx.objectStore('journal').index('dirty').count(2),
      ),
    rejectEntry: (sent) =>
      raw('journal', 'readwrite', (tx) => {
        const log = tx.objectStore('journal'),
          request = log.get([sent.table, sent.id]);
        request.onsuccess = () => {
          if (request.result?.updated === sent.updated)
            log.put({ ...request.result, dirty: 2 });
        };
      }),
    cursor: (table) =>
      raw('syncMeta', 'readonly', (tx) =>
        tx.objectStore('syncMeta').get(table),
      ),
    ack: (sent) =>
      raw(sent.table==='question_logs'?['journal','question_logs']:'journal', 'readwrite', (tx) => {
        const log = tx.objectStore('journal'),
          r = log.get([sent.table, sent.id]);
        r.onsuccess = () => {
          if(sent.table==='question_logs'&&sent.payload&&r.result?.updated===sent.updated)tx.objectStore('question_logs').put({...sent.payload,synced:true});
          if (r.result) log.put(pendingAfterAck(r.result, sent));
        };
      }),
    apply: (table, rows) => {
      if (!tables.includes(table)) throw Error('Tabela desconhecida.');
      const name = table === 'user_settings' ? 'settings' : table;
      return raw([name, 'journal', 'syncMeta'], 'readwrite', (tx) => {
        const store = tx.objectStore(name),
          log = tx.objectStore('journal'),
          meta = tx.objectStore('syncMeta');
        const cursor = meta.get(table);
        cursor.onsuccess = () => {
          let latest = cursor.result || 0;
          for (const r of rows) {
            latest = Math.max(latest, r.revision);
            const entry = {
              id: r.id,
              table,
              created: Date.parse(r.created_at),
              updated: Date.parse(r.updated_at),
              payload: r.deleted_at ? null : r.payload,
              dirty: 0,
            };
            const old = log.get([table, r.id]);
            old.onsuccess = () => {
              if (!incomingWins(old.result, entry)) return;
              const key = name === 'settings' ? settingKey(r.id) : r.id;
              if (!key) return;
              if (entry.payload === null) store.delete(key);
              else if (name === 'settings') store.put(entry.payload.value, key);
              else store.put({ ...entry.payload, id: r.id });
              log.put(entry);
            };
          }
          meta.put(latest, table);
        };
      });
    },
  };
}
