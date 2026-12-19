import { ACTIVITY_LEVELS, WORK_ENVIRONMENTS, ABS_TARGET_MIN_ML, ABS_TARGET_MAX_ML } from '../lib/science/constants.js';
import { computeBaseline, isAdult } from '../lib/science/baseline.js';

const num = (v, lo, hi) => { const n = Number(v); return Number.isFinite(n) && n >= lo && n <= hi ? n : null; };

export function profileErrors(d) {
  const e = {};
  if (num(d.age, 5, 110) == null) e.age = 'Enter your age (5–110).';
  if (num(d.weightKg, 20, 300) == null) e.weightKg = 'Enter your weight in kg (20–300).';
  if (num(d.heightCm, 100, 230) == null) e.heightCm = 'Enter your height in cm (100–230).';
  return e;
}
export const toProfile = d => ({ sex: d.sex, age: Number(d.age), weightKg: Number(d.weightKg), heightCm: Number(d.heightCm), activityLevel: d.activityLevel, sessionsPerWeek: Number(d.sessionsPerWeek), workEnv: d.workEnv });
export const toDraft = p => ({ ...p, age: String(p.age), weightKg: String(p.weightKg), heightCm: String(p.heightCm) });

export default function ProfileForm({ draft, setDraft, errors = {}, calc }) {
  const set = (k, v) => setDraft(d => ({ ...d, [k]: v }));
  const valid = Object.keys(profileErrors(draft)).length === 0;
  const prof = valid ? toProfile(draft) : null;
  const base = prof ? computeBaseline(prof, calc) : null;
  return (
    <div className="stack">
      <div className="field"><span className="label">Sex used for the reference value</span>
        <div className="seg" role="group">
          {[['female', 'Female'], ['male', 'Male'], ['unspecified', 'Prefer not to say']].map(([id, l]) => <button key={id} aria-pressed={draft.sex === id} onClick={() => set('sex', id)}>{l}</button>)}
        </div>
        <span className="hint">Published reference values differ by sex. "Prefer not to say" uses the average.</span>
      </div>
      <div className="grid3">
        <div className="field"><label htmlFor="pa">Age</label><input id="pa" className="input num" inputMode="numeric" value={draft.age} onChange={e => set('age', e.target.value.replace(/\D/g, ''))} />{errors.age && <span className="err">{errors.age}</span>}</div>
        <div className="field"><label htmlFor="pw">Weight (kg)</label><input id="pw" className="input num" inputMode="decimal" value={draft.weightKg} onChange={e => set('weightKg', e.target.value.replace(',', '.'))} />{errors.weightKg && <span className="err">{errors.weightKg}</span>}</div>
        <div className="field"><label htmlFor="ph">Height (cm)</label><input id="ph" className="input num" inputMode="numeric" value={draft.heightCm} onChange={e => set('heightCm', e.target.value.replace(/\D/g, ''))} />{errors.heightCm && <span className="err">{errors.heightCm}</span>}</div>
      </div>
      <div className="field"><span className="label">Daily activity, outside planned exercise</span>
        <div className="chips" role="group">{ACTIVITY_LEVELS.map(l => <button key={l.id} className="chip" aria-pressed={draft.activityLevel === l.id} onClick={() => set('activityLevel', l.id)}>{l.label}</button>)}</div>
        <span className="hint">{ACTIVITY_LEVELS.find(l => l.id === draft.activityLevel)?.hint}</span>
      </div>
      <div className="field"><label htmlFor="ps">Exercise sessions in a typical week: <b className="num">{draft.sessionsPerWeek}</b></label>
        <input id="ps" type="range" min="0" max="7" step="1" value={draft.sessionsPerWeek} onChange={e => set('sessionsPerWeek', Number(e.target.value))} />
      </div>
      <div className="field"><span className="label">Where you spend your day</span>
        <div className="seg" role="group">{WORK_ENVIRONMENTS.map(w => <button key={w.id} aria-pressed={draft.workEnv === w.id} onClick={() => set('workEnv', w.id)}>{w.label}</button>)}</div>
        <span className="hint">Heat is handled when you log time outdoors, so this doesn't change your baseline.</span>
      </div>
      {prof && !isAdult(prof) && <div className="callout warn">The adult reference values don't apply under 18. Please choose your own starting target below, ideally with a parent, carer or health professional.</div>}
      {base?.ml != null && (
        <div className="preview-target" role="status" aria-live="polite">
          <span className="small muted">Estimated daily water, from drinks and food</span>
          <b className="num">{base.ml.toLocaleString()} mL</b>
          <span className="small muted">A starting estimate, not a prescription.</span>
        </div>
      )}
    </div>
  );
}
export { ABS_TARGET_MIN_ML, ABS_TARGET_MAX_ML };
