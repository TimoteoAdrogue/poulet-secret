// Functional checks for the scroll-driven page.
import { launch } from './pw.mjs';
const base = process.argv[2];
const b = await launch(['--use-mock-keychain', '--password-store=basic']);
const ok = (c, m) => console.log((c ? 'PASS ' : 'FAIL ') + m);
const near = async (p, sel) => p.evaluate(s => Math.round(document.querySelector(s).getBoundingClientRect().top), sel);
// wait for a state instead of a fixed time: under CPU load a fixed wait is what made checks flaky (20/22)
const until = (p, fn, arg, ms = 6000) => p.waitForFunction(fn, arg, { timeout: ms, polling: 100 }).then(() => true, () => false);
const go = async (p, y) => { await p.evaluate(y => { window.lenis.scrollTo(y, { immediate: true, force: true }); ScrollTrigger.update(); }, y); await p.waitForTimeout(400); };
const buildY = (p, u) => p.evaluate(u => window.__buildY(u), u);
let p = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
const errs = []; p.on('pageerror', e => errs.push(String(e))); p.on('console', m => m.type() === 'error' && errs.push(m.text()));
const reqs = []; p.on('request', r => reqs.push(r.url()));
await p.goto(base, { waitUntil: 'networkidle' });
// the first view stays light: three.js and the build's plates come after the hero photo (R2-23; R4-10 starts them on load + idle)
ok(await p.evaluate(() => { const e = performance.getEntriesByType('resource'), h = e.find(x => /hero-fried/.test(x.name)), b3 = e.find(x => /burger3d/.test(x.name));
  return !!h && (!b3 || b3.startTime >= h.responseEnd); }), 'first view: the 3D build starts loading only once the hero photo is in');
