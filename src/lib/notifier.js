import { checkAndNotify, PERIODIC_TAG, anyEnabled } from './notifyRunner.js';

export const notificationsSupported = () => typeof Notification !== 'undefined' && 'serviceWorker' in navigator;
export const permission = () => (typeof Notification === 'undefined' ? 'unsupported' : Notification.permission);

export async function requestPermission() {
  if (!notificationsSupported()) return 'unsupported';
  return Notification.requestPermission();
}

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
  if (permission() !== 'granted') return [];
  return checkAndNotify({
    events,
    deliver: async n => {
      const shown = await showSystem(n);
      if (document.visibilityState === 'visible' || !shown) inAppToast(`${n.title}. ${n.body}`);
    }
  });
}

export async function sendTest() {
  return showSystem({ type: 'test', tag: 'tideline-test', title: 'Tideline notifications are on', body: 'This is a test. Real reminders follow your settings.' });
}

/** Ask Chrome to wake the service worker occasionally. Returns a short status for the settings screen. */
export async function syncPeriodic(enable) {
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
  try {
    const reg = await navigator.serviceWorker.ready;
    if (!('periodicSync' in reg)) return 'unsupported';
    const tags = await reg.periodicSync.getTags();
    return tags.includes(PERIODIC_TAG) ? 'on' : 'off';
  } catch { return 'unsupported'; }
}
export { anyEnabled };
