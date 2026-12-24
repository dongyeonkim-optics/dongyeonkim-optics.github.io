// Turns a traced system into screen-space light: line segments and soft fills.
// No DOM and no three here, so the live canvas and the static drawings share it.
import { fromObject, vertices, sag, LINES, OBJECT_DISTANCE, STOP_RADIUS } from './optics.js';
import { ss, mix } from './story.js';

export const YAW = (17 * Math.PI) / 180;
const COS = Math.cos(YAW), SIN = Math.sin(YAW);

/** Orthographic projection of (z, y, w) mm to screen px. w is depth toward the viewer. */
export function projector(f) {
  const c = Math.cos(f.th), s = Math.sin(f.th);
  return (z, y, w = 0) => {
    const a = (z - f.zf) * COS + w * SIN;
    return [f.fx + f.k * (c * a + s * y), f.fy + f.k * (s * a - c * y)];
  };
}

export const COLOURS = {
  e: [0.52, 0.95, 0.34],
  F: [0.16, 0.52, 1.0],
  C: [1.0, 0.2, 0.16],
  glass: [0.8, 0.88, 0.92],
  paper: [0.93, 0.91, 0.86],
};

const FAN = [-0.96, -0.8, -0.64, -0.48, -0.32, -0.16, 0, 0.16, 0.32, 0.48, 0.64, 0.8, 0.96];
const SKEW = Array.from({ length: 10 }, (_, i) => {
  const a = ((i + 0.5) / 10) * Math.PI * 2;
  return [0.72 * Math.cos(a), 0.72 * Math.sin(a)]; // [y, w] on the pupil
});
const DENSE = Array.from({ length: 48 }, (_, i) => -0.96 + (1.92 * (i + 0.5)) / 48);

/**
 * One ray as drawn: [start, six surfaces, image, beyond] as [z, y, w].
 * Zero-thickness glass is drawn as a thin lens (one bend on the vertex plane).
 */
export function path(system, pu, pw, { s = 1, objY = 0, wavelength = LINES.e, zStart = -20, past = 7 } = {}) {
  const x = pw * STOP_RADIUS, y = pu * STOP_RADIUS;
  const origin = [x, objY, -OBJECT_DISTANCE];
  const ray = fromObject(system, x, y, wavelength, objY);
  if (!ray) return null;
  const at = (p, d, z) => { const t = (z - p[2]) / d[2]; return [z, p[1] + t * d[1], p[0] + t * d[0]]; };
  const zs = vertices(system);
  const hits = ray.points.slice(1, 7).map((p) => [p[2], p[1], p[0]]);
  const real = ss(0, 0.3, s);
  if (real < 1) {
    for (const g of [0, 3]) {
      const zv = zs[g];
      const into = at(ray.points[g], ray.dirs[g], zv);
      const out = at(ray.points[g + 3], ray.dirs[g + 3], zv);
      const thin = [zv, (into[1] + out[1]) / 2, (into[2] + out[2]) / 2];
      let floor = zv - 1;
      for (let i = g; i < g + 3; i++) {
        floor = Math.max(floor, hits[i][0]);
        hits[i] = [mix(thin[0], floor, real), mix(thin[1], hits[i][1], real), mix(thin[2], hits[i][2], real)];
      }
    }
  }
  // Rays outside a clear aperture stop there (only happens when the beam is tilted).
  let stop = 6;
  for (let i = 3; i < 6; i++) {
    if (Math.hypot(hits[i][1], hits[i][2]) > system[i].semi + 0.06) { stop = i; break; }
  }
  const start = at(origin, ray.dirs[0], zStart);
  if (stop < 6) return { pts: [start, ...hits.slice(0, stop + 1)], blocked: true, ray };
  const image = [ray.image[2], ray.image[1], ray.image[0]];
  const beyond = at(ray.points[6], ray.dirs[6], ray.image[2] + past);
  return { pts: [start, ...hits, image, beyond], blocked: false, ray };
}

/** Meridional section of one element between surfaces i and i+1, as [z, y] outline. */
export function section(system, zs, i, steps = 28) {
  const semi = system[i].semi;
  const face = (j, r) => zs[j] + sag(system[j].R, r);
  const front = [], back = [];
  for (let n = -steps; n <= steps; n++) {
    const y = (semi * n) / steps;
    front.push([face(i, Math.abs(y)), y]);
    back.push([face(i + 1, Math.abs(y)), y]);
  }
  return { front, back, semi };
}
export const ELEMENTS = [0, 1, 3, 4];

/**
 * Emit everything that is a line or a flat fill.
 * out.line(p, q, zp, zq, colour, alphaP, alphaQ, width)   screen px, z in mm for the light front
 * out.quad(p0, p1, p2, p3, z0, z1, colour, alpha)          p0,p1 at z0; p2,p3 at z1
 */
