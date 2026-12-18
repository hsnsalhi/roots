"""What Ibn Faris's أصول are made of.

Ibn Faris never gives a meaning to a single letter.  What his book does give is
an أصل for every root («يدل على صرم وإبانة شيء من شيء»), stated with a small
vocabulary of general notions — القطع، الجمع، الشدة، الستر، الصوت …  This module
reads those statements and counts, for every letter in each of the three places
of the root, which notions come back more often than in the book as a whole.
The result is an induction from his text (استقراء), not a quotation of him, and
it is reported with its numbers: how many roots, out of how many, against how
many expected if the letter made no difference.

A notion is identified by its root, found with the book itself as the lexicon:
a word is filed under the root in whose entry Ibn Faris uses it most («القطع»,
«يقطع», «انقطاع» under قطع).
"""
from __future__ import annotations

import json
import math
import os
import re
from collections import Counter, defaultdict

AR = "ء-ي"
_AFFIX = set("سألتمونيهاةىءأإآؤئ")
_WEAK = set("ويأ")
_WEAK_FORMS = set("اويىأؤئءآإ")
_PROCLITIC = re.compile(r"^(?:[وف])?(?:[بلك])?ال(?=[%s]{2})|^لل(?=[%s]{2})" % (AR, AR))

# words that organise the statement rather than say what the root means
_STOP_WORDS = set("""
من في على إلى عن أن إن ما لا هو هي هذا هذه ذلك تلك التي الذي كل بعض غير ثم أو إذا قد بين فيه فيها منه منها له لها
عليه عليها به بها إليه كان يكون تكون ليس ليست إلا أي كما مثل نحو حتى عند ذو ذات مع لم لن هما هم وما لما إنما بل
أصل أصلان أصول أصيل أصلين أصلا صحيح صحيحان صحيحة صحاح واحد واحدة كلمة كلمتان كلمات كلمتين كلم يدل تدل دل يدلان
شيء الشيء أشياء شيئا باب الباب قياس القياس ينقاس تنقاس منقاس مطرد مطردة فروع يتفرع تتفرع فرع ترجع يرجع جنس ضرب نوع
معروف معروفة ذكر ذكره ذكرنا ذكروا يقال قولهم يقولون قالوا قال يحمل حمل محمول يشتق مشتق اشتق أحدهما إحداهما الآخر
الأخرى الأول الأولى الثاني الثانية الثالث الثالثة الرابع الخامس السادس ثلاثة أربعة ثلاث خمسة خمس ستة متباينة متباينان
متباينتان متباعدان متباعدتان متقاربان متقاربة متقاربتان مختلفان يشبه بعضها بعضا بعضه معنى معنيان معان وجه أوجه جدا
فليس عندي صحت صح مضى قبله قريب بعيد خلاف ضد نقيض أشبه أشبهه أشبهها يقارب قارب كلها كله جميع سائر أكثر لكن لكنها
ابن دريد الخليل بكر أبو زعم وقد وهو وهي فهو فهي وليس وإنما ولا وذلك يكون ويكون اسم مصدر فعل لغة لغات أيضا فقط
يسيرة يسير قليل كثير كثيرة عنه عنها فيهما منهما لهما بينهما حسب نفسه نفسها ذاته عليهما يتقاربان متقايسة
يستعار تشبيها تشبيه يشبه شبه حملا يقاس مقيس مهموز المهموز همز معتل يجمع جمعه ويجمع والجمع واحدها الواحدة
آخر أخرى أول أولى ثان ثاني ثانية ثالث ثالثة رابع رابعة خامس سادس خليل أما وأما فأما عرب عندنا عندي حرف هاء عله أمر
قبل بعد قوم رجل رجال إنسان ناس امرأة مرأة أحد إحدى أحدها كذا كذلك هاهنا هنا فيقال يقول تقول نقول قلنا ذكرناه
أهل اللغة لغة أصحاب صاحب بكسر بفتح بضم مكسور مفتوح مضموم مقصور ممدود مشدد مخفف نون ألف واو ياء باء تاء
ثاء جيم حاء خاء دال ذال راء زاء زاي سين شين صاد ضاد طاء ظاء غين فاء قاف كاف لام ميم همزة ويقال لأنه فلان مكان موضع
حال حالة فأما بأصل بشيء لشيء كالشيء مما فيما كأنه لأنها وهذا وهما منهم عليهم إليهم أنهم لهم فهذا ذاك هاتان
سمي يسمى تسمى سميت وسمي مضاعف بعدهما بعدها بعده معظم مبدلة مبدل تعالى أحسب أحسبه مثله مثلها أكثره يقاربه قاربه
يقاربها أدنى بأدنى دخيل طريفة طرائف مطردان مطردا يطرد اطراد أنا عدها زعموا قيل وقيل يقرب ويقرب قياسا تقاس قيس
أنهما إنهم ولم اختلاف خالف معول معولا متباينتا تتباين متباينات تتقارب كانت غيرهما غيرهم غيره غيرها قلت قالت قيلت
أمرين عنده عندها كأنها كأن كونه أحسبها أحسبهما نحوه نحوها بعضهم بعضهما حيث مسائل معناها معناه جهته جهتها وكل وفي
دون قبلها يمكن جعل جعله جعلت مقلوب مقلوبة إبدال بدل مطابقة مطابق إطباق يفعل فعلا موضوع يوضع وضعا تأويلها
أصله فأصله وأصله أصلها علينا ينبغي اعلم نظيرها نظيره نظير فارسي فارسية معرب صفات صفة يتقارب متقاربين متقاربتا
تتقاربان متقارب يسمون يسمونه زيد أبي حكاها حكى يحكى حكوه يحكون حكوا حكيت حكي حكاه حكايات لفظ ألفاظ لفظا جميعا
جميعه جميعها علي سواء سوى يقل يقع
""".split())
# roots whose words organise the statement: never counted as notions
_STOP_ROOTS = set("أصل صحح وحد كلم دلل شيأ بوب قيس فرع رجع جنس نوع عرف قول شبه وجه خلف ضدد نقض ذكر حمل شقق عني همز أسم"
                  " أخر أول خلل أمم ولي عرب عدد ربع ثلث ثني حرف هيي عله أنس نوس مرأ درد لغو صحب بدل طبق".split())
