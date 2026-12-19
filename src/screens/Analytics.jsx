import { useMemo, useState } from 'react';
import { useApp, useQuery } from '../lib/store.jsx';
import { dailySeries, dayDetail, firstDataDay } from '../lib/repo.js';
import { aggregate, summarize, hourlySeries, weekKey, monthKey, yearKey } from '../lib/analytics.js';
import { addDays, addMonths, daysInMonth, fmtDay, fmtMonth, startOfWeek, fmtMl, fmtTime } from '../lib/time.js';
import ChartView, { baseOptions } from '../components/ChartView.jsx';
import Heatmap from '../components/Heatmap.jsx';
import { IChevL, IChevR } from '../components/Icons.jsx';

const VIEWS = [['hourly', 'Hourly'], ['daily', 'Daily'], ['weekly', 'Weekly'], ['monthly', 'Monthly'], ['yearly', 'Yearly']];
const METRICS = [['intake', 'Intake'], ['target', 'Target'], ['remaining', 'Remaining'], ['pct', 'Completion']];
const mlFmt = v => `${Math.round(v).toLocaleString()}`;
const pctFmt = v => `${Math.round(v)}%`;
const MKEY = { intake: 'intakeMl', target: 'targetMl', remaining: 'remainingMl', pct: 'pct' };

function windowFor(view, anchor) {
  if (view === 'daily') return { from: addDays(anchor, -13), to: anchor };
  if (view === 'weekly') { const w = startOfWeek(anchor); return { from: addDays(w, -77), to: addDays(w, 6) }; }
  if (view === 'monthly') { const m = monthKey(anchor); return { from: `${addMonths(m, -11)}-01`, to: `${m}-${String(daysInMonth(m)).padStart(2, '0')}` }; }
  if (view === 'yearly') return { from: `${anchor.slice(0, 4)}-01-01`, to: `${anchor.slice(0, 4)}-12-31` };
  return { from: anchor, to: anchor };
}
function stepAnchor(view, anchor, dir) {
  if (view === 'hourly') return addDays(anchor, dir);
  if (view === 'daily') return addDays(anchor, 7 * dir);
  if (view === 'weekly') return addDays(anchor, 7 * dir);
  if (view === 'monthly') return `${addMonths(monthKey(anchor), dir)}-15`;
  return `${Number(anchor.slice(0, 4)) + dir}-06-15`;
}

export default function Analytics() {
  const { today } = useApp();
  const [view, setView] = useState('daily');
  const [metric, setMetric] = useState('pct');
  const [anchor, setAnchor] = useState(today);
  const [table, setTable] = useState(false);
  const [pickDay, setPickDay] = useState(null);
  const a = anchor > today ? today : anchor;
  const win = windowFor(view, a);
  const clampTo = win.to > today ? today : win.to;

  const [rows] = useQuery(() => (view === 'hourly' ? Promise.resolve(null) : dailySeries(win.from, win.to)), [view, win.from, win.to]);
  const [detail] = useQuery(() => (view === 'hourly' ? dayDetail(a) : Promise.resolve(null)), [view, a]);
  const [first] = useQuery(() => firstDataDay(), []);
  const [pickDetail] = useQuery(() => (pickDay ? dayDetail(pickDay) : Promise.resolve(null)), [pickDay]);

  const move = d => { const n = stepAnchor(view, a, d); setAnchor(n > today ? today : n); setPickDay(null); };
  const canFwd = a < today;
  const title = view === 'hourly' ? fmtDay(a, { weekday: 'long', day: 'numeric', month: 'long' })
    : view === 'daily' ? `${fmtDay(win.from, { day: 'numeric', month: 'short' })} – ${fmtDay(a, { day: 'numeric', month: 'short' })}`
    : view === 'weekly' ? '12 weeks' : view === 'monthly' ? fmtMonth(monthKey(a)) : a.slice(0, 4);

  return (
    <div className="screen">
      <div className="topbar"><div><h1>Analytics</h1><p className="sub">Each day against its own target</p></div></div>
      <div className="tabs" role="tablist" aria-label="Time range">{VIEWS.map(([id, l]) => <button key={id} role="tab" aria-selected={view === id} onClick={() => { setView(id); setPickDay(null); }}>{l}</button>)}</div>

      <div className="datebar">
        <button className="icon-btn" aria-label="Previous" onClick={() => move(-1)}><IChevL /></button>
        <input className="input grow" type="date" aria-label="Pick a date" value={a} max={today} min={first || undefined} onChange={e => e.target.value && (setAnchor(e.target.value), setPickDay(null))} />
        <button className="icon-btn" aria-label="Next" disabled={!canFwd} style={{ opacity: canFwd ? 1 : .4 }} onClick={() => move(1)}><IChevR /></button>
      </div>

      <div className="seg" role="group" aria-label="Measure">{METRICS.map(([id, l]) => <button key={id} aria-pressed={metric === id} onClick={() => setMetric(id)}>{l}</button>)}</div>

      {view === 'hourly' ? (detail ? <Hourly detail={detail} metric={metric} table={table} title={title} today={today} /> : <div className="loading">Loading…</div>)
        : rows ? <Ranged view={view} metric={metric} rows={rows} table={table} title={title} anchor={a} today={today} pickDay={pickDay} setPickDay={setPickDay} pickDetail={pickDetail} /> : <div className="loading">Loading…</div>}

      <button className="btn ghost small" onClick={() => setTable(t => !t)} aria-pressed={table}>{table ? 'Hide data table' : 'Show data table'}</button>
      <p className="tiny" style={{ textAlign: 'center' }}>Patterns here describe what you logged, not your health. A low day may simply be a day you didn't log.</p>
    </div>
  );
}

