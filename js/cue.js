// The cue at the bottom right: says there is more below, and takes the reader to the next place
// where something is settled and fully in view. Scenes are scroll driven, so it simply scrolls.
import { under } from './nav.js';
import { WINDOWS as LENS } from './story.js';
import { WINDOWS as BENCH, LENGTH as BENCH_LENGTH } from './bench/draw.js';
import { WINDOWS as HBN, LENGTH as HBN_LENGTH } from './hbn/scene.js';
import { WINDOWS as CLOSE, LENGTH as CLOSE_LENGTH } from './close/model.js';

const html = document.documentElement;
const $ = (s) => document.querySelector(s);
const bar = $('.part-nav'), story = $('#story'), stage = $('#stage'), papers = $('#papers');
const bench = $('.part-bench'), hbn = $('.part-hbn'), close = $('.part-close');
const calm = window.matchMedia('(prefers-reduced-motion: reduce)');

const button = document.createElement('button');
button.type = 'button';
button.className = 'cue';
button.innerHTML = '<span class="cue-words">Scroll down</span><svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><path d="M12 4v15M5.5 12.5 12 19l6.5-6.5"/></svg>';
document.body.appendChild(button);
html.classList.add('has-cue');

const top = (el) => el.getBoundingClientRect().top + window.scrollY;
const moving = (el, name) => html.classList.contains('live') && el.classList.contains(name);
/** Three quarters into the time a beat is fully lit: text in, and whatever it narrates well along. */
const settled = ([, b, c], length) => { const from = Math.max(0, b); return from + 0.75 * (Math.min(length, c) - from); };
const scene = (el, windows, length, unit) => windows.map((w) => () => top(el) + settled(w, length) * unit());

/** Stops through ordinary flowing content: each one brings the first block not yet fully seen to the top. */
/** The camera scene: the open iris and the closed one; phones also stop half way. */
function camera() {
  const track = bench.querySelector('.pb-cam-track'), pin = bench.querySelector('.pb-cam');
  if (!bench.classList.contains('is-cam')) return [];
  return (window.innerWidth <= 500 ? [0, 0.5, 1] : [0, 1])
    .map((p) => () => top(track) - bar.offsetHeight + p * (track.offsetHeight - pin.offsetHeight));
}

function pages(box, end, room = 80 / window.innerHeight) {
  const seen = window.innerHeight - bar.offsetHeight - 8;
  const origin = top(box);
  const blocks = [...box.querySelectorAll('h1, h2, h3, p, li, figure')]
    .map((el) => { const r = el.getBoundingClientRect(); return { a: r.top + window.scrollY - origin, b: r.bottom + window.scrollY - origin, h: r.height }; })
    .filter((r) => r.h > 0)
    .sort((p, q) => p.a - q.a);
  // A stop should never be a drawing alone.
  const words = [...box.querySelectorAll('h1, h2, h3, p, li, figcaption, text')]
    .map((el) => { const r = el.getBoundingClientRect(); return { a: r.top + window.scrollY - origin, b: r.bottom + window.scrollY - origin, h: r.height }; })
    .filter((r) => r.h > 0)
    .sort((p, q) => p.a - q.a);
  // The first stop puts the top of the content just under the menu.
  let at = -bar.offsetHeight;
  const out = [at];
  for (let guard = 0; guard < 200; guard++) {
    const edge = at + bar.offsetHeight + seen;
    const next = blocks.find((r) => r.b > edge);
    if (!next) break;
    let y = next.a - bar.offsetHeight - 16;
    if (y < at + 80) y = at + seen - 40; // taller than the screen: move on through it
    if (!words.some((w) => w.a >= y + bar.offsetHeight && w.b <= y + window.innerHeight - 8)) {
      const w = words.find((t) => t.a >= y + bar.offsetHeight);
      if (w) y = Math.max(y, w.b - window.innerHeight + 16);
    }
    // On a narrow screen the cards are as wide as the arrow's corner: no stop leaves a picture card under it.
    if (window.innerWidth <= 800) {
      for (const el of box.querySelectorAll('.pb-page figure')) {
        const r = el.getBoundingClientRect(), a = r.top + window.scrollY - origin, b = r.bottom + window.scrollY - origin;
        if (!r.height || b <= y + window.innerHeight - 52 || a >= y + window.innerHeight) continue;
        const before = a - window.innerHeight; // the card starts just below the screen
        y = before >= at + 80 ? before : b - window.innerHeight + 56; // or ends above the arrow
      }
    }
    at = y;
    if (end !== undefined && origin + at >= end() - room * window.innerHeight) break;
    out.push(at);
  }
  return out.map((y) => () => top(box) + y);
}

