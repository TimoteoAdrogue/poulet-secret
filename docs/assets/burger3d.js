// LE SECRET DU MOIS in 3D: the Cheesy Bacon's real layers (tools/layers/build.py) built on scroll. Each layer is a volume
// wearing the client's photo; the camera ends exactly where the photographer stood, so the last frame is the photo.
// main.js drives it: window.__burger(u), u from 0 to 9 (the same scale as makingAt).
import * as THREE from './vendor/three.module.min.js';

const B = 'assets/burger/';
const [meta, buf] = await Promise.all([fetch(B + 'layers.json').then(r => r.json()), fetch(B + 'layers.bin').then(r => r.arrayBuffer())]);
const T = new Float32Array(buf);
const V = a => new THREE.Vector3(...a);
const C = V(meta.C), R = V(meta.R), U = V(meta.U), F = V(meta.F), HALF = meta.n / 2;
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const lerp = (a, b, t) => a + (b - a) * t;
const eout = t => 1 - Math.pow(1 - t, 3), ein = t => t * t * t, eio = t => t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
const back = t => 1 + 2.2 * Math.pow(t - 1, 3) + 1.2 * Math.pow(t - 1, 2);

const build = document.querySelector('.build');
const canvas = document.createElement('canvas');
canvas.className = 'build-3d';
build.prepend(canvas);
const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true });
renderer.setClearColor(0, 0);
const scene = new THREE.Scene();
const cam = new THREE.PerspectiveCamera(meta.fov, 1, .1, 30);

/* ---------------------------------------------------------------- geometry: a grid of photo pixels pushed out along their rays */
function sheets(L, keep) {
  const [gx, gy, st, nx, ny] = L.grid, [bx, by, bw, bh] = L.box;
  const pos = [], uv = [], idx = [], d = new THREE.Vector3(), c = new THREE.Vector3();
  let n = 0;
  for (let s = 0; s < (L.back ? 2 : 1); s++) {
    const o = L.off + s * nx * ny, base = pos.length / 3;
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      const px = gx + i * st + .5, py = gy + j * st + .5, t = T[o + j * nx + i] || 0;
      d.copy(F).addScaledVector(R, (px - HALF) / meta.fpx).addScaledVector(U, -(py - HALF) / meta.fpx);
      const x = C.x + d.x * t, y = C.y + d.y * t, z = C.z + d.z * t;
      pos.push(x, y, z); uv.push((px - bx) / bw, 1 - (py - by) / bh);
    }
    for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
      const a = o + j * nx + i;
      if (Number.isNaN(T[a]) || Number.isNaN(T[a + 1]) || Number.isNaN(T[a + nx]) || Number.isNaN(T[a + nx + 1])) continue;
      if (keep && !keep(gx + (i + .5) * st, gy + (j + .5) * st)) continue;
      const v = base + j * nx + i;
      idx.push(v, v + nx, v + 1, v + 1, v + nx, v + nx + 1);
      if (!s) for (const k of [v, v + 1, v + nx, v + nx + 1]) { c.x += pos[k * 3]; c.y += pos[k * 3 + 1]; c.z += pos[k * 3 + 2]; n++; }
    }
  }
  c.divideScalar(n || 1);
  for (let k = 0; k < pos.length; k += 3) { pos[k] -= c.x; pos[k + 1] -= c.y; pos[k + 2] -= c.z; }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return [g, c];
}

let dirty = true;
const loader = new THREE.TextureLoader();
const tex = (f, color = true) => {
  const t = loader.load(B + f, () => { dirty = true; });
  t.colorSpace = color ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.anisotropy = renderer.capabilities.getMaxAnisotropy();
  return t;
};
// unlit: the photo already carries its light, and the last frame must be the photo pixel for pixel
const mat = (map, o) => new THREE.MeshBasicMaterial({ map, alphaTest: .5, alphaToCoverage: true, side: THREE.DoubleSide, toneMapped: false, ...o });
const parts = {};
function part(name, file, keep, o) {
  const [g, c] = sheets(meta.layers[file], keep);
  const m = new THREE.Mesh(g, mat(o?.map || tex(file + '.webp'), o));
  m.userData.rest = c; m.position.copy(c);
  scene.add(m); parts[name] = m;
  return m;
}
part('bun', 'bun'); part('pickle', 'pickle'); part('chicken', 'chicken');
const baconTex = tex('bacon.webp');
part('baconL', 'bacon', x => x < 450, { map: baconTex }); part('baconR', 'bacon', x => x >= 450, { map: baconTex });
part('bunT', 'bunT');