/* ---------------- Hourly ---------------- */
function Hourly({ detail, metric, table, title, today }) {
  const h = useMemo(() => hourlySeries(detail), [detail]);
  const labels = Array.from({ length: 24 }, (_, i) => `${String(i).padStart(2, '0')}`);
  const hasData = detail.intakes.length > 0;
  const nowH = detail.day === today ? new Date().getHours() : 23;
  const series = useMemo(() => {
    const cum = h.cumulative, tgt = h.target;
    if (metric === 'intake') return cum;
    if (metric === 'target') return tgt;
    if (metric === 'remaining') return cum.map((v, i) => (v == null || tgt[i] == null ? null : Math.max(0, tgt[i] - v)));
    return cum.map((v, i) => (v == null || !tgt[i] ? null : (v / tgt[i]) * 100));
  }, [h, metric]);
  const unit = metric === 'pct' ? '%' : ' mL';
  const name = { intake: 'Cumulative intake', target: 'Target', remaining: 'Remaining', pct: 'Completion' }[metric];

  if (!detail.snapshot) return <div className="card empty"><strong>No data for this day</strong>Pick another date.</div>;
  return (
    <>
      <section className="card">
        <div className="chart-title"><h2>{metric === 'intake' ? 'Cumulative intake' : name}</h2><span className="tiny num">{fmtMl(h.totalMl)} of {fmtMl(h.final)}</span></div>
        <ChartView tall label={`${name} by hour for ${title}`} deps={[metric, detail, nowH]} build={c => {
          const datasets = [{ label: name, data: series.map((v, i) => (i > nowH && metric !== 'target' ? null : v)), borderColor: metric === 'target' ? c.s2 : c.s1, backgroundColor: metric === 'target' ? c.s2 : c.s1 + '22', fill: metric !== 'target', borderWidth: 2.5, pointRadius: 0, pointHoverRadius: 5, stepped: metric === 'target' ? 'before' : false, tension: 0, spanGaps: false }];
          if (metric === 'intake') datasets.push({ label: 'Target', data: h.target, borderColor: c.s2, borderWidth: 2, borderDash: [6, 4], pointRadius: 0, pointHoverRadius: 4, stepped: 'before', fill: false });
          if (metric === 'pct') datasets.push({ label: '100%', data: labels.map(() => 100), borderColor: c.s2, borderWidth: 1.5, borderDash: [6, 4], pointRadius: 0, pointHoverRadius: 0, fill: false });
          const o = baseOptions(c, { yFmt: v => (metric === 'pct' ? `${v}%` : mlFmt(v)), yMax: metric === 'pct' ? Math.max(110, ...series.filter(Boolean)) : undefined });
          o.plugins.tooltip.callbacks = { title: i => `${i[0].label}:00 – ${String((+i[0].label + 1) % 24).padStart(2, '0')}:00`, label: i => ` ${i.dataset.label}: ${metric === 'pct' && i.dataset.label !== 'Target' ? Math.round(i.parsed.y) + '%' : Math.round(i.parsed.y).toLocaleString() + ' mL'}` };
          return { type: 'line', data: { labels, datasets }, options: o };
        }} />
        <div className="legend">
          <span><i className="line" style={{ background: metric === 'target' ? 'var(--series-2)' : 'var(--series-1)' }} />{name}</span>
          {(metric === 'intake' || metric === 'pct') && <span><i className="dash" style={{ borderColor: 'var(--series-2)' }} />{metric === 'pct' ? '100% of target' : 'Target as it changed'}</span>}
        </div>
      </section>
      {metric === 'intake' && (
        <section className="card">
          <div className="chart-title"><h2>Logged in each hour</h2></div>
          <ChartView label={`Water logged in each hour for ${title}`} deps={[detail]} build={c => {
            const o = baseOptions(c, { yFmt: mlFmt });
            o.plugins.tooltip.callbacks = { title: i => `${i[0].label}:00`, label: i => ` ${Math.round(i.parsed.y).toLocaleString()} mL` };
            return { type: 'bar', data: { labels, datasets: [{ label: 'Logged', data: h.perHour, backgroundColor: c.s1, borderRadius: { topLeft: 4, topRight: 4 }, maxBarThickness: 14, borderSkipped: 'bottom' }] }, options: o };
          }} />
        </section>
      )}
      <div className="summary">
        <div className="stat"><div className="k">Logged</div><div className="v num">{h.totalMl.toLocaleString()}<small>mL</small></div></div>
        <div className="stat"><div className="k">Final target</div><div className="v num">{(h.final || 0).toLocaleString()}<small>mL</small></div></div>
        <div className="stat"><div className="k">Completion</div><div className="v num">{h.final ? Math.round((h.totalMl / h.final) * 100) : 0}<small>%</small></div></div>
        <div className="stat"><div className="k">Entries</div><div className="v num">{detail.intakes.length}</div></div>
      </div>
      {detail.log.length > 1 && (
        <section className="card"><h2>Target changes</h2>
          <ul className="timeline">{detail.log.filter(l => l.prevMl != null).map(l => <li key={l.id}><time>{fmtTime(l.ts)}</time><span>{l.reason}</span><b className="num">{l.deltaMl > 0 ? '+' : ''}{l.deltaMl}</b></li>)}</ul>
        </section>
      )}
      {table && (
        <section className="card table-wrap"><table className="data num"><thead><tr><th>Hour</th><th>Logged</th><th>Cumulative</th><th>Target</th></tr></thead>
          <tbody>{labels.map((l, i) => <tr key={l}><td>{l}:00</td><td>{h.perHour[i]}</td><td>{h.cumulative[i] ?? '–'}</td><td>{h.target[i] ?? '–'}</td></tr>)}</tbody></table></section>
      )}
      {!hasData && <p className="small muted" style={{ textAlign: 'center' }}>Nothing was logged this day.</p>}
    </>
  );
}

