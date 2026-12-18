#!/usr/bin/env python3
"""Build public/data/space.json: the data of the three-dimensional letter space.

The space rests on Ibn Faris's Maqayis al-Lugha.  Every triliteral root is a
point whose three coordinates are its three letters (first, second and third
radical); the points are the roots Ibn Faris gives an أصل to, each with his
statement of it, and the roots of the Quran (the few his book lacks are kept and
flagged).  The first two letters of a root are the chapter he files it in
(«باب القاف والطاء وما يثلثهما»), and the doubled root (قطّ) opens it.

Ibn Faris gives no meaning to a single letter.  What the file gives for a letter
is an induction from his own statements (scripts/notions.py): the fields of
meaning that come back in the أصول of the roots that carry the letter in a given
place more often than in the book as a whole, with the numbers.

It is written from the files build_data.py has already produced and from the
sources in scripts/sources, so it can be run on its own:

    python3 scripts/build_space.py

and build_data.py calls it at the end of a full build.

  fields   [{k, l: label, n: roots whose أصل touches it, w: [[word, roots], …]}]
  q        {root id: [verb, verb form, 1 if that verb occurs in the Quran else 0, أصل or null, [fields]]}
  x        [[letters, verb or null, verb form, أصل, [fields]], …]   Ibn Faris's roots outside the Quran
  prof     {letter: [first, second, third]}, each {n: roots, f: [[field, roots, expected, probability], …]}
  pairs    [by the place left open] {two letters: [[field, roots, expected, probability], …]}
  letters  {letter: {"alayli": …, "shidyaq": …}}   what later authors proposed for the letters
           (scripts/letter_meanings.json: attributed hypotheses, not Ibn Faris)

and public/data/maqayis/NN.json, the full entries of the roots outside the Quran,
one file per first letter: {root: [heading, text]}.
"""
from __future__ import annotations

import datetime as dt
import json
import os
import shutil
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from maqayis import entry_gist, parse_maqayis_full, place_entries  # noqa: E402
from notions import (WordRoots, field_profiles, field_words, gist_notions, load_fields,  # noqa: E402
                     pair_profiles, root_fields)

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "public", "data")
SRC = os.path.join(ROOT, "scripts", "sources")
ALPHABET = "أبتثجحخدذرزسشصضطظعغفقكلمنهوي"


def pick_verb(lexicon: list[dict]) -> tuple[str, int, int] | None:
    """The verb a root's point stands for: its form-I verb (فَعَلَ), the Quranic
    one first; failing that its lowest derived form."""
    if not lexicon:
        return None

    def rank(x: dict):
        return (x["form"], 0 if x.get("q") else 1, 1 if x.get("uv") else 0, x["v"])

    best = min(lexicon, key=rank)
    return best["v"], best["form"], 1 if best.get("q") else 0


def load_letter_meanings() -> tuple[dict, dict]:
    path = os.path.join(ROOT, "scripts", "letter_meanings.json")
    if not os.path.exists(path):
        return {}, {}
    raw = json.load(open(path, encoding="utf-8"))
    letters = {k: v for k, v in raw.items() if not k.startswith("_") and k in ALPHABET}
    return letters, raw.get("_sources", {})


def triliteral(root: str) -> bool:
    return len(root) == 3 and all(c in ALPHABET for c in root)


