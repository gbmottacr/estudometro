import { checked } from './account-state.js';
import { elapsedActive } from './long-session.js';
export function livePayload(active, subject, now = Date.now()) {
  const running = active && active.pauses.at(-1)?.end !== null;
  return {
    active_session_started_at: running
      ? new Date(now - elapsedActive(active, now)).toISOString()
      : null,
    active_subject_name: running ? (subject?.name?.slice(0, 40) ?? null) : null,
    active_subject_color: running ? (subject?.color ?? null) : null,
  };
}
export async function writePresence(api, owner, active, subject) {
  const payload = livePayload(active, subject);
  let query = api.from('profiles').update(payload).eq('id', owner);
  if (!active || !payload.active_session_started_at)
    query = query.not('active_session_started_at', 'is', null);
  checked(await query);
}
export function presencePublisher(api, owner) {
  let first = true,
    last,
    chain = Promise.resolve();
  return (session, subjects) => {
    if (!api || !navigator.onLine) {
      last = undefined;
      return;
    }
    const running =
      session &&
      !session.isExample &&
      !subjects.find((s) => s.id === session.subjectId)?.isExample &&
      session.pauses.at(-1)?.end !== null
        ? session
        : null;
    const key = running
      ? [running.id, running.pauses.length].join(':')
      : 'idle';
    if (first) {
      first = false;
      if (running) {
        last = key;
        return;
      }
    }
    if (key === last) return;
    last = key;
    chain = chain
      .then(() =>
        writePresence(
          api,
          owner,
          running,
          subjects.find((s) => s.id === running?.subjectId),
        ),
      )
      .catch((error) => {
        if (last === key) last = undefined;
        dispatchEvent(new CustomEvent('study-error', { detail: error }));
      });
  };
}
