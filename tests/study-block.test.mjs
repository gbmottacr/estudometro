import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  blockTime,
  pauseAtDeadline,
  periodMetrics,
} from '../src/study-block.js';
import { livePayload } from '../src/presence.js';
test('Regressivo congela na pausa e desconta o tempo parado após retomar', () => {
  const session = {
    mode: 'countdown',
    targetDurationMs: 60000,
    start: 10000,
    pauses: [{ start: 30000, end: null }],
  };
  assert.equal(blockTime(session, 80000).remaining, 40000);
  assert.equal(
    livePayload(session, null, 80000).active_session_started_at,
    null,
  );
  session.pauses[0].end = 90000;
  assert.equal(blockTime(session, 120000).remaining, 10000);
  assert.equal(
    Date.parse(
      livePayload(session, { name: 'Física' }, 120000)
        .active_session_started_at,
    ),
    70000,
  );
  assert.equal(pauseAtDeadline(session, 129999), false);
  assert.equal(pauseAtDeadline(session, 130000), true);
  assert.equal(blockTime(session, 190000).remaining, 0);
});
test('Reabertura depois do zero pausa no prazo exato uma única vez', () => {
  const s = {
    mode: 'countdown',
    targetDurationMs: 60000,
    start: 10000,
    pauses: [],
  };
  assert.equal(pauseAtDeadline(s, 900000), true);
  assert.equal(s.pauses[0].start, 70000);
  assert.equal(pauseAtDeadline(s, 910000), false);
  assert.equal(blockTime({ ...s, mode: 'free' }, 920000), null);
});
test('Comparação considera dias sem estudo, virada de mês e distribuição do período', () => {
  const days = {
    '2026-02-01': 60000,
    '2026-01-31': 120000,
    '2026-01-12': 90000,
  };
  const data = { end_day: '2026-02-01', days, subjects: [{ name: 'A', days }] };
  assert.equal(periodMetrics(data, 1).total, 60000);
  const week = periodMetrics(data, 7);
  assert.equal(week.active, 2);
  assert.equal(week.average, 180000 / 7);
  assert.equal(week.subjects[0].ms, 180000);
  assert.equal(periodMetrics(data, 30).total, 270000);
  assert.deepEqual(periodMetrics({ ...data, subjects: null }, 1).subjects, []);
});
