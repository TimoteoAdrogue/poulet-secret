// LE SECRET DU MOIS in 3D: the Cheesy Bacon built in the client's kitchen (their tray paper, their pass, the cook behind),
// layer by layer, then set down on the paper as in their reel, and covered in cheddar. Each layer is a volume (tools/layers/build.py)
// that wears two photographs: a real eye-level photo of that ingredient while the camera is level with it (eye.py), and the
// client's Cheesy Bacon photo (p08) once the camera has craned up to where its photographer stood. The last frame is p08.
// main.js loads this module after the first paint and drives it: window.__burger(u), u from 0 to 9 (the same scale as makingAt).
import * as THREE from './vendor/three.module.min.js';

const B = 'assets/burger/';
const J = f => fetch(B + f).then(r => r.json());
const [meta, buf, EYE, SET] = await Promise.all([J('layers.json'), fetch(B + 'layers.bin').then(r => r.arrayBuffer()), J('eye.json'), J('set.json')]);
const T = new Float32Array(buf);
const V = a => new THREE.Vector3(...a);
const C = V(meta.C), R = V(meta.R), U = V(meta.U), F = V(meta.F), HALF = meta.n / 2;
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const lerp = (a, b, t) => a + (b - a) * t;
const eout = t => 1 - Math.pow(1 - t, 3), ein = t => t * t * t, eio = t => t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };

const stage = document.querySelector('.making-stage'), bphoto = document.querySelector('.build-photo');
const canvas = document.createElement('canvas');
canvas.className = 'build-3d';
canvas.setAttribute('aria-hidden', 'true'); canvas.setAttribute('role', 'presentation');
stage.prepend(canvas);
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setClearColor(0x0e0c0b, 1);
const scene = new THREE.Scene();
const cam = new THREE.PerspectiveCamera(meta.fov, 1, .05, 40);

let dirty = true, pending = 0;
const manager = new THREE.LoadingManager(() => { dirty = true; requestAnimationFrame(() => { draw(); document.documentElement.dataset.ready = '1'; }); });
const loader = new THREE.TextureLoader(manager);
const tex = (f, color = true) => {
  const t = loader.load(B + f, () => { dirty = true; });
  t.colorSpace = color ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.anisotropy = renderer.capabilities.getMaxAnisotropy();
  return t;
};

/* ---------------------------------------------------------------- the set: the paper, the pass, the cook (tools/layers/set.py) */
{
  const [x0, x1] = SET.ground.x, [z0, z1] = SET.ground.z;
  const g = new THREE.PlaneGeometry(x1 - x0, z1 - z0).rotateX(-Math.PI / 2).translate((x0 + x1) / 2, 0, (z0 + z1) / 2);
  scene.add(new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map: tex('set-ground.webp'), toneMapped: false })));
  const b = SET.back, bg = new THREE.PlaneGeometry(b.x[1] - b.x[0], b.y[1] - b.y[0]).translate((b.x[0] + b.x[1]) / 2, (b.y[0] + b.y[1]) / 2, b.z);
  scene.add(new THREE.Mesh(bg, new THREE.MeshBasicMaterial({ map: tex('set-back.webp'), toneMapped: false })));
}
// soft shadows on the paper: one under the stack (wide and faint while it floats, tight once it sits), one contact line
function blob(inner) {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const x = c.getContext('2d'), gr = x.createRadialGradient(64, 64, 0, 64, 64, 64);
  gr.addColorStop(0, 'rgba(0,0,0,1)'); gr.addColorStop(inner, 'rgba(0,0,0,.55)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
  x.fillStyle = gr; x.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
}
const shadowMat = o => new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, ...o });
const shadow = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), shadowMat({ alphaMap: blob(.45) }));
const contact = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), shadowMat({ alphaMap: blob(.75) }));
shadow.position.y = .002; contact.position.y = .003;
scene.add(shadow, contact);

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
      pos.push(C.x + d.x * t, C.y + d.y * t, C.z + d.z * t); uv.push((px - bx) / bw, 1 - (py - by) / bh);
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