// cheddar: revealed along its arrival time (it lands on the dome and runs out and down)
const flow = { value: 0 }, flowTex = tex('cheese-flow.png', false);
const cheese = part('cheese', 'cheese');
cheese.material.onBeforeCompile = sh => {
  sh.uniforms.uFlow = flow; sh.uniforms.tFlow = { value: flowTex };
  sh.fragmentShader = 'uniform float uFlow; uniform sampler2D tFlow;\n' + sh.fragmentShader.replace('#include <alphatest_fragment>',
    'diffuseColor.a *= smoothstep(uFlow + .004, uFlow - .03, texture2D(tFlow, vMapUv).r);\n#include <alphatest_fragment>');
};
// the stream: the neck of one of the photo's own drips (build.py), drawn out along the fall, always facing the lens
const streamGeo = new THREE.PlaneGeometry(meta.stream.span, 1, 1, 8);
for (let i = 0, p = streamGeo.attributes.position; i < p.count; i++) p.setX(i, p.getX(i) * lerp(.72, 1, p.getY(i) + .5)); // it narrows as it falls
const stream = new THREE.Mesh(streamGeo, mat(tex('stream.webp'), { side: THREE.FrontSide }));
scene.add(stream);
const POUR = V(meta.pour);

// the bacon bits, one mesh each, so they fall one by one
const bitsTex = tex('bits.webp');
const bits = meta.bits.map(({ box: [x, y, w, h] }, i) => {
  const m = part('bit' + i, 'bits', (px, py) => px >= x - 2 && px <= x + w + 2 && py >= y - 2 && py <= y + h + 2, { map: bitsTex });
  m.userData.spin = [(i * 7 % 5 - 2) * .9, (i * 3 % 7 - 3) * .7, (i * 5 % 3 - 1) * 1.1];
  m.userData.delay = (i * 37 % 41) / 41;
  return m;
});

/* ---------------------------------------------------------------- the camera, and the photo's frame on the page */
const D2R = Math.PI / 180;
const tgt = new THREE.Vector3();
function place(yaw, elev, dist, ty) {
  tgt.set(meta.target[0], ty, meta.target[2]);
  cam.position.set(tgt.x + dist * Math.sin(yaw * D2R) * Math.cos(elev * D2R), tgt.y + dist * Math.sin(elev * D2R), tgt.z + dist * Math.cos(yaw * D2R) * Math.cos(elev * D2R));
  cam.lookAt(tgt);
}
// smooth path through keys [u, value]
function path(keys, u) {
  if (u <= keys[0][0]) return keys[0][1];
  for (let i = 0; i < keys.length - 1; i++) {
    const [u0, a] = keys[i], [u1, b] = keys[i + 1];
    if (u <= u1) return lerp(a, b, eio((u - u0) / (u1 - u0)));
  }
  return keys.at(-1)[1];
}
function size() {
  // the photo sits in .build at left 8.7%, top 24.2%, 78.3% wide (as .build-photo); the canvas overflows the box around it
  const W = build.offsetWidth, H = build.offsetHeight, cw = canvas.clientWidth, ch = canvas.clientHeight;
  if (!cw) return;
  const pw = .783 * W;
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75));
  renderer.setSize(cw, ch, false);
  cam.aspect = 1;
  cam.setViewOffset(pw, pw, -(.087 * W - canvas.offsetLeft), -(.242 * H - canvas.offsetTop), cw, ch);
  dirty = true;
}
new ResizeObserver(size).observe(build);
size();