def build_space(out_dir: str = OUT, arramooz: dict[str, list[dict]] | None = None,
                placed: dict[str, dict] | None = None) -> dict:
    """`placed` is maqayis.place_entries(): {root: Ibn Faris's entry}."""
    index = json.load(open(os.path.join(out_dir, "index.json"), encoding="utf-8"))
    placed = {n: e for n, e in (placed or {}).items() if triliteral(n)}
    order = lambda root: [ALPHABET.index(c) for c in root]  # noqa: E731

    # what Ibn Faris's statements are made of
    fields, fixed = load_fields()
    gists = {n: entry_gist(e) for n, e in placed.items()}
    words = WordRoots({n: e["text"] for n, e in placed.items()}, fixed)
    notions = {n: gist_notions(g or "", words, n) for n, g in gists.items()}
    rf = root_fields(notions, fields)
    book = sorted(placed, key=order)
    prof = field_profiles(rf, book, len(fields))
    pairs = pair_profiles(rf, book, len(fields))
    in_field = [0] * len(fields)
    for hit in rf.values():
        for f in hit:
            in_field[f] += 1
    fwords = field_words(notions, fields)

    q: dict[str, list] = {}
    quranic: set[str] = set()
    for r in index["roots"]:
        quranic.add(r["l"])
        data = json.load(open(os.path.join(out_dir, "roots", r["id"] + ".json"), encoding="utf-8"))
        verb = pick_verb(data.get("lexicon") or [])
        q[r["id"]] = [verb[0] if verb else None, verb[1] if verb else 0, verb[2] if verb else 0,
                      data.get("gist"), rf.get(r["l"], [])]

    extra: list[list] = []
    texts: dict[str, dict[str, list[str]]] = {}
    for root in book:
        if root in quranic:
            continue
        recs = (arramooz or {}).get(root) or []
        best = min(recs, key=lambda x: (x["form"], x["v"])) if recs else None
        extra.append([root, best["v"] if best else None, best["form"] if best else 0, gists[root], rf.get(root, [])])
        texts.setdefault("%02d" % ALPHABET.index(root[0]), {})[root] = [placed[root]["head"], placed[root]["text"]]
    mq_dir = os.path.join(out_dir, "maqayis")
    shutil.rmtree(mq_dir, ignore_errors=True)
    os.makedirs(mq_dir)
    for name, part in texts.items():
        with open(os.path.join(mq_dir, name + ".json"), "w", encoding="utf-8") as f:
            json.dump(part, f, ensure_ascii=False, separators=(",", ":"))

    letters, sources = load_letter_meanings()
    tri = [r for r in index["roots"] if triliteral(r["l"])]
    counts = {
        "quranic": len(tri),
        "quranicVerb": sum(1 for r in tri if r["v"]),
        "quad": sum(1 for r in index["roots"] if not triliteral(r["l"])),
        "maqayis": len(book),
        "maqayisQuranic": sum(1 for r in tri if r["l"] in placed),
        "other": len(extra),
        "otherVerb": sum(1 for e in extra if e[1]),
        "cells": len(ALPHABET) ** 3,
        "fields": len(fields),
        "inField": len(rf),
        "letterFields": sum(len(p["f"]) for row in prof.values() for p in row if p),
        "pairFields": sum(len(v) for v in pairs[2].values()),
        "letterMeanings": sum(1 for v in letters.values() if v),
    }
    space = {
        "meta": {"generated": dt.date.today().isoformat(), "counts": counts, "letterSources": sources},
        "fields": [{"k": f["k"], "l": f["l"], "n": in_field[i], "w": fwords[i]} for i, f in enumerate(fields)],
        "prof": {c: prof[c] for c in ALPHABET if c in prof},
        "pairs": pairs,
        "letters": letters,
        "q": q,
        "x": extra,
    }
    with open(os.path.join(out_dir, "space.json"), "w", encoding="utf-8") as f:
        json.dump(space, f, ensure_ascii=False, separators=(",", ":"))
    return counts


def main() -> None:
    arr = None
    placed = None
    path = os.path.join(SRC, "arramooz.sqlite")
    if os.path.exists(path):
        from lexicon import load_arramooz
        arr = load_arramooz(path)
    else:
        print("note: scripts/sources/arramooz.sqlite not found — the roots outside the Quran get no verb "
              "(run scripts/fetch_sources.sh)", file=sys.stderr)
    path = os.path.join(SRC, "maqayis_shamela.txt")
    if os.path.exists(path):
        index = json.load(open(os.path.join(OUT, "index.json"), encoding="utf-8"))
        entries = parse_maqayis_full(path, os.path.join(SRC, "maqayis_jk.txt"))
        placed = place_entries(entries, {r["l"] for r in index["roots"]}, set(arr or {}))
    else:
        print("note: scripts/sources/maqayis_shamela.txt not found — the space is left without Ibn Faris's roots "
              "(run scripts/fetch_sources.sh)", file=sys.stderr)
    counts = build_space(OUT, arr, placed)
    print("space.json:", json.dumps(counts, ensure_ascii=False))


if __name__ == "__main__":
    main()