_NEGATORS = {"خلاف", "ضد", "نقيض", "عدم", "ترك", "خلافه", "ضده"}


def strip_proclitic(w: str) -> str:
    return _PROCLITIC.sub("", w)


def _written(word: str, root: str) -> int:
    """How many radicals of `root` are written out in `word` if it can be one of
    its derivatives, else 0.  Every sound radical must be there in order, a weak
    one may be written with any weak letter or dropped, the second of two like
    radicals may be merged, and whatever else the word has must be a letter of
    increase (سألتمونيها, or the ط / د that the ت of افتعل turns into: اضطراب، ازدحام)."""
    rad = list(root)
    n, m = len(word), len(rad)
    # dp over (i letters used, j radicals placed) → number of radicals written out
    best = {(0, 0): 0}
    for i in range(n + 1):
        for j in range(m + 1):
            if (i, j) not in best:
                continue
            cur = best[(i, j)]
            if j < m:
                r = rad[j]
                if r in _WEAK or (j == 2 and rad[1] == rad[2]):          # may be dropped / merged
                    if best.get((i, j + 1), -1) < cur:
                        best[(i, j + 1)] = cur
                if i < n:
                    c = word[i]
                    if c == r or (r in _WEAK and c in _WEAK_FORMS):
                        if best.get((i + 1, j + 1), -1) < cur + 1:
                            best[(i + 1, j + 1)] = cur + 1
            if i < n and (word[i] in _AFFIX or (i and word[i] == "ط" and word[i - 1] in "صضطظ")
                          or (i and word[i] == "د" and word[i - 1] in "زدذ")):
                if best.get((i + 1, j), -1) < cur:
                    best[(i + 1, j)] = cur
    k = best.get((n, m), -1)
    return k if k >= 2 else 0


