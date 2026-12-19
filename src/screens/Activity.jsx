import { useState } from 'react';
import { useApp, useQuery } from '../lib/store.jsx';
import { dayDetail } from '../lib/repo.js';
import { addDays, fmtTime, relativeDayLabel, fmtMl } from '../lib/time.js';
import { ActivitySheet, ExposureSheet, SourceBadge } from '../components/ActivitySheet.jsx';
import { IPlus, IInfo } from '../components/Icons.jsx';

export default function Activity() {
  const { today } = useApp();
  const [offset, setOffset] = useState(0);
  const day = addDays(today, -offset);
  const [d] = useQuery(() => dayDetail(day), [day]);
  const [sheet, setSheet] = useState(null);
  const snap = d?.snapshot;
  return (
    <div className="screen">
      <div className="topbar"><div><h1>Activity</h1><p className="sub">Exercise and time outdoors</p></div></div>
      <div className="row">
        <button className="btn primary grow" onClick={() => setSheet({ t: 'activity' })}><IPlus width="20" height="20" /> Log activity</button>
        <button className="btn grow" onClick={() => setSheet({ t: 'exposure' })}>Time outdoors</button>
      </div>
      <div className="seg" role="group" aria-label="Day">
        <button aria-pressed={offset === 0} onClick={() => setOffset(0)}>Today</button>
        <button aria-pressed={offset === 1} onClick={() => setOffset(1)}>Yesterday</button>
        <button aria-pressed={offset === 2} onClick={() => setOffset(2)}>2 days ago</button>
      </div>
      {!d ? <div className="loading">Loading…</div> : (
        <>
          <section className="card">
            <div className="card-head"><h2>{relativeDayLabel(day, today)}</h2>{snap && <span className="badge num">Target {snap.targetMl.toLocaleString()} mL</span>}</div>
            {d.activities.length === 0 && d.exposures.length === 0 ? (
              <div className="empty"><strong>Nothing logged</strong>Walks, runs, rides, swims, tennis, gym sessions — or a long spell outside in the heat.</div>
            ) : (
              <ul className="list">
                {d.activities.map(a => { const it = snap?.items.find(i => i.id === a.id); return (
                  <li key={a.id}><button className="item" onClick={() => setSheet({ t: 'activity', rec: a })}>
                    <span className="t">{a.label || a.type} · {Math.round((a.endTs - a.startTs) / 60000)} min</span>
                    <span className="s">{fmtTime(a.startTs)}–{fmtTime(a.endTs)} · {a.intensity} · {a.environment}{a.tempC != null ? ` · ${a.tempC}°C` : ''}</span>
                    {it && <span className="s" style={{ marginTop: 2 }}><SourceBadge source={it.source} /> {it.explain}</span>}
                    <span className="r num">{it ? `~${it.sweatMl} mL` : ''}</span>
                  </button></li>); })}
                {d.exposures.map(x => (
                  <li key={x.id}><button className="item" onClick={() => setSheet({ t: 'exposure', rec: x })}>
                    <span className="t">Time outdoors</span><span className="s">{fmtTime(x.startTs)}–{fmtTime(x.endTs)} · {x.tempC}°C{x.rh != null ? ` · ${x.rh}%` : ''}</span><span className="r" />
                  </button></li>))}
              </ul>
            )}
          </section>
          {snap && (snap.exerciseMl > 0 || snap.envMl > 0) && (
            <section className="card"><h2>Effect on the target</h2>
              <div className="bd num" style={{ marginTop: 8 }}>
                <span>Baseline</span><span>{fmtMl(snap.baselineMl)}</span>
                <span className="plus">+ Exercise</span><span>{fmtMl(snap.exerciseMl)}</span>
                <span className="plus">+ Heat and outdoor time</span><span>{fmtMl(snap.envMl)}</span>
                <span className="total">Target</span><span className="total">{fmtMl(snap.targetMl)}</span>
              </div>
            </section>
          )}
        </>
      )}
      <div className="callout"><IInfo /><div>
        <b>How sweat is estimated.</b> Weighing yourself before and after is the most accurate. Otherwise your own estimate is used, then a population model based on your size, the activity and the conditions. Each source is labelled.
      </div></div>
      <p className="tiny" style={{ textAlign: 'center' }}>Only part of your sweat loss is added, and only what goes beyond the exercise already allowed for in your baseline. Estimates aren't a reason to force fluids.</p>
      {sheet?.t === 'activity' && <ActivitySheet rec={sheet.rec} defaultDay={day} onClose={() => setSheet(null)} />}
      {sheet?.t === 'exposure' && <ExposureSheet rec={sheet.rec} defaultDay={day} onClose={() => setSheet(null)} />}
    </div>
  );
}
