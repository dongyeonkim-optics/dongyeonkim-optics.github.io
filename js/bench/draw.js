// The whole scene as a pure function of u (viewport heights scrolled). No DOM here: it paints
// through a small painter, so the canvas and the still SVGs are the same drawing.
import { TRACE } from './data.js';
import { PHASE, countAt, sampleAt, POINTS, FIT, LAB, slopeFor, ringLevel } from './model.js';

export const LENGTH = 9;
export const WINDOWS = {
  bench: [2.3, 2.5, 3.2, 3.42],
  pump: [3.7, 3.9, 4.45, 4.62],
  valve: [4.62, 4.8, 5.95, 6.15],
  fit: [6.35, 6.55, 6.9, 7.05],
  why: [7.05, 7.2, 7.65, 7.8],
};
export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const ss = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const mix = (a, b, t) => a + (b - a) * t;
const mixC = (a, b, t) => a.map((v, i) => mix(v, b[i], t));
export const visibility = (u, [a, b, c, d]) => ss(a, b, u) * (1 - ss(c, d, u));
export const isTall = (W, H) => W / H < 0.85;
export const isShort = (W, H) => H < 520 && !isTall(W, H); // a phone held sideways
const textSize = (W, H) => (isTall(W, H) ? 14 : isShort(W, H) ? 14 : clamp(H * 0.021, 15, 20));

const BLACK = [0, 0, 0], PAPER = [236, 235, 229], INK = [236, 231, 220], DIM = [154, 149, 138];
const RED = [214, 40, 30], HOT = [250, 92, 70]; // 632.8 nm, kept deep
const SOFT = [[2.6, 0.05], [1.7, 0.1], [1.05, 0.22], [0.55, 0.5]]; // [width, alpha]
const frac = (v) => v - Math.floor(v);
const circle = (x, y, r, n = 48) => Array.from({ length: n }, (_, i) => {
  const t = (i / n) * Math.PI * 2;
  return [x + r * Math.cos(t), y + r * Math.sin(t)];
});
const rect = (p, x, y, w, h, fill, a = 1, add = false) => p.poly([[x, y], [x + w, y], [x + w, y + h], [x, y + h]], fill, a, add);
const rad = (d) => (d * Math.PI) / 180;
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

// The bench in world units, from the report's setup figure. x along the laser beam, z toward the viewer, y up.
const TABLE = -1.45;
const IRIS1 = [0.95, 0, 0], LENS = [2.15, 0, 0], BS = [4.4, 0, 0];
const CELL0 = [5.45, 0, 0], CELL1 = [7.85, 0, 0], M1 = [8.85, 0, 0];
const M2 = [4.4, 0, -2.7], IRIS2 = [4.4, 0, 1.6], DET = [4.4, 0, 2.75], PUMP = [7.3, 0, -2.45];
const at = (p, x = 0, y = 0, z = 0) => [p[0] + x, p[1] + y, p[2] + z];

/** Camera: head-on into the laser at first, then three quarters from above. */
function camera(u, W, H, pointer) {
  const tall = isTall(W, H);
  const m = ss(1.2, 2.25, u);
  const end = tall ? { az: rad(9), el: rad(60) } : { az: rad(74), el: rad(45) };
  const lean = m * (1 - ss(3.35, 3.6, u));
  const az = end.az * ss(1.15, 2.15, u) + rad(4) * pointer[0] * lean;
  const el = end.el * ss(1.3, 2.25, u) - rad(2.5) * pointer[1] * lean;
  const basis = (a, e) => ({
    r: [Math.sin(a), 0, -Math.cos(a)],
    u: [-Math.sin(e) * Math.cos(a), Math.cos(e), -Math.sin(e) * Math.sin(a)],
    d: [Math.cos(e) * Math.cos(a), Math.sin(e), Math.cos(e) * Math.sin(a)], // toward the eye
  });
  const flat = (p, b) => [dot(p, b.r), -dot(p, b.u)];
  const b1 = basis(end.az, end.el);
  const keys = [[-3.1, 0.5, 0], [-3.1, TABLE, 0], at(M1, 0.4, 0.8), at(M1, 0.4, TABLE), at(M2, 0, 0.85), at(M2, -0.8, TABLE),
    at(DET, 0, 0.3, 0.4), at(DET, 0, TABLE, 0.6), at(PUMP, 0.8, 1.45), at(IRIS1, 0, 0.9)].map((p) => flat(p, b1));
  const xs = keys.map((p) => p[0]), ys = keys.map((p) => p[1]);
  const box = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
  const area = tall ? [16, H * 0.035, W - 16, H * 0.665] : [W * 0.05, H * 0.04, W * 0.95, H * (isShort(W, H) ? 0.6 : 0.72)];
  const z1 = Math.min((area[2] - area[0]) / (box[2] - box[0]), (area[3] - area[1]) / (box[3] - box[1]));
  const a1 = [(area[0] + area[2]) / 2 - (z1 * (box[0] + box[2])) / 2, (area[1] + area[3]) / 2 - (z1 * (box[1] + box[3])) / 2];
  const z0 = Math.min(W, H) * 0.55;
  const zoom = Math.exp(mix(Math.log(z0), Math.log(z1), m));
  const anchor = [mix(W / 2, a1[0], m), mix(H / 2, a1[1], m)];
  const b = basis(az, el);
  const pt = (p) => {
    const persp = 1 + (dot([p[0] - 4 * m, p[1], p[2]], b.d) / 55) * m;
    const [x, y] = flat(p, b);
    return [anchor[0] + zoom * x * persp, anchor[1] + zoom * y * persp];
  };
  return { pt, zoom, z0, z1, m, tall, d: b.d };
}

