// Shared by the page and the service worker: reads IndexedDB, asks the pure rules what to send,
// claims the send with compare-and-set (so the page and the service worker never both send it), then delivers.
import { getMeta, get, byDay, casMeta } from './db.js';
import { evaluate, DEFAULT_NOTIFICATIONS } from './notifyRules.js';
import { dayKey } from './time.js';

export const PERIODIC_TAG = 'tideline-check';

function fullSettings(n = {}) {
  return {
    idle: { ...DEFAULT_NOTIFICATIONS.idle, ...n.idle }, pace: { ...DEFAULT_NOTIFICATIONS.pace, ...n.pace },
    summary: { ...DEFAULT_NOTIFICATIONS.summary, ...n.summary }, completion: { ...DEFAULT_NOTIFICATIONS.completion, ...n.completion },
    quiet: { ...DEFAULT_NOTIFICATIONS.quiet, ...n.quiet }
  };
}
export const anyEnabled = n => !!n && ['idle', 'pace', 'summary', 'completion'].some(k => n[k]?.enabled);

export async function checkAndNotify({ events = ['tick'], deliver, now = Date.now() }) {
  const settings = (await getMeta('settings'))?.value;
  if (!settings || !anyEnabled(settings.notifications)) return [];
  const day = dayKey(now);
  const [snap, intakes, meta] = await Promise.all([get('snapshots', day), byDay('intakes', day), getMeta('notifState')]);
  if (!snap) return [];
  const state = {
    target: snap.targetMl,
    intakeMl: intakes.reduce((s, r) => s + r.ml, 0),
    lastIntakeTs: intakes.reduce((m, r) => Math.max(m, r.ts), 0) || null,
    adjustments: { exerciseMl: snap.exerciseMl, envMl: snap.envMl }
  };
  const { notifications, sent } = evaluate({ now, settings: fullSettings(settings.notifications), state, sent: meta?.value, events });
  const changed = JSON.stringify(sent) !== JSON.stringify(meta?.value);
  if (!changed && !notifications.length) return [];
  const claimed = await casMeta('notifState', meta?.rev || 0, sent);
  if (!claimed) return [];
  for (const n of notifications) await deliver(n);
  return notifications;
}
