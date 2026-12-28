import { useCallback, useEffect, useState } from 'react';
import { App as CapApp } from '@capacitor/app';
import { useApp } from './lib/store.jsx';
import { isNative } from './lib/platform.js';
import Home from './screens/Home.jsx';
import History from './screens/History.jsx';
import Analytics from './screens/Analytics.jsx';
import Activity from './screens/Activity.jsx';
import Settings from './screens/Settings.jsx';
import Onboarding from './screens/Onboarding.jsx';
import { IHome, IHistory, IChart, IActivity, ISettings } from './components/Icons.jsx';

const TABS = [['home', 'Home', IHome], ['history', 'History', IHistory], ['analytics', 'Analytics', IChart], ['activity', 'Activity', IActivity], ['settings', 'Settings', ISettings]];

export default function App() {
  const { ready, profile, settings, update, logIntake, undoIntake, toast } = useApp();
  const [tab, setTab] = useState('home');
  const [sciOpen, setSciOpen] = useState(false);

  // capture the Chrome install prompt for the Settings button
  useEffect(() => {
    const h = e => { e.preventDefault(); window.__tidelineInstall = e; window.dispatchEvent(new Event('tideline-installable')); };
    window.addEventListener('beforeinstallprompt', h);
    return () => window.removeEventListener('beforeinstallprompt', h);
  }, []);

  // Android hardware/gesture back: close an open sheet, else return to Home, else minimize the app.
  useEffect(() => {
    if (!isNative()) return;
    let handle = null, disposed = false;
    CapApp.addListener('backButton', () => {
      const ev = new CustomEvent('tideline-back', { detail: { handled: false } });
      window.dispatchEvent(ev);
      if (ev.detail.handled) return;
      if (tab !== 'home') { setTab('home'); window.scrollTo({ top: 0 }); return; }
      CapApp.minimizeApp?.().catch(() => CapApp.exitApp());
    }).then(h => { if (disposed) h?.remove?.(); else handle = h; });
    return () => { disposed = true; handle?.remove?.(); };
  }, [tab]);

  // home-screen shortcut: ?add=250 logs that amount once
  useEffect(() => {
    if (!ready || !profile) return;
    const q = new URLSearchParams(location.search);
    const ml = Number(q.get('add'));
    if (ml > 0) {
      history.replaceState(null, '', location.pathname);
      logIntake(ml).then(r => r && toast(`Added ${ml.toLocaleString()} mL`, { label: 'Undo', run: () => undoIntake(r) }));
    }
  }, [ready, profile, logIntake, undoIntake, toast]);

  const go = useCallback((t, sub) => { setTab(t); if (sub === 'science') setSciOpen(true); window.scrollTo({ top: 0 }); }, []);

  if (!ready) return <div className="loading">Loading…</div>;
  if (!profile || !settings.onboarded) return <Onboarding />;

  return (
    <>
      <main className="shell">
        {update && (
          <div className="callout" style={{ marginTop: 'calc(10px + env(safe-area-inset-top))' }} role="status">
            <div className="grow">A new version of Tideline is ready.</div>
            <button className="link" onClick={update}>Update now</button>
          </div>
        )}
        {tab === 'home' && <Home go={go} />}
        {tab === 'history' && <History />}
        {tab === 'analytics' && <Analytics />}
        {tab === 'activity' && <Activity />}
        {tab === 'settings' && <Settings openScience={sciOpen} clearOpen={() => setSciOpen(false)} />}
      </main>
      <nav className="nav" aria-label="Main">
        <div className="nav-inner">
          {TABS.map(([id, label, Icon]) => (
            <button key={id} aria-current={tab === id ? 'page' : undefined} onClick={() => go(id)}><Icon />{label}</button>
          ))}
        </div>
      </nav>
    </>
  );
}
