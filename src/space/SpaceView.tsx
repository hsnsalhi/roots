import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { loadMaqayisEntry, loadRoot, loadSpace } from '../data';
import { ALPHABET, LETTER_NAMES, arNum, biliteralOf, plural, spaced, verbFormOf } from '../roots';
import { hrefSpace, hrefTree, navigate, type Route } from '../router';
import { useSettings } from '../settings';
import DictEntry from '../tree/DictEntry';
import type { IndexFile } from '../types';
import { AXIS_AS, AXIS_NAMES, lettersIn, phonetics } from './letters';
import { NO_SEL, buildModel, byWeight, isDoubled, rootsOf, tally, type FieldStat, type Sel, type SpaceFile, type SpaceModel, type SpaceRoot } from './model';
import { SpaceScene } from './scene';

interface Props {
  index: IndexFile;
  route: Extract<Route, { view: 'space' }>;
}

const KIND_LABEL = ['جذر له فعل في القرآن', 'جذر في القرآن بلا فعل', 'جذر عند ابن فارس، لم يرد في القرآن'];
const LETTER_SOURCES: Record<string, string> = { alayli: 'عبد الله العلايلي', shidyaq: 'أحمد فارس الشدياق' };
const IBN_FARIS = 'ابن فارس، ت 1004 م (395 هـ)';
const AXIS_ADV = ['أولًا', 'ثانيًا', 'ثالثًا'] as const;

const valid = (l?: string) => (l && ALPHABET.includes(l) ? l : undefined);

/** A choice of letters written as a coordinate triple: (ق، ط، ·) */
function triple(sel: Sel): string {
  return '(' + sel.map((l) => l ?? '·').join('، ') + ')';
}

function hrefSel(sel: Sel, field?: string): string {
  return hrefSpace(sel[0], sel[1], sel[2], field);
}

/** A number with at most one decimal, in Western digits */
function num1(n: number): string {
  return arNum(Math.round(n * 10) / 10);
}

