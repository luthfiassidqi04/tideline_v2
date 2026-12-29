import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_NOTIFICATIONS, emptySent } from '../src/lib/notifyRules.js';
import { planNotifications, reconcileSent, WAKE_UP_DAYS_AHEAD } from '../src/lib/notifySchedule.js';
import { dayKey } from '../src/lib/time.js';

const at = (h, m = 0) => new Date(2026, 5, 10, h, m).getTime();
const nextDay = (h, m = 0) => new Date(2026, 5, 11, h, m).getTime();
const cfg = o => ({
  ...DEFAULT_NOTIFICATIONS,
  schedule: { wake: '07:00', sleep: '22:00' },
  wakeUp: { enabled: false },
  idle: { enabled: true, afterMin: 180, maxUnanswered: 3 },
  pace: { enabled: true, behindPct: 25 },
  summary: { enabled: true },
  completion: { enabled: true },
  ...o
});
const off = o => cfg({ wakeUp: { enabled: false }, idle: { enabled: false, afterMin: 180, maxUnanswered: 3 }, pace: { enabled: false, behindPct: 25 }, summary: { enabled: false }, ...o });
const st = (o = {}) => ({ target: 2500, intakeMl: 0, lastIntakeTs: null, adjustments: { exerciseMl: 0, envMl: 0 }, ...o });
const times = plan => plan.map(n => `${n.type}@${n.at}`);

test('planner reproduces the full day of idle, pace and summary rules (pause, gaps, sleep time)', () => {
  const plan = planNotifications({ now: at(7), settings: cfg(), state: st(), sent: null, nextDayTarget: 2500 });
  assert.deepEqual(times(plan), [
    `idle@${at(10)}`, `pace@${at(11)}`, `idle@${at(13)}`, `pace@${at(14)}`, `idle@${at(16)}`,
    `summary@${at(21)}`, `summary@${nextDay(21)}`
  ]);
  assert.ok(!plan.some(n => n.type === 'completion'));
});

test('planner schedules today wake-up when before wake time and 7 upcoming mornings', () => {
  const settings = off({ schedule: { wake: '06:00', sleep: '22:00' }, wakeUp: { enabled: true } });
  const plan = planNotifications({ now: at(5, 30), settings, state: st(), sent: null, nextDayTarget: 2500 });
  const wakeUps = plan.filter(n => n.type === 'wakeUp');
  assert.equal(wakeUps.length, 1 + WAKE_UP_DAYS_AHEAD);
  assert.equal(wakeUps[0].at, at(6));
  assert.equal(wakeUps[1].at, nextDay(6));

  // If user already logged before 06:00, skip today's wake-up but keep upcoming mornings
  const loggedEarly = planNotifications({
    now: at(5, 30), settings, state: st({ intakeMl: 250, lastIntakeTs: at(5, 20) }), sent: null, nextDayTarget: 2500
  });
  const wakeUpsEarly = loggedEarly.filter(n => n.type === 'wakeUp');
  assert.equal(wakeUpsEarly.length, WAKE_UP_DAYS_AHEAD);
  assert.equal(wakeUpsEarly[0].at, nextDay(6));
});

test('planner pauses idle after maxUnanswered and allows unlimited when maxUnanswered is 0', () => {
  const base = { schedule: { wake: '06:00', sleep: '22:00' }, pace: { enabled: false, behindPct: 25 }, summary: { enabled: false } };
  const paused = planNotifications({
    now: at(6), settings: cfg({ ...base, idle: { enabled: true, afterMin: 120, maxUnanswered: 2 } }),
    state: st(), sent: null, nextDayTarget: 2500
  });
  assert.deepEqual(paused.map(n => n.at), [at(8), at(10)]);

  const unlimited = planNotifications({
    now: at(6), settings: cfg({ ...base, idle: { enabled: true, afterMin: 120, maxUnanswered: 0 } }),
    state: st(), sent: null, nextDayTarget: 2500
  });
  assert.deepEqual(unlimited.map(n => n.at), [at(8), at(10), at(12), at(14), at(16), at(18), at(20)]);
});

test('idle schedule resets from the last logged intake', () => {
  const plan = planNotifications({
    now: at(9, 30), settings: cfg({ pace: { enabled: false, behindPct: 25 } }),
    state: st({ intakeMl: 250, lastIntakeTs: at(9) }), sent: null, nextDayTarget: 2500
  });
  assert.deepEqual(plan.filter(n => n.type === 'idle').map(n => n.at), [at(12), at(15), at(18)]);
  assert.ok(plan.every(n => n.at > at(9, 30)));
});

test('sleep time suppresses reminders and nothing runs past bedtime', () => {
  const plan = planNotifications({
    now: at(21, 30), settings: off({ idle: { enabled: true, afterMin: 60, maxUnanswered: 3 } }),
    state: st({ lastIntakeTs: at(21) }), sent: null, nextDayTarget: 2500
  });
  assert.deepEqual(plan, []);
});