// unlit: the photos carry their own light. Level, a layer is its eye-level photo, flat (a level camera sees a photo taken
// level, nothing else), each layer on its own plane a hair in front of the one it covers. Craned, a layer is its volume
// wearing the client's photo, which the final camera sees. Between the two the film dissolves (draw(), below): a morph
// from one burger into the other reads as a collage, a dissolve reads as a cut
const W = { value: 0 };
const ZE = { bun: 0, pickle: .01, chicken: .02, baconL: .04, baconR: .04, bunT: 0 };
const mat = (map, o) => new THREE.MeshBasicMaterial({ map, alphaTest: .5, alphaToCoverage: true, side: THREE.DoubleSide, toneMapped: false, ...o });
function projector(m, eyeTex, rect, rest, z) {
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, { uW: W, tEye: { value: eyeTex }, uRect: { value: new THREE.Vector4(...rect) }, uRest: { value: rest }, uZ: { value: z } });
    sh.vertexShader = 'uniform vec4 uRect; uniform vec3 uRest; uniform float uW, uZ; varying vec2 vEye;\n' + sh.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\nvEye = (transformed.xy + uRest.xy - uRect.xy) / uRect.zw;\ntransformed.z = mix(uZ - uRest.z, transformed.z, uW);');
    sh.fragmentShader = 'uniform float uW; uniform sampler2D tEye; varying vec2 vEye;\n' + sh.fragmentShader.replace('#include <map_fragment>', `
      vec4 sP = texture2D(map, vMapUv);
      vec4 sE = texture2D(tEye, clamp(vEye, 0., 1.));
      sE.a *= step(0., vEye.x) * step(vEye.x, 1.) * step(0., vEye.y) * step(vEye.y, 1.);
      float aM = mix(sE.a, sP.a, uW);
      diffuseColor *= vec4((sE.rgb * sE.a * (1. - uW) + sP.rgb * sP.a * uW) / max(aM, 1e-4), aM);`);
  };
}
const parts = {};
function part(name, file, keep, o = {}) {
  const [g, c] = sheets(meta.layers[file], keep);
  const m = new THREE.Mesh(g, mat(o.map || tex(file + '.webp')));
  if (o.eye) {
    const t = tex(`eye-${o.eye}.webp`), [x, y, w, h] = EYE[o.eye];
    projector(m.material, t, EYE[o.eye], c, ZE[name]);
    // the whole photo, on the same plane just behind: it fills what the volume does not reach from a level camera
    const card = new THREE.Mesh(new THREE.PlaneGeometry(w, h).translate(x + w / 2 - c.x, y + h / 2 - c.y, ZE[name] - .004 - c.z), mat(t));
    m.add(card); m.userData.card = card;
  }
  m.userData.rest = c; m.position.copy(c);
  scene.add(m); parts[name] = m;
  return m;
}
part('bun', 'bun', null, { eye: 'bun' }); part('pickle', 'pickle', null, { eye: 'pickle' }); part('chicken', 'chicken', null, { eye: 'chicken' });
const baconTex = tex('bacon.webp');
part('baconL', 'bacon', x => x < 450, { map: baconTex, eye: 'baconL' }); part('baconR', 'bacon', x => x >= 450, { map: baconTex, eye: 'baconR' });
part('bunT', 'bunT', null, { eye: 'bunT' });
const STACK = ['bun', 'pickle', 'chicken', 'baconL', 'baconR', 'bunT'];

// 03 the sauce: the client's own yellow runs (reel), a card on the fillet's front, revealed from under the bun downwards
const sauceT = { value: 0 }, sauceO = { value: 1 };
const sauce = (() => {
  const [x, y, w, h] = EYE.sauce, fr = parts.chicken.userData.rest;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h).translate(x + w / 2 - fr.x, y + h / 2 - fr.y, 0),
    new THREE.MeshBasicMaterial({ map: tex('eye-sauce.webp'), alphaTest: .5, alphaToCoverage: true, toneMapped: false }));
  const flowT = tex('eye-sauce-t.png', false);
  m.material.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, { uS: sauceT, uO: sauceO, tT: { value: flowT } });
    sh.fragmentShader = 'uniform float uS, uO; uniform sampler2D tT;\n' + sh.fragmentShader.replace('#include <alphatest_fragment>',
      'diffuseColor.a *= uO * smoothstep(uS + .004, uS - .05, texture2D(tT, vMapUv).r);\n#include <alphatest_fragment>');
  };
  parts.chicken.add(m);
  return m;
})();

