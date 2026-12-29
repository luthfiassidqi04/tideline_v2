import { hhmmToMin, minOfDay, dayKey } from './time.js';

export const DEFAULT_NOTIFICATIONS = {
  schedule: { wake: '07:00', sleep: '22:00' },
  wakeUp: { enabled: false },
  idle: { enabled: false, afterMin: 180, maxUnanswered: 3 },
  pace: { enabled: false, behindPct: 25 },
  summary: { enabled: false },
  completion: { enabled: false }
};

export const MAX_PACE_PER_DAY = 2;
export const WAKE_WINDOW_MIN = 30;
const PACE_GAP_MIN = 180, SUMMARY_WINDOW_MIN = 240;

/** Summary fires 1 hour before bedtime (00:00 treated as end of day). */
export function summaryMinFromSleep(sleep) {
  const rawBed = hhmmToMin(sleep);
  const bed = rawBed === 0 ? 1440 : rawBed;
  return ((bed - 60) + 1440) % 1440;
}

/** Format minutes-of-day (0..1439) as HH:MM. */
export function minToHHMM(min) {
  const m = ((min % 1440) + 1440) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
}

/** True when sleep time is after wake-up time within the same calendar day (00:00 counts as midnight end-of-day). */
export function isValidSchedule(schedule) {
  const wake = hhmmToMin(schedule?.wake);
  const rawBed = hhmmToMin(schedule?.sleep);
  const bed = rawBed === 0 ? 1440 : rawBed;
  return bed > wake;
}

/** Fill in defaults for a (possibly partial or legacy quiet-hours) notifications settings object. */
export function fullSettings(n = {}) {
  const legacyWake = n.quiet?.end ?? DEFAULT_NOTIFICATIONS.schedule.wake;
  const legacySleep = n.quiet?.start ?? DEFAULT_NOTIFICATIONS.schedule.sleep;
  return {
    schedule: {
      wake: n.schedule?.wake ?? legacyWake,
      sleep: n.schedule?.sleep ?? legacySleep
    },
    wakeUp: { ...DEFAULT_NOTIFICATIONS.wakeUp, ...n.wakeUp },
    idle: { ...DEFAULT_NOTIFICATIONS.idle, ...n.idle },
    pace: { ...DEFAULT_NOTIFICATIONS.pace, ...n.pace },
    summary: { enabled: !!(n.summary?.enabled ?? DEFAULT_NOTIFICATIONS.summary.enabled) },
    completion: { ...DEFAULT_NOTIFICATIONS.completion, ...n.completion }
  };
}

export function emptySent(day) {
  return {
    day,
    wakeUpDay: null,
    idleCount: 0,
    idleUnanswered: 0,
    idleAnchorTs: 0,
    lastIdleTs: 0,
    paceCount: 0,
    lastPaceTs: 0,
    summaryDay: null,
    completionCount: 0,
    completionTarget: 0
  };
}

const mlText = n => `${Math.round(n).toLocaleString()} mL`;

/**
 * Pure decision function, used by both the page and the service worker.
 * state: { target, intakeMl, lastIntakeTs (today only, or null), adjustments:{exerciseMl, envMl} }
 * sent: bookkeeping from previous evaluations (persisted with compare-and-set)
 * Returns { notifications:[{type,title,body,tag}], sent } — `sent` is the updated bookkeeping.
 */
