// Minimal IndexedDB wrapper. Shared by the app and the service worker (no DOM, no React).
const DB_NAME = 'tideline';
const DB_VERSION = 1;
export const STORES = ['meta', 'intakes', 'activities', 'exposures', 'snapshots', 'targetLog'];

let dbPromise = null;
export function openDB() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      db.createObjectStore('meta', { keyPath: 'key' });
      const intakes = db.createObjectStore('intakes', { keyPath: 'id' });
      intakes.createIndex('day', 'day'); intakes.createIndex('ts', 'ts');
      const acts = db.createObjectStore('activities', { keyPath: 'id' });
      acts.createIndex('day', 'day');
      const exps = db.createObjectStore('exposures', { keyPath: 'id' });
      exps.createIndex('day', 'day');
      db.createObjectStore('snapshots', { keyPath: 'day' });
      const log = db.createObjectStore('targetLog', { keyPath: 'id' });
      log.createIndex('day', 'day'); log.createIndex('ts', 'ts');
    };
    req.onsuccess = () => {
      const db = req.result;
      db.onversionchange = () => { db.close(); dbPromise = null; };
      resolve(db);
    };
    req.onerror = () => { dbPromise = null; reject(req.error); };
    req.onblocked = () => reject(new Error('Database upgrade blocked by another tab'));
  });
  return dbPromise;
}

const wrap = req => new Promise((res, rej) => { req.onsuccess = () => res(req.result); req.onerror = () => rej(req.error); });
const done = tx => new Promise((res, rej) => { tx.oncomplete = () => res(); tx.onerror = () => rej(tx.error); tx.onabort = () => rej(tx.error || new Error('Transaction aborted')); });

export async function get(store, key) {
  const db = await openDB();
  return wrap(db.transaction(store).objectStore(store).get(key));
}
export async function getAll(store) {
  const db = await openDB();
  return wrap(db.transaction(store).objectStore(store).getAll());
}
export async function put(store, value) {
  const db = await openDB();
  const tx = db.transaction(store, 'readwrite');
  tx.objectStore(store).put(value);
  return done(tx);
}
export async function putMany(store, values) {
  const db = await openDB();
  const tx = db.transaction(store, 'readwrite');
  const os = tx.objectStore(store);
  for (const v of values) os.put(v);
  return done(tx);
}
export async function del(store, key) {
  const db = await openDB();
  const tx = db.transaction(store, 'readwrite');
  tx.objectStore(store).delete(key);
  return done(tx);
}
export async function byDay(store, day) {
  const db = await openDB();
  return wrap(db.transaction(store).objectStore(store).index('day').getAll(IDBKeyRange.only(day)));
}
export async function byDayRange(store, fromDay, toDay) {
  const db = await openDB();
  return wrap(db.transaction(store).objectStore(store).index('day').getAll(IDBKeyRange.bound(fromDay, toDay)));
}
export async function snapshotsRange(fromDay, toDay) {
  const db = await openDB();
  return wrap(db.transaction('snapshots').objectStore('snapshots').getAll(IDBKeyRange.bound(fromDay, toDay)));
}
export async function clearStores(names = STORES) {
  const db = await openDB();
  const tx = db.transaction(names, 'readwrite');
  for (const n of names) tx.objectStore(n).clear();
  return done(tx);
}
export async function replaceAll(data) {
  const db = await openDB();
  const tx = db.transaction(STORES, 'readwrite');
  for (const n of STORES) tx.objectStore(n).clear();
  for (const n of STORES) for (const v of data[n] || []) tx.objectStore(n).put(v);
  return done(tx);
}
/** Compare-and-set for notification bookkeeping, so the page and the service worker never both send the same notice. */
export async function casMeta(key, expectedRev, nextValue) {
  const db = await openDB();
  const tx = db.transaction('meta', 'readwrite');
  const os = tx.objectStore('meta');
  const cur = await wrap(os.get(key));
  const curRev = cur?.rev || 0;
  if (curRev !== expectedRev) { tx.abort(); return false; }
  os.put({ key, value: nextValue, rev: curRev + 1 });
  try { await done(tx); return true; } catch { return false; }
}
export const getMeta = async key => (await get('meta', key)) || null;
export const setMeta = async (key, value) => { const cur = await get('meta', key); return put('meta', { key, value, rev: (cur?.rev || 0) + 1 }); };