// --- small solids ---
const disc = (c, axis, r, n = 40) => Array.from({ length: n }, (_, i) => {
  const t = (i / n) * Math.PI * 2, a = r * Math.cos(t), b = r * Math.sin(t);
  return axis === 0 ? at(c, 0, b, a) : axis === 1 ? at(c, a, 0, b) : at(c, a, b, 0);
});
function hull(points) {
  const s = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const half = (list) => {
    const h = [];
    for (const p of list) {
      while (h.length > 1 && (h.at(-1)[0] - h.at(-2)[0]) * (p[1] - h.at(-2)[1]) - (h.at(-1)[1] - h.at(-2)[1]) * (p[0] - h.at(-2)[0]) <= 0) h.pop();
      h.push(p);
    }
    h.pop();
    return h;
  };
  return [...half(s), ...half(s.reverse())];
}
const shade = (col, k) => col.map((v) => clamp(v * k, 0, 255));
/** Cylinder along a world axis, lit from above. */
function cylinder(p, cam, a, b, axis, r, col, alpha = 1) {
  const A = disc(a, axis, r).map(cam.pt), B = disc(b, axis, r).map(cam.pt);
  const all = hull([...A, ...B]);
  const s = cam.pt(a), e = cam.pt(b);
  let nx = -(e[1] - s[1]), ny = e[0] - s[0];
  let len = Math.hypot(nx, ny);
  if (len < 1e-3) { nx = 0; ny = 1; len = 1; }
  nx /= len; ny /= len;
  if (ny > 0) { nx = -nx; ny = -ny; }
  const R = r * cam.zoom, mid = [(s[0] + e[0]) / 2, (s[1] + e[1]) / 2];
  p.poly(all, { line: [mid[0] + nx * R, mid[1] + ny * R, mid[0] - nx * R, mid[1] - ny * R], stops: [[0, shade(col, 1.15), 1], [0.25, shade(col, 1.6), 1], [0.6, col, 1], [1, shade(col, 0.35), 1]] }, alpha);
  const cap = dot([axis === 0 ? 1 : 0, axis === 1 ? 1 : 0, axis === 2 ? 1 : 0], cam.d) > 0 ? B : A;
  p.poly(cap, shade(col, 0.8), alpha);
  p.line(cap, shade(col, 1.9), 1, alpha * 0.7, false, true);
}
/** A box seen from anywhere: only the faces turned to the eye. */
function box(p, cam, c, [w, h, d], col, alpha = 1) {
  const v = (i, j, k) => cam.pt(at(c, (i * w) / 2, (j * h) / 2, (k * d) / 2));
  const faces = [
    [[1, 0, 0], [v(1, 1, 1), v(1, 1, -1), v(1, -1, -1), v(1, -1, 1)], 0.62], [[-1, 0, 0], [v(-1, 1, -1), v(-1, 1, 1), v(-1, -1, 1), v(-1, -1, -1)], 0.62],
    [[0, 1, 0], [v(-1, 1, -1), v(1, 1, -1), v(1, 1, 1), v(-1, 1, 1)], 1.35], [[0, 0, 1], [v(-1, 1, 1), v(1, 1, 1), v(1, -1, 1), v(-1, -1, 1)], 0.95],
    [[0, 0, -1], [v(1, 1, -1), v(-1, 1, -1), v(-1, -1, -1), v(1, -1, -1)], 0.95],
  ];
  for (const [n, q, k] of faces) if (dot(n, cam.d) > 0.001) {
    p.poly(q, shade(col, k), alpha);
    p.line(q, shade(col, k * 1.7), 1, alpha * 0.5, false, true);
  }
}

