// The beam of the last scene: a straight ray that enters at the left edge and leaves at the right.
// Pure functions; same input, same picture.

export const LENGTH = 3;
export const MAX_STEER = (1 * Math.PI) / 180; // radians either side

const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const smooth = (t) => t * t * (3 - 2 * t);

// [u, distance of the beam head along x, in page widths]
const KEYS = [[0, 0], [0.8, 0.66], [1.7, 0.86], [2.6, 1.12], [LENGTH, 1.2]];

/** Head position in page widths. Never goes back as u grows. */
export function headAt(u) {
  const v = clamp(u, 0, LENGTH);
  let i = 1;
  while (i < KEYS.length - 1 && v > KEYS[i][0]) i++;
  const [a, x] = KEYS[i - 1], [b, y] = KEYS[i];
  return x + (y - x) * smooth((v - a) / (b - a));
}

/**
 * Light travels in a straight line: one entry point, one slope.
 * steer in [-1, 1] tilts the ray about its entry point.
 */
export function beamLine(W, H, steer = 0) {
  const tall = W / H < 0.85;
  const y0 = H * (tall ? 0.43 : 0.52);
  const rise = H * (tall ? 0.27 : 0.34);
  const angle = Math.atan2(rise, W) + clamp(steer, -1, 1) * MAX_STEER;
  const slope = -Math.tan(angle); // screen y grows downward
  return { x0: 0, y0, slope, angle, yAt: (x) => y0 + slope * x };
}

/** Text opacity of each beat: [fade in from, fully in, fully out from, gone]. */
export const WINDOWS = [[-1, -0.5, 0.95, 1.2], [1.2, 1.45, 1.9, 2.1], [2.1, 2.4, 9, 10]];
export function visibility(u, [a, b, c, d]) {
  const s = (p, q) => smooth(clamp((u - p) / (q - p), 0, 1));
  return s(a, b) * (1 - s(c, d));
}
