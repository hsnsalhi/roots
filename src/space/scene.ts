import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { matchOf, type Sel, type SpaceRoot } from './model';

/**
 * The letter space: a cube of 28 × 28 × 28 places, one per ordered triple of letters.
 *
 *   first radical   → the horizontal axis (it runs right to left, as Arabic reads)
 *   second radical  → the depth axis
 *   third radical   → the vertical axis
 *
 * A letter is a plane, two letters are a line (a biliteral root standing on its
 * square of the floor), three letters meet in a point: the triliteral root and
 * its verb.  The floor and the two far walls carry the projections of the cloud.
 */

export interface SpaceCallbacks {
  onHover: (root: SpaceRoot | null, screen: { x: number; y: number } | null) => void;
  onPickRoot: (root: SpaceRoot) => void;
  onPickLetter: (axis: 0 | 1 | 2, letter: string) => void;
}

const N = 28;
const STEP = 4;
const HALF = ((N - 1) * STEP) / 2;
const WALL = HALF + STEP / 2;            // the walls pass along the outer edge of the outermost cells
const RADIUS = Math.sqrt(3) * WALL;
const FOV = 36;
const AXIS_TITLES = ['الحرف الأول', 'الحرف الثاني', 'الحرف الثالث'];
const MAX_LABELS = 420;

const coord = (i: number) => (i - (N - 1) / 2) * STEP;

