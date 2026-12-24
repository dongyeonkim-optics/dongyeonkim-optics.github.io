// Joins the scenes: loads bench, sensing and close when they come near, drives them from the
// scroll position, and lays each dark seam over the scene before it.
import { DARK, PAPER, airEdge } from './edge.js';

const html = document.documentElement;

const PARTS = [
  { root: '.part-bench', stage: '.pb-stage', on: 'is-live', src: './bench/scene.js', overlap: true,
    under: (u, el) => airEdge(u, el.clientWidth, el.clientHeight) },
  { root: '.part-hbn', stage: '.hbn-stage', on: 'live', src: './hbn/scene.js',
    under: (u, el) => el.style.backgroundColor || PAPER },
  { root: '.part-close', stage: '.stage', on: 'is-live', src: './close/scene.js', fade: true, viewport: true,
    under: () => DARK },
];

function start() {
  if (!html.classList.contains('live')) return;
  const clamp = (x) => Math.max(0, Math.min(1, x));
  let queued = 0;
  // Pinned stages sit under the navigation bar; a viewport of scroll is still the whole window.
  const bar = document.querySelector('.part-nav');

  const parts = PARTS.map((spec) => {
    const root = document.querySelector(spec.root);
    return { ...spec, root, stageEl: root.querySelector(spec.stage), scene: null, asked: false };
  });

  const place = (p) => {
    const top = p.root.getBoundingClientRect().top;
    const H = (p.viewport ? window.innerHeight : p.stageEl.clientHeight + bar.offsetHeight) || window.innerHeight;
    // Seams that lie over the previous scene stay invisible until both sides match.
    if (p.overlap || p.fade) {
      const a = p.root.classList.contains('static') ? 1
        : p.overlap ? (top <= bar.offsetHeight + 1 ? 1 : 0) : clamp((0.3 * H - top) / (0.25 * H));
      p.root.style.opacity = a >= 1 ? '' : a.toFixed(3);
      p.root.style.pointerEvents = a >= 1 ? '' : 'none';
    }
    if (!p.scene) return;
    const u = Math.max(0, Math.min(p.length, -top / H));
    p.scene.update(u);
    p.stageEl.style.setProperty('--under', p.under(u, p.stageEl));
  };
  const tick = () => { queued = 0; parts.forEach(place); };
  const ask = () => { queued ||= requestAnimationFrame(tick); };

  const fail = (p, error) => {
    if (error) console.warn(p.src, error.message);
    p.scene?.dispose();
    p.scene = null;
    p.root.classList.add('static'); // the section goes back to being a document
    place(p);
  };

  const size = (p) => p.scene?.resize(p.stageEl.clientWidth, p.stageEl.clientHeight);

  const load = async (p) => {
    p.asked = true;
    try {
      const module = await import(p.src);
      if (!html.classList.contains('live')) return;
      p.length = module.LENGTH;
      p.scene = module.create(p.root);
      if (!p.root.classList.contains(p.on)) { fail(p); return; }
      new ResizeObserver(() => { size(p); ask(); }).observe(p.stageEl);
      document.fonts.ready.then(() => { size(p); ask(); });
      place(p);
    } catch (error) {
      fail(p, error);
    }
  };

  const near = new IntersectionObserver((entries) => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      const p = parts.find((q) => q.root === entry.target);
      near.unobserve(entry.target);
      if (!p.asked) load(p);
    }
  }, { rootMargin: '150% 0px' });
  parts.forEach((p) => near.observe(p.root));

  // A keyboard or assistive-technology user meets the links of every scene, so bring them all in.
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Tab') parts.forEach((p) => { if (!p.asked) load(p); });
  });
  window.addEventListener('scroll', ask, { passive: true });
  window.addEventListener('resize', ask);
  tick();

  // Scene 1 runs on its own clock; follow the paper it ends on.
  const lens = document.querySelector('.part-lens .stage'), sheet = document.getElementById('paper');
  const lensEdge = () => lens.style.setProperty('--under', Number(sheet.style.opacity) > 0.5 ? PAPER : DARK);
  new MutationObserver(lensEdge).observe(sheet, { attributes: true, attributeFilter: ['style'] });
  lensEdge();

  // If the opening gives up the moving page (lost WebGL context), so does everything else.
  new MutationObserver((_, self) => {
    if (html.classList.contains('live')) return;
    self.disconnect();
    near.disconnect();
    parts.forEach((p) => { fail(p); p.root.style.opacity = p.root.style.pointerEvents = ''; });
  }).observe(html, { attributes: true, attributeFilter: ['class'] });

  window.__site = { parts };
}

start();
window.__joined = true;