await p.waitForTimeout(1200);
ok(await p.evaluate(() => { const a = document.body.firstElementChild; return a.matches('a.skip') && !!document.querySelector(a.getAttribute('href')); }), 'skip link first, with a target');
ok(await p.evaluate(() => document.querySelector('main :is(h2, h3)').tagName === 'H2'), 'an H2 comes before the step H3s');
ok(await p.evaluate(() => +(getComputedStyle(document.querySelector('#contact input'), '::placeholder').color.match(/[\d.]+(?=\)$)/) || [1])[0] >= .9), 'form placeholders are near-white');
// over the build the faded hero copy is gone: no click lands on it, no tab stop (R2-12)
for (const u of [3, 8.6]) {
  await go(p, await buildY(p, u));
  ok(await p.evaluate(() => [...document.querySelectorAll('.hero-copy a, .scroll-cue')].every(a => { const r = a.getBoundingClientRect(), e = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return !a.contains(e) && getComputedStyle(a).visibility === 'hidden'; })), `hero links inert over the build (u ${u})`);
}
// the expired Secret: no price, and its "Le menu" opens the Burgers tab (R2-9)
ok(await p.evaluate(() => !/CHF|\d+\.\d0/.test(document.querySelector('.reveal').textContent)), 'the reveal shows no price');
await until(p, () => getComputedStyle(document.querySelector('.reveal')).opacity === '1');
await p.click('.reveal a[href="#menu"]');
ok(await until(p, () => !document.querySelector('#c-burgers').hidden && document.querySelector('#t-burgers').getAttribute('aria-selected') === 'true' && Math.abs(document.querySelector('#menu').getBoundingClientRect().top) < 4), 'reveal "Le menu" opens the Burgers tab');
ok(await until(p, () => document.documentElement.dataset.ready === '1' || !!document.querySelector('.making canvas'), null, 15000) && await p.evaluate(() => document.querySelector('.making canvas').getAttribute('aria-hidden') === 'true'), '3D canvas is aria-hidden');
// Stars: a row without a photo has no empty photo column (R2-10)
ok(await p.evaluate(() => [...document.querySelectorAll('.star')].every(s => s.querySelector('img') || s.querySelector('.star-main').getBoundingClientRect().left - s.getBoundingClientRect().left < 40)), 'no empty photo column in the Stars');
await go(p, 0); await p.waitForTimeout(600);
// a long jump goes behind the curtain and the curtain clears again
await p.click('.hero .ctas a[href="#menu"]'); await p.waitForTimeout(350);
ok(await p.evaluate(() => getComputedStyle(document.querySelector('.curtain')).clipPath !== 'inset(100% 0px 0px)'), 'long jump draws the curtain');
await p.waitForTimeout(1800);
ok(await p.evaluate(() => /100%/.test(getComputedStyle(document.querySelector('.curtain')).clipPath)), 'curtain clears after the jump');
ok(Math.abs(await near(p, '#menu')) < 4, 'hero "Le menu" lands on the menu');
for (const [link, sel] of [['.bar-links a[href="#menu"]', '#menu'], ['.bar-links a[href="#histoire"]', '#histoire'], ['.bar-links a[href="#lieu"]', '#lieu']]) {
  await p.click(link); await p.waitForTimeout(2200);
  const t = await near(p, sel); ok(Math.abs(t) < 4, `nav ${sel} lands at top (${t}px)`);
}
// keyboard (R4-21): from the hero, Tab reaches the step rail (it shows while it has focus) before it leaves the build; a link
// focused in the tucked-away bar brings the bar back
await go(p, 0); await p.waitForTimeout(400);
await p.focus('.hero .ctas a:last-child');
let railHit = false;
for (let i = 0; i < 5 && !railHit; i++) {
  await p.keyboard.press('Tab');
  railHit = await p.evaluate(() => !!document.activeElement.closest('.rail'));
  if (await p.evaluate(() => !!document.activeElement.closest('#stars, #menu'))) break;
}
ok(railHit && await until(p, () => +getComputedStyle(document.querySelector('.rail')).opacity > .9, null, 2000), 'keyboard: Tab from the hero reaches the step rail, and it shows');
await go(p, await buildY(p, 8.6));
await p.evaluate(() => document.querySelector('.bar').classList.add('is-away'));
await p.focus('.bar-links a'); await p.waitForTimeout(700);
ok(await p.evaluate(() => document.querySelector('.bar').getBoundingClientRect().top > -2), 'keyboard: a focused link in the tucked-away bar brings the bar back');
await p.evaluate(() => document.activeElement.blur());
// step rail
await p.evaluate(() => window.lenis.scrollTo(innerHeight * 2, { immediate: true, force: true })); await p.waitForTimeout(600);
await p.click('.rail button[data-go="5"]');
ok(await until(p, () => getComputedStyle(document.querySelector('.step[data-step="5"]')).opacity > .95), 'rail 05 shows Cornichons');
// menu tabs, keyboard, toggle
await p.evaluate(() => window.lenis.scrollTo(document.querySelector('#menu'), { immediate: true, force: true }));
await until(p, () => Math.abs(document.querySelector('#menu').getBoundingClientRect().top) < 2);
await p.click('#t-chicken'); await p.click('#t-burgers');
ok(await until(p, () => !document.querySelector('#c-burgers').hidden && document.querySelector('#c-chicken').hidden), 'tab Burgers opens its panel');
await p.focus('#t-burgers'); await p.keyboard.press('ArrowRight');
ok(await until(p, () => document.activeElement.id === 't-legends' && !document.querySelector('#c-legends').hidden), 'arrow key moves to Legends');
await p.click('.switch'); await p.waitForTimeout(900);
ok(await p.evaluate(() => document.querySelector('#c-legends i').textContent.startsWith('CHF 25.50')), 'menu toggle: Special 20.00 + 5.50 = 25.50');
ok(await p.evaluate(() => getComputedStyle(document.querySelector('#c-legends i .v')).opacity === '1'), 'prices stay visible after the menu toggle');
await p.click('.switch'); await p.waitForTimeout(900);
ok(await p.evaluate(() => getComputedStyle(document.querySelector('#c-legends i .v')).opacity === '1' && document.querySelector('#c-legends i').textContent.startsWith('CHF 20.00')), 'prices visible and back to 20.00 after a second toggle');
await p.click('.switch'); await p.waitForTimeout(900);
ok(await p.evaluate(() => document.querySelector('#c-kids i .v').textContent === 'CHF 13.00'), 'kids have no menu supplement');
ok(await p.evaluate(() => { const t = document.querySelector('#t-legends'), r = document.querySelector('.tab-pill').getBoundingClientRect(), b = t.getBoundingClientRect(); return Math.abs(r.left - b.left) < 2 && Math.abs(r.width - b.width) < 2; }), 'tab pill sits under the selected tab');
ok(await p.evaluate(() => getComputedStyle(document.querySelector('.panels')).height !== '0px' && !document.querySelector('.panels').getAnimations().length), 'panel height settles');
// switching to a short tab must not leave the story pin stale (it used to engage 337 px late and snap)
// every tab shows its prices (R2-1, R2-23)
const priced = [];
for (const id of await p.evaluate(() => [...document.querySelectorAll('[role="tab"]')].map(t => t.id))) {
  await p.click('#' + id);
  priced.push(await until(p, id => { const c = document.getElementById(document.getElementById(id).getAttribute('aria-controls')); const v = [...c.querySelectorAll('i .v, i')].filter(e => e.offsetParent); return !c.hidden && v.length && v.every(e => getComputedStyle(e).opacity === '1' && /\d/.test(e.textContent)) && !document.querySelector('.panels').getAnimations().length; }, id) ? '' : id);
}
ok(priced.every(x => !x), 'prices visible on every menu tab ' + priced.filter(Boolean).join(' '));
await p.click('#t-desserts'); await p.waitForTimeout(1000);
ok(await until(p, () => { const t = ScrollTrigger.getAll().find(t => t.pin && t.trigger.classList.contains('story-pin')); return Math.abs(t.start - (t.pin.parentElement.getBoundingClientRect().top + scrollY)) < 2; }), 'story pin still lines up after a tab switch');
// jump straight to the bottom: one-shot reveals must still fire
await p.evaluate(() => window.lenis.scrollTo(document.documentElement.scrollHeight, { immediate: true, force: true })); await p.waitForTimeout(900);
ok(await p.evaluate(() => [...document.querySelectorAll('.star')].every(s => s.classList.contains('is-in'))), 'stars revealed after a jump to the bottom');
ok(await p.evaluate(() => document.querySelector('.tv-inner').style.getPropertyValue('--scan') === '1.0000'), 'menu screen fully lit after a jump past it');
ok(await p.evaluate(() => [...document.querySelectorAll('[data-rise]')].filter(e => e.getBoundingClientRect().bottom < innerHeight * .64).every(e => getComputedStyle(e).opacity === '1')), 'risen blocks are fully shown after a jump');
ok(await p.evaluate(() => !!document.querySelector('.map iframe')), 'map iframe loaded');
ok(await p.evaluate(() => document.querySelectorAll('[data-order]:not([hidden])').length === 0), 'no dead Commander button shown');
// (R5) closing days: Thu 24 Dec 2026 at noon is a lunch service unless the day is listed closed; the next opening skips
// every closed day, across the year's end too ("ouvre samedi", not "ouvre demain")
ok(await p.evaluate(() => {
  const s = (iso, closed = []) => { const r = window.__statusAt(iso, closed); return r.state + ' ' + r.sub.replace(/\u00a0/g, ' '); };
  return [[s('2026-12-24T12:00:00+01:00'), "Ouvert jusqu'à 14:00"],
    [s('2026-12-24T12:00:00+01:00', ['2026-12-24', '2026-12-25', '2026-12-26']), 'Fermé ouvre dimanche à 11:30'],
    [s('2026-12-24T22:30:00+01:00'), 'Fermé ouvre demain à 11:30'],
    [s('2026-12-23T22:00:00+01:00', ['2026-12-24']), 'Fermé ouvre vendredi à 11:30'],
    [s('2026-12-31T23:00:00+01:00', ['2027-01-01']), 'Fermé ouvre samedi à 11:30'],
    [s('2026-12-24T09:00:00+01:00'), 'Fermé ouvre à 11:30']].every(([a, b]) => a === b);
}), 'closing days: the status skips them and names the day it opens');
// (R5) the festival strip takes a tab stop only where it scrolls by itself: on wide screens the page's scroll drives it
ok(await p.evaluate(() => !document.querySelector('.shots').hasAttribute('tabindex')), 'desktop: the festival strip takes no tab stop');
// deep link
p = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
await p.goto(base + '#lieu', { waitUntil: 'load' }); await p.waitForTimeout(2500);
const t = await near(p, '#lieu'); ok(Math.abs(t) < 4, `deep link #lieu lands at top (${t}px)`);
// phone: the window clears the copy (R2-13), the reveal title is not under the burger (R2-11)
const m = await (await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })).newPage();
m.on('pageerror', e => errs.push(String(e)));
await m.goto(base, { waitUntil: 'networkidle' }); await m.waitForTimeout(1200);
ok(await m.evaluate(() => document.querySelector('.rim-g').getBoundingClientRect().bottom < document.querySelector('.hero-copy').firstElementChild.getBoundingClientRect().top), 'phone: the chicken clears the hero copy');
// the dive (R6): the sharp photo only nears a little (it is never blown up past its pixels), and the wall goes only once
// the window has opened past every edge, before step 01
for (const [q, tag] of [[p, 'desktop'], [m, 'phone']]) {
  await go(q, 0); await q.waitForTimeout(300);
  const w0 = await q.evaluate(() => document.querySelector('.hero-photo').getBoundingClientRect().width);
  let grow = 0, off = null, covered = -1;
  for (let v = 0; v <= 1.2; v += .02) {
    await q.evaluate(y => { window.lenis.scrollTo(y, { immediate: true, force: true }); ScrollTrigger.update(); }, await q.evaluate(v => window.__introY(v), v));
    const st = await q.evaluate(() => {
      const ph = document.querySelector('.hero-photo'), veilOn = getComputedStyle(document.querySelector('.hero-veil')).visibility !== 'hidden';
      const path = document.getElementById('chk'), mx = document.querySelector('.hole-g').transform.baseVal.consolidate().matrix;
      let cov = 0; // screen points the wall still covers (the hole's path is in tenths, upside down: index.src.html #chk)
      for (let i = 0; i <= 32; i++) for (let j = 0; j <= 24; j++) {
        const x = ((i / 32 * innerWidth - mx.e) / mx.a) / .1, y = (((j / 24 * innerHeight - mx.f) / mx.d) - 2200) / -.1;
        if (!path.isPointInFill(new DOMPoint(x, y))) cov++;
      }
      return { w: +getComputedStyle(ph).opacity > .01 && getComputedStyle(ph).visibility !== 'hidden' ? ph.getBoundingClientRect().width : 0, veilOn, cov };
    });
    grow = Math.max(grow, st.w / w0);
    if (st.veilOn) covered = st.cov; else if (off === null) off = { v, covered };
  }
  ok(grow > 1 && grow <= 1.08, `${tag}: the sharp hero photo nears at most 8% (${grow.toFixed(3)})`);
  ok(off && off.covered === 0, `${tag}: the wall goes only once the window covers the screen (${off && off.covered} points left)`);
  ok(off && await q.evaluate(v => window.__introY(v), off.v) < await buildY(q, .7), `${tag}: the wall is gone before step 01`);
}
await go(m, await buildY(m, 8.4));
ok(await m.evaluate(() => document.querySelector('.reveal-title').getBoundingClientRect().top >= document.querySelector('.build-photo').getBoundingClientRect().bottom - 2), 'phone: the reveal title is clear of the burger');
// phone: the cheddar's stream comes in from the top edge, it never starts in mid-air (R4-8): the canvas's top screen rows
await until(m, () => document.documentElement.dataset.ready === '1', null, 30000);
await go(m, await buildY(m, 6.45));
ok(await m.evaluate(() => {
  window.__burger.frame();
  const c = document.querySelector('.build-3d'), r = c.getBoundingClientRect(), k = c.width / r.width, x = document.createElement('canvas');
  x.width = c.width; x.height = 8; const g = x.getContext('2d');
  g.drawImage(c, 0, Math.round(-r.top * k), c.width, 8, 0, 0, c.width, 8);
  const d = g.getImageData(0, 0, c.width, 8).data; let n = 0;
  for (let i = 0; i < d.length; i += 4) if (d[i] > 170 && d[i + 1] > 100 && d[i + 2] < 90) n++;
  return n >= 6; }), 'phone: the cheddar stream starts at the top edge (u 6.45)');
