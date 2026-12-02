/**
 * Recently opened or saved diagrams, kept in this browser (IndexedDB).
 *
 * In Chrome and Edge each entry keeps the file's handle, so it reopens the
 * real file (the browser may ask once to allow access again). Elsewhere, where
 * there are no file handles, it keeps a copy of the diagram instead.
 */

export interface RecentEntry {
  id: string;
  /** File name, e.g. "Order flow.esquisso.json". */
  name: string;
  /** Diagram title at the time. */
  title: string;
  openedAt: number;
  handle?: any;
  /** The diagram itself, only when there is no file handle. */
  text?: string;
}

const DB = 'esquisso';
const STORE = 'recent';
export const MAX_RECENT = 10;
const MAX_COPY = 5_000_000;

let cache: RecentEntry[] = [];
const listeners = new Set<() => void>();

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: 'id' });
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function tx<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T> | void): Promise<T | undefined> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const t = db.transaction(STORE, mode);
    const req = fn(t.objectStore(STORE));
    t.oncomplete = () => { db.close(); resolve(req ? req.result : undefined); };
    t.onerror = () => { db.close(); reject(t.error); };
  });
}

/** Newest first. */
export async function listRecent(): Promise<RecentEntry[]> {
  try {
    const all = ((await tx('readonly', (s) => s.getAll())) ?? []) as RecentEntry[];
    cache = all.sort((a, b) => b.openedAt - a.openedAt);
  } catch {
    cache = [];
  }
  listeners.forEach((l) => l());
  return cache;
}

export const recentSnapshot = () => cache;
export function subscribeRecent(fn: () => void) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

async function sameFile(a: RecentEntry, handle: any, name: string): Promise<boolean> {
  if (handle && a.handle?.isSameEntry) {
    try { return await a.handle.isSameEntry(handle); } catch { return false; }
  }
  return !handle && !a.handle && a.name === name;
}

/** Puts a file at the top of the list (replacing an older entry for the same file). */
export async function addRecent(e: { name: string; title: string; handle?: any; text?: string }) {
  try {
    const list = await listRecent();
    const drop: string[] = [];
    for (const r of list) if (await sameFile(r, e.handle, e.name)) drop.push(r.id);
    const entry: RecentEntry = {
      id: `r${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`,
      name: e.name,
      title: e.title,
      openedAt: Date.now(),
      ...(e.handle ? { handle: e.handle } : e.text && e.text.length <= MAX_COPY ? { text: e.text } : {}),
    };
    if (!entry.handle && !entry.text) return;
    const keep = list.filter((r) => !drop.includes(r.id));
    const extra = keep.slice(MAX_RECENT - 1).map((r) => r.id);
    await tx('readwrite', (s) => {
      for (const id of [...drop, ...extra]) s.delete(id);
      s.put(entry);
    });
  } catch (err) {
    console.warn('Could not update the recent files list', err);
  }
  await listRecent();
}

export async function removeRecent(id: string) {
  try { await tx('readwrite', (s) => s.delete(id)); } catch { /* ignore */ }
  await listRecent();
}

export async function clearRecent() {
  try { await tx('readwrite', (s) => s.clear()); } catch { /* ignore */ }
  await listRecent();
}
