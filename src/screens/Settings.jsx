import { useEffect, useRef, useState } from 'react';
import { useApp } from '../lib/store.jsx';
import { Sheet } from '../components/Overlays.jsx';
import ProfileForm, { profileErrors, toProfile, toDraft } from '../components/ProfileForm.jsx';
import Science from '../components/Science.jsx';
import { computeBaseline } from '../lib/science/baseline.js';
import { ABS_TARGET_MIN_ML, ABS_TARGET_MAX_ML, DEFAULT_CALC_PREFS } from '../lib/science/constants.js';
import { exportAll, markExported, importBackup, wipeEverything } from '../lib/repo.js';
import { validateBackup } from '../lib/exportImport.js';
import { notificationsSupported, getPermission, requestPermission, sendTest, periodicStatus, syncPeriodic, exactAlarmStatus, requestExactAlarm, nextPlannedAt, scheduleNativeSoon } from '../lib/notifier.js';
import { isValidSchedule, summaryMinFromSleep, minToHHMM } from '../lib/notifyRules.js';
import { isNative } from '../lib/platform.js';
import { Filesystem, Directory, Encoding } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import { fmtDay, fmtTime, dayKey } from '../lib/time.js';
import { getMeta } from '../lib/db.js';
import { IDownload, IUpload, IInfo, IWarn } from '../components/Icons.jsx';

const APP_VERSION = '1.0.0';

export default function Settings({ openScience, clearOpen }) {
  const app = useApp();
  const [sheet, setSheet] = useState(openScience ? 'science' : null);
  useEffect(() => { if (openScience) clearOpen?.(); }, [openScience, clearOpen]);
  const { settings, saveSettings, profile } = app;
  const base = computeBaseline(profile, settings.calc);

  return (
    <div className="screen">
      <div className="topbar"><div><h1>Settings</h1><p className="sub">Profile, target, reminders and backup</p></div></div>

      <section className="card">
        <div className="card-head"><h2>Profile</h2><button className="link small" onClick={() => setSheet('profile')}>Edit</button></div>
        <p className="muted small num">{profile.sex === 'unspecified' ? 'Sex not specified' : profile.sex} · {profile.age} y · {profile.weightKg} kg · {profile.heightCm} cm · {profile.sessionsPerWeek} sessions a week</p>
      </section>

      <section className="card stack">
        <div className="card-head" style={{ marginBottom: 0 }}><h2>Daily target</h2><button className="link small" onClick={() => setSheet('science')}>How it works</button></div>
        <div className="bd num">
          {base.parts.map(p => <div key={p.id} style={{ display: 'contents' }}><span className={p.kind === 'reference' || p.kind === 'user' ? '' : 'plus'}>{p.kind === 'reference' || p.kind === 'user' ? '' : p.ml >= 0 ? '+ ' : '− '}{p.label}</span><span>{Math.abs(p.ml).toLocaleString()} mL</span></div>)}
          <span className="total">Baseline</span><span className="total">{base.ml == null ? '–' : `${base.ml.toLocaleString()} mL`}</span>
        </div>
        {settings.calc.customBaselineMl != null
          ? <div className="stack-s"><div className="callout"><IInfo /><div>You're using your own baseline. Activity and heat still adjust it.</div></div>
              <button className="btn ghost small" onClick={() => saveSettings({ calc: { ...settings.calc, customBaselineMl: null } }, { recalc: true, reason: 'Switched to the calculated baseline' })}>Use the calculated baseline</button></div>
          : null}
        <CustomTarget settings={settings} saveSettings={saveSettings} />
        <p className="tiny">Past days keep the target they had; changes here apply from today.</p>
      </section>

      <section className="card stack">
        <h2>Calculation preferences</h2>
        <label className="setting"><span><b>Scale baseline for body size</b><br /><span className="small muted">Gentle, capped at ±15%</span></span>
          <input className="switch" type="checkbox" role="switch" checked={settings.calc.scaleBySize} onChange={e => saveSettings({ calc: { ...settings.calc, scaleBySize: e.target.checked } }, { recalc: true })} /></label>
        <div className="field"><label htmlFor="af">Share of extra sweat added to the target: <b className="num">{Math.round(settings.calc.addFraction * 100)}%</b></label>
          <input id="af" type="range" min="50" max="100" step="5" value={Math.round(settings.calc.addFraction * 100)} onChange={e => saveSettings({ calc: { ...settings.calc, addFraction: Number(e.target.value) / 100 } }, { recalc: true, reason: 'Calculation settings changed' })} />
          <span className="hint">Default 75%. Lower is more conservative.</span></div>
        <div className="field"><label htmlFor="mx">Largest total adjustment per day: <b className="num">{settings.calc.maxExtraMl.toLocaleString()} mL</b></label>
          <input id="mx" type="range" min="500" max="3000" step="250" value={settings.calc.maxExtraMl} onChange={e => saveSettings({ calc: { ...settings.calc, maxExtraMl: Number(e.target.value) } }, { recalc: true })} />
          <span className="hint">A safety limit on activity plus heat together. Default 2,000 mL.</span></div>
        <button className="btn ghost small" onClick={() => saveSettings({ calc: { ...DEFAULT_CALC_PREFS, customBaselineMl: settings.calc.customBaselineMl } }, { recalc: true })}>Reset to defaults</button>
      </section>

      <QuickAmounts settings={settings} saveSettings={saveSettings} />
      <Notifications settings={settings} saveSettings={saveSettings} toast={app.toast} />
      <Backup settings={settings} app={app} />

      <section className="card stack">
        <h2>Appearance</h2>
        <div className="seg" role="group" aria-label="Theme">{[['system', 'System'], ['light', 'Light'], ['dark', 'Dark']].map(([id, l]) => <button key={id} aria-pressed={settings.theme === id} onClick={() => saveSettings({ theme: id })}>{l}</button>)}</div>
        <InstallButton />
      </section>

      <section className="card stack">
        <h2>About</h2>
        <p className="small muted">Tideline {APP_VERSION}. Your records live only in {isNative() ? 'this app' : 'this browser'} on this device. There are no accounts, ads, trackers or servers. Targets are estimates for general wellbeing, not medical advice, and the app isn't a medical device.</p>
        <button className="btn ghost small" onClick={() => setSheet('science')}>Method, assumptions and references</button>
      </section>

      {sheet === 'profile' && <ProfileSheet onClose={() => setSheet(null)} />}
      {sheet === 'science' && <Sheet title="How Tideline works" onClose={() => setSheet(null)}><Science /></Sheet>}
    </div>
  );
}

