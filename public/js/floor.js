// The Floor: your team's office in square pixels, seen from the front.
// Every teammate has a desk. Their lamp says how they are: amber is focused (headphones on),
// green is free (coffee in hand), red is stuck (hand up), dark is away. The windows show the
// sky where the team is, the wall clock tells the real time, and the whiteboard keeps count
// of what shipped today. Copy, the office cat, wanders about; in the morning she carries the paper.

import { rng, hash, clamp, ease } from './rng.js';
import { personGrid, personInk, personInkFree, drawGrid, CAT, text3x5 } from './pixels.js';

export const LAMP = { focused: '#ffc35a', free: '#5ee6a0', stuck: '#ff5d6c', away: null };
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((v) => (v + 0.5) / 16);
const bayer = (x, y) => BAYER[(y & 3) * 4 + (x & 3)];
const hex = (h) => { const n = parseInt(h.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
const mix = (a, b, t) => { const A = hex(a), B = hex(b); return '#' + A.map((v, i) => Math.round(v + (B[i] - v) * t).toString(16).padStart(2, '0')).join(''); };

// what time it is for the team
export function teamClock(tz, at = new Date()) {
  try {
    const f = new Intl.DateTimeFormat('en-US', { timeZone: tz || undefined, hour: 'numeric', minute: 'numeric', hourCycle: 'h23', day: 'numeric', month: 'short', weekday: 'long' });
    const p = Object.fromEntries(f.formatToParts(at).map((x) => [x.type, x.value]));
    return { h: +p.hour % 24, m: +p.minute, day: +p.day, month: p.month, weekday: p.weekday };
  } catch {
    return { h: at.getHours(), m: at.getMinutes(), day: at.getDate(), month: at.toLocaleString('en-US', { month: 'short' }), weekday: at.toLocaleString('en-US', { weekday: 'long' }) };
  }
}

// the sky, by the hour
function skyFor(h) {
  if (h < 5 || h >= 21) return { stops: ['#060a1c', '#0f1636', '#1c2350'], city: '#10142e', lit: 0.55, ambient: 0.34, stars: true, sun: null, moon: true, kind: 'night' };
  if (h < 8) return { stops: ['#2b3a73', '#e98a8a', '#ffd29a'], city: '#4a3e66', lit: 0.2, ambient: 0.7, stars: false, sun: { y: 0.82, c: '#ffd8a0' }, moon: false, kind: 'dawn' };
  if (h < 17) return { stops: ['#4e9ee8', '#8cc6f5', '#d2ecff'], city: '#9db7d4', lit: 0, ambient: 1, stars: false, sun: { y: 0.18, c: '#fff4c2' }, moon: false, kind: 'day' };
  return { stops: ['#2f2a63', '#e8705a', '#ffc35a'], city: '#3c2f58', lit: 0.35, ambient: 0.6, stars: false, sun: { y: 0.86, c: '#ffb070' }, moon: false, kind: 'dusk' };
}

// how an office can be dressed (company admins pick these for each floor)
export const WALLS = {
  cream: ['#e8e1d3', '#ddd5c5', '#cfc6b4', '#d7cfbf', '#b9ae98', '#c9bfa9'],
  white: ['#f2f1ec', '#e7e6e0', '#d9d8d1', '#e2e1da', '#c4c3bb', '#d3d2ca'],
  sage: ['#cfd9c4', '#c3cfb7', '#b3c1a5', '#c0ccb2', '#9aab8a', '#b0bea2'],
  sky: ['#cddcea', '#c0d1e1', '#aec2d6', '#bccddd', '#94aac2', '#a9bdd1'],
  blush: ['#ecd5cf', '#e2c7c0', '#d3b3aa', '#dcc0b8', '#bf9c92', '#d0aea5'],
  slate: ['#454c5e', '#3e4455', '#5a6175', '#646b80', '#2f3442', '#565d70'],
};
export const RUGS = { blue: ['#3f5a8a', '#4d6aa0', '#e8c35a'], green: ['#2f6a52', '#3a7d61', '#e8c35a'], red: ['#8a3f45', '#a04d54', '#e8c35a'], gray: ['#4f5463', '#5d6273', '#c9ccd6'], none: null };
export const OFFICE_DEFAULT = { wall: 'cream', floor: 'wood', rug: 'blue', view: 'city', decor: { clock: true, calendar: true, board: true, plant: true, cat: true, lights: true }, sign: '', show: true };
const officeOf = (o) => ({ ...OFFICE_DEFAULT, ...(o || {}), decor: { ...OFFICE_DEFAULT.decor, ...((o && o.decor) || {}) } });

const glowCache = new Map();
function glowSprite(c) {
  if (glowCache.has(c)) return glowCache.get(c);
  const cv = document.createElement('canvas'); cv.width = cv.height = 64;
  const g = cv.getContext('2d'); const [r, gg, b] = hex(c);
  const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grd.addColorStop(0, `rgba(${r},${gg},${b},.85)`); grd.addColorStop(0.3, `rgba(${r},${gg},${b},.3)`); grd.addColorStop(1, `rgba(${r},${gg},${b},0)`);
  g.fillStyle = grd; g.fillRect(0, 0, 64, 64);
  glowCache.set(c, cv);
  return cv;
}

const ITEM_DRAW = {
  plant: (g, x, y) => { g.fillStyle = '#c06a3a'; g.fillRect(x + 1, y - 3, 4, 3); g.fillStyle = '#2f9e6a'; g.fillRect(x, y - 6, 2, 3); g.fillRect(x + 3, y - 7, 2, 4); g.fillRect(x + 2, y - 5, 1, 2); g.fillStyle = '#5ec98a'; g.fillRect(x + 4, y - 7, 1, 1); },
  duck: (g, x, y) => { g.fillStyle = '#ffd23f'; g.fillRect(x, y - 3, 5, 3); g.fillRect(x + 3, y - 5, 2, 2); g.fillStyle = '#ff9f43'; g.fillRect(x + 5, y - 4, 1, 1); g.fillStyle = '#1b1410'; g.fillRect(x + 4, y - 5, 1, 1); },
  mug: (g, x, y) => { g.fillStyle = '#ff6f61'; g.fillRect(x + 1, y - 4, 3, 4); g.fillRect(x + 4, y - 3, 1, 2); g.fillStyle = '#ffffff'; g.fillRect(x + 1, y - 4, 3, 1); },
  cactus: (g, x, y) => { g.fillStyle = '#d98b5a'; g.fillRect(x + 1, y - 2, 4, 2); g.fillStyle = '#4caf6a'; g.fillRect(x + 2, y - 7, 2, 5); g.fillRect(x + 1, y - 5, 1, 2); g.fillRect(x + 4, y - 6, 1, 2); g.fillStyle = '#ff8ad8'; g.fillRect(x + 2, y - 8, 1, 1); },
  tree: (g, x, y) => { g.fillStyle = '#6b4429'; g.fillRect(x + 2, y - 2, 1, 2); g.fillStyle = '#2b7a5c'; g.fillRect(x + 1, y - 4, 3, 2); g.fillRect(x + 2, y - 6, 1, 2); g.fillRect(x, y - 3, 5, 1); g.fillStyle = '#ffd23f'; g.fillRect(x + 2, y - 7, 1, 1); g.fillStyle = '#ff5d6c'; g.fillRect(x + 1, y - 4, 1, 1); },
  books: (g, x, y) => { g.fillStyle = '#6cb8ff'; g.fillRect(x, y - 2, 6, 2); g.fillStyle = '#ff6f61'; g.fillRect(x + 1, y - 4, 5, 2); g.fillStyle = '#ffd23f'; g.fillRect(x, y - 6, 5, 2); },
  none: () => {},
};

export class Floor {
  constructor(canvas, opts = {}) {
    this.cv = canvas;
    this.ctx = canvas.getContext('2d');
    this.opts = opts;
    this.still = opts.still ?? matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.px = document.createElement('canvas');
    this.pg = this.px.getContext('2d');
    this.scene = null;
    this.hover = null;
    this.bursts = [];
    this.running = false;
    this.visible = true;
    this.last = 0;
    this._raf = this._raf.bind(this);
    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(canvas);
    this.io = new IntersectionObserver((e) => { this.visible = e[0].isIntersecting; if (this.visible && this.running) this._kick(); });
    this.io.observe(canvas);
    if (opts.interactive) {
      canvas.addEventListener('pointermove', (e) => this._point(e, false));
      canvas.addEventListener('pointerleave', () => { this.hover = null; opts.onHover && opts.onHover(null); });
      canvas.addEventListener('click', (e) => this._point(e, true));
    }
    this.setData(opts.data || { members: [] });
  }

  setData(data) {
    const before = this.data ? this.data.members.map((m) => m.id + m.status + (m.look && m.look.style)).join() : '';
    this.data = data;
    const after = data.members.map((m) => m.id + m.status + (m.look && m.look.style)).join();
    if (before !== after) this.scene = null;
    if (!this.running) this.frame(performance.now());
  }

  start() { if (!this.running) { this.running = true; this._kick(); } }
  stop() { this.running = false; }
  destroy() { this.stop(); this.ro.disconnect(); this.io.disconnect(); }
  _kick() { if (!this._pending) { this._pending = true; requestAnimationFrame(this._raf); } }
  _raf(now) {
    this._pending = false;
    if (!this.running) return;
    if (now - this.last >= (this.still ? 1000 : 1000 / 24) - 2 && this.visible && !document.hidden) { this.last = now; this.frame(now); }
    if (this.visible) this._kick();
  }
  resize() {
    const r = this.cv.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.max(1, Math.round(r.width * dpr)), h = Math.max(1, Math.round(r.height * dpr));
    if (this.cv.width !== w || this.cv.height !== h) { this.cv.width = w; this.cv.height = h; this.scene = null; }
    if (!this.running) this.frame(performance.now());
  }

  // a shipped note: the desk sparkles and the whiteboard bell rings
  ding(memberId) {
    const d = this.scene && this.scene.desks.find((k) => k.m.id === memberId);
    if (!d) return;
    const t0 = performance.now() / 1000;
    const cols = ['#ffd23f', '#4fe0b0', '#ff6f61', '#6cb8ff', '#b58cff', '#ffffff'];
    for (let i = 0; i < 46; i++) {
      const a = -Math.PI / 2 + (Math.random() - 0.5) * 2.2, sp = 26 + Math.random() * 46;
      this.bursts.push({ x: d.px + 6, y: d.top - 12, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, c: cols[i % cols.length], t0, life: 1.4 + Math.random() });
    }
    this.bell = t0;
  }

  // ---------- layout ----------
  _plan(devW, devH) {
    const target = (typeof this.opts.pixelHeight === 'function' ? this.opts.pixelHeight() : this.opts.pixelHeight) || 150;
    const members = this.data.members || [];
    // big enough pixels to see faces, small enough that every desk fits (two rows at most)
    const fitsOneRow = Math.floor((devW / Math.max(1, Math.round(devH / target)) - 12) / 48);
    const cols = members.length <= fitsOneRow ? members.length : Math.ceil(members.length / 2);
    const s = Math.max(1, Math.min(Math.round(devH / target), Math.floor(devW / (Math.max(1, cols) * 48 + 12))));
    const H = Math.ceil(devH / s), W = Math.ceil(devW / s);
    const key = `${W}x${H}:${s}:${members.map((m) => m.id).join(',')}`;
    if (this.scene && this.scene.key === key) return this.scene;
    const R = rng(this.data.seed || 'bullpen');
    const sc = { key, W, H, s };
    sc.ceil = 7;
    const twoRows = members.length > Math.max(1, Math.floor((W - 12) / 48));
    sc.base = twoRows ? H - 74 : H - 62;
    sc.winTop = 15; sc.winBot = sc.base - 12;
    const wallW = W >= 260 ? 58 : 26;
    sc.wall = { x: 6, w: wallW };
    // window panes
    sc.panes = [];
    const wx0 = sc.wall.x + wallW + 8, wx1 = W - 6;
    const n = Math.max(1, Math.round((wx1 - wx0) / 40));
    const pw = (wx1 - wx0) / n;
    for (let i = 0; i < n; i++) sc.panes.push({ x: Math.round(wx0 + i * pw) + 2, y: sc.winTop + 2, w: Math.round(pw) - 4, h: sc.winBot - sc.winTop - 4 });
    sc.win = { x: wx0, y: sc.winTop, w: wx1 - wx0, h: sc.winBot - sc.winTop };
    // the city outside
    sc.city = [];
    for (let x = 0; x < sc.win.w; ) {
      const bw = 6 + Math.floor(R() * 14), bh = Math.round(sc.win.h * (0.18 + R() * 0.42));
      sc.city.push({ x, w: bw, h: bh, seed: R() });
      x += bw + (R() < 0.3 ? 1 : 0);
    }
    sc.clouds = Array.from({ length: 4 }, () => ({ x: R() * sc.win.w, y: 4 + R() * sc.win.h * 0.35, w: 10 + R() * 18, sp: 0.6 + R() * 1.2 }));
    sc.stars = Array.from({ length: Math.round(sc.win.w / 6) }, () => ({ x: Math.floor(R() * sc.win.w), y: Math.floor(R() * sc.win.h * 0.5), ph: R() * 6 }));
    // desks, in one row or two
    const deskW = 44, gap = 4;
    const per = Math.max(1, Math.floor((W - 12) / (deskW + gap)));
    const rows = members.length > per ? 2 : 1;
    const back = rows === 2 ? Math.ceil(members.length / 2) : members.length;
    sc.desks = [];
    const place = (list, top) => {
      const total = list.length * deskW + (list.length - 1) * gap;
      let x = Math.round((W - total) / 2);
      for (const m of list) { sc.desks.push({ m, x, top, px: x + 6, seed: hash(String(m.id)) }); x += deskW + gap; }
    };
    if (rows === 1) place(members.slice(0, per), H - 31);
    else { place(members.slice(0, back).slice(0, per), H - 52); place(members.slice(back).slice(0, per), H - 21); }
    sc.rows = rows;
    sc.extra = Math.max(0, members.length - sc.desks.length);
    this.px.width = W; this.px.height = H;
    this.scene = sc;
    return sc;
  }

  // ---------- drawing ----------
  frame(now) { this.render(this.ctx, this.cv.width, this.cv.height, this.still ? 3.2 : now / 1000); this.opts.onFrame && this.opts.onFrame(this); }

  render(ctx, devW, devH, t) {
    const sc = this._plan(devW, devH);
    const { W, H, s } = sc;
    const g = this.pg;
    if (this.px.width !== W || this.px.height !== H) { this.px.width = W; this.px.height = H; }
    g.imageSmoothingEnabled = false;
    const clock = this.opts.clock ? this.opts.clock() : teamClock(this.data.tz);
    const sky = skyFor(clock.h);
    const glows = [];
    const of = officeOf(this.data.office);
    const WC = WALLS[of.wall] || WALLS.cream;
    sc.signBox = null;
    if (of.sign) {
      const tw = of.sign.length * 4 - 1, cx = Math.round(sc.win.x + sc.win.w / 2);
      sc.signBox = { x: cx - Math.ceil(tw / 2) - 3, w: tw + 6 };
    }

    // ceiling and wall
    g.fillStyle = '#2a2d3d'; g.fillRect(0, 0, W, sc.ceil);
    g.fillStyle = '#3a3e52'; g.fillRect(0, sc.ceil - 1, W, 1);
    g.fillStyle = WC[0]; g.fillRect(0, sc.ceil, W, sc.base - sc.ceil);
    for (let y = sc.ceil; y < sc.base; y += 1) for (let x = (y * 7) % 5; x < W; x += 9) if (bayer(x, y) < 0.08) { g.fillStyle = WC[1]; g.fillRect(x, y, 1, 1); }
    // pendant lamps
    if (of.decor.lights) for (let x = 30; x < W; x += 70) {
      if (sc.signBox && x > sc.signBox.x - 4 && x < sc.signBox.x + sc.signBox.w + 4) continue;
      g.fillStyle = '#1d2030'; g.fillRect(x, sc.ceil, 1, 4);
      g.fillStyle = '#3a3e52'; g.fillRect(x - 3, sc.ceil + 4, 7, 2);
      g.fillStyle = sky.ambient < 0.9 ? '#fff1c9' : '#d8d2c4'; g.fillRect(x - 2, sc.ceil + 6, 5, 1);
      if (sky.ambient < 0.9) glows.push([x + 0.5, sc.ceil + 7, '#ffe6a8', 40, 0.35]);
    }

    // the windows: sky, sun or moon, clouds, the city
    const wv = sc.win;
    g.fillStyle = WC[2]; g.fillRect(wv.x - 2, wv.y - 2, wv.w + 4, wv.h + 4);
    const stops = sky.stops.map(hex);
    if (of.view !== 'blinds') for (const p of sc.panes) {
      for (let y = 0; y < p.h; y++) {
        const u = (y / p.h) * (stops.length - 1), i0 = Math.min(stops.length - 2, Math.floor(u)), f = u - i0;
        for (let x = 0; x < p.w; x++) {
          const c = f > bayer(p.x + x, p.y + y) ? stops[i0 + 1] : stops[i0];
          g.fillStyle = `rgb(${c[0]},${c[1]},${c[2]})`;
          g.fillRect(p.x + x, p.y + y, 1, 1);
        }
      }
    }
    g.save();
    g.beginPath(); for (const p of sc.panes) g.rect(p.x, p.y, p.w, p.h); g.clip();
    if (of.view === 'blinds') this._blinds(g, sc, sky);
    else {
    if (sky.stars) for (const st of sc.stars) if (Math.sin(t * 1.3 + st.ph) > -0.4) { g.fillStyle = '#dfe6ff'; g.fillRect(wv.x + st.x, wv.y + st.y, 1, 1); }
    if (sky.moon) { const mx = wv.x + wv.w - 30, my = wv.y + 12; g.fillStyle = '#f6f1d9'; g.fillRect(mx, my, 6, 6); g.fillRect(mx - 1, my + 1, 8, 4); g.fillStyle = sky.stops[0]; g.fillRect(mx + 2, my, 5, 4); glows.push([mx + 3, my + 3, '#c9d6ff', 30, 0.4]); }
    if (sky.sun) { const sx = wv.x + Math.round(wv.w * 0.72), sy = wv.y + Math.round(wv.h * sky.sun.y); g.fillStyle = sky.sun.c; g.fillRect(sx - 3, sy - 4, 7, 9); g.fillRect(sx - 4, sy - 3, 9, 7); glows.push([sx, sy, sky.sun.c, 46, sky.kind === 'day' ? 0.35 : 0.6]); }
    if (sky.kind === 'day' || sky.kind === 'dawn') for (const c of sc.clouds) {
      const cx = wv.x + ((c.x + t * c.sp) % (wv.w + 40)) - 20, cy = wv.y + c.y;
      g.fillStyle = sky.kind === 'day' ? '#ffffff' : '#ffd8cc';
      g.fillRect(Math.round(cx), Math.round(cy), Math.round(c.w), 3); g.fillRect(Math.round(cx + 3), Math.round(cy - 2), Math.round(c.w * 0.5), 2);
    }
    if (of.view === 'city') for (const b of sc.city) {
      const bx = wv.x + b.x, by = wv.y + wv.h - b.h;
      g.fillStyle = sky.city; g.fillRect(bx, by, b.w, b.h);
      if (sky.lit > 0) {
        const r2 = rng(b.seed * 1e9);
        for (let yy = by + 2; yy < wv.y + wv.h - 1; yy += 3) for (let xx = bx + 1; xx < bx + b.w - 1; xx += 2) if (r2() < sky.lit) { g.fillStyle = r2() < 0.2 ? '#9fe3ff' : '#ffd36b'; g.fillRect(xx, yy, 1, 1); }
      }
    }
    else this._outside(g, sc, sky, t, of.view);
    }
    g.restore();
    // window frames
    g.fillStyle = WC[3];
    for (const p of sc.panes) { g.fillRect(p.x - 2, p.y - 2, p.w + 4, 2); g.fillRect(p.x - 2, p.y + p.h, p.w + 4, 2); g.fillRect(p.x - 2, p.y, 2, p.h); g.fillRect(p.x + p.w, p.y, 2, p.h); g.fillRect(p.x, p.y + Math.round(p.h * 0.55), p.w, 1); }
    g.fillStyle = WC[4]; g.fillRect(wv.x - 2, wv.y + wv.h + 2, wv.w + 4, 2);

    // a sign over the windows
    if (sc.signBox) {
      const b = sc.signBox;
      g.fillStyle = '#1d2030'; g.fillRect(b.x, sc.ceil + 1, b.w, 7);
      g.fillStyle = '#3a3e52'; g.fillRect(b.x, sc.ceil + 1, b.w, 1);
      text3x5(g, of.sign, b.x + 3, sc.ceil + 2, '#ffd23f');
      glows.push([b.x + b.w / 2, sc.ceil + 4, '#ffd23f', 24, 0.12]);
    }

    // the wall: clock, whiteboard, calendar
    this._wall(g, sc, clock, t, sky, of.decor);

    // the floor, and a rug under the desks
    this._floor(g, sc, of.floor);
    g.fillStyle = WC[5]; g.fillRect(0, sc.base - 3, W, 3);
    g.fillStyle = '#7d6a52'; g.fillRect(0, sc.base, W, 1);
    const rug = RUGS[of.rug];
    if (sc.desks.length && rug) {
      const rx0 = Math.min(...sc.desks.map((d) => d.x)) - 8, rx1 = Math.max(...sc.desks.map((d) => d.x)) + 52;
      const ry0 = Math.min(...sc.desks.map((d) => d.top)) + 10, ry1 = H - 2;
      g.fillStyle = rug[0]; g.fillRect(rx0, ry0, rx1 - rx0, ry1 - ry0);
      g.fillStyle = rug[1]; g.fillRect(rx0 + 2, ry0 + 2, rx1 - rx0 - 4, ry1 - ry0 - 4);
      g.fillStyle = rug[0]; for (let x = rx0 + 6; x < rx1 - 6; x += 6) for (let y = ry0 + 5; y < ry1 - 3; y += 6) if ((x + y) % 12 === 0) g.fillRect(x, y, 1, 1);
      g.fillStyle = rug[2]; g.fillRect(rx0 + 4, ry0 + 4, rx1 - rx0 - 8, 1); g.fillRect(rx0 + 4, ry1 - 5, rx1 - rx0 - 8, 1);
    }
    // a big plant in the corner
    if (W > 240 && of.decor.plant) { const px = W - 16, py = sc.base + 8; g.fillStyle = '#d98b5a'; g.fillRect(px, py, 9, 8); g.fillStyle = '#b8703f'; g.fillRect(px, py, 9, 1); g.fillStyle = '#2f9e6a'; for (let k = 0; k < 7; k++) g.fillRect(px - 2 + k * 2, py - 6 - ((k * 5) % 7), 2, 7 + ((k * 5) % 7) - 1); g.fillStyle = '#5ec98a'; g.fillRect(px + 3, py - 12, 2, 3); }

    // desks
    const paperWaiting = this.data.paperWaiting;
    const helpLines = [];
    for (const d of sc.desks) this._desk(g, d, t, glows, paperWaiting);

    // help: a dotted arc from whoever can help to whoever is stuck
    for (const hp of this.data.helps || []) {
      const a = sc.desks.find((k) => k.m.id === hp.from), b = sc.desks.find((k) => k.m.id === hp.to);
      if (!a || !b) continue;
      const x0 = a.px + 6, y0 = a.top - 14, x1 = b.px + 6, y1 = b.top - 14;
      const lift = 14 + Math.abs(x1 - x0) * 0.15;
      const col = hp.kind === 'offer' ? '#4fe0b0' : '#ffd23f';
      const steps = Math.max(12, Math.round(Math.abs(x1 - x0) / 2));
      for (let i = 0; i <= steps; i++) {
        if (((i + Math.floor(t * 6)) % 3) === 0) continue;
        const u = i / steps, x = x0 + (x1 - x0) * u, y = y0 + (y1 - y0) * u - Math.sin(u * Math.PI) * lift;
        g.fillStyle = col; g.fillRect(Math.round(x), Math.round(y), 1, 1);
      }
      helpLines.push({ x: (x0 + x1) / 2, y: Math.min(y0, y1) - lift, col });
    }

    // Copy the cat walks the floor
    if (of.decor.cat) this._cat(g, sc, t, paperWaiting);

    // confetti from shipped desks
    const now = performance.now() / 1000;
    this.bursts = this.bursts.filter((b) => now - b.t0 < b.life);
    for (const b of this.bursts) { const a = now - b.t0; g.fillStyle = b.c; g.fillRect(Math.round(b.x + b.vx * a), Math.round(b.y + b.vy * a + 34 * a * a), 1, 1); }

    // evening and night: the room gets dark, except the windows
    if (sky.ambient < 1) {
      g.save();
      g.beginPath(); g.rect(0, 0, W, H); for (const p of sc.panes) g.rect(p.x, p.y, p.w, p.h);
      g.fillStyle = `rgba(14,16,40,${(1 - sky.ambient) * 0.68})`;
      g.fill('evenodd');
      g.restore();
    }

    // onto the real canvas, scaled by a whole number
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.imageSmoothingEnabled = false;
    const ox = Math.round((devW - W * s) / 2), oy = Math.round((devH - H * s) / 2);
    ctx.fillStyle = '#2a2d3d'; ctx.fillRect(0, 0, devW, devH);
    ctx.drawImage(this.px, 0, 0, W, H, ox, oy, W * s, H * s);
    ctx.globalCompositeOperation = 'lighter';
    const night = 1 - sky.ambient;
    for (const [x, y, c, size, a] of glows) {
      const k = clamp(a * (0.45 + night), 0, 1);
      if (k < 0.02) continue;
      ctx.globalAlpha = k;
      const z = size * s;
      ctx.drawImage(glowSprite(c), ox + x * s - z / 2, oy + y * s - z / 2, z, z);
    }
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
    ctx.restore();
    sc.ox = ox; sc.oy = oy; sc.helpLines = helpLines;
  }

  _wall(g, sc, clock, t, sky, decor = OFFICE_DEFAULT.decor) {
    const x = sc.wall.x, w = sc.wall.w;
    // clock, with the team's real time
    const cx = w >= 40 ? x + 10 : x + Math.round(w / 2), cy = sc.winTop + 9;
    if (decor.clock) {
    for (let yy = -7; yy <= 7; yy++) for (let xx = -7; xx <= 7; xx++) {
      const d = xx * xx + yy * yy;
      if (d <= 49) { g.fillStyle = d > 36 ? '#3a3f55' : '#fffaf0'; g.fillRect(cx + xx, cy + yy, 1, 1); }
    }
    g.fillStyle = '#c9c0ae'; for (let k = 0; k < 12; k++) { const a = (k / 12) * Math.PI * 2; g.fillRect(Math.round(cx + Math.sin(a) * 5), Math.round(cy - Math.cos(a) * 5), 1, 1); }
    const line = (ang, len, col) => { g.fillStyle = col; for (let i = 0; i <= len; i++) g.fillRect(Math.round(cx + Math.sin(ang) * i), Math.round(cy - Math.cos(ang) * i), 1, 1); };
    line(((clock.h % 12) + clock.m / 60) / 12 * Math.PI * 2, 3, '#1d2030');
    line((clock.m / 60) * Math.PI * 2, 5, '#1d2030');
    g.fillStyle = '#ff5d6c'; g.fillRect(cx, cy, 1, 1);
    }
    if (w < 40) return;
    // whiteboard: what shipped today, in tally marks
    const bx = x + 2, by = cy + 13, bw = w - 4, bh = 30;
    if (decor.board) {
    g.fillStyle = '#9aa0ad'; g.fillRect(bx - 1, by - 1, bw + 2, bh + 2);
    g.fillStyle = '#f7f7f2'; g.fillRect(bx, by, bw, bh);
    const ring = this.bell && performance.now() / 1000 - this.bell < 1.2;
    text3x5(g, bw >= 52 ? 'DONE TODAY' : 'DONE', bx + 3, by + 3, '#3a3f55');
    g.fillStyle = ring && Math.floor(t * 12) % 2 ? '#ffd23f' : '#c9a43a';
    g.fillRect(bx + bw - 6, by + 3, 3, 3); g.fillRect(bx + bw - 7, by + 5, 5, 1);
    const n = this.data.shippedToday || 0;
    let tx = bx + 3, ty = by + 11;
    if (n > 20) text3x5(g, String(n), bx + 3, ty + 2, '#2f9e6a');
    else for (let i = 0; i < n; i++) {
      const k = i % 5;
      g.fillStyle = i % 10 < 5 ? '#2f9e6a' : '#ff6f61';
      if (k < 4) g.fillRect(tx + k * 2, ty, 1, 6);
      else for (let j = 0; j < 8; j++) g.fillRect(tx - 1 + j, ty + 5 - Math.floor(j * 0.75), 1, 1);
      if (k === 4) { tx += 11; if (tx > bx + bw - 10) { tx = bx + 3; ty += 9; } }
    }
    if (n === 0) text3x5(g, 'NONE YET', bx + 3, ty + 2, '#c0c4cc');
    g.fillStyle = '#c9c0ae'; g.fillRect(bx + 2, by + bh, bw - 4, 2);
    g.fillStyle = '#ff5d6c'; g.fillRect(bx + 6, by + bh - 1, 4, 1); g.fillStyle = '#3a6cd6'; g.fillRect(bx + 12, by + bh - 1, 4, 1);
    }
    // the calendar, next to the clock
    if (!decor.calendar) return;
    const kx = x + w - 19, ky = sc.winTop + 1;
    g.fillStyle = '#ffffff'; g.fillRect(kx, ky, 18, 16);
    g.fillStyle = '#ff5d6c'; g.fillRect(kx, ky, 18, 6);
    text3x5(g, clock.month.slice(0, 3), kx + 3, ky + 1, '#ffffff');
    text3x5(g, String(clock.day), kx + (clock.day > 9 ? 5 : 7), ky + 9, '#1d2030');
  }

  // what's outside, when it isn't the city
  _outside(g, sc, sky, t, view) {
    const wv = sc.win, k = sky.kind;
    const pal = {
      hills: { day: ['#8fc29a', '#5a9e68', '#3f8150'], dawn: ['#8c7d9e', '#5e6a7a', '#465563'], dusk: ['#6f5f86', '#4b4f6b', '#383d56'], night: ['#1e2b40', '#16202f', '#101826'] },
      forest: { day: ['#4f8d6a', '#2f6a4a'], dawn: ['#5a5878', '#3a4256'], dusk: ['#45406a', '#2b2f4a'], night: ['#132036', '#0b1424'] },
      sea: { day: ['#3f86c6', '#8cc6f5', '#2c6aa3'], dawn: ['#6b6a9a', '#ffb27a', '#565783'], dusk: ['#5b4f86', '#ff9f6a', '#463d6e'], night: ['#0f1a3a', '#3b4a7a', '#0a1230'] },
    }[view][k];
    if (view === 'hills') {
      for (let layer = 0; layer < 3; layer++) {
        g.fillStyle = pal[layer];
        for (let x = 0; x < wv.w; x++) {
          const h = Math.round(wv.h * (0.22 + layer * -0.05 + 0.1 * (layer + 1) / 3) + Math.sin(x / (26 - layer * 6) + layer * 2.1) * (5 - layer) + Math.sin(x / 9 + layer) * 1.5);
          const top = wv.y + wv.h - Math.max(2, h + (2 - layer) * 6);
          g.fillRect(wv.x + x, top, 1, wv.y + wv.h - top);
        }
      }
      // a few trees on the near hill
      g.fillStyle = k === 'day' ? '#2f6a40' : pal[2];
      for (let x = 7; x < wv.w; x += 23) { const base = wv.y + wv.h - 5 - Math.round(Math.sin(x / 14) * 2); g.fillRect(wv.x + x, base - 4, 3, 4); g.fillRect(wv.x + x + 1, base - 6, 1, 2); }
    } else if (view === 'forest') {
      for (let layer = 0; layer < 2; layer++) {
        g.fillStyle = pal[layer];
        for (let x = -4 + layer * 3; x < wv.w + 4; x += 7) {
          const h = 10 + ((x * 13 + layer * 7) % 12) + layer * -3 + Math.round(wv.h * 0.15);
          const baseY = wv.y + wv.h - layer * 0;
          for (let r = 0; r < h; r++) { const half = Math.floor((r / h) * 4) + 1; g.fillRect(wv.x + x - half + 2, baseY - h + r, half * 2, 1); }
        }
      }
    } else if (view === 'sea') {
      const hz = wv.y + Math.round(wv.h * 0.58);
      g.fillStyle = pal[0]; g.fillRect(wv.x, hz, wv.w, wv.y + wv.h - hz);
      g.fillStyle = pal[2]; g.fillRect(wv.x, hz, wv.w, 1);
      for (let y = hz + 3; y < wv.y + wv.h; y += 3) {
        const off = Math.floor(t * (2 + (y % 5))) % 14;
        g.fillStyle = pal[1];
        for (let x = -off; x < wv.w; x += 14) g.fillRect(wv.x + x + ((y * 5) % 7), y, 3 + ((y >> 1) % 3), 1);
      }
      // a little boat
      const bx = wv.x + ((Math.floor(t * 2) % (wv.w + 30)) - 15), by = hz - 3;
      g.fillStyle = k === 'night' ? '#3b4a7a' : '#f4efe4'; g.fillRect(bx, by - 4, 1, 4); g.fillRect(bx + 1, by - 3, 3, 3);
      g.fillStyle = k === 'night' ? '#1a2244' : '#7c5236'; g.fillRect(bx - 2, by, 8, 2);
    }
  }

  _blinds(g, sc, sky) {
    const light = sky.ambient >= 0.9;
    for (const p of sc.panes) {
      for (let y = 0; y < p.h; y++) {
        g.fillStyle = y % 3 === 2 ? (light ? '#cbc3b2' : '#3a3d52') : (light ? '#eee8db' : '#555a72');
        g.fillRect(p.x, p.y + y, p.w, 1);
      }
      g.fillStyle = light ? '#b5ab96' : '#2a2d3d'; g.fillRect(p.x + Math.round(p.w * 0.8), p.y, 1, Math.round(p.h * 0.7));
    }
  }

  _floor(g, sc, kind) {
    const { W, H } = sc, y0 = sc.base;
    if (kind === 'tile') {
      for (let y = y0; y < H; y += 5) for (let x = (Math.floor((y - y0) / 5) % 2) * 5; x < W; x += 10) { g.fillStyle = '#d9d6cf'; g.fillRect(x, y, 5, 5); g.fillStyle = '#c8c4ba'; g.fillRect(x + 5, y, 5, 5); }
      g.fillStyle = '#b8b3a8'; for (let y = y0; y < H; y += 5) g.fillRect(0, y, W, 1);
      return;
    }
    if (kind === 'carpet') {
      g.fillStyle = '#5d6273'; g.fillRect(0, y0, W, H - y0);
      for (let y = y0; y < H; y++) for (let x = 0; x < W; x++) if (bayer(x, y) < 0.12) { g.fillStyle = '#545969'; g.fillRect(x, y, 1, 1); }
      return;
    }
    if (kind === 'concrete') {
      g.fillStyle = '#a9a8a3'; g.fillRect(0, y0, W, H - y0);
      const R = rng('concrete' + W);
      for (let i = 0; i < (W * (H - y0)) / 18; i++) { g.fillStyle = R() < 0.5 ? '#9c9b96' : '#b6b5b0'; g.fillRect(Math.floor(R() * W), y0 + Math.floor(R() * (H - y0)), 1, 1); }
      g.fillStyle = '#95948f'; for (let x = 60; x < W; x += 80) g.fillRect(x, y0, 1, H - y0);
      return;
    }
    const dark = kind === 'dark';
    g.fillStyle = dark ? '#6e4a30' : '#a77a50'; g.fillRect(0, y0, W, H - y0);
    for (let y = y0 + 3; y < H; y += 4) { g.fillStyle = dark ? '#5e3e27' : '#97693f'; g.fillRect(0, y, W, 1); }
    const R2 = rng('boards' + W);
    for (let y = y0; y < H; y += 4) for (let x = Math.floor(R2() * 60); x < W; x += 50 + Math.floor(R2() * 40)) { g.fillStyle = dark ? '#4f331f' : '#8b5f39'; g.fillRect(x, y, 1, 3); }
  }

  _desk(g, d, t, glows, paperWaiting) {
    const { m, x, top } = d;
    const R = rng(d.seed);
    const st = m.status || 'away';
    const look = m.look || {};
    if (m.bot) {
      // the deploy box: a little server that sits at its own desk and reports in
      g.fillStyle = '#23263a'; g.fillRect(x + 5, top - 17, 15, 17);
      g.fillStyle = '#34395a'; g.fillRect(x + 5, top - 17, 15, 1); g.fillRect(x + 5, top - 17, 1, 17);
      for (let r = 0; r < 3; r++) {
        const ry = top - 15 + r * 5;
        g.fillStyle = '#1a1c2a'; g.fillRect(x + 7, ry, 11, 3);
        const led = st === 'stuck' ? (Math.sin(t * 6 + r) > 0 || this.still ? '#ff5d6c' : '#5a2a32')
          : (Math.sin(t * (2 + r) + d.seed + r * 2) > -0.2 || this.still ? '#5ee6a0' : '#24533f');
        g.fillStyle = led; g.fillRect(x + 8, ry + 1, 1, 1);
        g.fillStyle = m.bot === 'github' ? '#b9a6ff' : '#32c3b4'; g.fillRect(x + 11, ry + 1, 5, 1);
      }
      if (st === 'stuck') {
        const bx = x + 17, by = top - 27;
        g.fillStyle = '#ffffff'; g.fillRect(bx, by, 9, 8); g.fillRect(bx + 1, by + 8, 2, 1);
        if (this.still || Math.sin(t * 3) > -0.6) { g.fillStyle = '#ff5d6c'; g.fillRect(bx + 4, by + 1, 1, 4); g.fillRect(bx + 4, by + 6, 1, 1); }
      }
    } else {
    // chair behind
    g.fillStyle = '#2b2f45'; g.fillRect(x + 5, top - 10, 14, 10);
    g.fillStyle = '#3d4260'; g.fillRect(x + 6, top - 10, 12, 1);
    }
    if (m.bot) { /* drawn above */ } else if (st === 'away') {
      // a jacket on the chair, and nobody home
      g.fillStyle = personInk(look).T; g.fillRect(x + 7, top - 9, 10, 6); g.fillRect(x + 6, top - 9, 2, 8); g.fillRect(x + 16, top - 9, 2, 8);
    } else {
      const blink = Math.sin(t * 0.9 + d.seed) > 0.97;
      const bob = st === 'focused' && !this.still && Math.sin(t * 9 + d.seed) > 0.6 ? 1 : 0;
      const grid = personGrid(look, st, blink);
      drawGrid(g, grid, st === 'free' ? personInkFree(look) : personInk(look), d.px, top - 14 + bob);
      if (st === 'free' && !this.still) {
        for (let k = 0; k < 3; k++) { const a = (t * 0.7 + k / 3) % 1; if (a < 0.8) { g.fillStyle = 'rgba(255,255,255,0.75)'; g.fillRect(d.px + 9 + Math.round(Math.sin(a * 6 + k)), top - 4 - Math.round(a * 7), 1, 1); } }
      }
      if (st === 'stuck') {
        const bx = d.px + 12, by = top - 27;
        const on = this.still || Math.sin(t * 3) > -0.6;
        g.fillStyle = '#ffffff'; g.fillRect(bx, by, 9, 8); g.fillRect(bx + 1, by + 8, 2, 1); g.fillRect(bx + 1, by + 9, 1, 1);
        g.fillStyle = '#c9d0de'; g.fillRect(bx, by + 7, 9, 1);
        if (on) { g.fillStyle = '#ff5d6c'; g.fillRect(bx + 3, by + 1, 3, 1); g.fillRect(bx + 5, by + 2, 1, 2); g.fillRect(bx + 4, by + 3, 1, 1); g.fillRect(bx + 4, by + 5, 1, 1); }
      }
    }
    // the monitor (from the back), keyboard light on the face when it's on
    const on = st !== 'away';
    g.fillStyle = '#3a3f55'; g.fillRect(x + 22, top - 11, 15, 10);
    g.fillStyle = '#4a5070'; g.fillRect(x + 22, top - 11, 15, 1);
    g.fillStyle = on ? '#9fe3ff' : '#2a2d3d'; g.fillRect(x + 29, top - 7, 1, 1);
    g.fillStyle = '#2a2d3d'; g.fillRect(x + 28, top - 1, 3, 1);
    if (on) glows.push([x + 22, top - 7, '#9fe3ff', 18, 0.18]);
    // desk lamp, the colour of their status
    const lamp = LAMP[st];
    g.fillStyle = '#2a2d3d'; g.fillRect(x + 1, top - 1, 4, 1); g.fillRect(x + 2, top - 6, 1, 5); g.fillRect(x + 3, top - 8, 1, 2);
    g.fillStyle = lamp || '#555a70'; g.fillRect(x + 3, top - 9, 4, 2); g.fillRect(x + 4, top - 7, 3, 1);
    if (lamp) {
      const flick = st === 'stuck' && !this.still ? 0.75 + 0.25 * Math.sin(t * 5) : 1;
      glows.push([x + 6, top - 5, lamp, st === 'stuck' ? 34 : 30, 0.55 * flick]);
      g.fillStyle = lamp; g.globalAlpha = 0.18; g.fillRect(x + 3, top - 6, 8, 5); g.globalAlpha = 1;
    }
    // their thing on the desk
    if (!m.bot) (ITEM_DRAW[look.item] || ITEM_DRAW.none)(g, x + 37, top);
    // the morning paper, folded on the desk
    if (paperWaiting && on) { g.fillStyle = '#f4efe4'; g.fillRect(x + 14, top - 1, 7, 2); g.fillStyle = '#9aa0ad'; g.fillRect(x + 15, top - 1, 5, 1); }
    // the desk itself
    g.fillStyle = '#c08a5a'; g.fillRect(x, top, 44, 1);
    g.fillStyle = '#9a6a44'; g.fillRect(x, top + 1, 44, 2);
    g.fillStyle = '#7c5236'; g.fillRect(x + 2, top + 3, 40, 12);
    g.fillStyle = '#6b4429'; g.fillRect(x + 2, top + 3, 40, 1); g.fillRect(x + 21, top + 4, 1, 11);
    g.fillStyle = '#c9a43a'; g.fillRect(x + 10, top + 8, 3, 1); g.fillRect(x + 31, top + 8, 3, 1);
    g.fillStyle = '#5a3a22'; g.fillRect(x + 2, top + 15, 2, 3); g.fillRect(x + 40, top + 15, 2, 3);
    if (m.you) { g.fillStyle = '#ffd23f'; g.fillRect(x + 2, top + 13, 40, 1); }
    d.rect = { x, y: top - 28, w: 44, h: 46 };
  }

  _cat(g, sc, t, paper) {
    const span = sc.W + 40;
    const speed = 7;
    const u = (t * speed) % (span * 2);
    const right = u < span;
    const x = Math.round(right ? u - 20 : span * 2 - u - 20);
    const y = sc.H - 11;
    const frame = this.still ? CAT.a : Math.floor(t * 5) % 2 ? CAT.a : CAT.b;
    drawGrid(g, frame, CAT.ink, x, y, !right);
    if (paper) {
      g.fillStyle = '#f4f0e6';
      const px = right ? x + 18 : x - 4;
      g.fillRect(px, y + 3, 5, 2); g.fillStyle = '#9aa0ad'; g.fillRect(px + 1, y + 3, 3, 1);
    }
  }

  // ---------- pointing ----------
  _point(e, click) {
    const sc = this.scene; if (!sc) return;
    const r = this.cv.getBoundingClientRect();
    const k = this.cv.width / r.width;
    const lx = ((e.clientX - r.left) * k - sc.ox) / sc.s, ly = ((e.clientY - r.top) * k - sc.oy) / sc.s;
    let hit = null;
    for (const d of sc.desks) if (d.rect && lx >= d.rect.x && lx < d.rect.x + d.rect.w && ly >= d.rect.y && ly < d.rect.y + d.rect.h) hit = d;
    this.cv.style.cursor = hit ? 'pointer' : '';
    if (click) { if (hit && this.opts.onClick) this.opts.onClick(hit.m); return; }
    if ((hit && hit.m.id) !== (this.hover && this.hover.m.id)) {
      this.hover = hit;
      this.opts.onHover && this.opts.onHover(hit ? { m: hit.m, ...this.deskRect(hit.m.id) } : null);
    }
  }

  // where a desk is, in CSS pixels inside the canvas
  deskRect(id) {
    const sc = this.scene; if (!sc) return null;
    const d = sc.desks.find((k) => k.m.id === id); if (!d) return null;
    const k = this.cv.getBoundingClientRect().width / this.cv.width;
    return { x: (sc.ox + d.x * sc.s) * k, y: (sc.oy + (d.top - 28) * sc.s) * k, w: 44 * sc.s * k, h: 46 * sc.s * k, bottom: (sc.oy + (d.top + 18) * sc.s) * k, plate: (sc.oy + (d.top + 9) * sc.s) * k };
  }
  deskRects() { return this.scene ? this.scene.desks.map((d) => ({ id: d.m.id, ...this.deskRect(d.m.id) })) : []; }

  snapshot(w, h, t = 5) {
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const keep = this.scene; this.scene = null;
    this.render(c.getContext('2d'), w, h, t);
    this.scene = keep;
    return c;
  }
}