/* ---------------- Daily / weekly / monthly / yearly ---------------- */
function Ranged({ view, metric, rows, table, title, anchor, today, pickDay, setPickDay, pickDetail }) {
  const unit = metric === 'pct' ? '%' : 'mL';
  const k = MKEY[metric];
  const buckets = useMemo(() => {
    if (view === 'daily') return rows.map(r => ({ key: r.day, label: fmtDay(r.day, { day: 'numeric', month: 'short' }), short: fmtDay(r.day, { day: 'numeric', month: 'short' }), days: r.hasData ? 1 : 0, intakeMl: r.hasData ? r.intakeMl : null, targetMl: r.hasData ? r.targetMl : null, remainingMl: r.remainingMl, pct: r.pct }));
    if (view === 'weekly') return aggregate(rows, weekKey).map(g => ({ ...g, label: `Week of ${fmtDay(g.key, { day: 'numeric', month: 'short' })}`, short: fmtDay(g.key, { day: 'numeric', month: 'short' }) }));
    if (view === 'monthly') return aggregate(rows, monthKey).map(g => ({ ...g, label: fmtMonth(g.key), short: fmtMonth(g.key).split(' ')[0].slice(0, 3) }));
    return aggregate(rows, d => d.slice(5, 7)).map(g => ({ ...g, label: fmtMonth(`${anchor.slice(0, 4)}-${g.key}`), short: fmtMonth(`${anchor.slice(0, 4)}-${g.key}`).split(' ')[0].slice(0, 3) }));
  }, [rows, view, anchor]);
  const sum = useMemo(() => {
    const s = summarize(rows.filter(r => r.day < today));          // an unfinished day is never judged as "low"
    s.current = summarize(rows.filter(r => r.day <= today)).current;
    return s;
  }, [rows, today]);
  const anyData = rows.some(r => r.hasData);
  const empty = !anyData;
  const noSummary = sum.tracked === 0;
  const avgNote = view === 'daily' ? '' : 'Averages use only days with entries. ';
  const heatRows = view === 'monthly' ? rows.filter(r => r.day.startsWith(monthKey(anchor))) : rows;

  return (
    <>
      {empty ? <div className="card empty"><strong>No logged days in this range</strong>Log water on the Home tab and your patterns will show up here.</div> : (
        <section className="card">
          <div className="chart-title"><h2>{METRICS.find(m => m[0] === metric)[1]}{view !== 'daily' ? ' (daily average)' : ''}</h2><span className="tiny">{title}</span></div>
          <ChartView tall label={`${METRICS.find(m => m[0] === metric)[1]} ${title}`} deps={[metric, view, rows]} build={c => {
            const vals = buckets.map(b => b[k]);
            const ds = [{ type: 'bar', label: METRICS.find(m => m[0] === metric)[1], data: vals, backgroundColor: metric === 'target' ? c.s2 : c.s1, borderRadius: { topLeft: 4, topRight: 4 }, borderSkipped: 'bottom', maxBarThickness: view === 'daily' ? 18 : 28, order: 2 }];
            if (metric === 'intake') ds.push({ type: 'line', label: 'Target', data: buckets.map(b => b.targetMl), borderColor: c.s2, borderWidth: 2, pointRadius: 0, pointHoverRadius: 4, tension: 0, stepped: false, spanGaps: true, order: 1 });
            if (metric === 'pct') ds.push({ type: 'line', label: '100%', data: buckets.map(() => 100), borderColor: c.s2, borderWidth: 1.5, borderDash: [6, 4], pointRadius: 0, pointHoverRadius: 0, order: 1 });
            const o = baseOptions(c, { yFmt: v => (metric === 'pct' ? `${v}%` : mlFmt(v)), xMaxTicks: view === 'daily' ? 7 : 12 });
            o.scales.y.suggestedMax = metric === 'pct' ? 110 : undefined;
            o.plugins.tooltip.callbacks = {
              title: i => buckets[i[0].dataIndex].label,
              label: i => ` ${i.dataset.label}: ${i.parsed.y == null ? '–' : metric === 'pct' && i.dataset.label !== 'Target' ? Math.round(i.parsed.y) + '%' : Math.round(i.parsed.y).toLocaleString() + ' mL'}`,
              afterBody: i => (view === 'daily' ? '' : `${buckets[i[0].dataIndex].days} day${buckets[i[0].dataIndex].days === 1 ? '' : 's'} logged`)
            };
            o.onClick = (_e, els) => { if (view === 'daily' && els[0]) setPickDay(buckets[els[0].index].key); };
            return { type: 'bar', data: { labels: buckets.map(b => b.short), datasets: ds }, options: o };
          }} />
          <div className="legend">
            <span><i style={{ background: metric === 'target' ? 'var(--series-2)' : 'var(--series-1)' }} />{METRICS.find(m => m[0] === metric)[1]}</span>
            {metric === 'intake' && <span><i className="line" style={{ background: 'var(--series-2)' }} />Target for that day</span>}
            {metric === 'pct' && <span><i className="dash" style={{ borderColor: 'var(--series-2)' }} />100% of that day's target</span>}
          </div>
        </section>
      )}

      {!empty && noSummary && <div className="callout"><div>Today is still in progress, so averages and streaks start once a day has finished.</div></div>}
      {!empty && !noSummary && (
        <div className="summary">
          <div className="stat"><div className="k">Average completion</div><div className="v num">{Math.round(sum.avgPct)}<small>%</small></div><div className="d">{sum.tracked} logged {sum.tracked === 1 ? 'day' : 'days'}</div></div>
          <div className="stat"><div className="k">Target reached</div><div className="v num">{sum.reached}<small>of {sum.tracked}</small></div><div className="d">{Math.round((sum.reached / sum.tracked) * 100)}% of days</div></div>
          <div className="stat"><div className="k">Average intake</div><div className="v num">{Math.round(sum.avgIntake).toLocaleString()}<small>mL</small></div><div className="d num">target {Math.round(sum.avgTarget).toLocaleString()}</div></div>
          <div className="stat"><div className="k">Streak</div><div className="v num">{sum.current}<small>{sum.current === 1 ? 'day' : 'days'}</small></div><div className="d">best {sum.best}</div></div>
        </div>
      )}
      {!empty && !noSummary && sum.trend && (
        <div className="callout"><div>
          {Math.abs(sum.trend.delta) < 3 ? <>Steady: average completion was about {Math.round(sum.trend.second)}% in both halves of this range.</>
            : sum.trend.delta > 0 ? <>Moving up: average completion rose from {Math.round(sum.trend.first)}% to {Math.round(sum.trend.second)}% across this range.</>
            : <>Lower lately: average completion went from {Math.round(sum.trend.first)}% to {Math.round(sum.trend.second)}% across this range.</>}
        </div></div>
      )}
      {!empty && !noSummary && sum.lowDays.length > 0 && (
        <section className="card"><h2>Lower-logged days</h2>
          <ul className="list" style={{ marginTop: 4 }}>{sum.lowDays.map(r => <li key={r.day}><button className="item" onClick={() => setPickDay(r.day)}><span className="t">{fmtDay(r.day)}</span><span className="s num">{r.intakeMl.toLocaleString()} of {r.targetMl.toLocaleString()} mL</span><span className="r num">{Math.round(r.pct)}%</span></button></li>)}</ul>
          <p className="tiny">Under 60% of that day's own target. This can reflect days you didn't log everything, not only lower intake.</p>
        </section>
      )}

      {(view === 'monthly' || view === 'yearly') && (
        <section className="card">
          <div className="chart-title"><h2>{view === 'monthly' ? fmtMonth(monthKey(anchor)) : `${anchor.slice(0, 4)} calendar`}</h2></div>
          <Heatmap rows={heatRows} mode={view === 'monthly' ? 'month' : 'year'} selected={pickDay} onSelect={setPickDay} />
        </section>
      )}

      {pickDay && pickDetail && pickDetail.day === pickDay && (
        <section className="card">
          <div className="card-head"><h2>{fmtDay(pickDay, { weekday: 'long', day: 'numeric', month: 'long' })}</h2><button className="link small" onClick={() => setPickDay(null)}>Close</button></div>
          {pickDetail.snapshot && pickDetail.intakes.length ? (
            <div className="bd num">
              <span>Logged</span><span>{fmtMl(pickDetail.intakeMl)}</span>
              <span>Final target</span><span>{fmtMl(pickDetail.snapshot.targetMl)}</span>
              {(pickDetail.snapshot.exerciseMl + pickDetail.snapshot.envMl) > 0 && <><span className="plus">of which activity and heat</span><span>+{(pickDetail.snapshot.exerciseMl + pickDetail.snapshot.envMl).toLocaleString()} mL</span></>}
              <span className="total">Completion</span><span className="total">{Math.round((pickDetail.intakeMl / pickDetail.snapshot.targetMl) * 100)}%</span>
            </div>
          ) : <p className="muted">Nothing was logged on this day.</p>}
        </section>
      )}

      {table && !empty && (
        <section className="card table-wrap"><table className="data num"><thead><tr><th>{view === 'daily' ? 'Day' : 'Period'}</th><th>Intake</th><th>Target</th><th>Left</th><th>%</th></tr></thead>
          <tbody>{buckets.map(b => <tr key={b.key}><td>{b.label}</td><td>{b.intakeMl == null ? '–' : Math.round(b.intakeMl)}</td><td>{b.targetMl == null ? '–' : Math.round(b.targetMl)}</td><td>{b.remainingMl == null ? '–' : Math.round(b.remainingMl)}</td><td>{b.pct == null ? '–' : Math.round(b.pct)}</td></tr>)}</tbody></table>
          {view !== 'daily' && <p className="tiny" style={{ marginTop: 6 }}>{avgNote}Completion is the average of each day's own percentage.</p>}
        </section>
      )}
    </>
  );
}