/* ---------------------------------------------------------------- the build, as a pure function of u */
const P = n => parts[n];
function pose(u) {
  const s = (a, b) => clamp((u - a) / (b - a));
  const close = eio(s(5.3, 5.95)), gap = g => g * (1 - close);
  const set = (n, x, y, z, rx = 0, ry = 0, rz = 0, on = true) => {
    const m = P(n), r = m.userData.rest;
    m.position.set(r.x + x, r.y + y, r.z + z); m.rotation.set(rx, ry, rz); m.visible = on;
  };
  // every piece moves straight, with at most a slight tilt across the lens: a turn would show faces no photo has
  // 01 le poulet frit: already there, it is the piece the hero's dolly ended on (main.js hands it over)
  set('chicken', 0, 0, 0);
  // 02 le pain brioché: the heel rises under it, the top comes down over it
  const b = eout(s(1.85, 2.6)), t = back(s(2, 2.8)), hide = eio(s(2.95, 3.5)) * (1 - close);
  set('bun', 0, lerp(-1.4, 0, b), 0, 0, 0, 0, u > 1.85);
  set('bunT', 0, lerp(1.7, gap(.18) - .05 * hide, t), 0, 0, 0, 0, u > 2);
  // 04 le bacon, from each side onto the fillet
  const l = eout(s(3.85, 4.45)), r = eout(s(4, 4.6));
  set('baconL', lerp(-1.3, 0, l), gap(.05) + .12 * Math.sin(Math.PI * l), 0, 0, 0, .25 * (1 - l), u > 3.85);
  set('baconR', lerp(1.3, 0, r), gap(.05) + .12 * Math.sin(Math.PI * r), 0, 0, 0, -.25 * (1 - r), u > 4);
  // 05 les cornichons slide in on the heel
  const p = eout(s(4.85, 5.35));
  set('pickle', 0, gap(-.05), lerp(1.1, 0, p), 0, 0, 0, u > 4.85);
  // 06 le cheddar: the stream falls onto the dome, then the cheese runs over everything
  const head = lerp(2.6, POUR.y, ein(s(5.85, 6.02))), tail = lerp(2.6, POUR.y, ein(s(6.45, 6.7)));
  stream.visible = u > 5.85 && u < 6.7;
  stream.position.set(POUR.x, (head + tail) / 2, POUR.z); stream.scale.set(1, Math.max(tail - head, 1e-3), 1); stream.quaternion.copy(cam.quaternion);
  flow.value = s(5.98, 6.75) * 1.04;
  cheese.visible = u > 5.98;
  // 07 les éclats de bacon rain down
  bits.forEach((m, i) => {
    const k = s(7 + m.userData.delay * .45, 7.3 + m.userData.delay * .45), q = 1 - k, [a, bb, cc] = m.userData.spin;
    set('bit' + i, 0, .7 * (1 - ein(k)) + .02 * Math.sin(Math.PI * clamp(k * 3 - 2)), 0, 0, 0, .5 * cc * q, k > 0);
  });
  // the camera stays at the burger's own eye level while it is built (the reel's view: sides, never the tops no photo
  // shows), drifts a few degrees across it, then cranes up, once the cheddar covers it, to where the photographer stood
  place(path([[0, 5], [3, 2], [5.6, -3], [7.9, 0]], u), path([[0, 0], [6.55, 0], [7.5, meta.elev]], u),
    path([[0, 4.6], [5.9, 4.4], [7.6, meta.dist]], u), path([[0, .36], [6.55, .36], [7.5, meta.target[1]]], u));
  // once the burger is the photo, the photo takes over underneath (main.js shows .build-photo from 8.16 to 8.26)
  canvas.style.opacity = 1 - s(8.2, 8.3);
}

let last = 0;
window.__burger = u => { last = u; dirty = true; };
window.__burger.frame = () => { pose(last); renderer.render(scene, cam); };
renderer.setAnimationLoop(() => {
  if (!dirty) return;
  dirty = false;
  pose(last); renderer.render(scene, cam);
});
if (window.__burgerU !== undefined) window.__burger(window.__burgerU);
