// The navigation stays at the top. Its backing takes the colour of whatever is just under it, and
// the section being read is marked. Runs with or without the moving version.
import { DARK, PAPER, airEdge } from './edge.js';

const html = document.documentElement;
const $ = (s) => document.querySelector(s);
const bar = $('.part-nav');
const links = new Map([...bar.querySelectorAll('ul a[href^="#"]')].map((a) => [a.hash.slice(1), a]));
const lens = $('.part-lens'), bench = $('.part-bench'), hbn = $('.part-hbn'), close = $('.part-close');
const stage = lens.querySelector('.stage'), bloom = $('#bloom'), sheet = $('#paper');
const benchStage = bench.querySelector('.pb-stage'), benchPage = bench.querySelector('.pb-page');
const hbnStage = hbn.querySelector('.hbn-stage'), page = close.querySelector('.page');

const top = (el) => el.getBoundingClientRect().top;
const moving = (el, on) => html.classList.contains('live') && el.classList.contains(on);

const rgb = (c) => (c[0] === '#'
  ? (c.length === 4 ? [...c.slice(1)].map((h) => parseInt(h + h, 16)) : [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)))
  : c.match(/[\d.]+/g).slice(0, 3).map(Number));

// The opening ends in light spreading from the focus (see the #bloom gradient in scene 1).
const STOPS = [[0.55, 236, 235, 229, 1], [0.74, 226, 250, 214, 0.82], [1, 172, 242, 130, 0.36], [1.45, 120, 220, 80, 0.1], [2.1, 120, 220, 80, 0]];
function lensTop(x, y) {
  const done = Number(sheet.style.opacity) || 0, on = Number(bloom.style.opacity) || 0;
  if (!on && !done) return DARK;
  const px = (name) => parseFloat(bloom.style.getPropertyValue(name)) || 0;
  const r = px('--r') || 1, d = Math.hypot(x - px('--x'), y - bar.offsetHeight - px('--y')) / r;
  let i = STOPS.findIndex((s) => d <= s[0]);
  if (i < 0) i = STOPS.length - 1;
  const [p, q] = [STOPS[Math.max(0, i - 1)], STOPS[i]];
  const t = p === q ? 0 : (d - p[0]) / (q[0] - p[0]);
  const a = p[4] + (q[4] - p[4]) * t;
  const lit = rgb(PAPER).map((paper, k) => {
    const light = (p[k + 1] + (q[k + 1] - p[k + 1]) * t) * a * on;
    return Math.round(light + (paper - light) * done);
  });
  return `rgb(${lit.join(', ')})`;
}

// What is on screen at height y (by default asked just below the bar).
export function under(y, x = window.innerWidth / 2) {
  if (top(page) <= y) return PAPER;
  if (top(close) <= y && Number(close.style.opacity || 1) > 0.5) return DARK;
  if (top(hbn) <= y) return (moving(hbn, 'live') && hbnStage.style.backgroundColor) || PAPER;
  if (top(bench) <= y) {
    if (top(benchPage) <= y) return PAPER;
    if (!moving(bench, 'is-live')) return DARK;
    const H = benchStage.clientHeight;
    return airEdge(Math.max(0, -top(bench) / (H + bar.offsetHeight)), benchStage.clientWidth, H);
  }
  return html.classList.contains('live') ? lensTop(x, y) : DARK;
}

function current(edge) {
  const half = window.innerHeight / 2;
  if (top(page) <= half) return 'papers';
  if (top(close) <= half) return 'contact';
  if (top(hbn) <= half) return 'sensing';
  return top(bench) <= edge ? 'bench' : 'lens';
}

let queued = 0, shown = '', marked = '';
function update() {
  queued = 0;
  const edge = bar.offsetHeight + 1;
  const colour = under(edge);
  if (colour !== shown) {
    shown = colour;
    const [r, g, b] = rgb(colour);
    bar.style.setProperty('--bar', colour);
    // Whichever ink stands out more against this backing.
    const lin = (v) => ((v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
    bar.style.color = 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b) > 0.18 ? '#131311' : '#ece7dc';
    bar.style.setProperty('--ink-bar', bar.style.color);
  }
  bar.classList.toggle('see', top(page) <= 0 || (top(benchPage) <= 0 && top(hbn) > edge));
  const now = current(edge);
  if (now !== marked) {
    links.get(marked)?.removeAttribute('aria-current');
    links.get(now)?.setAttribute('aria-current', 'location');
    marked = now;
  }
}
const ask = () => { queued ||= requestAnimationFrame(update); };

window.addEventListener('scroll', ask, { passive: true });
window.addEventListener('resize', ask);
window.addEventListener('load', ask);
const watch = new MutationObserver(ask);
for (const el of [bloom, sheet, hbnStage, close, html]) watch.observe(el, { attributes: true, attributeFilter: ['style', 'class'] });
new ResizeObserver(ask).observe(document.body);
update();
