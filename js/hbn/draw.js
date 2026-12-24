// Canvas drawing: an ink plate of the sheet, seen through a perspective camera. No state besides sprites.
import { A, BOND, siteB, siteN, relaxN, isVacancy, isCarbon, drawnScale } from './model.js';

export const INK = '#131311';
export const PAPER = '#ecebe5';
const DIM = '#55524b';
const STICK = '#2e2d2a';
const FONT = "'STIX Two Text', 'STIXGeneral', 'Times New Roman', serif";
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const ss = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
export const mix = (a, b, t) => a + (b - a) * t;
const hex = (c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
export const mixHex = (a, b, t) => { const q = hex(b); return `rgb(${hex(a).map((v, i) => Math.round(mix(v, q[i], t))).join(',')})`; };

const RADIUS = { B: 0.35, N: 0.41, C: 0.39 }; // drawn radius, angstrom

/** Engraved atoms: hatching that follows the ball, drawn once and scaled. */
export function makeSprites() {
  const make = (kind) => {
    const S = 192, c = document.createElement('canvas');
    c.width = c.height = S;
    const g = c.getContext('2d');
    const r = S / 2 - 5, m = S / 2;
    g.translate(m, m);
    g.beginPath(); g.arc(0, 0, r, 0, 7); g.save(); g.clip();
    g.fillStyle = kind === 'N' ? INK : kind === 'C' ? '#c9c6bc' : PAPER;
    g.fillRect(-m, -m, S, S);
    g.strokeStyle = kind === 'N' ? PAPER : INK;
    g.lineCap = 'round';
    if (kind === 'N') {
      // light catches the upper left: a few paper lines on the dark ball
      for (let k = 0; k < 5; k++) {
        g.globalAlpha = 0.9 - k * 0.15; g.lineWidth = 4.4 - k * 0.6;
        g.beginPath(); g.arc(0, 0, r - 13 - k * 11, Math.PI * (1.02 + k * 0.035), Math.PI * (1.48 - k * 0.035)); g.stroke();
      }
    } else {
      // contour hatching, heavier toward the lower right
      for (let k = 0; k < 8; k++) {
        g.lineWidth = 4.6 - k * 0.45;
        g.beginPath(); g.arc(-r * 0.34, -r * 0.34, r * 1.33 - k * 9.5, -0.25, Math.PI / 2 + 0.25); g.stroke();
      }
      if (kind === 'C') {
        g.lineWidth = 2.4;
        for (let d = -r * 2; d < r * 2; d += 17) { g.beginPath(); g.moveTo(d - r, r); g.lineTo(d + r, -r); g.stroke(); }
        g.globalAlpha = 1; g.fillStyle = '#dedbd2'; g.beginPath(); g.arc(0, 0, r * 0.47, 0, 7); g.fill();
      }
    }
    g.restore();
    g.globalAlpha = 1; g.strokeStyle = INK; g.lineWidth = 6; g.beginPath(); g.arc(0, 0, r, 0, 7); g.stroke();
    g.fillStyle = kind === 'N' ? PAPER : INK;
    g.textAlign = 'center'; g.textBaseline = 'alphabetic';
    g.font = `600 ${Math.round(S * 0.42)}px ${FONT}`;
    if (kind === 'B') { g.lineWidth = 12; g.strokeStyle = PAPER; g.lineJoin = 'round'; g.strokeText(kind, 0, S * 0.145); }
    g.fillText(kind, 0, S * 0.145);
    return c;
  };
  return { B: make('B'), N: make('N'), C: make('C') };
}

/** Camera above the sheet: elevation phi, yaw, ppa = pixels per angstrom at the target. */
export function camera({ ppa, phi, yaw, cx, cy, F, tx = 0.7, ty = 0 }) {
  const d = F / ppa, cp = Math.cos(phi), sp = Math.sin(phi), cw = Math.cos(yaw), sw = Math.sin(yaw);
  return (x, y, z = 0) => {
    const px = x - tx, py = y - ty;
    const X = px * cw - py * sw, Y = px * sw + py * cw;
    const depth = Math.max(d * 0.05, Y * cp - z * sp + d);
    const s = F / depth;
    return [cx + s * X, cy - s * (Y * sp + z * cp), s];
  };
}

function poly(g, P, pts) {
  g.beginPath();
  pts.forEach(([x, y, z], i) => { const p = P(x, y, z); g[i ? 'lineTo' : 'moveTo'](p[0], p[1]); });
  g.closePath();
}

/** The whole sheet as a tone with an edge; seen edge-on it is one line. */
export function drawSheet(g, P, alpha, edge) {
  if (alpha <= 0) return;
  g.save(); g.globalCompositeOperation = 'destination-over';
  const X = 1500, Y = 700;
  poly(g, P, [[-X, -Y], [X, -Y], [X, Y], [-X, Y]]);
  g.globalAlpha = alpha * 0.085; g.fillStyle = INK; g.fill();
  g.globalAlpha = alpha * edge; g.strokeStyle = INK; g.lineWidth = 1.6; g.stroke();
  g.restore();
}

/**
 * Far off, the lattice is only a grain: dots on lattice sites. While sites are closer than a few pixels only every
 * 2nd, 4th, 8th... one is drawn, and the ones between fade in on the way down, so there is always texture to fall into.
 */
export function drawGrain(g, P, W, H, { ppa, radius, alpha }) {
  if (alpha <= 0) return;
  const level = Math.max(0, Math.log2(8 / (A * ppa)));
  const step = 2 ** Math.floor(level), fade = 1 - (level - Math.floor(level));
  const r = clamp(ppa * 0.3, 0.75, 4);
  const R = Math.min(radius / ppa, 1500);
  const rows = Math.ceil(Math.min(R, 700) / (A * 0.866 * step));
  g.fillStyle = INK;
  // dots shrink with distance, so the tone stays even into the far field instead of piling up dark
  const dot = (p, base) => { if (p[0] > -4 && p[0] < W + 4 && p[1] > -4 && p[1] < H + 4) { const size = base * Math.min(1.3, p[2] / ppa); g.fillRect(p[0] - size, p[1] - size, 2 * size, 2 * size); } };
  for (let m = -rows; m <= rows; m++) {
    const j = m * step, y = j * A * 0.866;
    const half = Math.ceil(Math.sqrt(Math.max(0, R * R - y * y)) / (A * step)), mid = Math.round(-j / 2 / step);
    for (let q = mid - half; q <= mid + half; q++) {
      const i = q * step, x = i * A + (j * A) / 2;
      // sites that also belong to the coarser set stay solid, the others are arriving
      const stays = (m & 1) === 0 && (q & 1) === 0;
      g.globalAlpha = alpha * (stays ? 1 : level > 0 ? fade : 1);
      if (level > 0) dot(P(x, y), r);
      else { dot(P(x, y), r * 0.6); dot(P(x + BOND * 0.866, y + BOND / 2), r); }
    }
  }
  g.globalAlpha = 1;
}

/** Atoms and bonds within `reach` of the defect. `strip` cuts a thin slice for the side view. */
export function drawLattice(g, P, W, H, o) {
  const { ppa, eps, swap, lost, reach, strip, sprites, meshA, atomA, rest, alpha } = o;
  if (alpha <= 0 || (meshA <= 0 && atomA <= 0)) return;
  const k = drawnScale(eps);
  const atoms = [], bonds = [], ghosts = [];
  const rows = Math.ceil(Math.min(reach, strip) / (A * 0.866)) + 1;
  const inside = (x, y) => x * x + y * y <= reach * reach && Math.abs(y) <= strip;
  const at = (i, j, kind) => {
    let [x, y] = kind === 'N' ? siteN(i, j) : siteB(i, j);
    if (kind === 'N') { const [rx, ry] = relaxN(i, j); x += rx * lost; y += ry * lost; }
    return [x * k, y * k];
  };
  for (let j = -rows; j <= rows; j++) {
    const half = Math.ceil(reach / A) + 1, mid = Math.round(-j / 2);
    for (let i = mid - half; i <= mid + half; i++) {
      const b = at(i, j, 'B'), nn = at(i, j, 'N');
      const vac = isVacancy(i, j), car = isCarbon(i, j);
      if (inside(...b)) {
        const p = P(b[0], b[1]);
        if (p[0] > -60 && p[0] < W + 60 && p[1] > -60 && p[1] < H + 60) {
          if (vac) {
            if (lost < 1) { const q = P(b[0], b[1], 3.2 * ss(0, 1, lost)); atoms.push([q, 'B', 1 - ss(0.35, 1, lost)]); }
          } else if (car) {
            if (swap < 0.5) { const q = P(b[0], b[1], 3 * ss(0, 0.5, swap)); atoms.push([q, 'B', 1 - ss(0.2, 0.5, swap)]); }
            else { const q = P(b[0], b[1], 3 * (1 - ss(0.5, 1, swap))); atoms.push([q, 'C', ss(0.5, 0.8, swap)]); }
            if (rest > 0) ghosts.push([siteB(i, j), 'C']);
          } else {
            atoms.push([p, 'B', 1]);
            if (rest > 0) ghosts.push([siteB(i, j), 'B']);
          }
        }
      }
      if (inside(...nn)) {
        const p = P(nn[0], nn[1]);
        if (p[0] > -60 && p[0] < W + 60 && p[1] > -60 && p[1] < H + 60) {
          atoms.push([p, 'N', 1]);
          if (rest > 0) ghosts.push([siteN(i, j), 'N']);
        }
      }
      // each boron site has three nitrogens
      for (const [ni, nj] of [[i, j], [i - 1, j], [i, j - 1]]) {
        const m = at(ni, nj, 'N');
        if (!inside(...b) || !inside(...m)) continue;
        const a = vac ? 1 - ss(0, 0.45, lost) : 1;
        if (a > 0) bonds.push([P(b[0], b[1]), P(m[0], m[1]), a]);
      }
    }
  }
  // bonds: full ones in one path, then fading ones singly
  const width = clamp(ppa * 0.11, 0.8, 7);
  const lines = (list, w, style, a) => {
    g.lineWidth = w; g.strokeStyle = style; // one solid stroke per bond
     g.globalAlpha = a; g.beginPath();
    for (const [p, q] of list) { g.moveTo(p[0], p[1]); g.lineTo(q[0], q[1]); }
    g.stroke();
  };
  g.lineCap = 'round';
  const full = bonds.filter((b) => b[2] >= 1);
  const boost = mix(0.4, 1, atomA);
  lines(full, width, STICK, alpha * meshA * boost);
  for (const b of bonds) if (b[2] < 1) {
    lines([b], width, STICK, alpha * meshA * b[2]);
  }
  if (rest > 0 && atomA > 0) {
    g.setLineDash([3, 3.5]); g.lineWidth = 1.1; g.strokeStyle = DIM; g.globalAlpha = alpha * rest * atomA;
    for (const [[x, y], kind] of ghosts) { const p = P(x, y); g.beginPath(); g.arc(p[0], p[1], RADIUS[kind] * p[2], 0, 7); g.stroke(); }
    g.setLineDash([]);
  }
  if (atomA > 0) {
    atoms.sort((a, b) => a[0][1] - b[0][1]);
    for (const [p, kind, a] of atoms) {
      const r = RADIUS[kind] * p[2];
      if (a <= 0) continue;
      g.globalAlpha = alpha * atomA * a;
      g.drawImage(sprites[kind], p[0] - r * 1.05, p[1] - r * 1.05, r * 2.1, r * 2.1);
    }
  }
  g.globalAlpha = 1;
}

/** Fade everything drawn so far toward the edges of an ellipse. */
export function vignette(g, W, H, cx, cy, rx, ry, solid = 0.7) {
  g.save();
  g.globalCompositeOperation = 'destination-in';
  g.translate(cx, cy); g.scale(rx, ry);
  const gr = g.createRadialGradient(0, 0, solid, 0, 0, 1);
  gr.addColorStop(0, '#000'); gr.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = gr;
  g.fillRect((-cx - 10) / rx, (-cy - 10) / ry, (W + 20) / rx, (H + 20) / ry);
  g.restore();
}

function arrow(g, a, b, head, width, color) {
  const t = Math.atan2(b[1] - a[1], b[0] - a[0]);
  const bx = b[0] - Math.cos(t) * head * 0.9, by = b[1] - Math.sin(t) * head * 0.9;
  g.strokeStyle = g.fillStyle = color; g.lineWidth = width; g.lineCap = 'butt';
  g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(bx, by); g.stroke();
  g.beginPath(); g.moveTo(b[0], b[1]);
  for (const s of [0.42, -0.42]) g.lineTo(b[0] - Math.cos(t + s) * head, b[1] - Math.sin(t + s) * head);
  g.fill();
}

/** The defect's spin: one arrow through the vacancy and the field of a small magnet. It stays along the sheet normal. */
export function drawSpin(g, P, { alpha, grow, color, halo }) {
  if (alpha <= 0 || grow <= 0) return;
  const s = P(0, 0)[2];
  g.save();
  // field lines of a dipole, r = L sin^2(theta), in the plane facing the viewer
  g.strokeStyle = color; g.lineWidth = clamp(s * 0.02, 1, 1.8);
  for (const L of [1.5, 2.5]) for (const side of [-1, 1]) {
    g.globalAlpha = alpha * grow * (L > 2 ? 0.4 : 0.7);
    g.beginPath();
    for (let q = 0; q <= 40; q++) {
      const th = 0.12 + (q / 40) * (Math.PI - 0.24);
      const r = L * Math.sin(th) ** 2 * grow;
      const along = r * Math.cos(th), out = r * Math.sin(th) * side;
      const p = P(out, 0, along);
      g[q ? 'lineTo' : 'moveTo'](p[0], p[1]);
    }
    g.stroke();
  }
  g.globalAlpha = alpha;
  const len = 2.7 * grow;
  const a = P(0, 0, -len * 0.62), b = P(0, 0, len);
  const w = clamp(s * 0.13, 3, 9);
  arrow(g, a, b, w * 3, w + 4, halo);
  arrow(g, a, b, w * 2.7, w, color);
  g.restore();
}

/** Arrows pulling the sheet outward, longer the more it is stretched. */
export function drawPull(g, P, eps, alpha, [left, right] = [-4.7, 6.1], reach = 1) {
  if (alpha <= 0) return;
  g.save(); g.globalAlpha = alpha;
  const len = (0.6 + eps * 0.75) * reach;
  for (const [x, y, dx, dy] of [[left, 0, -1, 0], [right, 0, 1, 0], [0.7, 3.9, 0, 1], [0.7, -3.9, 0, -1]]) {
    const a = P(x, y, 0.7), b = P(x + dx * len, y + dy * len, 0.7);
    arrow(g, a, b, 15, 9, PAPER); arrow(g, a, b, 13, 3.2, INK);
  }
  g.restore();
}

export function label(g, text, x, y, { align = 'left', alpha = 1, size = 17, color = INK, italic = false, halo = null } = {}) {
  if (alpha <= 0) return;
  g.save(); g.globalAlpha = alpha;
  g.font = `${italic ? 'italic ' : ''}${size}px ${FONT}`;
  g.textAlign = align;
  const w = g.measureText(text).width, x0 = align === 'right' ? x - w : align === 'center' ? x - w / 2 : x;
  if (halo) { g.strokeStyle = halo; g.lineWidth = 6; g.lineJoin = 'round'; g.strokeText(text, x, y); }
  else { g.fillStyle = PAPER; g.fillRect(x0 - 4, y - size * 0.86, w + 8, size * 1.18); }
  g.fillStyle = color; g.fillText(text, x, y);
  g.restore();
}

/** A label held off a point by a hairline. */
export function callout(g, text, from, to, alpha, size) {
  to = [to[0], Math.max(to[1], size * 1.1)];
  if (alpha <= 0) return;
  g.save(); g.globalAlpha = alpha; g.strokeStyle = INK; g.lineWidth = 1;
  g.beginPath(); g.moveTo(from[0], from[1]); g.lineTo(to[0], to[1]); g.stroke(); g.restore();
  label(g, text, to[0] + (to[0] < from[0] ? -5 : 5), to[1] + size * 0.3, { align: to[0] < from[0] ? 'right' : 'left', alpha, size });
}

/** Something to measure, just under the sheet. An illustration, not a calculation. */
export function drawSample(g, P, alpha) {
  if (alpha <= 0) return;
  g.save();
  const z = -3.1, X0 = -7.5, X1 = 8.5, Y0 = -1.6, Y1 = 1.6;
  const face = [[X0, Y0, z], [X1, Y0, z], [X1, Y0, z - 1.3], [X0, Y0, z - 1.3]];
  g.globalAlpha = alpha; g.strokeStyle = INK; g.lineWidth = 1.4;
  poly(g, P, face); g.fillStyle = PAPER; g.fill(); g.save(); g.clip();
  g.lineWidth = 1;
  for (let x = X0 - 2; x < X1 + 2; x += 0.42) {
    const a = P(x, Y0, z - 1.3), b = P(x + 1.1, Y0, z);
    g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.stroke();
  }
  g.restore(); g.lineWidth = 1.4; poly(g, P, face); g.stroke();
  poly(g, P, [[X0, Y0, z], [X1, Y0, z], [X1, Y1, z], [X0, Y1, z]]); g.fillStyle = PAPER; g.fill(); g.stroke();
  // the thing being sensed, and its field reaching the defect
  g.setLineDash([2, 5]); g.lineWidth = 1.3;
  for (const w of [0.7, 1.5, 2.5]) {
    g.beginPath();
    for (let q = 0; q <= 30; q++) {
      const t = (q / 30) * Math.PI;
      const p = P(-Math.cos(t) * w, 0, z + Math.sin(t) * (1.1 + w * 0.62));
      g[q ? 'lineTo' : 'moveTo'](p[0], p[1]);
    }
    g.stroke();
  }
  g.setLineDash([]);
  const c = P(0, 0, z);
  g.fillStyle = INK; g.beginPath(); g.arc(c[0], c[1], 0.3 * c[2], Math.PI, 0); g.fill();
  g.restore();
}

/** Light aimed at the defect, dashed because that experiment has not been done. */
export function drawProbe(g, P, alpha) {
  if (alpha <= 0) return;
  g.save(); g.globalAlpha = alpha;
  const a = P(5.2, 0, 6.2), b = P(0.9, 0, 1.3);
  g.setLineDash([9, 7]);
  arrow(g, a, b, 14, 2.4, INK);
  g.restore();
}

export const bondLength = BOND;
