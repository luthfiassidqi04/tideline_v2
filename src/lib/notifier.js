import { LocalNotifications } from '@capacitor/local-notifications';
import { checkAndNotify, PERIODIC_TAG, anyEnabled } from './notifyRunner.js';
import { planNotifications, reconcileSent } from './notifySchedule.js';
import { getMeta, setMeta, casMeta, get, byDay } from './db.js';
import { dayKey } from './time.js';
import { loadProfile, loadSettings } from './repo.js';
import { computeBaseline } from './science/baseline.js';
import { isNative } from './platform.js';

export const notificationsSupported = () => isNative() || (typeof Notification !== 'undefined' && 'serviceWorker' in navigator);

export async function getPermission() {
  if (isNative()) {
    try { return (await LocalNotifications.checkPermissions()).display; } catch { return 'denied'; }
  }
  return typeof Notification === 'undefined' ? 'unsupported' : Notification.permission;
}

export async function requestPermission() {
  if (isNative()) {
    try { return (await LocalNotifications.requestPermissions()).display; } catch { return 'denied'; }
  }
  if (!notificationsSupported()) return 'unsupported';
  return Notification.requestPermission();
}

// ---------------- web / PWA delivery ----------------

async function showSystem(n) {
  try {
    const reg = await navigator.serviceWorker.getRegistration();
    if (!reg) return false;
    await reg.showNotification(n.title, { body: n.body, tag: n.tag, icon: 'icons/icon-192.png', badge: 'icons/badge-96.png', data: { type: n.type }, renotify: false });
    return true;
  } catch (e) { console.warn('Could not show notification', e); return false; }
}

/** Evaluate notification rules now. Every notice goes to the system tray; if the app is on screen it is also shown inside the app. */
export async function runCheck(events, inAppToast) {
  if ((await getPermission()) !== 'granted') return [];
  return checkAndNotify({
    events,
    deliver: async n => {
      if (isNative()) {
        try { await showNative(n, NATIVE_IMMEDIATE_ID); }
        catch (e) { console.warn('Could not show notification', e); inAppToast(`${n.title}. ${n.body}`); }
        return;
      }
      const shown = await showSystem(n);
      if (document.visibilityState === 'visible' || !shown) inAppToast(`${n.title}. ${n.body}`);
    }
  });
}

export async function sendTest() {
  if (isNative()) {
    try {
      await showNative({ type: 'test', title: 'Tideline notifications are on', body: 'This is a test. Real reminders follow your settings.' }, NATIVE_TEST_ID);
      return true;
    } catch (e) { console.warn('Could not show notification', e); return false; }
  }
  return showSystem({ type: 'test', tag: 'tideline-test', title: 'Tideline notifications are on', body: 'This is a test. Real reminders follow your settings.' });
}

/** Ask Chrome to wake the service worker occasionally. Returns a short status for the settings screen. */
export async function syncPeriodic(enable) {
  if (isNative()) { scheduleNativeSoon(0); return enable ? 'on' : 'off'; }
  try {
    const reg = await navigator.serviceWorker.ready;
    if (!('periodicSync' in reg)) return 'unsupported';
    if (!enable) { await reg.periodicSync.unregister(PERIODIC_TAG); return 'off'; }
    const status = await navigator.permissions.query({ name: 'periodic-background-sync' });
    if (status.state !== 'granted') return 'denied';
    await reg.periodicSync.register(PERIODIC_TAG, { minInterval: 60 * 60 * 1000 });
    return 'on';
  } catch { return 'unsupported'; }
}
export async function periodicStatus() {
  if (isNative()) return 'native';
  try {
    const reg = await navigator.serviceWorker.ready;
    if (!('periodicSync' in reg)) return 'unsupported';
    const tags = await reg.periodicSync.getTags();
    return tags.includes(PERIODIC_TAG) ? 'on' : 'off';
  } catch { return 'unsupported'; }
}

// ---------------- native (Capacitor Android) delivery ----------------

const NATIVE_CHANNEL = 'tideline-reminders';
const NATIVE_SCHEDULE_BASE = 41000;   // scheduled reminders use 41000..41099
const NATIVE_SCHEDULE_SPAN = 100;
const NATIVE_TEST_ID = 40999;
const NATIVE_IMMEDIATE_ID = 40998;    // completion, fired immediately on logging
const isScheduleId = id => id >= NATIVE_SCHEDULE_BASE && id < NATIVE_SCHEDULE_BASE + NATIVE_SCHEDULE_SPAN;

let channelPromise = null;
async function ensureChannel() {
  if (!isNative()) return;
  if (!channelPromise) {
    channelPromise = LocalNotifications.createChannel({
      id: NATIVE_CHANNEL, name: 'Tideline reminders', description: 'Water intake reminders',
      importance: 4, visibility: 1, vibration: true
    }).catch(e => { channelPromise = null; console.warn('Could not create notification channel', e); });
  }
  await channelPromise;
}

