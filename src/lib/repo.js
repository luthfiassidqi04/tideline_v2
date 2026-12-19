import * as db from './db.js';
import { computeDayTarget } from './science/target.js';
import { DEFAULT_CALC_PREFS } from './science/constants.js';
import { DEFAULT_NOTIFICATIONS } from './notifyRules.js';
import { dayKey, dayStart, addDays, dayRange } from './time.js';
import { buildBackup } from './exportImport.js';

export const DEFAULT_PROFILE = { sex: 'unspecified', age: 30, weightKg: 70, heightCm: 170, activityLevel: 'light', sessionsPerWeek: 2, workEnv: 'indoor' };
export const DEFAULT_SETTINGS = {
  onboarded: false, theme: 'system', quickAmounts: [150, 250, 330, 500],
  calc: { ...DEFAULT_CALC_PREFS }, notifications: DEFAULT_NOTIFICATIONS, lastExportAt: null
};
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`);

function mergeSettings(s = {}) {
  return {
    ...DEFAULT_SETTINGS, ...s,
    calc: { ...DEFAULT_CALC_PREFS, ...(s.calc || {}) },
    notifications: {
      idle: { ...DEFAULT_NOTIFICATIONS.idle, ...(s.notifications?.idle || {}) },
      pace: { ...DEFAULT_NOTIFICATIONS.pace, ...(s.notifications?.pace || {}) },
      summary: { ...DEFAULT_NOTIFICATIONS.summary, ...(s.notifications?.summary || {}) },
      completion: { ...DEFAULT_NOTIFICATIONS.completion, ...(s.notifications?.completion || {}) },
      quiet: { ...DEFAULT_NOTIFICATIONS.quiet, ...(s.notifications?.quiet || {}) }
    },
    quickAmounts: Array.isArray(s.quickAmounts) && s.quickAmounts.length ? s.quickAmounts : DEFAULT_SETTINGS.quickAmounts
  };
}

export async function loadProfile() { return (await db.getMeta('profile'))?.value || null; }
export async function loadSettings() { return mergeSettings((await db.getMeta('settings'))?.value); }

// ---------- target engine glue ----------
const slimItem = i => ({ id: i.id, kind: i.kind, label: i.label, source: i.source, confidence: i.confidence, sweatMl: i.sweatMl, refMl: i.refMl, envMl: i.envMl, rateLh: i.rateLh, flags: i.flags, explain: i.explain });

/** Recompute and store one day's target. Past days keep the profile/settings snapshot that was in force. */
export async function recomputeDay(day, reason, now = Date.now()) {
  const [profile, settings, prev, acts, exps] = await Promise.all([
    loadProfile(), loadSettings(), db.get('snapshots', day), db.byDay('activities', day), db.byDay('exposures', day)
  ]);
  if (!profile) return null;
  const today = dayKey(now);
  const useStored = prev && day < today;
  const inputs = useStored ? prev.inputs : { profile, prefs: settings.calc };
  const res = computeDayTarget({ inputs, activities: acts.sort((a, b) => a.startTs - b.startTs), exposures: exps });
  if (res.targetMl == null) return prev || null;
  const next = {
    day, inputs, baselineMl: res.baselineMl, exerciseMl: res.exerciseMl, envMl: res.envMl, targetMl: res.targetMl,
    items: res.items.map(slimItem), capped: res.capped, allowanceMl: res.allowanceMl, addFraction: res.addFraction,
    baselineParts: res.baselineParts, exerciseGrossMl: res.exerciseGrossMl, envGrossMl: res.envGrossMl,
    updatedAt: now, finalized: day < today, inputsFromCurrent: prev ? !!prev.inputsFromCurrent : day < today
  };
  await db.put('snapshots', next);
  if (!prev || prev.targetMl !== next.targetMl) {
    await db.put('targetLog', {
      id: uid(), ts: now, day, targetMl: next.targetMl, prevMl: prev ? prev.targetMl : null,
      deltaMl: prev ? next.targetMl - prev.targetMl : null, reason: reason || (prev ? 'Target recalculated' : 'Day started')
    });
  }
  return next;
}
export async function ensureToday(now = Date.now()) {
  const day = dayKey(now);
  const snap = await db.get('snapshots', day);
  return snap ? snap : recomputeDay(day, 'Day started', now);
}
async function ensureSnapshot(day, now) { if (!(await db.get('snapshots', day))) await recomputeDay(day, 'Day started', now); }

// ---------- profile & settings ----------
export async function saveProfile(profile, reason = 'Profile updated') {
  await db.setMeta('profile', profile);
  await recomputeDay(dayKey(Date.now()), reason);
}
export async function saveSettings(patch, { recalc = false, reason = 'Calculation settings changed' } = {}) {
  const cur = await loadSettings();
  const next = mergeSettings({ ...cur, ...patch });
  await db.setMeta('settings', next);
  if (recalc) await recomputeDay(dayKey(Date.now()), reason);
  return next;
}

// ---------- intake ----------
export function validateIntakeMl(ml) { return Number.isFinite(ml) && ml >= 1 && ml <= 10000; }
export async function addIntake({ ml, ts = Date.now() }) {
  if (!validateIntakeMl(ml)) throw new Error('Enter an amount between 1 and 10,000 mL.');
  const rec = { id: uid(), ts, day: dayKey(ts), ml: Math.round(ml), createdAt: Date.now() };
  await db.put('intakes', rec);
  await ensureSnapshot(rec.day, Date.now());
  return rec;
}
export async function updateIntake(id, { ml, ts }) {
  const cur = await db.get('intakes', id);
  if (!cur) throw new Error('Entry not found.');
  if (!validateIntakeMl(ml)) throw new Error('Enter an amount between 1 and 10,000 mL.');
  const next = { ...cur, ml: Math.round(ml), ts, day: dayKey(ts), updatedAt: Date.now() };
  await db.put('intakes', next);
  await ensureSnapshot(next.day, Date.now());
  return next;
}
export async function deleteIntake(id) { const cur = await db.get('intakes', id); await db.del('intakes', id); return cur; }
export async function restoreIntake(rec) { await db.put('intakes', rec); await ensureSnapshot(rec.day, Date.now()); }

// ---------- activities & exposures ----------
function activityLabel(a) { return a.label || a.type; }
function validateActivity(a) {
  if (!(a.endTs > a.startTs)) throw new Error('The end time must be after the start time.');
  if (a.endTs - a.startTs > 24 * 3600000) throw new Error('An activity cannot be longer than 24 hours.');
  if (a.measured && Number.isFinite(a.measured.preKg) && Number.isFinite(a.measured.postKg) && a.measured.postKg > a.measured.preKg + 0.5)
    throw new Error('Post-exercise weight is higher than pre-exercise weight. Check the two weights.');
}
export async function saveActivity(input) {
  validateActivity(input);
  const prev = input.id ? await db.get('activities', input.id) : null;
  const rec = { ...input, id: input.id || uid(), day: dayKey(input.startTs), createdAt: prev?.createdAt || Date.now(), updatedAt: Date.now() };
  await db.put('activities', rec);
  const mins = Math.round((rec.endTs - rec.startTs) / 60000);
  if (prev && prev.day !== rec.day) await recomputeDay(prev.day, `Moved ${activityLabel(prev)} to another day`);
  await recomputeDay(rec.day, `${prev ? 'Edited' : 'Added'} ${activityLabel(rec)} (${mins} min)`);
  return rec;
}
export async function deleteActivity(id) {
  const cur = await db.get('activities', id);
  if (!cur) return null;
  await db.del('activities', id);
  await recomputeDay(cur.day, `Removed ${activityLabel(cur)}`);
  return cur;
}
export async function saveExposure(input) {
  if (!(input.endTs > input.startTs)) throw new Error('The end time must be after the start time.');
  if (!Number.isFinite(input.tempC)) throw new Error('Enter the temperature outdoors.');
  const prev = input.id ? await db.get('exposures', input.id) : null;
  const rec = { ...input, id: input.id || uid(), day: dayKey(input.startTs), createdAt: prev?.createdAt || Date.now(), updatedAt: Date.now() };
  await db.put('exposures', rec);
  if (prev && prev.day !== rec.day) await recomputeDay(prev.day, 'Moved outdoor time to another day');
  await recomputeDay(rec.day, `${prev ? 'Edited' : 'Added'} time outdoors`);
  return rec;
}
export async function deleteExposure(id) {
  const cur = await db.get('exposures', id);
  if (!cur) return null;
  await db.del('exposures', id);
  await recomputeDay(cur.day, 'Removed time outdoors');
  return cur;
}

// ---------- queries ----------
export async function dayDetail(day) {
  const [snapshot, intakes, activities, exposures, log] = await Promise.all([
    db.get('snapshots', day), db.byDay('intakes', day), db.byDay('activities', day), db.byDay('exposures', day), db.byDay('targetLog', day)
  ]);
  intakes.sort((a, b) => b.ts - a.ts);
  activities.sort((a, b) => a.startTs - b.startTs);
  exposures.sort((a, b) => a.startTs - b.startTs);
  log.sort((a, b) => a.ts - b.ts);
  const intakeMl = intakes.reduce((s, r) => s + r.ml, 0);
  return { day, snapshot, intakes, activities, exposures, log, intakeMl };
}

/** One row per day in [from,to]: intake, that day's own final target, completion % (null when nothing was logged). */
export async function dailySeries(from, to) {
  const [snaps, intakes] = await Promise.all([db.snapshotsRange(from, to), db.byDayRange('intakes', from, to)]);
  const sBy = new Map(snaps.map(s => [s.day, s]));
  const iBy = new Map();
  for (const r of intakes) { const c = iBy.get(r.day) || { ml: 0, n: 0 }; c.ml += r.ml; c.n += 1; iBy.set(r.day, c); }
  return dayRange(from, to).map(day => {
    const s = sBy.get(day), i = iBy.get(day);
    const intakeMl = i?.ml || 0, targetMl = s?.targetMl ?? null;
    const hasData = !!i && !!s;
    return {
      day, intakeMl, targetMl, entries: i?.n || 0, hasData,
      pct: hasData && targetMl ? (intakeMl / targetMl) * 100 : null,
      remainingMl: hasData && targetMl ? Math.max(0, targetMl - intakeMl) : null,
      baselineMl: s?.baselineMl ?? null, exerciseMl: s?.exerciseMl ?? 0, envMl: s?.envMl ?? 0
    };
  });
}
export async function firstDataDay() {
  const all = await db.getAll('intakes');
  if (!all.length) return null;
  return all.reduce((m, r) => (r.day < m ? r.day : m), all[0].day);
}

/** History list across record types between two days (inclusive), newest first. */
export async function historyRecords(from, to) {
  const [intakes, acts, exps, log] = await Promise.all([
    db.byDayRange('intakes', from, to), db.byDayRange('activities', from, to), db.byDayRange('exposures', from, to), db.byDayRange('targetLog', from, to)
  ]);
  const rows = [
    ...intakes.map(r => ({ type: 'intake', id: r.id, day: r.day, ts: r.ts, rec: r })),
    ...acts.map(r => ({ type: 'activity', id: r.id, day: r.day, ts: r.startTs, rec: r })),
    ...exps.map(r => ({ type: 'exposure', id: r.id, day: r.day, ts: r.startTs, rec: r })),
    ...log.map(r => ({ type: 'target', id: r.id, day: r.day, ts: r.ts, rec: r }))
  ];
  rows.sort((a, b) => b.ts - a.ts);
  return rows;
}

// ---------- backup ----------
export async function exportAll() {
  const [profile, settings, intakes, activities, exposures, snapshots, targetLog] = await Promise.all([
    loadProfile(), loadSettings(), db.getAll('intakes'), db.getAll('activities'), db.getAll('exposures'), db.getAll('snapshots'), db.getAll('targetLog')
  ]);
  return buildBackup({ profile, settings, intakes, activities, exposures, snapshots, targetLog });
}
export async function markExported() { await saveSettings({ lastExportAt: Date.now() }); }

/** mode: 'merge' (existing records win on conflicts) | 'replace' */
export async function importBackup(data, mode) {
  if (mode === 'replace') {
    await db.replaceAll({
      meta: [
        ...(data.profile ? [{ key: 'profile', value: data.profile, rev: 1 }] : []),
        ...(data.settings ? [{ key: 'settings', value: mergeSettings(data.settings), rev: 1 }] : [])
      ],
      intakes: data.intakes, activities: data.activities, exposures: data.exposures, snapshots: data.snapshots, targetLog: data.targetLog
    });
    await recomputeDay(dayKey(Date.now()), 'Backup restored');
    return { added: sumCounts(data), skipped: 0 };
  }
  const have = {};
  for (const s of ['intakes', 'activities', 'exposures', 'targetLog']) have[s] = new Set((await db.getAll(s)).map(r => r.id));
  const haveSnap = new Set((await db.getAll('snapshots')).map(r => r.day));
  const touched = new Set(); let added = 0, skipped = 0;
  for (const s of ['intakes', 'activities', 'exposures', 'targetLog']) {
    const fresh = data[s].filter(r => !have[s].has(r.id));
    skipped += data[s].length - fresh.length; added += fresh.length;
    await db.putMany(s, fresh);
    if (s !== 'targetLog') fresh.forEach(r => touched.add(r.day));
  }
  const snaps = data.snapshots.filter(r => !haveSnap.has(r.day));
  await db.putMany('snapshots', snaps); added += snaps.length; skipped += data.snapshots.length - snaps.length;
  if (!(await loadProfile()) && data.profile) await db.setMeta('profile', data.profile);
  if (!(await db.getMeta('settings')) && data.settings) await db.setMeta('settings', mergeSettings(data.settings));
  for (const day of touched) if (haveSnap.has(day)) await recomputeDay(day, 'Backup merged');
  return { added, skipped };
}
const sumCounts = d => ['intakes', 'activities', 'exposures', 'snapshots', 'targetLog'].reduce((s, k) => s + d[k].length, 0);

export async function wipeEverything() { await db.clearStores(); }
export { dayKey, dayStart, addDays };
