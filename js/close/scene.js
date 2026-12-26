// Scene 5: the beam comes back, crosses the page and keeps going. Canvas 2D; no WebGL needed.
// The joiner calls create(root), then update(u) with u = viewports scrolled into root (0..LENGTH),
// and resize(W, H) on size changes. The reference page below the run is left alone.
import { LENGTH, WINDOWS, headAt, beamLine, visibility } from './model.js';
export { LENGTH };

const BEAM = '140, 242, 90';
const LEAD = 60; // px of ray drawn before the left edge

export function create(root) {
  const q = (s) => root.querySelector(s);
  const stage = q('.stage'), canvas = q('canvas'), beats = [...root.querySelectorAll('.beat')];
  const ctx = canvas && canvas.getContext('2d');
  if (!ctx || matchMedia('(prefers-reduced-motion: reduce)').matches) {
    return { update() {}, resize() {}, dispose() {} }; // the static page is already complete
  }
  root.style.setProperty('--len', LENGTH);
  root.classList.add('is-live');

  let u = 0, W = 0, H = 0, steer = 0, target = 0, raf = 0, near = false;
  let box = [0, 1]; // left and width of the lit sentence

  const release = () => { canvas.width = canvas.height = 0; };

  const allocate = () => {
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.round(W * ratio), h = Math.round(H * ratio);
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  };

  /** A soft band of light around the segment from the entry point to (x, y). */
  const band = (line, length, half, stops) => {
    const g = ctx.createLinearGradient(0, -half, 0, half);
    for (const [at, a] of stops) { g.addColorStop(0.5 - at / 2, `rgba(${BEAM}, ${a})`); g.addColorStop(0.5 + at / 2, `rgba(${BEAM}, ${a})`); }
    ctx.save();
    ctx.translate(line.x0, line.y0);
    ctx.rotate(-line.angle);
    ctx.fillStyle = g;
    ctx.fillRect(-LEAD, -half, length + LEAD, half * 2);
    ctx.restore();
  };

  const draw = () => {
    if (!near || !W) return;
    allocate();
    ctx.clearRect(0, 0, W, H);
    const line = beamLine(W, H, steer);
    const head = headAt(u) * W;
    if (head <= 0) return;
    const x = Math.min(head, W + 40);
    const length = x / Math.cos(line.angle);
    ctx.globalCompositeOperation = 'lighter';
    band(line, length, 70, [[0.015, 0.1], [0.12, 0.04], [0.45, 0.012], [1, 0]]);
    band(line, length, 4, [[0.3, 0.5], [0.6, 0.16], [1, 0]]);
    if (head < W + 30) { // the halo thins out toward the tip instead of ending in a square edge
      const y = line.yAt(x);
      const fade = ctx.createLinearGradient(x - 200 * Math.cos(line.angle), y + 200 * Math.sin(line.angle), x, y);
      fade.addColorStop(0, '#000');
      fade.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.globalCompositeOperation = 'destination-in';
      ctx.fillStyle = fade;
      ctx.fillRect(0, 0, W, H);
      ctx.globalCompositeOperation = 'lighter';
    }
    ctx.lineCap = 'butt';
    const stroke = (width, style) => {
      ctx.beginPath(); ctx.moveTo(-LEAD, line.yAt(-LEAD)); ctx.lineTo(x, line.yAt(x));
      ctx.lineWidth = width; ctx.strokeStyle = style; ctx.stroke();
    };
    stroke(2, `rgb(${BEAM})`);
    stroke(0.8, 'rgba(240, 255, 232, 0.85)');
    if (head < W + 30) { // the tip, while the light is still arriving
      const y = line.yAt(x);
      const g = ctx.createRadialGradient(x, y, 0, x, y, 22);
      g.addColorStop(0, 'rgba(244, 255, 236, 0.95)');
      g.addColorStop(0.16, `rgba(${BEAM}, 0.5)`);
      g.addColorStop(1, `rgba(${BEAM}, 0)`);
      ctx.fillStyle = g;
      ctx.fillRect(x - 22, y - 22, 44, 44);
    }
    ctx.globalCompositeOperation = 'source-over';
  };

  const words = () => {
    beats.forEach((el, i) => {
      const a = visibility(u, WINDOWS[i]);
      el.style.opacity = a.toFixed(3);
      el.classList.toggle('off', a < 0.5);
      el.style.translate = `0 ${((1 - a) * 18).toFixed(1)}px`;
    });
    if (beats[0]) beats[0].style.setProperty('--head', `${(headAt(u) * W - box[0]).toFixed(1)}px`);
  };

  const render = () => { words(); draw(); };

  const ease = () => {
    steer += (target - steer) * 0.1;
    if (Math.abs(target - steer) < 0.004) steer = target;
    draw();
    raf = steer === target ? 0 : requestAnimationFrame(ease);
  };
  const onPointer = (e) => {
    const r = stage.getBoundingClientRect();
    if (!near || !r.height) return;
    // A mouse tilts with height, a finger with sideways movement, so scrolling does not steer.
    target = e.pointerType === 'touch'
      ? ((e.clientX - r.left) / r.width - 0.5) * 2
      : (0.5 - (e.clientY - r.top) / r.height) * 2;
    target = Math.max(-1, Math.min(1, target));
    if (!raf) raf = requestAnimationFrame(ease);
  };
  // Tabbing to a link that has not arrived yet brings it on screen.
  const onFocus = (e) => {
    const beat = e.target.closest('.beat');
    if (!beat || !beat.classList.contains('off')) return;
    const top = root.getBoundingClientRect().top + window.scrollY;
    window.scrollTo(0, top + LENGTH * window.innerHeight);
  };
  root.addEventListener('pointermove', onPointer, { passive: true });
  root.addEventListener('focusin', onFocus);

  const watch = new IntersectionObserver(([entry]) => {
    near = entry.isIntersecting;
    if (near) draw(); else release();
  }, { rootMargin: '100% 0px' });
  watch.observe(stage);

  const resize = () => {
    W = stage.clientWidth; H = stage.clientHeight;
    if (beats[0]) box = [beats[0].offsetLeft, beats[0].offsetWidth];
    render();
  };
  release();
  resize();

  return {
    update(next) {
      const v = Math.max(0, Math.min(LENGTH, next));
      if (v === u) return;
      u = v;
      render();
    },
    resize,
    dispose() {
      cancelAnimationFrame(raf);
      watch.disconnect();
      root.removeEventListener('pointermove', onPointer);
      root.removeEventListener('focusin', onFocus);
      release();
      root.classList.remove('is-live');
      root.style.removeProperty('--len');
      for (const el of beats) { el.style.removeProperty('opacity'); el.style.removeProperty('--head'); el.classList.remove('off'); }
    },
  };
}
