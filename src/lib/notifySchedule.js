// Pure schedule planner for native (Capacitor) local notifications.
// Simulates notifyRules.evaluate() minute by minute over the rest of today, assuming no
// further intake is logged while the app is closed, so the OS can fire exact local notifications.
import { evaluate, emptySent, fullSettings, MAX_IDLE_PER_DAY, MAX_PACE_PER_DAY } from './notifyRules.js';
import { dayKey, dayStart, addDays, hhmmToMin } from './time.js';

const MIN = 60000;
const SCHEDULED_TYPES = ['idle', 'pace', 'summary'];

/**
 * @param {object} opts
 * @param {number} opts.now
 * @param {object} opts.settings notifications part of settings (partial allowed)
 * @param {object|null} opts.state { target, intakeMl, lastIntakeTs, adjustments } for today
 * @param {object|null} [opts.sent] persisted notification bookkeeping (meta notifState)
 * @param {number|null} [opts.nextDayTarget] baseline target used for tomorrow's summary
 * @returns {Array<{at:number,type:string,title:string,body:string,tag:string}>}
 */
export function planNotifications({ now, settings, state, sent = null, nextDayTarget = null }) {
  const s = fullSettings(settings || {});
  const out = [];

  if (state && state.target > 0 && SCHEDULED_TYPES.some(k => s[k].enabled)) {
    const today = dayKey(now);
    const tomorrowStart = dayStart(addDays(today, 1));
    let t = Math.floor(now / MIN) * MIN + MIN;   // next whole minute after now
    let simSent = sent;
    while (t < tomorrowStart) {
      const r = evaluate({
        now: t, settings: s, sent: simSent, events: ['tick'],
        state: { target: state.target, intakeMl: state.intakeMl || 0, lastIntakeTs: state.lastIntakeTs || null, adjustments: state.adjustments || {} }
      });
      for (const n of r.notifications) out.push({ at: t, type: n.type, title: n.title, body: n.body, tag: n.tag });
      simSent = r.sent;
      t += MIN;
    }
  }

  // Next day's daily summary: only fires if the app wasn't opened that day, so baseline / no intake is accurate.
  if (s.summary.enabled && nextDayTarget > 0) {
    const tomorrow = addDays(dayKey(now), 1);
    const at = dayStart(tomorrow) + hhmmToMin(s.summary.time) * MIN;
    const r = evaluate({
      now: at, settings: s, sent: emptySent(tomorrow), events: ['tick'],
      state: { target: nextDayTarget, intakeMl: 0, lastIntakeTs: null, adjustments: { exerciseMl: 0, envMl: 0 } }
    });
    for (const n of r.notifications.filter(x => x.type === 'summary')) out.push({ at, type: n.type, title: n.title, body: n.body, tag: n.tag });
  }

  out.sort((a, b) => a.at - b.at);
  return out;
}

/**
 * Carry forward notifications from the previously saved plan that are due at or before `now`.
 * The OS fired them while the app was closed, so advance the daily counters/summary state
 * (bounded by the daily caps) before computing the next plan.
 */
export function reconcileSent(sent, prevPlan, now) {
  const due = (prevPlan || []).filter(e => e && Number.isFinite(e.at) && e.at <= now).sort((a, b) => a.at - b.at);
  if (!due.length) return sent;
  let cur = sent && sent.day
    ? { ...emptySent(sent.day), ...sent }
    : { ...emptySent(dayKey(due[0].at)), summaryDay: sent?.summaryDay ?? null };
  for (const e of due) {
    const d = dayKey(e.at);
    if (d > cur.day) {
      const summaryDay = cur.summaryDay;
      cur = { ...emptySent(d), summaryDay };
    }
    if (e.type === 'idle') {
      if (d === cur.day && cur.idleCount < MAX_IDLE_PER_DAY && e.at > (cur.lastIdleTs || 0)) {
        cur.idleCount += 1;
        cur.lastIdleTs = e.at;
      }
    } else if (e.type === 'pace') {
      if (d === cur.day && cur.paceCount < MAX_PACE_PER_DAY && e.at > (cur.lastPaceTs || 0)) {
        cur.paceCount += 1;
        cur.lastPaceTs = e.at;
      }
    } else if (e.type === 'summary') {
      if (!cur.summaryDay || d > cur.summaryDay) cur.summaryDay = d;
    }
  }
  return cur;
}
