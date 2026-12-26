// The scroll timeline as pure functions of u (viewport heights scrolled). Same u, same picture.
import { HAND, FINAL, blend, pupil, spot, vertices } from './optics.js';

export const END = 7;
export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const ss = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
export const mix = (a, b, t) => a + (b - a) * t;

/** Text visibility per beat: [fade in from, fully in, fully out from, gone]. */
export const WINDOWS = {
  name: [-1, -0.5, 0.35, 0.5],
  tag: [-1, -0.5, 0.35, 0.5],
  statement: [0.5, 0.68, 1.15, 1.45],
  why: [1.78, 2.0, 2.3, 2.45],
  hand: [2.5, 2.75, 3.38, 3.52],
  tools: [3.55, 3.75, 4.4, 4.54],
  result: [4.56, 4.74, 5.22, 5.42],
};
export const visibility = (u, [a, b, c, d]) => ss(a, b, u) * (1 - ss(c, d, u));

/** 1 = final glass, 0 = the hand calculation. */
export const shape = (u) => clamp(1 - ss(2.3, 2.75, u) + ss(3.5, 4.0, u));
export const colour = (u) => ss(3.55, 3.85, u) * (1 - ss(4.45, 4.75, u));
export const insetAlpha = (u) => ss(2.6, 2.85, u) * (1 - ss(5.22, 5.45, u));
export const ringAlpha = (u) => ss(1.8, 2.02, u) * (1 - ss(5.22, 5.45, u));
export const dive = (u) => ss(5.35, 6.35, u);
export const opening = (u) => ss(6.3, 6.95, u);
export const systemAt = (u) => blend(shape(u));

export const isTall = (W, H) => W / H < 0.85;

// Focus of the final design: the fixed point every framing hangs from.
export const Z_FOCUS = vertices(FINAL)[6];

/** Camera: where the focus sits on screen, px per mm, and the direction of the optical axis. */
export function framing(u, W, H) {
  const move = ss(1.15, 1.9, u);
  let a, b;
  if (isTall(W, H)) {
    // on a phone the drawing sits close over the words, and moves down once the name has left
    const phone = W <= 500;
    a = { fx: (phone ? 0.92 : 0.91) * W, fy: (phone ? mix(H < 720 ? 0.325 : 0.345, 0.46, ss(0.36, 0.68, u)) : 0.27) * H, k: W / (phone ? 33.5 : 36), th: 0 };
    b = { fx: 0.36 * W, fy: 0.55 * H, k: Math.min((H * 0.52) / 33, (W * 0.36) / 4.5), th: Math.PI / 2 };
  } else {
    a = { fx: 0.86 * W, fy: (H < 420 ? 0.23 : 0.32) * H, k: Math.min(W / 40, (H * (H < 420 ? 0.34 : 0.5)) / 9), th: 0 };
    b = { fx: 0.81 * W, fy: (H < 420 ? 0.25 : 0.355) * H, k: Math.min(W / 37, (H * (H < 420 ? 0.4 : 0.49)) / 8.6), th: 0 };
  }
  // Interpolate where the middle of the instrument sits (not the focus), so it turns in place.
  const HALF = 15 * 0.956; // mm on screen from the focus back to the middle
  const middle = (c) => [c.fx - c.k * HALF * Math.cos(c.th), c.fy - c.k * HALF * Math.sin(c.th)];
  const [ax, ay] = middle(a), [bx, by] = middle(b);
  const k = mix(a.k, b.k, move), th = mix(a.th, b.th, move);
  const f = {
    fx: mix(ax, bx, move) + k * HALF * Math.cos(th), fy: mix(ay, by, move) + k * HALF * Math.sin(th),
    k, th, zf: Z_FOCUS, base: b.k,
  };
  const d = dive(u);
  if (d > 0) {
    f.k *= Math.exp(Math.log(420) * Math.pow(d, 1.25));
    const c = ss(0, 0.45, d);
    f.fx = mix(f.fx, W / 2, c);
    f.fy = mix(f.fy, H / 2, c);
  }
  return f;
}

// Focus inset: one field of view for every state (half width in um).
export const FIELD = 11;
export const BAR = 5;
const SAMPLE = pupil(220);
const handHits = spot(HAND, SAMPLE).points;
const finalHits = spot(FINAL, SAMPLE).points;
/** Dots travel straight from the hand hits to the final hits (a transition, not a design). */
export const dots = (s) => handHits.map(([x, y], i) => [mix(x, finalHits[i][0], s), mix(y, finalHits[i][1], s)]);
