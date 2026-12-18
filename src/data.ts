import type { SpaceFile } from './space/model';
import type { IndexFile, RootFile, SuraFile } from './types';

const BASE = `${import.meta.env.BASE_URL.replace(/\/$/, '')}/data`;

const rootCache = new Map<string, Promise<RootFile>>();
const suraCache = new Map<number, Promise<SuraFile>>();
const lisanCache = new Map<string, Promise<string | null>>();
let indexPromise: Promise<IndexFile> | null = null;

async function getJSON<T>(url: string): Promise<T> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`تعذّر تحميل ${url} (${res.status})`);
  return res.json() as Promise<T>;
}

export function loadIndex(): Promise<IndexFile> {
  if (!indexPromise) indexPromise = getJSON<IndexFile>(`${BASE}/index.json`);
  return indexPromise;
}

export function loadRoot(id: string): Promise<RootFile> {
  let p = rootCache.get(id);
  if (!p) {
    p = getJSON<RootFile>(`${BASE}/roots/${id}.json`);
    rootCache.set(id, p);
  }
  return p;
}

export function loadSura(n: number): Promise<SuraFile> {
  let p = suraCache.get(n);
  if (!p) {
    p = getJSON<SuraFile>(`${BASE}/quran/${n}.json`);
    suraCache.set(n, p);
  }
  return p;
}

/** The entry of a root in one of the large dictionaries (ls, thd, mhk, taj): loaded only on request. */
export function loadDict(code: string, id: string): Promise<string | null> {
  const key = code + '/' + id;
  let p = lisanCache.get(key);
  if (!p) {
    p = getJSON<{ text: string }>(`${BASE}/dict/${code}/${id}.json`).then((d) => d.text ?? null);
    lisanCache.set(key, p);
  }
  return p;
}

let spacePromise: Promise<SpaceFile> | null = null;

/** The data of the letter space: Ibn Faris's roots with his أصل, their fields of meaning, what recurs for each letter */
export function loadSpace(): Promise<SpaceFile> {
  if (!spacePromise) spacePromise = getJSON<SpaceFile>(`${BASE}/space.json`);
  return spacePromise;
}

const maqayisCache = new Map<number, Promise<Record<string, [string, string]>>>();

/**
 * Ibn Faris's entry (Maqayis al-Lugha) for a root outside the Quran, by its
 * normalised letters: [heading, text].  The entries are stored one file per
 * first letter; those of the Quranic roots are in their own root files.
 */
export function loadMaqayisEntry(letters: string, alphabet: string[]): Promise<[string, string] | null> {
  const i = alphabet.indexOf(letters[0]);
  if (i < 0) return Promise.resolve(null);
  let p = maqayisCache.get(i);
  if (!p) {
    p = getJSON<Record<string, [string, string]>>(`${BASE}/maqayis/${String(i).padStart(2, '0')}.json`);
    maqayisCache.set(i, p);
  }
  return p.then((m) => m[letters] ?? null);
}
