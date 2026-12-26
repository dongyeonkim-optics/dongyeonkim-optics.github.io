import { createRenderer } from './render.js';
import { draw } from './scene.js';
import { END, WINDOWS, visibility, shape, colour, insetAlpha, ringAlpha, dive, opening, systemAt, framing, isTall, dots, FIELD, clamp, ss } from './story.js';

const root = document.documentElement;
const { gsap, ScrollTrigger } = window;
const $ = (id) => document.getElementById(id);

function start() {
  if (!root.classList.contains('live')) return;
  const stage = $('stage'), story = $('story');
  let canvas = $('gl');
  // Ask first, so that a browser without WebGL 2 gets the still drawings and a clean console.
  if (!document.createElement('canvas').getContext('webgl2')) {
    root.classList.remove('live');
    return;
  }
  // The GPU context is held only while the story is near the screen.
  let gl = null, killScroll = () => {};
  const lost = (e) => { e.preventDefault(); gl = null; root.classList.remove('live'); killScroll(); };
  const acquire = () => {
    gl = createRenderer(canvas);
    canvas.addEventListener('webglcontextlost', lost);
  };
  const release = () => {
    canvas.removeEventListener('webglcontextlost', lost);
    gl.dispose();
    gl = null;
    const fresh = canvas.cloneNode(false); // a context that was given up cannot be reused
    fresh.width = fresh.height = 0;
    canvas.replaceWith(fresh);
    canvas = fresh;
  };
  acquire();

  const beats = Object.keys(WINDOWS).map((name) => [name, document.querySelector(`[data-beat="${name}"]`)]);
  const nameEl = $('name'), inset = $('inset'), field = $('inset').querySelector('.field'), dotsEl = $('dots'), over = $('over');
  const ring = $('ring'), lead1 = $('lead1'), lead2 = $('lead2'), paper = $('paper'), bloom = $('bloom');
  const circles = dots(1).map(() => {
    const c = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
    c.setAttribute('r', '0.14');
    dotsEl.appendChild(c);
    return c;
  });

  const state = { u: 0 };
  let W = 0, H = 0, dirty = true, lastDots = -1, insetBox = null;
  let head = -1e3, intro = null, objY = 0, targetY = 0;

  const resize = () => {
    const w = stage.clientWidth, h = stage.clientHeight;
    if (w === W && h === H && (canvas.width || !gl)) return;
    W = w; H = h;
    gl?.resize(W, H, window.devicePixelRatio || 1);
    over.setAttribute('viewBox', `0 0 ${W} ${H}`);
    const f = framing(3, W, H);
    const tall = isTall(W, H);
    // The figure is the square field, its scale bar and a caption: about 1.14 size + 48 px tall.
    let size = Math.round(tall ? Math.min(W * 0.43, H * 0.2) : Math.min(H * 0.28, W * 0.24));
    let x = tall ? W - size - 12 : Math.min(f.fx - size * 0.42, W - size - 40);
    inset.style.width = `${size}px`;
    // Phone: the field sits level with the focus, its caption above it.
    let y = tall ? f.fy - field.offsetTop - size / 2 : Math.max(H * 0.575, f.fy + 4.6 * f.k);
    const room = H - y - 8;
    if (!tall && inset.offsetHeight > room) {
      size = Math.max(100, size - Math.ceil((inset.offsetHeight - room) / 1.14));
      x = Math.min(f.fx - size * 0.42, W - size - 40);
      inset.style.width = `${size}px`;
      y = Math.min(y, H - inset.offsetHeight - 8);
    }
    insetBox = { x, y, size };
    inset.style.left = `${x}px`; inset.style.top = `${y}px`; inset.style.width = `${size}px`;
    dirty = true;
  };

  const render = () => {
    if (!gl) return;
    const u = state.u;
    const f = framing(u, W, H);
    const s = shape(u);
    const system = systemAt(u);
    const d = dive(u);
    const tilt = objY * (1 - ss(0.9, 1.6, u));
    gl.head.value = intro && intro.isActive() ? head : 1e4;
    gl.begin();
    const { focus } = draw(gl.out, system, f, { W, H }, { s, colour: colour(u), objY: tilt, dense: ss(0.15, 0.6, d), dive: d, reflect: d < 0.2 });
    gl.glass(system, f, s, 1 - ss(0.1, 0.45, d));
    gl.render();

    for (const [name, el] of beats) {
      const a = visibility(u, WINDOWS[name]);
      el.style.opacity = a.toFixed(3);
      el.classList.toggle('off', a < 0.5);
      el.style.translate = `0 ${((1 - a) * 18).toFixed(1)}px`;
    }

    const ia = insetAlpha(u);
    inset.style.opacity = ia.toFixed(3);
    if (ia > 0 && s !== lastDots) {
      lastDots = s;
      // The dense final spot needs finer, fainter dots or it swallows the limit circle.
      dotsEl.style.fillOpacity = (1 - 0.48 * s).toFixed(3);
      dots(s).forEach(([x, y], i) => {
        circles[i].setAttribute('cx', x.toFixed(3));
        circles[i].setAttribute('cy', (-y).toFixed(3));
        circles[i].setAttribute('r', (0.15 - 0.05 * s).toFixed(3));
      });
    }
    const ra = ringAlpha(u);
    ring.setAttribute('cx', focus[0]); ring.setAttribute('cy', focus[1]);
    ring.style.opacity = (ra * 0.75).toFixed(3);
    // Leader lines: from the ring on the focus to the magnified field.
    const { x, y, size } = insetBox;
    const cx = x + size / 2, cy = y + field.offsetTop + size / 2, r = size / 2;
    const dx = cx - focus[0], dy = cy - focus[1], dist = Math.hypot(dx, dy);
    [lead1, lead2].forEach((line, i) => {
      const sign = i ? 1 : -1;
      const base = Math.atan2(dy, dx);
      // External tangents of the two circles (radius 9 px and r).
      const phi = Math.acos(clamp((9 - r) / dist, -1, 1));
      const a = base + sign * phi;
      line.setAttribute('x1', focus[0] + 9 * Math.cos(a));
      line.setAttribute('y1', focus[1] + 9 * Math.sin(a));
      line.setAttribute('x2', cx + r * Math.cos(a));
      line.setAttribute('y2', cy + r * Math.sin(a));
      line.style.opacity = (ia * 0.5).toFixed(3);
    });

    // The focus fills the frame with light. It is screened over the canvas, so it only ever
    // adds: rays stay visible through its rim. The paper page takes over once it is all white.
    const o = opening(u);
    const far = Math.hypot(W, H);
    bloom.style.opacity = ss(0, 0.12, o).toFixed(3);
    bloom.style.setProperty('--x', `${focus[0]}px`);
    bloom.style.setProperty('--y', `${focus[1]}px`);
    bloom.style.setProperty('--r', `${(6 + far * 1.9 * Math.pow(o, 2.2)).toFixed(1)}px`);
    const done = ss(0.8, 0.95, o);
    paper.style.opacity = done.toFixed(3);
    paper.style.visibility = done > 0 ? 'visible' : 'hidden';
    paper.style.setProperty('--ink', ss(0.88, 1, o).toFixed(3));

    // The name is lit by the beam head during the opening.
    if (intro && intro.isActive()) {
      const hx = f.fx + f.k * (head - f.zf) * 0.956;
      nameEl.style.setProperty('--beam', `${(hx - nameEl.getBoundingClientRect().left).toFixed(1)}px`);
    }
  };

  const frame = () => {
    if (Math.abs(targetY - objY) > 0.004) { objY += (targetY - objY) * 0.09; dirty = true; }
    if (!dirty) return;
    dirty = false;
    render();
  };

  resize();
  new ResizeObserver(resize).observe(stage);

  gsap.registerPlugin(ScrollTrigger);
  const scrubbed = gsap.to(state, {
    u: END, ease: 'none', onUpdate: () => { dirty = true; if (state.u > 0.04 && intro) finishIntro(); },
    scrollTrigger: { trigger: story, start: 'top top', end: 'bottom bottom', scrub: 0.45 },
  });

  // After a jump (a link, the scroll bar) go straight there instead of playing every beat.
  const settle = () => {
    ScrollTrigger.update();
    scrubbed.scrollTrigger.getTween()?.progress(1);
    scrubbed.progress(scrubbed.scrollTrigger.progress);
    dirty = true;
  };
  killScroll = () => scrubbed.scrollTrigger.kill();
  let lastY = window.scrollY;
  window.addEventListener('scroll', () => {
    const y = window.scrollY, far = Math.abs(y - lastY) > window.innerHeight * 1.5;
    lastY = y;
    if (far) settle();
  }, { passive: true });
  new IntersectionObserver(([entry]) => {
    if (entry.isIntersecting === !!gl) return;
    if (entry.isIntersecting) { acquire(); W = 0; resize(); settle(); render(); } else release();
  }, { rootMargin: '50% 0px' }).observe(story);

  const finishIntro = () => {
    if (!intro) return;
    intro.kill(); intro = null;
    nameEl.classList.remove('lighting');
    dirty = true;
  };
  if (window.scrollY < 8) {
    const f = framing(0, W, H);
    const from = f.zf - f.fx / (f.k * 0.956) - 1;
    const beam = { z: from };
    head = from;
    nameEl.classList.add('lighting');
    intro = gsap.to(beam, {
      z: f.zf + 11, duration: 2.1, delay: 0.15, ease: 'power1.inOut',
      onUpdate: () => { head = beam.z; dirty = true; },
      onComplete: finishIntro,
    });
    // isActive() is false during the delay; keep the room dark until the beam starts.
    intro.isActive = () => true;
  }

  // Pointer (or a sideways finger) tilts the beam a little. Vertical swipes still scroll.
  window.addEventListener('pointermove', (e) => {
    if (state.u > 1.2) { targetY = 0; return; }
    const f = framing(state.u, W, H);
    const t = e.pointerType === 'touch' ? (e.clientX / W - 0.5) * 2 : (e.clientY - f.fy) / (H * 0.45);
    targetY = clamp(t, -1, 1) * -4;
    dirty = true;
  }, { passive: true });
  document.addEventListener('pointerleave', () => { targetY = 0; });

  // #next lives inside the pinned stage, so the skip link has to scroll the story to its end.
  document.querySelector('.skip')?.addEventListener('click', (e) => {
    e.preventDefault();
    window.scrollTo(0, story.offsetTop + story.offsetHeight - stage.offsetHeight);
    ScrollTrigger.update();
    scrubbed.scrollTrigger.getTween()?.progress(1); // skip the catch-up, so focus is not lost
    scrubbed.progress(1); dirty = true; render();
    $('next').focus({ preventScroll: true });
  });

  gsap.ticker.add(frame);
  render();
  document.fonts.ready.then(() => { dirty = true; ScrollTrigger.refresh(); });
  window.__story = { state, info: () => gl?.info(), held: () => !!gl, field: FIELD, render };
}

start();
window.__started = true;
