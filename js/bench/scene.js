// Scene 3: the refractive index of air. create(root) takes the .part-bench section.
// The host scrolls root and calls update(u) with u in [0, LENGTH] viewport heights.
import { draw, LENGTH, WINDOWS, visibility } from './draw.js';
import { canvasPainter } from './paint.js';
import { drawCam, diameter, STOPS } from './cam.js';

export { LENGTH };

/** The camera scene: its own track under the bench; scrolling closes the iris F/3, F/6, F/12. */
export const irisAt = (p) => {
  const step = (a, b) => { const t = Math.max(0, Math.min(1, (p - a) / (b - a))); return t * t * (3 - 2 * t); };
  return step(0.14, 0.42) + step(0.58, 0.86);
};

function camera(root) {
  const none = { dispose() {} };
  const track = root.querySelector('.pb-cam-track'), pin = root.querySelector('.pb-cam');
  const figure = root.querySelector('.pb-draw'), rig = root.querySelector('.pb-rig');
  const shots = root.querySelectorAll('.pb-shots img');
  if (!track || shots.length !== 3) return none;
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d', { alpha: false });
  if (!ctx) return none;
  canvas.setAttribute('aria-hidden', 'true');
  figure.append(canvas);
  // What the sensor saw, with the opening face on.
  const seen = document.createElement('figure');
  seen.className = 'pb-view';
  seen.innerHTML = '<div class="pb-frames"></div><p class="pb-f"><svg viewBox="-14 -14 28 28" width="30" height="30" aria-hidden="true"><circle r="12" fill="#34322f" stroke="#bebaae"/><circle class="pb-hole" fill="#ece7dc"/></svg><span></span></p><figcaption>Recorded images, 16 line pairs per mm<span>Drawing not to scale.</span></figcaption>';
  const frames = [...shots].map((img) => seen.firstChild.appendChild(img.cloneNode()));
  rig.append(seen);
  const hole = seen.querySelector('.pb-hole'), name = seen.querySelector('.pb-f span');
  root.classList.add('is-cam');

  const painter = canvasPainter(ctx);
  let W = 0, H = 0, k = -1, raf = 0;
  const draw = () => {
    if (!W || !H) return;
    drawCam(painter, k, W, H);
    hole.setAttribute('r', ((12 * diameter(k)) / 14).toFixed(2));
    const i = Math.round(k);
    name.textContent = `${STOPS[i].f} \u00b7 ${STOPS[i].d.toFixed(2)} mm`;
    // One recording at a time; a short cross-fade half way between two.
    frames.forEach((img, j) => { img.style.opacity = j === 0 ? 1 : Math.max(0, Math.min(1, (k - j + 0.5) * 5 + 0.5)).toFixed(3); });
  };
  const tick = () => {
    raf = 0;
    const range = track.offsetHeight - pin.offsetHeight;
    const p = range > 0 ? (parseFloat(getComputedStyle(pin).top) - track.getBoundingClientRect().top) / range : 0;
    const next = irisAt(Math.max(0, Math.min(1, p)));
    if (next !== k) { k = next; draw(); }
  };
  const ask = () => { raf ||= requestAnimationFrame(tick); };
  const sized = new ResizeObserver(() => {
    W = figure.clientWidth; H = figure.clientHeight;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    draw(); ask();
  });
  sized.observe(figure);
  window.addEventListener('scroll', ask, { passive: true });
  document.fonts?.ready.then(draw);
  tick();
  return {
    dispose() {
      sized.disconnect();
      window.removeEventListener('scroll', ask);
      if (raf) cancelAnimationFrame(raf);
      canvas.remove(); seen.remove();
      root.classList.remove('is-cam');
    },
  };
}

export function create(root) {
  const idle = { update() {}, resize() {}, dispose() {} };
  const stage = root.querySelector('.pb-stage');
  if (!stage || matchMedia('(prefers-reduced-motion: reduce)').matches) return idle;
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d', { alpha: false });
  if (!ctx) return idle;
  canvas.setAttribute('aria-hidden', 'true');
  stage.prepend(canvas);
  root.classList.add('is-live');
  const lens = camera(root);
  root.style.setProperty('--pb-length', LENGTH);

  const painter = canvasPainter(ctx);
  const beats = [...root.querySelectorAll('[data-beat]')];
  const pointer = [0, 0], target = [0, 0];
  let u = 0, W = stage.clientWidth, H = stage.clientHeight, near = false, raf = 0, dead = false;

  const size = () => {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = near ? Math.round(W * dpr) : 0, h = near ? Math.round(H * dpr) : 0;
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  };
  const render = () => {
    if (dead) return;
    for (const el of beats) {
      const a = visibility(u, WINDOWS[el.dataset.beat]);
      el.style.opacity = a.toFixed(3);
      el.style.translate = `0 ${((1 - a) * 18).toFixed(1)}px`;
      el.classList.toggle('pb-off', a < 0.5);
    }
    if (near && W && H) draw(painter, u, W, H, pointer);
  };
  // The pointer eases in; frames run only while it is still moving.
  const ease = () => {
    raf = 0;
    let moving = false;
    for (const i of [0, 1]) {
      pointer[i] += (target[i] - pointer[i]) * 0.08;
      if (Math.abs(target[i] - pointer[i]) > 0.003) moving = true;
    }
    render();
    if (moving && near) raf = requestAnimationFrame(ease);
  };
  const steer = (x, y) => {
    target[0] = x; target[1] = y;
    if (!raf && near && u > 1.3 && u < 3.6) raf = requestAnimationFrame(ease);
  };
  const onMove = (e) => {
    const r = stage.getBoundingClientRect();
    const clip = (v) => Math.max(-1, Math.min(1, v));
    steer(clip(((e.clientX - r.left) / r.width) * 2 - 1), e.pointerType === 'touch' ? 0 : clip(((e.clientY - r.top) / r.height) * 2 - 1));
  };
  const onLeave = () => steer(0, 0);
  stage.addEventListener('pointermove', onMove, { passive: true });
  stage.addEventListener('pointerleave', onLeave);

  // Hold pixels only while the scene is within a screen of the viewport.
  const seen = new IntersectionObserver(([entry]) => {
    near = entry.isIntersecting;
    size();
    render();
  }, { rootMargin: '100% 0px' });
  seen.observe(root.querySelector(".pb-track") || root);
  const fonts = document.fonts;
  fonts?.load('16px KaTeX_Main').then(render, () => {});
  fonts?.ready.then(render);
  size();
  render();

  return {
    update(next) {
      const v = Math.max(0, Math.min(LENGTH, next));
      if (v === u) return;
      u = v;
      render();
    },
    resize(w, h) {
      W = w; H = h;
      size();
      render();
    },
    dispose() {
      dead = true;
      lens.dispose();
      seen.disconnect();
      if (raf) cancelAnimationFrame(raf);
      stage.removeEventListener('pointermove', onMove);
      stage.removeEventListener('pointerleave', onLeave);
      canvas.width = canvas.height = 0;
      canvas.remove();
      root.classList.remove('is-live');
      root.style.removeProperty('--pb-length');
      for (const el of beats) { el.style.opacity = ''; el.classList.remove('pb-off'); }
    },
  };
}