function CustomTarget({ settings, saveSettings }) {
  const [v, setV] = useState('');
  const [err, setErr] = useState('');
  async function apply() {
    const n = Number(v);
    if (!(n >= ABS_TARGET_MIN_ML && n <= ABS_TARGET_MAX_ML)) return setErr(`Enter between ${ABS_TARGET_MIN_ML} and ${ABS_TARGET_MAX_ML} mL.`);
    await saveSettings({ calc: { ...settings.calc, customBaselineMl: n } }, { recalc: true, reason: 'You set your own baseline' }); setV(''); setErr('');
  }
  return (
    <details className="more"><summary>Set my own baseline</summary>
      <div className="row" style={{ marginTop: 8, alignItems: 'flex-start' }}>
        <div className="field grow"><div className="input-affix"><input className="input num" aria-label="Your own baseline in millilitres" inputMode="numeric" value={v} onChange={e => { setV(e.target.value.replace(/\D/g, '')); setErr(''); }} placeholder="e.g. 2400" /><span>mL</span></div>{err && <span className="err">{err}</span>}</div>
        <button className="btn primary" onClick={apply}>Apply</button>
      </div>
    </details>
  );
}

function ProfileSheet({ onClose }) {
  const { profile, settings, saveProfile, toast } = useApp();
  const [draft, setDraft] = useState(toDraft(profile));
  const [errors, setErrors] = useState({});
  async function save() {
    const e = profileErrors(draft); setErrors(e);
    if (Object.keys(e).length) return;
    await saveProfile(toProfile(draft), 'Profile updated'); toast('Profile saved'); onClose();
  }
  return (
    <Sheet title="Edit profile" onClose={onClose}>
      <ProfileForm draft={draft} setDraft={setDraft} errors={errors} calc={settings.calc} />
      <p className="tiny">Saving recalculates today's target. Earlier days keep the target they had.</p>
      <button className="btn primary" onClick={save}>Save profile</button>
    </Sheet>
  );
}

