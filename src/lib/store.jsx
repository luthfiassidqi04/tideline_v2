import { App as CapApp } from '@capacitor/app';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import * as repo from './repo.js';
import * as db from './db.js';
import { dayKey } from './time.js';
import { runCheck, syncPeriodic, getPermission, anyEnabled, scheduleNativeSoon, flushNativeSchedule, listenNativeNotifications } from './notifier.js';
import { isNative } from './platform.js';
import { SINGLE_ENTRY_WARN_ML, HOURLY_WARN_ML } from './science/constants.js';
import { Sheet, ConfirmDialog, Toasts } from '../components/Overlays.jsx';

const Ctx = createContext(null);
export const useApp = () => useContext(Ctx);

export function AppProvider({ children }) {
  const [ready, setReady] = useState(false);
  const [fatal, setFatal] = useState(null);
  const [profile, setProfile] = useState(null);
  const [settings, setSettings] = useState(repo.DEFAULT_SETTINGS);
  const [version, setVersion] = useState(0);
  const [today, setToday] = useState(dayKey(Date.now()));
  const [toasts, setToasts] = useState([]);
  const [confirmState, setConfirmState] = useState(null);
  const [update, setUpdate] = useState(null);
  const [tick, setTick] = useState(0);
  const settingsRef = useRef(settings); settingsRef.current = settings;
  const toastId = useRef(0);

  const bump = useCallback(() => setVersion(v => v + 1), []);
  const toast = useCallback((message, action) => {
    const id = ++toastId.current;
    setToasts([{ id, message, action }]);   // one at a time: a new message replaces the old one so it never covers the quick-add buttons
    setTimeout(() => setToasts(t => t.filter(x => x.id !== id)), action ? 5000 : 3000);
    return id;
  }, []);
  const dismissToast = useCallback(id => setToasts(t => t.filter(x => x.id !== id)), []);
  const confirm = useCallback(opts => new Promise(res => setConfirmState({ ...opts, resolve: v => { setConfirmState(null); res(v); } })), []);

  const reload = useCallback(async () => {
    const [p, s] = await Promise.all([repo.loadProfile(), repo.loadSettings()]);
    setProfile(p); setSettings(s);
    if (p) await repo.ensureToday();
    bump();
  }, [bump]);

  // init
  useEffect(() => {
    (async () => {
      try {
        await db.openDB();
        try { await navigator.storage?.persist?.(); } catch { /* best effort */ }
        await reload();
        setReady(true);
      } catch (e) {
        console.error(e);
        setFatal(e?.message || 'Storage is unavailable');
      }
    })();
  }, [reload]);

  // theme
  useEffect(() => {
    const root = document.documentElement;
    if (settings.theme === 'light' || settings.theme === 'dark') root.setAttribute('data-theme', settings.theme); else root.removeAttribute('data-theme');
    setTick(t => t + 1);
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const on = () => setTick(t => t + 1);
    mq.addEventListener?.('change', on);
    return () => mq.removeEventListener?.('change', on);
  }, [settings.theme]);

  // day rollover + periodic notification evaluation while the app is open
  useEffect(() => {
    if (!ready) return;
    const step = async (fromResume = false) => {
      const k = dayKey(Date.now());
      if (k !== today) { setToday(k); if (profile) await repo.ensureToday(); bump(); }
      if (profile && anyEnabled(settingsRef.current.notifications)) {
        if (isNative()) { if (fromResume) scheduleNativeSoon(0); }   // OS-scheduled reminders own tick rules
        else runCheck(['tick'], m => toast(m));
      }
    };
    const id = setInterval(() => step(false), 60000);
    const vis = () => {
      if (document.visibilityState === 'visible') step(true);
      else if (isNative()) flushNativeSchedule();
    };
    let nativeHandle = null, disposed = false;
    if (isNative()) {
      CapApp.addListener('appStateChange', ({ isActive }) => {
        if (isActive) step(true); else flushNativeSchedule();
      })
        .then(h => { if (disposed) h?.remove?.(); else nativeHandle = h; }).catch(() => {});
    }
    document.addEventListener('visibilitychange', vis);
    step(true);
    return () => { disposed = true; clearInterval(id); document.removeEventListener('visibilitychange', vis); nativeHandle?.remove?.(); };
  }, [ready, today, profile, bump, toast]);

  // (Re)register background checks on every start: a registration made before the app was installed is refused, so retry.
  useEffect(() => {
    if (!ready) return;
    if (isNative()) {
      if (anyEnabled(settings.notifications)) scheduleNativeSoon(0);
      return;
    }
    let cancelled = false;
    getPermission().then(p => { if (!cancelled && p === 'granted' && anyEnabled(settings.notifications)) syncPeriodic(true); });
    return () => { cancelled = true; };
  }, [ready, settings.notifications]);

  // Native: recompute scheduled local notifications whenever data/settings/profile change or the day rolls over.
  useEffect(() => {
    if (!isNative() || !ready || !profile) return;
    scheduleNativeSoon();
  }, [ready, profile, settings, version, today]);

  // Native: show an in-app toast when a scheduled reminder is displayed while the app is open.
  useEffect(() => {
    if (!isNative()) return;
    let handle = null, disposed = false;
    listenNativeNotifications(n => toast(`${n.title}. ${n.body}`))
      .then(h => { if (disposed) h?.remove?.(); else handle = h; });
    return () => { disposed = true; handle?.remove?.(); };
  }, [toast]);

  // service worker update prompt
  useEffect(() => {
    const h = e => setUpdate(e.detail);
    window.addEventListener('tideline-update', h);
    return () => window.removeEventListener('tideline-update', h);
  }, []);

  // ---------- actions ----------
  const logIntake = useCallback(async (ml, ts = Date.now(), { skipChecks = false } = {}) => {
    if (!skipChecks) {
      if (ml > SINGLE_ENTRY_WARN_ML) {
        const ok = await confirm({ title: 'Large amount at once', body: `${ml.toLocaleString()} mL is a lot to log in a single entry. Drinking large volumes quickly isn't recommended — spread fluids through the day and drink to thirst. Is this entry correct?`, confirmLabel: 'Yes, add it' });
        if (!ok) return null;
      } else {
        const recent = (await db.byDay('intakes', dayKey(ts))).filter(r => Math.abs(r.ts - ts) < 3600000).reduce((s, r) => s + r.ml, 0);
        if (recent + ml > HOURLY_WARN_ML) {
          const ok = await confirm({ title: 'Quite a lot within an hour', body: `With this, you'd have logged ${(recent + ml).toLocaleString()} mL within about an hour. The body handles roughly a litre an hour at most, and there's no benefit to hurrying. Add it anyway?`, confirmLabel: 'Add anyway' });
          if (!ok) return null;
        }
      }
    }
    const rec = await repo.addIntake({ ml, ts });
    bump();
    runCheck(['intake'], m => toast(m));
    return rec;
  }, [bump, confirm, toast]);

  const undoIntake = useCallback(async rec => { await repo.deleteIntake(rec.id); bump(); }, [bump]);

  const actions = useMemo(() => ({
    logIntake, undoIntake,
    editIntake: async (id, v) => { await repo.updateIntake(id, v); bump(); },
    removeIntake: async id => {
      const rec = await repo.deleteIntake(id); bump();
      if (rec) toast('Entry deleted', { label: 'Undo', run: async () => { await repo.restoreIntake(rec); bump(); } });
    },
    saveActivity: async a => { const r = await repo.saveActivity(a); bump(); return r; },
    removeActivity: async id => {
      const rec = await repo.deleteActivity(id); bump();
      if (rec) toast('Activity deleted', { label: 'Undo', run: async () => { await repo.saveActivity(rec); bump(); } });
    },
    saveExposure: async a => { const r = await repo.saveExposure(a); bump(); return r; },
    removeExposure: async id => {
      const rec = await repo.deleteExposure(id); bump();
      if (rec) toast('Outdoor time deleted', { label: 'Undo', run: async () => { await repo.saveExposure(rec); bump(); } });
    },
    saveProfile: async (p, reason) => { await repo.saveProfile(p, reason); setProfile(p); bump(); },
    saveSettings: async (patch, opts) => {
      const next = await repo.saveSettings(patch, opts); setSettings(next); bump();
      if (patch.notifications) {
        if (isNative()) { if (anyEnabled(next.notifications)) scheduleNativeSoon(0); }
        else {
          const p = await getPermission();
          if (anyEnabled(next.notifications) && p === 'granted') syncPeriodic(true); else if (!anyEnabled(next.notifications)) syncPeriodic(false);
        }
      }
      return next;
    },
    reload
  }), [logIntake, undoIntake, bump, toast, reload]);

  const value = useMemo(() => ({ ready, profile, settings, version, today, tick, toast, confirm, update, ...actions }), [ready, profile, settings, version, today, tick, toast, confirm, update, actions]);

  if (fatal) return (
    <div className="shell"><div className="card" style={{ marginTop: 40 }}>
      <h2>Storage isn't available</h2>
      <p className="muted" style={{ marginTop: 8 }}>Tideline keeps your records in your browser's local database, and it can't open here ({fatal}). Private browsing modes and some strict privacy settings block this. Open Tideline in a normal Chrome window to continue.</p>
    </div></div>
  );
  return (
    <Ctx.Provider value={value}>
      {children}
      <Toasts toasts={toasts} dismiss={dismissToast} />
      {confirmState && <ConfirmDialog {...confirmState} />}
    </Ctx.Provider>
  );
}

/** Run an async query whenever the data version (or deps) change; keeps the previous result while reloading. */
export function useQuery(fn, deps = []) {
  const { version } = useApp();
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  useEffect(() => {
    let live = true;
    fn().then(d => { if (live) { setData(d); setError(null); } }).catch(e => { if (live) setError(e); });
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [version, ...deps]);
  return [data, error];
}
export { Sheet };
