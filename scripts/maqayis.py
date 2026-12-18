"""The whole of Ibn Faris's Maqayis al-Lugha, entry by entry.

The dictionary is laid out exactly like the letter space: a book (كتاب) for the
first letter, in it a chapter for the doubled roots (المضاعف: القاف والطاء = قطّ)
and then a chapter (باب) for every second letter («باب القاف والطاء وما
يثلثهما»), in which each entry adds the third letter («(قطع) القاف والطاء
والعين أصل صحيح واحد، يدل على صرم وإبانة شيء من شيء»).  A last chapter of each
book lists the words of more than three letters; it has no place in a space of
three axes and is left out.

`parse_maqayis_full` reads the OpenITI (Shamela) text and returns every entry of
two or three letters.  The digitisation breaks an entry wherever a page header
was pasted into it («وهو أصل و / ### | اح / د.»); those fragments are sewn
back, with or without a space according to which reading gives words the book
itself uses.

`place_entries` then decides which roots an entry stands for.  Ibn Faris writes
one entry for a weak root («الدال والنون والحرف المعتل»), whatever weak letter
the heading shows, and treats the hamzated sister inside it («وإذا همز دل على
…»); the placement follows the roots that actually exist — the Quranic ones
first, then the roots that have a verb in the modern lexicon — so that one root
is not drawn twice under two spellings.
"""
from __future__ import annotations

import re
from collections import Counter

from dicts import AR, LETTER_NAMES, clean_body, hn, strip_diacritics

ALPHABET = "أبتثجحخدذرزسشصضطظعغفقكلمنهوي"
_NAMES = dict(LETTER_NAMES)
_NAMES.update({"الألف": "أ"})
_NAME_RE = re.compile("|".join(sorted(_NAMES, key=len, reverse=True)))
_MARK = re.compile(r"\s*(?:ms\d+|PageV\d+P\d+)\s*")
_ENTRY = re.compile(r"\(\s*\[?\s*([%s]{2,7})\s*\]?\s*\)?\s*(?:\\\s*([%s])\s*\)?)?[\s.:،]*" % (AR, AR))
_BARE = re.compile(r"[%s \":.،\[\]{}]{1,14}" % AR)
_LETTER = r"ال(?:همزة|ألف|باء|تاء|ثاء|جيم|حاء|خاء|دال|ذال|راء|زاء|زاي|سين|شين|صاد|ضاد|طاء|ظاء|عين|غين|فاء|قاف|كاف|لام|ميم|نون|هاء|واو|ياء)"
_LEAD = re.compile(
    r"^(?:\s*(?:اعلم أن)?\s*(?:و|ل|ول)?\s*%s)+" % _LETTER
    + r"(?:\s*و?\s*(?:الحرف|حرف|ما بعده(?:ما)?|ما بعدها)\s+(?:ال)?معتل(?:\s*(?:وهو|وهي|أعني|يعني)\s+ال(?:واو|ياء))?"
    + r"(?:\s*،?\s*ياء كان أو واوا(?: أو ألفا)?)?)?"
    + r"(?:\s*(?:و|أو)?\s*(?:كذلك\s+)?ال(?:مهموز|مضاعف|همزة|همز|ممدودة)(?:\s+منه)?)?"
    + r"(?:\s*في\s+(?:ال)?مضاعف(?:\s+و(?:ال)?مطابق)?)?\s*[:،,.]?\s*")
# the hamzated form of a weak root, discussed inside the weak entry
_MAHMUZ = re.compile(r"(?:^|\n)((?:و|ف)?(?:إذا همزت?|أما المهموز)\b[^\n]*(?:\n.*)?)", re.S)
_NOT_ROOTS = {"بيأ"}        # «(بيء) … ليست أصولا تقاس، لأنها كلمات مفردة»
# roots the book files under another spelling that no rule can guess
_FILED_UNDER = {"يدي": "يدد"}   # «(يد) الياء والدال: أصل بناء اليد للإنسان وغيره»


_OPENING = re.compile(r"^\s*(?:اعلم أن\s+)?(?:و|ل|ول)?\s*(%s)((?:\s*،?\s*و?\s*%s)*)" % (_LETTER, _LETTER))