/** Every stop, in order, as functions so they follow late-loading scenes and resizes. */
function stops() {
  const list = [() => 0];
  if (html.classList.contains('live')) {
    // The opening holds the name and tagline, which are already on screen at the top.
    list.push(...Object.entries(LENS).filter(([name]) => name !== 'name' && name !== 'tag')
      .map(([, w]) => () => top(story) + settled(w, 7) / 7 * (story.offsetHeight - stage.offsetHeight)));
    if (moving(bench, 'is-live')) {
      const view = () => bench.querySelector('.pb-stage').clientHeight + bar.offsetHeight;
      list.push(...scene(bench, Object.values(BENCH), BENCH_LENGTH, view), ...camera(), ...pages(bench.querySelector('.pb-end'), () => top(hbn), 0.6));
    } else list.push(...pages(bench, () => top(hbn)));
    if (moving(hbn, 'live')) list.push(...scene(hbn, Object.values(HBN), HBN_LENGTH, () => hbn.querySelector('.hbn-stage').clientHeight + bar.offsetHeight));
    else list.push(...pages(hbn, () => top(close)));
    if (moving(close, 'is-live')) list.push(...scene(close, CLOSE, CLOSE_LENGTH, () => window.innerHeight));
    else list.push(...pages(close.querySelector('.run') ?? close, () => top(papers)));
  } else {
    list.push(...pages($('main'), () => top(papers)).slice(1));
  }
  list.push(() => top(papers));
  return list;
}

let run = null; // the animation in progress: { index, frame }
const stop = () => { if (run) cancelAnimationFrame(run.frame); run = null; ask(); };
const jump = (y) => window.scrollTo({ top: y, behavior: 'instant' });

function press() {
  const list = stops();
  // Pressed again on the way: carry on to the one after the stop being headed for.
  let index = run ? run.index + 1 : list.findIndex((y) => y() > window.scrollY + 12);
  if (index < 0 || index >= list.length) return;
  if (run) cancelAnimationFrame(run.frame);
  run = null;
  if (calm.matches) { jump(list[index]()); ask(); return; }
  const from = window.scrollY, goal = list[index];
  const far = Math.abs(goal() - from) / window.innerHeight;
  const length = Math.min(2500, 900 + 320 * far);
  const began = performance.now();
  let put = from;
  const step = (now) => {
    // Something else moved the page (scroll bar, a link, the keyboard): leave it there.
    if (Math.abs(window.scrollY - put) > 4) { stop(); return; }
    const t = Math.max(0, Math.min(1, (now - began) / length));
    jump(from + (goal() - from) * (0.5 - 0.5 * Math.cos(Math.PI * t)));
    put = window.scrollY;
    if (t < 1) run.frame = requestAnimationFrame(step);
    else { run = null; ask(); }
  };
  run = { index, frame: requestAnimationFrame(step) };
  ask();
}

button.addEventListener('click', press);
// The visitor's own scrolling wins at once.
const mine = (e) => e.target === button || button.contains(e.target);
window.addEventListener('wheel', stop, { passive: true });
window.addEventListener('touchstart', (e) => { if (!mine(e)) stop(); }, { passive: true });
window.addEventListener('pointerdown', (e) => { if (!mine(e)) stop(); }, { passive: true });
window.addEventListener('keydown', (e) => { if (!(mine(e) && (e.key === 'Enter' || e.key === ' '))) stop(); });
window.addEventListener('resize', stop);

let queued = 0;
function update() {
  queued = 0;
  const done = papers.getBoundingClientRect().top <= bar.offsetHeight + 4;
  if (done && document.activeElement === button) papers.focus({ preventScroll: true });
  button.classList.toggle('gone', done);
  const opening = window.scrollY < 8 && !run;
  button.classList.toggle('opening', opening);
  if (opening) button.removeAttribute('aria-label'); else button.setAttribute('aria-label', 'Next');
  // Light or dark ink, by what is behind it.
  const c = under(window.innerHeight - 26, window.innerWidth - 30);
  const [r, g, b] = c[0] === '#'
    ? (c.length === 4 ? [...c.slice(1)].map((h) => parseInt(h + h, 16)) : [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)))
    : c.match(/[\d.]+/g).slice(0, 3).map(Number);
  button.style.color = 0.299 * r + 0.587 * g + 0.114 * b > 125 ? '#131311' : '#ece7dc';
}
function ask() { queued ||= requestAnimationFrame(update); }
window.addEventListener('scroll', ask, { passive: true });
window.addEventListener('resize', ask);
new ResizeObserver(ask).observe(document.body);
const watch = new MutationObserver(ask);
for (const el of [$('#bloom'), $('#paper'), $('.part-hbn .hbn-stage'), close, html]) watch.observe(el, { attributes: true, attributeFilter: ['style', 'class'] });
update();