// --- the bench ---
function bench(p, u, W, H, pointer) {
  const cam = camera(u, W, H, pointer);
  const { pt, zoom, m, tall } = cam;
  const show = ss(1.66, 2.02, u); // only once the view has turned far enough that parts stand apart
  const size = isShort(W, H) ? 11 : textSize(W, H);
  const steel = [62, 60, 56], black = [40, 39, 37];

  // Optical table: tapped holes.
  if (show > 0) for (let x = -3.4; x <= 9.6; x += 0.6) for (let z = -3.6; z <= 3.2; z += 0.6) {
    const c = pt([x, TABLE, z]);
    if (c[0] < -5 || c[0] > W + 5 || c[1] < -5 || c[1] > H + 5) continue;
    const far = clamp(1 - Math.hypot((x - 3.6) / 8, z / 4.6));
    p.poly(circle(c[0], c[1], clamp(zoom * 0.022, 1, 3), 5), INK, 0.32 * far * show);
  }

  const post = (c, drop) => {
    cylinder(p, cam, [c[0], TABLE, c[2]], [c[0], TABLE + 0.08, c[2]], 1, 0.3, [58, 56, 52], show);
    cylinder(p, cam, [c[0], TABLE + 0.08, c[2]], [c[0], -drop, c[2]], 1, 0.07, [104, 100, 92], show);
  };
  const iris = (c, axis, a) => {
    cylinder(p, cam, at(c, axis === 0 ? -0.07 : 0, 0, axis === 2 ? -0.07 : 0), at(c, axis === 0 ? 0.07 : 0, 0, axis === 2 ? 0.07 : 0), axis, 0.46, black, a);
    p.poly(disc(at(c, axis === 0 ? 0.08 : 0, 0, axis === 2 ? 0.08 : 0), axis, 0.2).map(pt), [6, 6, 6], a);
    p.line(disc(at(c, axis === 0 ? 0.08 : 0, 0, axis === 2 ? 0.08 : 0), axis, 0.2).map(pt), [150, 146, 136], 1, 0.8 * a, false, true);
  };
  const mirror = (c, axis, sign) => {
    const back = (k, y = 0, s = 0) => at(c, axis === 0 ? sign * k : s, y, axis === 2 ? sign * k : s);
    post(back(0.2), 0.62);
    box(p, cam, back(0.24), axis === 0 ? [0.22, 1.2, 1.2] : [1.2, 1.2, 0.22], black, show);
    for (const [y, s] of [[0.42, 0.42], [-0.42, -0.42]]) cylinder(p, cam, back(0.34, y, s), back(0.62, y, s), axis, 0.1, [120, 114, 100], show);
    const face = disc(back(0.1), axis, 0.46);
    if ((axis === 0 ? -sign * cam.d[0] : -sign * cam.d[2]) > -0.15) {
      const q = face.map(pt), top = pt(back(0.1, 0.46)), bottom = pt(back(0.1, -0.46));
      p.poly(q, { line: [...top, ...bottom], stops: [[0, [196, 204, 210], 1], [0.4, [92, 100, 108], 1], [0.62, [168, 176, 184], 1], [1, [54, 58, 62], 1]] }, show);
    } else cylinder(p, cam, back(0.06), back(0.14), axis, 0.48, steel, show);
    p.line(face.map(pt), [214, 214, 208], 1.2, 0.8 * show, false, true);
  };

  // Laser: a long tube ending at the origin. Its front face is the first thing seen.
  const laserA = ss(1.02, 1.4, u);
  if (show > 0) { post([-2.5, 0, 0], 0.4); post([-0.7, 0, 0], 0.4); }
  cylinder(p, cam, [-3.1, 0, 0], [0, 0, 0], 0, 0.4, [54, 50, 56], laserA);
  cylinder(p, cam, [-0.16, 0, 0], [0.04, 0, 0], 0, 0.43, [88, 84, 80], laserA);
  // Its face: a black bezel, a knurled rim and the small exit aperture.
  p.poly(disc([0.045, 0, 0], 0, 0.36).map(pt), [26, 24, 24], laserA);
  p.line(disc([0.046, 0, 0], 0, 0.27).map(pt), [96, 92, 86], 1, 0.8 * laserA, false, true);
  p.poly(disc([0.05, 0, 0], 0, 0.11).map(pt), [8, 6, 6], laserA);

  // Pieces farther from the eye first.
  const pieces = [
    [M2, () => mirror(M2, 2, -1)],
    [PUMP, () => pump(p, cam, u, show)],
    [IRIS1, () => { post(IRIS1, 0.45); iris(IRIS1, 0, show); }],
    [LENS, () => {
      post(LENS, 0.66);
      const a = disc(at(LENS, -0.09), 0, 0.62).map(pt), b = disc(at(LENS, 0.09), 0, 0.62).map(pt);
      p.poly(hull([...a, ...b]), [150, 188, 205], 0.16 * show);
      p.line(a, [205, 222, 230], 1.4, 0.85 * show, false, true);
      p.line(b, [205, 222, 230], 1.2, 0.55 * show, false, true);
      p.line(disc(at(LENS, 0.09), 0, 0.5).slice(5, 16).map(pt), [255, 255, 255], 2, 0.35 * show);
    }],
    [BS, () => { post(BS, 0.55); cube(p, cam, show); }],
    [M1, () => mirror(M1, 0, 1)],
    [[6.65, 0, 0], () => cell(p, cam, show)],
    [IRIS2, () => { post(IRIS2, 0.45); iris(IRIS2, 2, show); }],
    [DET, () => {
      post(at(DET, 0, 0, 0.2), 0.45);
      box(p, cam, at(DET, 0, 0, 0.24), [0.95, 0.9, 0.5], black, show);
      p.poly(disc(at(DET, 0, 0, -0.02), 2, 0.2).map(pt), [28, 20, 18], show);
    }],
  ];
  if (show > 0) for (const [, fn] of pieces.sort((a, b) => dot(a[0], cam.d) - dot(b[0], cam.d))) fn();
  if (show > 0) hose(p, cam, show);

  beam(p, cam, u, W, H);

  // Names, once the view has settled.
  const la = ss(2.05, 2.4, u);
  if (la > 0) {
    const say = (words, p3, dx, dy, align = 'center') => {
      const c = pt(p3);
      words.split('\n').forEach((line, i) => p.text(line, c[0] + dx, c[1] + dy + i * size * 1.15, { size, a: la, align }));
    };
    if (tall) {
      say('He-Ne laser\n632.8 nm', [-1.6, 0, 0], 0.5 * zoom + 8, -4, 'left');
      say('iris', IRIS1, 0.55 * zoom + 6, 5, 'left');
      say('diverging\nlens', LENS, -0.7 * zoom - 6, 0, 'right');
      say('beamsplitter', BS, -0.55 * zoom - 6, -0.7 * zoom, 'right');
      say('mirror', M2, 0, -0.8 * zoom - 6);
      say('gas cell', [7.2, 0, 0], -0.7 * zoom - 8, 0.35 * zoom, 'right');
      say('mirror', M1, -0.75 * zoom - 8, 0.1 * zoom, 'right');
      say('pump and\ngauge', PUMP, -0.1 * zoom, -0.95 * zoom - size * 1.5);
      say('iris', [IRIS2[0], TABLE, IRIS2[2]], 0, 0.3 * zoom + size + 4);
      say('detector', DET, 0, 0.7 * zoom + size + 8);
    } else {
      say('He-Ne laser, 632.8 nm', [-1.7, 0.4, 0], 0, -0.55 * zoom - 6);
      if (!isShort(W, H)) say('iris', [IRIS1[0], 0, 0], 0, -0.62 * zoom - 8);
      say('diverging lens', [LENS[0], 0, 0], 0, -0.78 * zoom - 10);
      say('beamsplitter', BS, -0.52 * zoom - 8, -0.55 * zoom, 'right');
      say('mirror', M2, 0.75 * zoom + 6, -0.1 * zoom, 'left');
      say('gas cell', [6.5, TABLE, 0.1], 0, size * 1.3);
      say('mirror', [M1[0] + 0.25, 0.6, 0], 0.15 * zoom, -0.35 * zoom - 8);
      say('hand pump and gauge', PUMP, 0, -1.05 * zoom - 8);
      say('iris', IRIS2, -0.55 * zoom - 6, 5, 'right');
      say('detector', DET, -0.65 * zoom - 8, 0.15 * zoom, 'right');
    }
  }
}

