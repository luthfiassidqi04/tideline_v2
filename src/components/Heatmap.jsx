import { useEffect, useRef, useState } from 'react';
import { addDays, daysInMonth, fmtDay, fmtMonth, dayRange } from '../lib/time.js';

const bin = pct => (pct < 25 ? 0 : pct < 50 ? 1 : pct < 75 ? 2 : pct < 100 ? 3 : 4);
const dowMon = key => { const [y, m, d] = key.split('-').map(Number); return (new Date(y, m - 1, d).getDay() + 6) % 7; };
const label = r => (r.hasData ? `${fmtDay(r.day)}: ${Math.round(r.intakeMl).toLocaleString()} of ${Math.round(r.targetMl).toLocaleString()} mL, ${Math.round(r.pct)}%` : `${fmtDay(r.day)}: nothing logged`);

export default function Heatmap({ rows, mode, selected, onSelect }) {
  const [tip, setTip] = useState(null);
  const scroller = useRef(null);
  // Year view: open on the most recent weeks rather than January.
  useEffect(() => { const el = scroller.current; if (el) { const today = new Date().toISOString().slice(0, 4); el.scrollLeft = rows[0].day.startsWith(today) ? el.scrollWidth : 0; } }, [rows, mode]);
  const by = new Map(rows.map(r => [r.day, r]));
  const first = rows[0].day, last = rows[rows.length - 1].day;
  const pad = dowMon(first);
  const cells = [...Array(pad).fill(null), ...dayRange(first, last).map(d => by.get(d) || { day: d, hasData: false })];

  const cell = (r, i) => {
    if (!r) return <span key={`p${i}`} className="heat-cell pad" />;
    const style = r.hasData ? { background: `var(--heat-${bin(r.pct)})`, color: `var(--heat-text-${bin(r.pct)})` } : undefined;
    return (
      <button key={r.day} className={`heat-cell${r.hasData ? '' : ' empty'}${selected === r.day ? ' sel' : ''}`} style={style} aria-label={label(r)} aria-pressed={selected === r.day}
        onClick={() => onSelect?.(r.day)}
        onPointerEnter={e => { const b = e.currentTarget.getBoundingClientRect(); setTip({ x: Math.min(window.innerWidth - 230, Math.max(8, b.left - 80)), y: b.top - 52, text: label(r) }); }}
        onPointerLeave={() => setTip(null)} onBlur={() => setTip(null)}>
        {mode === 'month' ? Number(r.day.slice(8)) : ''}
      </button>
    );
  };

  const legend = (
    <div className="heat-legend" aria-hidden="true">
      <span>Less</span>{[0, 1, 2, 3, 4].map(i => <i key={i} style={{ background: `var(--heat-${i})` }} />)}<span>More</span>
      <span style={{ marginLeft: 8 }}><i style={{ boxShadow: 'inset 0 0 0 1px var(--line)' }} /> nothing logged</span>
    </div>
  );
  const note = <p className="tiny" style={{ marginTop: 4 }}>Shade = that day's intake as a share of that day's own target: under 25%, 25–50%, 50–75%, 75–100%, reached.</p>;

  if (mode === 'month') {
    return (
      <div>
        <div className="heat" style={{ gridTemplateColumns: 'repeat(7, 1fr)' }}>
          {['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((d, i) => <div key={i} className="heat-dow">{d}</div>)}
          {cells.map(cell)}
        </div>
        {legend}{note}
        {tip && <div className="tip" style={{ left: tip.x, top: tip.y }}>{tip.text}</div>}
      </div>
    );
  }
  const cols = Math.ceil(cells.length / 7);
  const CELL = 14, GAP = 3;
  const monthLabels = [];
  dayRange(first, last).forEach((d, idx) => { if (d.slice(8) === '01') monthLabels.push({ col: Math.floor((idx + pad) / 7), m: d }); });
  return (
    <div>
      <div className="heat-year" ref={scroller}>
        <div style={{ position: 'relative', height: 16, width: cols * (CELL + GAP) }} aria-hidden="true">
          {monthLabels.map(l => <span key={l.m} className="tiny" style={{ position: 'absolute', left: l.col * (CELL + GAP) }}>{fmtMonth(l.m.slice(0, 7)).split(' ')[0].slice(0, 3)}</span>)}
        </div>
        <div className="heat" style={{ gridAutoFlow: 'column', gridTemplateRows: `repeat(7, ${CELL}px)`, gridAutoColumns: `${CELL}px`, gap: GAP }}>
          {cells.map((r, i) => (r ? (
            <button key={r.day} className={`heat-cell${r.hasData ? '' : ' empty'}${selected === r.day ? ' sel' : ''}`} style={r.hasData ? { background: `var(--heat-${bin(r.pct)})`, aspectRatio: 'auto' } : { aspectRatio: 'auto' }}
              aria-label={label(r)} aria-pressed={selected === r.day} onClick={() => onSelect?.(r.day)}
              onPointerEnter={e => { const b = e.currentTarget.getBoundingClientRect(); setTip({ x: Math.min(window.innerWidth - 230, Math.max(8, b.left - 80)), y: b.top - 52, text: label(r) }); }}
              onPointerLeave={() => setTip(null)} onBlur={() => setTip(null)} />
          ) : <span key={`p${i}`} className="heat-cell pad" style={{ aspectRatio: 'auto' }} />))}
        </div>
      </div>
      {legend}{note}
      {tip && <div className="tip" style={{ left: tip.x, top: tip.y }}>{tip.text}</div>}
    </div>
  );
}
export { addDays, daysInMonth };
