import { checkAndNotify, PERIODIC_TAG, anyEnabled } from './notifyRunner.js';

export const notificationsSupported = () => typeof Notification !== 'undefined' && 'serviceWorker' in navigator;
export const permission = () => (typeof Notification === 'undefined' ? 'unsupported' : Notification.permission);

export async function requestPermission() {
  if (!notificationsSupported()) return 'unsupported';
  return Notification.requestPermission();
}

async function readyRegistration() {
  const current = await navigator.serviceWorker.getRegistration();
  if (current?.active) return current;
  try {
    // `getRegistration()` can race the first service-worker install. Waiting for
    // `ready` handles that first launch, while the timeout avoids hanging the
    // test button on a browser where no worker is registered (for example dev).
    return await Promise.race([
      navigator.serviceWorker.ready,
      new Promise((_, reject) => setTimeout(() => reject(new Error('Service worker is not ready')), 10000))
    ]);
  } catch {
    return null;
  }
}

async function showSystem(n) {
  try {
    const reg = await readyRegistration();
    if (!reg) return false;
    const icon = new URL('icons/icon-192.png', reg.scope).href;
    await reg.showNotification(n.title, {
      body: n.body,
      tag: n.tag,
      icon,
      badge: icon,
      data: { type: n.type },
      renotify: false
    });
    return true;
  } catch (e) { console.warn('Could not show notification', e); return false; }
}

/** Evaluate notification rules now. While the app is on screen, the notice is shown inside the app instead of the system tray. */
export async function runCheck(events, inAppToast) {
  if (permission() !== 'granted') return [];
  return checkAndNotify({
    events,
    deliver: n => (document.visibilityState === 'visible' ? inAppToast(`${n.title}. ${n.body}`) : showSystem(n))
  });
}

export async function sendTest() {
  return showSystem({ type: 'test', tag: 'tideline-test', title: 'Tideline notifications are on', body: 'This is a test. Real reminders follow your settings.' });
}

/** Ask Chrome to wake the service worker occasionally. Returns a short status for the settings screen. */
export async function syncPeriodic(enable) {
  try {
    const reg = await readyRegistration();
    if (!reg || !('periodicSync' in reg)) return 'unsupported';
    if (!enable) { await reg.periodicSync.unregister(PERIODIC_TAG); return 'off'; }

    // Some Chrome versions report `prompt` here until registration is attempted.
    // Only an explicit `denied` state should prevent the registration attempt;
    // otherwise the browser can grant the capability for an installed PWA.
    try {
      const status = await navigator.permissions?.query?.({ name: 'periodic-background-sync' });
      if (status?.state === 'denied') return 'denied';
    } catch { /* registration below is the source of truth */ }

    await reg.periodicSync.register(PERIODIC_TAG, { minInterval: 60 * 60 * 1000 });
    return 'on';
  } catch (e) {
    if (e?.name === 'NotAllowedError' || e?.name === 'SecurityError') return 'denied';
    return 'unsupported';
  }
}
export async function periodicStatus() {
  try {
    const reg = await readyRegistration();
    if (!reg || !('periodicSync' in reg)) return 'unsupported';
    const tags = await reg.periodicSync.getTags();
    return tags.includes(PERIODIC_TAG) ? 'on' : 'off';
  } catch { return 'unsupported'; }
}
export { anyEnabled };
