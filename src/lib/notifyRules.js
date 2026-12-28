import { hhmmToMin, minOfDay, dayKey } from './time.js';

export const DEFAULT_NOTIFICATIONS = {
  idle: { enabled: false, afterMin: 180 },
  pace: { enabled: false, behindPct: 25 },
  summary: { enabled: false, time: '21:00' },
  completion: { enabled: false },
  quiet: { start: '22:00', end: '07:00' }
};

export const MAX_IDLE_PER_DAY = 3, MAX_PACE_PER_DAY = 2;
const PACE_GAP_MIN = 180, SUMMARY_WINDOW_MIN = 240;

/** Fill in defaults for a (possibly partial) notifications settings object. */
export function fullSettings(n = {}) {
  return {
    idle: { ...DEFAULT_NOTIFICATIONS.idle, ...n.idle }, pace: { ...DEFAULT_NOTIFICATIONS.pace, ...n.pace },
    summary: { ...DEFAULT_NOTIFICATIONS.summary, ...n.summary }, completion: { ...DEFAULT_NOTIFICATIONS.completion, ...n.completion },
    quiet: { ...DEFAULT_NOTIFICATIONS.quiet, ...n.quiet }
  };
}

export function emptySent(day) {
  return { day, idleCount: 0, lastIdleTs: 0, paceCount: 0, lastPaceTs: 0, summaryDay: null, completionCount: 0, completionTarget: 0 };
}

const mlText = n => `${Math.round(n).toLocaleString()} mL`;

/**
 * Pure decision function, used by both the page and the service worker.
 * state: { target, intakeMl, lastIntakeTs (today only, or null), adjustments:{exerciseMl, envMl}, summaryAvailable }
 * sent: bookkeeping from previous evaluations (persisted with compare-and-set)
 * Returns { notifications:[{type,title,body,tag}], sent } — `sent` is the updated bookkeeping.
 */
export function evaluate({ now, settings, state, sent: sentIn, events = ['tick'] }) {
  const n = { ...DEFAULT_NOTIFICATIONS, ...settings };
  const today = dayKey(now);
  let sent = sentIn && sentIn.day === today ? { ...sentIn } : { ...emptySent(today), summaryDay: sentIn?.summaryDay ?? null };
  const out = [];
  const nowMin = minOfDay(now);
  const wake = hhmmToMin(n.quiet.end), bed = hhmmToMin(n.quiet.start);
  const awake = bed > wake ? (nowMin >= wake && nowMin < bed) : (nowMin >= wake || nowMin < bed);
  const target = state.target, intake = state.intakeMl || 0;
  const reached = target > 0 && intake >= target;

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

  // (a) Extended period without logged intake
  if (n.idle.enabled && awake && !reached && target > 0 && events.includes('tick')) {
    const wakeTs = new Date(now).setHours(Math.floor(wake / 60), wake % 60, 0, 0);
    const ref = Math.max(state.lastIntakeTs || 0, wakeTs);
    const idleMin = (now - ref) / 60000;
    const gapOk = !sent.lastIdleTs || (now - sent.lastIdleTs) / 60000 >= n.idle.afterMin;
    if (idleMin >= n.idle.afterMin && gapOk && sent.idleCount < MAX_IDLE_PER_DAY) {
      const hrs = Math.floor(idleMin / 60);
      out.push({
        type: 'idle', tag: 'tideline-idle', title: 'Nothing logged for a while',
        body: state.lastIntakeTs
          ? `Your last entry was ${hrs >= 1 ? `${hrs} h` : `${Math.round(idleMin)} min`} ago. If you've had something to drink, add it when convenient.`
          : `No entries yet today. Add what you've had when convenient.`
      });
      sent.idleCount += 1; sent.lastIdleTs = now;
    }
  }

  // (b) Behind a reasonable pace (linear across the waking day), gentle wording, no catch-up amounts.
  if (n.pace.enabled && awake && !reached && target > 0 && events.includes('tick')) {
    const span = ((bed - wake) + 1440) % 1440 || 1440;
    const elapsed = ((nowMin - wake) + 1440) % 1440;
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

  // (c) Daily summary at the chosen time (skipped if it would arrive more than 4 h late)
  if (n.summary.enabled && sent.summaryDay !== today && events.includes('tick')) {
    const at = hhmmToMin(n.summary.time);
    const late = nowMin - at;
    // Quiet hours apply unless the summary is (nearly) on time, e.g. the user chose a time inside quiet hours.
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