// (R5) phone: the festival strip scrolls by itself, so it takes a tab stop and the arrow keys scroll it
{
  const y = await m.evaluate(() => document.querySelector('.shots').getBoundingClientRect().top + window.lenis.scroll - 100);
  await go(m, y); await m.focus('.shots'); await m.keyboard.press('ArrowRight'); await m.waitForTimeout(500);
  ok(await m.evaluate(() => { const s = document.querySelector('.shots'); return s.tabIndex === 0 && document.activeElement === s && s.scrollLeft > 0; }), 'phone: the festival strip scrolls with the arrow keys');
}
// (R5) phone dock: the longest status ("ouvre demain à 11:30", after closing) leaves both buttons inside the dock, from
// 360 px (most Androids) up; on one line it pushed "Itinéraire" past the edge of a 390 px screen
{
  const fit = [];
  for (const w of [360, 390, 414]) {
    const d = await (await b.newContext({ viewport: { width: w, height: 800 }, isMobile: true, hasTouch: true })).newPage();
    await d.goto(base, { waitUntil: 'load' }); await d.waitForTimeout(500);
    fit.push(await d.evaluate(async () => {
      const k = document.querySelector('.dock'), last = k.querySelector('a:last-child');
      k.classList.add('is-on'); k.style.transition = 'none';
      k.querySelector('.st-state').textContent = 'Fermé'; k.querySelector('.st-next').textContent = 'ouvre demain à\u00a011:30';
      await new Promise(r => requestAnimationFrame(r));
      const kr = k.getBoundingClientRect(), lr = last.getBoundingClientRect(), s = k.querySelector('.status').getBoundingClientRect();
      return lr.right <= kr.right - 4 && kr.right <= innerWidth && s.height < 32 ? '' : `${innerWidth}px: ${Math.round(lr.right)}/${Math.round(kr.right)}, status ${Math.round(s.height)}px tall`;
    }));
    await d.context().close();
  }
  ok(fit.every(x => !x), 'phone dock: both buttons fit, status on two lines (360, 390, 414 px) ' + fit.filter(Boolean).join('; '));
}
// slow link (R3-7): at 1.5 Mbit/s, the stage never shows the finished burger before step 07, and is never empty: until the
// 3D is ready (window.__burger, set once its photos are in) the fillet still stands in for it
{
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } }), sp = await ctx.newPage(), cdp = await ctx.newCDPSession(sp);
  // (R4-10: once the 3D is ready, the still fades out over a few frames, it does not vanish; R5: sampled every frame, not
  // once at 150 ms, which a slow GPU's first shader compile could swallow whole before the fade had started)
  await ctx.addInitScript(() => addEventListener('burger-ready', () => {
    const s = document.querySelector('.build-still'), t0 = performance.now(), seen = [];
    const f = () => { seen.push(+getComputedStyle(s).opacity); if (seen.at(-1) > .001 && performance.now() - t0 < 4000) requestAnimationFrame(f); else window.__fade = seen; };
    requestAnimationFrame(f);
  }));
  await cdp.send('Network.enable');
  await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 150, downloadThroughput: 1.5e6 / 8, uploadThroughput: .75e6 / 8 });
  const t0 = Date.now(); await sp.goto(base, { waitUntil: 'domcontentloaded' });
  const finished = [], empty = [], full = []; let n = 0, ready3d = 0;
  for (const T of [1, 3, 10, 16]) {
    await sp.waitForTimeout(Math.max(0, T * 1000 - (Date.now() - t0)));
    for (const u of [1, 2.5, 5]) {
      const st = await sp.evaluate(u => {
        if (!window.__buildY || !window.lenis) return null;   // (the page's scripts are not in yet: nothing to scroll)
        window.lenis.scrollTo(window.__buildY(u), { immediate: true, force: true }); ScrollTrigger.update();
        const ph = document.querySelector('.build-photo'), still = document.querySelector('.build-still'), c = document.querySelector('.build-3d');
        const vis = e => e && +getComputedStyle(e).opacity > .9 && getComputedStyle(e).visibility !== 'hidden';
        const sr = still.getBoundingClientRect(), sv = vis(still) && still.complete && still.naturalWidth > 0;
        return { full: sv ? sr.width >= innerWidth && sr.height >= innerHeight : null, photo: +getComputedStyle(ph).opacity > .05 && ph.complete && ph.naturalWidth > 0,
          content: (!!window.__burger && document.documentElement.dataset.ready === '1' && vis(c)) || (vis(still) && still.complete && still.naturalWidth > 0) };
      }, u);
      if (!st) continue; n++; ready3d += await sp.evaluate(() => +!!window.__burger);
      if (st.photo) finished.push(`${T}s/u${u}`);
      if (st.full !== null) full.push(st.full);
      if (!st.content && T >= 3) empty.push(`${T}s/u${u}`);
    }
  }
  ok(n >= 9 && !finished.length, `slow link: no finished-burger photo before step 07 (${n} samples, 3D ready in ${ready3d}) ` + finished.join(' '));
  ok(!empty.length, 'slow link: the stage is never empty (still, then 3D) ' + empty.join(' '));
  ok(full.length > 0 && full.every(Boolean), `slow link: the still is the whole frame (set and all), not a lone fillet (${full.length} samples)`);
  const fade = await until(sp, () => window.__fade !== undefined, null, 40000) ? await sp.evaluate(() => window.__fade) : null;
  const mid = fade ? fade.filter(v => v > .05 && v < .95).length : 0;
  ok(fade && fade[0] > .95 && mid >= 2 && fade.at(-1) < .05, `slow link: the 3D comes in under a fading still, no pop (${fade ? fade.length : 0} frames, ${mid} mid-fade)`);
  await ctx.close();
}
// reduced motion: static page, everything readable
const rm = await (await b.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' })).newPage();
await rm.goto(base, { waitUntil: 'networkidle' }); await rm.waitForTimeout(800);
ok(await rm.evaluate(() => !document.documentElement.classList.contains('motion') && getComputedStyle(document.querySelector('.build-photo')).opacity === '1' && getComputedStyle(document.querySelector('.step')).visibility === 'visible'), 'reduced motion: static build with photo and all steps');
ok(errs.length === 0, 'no page errors ' + JSON.stringify(errs));
await b.close();