class WordRoots:
    """Files a word under a root, with the book itself as the lexicon: first the
    root in whose entry Ibn Faris uses the word most (as written, then without
    «ال» and its proclitics), else the only root of the book it can be derived
    from with all three radicals written."""

    def __init__(self, texts: dict[str, str], fixed: dict[str, str] | None = None):
        self.fixed = fixed or {}
        full: dict[str, Counter] = defaultdict(Counter)      # all three radicals written: قطع، انقطاع
        part: dict[str, Counter] = defaultdict(Counter)      # a weak or doubled radical not written: شدة، قوة
        for root, text in texts.items():
            seen: Counter = Counter()
            for w in re.findall(r"[%s]+" % AR, text):
                seen[w] += 1
                bare = strip_proclitic(w)
                if bare != w:
                    seen[bare] += 1
            for w, k in seen.items():
                if 3 <= len(w) <= 10:
                    n = _written(w, root)
                    if n == 3:
                        full[w][root] += k
                    elif n == 2:
                        part[w][root] += k
        self.known: dict[str, str] = {}
        for w in set(full) | set(part):
            if w in full:
                self.known[w] = full[w].most_common(1)[0][0]
            else:
                root, k = part[w].most_common(1)[0]
                if k >= 2:
                    self.known[w] = root
        self.roots = [(r, {c for c in r if c not in _WEAK}) for r in texts]
        self._guess: dict[str, str | None] = {}

    def guess(self, w: str) -> str | None:
        if w not in self._guess:
            letters = set(w)
            cands = [r for r, strong in self.roots if strong <= letters and _written(w, r) == 3]
            if len(cands) > 1:                   # «اجتماع»: جمع rather than جوع
                sound = [r for r in cands if not set(r) & _WEAK]
                if len(sound) == 1:
                    cands = sound
            self._guess[w] = cands[0] if len(cands) == 1 else None
        return self._guess[w]

    def root_of(self, raw: str) -> tuple[str, str] | None:
        """(root, the word without its proclitics) or None."""
        bare = strip_proclitic(raw)
        inner = re.sub(r"^[وف](?=[%s]{3})" % AR, "", bare)
        deep = re.sub(r"^[وف]?[بل](?=[%s]{3})" % AR, "", bare)
        # without the article first («الماء» is ماء, not a word of لوي), then as
        # written («التصاق», whose ال is not the article), then without و / ف / ب / ل
        forms = [bare, raw, inner, deep]
        if re.match(r"^[وف]?لل", raw):           # «للون»: the article's ل is merged with the word's
            forms.insert(1, "ل" + bare)
        forms = list(dict.fromkeys(forms))
        if any(f in _STOP_WORDS for f in forms):
            return None
        for f in forms:
            if f in self.fixed:
                return self.fixed[f], f
        for f in forms:
            if f in self.known:
                return self.known[f], (bare if f == raw else f)
        for f in forms:
            if len(f) >= 4:
                r = self.guess(f)
                if r:
                    return r, f
        return None


def gist_notions(gist: str, words: WordRoots, own: str) -> list[tuple[str, str]]:
    """[(notion root, the word as Ibn Faris wrote it)] for one أصل statement.
    The root's own words and what follows «خلاف», «ضد», «نقيض» are left out."""
    out: list[tuple[str, str]] = []
    seen: set[str] = set()
    prev = ""
    negated = False
    for raw in re.findall(r"[%s]+" % AR, gist):
        # «خلاف النسك والصلاح»: what is joined to the negated word is negated too
        negated = prev in _NEGATORS or (negated and raw.startswith("و") and len(raw) > 3)
        prev = strip_proclitic(raw)
        if negated or len(prev) < 3:
            continue
        hit = words.root_of(raw)
        if not hit or hit[0] == own or hit[0] in _STOP_ROOTS or hit[0] in seen:
            continue
        seen.add(hit[0])
        out.append(hit)
    return out


