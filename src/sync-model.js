// A posição de cada preferência é estável: novos itens entram apenas no fim.
const settings = [
  'dailyMinutes',
  'weeklyMinutes',
  'firstDay',
  'motionMode',
  'wakeEnabled',
  'longSessionHours',
  'avatarLimits',
  'stats.distType',
  'stats.trendType',
  'stats.unit',
  'stats.threshold',
  null, // Reservado. A matéria selecionada pertence a este aparelho.
  'theme',
  'accent',
  'hourFormat',
  'sessionMascot',
];
const settingId = (k) =>
  '00000000-0000-4000-8000-' +
  String(settings.indexOf(k) + 1).padStart(12, '0');
export const settingKey = (id) => settings.find((k) => settingId(k) === id);
export const tables = ['subjects', 'sessions', 'exams', 'user_settings'];
export function journalEntry(store, key, old, value, now, previous) {
  if (store === 'settings' && (!key || !settings.includes(key))) return;
  if(value?.is_sample||(!value&&old?.is_sample))return;
  if (value?.isExample || (!value && old?.isExample)) return;
  if (value === undefined && old === undefined) return;
  if (JSON.stringify(old) === JSON.stringify(value)) return;
  const table = store === 'settings' ? 'user_settings' : store,
    id = store === 'settings' ? settingId(key) : key;
  const updated = Math.max(
    value?.updatedAt ?? now,
    (previous?.updated || 0) + 1,
  );
  return {
    table,
    id,
    updated,
    created: previous?.created || value?.createdAt || old?.createdAt || now,
    dirty: 1,
    payload:
      value === undefined
        ? null
        : store === 'settings'
          ? { key, value }
          : value,
  };
}
export function incomingWins(local, remote) {
  return (
    !local ||
    remote.updated > local.updated ||
    (remote.updated === local.updated &&
      !local.dirty &&
      JSON.stringify(local.payload) !== JSON.stringify(remote.payload))
  );
}
export function pendingAfterAck(current, sent) {
  return current?.updated === sent.updated ? { ...current, dirty: 0 } : current;
}
export function wire(owner, entry) {
  const iso = (n) => new Date(n).toISOString();
  return {
    user_id: owner,
    id: entry.id,
    created_at: iso(entry.created),
    updated_at: iso(entry.updated),
    deleted_at: entry.payload === null ? iso(entry.updated) : null,
    payload: entry.payload,
  };
}