def opening_letters(text: str) -> str:
    """The letters Ibn Faris names when he opens an entry («القاف والطاء والعين …»
    → قطع), the alif written ا; empty when the entry does not open that way."""
    m = _OPENING.match(text)
    if not m:
        return ""
    return "".join(_NAMES[n] if n != "الألف" else "ا" for n in re.findall(_LETTER, m.group(0)))


def _after_header(txt: str) -> str:
    return txt.split("#META#Header#End#", 1)[1] if "#META#Header#End#" in txt else txt


def _letters(heading: str) -> list[str]:
    return [_NAMES[n] for n in _NAME_RE.findall(heading)]


_FOLD = str.maketrans({"أ": "ا", "إ": "ا", "آ": "ا", "ٱ": "ا", "ى": "ي", "ؤ": "و", "ئ": "ي", "ة": "ه"})


def _fold(s: str) -> str:
    """Spelling-blind form for comparing two digitisations of the same text."""
    return re.sub(r"\s+", " ", re.sub(r"[^%s]+" % AR, " ", strip_diacritics(s)).translate(_FOLD)).strip()


def _sew(prev: str, frag: str, nxt: str, vocab: Counter, witness: str = "") -> tuple[str, str]:
    """Join the two halves of a line broken by a page header.  Returns the new end
    of the previous line and the new start of the next one.  The four possible
    spacings are looked up, with a word of context on each side, in the other
    digitisation of the book (`witness`, folded); when that one is silent the
    reading made of words the book itself uses wins."""
    a = re.search(r"([%s]*)$" % AR, prev).group(1)
    b = re.match(r"([%s]*)" % AR, nxt).group(1)
    before = re.findall(r"[%s]+" % AR, prev[: len(prev) - len(a)])[-1:]
    after = re.findall(r"[%s]+" % AR, nxt[len(b):])[:1]

    def score(words: list[str]) -> float:
        # a word the book uses counts for its length; a piece of one or two letters
        # proves nothing (the broken lines themselves put «ال», «وا», «ام» in the list)
        sc = -0.5 * (len(words) - 1)
        for w in words:
            if not vocab.get(w, 0):
                sc -= 4.0
            else:
                sc += len(w) if len(w) >= 3 else 0.5
        return sc

    options = []
    for j1 in ("", " "):
        for j2 in ("", " "):
            if (j1 and not a) or (j2 and not b):
                continue
            core = a + j1 + frag + j2 + b
            seen = 0
            if witness:
                window = " ".join(before + [core] + after)
                if " %s " % _fold(window) in witness:
                    seen = 2
                elif " %s " % _fold(core) in witness:
                    seen = 1
            options.append((seen, score(core.split()), core))
    best = max(options, key=lambda o: (o[0], o[1]))[2]
    head = prev[: len(prev) - len(a)]
    if head and not a and not head[-1].isspace():
        head += " "                 # the fragment opens a new word after «:» or «.»
    return head + best, nxt[len(b):]


