// LE SECRET DU MOIS in 3D: the Cheesy Bacon built in the client's kitchen (their tray paper, their pass, the cook behind),
// layer by layer, then set down on the paper as in their reel, and covered in cheddar. Each layer is a volume (tools/layers/build.py)
// that wears two photographs: a real eye-level photo of that ingredient while the camera is level with it (eye.py), and the
// client's Cheesy Bacon photo (p08) once the camera has craned up to where its photographer stood. The last frame is p08.
// main.js loads this module after the first paint and drives it: window.__burger(u), u from 0 to 9 (the same scale as makingAt).
import * as THREE from './vendor/three.module.min.js';

const B = 'assets/burger/', VQ = '?v=4'; // (bumped whenever the plates change: Pages caches them for 10 min)
const J = f => fetch(B + f + VQ).then(r => r.json());
const [meta, buf, EYE, SET] = await Promise.all([J('layers.json'), fetch(B + 'layers.bin' + VQ).then(r => r.arrayBuffer()), J('eye.json'), J('set.json')]);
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
  const t = loader.load(B + f + VQ, () => { dirty = true; });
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
    // (a phone's camera stands further back: the paper's baked fade toward the lens, at the counter's edge, came out as a
    // ruled line a few pixels tall; there it is read stretched over three times the depth, R4-20)
    sh.fragmentShader = 'uniform float uRound; varying vec2 vG;\n' + sh.fragmentShader.replace('#include <map_fragment>',
      `vec2 muv = vMapUv; float zq = vG.y;
      if (zq > .45) muv.y = mix(vMapUv.y, (${SET.ground.z[1].toFixed(2)} - (.45 + (zq - .45) * .33)) / ${(SET.ground.z[1] - SET.ground.z[0]).toFixed(2)}, uRound);
      diffuseColor *= texture2D(map, muv);
      // (the pool is wider than the frame and its near side falls off slowly, so it ends round, not on a straight edge: R4-20)
      float rz = vG.y + .15, sp = exp(-1.7 * (pow(vG.x / 1.3, 2.) + pow(rz / (rz > 0. ? 4. : .95), 2.)));
      vec3 room = mix(vec3(.0296, .0137, .0048), vec3(.0044, .0037, .0033), smoothstep(-.2, 1.4, vG.y)); // the wall's foot behind, ink in front
      diffuseColor.rgb = mix(diffuseColor.rgb, room, uRound * (1. - sp));
      // the paper is a little darker right under the burger: the stack takes the light from above (R4-11)
      diffuseColor.rgb *= 1. - .25 * exp(-(pow(vG.x / .6, 2.) + pow((vG.y - .1) / .35, 2.)));`);
  };
  scene.add(new THREE.Mesh(g, gm));
  const b = SET.back, bg = new THREE.PlaneGeometry(b.x[1] - b.x[0], b.y[1] - b.y[0]).translate((b.x[0] + b.x[1]) / 2, (b.y[0] + b.y[1]) / 2, b.z);
  scene.add(new THREE.Mesh(bg, new THREE.MeshBasicMaterial({ map: tex('set-back.webp'), toneMapped: false })));
}
// soft shadows on the paper: one under the stack (wide and faint while it floats, tight once it sits), one contact line
function blob(inner) {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const x = c.getContext('2d'), gr = x.createRadialGradient(64, 64, 0, 64, 64, 64);
  // (grey levels: an alphaMap is read from its green channel; drawn in black they were never seen, R4-11)
  gr.addColorStop(0, '#fff'); gr.addColorStop(inner, 'rgb(140,140,140)'); gr.addColorStop(1, '#000');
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
    // the grid's empty vertices next to the layer take their neighbours' mean depth, so the cells along its outline are drawn
    // (skipped, they left cracks the paper's shadow showed through as black hairlines, R4-6; their texels are transparent)
    const D = T.slice(o, o + nx * ny);
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      if (!Number.isNaN(T[o + j * nx + i])) continue;
      let sum = 0, k = 0;
      for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const v = T[o + (j + dj) * nx + i + di]; if (i + di >= 0 && i + di < nx && j + dj >= 0 && j + dj < ny && !Number.isNaN(v)) { sum += v; k++; } }
      if (k) D[j * nx + i] = sum / k;
    }
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      const px = gx + i * st + .5, py = gy + j * st + .5, t = D[j * nx + i] || 0;
      d.copy(F).addScaledVector(R, (px - HALF) / meta.fpx).addScaledVector(U, -(py - HALF) / meta.fpx);
      pos.push(C.x + d.x * t, C.y + d.y * t, C.z + d.z * t); uv.push((px - bx) / bw, 1 - (py - by) / bh);
    }
    for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
      const a = j * nx + i;
      if (Number.isNaN(D[a]) || Number.isNaN(D[a + 1]) || Number.isNaN(D[a + nx]) || Number.isNaN(D[a + nx + 1])) continue;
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
// the heel's contact shadow at eye level (R4-11): a level camera sees the paper's shadows edge-on, so the shadow is a card
// just behind the heel's photo, 30 % at the contact, gone 40 px (at 1440) below it, soft at the ends
const heelShadow = (() => {
  const c = document.createElement('canvas'); c.width = 256; c.height = 64;
  const x = c.getContext('2d'), im = x.createImageData(256, 64);
  for (let j = 0; j < 64; j++) for (let i = 0; i < 256; i++) {
    const v = j < 18 ? 1 : Math.pow(1 - (j - 18) / 46, 2), h = sstep(0, .14, i / 255) * sstep(0, .14, 1 - i / 255);
    im.data.fill(255 * .3 * v * h, (j * 256 + i) * 4, (j * 256 + i) * 4 + 3); im.data[(j * 256 + i) * 4 + 3] = 255; // (an alphaMap is read from green)
  }
  x.putImageData(im, 0, 0);
  const [bx, by, bw] = EYE.bun, r = parts.bun.userData.rest, h = .105;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(bw * .96, h).translate(bx + bw / 2 - r.x, by + .03 - h / 2 - r.y, ZE.bun - .006 - r.z),
    new THREE.MeshBasicMaterial({ color: 0x000000, alphaMap: new THREE.CanvasTexture(c), transparent: true, depthWrite: false }));
  parts.bun.add(m);
  return m;
})();
// behind the volumes, once craned (R4-6): the client's photo itself on a plane past their fronts (t 3.95), seen through
// the photo's camera. Wherever two volumes leave a sliver between them, the sliver is the photo, never the set behind.
// Its outline is pulled 6 px inside the photo's, so it never shows round the burger while the camera settles
const backing = (() => {
  const g = new THREE.BufferGeometry(), d = new THREE.Vector3(), pos = [], t = 3.95;
  for (const [px, py] of [[0, 0], [meta.n, 0], [0, meta.n], [meta.n, meta.n]]) {
    d.copy(F).addScaledVector(R, (px - HALF) / meta.fpx).addScaledVector(U, -(py - HALF) / meta.fpx);
    pos.push(C.x + d.x * t, C.y + d.y * t, C.z + d.z * t);
  }
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 1, 1, 1, 0, 0, 1, 0], 2));
  g.setIndex([0, 2, 1, 1, 2, 3]);
  const t0 = loader.load('assets/img/p08-cut.webp', () => { dirty = true; }); t0.colorSpace = THREE.SRGBColorSpace;
  const m = new THREE.Mesh(g, mat(t0, { side: THREE.FrontSide, alphaToCoverage: false }));
  // (and, until the bits land, it leaves out what only covered them, as the cheddar does: cheese-bits.png R)
  m.material.onBeforeCompile = sh => {
    const [bx, by, bw, bh] = meta.layers.cheese.box;
    Object.assign(sh.uniforms, { tBits: { value: bitsMask }, uEr: erode, uBox: { value: new THREE.Vector4(bx / meta.n, by / meta.n, bw / meta.n, bh / meta.n) } });
    sh.fragmentShader = 'uniform sampler2D tBits; uniform float uEr; uniform vec4 uBox;\n' + sh.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
    vec2 q = (vec2(vMapUv.x, 1. - vMapUv.y) - uBox.xy) / uBox.zw;
    float r = all(greaterThanEqual(q, vec2(0.))) && all(lessThanEqual(q, vec2(1.))) ? texture2D(tBits, vec2(q.x, 1. - q.y)).r : 0.;
    const float e = 6. / 900.;
    diffuseColor.a = min(min(texture2D(map, vMapUv + vec2(e, 0.)).a, texture2D(map, vMapUv - vec2(e, 0.)).a),
      min(min(texture2D(map, vMapUv + vec2(0., e)).a, texture2D(map, vMapUv - vec2(0., e)).a), diffuseColor.a)) * (1. - uEr * r);`); };
  m.visible = false; scene.add(m);
  return m;
})();

// the cook's glove (R3-5): one real gloved hand (Pexels 12282853 at 26 s, tools/layers/glove.py), a card locked to the top bun
// by its fingertip, its forearm leaving the frame. It brings the crown in (02) and presses the closed burger (06). It lifts
// off as the clip filmed it: the clip's next eight frames, same canvas and fingertip (tools/layers/glove_lift.py, R4-7)
const glove = new THREE.Group(), gloveM = ['glove', ...[1, 2, 3, 4, 5, 6, 7, 8].map(i => 'glove-lv' + i)].map(f => {
  const [x, y, w, h] = EYE.glove;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h).translate(x + w / 2, y + h / 2, 0),
    new THREE.MeshBasicMaterial({ map: tex(f + '.webp'), transparent: true, depthWrite: false, toneMapped: false }));
  m.renderOrder = 5; glove.add(m);
  return m;
});
scene.add(glove);
const TIP = new THREE.Vector3(-.12, EYE.bunT[1] + EYE.bunT[3] - .024, .09); // where the fingertip rests on the crown

// 03 the sauce: the client's own, as their reel filmed it (R4-4, tools/layers/toppings.py), a card on the fillet's front with a
// liquid's soft edge and its shadow, revealed from under the bun downwards
const sauceT = { value: 0 };
const sauce = (() => {
  const [x, y, w, h] = EYE.sauce, fr = parts.chicken.userData.rest;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h).translate(x + w / 2 - fr.x, y + h / 2 - fr.y, 0),
    new THREE.MeshBasicMaterial({ map: tex('eye-sauce.webp'), transparent: true, depthWrite: false, toneMapped: false }));
  const flowT = tex('eye-sauce-t.png', false);
  m.material.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, { uS: sauceT, tT: { value: flowT } });
    sh.fragmentShader = 'uniform float uS; uniform sampler2D tT;\n' + sh.fragmentShader.replace('#include <alphatest_fragment>',
      'diffuseColor.a *= smoothstep(uS + .004, uS - .05, texture2D(tT, vMapUv).r);\n#include <alphatest_fragment>');
  };
  m.renderOrder = 1; parts.chicken.add(m);
  return m;
})();
// 04 the bacon at eye level: two of the client's own rashers (p08), one card over the fillet's top with their shadow (R4-5)
const rasher = (() => {
  const [x, y, w, h] = EYE.rasher, fr = parts.chicken.userData.rest;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h).translate(x + w / 2 - fr.x, y + h / 2 - fr.y, .008),
    new THREE.MeshBasicMaterial({ map: tex('eye-rasher.webp'), transparent: true, depthWrite: false, toneMapped: false }));
  m.renderOrder = 2; parts.chicken.add(m); m.position.z = ZE.chicken + .008 - fr.z; // (just in front of the fillet's plate)
  return m;
})();

// 06 cheddar: the client's (p08). At eye level only the cheddar itself is drawn, and it runs down from under the cap, every
// drip at once, with a wet, brighter front; craned, it is the whole plate (cheese-bits.png, tools/layers/build.py)
const flow = { value: 0 }, erode = { value: 0 }, eyeK = { value: 0 }, bitsMask = tex('cheese-bits.png', false);
const cheese = part('cheese', 'cheese');
cheese.material.onBeforeCompile = sh => {
  Object.assign(sh.uniforms, { uFlow: flow, uEr: erode, uEye: eyeK, tBits: { value: bitsMask } });
  // (R3-17, R4-6: until the bacon bits land, the plate's pixels that only covered bits and its brown fringe on the dome's
  // outline are hidden: they read as a dark ragged rim. They come back as the bits land: the last frame is the photo's)
  sh.fragmentShader = 'uniform float uFlow, uEr, uEye; uniform sampler2D tBits;\n' + sh.fragmentShader.replace('#include <alphatest_fragment>', `
    vec4 bm = texture2D(tBits, vMapUv);
    // (at eye level the reel's cap is the dome: only what hangs below it is the client's, R4-1)
    diffuseColor.a *= mix(1. - uEr * bm.r, bm.g * smoothstep(uFlow + .02, uFlow - .02, bm.b) * smoothstep(.2, .27, 1. - vMapUv.y), uEye);
    diffuseColor.rgb *= 1. + .2 * uEye * smoothstep(.1, 0., uFlow - bm.b) * step(uFlow, 1.);
    #include <alphatest_fragment>`);
};
// the stream: the reel's own pour, keyed (12 frames), always facing the lens. It plays in time, not in scroll, so it keeps
// pouring when the page stops (R3-9); it narrows as it falls, sways a little, spreads where it lands, and has soft edges
const streamTex = tex('stream-reel.webp');
streamTex.repeat.set(1 / SET.stream.n, 1);
const sT = { value: 0 }, sLen = { value: 1 };
const stream = new THREE.Mesh(new THREE.PlaneGeometry(SET.stream.w * 2.6, 1, 1, 32).translate(0, -.5, 0),
  new THREE.MeshBasicMaterial({ map: streamTex, transparent: true, depthWrite: false, toneMapped: false }));
