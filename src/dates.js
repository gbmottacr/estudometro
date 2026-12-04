// Limites exclusivos: a meia-noite pertence ao dia que começa.
export function startOfDay(time) {
  const day = new Date(time);
  day.setHours(0, 0, 0, 0);
  return day.getTime();
}

export function endOfDay(time) {
  const day = new Date(startOfDay(time));
  day.setDate(day.getDate() + 1);
  day.setHours(0, 0, 0, 0);
  return day.getTime();
}

export function startOfWeek(time, firstDay = 1) {
  if (!Number.isInteger(firstDay) || firstDay < 0 || firstDay > 6)
    throw new RangeError('Primeiro dia inválido (0 = domingo, 6 = sábado).');
  const day = new Date(startOfDay(time));
  day.setDate(day.getDate() - (day.getDay() - firstDay + 7) % 7);
  return startOfDay(day);
}

export function activeIntervals(session, end = session.end) {
  if (!Number.isFinite(end) || end < session.start)
    throw new RangeError('Fim da sessão inválido.');
  const intervals = [];
  let cursor = session.start;
  for (const pause of session.pauses) {
    const resume = pause.end ?? end;
    if (pause.start < cursor || resume < pause.start || resume > end)
      throw new RangeError('Pausas fora de ordem ou do intervalo.');
    if (cursor < pause.start) intervals.push([cursor, pause.start]);
    cursor = resume;
  }
  if (cursor < end) intervals.push([cursor, end]);
  return intervals;
}

export function splitByLocalDay(session, end = session.end) {
  const days = new Map();
  for (const [from, to] of activeIntervals(session, end)) {
    let cursor = from;
    while (cursor < to) {
      const day = startOfDay(cursor);
      const limit = Math.min(to, endOfDay(cursor));
      days.set(day, (days.get(day) ?? 0) + limit - cursor);
      cursor = limit;
    }
  }
  return Array.from(days, ([day, duration]) => ({day, duration}));
}
