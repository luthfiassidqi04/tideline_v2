import { Capacitor } from '@capacitor/core';

/** True inside the Capacitor Android shell; false in the browser/PWA build. */
export function isNative() {
  try { return Capacitor.isNativePlatform(); } catch { return false; }
}