def profiles(notions: dict[str, list[tuple[str, str]]], min_roots: int = 4, top: int = 8) -> dict:
    """For each letter in each place: the notions that come back in the أصول of its
    roots more often than chance, as [notion root, roots that carry it, expected
    number, z score].  `notions` maps every root to its notion list."""
    total = len(notions)
    overall: Counter = Counter()
    for lst in notions.values():
        overall.update(n for n, _ in lst)
    out: dict[str, list] = {}
    for pos in range(3):
        groups: dict[str, list[str]] = defaultdict(list)
        for root in notions:
            groups[root[pos]].append(root)
        for letter, members in groups.items():
            here: dict[str, list[str]] = defaultdict(list)
            for root in members:
                for n, _ in notions[root]:
                    here[n].append(root)
            rows = []
            for n, rs in here.items():
                p = overall[n] / total
                exp = len(members) * p
                z = (len(rs) - exp) / math.sqrt(max(exp * (1 - p), 1e-9))
                if len(rs) >= min_roots and z >= 2.0:
                    rows.append([n, sorted(rs), round(exp, 1), round(z, 1)])
            rows.sort(key=lambda r: (-r[3], -len(r[1])))
            out.setdefault(letter, [None, None, None])[pos] = {"n": len(members), "top": rows[:top]}
    return out


def load_fields(path: str | None = None) -> tuple[list[dict], dict[str, str]]:
    """(fields, word corrections) from scripts/notion_fields.json."""
    path = path or os.path.join(os.path.dirname(os.path.abspath(__file__)), "notion_fields.json")
    raw = json.load(open(path, encoding="utf-8"))
    words = {k: v for k, v in raw["_words"].items() if not k.startswith("_")}
    return raw["fields"], words


def root_fields(notions: dict[str, list[tuple[str, str]]], fields: list[dict]) -> dict[str, list[int]]:
    """{root: indexes of the fields its أصل statement touches}.  A root whose own
    word names a field is of that field (فتح, whose أصل Ibn Faris only states as
    «خلاف الإغلاق»)."""
    where = {r: i for i, f in enumerate(fields) for r in f["r"]}
    out: dict[str, list[int]] = {}
    for root, lst in notions.items():
        hit = {where[n] for n, _ in lst if n in where}
        if root in where:
            hit.add(where[root])
        if hit:
            out[root] = sorted(hit)
    return out


def _tail(total: int, marked: int, drawn: int, k: int) -> float:
    """P(at least k marked among `drawn` taken from `total` of which `marked` are marked)."""
    def lc(a: int, b: int) -> float:
        return math.lgamma(a + 1) - math.lgamma(b + 1) - math.lgamma(a - b + 1)
    den = lc(total, drawn)
    p = 0.0
    for i in range(k, min(marked, drawn) + 1):
        if drawn - i <= total - marked:
            p += math.exp(lc(marked, i) + lc(total - marked, drawn - i) - den)
    return min(p, 1.0)


