import { useEffect, useMemo, useRef, useState } from 'react';
import { loadSpace } from '../data';
import { ALPHABET, LETTER_NAMES, arNum, biliteralOf, plural, spaced, verbFormOf } from '../roots';
import { hrefSpace, hrefTree, navigate, type Route } from '../router';
import { useSettings } from '../settings';
import type { IndexFile } from '../types';
import { AXIS_AS, AXIS_NAMES, lettersIn, phonetics } from './letters';
import { NO_SEL, buildModel, byWeight, rootsOf, type Sel, type SpaceFile, type SpaceModel, type SpaceRoot } from './model';
import { SpaceScene } from './scene';

interface Props {
  index: IndexFile;
  route: Extract<Route, { view: 'space' }>;
}

const KIND_LABEL = ['جذر له فعل في القرآن', 'جذر في القرآن بلا فعل', 'جذر خارج القرآن'];
const LETTER_SOURCES: Record<string, string> = { alayli: 'عبد الله العلايلي', shidyaq: 'أحمد فارس الشدياق' };

const valid = (l?: string) => (l && ALPHABET.includes(l) ? l : undefined);

/** A choice of letters written as a coordinate triple: (ق، ط، ·) */
function triple(sel: Sel): string {
  return '(' + sel.map((l) => l ?? '·').join('، ') + ')';
}

