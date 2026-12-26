// The camera lens as built, drawn cut open: laptop screen, a break for the distance, iris, two
// plano-convex lenses, sensor. A pure function of k (0 = F/3, 1 = F/6, 2 = F/12) for both painters.
export const STOPS = [{ f: 'F/3', d: 10.65 }, { f: 'F/6', d: 5.32 }, { f: 'F/12', d: 2.66 }]; // iris openings, mm
export const diameter = (k) => {
  const i = Math.min(1, Math.max(0, Math.floor(k))), t = Math.max(0, Math.min(1, k - i));
  return STOPS[i].d + (STOPS[i + 1].d - STOPS[i].d) * t;
};

// Along the axis, mm from the iris. Both curved faces toward the incoming light; 5 mm gap.
const N = 1.5168; // N-BK7
const HALF = 12.7; // 1 inch lenses
export const LENSES = [{ at: 4, t: 5.3, R: 50 * (N - 1) }, { at: 14.3, t: 4.1, R: 75 * (N - 1) }];
export const SURFACES = LENSES.flatMap((l) => [{ z: l.at, R: l.R, n: N }, { z: l.at + l.t, R: Infinity, n: 1 }]);
export const OBJECT = 2800; // about 2.8 m from the iris to the screen

/** Exact meridional trace of the ray that leaves the on-axis object point and crosses the iris at height h. */
export function trace(h, x0 = -20) {
  let dz = OBJECT, dy = h;
  let len = Math.hypot(dz, dy);
  dz /= len; dy /= len;
  let z = x0, y = h + (x0 * dy) / dz, n = 1;
  const points = [[z, y]];
  for (const s of SURFACES) {
    let t, nz, ny;
    if (s.R === Infinity) { t = (s.z - z) / dz; nz = 1; ny = 0; } else {
      const cz = s.z + s.R, oz = z - cz, b = oz * dz + y * dy, c = oz * oz + y * y - s.R * s.R;
      t = -b - Math.sqrt(b * b - c);
      nz = (cz - (z + t * dz)) / s.R; ny = -(y + t * dy) / s.R; // into the glass
    }
    z += t * dz; y += t * dy;
    points.push([z, y]);
    const r = n / s.n, ci = dz * nz + dy * ny, ct = Math.sqrt(1 - r * r * (1 - ci * ci));
    dz = r * dz + (ct - r * ci) * nz; dy = r * dy + (ct - r * ci) * ny;
    len = Math.hypot(dz, dy); dz /= len; dy /= len;
    n = s.n;
  }
  return { points, z, y, slope: dy / dz };
}
const axial = trace(0.01);
export const SENSOR = axial.z - axial.y / axial.slope; // focused on the screen, as it was in the lab
export const ray = (h) => {
  const r = trace(h);
  return [...r.points, [SENSOR, r.y + r.slope * (SENSOR - r.z)]];
};

const BLACK = [0, 0, 0], INK = [236, 231, 220], DIM = [154, 149, 138], LIGHT = [255, 244, 214];
const GLASS = [150, 188, 205], EDGE = [214, 228, 234];
const rad = (d) => (d * Math.PI) / 180;
const shade = (col, k) => col.map((v) => Math.max(0, Math.min(255, v * k)));

// World: x along the light, y up, z toward the eye. The bench is seen a little from the sensor side
// and from above; the screen is turned further, so that its bars can be read.
function view(az, el) {
  const r = [Math.sin(az), 0, -Math.cos(az)];
  const u = [-Math.sin(el) * Math.cos(az), Math.cos(el), -Math.sin(el) * Math.sin(az)];
  return ([x, y, z]) => [x * r[0] + z * r[2], -(x * u[0] + y * u[1] + z * u[2])];
}

const TUBE = { a: 0, b: 25.4, in: 12.9, out: 15 };
const CAMERA = { a: 25.4, b: SENSOR + 6, half: 19 };
const SCREEN = { x: -50, half: 14 };

