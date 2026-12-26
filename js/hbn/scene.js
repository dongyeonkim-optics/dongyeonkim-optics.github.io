// Scene 4: a sheet one atom thick. Everything drawn is a function of u, plus the visitor's own stretch.
import { drawnScale, EPS_MAX } from './model.js';
import * as D from './draw.js';
import { rulerSVG, graphSVG } from './figures.js';

const { ss, mix, mixHex } = D;
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));

export const LENGTH = 8.2;

export const WINDOWS = {
  sheet: [-2, -1, 0.72, 0.98],
  defect: [2.3, 2.55, 3.62, 3.8],
  stretch: [3.82, 4.02, 4.98, 5.14],
  calc: [5.16, 5.36, 5.9, 6.04],
  why: [6.08, 6.34, 7.12, 7.34],
};
// Where keyboard focus sends the page.
const FOCUS_U = { why: 6.7, stretch: 4.5 };
const visibility = (u, [a, b, c, d]) => ss(a, b, u) * (1 - ss(c, d, u));
/** Monotone cubic through [x, y] points: the fall's speed changes without jerks. */
function through(pts, x) {
  const n = pts.length;
  if (x <= pts[0][0]) return pts[0][1];
  if (x >= pts[n - 1][0]) return pts[n - 1][1];
  const slope = (i) => (pts[i + 1][1] - pts[i][1]) / (pts[i + 1][0] - pts[i][0]);
  const tangent = (i) => (i === 0 || i === n - 1 ? 0 : (2 * slope(i - 1) * slope(i)) / (slope(i - 1) + slope(i)));
  let i = 0;
  while (x > pts[i + 1][0]) i++;
  const h = pts[i + 1][0] - pts[i][0], t = (x - pts[i][0]) / h, t2 = t * t, t3 = t2 * t;
  return (2 * t3 - 3 * t2 + 1) * pts[i][1] + (t3 - 2 * t2 + t) * h * tangent(i)
    + (-2 * t3 + 3 * t2) * pts[i + 1][1] + (t3 - t2) * h * tangent(i + 1);
}
const scriptedEps = (u) => EPS_MAX * clamp((u - 4.08) / 0.8) - ss(5.16, 5.5, u) - ss(5.98, 6.35, u);

