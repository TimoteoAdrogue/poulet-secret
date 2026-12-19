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
canvas.style.visibility = 'hidden'; // until every photo is in: the page keeps its still till then (R3-7)
stage.prepend(canvas);
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setClearColor(0x0e0c0b, 1);
const scene = new THREE.Scene();
const cam = new THREE.PerspectiveCamera(meta.fov, 1, .05, 40);

let dirty = true, pending = 0;
// ready = every photo loaded and one frame drawn: only then does main.js hand the stage over (window.__burger)
const manager = new THREE.LoadingManager(() => requestAnimationFrame(() => {
  last = window.__burgerU ?? 0; draw(); canvas.style.visibility = '';
  window.__burger = go; document.documentElement.dataset.ready = '1'; dispatchEvent(new Event('burger-ready'));
}));
const loader = new THREE.TextureLoader(manager);
const tex = (f, color = true) => {
  const t = loader.load(B + f, () => { dirty = true; });
  t.colorSpace = color ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.anisotropy = renderer.capabilities.getMaxAnisotropy();
  return t;
};

/* ---------------------------------------------------------------- the set: the paper, the pass, the cook (tools/layers/set.py) */
const ROUND = { value: 0 };
{
  const [x0, x1] = SET.ground.x, [z0, z1] = SET.ground.z;
  const g = new THREE.PlaneGeometry(x1 - x0, z1 - z0).rotateX(-Math.PI / 2).translate((x0 + x1) / 2, 0, (z0 + z1) / 2);
  const gm = new THREE.MeshBasicMaterial({ map: tex('set-ground.webp'), toneMapped: false });
  // on a phone the frame is narrower than the pool of light, so the lit paper read as a band with straight edges: there the
  // pool is drawn round, a spot on the paper under the burger (R3-6)
  gm.onBeforeCompile = sh => {
    sh.uniforms.uRound = ROUND;
    sh.vertexShader = 'varying vec2 vG;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvG = position.xz;');
    sh.fragmentShader = 'uniform float uRound; varying vec2 vG;\n' + sh.fragmentShader.replace('#include <map_fragment>',
      `#include <map_fragment>
      float sp = exp(-1.7 * (pow(vG.x / 1.05, 2.) + pow((vG.y + .15) / .95, 2.)));
      vec3 room = mix(vec3(.0296, .0137, .0048), vec3(.0044, .0037, .0033), smoothstep(-.2, 1.4, vG.y)); // the wall's foot behind, ink in front
      diffuseColor.rgb = mix(diffuseColor.rgb, room, uRound * (1. - sp));`);
  };
  scene.add(new THREE.Mesh(g, gm));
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
const ZE = { bun: 0, pickle: .01, chicken: .02, baconL: .03, baconR: .03, bunT: .045 }; // nearer the lens = higher in the stack
// once closed, each layer's top band darkens where the one above sits on it (R3-13): a contact shadow, in the photos
const SH = { value: 0 };
const mat = (map, o) => new THREE.MeshBasicMaterial({ map, alphaTest: .5, alphaToCoverage: true, side: THREE.DoubleSide, toneMapped: false, ...o });
function projector(m, eyeTex, rect, rest, z, shade) {
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, { uW: W, uSh: SH, tEye: { value: eyeTex }, uRect: { value: new THREE.Vector4(...rect) }, uRest: { value: rest }, uZ: { value: z } });
    sh.vertexShader = 'uniform vec4 uRect; uniform vec3 uRest; uniform float uW, uZ; varying vec2 vEye;\n' + sh.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\nvEye = (transformed.xy + uRest.xy - uRect.xy) / uRect.zw;\ntransformed.z = mix(uZ - uRest.z, transformed.z, uW);');
    sh.fragmentShader = 'uniform float uW, uSh; uniform sampler2D tEye; varying vec2 vEye;\n' + sh.fragmentShader.replace('#include <map_fragment>', `
      vec4 sP = texture2D(map, vMapUv);
      vec4 sE = texture2D(tEye, clamp(vEye, 0., 1.));
      sE.a *= step(0., vEye.x) * step(vEye.x, 1.) * step(0., vEye.y) * step(vEye.y, 1.);
      float aM = mix(sE.a, sP.a, uW);
      diffuseColor *= vec4((sE.rgb * sE.a * (1. - uW) + sP.rgb * sP.a * uW) / max(aM, 1e-4), aM);
      ${shade ? 'diffuseColor.rgb *= 1. - uSh * (1. - uW) * smoothstep(.8, 1., vEye.y);' : ''}`);
  };
}
const shaded = m => { m.onBeforeCompile = sh => { sh.uniforms.uSh = SH; sh.fragmentShader = 'uniform float uSh;\n' + sh.fragmentShader.replace('#include <map_fragment>',
  '#include <map_fragment>\ndiffuseColor.rgb *= 1. - uSh * smoothstep(.8, 1., vMapUv.y);'); }; return m; };
