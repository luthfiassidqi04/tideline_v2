import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_NOTIFICATIONS, emptySent } from '../src/lib/notifyRules.js';
import { planNotifications, reconcileSent } from '../src/lib/notifySchedule.js';
import { dayKey } from '../src/lib/time.js';

const at = (h, m = 0) => new Date(2026, 5, 10, h, m).getTime();
const nextDay = (h, m = 0) => new Date(2026, 5, 11, h, m).getTime();
const cfg = o => ({ ...DEFAULT_NOTIFICATIONS, idle: { enabled: true, afterMin: 180 }, pace: { enabled: true, behindPct: 25 }, summary: { enabled: true, time: '21:00' }, completion: { enabled: true }, ...o });
const off = o => cfg({ idle: { enabled: false, afterMin: 180 }, pace: { enabled: false, behindPct: 25 }, summary: { enabled: false, time: '21:00' }, ...o });
const st = (o = {}) => ({ target: 2500, intakeMl: 0, lastIntakeTs: null, adjustments: { exerciseMl: 0, envMl: 0 }, ...o });
const times = plan => plan.map(n => `${n.type}@${n.at}`);

test('planner reproduces the full day of idle, pace and summary rules (caps, gaps, quiet hours)', () => {
  const plan = planNotifications({ now: at(7), settings: cfg(), state: st(), sent: null, nextDayTarget: 2500 });
  assert.deepEqual(times(plan), [
    `idle@${at(10)}`, `pace@${at(11)}`, `idle@${at(13)}`, `pace@${at(14)}`, `idle@${at(16)}`,
    `summary@${at(21)}`, `summary@${nextDay(21)}`
  ]);
  assert.ok(!plan.some(n => n.type === 'completion'));
});

test('idle schedule resets from the last logged intake', () => {
  const plan = planNotifications({
    now: at(9, 30), settings: cfg({ pace: { enabled: false, behindPct: 25 } }),
    state: st({ intakeMl: 250, lastIntakeTs: at(9) }), sent: null, nextDayTarget: 2500
  });
  assert.deepEqual(plan.filter(n => n.type === 'idle').map(n => n.at), [at(12), at(15), at(18)]);
  assert.ok(plan.every(n => n.at > at(9, 30)));
});

test('quiet hours suppress reminders and nothing runs past bedtime', () => {
  const plan = planNotifications({
    now: at(21, 30), settings: off({ idle: { enabled: true, afterMin: 60 }, summary: { enabled: false, time: '21:00' } }),
    state: st({ lastIntakeTs: at(21) }), sent: null, nextDayTarget: 2500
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

test('next-day summary uses baseline target and can be disabled or omitted', () => {
  const plan = planNotifications({ now: at(21, 30), settings: off({ summary: { enabled: true, time: '21:00' } }), state: null, nextDayTarget: 2500 });
  assert.equal(plan.length, 1);
  assert.equal(plan[0].at, nextDay(21));
  assert.equal(plan[0].type, 'summary');
  assert.match(plan[0].body, /0 mL/);
  assert.match(plan[0].body, /2[.,]500 mL/);

  const noTomorrow = planNotifications({ now: at(21, 30), settings: off({ summary: { enabled: true, time: '21:00' } }), state: null, nextDayTarget: null });
  assert.deepEqual(noTomorrow, []);
  const disabled = planNotifications({ now: at(7), settings: off(), state: st(), nextDayTarget: 2500 });
  assert.deepEqual(disabled, []);
});

test('late planner start catches up a summary still inside its window', () => {
  const plan = planNotifications({ now: at(21, 10), settings: off({ summary: { enabled: true, time: '21:00' } }), state: st(), nextDayTarget: 2500 });
  assert.equal(plan[0].type, 'summary');
  assert.equal(plan[0].at, at(21, 11));
});

test('reconcileSent advances counters for elapsed planned notifications', () => {
  const plan = planNotifications({ now: at(7), settings: cfg(), state: st(), sent: null, nextDayTarget: 2500 });
  const sent0 = emptySent(dayKey(at(7)));
  const by14 = reconcileSent(sent0, plan, at(14, 30));
  assert.equal(by14.idleCount, 2);
  assert.equal(by14.lastIdleTs, at(13));
  assert.equal(by14.paceCount, 2);
  assert.equal(by14.lastPaceTs, at(14));
  assert.equal(by14.summaryDay, null);

  const by2130 = reconcileSent(sent0, plan, at(21, 30));
  assert.equal(by2130.idleCount, 3);
  assert.equal(by2130.summaryDay, dayKey(at(21)));
});

test('reconcileSent rolls over to the planned next-day summary', () => {
  const plan = planNotifications({ now: at(7), settings: cfg(), state: st(), sent: null, nextDayTarget: 2500 });
  const out = reconcileSent(emptySent(dayKey(at(7))), plan, nextDay(22));
  assert.equal(out.day, dayKey(nextDay(0)));
  assert.equal(out.idleCount, 0);
  assert.equal(out.paceCount, 0);
  assert.equal(out.summaryDay, dayKey(nextDay(0)));
});

test('reconcileSent respects daily caps, ignores future entries, and is idempotent', () => {
  const fiveIdle = [9, 10, 11, 12, 13].map(h => ({ at: at(h), type: 'idle' }));
  const sent = emptySent(dayKey(at(7)));
  const once = reconcileSent(sent, fiveIdle, at(14));
  assert.equal(once.idleCount, 3);
  assert.equal(once.lastIdleTs, at(11));
  const twice = reconcileSent(once, fiveIdle, at(14));
  assert.equal(twice.idleCount, 3);
  assert.equal(reconcileSent(sent, [{ at: at(20), type: 'idle' }], at(14)).idleCount, 0);
});
