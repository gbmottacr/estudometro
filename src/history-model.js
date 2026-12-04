import {complete, draft} from './model.js';
import {splitByLocalDay, startOfDay} from './dates.js';

export function recordedSession({subjectId, start, end, focus, note}, original, now = Date.now()) {
  if (!subjectId) throw Error('Selecione uma matéria.');
  if (![start, end].every(Number.isSafeInteger) || end <= start)
    throw Error('O fim precisa ser posterior ao início.');
  if (end > now) throw Error('A sessão precisa ter terminado até agora.');
  const base = original ?? {...draft(subjectId, start), createdAt: now};
  const shift = start - base.start;
  const pauses = base.pauses.map(p => ({start: p.start + shift, end: p.end + shift}));
  if (pauses.some(p => p.end > end)) throw Error('O fim escolhido corta uma pausa registrada. Ajuste o horário final.');
  const session = complete({...base, start, subjectId, pauses}, end, focus, note);
  if (!session.duration) throw Error('A duração ativa precisa ser maior que zero.');
  return session;
}

export function dailySummary(sessions, today) {
  const days = new Map(), scores = [];
  let count = 0;
  for (const s of sessions) {
    const parts = splitByLocalDay(s);
    for (const p of parts) days.set(p.day, (days.get(p.day) ?? 0) + p.duration);
    if (parts.some(p => p.day === today) || (!s.duration && startOfDay(s.start) === today)) {
      count++;
      if (s.focus) scores.push(s.focus);
    }
  }
  return {days, scores, count};
}
