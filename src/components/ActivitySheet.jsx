import { useEffect, useMemo, useState } from 'react';
import { Sheet, useApp } from '../lib/store.jsx';
import { ACTIVITY_TYPES, INTENSITIES, REFERENCE_CONDITIONS } from '../lib/science/constants.js';
import { estimateActivitySweat, estimateExposureSweat, durationMin } from '../lib/science/sweat.js';
import { computeDayTarget } from '../lib/science/target.js';
import { dayDetail } from '../lib/repo.js';
import { dayKey, fromLocalInput, toLocalInput, fmtDay } from '../lib/time.js';
import { IWarn, IInfo } from './Icons.jsx';

const numOrNull = s => (s === '' || s == null || !Number.isFinite(Number(s)) ? null : Number(s));
const round5 = ms => Math.round(ms / 300000) * 300000;

export function SourceBadge({ source }) {
  if (source === 'measured') return <span className="badge measured">Measured</span>;
  if (source === 'estimated') return <span className="badge est">Your estimate</span>;
  return <span className="badge model">Population model</span>;
}

/** Shared live preview: what does this record do to that day's target? */
function useTargetPreview(day, build, profile, settings) {
  const [out, setOut] = useState(null);
  const draft = build();
  const key = JSON.stringify(draft);
  useEffect(() => {
    let live = true;
    const t = setTimeout(async () => {
      if (!draft || draft.error || !profile) { setOut(null); return; }
      const d = await dayDetail(day);
      const inputs = d.snapshot && day < dayKey(Date.now()) ? d.snapshot.inputs : { profile, prefs: settings.calc };
      const others = (draft.kind === 'activity' ? d.activities : d.exposures).filter(r => r.id !== draft.rec.id);
      const mk = extra => computeDayTarget({
        inputs,
        activities: draft.kind === 'activity' ? [...d.activities.filter(r => r.id !== draft.rec.id), ...extra] : d.activities,
        exposures: draft.kind === 'exposure' ? [...others, ...extra] : d.exposures
      });
      const without = mk([]), withIt = mk([draft.rec]);
      if (live) setOut({ without, withIt, item: withIt.items.find(i => i.id === draft.rec.id) });
    }, 150);
    return () => { live = false; clearTimeout(t); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, day, profile, settings.calc]);
  return out;
}

function Effect({ out, dayLabel }) {
  if (!out) return null;
  const { without, withIt, item } = out;
  const delta = withIt.targetMl - without.targetMl;
  const flags = item?.flags || [];
  return (
    <div className="stack-s">
      <div className="callout" role="status"><IInfo /><div>
        <div><b>Estimated sweat loss: about {item ? item.sweatMl.toLocaleString() : 0} mL</b> {item && <SourceBadge source={item.source} />}</div>
        {item && <div className="small muted" style={{ marginTop: 2 }}>{item.explain}</div>}
        <div style={{ marginTop: 6 }}>
          {delta > 0
            ? <>Adds <b>{delta.toLocaleString()} mL</b> to {dayLabel} target ({without.targetMl.toLocaleString()} → {withIt.targetMl.toLocaleString()} mL).</>
            : <>No change to {dayLabel} target — this is within the exercise sweat already allowed for in your baseline (≈ {withIt.allowanceMl} mL).</>}
          {withIt.capped && <> The daily adjustment limit applies.</>}
        </div>
      </div></div>
      {flags.includes('evaporationLimited') && <div className="callout warn"><IWarn /><div>Hot, humid conditions can stop sweat from evaporating, so this estimate may be low and the effort harder than it feels. Take it easy, and weigh yourself before and after for a measured value.</div></div>}
      {flags.includes('noTemperature') && <p className="tiny">No temperature entered, so a mild {REFERENCE_CONDITIONS.tempC} °C day is assumed. Add the temperature if it was hot or cold.</p>}
      <p className="tiny">You don't have to replace this all at once. Drink to thirst and with meals; forcing fluids isn't helpful.</p>
    </div>
  );
}

export function ActivitySheet({ rec, onClose, defaultDay }) {
  const { profile, settings, saveActivity, removeActivity, toast } = useApp();
  const now = round5(Date.now());
  const base = defaultDay && defaultDay !== dayKey(Date.now()) ? new Date(`${defaultDay}T18:00:00`).getTime() : now;
  const [type, setType] = useState(rec?.type || 'running');
  const [label, setLabel] = useState(rec?.type === 'custom' ? rec.label || '' : '');
  const [customMet, setCustomMet] = useState(rec?.customMet != null ? String(rec.customMet) : '');
  const [intensity, setIntensity] = useState(rec?.intensity || 'moderate');
  const [env, setEnv] = useState(rec?.environment || 'outdoor');
  const [start, setStart] = useState(toLocalInput(rec?.startTs ?? base - 45 * 60000));
  const [end, setEnd] = useState(toLocalInput(rec?.endTs ?? base));
  const [temp, setTemp] = useState(rec?.tempC != null ? String(rec.tempC) : '');
  const [rh, setRh] = useState(rec?.rh != null ? String(rec.rh) : '');
  const [mode, setMode] = useState(rec?.measured ? 'weighed' : rec?.estimate ? 'estimate' : 'none');
  const [pre, setPre] = useState(rec?.measured?.preKg != null ? String(rec.measured.preKg) : '');
  const [post, setPost] = useState(rec?.measured?.postKg != null ? String(rec.measured.postKg) : '');
  const [fluid, setFluid] = useState(rec?.measured?.fluidMl != null ? String(rec.measured.fluidMl) : '');
  const [urine, setUrine] = useState(rec?.measured?.urineMl != null ? String(rec.measured.urineMl) : '');
  const [estKind, setEstKind] = useState(rec?.estimate?.rateLh ? 'rate' : 'total');
  const [estVal, setEstVal] = useState(rec?.estimate ? String(rec.estimate.totalMl ?? rec.estimate.rateLh ?? '') : '');
  const [err, setErr] = useState('');
  const typeDef = ACTIVITY_TYPES.find(t => t.id === type);
  const id = useMemo(() => rec?.id || `draft-${Math.random().toString(36).slice(2)}`, [rec]);

  const build = () => {
    const startTs = fromLocalInput(start), endTs = fromLocalInput(end);
    if (startTs == null || endTs == null) return { error: 'Choose start and end times.' };
    if (endTs <= startTs) return { error: 'The end time must be after the start time.' };
    const r = {
      id, type, label: type === 'custom' ? (label.trim() || 'Activity') : typeDef.label, intensity, environment: typeDef.immersed ? 'indoor' : env,
      startTs, endTs, tempC: typeDef.immersed ? null : numOrNull(temp), rh: typeDef.immersed ? null : numOrNull(rh),
      customMet: type === 'custom' ? numOrNull(customMet) : null, measured: null, estimate: null
    };
    if (mode === 'weighed') {
      const preKg = numOrNull(pre), postKg = numOrNull(post);
      if (preKg == null || postKg == null) return { error: 'Enter both weights, or choose another option for sweat information.' };
      r.measured = { preKg, postKg, fluidMl: numOrNull(fluid) || 0, urineMl: numOrNull(urine) || 0 };
    } else if (mode === 'estimate') {
      const v = numOrNull(estVal);
      if (!v || v <= 0) return { error: 'Enter your sweat estimate, or choose another option.' };
      r.estimate = estKind === 'total' ? { totalMl: v } : { rateLh: v };
    }
    return { kind: 'activity', rec: r };
  };
  const day = dayKey(fromLocalInput(start) ?? Date.now());
  const out = useTargetPreview(day, build, profile, settings);
  const dayLabel = day === dayKey(Date.now()) ? "today's" : `${fmtDay(day)}'s`;
  const mins = (() => { const s = fromLocalInput(start), e = fromLocalInput(end); return s != null && e != null && e > s ? Math.round((e - s) / 60000) : 0; })();

  async function save() {
    const b = build();
    if (b.error) return setErr(b.error);
    try {
      const r = { ...b.rec }; if (!rec) delete r.id; else r.id = rec.id;
      await saveActivity(r); toast(rec ? 'Activity updated' : 'Activity added'); onClose();
    } catch (e) { setErr(e.message); }
  }

  return (
    <Sheet title={rec ? 'Edit activity' : 'Log activity'} onClose={onClose}>
      <div className="field"><span className="label">Activity</span>
        <div className="chips" role="group">{ACTIVITY_TYPES.map(t => <button key={t.id} className="chip" aria-pressed={type === t.id} onClick={() => setType(t.id)}>{t.label}</button>)}</div>
      </div>
      {type === 'custom' && (
        <div className="grid2">
          <div className="field"><label htmlFor="cl">Name</label><input id="cl" className="input" value={label} maxLength={40} placeholder="e.g. Football" onChange={e => setLabel(e.target.value)} /></div>
          <div className="field"><label htmlFor="cm">Effort (MET)</label><input id="cm" className="input num" inputMode="decimal" value={customMet} placeholder="optional" onChange={e => setCustomMet(e.target.value)} />
            <span className="hint">Leave blank to use the intensity below.</span></div>
        </div>
      )}
      <div className="field"><span className="label">Intensity</span>
        <div className="seg" role="group">{INTENSITIES.map(i => <button key={i.id} aria-pressed={intensity === i.id} onClick={() => setIntensity(i.id)}>{i.label}</button>)}</div>
        <span className="hint">{INTENSITIES.find(i => i.id === intensity).hint}</span>
      </div>
      {!typeDef.immersed && (
        <div className="field"><span className="label">Where</span>
          <div className="seg" role="group"><button aria-pressed={env === 'indoor'} onClick={() => setEnv('indoor')}>Indoors</button><button aria-pressed={env === 'outdoor'} onClick={() => setEnv('outdoor')}>Outdoors</button></div>
        </div>
      )}
      <div className="stack-s">
        <div className="field"><label htmlFor="st">Start</label><input id="st" className="input" type="datetime-local" value={start} onChange={e => setStart(e.target.value)} /></div>
        <div className="field"><label htmlFor="en">End</label><input id="en" className="input" type="datetime-local" value={end} onChange={e => setEnd(e.target.value)} /></div>
      </div>
      <p className="small muted">{mins ? `${mins} minutes` : 'Set the start and end times.'}</p>
      {!typeDef.immersed && (
        <details className="more" open={rec ? rec.tempC != null : env === 'outdoor'}>
          <summary>Temperature and humidity (optional)</summary>
          <div className="grid2" style={{ marginTop: 8 }}>
            <div className="field"><label htmlFor="tc">Temperature</label><div className="input-affix"><input id="tc" className="input num" inputMode="decimal" value={temp} onChange={e => setTemp(e.target.value)} placeholder="e.g. 31" /><span>°C</span></div></div>
            <div className="field"><label htmlFor="rh">Humidity</label><div className="input-affix"><input id="rh" className="input num" inputMode="numeric" value={rh} onChange={e => setRh(e.target.value)} placeholder="e.g. 70" /><span>%</span></div></div>
          </div>
          <p className="hint" style={{ marginTop: 6 }}>Only used to refine the sweat estimate. Without it, a mild day is assumed.</p>
        </details>
      )}
      <details className="more" open={mode !== 'none'}>
        <summary>Sweat information (optional)</summary>
        <div className="stack" style={{ marginTop: 8 }}>
          <div className="seg" role="group" aria-label="How do you know your sweat loss?">
            <button aria-pressed={mode === 'none'} onClick={() => setMode('none')}>Not sure</button>
            <button aria-pressed={mode === 'weighed'} onClick={() => setMode('weighed')}>Weighed</button>
            <button aria-pressed={mode === 'estimate'} onClick={() => setMode('estimate')}>My estimate</button>
          </div>
          {mode === 'none' && <p className="small muted">We'll use a population estimate based on the activity, intensity, your size and the conditions.</p>}
          {mode === 'weighed' && (
            <div className="stack">
              <div className="grid2">
                <div className="field"><label htmlFor="pre">Weight before</label><div className="input-affix"><input id="pre" className="input num" inputMode="decimal" value={pre} onChange={e => setPre(e.target.value)} /><span>kg</span></div></div>
                <div className="field"><label htmlFor="post">Weight after</label><div className="input-affix"><input id="post" className="input num" inputMode="decimal" value={post} onChange={e => setPost(e.target.value)} /><span>kg</span></div></div>
                <div className="field"><label htmlFor="fl">Drunk during</label><div className="input-affix"><input id="fl" className="input num" inputMode="numeric" value={fluid} onChange={e => setFluid(e.target.value)} placeholder="0" /><span>mL</span></div></div>
                <div className="field"><label htmlFor="ur">Urine during</label><div className="input-affix"><input id="ur" className="input num" inputMode="numeric" value={urine} onChange={e => setUrine(e.target.value)} placeholder="0" /><span>mL</span></div></div>
              </div>
              <p className="hint">Sweat loss = (before − after) + drunk − urine. About 1 kg of change is 1 L. Weigh with similar clothing, towel off first, and log what you drank during exercise as normal intake too.</p>
            </div>
          )}
          {mode === 'estimate' && (
            <div className="stack">
              <div className="seg" role="group"><button aria-pressed={estKind === 'total'} onClick={() => setEstKind('total')}>Total</button><button aria-pressed={estKind === 'rate'} onClick={() => setEstKind('rate')}>Per hour</button></div>
              <div className="input-affix"><input className="input num" inputMode="decimal" aria-label="Sweat estimate" value={estVal} onChange={e => setEstVal(e.target.value)} placeholder={estKind === 'total' ? 'e.g. 600' : 'e.g. 0.8'} /><span>{estKind === 'total' ? 'mL' : 'L/h'}</span></div>
            </div>
          )}
        </div>
      </details>
      <Effect out={out} dayLabel={dayLabel} />
      {err && <p role="alert" style={{ color: 'var(--danger)', fontWeight: 600 }}>{err}</p>}
      <div className="row">
        {rec && <button className="btn danger" onClick={async () => { await removeActivity(rec.id); onClose(); }}>Delete</button>}
        <button className="btn primary grow" onClick={save}>{rec ? 'Save changes' : 'Add activity'}</button>
      </div>
    </Sheet>
  );
}

export function ExposureSheet({ rec, onClose, defaultDay }) {
  const { profile, settings, saveExposure, removeExposure, toast } = useApp();
  const now = round5(Date.now());
  const base = defaultDay && defaultDay !== dayKey(Date.now()) ? new Date(`${defaultDay}T17:00:00`).getTime() : now;
  const [start, setStart] = useState(toLocalInput(rec?.startTs ?? base - 2 * 3600000));
  const [end, setEnd] = useState(toLocalInput(rec?.endTs ?? base));
  const [temp, setTemp] = useState(rec?.tempC != null ? String(rec.tempC) : '');
  const [rh, setRh] = useState(rec?.rh != null ? String(rec.rh) : '');
  const [err, setErr] = useState('');
  const id = useMemo(() => rec?.id || `draft-${Math.random().toString(36).slice(2)}`, [rec]);
  const build = () => {
    const startTs = fromLocalInput(start), endTs = fromLocalInput(end), tempC = numOrNull(temp);
    if (startTs == null || endTs == null || endTs <= startTs) return { error: 'The end time must be after the start time.' };
    if (tempC == null) return { error: 'Enter the temperature outdoors.' };
    return { kind: 'exposure', rec: { id, startTs, endTs, tempC, rh: numOrNull(rh) } };
  };
  const day = dayKey(fromLocalInput(start) ?? Date.now());
  const out = useTargetPreview(day, build, profile, settings);
  async function save() {
    const b = build(); if (b.error) return setErr(b.error);
    try { const r = { ...b.rec }; if (!rec) delete r.id; await saveExposure(r); toast(rec ? 'Updated' : 'Outdoor time added'); onClose(); } catch (e) { setErr(e.message); }
  }
  const delta = out ? out.withIt.targetMl - out.without.targetMl : 0;
  return (
    <Sheet title={rec ? 'Edit time outdoors' : 'Log time outdoors'} onClose={onClose}>
      <p className="muted small">For long spells outside in warm weather when you weren't exercising. Time that overlaps a logged outdoor activity isn't counted twice, and cool or mild weather adds nothing.</p>
      <div className="grid2">
        <div className="field" style={{ gridColumn: '1 / -1' }}><label htmlFor="xs">From</label><input id="xs" className="input" type="datetime-local" value={start} onChange={e => setStart(e.target.value)} /></div>
        <div className="field" style={{ gridColumn: '1 / -1' }}><label htmlFor="xe">Until</label><input id="xe" className="input" type="datetime-local" value={end} onChange={e => setEnd(e.target.value)} /></div>
        <div className="field"><label htmlFor="xt">Temperature</label><div className="input-affix"><input id="xt" className="input num" inputMode="decimal" value={temp} onChange={e => setTemp(e.target.value)} placeholder="e.g. 34" /><span>°C</span></div></div>
        <div className="field"><label htmlFor="xh">Humidity</label><div className="input-affix"><input id="xh" className="input num" inputMode="numeric" value={rh} onChange={e => setRh(e.target.value)} placeholder="optional" /><span>%</span></div></div>
      </div>
      {out && (
        <div className="callout" role="status"><IInfo /><div>
          {delta > 0 ? <>Adds <b>{delta.toLocaleString()} mL</b> to the target ({out.without.targetMl.toLocaleString()} → {out.withIt.targetMl.toLocaleString()} mL). <span className="badge model">Population model</span></>
            : <>No change to the target. Conditions like this don't call for extra water on top of your baseline.</>}
          <div className="small muted" style={{ marginTop: 4 }}>{out.item?.explain}</div>
        </div></div>
      )}
      {err && <p role="alert" style={{ color: 'var(--danger)', fontWeight: 600 }}>{err}</p>}
      <div className="row">
        {rec && <button className="btn danger" onClick={async () => { await removeExposure(rec.id); onClose(); }}>Delete</button>}
        <button className="btn primary grow" onClick={save}>{rec ? 'Save changes' : 'Add'}</button>
      </div>
    </Sheet>
  );
}
