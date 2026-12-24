// Scene 3: the refractive index of air. create(root) takes the .part-bench section.
// The host scrolls root and calls update(u) with u in [0, LENGTH] viewport heights.
import { draw, LENGTH, WINDOWS, visibility } from './draw.js';
import { canvasPainter } from './paint.js';

export { LENGTH };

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
