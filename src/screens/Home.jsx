import { Fragment, useState } from 'react';
import { useApp, useQuery } from '../lib/store.jsx';
import { dayDetail } from '../lib/repo.js';
import { addDays, fmtDay, fmtTime, fmtMl } from '../lib/time.js';
import Glass from '../components/Glass.jsx';
import IntakeSheet from '../components/IntakeSheet.jsx';
import { ActivitySheet, ExposureSheet, SourceBadge } from '../components/ActivitySheet.jsx';
import { Sheet } from '../components/Overlays.jsx';
import { ICheck, IInfo } from '../components/Icons.jsx';

export function Breakdown({ snap, detail }) {
  const rows = [{ k: 'Baseline', v: snap.baselineMl }];
  if (snap.exerciseMl) rows.push({ k: 'Exercise', v: snap.exerciseMl, plus: true });
  if (snap.envMl) rows.push({ k: 'Heat and outdoor time', v: snap.envMl, plus: true });
  return (
    <div className="bd num">
      {rows.map(r => <Fragment key={r.k}><span className={r.plus ? 'plus' : ''}>{r.plus ? '+ ' : ''}{r.k}</span><span>{fmtMl(r.v)}</span></Fragment>)}
      <span className="total">Target now</span><span className="total">{fmtMl(snap.targetMl)}</span>
    </div>
  );
}

