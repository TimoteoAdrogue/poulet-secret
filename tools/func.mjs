// Functional checks: node tools/func.mjs <url>. Independent parts, each in its own page, run side by side (about 25 s).
import { launch } from './pw.mjs';
const base = process.argv[2], b = await launch(['--use-mock-keychain', '--password-store=basic']);
let fails = 0; const errs = [];
const ok = (c, m) => { if (!c) fails++; console.log((c ? 'PASS ' : 'FAIL ') + m); };
const open = async (o = {}, path = '', init) => {
  const c = await b.newContext({ viewport: { width: 1440, height: 900 }, ...o }), p = await c.newPage();
  p.on('pageerror', e => errs.push(path + ' ' + e)); p.on('response', r => r.status() >= 400 && errs.push(r.status() + ' ' + r.url()));
  if (init) await init(p);
  await p.goto(base + path, { waitUntil: 'load' }); await p.waitForTimeout(700); return p;
};
const PHONE = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true };
// (wait for a state, not a fixed time: under load a fixed wait is what makes checks flaky)
const until = (p, fn, arg, ms = 6000) => p.waitForFunction(fn, arg, { timeout: ms, polling: 80 }).then(() => true, () => false);
const go = async (p, y) => { await p.evaluate(y => { const v = typeof y === 'number' ? y : eval(y); lenis.scrollTo(v, { immediate: true, force: true }); ScrollTrigger.update(); }, y); await p.waitForTimeout(250); };
const top = s => `document.querySelector('${s}').getBoundingClientRect().top + scrollY`;
const atTop = (p, s) => until(p, s => Math.abs(document.querySelector(s).getBoundingClientRect().top) < 4, s);