// 06 cheddar: revealed along its arrival time (it lands on the dome and runs out and down), with a wet, brighter front
const flow = { value: 0 }, flowTex = tex('cheese-flow.png', false);
const cheese = part('cheese', 'cheese');
cheese.material.onBeforeCompile = sh => {
  sh.uniforms.uFlow = flow; sh.uniforms.tFlow = { value: flowTex };
  sh.fragmentShader = 'uniform float uFlow; uniform sampler2D tFlow;\n' + sh.fragmentShader.replace('#include <alphatest_fragment>', `
    float fT = texture2D(tFlow, vMapUv).r;
    diffuseColor.a *= smoothstep(uFlow + .004, uFlow - .03, fT);
    diffuseColor.rgb *= 1. + .22 * smoothstep(.08, 0., uFlow - fT) * step(uFlow, 1.);
    #include <alphatest_fragment>`);
};
// the stream: the reel's own pour, keyed (12 frames), playing as it falls; always facing the lens
const streamTex = tex('stream-reel.webp');
streamTex.repeat.set(1 / SET.stream.n, 1);
const stream = new THREE.Mesh(new THREE.PlaneGeometry(SET.stream.w * 2.6, 1).translate(0, -.5, 0),
  new THREE.MeshBasicMaterial({ map: streamTex, transparent: true, depthWrite: false, toneMapped: false }));
scene.add(stream);
const POUR = new THREE.Vector3(EYE.bunT[0] + EYE.bunT[2] * .52, EYE.bunT[1] + EYE.bunT[3] - .01, .05);

// 07 the bacon bits: only real, bit-sized pieces fall (and land); the rest of the photo's crumbs settle in place
const bitsTex = tex('bits.webp');
const bits = meta.bits.map(({ box: [x, y, w, h] }, i) => {
  const m = part('bit' + i, 'bits', (px, py) => px >= x - 2 && px <= x + w + 2 && py >= y - 2 && py <= y + h + 2, { map: bitsTex });
  m.userData.falls = w * h >= 60 && w * h <= 2500 && Math.min(w, h) / Math.max(w, h) >= .3;
  m.userData.rot = ((i * 7 % 5) - 2) / 2 * .25;
  m.userData.delay = (i * 37 % 41) / 41;
  return m;
});

// the set-down follows the client's own: the burger's height above the paper, frame by frame, in their reel (frames 004-026)
const H = SET.hands;

/* ---------------------------------------------------------------- the camera, and the photo's frame on the page */
const D2R = Math.PI / 180;
const tgt = new THREE.Vector3();
function place(yaw, elev, dist, ty) {
  tgt.set(meta.target[0], ty, meta.target[2]);
  cam.position.set(tgt.x + dist * Math.sin(yaw * D2R) * Math.cos(elev * D2R), tgt.y + dist * Math.sin(elev * D2R), tgt.z + dist * Math.cos(yaw * D2R) * Math.cos(elev * D2R));
  cam.lookAt(tgt);
}
function path(keys, u) {
  if (u <= keys[0][0]) return keys[0][1];
  for (let i = 0; i < keys.length - 1; i++) {
    const [u0, a] = keys[i], [u1, b] = keys[i + 1];
    if (u <= u1) return lerp(a, b, eio((u - u0) / (u1 - u0)));
  }
  return keys.at(-1)[1];
}
// the photo's frame is .build-photo's box (wherever the page puts it, phone step-back included); the canvas is the stage
let cw = 0, ch = 0;
function frame() {
  const c = canvas.getBoundingClientRect(), p = bphoto.getBoundingClientRect();
  if (!c.width || !p.width) return;
  if (c.width !== cw || c.height !== ch) {
    cw = c.width; ch = c.height;
    renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75));
    renderer.setSize(cw, ch, false);
  }
  cam.aspect = 1;
  cam.setViewOffset(p.width, p.width, c.left - p.left, c.top - p.top, cw, ch);
}
new ResizeObserver(() => { cw = 0; dirty = true; }).observe(stage);

