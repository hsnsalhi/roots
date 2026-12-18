import { ALPHABET } from '../roots';
import type { IndexFile, IndexRoot } from '../types';

/** public/data/space.json (scripts/build_space.py) */
export interface SpaceFile {
  meta: { generated: string; counts: Record<string, number>; letterSources: Record<string, string> };
  /** meanings proposed for the letters, by source key (attributed hypotheses) */
  letters: Record<string, Record<string, string>>;
  /** root id → [verb, verb form, 1 if that verb occurs in the Quran, Ibn Faris's gist] */
  q: Record<string, [string | null, number, number, string | null]>;
  /** roots outside the Quran: [letters, verb, verb form] */
  x: [string, string, number][];
}

/** One point of the space: a triliteral root */
export interface SpaceRoot {
  k: number;            // index in the model's list
  l: string;            // its three letters (hamza written أ)
  kind: 0 | 1 | 2;      // 0: verbs in the Quran · 1: in the Quran without a verb · 2: outside the Quran
  verb: string | null;  // the verb the point stands for
  vform: number;
  vq: boolean;          // that verb occurs in the Quran
  gist: string | null;  // Ibn Faris's core meaning
  occ: number;          // occurrences in the Quran
  idx?: IndexRoot;      // the Quranic root's entry in the index
}

export interface SpaceModel {
  roots: SpaceRoot[];
  byKey: Map<string, SpaceRoot>;
  /** Quranic roots of four letters: they have no place in a three-letter space */
  quad: IndexRoot[];
}

/** The letters chosen on the three axes (first, second, third radical); undefined = any letter */
export type Sel = [string | undefined, string | undefined, string | undefined];

export const NO_SEL: Sel = [undefined, undefined, undefined];

export function buildModel(index: IndexFile, space: SpaceFile): SpaceModel {
  const roots: SpaceRoot[] = [];
  const byKey = new Map<string, SpaceRoot>();
  const quad: IndexRoot[] = [];
  const valid = (l: string) => l.length === 3 && [...l].every((c) => ALPHABET.includes(c));
  for (const r of index.roots) {
    if (!valid(r.l)) {
      quad.push(r);
      continue;
    }
    const q = space.q[r.id];
    const root: SpaceRoot = {
      k: roots.length, l: r.l, kind: r.v > 0 ? 0 : 1,
      verb: q?.[0] ?? null, vform: q?.[1] ?? 0, vq: !!q?.[2], gist: q?.[3] ?? null,
      occ: r.vo + r.no, idx: r,
    };
    roots.push(root);
    byKey.set(root.l, root);
  }
  for (const [l, verb, vform] of space.x) {
    if (!valid(l) || byKey.has(l)) continue;
    const root: SpaceRoot = { k: roots.length, l, kind: 2, verb, vform, vq: false, gist: null, occ: 0 };
    roots.push(root);
    byKey.set(l, root);
  }
  return { roots, byKey, quad };
}

/** How many of the chosen letters a root carries in their place, and how many are chosen */
export function matchOf(l: string, sel: Sel): { set: number; hit: number } {
  let set = 0;
  let hit = 0;
  for (let a = 0; a < 3; a++) {
    if (sel[a] === undefined) continue;
    set++;
    if (l[a] === sel[a]) hit++;
  }
  return { set, hit };
}

/** The roots that carry every chosen letter in its place */
export function rootsOf(model: SpaceModel, sel: Sel, withExtra: boolean): SpaceRoot[] {
  return model.roots.filter((r) => (withExtra || r.kind !== 2) && (sel[0] === undefined || r.l[0] === sel[0]) && (sel[1] === undefined || r.l[1] === sel[1]) && (sel[2] === undefined || r.l[2] === sel[2]));
}

/** Quranic roots first, the most frequent first; then the others in alphabetical order */
export function byWeight(a: SpaceRoot, b: SpaceRoot): number {
  if ((a.kind === 2) !== (b.kind === 2)) return a.kind === 2 ? 1 : -1;
  if (a.occ !== b.occ) return b.occ - a.occ;
  for (let i = 0; i < 3; i++) {
    const d = ALPHABET.indexOf(a.l[i]) - ALPHABET.indexOf(b.l[i]);
    if (d) return d;
  }
  return 0;
}
