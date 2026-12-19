import {
  EFSA_AI_ML, EFSA_AI_ML_UNSPECIFIED, REF_WEIGHT_KG, SIZE_EXPONENT, SIZE_FACTOR_MIN, SIZE_FACTOR_MAX,
  ACTIVITY_LEVELS, EXERCISE_SWEAT_IN_REFERENCE_ML, TYPICAL_SESSION_SWEAT_ML, MAX_SESSIONS_PER_WEEK,
  DEFAULT_CALC_PREFS, ABS_TARGET_MIN_ML, ABS_TARGET_MAX_ML
} from './constants.js';

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const round = (v, step) => Math.round(v / step) * step;

export function isAdult(profile) { return Number(profile?.age) >= 18; }

/**
 * Baseline daily TOTAL water target (drinks + water in food), the same basis as the app's intake log.
 * Returns { ml, calculated, parts[], notes[], usesReference } — `parts` is a transparent breakdown.
 */
export function computeBaseline(profile, prefsIn = {}) {
  const prefs = { ...DEFAULT_CALC_PREFS, ...prefsIn };
  const notes = [];
  const parts = [];

  if (prefs.customBaselineMl != null && Number.isFinite(prefs.customBaselineMl)) {
    const ml = clamp(Math.round(prefs.customBaselineMl), ABS_TARGET_MIN_ML, ABS_TARGET_MAX_ML);
    return {
      ml, calculated: false, usesReference: false,
      exerciseAllowanceMl: allowanceFrom(profile, prefs, 0),
      parts: [{ id: 'custom', label: 'Target you set', ml, kind: 'user' }],
      notes: ['You set this baseline yourself, so no reference value is applied.']
    };
  }
  if (!isAdult(profile)) {
    return { ml: null, calculated: false, usesReference: false, exerciseAllowanceMl: 0, parts: [],
      notes: ['The adult reference values do not apply under 18. Please set your own target (ideally with a parent, carer or health professional).'] };
  }

  const sex = profile.sex === 'female' || profile.sex === 'male' ? profile.sex : 'unspecified';
  const ref = sex === 'unspecified' ? EFSA_AI_ML_UNSPECIFIED : EFSA_AI_ML[sex];
  parts.push({ id: 'reference', label: sex === 'unspecified' ? 'EFSA adult reference (average of both)' : `EFSA adult reference (${sex})`, ml: ref, kind: 'reference' });

  let sizeAdj = 0;
  if (prefs.scaleBySize && Number(profile.weightKg) > 0) {
    const f = clamp(Math.pow(profile.weightKg / REF_WEIGHT_KG[sex], SIZE_EXPONENT), SIZE_FACTOR_MIN, SIZE_FACTOR_MAX);
    sizeAdj = Math.round(ref * (f - 1));
    if (sizeAdj !== 0) parts.push({ id: 'size', label: `Body size (${profile.weightKg} kg vs ~${REF_WEIGHT_KG[sex]} kg reference)`, ml: sizeAdj, kind: 'assumption' });
  }

  const level = ACTIVITY_LEVELS.find(l => l.id === profile.activityLevel) || ACTIVITY_LEVELS[1];
  if (level.addMl) parts.push({ id: 'daily', label: `Daily-life activity: ${level.label.toLowerCase()}`, ml: level.addMl, kind: 'assumption' });

  const sessions = clamp(Number(profile.sessionsPerWeek) || 0, 0, MAX_SESSIONS_PER_WEEK);
  const habitualDaily = (sessions / 7) * TYPICAL_SESSION_SWEAT_ML;
  const exAdd = Math.max(0, Math.round(habitualDaily - EXERCISE_SWEAT_IN_REFERENCE_ML));
  if (exAdd > 0) parts.push({ id: 'habit', label: `Regular exercise (${sessions} sessions/week)`, ml: exAdd, kind: 'assumption' });

  const raw = parts.reduce((s, p) => s + p.ml, 0);
  const ml = clamp(round(raw, 50), ABS_TARGET_MIN_ML, ABS_TARGET_MAX_ML);
  if (ml !== raw) parts.push({ id: 'round', label: 'Rounded to the nearest 50 mL', ml: ml - raw, kind: 'rounding' });

  notes.push('Reference values describe total water from drinks and food for healthy adults at moderate temperatures. They are population estimates, not personal requirements.');
  return { ml, calculated: true, usesReference: true, exerciseAllowanceMl: allowanceFrom(profile, prefs, exAdd, habitualDaily), parts, notes };
}

// Exercise sweat treated as "already in the baseline" — logged sessions only add what exceeds this.
function allowanceFrom(profile, prefs, exAdd, habitualDaily) {
  if (prefs.exerciseAllowanceMl != null) return Math.max(0, Math.round(prefs.exerciseAllowanceMl));
  const sessions = clamp(Number(profile?.sessionsPerWeek) || 0, 0, MAX_SESSIONS_PER_WEEK);
  const hd = habitualDaily != null ? habitualDaily : (sessions / 7) * TYPICAL_SESSION_SWEAT_ML;
  return Math.round(Math.max(EXERCISE_SWEAT_IN_REFERENCE_ML, hd));
}
