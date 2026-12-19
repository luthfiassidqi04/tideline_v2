// Pure validation/sanitising of backup files. No browser APIs, so it is unit-tested in Node.
export const BACKUP_APP = 'tideline';
export const BACKUP_FORMAT = 1;
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
const MIN_TS = Date.UTC(2000, 0, 1), MAX_TS = Date.UTC(2100, 0, 1);
const INTENSITIES = ['light', 'moderate', 'vigorous'];
const ENVS = ['indoor', 'outdoor'];
const num = (v) => typeof v === 'number' && Number.isFinite(v);
const optNum = (v, lo, hi) => v == null || (num(v) && v >= lo && v <= hi);
const isStr = (v, max = 200) => typeof v === 'string' && v.length <= max;

export const MAX_RECORDS = 400000;

const checkers = {
  intakes: r => isStr(r.id, 80) && num(r.ts) && r.ts >= MIN_TS && r.ts <= MAX_TS && DAY_RE.test(r.day) && num(r.ml) && r.ml >= 1 && r.ml <= 10000,
  activities: r => isStr(r.id, 80) && DAY_RE.test(r.day) && num(r.startTs) && num(r.endTs) && r.startTs >= MIN_TS && r.endTs <= MAX_TS &&
    r.endTs > r.startTs && r.endTs - r.startTs <= 24 * 3600000 && isStr(r.type, 40) && INTENSITIES.includes(r.intensity) && ENVS.includes(r.environment) &&
    optNum(r.tempC, -50, 70) && optNum(r.rh, 0, 100) && optNum(r.customMet, 0.5, 25) &&
    (r.measured == null || (typeof r.measured === 'object' && optNum(r.measured.preKg, 20, 400) && optNum(r.measured.postKg, 20, 400) &&
      optNum(r.measured.fluidMl, 0, 20000) && optNum(r.measured.urineMl, 0, 20000))) &&
    (r.estimate == null || (typeof r.estimate === 'object' && optNum(r.estimate.totalMl, 0, 20000) && optNum(r.estimate.rateLh, 0, 5))),
  exposures: r => isStr(r.id, 80) && DAY_RE.test(r.day) && num(r.startTs) && num(r.endTs) && r.endTs > r.startTs && r.endTs - r.startTs <= 24 * 3600000 &&
    r.startTs >= MIN_TS && r.endTs <= MAX_TS && num(r.tempC) && r.tempC >= -50 && r.tempC <= 70 && optNum(r.rh, 0, 100),
  snapshots: r => DAY_RE.test(r.day) && num(r.targetMl) && r.targetMl >= 300 && r.targetMl <= 10000 && num(r.baselineMl) &&
    r.inputs && typeof r.inputs === 'object' && r.inputs.profile && typeof r.inputs.profile === 'object',
  targetLog: r => isStr(r.id, 80) && num(r.ts) && DAY_RE.test(r.day) && num(r.targetMl)
};

export function validateProfile(p) {
  return p && typeof p === 'object' && num(p.age) && p.age >= 0 && p.age <= 120 && num(p.weightKg) && p.weightKg >= 20 && p.weightKg <= 400 &&
    num(p.heightCm) && p.heightCm >= 80 && p.heightCm <= 250;
}

export function buildBackup({ profile, settings, intakes, activities, exposures, snapshots, targetLog }, now = Date.now()) {
  return {
    app: BACKUP_APP, format: BACKUP_FORMAT, exportedAt: new Date(now).toISOString(),
    note: 'Tideline backup. Contains your personal records; keep it private.',
    data: { profile, settings, intakes, activities, exposures, snapshots, targetLog }
  };
}

/** Returns { ok, errors[], warnings[], data, counts }. Never throws on bad input. */
export function validateBackup(obj) {
  const errors = [], warnings = [];
  if (!obj || typeof obj !== 'object') return { ok: false, errors: ['This is not a Tideline backup (the file is not a JSON object).'], warnings, data: null, counts: {} };
  if (obj.app !== BACKUP_APP) errors.push('This file was not created by Tideline.');
  if (obj.format !== BACKUP_FORMAT) errors.push(`Unsupported backup format${obj.format != null ? ` (${obj.format})` : ''}. This version reads format ${BACKUP_FORMAT}.`);
  const d = obj.data;
  if (!d || typeof d !== 'object') errors.push('The backup has no data section.');
  if (errors.length) return { ok: false, errors, warnings, data: null, counts: {} };

  const out = { profile: null, settings: null };
  const counts = {};
  let total = 0;
  for (const store of Object.keys(checkers)) {
    const arr = Array.isArray(d[store]) ? d[store] : [];
    if (d[store] != null && !Array.isArray(d[store])) errors.push(`"${store}" must be a list.`);
    total += arr.length;
    if (total > MAX_RECORDS) { errors.push('The backup contains too many records.'); break; }
    const key = store === 'snapshots' ? 'day' : 'id';
    const seen = new Set(); const good = []; let bad = 0;
    for (const r of arr) {
      if (r && typeof r === 'object' && checkers[store](r) && !seen.has(r[key])) { seen.add(r[key]); good.push(r); } else bad++;
    }
    if (bad) (store === 'intakes' || store === 'snapshots' ? errors : warnings).push(`${bad} invalid or duplicate ${store} record${bad > 1 ? 's' : ''} ${store === 'intakes' || store === 'snapshots' ? 'found — the file may be damaged or edited' : 'will be skipped'}.`);
    out[store] = good; counts[store] = good.length;
  }
  if (d.profile != null) {
    if (validateProfile(d.profile)) out.profile = d.profile; else errors.push('The profile in this backup has values outside the allowed ranges.');
  }
  if (d.settings != null && typeof d.settings === 'object' && !Array.isArray(d.settings)) out.settings = d.settings;
  else if (d.settings != null) errors.push('The settings section is not valid.');
  return { ok: errors.length === 0, errors, warnings, data: errors.length ? null : out, counts };
}
