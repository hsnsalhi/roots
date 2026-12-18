#!/usr/bin/env python3
"""Build public/data/space.json: the data of the three-dimensional letter space.

Every triliteral root is a point whose three coordinates are its three letters
(first, second and third radical).  The file gives, for the roots of the Quran,
the verb that the point stands for and Ibn Faris's core meaning; and, as a
second layer, the triliteral verb roots of the language that the Quran does not
use (from the Arramooz dictionary), each with its verb.

It is written from the files build_data.py has already produced, so it can be
run on its own:

    python3 scripts/build_space.py

and build_data.py calls it at the end of a full build.

  q   {root id: [verb, verb form, 1 if that verb occurs in the Quran else 0, gist or null]}
  x   [[letters, verb, verb form], …]      roots outside the Quran
  letters   {letter: {"alayli": …, "shidyaq": …}}   meanings proposed for the letters
            (scripts/letter_meanings.json: attributed hypotheses, editable)
"""
from __future__ import annotations

import datetime as dt
import json
import os
import sys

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


def build_space(out_dir: str = OUT, arramooz: dict[str, list[dict]] | None = None) -> dict:
    index = json.load(open(os.path.join(out_dir, "index.json"), encoding="utf-8"))
    q: dict[str, list] = {}
    quranic: set[str] = set()
    for r in index["roots"]:
        quranic.add(r["l"])
        data = json.load(open(os.path.join(out_dir, "roots", r["id"] + ".json"), encoding="utf-8"))
        verb = pick_verb(data.get("lexicon") or [])
        gist = data.get("gist")
        q[r["id"]] = [verb[0] if verb else None, verb[1] if verb else 0, verb[2] if verb else 0, gist]
    extra: list[list] = []
    for root in sorted(arramooz or {}):
        if len(root) != 3 or root in quranic or any(c not in ALPHABET for c in root):
            continue
        recs = arramooz[root]
        if not recs:
            continue
        best = min(recs, key=lambda x: (x["form"], x["v"]))
        extra.append([root, best["v"], best["form"]])
    extra.sort(key=lambda e: [ALPHABET.index(c) for c in e[0]])
    letters, sources = load_letter_meanings()
    tri = [r for r in index["roots"] if len(r["l"]) == 3]
    counts = {
        "quranic": len(tri),
        "quranicVerb": sum(1 for r in tri if r["v"]),
        "quad": sum(1 for r in index["roots"] if len(r["l"]) != 3),
        "other": len(extra),
        "cells": len(ALPHABET) ** 3,
        "letterMeanings": sum(1 for v in letters.values() if v),
    }
    space = {
        "meta": {"generated": dt.date.today().isoformat(), "counts": counts, "letterSources": sources},
        "letters": letters,
        "q": q,
        "x": extra,
    }
    with open(os.path.join(out_dir, "space.json"), "w", encoding="utf-8") as f:
        json.dump(space, f, ensure_ascii=False, separators=(",", ":"))
    return counts


def main() -> None:
    arr = None
    path = os.path.join(SRC, "arramooz.sqlite")
    if os.path.exists(path):
        sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
        from lexicon import load_arramooz
        arr = load_arramooz(path)
    else:
        print("note: scripts/sources/arramooz.sqlite not found — the layer of roots outside the Quran is left empty "
              "(run scripts/fetch_sources.sh)", file=sys.stderr)
    counts = build_space(OUT, arr)
    print("space.json:", json.dumps(counts, ensure_ascii=False))


if __name__ == "__main__":
    main()