stream.material.onBeforeCompile = sh => {
  sh.uniforms.uT = sT; sh.uniforms.uLen = sLen;
  sh.vertexShader = 'uniform float uT; varying float vX, vK;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
    float k = uv.y;                                            // 0 where it lands, 1 at the top (out of frame)
    vX = uv.x * 2. - 1.; vK = k;
    transformed.x *= mix(.55, 1., k) * (1. + .7 * smoothstep(.05, 0., k));
    transformed.x += .006 * smoothstep(0., .3, k) * (sin(uT * 4.7 + k * 9.) + .6 * sin(uT * 7.9 + k * 19.));`);
  // (its foot melts into the cheddar over its last 1.4 cm: never a cut end above it)
  sh.fragmentShader = 'uniform float uLen; varying float vX, vK;\n' + sh.fragmentShader.replace('#include <alphatest_fragment>',
    'diffuseColor.a *= smoothstep(1., .55, abs(vX)) * smoothstep(0., .014 / uLen, vK);\n#include <alphatest_fragment>');
};
// (the stream is drawn last, over both passes of the hand-over: draw())
const top = new THREE.Scene(); top.add(stream);
// 06 at eye level: the client's own cheddar collects on the crown and sheets over it (their reel's pour frames 25-112,
// tools/layers/cap.py): a flipbook on the crown, its tiles cross-faded (premultiplied); the stream lands on it
const capK = { value: 0 };
const cap = (() => {
  const [x, y, w, h, n, cols] = EYE.cap, r = parts.bunT.userData.rest, rows = Math.ceil(n / cols);
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h).translate(x + w / 2 - r.x, y + h / 2 - r.y, ZE.bunT + .008 - r.z),
    new THREE.MeshBasicMaterial({ map: tex('eye-cap.webp'), transparent: true, depthWrite: false, depthTest: false, toneMapped: false }));
  m.material.onBeforeCompile = sh => {
    sh.uniforms.uK = capK;
    sh.fragmentShader = 'uniform float uK;\n' + sh.fragmentShader.replace('#include <map_fragment>', `
      float fk = uK * ${(n - 1).toFixed(1)}, i0 = floor(fk), fr = fk - i0, i1 = min(i0 + 1., ${(n - 1).toFixed(1)});
      vec2 g = vec2(${cols.toFixed(1)}, ${rows.toFixed(1)});
      vec4 c0 = texture2D(map, (vec2(mod(i0, g.x), g.y - 1. - floor(i0 / g.x)) + vMapUv) / g);
      vec4 c1 = texture2D(map, (vec2(mod(i1, g.x), g.y - 1. - floor(i1 / g.x)) + vMapUv) / g);
      vec4 pm = mix(vec4(c0.rgb * c0.a, c0.a), vec4(c1.rgb * c1.a, c1.a), fr);
      diffuseColor *= vec4(pm.rgb / max(pm.a, 1e-4), pm.a);`);
  };
  m.renderOrder = 2; m.visible = false;
  parts.bunT.add(m);
  return m;
})();
const POUR = new THREE.Vector3(EYE.bunT[0] + EYE.bunT[2] * .52, EYE.bunT[1] + EYE.bunT[3] - .014, .05), POUR3 = V(meta.pour);

// 07 the bacon bits: only real, bit-sized pieces fall (and land); the rest of the photo's crumbs settle in place
const bitsTex = tex('bits.webp');
const bits = meta.bits.map(({ box: [x, y, w, h], l }, i) => {
  const m = part('bit' + i, 'bits', (px, py) => px >= x - 2 && px <= x + w + 2 && py >= y - 2 && py <= y + h + 2, { map: bitsTex });
  m.userData.falls = w * h >= 60 && w * h <= 2500 && Math.min(w, h) / Math.max(w, h) >= .3 && l <= 170; // (no pale chip: R4-12)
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
const HOVER = .14, DOWN = H.lift.slice(1).map(v => v / H.lift[1]);
const down = k => { const x = clamp(k) * (DOWN.length - 1), i = Math.min(Math.floor(x), DOWN.length - 2); return lerp(DOWN[i], DOWN[i + 1], x - i); };
const GAP = { bun: 0, pickle: .0325, chicken: .065, baconL: .07, baconR: .07, bunT: .169 }; // the exploded view (narrow: R3-1; the bacon on the fillet: R4-5)
function pose(u) {
  const s = (a, b) => clamp((u - a) / (b - a));
  dis = s(6.56, 6.94);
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
  // 02 le pain brioché: the heel is on the paper; the cook's hand brings the crown down over the fillet, from just above the
  // frame (.45: the hand and its cuff are seen, R4-7), from 1.3 where the camera settles (R4-13)
  const t = eout(s(1.3, 2.5));
  set('bun', 0, 0, 0);
  // 03 la sauce: the lid lifts and tips back, the runs come down the fillet, the lid comes back
  const lid = Math.sin(Math.PI * s(2.85, 3.75));
  // the glove's press (06): the crown gives a little under the finger
  const press = Math.sin(Math.PI * s(5.7, 6.1)) * (u < 6.1 ? 1 : 0), sq = .015 * press;
  set('bunT', 0, lerp(.45, 0, t) + .12 * lid - sq / 2, -.04 * lid, -4 * D2R * lid, 0, 0, u > 1.3);
  P('bunT').scale.y = 1 - sq / EYE.bunT[3];
  { // the glove: on the crown from 1.3 (it carries it in), leaves at 2.62-2.85; back at 5.08 to press, leaves at 6.02-6.22.
    // Each leave plays the lift-off first (its first half), and only then does the hand travel up and out; the press's
    // arrival is the same lift played backwards. Only the frame on the crown has a contact shadow (never a floating one)
    const b = P('bunT'), l1 = s(2.62, 2.85), l2 = s(6.02, 6.22), in2 = s(5.08, 5.3);
    const on1 = u > 1.3 && l1 < 1, on2 = u > 5.08 && l2 < 1, lv = on1 ? l1 : on2 ? l2 : 1;
    const fr = lv > 0 ? Math.min(8, Math.floor(clamp(lv / .5) * 9)) : on2 ? Math.min(8, Math.floor(clamp((1 - in2) / .5) * 9)) : 0;
    const k = lv > 0 ? 1 - ein(sstep(.45, 1, lv)) : on2 ? eout(sstep(0, .55, in2)) : 1;
    gloveM.forEach((m, i) => m.visible = i === fr);
    glove.visible = (on1 || on2) && k > .005;
    glove.position.copy(b.position).sub(b.userData.rest).add(TIP).add(new THREE.Vector3(-.55 * (1 - k), .7 * (1 - k), 0));
    glove.position.y -= sq;
    glove.rotation.z = -.32 + .14 * (1 - k);
  }
  sauceT.value = s(2.95, 3.5) * 1.06;
  sauce.visible = u > 2.95;
  // 04 le bacon: the row drops from above, behind the crown, onto the fillet (R3-11), like every other layer
  const l = eout(s(3.85, 4.4));
  set('baconL', 0, lerp(.3, 0, l), 0, 0, 0, 0, u > 3.85);
  set('baconR', 0, lerp(.3, 0, l), 0, 0, 0, 0, u > 3.85);
  rasher.visible = u > 3.85; rasher.position.y = lerp(.3, 0, l); rasher.material.opacity = eout(s(3.85, 4.05));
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
  const bt = P('bunT');
  // at eye level it lands on the cap as the cap grows on the crown (draw() moves it into the craned shot)
  capK.value = s(6.385, 6.72); landEye.copy(POUR); landEye.y += bt.position.y - bt.userData.rest.y - .006;
  sHead = ein(s(6.26, 6.38)); sTail = ein(s(6.9, 7.04));
  stream.visible = u > 6.26 && u < 7.04;
  // once the cap is whole, the client's drips run down the stack (their p08 cheddar, drawn flat in the eye pass)
  flow.value = lerp(0, 1.04, s(6.72, 6.8)); erode.value = 1 - s(7.25, 7.45);
  cheese.visible = u > 6.38;
  // 07 les éclats de bacon: dropped from just above, a short fall, a tiny bounce, they land on the cheddar (all by 7.4: R4-12)
  bits.forEach((m, i) => {
    const d = m.userData.delay, k = s(7 + d * .18, 7.22 + d * .18);
    if (!m.userData.falls) { set('bit' + i, 0, 0, 0, 0, 0, 0, u > 7.2 + d * .08); m.scale.setScalar(lerp(.6, 1, eout(s(7.2 + d * .08, 7.32 + d * .08)))); return; }
    const bounce = .015 * Math.sin(Math.PI * clamp((k - .82) / .18));
    set('bit' + i, 0, .28 * (1 - ein(clamp(k / .82))) + (k > .82 ? bounce : 0), 0, 0, 0, m.userData.rot * (1 - k), k > 0);
    m.scale.set(1, 1 + .25 * (k > 0 && k < .82 ? 1 - k : 0), 1); // a streak while it falls (half as long: R4-12)
  });
  // the camera starts inside the fillet's crust (the hero's push ends there) and pulls back, level with the burger as the
  // reel was; it drifts a few degrees and rides the stack down onto the paper. As the cheddar runs, the film dissolves to
  // the photographer's camera (the client's photo), which settles in while the bits fall
  const off = HOVER + GAP.chicken + .03;    // (the camera holds on the fillet while it hangs, then rides the close down)
  // (a phone's box is wider than its screen: the camera stands further back there, so the stack's ends stay in frame)
  const far = innerWidth < 900 ? 1.45 : 1;
  // it starts on the whole fillet (dist 2.2: at the spec's .9 it still ran past both edges), at 40 % of the height with the heel's paper below (phones: centred), R4-2
  const ty = u < 1.3 ? path([[0, off + (far > 1 ? .327 : .03)], [1.3, off + .2]], u) : .36 + (off - .16) * open;
  level = [path([[0, 0], [1.3, 2.5], [3.4, 1], [5.5, -2.5], [5.8, 0], [6.9, 1.5]], u), 0, path([[0, 2.2 * far], [1.3, 3.0 * far], [6.3, 3.0 * far], [6.9, 2.8 * far]], u), ty];
  craned = [0, meta.elev, path([[6.45, 4.1], [7.9, meta.dist]], u), meta.target[1]];
  // while the cook's hand brings the crown, the camera tilts up a little so the hand and its cuff are in frame (R4-7)
  tilt = far > 1 ? 0 : 1.5 * D2R * eio(s(1.3, 1.7)) * (1 - eio(s(2.7, 3.2)));
  // once the burger is the photo, the photo takes over (main.js shows .build-photo from 8.16 to 8.26); the set stays
  const gone = u > 8.3;
  for (const n of [...STACK, 'cheese']) if (gone) P(n).visible = false;
  bits.forEach(m => { if (gone) m.visible = false; });
}

sauce.position.z = ZE.chicken + .005 - parts.chicken.userData.rest.z;
let last = 0, dis = 0, level, craned, tilt = 0, sHead = 0, sTail = 0;
const landEye = new THREE.Vector3(), c0 = new THREE.Vector3(), ZF = .45;
function look(craned) {
  W.value = +craned;
  for (const n of STACK) P(n).userData.card.visible = !craned;
  // (at eye level the bacon is the rasher card: the volumes' ribbon plates are drawn only craned, R4-5)
  for (const n of ['baconL', 'baconR']) { P(n).material.visible = craned; P(n).userData.card.visible = false; }
  sauce.material.visible = rasher.material.visible = heelShadow.visible = !craned;
}
// the stream's top end stays above the frame's top edge at every width (R4-8): measured on the camera
const _v = new THREE.Vector3();
function fitStream(land) {
  _v.copy(land).project(cam); _v.y = 1.04; _v.unproject(cam);
  const y0 = Math.max(1.9, _v.y + .05), head = lerp(y0, land.y, sHead), tail = lerp(y0, land.y, sTail);
  stream.position.set(land.x, tail, land.z); stream.scale.y = Math.max(tail - head, 1e-3); sLen.value = stream.scale.y;
}
// the hand-over (R4-1) is two passes: the eye-level burger (its plates, the reel's cheddar cap and the client's drips) into
// a target, the client's burger (the volumes in p08) on screen, the first laid over the second at the eye weight. Cheese
// hands over to cheese: no slab, no tears, never two buns
const rtA = new THREE.WebGLRenderTarget(4, 4, { samples: 4 });
const ovScene = new THREE.Scene(), ovCam = new THREE.Camera();
const ov = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
  uniforms: { t: { value: rtA.texture }, o: { value: 1 } }, depthTest: false, depthWrite: false, transparent: true,
  blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
  vertexShader: 'varying vec2 v; void main() { v = uv; gl_Position = vec4(position.xy, 0., 1.); }',
  fragmentShader: `uniform sampler2D t; uniform float o; varying vec2 v;
    vec3 enc(vec3 c) { return mix(c * 12.92, 1.055 * pow(c, vec3(1. / 2.4)) - .055, step(.0031308, c)); }
    void main() { vec4 c = texture2D(t, v); vec3 s = enc(c.rgb / max(c.a, 1e-4)); gl_FragColor = vec4(s * c.a, c.a) * o; }` }));
ovScene.add(ov);
const _sz = new THREE.Vector2();
// the eye stack stands at the front of the volumes (ZF nearer the lens, scaled to match): the level view is the same, and
// as the camera cranes its outline stays on the client's burger's, so the two passes show one burger
function toFront(on) {
  const lam = (level[2] - ZF) / level[2];
  for (const n of STACK) {
    const m = P(n);
    if (on) { m.userData.p = m.position.clone(); m.userData.s = m.scale.clone(); m.position.sub(c0).multiplyScalar(lam).add(c0); m.scale.multiplyScalar(lam); }
    else if (m.userData.p) { m.position.copy(m.userData.p); m.scale.copy(m.userData.s); m.userData.p = null; }
  }
}
function eyeState() {
  toFront(true); look(false); backing.visible = false; bits.forEach(m => m.visible = false); cap.visible = last > 6.385;
  // the client's own drips (p08), hanging from under the cap: stretched to the eye-level stack's height, drawn over it
  const k = lerp(1.2, 1, sstep(0, .6, dis)), r = cheese.userData.rest;
  cheese.visible = last > 6.72; eyeK.value = 1; cheese.material.depthTest = false; cheese.renderOrder = 1;
  cheese.scale.y = k; cheese.position.y = r.y * k;
}
// (the crown's volume never shows in the client's photo, but craned it peeked out round the cheddar as a brown rim: R4-6)
function p08State() { toFront(false); look(true); eyeK.value = 0; P('bunT').visible = false; backing.visible = dis > .9 && last <= 8.3; cheese.material.depthTest = true; cheese.renderOrder = 0; cheese.scale.y = 1; cheese.position.y = cheese.userData.rest.y; cap.visible = false; }
function draw() {
  frame(); pose(last);
  // one camera, one shot (R3-2): it cranes from eye level up to where the client's photographer stood
  const e = eio(clamp(dis)), xw = sstep(.66, .82, dis), xf = 1 - xw, cheeseOn = cheese.visible, bitsOn = bits.map(m => m.visible);
  place(...level); c0.copy(cam.position);
  place(...(dis >= 1 ? craned : dis > 0 ? level.map((a, i) => lerp(a, craned[i], e)) : level)); cam.rotateX(tilt);
  const lam = (level[2] - ZF) / level[2];
  fitStream(landEye.clone().sub(c0).multiplyScalar(lam).add(c0).lerp(POUR3, xw));
  stream.quaternion.copy(cam.quaternion);
  sT.value = performance.now() / 1000;
  streamTex.offset.set((Math.floor(sT.value * 24) % SET.stream.n) / SET.stream.n, 0);
  renderer.autoClear = false;
  renderer.setClearColor(0x0e0c0b, 1); renderer.clear();
  if (xf >= 1) { eyeState(); renderer.render(scene, cam); }
  else if (xf <= 0) { p08State(); renderer.render(scene, cam); }
  else {
    renderer.getDrawingBufferSize(_sz); if (rtA.width !== _sz.x || rtA.height !== _sz.y) rtA.setSize(_sz.x, _sz.y);
    // (both passes draw the set, so it dissolves into itself: only the burger changes, and nothing of one burger shows
    // around the other at full strength)
    eyeState(); renderer.setRenderTarget(rtA); renderer.clear(); renderer.render(scene, cam);
    p08State(); cheese.visible = cheeseOn; bits.forEach((m, i) => m.visible = bitsOn[i]);
    renderer.setRenderTarget(null); renderer.render(scene, cam);
    ov.material.uniforms.o.value = xf; renderer.render(ovScene, ovCam);
  }
  renderer.render(top, cam);
  renderer.autoClear = true;
  toFront(false);
}
function go(u) { last = u; dirty = true; }
go.frame = draw;
renderer.setAnimationLoop(() => {
  if (!window.__burger) return;
  if (last > 6.26 && last < 7.04) dirty = true;   // the pour runs in time: redraw while it is on screen, only then
  if (!dirty) return;
  dirty = false;
  draw();
});