async function showNative(n, id) {
  await ensureChannel();
  await LocalNotifications.schedule({
    notifications: [{
      id, title: n.title, body: n.body, channelId: NATIVE_CHANNEL, autoCancel: true,
      extra: { type: n.type || 'test', kind: 'immediate' },
      schedule: { at: new Date(Date.now() + 400), allowWhileIdle: true }
    }]
  });
  return true;
}

async function cancelScheduledNative() {
  const { notifications } = await LocalNotifications.getPending();
  const ours = (notifications || []).filter(n => isScheduleId(n.id));
  if (ours.length) await LocalNotifications.cancel({ notifications: ours.map(n => ({ id: n.id })) });
}

/**
 * Recompute and install OS-scheduled local notifications for the rest of today plus
 * next day's summary. Safe to call repeatedly; cancels only our scheduled reminder IDs
 * (never the immediate test/completion notifications).
 */
export async function rescheduleNative(now = Date.now()) {
  if (!isNative()) return [];
  const perm = await getPermission();
  if (perm !== 'granted') {
    try { await cancelScheduledNative(); await setMeta('notifPlan', []); } catch { /* ignore */ }
    return [];
  }
  const day = dayKey(now);
  const [settings, profile, snap, intakes, notifMeta, prevPlanMeta] = await Promise.all([
    loadSettings(), loadProfile(), get('snapshots', day), byDay('intakes', day),
    getMeta('notifState'), getMeta('notifPlan')
  ]);
  const state = snap ? {
    target: snap.targetMl,
    intakeMl: intakes.reduce((s, r) => s + r.ml, 0),
    lastIntakeTs: intakes.reduce((m, r) => Math.max(m, r.ts), 0) || null,
    adjustments: { exerciseMl: snap.exerciseMl, envMl: snap.envMl }
  } : null;

  // Notifications the previous plan says the OS already fired while the app was closed:
  // advance the persisted counters so daily caps stay accurate.
  let sent = notifMeta?.value || null;
  if (prevPlanMeta?.value?.length) {
    const merged = reconcileSent(sent, prevPlanMeta.value, now);
    if (JSON.stringify(merged) !== JSON.stringify(sent)) {
      try { await casMeta('notifState', notifMeta?.rev || 0, merged); } catch { /* concurrent check updated it */ }
      sent = merged;
    }
  }

  const nextDayTarget = profile ? computeBaseline(profile, settings.calc).ml : null;
  const plan = profile && anyEnabled(settings.notifications)
    ? planNotifications({ now, settings: settings.notifications, state, sent, nextDayTarget })
    : [];

  await cancelScheduledNative();
  if (plan.length) {
    await ensureChannel();
    await LocalNotifications.schedule({
      notifications: plan.map((n, i) => ({
        id: NATIVE_SCHEDULE_BASE + i,
        title: n.title, body: n.body, channelId: NATIVE_CHANNEL, autoCancel: true,
        extra: { type: n.type, kind: 'scheduled' },
        schedule: { at: new Date(n.at), allowWhileIdle: true }
      }))
    });
  }
  await setMeta('notifPlan', plan.map(({ at, type, anchorTs }) => (anchorTs != null ? { at, type, anchorTs } : { at, type })));
  return plan;
}

let resyncTimer = null;
let resyncChain = Promise.resolve();
function enqueueResync() {
  resyncChain = resyncChain.then(() => rescheduleNative()).catch(e => { console.warn('Could not reschedule reminders', e); return []; });
  return resyncChain;
}
/** Debounced reschedule trigger for state changes (intake, activity, settings, resume, day rollover). */
export function scheduleNativeSoon(delay = 250) {
  if (!isNative()) return;
  clearTimeout(resyncTimer);
  resyncTimer = setTimeout(enqueueResync, delay);
}
/** Run a pending reschedule immediately (e.g. before the app goes to the background). */
export function flushNativeSchedule() {
  if (!isNative()) return Promise.resolve([]);
  clearTimeout(resyncTimer);
  return enqueueResync();
}

/** Android 12+: whether exact alarms are allowed (inexact alarms may be delayed by the OS). */
export async function exactAlarmStatus() {
  if (!isNative()) return 'unsupported';
  try { return (await LocalNotifications.checkExactNotificationSetting()).exact_alarm; } catch { return 'unsupported'; }
}
/** Open Android's "Alarms & reminders" screen for Tideline and return the resulting state. */
export async function requestExactAlarm() {
  if (!isNative()) return 'unsupported';
  try { return (await LocalNotifications.changeExactNotificationSetting()).exact_alarm; } catch { return 'unsupported'; }
}

/** Time of the next scheduled reminder, or null. */
export async function nextPlannedAt(now = Date.now()) {
  const plan = (await getMeta('notifPlan'))?.value || [];
  let next = null;
  for (const e of plan) if (e.at > now && (next == null || e.at < next)) next = e.at;
  return next;
}

/** Show in-app toasts when an OS-scheduled reminder is displayed while the app is open. */
export async function listenNativeNotifications(cb) {
  if (!isNative()) return null;
  try { return await LocalNotifications.addListener('localNotificationReceived', n => cb(n)); } catch { return null; }
}

export { anyEnabled };