function cube(p, cam, a) {
  const h = 0.42;
  const v = (x, y, z) => cam.pt(at(BS, x * h, y * h, z * h));
  const faces = [[[0, 1, 0], [v(-1, 1, -1), v(1, 1, -1), v(1, 1, 1), v(-1, 1, 1)]], [[1, 0, 0], [v(1, 1, 1), v(1, 1, -1), v(1, -1, -1), v(1, -1, 1)]],
    [[-1, 0, 0], [v(-1, 1, -1), v(-1, 1, 1), v(-1, -1, 1), v(-1, -1, -1)]], [[0, 0, 1], [v(-1, 1, 1), v(1, 1, 1), v(1, -1, 1), v(-1, -1, 1)]]];
  // The coating runs corner to corner: it sends the beam from the laser up to the far mirror.
  p.poly([v(-1, 1, 1), v(1, 1, -1), v(1, -1, -1), v(-1, -1, 1)], [190, 214, 226], 0.2 * a);
  for (const [n, q] of faces) if (dot(n, cam.d) > 0.001) {
    p.poly(q, [150, 188, 205], 0.11 * a);
    p.line(q, [214, 228, 234], 1.1, 0.75 * a, false, true);
  }
  p.line([v(-1, 1, 1), v(1, 1, -1)], [220, 234, 240], 1.2, 0.8 * a);
}