/** The drawing in a W by H box; returns nothing, paints through p. */
export function drawCam(p, k, W, H) {
  const narrow = W < 520;
  const size = narrow ? 13 : Math.min(17, Math.max(14, W * 0.02));
  const left = SCREEN.x - 13, right = CAMERA.b + 2, top = 21, bottom = 21;
  const margin = narrow ? 8 : 18;
  const s = Math.min((W - 2 * margin) / (right - left), (H - 2 * size * 2.3) / (top + bottom));
  const ox = W / 2 - (s * (left + right)) / 2, oy = H / 2;
  const flat = view(rad(74), rad(13));
  const pt = (v) => { const [a, b] = flat(v); return [ox + s * a, oy + s * b]; };

  p.poly([[0, 0], [W, 0], [W, H], [0, H]], BLACK);

  // --- the screen, turned toward us and toward the lens ---
  const turn = view(rad(38), rad(13));
  const scr = (y, z, x = 0) => { const [a, b] = turn([x, y, z]); const c = pt([SCREEN.x, 0, 0]); return [c[0] + s * a, c[1] + s * b]; };
  const w = 12, h = SCREEN.half;
  const quad = (y0, y1, z0, z1, x = 0) => [scr(y1, z0, x), scr(y1, z1, x), scr(y0, z1, x), scr(y0, z0, x)];
  p.poly(quad(-h - 1.6, h + 1.6, -w - 1.6, w + 1.6), [58, 57, 54]);
  p.line(quad(-h - 1.6, h + 1.6, -w - 1.6, w + 1.6), [122, 118, 108], 1, 0.9, false, true);
  const bars = 9, step = (2 * w) / (2 * bars - 1);
  p.poly(quad(-h, h, -w, w), [12, 12, 12]);
  for (let i = 0; i < bars; i++) p.poly(quad(-h, h, -w + 2 * i * step, -w + (2 * i + 1) * step), [226, 224, 216]);
  const base = [scr(-h - 1.6, w + 1.6), scr(-h - 1.6, -w - 1.6), scr(-h - 4, -w - 1.6, 16), scr(-h - 4, w + 1.6, 16)];
  p.poly(base, [74, 72, 68]);
  p.line(base, [140, 136, 124], 1, 0.9, false, true);

  // --- the camera body, cut open along the axis ---
  const rect = (x0, x1, y0, y1, z = 0) => [pt([x0, y1, z]), pt([x1, y1, z]), pt([x1, y0, z]), pt([x0, y0, z])];
  const solid = (q, col, a = 1) => { p.poly(q, col, a); p.line(q, shade(col, 1.8), 1, 0.7 * a, false, true); };
  const C = CAMERA, deep = -14;
  solid([pt([C.a, C.half, 0]), pt([C.b, C.half, 0]), pt([C.b, C.half, deep]), pt([C.a, C.half, deep])], [78, 76, 72]); // top
  p.poly(rect(C.a, C.b, -C.half, C.half, deep), [20, 20, 19]); // inside, far wall
  solid(rect(C.a, C.a + 4, TUBE.in, C.half), [86, 83, 78]);
  solid(rect(C.a, C.a + 4, -C.half, -TUBE.in), [66, 64, 60]);
  solid(rect(C.a + 4, C.b, C.half - 3, C.half), [86, 83, 78]);
  solid(rect(C.a + 4, C.b, -C.half, -C.half + 3), [66, 64, 60]);
  solid(rect(C.b - 3, C.b, -C.half + 3, C.half - 3), [74, 72, 68]);

  // --- the lens tube: the far half of its wall ---
  const ring = (x, r, a0, a1, n = 24) => Array.from({ length: n + 1 }, (_, i) => {
    const t = a0 + ((a1 - a0) * i) / n;
    return pt([x, r * Math.cos(t), r * Math.sin(t)]);
  });
  const T = TUBE, slats = 18;
  for (let i = 0; i < slats; i++) { // angle 0 is the top, pi the bottom; negative z is the far side
    const t0 = -(Math.PI * i) / slats, t1 = -(Math.PI * (i + 1)) / slats, mid = (i + 0.5) / slats;
    const light = 30 + 46 * Math.exp(-(((mid - 0.72) / 0.18) ** 2)) + 10 * (1 - mid);
    const at = (x, t) => pt([x, T.in * Math.cos(t), T.in * Math.sin(t)]);
    p.poly([at(T.a, t0), at(T.b, t0), at(T.b, t1), at(T.a, t1)], [light, light * 0.97, light * 0.91]);
  }
  // Retaining rings: one behind lens 2, two that set the gap, one in front of lens 1.
  for (const x of [LENSES[1].at + LENSES[1].t + 1.2, LENSES[1].at - 1.4, LENSES[0].at + LENSES[0].t + 1.4, LENSES[0].at - 1.4]) {
    p.line(ring(x, T.in - 0.6, 0, -Math.PI), [88, 84, 76], Math.max(1.5, s * 0.55));
  }

  // --- the light ---
  const d = diameter(k), half = d / 2;
  const fan = [-1, -0.5, 0, 0.5, 1].map((f) => ray(f * half).map(([x, y]) => pt([x, y, 0])));
  const gapA = -30, gapB = -23; // the break in the path
  const from = pt([SCREEN.x + 1, 0, 0]);
  const lit = (pts, a, width = 1.2) => p.line(pts, LIGHT, width, a, true);
  p.poly([from, pt([gapA, half * 0.8, 0]), pt([gapA, -half * 0.8, 0])], LIGHT, 0.16, true);
  for (const f of [-0.8, 0, 0.8]) lit([from, pt([gapA, f * half, 0])], 0.6);
  p.poly([pt([gapB, half, 0]), pt([0, half, 0]), pt([0, -half, 0]), pt([gapB, -half, 0])], LIGHT, 0.13, true);
  for (const f of [-1, -0.5, 0, 0.5, 1]) lit([pt([gapB, f * half, 0]), fan[(f + 1) * 2][0]], 0.55);
  // The break marks.
  for (const x of [gapA + 0.6, gapB - 0.6]) p.line([pt([x - 1.6, -10, 0]), pt([x + 1.6, 10, 0])], DIM, 1.4, 0.9);

  // --- the iris, at the very front of the tube ---
  const circle = (x, r, n = 56) => ring(x, r, 0, 2 * Math.PI, n).slice(0, n);
  const back = circle(-2.4, T.out);
  p.poly([...back, back[0], ...circle(-2.4, half).reverse()], [30, 29, 28]);
  const face = circle(0, T.out), hole = circle(0, half);
  p.poly([...face, face[0], hole[0], ...[...hole].reverse()], { line: [...pt([0, T.out, 0]), ...pt([0, -T.out, 0])], stops: [[0, [128, 123, 112], 1], [0.5, [74, 71, 65], 1], [1, [46, 44, 40], 1]] });
  for (let i = 0; i < 6; i++) { // blade edges
    const t = (i / 6) * 2 * Math.PI, u = t + 0.9;
    p.line([pt([0, half * Math.cos(t), half * Math.sin(t)]), pt([0, 11.5 * Math.cos(u), 11.5 * Math.sin(u)])], [170, 165, 152], 1, 0.8);
  }
  p.line(face, [190, 186, 174], 1.2, 0.85, false, true);
  p.line(hole, [236, 231, 220], 1.4, 0.95, false, true);

  // Light inside the tube.
  const top1 = fan[4].slice(1), low1 = fan[0].slice(1);
  p.poly([...[fan[4][0], ...top1], ...[fan[0][0], ...low1].reverse()], LIGHT, 0.2, true);
  for (const r of fan) lit(r, 0.75);

  // --- the glass: each lens cut through its axis, with the far half of its rim ---
  for (const l of LENSES) {
    const R = l.R, sag = R - Math.sqrt(R * R - HALF * HALF);
    const curve = Array.from({ length: 33 }, (_, i) => {
      const y = HALF - (2 * HALF * i) / 32;
      return pt([l.at + R - Math.sqrt(R * R - y * y), y, 0]);
    });
    const shape = [...curve, pt([l.at + l.t, -HALF, 0]), pt([l.at + l.t, HALF, 0])];
    p.poly([...ring(l.at + l.t, HALF, 0, -Math.PI), ...ring(l.at + sag, HALF, -Math.PI, 0)], GLASS, 0.12);
    p.poly(shape, { line: [...pt([l.at, HALF, 0]), ...pt([l.at + l.t, -HALF, 0])], stops: [[0, [196, 222, 236], 0.42], [0.45, GLASS, 0.14], [1, [196, 222, 236], 0.3]] });
    p.line(ring(l.at + l.t, HALF, 0, -Math.PI), EDGE, 1, 0.5);
    p.line(shape, EDGE, 1.4, 0.95, false, true);
  }

  // The near wall is cut away: only its two section faces remain.
  solid(rect(T.a, T.b, T.in, T.out), [104, 100, 92]);
  solid(rect(T.a, T.b, -T.out, -T.in), [84, 80, 74]);

  // --- the sensor, 5.3 mm tall, on its board ---
  solid(rect(SENSOR + 0.9, SENSOR + 2.4, -8, 8), [40, 78, 62]);
  p.poly(rect(SENSOR, SENSOR + 0.9, -5.325 / 2, 5.325 / 2), [150, 160, 172]);
  p.line([pt([SENSOR, 5.325 / 2, 0]), pt([SENSOR, -5.325 / 2, 0])], [226, 234, 244], 2);
  const spot = pt([SENSOR, 0, 0]);
  for (const [r, a] of [[2.4, 0.12], [1.2, 0.25], [0.45, 0.9]]) {
    p.poly(Array.from({ length: 24 }, (_, i) => [spot[0] + r * s * Math.cos(i / 24 * 2 * Math.PI), spot[1] + r * s * Math.sin(i / 24 * 2 * Math.PI)]), LIGHT, a, true);
  }

  // --- names ---
  const name = (words, at, row, color = DIM, lead = true) => { // row: -1 above the drawing, 1 below it
    const [x, y] = pt(at), edge = oy + row * (s * (row < 0 ? top : bottom) + (row < 0 ? 4 : size + 2));
    const ty = row < 0 ? edge - (words.length - 1) * size * 1.15 : edge;
    if (lead) p.line([[x, y + row * 3], [x, row < 0 ? edge + 6 : edge - size - 2]], DIM, 1, 0.55);
    const half = Math.max(...words.map((t) => t.length)) * size * 0.23;
    const cx = Math.max(half + 3, Math.min(W - half - 3, x));
    words.forEach((t, i) => p.text(t, cx, ty + i * size * 1.15, { size, color }));
  };
  name(narrow ? ['laptop', 'screen'] : ['laptop screen'], [SCREEN.x, -SCREEN.half - 5, 0], 1, DIM, false);
  name(['about 2.8 m'], [(gapA + gapB) / 2, 10, 0], -1, INK, false);
  name(['iris'], [-1, T.out, 0], -1);
  name(narrow ? ['50 mm', 'lens'] : ['50 mm lens'], [LENSES[0].at + 2.6, -HALF, 0], 1);
  name(narrow ? ['75 mm', 'lens'] : ['75 mm lens'], [LENSES[1].at + 2, HALF, 0], -1);
  name(['sensor'], [SENSOR + 0.5, -8, 0], 1);
  name(['camera'], [(C.a + C.b) / 2 + 3, C.half, 0], -1, DIM, false);
}