export function create(root) {
  const still = { update() {}, resize() {}, dispose() {} };
  const stage = root.querySelector('.hbn-stage');
  if (!stage || matchMedia('(prefers-reduced-motion: reduce)').matches) return still;
  const canvas = document.createElement('canvas');
  const g = canvas.getContext('2d');
  if (!g) return still;
  canvas.setAttribute('aria-hidden', 'true');
  canvas.className = 'hbn-canvas';

  const q = (s) => stage.querySelector(s);
  const beats = Object.keys(WINDOWS).map((name) => [name, q(`[data-beat="${name}"]`)]);
  const ruler = q('.hbn-ruler'), rulerEl = q('.hbn-ruler svg'), graph = q('.hbn-graph'), graphEl = q('.hbn-graph svg');
  const stillRuler = rulerEl.innerHTML, stillBox = rulerEl.getAttribute('viewBox'), stillGraph = graphEl.innerHTML;

  const control = document.createElement('div');
  control.className = 'hbn-control';
  control.innerHTML = `<label><span>Stretch</span><input type="range" min="0" max="${EPS_MAX}" step="0.05" value="0"></label><output></output>`;
  const input = control.querySelector('input'), output = control.querySelector('output');
  ruler.before(control);
  stage.prepend(canvas);
  root.classList.add('live');
  root.style.setProperty('--len', LENGTH);

  let sprites = null;
  let W = 0, H = 0, dpr = 1, u = 0, near = true, raf = 0, dead = false;
  let user = null; // { eps, u }: a stretch chosen by hand, held until the page moves on
  let drag = null, px = 0, py = 0;
  let lastFig = '';

  const later = () => { if (!raf && !dead) raf = requestAnimationFrame(() => { raf = 0; render(); }); };

  const epsNow = () => {
    const s = scriptedEps(u);
    if (!user) return s;
    const t = ss(0.08, 0.45, Math.abs(u - user.u));
    if (t >= 1 || u < 3.75 || u > 5.3) { user = null; return s; }
    return mix(user.eps, s, t);
  };

  const layout = () => {
    const tall = W / H < 0.85;
    const edge = Math.min(112, Math.max(22, W * 0.06));
    return tall
      ? { tall, edge, cx: W * 0.5, cy: H * 0.245, aw: W, ah: H * 0.43, rx: W * 0.62, ry: H * 0.222 }
      : { tall, edge, cx: W * 0.678, cy: H * 0.4, aw: W * 0.6, ah: H * 0.7, rx: W * 0.32, ry: H * 0.4 };
  };

  const render = () => {
    if (dead || !near || !W || !sprites) return;
    const L = layout();
    const side = ss(6.0, 6.6, u);
    const dark = ss(7.35, 7.9, u);
    const ink = 1 - ss(7.28, 7.68, u);
    const eps = epsNow();

    const far = (W * (L.tall ? 0.9 : 0.84)) / 3000;
    const close = L.tall ? Math.min(L.aw / 11.2, L.ah / 10) : Math.min(L.aw / 13.6, L.ah / 10.6);
    // pixels per angstrom against u: quickly through the featureless scales, slowly where atoms appear
    const lf = Math.log(far), lc = Math.log(close);
    const lp = through([[0.5, lf], [0.85, Math.log(Math.max(far * 2.2, 0.5))], [1.15, Math.log(1.7)], [1.45, Math.log(4)],
      [1.8, Math.log(10)], [2.1, Math.log(24)], [2.4, lc]], u);
    const t = (lp - lf) / (lc - lf);
    let ppa = Math.exp(lp);
    ppa *= mix(1, L.tall ? 0.95 : 1.0, side);
    const rise = ss(0.06, 0.82, t);
    let phi = mix(0.022, 1.14, rise) + py * 0.02 * rise;
    phi = mix(phi, 0.17, side);
    const yaw = mix(0.32 * (1 - t) + px * 0.025, 0, side);
    const arrive = ss(0.02, 0.6, t);
    const cx = mix(W * 0.5, L.cx, arrive);
    const cy = mix(H * 0.4, L.cy, arrive) + side * H * (L.tall ? 0.01 : 0.03);
    const P = D.camera({ ppa, phi, yaw, cx, cy, F: H * 1.7, tx: 0.7 * arrive * (1 - side), ty: 0 });

    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, W, H);
    const meshA = ss(5, 10.5, ppa), atomA = ss(9, 20, ppa);
    const lost = clamp((u - 2.5) / 0.38), swap = clamp((u - 2.88) / 0.42);
    const reach = Math.min(72, (Math.max(L.rx, L.ry) * 1.6) / ppa);
    const rest = ss(0.04, 0.3, eps) * (1 - ss(5.9, 6.1, u));
    // on a phone the graph takes the lattice's place for a moment
    const room = L.tall ? 1 - ss(5.12, 5.34, u) * (1 - ss(5.9, 6.1, u)) : 1;
    const grain = ss(0.3, 0.6, ppa) * (1 - ss(6, 11, ppa));
    D.drawGrain(g, P, W, H, { ppa, radius: Math.max(W, H) * 0.66, alpha: grain * 0.65 * ink });
    if (side > 0) D.drawSample(g, P, ss(0.45, 1, side) * ink);
    // the side view keeps a thin slice, so the sheet reads as one row of atoms
    const strip = side > 0 ? mix(Math.min(reach, 16), 0.9, ss(0, 0.75, side)) : reach;
    D.drawLattice(g, P, W, H, { ppa, eps, lost, swap, reach, strip, sprites, meshA, atomA, rest, alpha: ink * room });
    const wide = 1 - ss(0.45, 0.95, t);
    // while the lattice resolves, it does so from the middle outward, with a soft rim
    const lens = side > 0 ? 1e5 : Math.max(Math.min(72, reach) * ppa, grain > 0 ? Math.max(W, H) * 0.66 : 0);
    D.vignette(g, W, H, cx, cy, Math.min(L.rx + wide * W * 3, lens), Math.min(L.ry + wide * H * 3, lens * mix(1, 0.72, wide)), mix(0.7, 0.12, wide));
    D.drawSheet(g, P, ink * (1 - ss(14, 30, ppa)) * (1 - ss(0, 0.3, side)), 1);

    const size = L.tall ? 15 : 18;
    D.drawPull(g, P, eps, ss(3.95, 4.15, u) * (1 - ss(5.9, 6.05, u)) * room, L.tall ? [-3.6, 4.9] : undefined, L.tall ? 0.6 : 1);
    const spinIn = ss(3.2, 3.48, u);
    D.drawSpin(g, P, {
      alpha: room * (1 - ss(7.95, 8.18, u)), grow: spinIn,
      color: mixHex('#2e7d12', '#8cf25a', dark), halo: mixHex(D.PAPER, '#000000', dark),
    });
    D.drawProbe(g, P, ss(6.5, 6.75, u) * ink);

    // names for what just changed
    const k = drawnScale(eps);
    const named = ss(2.95, 3.25, u) * (1 - ss(3.66, 3.82, u));
    if (named > 0) {
      const v = P(-0.25, 0.1), c = P(2.6 * k, -0.15);
      D.callout(g, 'missing boron', v, [v[0] - (L.tall ? 40 : 90), v[1] - (L.tall ? 105 : 190)], named * ss(2.95, 3.1, u), size);
      D.callout(g, 'carbon', c, [c[0] + (L.tall ? 34 : 80), c[1] - (L.tall ? 90 : 165)], named * ss(3.1, 3.3, u), size);
    }
    const sideText = ss(6.55, 6.8, u) * (1 - ss(7.22, 7.4, u));
    if (sideText > 0) {
      const s = P(5.6, -1.6, -4.4), m = P(3.4, 0, 4.1), end = P(-4.3, 0, 0);
      D.label(g, 'a sample (illustration)', Math.min(s[0], W - 12), s[1] + size * 1.4, { align: 'right', alpha: sideText, size });
      g.font = `${size}px serif`;
      D.label(g, 'light, the next step', Math.min(m[0] + 12, W - size * 8.6), m[1] + 4, { alpha: sideText, size });
      D.callout(g, 'one atom thick', [end[0], end[1] - end[2] * 0.45], [end[0] + 24, end[1] - (L.tall ? 66 : 105)], sideText, size);
    }

    // a scale bar that counts down, without steps, for the whole fall
    const bar = (1 - ss(2.05, 2.3, u)) * ink;
    if (bar > 0) {
      const len = L.tall ? 130 : 200, x = L.tall ? 22 : L.edge, y = H * (L.tall ? 0.62 : 0.68);
      const nm = len / ppa / 10;
      // the halo takes the colour under the bar: the sheet's tone while the sheet is there
      const under = mixHex(D.PAPER, '#dbdad3', ss(0.9, 1.15, u) * (1 - ss(1.9, 2.15, u)));
      g.save(); g.globalAlpha = bar;
      g.beginPath(); g.moveTo(x, y - 8); g.lineTo(x, y + 8); g.moveTo(x, y); g.lineTo(x + len, y); g.moveTo(x + len, y - 8); g.lineTo(x + len, y + 8);
      g.strokeStyle = under; g.lineWidth = 7; g.stroke();
      g.strokeStyle = D.INK; g.lineWidth = 2; g.stroke();
      g.restore();
      D.label(g, `${nm >= 10 ? nm.toFixed(0) : nm >= 1 ? nm.toFixed(1) : nm.toFixed(2)} nm`, x + len + 14, y + size * 0.45, { alpha: bar, size: size * 1.6, halo: under });
    }

    // words and flat figures
    for (const [name, el] of beats) {
      const a = visibility(u, WINDOWS[name]);
      el.style.opacity = a.toFixed(3);
      el.classList.toggle('off', a < 0.5);
      el.style.translate = `0 ${((1 - a) * 18).toFixed(1)}px`;
    }
    const ra = ss(3.78, 3.98, u) * (1 - ss(5.94, 6.08, u));
    const ga = ss(5.22, 5.42, u) * (1 - ss(5.9, 6.04, u));
    const ca = ss(3.84, 4.04, u) * (1 - ss(5.0, 5.14, u));
    for (const [el, a] of [[ruler, ra], [graph, ga], [control, ca]]) {
      el.style.opacity = a.toFixed(3);
      el.style.visibility = a > 0.01 ? 'visible' : 'hidden';
    }
    const fig = `${eps.toFixed(3)}|${rulerEl.clientWidth}`;
    if (fig !== lastFig && (ra > 0 || ga > 0)) {
      lastFig = fig;
      const rw = Math.max(240, Math.round(rulerEl.clientWidth) || 640);
      rulerEl.setAttribute('viewBox', `0 0 ${rw} 130`);
      rulerEl.innerHTML = rulerSVG(rw, eps);
      graphEl.innerHTML = graphSVG(clamp(eps, 0, 2));
    }
    input.value = eps.toFixed(2);
    output.textContent = `+${eps.toFixed(2)} %`;
    input.setAttribute('aria-valuetext', `${eps.toFixed(2)} percent`);
    stage.style.backgroundColor = mixHex(D.PAPER, '#000000', dark);
    stage.classList.toggle('grab', u > 3.8 && u < 5.12);
  };

  // --- stretching by hand ---
  const canStretch = () => u > 3.8 && u < 5.12;
  const setUser = (eps) => { user = { eps: clamp(eps, 0, EPS_MAX), u }; later(); };
  const onInput = () => setUser(+input.value);
  const onDown = (e) => {
    if (!canStretch() || e.target.closest('input, a') || e.button > 0) return;
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY, eps: epsNow(), on: false };
  };
  const onMove = (e) => {
    if (drag && e.pointerId === drag.id) {
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      if (!drag.on) {
        if (Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx)) { drag = null; return; }
        if (Math.abs(dx) < 7) return;
        drag.on = true;
        stage.setPointerCapture?.(drag.id);
      }
      setUser(drag.eps + (dx / Math.max(220, W * 0.3)) * EPS_MAX);
    } else if (e.pointerType === 'mouse' && W) {
      const r = stage.getBoundingClientRect();
      px = (e.clientX - r.left) / W - 0.5; py = (e.clientY - r.top) / H - 0.5;
      later();
    }
  };
  const onUp = () => { drag = null; };
  const onFocus = (e) => {
    const beat = e.target.closest('[data-beat]')?.dataset.beat ?? (e.target === input ? 'stretch' : null);
    const to = FOCUS_U[beat];
    if (to === undefined || visibility(u, WINDOWS[beat]) > 0.9) return;
    window.scrollTo(0, window.scrollY + root.getBoundingClientRect().top + to * stage.clientHeight);
  };
  input.addEventListener('input', onInput);
  stage.addEventListener('pointerdown', onDown);
  stage.addEventListener('pointermove', onMove);
  stage.addEventListener('pointerup', onUp);
  stage.addEventListener('pointercancel', onUp);
  stage.addEventListener('focusin', onFocus);

  // --- size and lifetime: the bitmap exists only near the viewport ---
  const allocate = () => {
    if (dead || !W) return;
    canvas.width = near ? Math.round(W * dpr) : 0;
    canvas.height = near ? Math.round(H * dpr) : 0;
    if (near) { sprites ??= D.makeSprites(); render(); } else sprites = null;
  };
  const resize = (w, h) => {
    if (dead) return;
    W = Math.round(w || stage.clientWidth); H = Math.round(h || stage.clientHeight);
    dpr = Math.min(2, window.devicePixelRatio || 1);
    lastFig = '';
    allocate();
  };
  const watch = new IntersectionObserver(([entry]) => {
    if (entry.isIntersecting === near) return;
    near = entry.isIntersecting;
    allocate();
  }, { rootMargin: '100% 0px' });
  watch.observe(root);
  document.fonts.load("600 80px 'STIX Two Text'").then(() => { if (!dead && near) { sprites = D.makeSprites(); lastFig = ''; render(); } });

  resize(stage.clientWidth, stage.clientHeight);

  return {
    update(next) {
      const v = clamp(next, 0, LENGTH);
      if (v === u) return;
      u = v;
      if (!near && !dead) return;
      render();
    },
    resize,
    dispose() {
      if (dead) return;
      dead = true;
      cancelAnimationFrame(raf);
      watch.disconnect();
      stage.removeEventListener('pointerdown', onDown);
      stage.removeEventListener('pointermove', onMove);
      stage.removeEventListener('pointerup', onUp);
      stage.removeEventListener('pointercancel', onUp);
      stage.removeEventListener('focusin', onFocus);
      canvas.width = canvas.height = 0;
      canvas.remove(); control.remove();
      rulerEl.innerHTML = stillRuler; rulerEl.setAttribute('viewBox', stillBox);
      graphEl.innerHTML = stillGraph;
      for (const el of [...beats.map((b) => b[1]), ruler, graph]) { el.removeAttribute('style'); el.classList.remove('off'); }
      stage.removeAttribute('style'); stage.classList.remove('grab');
      root.classList.remove('live'); root.style.removeProperty('--len');
    },
  };
}