function cell(p, cam, a) {
  const { pt } = cam;
  const tube = (x0, x1, r) => hull([...disc([x0, 0, 0], 0, r), ...disc([x1, 0, 0], 0, r)].map(pt));
  for (const x of [5.9, 7.4]) cylinder(p, cam, [x, TABLE, 0], [x, -0.5, 0], 1, 0.08, [104, 100, 92], a);
  const body = tube(CELL0[0], CELL1[0], 0.5), top = pt([6.6, 0.5, 0]), bottom = pt([6.6, -0.5, 0]);
  p.poly(body, { line: [...top, ...bottom], stops: [[0, [196, 210, 214], 0.34], [0.2, [196, 210, 214], 0.07], [0.8, [196, 210, 214], 0.05], [1, [196, 210, 214], 0.22]] }, a);
  p.line(body, [190, 200, 202], 1, 0.7 * a, false, true);
  for (const [x, dir] of [[CELL0[0], -1], [CELL1[0], 1]]) {
    const f = disc([x + dir * 0.12, 0, 0], 0, 0.64).map(pt), g = disc([x - dir * 0.08, 0, 0], 0, 0.64).map(pt);
    p.poly(hull([...f, ...g]), [120, 116, 106], 0.45 * a);
    p.line(f, [200, 196, 186], 1.2, 0.8 * a, false, true);
    p.poly(disc([x, 0, 0], 0, 0.42).map(pt), [170, 205, 225], 0.2 * a);
  }
  cylinder(p, cam, [7.35, 0.48, 0], [7.35, 0.78, 0], 1, 0.09, [150, 146, 136], a);
}

/** The hose loops out past the pump so that both of its ends can be followed. */
function hose(p, cam, a) {
  const A = [7.35, 0.76, 0], B = [7.7, 1.75, -0.2], C = [10.1, 1.3, -1.9], D = at(PUMP, 0.75, -0.8, 0.2);
  const line = Array.from({ length: 33 }, (_, i) => {
    const t = i / 32, s = 1 - t;
    return cam.pt([0, 1, 2].map((k) => s * s * s * A[k] + 3 * s * s * t * B[k] + 3 * s * t * t * C[k] + t * t * t * D[k]));
  });
  p.line(line, [92, 88, 80], Math.max(3, cam.zoom * 0.11), a);
  p.line(line, [176, 170, 158], 1.1, 0.7 * a);
}

/** Hand pump with its gauge. */
function pump(p, cam, u, a) {
  const { pt, zoom } = cam;
  box(p, cam, at(PUMP, 0, -0.95), [1.5, 1, 0.9], [56, 54, 50], a);
  cylinder(p, cam, at(PUMP, 0.45, -0.45), at(PUMP, 0.45, 0.1), 1, 0.16, [110, 106, 98], a);
  const c = pt(at(PUMP, -0.15, 0.22));
  p.line([pt(at(PUMP, -0.15, -0.45)), c], [110, 106, 98], Math.max(3, zoom * 0.14), a);
  gauge(p, c[0], c[1], zoom * 0.52, 0, a, false);
}

/** A dial from 0 to -100 kPa; v is the reading. */
export function gauge(p, x, y, r, v, a, labels, size = 14) {
  p.poly(circle(x, y, r), [20, 19, 18], a);
  p.line(circle(x, y, r), [168, 164, 154], Math.max(1.4, r * 0.06), a, false, true);
  const ang = (k) => rad(135 + (k / 100) * 270);
  for (let k = 0; k <= 100; k += 5) {
    const t = ang(k), major = k % 25 === 0, r0 = r * (major ? 0.72 : 0.8);
    p.line([[x + r0 * Math.cos(t), y + r0 * Math.sin(t)], [x + r * 0.88 * Math.cos(t), y + r * 0.88 * Math.sin(t)]], major ? INK : DIM, major ? 1.6 : 1, a);
  }
  if (labels && r >= 40) for (const k of [0, 50, 100]) p.text(k ? `−${k}` : '0', x + r * 0.5 * Math.cos(ang(k)), y + r * 0.5 * Math.sin(ang(k)) + size * 0.3, { size: size - 2, a, math: true });
  const t = ang(-v);
  p.line([[x - r * 0.16 * Math.cos(t), y - r * 0.16 * Math.sin(t)], [x + r * 0.78 * Math.cos(t), y + r * 0.78 * Math.sin(t)]], [240, 236, 226], Math.max(1.4, r * 0.05), a);
  p.poly(circle(x, y, r * 0.09, 16), [200, 196, 186], a);
}

