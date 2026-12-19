const pad = n => String(n).padStart(2, '0');

export function dayKey(ts) {
  const d = new Date(ts);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
export function dayStart(key) {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d, 0, 0, 0, 0).getTime();
}
export function addDays(key, n) {
  const [y, m, d] = key.split('-').map(Number);
  return dayKey(new Date(y, m - 1, d + n, 12).getTime());
}
export function daysBetween(a, b) { return Math.round((dayStart(b) - dayStart(a)) / 86400000); }
export function dayRange(from, to) {
  const out = []; let k = from; let guard = 0;
  while (k <= to && guard++ < 4000) { out.push(k); k = addDays(k, 1); }
  return out;
}
export function startOfWeek(key) { // Monday-based
  const [y, m, d] = key.split('-').map(Number);
  const dow = (new Date(y, m - 1, d).getDay() + 6) % 7;
  return addDays(key, -dow);
}
export function monthKey(key) { return key.slice(0, 7); }
export function addMonths(mk, n) {
  const [y, m] = mk.split('-').map(Number);
  const d = new Date(y, m - 1 + n, 1);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
}
export function daysInMonth(mk) { const [y, m] = mk.split('-').map(Number); return new Date(y, m, 0).getDate(); }

export function hhmmToMin(s) { const [h, m] = (s || '0:0').split(':').map(Number); return h * 60 + (m || 0); }
export function minOfDay(ts) { const d = new Date(ts); return d.getHours() * 60 + d.getMinutes(); }

const timeFmt = new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit' });
export const fmtTime = ts => timeFmt.format(new Date(ts));
export function fmtDay(key, opts = { weekday: 'short', day: 'numeric', month: 'short' }) {
  return new Intl.DateTimeFormat(undefined, opts).format(new Date(dayStart(key) + 12 * 3600000));
}
export function fmtMonth(mk) { return new Intl.DateTimeFormat(undefined, { month: 'long', year: 'numeric' }).format(new Date(`${mk}-15T12:00:00`)); }
export function relativeDayLabel(key, today) {
  const diff = daysBetween(key, today);
  if (diff === 0) return 'Today';
  if (diff === 1) return 'Yesterday';
  return fmtDay(key, { weekday: 'long', day: 'numeric', month: 'short' });
}

// <input type="datetime-local"> helpers (local time, no timezone suffix)
export function toLocalInput(ts) {
  const d = new Date(ts);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
export function fromLocalInput(s) { const t = new Date(s).getTime(); return Number.isFinite(t) ? t : null; }

export const fmtMl = ml => ml == null ? '–' : `${Math.round(ml).toLocaleString()} mL`;
export const fmtNum = n => n == null ? '–' : Math.round(n).toLocaleString();
