import { useState } from 'react';
import { Sheet, useApp } from '../lib/store.jsx';
import { fromLocalInput, toLocalInput } from '../lib/time.js';

export default function IntakeSheet({ rec, onClose }) {
  const { settings, logIntake, editIntake, removeIntake, toast, undoIntake } = useApp();
  const [ml, setMl] = useState(rec ? String(rec.ml) : '');
  const [when, setWhen] = useState(toLocalInput(rec ? rec.ts : Date.now()));
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const amount = Number(ml);

  async function save() {
    // keep the exact original timestamp unless the user actually changed the time
    const ts = rec && when === toLocalInput(rec.ts) ? rec.ts : fromLocalInput(when);
    if (!Number.isFinite(amount) || amount < 1 || amount > 10000) return setErr('Enter an amount between 1 and 10,000 mL.');
    if (ts == null) return setErr('Choose a valid date and time.');
    if (ts > Date.now() + 5 * 60000) return setErr("That time is in the future. Entries record what you've already had.");
    setBusy(true);
    try {
      if (rec) { await editIntake(rec.id, { ml: amount, ts }); toast('Entry updated'); onClose(); }
      else {
        const r = await logIntake(amount, ts);
        if (r) { toast(`Added ${r.ml.toLocaleString()} mL`, { label: 'Undo', run: () => undoIntake(r) }); onClose(); }
      }
    } catch (e) { setErr(e.message); } finally { setBusy(false); }
  }
  const step = d => setMl(String(Math.max(0, Math.round((amount || 0) + d))));

  return (
    <Sheet title={rec ? 'Edit entry' : 'Add water'} onClose={onClose}>
      <p className="muted small">Enter the water in anything you had — water, coffee, tea, milk, juice, soup, fruit. You don't need to say what it was; every entry counts the same.</p>
      <div className="field">
        <label htmlFor="ml">Amount</label>
        <div className="row">
          <button className="icon-btn" onClick={() => step(-50)} aria-label="Subtract 50 millilitres">−</button>
          <div className="input-affix grow">
            <input id="ml" className="input num" inputMode="numeric" pattern="[0-9]*" autoFocus={!rec} value={ml} placeholder="250"
              onChange={e => { setMl(e.target.value.replace(/[^0-9]/g, '')); setErr(''); }} onKeyDown={e => e.key === 'Enter' && save()} />
            <span>mL</span>
          </div>
          <button className="icon-btn" onClick={() => step(50)} aria-label="Add 50 millilitres">+</button>
        </div>
      </div>
      <div className="chips" role="group" aria-label="Common amounts">
        {settings.quickAmounts.map(a => <button key={a} className="chip" aria-pressed={amount === a} onClick={() => { setMl(String(a)); setErr(''); }}>{a} mL</button>)}
      </div>
      <div className="field">
        <label htmlFor="when">Time</label>
        <input id="when" className="input" type="datetime-local" value={when} max={toLocalInput(Date.now() + 5 * 60000)} onChange={e => setWhen(e.target.value)} />
        <span className="hint">Defaults to now. Change it to record something you forgot to log.</span>
      </div>
      {err && <p className="err" role="alert" style={{ color: 'var(--danger)', fontWeight: 600 }}>{err}</p>}
      <div className="row">
        {rec && <button className="btn danger" onClick={async () => { await removeIntake(rec.id); onClose(); }}>Delete</button>}
        <button className="btn primary grow" disabled={busy} onClick={save}>{rec ? 'Save changes' : amount ? `Add ${amount.toLocaleString()} mL` : 'Add'}</button>
      </div>
    </Sheet>
  );
}