/* ---------------------------------------------------------------- the build, as a pure function of u */
const P = n => parts[n];
const HOVER = H.lift[1];                      // the stack floats at the height the reel's burger comes down from (frame 006)
const GAP = { bun: 0, pickle: .05, chicken: .1, baconL: .16, baconR: .16, bunT: .26 }; // the exploded view
function pose(u) {
  const s = (a, b) => clamp((u - a) / (b - a));
  // the set-down: the reel's descent, eased between its frames
  const hk = s(5.72, 6.3) * (H.lift.length - 2) + 1, hi = Math.min(Math.floor(hk), H.lift.length - 2);
  const lift = u < 5.72 ? HOVER : lerp(H.lift[hi], H.lift[hi + 1], hk - hi);
  const close = eio(s(5.25, 5.68));
  const set = (n, x, y, z, rx = 0, ry = 0, rz = 0, on = true, o = 1) => {
    const m = P(n), r = m.userData.rest;
    m.position.set(r.x + x, r.y + y + lift + (GAP[n] ?? 0) * (1 - close), r.z + z); m.rotation.set(rx, ry, rz); m.visible = on && o > .01;
  };
  // every entrance is short and stays inside the stage: a layer comes from within .5 of its place
  // 01 le poulet frit: there from the start (the hero's push ends in its crust, main.js)
  set('chicken', 0, 0, 0);
  // 02 le pain brioché: the heel rises into place under it, the top comes down over it
  const b = eout(s(1.85, 2.5)), t = eout(s(2, 2.7));
  set('bun', 0, lerp(-.5, 0, b), 0, 0, 0, 0, u > 1.85);
  // 03 la sauce: the lid lifts and tips back, the runs come down the fillet, the lid comes back
  const lid = Math.sin(Math.PI * s(2.85, 3.75));
  set('bunT', 0, lerp(.7, 0, t) + .12 * lid, -.04 * lid, -4 * D2R * lid, 0, 0, u > 2);
  sauceT.value = s(2.95, 3.5) * 1.06;
  sauce.visible = u > 2.95;
  // 04 le bacon, slid in from each side onto the ends of the fillet
  const l = eout(s(3.85, 4.4)), r = eout(s(4, 4.55));
  set('baconL', lerp(-.5, 0, l), .06 * Math.sin(Math.PI * l), 0, 0, 0, .12 * (1 - l), u > 3.85);
  set('baconR', lerp(.5, 0, r), .06 * Math.sin(Math.PI * r), 0, 0, 0, -.12 * (1 - r), u > 4);
  // 05 les cornichons slide in on the heel, from the front
  const p = eout(s(4.85, 5.3));
  set('pickle', 0, 0, lerp(.5, 0, p), 0, 0, 0, u > 4.85);
  // fade-ins over the first 35% of each entrance (opacity through alpha-to-coverage would dither: scale instead)
  for (const [n, k] of [['bun', s(1.85, 2.08)], ['bunT', s(2, 2.25)], ['baconL', s(3.85, 4.05)], ['baconR', s(4, 4.2)], ['pickle', s(4.85, 5.02)]])
    P(n).scale.setScalar(lerp(.92, 1, eout(k)));
  // shadows: wide and faint while the stack floats, tight and dark once it sits on the paper
  const hgt = P('bun').position.y - P('bun').userData.rest.y + .0;
  shadow.scale.set(1.5 + hgt * 1.4, 1, 1.25 + hgt * 1.2); shadow.material.opacity = (u > 1.85 ? .55 : .3) * clamp(1 - hgt * 1.1, .25, 1);
  contact.scale.set(1.12, 1, .95); contact.material.opacity = .7 * clamp(1 - hgt / .05);
  shadow.visible = contact.visible = u < 8.3;
  // 06 le cheddar: the reel's stream falls onto the dome, then the cheddar runs over everything
  const head = lerp(1.9, POUR.y, ein(s(6.26, 6.38))), tail = lerp(1.9, POUR.y, ein(s(6.84, 6.98)));
  stream.visible = u > 6.26 && u < 6.98;
  stream.position.set(POUR.x, tail, POUR.z); stream.scale.y = Math.max(tail - head, 1e-3);
  streamTex.offset.set((Math.floor(u * 40) % SET.stream.n) / SET.stream.n, 0);
  // the client's shot comes in with the dome already covered (under it their photo has only cheddar), the runs still going
  flow.value = lerp(.8, 1.04, s(6.45, 6.9));
  cheese.visible = u > 6.38;
  // 07 les éclats de bacon: dropped from just above, a short fall, a tiny bounce, they land on the cheddar
  bits.forEach((m, i) => {
    const d = m.userData.delay, k = s(7 + d * .6, 7.22 + d * .6);
    if (!m.userData.falls) { set('bit' + i, 0, 0, 0, 0, 0, 0, u > 7.3 + d * .3); m.scale.setScalar(lerp(.6, 1, eout(s(7.3 + d * .3, 7.5 + d * .3)))); return; }
    const bounce = .015 * Math.sin(Math.PI * clamp((k - .82) / .18));
    set('bit' + i, 0, .28 * (1 - ein(clamp(k / .82))) + (k > .82 ? bounce : 0), 0, 0, 0, m.userData.rot * (1 - k), k > 0);
    m.scale.set(1, 1 + .5 * (k > 0 && k < .82 ? 1 - k : 0), 1); // a streak while it falls
  });
  // the camera starts inside the fillet's crust (the hero's push ends there) and pulls back, level with the burger as the
  // reel was; it drifts a few degrees and rides the stack down onto the paper. As the cheddar runs, the film dissolves to
  // the photographer's camera (the client's photo), which settles in while the bits fall
  const ty = u < 5.72 ? path([[0, HOVER + .335], [1.3, HOVER + .3]], u) : u < 6.3 ? lift + .3 + (.06 - H.lift.at(-1)) * s(5.72, 6.3) : .36;
  // (a phone's box is wider than its screen: the camera stands further back there, so the stack's ends stay in frame)
  const far = innerWidth < 900 ? 1.45 : 1;
  level = [path([[0, 0], [1.3, 2.5], [3.4, 1], [5.5, -2.5], [5.8, 0], [6.9, 1.5]], u), 0, path([[0, .5], [1.3, 3.0 * far], [6.3, 3.0 * far], [6.9, 2.8 * far]], u), ty];
  craned = [0, meta.elev, path([[6.45, 4.1], [7.9, meta.dist]], u), meta.target[1]];
  dis = s(6.45, 6.62);
  // once the burger is the photo, the photo takes over (main.js shows .build-photo from 8.16 to 8.26); the set stays
  const gone = u > 8.3;
  for (const n of [...STACK, 'cheese']) if (gone) P(n).visible = false;
  bits.forEach(m => { if (gone) m.visible = false; });
}