function QuickAmounts({ settings, saveSettings }) {
  const [v, setV] = useState('');
  const list = settings.quickAmounts;
  const add = async () => {
    const n = Number(v);
    if (!(n >= 10 && n <= 1500) || list.includes(n) || list.length >= 6) return;
    await saveSettings({ quickAmounts: [...list, n].sort((a, b) => a - b) }); setV('');
  };
  return (
    <section className="card stack">
      <h2>Quick-add amounts</h2>
      <p className="small muted">One tap on the Home screen logs these. Up to six. The first four are buttons on Home; all of them appear under Other.</p>
      <div className="chips">{list.map(a => <button key={a} className="chip" onClick={() => list.length > 1 && saveSettings({ quickAmounts: list.filter(x => x !== a) })} aria-label={`Remove ${a} millilitres`}>{a} mL ✕</button>)}</div>
      {list.length < 6 && (
        <div className="row"><div className="input-affix grow"><input className="input num" aria-label="New quick amount in millilitres" inputMode="numeric" value={v} onChange={e => setV(e.target.value.replace(/\D/g, ''))} onKeyDown={e => e.key === 'Enter' && add()} placeholder="Add an amount" /><span>mL</span></div><button className="btn" onClick={add}>Add</button></div>
      )}
    </section>
  );
}

