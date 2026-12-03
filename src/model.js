import {activeIntervals} from './dates.js';

export function subject(name, color, icon) {
  if (!name.trim() || !/^#[0-9a-f]{6}$/i.test(color) || !icon.trim())
    throw new Error('Informe nome, cor hexadecimal e ícone.');
  const now = Date.now();
  return {id: crypto.randomUUID(), name: name.trim(), color, icon,
    archived: false, createdAt: now, updatedAt: now};
}

export function draft(subjectId, start = Date.now()) {
  if (!subjectId || !Number.isSafeInteger(start)) throw new Error('Início inválido.');
  return {id: crypto.randomUUID(), subjectId, start, end: null, pauses: [],
    duration: null, focus: null, note: '', isExample: false, createdAt: start, updatedAt: start};
}

export function complete(session, end, focus, note = '') {
  if (!(focus === null || (Number.isInteger(focus) && focus >= 1 && focus <= 5)))
    throw new RangeError('Foco deve estar entre 1 e 5.');
  const pauses = session.pauses.map(p => ({start: p.start, end: p.end ?? end}));
  const result = {...session, end, pauses, focus, note, updatedAt: Date.now()};
  result.duration = activeIntervals(result).reduce((total, [a,b]) => total + b - a, 0);
  return result;
}
