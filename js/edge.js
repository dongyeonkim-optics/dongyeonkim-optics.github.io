// Colours of what the scenes put along their edges, for the parts of the page that sit beside them.
export const DARK = '#000', PAPER = '#ecebe5';
export const step = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// The air scene's top and bottom edges: its iris (see air/draw.js) has passed them while the
// circle's radius is under half the height.
export function airEdge(u, W, H) {
  if (u >= 7.7) return step(7.7, 8, u) * (Math.hypot(W, H) / 2 + 4) > H / 2 ? PAPER : DARK;
  const far = Math.hypot(W, H) / 2 + 40, t = step(0.12, 0.98, u);
  return t > 0 && far * Math.pow(5.5 / far, Math.pow(t, 0.92)) < H / 2 ? DARK : PAPER;
}