function Notifications({ settings, saveSettings, toast }) {
  const native = isNative();
  const n = settings.notifications;
  const [perm, setPerm] = useState(native ? 'prompt' : 'unsupported');
  const [periodic, setPeriodic] = useState('…');
  const [lastBg, setLastBg] = useState(null);
  const [exact, setExact] = useState('…');
  const [nextAt, setNextAt] = useState(null);
  useEffect(() => {
    let live = true;
    const refresh = async () => {
      const p = await getPermission(); if (live) setPerm(p);
      if (native) {
        const e = await exactAlarmStatus(); if (live) setExact(e);
        const nx = await nextPlannedAt(); if (live) setNextAt(nx);
      }
    };
    refresh();
    if (native) {
      const t = setTimeout(refresh, 900);   // let the debounced reschedule finish
      return () => { live = false; clearTimeout(t); };
    }
    periodicStatus().then(s => live && setPeriodic(s));
    getMeta('lastBackgroundCheck').then(m => live && setLastBg(m?.value || null));
    return () => { live = false; };
  }, [n, native, settings]);
  const supported = notificationsSupported();

  async function setType(key, patch) {
    if (patch.enabled && (await getPermission()) !== 'granted') {
      const r = await requestPermission(); setPerm(r);
      if (r !== 'granted') { toast('Notifications are blocked. Allow them for Tideline in your phone or browser settings.'); return; }
    }
    await saveSettings({ notifications: { ...n, [key]: { ...n[key], ...patch } } });
    if (patch.enabled && !native) setPeriodic(await syncPeriodic(true));
  }
  async function allowExact() {
    const s = await requestExactAlarm(); setExact(s);
    if (s === 'granted') { scheduleNativeSoon(0); toast('Exact alarms allowed'); }
    else toast('Exact alarms are still off. Allow them for Tideline in Android settings for on-time reminders.');
  }
  const schedule = n.schedule;
  const scheduleValid = isValidSchedule(schedule);
  const summaryAt = minToHHMM(summaryMinFromSleep(schedule.sleep));
  return (
    <section className="card stack">
      <div className="card-head" style={{ marginBottom: 0 }}><h2>Reminders</h2><span className="badge">{!supported ? 'Not supported here' : perm === 'granted' ? 'Allowed' : perm === 'denied' ? 'Blocked' : 'Off'}</span></div>
      {native ? (
        <div className="callout"><IInfo /><div>
          <b>Reminders are scheduled with Android and arrive even when Tideline is closed.</b> They work offline and nothing leaves your phone.
          {exact !== 'unsupported' && <>
            <br />Exact alarms: <b>{exact === 'granted' ? 'allowed' : exact === 'denied' ? 'not allowed' : '…'}</b>
            {exact === 'denied' && <> — without them Android may delay reminders. <button className="link" onClick={allowExact}>Allow exact alarms</button></>}
          </>}
          {' '}Next reminder: <b>{nextAt ? `${fmtDay(dayKey(nextAt))} ${fmtTime(nextAt)}` : 'none scheduled'}</b>.
          <br /><span className="small muted">Some phones delay alarms when battery optimisation is on. In Android settings, allow Tideline to run in the background without restrictions for the most dependable timing.</span>
        </div></div>
      ) : (
        <div className="callout warn"><IWarn /><div>
          <b>Reminders don't arrive on time while the app is closed.</b> Web apps can't set alarms. Chrome wakes an installed app rarely, often many hours apart, and unrestricted battery doesn't change that. Target reached arrives as you log; other reminders are reliable only while Tideline is open.
          {' '}Background checks: <b>{periodic === 'on' ? 'registered' : periodic === 'unsupported' ? 'not available in this browser' : periodic === 'denied' ? 'not permitted (install the app to the home screen)' : 'off'}</b>.
          {' '}Last one: <b>{lastBg ? `${fmtDay(dayKey(lastBg))} ${fmtTime(lastBg)}` : 'none yet'}</b>.
        </div></div>
      )}

      <div className="stack-s">
        <div className="grid2">
          <div className="field"><label htmlFor="wt">Wake-up time</label><input id="wt" className="input" type="time" value={schedule.wake} onChange={e => e.target.value && saveSettings({ notifications: { ...n, schedule: { ...schedule, wake: e.target.value } } })} /></div>
          <div className="field"><label htmlFor="sl">Sleep time</label><input id="sl" className="input" type="time" value={schedule.sleep} onChange={e => e.target.value && saveSettings({ notifications: { ...n, schedule: { ...schedule, sleep: e.target.value } } })} /></div>
        </div>
        {scheduleValid
          ? <span className="hint">Reminders run from wake-up until sleep time.</span>
          : <div className="callout warn"><IWarn /><div>Sleep time must be after wake-up time (00:00 counts as midnight). Overnight schedules aren't supported yet.</div></div>}
      </div>

      <div className="setting"><span><b>Wake-up reminder</b><br /><span className="small muted">A gentle nudge at {schedule.wake} to start drinking water (skipped if you already logged earlier)</span></span>
        <input className="switch" type="checkbox" role="switch" aria-label="Wake-up reminder" checked={n.wakeUp.enabled} onChange={e => setType('wakeUp', { enabled: e.target.checked })} /></div>

      <div className="setting"><span><b>Nothing logged for a while</b><br /><span className="small muted">Repeats after a quiet stretch until sleep time or your target is reached</span></span>
        <input className="switch" type="checkbox" role="switch" aria-label="Nothing logged reminder" checked={n.idle.enabled} onChange={e => setType('idle', { enabled: e.target.checked })} /></div>
      {n.idle.enabled && (
        <div className="grid2">
          <div className="field"><label htmlFor="ia">After</label><select id="ia" className="input" value={n.idle.afterMin} onChange={e => setType('idle', { afterMin: Number(e.target.value) })}>{[60, 90, 120, 180, 240, 300].map(m => <option key={m} value={m}>{m >= 60 ? `${m / 60} hour${m === 60 ? '' : 's'}` : m}{m % 60 ? ` (${m} min)` : ''}</option>)}</select></div>
          <div className="field"><label htmlFor="iu">Pause after unanswered</label><select id="iu" className="input" value={n.idle.maxUnanswered ?? 3} onChange={e => setType('idle', { maxUnanswered: Number(e.target.value) })}>
            {[2, 3, 4, 5].map(c => <option key={c} value={c}>{c} in a row</option>)}
            <option value={0}>Don't pause</option>
          </select></div>
        </div>
      )}
      {n.idle.enabled && (n.idle.maxUnanswered ?? 3) > 0 && <span className="hint">Pauses after {n.idle.maxUnanswered ?? 3} reminders in a row without a drink logged, and resets as soon as you log.</span>}

      <div className="setting"><span><b>Behind today's pace</b><br /><span className="small muted">Gentle, at most 2 a day, never a catch-up amount</span></span>
        <input className="switch" type="checkbox" role="switch" aria-label="Pace reminder" checked={n.pace.enabled} onChange={e => setType('pace', { enabled: e.target.checked })} /></div>
      {n.pace.enabled && <div className="field"><label htmlFor="pb">Remind me when I'm behind by</label><select id="pb" className="input" value={n.pace.behindPct} onChange={e => setType('pace', { behindPct: Number(e.target.value) })}>{[15, 25, 35, 45].map(p => <option key={p} value={p}>{p} percentage points or more</option>)}</select></div>}

      <div className="setting"><span><b>Daily summary</b><br /><span className="small muted">Sent 1 hour before bedtime ({summaryAt}) — total, final target and adjustments</span></span>
        <input className="switch" type="checkbox" role="switch" aria-label="Daily summary" checked={n.summary.enabled} onChange={e => setType('summary', { enabled: e.target.checked })} /></div>

      <div className="setting"><span><b>Target reached</b><br /><span className="small muted">Once when you reach it; again only if the target rises 250 mL+ and you reach that too</span></span>
        <input className="switch" type="checkbox" role="switch" aria-label="Target reached" checked={n.completion.enabled} onChange={e => setType('completion', { enabled: e.target.checked })} /></div>

      {perm === 'granted' && <button className="btn ghost small" onClick={() => sendTest().then(ok => toast(ok ? 'Test sent. Check your notifications.' : 'Couldn\'t show a notification. Check that notifications are allowed for Tideline.'))}>Send a test notification</button>}
    </section>
  );
}

function Backup({ settings, app }) {
  const fileRef = useRef(null);
  const [imp, setImp] = useState(null);
  const [wipe, setWipe] = useState(false);

  async function doExport() {
    const data = await exportAll();
    const json = JSON.stringify(data);
    const name = `tideline-backup-${dayKey(Date.now())}.json`;
    if (isNative()) {
      try {
        const { uri } = await Filesystem.writeFile({ path: name, data: json, directory: Directory.Cache, encoding: Encoding.UTF8 });
        await Share.share({ title: name, files: [uri], dialogTitle: 'Save or share Tideline backup' });
      } catch (e) {
        app.toast(`Couldn't export backup: ${e?.message || 'try again'}`);
        return;
      }
      await markExported(); await app.reload(); app.toast('Backup exported');
      return;
    }
    const blob = new Blob([json], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    await markExported(); await app.reload(); app.toast('Backup saved to your downloads');
  }
  async function onFile(e) {
    const f = e.target.files?.[0]; e.target.value = '';
    if (!f) return;
    if (f.size > 60 * 1024 * 1024) return setImp({ errors: ['That file is too large to be a Tideline backup.'] });
    try {
      const v = validateBackup(JSON.parse(await f.text()));
      setImp({ ...v, name: f.name });
    } catch { setImp({ errors: ['That file is not valid JSON, so it can\'t be a Tideline backup.'] }); }
  }
  const last = settings.lastExportAt;
  const stale = !last || Date.now() - last > 30 * 86400000;
  return (
    <section className="card stack">
      <h2>Backup and restore</h2>
      <p className="small muted">Your records exist only on this device. Clearing browser data, uninstalling, or losing the phone removes them unless you've saved a backup. A backup is a JSON file you can keep or move to another device.</p>
      <p className="small">{last ? <>Last backup: <b>{fmtDay(dayKey(last), { day: 'numeric', month: 'long', year: 'numeric' })}</b></> : <b>You haven't made a backup yet.</b>}{stale && last ? ' It has been a while.' : ''}</p>
      <div className="row wrap">
        <button className="btn primary grow" onClick={doExport}><IDownload width="20" height="20" /> Export backup</button>
        <button className="btn grow" onClick={() => fileRef.current?.click()}><IUpload width="20" height="20" /> Import backup</button>
        <input ref={fileRef} type="file" accept="application/json,.json" hidden onChange={onFile} />
      </div>
      <button className="btn danger small" onClick={() => setWipe(true)}>Delete all data…</button>
      {imp && <ImportSheet imp={imp} app={app} onClose={() => setImp(null)} />}
      {wipe && <WipeSheet app={app} onClose={() => setWipe(false)} />}
    </section>
  );
}

function ImportSheet({ imp, app, onClose }) {
  const [mode, setMode] = useState('merge');
  const [busy, setBusy] = useState(false);
  const c = imp.counts || {};
  async function run() {
    if (mode === 'replace') {
      const ok = await app.confirm({ title: 'Replace everything on this device?', body: 'All current records and settings here will be overwritten by the backup. This can\'t be undone. Consider exporting a backup of the current data first.', confirmLabel: 'Replace all', danger: true });
      if (!ok) return;
    }
    setBusy(true);
    try {
      const r = await importBackup(imp.data, mode);
      await app.reload();
      app.toast(mode === 'merge' ? `Imported ${r.added} records (${r.skipped} already here)` : 'Backup restored');
      onClose();
    } catch (e) { app.toast(`Import failed: ${e.message}`); setBusy(false); }
  }
  return (
    <Sheet title="Import backup" onClose={onClose}>
      {!imp.ok ? (
        <div className="stack"><div className="callout danger"><IWarn /><div><b>This file can't be imported.</b><ul style={{ margin: '6px 0 0', paddingLeft: 18 }}>{imp.errors.map((e, i) => <li key={i}>{e}</li>)}</ul></div></div>
          <p className="small muted">Nothing has been changed.</p></div>
      ) : (
        <div className="stack">
          <div className="callout good"><div><b>{imp.name}</b> looks valid: {c.intakes || 0} drinks, {c.activities || 0} activities, {c.exposures || 0} outdoor entries, {c.snapshots || 0} days.</div></div>
          {imp.warnings.length > 0 && <div className="callout warn"><IWarn /><div>{imp.warnings.join(' ')}</div></div>}
          <div className="stack-s" role="radiogroup" aria-label="Import mode">
            <button className="chip" style={{ justifyContent: 'flex-start', minHeight: 64, borderRadius: 16, textAlign: 'left' }} role="radio" aria-checked={mode === 'merge'} aria-pressed={mode === 'merge'} onClick={() => setMode('merge')}>
              <span><b>Add to what's here</b> (recommended)<br /><span className="small muted" style={{ fontWeight: 400 }}>Keeps your current records and adds any that are new. Nothing is overwritten.</span></span></button>
            <button className="chip" style={{ justifyContent: 'flex-start', minHeight: 64, borderRadius: 16, textAlign: 'left' }} role="radio" aria-checked={mode === 'replace'} aria-pressed={mode === 'replace'} onClick={() => setMode('replace')}>
              <span><b>Replace everything</b><br /><span className="small muted" style={{ fontWeight: 400 }}>Use when moving to a new device. Current data here is erased first.</span></span></button>
          </div>
          <button className={`btn ${mode === 'replace' ? 'danger' : 'primary'}`} disabled={busy} onClick={run}>{mode === 'replace' ? 'Replace with backup' : 'Import'}</button>
        </div>
      )}
    </Sheet>
  );
}

function WipeSheet({ app, onClose }) {
  const [t, setT] = useState('');
  return (
    <Sheet title="Delete all data" onClose={onClose}>
      <div className="callout danger"><IWarn /><div>This permanently deletes every drink, activity, setting and your profile from this device. Without a backup there is no way to get them back.</div></div>
      <div className="field"><label htmlFor="dl">Type <b>delete</b> to confirm</label><input id="dl" className="input" value={t} autoCapitalize="none" onChange={e => setT(e.target.value)} /></div>
      <button className="btn danger" disabled={t.trim().toLowerCase() !== 'delete'} onClick={async () => { await wipeEverything(); location.reload(); }}>Delete everything</button>
    </Sheet>
  );
}

function InstallButton() {
  const native = isNative();
  const [ev, setEv] = useState(native ? null : (window.__tidelineInstall || null));
  const [installed, setInstalled] = useState(native || window.matchMedia('(display-mode: standalone)').matches);
  useEffect(() => {
    if (native) return;
    const h = () => setEv(window.__tidelineInstall);
    window.addEventListener('tideline-installable', h);
    return () => window.removeEventListener('tideline-installable', h);
  }, [native]);
  if (installed) return <p className="small muted">Installed as an app on this device.</p>;
  return (
    <div className="stack-s">
      {ev ? <button className="btn primary" onClick={async () => { ev.prompt(); const r = await ev.userChoice; if (r.outcome === 'accepted') setInstalled(true); }}>Install Tideline</button>
        : <p className="small muted">To install on Android: open the Chrome menu and choose <b>Install app</b> (or <b>Add to Home screen</b>). Installed, it opens full-screen and works offline.</p>}
    </div>
  );
}
