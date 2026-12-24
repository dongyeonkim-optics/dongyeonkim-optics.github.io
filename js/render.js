// WebGL: additive light on black, and glass solids of revolution.
import * as THREE from '../vendor/three.bundle.min.js';
import { vertices, sag } from './optics.js';
import { ELEMENTS, YAW } from './scene.js';
import { ss } from './story.js';

const additive = {
  transparent: true, depthTest: false, depthWrite: false,
  blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
};

const lightVertex = `
  attribute vec4 tint; attribute vec3 info;   // info: across, half width, z (mm)
  varying vec4 vTint; varying vec3 vInfo;
  void main() { vTint = tint; vInfo = info;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;

const lightFragment = `
  precision highp float;
  uniform float head, aa;
  varying vec4 vTint; varying vec3 vInfo;
  void main() {
    float lit = 1.0 - smoothstep(head - 2.5, head, vInfo.z);
    float tip = exp(-pow((vInfo.z - head + 1.6) / 1.2, 2.0)) * step(vInfo.z, head);
    float a = vTint.a * lit * (1.0 + 1.6 * tip);
    if (vInfo.y > 0.0) {                       // a ray: crisp core inside a short halo
      float d = abs(vInfo.x) * vInfo.y;        // px from the centre line
      float w = (vInfo.y - 0.5) / 5.0;         // nominal width
      float core = 1.0 - smoothstep(max(0.0, w * 0.5 - aa * 0.3), w * 0.5 + aa, d);
      float halo = 0.2 * exp(-d * d / (w * w * 3.5));
      a *= (core + halo) * (1.0 - smoothstep(0.75, 1.0, abs(vInfo.x)));
    }
    gl_FragColor = vec4(vTint.rgb, a);
  }`;

/** A growable buffer of screen-space triangles. */
function lightBuffer(material) {
  let cap = 0, pos, tint, info, n = 0;
  const geo = new THREE.BufferGeometry();
  const mesh = new THREE.Mesh(geo, material);
  mesh.frustumCulled = false;
  const grow = (need) => {
    const size = Math.max(need, cap * 2, 30000);
    const make = (old, k) => { const a = new Float32Array(size * k); if (old) a.set(old); return a; };
    pos = make(pos, 3); tint = make(tint, 4); info = make(info, 3); cap = size;
    for (const [name, arr, k] of [['position', pos, 3], ['tint', tint, 4], ['info', info, 3]]) {
      geo.setAttribute(name, new THREE.BufferAttribute(arr, k).setUsage(THREE.DynamicDrawUsage));
    }
    geo.dispose();
  };
  const vert = (x, y, c, a, across, half, z) => {
    pos[n * 3] = x; pos[n * 3 + 1] = -y;
    tint[n * 4] = c[0]; tint[n * 4 + 1] = c[1]; tint[n * 4 + 2] = c[2]; tint[n * 4 + 3] = a;
    info[n * 3] = across; info[n * 3 + 1] = half; info[n * 3 + 2] = z;
    n++;
  };
  return {
    mesh,
    begin() { n = 0; },
    room(k) { if (n + k > cap) grow(n + k); },
    vert,
    end() {
      geo.setDrawRange(0, n);
      for (const name of ['position', 'tint', 'info']) {
        const a = geo.attributes[name];
        if (!a) continue;
        a.clearUpdateRanges(); a.addUpdateRange(0, n * a.itemSize); a.needsUpdate = true;
      }
    },
  };
}

// Liang-Barsky, so that the dive (thousands of px per mm) stays precise.
function clip(p, q, W, H, m) {
  const dx = q[0] - p[0], dy = q[1] - p[1];
  let t0 = 0, t1 = 1;
  for (const [a, b] of [[-dx, p[0] + m], [dx, W + m - p[0]], [-dy, p[1] + m], [dy, H + m - p[1]]]) {
    if (a === 0) { if (b < 0) return null; continue; }
    const t = b / a;
    if (a < 0) { if (t > t1) return null; if (t > t0) t0 = t; }
    else { if (t < t0) return null; if (t < t1) t1 = t; }
  }
  return [t0, t1];
}

const glassVertex = `
  attribute vec3 normalAt;
  uniform mat3 turn;
  varying vec3 vN; varying vec2 vR; varying float vZ;
  attribute float zed;
  void main() {
    vN = turn * normalAt; vR = uv; vZ = zed;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }`;

// What makes it read as glass: body that thickens toward the edge, a darker band just inside a thin
// lit rim, and the curved reflection of a lamp on each face. Premultiplied "over", so the dark
// band really does take a little light from what is behind it. The only colour is the beam's.
const glassFragment = `
  precision highp float;
  uniform float alpha, head, flint;
  uniform vec3 beam;
  varying vec3 vN; varying vec2 vR; varying float vZ;
  float band(float d, float w) { return exp(-d * d / (w * w)); }
  void main() {
    vec3 N = normalize(vN); if (N.z < 0.0) N = -N;
    float fres = pow(1.0 - N.z, 3.0);
    float r = vR.x, t = vR.y;                          // radius fraction, azimuth
    vec2 p = r * vec2(sin(t), cos(t));                 // on the face: depth, height
    float lit = 1.0 - smoothstep(head - 4.0, head + 1.0, vZ);
    float wake = 0.3 + 0.7 * lit;
    float inner = band(r - 0.82, 0.11);                // the shaded ring inside the edge
    float body = 0.014 + 0.016 * flint + 0.052 * smoothstep(0.1, 0.78, r) + 0.05 * fres;
    body *= 1.0 - 0.72 * inner;
    float rim = smoothstep(0.93, 0.985, r);
    float catchA = pow(max(0.0, cos(t - 0.6)), 4.0), catchB = pow(max(0.0, cos(t - 3.75)), 7.0);
    // Lamp: a soft arc and its sharp twin near the top; a short faint answer low down.
    float d = length(p - vec2(-0.3, -0.34)) - 1.03;
    float top = smoothstep(0.18, 0.62, p.y) * (1.0 - smoothstep(0.9, 1.0, r));
    float soft = band(d, 0.085) * top, sharp = band(d + 0.135, 0.016) * top;
    float low = band(length(p - vec2(0.25, 0.3)) - 1.02, 0.03) * smoothstep(0.25, 0.7, -p.y);
    vec3 cool = vec3(0.58, 0.74, 0.86);
    vec3 col = cool * (body + rim * (0.07 + 0.34 * catchA + 0.2 * catchB));
    col += vec3(0.9, 0.95, 1.0) * (0.11 * soft + 0.11 * sharp + 0.085 * low);
    col += beam * 0.045 * (1.0 - r) * lit;
    gl_FragColor = vec4(col * alpha * wake, 0.3 * inner * alpha * wake);
  }`;

const RINGS = 20, AROUND = 96;

function glassElement() {
  const faces = 2 * (RINGS + 1) * (AROUND + 1) + 2 * (AROUND + 1);
  const geo = new THREE.BufferGeometry();
  const make = (k) => new THREE.BufferAttribute(new Float32Array(faces * k), k).setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('position', make(3));
  geo.setAttribute('normalAt', make(3));
  geo.setAttribute('uv', make(2));
  geo.setAttribute('zed', make(1));
  const index = [];
  const grid = (base, rows) => {
    for (let i = 0; i < rows; i++) {
      for (let j = 0; j < AROUND; j++) {
        const a = base + i * (AROUND + 1) + j, b = a + AROUND + 1;
        index.push(a, b, a + 1, b, b + 1, a + 1);
      }
    }
  };
  grid(0, RINGS);
  grid((RINGS + 1) * (AROUND + 1), RINGS);
  grid(2 * (RINGS + 1) * (AROUND + 1), 1);
  geo.setIndex(new THREE.BufferAttribute(new Uint16Array(index), 1));
  return geo;
}

/** Local coordinates: x = z - zFocus, y = height, z = depth (mm). */
function shapeGlass(geo, system, zs, i, zf) {
  const { position, normalAt, uv, zed } = geo.attributes;
  const semi = system[i].semi;
  let v = 0;
  const put = (z, y, w, nx, ny, nz, r, azimuth) => {
    position.setXYZ(v, z - zf, y, w);
    normalAt.setXYZ(v, nx, ny, nz);
    uv.setXY(v, r, azimuth);
    zed.setX(v, z);
    v++;
  };
  for (const j of [i, i + 1]) {
    const R = system[j].R;
    for (let a = 0; a <= RINGS; a++) {
      const r = (semi * a) / RINGS;
      const x = sag(R, r), k = Math.sqrt(1 - (r / R) ** 2);
      for (let b = 0; b <= AROUND; b++) {
        const t = (b / AROUND) * Math.PI * 2, c = Math.cos(t), s = Math.sin(t);
        put(zs[j] + x, r * c, r * s, -k, (r / R) * c, (r / R) * s, a / RINGS, t);
      }
    }
  }
  for (const j of [i, i + 1]) {
    const x = zs[j] + sag(system[j].R, semi);
    for (let b = 0; b <= AROUND; b++) {
      const t = (b / AROUND) * Math.PI * 2;
      put(x, semi * Math.cos(t), semi * Math.sin(t), 0, Math.cos(t), Math.sin(t), 0.8, t);
    }
  }
  position.needsUpdate = normalAt.needsUpdate = uv.needsUpdate = zed.needsUpdate = true;
}

export function createRenderer(canvas) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: 'high-performance' });
  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(0, 1, 0, -1, -10000, 10000);
  const head = { value: 1e6 };
  const aa = { value: 0.9 };

  const light = new THREE.ShaderMaterial({ ...additive, uniforms: { head, aa }, vertexShader: lightVertex, fragmentShader: lightFragment });
  const buf = lightBuffer(light);
  scene.add(buf.mesh);

  const glass = ELEMENTS.map((i) => {
    const material = new THREE.ShaderMaterial({
      transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide, premultipliedAlpha: true,
      uniforms: {
        head, alpha: { value: 1 }, flint: { value: i === 1 || i === 4 ? 1 : 0 },
        beam: { value: [0.52, 0.95, 0.34] }, turn: { value: new THREE.Matrix3() },
      },
      vertexShader: glassVertex, fragmentShader: glassFragment,
    });
    const mesh = new THREE.Mesh(glassElement(), material);
    mesh.matrixAutoUpdate = false;
    mesh.frustumCulled = false;
    mesh.renderOrder = 1; // over the rays, so the shaded band can dim them a touch
    scene.add(mesh);
    return mesh;
  });

  let W = 1, H = 1, shaped = null;
  const basis = new THREE.Matrix4(), rot = new THREE.Matrix4();

  const out = {
    line(p, q, zp, zq, c, ap, aq, width) {
      const t = clip(p, q, W, H, 12);
      if (!t) return;
      const [t0, t1] = t;
      const dx = q[0] - p[0], dy = q[1] - p[1];
      const ax = p[0] + dx * t0, ay = p[1] + dy * t0, bx = p[0] + dx * t1, by = p[1] + dy * t1;
      const len = Math.hypot(bx - ax, by - ay);
      if (len < 1e-4) return;
      const half = width * 5 + 0.5;
      const ux = (bx - ax) / len, uy = (by - ay) / len;
      const nx = -uy * half, ny = ux * half;
      const za = zp + (zq - zp) * t0, zb = zp + (zq - zp) * t1;
      const a0 = ap + (aq - ap) * t0, a1 = ap + (aq - ap) * t1;
      const sx = ax, sy = ay, ex = bx, ey = by;
      buf.room(6);
      buf.vert(sx + nx, sy + ny, c, a0, 1, half, za);
      buf.vert(sx - nx, sy - ny, c, a0, -1, half, za);
      buf.vert(ex + nx, ey + ny, c, a1, 1, half, zb);
      buf.vert(ex + nx, ey + ny, c, a1, 1, half, zb);
      buf.vert(sx - nx, sy - ny, c, a0, -1, half, za);
      buf.vert(ex - nx, ey - ny, c, a1, -1, half, zb);
    },
    quad(p0, p1, p2, p3, z0, z1, c, a0, a1 = a0) {
      // Fills are skipped once the dive has pushed them far outside the screen.
      for (const p of [p0, p1, p2, p3]) if (Math.abs(p[0]) > 40000 || Math.abs(p[1]) > 40000) return;
      buf.room(6);
      buf.vert(p0[0], p0[1], c, a0, 0, 0, z0);
      buf.vert(p1[0], p1[1], c, a0, 0, 0, z0);
      buf.vert(p2[0], p2[1], c, a1, 0, 0, z1);
      buf.vert(p2[0], p2[1], c, a1, 0, 0, z1);
      buf.vert(p1[0], p1[1], c, a0, 0, 0, z0);
      buf.vert(p3[0], p3[1], c, a1, 0, 0, z1);
    },
  };

  return {
    out,
    head,
    info() {
      const gl = renderer.getContext();
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      return ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
    },
    resize(w, h, dpr) {
      W = w; H = h;
      renderer.setPixelRatio(Math.min(dpr, 2));
      aa.value = 0.95 / Math.min(dpr, 2);
      renderer.setSize(w, h, false);
      camera.right = w; camera.bottom = -h;
      camera.updateProjectionMatrix();
    },
    begin() { buf.begin(); },
    glass(system, f, s, fade) {
      const solid = ss(0.55, 1, s) * fade;
      const zs = vertices(system);
      const key = `${s.toFixed(5)}`;
      const c = Math.cos(f.th), sn = Math.sin(f.th), cy = Math.cos(YAW), sy = Math.sin(YAW), k = f.k;
      // Columns: local x (axis), y (height), z (depth) in three.js space (y up).
      basis.set(
        k * c * cy, k * sn, k * c * sy, f.fx,
        -k * sn * cy, k * c, -k * sn * sy, -f.fy,
        -k * sy, 0, k * cy, 0,
        0, 0, 0, 1,
      );
      rot.copy(basis).multiplyScalar(1 / k);
      glass.forEach((mesh, n) => {
        mesh.visible = solid > 0.003;
        if (!mesh.visible) return;
        if (shaped !== key) shapeGlass(mesh.geometry, system, zs, ELEMENTS[n], f.zf);
        mesh.matrix.copy(basis);
        mesh.matrixWorldNeedsUpdate = true;
        mesh.material.uniforms.turn.value.setFromMatrix4(rot);
        mesh.material.uniforms.alpha.value = solid;
      });
      if (solid > 0.003) shaped = key;
    },
    render() { buf.end(); renderer.render(scene, camera); },
    dispose() {
      scene.traverse((o) => { o.geometry?.dispose(); o.material?.dispose(); });
      renderer.dispose();
      renderer.forceContextLoss();
    },
  };
}
