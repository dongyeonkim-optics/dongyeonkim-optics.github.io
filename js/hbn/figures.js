// The two flat figures (frequency ruler, Dc graph) as SVG strings, used live and for the still page.
import { freqsAt, FREQ_MAX } from './model.js';

const n = (v) => v.toFixed(1);

/** Frequency ruler W x 130 px. Green marks: the three calculated frequencies; dashed: no stretch. */
export function rulerSVG(W, eps) {
  const x0 = 8, x1 = W - 46, y = 96;
  const X = (f) => x0 + ((x1 - x0) * f) / FREQ_MAX;
  let s = `<path class="axis" d="M${x0} ${y}H${n(x1)}"/>`;
  for (let f = 0; f <= 5000; f += 500) {
    const big = f % 1000 === 0;
    s += `<path class="axis" d="M${n(X(f))} ${y}v${big ? 8 : 4}"/>`;
    if (big && (W > 420 || f % 2000 === 0)) s += `<text class="tick" x="${n(X(f))}" y="${y + 26}">${f}</text>`;
  }
  s += `<text class="unit" x="${n(x1 + 8)}" y="${y + 5}">MHz</text>`;
  const from = freqsAt(0).f;
  freqsAt(eps).f.forEach((f, i) => {
    if (Math.abs(f - from[i]) > 1) s += `<path class="travel" d="M${n(X(from[i]))} ${y - 13}H${n(X(f))}"/>`;
  });
  for (const f of from) s += `<path class="rest" d="M${n(X(f))} ${y - 34}V${y + 7}"/>`;
  const marks = freqsAt(eps).f.map((f) => ({ f, x: X(f) })).sort((a, b) => a.x - b.x);
  // Labels keep a minimum distance; two lines do cross, so the marks themselves may coincide.
  const gap = Math.min(70, (x1 - x0) / 4.6);
  const lab = marks.map((m) => m.x);
  for (let pass = 0; pass < 8; pass++) {
    for (let i = 1; i < lab.length; i++) {
      const short = gap - (lab[i] - lab[i - 1]);
      if (short > 0) { lab[i - 1] -= short / 2; lab[i] += short / 2; }
    }
    for (let i = 0; i < lab.length; i++) lab[i] = Math.min(W - 24, Math.max(24, lab[i]));
  }
  marks.forEach((m, i) => {
    s += `<path class="mark" d="M${n(m.x)} ${y}V${y - 48}"/>`;
    s += `<path class="leader" d="M${n(m.x)} ${y - 48}L${n(lab[i])} ${y - 61}"/>`;
    s += `<text class="value" x="${n(lab[i])}" y="${y - 67}">${Math.round(m.f)}</text>`;
  });
  return s;
}

export const GRAPH_BOX = '0 0 380 250';
/** Dc against biaxial stretch, with the slope per 1 % marked and a dot at eps. */
export function graphSVG(eps) {
  const X = (e) => 66 + (e / 2) * 280;
  const Y = (d) => 26 + ((3000 - d) / 850) * 176;
  const d0 = freqsAt(0).Dc, d1 = freqsAt(1).Dc, d2 = freqsAt(2).Dc;
  let s = `<path class="axis" d="M66 14V212H360"/>`;
  for (const e of [0, 1, 2]) s += `<path class="axis" d="M${X(e)} 212v6"/><text class="tick" x="${X(e)}" y="232">${e ? `+${e}` : 0} %</text>`;
  for (const d of [d0, d2]) s += `<path class="axis" d="M66 ${n(Y(d))}h-6"/><text class="tick end" x="56" y="${n(Y(d) + 5)}">${Math.round(d)}</text>`;
  s += `<text class="unit end" x="56" y="16"><tspan class="it">D</tspan><tspan class="sub" dy="4">c</tspan></text><text class="unit" x="72" y="16">(MHz)</text>`;
  s += `<path class="rest" d="M${X(0)} ${n(Y(d0))}H${X(1)}V${n(Y(d1))}"/>`;
  s += `<text class="note" x="${X(0.5)}" y="${n(Y(d0) - 8)}">1 %</text>`;
  s += `<text class="note start" x="${X(1) + 8}" y="${n((Y(d0) + Y(d1)) / 2)}">\u2212341.8 MHz</text>`;
  s += `<path class="line" d="M${X(0)} ${n(Y(d0))}L${X(2)} ${n(Y(d2))}"/>`;
  s += `<circle class="dot" cx="${n(X(eps))}" cy="${n(Y(freqsAt(eps).Dc))}" r="6.5"/>`;
  return s;
}