const parts = {};
function part(name, file, keep, o = {}) {
  const [g, c] = sheets(meta.layers[file], keep);
  const m = new THREE.Mesh(g, mat(o.map || tex(file + '.webp')));
  if (o.eye) {
    const t = tex(`eye-${o.eye}.webp`), [x, y, w, h] = EYE[o.eye];
    projector(m.material, t, EYE[o.eye], c, ZE[name], name !== 'bunT');
    // the whole photo, on the same plane just behind: it fills what the volume does not reach from a level camera
    const card = new THREE.Mesh(new THREE.PlaneGeometry(w, h).translate(x + w / 2 - c.x, y + h / 2 - c.y, ZE[name] - .004 - c.z), name === 'bunT' ? mat(t) : shaded(mat(t)));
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

// the cook's glove (R3-5): one real gloved hand (Pexels 12282853 at 26 s, tools/layers/glove.py), a card locked to the top bun
// by its fingertip, its forearm leaving the frame. It brings the crown in (02) and presses the closed burger (06). As it lifts
// away it crossfades to a copy with the blur of its move
const glove = new THREE.Group(), gloveM = ['glove.webp', 'glove-blur.webp'].map((f, i) => {
  const [x, y, w, h] = EYE.glove;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h).translate(x + w / 2, y + h / 2, 0),
    new THREE.MeshBasicMaterial({ map: tex(f), transparent: true, depthWrite: false, toneMapped: false }));
  m.renderOrder = 5 + i; glove.add(m);
  return m;
});
scene.add(glove);
const TIP = new THREE.Vector3(-.12, EYE.bunT[1] + EYE.bunT[3] - .024, .09); // where the fingertip rests on the crown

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
const flow = { value: 0 }, erode = { value: 0 }, flowTex = tex('cheese-flow.png', false), bitsMask = tex('cheese-bits.png', false);
const cheese = part('cheese', 'cheese');
cheese.material.onBeforeCompile = sh => {
  sh.uniforms.uFlow = flow; sh.uniforms.tFlow = { value: flowTex }; sh.uniforms.uEr = erode; sh.uniforms.tBits = { value: bitsMask };
  // (R3-17: until the bacon bits land, the plate's pixels that only covered bits are hidden: on the dome's outline they read
  // as a dark ragged rim. They come back as the bits land, so the last frame is the photo's own outline)
  sh.fragmentShader = 'uniform float uFlow, uEr; uniform sampler2D tFlow, tBits;\n' + sh.fragmentShader.replace('#include <alphatest_fragment>', `
    diffuseColor.a *= 1. - uEr * texture2D(tBits, vMapUv).r;
    float fT = texture2D(tFlow, vMapUv).r;
    diffuseColor.a *= smoothstep(uFlow + .004, uFlow - .03, fT);
    diffuseColor.rgb *= 1. + .22 * smoothstep(.08, 0., uFlow - fT) * step(uFlow, 1.);
    #include <alphatest_fragment>`);
};
// the stream: the reel's own pour, keyed (12 frames), always facing the lens. It plays in time, not in scroll, so it keeps
// pouring when the page stops (R3-9); it narrows as it falls, sways a little, spreads where it lands, and has soft edges
const streamTex = tex('stream-reel.webp');
streamTex.repeat.set(1 / SET.stream.n, 1);
const sT = { value: 0 };
const stream = new THREE.Mesh(new THREE.PlaneGeometry(SET.stream.w * 2.6, 1, 1, 32).translate(0, -.5, 0),
  new THREE.MeshBasicMaterial({ map: streamTex, transparent: true, depthWrite: false, toneMapped: false }));
