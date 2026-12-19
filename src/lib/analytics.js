import { startOfWeek, monthKey, addDays, dayKey, dayStart } from './time.js';

const avg = a => (a.length ? a.reduce((s, v) => s + v, 0) / a.length : null);

/** Group per-day rows and average only the days that have logged data. Completion = mean of each day's own %. */
export function aggregate(rows, keyFn) {
  const groups = new Map();
  for (const r of rows) {
    const k = keyFn(r.day);
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(r);
  }
  return [...groups.entries()].map(([key, rs]) => {
    const d = rs.filter(r => r.hasData);
    return {
      key, days: d.length,
      intakeMl: avg(d.map(r => r.intakeMl)), targetMl: avg(d.map(r => r.targetMl)),
      remainingMl: avg(d.map(r => r.remainingMl)), pct: avg(d.map(r => r.pct))
    };
  });
}
export const weekKey = day => startOfWeek(day);
export const yearKey = day => day.slice(0, 4);
export { monthKey };

export function streaks(rows) {
  let best = 0, run = 0;
  for (const r of rows) { if (r.hasData && r.pct >= 100) { run++; best = Math.max(best, run); } else run = 0; }
  // current streak: walk back from the last day; an unfinished today that hasn't reached its target yet doesn't break it
  let cur = 0, i = rows.length - 1;
  const todayKey = dayKey(Date.now());
  if (i >= 0 && rows[i].day === todayKey && !(rows[i].hasData && rows[i].pct >= 100)) i--;
  for (; i >= 0; i--) { if (rows[i].hasData && rows[i].pct >= 100) cur++; else break; }
  return { best, current: cur };
}

export function summarize(rows) {
  const d = rows.filter(r => r.hasData);
  const lowDays = d.filter(r => r.pct < 60).sort((a, b) => a.pct - b.pct).slice(0, 3);
  let trend = null;
  if (d.length >= 6) {
    const h = Math.floor(d.length / 2);
    const first = avg(d.slice(0, h).map(r => r.pct)), second = avg(d.slice(h).map(r => r.pct));
    trend = { first, second, delta: second - first };
  }
  return {
    tracked: d.length, total: rows.length,
    avgPct: avg(d.map(r => r.pct)), avgIntake: avg(d.map(r => r.intakeMl)), avgTarget: avg(d.map(r => r.targetMl)),
    reached: d.filter(r => r.pct >= 100).length, lowDays, trend, ...streaks(rows)
  };
}

/** Hour-by-hour intake, cumulative intake and the target as it stood through the day. */
export function hourlySeries(detail, nowTs = Date.now()) {
  const { day, intakes, log, snapshot } = detail;
  const start = dayStart(day), end = start + 86400000;
  const perHour = Array(24).fill(0);
  for (const r of intakes) perHour[Math.min(23, Math.max(0, Math.floor((r.ts - start) / 3600000)))] += r.ml;
  const cumulative = []; let run = 0;
  for (let h = 0; h < 24; h++) {
    run += perHour[h];
    cumulative.push(start + (h + 1) * 3600000 <= nowTs || nowTs >= end ? run : (start + h * 3600000 <= nowTs ? run : null));
  }
  const final = snapshot?.targetMl ?? null;
  const steps = log.filter(l => l.ts >= start && l.ts < end).sort((a, b) => a.ts - b.ts);
  const first = steps[0];
  const targetAt = t => {
    if (final == null) return null;
    if (!steps.length) return final;
    if (t < first.ts) return first.prevMl ?? first.targetMl;
    const last = steps[steps.length - 1];
    if (t >= last.ts) return final;
    let v = first.targetMl;
    for (const s of steps) if (s.ts <= t) v = s.targetMl;
    return v;
  };
  const target = Array.from({ length: 24 }, (_, h) => targetAt(start + (h + 1) * 3600000 - 1));
  return { perHour, cumulative, target, totalMl: run, final };
}
export { addDays };
