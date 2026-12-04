import { elapsedActive } from './long-session.js';

export function blockTime(session, now) {
  if (
    session?.mode !== 'countdown' ||
    !Number.isSafeInteger(session.targetDurationMs) ||
    session.targetDurationMs <= 0
  )
    return null;
  const elapsed = elapsedActive(
    session,
    Math.max(
      now,
      session.start,
      session.pauses.at(-1)?.end ?? session.pauses.at(-1)?.start ?? 0,
    ),
  );
  const remaining = session.targetDurationMs - elapsed;
  return {
    remaining: Math.max(0, remaining),
    deadline:
      remaining <= 0 && session.pauses.at(-1)?.end !== null
        ? now + remaining
        : null,
  };
}
export function pauseAtDeadline(session, now) {
  const deadline = blockTime(session, now)?.deadline;
  if (deadline == null) return false;
  session.pauses.push({ start: deadline, end: null });
  session.blockDone = true;
  session.updatedAt = now;
  return true;
}
export function periodMetrics(data, days) {
  const end = Date.parse(data.end_day + 'T12:00:00Z'),
    dates = Array.from({ length: days }, (_, i) =>
      new Date(end - i * 86400000).toISOString().slice(0, 10),
    );
  const sum = (values) =>
    dates.reduce((total, key) => total + (Number(values?.[key]) || 0), 0);
  const total = sum(data.days);
  return {
    total,
    average: total / days,
    active: dates.filter((d) => data.days[d] > 0).length,
    subjects: (data.subjects || [])
      .map((row) => ({
        ...row,
        ms: row.days ? sum(row.days) : days === 30 ? row.ms : 0,
      }))
      .filter((row) => row.ms > 0)
      .sort((a, b) => b.ms - a.ms),
  };
}