/** Light in slightly dusty air, as soft bands around a thin core. */
function beam(p, cam, u, W, H) {
  const { pt, zoom } = cam;
  const travel = 17 * ss(1.9, 2.95, u);
  if (travel <= 0) return;
  const spread = (s) => 0.035 + 0.021 * Math.max(0, s - 2.15); // the lens makes it diverge
  const fade = 1 - 0.5 * ss(3.4, 3.75, u);
  const leg = (a, b, s0, power = 1) => {
    const len = Math.hypot(b[0] - a[0], b[2] - a[2]);
    const t = clamp((travel - s0) / len);
    if (t <= 0) return;
    const end = [0, 1, 2].map((i) => a[i] + (b[i] - a[i]) * t);
    const A = pt(a), B = pt(end);
    let nx = -(B[1] - A[1]), ny = B[0] - A[0];
    const n = Math.hypot(nx, ny) || 1;
    nx /= n; ny /= n;
    const w0 = spread(s0) * zoom, w1 = spread(s0 + len * t) * zoom;
    for (const [k, al] of SOFT) p.poly([[A[0] + nx * (w0 * k + 1), A[1] + ny * (w0 * k + 1)], [B[0] + nx * (w1 * k + 1), B[1] + ny * (w1 * k + 1)],
      [B[0] - nx * (w1 * k + 1), B[1] - ny * (w1 * k + 1)], [A[0] - nx * (w0 * k + 1), A[1] - ny * (w0 * k + 1)]], RED, al * 0.55 * power * fade, true);
    p.line([A, B], HOT, 1.3, 0.75 * power * fade, true);
  };
  leg([0.05, 0, 0], BS, 0);
  leg(BS, M1, 4.35, 0.75);   // out through the cell
  leg(BS, M2, 4.35, 0.75);   // and off the coating to the other mirror
  leg(M1, BS, 8.8, 0.6);
  leg(M2, BS, 7.05, 0.6);
  leg(BS, at(DET, 0, 0, -0.04), 13.25, 1); // both together
  if (travel > 15.5) {
    const c = pt(at(DET, 0, 0, -0.04)), a = ss(15.5, 16.6, travel);
    for (const [r, al] of [[0.5, 0.18], [0.3, 0.3], [0.13, 0.9]]) p.poly(circle(c[0], c[1], r * zoom, 32), RED, al * a, true);
  }
}

// --- fringes ---
const LAYOUT = (W, H) => {
  if (isTall(W, H)) {
    const R = Math.min(W * 0.4, H * 0.165);
    return { c: [W / 2, H * 0.045 + R], R, dial: [W * 0.23, H * 0.44, Math.min(44, H * 0.05)], count: [W * 0.66, H * 0.44], trace: [24, H * 0.567, W - 24, H * 0.665] };
  }
  const short = isShort(W, H);
  const R = Math.min(W * 0.21, H * (short ? 0.29 : 0.34));
  return {
    c: [W * 0.27, short ? H * 0.32 : H * 0.39], R,
    dial: [W * 0.57, H * (short ? 0.16 : 0.2), Math.min(H * (short ? 0.085 : 0.095), 84)], count: [W * 0.76, H * (short ? 0.17 : 0.2)],
    trace: [W * 0.52, H * (short ? 0.45 : 0.37), W * 0.94, H * (short ? 0.64 : 0.67)],
  };
};

/** The phase and gauge reading at u: pumping (not recorded) and then run 16. */
export function state(u) {
  const q = clamp((u - 4.75) / 1.3), pumped = ss(3.95, 4.55, u);
  if (u < 4.75) {
    const psi = PHASE.at(-1) - (PHASE.at(-1) - PHASE[0]) * pumped;
    return { psi, kpa: -LAB.start * pumped, i: -1, n: null };
  }
  const i = sampleAt(q);
  return { psi: PHASE[i], kpa: -LAB.start * (1 - (PHASE[i] - PHASE[0]) / (PHASE.at(-1) - PHASE[0])), i, n: countAt(i) };
}

function rings(p, c, R, psi, a) {
  // The screen the light falls on.
  p.poly(circle(c[0], c[1], R * 1.02, 96), [12, 4, 3], a);
  const stops = [];
  for (let k = 0; k <= 72; k++) {
    const r = k / 72;
    const I = ringLevel(r, psi), env = Math.exp(-1.25 * r * r) * (1 - ss(0.86, 1, r));
    stops.push([+r.toFixed(4), mixC(RED, HOT, I * I * (1 - r)), +(Math.pow(I, 1.25) * env).toFixed(3)]);
  }
  p.poly(circle(c[0], c[1], R, p.still ? 40 : 96), { radial: [c[0], c[1], R], stops }, a, true);
  // Grain, as laser light has on anything it lands on.
  for (let i = 0; i < (p.still ? 0 : 700); i++) {
    const r = Math.sqrt(frac(i * 0.754878)) * 0.94, t = i * 2.399963;
    const I = ringLevel(r, psi) * Math.exp(-1.25 * r * r);
    if (I < 0.08) continue;
    const x = c[0] + R * r * Math.cos(t), y = c[1] + R * r * Math.sin(t), s = 0.7 + 1.1 * frac(i * 0.569840);
    p.poly(circle(x, y, s, 5), i % 3 ? [0, 0, 0] : HOT, a * (i % 3 ? 0.3 * I : 0.22 * I), i % 3 === 0);
  }
  p.line(circle(c[0], c[1], R * 1.02, 96), [92, 88, 82], 1, a, false, true);
}