export default function SpaceView({ index, route }: Props) {
  const { settings, update } = useSettings();
  const [space, setSpace] = useState<SpaceFile | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [hover, setHover] = useState<{ root: SpaceRoot; x: number; y: number } | null>(null);
  const [spin, setSpin] = useState(false);
  const stageRef = useRef<HTMLDivElement>(null);
  const overlayRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<SpaceScene | null>(null);

  useEffect(() => {
    loadSpace().then(setSpace).catch((e: unknown) => setError(e instanceof Error ? e.message : String(e)));
  }, []);

  const model = useMemo(() => (space ? buildModel(index, space) : null), [index, space]);
  const letters = useMemo(() => lettersIn(settings.spaceOrder), [settings.spaceOrder]);
  const sx = valid(route.x);
  const sy = valid(route.y);
  const sz = valid(route.z);
  const sel = useMemo<Sel>(() => [sx, sy, sz], [sx, sy, sz]);
  const selRef = useRef(sel);
  selRef.current = sel;
  // the field of meaning that is lit up: not on a single point, which has its own card
  const fieldIdx = model && route.f && !(sx && sy && sz) ? model.fieldByKey.get(route.f) : undefined;
  const fieldKey = fieldIdx !== undefined ? route.f : undefined;
  const fieldRef = useRef(fieldKey);
  fieldRef.current = fieldKey;

  useEffect(() => {
    const el = stageRef.current;
    const overlay = overlayRef.current;
    if (!el || !overlay) return;
    let scene: SpaceScene;
    try {
      scene = new SpaceScene(el, overlay, {
        onHover: (root, screen) => setHover(root && screen ? { root, x: screen.x, y: screen.y } : null),
        onPickRoot: (root) => navigate(hrefSpace(root.l[0], root.l[1], root.l[2])),
        onPickLetter: (axis, letter) => {
          const next: Sel = [...selRef.current];
          next[axis] = next[axis] === letter ? undefined : letter;
          navigate(hrefSel(next, next.every((l) => l !== undefined) ? undefined : fieldRef.current));
        },
      });
    } catch (e) {
      setFailed(e instanceof Error ? e.message : String(e));
      return;
    }
    sceneRef.current = scene;
    (window as unknown as { __space?: SpaceScene }).__space = scene;
    const ro = new ResizeObserver(() => scene.resize());
    ro.observe(el);
    return () => {
      ro.disconnect();
      scene.dispose();
      sceneRef.current = null;
    };
  }, []);

  // the points, on axes in the chosen order
  useEffect(() => {
    const scene = sceneRef.current;
    if (!scene || !model) return;
    scene.setData(model.roots, letters, settings.spaceExtra);
    scene.resetView();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [model, letters]);

  useEffect(() => {
    sceneRef.current?.setShowExtra(settings.spaceExtra);
  }, [settings.spaceExtra]);

  useEffect(() => {
    sceneRef.current?.setSelection(sel);
    setHover(null);
  }, [sel]);

  useEffect(() => {
    if (!model) return;
    const keys = fieldIdx === undefined ? null : new Set(model.roots.filter((r) => r.f.includes(fieldIdx)).map((r) => r.k));
    sceneRef.current?.setMark(keys);
  }, [model, fieldIdx]);

  useEffect(() => {
    sceneRef.current?.setAutoRotate(spin);
  }, [spin]);

  const dark = settings.theme === 'dark' || (settings.theme === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches);
  useEffect(() => {
    // the theme attribute is written by the settings provider after this effect: read the colours on the next frame
    const id = requestAnimationFrame(() => sceneRef.current?.setTheme());
    return () => cancelAnimationFrame(id);
  }, [dark]);

  const go = (next: Sel) => navigate(hrefSel(next, next.every((l) => l !== undefined) ? undefined : fieldKey));
  const selKey = sel[0] && sel[1] && sel[2] ? sel[0] + sel[1] + sel[2] : '';
  const shown = model ? model.roots.filter((r) => settings.spaceExtra || r.kind !== 2).length : 0;

  return (
    <div className="treeview spaceview">
      <div style={{ position: 'relative', minHeight: 0, overflow: 'hidden' }}>
        <div ref={stageRef} className="stage3d space" aria-label="فضاء الحروف: معلم ثلاثي الأبعاد للجذور" />
        <div ref={overlayRef} className="sp-overlay" aria-hidden="true" />
        {error && <div className="error">تعذّر تحميل بيانات الفضاء: {error}</div>}
        {failed && <div className="error">تعذّر تشغيل العرض ثلاثي الأبعاد (WebGL): {failed}</div>}
        {!model && !error && !failed && <div className="loading"><div><div className="spinner" />يُرسم الفضاء…</div></div>}
        {hover && hover.root.l !== selKey && (
          <div className="tip sp-tip" style={{ left: hover.x, top: hover.y }}>
            <div className="bi">{hover.root.verb ?? spaced(hover.root.l)}</div>
            <div className="roots">{triple([hover.root.l[0], hover.root.l[1], hover.root.l[2]])}</div>
            {hover.root.gist && <div className="stats gist">{hover.root.gist}</div>}
            <div className="stats">
              {hover.root.kind === 2 ? 'من جذور «المقاييس»، لم يرد في القرآن' : `${plural(hover.root.occ, 'موضع واحد', 'موضعان', 'مواضع', 'موضعًا')} في القرآن`}
            </div>
          </div>
        )}
        {model && <CoordBar sel={sel} letters={letters} model={model} withExtra={settings.spaceExtra} onChange={go} />}
        <div className="hud top-start sp-home">
          <a className="chip btn" href="#/" style={{ textDecoration: 'none' }}>
            <span aria-hidden="true">→</span> الغابة
          </a>
        </div>
        <div className="hud bottom-end zoombtns">
          <button className="iconbtn" aria-label="اقتراب" onClick={() => sceneRef.current?.zoomBy(1.5)}>＋</button>
          <button className="iconbtn" aria-label="ابتعاد" onClick={() => sceneRef.current?.zoomBy(1 / 1.5)}>－</button>
          <button className="iconbtn" aria-label="إعادة ضبط المنظر" title="إعادة ضبط المنظر" onClick={() => sceneRef.current?.resetView()}>⤢</button>
          <button className="iconbtn" aria-label="دوران تلقائي" title="دوران تلقائي" aria-pressed={spin} onClick={() => setSpin((s) => !s)}>⟳</button>
        </div>
        <div className="sp-tools">
          <span className="chip sp-legend">
            <i className="dot k0" aria-hidden="true" /> فعل في القرآن
            <i className="dot k1" aria-hidden="true" /> اسم فقط
            {settings.spaceExtra && (
              <>
                <i className="dot k2" aria-hidden="true" /> خارج القرآن
              </>
            )}
            {fieldIdx !== undefined && (
              <>
                <i className="dot mk" aria-hidden="true" /> {model!.fields[fieldIdx].l}
              </>
            )}
            <b>{arNum(shown)}</b> نقطة
          </span>
          <span className="chip seg" role="group" aria-label="ترتيب الحروف على المحاور">
            <button aria-pressed={settings.spaceOrder === 'alpha'} onClick={() => update({ spaceOrder: 'alpha' })}>ألفبائي</button>
            <button aria-pressed={settings.spaceOrder === 'makhraj'} title="ترتيب الخليل في العين: من الحلق إلى الشفتين" onClick={() => update({ spaceOrder: 'makhraj' })}>المخارج</button>
          </span>
          <label className="chip check">
            <input type="checkbox" checked={settings.spaceExtra} onChange={(e) => update({ spaceExtra: e.target.checked })} />
            جذور «المقاييس» خارج القرآن
          </label>
        </div>
      </div>
      <aside className="panel" aria-live="polite">
        {model && space ? (
          <SpacePanel index={index} space={space} model={model} sel={sel} field={fieldIdx} letters={letters} withExtra={settings.spaceExtra} rule={settings.rule} onSel={go} />
        ) : (
          <p className="note">جارٍ التحميل…</p>
        )}
      </aside>
    </div>
  );
}

// ---------------------------------------------------------------------------
// the coordinate triple: ( first ، second ، third )
// ---------------------------------------------------------------------------
function CoordBar({ sel, letters, model, withExtra, onChange }: { sel: Sel; letters: string[]; model: SpaceModel; withExtra: boolean; onChange: (s: Sel) => void }) {
  const [open, setOpen] = useState<number | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (open === null) return;
    const onDoc = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(null);
    };
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(null);
    document.addEventListener('mousedown', onDoc);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDoc);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  // how many roots each letter would give on the open axis, the other choices kept
  const counts = useMemo(() => {
    if (open === null) return null;
    const c = new Map<string, number>();
    for (const r of model.roots) {
      if (!withExtra && r.kind === 2) continue;
      let ok = true;
      for (let a = 0; a < 3; a++) if (a !== open && sel[a] !== undefined && r.l[a] !== sel[a]) ok = false;
      if (ok) c.set(r.l[open], (c.get(r.l[open]) ?? 0) + 1);
    }
    return c;
  }, [open, model, sel, withExtra]);

  const set = (axis: number, letter?: string) => {
    const next: Sel = [...sel];
    next[axis] = letter;
    onChange(next);
    setOpen(null);
  };
  const any = sel.some((l) => l !== undefined);

  return (
    <div className="coord" ref={ref} role="group" aria-label="إحداثيات الجذر: الحرف الأول ثم الثاني ثم الثالث">
      <span className="paren" aria-hidden="true">(</span>
      {[0, 1, 2].map((axis) => (
        <span key={axis} className="slotwrap">
          {axis > 0 && <span className="comma" aria-hidden="true">،</span>}
          <button className={`slot ax${axis + 1}` + (sel[axis] ? ' on' : '')} aria-expanded={open === axis} aria-label={`الحرف ${AXIS_NAMES[axis]}: ${sel[axis] ? LETTER_NAMES[sel[axis]!] : 'أيّ حرف'}`} onClick={() => setOpen(open === axis ? null : axis)}>
            <b>{sel[axis] ?? '·'}</b>
            <small>{AXIS_NAMES[axis]}</small>
          </button>
          {open === axis && counts && (
            <div className={`letterpick ax${axis + 1}`} role="listbox" aria-label={`اختيار الحرف ${AXIS_NAMES[axis]}`}>
              {letters.map((l) => {
                const n = counts.get(l) ?? 0;
                return (
                  <button key={l} role="option" aria-selected={sel[axis] === l} className={(sel[axis] === l ? 'on' : '') + (n === 0 ? ' none' : '')} title={`${LETTER_NAMES[l]} · ${arNum(n)} جذر`} onClick={() => set(axis, l)}>
                    {l}
                    <small>{n ? arNum(n) : ''}</small>
                  </button>
                );
              })}
              <button className="any" onClick={() => set(axis, undefined)}>أيّ حرف</button>
            </div>
          )}
        </span>
      ))}
      <span className="paren" aria-hidden="true">)</span>
      {any && (
        <button className="clear" title="مسح الاختيار" aria-label="مسح الاختيار" onClick={() => onChange(NO_SEL)}>
          ×
        </button>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// the panel: letter → biliteral root (Ibn Faris's chapter) → triliteral root and its verb
// ---------------------------------------------------------------------------
interface PanelProps {
  index: IndexFile;
  space: SpaceFile;
  model: SpaceModel;
  sel: Sel;
  /** the field of meaning that is lit up */
  field?: number;
  letters: string[];
  withExtra: boolean;
  rule: 'first-two' | 'strong';
  onSel: (s: Sel) => void;
}

function SpacePanel(props: PanelProps) {
  const { sel, field, model } = props;
  const set = sel.filter((l) => l !== undefined).length;
  return (
    <div className="sp-panel">
      <nav className="crumbs" aria-label="مسار التصفح">
        <a href="#/">الغابة</a>
        <span className="sep">›</span>
        {set === 0 && field === undefined ? <span>فضاء الحروف</span> : <a href="#/space">فضاء الحروف</a>}
        {set > 0 && (
          <>
            <span className="sep">›</span>
            <span>{triple(sel)}</span>
          </>
        )}
        {set === 0 && field !== undefined && (
          <>
            <span className="sep">›</span>
            <span>{model.fields[field].l}</span>
          </>
        )}
      </nav>
      {set === 0 && (field === undefined ? <Intro {...props} /> : <FieldCard {...props} />)}
      {set === 1 && <LetterCard {...props} />}
      {set === 2 && <PairCard {...props} />}
      {set === 3 && <PointCard {...props} />}
    </div>
  );
}

function AxisKey() {
  return (
    <ul className="sp-key">
      <li><i className="sw ax1" aria-hidden="true" /> <b>المحور الأول</b> (أفقي، من اليمين إلى اليسار): الحرف الأول من الجذر، فاء الفعل</li>
      <li><i className="sw ax2" aria-hidden="true" /> <b>المحور الثاني</b> (العمق): الحرف الثاني، عين الفعل</li>
      <li><i className="sw ax3" aria-hidden="true" /> <b>المحور الثالث</b> (الارتفاع): الحرف الثالث، لام الفعل</li>
    </ul>
  );
}

/** The three letters of a root, the one on the free axis in its colour */
function Letters({ l, free }: { l: string; free?: number }) {
  return (
    <>
      {[0, 1, 2].map((a) => (
        <span key={a} className={a === free ? `sp-free ax${a + 1}` : undefined}>{l[a]}{a < 2 ? ' ' : ''}</span>
      ))}
    </>
  );
}

function RootRow({ root, free, onClick }: { root: SpaceRoot; free?: number; onClick: () => void }) {
  return (
    <li>
      <button onClick={onClick}>
        <div style={{ minWidth: 0, flex: 1 }}>
          <div style={{ display: 'flex', gap: 10, alignItems: 'baseline', flexWrap: 'wrap' }}>
            <span className={'lem' + (root.kind === 2 ? ' lex' : '')}>
              <Letters l={root.l} free={free} />
            </span>
            {root.verb && <span className="sp-verb">{root.verb}</span>}
            {root.kind === 2 && <span className="form">خارج القرآن</span>}
            {root.kind === 1 && <span className="form">في القرآن بلا فعل</span>}
          </div>
          {root.gist && <div className="note" style={{ whiteSpace: 'normal', lineHeight: 1.6 }}>{root.gist}</div>}
        </div>
        {root.kind !== 2 && <span className="cnt">{arNum(root.occ)}</span>}
      </button>
    </li>
  );
}

/**
 * One field of meaning among a set of roots: in how many of their أصول it comes
 * back, against how many were expected.  It is a link that lights the field up
 * in the space (or puts it out when it is lit).
 */
function FieldRow({ model, f, k, n, exp, sure, two, active, href, children }: { model: SpaceModel; f: number; k: number; n: number; exp?: number; sure?: boolean; two?: boolean; active: boolean; href: string; children?: ReactNode }) {
  const field = model.fields[f];
  return (
    <div className={'sp-fieldrow' + (active ? ' on' : '')}>
      <a href={href} aria-current={active ? 'true' : undefined} title={active ? 'إطفاء الحقل' : 'أضئ جذور هذا الحقل في الفضاء'}>
        <span className="nm">
          {field.l}
          {sure && <i className="badge k" title="غلبة تثبت بعد تصحيح المقارنات المتعددة">غالب</i>}
        </span>
        <span className="num">
          <b>{arNum(k)}</b> من {arNum(n)}
        </span>
        {exp !== undefined && (
          <span className="exp">
            المتوقَّع لو لم يكن {two ? 'للحرفين' : 'للحرف'} أثر: {num1(exp)} · أي {num1(k / Math.max(exp, 0.05))} ضعفًا
          </span>
        )}
        {exp !== undefined && (
          <span className="bar" aria-hidden="true">
            <i style={{ width: `${Math.min(100, (exp / k) * 100)}%` }} />
          </span>
        )}
      </a>
      {active && children}
    </div>
  );
}

/** A field as a small tag; `on` when the root in view carries it */
function FieldTag({ model, f, on, href, extra, title }: { model: SpaceModel; f: number; on?: boolean; href: string; extra?: string; title?: string }) {
  return (
    <a className={'sp-ftag' + (on ? ' on' : '')} href={href} title={title}>
      {model.fields[f].l}
      {extra && <small>{extra}</small>}
    </a>
  );
}

function Intro({ model, space, withExtra }: PanelProps) {
  const c = space.meta.counts;
  const top = useMemo(() => model.roots.filter((r) => r.kind === 0).sort(byWeight).slice(0, 14), [model]);
  const fields = useMemo(() => model.fields.map((f, i) => ({ f, i })).sort((a, b) => b.f.n - a.f.n), [model]);
  const used = c.quranic + (withExtra ? c.other : 0);
  return (
    <>
      <h2>
        فضاء الحروف <span className="sub">معلم ثلاثي الأبعاد للجذور، على «مقاييس اللغة» لابن فارس</span>
      </h2>
      <p>
        كلّ جذر ثلاثي نقطة في هذا الفضاء، إحداثياتها حروفه الثلاثة، كما تُعيَّن النقطة في الرياضيات بثلاثة أعداد.
        ونقطة التقاء الحروف الثلاثة هي الجذر وفعله، ومعها «أصله» كما نصّ عليه {IBN_FARIS}، في «مقاييس اللغة».
      </p>
      <AxisKey />
      <p>
        فالحرف الواحد <b>مستوٍ</b> يجمع كلّ الجذور التي تحمله في موضعه، والحرفان <b>خطّ</b>، والحروف الثلاثة <b>نقطة</b>.
        والحرفان الأول والثاني هما الجذر الثنائي، وهو عند ابن فارس «بابٌ» يجمع ما يثلّثهما (باب القاف والطاء وما يثلثهما) ويفتتحه
        بالمضاعف (قطّ). وأرض الفضاء خريطة هذه الأبواب: كلّ مربّع فيها باب، ينتصب فوقه عمودُ جذوره، والحرف الثالث يحدّد ارتفاع كلّ جذر.
      </p>
      <div className="stat-row">
        <div className="stat"><b>{arNum(c.maqayis)}</b> جذر له أصل عند ابن فارس</div>
        <div className="stat"><b>{arNum(c.quranic)}</b> جذر قرآني ثلاثي</div>
        <div className="stat"><b>{arNum(c.cells)}</b> موضع ممكن (28³)</div>
        <div className="stat"><b>{arNum(Math.round((used / c.cells) * 100))}%</b> منها مستعمل</div>
      </div>

      <h3>من أين يأتي معنى الحرف هنا؟</h3>
      <p>
        ابن فارس لا ينصّ على معنى للحرف المفرد. الذي في معجمه «أصلٌ» لكلّ جذر، يعبّر عنه بألفاظ قليلة تتكرّر: القطع، الجمع،
        الشدّة، الستر، الصوت… فجمعنا ألفاظه هذه في {arNum(c.fields)} حقلًا، ثم أحصينا لكلّ حرف في كلّ موضع من الجذر الحقولَ التي
        تتكرّر في أصول جذوره أكثر ممّا يُتوقَّع لو لم يكن للحرف أثر. فما تقرؤه في بطاقة الحرف <b>استقراء من عبارات ابن فارس نفسها</b>،
        بأعداده، وليس قولًا له. وقد ثبت بعد التصحيح الإحصائي {arNum(c.letterFields)} اقترانًا بين حرف في موضع وحقل، مثل الغين أولًا مع الستر،
        والفاء أولًا مع الفتح، والميم آخرًا مع القطع.
      </p>

      <h3>
        حقول المعاني في أصول ابن فارس <span className="n">انقر حقلًا لتضيء جذوره في الفضاء</span>
      </h3>
      <div className="sp-chips">
        {fields.map(({ f, i }) => (
          <FieldTag key={f.k} model={model} f={i} href={hrefSpace(undefined, undefined, undefined, f.k)} extra={arNum(f.n)} title={`${arNum(f.n)} جذرًا يدخل أصلها في هذا الحقل`} />
        ))}
      </div>

      <h3>كيف تتصفّح؟</h3>
      <ul className="sp-how">
        <li>اختر حرفًا لكلّ محور من الثلاثية <b>( · ، · ، · )</b> أعلى المشهد، أو انقر على حرف من حروف المحاور.</li>
        <li>انقر على نقطة لتقرأ أصل جذرها عند ابن فارس وفعلها، وما يغلب على حروفها، وجيرانها في الفضاء.</li>
        <li>اسحب للدوران، وكبّر بالعجلة أو بإصبعين. ترتيب الحروف على المحاور ألفبائي، أو بحسب مخارجها من الحلق إلى الشفتين (ترتيب الخليل)، فتتجاور الحروف المتقاربة في النطق.</li>
      </ul>
      <h3>
        ابدأ من جذر <span className="n">أكثر أفعال القرآن ورودًا</span>
      </h3>
      <div className="sp-chips">
        {top.map((r) => (
          <a key={r.l} className="sp-chip" href={hrefSpace(r.l[0], r.l[1], r.l[2])} title={r.gist ?? undefined}>
            {r.verb ?? r.l}
          </a>
        ))}
      </div>
      <p className="note">
        النقاط الخضراء جذور ورد منها فعل في القرآن، والبنّية جذور قرآنية لم يرد منها فعل، والرمادية الصغيرة جذور لها أصل في «مقاييس اللغة»
        ولم ترد في القرآن ({arNum(c.other)} جذرًا). حجم النقطة بعدد مواضع الجذر في القرآن.{' '}
        {c.quranic > c.maqayisQuranic && <>ومن الجذور القرآنية {arNum(c.quranic - c.maqayisQuranic)} جذرًا لا مدخل لها في النسخة المتاحة من «المقاييس». </>}
        {model.quad.length > 0 && <>الجذور الرباعية ({arNum(model.quad.length)} جذرًا قرآنيًا، نحو: زلزل) لا موضع لها في فضاء من ثلاثة محاور.</>}
      </p>
    </>
  );
}

/** A field of meaning: Ibn Faris's words for it, the letters it goes with, its roots */
function FieldCard({ model, space, field, withExtra, onSel }: PanelProps) {
  const fi = field!;
  const f = model.fields[fi];
  const roots = useMemo(() => model.roots.filter((r) => (withExtra || r.kind !== 2) && r.f.includes(fi)).sort(byWeight), [model, fi, withExtra]);
  const where = useMemo(() => {
    const out: { letter: string; pos: number; n: number; st: FieldStat }[] = [];
    for (const letter of ALPHABET) {
      (space.prof[letter] ?? []).forEach((p, pos) => {
        const st = p?.f.find((s) => s[0] === fi);
        if (p && st) out.push({ letter, pos, n: p.n, st });
      });
    }
    return out.sort((a, b) => a.st[3] - b.st[3]);
  }, [space, fi]);
  return (
    <>
      <h2>
        {f.l} <span className="sub">حقل من حقول المعاني في أصول ابن فارس</span>
      </h2>
      <div className="stat-row">
        <div className="stat"><b>{arNum(f.n)}</b> جذر يدخل أصله في الحقل</div>
        <div className="stat"><b>{arNum(roots.filter((r) => r.kind !== 2).length)}</b> منها في القرآن</div>
        <div className="stat"><b>{arNum(Math.round((f.n / space.meta.counts.maqayis) * 1000) / 10)}%</b> من جذور «المقاييس»</div>
      </div>
      <p>
        يدخل الجذر في هذا الحقل إذا وردت في عبارة أصله عند ابن فارس إحدى هذه الألفاظ أو ما اشتُقّ من جذرها (والعدد: الأصول التي وردت فيها):
      </p>
      <div className="sp-chips">
        {f.w.map(([w, n]) => (
          <span key={w} className="sp-word">
            {w} <small>{arNum(n)}</small>
          </span>
        ))}
      </div>
      <p className="note">تصنيف الألفاظ في حقول من عمل الموقع، والألفاظ نفسها لابن فارس.</p>

      <h3>
        الحروف التي يغلب في أصول جذورها <span className="n">غلبة تثبت بعد التصحيح الإحصائي</span>
      </h3>
      {where.length === 0 && <p className="note">لا يختصّ هذا الحقل بحرف في موضع بعينه: يتوزّع على الحروف توزّعًا لا يخرج عن المتوقَّع.</p>}
      <ul className="list">
        {where.map(({ letter, pos, n, st }) => (
          <li key={letter + pos}>
            <a className="row" href={hrefSpace(pos === 0 ? letter : undefined, pos === 1 ? letter : undefined, pos === 2 ? letter : undefined, f.k)}>
              <span className={`sp-coordbtn ax${pos + 1}`}>
                {letter} <small>{AXIS_NAMES[pos]}</small>
              </span>
              <span style={{ flex: 1, minWidth: 0 }}>
                {LETTER_NAMES[letter]} {AXIS_ADV[pos]}
                <span className="note" style={{ display: 'block' }}>المتوقَّع {num1(st[2])} · أي {num1(st[1] / Math.max(st[2], 0.05))} ضعفًا</span>
              </span>
              <span className="cnt">
                {arNum(st[1])} من {arNum(n)}
              </span>
            </a>
          </li>
        ))}
      </ul>

      <h3>
        جذوره <span className="n">{arNum(roots.length)}</span>
      </h3>
      <ul className="list">
        {roots.map((r) => (
          <RootRow key={r.l} root={r} onClick={() => onSel([r.l[0], r.l[1], r.l[2]])} />
        ))}
      </ul>
    </>
  );
}

/** What later authors proposed as the meaning of a letter: attributed hypotheses, not Ibn Faris */
function LetterMeanings({ space, letter }: { space: SpaceFile; letter: string }) {
  const m = space.letters[letter] ?? {};
  const keys = Object.keys(m).filter((k) => m[k]);
  if (keys.length === 0) return null;
  return (
    <details className="sp-src sp-others">
      <summary>أقوال أخرى في معنى الحرف (ليست من ابن فارس)</summary>
      {keys.map((k) => (
        <blockquote key={k} className="cite">
          {m[k]}
          <span className="from">{LETTER_SOURCES[k] ?? k}</span>
        </blockquote>
      ))}
      {keys.map((k) => (
        <p key={k}>{space.meta.letterSources[k]}</p>
      ))}
    </details>
  );
}

function Phonetics({ letter }: { letter: string }) {
  const ph = phonetics(letter);
  if (!ph) return null;
  return (
    <dl className="kv">
      <dt>المخرج</dt>
      <dd>{ph.place}</dd>
      <dt>حيّزه عند الخليل</dt>
      <dd>
        {ph.group} <span className="note">— {ph.groupWhere}</span>
      </dd>
      <dt>الصفات</dt>
      <dd className="badges">
        {ph.traits.map((t) => (
          <i key={t} className="badge">{t}</i>
        ))}
      </dd>
    </dl>
  );
}

/** The roots of a selection that carry the lit field, as a list under its row */
function FieldRoots({ roots, f, free, onSel }: { roots: SpaceRoot[]; f: number; free?: number; onSel: (s: Sel) => void }) {
  const mine = roots.filter((r) => r.f.includes(f)).sort(byWeight);
  return (
    <ul className="list sp-in">
      {mine.map((r) => (
        <RootRow key={r.l} root={r} free={free} onClick={() => onSel([r.l[0], r.l[1], r.l[2]])} />
      ))}
    </ul>
  );
}

function LetterCard({ index, space, model, sel, field, withExtra, onSel }: PanelProps) {
  const axis = sel.findIndex((l) => l !== undefined);
  const letter = sel[axis]!;
  const inPlane = useMemo(() => rootsOf(model, sel, withExtra), [model, sel, withExtra]);
  const quranic = inPlane.filter((r) => r.kind !== 2);
  // the roots the count is made on: every root Ibn Faris has, whatever is shown; a doubled root has no third letter
  const counted = useMemo(() => rootsOf(model, sel, true).filter((r) => r.mq && (axis < 2 || !isDoubled(r.l))), [model, sel, axis]);
  const prof = space.prof[letter]?.[axis] ?? null;
  // the lines of the plane: with the first letter fixed they are its biliteral roots
  const other = axis === 0 ? 1 : 0;
  const groups = useMemo(() => {
    const g = new Map<string, SpaceRoot[]>();
    for (const r of inPlane) {
      const key = r.l[other];
      if (!g.has(key)) g.set(key, []);
      g.get(key)!.push(r);
    }
    return ALPHABET.filter((l) => g.has(l)).map((l) => ({ letter: l, roots: g.get(l)!.sort(byWeight) }));
  }, [inPlane, other]);
  const pairSel = (l: string): Sel => {
    const next: Sel = [...sel];
    next[other] = l;
    return next;
  };
  const biOf = (l: string) => (axis === 0 ? letter + l : axis === 1 ? l + letter : null);
  const fieldKey = field !== undefined ? model.fields[field].k : undefined;
  const stats = prof?.f ?? [];
  // the lit field, when it is not one of those that prevail here
  const litElsewhere = field !== undefined && !stats.some((s) => s[0] === field);
  const litCount = field !== undefined ? counted.filter((r) => r.f.includes(field)).length : 0;
  return (
    <>
      <h2>
        <span className={`sp-letter ax${axis + 1}`}>{letter}</span>
        <span className="sub">
          {LETTER_NAMES[letter]} · {AXIS_AS[axis]} · مستوٍ في الفضاء
        </span>
      </h2>
      <div className="stat-row">
        <div className="stat"><b>{arNum(counted.length)}</b> جذر له أصل عند ابن فارس</div>
        <div className="stat"><b>{arNum(quranic.length)}</b> جذر قرآني</div>
        <div className="stat"><b>{arNum(quranic.filter((r) => r.kind === 0).length)}</b> منها له فعل</div>
        <div className="stat"><b>{arNum(groups.length)}</b> {axis === 2 ? 'عمود' : 'باب (جذر ثنائي)'}</div>
      </div>

      <h3>
        ما يغلب على أصول جذوره <span className="n">استقراء من عبارات «الأصل» عند ابن فارس</span>
      </h3>
      {stats.length === 0 && (
        <p className="note">
          لا يغلب على أصول الجذور التي فيها {LETTER_NAMES[letter]} {AXIS_AS[axis]} حقلٌ بعينه غلبةً تثبت إحصائيًا: معانيها موزّعة على الحقول كما تتوزّع في المعجم كلّه.
        </p>
      )}
      <div className="sp-fieldrows">
        {stats.map(([f, k, exp]) => (
          <FieldRow key={f} model={model} f={f} k={k} n={prof!.n} exp={exp} active={field === f} href={hrefSel(sel, field === f ? undefined : model.fields[f].k)}>
            <FieldRoots roots={counted} f={f} onSel={onSel} />
          </FieldRow>
        ))}
        {litElsewhere && (
          <FieldRow model={model} f={field!} k={litCount} n={counted.length} active href={hrefSel(sel)}>
            <FieldRoots roots={counted} f={field!} onSel={onSel} />
          </FieldRow>
        )}
      </div>
      <p className="note">
        ابن فارس لا ينصّ على معنى للحرف المفرد؛ هذا عدُّ ما يتكرّر في أصول الجذور التي تحمل الحرف في هذا الموضع، مقابل ما يُتوقَّع لو لم يكن للحرف أثر.
        ولا يُذكر إلا ما تثبت غلبته بعد تصحيح المقارنات المتعددة. {axis === 2 && 'والمضاعف (مثل قطّ) لا يُعدّ هنا: لا حرف ثالثًا له.'}
      </p>
      <div className="sp-also">
        {[0, 1, 2].filter((a) => a !== axis).map((a) => {
          const p = space.prof[letter]?.[a];
          return (
            <div key={a}>
              <button className={`sp-coordbtn ax${a + 1}`} onClick={() => onSel([a === 0 ? letter : undefined, a === 1 ? letter : undefined, a === 2 ? letter : undefined])}>
                {letter} <small>{AXIS_NAMES[a]}</small>
              </button>
              <span>
                {p && p.f.length > 0 ? (
                  p.f.map(([f, k]) => (
                    <FieldTag key={f} model={model} f={f} href={hrefSpace(a === 0 ? letter : undefined, a === 1 ? letter : undefined, a === 2 ? letter : undefined, model.fields[f].k)} extra={`${arNum(k)} من ${arNum(p.n)}`} />
                  ))
                ) : (
                  <span className="note">{AXIS_ADV[a]}: لا حقل غالبًا</span>
                )}
              </span>
            </div>
          );
        })}
      </div>

      <h3>خصائص الحرف الصوتية</h3>
      <Phonetics letter={letter} />
      <LetterMeanings space={space} letter={letter} />

      <h3>
        {axis === 0 ? `أبواب كتاب ${LETTER_NAMES[letter]} عند ابن فارس` : axis === 1 ? 'الجذور الثنائية في هذا المستوي' : 'الجذور في هذا المستوي'}
        <span className="n">{axis === 0 ? `${letter} ثم حرف ثانٍ وما يثلّثهما` : axis === 1 ? `حرف أول ثم ${letter}` : `بحسب الحرف الأول`}</span>
      </h3>
      <ul className="list">
        {groups.map((g) => {
          const bi = biOf(g.letter);
          const meaning = bi ? index.bi[bi] : undefined;
          const q = g.roots.filter((r) => r.kind !== 2);
          const lit = fieldKey !== undefined ? g.roots.filter((r) => r.f.includes(field!)).length : 0;
          return (
            <li key={g.letter}>
              <button onClick={() => onSel(pairSel(g.letter))}>
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div style={{ display: 'flex', gap: 10, alignItems: 'baseline', flexWrap: 'wrap' }}>
                    <span className="lem">{triple(pairSel(g.letter))}</span>
                    {meaning && <span className="sp-meaning">{meaning}</span>}
                    {lit > 0 && <i className="badge k">{arNum(lit)} من الحقل</i>}
                  </div>
                  <div className="note" style={{ whiteSpace: 'normal', lineHeight: 1.6 }}>
                    {g.roots.slice(0, 9).map((r) => r.l).join(' · ')}
                    {g.roots.length > 9 ? ' …' : ''}
                  </div>
                </div>
                <span className="cnt">
                  {arNum(q.length)}
                  {g.roots.length > q.length ? ` + ${arNum(g.roots.length - q.length)}` : ''}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      {groups.length === 0 && <p className="note">لا جذر يحمل هذا الحرف في هذا الموضع.</p>}
      {axis !== 2 && (
        <p className="note">
          المعنى المذكور بجانب الجذر الثنائي هو «المعنى الجامع» الذي استقرأه الموقع من أصول ابن فارس، حين يوجد. والعدد: الجذور القرآنية، ثم جذور «المقاييس» التي خارج القرآن.
        </p>
      )}
    </>
  );
}

function PairCard({ index, space, model, sel, field, letters, withExtra, rule, onSel }: PanelProps) {
  const free = sel.findIndex((l) => l === undefined);
  const onLine = useMemo(() => {
    const pos = new Map(letters.map((l, i) => [l, i]));
    return rootsOf(model, sel, withExtra).sort((a, b) => (pos.get(a.l[free]) ?? 0) - (pos.get(b.l[free]) ?? 0));
  }, [model, sel, withExtra, letters, free]);
  // the count is made on Ibn Faris's roots, whatever is shown
  const counted = useMemo(() => rootsOf(model, sel, true).filter((r) => r.mq && (free === 2 || !isDoubled(r.l))), [model, sel, free]);
  const quranic = onLine.filter((r) => r.kind !== 2);
  const isBi = free === 2;
  const bi = isBi ? sel[0]! + sel[1]! : null;
  const meaning = bi ? index.bi[bi] : undefined;
  const doubled = isBi ? model.byKey.get(bi! + sel[1]!) : undefined;
  const names = sel.filter((l) => l !== undefined).map((l) => LETTER_NAMES[l!]);
  const kindOfPair = free === 2 ? `باب ${names.join(' و')} وما يثلّثهما` : free === 1 ? `الحرفان الأول والثالث: ${names.join(' و')}` : `الحرفان الثاني والثالث: ${names.join(' و')}`;
  const treeHref = isBi && rule === 'first-two' && quranic.length > 0 ? hrefTree(bi!) : null;
  const pairKey = sel.filter((l) => l !== undefined).join('');
  const sure = new Map((space.pairs?.[free]?.[pairKey] ?? []).map((s) => [s[0], s]));
  const common = useMemo(() => tally(counted).filter(([, k]) => k >= 2), [counted]);
  const litElsewhere = field !== undefined && !common.some(([f]) => f === field);
  return (
    <>
      <h2>
        {triple(sel)}
        <span className="sub">{kindOfPair} · خطّ في الفضاء</span>
      </h2>
      <div className="stat-row">
        <div className="stat"><b>{arNum(counted.length)}</b> جذر له أصل عند ابن فارس</div>
        <div className="stat"><b>{arNum(quranic.length)}</b> جذر قرآني</div>
        <div className="stat"><b>{arNum(quranic.reduce((s, r) => s + r.occ, 0))}</b> موضع في القرآن</div>
      </div>
      {isBi && (
        <div className="meaning-card">
          <div className="lbl">
            المضاعف «{sel[0]}{sel[1]}ّ» عند ابن فارس · مقاييس اللغة
          </div>
          {doubled?.gist ? (
            <div className="txt">
              <button className="plain" onClick={() => onSel([doubled.l[0], doubled.l[1], doubled.l[2]])} title="افتح نقطة المضاعف">
                {doubled.gist}
              </button>
            </div>
          ) : (
            <div className="txt none">لا مضاعف لهذين الحرفين في «المقاييس».</div>
          )}
        </div>
      )}
      {!isBi && (
        <p className="note">
          {free === 1
            ? 'هذا خطّ يثبت فيه الحرفان الأول والثالث ويتغيّر الأوسط؛ ومنه ما يعدّه بعض القائلين بالثنائية نواة الجذر حين يكون أوسطه حرف علّة (قال: ق‑ل).'
            : 'هذا خطّ يثبت فيه الحرفان الثاني والثالث ويتغيّر الأول.'}
        </p>
      )}

      <h3>
        ما يتكرّر في أصول هذا {isBi ? 'الباب' : 'الخطّ'} <span className="n">عدد الجذور التي يدخل أصلها في الحقل</span>
      </h3>
      {common.length === 0 && !litElsewhere && <p className="note">لا يتكرّر حقل واحد في أصلين من أصول هذه الجذور.</p>}
      <div className="sp-fieldrows">
        {common.slice(0, 6).map(([f, k]) => (
          <FieldRow key={f} model={model} f={f} k={k} n={counted.length} exp={sure.get(f)?.[2]} sure={sure.has(f)} two active={field === f} href={hrefSel(sel, field === f ? undefined : model.fields[f].k)} />
        ))}
        {litElsewhere && <FieldRow model={model} f={field!} k={counted.filter((r) => r.f.includes(field!)).length} n={counted.length} active href={hrefSel(sel)} />}
      </div>
      {common.length > 0 && (
        <p className="note">
          عدٌّ وصفي لما في عبارات «الأصل» عند ابن فارس. وعلامة «غالب» لما تثبت غلبته إحصائيًا، وهو قليل في الأبواب لقلّة جذور الباب الواحد.
        </p>
      )}
      {isBi && (
        <div className="meaning-card alt">
          <div className="lbl">المعنى الجامع للجذر الثنائي · قراءة الموقع، استقراءً من أصول ابن فارس</div>
          {meaning ? <div className="txt">{meaning}</div> : <div className="txt none">لم نتبيّن خيطًا جامعًا واضحًا بين أصول جذور هذا الباب.</div>}
        </div>
      )}
      <div className="sp-links">
        {sel.map((l, a) =>
          l === undefined ? null : (
            <button key={a} className={`sp-coordbtn ax${a + 1}`} onClick={() => onSel([a === 0 ? l : undefined, a === 1 ? l : undefined, a === 2 ? l : undefined])}>
              مستوي {l} <small>{AXIS_AS[a]}</small>
            </button>
          ),
        )}
        {treeHref && (
          <a className="sp-tree" href={treeHref}>
            شجرة الجذر الثنائي في الغابة ←
          </a>
        )}
      </div>
      <h3>
        الجذور الثلاثية على هذا الخط <span className="n">يتغيّر الحرف {AXIS_NAMES[free]}</span>
      </h3>
      <ul className="list">
        {onLine.map((r) => (
          <li key={r.l} className={field !== undefined && r.f.includes(field) ? 'lit' : undefined}>
            <button onClick={() => onSel([r.l[0], r.l[1], r.l[2]])}>
              <div style={{ minWidth: 0, flex: 1 }}>
                <div style={{ display: 'flex', gap: 10, alignItems: 'baseline', flexWrap: 'wrap' }}>
                  <span className={'lem' + (r.kind === 2 ? ' lex' : '')}>
                    <Letters l={r.l} free={free} />
                  </span>
                  {r.verb && <span className="sp-verb">{r.verb}</span>}
                  {r.kind === 2 && <span className="form">خارج القرآن</span>}
                  {r.kind === 1 && <span className="form">في القرآن بلا فعل</span>}
                </div>
                {r.gist && <div className="note" style={{ whiteSpace: 'normal', lineHeight: 1.6 }}>{r.gist}</div>}
              </div>
              {r.kind !== 2 && <span className="cnt">{arNum(r.occ)}</span>}
            </button>
          </li>
        ))}
      </ul>
      {onLine.length === 0 && <p className="note">لا جذر على هذا الخط: التقاء هذين الحرفين في هذين الموضعين مهمل في «المقاييس» وفي القرآن.</p>}
    </>
  );
}

function PointCard({ index, space, model, sel, withExtra, rule, onSel }: PanelProps) {
  const key = sel[0]! + sel[1]! + sel[2]!;
  const root = model.byKey.get(key);
  const shown = root && (withExtra || root.kind !== 2) ? root : undefined;
  const bi = sel[0]! + sel[1]!;
  const biMeaning = index.bi[bi];
  const doubled = model.byKey.get(bi + sel[1]!);
  const chapter = useMemo(() => rootsOf(model, [sel[0], sel[1], undefined], true).filter((r) => r.mq), [model, sel]);
  const chapterFields = useMemo(() => tally(chapter).filter(([, k]) => k >= 2).slice(0, 3), [chapter]);
  const neighbours = useMemo(
    () =>
      [2, 1, 0].map((free) => {
        const line: Sel = [sel[0], sel[1], sel[2]];
        line[free] = undefined;
        return { free, roots: rootsOf(model, line, withExtra).filter((r) => r.l !== key).sort(byWeight) };
      }),
    [model, sel, key, withExtra],
  );
  const vf = shown?.verb ? verbFormOf(shown.vform, shown.l) : null;
  const mine = shown?.f ?? [];
  const plane = (a: number, f?: string) => hrefSpace(a === 0 ? sel[0] : undefined, a === 1 ? sel[1] : undefined, a === 2 ? sel[2] : undefined, f);
  return (
    <>
      <h2>
        {shown?.verb ?? spaced(key)}
        <span className="sub">
          {shown ? `الجذر ${spaced(key)}` : 'نقطة فارغة'} · نقطة التقاء الحروف الثلاثة {triple(sel)}
        </span>
      </h2>
      {shown && shown.kind !== 2 && shown.idx && (
        <div className="stat-row">
          <div className="stat"><b>{arNum(shown.idx.v)}</b> {shown.idx.v === 1 ? 'فعل في القرآن' : 'أفعال في القرآن'}</div>
          <div className="stat"><b>{arNum(shown.idx.vo)}</b> موضع للأفعال</div>
          <div className="stat"><b>{arNum(shown.idx.n)}</b> مشتق اسمي</div>
          {shown.idx.x > 0 && <div className="stat"><b>{arNum(shown.idx.x)}</b> فعل آخر في المعاجم</div>}
        </div>
      )}
      {!shown && (
        <p className="note">
          لا جذر من هذه الحروف الثلاثة بهذا الترتيب: الموضع خالٍ في القرآن، ولا أصل له في «مقاييس اللغة». وقد يكون مهملًا في اللغة، أو مستعملًا لم يذكره ابن فارس.
        </p>
      )}

      {shown && (
        <>
          {shown.gist ? (
            <blockquote className="cite asl">
              {shown.gist}
              <span className="from">الأصل عند {IBN_FARIS} · مقاييس اللغة ({spaced(key)})</span>
            </blockquote>
          ) : (
            <p className="note">
              {shown.mq ? 'لم يصرّح ابن فارس في هذا المدخل بعبارة جامعة للأصل.' : 'لا مدخل لهذا الجذر في النسخة المتاحة من «مقاييس اللغة».'}
            </p>
          )}
          {mine.length > 0 && (
            <div className="sp-mine">
              <span className="note">يدخل أصله في: </span>
              {mine.map((f) => (
                <FieldTag key={f} model={model} f={f} on href={hrefSpace(undefined, undefined, undefined, model.fields[f].k)} title="أضئ جذور هذا الحقل في الفضاء" />
              ))}
            </div>
          )}
          {shown.mq && (
            <DictEntry
              key={key}
              title="مقاييس اللغة"
              author={IBN_FARIS}
              load={() => (shown.idx ? loadRoot(shown.idx.id).then((file) => file.maqayis) : loadMaqayisEntry(shown.l, ALPHABET).then((e) => e?.[1] ?? null))}
            />
          )}
        </>
      )}

      <h3>
        من الحروف إلى الفعل <span className="n">ما يغلب على كلّ حرف في موضعه استقراءٌ من أصول ابن فارس</span>
      </h3>
      <ol className="sp-chain">
        {[0, 1, 2].map((a) => {
          const p = space.prof[sel[a]!]?.[a];
          const noThird = a === 2 && isDoubled(key);
          return (
            <li key={a} className={`ax${a + 1}`}>
              <button className={`sp-coordbtn ax${a + 1}`} title={`مستوي ${LETTER_NAMES[sel[a]!]} ${AXIS_AS[a]}`} onClick={() => onSel([a === 0 ? sel[0] : undefined, a === 1 ? sel[1] : undefined, a === 2 ? sel[2] : undefined])}>
                {sel[a]} <small>{AXIS_NAMES[a]}</small>
              </button>
              <div>
                {noThird ? (
                  <span className="note">جذر مضاعف: حرفه الثالث تكرار للثاني</span>
                ) : p && p.f.length > 0 ? (
                  p.f.map(([f, k]) => (
                    <FieldTag key={f} model={model} f={f} on={mine.includes(f)} href={plane(a, model.fields[f].k)} extra={`${arNum(k)} من ${arNum(p.n)}`} title={mine.includes(f) ? 'وأصل هذا الجذر من هذا الحقل' : 'يغلب على جذور هذا الحرف، وليس في أصل هذا الجذر'} />
                  ))
                ) : (
                  <span className="note">لا حقل غالبًا على أصول ما فيه {LETTER_NAMES[sel[a]!]} {AXIS_AS[a]}</span>
                )}
              </div>
            </li>
          );
        })}
        <li className="bi">
          <button className="sp-coordbtn bi" title="خطّ الجذر الثنائي: باب ابن فارس" onClick={() => onSel([sel[0], sel[1], undefined])}>
            {sel[0]}‑{sel[1]} <small>الثنائي</small>
          </button>
          <div>
            {doubled?.gist && doubled.l !== key && (
              <span className="lm">
                {doubled.gist} <small>(المضاعف «{sel[0]}{sel[1]}ّ» عند ابن فارس)</small>
              </span>
            )}
            {chapterFields.length > 0 && (
              <span className="lm">
                {chapterFields.map(([f, k]) => (
                  <FieldTag key={f} model={model} f={f} on={mine.includes(f)} href={hrefSpace(sel[0], sel[1], undefined, model.fields[f].k)} extra={`${arNum(k)} من ${arNum(chapter.length)}`} title="يتكرّر في أصول جذور هذا الباب" />
                ))}
              </span>
            )}
            {biMeaning && (
              <span className="lm">
                <span className="sp-meaning">{biMeaning}</span> <small>(المعنى الجامع، قراءة الموقع)</small>
              </span>
            )}
            {!biMeaning && chapterFields.length === 0 && !(doubled?.gist && doubled.l !== key) && <span className="note">لا يتكرّر في أصول هذا الباب حقل بعينه</span>}
          </div>
        </li>
        <li className="tri">
          <span className="sp-coordbtn tri">
            {key} <small>الثلاثي</small>
          </span>
          <div>
            {shown?.gist ? (
              <>
                {shown.gist} <small className="note">(ابن فارس)</small>
              </>
            ) : (
              <span className="note">{shown ? (shown.mq ? 'لا عبارة جامعة للأصل في مدخله' : 'لا مدخل له عند ابن فارس في النسخة المتاحة') : 'لا جذر مستعملًا هنا'}</span>
            )}
          </div>
        </li>
        {shown?.verb && (
          <li className="verb">
            <span className="sp-coordbtn verb">
              {shown.verb} <small>الفعل</small>
            </span>
            <div>
              وزن {vf?.pattern}
              <span className="badges" style={{ marginInlineStart: 8 }}>
                {shown.vq ? <i className="badge q">ورد في القرآن</i> : <i className="badge">{shown.kind === 2 ? 'من معجم الرموز' : 'من المعاجم، لم يرد في القرآن'}</i>}
              </span>
            </div>
          </li>
        )}
      </ol>
      <p className="note">الحقول المظلَّلة بالذهبي يدخل فيها أصلُ هذا الجذر نفسه؛ والأعداد: جذور الحرف في موضعه التي يدخل أصلها في الحقل.</p>
      {shown?.idx && (
        <div className="sp-links">
          <a className="sp-tree" href={hrefTree(biliteralOf(shown.idx.r, rule), shown.idx.r)}>
            افتح الجذر في شجرته: أفعاله وآياته ومعاجمه ←
          </a>
        </div>
      )}

      <h3>
        جيرانه في الفضاء <span className="n">جذور تخالفه في حرف واحد</span>
      </h3>
      {neighbours.map(({ free, roots }) => (
        <div key={free} className="sp-nb">
          <div className="lbl">
            بتغيير الحرف {AXIS_NAMES[free]} <span className="n">{arNum(roots.length)}</span>
          </div>
          <div className="sp-chips">
            {roots.map((r) => (
              <a key={r.l} className={'sp-chip' + (r.kind === 2 ? ' x' : '')} href={hrefSpace(r.l[0], r.l[1], r.l[2])} title={(r.verb ?? '') + (r.gist ? (r.verb ? ' — ' : '') + r.gist : '') || KIND_LABEL[r.kind]}>
                {[0, 1, 2].map((a) => (
                  <span key={a} className={a === free ? `sp-free ax${a + 1}` : undefined}>{r.l[a]}</span>
                ))}
              </a>
            ))}
            {roots.length === 0 && <span className="note">لا جار له على هذا الخط.</span>}
          </div>
        </div>
      ))}
    </>
  );
}