test('invalid overnight schedule produces no reminders', () => {
  const plan = planNotifications({
    now: at(15), settings: cfg({ schedule: { wake: '14:00', sleep: '03:00' }, wakeUp: { enabled: true } }),
    state: st(), sent: null, nextDayTarget: 2500
  });
  assert.deepEqual(plan, []);
});

test('reached target skips idle and pace, and completion is never pre-scheduled', () => {
  const plan = planNotifications({
    now: at(15), settings: cfg(), state: st({ intakeMl: 2500, lastIntakeTs: at(16) }),
    sent: null, nextDayTarget: 2500
  });
  assert.ok(!plan.some(n => n.type === 'idle' || n.type === 'pace' || n.type === 'completion'));
  assert.ok(plan.some(n => n.type === 'summary' && n.at === at(21)));
});

test('next-day summary fires 1 hour before bedtime and uses baseline target', () => {
  const plan = planNotifications({
    now: at(21, 30), settings: off({ schedule: { wake: '07:00', sleep: '23:00' }, summary: { enabled: true } }),
    state: null, nextDayTarget: 2500
  });
  assert.equal(plan.length, 1);
  assert.equal(plan[0].at, nextDay(22));
  assert.equal(plan[0].type, 'summary');
  assert.match(plan[0].body, /0 mL/);
  assert.match(plan[0].body, /2[.,]500 mL/);

  const noTomorrow = planNotifications({ now: at(21, 30), settings: off({ summary: { enabled: true } }), state: null, nextDayTarget: null });
  assert.deepEqual(noTomorrow, []);
  const disabled = planNotifications({ now: at(7), settings: off(), state: st(), nextDayTarget: 2500 });
  assert.deepEqual(disabled, []);
});

test('late planner start catches up a summary still inside its window', () => {
  const plan = planNotifications({ now: at(21, 10), settings: off({ summary: { enabled: true } }), state: st(), nextDayTarget: 2500 });
  assert.equal(plan[0].type, 'summary');
  assert.equal(plan[0].at, at(21, 11));
});

test('reconcileSent advances counters, wakeUpDay and idleUnanswered for elapsed planned notifications', () => {
  const plan = planNotifications({
    now: at(5, 30), settings: cfg({ wakeUp: { enabled: true } }),
    state: st(), sent: null, nextDayTarget: 2500
  });
  const sent0 = emptySent(dayKey(at(5, 30)));
  const by14 = reconcileSent(sent0, plan, at(14, 30));
  assert.equal(by14.wakeUpDay, dayKey(at(7)));
  assert.equal(by14.idleCount, 2);
  assert.equal(by14.idleUnanswered, 2);
  assert.equal(by14.lastIdleTs, at(13));
  assert.equal(by14.paceCount, 2);
  assert.equal(by14.lastPaceTs, at(14));
  assert.equal(by14.summaryDay, null);

  const by2130 = reconcileSent(sent0, plan, at(21, 30));
  assert.equal(by2130.idleCount, 3);
  assert.equal(by2130.idleUnanswered, 3);
  assert.equal(by2130.summaryDay, dayKey(at(21)));
});

test('reconcileSent rolls over to the planned next-day wake-up and summary', () => {
  const plan = planNotifications({ now: at(7), settings: cfg({ wakeUp: { enabled: true } }), state: st(), sent: null, nextDayTarget: 2500 });
  const out = reconcileSent(emptySent(dayKey(at(7))), plan, nextDay(22));
  assert.equal(out.day, dayKey(nextDay(0)));
  assert.equal(out.idleCount, 0);
  assert.equal(out.idleUnanswered, 0);
  assert.equal(out.paceCount, 0);
  assert.equal(out.wakeUpDay, dayKey(nextDay(0)));
  assert.equal(out.summaryDay, dayKey(nextDay(0)));
});

test('reconcileSent is idempotent, ignores future entries, and preserves anchorTs reset', () => {
  const idlePlan = [
    { at: at(9), type: 'idle', anchorTs: at(7) },
    { at: at(11), type: 'idle', anchorTs: at(7) },
    { at: at(13), type: 'idle', anchorTs: at(7) }
  ];
  const sent = emptySent(dayKey(at(7)));
  const once = reconcileSent(sent, idlePlan, at(14));
  assert.equal(once.idleCount, 3);
  assert.equal(once.idleUnanswered, 3);
  assert.equal(once.idleAnchorTs, at(7));
  assert.equal(once.lastIdleTs, at(13));
  const twice = reconcileSent(once, idlePlan, at(14));
  assert.equal(twice.idleCount, 3);
  assert.equal(twice.idleUnanswered, 3);
  assert.equal(reconcileSent(sent, [{ at: at(20), type: 'idle', anchorTs: 0 }], at(14)).idleCount, 0);
});
