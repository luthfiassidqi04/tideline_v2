import { useState } from 'react';
import { useApp } from '../lib/store.jsx';
import ProfileForm, { profileErrors, toProfile, toDraft } from '../components/ProfileForm.jsx';
import { DEFAULT_PROFILE } from '../lib/repo.js';
import { computeBaseline, isAdult } from '../lib/science/baseline.js';
import { ABS_TARGET_MIN_ML, ABS_TARGET_MAX_ML } from '../lib/science/constants.js';
import { IDrop, IInfo } from '../components/Icons.jsx';

export default function Onboarding() {
  const { saveProfile, saveSettings, settings } = useApp();
  const [draft, setDraft] = useState(toDraft(DEFAULT_PROFILE));
  const [errors, setErrors] = useState({});
  const [custom, setCustom] = useState('');
  const [busy, setBusy] = useState(false);
  const prof = Object.keys(profileErrors(draft)).length === 0 ? toProfile(draft) : null;
  const minor = prof && !isAdult(prof);

  async function start() {
    const e = profileErrors(draft); setErrors(e);
    if (Object.keys(e).length) return;
    const p = toProfile(draft);
    let calc = settings.calc;
    if (!isAdult(p) || custom) {
      const v = Number(custom);
      if (!(v >= ABS_TARGET_MIN_ML && v <= ABS_TARGET_MAX_ML)) { setErrors({ custom: `Enter a target between ${ABS_TARGET_MIN_ML} and ${ABS_TARGET_MAX_ML} mL.` }); return; }
      calc = { ...calc, customBaselineMl: v };
    }
    setBusy(true);
    await saveSettings({ calc, onboarded: true });
    await saveProfile(p, 'Day started');
    setBusy(false);
  }
  return (
    <div className="shell">
      <header className="welcome">
        <IDrop width="40" height="40" style={{ color: 'var(--series-1)' }} />
        <h1 style={{ marginTop: 10 }}>Tideline</h1>
        <p>Log the water in what you drink and eat. Your daily target moves with your activity, and shows you why.</p>
      </header>
      <div className="screen" style={{ marginTop: 12 }}>
        <section className="card">
          <h2 style={{ marginBottom: 12 }}>A few details for your starting target</h2>
          <ProfileForm draft={draft} setDraft={setDraft} errors={errors} calc={settings.calc} />
          <details className="more" style={{ marginTop: 12 }} open={minor}>
            <summary>Set my own starting target instead</summary>
            <div className="field" style={{ marginTop: 8 }}><label htmlFor="ct">Daily water</label>
              <div className="input-affix"><input id="ct" className="input num" inputMode="numeric" value={custom} onChange={e => setCustom(e.target.value.replace(/\D/g, ''))} placeholder="e.g. 2200" /><span>mL</span></div>
              {errors.custom && <span className="err">{errors.custom}</span>}
            </div>
          </details>
        </section>
        <div className="callout"><IInfo /><div>
          <b>Private by design.</b> Everything stays on this device, nothing is uploaded, and there's no account. It works offline once installed. We only ask for what the estimate needs — never health conditions, medication or symptoms.
        </div></div>
        <p className="tiny">Targets are estimates for general wellbeing, not medical advice or a medical device. Needs differ between people. If you have a medical condition or fluid advice from a clinician, follow that instead.</p>
        <button className="btn primary block" disabled={busy} onClick={start}>Start tracking</button>
      </div>
    </div>
  );
}