stream.material.onBeforeCompile = sh => {
  sh.uniforms.uT = sT;
  sh.vertexShader = 'uniform float uT; varying float vX;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
    float k = uv.y;                                            // 0 where it lands, 1 at the top (out of frame)
    vX = uv.x * 2. - 1.;
    transformed.x *= mix(.55, 1., k) * (1. + .7 * smoothstep(.05, 0., k));
    transformed.x += .006 * smoothstep(0., .3, k) * (sin(uT * 4.7 + k * 9.) + .6 * sin(uT * 7.9 + k * 19.));`);
  sh.fragmentShader = 'varying float vX;\n' + sh.fragmentShader.replace('#include <alphatest_fragment>',
    'diffuseColor.a *= smoothstep(1., .55, abs(vX));\n#include <alphatest_fragment>');
};
scene.add(stream);
const POUR = new THREE.Vector3(EYE.bunT[0] + EYE.bunT[2] * .52, EYE.bunT[1] + EYE.bunT[3] - .014, .05), POUR3 = V(meta.pour);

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
    cw = c.width; ch = c.height; ROUND.value = +(innerWidth < 900);
    renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75));
    renderer.setSize(cw, ch, false);
  }
  cam.aspect = 1;
  cam.setViewOffset(p.width, p.width, c.left - p.left, c.top - p.top, cw, ch);
}
new ResizeObserver(() => { cw = 0; dirty = true; }).observe(stage);

/* ---------------------------------------------------------------- the build, as a pure function of u */
const P = n => parts[n];
// the heel sits on the paper from the start; the rest of the stack hangs over it, exploded, and comes down onto it on the
// reel's own set-down curve (its burger's height above the paper, frames 006-026, normalised: it lands with a small bounce)
const HOVER = .2, DOWN = H.lift.slice(1).map(v => v / H.lift[1]);
const down = k => { const x = clamp(k) * (DOWN.length - 1), i = Math.min(Math.floor(x), DOWN.length - 2); return lerp(DOWN[i], DOWN[i + 1], x - i); };
const GAP = { bun: 0, pickle: .0325, chicken: .065, baconL: .104, baconR: .104, bunT: .169 }; // the exploded view (narrow: R3-1)
function pose(u) {
  const s = (a, b) => clamp((u - a) / (b - a));
  dis = s(6.52, 6.9);
  // the close: the glove brings the stack down onto the heel (u 5.25-5.75), the reel's curve; at eye level the fillet sits
  // .03 higher, so the pickles show under it (the craned photo has them where they are)
  const open = down(s(5.25, 5.75)), up = .03 * (1 - eio(clamp(dis)));
  const set = (n, x, y, z, rx = 0, ry = 0, rz = 0, on = true) => {
    const m = P(n), r = m.userData.rest, a = n === 'bun' ? 0 : 1;
    m.position.set(r.x + x, r.y + y + a * ((HOVER + (GAP[n] ?? 0)) * open + (n === 'pickle' ? 0 : up)), r.z + z); m.rotation.set(rx, ry, rz); m.visible = on;
  };
  SH.value = .4 * (1 - clamp(open * 4));
  // every entrance is short and stays inside the stage: a layer comes from within .5 of its place
  // 01 le poulet frit: there from the start (the hero's push ends in its crust, main.js)
  set('chicken', 0, 0, 0);
  // 02 le pain brioché: the heel is on the paper; the cook's hand brings the crown down over the fillet, from out of frame
  const t = eout(s(1.5, 2.5));
  set('bun', 0, 0, 0);
  // 03 la sauce: the lid lifts and tips back, the runs come down the fillet, the lid comes back
  const lid = Math.sin(Math.PI * s(2.85, 3.75));
  // the glove's press (06): the crown gives a little under the finger
  const press = Math.sin(Math.PI * s(5.7, 6.1)) * (u < 6.1 ? 1 : 0), sq = .015 * press;
  set('bunT', 0, lerp(.75, 0, t) + .12 * lid - sq / 2, -.04 * lid, -4 * D2R * lid, 0, 0, u > 1.5);
  P('bunT').scale.y = 1 - sq / EYE.bunT[3];
  { // the glove: on the crown from 1.5 (it carries it in), leaves at 2.62-2.85; back at 5.1 to press, leaves at 6.02-6.22
    const b = P('bunT'), l1 = s(2.62, 2.85), l2 = s(6.02, 6.22), in2 = eout(s(5.08, 5.3));
    const on1 = u > 1.5 && l1 < 1, on2 = u > 5.08 && l2 < 1, lv = on1 ? ein(l1) : on2 ? ein(l2) : 1, k = on1 ? 1 - lv : on2 ? in2 * (1 - lv) : 0;
    glove.visible = (on1 || on2) && k > .005;
    glove.position.copy(b.position).sub(b.userData.rest).add(TIP).add(new THREE.Vector3(-.55 * (1 - k), .7 * (1 - k), 0));
    glove.position.y -= sq;
    glove.rotation.z = -.32 + .14 * lv;
    gloveM[0].material.opacity = 1 - sstep(0, .45, lv); gloveM[1].material.opacity = sstep(0, .45, lv) * (1 - sstep(.7, 1, lv));
    if (on2 && lv === 0) { gloveM[0].material.opacity = sstep(0, .5, in2); gloveM[1].material.opacity = 1 - sstep(.3, 1, in2); }
  }
  sauceT.value = s(2.95, 3.5) * 1.06;
  sauce.visible = u > 2.95;
  // 04 le bacon: the row drops from above, behind the crown, onto the fillet (R3-11), like every other layer
  const l = eout(s(3.85, 4.4));
  set('baconL', 0, lerp(.3, 0, l), 0, 0, 0, 0, u > 3.85);
  set('baconR', 0, lerp(.3, 0, l), 0, 0, 0, 0, u > 3.85);
  // 05 les cornichons slide in on the heel, from the front
  const p = eout(s(4.85, 5.3));
  set('pickle', 0, 0, lerp(.5, 0, p), 0, 0, 0, u > 4.85);
  // fade-ins over the first 35% of each entrance (opacity through alpha-to-coverage would dither: scale instead)
  for (const [n, k] of [['baconL', s(3.85, 4.05)], ['baconR', s(3.85, 4.05)], ['pickle', s(4.85, 5.02)]])
    P(n).scale.setScalar(lerp(.92, 1, eout(k)));
  // shadows: wide and faint while the stack floats, tight and dark once it sits on the paper
  // (the heel is on the paper: its shadow is tight and dark from the start; the hanging stack adds a faint wide one)
  shadow.scale.set(1.5 + open * .5, 1, 1.25 + open * .4); shadow.material.opacity = .55 - .15 * open;
  contact.scale.set(1.12, 1, .95); contact.material.opacity = .7;
  shadow.visible = contact.visible = u < 8.3;
  // 06 le cheddar: the reel's stream falls onto the dome, then the cheddar runs over everything
  // (it lands on the dome where the dome is: the eye-level crown, raised and pressed, then the volume's as the camera cranes)
  const e = eio(dis), bt = P('bunT'), land = POUR.clone().lerp(POUR3, e);
  land.y += (bt.position.y - bt.userData.rest.y) * (1 - e);
  const head = lerp(1.9, land.y, ein(s(6.26, 6.38))), tail = lerp(1.9, land.y, ein(s(6.84, 6.98)));
  stream.visible = u > 6.26 && u < 6.98;
  stream.position.set(land.x, tail, land.z); stream.scale.y = Math.max(tail - head, 1e-3);
  // the cheddar lands on the eye-level dome and runs over it while the camera cranes up into the client's shot
  // (while the camera is level the pour lands on the dome and the cheddar stays under its contact: seen from the side, the
  // client's cheddar would lie flat across the bun's face. It spreads and runs as the camera rises over it)
  flow.value = Math.min(lerp(0, 1.04, s(6.34, 6.95)), lerp(0, 1.04, sstep(.66, 1, dis))); erode.value = 1 - s(7.3, 7.8);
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
  const off = HOVER + GAP.chicken + .03;    // (the camera holds on the fillet while it hangs, then rides the close down)
  const ty = u < 1.3 ? path([[0, off + .235], [1.3, off + .2]], u) : .36 + (off - .16) * open;
  // (a phone's box is wider than its screen: the camera stands further back there, so the stack's ends stay in frame)
  const far = innerWidth < 900 ? 1.45 : 1;
  level = [path([[0, 0], [1.3, 2.5], [3.4, 1], [5.5, -2.5], [5.8, 0], [6.9, 1.5]], u), 0, path([[0, .5], [1.3, 3.0 * far], [6.3, 3.0 * far], [6.9, 2.8 * far]], u), ty];
  craned = [0, meta.elev, path([[6.45, 4.1], [7.9, meta.dist]], u), meta.target[1]];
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
}
// the eye plates fade (alpha-blended, not dithered) as their volumes take the client's photo
function fadeCards(f) {
  for (const n of STACK) {
    const c = P(n).userData.card, m = c.material;
    m.transparent = f < 1; m.alphaTest = f < 1 ? .02 : .5; m.opacity = f; m.depthWrite = f > .99; c.visible = c.visible && f > .01;
  }
  sauceO.value = f;
}
function draw() {
  frame(); pose(last);
  // one camera, one shot (R3-2): it cranes from eye level up to where the client's photographer stood. The eye plates hand
  // over to the volumes only in the last 30 % of the move, from ~11 degrees up, where the client's photo holds on them
  const c = dis >= 1, e = eio(clamp(dis)), f = 1 - sstep(.7, 1, dis);
  look(c);
  if (!c && dis > 0) { W.value = 1 - f; fadeCards(f); }
  place(...(c ? craned : dis > 0 ? level.map((a, i) => lerp(a, craned[i], e)) : level));
  stream.quaternion.copy(cam.quaternion);
  sT.value = performance.now() / 1000;
  streamTex.offset.set((Math.floor(sT.value * 24) % SET.stream.n) / SET.stream.n, 0);
  renderer.render(scene, cam);
  fadeCards(1);
}
function go(u) { last = u; dirty = true; }
go.frame = draw;
renderer.setAnimationLoop(() => {
  if (!window.__burger) return;
  if (last > 6.26 && last < 6.98) dirty = true;   // the pour runs in time: redraw while it is on screen, only then
  if (!dirty) return;
  dirty = false;
  draw();
});