export function evaluate({ now, settings, state, sent: sentIn, events = ['tick'] }) {
  const n = fullSettings(settings);
  const today = dayKey(now);
  let sent = sentIn && sentIn.day === today
    ? { ...emptySent(today), ...sentIn, wakeUpDay: sentIn.wakeUpDay ?? null, summaryDay: sentIn.summaryDay ?? null }
    : { ...emptySent(today), wakeUpDay: sentIn?.wakeUpDay ?? null, summaryDay: sentIn?.summaryDay ?? null };
  const out = [];
  const nowMin = minOfDay(now);
  const wake = hhmmToMin(n.schedule.wake);
  const rawBed = hhmmToMin(n.schedule.sleep);
  const bed = rawBed === 0 ? 1440 : rawBed;
  const validWindow = bed > wake;
  const awake = validWindow && nowMin >= wake && nowMin < bed;
  const target = state.target, intake = state.intakeMl || 0;
  const lastIntakeTs = state.lastIntakeTs || 0;
  const reached = target > 0 && intake >= target;

  // Logging a newer drink resets the unanswered idle streak so reminders resume for the rest of the day.
  if (lastIntakeTs > (sent.idleAnchorTs || 0)) {
    sent.idleUnanswered = 0;
    sent.idleAnchorTs = lastIntakeTs;
  }

  // (0) Morning wake-up reminder (once per day, skipped if user already logged earlier today or within grace window passed)
  if (n.wakeUp.enabled && awake && !reached && target > 0 && sent.wakeUpDay !== today && events.includes('tick')) {
    const late = nowMin - wake;
    if (late >= 0 && late <= WAKE_WINDOW_MIN && !lastIntakeTs) {
      out.push({
        type: 'wakeUp', tag: 'tideline-wakeup',
        title: 'Good morning',
        body: 'Start your day with some water when you\'re ready.'
      });
      sent.wakeUpDay = today;
    }
  }

  // (d) Completion: once per day, again only if the target was raised by 250 mL+ after the earlier notice and then reached again.
  if (n.completion.enabled && reached && events.includes('intake')) {
    const first = sent.completionCount === 0;
    const raised = sent.completionCount > 0 && sent.completionCount < 2 && target >= sent.completionTarget + 250;
    if (first || raised) {
      out.push({
        type: 'completion', tag: 'tideline-completion',
        title: 'Daily target reached',
        body: `You've logged ${mlText(intake)} against today's estimate of ${mlText(target)}. That's enough for today — drink to thirst from here.`
      });
      sent.completionCount += 1; sent.completionTarget = target;
    }
  }

  // (a) Extended period without logged intake: no fixed daily cap while waking, but pauses after N unanswered nudges until user logs again.
  if (n.idle.enabled && awake && !reached && target > 0 && events.includes('tick')) {
    const wakeTs = new Date(now).setHours(Math.floor(wake / 60), wake % 60, 0, 0);
    const ref = Math.max(lastIntakeTs, wakeTs);
    const idleMin = (now - ref) / 60000;
    const gapOk = !sent.lastIdleTs || (now - sent.lastIdleTs) / 60000 >= n.idle.afterMin;
    const maxUn = Number.isFinite(n.idle.maxUnanswered) ? n.idle.maxUnanswered : DEFAULT_NOTIFICATIONS.idle.maxUnanswered;
    const pauseOk = maxUn <= 0 || (sent.idleUnanswered || 0) < maxUn;
    if (idleMin >= n.idle.afterMin && gapOk && pauseOk) {
      const hrs = Math.floor(idleMin / 60);
      out.push({
        type: 'idle', tag: 'tideline-idle', title: 'Nothing logged for a while',
        body: lastIntakeTs
          ? `Your last entry was ${hrs >= 1 ? `${hrs} h` : `${Math.round(idleMin)} min`} ago. If you've had something to drink, add it when convenient.`
          : `No entries yet today. Add what you've had when convenient.`
      });
      sent.idleCount = (sent.idleCount || 0) + 1;
      sent.idleUnanswered = (sent.idleUnanswered || 0) + 1;
      sent.idleAnchorTs = lastIntakeTs;
      sent.lastIdleTs = now;
    }
  }

  // (b) Behind a reasonable pace (linear across the waking day), gentle wording, no catch-up amounts.
  if (n.pace.enabled && awake && !reached && target > 0 && events.includes('tick')) {
    const span = bed - wake;
    const elapsed = nowMin - wake;
    const expected = Math.min(1, elapsed / span);
    const pct = (intake / target) * 100;
    const gapOk = !sent.lastPaceTs || (now - sent.lastPaceTs) / 60000 >= PACE_GAP_MIN;
    if (elapsed >= 240 && expected < 0.9 && pct < expected * 100 - n.pace.behindPct && gapOk && sent.paceCount < MAX_PACE_PER_DAY) {
      out.push({
        type: 'pace', tag: 'tideline-pace', title: 'A little behind your usual pace',
        body: `${Math.round(pct)}% of today's estimate is logged. There's no need to catch up quickly — sip whenever you're thirsty.`
      });
      sent.paceCount += 1; sent.lastPaceTs = now;
    }
  }

  // (c) Daily summary 1 hour before bedtime (skipped if it would arrive more than 4 h late)
  if (n.summary.enabled && validWindow && sent.summaryDay !== today && events.includes('tick')) {
    const at = summaryMinFromSleep(n.schedule.sleep);
    const late = nowMin - at;
    if (late >= 0 && late <= SUMMARY_WINDOW_MIN && target > 0 && (awake || late <= 30)) {
      const pct = Math.round((intake / target) * 100);
      const adj = (state.adjustments?.exerciseMl || 0) + (state.adjustments?.envMl || 0);
      out.push({
        type: 'summary', tag: 'tideline-summary', title: 'Your day in water',
        body: `${mlText(intake)} logged of ${mlText(target)} (${pct}%).` + (adj > 0 ? ` Activity and heat added ${mlText(adj)} to today's target.` : '')
      });
      sent.summaryDay = today;
    }
  }
  return { notifications: out, sent };
}
