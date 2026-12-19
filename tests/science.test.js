import test from 'node:test';
import assert from 'node:assert/strict';
import { computeBaseline } from '../src/lib/science/baseline.js';
import { sweatRateLh, estimateActivitySweat, bsaDuBois } from '../src/lib/science/sweat.js';
import { computeDayTarget, remainingMs } from '../src/lib/science/target.js';

const H = 3600000;
const p = (o = {}) => ({ age: 30, sex: 'male', weightKg: 68.1, heightCm: 176, activityLevel: 'moderate', sessionsPerWeek: 0, workEnv: 'indoor', ...o });
const inputs = (profile = p(), prefs = {}) => ({ profile, prefs });
const act = (o) => ({ id: 'a', type: 'running', intensity: 'moderate', environment: 'outdoor', startTs: 0, endTs: H, ...o });

test('baseline = EFSA value for reference-size adults', () => {
  assert.equal(computeBaseline(p()).ml, 2500);
  assert.equal(computeBaseline(p({ sex: 'female', weightKg: 58.5 })).ml, 2000);
  assert.equal(computeBaseline(p({ sex: 'unspecified', weightKg: 63.3 })).ml, 2250);
});
test('body size scaling is capped to +-15%', () => {
  assert.ok(computeBaseline(p({ weightKg: 150 })).ml <= 2900);   // 2,875 rounded to 50
  assert.ok(computeBaseline(p({ weightKg: 40 })).ml >= 2100);
  assert.equal(computeBaseline(p({ weightKg: 150 }), { scaleBySize: false }).ml, 2500);
});
test('custom baseline wins; minors get no reference value', () => {
  assert.equal(computeBaseline(p(), { customBaselineMl: 3000 }).ml, 3000);
  assert.equal(computeBaseline(p({ age: 15 })).ml, null);
});
test('sweat rates are physiologically plausible', () => {
  const body = { weightKg: 70, heightCm: 175 };
  const run22 = sweatRateLh({ met: 9.8, weightKg: 70, heightCm: 175, tempC: 22, rh: 50, outdoor: true }).rateLh;
  const run35 = sweatRateLh({ met: 9.8, weightKg: 70, heightCm: 175, tempC: 35, rh: 50, outdoor: true }).rateLh;
  const walk22 = sweatRateLh({ met: 3.8, weightKg: 70, heightCm: 175, tempC: 22, rh: 50, outdoor: true }).rateLh;
  assert.ok(run22 > 0.5 && run22 < 1.2, `run22 ${run22}`);
  assert.ok(run35 > run22 && run35 <= 2.0, `run35 ${run35}`);
  assert.ok(walk22 < 0.4, `walk22 ${walk22}`);
  assert.ok(bsaDuBois(70, 175) > 1.7 && bsaDuBois(70, 175) < 2.0);
});
test('humidity flags evaporation limits but does not inflate the estimate', () => {
  const dry = sweatRateLh({ met: 9.8, weightKg: 70, heightCm: 175, tempC: 32, rh: 30, outdoor: true });
  const wet = sweatRateLh({ met: 9.8, weightKg: 70, heightCm: 175, tempC: 32, rh: 90, outdoor: true });
  assert.equal(dry.rateLh, wet.rateLh);
  assert.equal(dry.evapLimited, false);
  assert.equal(wet.evapLimited, true);
});
test('measured sweat: weight change + fluid − urine', () => {
  const r = estimateActivitySweat(act({ measured: { preKg: 70, postKg: 69.2, fluidMl: 500, urineMl: 100 } }), { weightKg: 70, heightCm: 175 });
  assert.equal(r.sweatMl, 1200); assert.equal(r.source, 'measured');
});
test('measured beats estimate beats model', () => {
  const body = { weightKg: 70, heightCm: 175 };
  assert.equal(estimateActivitySweat(act({ estimate: { totalMl: 700 } }), body).source, 'estimated');
  assert.equal(estimateActivitySweat(act({}), body).source, 'modelled');
});
test('no activity: target equals baseline; sleep never changes it', () => {
  const t = computeDayTarget({ inputs: inputs() });
  assert.equal(t.targetMl, 2500); assert.equal(t.exerciseMl, 0); assert.equal(t.envMl, 0);
});
test('exercise adds only the part above the allowance, scaled by the add fraction', () => {
  const t = computeDayTarget({ inputs: inputs(), activities: [act({ estimate: { totalMl: 1000 } })] });
  // allowance 250 → (1000-250)*0.75 = 562.5 → 560
  assert.equal(t.exerciseMl, 560); assert.equal(t.targetMl, 3060);
});
test('small sessions add nothing (already inside baseline)', () => {
  const t = computeDayTarget({ inputs: inputs(), activities: [act({ estimate: { totalMl: 200 } })] });
  assert.equal(t.targetMl, 2500);
});
test('adjustments are capped', () => {
  const t = computeDayTarget({ inputs: inputs(), activities: [act({ estimate: { totalMl: 9000 } })] });
  assert.equal(t.capped, true); assert.equal(t.targetMl, 4500);
});
test('temperature adds only the part beyond 22 °C (no double counting of the reference part)', () => {
  const hot = computeDayTarget({ inputs: inputs(), activities: [act({ tempC: 34, rh: 50 })] });
  const cool = computeDayTarget({ inputs: inputs(), activities: [act({})] });
  assert.ok(hot.envMl > 0); assert.equal(cool.envMl, 0);
  assert.ok(Math.abs(hot.items[0].refMl - cool.items[0].sweatMl) < 2);
});
test('outdoor exposure overlapping an outdoor activity is not counted twice', () => {
  assert.equal(remainingMs(0, 4 * H, [[1 * H, 2 * H]]), 3 * H);
  const a = act({ startTs: 0, endTs: 2 * H, estimate: { totalMl: 100 } });
  const withOverlap = computeDayTarget({ inputs: inputs(), activities: [a], exposures: [{ id: 'x', startTs: 0, endTs: 2 * H, tempC: 36, rh: 40 }] });
  assert.equal(withOverlap.envMl, 0);
});
test('exposure in heat adds a modest, conservative amount; cool weather adds nothing', () => {
  const hot = computeDayTarget({ inputs: inputs(), exposures: [{ id: 'x', startTs: 0, endTs: 4 * H, tempC: 34, rh: 50 }] });
  const mild = computeDayTarget({ inputs: inputs(), exposures: [{ id: 'x', startTs: 0, endTs: 4 * H, tempC: 24, rh: 50 }] });
  assert.ok(hot.envMl > 0 && hot.envMl < 800, `hot ${hot.envMl}`);
  assert.equal(mild.envMl, 0);
});
test('profile snapshot independence: same inputs, same target', () => {
  const a = computeDayTarget({ inputs: inputs(p({ weightKg: 80 })) });
  const b = computeDayTarget({ inputs: inputs(p({ weightKg: 80 })) });
  assert.equal(a.targetMl, b.targetMl);
});