export default function Home({ go }) {
  const { today, settings, logIntake, undoIntake, toast } = useApp();
  const [detail] = useQuery(() => dayDetail(today), [today]);
  const [yest] = useQuery(() => dayDetail(addDays(today, -1)), [today]);
  const [sheet, setSheet] = useState(null);
  const [explain, setExplain] = useState(false);
  if (!detail || !detail.snapshot) return <div className="loading">Loading…</div>;
  const { snapshot: snap, intakes, activities, exposures, log, intakeMl } = detail;
  const target = snap.targetMl;
  const remaining = Math.max(0, target - intakeMl);
  const ratio = intakeMl / target;
  const reached = ratio >= 1;
  const adj = snap.exerciseMl + snap.envMl;

  async function quick(ml) {
    const r = await logIntake(ml);
    if (r) toast(`Added ${ml.toLocaleString()} mL`, { label: 'Undo', run: () => undoIntake(r) });
  }
  const changes = log.filter(l => l.prevMl != null).slice(-3).reverse();
  const yS = yest?.snapshot && yest.intakes.length ? yest : null;

  return (
    <div className="screen">
      <div className="topbar">
        <div><h1>Today</h1><p className="sub">{fmtDay(today, { weekday: 'long', day: 'numeric', month: 'long' })}</p></div>
        <button className="icon-btn" aria-label="How is my target calculated?" onClick={() => setExplain(true)}><IInfo /></button>
      </div>

      <div className="hero"><Glass intakeMl={intakeMl} targetMl={target} /></div>
      <p className="status" aria-live="polite">
        {reached ? <><ICheck />{ratio >= 1.5 ? 'Well above today\'s estimate. No need for more.' : 'Target reached. You\'re set for today.'}</> : `${fmtMl(remaining)} to go`}
      </p>

      <div className="stats">
        <div className="stat"><div className="k">Target</div><div className="v num">{target.toLocaleString()}<small>mL</small></div><div className="d num">{adj > 0 ? `+${adj.toLocaleString()} today` : 'Baseline'}</div></div>
        <div className="stat"><div className="k">Logged</div><div className="v num">{intakeMl.toLocaleString()}<small>mL</small></div><div className="d">{intakes.length} {intakes.length === 1 ? 'entry' : 'entries'}</div></div>
        <div className="stat"><div className="k">Remaining</div><div className="v num">{remaining.toLocaleString()}<small>mL</small></div><div className="d">{reached ? 'Completed' : `${Math.round(ratio * 100)}% done`}</div></div>
      </div>

      <div className="quick" role="group" aria-label="Quick add" style={{ gridTemplateColumns: `repeat(${Math.min(4, settings.quickAmounts.length) + 1}, 1fr)` }}>
        {settings.quickAmounts.slice(0, 4).map(a => <button key={a} onClick={() => quick(a)} aria-label={`Add ${a} millilitres`}>+{a}<small>mL</small></button>)}
        <button className="more" onClick={() => setSheet({ t: 'intake' })} aria-label="Add a custom amount or past entry">Other</button>
      </div>

      <section className="card" aria-label="Target breakdown">
        <div className="card-head"><h2>Today's target</h2><button className="link small" onClick={() => setExplain(true)}>How it's worked out</button></div>
        <Breakdown snap={snap} />
        {snap.capped && <p className="tiny" style={{ marginTop: 6 }}>The daily limit on adjustments applies, so the target stops rising here.</p>}
        {changes.length > 0 && (
          <ul className="timeline" aria-label="Recent target changes">
            {changes.map(c => <li key={c.id}><time>{fmtTime(c.ts)}</time><span>{c.reason}</span><b className="num">{c.deltaMl > 0 ? '+' : ''}{c.deltaMl} mL</b></li>)}
          </ul>
        )}
        {adj === 0 && !changes.length && <p className="small muted" style={{ marginTop: 8 }}>Log an activity or time outdoors and the target adjusts, with the reason shown here.</p>}
      </section>

      <section className="card">
        <div className="card-head"><h2>Recent drinks</h2>{intakes.length > 5 && <button className="link small" onClick={() => go('history')}>See all</button>}</div>
        {intakes.length ? (
          <ul className="list">{intakes.slice(0, 5).map(r => (
            <li key={r.id}><button className="item" onClick={() => setSheet({ t: 'intake', rec: r })}>
              <span className="t">{fmtTime(r.ts)}</span><span className="s">Tap to edit</span><span className="r num">{r.ml.toLocaleString()} mL</span>
            </button></li>))}
          </ul>
        ) : <div className="empty"><strong>Nothing logged yet</strong>Tap an amount above after you drink or eat something watery.</div>}
      </section>

      <section className="card">
        <div className="card-head"><h2>Activity today</h2><button className="link small" onClick={() => go('activity')}>Log activity</button></div>
        {activities.length || exposures.length ? (
          <ul className="list">
            {activities.map(a => { const it = snap.items.find(i => i.id === a.id); return (
              <li key={a.id}><button className="item" onClick={() => setSheet({ t: 'activity', rec: a })}>
                <span className="t">{a.label || a.type} · {Math.round((a.endTs - a.startTs) / 60000)} min</span>
                <span className="s">{fmtTime(a.startTs)} · {a.intensity} · {a.environment}{it ? <> · <SourceBadge source={it.source} /></> : null}</span>
                <span className="r num">{it ? `~${it.sweatMl} mL` : ''}</span>
              </button></li>); })}
            {exposures.map(x => (
              <li key={x.id}><button className="item" onClick={() => setSheet({ t: 'exposure', rec: x })}>
                <span className="t">Time outdoors</span><span className="s">{fmtTime(x.startTs)}–{fmtTime(x.endTs)} · {x.tempC}°C</span><span className="r" />
              </button></li>))}
          </ul>
        ) : <div className="empty"><strong>No activity logged today</strong>Exercise or long spells outside in the heat can change your target.</div>}
      </section>

      {yS && (
        <section className="card"><h2>Yesterday</h2>
          <p className="muted" style={{ marginTop: 4 }}>{yS.intakeMl.toLocaleString()} mL of {yS.snapshot.targetMl.toLocaleString()} mL · {Math.round((yS.intakeMl / yS.snapshot.targetMl) * 100)}% of that day's target</p>
        </section>
      )}
      <p className="tiny" style={{ textAlign: 'center', padding: '4px 8px' }}>Targets are estimates, not medical advice. Needs vary from person to person and day to day — drink to thirst.</p>

      {sheet?.t === 'intake' && <IntakeSheet rec={sheet.rec} onClose={() => setSheet(null)} />}
      {sheet?.t === 'activity' && <ActivitySheet rec={sheet.rec} onClose={() => setSheet(null)} />}
      {sheet?.t === 'exposure' && <ExposureSheet rec={sheet.rec} onClose={() => setSheet(null)} />}
      {explain && (
        <Sheet title="How today's target is worked out" onClose={() => setExplain(false)}>
          <div className="stack">
            <div className="card">
              <h2>Baseline: {fmtMl(snap.baselineMl)}</h2>
              <ul className="list" style={{ marginTop: 6 }}>{snap.baselineParts.map(p => (
                <li key={p.id} className="item" style={{ padding: '8px 0' }}><span className="t" style={{ fontWeight: 500 }}>{p.label}</span><span className="r num" style={{ fontSize: 15 }}>{p.ml > 0 && p.kind !== 'reference' && p.kind !== 'user' ? '+' : ''}{p.ml.toLocaleString()}</span></li>))}
              </ul>
              <p className="small muted" style={{ marginTop: 6 }}>This is total water — drinks plus the water in food — the same basis as what you log.</p>
            </div>
            {snap.items.length > 0 && (
              <div className="card"><h2>Activity and heat</h2>
                <ul className="list" style={{ marginTop: 6 }}>{snap.items.map(i => (
                  <li key={i.id} className="item"><span className="t">{i.label} <SourceBadge source={i.source} /></span><span className="s">{i.explain}</span><span className="r num" style={{ fontSize: 15 }}>~{i.sweatMl} mL</span></li>))}
                </ul>
                <p className="small muted" style={{ marginTop: 8 }}>
                  Sweat from exercise ({snap.exerciseGrossMl} mL) minus the {snap.allowanceMl} mL already allowed for in your baseline, plus heat effects ({snap.envGrossMl} mL), then {Math.round(snap.addFraction * 100)}% of that is added: exercise +{snap.exerciseMl} mL, heat +{snap.envMl} mL.
                </p>
              </div>
            )}
            <div className="callout"><IInfo /><div>Estimates, not prescriptions. Sleep and naps never change the target. You don't need to replace sweat all at once, and going over the target isn't better — drink to thirst.</div></div>
            <button className="btn ghost" onClick={() => { setExplain(false); go('settings', 'science'); }}>Read the full method and references</button>
          </div>
        </Sheet>
      )}
    </div>
  );
}