def parse_maqayis_full(path: str, witness_path: str | None = None) -> list[dict]:
    """The entries of the book in order: [{head, kind, text, roots}].  `head` is the
    heading as printed, `kind` "mudaaf" (a doubled root of the first chapter of
    each book), "thulathi", or "mahmuz" (the hamzated form taken out of the entry
    of its weak sister, listed right after it); `roots` are the three-letter
    places the heading stands for (a doubled root is written XYY).  `witness_path`
    is another digitisation of the book, used only to mend the broken lines."""
    txt = _after_header(open(path, encoding="utf-8").read())
    lines = txt.split("\n")
    vocab: Counter = Counter()
    for ln in lines:
        if not ln.startswith("###"):
            vocab.update(re.findall(r"[%s]+" % AR, ln))
    witness = ""
    if witness_path:
        other = _after_header(open(witness_path, encoding="utf-8").read())
        witness = " %s " % _fold(_MARK.sub(" ", other))
        vocab.update(re.findall(r"[%s]+" % AR, strip_diacritics(other)))

    raw: list[dict] = []
    kitab = ""
    more = False                    # inside «باب ما جاء على أكثر من ثلاثة أحرف»
    cur: dict | None = None
    pending: str | None = None      # a page-header fragment waiting for the next line

    for ln in lines:
        if ln.startswith("### "):
            h = _MARK.sub(" ", ln[4:].lstrip("|$ ")).strip()
            if re.match(r"^[\[(\s]*كتاب", h):
                names = _letters(h)
                if names:
                    kitab = names[0]
                more, cur, pending = False, None, None
                continue
            if re.match(r"^[\[(\s]*(?:ال)?باب(?![%s])" % AR, h) and not _ENTRY.fullmatch(h):
                more = "أكثر من ثلاثة" in h or "الرباعي" in h or "الخماسي" in h
                cur, pending = None, None
                continue
            m = _ENTRY.fullmatch(h)
            if m and not more:
                cur = {"head": m.group(1) + (m.group(2) or ""), "kitab": kitab, "lines": []}
                raw.append(cur)
                pending = None
                continue
            if cur is not None and _BARE.fullmatch(h):
                frag = re.sub(r"\s+", " ", re.sub(r"[^%s ]" % AR, "", h)).strip()
                pending = (pending + " " + frag) if pending else frag
                continue
            cur, pending = None, None       # «(تم كتاب الباء)», a title of the longer words, …
            continue
        if cur is None:
            continue
        if pending is not None:
            body = re.sub(r"^(?:# |~~)", "", ln)
            last = cur["lines"].pop().rstrip() if cur["lines"] else "#"
            joined, rest = _sew(last, pending, body, vocab, witness)
            cur["lines"].append(joined + rest)
            pending = None
        else:
            cur["lines"].append(ln)

    out: list[dict] = []
    for e in raw:
        text = clean_body("\n".join(e["lines"]), "shamela")
        if len(text) < 12:
            continue
        roots = [r for r in roots_of_entry(e["head"], e["kitab"], text) if r not in _NOT_ROOTS]
        if not roots:
            continue
        out.append({"head": e["head"], "kind": "mudaaf" if len(hn(e["head"])) == 2 else "thulathi",
                    "text": text, "roots": roots})
        if roots[0][2] in "وي":
            part = mahmuz_part(text)
            if part:
                out.append({"head": e["head"], "kind": "mahmuz", "text": part, "roots": [roots[0][:2] + "أ"],
                            "of": core_meaning(text)})
    return out


def roots_of_entry(head: str, kitab: str, text: str = "") -> list[str]:
    """The places of the space an entry stands for, read from its heading and
    checked against the letters Ibn Faris spells when he opens the entry.
    Two letters are a doubled root (قط = ق ط ط; حي = ح ي ي).  A heading in ى is
    the ي root (رمى), one in ا the و root (حدا يحدو) unless he names a hamza
    («(حتا) الحاء والتاء والهمزة»); a heading that lists several weak letters
    (بلوي، بروى، بكوء) stands for each of them.  A middle alif (قام، خام، كار) is
    the hamza when the words of the entry carry one, else the و or ي it was
    turned from.  A heading that does not begin with the letter of its book is a
    stray word and is dropped."""
    h = hn(head)
    if not 2 <= len(h) <= 5:
        return []
    first = "أ" if h[0] == "ا" else h[0]
    if first != kitab or first not in ALPHABET:
        return []
    second = "ي" if h[1] == "ى" else h[1]
    if second == "ا":
        if len(h) != 3:
            return []
        opening = text[:260]
        if re.search("%s[أؤئء]%s" % (h[0], h[2]), opening):
            second = "أ"
        elif re.search(r"المنقلب عن الياء|أصله الياء|من الياء", opening):
            second = "ي"
        else:
            second = "و"
    if second not in ALPHABET:
        return []
    if len(h) == 2:
        return [first + second + second]
    tail = h[2:]
    if len(tail) > 1 and any(c not in "ويىاأ" for c in tail):
        return []            # a longer word that strayed into a triliteral chapter
    letters = opening_letters(text)
    same = letters[:2] == first + second
    named = letters[2] if same and len(letters) == 3 else None
    thirds: list[str] = []
    for c in tail:
        if c == "ا":
            c = "أ" if named == "أ" else "و"
        c = "ي" if c == "ى" else c
        if c in ALPHABET and c not in thirds:
            thirds.append(c)
    if len(tail) > 1 and ("و" in thirds or "ي" in thirds):
        for c in "وي":
            if c not in thirds:
                thirds.append(c)
    # «(أتو) الهمزة والتاء والواو والألف والياء يدل على مجيء الشيء»: أتو and أتي
    if same and len(letters) >= 4 and all(c in "ويأا" for c in letters[2:]) and thirds and thirds[0] in "ويأ":
        for c in letters[2:]:
            if c != "ا" and c not in thirds:
                thirds.append(c)
    return [first + second + t for t in thirds]


