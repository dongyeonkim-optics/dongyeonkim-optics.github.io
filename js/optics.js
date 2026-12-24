// Sequential meridional/skew ray tracer for spherical surfaces. Pure: no DOM, no three.
// Units: mm (wavelengths in um). z is the optical axis, surface 1 vertex at z = 0.

const GLASS = {
  BK7: { B: [1.03961212, 0.231792344, 1.01046945], C: [0.00600069867, 0.0200179144, 103.560653] },
  SF2: { B: [1.40301821, 0.231767504, 0.939056586], C: [0.0105795466, 0.0493226978, 112.405955] },
};

export const LINES = { F: 0.4861, e: 0.5461, C: 0.6563 };
export const OBJECT_DISTANCE = 170;
export const STOP_RADIUS = 4.2513;
// Report values: the only numbers the page is allowed to show.
export const REPORT = { handRMS: 5.88, finalRMS: 0.72, airy: 1.33, airyExact: 1.334 };

export function index(medium, w) {
  if (medium === 'air') return 1;
  const { B, C } = GLASS[medium];
  const w2 = w * w;
  let n2 = 1;
  for (let i = 0; i < 3; i++) n2 += (B[i] * w2) / (w2 - C[i]);
  return Math.sqrt(n2);
}

const surf = (R, t, medium, semi) => ({ R, t, medium, semi });
export const HAND = [
  surf(15.079, 0, 'BK7', 4.25), surf(-15.079, 0, 'SF2', 4.25), surf(-95.833, 18.889, 'air', 4.25),
  surf(7.539, 0, 'BK7', 2.69), surf(-7.539, 0, 'SF2', 2.69), surf(-47.916, 8.5, 'air', 2.69),
];
export const FINAL = [
  surf(16.392, 1.5, 'BK7', 4.25), surf(-13.676, 0.5, 'SF2', 4.25), surf(-81.204, 16.9605, 'air', 4.25),
  surf(7.309, 1.0, 'BK7', 2.69), surf(-10.601, 0.5, 'SF2', 2.69), surf(-226.184, 8.53446, 'air', 2.69),
];

/** Transition shapes only (never a labelled design): curvature and thickness interpolated. */
export function blend(s) {
  if (s <= 0) return HAND;
  if (s >= 1) return FINAL;
  return HAND.map((a, i) => {
    const b = FINAL[i];
    return surf(1 / ((1 - s) / a.R + s / b.R), a.t + (b.t - a.t) * s, a.medium, a.semi);
  });
}

export function vertices(system) {
  const z = [];
  let at = 0;
  for (const s of system) { z.push(at); at += s.t; }
  z.push(at); // image plane
  return z;
}

export const sag = (R, r) => R - Math.sign(R) * Math.sqrt(R * R - r * r);

/**
 * Trace one ray. o, d are [x, y, z]; d need not be normalised.
 * Returns { points, dirs, image, normals } or null (miss / total internal reflection).
 */
export function trace(system, o, d, wavelength = LINES.e) {
  const zs = vertices(system);
  let [px, py, pz] = o;
  let len = Math.hypot(d[0], d[1], d[2]);
  let dx = d[0] / len, dy = d[1] / len, dz = d[2] / len;
  let n = 1;
  const points = [[px, py, pz]], dirs = [[dx, dy, dz]], normals = [null];
  for (let i = 0; i < system.length; i++) {
    const { R, medium } = system[i];
    const cz = zs[i] + R;
    const ox = px, oy = py, oz = pz - cz;
    const b = ox * dx + oy * dy + oz * dz;
    const disc = b * b - (ox * ox + oy * oy + oz * oz - R * R);
    if (disc < 0) return null;
    // Take the root on the vertex side of the sphere. It may be negative (virtual
    // propagation through the zero-thickness hand model), as in sequential tracers.
    const t = -b - Math.sign(R) * Math.sign(dz) * Math.sqrt(disc);
    px += t * dx; py += t * dy; pz += t * dz;
    let nx = px / R, ny = py / R, nz = (pz - cz) / R; // points along -z at the vertex
    if (nz > 0) { nx = -nx; ny = -ny; nz = -nz; }
    const n2 = index(medium, wavelength);
    const eta = n / n2;
    const ci = -(nx * dx + ny * dy + nz * dz);
    const k = 1 - eta * eta * (1 - ci * ci);
    if (k < 0) return null;
    const f = eta * ci - Math.sqrt(k);
    dx = eta * dx + f * nx; dy = eta * dy + f * ny; dz = eta * dz + f * nz;
    n = n2;
    points.push([px, py, pz]); dirs.push([dx, dy, dz]); normals.push([nx, ny, nz]);
  }
  const t = (zs[system.length] - pz) / dz;
  const image = [px + t * dx, py + t * dy, zs[system.length]];
  points.push(image);
  return { points, dirs, normals, image };
}

/** Ray from the object point (height objY) through pupil point (x, y) on surface 1. */
export function fromObject(system, x, y, wavelength = LINES.e, objY = 0) {
  // (x, y) is the point on the curved first surface, so |(x, y)| = 4.2513 is the report's marginal ray.
  const reach = OBJECT_DISTANCE + sag(system[0].R, Math.hypot(x, y));
  return trace(system, [0, objY, -OBJECT_DISTANCE], [x, y - objY, reach], wavelength);
}

/** Uniform-area pupil sample (sunflower), unit disk. */
export function pupil(count) {
  const out = [];
  const golden = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < count; i++) {
    const r = Math.sqrt((i + 0.5) / count);
    out.push([r * Math.cos(i * golden), r * Math.sin(i * golden)]);
  }
  return out;
}

/** Image-plane hits relative to their centroid, in um, plus RMS radius. */
export function spot(system, sample, wavelength = LINES.e, centre = null) {
  const hits = [];
  for (const [u, v] of sample) {
    const ray = fromObject(system, u * STOP_RADIUS, v * STOP_RADIUS, wavelength);
    if (ray) hits.push([ray.image[0] * 1000, ray.image[1] * 1000]);
  }
  let cx = 0, cy = 0;
  for (const h of hits) { cx += h[0] / hits.length; cy += h[1] / hits.length; }
  if (centre) [cx, cy] = centre;
  let sum = 0;
  const points = hits.map(([x, y]) => { sum += (x - cx) ** 2 + (y - cy) ** 2; return [x - cx, y - cy]; });
  return { points, rms: Math.sqrt(sum / hits.length), centroid: [cx, cy] };
}