function easeInOut(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

function ringTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  g.strokeStyle = '#fff';
  g.lineWidth = 10;
  g.beginPath();
  g.arc(64, 64, 50, 0, Math.PI * 2);
  g.stroke();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

interface Palette {
  fog: THREE.Color;
  ink: THREE.Color;
  grid: THREE.Color;
  gold: THREE.Color;
  axis: [THREE.Color, THREE.Color, THREE.Color];
  kind: [THREE.Color, THREE.Color, THREE.Color];
}

interface Tick {
  el: HTMLButtonElement;
  axis: 0 | 1 | 2;
  i: number;
  p: THREE.Vector3;
  shown: boolean;
  tf: string;
}

interface Label {
  el: HTMLElement;
  k: number;
  w: number;
  h: number;
  force: boolean;
  shown: boolean;
  tf: string;
  x0: number;
  y0: number;
}

export class SpaceScene {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera: THREE.PerspectiveCamera;
  readonly controls: OrbitControls;
  /** rendered frame counter (handy for tests) */
  frames = 0;

  private container: HTMLElement;
  private overlay: HTMLElement;
  private cb: SpaceCallbacks;
  private disposed = false;
  private raf = 0;
  private dirty = true;

  private roots: SpaceRoot[] = [];
  private order: string[] = [];
  private posOf = new Map<string, number>();
  private P = new Float32Array(0);       // world position of every root
  private base = new Float32Array(0);    // its resting radius
  private cur = new Float32Array(0);     // its radius now
  private level = new Uint8Array(0);     // 2: carries every chosen letter · 1: all but one · 0: the rest
  private inst = new Int32Array(0);      // its instance in its mesh
  private byOcc: number[] = [];
  private showExtra = true;
  private sel: Sel = [undefined, undefined, undefined];
  private hover = -1;
  private selected = -1;
  private mark: Uint8Array | null = null;   // the roots of the field that is lit up

  private palette: Palette;
  private geoQ = new THREE.IcosahedronGeometry(1, 2);
  private geoX = new THREE.IcosahedronGeometry(1, 1);
  private matPoint = new THREE.MeshLambertMaterial({ color: 0xffffff });
  private meshQ: THREE.InstancedMesh | null = null;
  private meshX: THREE.InstancedMesh | null = null;
  private furniture = new THREE.Group();
  private backWall = new THREE.Group();
  private sideWall = new THREE.Group();
  private planes: THREE.Mesh[] = [];
  private lines: THREE.Mesh[] = [];
  private lineMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  private ringTex = ringTexture();
  private ring: THREE.Sprite;
  private hoverRing: THREE.Sprite;
  private fog: THREE.Fog;
  private tween: { from: THREE.Vector3; to: THREE.Vector3; tFrom: THREE.Vector3; tTo: THREE.Vector3; start: number; ms: number } | null = null;
  private quadrant = { sx: -1, sz: 1 };

  private pointer: { x: number; y: number } | null = null;
  private pickDirty = false;
  private down: { x: number; y: number } | null = null;

  private ticks: Tick[] = [];
  private titles: { el: HTMLElement; p: THREE.Vector3; tf: string; w: number }[] = [];
  private labels: Label[] = [];
  private labelPool: HTMLElement[] = [];
  private m = new THREE.Matrix4();
  private tmpColor = new THREE.Color();
  private tmpMatrix = new THREE.Matrix4();
  private px = 0;
  private py = 0;
  private pw = 0;

  constructor(container: HTMLElement, overlay: HTMLElement, cb: SpaceCallbacks) {
    this.container = container;
    this.overlay = overlay;
    this.cb = cb;
    this.palette = this.readPalette();

    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    this.renderer.setSize(container.clientWidth, container.clientHeight);
    this.renderer.setClearColor(0x000000, 0);
    container.appendChild(this.renderer.domElement);

    this.camera = new THREE.PerspectiveCamera(FOV, container.clientWidth / Math.max(1, container.clientHeight), 1, 3000);
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.1;
    this.controls.minDistance = 14;
    this.controls.maxDistance = 900;
    this.controls.maxPolarAngle = Math.PI * 0.56;
    this.controls.zoomSpeed = 1.1;
    this.controls.autoRotateSpeed = 0.7;
    this.controls.addEventListener('start', () => {
      this.tween = null;
    });

    this.fog = new THREE.Fog(this.palette.fog, 100, 900);
    this.scene.fog = this.fog;
    this.scene.add(new THREE.AmbientLight(0xffffff, 1.75));
    const key = new THREE.DirectionalLight(0xffffff, 1.9);
    key.position.set(-0.5, 0.9, 1);
    key.target.position.set(0, 0, -1);
    this.camera.add(key, key.target);      // a headlight: it turns with the viewer
    this.scene.add(this.camera);
    this.scene.add(this.furniture);

    // the planes of the chosen letters
    const planeGeo = new THREE.PlaneGeometry(2 * WALL, 2 * WALL);
    const edgeGeo = new THREE.EdgesGeometry(planeGeo);
    const grid: number[] = [];
    for (let i = 1; i < N; i++) {
      const t = -WALL + i * STEP;
      grid.push(t, -WALL, 0, t, WALL, 0, -WALL, t, 0, WALL, t, 0);
    }
    const gridGeo = new THREE.BufferGeometry();
    gridGeo.setAttribute('position', new THREE.Float32BufferAttribute(grid, 3));
    for (let a = 0; a < 3; a++) {
      const color = this.palette.axis[a];
      const plane = new THREE.Mesh(planeGeo, new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.1, side: THREE.DoubleSide, depthWrite: false, fog: false }));
      plane.add(new THREE.LineSegments(edgeGeo, new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.7, fog: false })));
      plane.add(new THREE.LineSegments(gridGeo, new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.16, fog: false })));
      if (a === 0) plane.rotation.y = Math.PI / 2;
      if (a === 2) plane.rotation.x = -Math.PI / 2;
      plane.visible = false;
      plane.renderOrder = 2;
      this.planes.push(plane);
      this.scene.add(plane);
    }
    // the lines where two planes meet (index = the axis left free)
    const lineGeo = new THREE.CylinderGeometry(0.17, 0.17, 2 * WALL, 6);
    this.lineMat.color.copy(this.palette.gold);
    this.lineMat.fog = false;
    for (let free = 0; free < 3; free++) {
      const line = new THREE.Mesh(lineGeo, this.lineMat);
      if (free === 0) line.rotation.z = Math.PI / 2;
      if (free === 1) line.rotation.x = Math.PI / 2;
      line.visible = false;
      this.lines.push(line);
      this.scene.add(line);
    }
    const ringMat = (color: THREE.Color) => new THREE.SpriteMaterial({ map: this.ringTex, color, transparent: true, depthTest: false, fog: false });
    this.ring = new THREE.Sprite(ringMat(this.palette.gold));
    this.ring.visible = false;
    this.ring.renderOrder = 10;
    this.scene.add(this.ring);
    this.hoverRing = new THREE.Sprite(ringMat(this.palette.ink));
    this.hoverRing.visible = false;
    this.hoverRing.renderOrder = 9;
    this.scene.add(this.hoverRing);

    const el = this.renderer.domElement;
    el.addEventListener('pointermove', this.onPointerMove);
    el.addEventListener('pointerleave', this.onPointerLeave);
    el.addEventListener('pointerdown', this.onPointerDown);
    el.addEventListener('pointerup', this.onPointerUp);

    const v = this.viewFor(this.sel, true);
    this.camera.position.copy(v.pos);
    this.controls.target.copy(v.target);
    this.controls.update();
    this.loop();
  }

  // ------------------------------------------------------------------ data
  setData(roots: SpaceRoot[], order: string[], showExtra: boolean) {
    this.roots = roots;
    this.order = order;
    this.posOf = new Map(order.map((l, i) => [l, i]));
    this.showExtra = showExtra;
    const n = roots.length;
    this.P = new Float32Array(n * 3);
    this.base = new Float32Array(n);
    this.cur = new Float32Array(n);
    this.level = new Uint8Array(n);
    this.inst = new Int32Array(n);
    let nq = 0;
    let nx = 0;
    let maxOcc = 1;
    for (const r of roots) maxOcc = Math.max(maxOcc, r.occ);
    roots.forEach((r, k) => {
      const i1 = this.posOf.get(r.l[0]) ?? 0;
      const i2 = this.posOf.get(r.l[1]) ?? 0;
      const i3 = this.posOf.get(r.l[2]) ?? 0;
      this.P[k * 3] = -coord(i1);
      this.P[k * 3 + 1] = coord(i3);
      this.P[k * 3 + 2] = -coord(i2);
      if (r.kind === 2) {
        this.base[k] = 0.34;
        this.inst[k] = nx++;
      } else {
        this.base[k] = 0.62 + 0.9 * (Math.log(1 + r.occ) / Math.log(1 + maxOcc));
        this.inst[k] = nq++;
      }
    });
    this.byOcc = roots.filter((r) => r.kind !== 2).sort((a, b) => b.occ - a.occ).map((r) => r.k);
    for (const mesh of [this.meshQ, this.meshX]) {
      if (mesh) {
        this.scene.remove(mesh);
        mesh.dispose();
      }
    }
    this.meshQ = new THREE.InstancedMesh(this.geoQ, this.matPoint, Math.max(1, nq));
    this.meshX = new THREE.InstancedMesh(this.geoX, this.matPoint, Math.max(1, nx));
    for (const mesh of [this.meshQ, this.meshX]) {
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.frustumCulled = false;
      this.scene.add(mesh);
    }
    this.meshQ.count = nq;
    this.meshX.count = nx;
    this.meshX.visible = showExtra;
    this.buildTicks();
    this.buildFurniture();
    this.hover = -1;
    this.applySelection();
  }

  /** Light up some of the roots (those of a field of meaning); null puts the light out */
  setMark(keys: Set<number> | null) {
    if (!keys && !this.mark) return;
    if (keys) {
      this.mark = new Uint8Array(this.roots.length);
      for (const k of keys) if (k < this.mark.length) this.mark[k] = 1;
    } else {
      this.mark = null;
    }
    this.applySelection();
  }

  setShowExtra(show: boolean) {
    if (show === this.showExtra) return;
    this.showExtra = show;
    if (this.meshX) this.meshX.visible = show;
    this.buildFurniture();
    this.applySelection();
  }

  setTheme() {
    this.palette = this.readPalette();
    this.fog.color.copy(this.palette.fog);
    this.planes.forEach((plane, a) => {
      (plane.material as THREE.MeshBasicMaterial).color.copy(this.palette.axis[a]);
      for (const child of plane.children) ((child as THREE.LineSegments).material as THREE.LineBasicMaterial).color.copy(this.palette.axis[a]);
    });
    this.lineMat.color.copy(this.palette.gold);
    this.ring.material.color.copy(this.palette.gold);
    this.hoverRing.material.color.copy(this.palette.ink);
    if (this.roots.length) {
      this.buildFurniture();
      this.applySelection();
    }
    this.dirty = true;
  }

  setAutoRotate(on: boolean) {
    this.controls.autoRotate = on;
    this.dirty = true;
  }

  /** Choose letters on the axes; `fly` moves the camera to face what they define */
  setSelection(sel: Sel, fly = true) {
    const changed = sel[0] !== this.sel[0] || sel[1] !== this.sel[1] || sel[2] !== this.sel[2];
    this.sel = [sel[0], sel[1], sel[2]];
    this.applySelection();
    if (fly && changed) {
      const keep = sel[0] !== undefined && sel[1] !== undefined && sel[2] !== undefined;
      const v = this.viewFor(this.sel, !keep);
      this.flyTo(v.pos, v.target);
    }
  }

  resetView() {
    const v = this.viewFor(this.sel, true);
    this.flyTo(v.pos, v.target);
  }

  zoomBy(factor: number) {
    const t = this.controls.target;
    const to = this.camera.position.clone().sub(t).divideScalar(factor).add(t);
    this.flyTo(to, t.clone(), 300);
  }

  resize() {
    const w = this.container.clientWidth;
    const h = this.container.clientHeight;
    if (!w || !h) return;
    this.renderer.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.dirty = true;
  }

  dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.raf);
    const el = this.renderer.domElement;
    el.removeEventListener('pointermove', this.onPointerMove);
    el.removeEventListener('pointerleave', this.onPointerLeave);
    el.removeEventListener('pointerdown', this.onPointerDown);
    el.removeEventListener('pointerup', this.onPointerUp);
    this.controls.dispose();
    this.clearFurniture();
    for (const mesh of [this.meshQ, this.meshX]) mesh?.dispose();
    this.geoQ.dispose();
    this.geoX.dispose();
    this.matPoint.dispose();
    this.lineMat.dispose();
    this.ringTex.dispose();
    this.ring.material.dispose();
    this.hoverRing.material.dispose();
    for (const plane of this.planes) {
      (plane.material as THREE.Material).dispose();
      for (const child of plane.children) ((child as THREE.LineSegments).material as THREE.Material).dispose();
    }
    this.planes[0]?.geometry.dispose();
    this.lines[0]?.geometry.dispose();
    this.overlay.replaceChildren();
    this.renderer.dispose();
    el.remove();
  }

  // --------------------------------------------------------------- palette
  private readPalette(): Palette {
    const cs = getComputedStyle(this.container);
    const c = (name: string, fallback: string) => {
      const v = cs.getPropertyValue(name).trim();
      const color = new THREE.Color();
      try {
        color.set(v || fallback);
      } catch {
        color.set(fallback);
      }
      return color;
    };
    return {
      fog: c('--space-fog', '#e7ece9'),
      ink: c('--ink', '#2a221b'),
      grid: c('--space-grid', '#8a7a68'),
      gold: c('--gold', '#b8862b'),
      axis: [c('--ax1', '#c2572b'), c('--ax2', '#2f7d4f'), c('--ax3', '#2b6cb0')],
      kind: [c('--green-2', '#4f9a57'), c('--space-noun', '#b08d57'), c('--space-extra', '#a3937c')],
    };
  }

  // ------------------------------------------------------------- furniture
  private clearFurniture() {
    this.furniture.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (mesh.geometry) mesh.geometry.dispose();
      if (mesh.material) (mesh.material as THREE.Material).dispose();
    });
    this.furniture.clear();
    this.backWall = new THREE.Group();
    this.sideWall = new THREE.Group();
  }

  /** The frame of the cube, the grids of the floor and the far walls, the projections of the cloud on them, and the columns of the biliteral roots */
  private buildFurniture() {
    this.clearFurniture();
    const pal = this.palette;
    const frame = new THREE.LineSegments(
      new THREE.EdgesGeometry(new THREE.BoxGeometry(2 * WALL, 2 * WALL, 2 * WALL)),
      new THREE.LineBasicMaterial({ color: pal.grid, transparent: true, opacity: 0.4 }),
    );
    this.furniture.add(frame);

    const gridMat = () => new THREE.LineBasicMaterial({ color: pal.grid, transparent: true, opacity: 0.16 });
    const gridOn = (make: (t: number, out: number[]) => void) => {
      const pts: number[] = [];
      for (let i = 0; i <= N; i++) make(-WALL + i * STEP, pts);
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
      return new THREE.LineSegments(g, gridMat());
    };
    const floor = new THREE.Group();
    floor.position.y = -WALL;
    floor.add(gridOn((t, o) => o.push(t, 0, -WALL, t, 0, WALL, -WALL, 0, t, WALL, 0, t)));
    this.backWall.add(gridOn((t, o) => o.push(t, -WALL, 0, t, WALL, 0, -WALL, t, 0, WALL, t, 0)));
    this.sideWall.add(gridOn((t, o) => o.push(0, t, -WALL, 0, t, WALL, 0, -WALL, t, 0, WALL, t)));

    // projections: how many roots stand over each square of the floor / in front of each square of a wall
    const wFloor = new Float32Array(N * N);
    const wBack = new Float32Array(N * N);
    const wSide = new Float32Array(N * N);
    const top = new Float32Array(N * N).fill(-Infinity);
    for (const r of this.roots) {
      if (r.kind === 2 && !this.showExtra) continue;
      const i1 = this.posOf.get(r.l[0]) ?? 0;
      const i2 = this.posOf.get(r.l[1]) ?? 0;
      const i3 = this.posOf.get(r.l[2]) ?? 0;
      const w = r.kind === 2 ? 0.2 : 1;
      wFloor[i1 * N + i2] += w;
      wBack[i1 * N + i3] += w;
      wSide[i2 * N + i3] += w;
      if (r.kind !== 2) top[i1 * N + i2] = Math.max(top[i1 * N + i2], coord(i3));
    }
    const cells = (weights: Float32Array, color: THREE.Color, strength: number, quad: (a: number, b: number, h: number, out: number[]) => void) => {
      let max = 1;
      for (const w of weights) max = Math.max(max, w);
      const pos: number[] = [];
      const col: number[] = [];
      const h = STEP * 0.46;
      for (let a = 0; a < N; a++) {
        for (let b = 0; b < N; b++) {
          const w = weights[a * N + b];
          if (!w) continue;
          quad(a, b, h, pos);
          const alpha = (0.06 + 0.56 * Math.sqrt(w / max)) * strength;
          for (let v = 0; v < 6; v++) col.push(color.r, color.g, color.b, alpha);
        }
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('color', new THREE.Float32BufferAttribute(col, 4));
      const mesh = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide }));
      mesh.renderOrder = 1;
      return mesh;
    };
    // floor: (first, second) — the biliteral roots, one square each
    floor.add(cells(wFloor, pal.kind[0], 1, (a, b, h, o) => {
      const x = -coord(a);
      const z = -coord(b);
      o.push(x - h, 0, z - h, x + h, 0, z - h, x + h, 0, z + h, x - h, 0, z - h, x + h, 0, z + h, x - h, 0, z + h);
    }));
    this.backWall.add(cells(wBack, pal.grid, 0.55, (a, b, h, o) => {
      const x = -coord(a);
      const y = coord(b);
      o.push(x - h, y - h, 0, x + h, y - h, 0, x + h, y + h, 0, x - h, y - h, 0, x + h, y + h, 0, x - h, y + h, 0);
    }));
    this.sideWall.add(cells(wSide, pal.grid, 0.55, (a, b, h, o) => {
      const z = -coord(a);
      const y = coord(b);
      o.push(0, y - h, z - h, 0, y - h, z + h, 0, y + h, z + h, 0, y - h, z - h, 0, y + h, z + h, 0, y + h, z - h);
    }));
    // a column for every biliteral root, from its square of the floor up to its highest root
    const cols: number[] = [];
    for (let a = 0; a < N; a++) {
      for (let b = 0; b < N; b++) {
        const y = top[a * N + b];
        if (y === -Infinity) continue;
        cols.push(-coord(a), -WALL, -coord(b), -coord(a), y, -coord(b));
      }
    }
    const cg = new THREE.BufferGeometry();
    cg.setAttribute('position', new THREE.Float32BufferAttribute(cols, 3));
    this.furniture.add(new THREE.LineSegments(cg, new THREE.LineBasicMaterial({ color: pal.grid, transparent: true, opacity: 0.2 })));

    this.furniture.add(floor, this.backWall, this.sideWall);
    this.placeFurniture(true);
    this.dirty = true;
  }

  /** The walls stand on the far side and the scales on the near side: both follow the camera */
  private placeFurniture(force = false) {
    const c = this.camera.position;
    const th = c.length() * 0.05;
    let { sx, sz } = this.quadrant;
    if (c.x > th) sx = 1;
    else if (c.x < -th) sx = -1;
    if (c.z > th) sz = 1;
    else if (c.z < -th) sz = -1;
    if (!force && sx === this.quadrant.sx && sz === this.quadrant.sz) return;
    this.quadrant = { sx, sz };
    this.backWall.position.z = -sz * WALL;
    this.sideWall.position.x = -sx * WALL;
    const m = 4.4;
    for (const t of this.ticks) {
      const v = coord(t.i);
      if (t.axis === 0) t.p.set(-v, -WALL, sz * (WALL + m));
      else if (t.axis === 1) t.p.set(sx * (WALL + m), -WALL, -v);
      else t.p.set(-sx * (WALL + m * 0.75), v, sz * (WALL + m * 0.75));
    }
    this.titles[0]?.p.set(0, -WALL - 2, sz * (WALL + 14));
    this.titles[1]?.p.set(sx * (WALL + 14), -WALL - 2, 0);
    this.titles[2]?.p.set(-sx * (WALL + 6), WALL + 7, sz * (WALL + 6));
  }

  // ---------------------------------------------------------------- scales
  private buildTicks() {
    for (const t of this.ticks) t.el.remove();
    for (const t of this.titles) t.el.remove();
    this.ticks = [];
    this.titles = [];
    for (const axis of [0, 1, 2] as const) {
      this.order.forEach((letter, i) => {
        const el = document.createElement('button');
        el.type = 'button';
        el.tabIndex = -1;
        el.className = `sp-tick ax${axis + 1}`;
        el.textContent = letter;
        el.title = `${AXIS_TITLES[axis]}: ${letter}`;
        el.style.display = 'none';
        el.addEventListener('click', () => this.cb.onPickLetter(axis, letter));
        this.overlay.appendChild(el);
        this.ticks.push({ el, axis, i, p: new THREE.Vector3(), shown: false, tf: '' });
      });
      const title = document.createElement('span');
      title.className = `sp-axis ax${axis + 1}`;
      title.textContent = AXIS_TITLES[axis];
      title.style.display = 'none';
      this.overlay.appendChild(title);
      this.titles.push({ el: title, p: new THREE.Vector3(), tf: '', w: 0 });
    }
  }

  // ------------------------------------------------------------- selection
  private applySelection() {
    const pal = this.palette;
    const sel = this.sel;
    const n = this.roots.length;
    const idx = [0, 1, 2].map((a) => (sel[a] !== undefined ? this.posOf.get(sel[a]!) : undefined));
    const set = idx.filter((i) => i !== undefined).length;
    this.selected = -1;
    const mq = this.meshQ;
    const mx = this.meshX;
    if (!mq || !mx) return;
    const mark = this.mark && this.mark.length === n ? this.mark : null;
    for (let k = 0; k < n; k++) {
      const r = this.roots[k];
      const { hit } = matchOf(r.l, sel);
      let level = 2;
      let scale = this.base[k];
      this.tmpColor.copy(pal.kind[r.kind]);
      if (set > 0) {
        if (hit === set) {
          scale *= r.kind === 2 ? 1.9 : 1.3;
          if (set === 3) this.selected = k;
        } else if (set === 3 && hit === 2) {
          // on one of the three lines through the chosen point: a neighbour
          level = 1;
          scale *= r.kind === 2 ? 1.3 : 0.95;
          this.tmpColor.lerp(pal.fog, 0.2);
        } else if (set === 2 && hit === 1) {
          // in one of the two chosen planes
          level = 0;
          scale *= r.kind === 2 ? 0.6 : 0.45;
          this.tmpColor.lerp(pal.fog, 0.6);
        } else {
          level = 0;
          scale *= r.kind === 2 ? 0.42 : 0.28;
          this.tmpColor.lerp(pal.fog, 0.84);
        }
      }
      if (mark && hit === set && k !== this.selected) {
        // among the roots in view, those of the field stand out and the others step back
        if (mark[k]) {
          this.tmpColor.copy(pal.gold);
          scale *= set === 0 ? (r.kind === 2 ? 2.5 : 1.45) : r.kind === 2 ? 1.25 : 1.12;
        } else {
          this.tmpColor.lerp(pal.fog, set === 0 ? 0.74 : 0.55);
          scale *= set === 0 ? 0.5 : 0.68;
        }
      }
      if (k === this.hover) scale *= 1.25;
      this.level[k] = level;
      this.cur[k] = scale;
      this.tmpMatrix.makeScale(scale, scale, scale).setPosition(this.P[k * 3], this.P[k * 3 + 1], this.P[k * 3 + 2]);
      const mesh = r.kind === 2 ? mx : mq;
      mesh.setMatrixAt(this.inst[k], this.tmpMatrix);
      mesh.setColorAt(this.inst[k], this.tmpColor);
    }
    for (const mesh of [mq, mx]) {
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
    // planes, meeting lines and the meeting point
    const x = idx[0] !== undefined ? -coord(idx[0]) : 0;
    const z = idx[1] !== undefined ? -coord(idx[1]) : 0;
    const y = idx[2] !== undefined ? coord(idx[2]) : 0;
    for (const plane of this.planes) {
      (plane.material as THREE.MeshBasicMaterial).opacity = set === 1 ? 0.11 : set === 2 ? 0.065 : 0.035;
      ((plane.children[0] as THREE.LineSegments).material as THREE.LineBasicMaterial).opacity = set === 3 ? 0.4 : 0.7;
      plane.children[1].visible = set === 1;
    }
    this.planes[0].visible = idx[0] !== undefined;
    this.planes[0].position.set(x, 0, 0);
    this.planes[1].visible = idx[1] !== undefined;
    this.planes[1].position.set(0, 0, z);
    this.planes[2].visible = idx[2] !== undefined;
    this.planes[2].position.set(0, y, 0);
    this.lines[2].visible = idx[0] !== undefined && idx[1] !== undefined;
    this.lines[2].position.set(x, 0, z);
    this.lines[1].visible = idx[0] !== undefined && idx[2] !== undefined;
    this.lines[1].position.set(x, y, 0);
    this.lines[0].visible = idx[1] !== undefined && idx[2] !== undefined;
    this.lines[0].position.set(0, y, z);
    this.ring.visible = set === 3;
    if (set === 3) {
      const s = this.selected >= 0 ? Math.max(3.4, this.cur[this.selected] * 3.3) : 3;
      this.ring.position.set(x, y, z);
      this.ring.scale.set(s, s, 1);
    }
    for (const t of this.ticks) t.el.classList.toggle('on', idx[t.axis] === t.i);
    this.placeHoverRing();
    this.rebuildLabels(set);
    this.dirty = true;
  }

  private placeHoverRing() {
    const k = this.hover;
    this.hoverRing.visible = k >= 0 && k !== this.selected;
    if (k >= 0) {
      const s = Math.max(2.4, this.cur[k] * 3);
      this.hoverRing.position.set(this.P[k * 3], this.P[k * 3 + 1], this.P[k * 3 + 2]);
      this.hoverRing.scale.set(s, s, 1);
    }
  }

  /** Which roots may carry a written label: the chosen ones, else the most frequent of the Quran */
  private rebuildLabels(set: number) {
    const list: number[] = [];
    const visible = (k: number) => this.showExtra || this.roots[k].kind !== 2;
    const mark = this.mark && this.mark.length === this.roots.length ? this.mark : null;
    const byRank = (a: number, b: number) => {
      const ra = this.roots[a];
      const rb = this.roots[b];
      if (mark && mark[a] !== mark[b]) return mark[b] - mark[a];
      if ((ra.kind === 2) !== (rb.kind === 2)) return ra.kind === 2 ? 1 : -1;
      return rb.occ - ra.occ || a - b;
    };
    if (set === 0) {
      const max = this.container.clientWidth < 600 ? 34 : 90;
      let pool = this.byOcc;
      if (mark) {
        pool = [];
        for (let k = 0; k < this.roots.length; k++) if (mark[k] && visible(k)) pool.push(k);
        pool.sort(byRank);
      }
      for (const k of pool) {
        if (list.length >= max) break;
        list.push(k);
      }
    } else {
      const full: number[] = [];
      const near: number[] = [];
      for (let k = 0; k < this.roots.length; k++) {
        if (!visible(k)) continue;
        if (this.level[k] === 2) full.push(k);
        else if (set === 3 && this.level[k] === 1) near.push(k);
      }
      full.sort(byRank);
      near.sort(byRank);
      for (const k of full.concat(near)) {
        if (list.length >= MAX_LABELS) break;
        list.push(k);
      }
    }
    while (this.labelPool.length < list.length) {
      const el = document.createElement('span');
      el.style.display = 'none';
      this.overlay.appendChild(el);
      this.labelPool.push(el);
    }
    for (let i = list.length; i < this.labelPool.length; i++) this.labelPool[i].style.display = 'none';
    this.labels = list.map((k, i) => {
      const r = this.roots[k];
      const el = this.labelPool[i];
      const isSel = k === this.selected;
      const strong = mark ? mark[k] === 1 && this.level[k] === 2 : set > 0 && this.level[k] === 2;
      el.className = 'sp-label' + (r.kind === 2 && !(mark && mark[k]) ? ' x' : '') + (strong ? ' hi' : '') + (mark && mark[k] ? ' mk' : '') + (isSel ? ' sel' : '');
      el.textContent = (set >= 2 && strong && r.verb) || r.l;
      el.style.display = '';
      el.style.opacity = '0';
      return { el, k, w: 0, h: 0, force: isSel, shown: false, tf: '', x0: 0, y0: 0 };
    });
    for (const L of this.labels) {
      L.w = L.el.offsetWidth;
      L.h = L.el.offsetHeight;
    }
    if (this.selected >= 0) {
      // the chosen root is placed first
      const i = this.labels.findIndex((L) => L.k === this.selected);
      if (i > 0) this.labels.unshift(this.labels.splice(i, 1)[0]);
    }
  }

  // ---------------------------------------------------------------- camera
  /** How far to stand for a flat extent of this half-size (or, with `sphere`, a ball of this radius) to fit the picture */
  private fitDistance(half: number, sphere = false): number {
    const v = THREE.MathUtils.degToRad(FOV) / 2;
    const h = Math.atan(Math.tan(v) * this.camera.aspect);
    const a = Math.min(v, h);
    return half / (sphere ? Math.sin(a) : Math.tan(a));
  }

  /** Where to stand to see what the chosen letters define */
  private viewFor(sel: Sel, preset: boolean): { pos: THREE.Vector3; target: THREE.Vector3 } {
    const idx = [0, 1, 2].map((a) => (sel[a] !== undefined ? this.posOf.get(sel[a]!) : undefined));
    const set = idx.filter((i) => i !== undefined).length;
    const target = new THREE.Vector3(idx[0] !== undefined ? -coord(idx[0]) : 0, idx[2] !== undefined ? coord(idx[2]) : 0, idx[1] !== undefined ? -coord(idx[1]) : 0);
    const dir = new THREE.Vector3(-0.5, 0.36, 0.79);
    let dist = this.fitDistance(RADIUS * 0.93, true);
    if (set === 0) {
      target.set(0, -5, 0);
    } else if (set === 1) {
      dist = this.fitDistance(WALL + 13);
      if (idx[0] !== undefined) dir.set(-1, 0.16, 0.12);          // a first-letter plane: seen from its left
      else if (idx[1] !== undefined) dir.set(-0.12, 0.16, 1);     // a second-letter plane: seen from the front
      else dir.set(-0.04, 1, 0.3);                                // a third-letter plane: seen from above
    } else if (set === 2) {
      dist = this.fitDistance(WALL + 12) * 0.92;
      if (idx[2] === undefined) dir.set(-0.55, 0.2, 0.82);        // a column
      else if (idx[1] === undefined) dir.set(-0.95, 0.26, 0.22);  // a line running into the depth
      else dir.set(-0.2, 0.26, 0.95);                             // a line running across
    } else {
      dist = this.fitDistance(WALL) * 0.6;
      if (!preset) {
        dir.copy(this.camera.position).sub(this.controls.target);
        if (dir.lengthSq() < 1e-6) dir.set(-0.5, 0.36, 0.79);
      }
    }
    dir.normalize();
    return { pos: target.clone().addScaledVector(dir, dist), target };
  }

  private flyTo(pos: THREE.Vector3, target: THREE.Vector3, ms = 900) {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) ms = 1;
    this.tween = { from: this.camera.position.clone(), to: pos.clone(), tFrom: this.controls.target.clone(), tTo: target.clone(), start: performance.now(), ms };
    this.dirty = true;
  }

  // ----------------------------------------------------------------- loop
  private loop = () => {
    if (this.disposed) return;
    this.raf = requestAnimationFrame(this.loop);
    if (this.tween) {
      const t = Math.min(1, (performance.now() - this.tween.start) / this.tween.ms);
      const e = easeInOut(t);
      this.camera.position.lerpVectors(this.tween.from, this.tween.to, e);
      this.controls.target.lerpVectors(this.tween.tFrom, this.tween.tTo, e);
      if (t >= 1) this.tween = null;
      this.dirty = true;
    }
    const moved = this.controls.update();
    if (this.pickDirty) {
      this.pickDirty = false;
      this.updateHover();
    }
    if (!moved && !this.dirty) return;
    this.dirty = false;
    this.placeFurniture();
    const d = this.camera.position.length();
    this.fog.near = Math.max(1, d - RADIUS);
    this.fog.far = d + RADIUS * 3.4;
    this.renderer.render(this.scene, this.camera);
    this.updateOverlay();
    this.frames++;
  };

  // -------------------------------------------------------------- overlay
  private project(x: number, y: number, z: number, e: number[], w: number, h: number) {
    const cw = e[3] * x + e[7] * y + e[11] * z + e[15];
    this.pw = cw;
    if (cw <= 0.0001) return;
    this.px = ((e[0] * x + e[4] * y + e[8] * z + e[12]) / cw * 0.5 + 0.5) * w;
    this.py = (0.5 - (e[1] * x + e[5] * y + e[9] * z + e[13]) / cw * 0.5) * h;
  }

  /** Place the written labels over the picture: scales first, then the roots by rank, none over another */
  private updateOverlay() {
    const W = this.container.clientWidth;
    const H = this.container.clientHeight;
    this.camera.updateMatrixWorld();
    this.m.multiplyMatrices(this.camera.projectionMatrix, this.camera.matrixWorldInverse);
    const e = this.m.elements;
    const focal = H / 2 / Math.tan(THREE.MathUtils.degToRad(FOV) / 2);
    const idx = [0, 1, 2].map((a) => (this.sel[a] !== undefined ? this.posOf.get(this.sel[a]!) : undefined));

    // the scales: the chosen letter always, the others where there is room
    const kept: number[][] = [[], [], []];
    const place = (t: Tick, must: boolean) => {
      this.project(t.p.x, t.p.y, t.p.z, e, W, H);
      let show = this.pw > 0 && this.px > -10 && this.px < W + 10 && this.py > -10 && this.py < H + 10;
      if (show && !must) {
        const k = kept[t.axis];
        for (let i = 0; i < k.length; i += 2) {
          const dx = k[i] - this.px;
          const dy = k[i + 1] - this.py;
          if (dx * dx + dy * dy < 17 * 17) {
            show = false;
            break;
          }
        }
      }
      if (show) kept[t.axis].push(this.px, this.py);
      this.setTick(t, show, this.px, this.py);
    };
    for (const t of this.ticks) if (idx[t.axis] === t.i) place(t, true);
    for (const t of this.ticks) if (idx[t.axis] !== t.i) place(t, false);
    for (const t of this.titles) {
      this.project(t.p.x, t.p.y, t.p.z, e, W, H);
      const show = this.pw > 0 && this.px > -40 && this.px < W + 40 && this.py > -20 && this.py < H + 20;
      if (show && !t.w) {
        t.el.style.display = '';
        t.w = t.el.offsetWidth;
      }
      const half = t.w / 2 + 6;
      const x = Math.min(W - half, Math.max(half, this.px));
      const y = Math.min(H - 14, Math.max(14, this.py));
      const tf = show ? `translate(-50%, -50%) translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)` : '';
      if (tf !== t.tf) {
        t.tf = tf;
        t.el.style.display = show ? '' : 'none';
        if (show) t.el.style.transform = tf;
      }
    }

    // the roots
    const d = this.camera.position.length();
    const near = d - RADIUS;
    const placed: number[] = [];
    for (const L of this.labels) {
      const k = L.k;
      this.project(this.P[k * 3], this.P[k * 3 + 1], this.P[k * 3 + 2], e, W, H);
      let show = this.pw > 0;
      let x0 = 0;
      let y0 = 0;
      if (show) {
        const r = (this.cur[k] * focal) / this.pw;
        x0 = this.px - L.w / 2;
        y0 = this.py - r - L.h - 1;
        show = x0 + L.w > 0 && x0 < W && y0 + L.h > 0 && y0 < H;
        if (show && !L.force) {
          for (let i = 0; i < placed.length; i += 4) {
            if (x0 < placed[i + 2] && x0 + L.w > placed[i] && y0 < placed[i + 3] && y0 + L.h > placed[i + 1]) {
              show = false;
              break;
            }
          }
        }
      }
      if (show) placed.push(x0 - 3, y0 - 1, x0 + L.w + 3, y0 + L.h + 1);
      const tf = show ? `translate(${x0.toFixed(1)}px, ${y0.toFixed(1)}px)` : '';
      L.x0 = x0;
      L.y0 = y0;
      if (tf !== L.tf || show !== L.shown) {
        L.tf = tf;
        L.shown = show;
        if (show) {
          L.el.style.transform = tf;
          const depth = Math.min(1, Math.max(0, (this.pw - near) / (2 * RADIUS)));
          L.el.style.opacity = L.force ? '1' : (1 - 0.55 * depth).toFixed(2);
        } else {
          L.el.style.opacity = '0';
        }
      }
    }
  }

  private setTick(t: Tick, show: boolean, x: number, y: number) {
    const tf = show ? `translate(-50%, -50%) translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)` : '';
    if (tf === t.tf) return;
    t.tf = tf;
    t.shown = show;
    t.el.style.display = show ? '' : 'none';
    if (show) t.el.style.transform = tf;
  }

  // -------------------------------------------------------------- picking
  /** The root under a place of the picture: the nearest bead within reach, else a written label */
  private pick(x: number, y: number): number {
    const W = this.container.clientWidth;
    const H = this.container.clientHeight;
    this.camera.updateMatrixWorld();
    this.m.multiplyMatrices(this.camera.projectionMatrix, this.camera.matrixWorldInverse);
    const e = this.m.elements;
    const focal = H / 2 / Math.tan(THREE.MathUtils.degToRad(FOV) / 2);
    const anySel = this.sel[0] !== undefined || this.sel[1] !== undefined || this.sel[2] !== undefined;
    let best = -1;
    let bestScore = Infinity;
    let inside = -1;
    let insideDepth = Infinity;
    for (let k = 0; k < this.roots.length; k++) {
      if (this.roots[k].kind === 2 && !this.showExtra) continue;
      this.project(this.P[k * 3], this.P[k * 3 + 1], this.P[k * 3 + 2], e, W, H);
      if (this.pw <= 0) continue;
      const r = (this.cur[k] * focal) / this.pw;
      const dist = Math.hypot(this.px - x, this.py - y) - r;
      if (dist <= 0) {
        if (this.pw < insideDepth) {
          insideDepth = this.pw;
          inside = k;
        }
        continue;
      }
      const reach = !anySel || this.level[k] === 2 ? 11 : this.level[k] === 1 ? 8 : 4;
      if (dist <= reach && dist - this.level[k] * 3 < bestScore) {
        bestScore = dist - this.level[k] * 3;
        best = k;
      }
    }
    if (inside >= 0) return inside;
    if (best >= 0) return best;
    for (const L of this.labels) {
      if (L.shown && x >= L.x0 && x <= L.x0 + L.w && y >= L.y0 && y <= L.y0 + L.h) return L.k;
    }
    return -1;
  }

  private updateHover() {
    const k = this.pointer && !this.down ? this.pick(this.pointer.x, this.pointer.y) : -1;
    if (k === this.hover) return;
    const before = this.hover;
    this.hover = k;
    for (const j of [before, k]) {
      if (j < 0) continue;
      const r = this.roots[j];
      const mesh = r.kind === 2 ? this.meshX : this.meshQ;
      if (!mesh) continue;
      const base = this.cur[j] / (j === before ? 1.25 : 1);
      const scale = j === k ? base * 1.25 : base;
      this.cur[j] = scale;
      this.tmpMatrix.makeScale(scale, scale, scale).setPosition(this.P[j * 3], this.P[j * 3 + 1], this.P[j * 3 + 2]);
      mesh.setMatrixAt(this.inst[j], this.tmpMatrix);
      mesh.instanceMatrix.needsUpdate = true;
    }
    this.placeHoverRing();
    this.renderer.domElement.style.cursor = k >= 0 ? 'pointer' : '';
    if (k >= 0) {
      const W = this.container.clientWidth;
      const H = this.container.clientHeight;
      this.project(this.P[k * 3], this.P[k * 3 + 1], this.P[k * 3 + 2], this.m.elements, W, H);
      const focal = H / 2 / Math.tan(THREE.MathUtils.degToRad(FOV) / 2);
      this.cb.onHover(this.roots[k], { x: this.px, y: this.py - (this.cur[k] * focal) / this.pw });
    } else {
      this.cb.onHover(null, null);
    }
    this.dirty = true;
  }

  private local(e: PointerEvent): { x: number; y: number } {
    const rect = this.renderer.domElement.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  }

  private onPointerMove = (e: PointerEvent) => {
    this.pointer = this.local(e);
    if (e.pointerType === 'mouse') this.pickDirty = true;
  };

  private onPointerLeave = () => {
    this.pointer = null;
    this.pickDirty = true;
  };

  private onPointerDown = (e: PointerEvent) => {
    this.down = this.local(e);
  };

  private onPointerUp = (e: PointerEvent) => {
    const down = this.down;
    this.down = null;
    if (!down) return;
    const p = this.local(e);
    if (Math.hypot(p.x - down.x, p.y - down.y) > 6) return;
    const k = this.pick(p.x, p.y);
    if (k >= 0) this.cb.onPickRoot(this.roots[k]);
  };
}
