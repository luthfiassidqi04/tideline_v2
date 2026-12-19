import test from 'node:test';
import assert from 'node:assert/strict';
import { aggregate, summarize, hourlySeries, weekKey } from '../src/lib/analytics.js';
import { dayStart } from '../src/lib/time.js';

const row = (day, intakeMl, targetMl, hasData = true) => ({ day, intakeMl, targetMl, hasData, pct: hasData ? intakeMl / targetMl * 100 : null, remainingMl: hasData ? Math.max(0, targetMl - intakeMl) : null });

test('each day is compared with its OWN target, never today\'s', () => {
  const rows = [row('2026-03-02', 2000, 2000), row('2026-03-03', 1500, 3000)]; // 100% and 50%
  const [g] = aggregate(rows, weekKey);
  assert.equal(g.pct, 75);                 // mean of daily percentages
  assert.equal(g.targetMl, 2500);
});
test('days with nothing logged are excluded, not counted as 0%', () => {
  const rows = [row('2026-03-02', 2000, 2000), row('2026-03-03', 0, 2000, false)];
  const [g] = aggregate(rows, weekKey);
  assert.equal(g.days, 1); assert.equal(g.pct, 100);
});
test('summary: reached days, streak, low days, trend', () => {
  const rows = Array.from({ length: 8 }, (_, i) => row(`2026-03-0${i + 1}`, i < 4 ? 1000 : 2200, 2000));
  const s = summarize(rows);
  assert.equal(s.reached, 4); assert.equal(s.best, 4); assert.equal(s.lowDays.length, 3);   // shows the three lowest
  assert.ok(s.trend.delta > 0);
});
test('hourly series: cumulative, per-hour, and the target as it changed during the day', () => {
  const day = '2026-03-02', t0 = dayStart(day);
  const detail = {
    day, snapshot: { targetMl: 2750 },
    intakes: [{ ts: t0 + 8 * 3600000, ml: 300 }, { ts: t0 + 8.5 * 3600000, ml: 200 }, { ts: t0 + 13 * 3600000, ml: 500 }],
    log: [{ ts: t0 + 7 * 3600000, targetMl: 2500, prevMl: null }, { ts: t0 + 12 * 3600000, targetMl: 2750, prevMl: 2500 }]
  };
  const h = hourlySeries(detail, t0 + 86400000 + 1000);
  assert.equal(h.perHour[8], 500); assert.equal(h.cumulative[23], 1000);
  assert.equal(h.target[9], 2500); assert.equal(h.target[12], 2750);
});