def mahmuz_part(text: str) -> str | None:
    """The paragraphs of a weak-final entry that deal with its hamzated form."""
    m = _MAHMUZ.search(text)
    if not m:
        return None
    part = m.group(1).strip()
    return part if len(part) >= 20 else None


def covers_hamza(entry: dict) -> bool:
    """Does a weak-final entry say that it holds the hamzated root too?
    («الظاء والميم والحرف المعتل والمهموز», «القاف والثاء والألف الممدودة»)"""
    opening = entry["text"][:110]
    return bool(re.search(r"المهموز|الهمزة|الممدودة|مهموز", opening)) or hn(entry["head"])[-1] in "اأ"


# where the statement of the أصل ends and its examples begin («…، يقال: أسوت الجرح»,
# «… من ذلك القرية»)
_EXAMPLES = re.compile(
    r"\s*[.؛;،:]?\s*(?:ف(?:من ذلك|يقال|قولهم|تقول)|و?من ذلك|وذلك ك?قول|"
    r"(?<![%s])(?:يقال|تقول|يقولون|و?قال|و?قالوا|و?قالت)(?![%s]))" % (AR, AR))
_DANGLING = re.compile(r"(?:إلا أنهم|إنما|لكنهم|وهم|فإنهم|أنهم|غير أنه|غير أنهم|على أنهم|قال|وقال|قالوا|قال الشاعر|كذا|كما|ما|مما|فيما|ثم|إذا|قد|وقد|فقد|حين|لما|حتى|"
                       r"الخليل|دريد|العرب|الأصمعي|الكسائي|زيد|عبيد|عبيدة|عمرو|الشيباني|الفراء|السكيت|الدريدي)$")
_COUNTED = re.compile(r"أصلان|أصول|كلمتان|كلمات|أوجه|معنيان|معان|أصلين|كلمتين")
_ORDINALS = [r"الأول|الأولى", r"الثاني|الثانية|الآخر|الأخرى", r"الثالث|الثالثة", r"الرابع|الرابعة",
             r"الخامس|الخامسة", r"السادس|السادسة"]


def _strong(root: str) -> list[str]:
    out: list[str] = []
    for c in root:
        if c not in "ويأا" and (not out or out[-1] != c):
            out.append(c)
    return out


def _derived(word: str, root: str) -> bool:
    """Is `word` built on the letters of `root` (its sound letters, in order)?"""
    i = 0
    need = _strong(root)
    for c in word:
        if i < len(need) and c == need[i]:
            i += 1
    return bool(need) and i == len(need)


