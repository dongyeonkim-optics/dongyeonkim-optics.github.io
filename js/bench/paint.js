// Two backends for the same small drawing vocabulary: a 2D canvas (moving) and SVG (the stills).
const rgba = (c, a = 1) => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a < 0 ? 0 : a > 1 ? 1 : +a.toFixed(4)})`;
const FONT = "'STIX Two Text', 'Times New Roman', serif";
const MATH = "KaTeX_Main, 'Times New Roman', serif";

export function canvasPainter(ctx) {
  const style = (f, a) => {
    if (!f.stops) return rgba(f, a);
    let g;
    if (f.radial) { const [x, y, r] = f.radial; g = ctx.createRadialGradient(x, y, 0, x, y, r); } else g = ctx.createLinearGradient(...f.line);
    for (const [t, c, al] of f.stops) g.addColorStop(t, rgba(c, al * a));
    return g;
  };
  const trace = (pts, close) => {
    ctx.beginPath();
    pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    if (close) ctx.closePath();
  };
  return {
    poly(pts, fill, a = 1, add = false) {
      if (a <= 0.002) return;
      ctx.globalCompositeOperation = add ? 'lighter' : 'source-over';
      ctx.fillStyle = style(fill, a); trace(pts, true); ctx.fill();
    },
    line(pts, color, width, a = 1, add = false, close = false) {
      if (a <= 0.002) return;
      ctx.globalCompositeOperation = add ? 'lighter' : 'source-over';
      ctx.strokeStyle = style(color, a); ctx.lineWidth = width; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      trace(pts, close); ctx.stroke();
    },
    text(str, x, y, { size = 15, color = [154, 149, 138], a = 1, align = 'center', math = false } = {}) {
      if (a <= 0.002) return;
      ctx.globalCompositeOperation = 'source-over';
      ctx.fillStyle = rgba(color, a); ctx.textAlign = align; ctx.textBaseline = 'alphabetic';
      ctx.font = `${size}px ${math ? MATH : FONT}`; ctx.fillText(str, x, y);
    },
  };
}

export function svgPainter() {
  const out = [], defs = [];
  let id = 0;
  const n = (v) => +v.toFixed(1);
  const d = (pts, close) => 'M' + pts.map(([x, y]) => `${n(x)} ${n(y)}`).join('L') + (close ? 'Z' : '');
  const style = (f, a) => {
    if (!f.stops) return { paint: `rgb(${f.map((v) => v | 0).join(',')})`, a };
    const name = `g${defs.length}-${id++}`;
    const tag = f.radial ? 'radialGradient' : 'linearGradient';
    const geometry = f.radial ? ['cx', 'cy', 'r'].map((k, i) => `${k}="${n(f.radial[i])}"`).join(' ')
      : ['x1', 'y1', 'x2', 'y2'].map((k, i) => `${k}="${n(f.line[i])}"`).join(' ');
    defs.push(`<${tag} id="${name}" gradientUnits="userSpaceOnUse" ${geometry}>${f.stops
      .map(([t, c, al]) => `<stop offset="${t}" stop-color="rgb(${c.map((v) => v | 0).join(',')})" stop-opacity="${+(al * a).toFixed(3)}"/>`).join('')}</${tag}>`);
    return { paint: `url(#${name})`, a: 1 };
  };
  const blend = (add) => (add ? ' style="mix-blend-mode:screen"' : '');
  return {
    still: true,
    poly(pts, fill, a = 1, add = false) {
      if (a <= 0.004) return;
      const s = style(fill, a);
      out.push(`<path d="${d(pts, true)}" fill="${s.paint}" fill-opacity="${+Math.min(1, s.a).toFixed(3)}"${blend(add)}/>`);
    },
    line(pts, color, width, a = 1, add = false, close = false) {
      if (a <= 0.004) return;
      const s = style(color, a);
      out.push(`<path d="${d(pts, close)}" fill="none" stroke="${s.paint}" stroke-opacity="${+Math.min(1, s.a).toFixed(3)}" stroke-width="${n(width)}" stroke-linecap="round" stroke-linejoin="round"${blend(add)}/>`);
    },
    text(str, x, y, { size = 15, color = [154, 149, 138], a = 1, align = 'center', math = false } = {}) {
      if (a <= 0.004) return;
      const anchor = align === 'center' ? 'middle' : align === 'left' ? 'start' : 'end';
      out.push(`<text x="${n(x)}" y="${n(y)}" text-anchor="${anchor}" font-size="${size}" fill="rgb(${color.join(',')})" fill-opacity="${+a.toFixed(3)}"${math ? ` font-family="${MATH.replaceAll("'", '')}"` : ''}>${str}</text>`);
    },
    svg: (W, H, label, prefix) => `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${label}">${defs.length ? `<defs>${defs.join('')}</defs>` : ''}${out.join('')}</svg>`.replace(/(id="|url\(#)g/g, `$1${prefix}`),
  };
}
