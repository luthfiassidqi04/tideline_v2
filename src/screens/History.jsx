import { useMemo, useState } from 'react';
import { useApp, useQuery } from '../lib/store.jsx';
import { historyRecords, dailySeries } from '../lib/repo.js';
import { addDays, fmtTime, relativeDayLabel, dayRange } from '../lib/time.js';
import IntakeSheet from '../components/IntakeSheet.jsx';
import { ActivitySheet, ExposureSheet, SourceBadge } from '../components/ActivitySheet.jsx';

const TYPES = [['all', 'All'], ['intake', 'Water'], ['activity', 'Activities'], ['exposure', 'Outdoors'], ['target', 'Target changes']];

export default function History() {
  const { today } = useApp();
  const [type, setType] = useState('all');
  const [from, setFrom] = useState(addDays(today, -13));
  const [to, setTo] = useState(today);
  const [limit, setLimit] = useState(60);
  const [sheet, setSheet] = useState(null);
  const [data] = useQuery(async () => {
    const [rows, series] = await Promise.all([historyRecords(from, to), dailySeries(from, to)]);
    return { rows, series: new Map(series.map(s => [s.day, s])) };
  }, [from, to]);

  const grouped = useMemo(() => {
    if (!data) return [];
    const rows = data.rows.filter(r => type === 'all' || r.type === type);
    const out = []; let cur = null;
    for (const r of rows.slice(0, limit)) { if (!cur || cur.day !== r.day) { cur = { day: r.day, rows: [] }; out.push(cur); } cur.rows.push(r); }
    return { groups: out, total: rows.length };
  }, [data, type, limit]);

  const preset = n => { setFrom(addDays(today, -n)); setTo(today); setLimit(60); };

  return (
    <div className="screen">
      <div className="topbar"><div><h1>History</h1><p className="sub">Every drink, activity and target change</p></div></div>
      <div className="card stack">
        <div className="chips" role="group" aria-label="Record type">{TYPES.map(([id, l]) => <button key={id} className="chip" aria-pressed={type === id} onClick={() => { setType(id); setLimit(60); }}>{l}</button>)}</div>
        <div className="grid2">
          <div className="field"><label htmlFor="hf">From</label><input id="hf" className="input" type="date" value={from} max={to} onChange={e => e.target.value && setFrom(e.target.value)} /></div>
          <div className="field"><label htmlFor="ht">To</label><input id="ht" className="input" type="date" value={to} min={from} max={today} onChange={e => e.target.value && setTo(e.target.value)} /></div>
        </div>
        <div className="chips"><button className="chip" onClick={() => preset(6)}>7 days</button><button className="chip" onClick={() => preset(13)}>14 days</button><button className="chip" onClick={() => preset(29)}>30 days</button><button className="chip" onClick={() => preset(364)}>1 year</button></div>
      </div>

      {!data ? <div className="loading">Loading…</div> : grouped.total === 0 ? (
        <div className="card empty"><strong>No records in this range</strong>Try a wider date range or another record type.</div>
      ) : (
        <>
          {grouped.groups.map(g => {
            const s = data.series.get(g.day);
            return (
              <section key={g.day}>
                <div className="day-head"><h3>{relativeDayLabel(g.day, today)}</h3>
                  {s?.hasData && <span className="num">{s.intakeMl.toLocaleString()} / {s.targetMl.toLocaleString()} mL · {Math.round(s.pct)}%</span>}</div>
                <div className="card" style={{ padding: '4px 16px' }}>
                  <ul className="list">{g.rows.map(r => <Row key={r.type + r.id} r={r} onOpen={() => setSheet(r)} />)}</ul>
                </div>
              </section>
            );
          })}
          {grouped.total > limit && <button className="btn ghost" onClick={() => setLimit(l => l + 60)}>Show more ({grouped.total - limit} left)</button>}
        </>
      )}
      <p className="tiny" style={{ textAlign: 'center' }}>Editing an old entry recalculates that day only. Each past day keeps the profile and settings it had at the time.</p>
      {sheet?.type === 'intake' && <IntakeSheet rec={sheet.rec} onClose={() => setSheet(null)} />}
      {sheet?.type === 'activity' && <ActivitySheet rec={sheet.rec} onClose={() => setSheet(null)} />}
      {sheet?.type === 'exposure' && <ExposureSheet rec={sheet.rec} onClose={() => setSheet(null)} />}
    </div>
  );
}

function Row({ r, onOpen }) {
  const { rec } = r;
  if (r.type === 'intake') return <li><button className="item" onClick={onOpen}><span className="t">Water</span><span className="s">{fmtTime(rec.ts)} · tap to edit</span><span className="r num">{rec.ml.toLocaleString()} mL</span></button></li>;
  if (r.type === 'activity') return <li><button className="item" onClick={onOpen}><span className="t">{rec.label || rec.type} · {Math.round((rec.endTs - rec.startTs) / 60000)} min</span><span className="s">{fmtTime(rec.startTs)} · {rec.intensity} · {rec.environment}{rec.tempC != null ? ` · ${rec.tempC}°C` : ''}{rec.measured ? ' · weighed' : rec.estimate ? ' · your estimate' : ''}</span><span className="r" /></button></li>;
  if (r.type === 'exposure') return <li><button className="item" onClick={onOpen}><span className="t">Time outdoors</span><span className="s">{fmtTime(rec.startTs)}–{fmtTime(rec.endTs)} · {rec.tempC}°C</span><span className="r" /></button></li>;
  return (
    <li><div className="item" style={{ cursor: 'default' }}>
      <span className="t">Target {rec.prevMl == null ? 'set' : rec.deltaMl >= 0 ? 'raised' : 'lowered'}</span>
      <span className="s">{fmtTime(rec.ts)} · {rec.reason}</span>
      <span className="r num" style={{ fontSize: 15 }}>{rec.prevMl == null ? '' : `${rec.deltaMl > 0 ? '+' : ''}${rec.deltaMl} → `}{rec.targetMl.toLocaleString()}</span>
    </div></li>
  );
}