function hrefSel(sel: Sel): string {
  return hrefSpace(sel[0], sel[1], sel[2]);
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
          navigate(hrefSel(next));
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
    sceneRef.current?.setAutoRotate(spin);
  }, [spin]);

  const dark = settings.theme === 'dark' || (settings.theme === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches);
  useEffect(() => {
    // the theme attribute is written by the settings provider after this effect: read the colours on the next frame
    const id = requestAnimationFrame(() => sceneRef.current?.setTheme());
    return () => cancelAnimationFrame(id);
  }, [dark]);

  const go = (next: Sel) => navigate(hrefSel(next));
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
              {hover.root.kind === 2 ? 'لم يرد في القرآن' : `${plural(hover.root.occ, 'موضع واحد', 'موضعان', 'مواضع', 'موضعًا')} في القرآن`}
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
            <b>{arNum(shown)}</b> نقطة
          </span>
          <span className="chip seg" role="group" aria-label="ترتيب الحروف على المحاور">
            <button aria-pressed={settings.spaceOrder === 'alpha'} onClick={() => update({ spaceOrder: 'alpha' })}>ألفبائي</button>
            <button aria-pressed={settings.spaceOrder === 'makhraj'} title="ترتيب الخليل في العين: من الحلق إلى الشفتين" onClick={() => update({ spaceOrder: 'makhraj' })}>المخارج</button>
          </span>
          <label className="chip check">
            <input type="checkbox" checked={settings.spaceExtra} onChange={(e) => update({ spaceExtra: e.target.checked })} />
            جذور خارج القرآن
          </label>
        </div>
      </div>
      <aside className="panel" aria-live="polite">
        {model && space ? (
          <SpacePanel index={index} space={space} model={model} sel={sel} letters={letters} withExtra={settings.spaceExtra} rule={settings.rule} onSel={go} />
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
// the panel: letter → biliteral root → triliteral root and its verb
// ---------------------------------------------------------------------------
interface PanelProps {
  index: IndexFile;
  space: SpaceFile;
  model: SpaceModel;
  sel: Sel;
  letters: string[];
  withExtra: boolean;
  rule: 'first-two' | 'strong';
  onSel: (s: Sel) => void;
}

function SpacePanel(props: PanelProps) {
  const { sel } = props;
  const set = sel.filter((l) => l !== undefined).length;
  return (
    <div className="sp-panel">
      <nav className="crumbs" aria-label="مسار التصفح">
        <a href="#/">الغابة</a>
        <span className="sep">›</span>
        {set === 0 ? <span>فضاء الحروف</span> : <a href="#/space">فضاء الحروف</a>}
        {set > 0 && (
          <>
            <span className="sep">›</span>
            <span>{triple(sel)}</span>
          </>
        )}
      </nav>
      {set === 0 && <Intro {...props} />}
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

function Intro({ model, space, withExtra }: PanelProps) {
  const c = space.meta.counts;
  const top = useMemo(() => model.roots.filter((r) => r.kind === 0).sort(byWeight).slice(0, 14), [model]);
  const used = c.quranic + (withExtra ? c.other : 0);
  return (
    <>
      <h2>
        فضاء الحروف <span className="sub">معلم ثلاثي الأبعاد للجذور</span>
      </h2>
      <p>
        كلّ جذر ثلاثي نقطة في هذا الفضاء، إحداثياتها حروفه الثلاثة، كما تُعيَّن النقطة في الرياضيات بثلاثة أعداد.
        ونقطة التقاء الحروف الثلاثة هي الجذر وفعله.
      </p>
      <AxisKey />
      <p>
        فالحرف الواحد <b>مستوٍ</b> يجمع كلّ الجذور التي تحمله في موضعه، والحرفان <b>خطّ</b> هو الجذر الثنائي،
        والحروف الثلاثة <b>نقطة</b>. وأرض الفضاء خريطة الجذور الثنائية: كلّ مربّع فيها جذر ثنائي (شجرة من الغابة)،
        ينتصب فوقه عمودُ جذوره الثلاثية، والحرف الثالث يحدّد ارتفاع كلّ جذر على العمود.
      </p>
      <div className="stat-row">
        <div className="stat"><b>{arNum(c.quranic)}</b> جذر قرآني ثلاثي</div>
        {withExtra && <div className="stat"><b>{arNum(c.other)}</b> جذر فعلي خارج القرآن</div>}
        <div className="stat"><b>{arNum(c.cells)}</b> موضع ممكن (28³)</div>
        <div className="stat"><b>{arNum(Math.round((used / c.cells) * 100))}%</b> منها مستعمل</div>
      </div>
      <h3>كيف تتصفّح؟</h3>
      <ul className="sp-how">
        <li>اختر حرفًا لكلّ محور من الثلاثية <b>( · ، · ، · )</b> أعلى المشهد، أو انقر على حرف من حروف المحاور.</li>
        <li>انقر على نقطة لتقرأ فعلها وأصل جذرها عند ابن فارس، ومعاني حروفها، وجيرانها في الفضاء.</li>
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
        النقاط الخضراء جذور ورد منها فعل في القرآن، والبنّية جذور قرآنية لم يرد منها فعل، والرمادية الصغيرة جذور أفعالٍ من اللغة لم ترد
        في القرآن (من معجم الرموز الوسيط). حجم النقطة بعدد مواضع الجذر في القرآن. {model.quad.length > 0 && <>الجذور الرباعية ({arNum(model.quad.length)} جذرًا قرآنيًا، نحو: زلزل) لا موضع لها في فضاء من ثلاثة محاور.</>}
      </p>
    </>
  );
}

/** What has been proposed as the meaning of a letter: attributed hypotheses */
function LetterMeanings({ space, letter, compact }: { space: SpaceFile; letter: string; compact?: boolean }) {
  const m = space.letters[letter] ?? {};
  const keys = Object.keys(m).filter((k) => m[k]);
  if (keys.length === 0) return compact ? null : <p className="note">لم نجد في المصادر المعتمدة هنا معنًى مقترحًا لهذا الحرف.</p>;
  if (compact) {
    return (
      <>
        {keys.map((k) => (
          <span key={k} className="lm">
            {m[k]} <small>({LETTER_SOURCES[k] ?? k})</small>
          </span>
        ))}
      </>
    );
  }
  return (
    <>
      {keys.map((k) => (
        <blockquote key={k} className="cite">
          {m[k]}
          <span className="from">{LETTER_SOURCES[k] ?? k}</span>
        </blockquote>
      ))}
      <details className="sp-src">
        <summary>المصادر</summary>
        {keys.map((k) => (
          <p key={k}>{space.meta.letterSources[k]}</p>
        ))}
      </details>
    </>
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

function LetterCard({ index, space, model, sel, withExtra, onSel }: PanelProps) {
  const axis = sel.findIndex((l) => l !== undefined);
  const letter = sel[axis]!;
  const inPlane = useMemo(() => rootsOf(model, sel, withExtra), [model, sel, withExtra]);
  const quranic = inPlane.filter((r) => r.kind !== 2);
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
  return (
    <>
      <h2>
        <span className={`sp-letter ax${axis + 1}`}>{letter}</span>
        <span className="sub">
          {LETTER_NAMES[letter]} · {AXIS_AS[axis]} · مستوٍ في الفضاء
        </span>
      </h2>
      <div className="stat-row">
        <div className="stat"><b>{arNum(quranic.length)}</b> جذر قرآني</div>
        <div className="stat"><b>{arNum(quranic.filter((r) => r.kind === 0).length)}</b> منها له فعل</div>
        {withExtra && <div className="stat"><b>{arNum(inPlane.length - quranic.length)}</b> جذر خارج القرآن</div>}
        <div className="stat"><b>{arNum(groups.length)}</b> {axis === 2 ? 'عمود' : 'جذر ثنائي'}</div>
      </div>

      <h3>خصائص الحرف الصوتية</h3>
      <Phonetics letter={letter} />

      <h3>
        في معنى الحرف <span className="n">فرضيات منسوبة إلى أصحابها، لا حقائق مجمع عليها</span>
      </h3>
      <LetterMeanings space={space} letter={letter} />

      <h3>
        {axis === 2 ? 'الجذور في هذا المستوي' : 'الجذور الثنائية في هذا المستوي'}
        <span className="n">{axis === 0 ? `${letter} ثم حرف ثانٍ` : axis === 1 ? `حرف أول ثم ${letter}` : `بحسب الحرف الأول`}</span>
      </h3>
      <ul className="list">
        {groups.map((g) => {
          const bi = biOf(g.letter);
          const meaning = bi ? index.bi[bi] : undefined;
          const q = g.roots.filter((r) => r.kind !== 2);
          return (
            <li key={g.letter}>
              <button onClick={() => onSel(pairSel(g.letter))}>
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div style={{ display: 'flex', gap: 10, alignItems: 'baseline', flexWrap: 'wrap' }}>
                    <span className="lem">{triple(pairSel(g.letter))}</span>
                    {meaning && <span className="sp-meaning">{meaning}</span>}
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
          المعنى المذكور بجانب الجذر الثنائي هو «المعنى الجامع» المستقرأ من أصول ابن فارس، حين يوجد. والعدد: الجذور القرآنية، ثم الجذور التي خارج القرآن.
        </p>
      )}
    </>
  );
}

function RootRow({ root, free, onClick }: { root: SpaceRoot; free: number; onClick: () => void }) {
  return (
    <li>
      <button onClick={onClick}>
        <div style={{ minWidth: 0, flex: 1 }}>
          <div style={{ display: 'flex', gap: 10, alignItems: 'baseline', flexWrap: 'wrap' }}>
            <span className={'lem' + (root.kind === 2 ? ' lex' : '')}>
              {[0, 1, 2].map((a) => (
                <span key={a} className={a === free ? `sp-free ax${a + 1}` : undefined}>{root.l[a]}{a < 2 ? ' ' : ''}</span>
              ))}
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

function PairCard({ index, model, sel, letters, withExtra, rule, onSel }: PanelProps) {
  const free = sel.findIndex((l) => l === undefined);
  const onLine = useMemo(() => {
    const pos = new Map(letters.map((l, i) => [l, i]));
    return rootsOf(model, sel, withExtra).sort((a, b) => (pos.get(a.l[free]) ?? 0) - (pos.get(b.l[free]) ?? 0));
  }, [model, sel, withExtra, letters, free]);
  const quranic = onLine.filter((r) => r.kind !== 2);
  const isBi = free === 2;
  const bi = isBi ? sel[0]! + sel[1]! : null;
  const meaning = bi ? index.bi[bi] : undefined;
  const names = sel.filter((l) => l !== undefined).map((l) => LETTER_NAMES[l!]);
  const kindOfPair = free === 2 ? 'الجذر الثنائي' : free === 1 ? 'الحرفان الأول والثالث' : 'الحرفان الثاني والثالث';
  const treeHref = isBi && rule === 'first-two' && quranic.length > 0 ? hrefTree(bi!) : null;
  return (
    <>
      <h2>
        {triple(sel)}
        <span className="sub">
          {kindOfPair}: {names.join(' و')} · خطّ في الفضاء
        </span>
      </h2>
      <div className="stat-row">
        <div className="stat"><b>{arNum(quranic.length)}</b> جذر قرآني</div>
        {withExtra && <div className="stat"><b>{arNum(onLine.length - quranic.length)}</b> جذر خارج القرآن</div>}
        <div className="stat"><b>{arNum(quranic.reduce((s, r) => s + r.occ, 0))}</b> موضع في القرآن</div>
      </div>
      {isBi && (
        <div className="meaning-card">
          <div className="lbl">المعنى الجامع للجذر الثنائي · استقراءٌ من أصول ابن فارس</div>
          {meaning ? <div className="txt">{meaning}</div> : <div className="txt none">لم نتبيّن خيطًا جامعًا واضحًا بين أصول جذور هذا الخط.</div>}
        </div>
      )}
      {!isBi && (
        <p className="note">
          {free === 1
            ? 'هذا خطّ يثبت فيه الحرفان الأول والثالث ويتغيّر الأوسط؛ ومنه ما يعدّه بعض القائلين بالثنائية نواة الجذر حين يكون أوسطه حرف علّة (قال: ق‑ل).'
            : 'هذا خطّ يثبت فيه الحرفان الثاني والثالث ويتغيّر الأول.'}
        </p>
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
          <RootRow key={r.l} root={r} free={free} onClick={() => onSel([r.l[0], r.l[1], r.l[2]])} />
        ))}
      </ul>
      {onLine.length === 0 && <p className="note">لا نعرف جذرًا على هذا الخط: التقاء هذين الحرفين في هذين الموضعين مهمل في ما بين أيدينا من المصادر.</p>}
    </>
  );
}

function PointCard({ index, space, model, sel, withExtra, rule, onSel }: PanelProps) {
  const key = sel[0]! + sel[1]! + sel[2]!;
  const root = model.byKey.get(key);
  const shown = root && (withExtra || root.kind !== 2) ? root : undefined;
  const bi = sel[0]! + sel[1]!;
  const biMeaning = index.bi[bi];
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
          لا نعرف فعلًا من هذه الحروف الثلاثة بهذا الترتيب: الموضع خالٍ في القرآن وفي معجم الأفعال المعتمد هنا. وقد يكون مهملًا في اللغة، أو مستعملًا في اسمٍ لا فعل له.
        </p>
      )}

      <h3>
        من الحروف إلى الفعل <span className="n">معاني الحروف فرضيات منسوبة، لا حقائق مجمع عليها</span>
      </h3>
      <ol className="sp-chain">
        {[0, 1, 2].map((a) => (
          <li key={a} className={`ax${a + 1}`}>
            <button className={`sp-coordbtn ax${a + 1}`} title={`مستوي ${LETTER_NAMES[sel[a]!]} ${AXIS_AS[a]}`} onClick={() => onSel([a === 0 ? sel[0] : undefined, a === 1 ? sel[1] : undefined, a === 2 ? sel[2] : undefined])}>
              {sel[a]} <small>{AXIS_NAMES[a]}</small>
            </button>
            <div>
              <LetterMeanings space={space} letter={sel[a]!} compact />
              {!Object.values(space.letters[sel[a]!] ?? {}).some(Boolean) && <span className="note">لا معنى مقترحًا في مصادرنا</span>}
            </div>
          </li>
        ))}
        <li className="bi">
          <button className="sp-coordbtn bi" title="خطّ الجذر الثنائي" onClick={() => onSel([sel[0], sel[1], undefined])}>
            {sel[0]}‑{sel[1]} <small>الثنائي</small>
          </button>
          <div>{biMeaning ? <span className="sp-meaning">{biMeaning}</span> : <span className="note">لا معنى جامعًا واضحًا لهذا الجذر الثنائي</span>}</div>
        </li>
        <li className="tri">
          <span className="sp-coordbtn tri">
            {key} <small>الثلاثي</small>
          </span>
          <div>
            {shown?.gist ? (
              <>
                {shown.gist} <small className="note">(ابن فارس، مقاييس اللغة)</small>
              </>
            ) : (
              <span className="note">{shown ? (shown.kind === 2 ? 'جذر خارج القرآن: لم نُدرج أصله عند ابن فارس' : 'لا مدخل له عند ابن فارس في النسخة المتاحة') : 'لا جذر مستعملًا هنا'}</span>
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
              <a key={r.l} className={'sp-chip' + (r.kind === 2 ? ' x' : '')} href={hrefSpace(r.l[0], r.l[1], r.l[2])} title={(r.verb ?? '') + (r.gist ? ' — ' + r.gist : '') || KIND_LABEL[r.kind]}>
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