const parts = {
  async structure() {
    const p = await open();
    ok(await p.evaluate(() => { const a = document.querySelector('body > a'); return a.matches('.skip') && !!document.querySelector(a.getAttribute('href')); }), 'skip link first, with a target');
    ok(await p.evaluate(() => document.querySelectorAll('h1').length === 1 && document.querySelector('main :is(h2, h3)').tagName === 'H2'), 'one H1, and an H2 before the first H3');
    ok(await p.evaluate(() => [...document.querySelectorAll('a')].filter(a => /Commander/.test(a.textContent)).every(a => a.href.startsWith('https://www.ubereats.com/ch/store/poulet-secret-neuchatel/') && a.rel === 'noopener')), 'every Commander goes to their Uber Eats page');
    // the prices printed around the page are the menu's own
    ok(await p.evaluate(() => { const row = n => +[...document.querySelectorAll('#menu li')].find(l => l.querySelector('b').textContent.startsWith(n)).querySelector('i').dataset.p, num = e => parseFloat(e.textContent);
      return [...document.querySelectorAll('.bp')].every(x => num(x.querySelector('.p')) === row(x.querySelector('h3').textContent) && num({ textContent: x.querySelector('.alt').textContent.replace(/[^\d.]/g, '') }) === row(x.querySelector('h3').textContent) + 7)
        && num(document.querySelector('.secret .p')) === row('Raclette') && [...document.querySelectorAll('.star')].every(s => num(s.querySelector('.p')) === row(s.querySelector('h3').textContent.replace('Burger ', ''))); }), 'burgers, special and stars show the menu\'s prices');
    const ld = await p.evaluate(() => JSON.parse(document.querySelector('[type="application/ld+json"]').textContent));
    ok(ld.hasMenu.hasMenuSection.flatMap(s => s.hasMenuItem).length === await p.evaluate(() => document.querySelectorAll('#menu .items li').length) && ld.openingHoursSpecification.length === 12, 'structured data: every dish and every opening slot');
    ok(await p.evaluate(() => {
      const s = (iso, closed = []) => { const r = window.__statusAt(iso, closed); return r.state + ' ' + r.sub.replace(/\u00a0/g, ' '); };
      return [[s('2026-12-24T12:00:00+01:00'), "Ouvert jusqu'à 14:00"], [s('2026-12-24T12:00:00+01:00', ['2026-12-24', '2026-12-25', '2026-12-26']), 'Fermé ouvre dimanche à 11:30'],
        [s('2026-12-24T22:30:00+01:00'), 'Fermé ouvre demain à 11:30'], [s('2026-12-23T22:00:00+01:00', ['2026-12-24']), 'Fermé ouvre vendredi à 11:30'],
        [s('2026-12-31T23:00:00+01:00', ['2027-01-01']), 'Fermé ouvre samedi à 11:30'], [s('2026-12-24T09:00:00+01:00'), 'Fermé ouvre à 11:30']].every(([a, b]) => a === b); }), 'live status, closing days included');
    ok(await p.evaluate(() => document.querySelectorAll('.hours [data-today]').length === 1), 'hours: one day marked as today');
  },
  async scene() {
    const p = await open();
    await go(p, '__burgerY(1, .7)');
    ok(await p.evaluate(() => [...document.querySelectorAll('.hero-copy a')].every(a => getComputedStyle(a).visibility === 'hidden')), 'hero links are gone behind the burgers');
    ok(await p.evaluate(() => { const v = [...document.querySelectorAll('.bp')].map(x => { const r = x.getBoundingClientRect(); return getComputedStyle(x).visibility === 'visible' && r.top < innerHeight && r.bottom > 0; }); return v[1] && v.filter(Boolean).length === 1; }), 'one burger on screen at a time');
    ok(await p.evaluate(() => { const c = document.querySelectorAll('.bp')[1], y = s => c.querySelector(s).getBoundingClientRect(); return y('.crown').top < y('.fill').top - 60 && y('.base').top > y('.fill').top + 40 && [...c.querySelectorAll('.pt')].every(t => +t.style.getPropertyValue('--k') > .98); }), 'the Spicy is open, every ingredient labelled');
    // labels never run into each other, the price, or off the screen, at the widths laptops have
    for (const [w, h] of [[1440, 900], [1280, 720], [1024, 768], [1920, 1080]]) {
      await p.setViewportSize({ width: w, height: h }); await until(p, w => document.querySelector('.intro-pin').offsetWidth === w, w); await p.waitForTimeout(300);
      const bad = [];
      for (let i = 0; i < 5; i++) { await go(p, `__burgerY(${i}, .75)`); bad.push(...await p.evaluate(i => { const x = document.querySelectorAll('.bp')[i], r = [...x.querySelectorAll('.pt b, .bp-buy .p')].map(e => [e.textContent, e.getBoundingClientRect()]);
        return r.flatMap(([t, a], k) => [...(a.left < 4 || a.right > innerWidth - 4 ? [t + ' off screen'] : []), ...r.slice(k + 1).filter(([, c]) => a.left < c.right && c.left < a.right && a.top + 2 < c.bottom && c.top + 2 < a.bottom).map(([u]) => t + ' / ' + u)]); }, i)); }
      ok(!bad.length, `labels clear of each other at ${w}×${h} ` + bad.join(', '));
    }
    await p.setViewportSize({ width: 1440, height: 900 }); await p.waitForTimeout(400);
    await p.click('.rail button:nth-child(4)');
    ok(await until(p, () => document.querySelectorAll('.rail button')[3].hasAttribute('aria-current') && getComputedStyle(document.querySelectorAll('.bp')[3]).visibility === 'visible'), 'rail: MCB shows the MCB');
    await go(p, 0); await p.focus('.hero .ctas a:last-child'); let hit = false;
    for (let i = 0; i < 8 && !hit; i++) { await p.keyboard.press('Tab'); hit = await p.evaluate(() => !!document.activeElement.closest('.rail')); }
    ok(hit && await until(p, () => +getComputedStyle(document.querySelector('.rail')).opacity > .9), 'keyboard: Tab from the hero reaches the rail, and it shows');
  },
  // from the first screen into the first burger: one burger, one move, and the sun is the whole wall before the red one goes
  async opening() {
    await Promise.all([[{}, 'desktop'], [PHONE, 'phone'], [{ viewport: { width: 844, height: 340 }, isMobile: true, hasTouch: true }, 'phone on its side'], [{ viewport: { width: 1920, height: 1080 } }, '1920']].map(async ([o, n]) => {
      const p = await open(o); await p.waitForTimeout(1800);
      const r = await p.evaluate(async () => {
        const H = innerHeight, W = innerWidth, q = s => document.querySelector(s).getBoundingClientRect(), out = []; let last, gap = 0, back = 0;
        for (let v = 0; v <= 1.2; v += .02) { lenis.scrollTo(__introY(v), { immediate: true, force: true }); ScrollTrigger.update(); const b = q('.bp .burger'), c = b.top + b.height / 2;
          if (last) { gap = Math.max(gap, Math.abs(c - last) / H, Math.abs(b.left - q('.bp .burger').left)); back = Math.max(back, c - last); } last = c; }
        lenis.scrollTo(__introY(.85), { immediate: true, force: true }); ScrollTrigger.update();
        const s = q('.sun'), R = s.width / 2, x = s.left + R, y = s.top + R, far = Math.max(...[[0, 0], [W, 0], [0, H], [W, H]].map(([a, b]) => Math.hypot(a - x, b - y)));
        const wallBefore = getComputedStyle(document.querySelector('.bp')).backgroundColor, sun = getComputedStyle(document.querySelector('.sun')).backgroundColor;
        lenis.scrollTo(__introY(.88), { immediate: true, force: true }); ScrollTrigger.update();
        return { gap, back, covers: R >= far, same: getComputedStyle(document.querySelector('.bp')).backgroundColor === sun && wallBefore !== sun, off: getComputedStyle(document.querySelector('.hero')).visibility === 'hidden' };
      });
      ok(r.gap < .045 && r.back < 6, `${n}: the burger rises in one move (largest step ${(r.gap * 100).toFixed(1)}% of the screen for 2% of scroll)`);
      ok(r.covers && r.same && r.off, `${n}: the sun fills the screen, the same gold takes over, and the first screen stops being drawn`);
      await p.context().close();
    }));
    const p = await open(); await p.waitForTimeout(1800);
    ok(await p.evaluate(() => { const t = document.querySelectorAll('.hero-title'); return [...t[0].querySelectorAll('.l')].every((l, i) => { const a = l.getBoundingClientRect(), b = t[1].querySelectorAll('.l')[i].getBoundingClientRect(); return Math.abs(a.left - b.left) < .6 && Math.abs(a.top - b.top) < .6; }); }), 'the white title and the red one in the sun line up');
    const at = async (s, f) => { const r = await p.evaluate(s => { const r = document.querySelector(s).getBoundingClientRect(); return [r.left + r.width * .5, Math.min(r.top + r.height * .3, innerHeight - 20)]; }, s); await p.mouse[f](...r); }; // (they sway: aim, don't wait for them to stand still)
    await at('.c1', 'move'); ok(await until(p, () => getComputedStyle(document.querySelector('.c1 b')).opacity === '1'), 'pointing at a burger names it');
    await at('.c3', 'click'); ok(await until(p, () => document.querySelectorAll('.rail button')[3].hasAttribute('aria-current') && getComputedStyle(document.querySelector('#b-mcb')).visibility === 'visible'), 'and a click leads to its wall');
  },
  async jumps() {
    const p = await open();
    await p.click('.hero .ctas a[href="#menu"]'); await p.waitForTimeout(350);
    ok(await p.evaluate(() => getComputedStyle(document.querySelector('.curtain')).clipPath !== 'inset(100% 0px 0px)'), 'a long jump draws the curtain');
    ok(await atTop(p, '#menu') && await until(p, () => /100%/.test(getComputedStyle(document.querySelector('.curtain')).clipPath)), 'it lands on the menu and the curtain clears');
    for (const s of ['#histoire', '#lieu', '#menu']) { await p.click(`.bar-links a[href="${s}"]`); ok(await atTop(p, s), `nav ${s} lands at the top`); await p.waitForTimeout(700); }
    await p.evaluate(() => document.querySelector('.bar').classList.add('is-away')); await p.focus('.bar-links a');
    ok(await until(p, () => document.querySelector('.bar').getBoundingClientRect().top > -2), 'keyboard: a focused link brings the bar back');
    await go(p, 'document.documentElement.scrollHeight'); await p.waitForTimeout(500);
    ok(await p.evaluate(() => document.querySelector('.tv-inner').style.getPropertyValue('--scan') === '1.0000' && [...document.querySelectorAll('[data-rise]')].filter(e => e.getBoundingClientRect().bottom < innerHeight * .6).every(e => getComputedStyle(e).opacity === '1')), 'everything is shown after a jump to the bottom');
    const d = await open({}, '#lieu'); ok(await atTop(d, '#lieu'), 'deep link #lieu lands at the top');
  },
  async menu() {
    const p = await open(); await go(p, top('#menu'));
    const priced = [];
    for (const id of await p.evaluate(() => [...document.querySelectorAll('.tabs [role=tab]')].map(t => t.id))) {
      await p.click('#' + id);
      if (!await until(p, id => { const c = document.getElementById(document.getElementById(id).getAttribute('aria-controls')), v = [...c.querySelectorAll('i .v')]; return !c.hidden && v.length && v.every(e => /\d/.test(e.textContent)) && document.querySelectorAll('.panel:not([hidden])').length === 1 && !document.querySelector('.panels').getAnimations().length; }, id)) priced.push(id);
    }
    ok(!priced.length, 'every tab opens with its prices ' + priced);
    await p.focus('#t-chicken'); await p.keyboard.press('ArrowRight');
    ok(await until(p, () => document.activeElement.id === 't-legends' && !document.querySelector('#c-legends').hidden), 'arrow key moves to the next tab');
    ok(await until(p, () => { const r = document.querySelector('.tab-pill').getBoundingClientRect(), t = document.querySelector('#t-legends').getBoundingClientRect(); return Math.abs(r.left - t.left) < 2 && Math.abs(r.width - t.width) < 2; }), 'the red pill sits under the open tab');
    const price = (s, v) => until(p, ([s, v]) => document.querySelector(s).textContent === v && getComputedStyle(document.querySelector(s)).opacity === '1', [s, v]);
    await p.click('.switch:has([data-menu-toggle])'); ok(await price('#c-legends i .v', 'CHF 29.00'), 'en menu: Special 22 + 7 = 29');
    await p.click('#t-chicken'); ok(await price('#c-chicken li i .v', 'CHF 19.50') && await until(p, () => document.querySelector('.board-photo img:last-child').src.endsWith('wmenu.webp')), 'en menu: 3 wings 9.50 + 10 = 19.50, and the plate shows the full meal');
    await p.click('#t-kids'); ok(await price('#c-kids i .v', 'CHF 14.00'), 'kids: no supplement');
    await p.click('.switch:has([data-menu-toggle])'); await p.click('#t-burgers'); ok(await price('#c-burgers i .v', 'CHF 17.00'), 'back to the single prices');
    await p.waitForTimeout(700); await p.hover('#c-burgers li:nth-child(5)');
    ok(await until(p, () => { const i = document.querySelectorAll('.board-photo img'); return i.length === 1 && i[0].src.endsWith('bbq.webp'); }), 'the plate follows the pointer');
    await p.click('.switch:has([data-alg-toggle])');
    ok(await until(p, () => { const a = document.querySelector('#c-burgers .alg'); return a.offsetHeight > 10 && a.textContent === 'Allergènes : Gluten, Œuf, Lait, Moutarde'; }), 'allergens open under the dishes');
    await p.waitForTimeout(600);
    ok(await until(p, () => { const t = ScrollTrigger.getAll().find(t => t.pin && t.trigger.classList.contains('story-pin')); return Math.abs(t.start - (t.pin.parentElement.getBoundingClientRect().top + scrollY)) < 2; }), 'the story still lines up after the menu changed height');
    await go(p, top('#avis')); await p.click('#qt3');
    ok(await until(p, () => getComputedStyle(document.querySelector('#q3')).visibility === 'visible' && getComputedStyle(document.querySelector('#q0')).visibility === 'hidden'), 'reviews: Marek speaks, Elias leaves');
    await p.keyboard.press('ArrowRight'); ok(await until(p, () => document.activeElement.id === 'qt4'), 'reviews: arrow keys');
  },
  // the first screen comes in before the burgers' layers, and phones take the small chicken; by the time one scrolls there they are in
  async weight() {
    for (const [c, max] of [[{}, 650], [{ ...PHONE, deviceScaleFactor: 3 }, 460]]) {
      const p = await open(c), kb = await p.evaluate(() => { const n = performance.getEntriesByType('navigation')[0]; return performance.getEntriesByType('resource').filter(e => e.startTime < n.loadEventStart).reduce((s, e) => s + (/\.(js|css)/.test(e.name) ? e.encodedBodySize / 3 : e.encodedBodySize), n.encodedBodySize / 4) / 1000; });
      ok(kb < max, `first screen${c.isMobile ? ', phone' : ''}: ${Math.round(kb)} KB before load (max ${max})`);
      await go(p, '__burgerY(0, .75)'); ok(await until(p, () => [...document.querySelectorAll('.bp .ly img')].every(i => i.complete && i.naturalWidth)), 'then every burger layer is in');
    }
  },
  // 1 January 2027: the Raclette is over
  async dates() {
    const at = iso => async p => { await p.clock.install({ time: new Date(iso) }); await p.clock.resume(); };
    const p = await open({}, '', at('2027-01-01T12:00:00+01:00'));
    ok(await p.evaluate(() => !document.querySelector('#secret') && !/Raclette/.test(document.querySelector('#menu').textContent) && document.querySelectorAll('#c-burgers li').length === 5), 'past its date, the special and its menu row are gone');
    await go(p, top('#stars')); ok(await p.evaluate(() => +document.querySelector('#burgers').style.getPropertyValue('--ho') === 1), 'and the stars follow the burgers');
    const q = await open({}, '', at('2026-12-31T23:59:48+01:00')); await go(q, top('#secret'));
    ok(await q.evaluate(() => document.querySelector('.count').textContent.includes('00jours')), 'the last seconds are counted');
    ok(await until(q, () => !document.querySelector('#secret'), null, 14000), 'and at midnight it leaves an open page');
  },
  async languages() {
    const p = await open(); await go(p, top('#stars'));
    await p.evaluate(() => document.querySelector('.bar').classList.remove('is-away')); await p.click('.bar .lang a[lang=de]');
    ok(await p.waitForURL('**/de/', { timeout: 6000 }).then(() => true, () => false) && await until(p, () => document.documentElement.lang === 'de' && window.lenis && !document.documentElement.classList.contains('covered')), 'DE opens /de/ and uncovers');
    ok(await until(p, () => Math.abs(document.querySelector('#stars').getBoundingClientRect().top) < 60), 'on the section it was left at');
    ok(await p.evaluate(() => !/Commander|Le menu|en menu|Fermé|Ouvert/.test(document.body.innerText)), 'no French left on the German page');
    const e = await open(PHONE, 'en/'); ok(await e.evaluate(() => document.documentElement.lang === 'en' && !/Commander|Le menu|en menu|Fermé|Ouvert|Bestellen/.test(document.body.innerText)), 'nor on the English one');
    for (const [path, w] of [['', 360], ['de/', 360], ['en/', 390], ['', 768]]) {
      const m = await open({ ...PHONE, viewport: { width: w, height: 800 } }, path);
      const wide = await m.evaluate(() => [...document.querySelectorAll('main *, footer *, .dock *')].filter(x => { const r = x.getBoundingClientRect(); return r.width && r.right > innerWidth + 1 && !x.closest('.shots, .marquee, .hero, .burgers, .tabs, .map, .star-cut, svg'); }).map(x => x.className || x.tagName).slice(0, 4));
      ok(!wide.length, `/${path} at ${w} px: nothing runs off the side ` + wide.join(', ')); await m.context().close();
    }
  },
  async phone() {
    const m = await open(PHONE);
    for (const [w, h, l] of [[390, 844, ''], [360, 640, ''], [375, 553, 'de/'], [390, 664, 'en/'], [430, 932, '']]) { const f = await open({ ...PHONE, viewport: { width: w, height: h } }, l); await f.waitForTimeout(1700);
      ok(await f.evaluate(() => { const c = document.querySelector('.hero-copy'), y = [...c.querySelectorAll('.ctas a')].map(a => Math.round(a.getBoundingClientRect().top)); const l = [...document.querySelectorAll('h1 .l')].map(e => e.getBoundingClientRect()), r = c.querySelector('.eyebrow').getBoundingClientRect(), bun = document.querySelector('.bp .crown img').getBoundingClientRect(); return l.every(x => x.left >= 8 && x.right <= innerWidth - 8) && r.bottom <= l[0].top + 6 && r.top > document.querySelector('.bar-logo').getBoundingClientRect().bottom - 8 && bun.top > l[3].top + l[3].height * .3 && [...c.querySelectorAll('.ctas a')].every(a => a.scrollWidth <= a.clientWidth && a.getBoundingClientRect().bottom <= innerHeight) && new Set(y).size === 1; }), `phone ${w}×${h} /${l}: title inside the screen and readable over the burgers, buttons on one row`); await f.context().close(); }
    for (const [w, h] of [[360, 640], [390, 844], [430, 932]]) {
      const f = await open({ ...PHONE, viewport: { width: w, height: h } }), bad = [];
      for (let i = 0; i < 5; i++) { await go(f, `__burgerY(${i}, .75)`); bad.push(...await f.evaluate(i => { const x = document.querySelectorAll('.bp')[i], q = s => x.querySelector(s).getBoundingClientRect(); return [q('.base img').bottom > q('.bp-desc').top + 4 && 'base over text', q('.bp-desc').bottom > q('.bp-buy').top && 'text over price', q('.bp-buy').bottom > innerHeight && 'price off screen'].filter(Boolean).map(t => i + ' ' + t); }, i)); }
      ok(!bad.length, `phone ${w}×${h}: burger, text and price each have their room ` + bad.join(', ')); await f.context().close();
    }
    await go(m, '__burgerY(4, .75)'); await m.waitForTimeout(900);
    ok(await m.evaluate(() => document.querySelector('.dock').getBoundingClientRect().top >= innerHeight), 'phone: no second Commander over the burgers');
    await go(m, top('#stars')); ok(await until(m, () => document.querySelector('.dock').getBoundingClientRect().bottom <= innerHeight), 'phone: the dock comes in after them');
    const fit = []; for (const w of [360, 390]) { await m.setViewportSize({ width: w, height: 800 }); await m.waitForTimeout(300); fit.push(await m.evaluate(async () => { const k = document.querySelector('.dock'); k.querySelector('.st-state').textContent = 'Fermé'; k.querySelector('.st-next').textContent = 'ouvre demain à\u00a011:30'; await new Promise(r => requestAnimationFrame(r));
      return k.querySelector('a:last-child').getBoundingClientRect().right <= k.getBoundingClientRect().right - 4 && k.querySelector('.status').getBoundingClientRect().height < 34; })); }
    ok(fit.every(Boolean), 'phone: the dock holds the longest status');
    await go(m, `${top('.shots')} - 100`); await m.focus('.shots'); await m.keyboard.press('ArrowRight');
    ok(await until(m, () => document.querySelector('.shots').scrollLeft > 0), 'phone: the festival strip scrolls with the arrow keys');
  },
  async still() {
    const p = await open({ reducedMotion: 'reduce' });
    ok(await p.evaluate(() => !document.documentElement.classList.contains('motion') && [...document.querySelectorAll('.bp')].every(x => getComputedStyle(x).visibility === 'visible' && x.offsetHeight >= 560 && getComputedStyle(x.querySelector('.bp-desc')).opacity === '1')), 'reduced motion: five still posters, nothing hidden');
    await p.click('.bar-links a[href="#menu"]'); ok(await atTop(p, '#menu'), 'reduced motion: links still land');
    await p.click('.lang a[lang=en]'); ok(await p.waitForURL('**/en/', { timeout: 5000 }).then(() => true, () => false), 'reduced motion: the language switch works');
    const n = await open({ javaScriptEnabled: false }); ok(await n.locator('.bp-desc').first().isVisible() && await n.locator('#q5').isVisible(), 'without scripts: burgers and all the reviews are there');
  },
};
const only = process.argv.slice(3);
await Promise.all(Object.entries(parts).filter(([k]) => !only.length || only.includes(k)).map(([k, f]) => f().catch(e => ok(false, `${k} stopped: ${String(e).split('\n')[0]}`))));
ok(!errs.length, 'no page errors, nothing missing ' + [...new Set(errs)].slice(0, 5).join(' | '));
console.log(fails ? fails + ' failed' : 'all passed'); await b.close(); process.exit(fails ? 1 : 0);