def core_meaning(text: str | None, limit: int = 230, root: str | None = None) -> str | None:
    """The sentence in which Ibn Faris states the root's أصل, without the letters
    he spells first and without the examples that follow it."""
    if not text:
        return None
    paras = text.split("\n")
    q = ""
    for p in paras[:2]:                 # «الباء والقاف والميم / وقد ذكر أن …»
        p = re.sub(r"\s*\[[^\]]{25,}\]", "", p)            # a long insertion of the editor's
        fronted = re.match(r"\s*[وف]?أما\s+(?=%s)" % _LETTER, p)      # «وأما الهمزة والميم فأصل واحد»
        q = _LEAD.sub("", p[fronted.end():] if fronted else p).strip(" ][:،,.؛;")
        if fronted and q.startswith("ف"):
            q = q[1:]
        if q:
            break
    for m in re.finditer(r"[.؛;]", q):
        # a short first sentence only announces («كلمتان.», «له أصلان.») unless it
        # already says what the root points to
        if m.start() > 25 or (m.start() >= 12 and re.search(r"دل على|(?:^|[ ،])و?(?:هو|هي) ", q[: m.start()])):
            # «أحدهما يدل على تفرق شيء وتميزه. والآخر على الوعيد والتسرع.»
            nxt = re.match(r"[.؛;]\s*(و(?:الآخر|الأخرى|الثاني|الثانية)\b[^.؛;]{3,90})", q[m.start():])
            if nxt and re.search(r"أحدهما|إحداهما|الأول", q[: m.start()]):
                q = q[: m.start()] + "، " + nxt.group(1)
            else:
                q = q[: m.start()]
            break
    cut = None
    m = _EXAMPLES.search(q, 14)
    if m:
        cut = m.start()
    if root:
        # «…، فالأس أصل البناء»: the first word built on the root itself opens the examples
        for m in re.finditer(r"\s*[.؛;،:]?\s*فال([%s]+)" % AR, q):
            mine = _derived(m.group(1), root) or (
                m.group(1) in ("أول", "أولى") and re.search(r"أحدهما|إحداهما", q[: m.start()]))
            if m.start() >= 14 and mine and (cut is None or m.start() < cut):
                cut = m.start()
                break
    if cut is not None and not _DANGLING.search(q[:cut].strip(" :،,.؛;")):
        q = q[:cut]
    q = re.sub(r"[.،؛;]?\s*و?(?:قال|قالوا)(?:\s+الشاعر)?$", "", q.strip(" :،,.؛;")).strip(" :،,.؛;")
    q = re.sub(r"[\[\]]", "", q)
    if len(q) > limit:
        c = q[:limit]
        i = max(c.rfind("،"), c.rfind(" "))
        q = c[: i if i > limit * 0.52 else limit].rstrip(" ،") + "…"
    return q or None


def enumeration(text: str, gist: str) -> str | None:
    """When the opening only counts the meanings («له أصلان», «أصول أربعة»), the
    clauses in which Ibn Faris then names them, in his words and joined by « … »:
    «فالأول ما خالف العبودية … والثاني خلاف البرد»."""
    if not _COUNTED.search(gist) or ":" in gist or len(gist) > 60 \
            or re.search(r"أحدهما|إحداهما|الأول|الأولى|أحدها|الآخر|الثاني", gist):
        return None
    body = text[text.find(gist[:20]) + len(gist):] if gist[:20] in text else text
    body = body[:5000]
    found: list[str] = []
    pos = 0
    for n, ords in enumerate(_ORDINALS):
        pat = re.compile(
            r"(?:^|[\n.؛;،:]\s*)((?:ف|و|فأما |أما |وأما )?(?:الأصل |الكلمة |الوجه |المعنى |الباب |الموضع )?(?:%s)\b\s*[:،]?\s*"
            r"[^\n.؛;،:]{3,90})" % ords)
        m = pat.search(body, pos)
        if not m or (n == 0 and m.start() > 420):
            break
        found.append(m.group(1).strip())
        pos = m.end()
    if len(found) < 2:
        return None
    return " … ".join(found)


def entry_gist(entry: dict) -> str | None:
    """The أصل of an entry.  For a hamzated form that Ibn Faris only compares with
    its weak sister («كان هو والأول سواء», «فقريب من الذي قبله») the sister's أصل is
    given first."""
    root = entry["roots"][0] if entry.get("roots") else None
    g = core_meaning(entry["text"], root=root)
    if g:
        g = re.sub(r"^[وف](?=إذا همز|أما المهموز|أما الذي)", "", g)
        # «أصول أربعة. فالأول القصد، وكل قصد حج» → the count, then the four of them
        base = re.split(r"[.،:]\s*(?:ف|و)?(?:الأصل |الكلمة )?(?:الأول|الأولى)(?![%s])" % AR, g)[0].strip(" .،:")
        more = enumeration(entry["text"], base) if base else None
        if more and len(base) + len(more) < 300:
            g = "%s: %s" % (base, more)
    if g and re.search(r"أحدهما|إحداهما", g) and not re.search(r"الآخر|الأخرى|الثاني|الثانية", g):
        # «أحدهما الخلق، يقال برأ الله الخلق … والأصل الآخر: التباعد من الشيء»
        at = entry["text"].find(g[-12:])
        m = re.search(r"[\n.؛;،:]\s*(و(?:الأصل |الكلمة |المعنى |الوجه )?(?:الآخر|الأخرى|الثاني|الثانية)(?![%s])\s*[:،]?\s*"
                      r"[^\n.؛;،:]{3,90})" % AR, entry["text"][at:at + 4000]) if at >= 0 else None
        if m and len(g) + len(m.group(1)) < 300:
            g = "%s … %s" % (g, m.group(1).strip())
    if entry.get("kind") == "mahmuz" and g:
        if entry.get("of") and re.search(r"سواء|قريب من الذي قبله|قريب من الباب", g):
            g = "%s — %s" % (entry["of"], g)
    return re.sub(r"\s+و?(?:قال|قالوا)$", "", g) if g else g


