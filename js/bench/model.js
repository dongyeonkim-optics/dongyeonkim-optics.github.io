// Pure physics of the two experiments. No DOM.
import { TRACE, RUNS } from './data.js';

export const LAB = { lambda: 632.8e-9, d: 0.0805, dErr: 0.0005, patm: 99.32, start: 50, reference: 2.65e-4, gaugeScale: 0.05 };

/** Alternating peaks (+1) and valleys (-1); a turn counts only if the signal then moves by `frac` of its range. */
export function extrema(v, frac = 0.35) {
  const sorted = [...v].sort((a, b) => a - b);
  const h = frac * (sorted[Math.floor(0.98 * v.length)] - sorted[Math.floor(0.02 * v.length)]);
  const out = [];
  let dir = -1, at = 0;
  for (let i = 1; i < v.length; i++) {
    if (dir < 0 ? v[i] < v[at] : v[i] > v[at]) at = i;
    else if (Math.abs(v[i] - v[at]) > h) { out.push({ i: at, kind: dir }); dir = -dir; at = i; }
  }
  return out;
}

/** Fringe phase in cycles along the record. Bright is a whole number, dark a half; it never runs backwards. */
export function phaseOf(v) {
  const ex = extrema(v);
  const peaks = ex.filter((e) => e.kind > 0).map((e) => v[e.i]), valleys = ex.filter((e) => e.kind < 0).map((e) => v[e.i]);
  const median = (a) => [...a].sort((x, y) => x - y)[a.length >> 1];
  const hi = median(peaks), lo = median(valleys);
  const half = (x, a, b) => Math.acos(Math.max(-1, Math.min(1, (2 * x - a - b) / (a - b)))) / (2 * Math.PI); // 0 at bright, 0.5 at dark
  const out = new Array(v.length);
  let k = 0, last = 0;
  for (let i = 0; i < v.length; i++) {
    while (k < ex.length && i > ex[k].i) k++;
    const prev = ex[k - 1], next = ex[k];
    const top = prev && prev.kind > 0 ? v[prev.i] : next && next.kind > 0 ? v[next.i] : hi;
    const bottom = prev && prev.kind < 0 ? v[prev.i] : next && next.kind < 0 ? v[next.i] : lo;
    const t = half(v[i], top, bottom);
    // After the m-th extremum: going dark from a peak, or bright from a valley. The record starts just before valley 1.
    const m = Math.floor(k / 2);
    const raw = !prev ? t : prev.kind < 0 ? m - (k % 2 ? 0 : 1) + 1 - t : m + t;
    last = out[i] = i ? Math.max(last, raw) : raw;
  }
  return out;
}

export const PHASE = phaseOf(TRACE.mv);
export const VALLEYS = extrema(TRACE.mv).filter((e) => e.kind < 0).map((e) => e.i);
/** Whole rings that have passed the center since the first dark one. */
export const countAt = (i) => Math.max(0, Math.floor(PHASE[i] - 0.5));
export const COUNT = countAt(TRACE.mv.length - 1);

/** Scroll position (0..1) to sample: half by time, half by rings, so the fast start is not a blur. */
const KEY = PHASE.map((p, i) => 0.5 * (i / (PHASE.length - 1)) + 0.5 * ((p - PHASE[0]) / (PHASE.at(-1) - PHASE[0])));
export function sampleAt(q) {
  let a = 0, b = KEY.length - 1;
  while (a < b) { const m = (a + b + 1) >> 1; if (KEY[m] <= q) a = m; else b = m - 1; }
  return a;
}

/** Least squares of |pressure change| on fringes: dP = a + b N. */
export function fit(points) {
  const s = (f) => points.reduce((acc, p) => acc + f(p), 0);
  const M = points.length, x = s((p) => p[0]), y = s((p) => p[1]), xy = s((p) => p[0] * p[1]), xx = s((p) => p[0] * p[0]);
  const b = (M * xy - x * y) / (M * xx - x * x), a = (y - b * x) / M;
  const ss = s((p) => (p[1] - a - b * p[0]) ** 2) / (M - 2);
  return { a, b, ub: Math.sqrt((ss * M) / (M * xx - x * x)), M, x, y, xy, xx };
}
export const POINTS = RUNS.flatMap(([dp, ns]) => ns.map((n) => [n, dp]));
export const FIT = fit(POINTS);

export const nMinus1 = (b) => (LAB.lambda * LAB.patm) / (2 * LAB.d * b);
export const slopeFor = (n1) => (LAB.lambda * LAB.patm) / (2 * LAB.d * n1);
export const uncertainty = (f) => nMinus1(f.b) * Math.hypot(f.ub / f.b, LAB.dErr / LAB.d, 0.1 / LAB.patm, LAB.gaugeScale);

/** Rings from a diverging beam: brightness at radius r (0..1) for center phase psi.
 *  Constant phase moves outward as psi grows (refilling), inward as it falls (pumping), taking the cell arm to be the longer one. */
export const RINGS = 5.2;
export const ringLevel = (r, psi) => 0.5 + 0.5 * Math.cos(2 * Math.PI * (psi - RINGS * r * r));
