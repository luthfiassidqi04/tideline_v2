import test from 'node:test';
import assert from 'node:assert/strict';
import { validateBackup, buildBackup } from '../src/lib/exportImport.js';
import { evaluate, emptySent, DEFAULT_NOTIFICATIONS } from '../src/lib/notifyRules.js';
import { dayKey } from '../src/lib/time.js';

const good = () => buildBackup({
  profile: { sex: 'male', age: 30, weightKg: 70, heightCm: 175 },
  settings: {},
  intakes: [{ id: 'i1', ts: Date.UTC(2026, 5, 1, 8), day: '2026-06-01', ml: 250 }],
  activities: [{ id: 'a1', day: '2026-06-01', startTs: Date.UTC(2026, 5, 1, 7), endTs: Date.UTC(2026, 5, 1, 8), type: 'running', intensity: 'moderate', environment: 'outdoor' }],
  exposures: [], snapshots: [{ day: '2026-06-01', targetMl: 2500, baselineMl: 2500, inputs: { profile: {}, prefs: {} } }], targetLog: []
});

test('a valid backup round-trips through validation', () => {
  const v = validateBackup(JSON.parse(JSON.stringify(good())));
  assert.equal(v.ok, true); assert.equal(v.counts.intakes, 1);
});
test('rejects foreign, wrong-version and damaged files', () => {
  assert.equal(validateBackup(null).ok, false);
  assert.equal(validateBackup({ app: 'other', format: 1, data: {} }).ok, false);
  assert.equal(validateBackup({ app: 'tideline', format: 99, data: {} }).ok, false);
  const bad = good(); bad.data.intakes[0].ml = -5;
  const v = validateBackup(bad);
  assert.equal(v.ok, false); assert.match(v.errors.join(' '), /intakes/);
});
test('skips invalid activities with a warning rather than importing them', () => {
  const b = good(); b.data.activities[0].endTs = b.data.activities[0].startTs - 1;
  const v = validateBackup(b);
  assert.equal(v.ok, true); assert.equal(v.counts.activities, 0); assert.ok(v.warnings.length);
});
test('implausible profile is rejected', () => {
  const b = good(); b.data.profile.weightKg = 5000;
  assert.equal(validateBackup(b).ok, false);
});

// ---- notification rules ----
const at = (h, m = 0) => new Date(2026, 5, 10, h, m).getTime();
const cfg = o => ({ ...DEFAULT_NOTIFICATIONS, idle: { enabled: true, afterMin: 180 }, pace: { enabled: true, behindPct: 25 }, summary: { enabled: true, time: '21:00' }, completion: { enabled: true }, ...o });
const st = (o = {}) => ({ target: 2500, intakeMl: 0, lastIntakeTs: null, adjustments: { exerciseMl: 0, envMl: 0 }, ...o });

test('idle reminder: fires once per interval, never at night, never twice in a row', () => {
  let sent = emptySent(dayKey(at(12)));
  let r = evaluate({ now: at(12), settings: cfg(), state: st({ lastIntakeTs: at(8) }), sent });
  assert.ok(r.notifications.some(n => n.type === 'idle'));
  sent = r.sent;
  r = evaluate({ now: at(12, 30), settings: cfg(), state: st({ lastIntakeTs: at(8) }), sent });
  assert.ok(!r.notifications.some(n => n.type === 'idle'));
  r = evaluate({ now: at(23), settings: cfg(), state: st({ lastIntakeTs: at(8) }), sent: emptySent(dayKey(at(23))) });
  assert.equal(r.notifications.length, 0);
});
test('idle reminder resets when the user logs water', () => {
  const sent = emptySent(dayKey(at(12)));
  const r = evaluate({ now: at(12), settings: cfg(), state: st({ lastIntakeTs: at(11) }), sent });
  assert.ok(!r.notifications.some(n => n.type === 'idle'));
});
test('pace reminder uses the current (dynamic) target and avoids pressure wording', () => {
  const sent = emptySent(dayKey(at(15)));
  const r = evaluate({ now: at(15), settings: cfg({ idle: { enabled: false, afterMin: 180 } }), state: st({ intakeMl: 300, target: 3000, lastIntakeTs: at(14) }), sent });
  const n = r.notifications.find(x => x.type === 'pace');
  assert.ok(n); assert.match(n.body, /no need to catch up/i);
  const ok = evaluate({ now: at(15), settings: cfg({ idle: { enabled: false, afterMin: 180 } }), state: st({ intakeMl: 1500, target: 3000, lastIntakeTs: at(14) }), sent });
  assert.ok(!ok.notifications.some(x => x.type === 'pace'));
});
test('daily summary is sent once, and not hours late', () => {
  const day = dayKey(at(21));
  const s = st({ intakeMl: 2000, adjustments: { exerciseMl: 300, envMl: 0 } });
  let r = evaluate({ now: at(21, 5), settings: cfg(), state: s, sent: emptySent(day) });
  const sum = r.notifications.find(n => n.type === 'summary');
  assert.ok(sum); assert.match(sum.body, /2[.,]000 mL/); assert.match(sum.body, /300 mL/);
  r = evaluate({ now: at(21, 30), settings: cfg(), state: s, sent: r.sent });
  assert.ok(!r.notifications.some(n => n.type === 'summary'));
  r = evaluate({ now: at(23, 50), settings: cfg(), state: s, sent: emptySent(day) });
  assert.ok(!r.notifications.some(n => n.type === 'summary'));
});
test('completion fires once; fires again only if the target was raised by 250 mL+ and then reached', () => {
  const day = dayKey(at(18));
  let r = evaluate({ now: at(18), settings: cfg(), state: st({ intakeMl: 2500 }), sent: emptySent(day), events: ['intake'] });
  assert.equal(r.notifications.filter(n => n.type === 'completion').length, 1);
  r = evaluate({ now: at(18, 5), settings: cfg(), state: st({ intakeMl: 2600 }), sent: r.sent, events: ['intake'] });
  assert.equal(r.notifications.length, 0);
  r = evaluate({ now: at(19), settings: cfg(), state: st({ intakeMl: 3000, target: 3000 }), sent: r.sent, events: ['intake'] });
  assert.equal(r.notifications.filter(n => n.type === 'completion').length, 1);
  r = evaluate({ now: at(20), settings: cfg(), state: st({ intakeMl: 4000, target: 3600 }), sent: r.sent, events: ['intake'] });
  assert.equal(r.notifications.length, 0);   // max two per day
});
test('disabled types never fire', () => {
  const off = cfg({ idle: { enabled: false, afterMin: 60 }, pace: { enabled: false, behindPct: 25 }, summary: { enabled: false, time: '21:00' }, completion: { enabled: false } });
  const r = evaluate({ now: at(21, 5), settings: off, state: st({ intakeMl: 2500 }), sent: emptySent(dayKey(at(21))), events: ['tick', 'intake'] });
  assert.equal(r.notifications.length, 0);
});
