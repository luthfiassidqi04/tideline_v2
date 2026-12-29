// Pure schedule planner for native (Capacitor) local notifications.
// Simulates notifyRules.evaluate() minute by minute over the rest of today, assuming no
// further intake is logged while the app is closed, so the OS can fire exact local notifications.
import { evaluate, emptySent, fullSettings, isValidSchedule, summaryMinFromSleep, MAX_PACE_PER_DAY } from './notifyRules.js';
import { dayKey, dayStart, addDays, hhmmToMin } from './time.js';

const MIN = 60000;
const SCHEDULED_TYPES = ['wakeUp', 'idle', 'pace', 'summary'];
export const WAKE_UP_DAYS_AHEAD = 7;

/**
 * @param {object} opts
 * @param {number} opts.now
 * @param {object} opts.settings notifications part of settings (partial allowed)
 * @param {object|null} opts.state { target, intakeMl, lastIntakeTs, adjustments } for today
 * @param {object|null} [opts.sent] persisted notification bookkeeping (meta notifState)
 * @param {number|null} [opts.nextDayTarget] baseline target used for tomorrow's summary
 * @returns {Array<{at:number,type:string,title:string,body:string,tag:string,anchorTs?:number}>}
 */
export function planNotifications({ now, settings, state, sent = null, nextDayTarget = null }) {
  const s = fullSettings(settings || {});
  const out = [];
  const today = dayKey(now);

  if (state && state.target > 0 && isValidSchedule(s.schedule) && SCHEDULED_TYPES.some(k => s[k].enabled)) {
    const tomorrowStart = dayStart(addDays(today, 1));
    let t = Math.floor(now / MIN) * MIN + MIN;   // next whole minute after now
    let simSent = sent;
    const anchorTs = state.lastIntakeTs || 0;
    while (t < tomorrowStart) {
      const r = evaluate({
        now: t, settings: s, sent: simSent, events: ['tick'],
        state: { target: state.target, intakeMl: state.intakeMl || 0, lastIntakeTs: state.lastIntakeTs || null, adjustments: state.adjustments || {} }
      });
      for (const n of r.notifications) {
        const entry = { at: t, type: n.type, title: n.title, body: n.body, tag: n.tag };
        if (n.type === 'idle') entry.anchorTs = anchorTs;
        out.push(entry);
      }
      simSent = r.sent;
      t += MIN;
    }
  }

  // Upcoming mornings' wake-up reminders (one-shots so skipping today after an early log stays simple).
  if (s.wakeUp.enabled && isValidSchedule(s.schedule)) {
    const wakeMin = hhmmToMin(s.schedule.wake);
    for (let d = 1; d <= WAKE_UP_DAYS_AHEAD; d++) {
      const futureDay = addDays(today, d);
      const at = dayStart(futureDay) + wakeMin * MIN;
      const r = evaluate({
        now: at, settings: s, sent: emptySent(futureDay), events: ['tick'],
        state: { target: nextDayTarget > 0 ? nextDayTarget : 1, intakeMl: 0, lastIntakeTs: null, adjustments: { exerciseMl: 0, envMl: 0 } }
      });
      for (const n of r.notifications.filter(x => x.type === 'wakeUp')) {
        out.push({ at, type: n.type, title: n.title, body: n.body, tag: n.tag });
      }
    }
  }

  // Next day's daily summary (1 hour before bedtime): only fires if the app wasn't opened that day.
  if (s.summary.enabled && isValidSchedule(s.schedule) && nextDayTarget > 0) {
    const tomorrow = addDays(today, 1);
    const at = dayStart(tomorrow) + summaryMinFromSleep(s.schedule.sleep) * MIN;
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
 * The OS fired them while the app was closed, so advance the daily counters/summary/wake-up state
 * before computing the next plan.
 */
export function reconcileSent(sent, prevPlan, now) {
  const due = (prevPlan || []).filter(e => e && Number.isFinite(e.at) && e.at <= now).sort((a, b) => a.at - b.at);
  if (!due.length) return sent;
  let cur = sent && sent.day
    ? { ...emptySent(sent.day), ...sent, wakeUpDay: sent.wakeUpDay ?? null, summaryDay: sent.summaryDay ?? null }
    : { ...emptySent(dayKey(due[0].at)), wakeUpDay: sent?.wakeUpDay ?? null, summaryDay: sent?.summaryDay ?? null };
  for (const e of due) {
    const d = dayKey(e.at);
    if (d > cur.day) {
      const summaryDay = cur.summaryDay;
      const wakeUpDay = cur.wakeUpDay;
      cur = { ...emptySent(d), summaryDay, wakeUpDay };
    }
    if (e.type === 'wakeUp') {
      if (!cur.wakeUpDay || d > cur.wakeUpDay) cur.wakeUpDay = d;
    } else if (e.type === 'idle') {
      if (d === cur.day && e.at > (cur.lastIdleTs || 0)) {
        const anchor = Number.isFinite(e.anchorTs) ? e.anchorTs : (cur.idleAnchorTs || 0);
        if (anchor > (cur.idleAnchorTs || 0)) {
          cur.idleUnanswered = 1;
          cur.idleAnchorTs = anchor;
        } else {
          cur.idleUnanswered = (cur.idleUnanswered || 0) + 1;
          cur.idleAnchorTs = anchor;
        }
        cur.idleCount = (cur.idleCount || 0) + 1;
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