export function draw(out, system, f, view, state) {
  const { s, colour = 0, objY = 0, dense = 0, reflect = true } = state;
  const P = projector(f);
  const { W, H } = view;
  const zStart = f.zf - (Math.hypot(W, H) + 40) / f.base;
  const zs = vertices(system);
  const solid = ss(0.55, 1, s);
  const phone = Math.min(W, H) < 600;

  const poly = (pts, z, col, alpha, width, alphas) => {
    for (let i = 1; i < pts.length; i++) {
      out.line(pts[i - 1], pts[i], z[i - 1], z[i], col, alphas ? alphas[i - 1] : alpha, alphas ? alphas[i] : alpha, width);
    }
  };
  const strand = (r, col, alpha, width) => {
    const scr = r.pts.map(([z, y, w]) => P(z, y, w));
    const z = r.pts.map((p) => p[0]);
    const al = r.pts.map(() => alpha);
    if (!r.blocked) al[al.length - 1] = 0;
    poly(scr, z, col, alpha, width, al);
    return scr;
  };

  // Light. In the colour beat the beam is three real traces; added together they read white.
  const lines = colour > 0.001 ? ['e', 'F', 'C'] : ['e'];
  const thin = phone ? 0.72 : 1;
  for (const name of lines) {
    const share = name === 'e' ? 1 - 0.3 * colour : 0.85 * colour;
    const past = view.H > view.W ? 3 : 7;
    const opts = { s, objY, wavelength: LINES[name], zStart, past };
    const paths = FAN.map((u) => path(system, u, 0, opts)).filter(Boolean);
    paths.forEach((r, i) => {
      const edge = i === 0 || i === paths.length - 1;
      strand(r, COLOURS[name], (edge ? 0.82 : 0.4) * share, (edge ? 1.35 : 1.0) * thin);
    });
    // Body of the beam: faint light between neighbouring rays.
    const body = (1 - ss(0, 0.4, state.dive || 0)) * 0.026 * share;
    for (let i = 1; i < paths.length && body > 0.001; i++) {
      const a = paths[i - 1].pts, b = paths[i].pts;
      for (let k = 1; k < Math.min(a.length, b.length); k++) {
        const last = k === 8;
        out.quad(P(...a[k - 1]), P(...b[k - 1]), P(...a[k]), P(...b[k]), a[k - 1][0], a[k][0], COLOURS[name], body, last ? 0 : body);
      }
    }
  }
  for (const [u, w] of SKEW) {
    const r = path(system, u, w, { s, objY, zStart, past: view.H > view.W ? 3 : 7 });
    if (r) strand(r, COLOURS.e, 0.13 * (1 - 0.7 * colour), 0.9 * thin);
  }
  if (dense > 0.001) {
    for (const u of DENSE) {
      const r = path(system, u, 0, { s, objY, zStart, past: view.H > view.W && !state.dive ? 3 : 7 });
      if (r) strand(r, COLOURS.e, 0.17 * dense, 0.8);
    }
  }

  // Faint partial reflection from each surface: d - 2(d.n)n, the same ray data.
  if (reflect && solid > 0.01) {
    for (const u of [-0.96, -0.55, 0.55, 0.96]) {
      const r = path(system, u, 0, { s, objY, zStart });
      if (!r || r.blocked) continue;
      for (const i of [0, 2, 3, 5]) {
        const d = r.ray.dirs[i], n = r.ray.normals[i + 1], p = r.ray.points[i + 1];
        const k = 2 * (d[0] * n[0] + d[1] * n[1] + d[2] * n[2]);
        const back = [d[0] - k * n[0], d[1] - k * n[1], d[2] - k * n[2]];
        const L = 3;
        const q = [p[2] + L * back[2], p[1] + L * back[1], p[0] + L * back[0]];
        out.line(P(p[2], p[1], p[0]), P(...q), p[2], p[2], COLOURS.e, 0.17 * solid, 0, 0.9);
      }
    }
  }

  // Image plane.
  const zi = zs[6];
  const screen = 0.3 * (1 - ss(0, 0.2, state.dive || 0));
  if (screen > 0.001) out.line(P(zi, -1.5), P(zi, 1.5), zi, zi, COLOURS.glass, screen, screen, 1);

  // Glass edges, or the hairline arcs of the paper calculation.
  for (const i of ELEMENTS) {
    const sec = section(system, zs, i);
    const front = sec.front.map(([z, y]) => P(z, y));
    const back = sec.back.map(([z, y]) => P(z, y));
    const zf = sec.front.map((p) => p[0]), zb = sec.back.map((p) => p[0]);
    const edge = mix(0.62, 0.17, solid);
    poly(front, zf, COLOURS.glass, edge, thin);
    poly(back, zb, COLOURS.glass, edge, thin);
    if (solid < 0.01) continue;
    const n = front.length - 1;
    for (const j of [0, n]) out.line(front[j], back[j], zf[j], zb[j], COLOURS.glass, 0.09 * solid, 0.09 * solid, thin);
    // Section face: flint a little brighter than crown (higher index).
    const tint = (system[i].medium === 'SF2' ? 0.075 : 0.038) * solid;
    for (let j = 1; j <= n; j++) {
      out.quad(front[j - 1], front[j], back[j - 1], back[j], zf[j], zb[j], COLOURS.glass, tint, tint);
    }
    // Rims, nearer half brighter.
    for (const [list, j] of [[sec.front, 0], [sec.back, 0]]) {
      const z = list[j][0], r = sec.semi;
      let prev = null, pa = 0;
      for (let t = 0; t <= 72; t++) {
        const a = (t / 72) * Math.PI * 2;
        const p = P(z, r * Math.cos(a), r * Math.sin(a));
        // Bright only where a lamp up and to one side would catch the ground edge.
        const catchA = Math.max(0, Math.cos(a - 0.6)) ** 7, catchB = Math.max(0, Math.cos(a - 3.75)) ** 12;
        const al = (0.035 + 0.58 * catchA + 0.3 * catchB) * solid;
        if (prev) out.line(prev, p, z, z, COLOURS.glass, pa, al, thin);
        prev = p; pa = al;
      }
    }
  }
  return { focus: P(zi, path(system, 0, 0, { s, objY })?.ray.image[1] ?? 0), P };
}