def place_entries(entries: list[dict], quranic: set[str], verb_roots: set[str]) -> dict[str, dict]:
    """{root: entry} — every root of three letters the book gives an أصل to.

    `quranic` and `verb_roots` are sets of normalised roots (hamza as أ).  A
    heading-spelled root keeps its entry; a Quranic root the book does not head
    takes the entry of its weak sister (دنو ← «(دنى) الدال والنون والحرف المعتل»)
    or the hamza paragraph of the weak entry (ملأ ← «(ملي) … وإذا همز دل على
    المساواة والكمال»).  A weak spelling that exists nowhere else gives way to
    its sister when that one is a known root."""
    several: dict[str, list[dict]] = {}
    for e in entries:
        if e["kind"] != "mahmuz":
            for r in e["roots"]:
                several.setdefault(r, []).append(e)
    direct: dict[str, dict] = {}
    for r, es in several.items():
        if len(es) > 1:
            # the same root headed twice (حتو، كتو), or once among the doubled roots and
            # once among the triliterals (أيّ and أيي): the entry that states an أصل leads
            es = sorted(es, key=lambda e: (not _LEAD.match(e["text"]), e["kind"] == "mudaaf"))
            texts = list(dict.fromkeys(e["text"] for e in es))
            direct[r] = dict(es[0], text="\n".join(texts))
        else:
            direct[r] = es[0]
    hamza: dict[str, dict] = {}
    for e in entries:
        if e["kind"] == "mahmuz" and e["roots"][0] not in direct:
            hamza.setdefault(e["roots"][0], e)

    def sister(r: str) -> str | None:
        return r[:2] + ("ي" if r[2] == "و" else "و") if r[2] in "وي" else None

    placed: dict[str, dict] = dict(direct)
    placed.update(hamza)
    lent: set[str] = set()          # weak spellings whose entry was given to a known sister
    for q in sorted(quranic):
        if len(q) != 3 or q in placed:
            continue
        s = sister(q)
        if s and s in direct:
            placed[q] = direct[s]
            lent.add(s)
        elif q[2] == "أ":
            for w in "وي":
                e = direct.get(q[:2] + w)
                if e and covers_hamza(e):
                    placed[q] = e
                    if hn(e["head"])[-1] in "اأ":
                        lent.add(q[:2] + w)       # «(قثا) القاف والثاء والألف الممدودة» is قثأ itself
                    break
        elif s and q[:2] + "أ" in direct and "المعتل" in direct[q[:2] + "أ"]["text"][:90]:
            placed[q] = direct[q[:2] + "أ"]          # «(كلأ) الكاف واللام والحرف المعتل أو الهمزة»
        elif q in _FILED_UNDER and _FILED_UNDER[q] in direct:
            placed[q] = direct[_FILED_UNDER[q]]
    # outside the Quran: one point per weak pair unless both spellings are real roots
    for r in sorted(direct):
        if r in quranic or r[2] not in "وي" or r in verb_roots:
            continue
        s = sister(r)
        if r in lent:
            del placed[r]                      # دني is only the heading of دنو
        elif s in verb_roots and s not in placed:
            placed[s] = placed.pop(r)          # the verb is recorded under the other weak letter
    return placed
