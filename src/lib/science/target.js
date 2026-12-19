import { computeBaseline } from './baseline.js';
import { estimateActivitySweat, estimateExposureSweat } from './sweat.js';
import { DEFAULT_CALC_PREFS, ABS_TARGET_MIN_ML, ABS_TARGET_MAX_ML } from './constants.js';

const round10 = v => Math.round(v / 10) * 10;

/** Remove time covered by `cuts` intervals from [start,end]; returns remaining length in ms. */
export function remainingMs(start, end, cuts) {
  let segs = [[start, end]];
  for (const [cs, ce] of cuts) {
    const next = [];
    for (const [s, e] of segs) {
      if (ce <= s || cs >= e) { next.push([s, e]); continue; }
      if (cs > s) next.push([s, cs]);
      if (ce < e) next.push([ce, e]);
    }
    segs = next;
  }
  return segs.reduce((t, [s, e]) => t + (e - s), 0);
}

/**
 * Compute one day's dynamic target.
 *  inputs: { profile, prefs }         (the profile/settings in force for that day)
 *  activities, exposures              (records for that day)
 * Anti-double-counting rules:
 *  1. Exercise sweat only adds what exceeds the exercise sweat already inside the baseline (allowance).
 *  2. Temperature effects on an activity are computed against 22 °C, so the reference part is not counted twice.
 *  3. Outdoor-exposure time that overlaps a logged outdoor activity is removed before estimating exposure sweat.
 *  4. Only a fraction of the extra loss is added (people replace losses across the day, partly via food and reduced urine),
 *     and all adjustments together are capped.
 */
export function computeDayTarget({ inputs, activities = [], exposures = [] }) {
  const prefs = { ...DEFAULT_CALC_PREFS, ...(inputs.prefs || {}) };
  const profile = inputs.profile;
  const base = computeBaseline(profile, prefs);
  const baselineMl = base.ml;
  if (baselineMl == null) {
    return { baselineMl: null, exerciseMl: 0, envMl: 0, targetMl: null, items: [], notes: base.notes, capped: false, baselineParts: [] };
  }
  const body = { weightKg: Number(profile.weightKg) || 70, heightCm: Number(profile.heightCm) || 170 };

  const items = [];
  let exerciseGross = 0, envGross = 0;
  for (const a of activities) {
    const s = estimateActivitySweat(a, body);
    items.push({ id: a.id, kind: 'activity', label: a.label || a.type, ...s });
    exerciseGross += s.refMl;
    envGross += s.envMl;
  }
  const outdoorCuts = activities.filter(a => a.environment === 'outdoor').map(a => [a.startTs, a.endTs]);
  for (const x of exposures) {
    if (!Number.isFinite(x.tempC)) continue;
    const effectiveMs = remainingMs(x.startTs, x.endTs, outdoorCuts);
    const e = estimateExposureSweat({ ...x, endTs: x.startTs + effectiveMs }, body);
    items.push({
      id: x.id, kind: 'exposure', label: 'Time outdoors', source: 'modelled', confidence: 'population model (low)',
      sweatMl: e.extraMl, refMl: 0, envMl: e.extraMl, rateLh: e.extraLh, flags: e.flags,
      explain: `${e.hours.toFixed(1)} h outdoors at ${x.tempC}°C (overlap with logged outdoor activity removed): ~${e.extraLh.toFixed(2)} L/h above a 22 °C day.`
    });
    envGross += e.extraMl;
  }

  const allowance = base.exerciseAllowanceMl;
  const exerciseNet = Math.max(0, exerciseGross - allowance);
  const frac = prefs.addFraction;
  let exerciseAdd = exerciseNet * frac;
  let envAdd = envGross * frac;
  let capped = false;
  const total = exerciseAdd + envAdd;
  if (total > prefs.maxExtraMl) {
    const k = prefs.maxExtraMl / total;
    exerciseAdd *= k; envAdd *= k; capped = true;
  }
  const exerciseMl = round10(exerciseAdd);
  const envMl = round10(envAdd);
  let targetMl = baselineMl + exerciseMl + envMl;
  targetMl = Math.min(ABS_TARGET_MAX_ML, Math.max(ABS_TARGET_MIN_ML, targetMl));

  return {
    baselineMl, exerciseMl, envMl, targetMl, items, capped,
    exerciseGrossMl: Math.round(exerciseGross), envGrossMl: Math.round(envGross),
    allowanceMl: allowance, addFraction: frac,
    baselineParts: base.parts, notes: base.notes
  };
}