sauce.position.z = ZE.chicken + .005 - parts.chicken.userData.rest.z;
let last = 0, dis = 0, level, craned;
function look(craned) {
  W.value = +craned;
  for (const n of STACK) P(n).userData.card.visible = !craned;
  sauce.material.visible = !craned;
  cheese.material.visible = craned; // level, the stream lands on the dome; the cheddar runs in the client's own shot
}
const rt = new THREE.WebGLRenderTarget(1, 1, { samples: 4 }), size = new THREE.Vector2();
const fade = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.MeshBasicMaterial({ map: rt.texture, transparent: true, depthTest: false, depthWrite: false, toneMapped: false }));
const fadeScene = new THREE.Scene().add(fade), fadeCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
function shot(c) { look(c); place(...(c ? craned : level)); }
function draw() {
  frame(); pose(last);
  if (dis <= 0 || dis >= 1) { shot(dis >= 1); stream.quaternion.copy(cam.quaternion); renderer.render(scene, cam); return; }
  renderer.getDrawingBufferSize(size);
  if (rt.width !== size.x || rt.height !== size.y) rt.setSize(size.x, size.y);
  shot(true); stream.quaternion.copy(cam.quaternion); renderer.setRenderTarget(rt); renderer.render(scene, cam);
  shot(false); stream.quaternion.copy(cam.quaternion); renderer.setRenderTarget(null); renderer.render(scene, cam);
  fade.material.opacity = dis;
  renderer.autoClear = false; renderer.render(fadeScene, fadeCam); renderer.autoClear = true;
}
window.__burger = u => { last = u; dirty = true; };
window.__burger.frame = draw;
renderer.setAnimationLoop(() => {
  if (!dirty) return;
  dirty = false;
  draw();
});
if (window.__burgerU !== undefined) window.__burger(window.__burgerU);