def field_profiles(rf: dict[str, list[int]], all_roots: list[str], n_fields: int,
                   min_roots: int = 4, fdr: float = 0.05) -> dict[str, list]:
    """{letter: [first, second, third]}, each {"n": roots with the letter there,
    "f": [[field, roots that carry it, expected number, probability], …]} — the
    fields that come back in the أصول of those roots more often than in the book
    as a whole.  A doubled root (قطّ) has no third letter.  The probability is that
    of drawing at least as many by chance (hypergeometric); with 28 letters × 3
    places × the fields there are thousands of comparisons, so only those that
    survive the Benjamini–Hochberg correction at `fdr` are kept."""
    tests = []
    sizes: dict[tuple[str, int], int] = {}
    for pos in range(3):
        pool = [r for r in all_roots if pos < 2 or r[1] != r[2]]
        overall = Counter(f for r in pool for f in rf.get(r, ()))
        groups: dict[str, list[str]] = defaultdict(list)
        for root in pool:
            groups[root[pos]].append(root)
        for letter, members in groups.items():
            sizes[(letter, pos)] = len(members)
            here = Counter(f for r in members for f in rf.get(r, ()))
            for f in range(n_fields):
                exp = len(members) * overall[f] / len(pool)
                p = _tail(len(pool), overall[f], len(members), here[f]) if here[f] else 1.0
                tests.append((p, letter, pos, f, here[f], exp))
    tests.sort(key=lambda t: t[0])
    cut = 0.0
    for i, t in enumerate(tests, 1):
        if t[0] <= fdr * i / len(tests):
            cut = t[0]
    out: dict[str, list] = {}
    for (letter, pos), n in sizes.items():
        out.setdefault(letter, [None, None, None])[pos] = {"n": n, "f": []}
    for p, letter, pos, f, k, exp in tests:
        if p <= cut and k >= min_roots and k > exp:
            out[letter][pos]["f"].append([f, k, round(exp, 1), float("%.1e" % p)])
    return out


def pair_profiles(rf: dict[str, list[int]], all_roots: list[str], n_fields: int,
                  min_roots: int = 3, fdr: float = 0.05) -> list[dict[str, list]]:
    """The same question for two letters at once.  out[free] maps the two letters
    kept (the place `free` is the one left open; free = 2 is the biliteral root,
    Ibn Faris's «باب القاف والطاء وما يثلثهما») to [[field, roots that carry it,
    expected number, probability], …]."""
    tests = []
    groups_n = 0
    for free in range(3):
        a, b = [i for i in range(3) if i != free]
        pool = [r for r in all_roots if free == 2 or r[1] != r[2]]
        overall = Counter(f for r in pool for f in rf.get(r, ()))
        groups: dict[str, list[str]] = defaultdict(list)
        for root in pool:
            groups[root[a] + root[b]].append(root)
        for key, members in groups.items():
            if len(members) < min_roots:
                continue
            groups_n += 1
            here = Counter(f for r in members for f in rf.get(r, ()))
            for f, k in here.items():
                if k >= min_roots:
                    exp = len(members) * overall[f] / len(pool)
                    tests.append((_tail(len(pool), overall[f], len(members), k), free, key, f, k, exp))
    tests.sort(key=lambda t: t[0])
    total = groups_n * n_fields
    cut = 0.0
    for i, t in enumerate(tests, 1):
        if t[0] <= fdr * i / total:
            cut = t[0]
    out: list[dict[str, list]] = [{}, {}, {}]
    for p, free, key, f, k, exp in tests:
        if p <= cut and k > exp:
            out[free].setdefault(key, []).append([f, k, round(exp, 1), float("%.1e" % p)])
    return out


def field_words(notions: dict[str, list[tuple[str, str]]], fields: list[dict], top: int = 8) -> list[list]:
    """For each field, the words Ibn Faris states it with and in how many أصول:
    [["قطع", 58], ["كسر", 22], …]."""
    where = {r: i for i, f in enumerate(fields) for r in f["r"]}
    count: list[Counter] = [Counter() for _ in fields]
    for lst in notions.values():
        for n, w in lst:
            if n in where:
                count[where[n]][w] += 1
    out = []
    for c in count:
        for w in [w for w in c if w[0] in "وف" and w[1:] in c]:      # «وسرعة» with «سرعة»
            c[w[1:]] += c.pop(w)
        out.append([[w, k] for w, k in c.most_common(top)])
    return out