function fringes(p, u, W, H, pointer) {
  const cam = camera(u, W, H, pointer);
  const L = LAYOUT(W, H);
  const grow = ss(3.42, 3.88, u), out = 1 - ss(6.12, 6.34, u);
  // Dim the bench behind the growing pattern.
  rect(p, 0, 0, W, H, BLACK, ss(3.45, 3.85, u));
  const from = cam.pt(at(DET, 0, 0, -0.04));
  const c = [mix(from[0], L.c[0], grow), mix(from[1], L.c[1], grow)];
  const R = Math.exp(mix(Math.log(Math.max(4, cam.zoom * 0.45)), Math.log(L.R), grow));
  const s = state(u);
  rings(p, c, R, s.psi, ss(3.42, 3.52, u) * out);

  const a = ss(3.72, 3.95, u) * out;
  if (a <= 0) return;
  const size = textSize(W, H);
  const [gx, gy, gr] = L.dial;
  gauge(p, gx, gy, gr, s.kpa, a, true, size);
  p.text(`${Math.round(s.kpa) ? '−' : ''}${Math.abs(Math.round(s.kpa))} kPa`, gx, gy + gr + size * 1.35, { size, color: INK, a, math: true });
  // The count, large.
  const big = isTall(W, H) ? 58 : isShort(W, H) ? 46 : clamp(H * 0.095, 56, 104);
  const [cx, cy] = L.count;
  const on = a * ss(4.66, 4.82, u);
  p.text(s.n === null ? '' : `${s.n}`, cx, cy + big * 0.3, { size: big, color: INK, a: on, math: true });
  p.text(s.n === 30 ? 'fringes' : 'fringes counted', cx, cy + big * 0.3 + size * 1.7, { size, a: on });

  // The recorded signal.
  const [x0, y0, x1, y1] = L.trace;
  const n = TRACE.mv.length, X = (i) => x0 + (i / (n - 1)) * (x1 - x0), Y = (v) => y1 - ((v - 300) / 2150) * (y1 - y0);
  p.line([[x0, y1], [x1, y1]], [96, 92, 84], 1, a);
  p.line([[x0, y0], [x0, y1]], [96, 92, 84], 1, a);
  p.text('detector signal, run 16', x0, y0 - size * 0.8, { size, a, align: 'left' });
  const half = (0.5 / TRACE.dt / (n - 1)) * (x1 - x0);
  p.line([[x1 - half, y1 + 12], [x1, y1 + 12]], INK, 1.4, a);
  for (const x of [x1 - half, x1]) p.line([[x, y1 + 8], [x, y1 + 16]], INK, 1.2, a);
  p.text('0.5 s', x1 - half - 10, y1 + 12 + size * 0.32, { size, a, math: true, align: 'right' });
  if (s.i > 0) {
    const pts = [];
    for (let i = 0; i <= s.i; i++) pts.push([X(i), Y(TRACE.mv[i])]);
    p.line(pts, [226, 220, 208], 1.25, a);
    const tip = pts.at(-1);
    p.poly(circle(tip[0], tip[1], 9, 20), RED, 0.4 * a, true);
    p.poly(circle(tip[0], tip[1], 3.4, 16), HOT, a);
  }
}

