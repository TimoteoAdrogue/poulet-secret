// Functional checks for the scroll-driven page.
import { chromium } from '/Users/adroguetimoteo/.npm/_npx/9833c18b2d85bc59/node_modules/playwright/index.mjs';
const base = process.argv[2];
const b = await chromium.launch({ channel: 'chrome', args: ['--use-mock-keychain', '--password-store=basic'] });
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
// the first view stays light: three.js and the build's plates come after the first paint (R2-23)
ok(!reqs.some(u => /three\.module|layers\.bin|burger3d/.test(u)), 'first view does not load the 3D build');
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
// deep link
p = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
await p.goto(base + '#lieu', { waitUntil: 'load' }); await p.waitForTimeout(2500);
const t = await near(p, '#lieu'); ok(Math.abs(t) < 4, `deep link #lieu lands at top (${t}px)`);
// phone: the hero photo covers the screen through the dive (R2-4), the window clears the copy (R2-13), the reveal title
// is not under the burger (R2-11)
const m = await (await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })).newPage();
m.on('pageerror', e => errs.push(String(e)));
await m.goto(base, { waitUntil: 'networkidle' }); await m.waitForTimeout(1200);
ok(await m.evaluate(() => document.querySelector('.rim-g').getBoundingClientRect().bottom < document.querySelector('.hero-copy').firstElementChild.getBoundingClientRect().top), 'phone: the chicken clears the hero copy');
const strip = [];
for (const v of [1, 1.15, 1.3]) {
  await go(m, await m.evaluate(v => window.__introY(v), v));
  strip.push(await m.evaluate(() => Math.max(...['.hero-photo', '.hero-soft'].map(s => document.querySelector(s)).filter(e => +getComputedStyle(e).opacity > .01).map(e => { const r = e.getBoundingClientRect(); return Math.max(r.left, innerWidth - r.right); }))));
}
ok(strip.every(x => x <= 0.5), 'phone: hero photo covers both edges through the dive ' + strip.map(Math.round));
await go(m, await buildY(m, 8.4));
ok(await m.evaluate(() => document.querySelector('.reveal-title').getBoundingClientRect().top >= document.querySelector('.build-photo').getBoundingClientRect().bottom - 2), 'phone: the reveal title is clear of the burger');
// slow link (R3-7): at 1.5 Mbit/s, the stage never shows the finished burger before step 07, and is never empty: until the
// 3D is ready (window.__burger, set once its photos are in) the fillet still stands in for it
{
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } }), sp = await ctx.newPage(), cdp = await ctx.newCDPSession(sp);
  await cdp.send('Network.enable');
  await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 150, downloadThroughput: 1.5e6 / 8, uploadThroughput: .75e6 / 8 });
  const t0 = Date.now(); await sp.goto(base, { waitUntil: 'domcontentloaded' });
  const finished = [], empty = []; let n = 0, ready3d = 0;
  for (const T of [1, 3, 10, 16]) {
    await sp.waitForTimeout(Math.max(0, T * 1000 - (Date.now() - t0)));
    for (const u of [1, 2.5, 5]) {
      const st = await sp.evaluate(u => {
        if (!window.__buildY || !window.lenis) return null;   // (the page's scripts are not in yet: nothing to scroll)
        window.lenis.scrollTo(window.__buildY(u), { immediate: true, force: true }); ScrollTrigger.update();
        const ph = document.querySelector('.build-photo'), still = document.querySelector('.build-still'), c = document.querySelector('.build-3d');
        const vis = e => e && +getComputedStyle(e).opacity > .9 && getComputedStyle(e).visibility !== 'hidden';
        return { photo: +getComputedStyle(ph).opacity > .05 && ph.complete && ph.naturalWidth > 0,
          content: (!!window.__burger && document.documentElement.dataset.ready === '1' && vis(c)) || (vis(still) && still.complete && still.naturalWidth > 0) };
      }, u);
      if (!st) continue; n++; ready3d += await sp.evaluate(() => +!!window.__burger);
      if (st.photo) finished.push(`${T}s/u${u}`);
      if (!st.content && T >= 3) empty.push(`${T}s/u${u}`);
    }
  }
  ok(n >= 9 && !finished.length, `slow link: no finished-burger photo before step 07 (${n} samples, 3D ready in ${ready3d}) ` + finished.join(' '));
  ok(!empty.length, 'slow link: the stage is never empty (still, then 3D) ' + empty.join(' '));
  await ctx.close();
}
// reduced motion: static page, everything readable
const rm = await (await b.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' })).newPage();
await rm.goto(base, { waitUntil: 'networkidle' }); await rm.waitForTimeout(800);
ok(await rm.evaluate(() => !document.documentElement.classList.contains('motion') && getComputedStyle(document.querySelector('.build-photo')).opacity === '1' && getComputedStyle(document.querySelector('.step')).visibility === 'visible'), 'reduced motion: static build with photo and all steps');
ok(errs.length === 0, 'no page errors ' + JSON.stringify(errs));
await b.close();
