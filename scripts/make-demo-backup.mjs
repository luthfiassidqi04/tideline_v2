// Dev tool: writes a realistic demo backup (default 120 days) to test charts and the import flow.
// Usage: node scripts/make-demo-backup.mjs [days] [outfile]
import { writeFileSync } from 'node:fs';
import { buildBackup, validateBackup } from '../src/lib/exportImport.js';
import { computeDayTarget } from '../src/lib/science/target.js';
import { dayKey, dayStart, addDays } from '../src/lib/time.js';

const days = Number(process.argv[2] || 120), out = process.argv[3] || 'demo-backup.json';
let seed = 42; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const profile = { sex: 'female', age: 34, weightKg: 62, heightCm: 165, activityLevel: 'light', sessionsPerWeek: 3, workEnv: 'indoor' };
const inputs = { profile, prefs: { scaleBySize: true, customBaselineMl: null, addFraction: 0.75, maxExtraMl: 2000, exerciseAllowanceMl: null } };
const today = dayKey(Date.now());
const intakes = [], activities = [], snapshots = [], targetLog = [];
let n = 0; const id = p => `${p}-${++n}`;
for (let i = days; i >= 1; i--) {
  const day = addDays(today, -i), t0 = dayStart(day);
  if (rnd() < 0.08) continue;                       // some days nothing logged
  const acts = [];
  if (rnd() < 0.4) {
    const type = ['running', 'cycling', 'walking', 'tennis', 'gym'][Math.floor(rnd() * 5)];
    const start = t0 + (17 + rnd() * 2) * 3600000, dur = (30 + Math.floor(rnd() * 5) * 15) * 60000;
    const a = { id: id('a'), day, type, label: type, intensity: ['light', 'moderate', 'vigorous'][Math.floor(rnd() * 3)], environment: rnd() < 0.6 ? 'outdoor' : 'indoor', startTs: start, endTs: start + dur, tempC: rnd() < 0.5 ? 24 + Math.round(rnd() * 10) : null, rh: 60 };
    acts.push(a); activities.push(a);
  }
  const r = computeDayTarget({ inputs, activities: acts, exposures: [] });
  const quality = 0.55 + rnd() * 0.65 + (i < 30 ? 0.08 : 0);     // gentle improvement lately
  const total = r.targetMl * quality; const k = 4 + Math.floor(rnd() * 4);
  for (let j = 0; j < k; j++) intakes.push({ id: id('i'), day, ts: t0 + (7.5 + (j / k) * 14 + rnd()) * 3600000, ml: Math.round(total / k / 10) * 10, createdAt: t0 });
  snapshots.push({ day, inputs, baselineMl: r.baselineMl, exerciseMl: r.exerciseMl, envMl: r.envMl, targetMl: r.targetMl, items: [], capped: r.capped, allowanceMl: r.allowanceMl, addFraction: r.addFraction, baselineParts: r.baselineParts, exerciseGrossMl: r.exerciseGrossMl, envGrossMl: r.envGrossMl, updatedAt: t0 + 86400000, finalized: true });
  targetLog.push({ id: id('l'), ts: t0 + 6 * 3600000, day, targetMl: r.baselineMl, prevMl: null, deltaMl: null, reason: 'Day started' });
  if (r.targetMl !== r.baselineMl) targetLog.push({ id: id('l'), ts: acts[0].endTs, day, targetMl: r.targetMl, prevMl: r.baselineMl, deltaMl: r.targetMl - r.baselineMl, reason: `Added ${acts[0].label} (${Math.round((acts[0].endTs - acts[0].startTs) / 60000)} min)` });
}
const backup = buildBackup({ profile, settings: { onboarded: true }, intakes, activities, exposures: [], snapshots, targetLog });
const v = validateBackup(JSON.parse(JSON.stringify(backup)));
if (!v.ok) { console.error(v.errors); process.exit(1); }
writeFileSync(out, JSON.stringify(backup));
console.log(`wrote ${out}: ${intakes.length} drinks, ${activities.length} activities, ${snapshots.length} days`, v.warnings);