// --- the line ---
function plot(p, u, W, H) {
  const tall = isTall(W, H), short = isShort(W, H);
  const a = ss(6.26, 6.44, u);
  if (a <= 0) return;
  const size = textSize(W, H) * (tall || short ? 1.05 : 1.2);
  const x0 = tall ? 54 : W * 0.22, x1 = tall ? W - 20 : W * 0.8;
  const y0 = tall ? H * 0.11 : H * (short ? 0.07 : 0.09), y1 = tall ? H * 0.56 : H * (short ? 0.53 : 0.64);
  const NMAX = 34, PMAX = 56;
  const X = (n) => x0 + (n / NMAX) * (x1 - x0), Y = (dp) => y1 - (dp / PMAX) * (y1 - y0);
  p.line([[x0, y0], [x0, y1], [x1, y1]], [120, 116, 106], 1.2, a);
  for (const n of [0, 10, 20, 30]) {
    p.line([[X(n), y1], [X(n), y1 + 6]], DIM, 1, a);
    p.text(`${n}`, X(n), y1 + 8 + size, { size, a, math: true });
  }
  for (const v of short ? [0, 20, 40] : [0, 10, 20, 30, 40, 50]) {
    p.line([[x0 - 6, Y(v)], [x0, Y(v)]], DIM, 1, a);
    p.text(`${v}`, x0 - 10, Y(v) + size * 0.34, { size, a, math: true, align: 'right' });
  }
  p.text('fringes counted', (x0 + x1) / 2, y1 + 14 + size * 2.3, { size, color: INK, a });
  p.text('pressure change (kPa)', x0 - (tall ? 40 : 20), y0 - size, { size, color: INK, a, align: 'left' });

  // Every run in the table; a repeat of the same count adds a ring to the dot.
  const seen = new Map();
  POINTS.forEach(([n, dp], i) => {
    const key = `${n}:${dp}`, k = seen.get(key) || 0;
    seen.set(key, k + 1);
    const on = a * ss(6.34 + i * 0.016, 6.42 + i * 0.016, u);
    const r = tall ? 3.6 : short ? 3.4 : 6;
    if (!k) {
      p.line([[X(n - 1), Y(dp)], [X(n + 1), Y(dp)]], DIM, 1, 0.8 * on);
      p.line([[X(n), Y(dp - 1)], [X(n), Y(dp + 1)]], DIM, 1, 0.8 * on);
      p.poly(circle(X(n), Y(dp), r, 20), INK, on);
    } else p.line(circle(X(n), Y(dp), r + k * (tall || short ? 2.3 : 3.6), 28), INK, 1, 0.75 * on, false, true);
  });

  const reach = ss(6.66, 6.86, u) * 33;
  if (reach > 0) p.line([[X(0), Y(FIT.a)], [X(reach), Y(FIT.a + FIT.b * reach)]], HOT, 2, a);
  const ref = slopeFor(LAB.reference), r2 = ss(7.08, 7.3, u) * 33;
  if (r2 > 0) {
    for (let n = 0; n < r2; n += 1.1) p.line([[X(n), Y(ref * n)], [X(Math.min(r2, n + 0.65)), Y(ref * Math.min(r2, n + 0.65))]], INK, 1.5, a);
  }
  // Each line named in place.
  p.text(`fit: ${FIT.b.toFixed(3)} kPa per fringe`, X(tall ? 1 : 2), Y(tall ? 51 : 47), { size, color: HOT, a: a * ss(6.8, 6.92, u), align: 'left' });
  p.text(`accepted: ${ref.toFixed(2)} kPa per fringe`, X(33.5), Y(tall ? 7 : 11), { size, color: INK, a: a * ss(7.2, 7.34, u), align: 'right' });
}

/** Paper closes like an iris to the beam's own spot. */
function closing(p, u, W, H) {
  const far = Math.hypot(W, H) / 2 + 40;
  const t = ss(0.12, 0.98, u);
  if (t <= 0) return;
  const R = far * Math.pow(5.5 / far, Math.pow(t, 0.92));
  const c = [W / 2, H / 2];
  const red = ss(0.74, 1, u);
  rect(p, 0, 0, W, H, BLACK);
  p.poly(circle(c[0], c[1], R, 128), mixC(PAPER, HOT, red));
  // Nine thin blade edges, turning as it shuts.
  const edge = ss(0.04, 0.2, t) * (1 - ss(0.82, 1, t));
  for (let k = 0; k < 9; k++) {
    const th = (k / 9) * Math.PI * 2 + t * 1.5;
    const pts = Array.from({ length: 24 }, (_, i) => {
      const s = i / 23, ang = th + s * 1.25, rr = R + 3 + s * s * far * 0.55;
      return [c[0] + rr * Math.cos(ang), c[1] + rr * Math.sin(ang)];
    });
    p.line(pts, [78, 76, 72], 1.2, 0.85 * edge);
  }
  if (red > 0) spot(p, c[0], c[1], red);
}
function spot(p, x, y, a) {
  for (const [r, al] of [[46, 0.05], [26, 0.1], [13, 0.26], [8, 0.5]]) p.poly(circle(x, y, r, 40), RED, al * a, true);
  p.poly(circle(x, y, 5.5, 32), HOT, a);
}

export function draw(p, u, W, H, pointer = [0, 0]) {
  const open = ss(7.7, 8.0, u);
  if (u < 1.0) { rect(p, 0, 0, W, H, PAPER); closing(p, u, W, H); return; }
  if (open >= 1) { rect(p, 0, 0, W, H, PAPER); return; }
  rect(p, 0, 0, W, H, BLACK);
  if (u < 3.9) bench(p, u, W, H, pointer);
  if (u < 2.2) spot(p, ...camera(u, W, H, pointer).pt([0.05, 0, 0]), 1 - ss(1.75, 2.2, u));
  if (u >= 3.42 && u < 6.36) fringes(p, u, W, H, pointer);
  if (u > 6.26) plot(p, u, W, H);
  if (open > 0) p.poly(circle(W / 2, H / 2, open * (Math.hypot(W, H) / 2 + 4), 128), PAPER);
}
