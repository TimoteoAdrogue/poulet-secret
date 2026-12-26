(() => {
  'use strict';
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
  const seg = (u, a, b) => clamp((u - a) / (b - a));
  const lerp = (a, b, t) => a + (b - a) * t;
  const eio = t => t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
  const eout = t => 1 - Math.pow(1 - t, 3);

  // hours, closing days, and this page's language for the live labels: written by tools/build.py from source/site.json
  const SITE = JSON.parse($('#site').textContent), HOURS = SITE.hours;
  const ASSETS = new URL('.', document.currentScript.src).href;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ---------------------------------------------------------------- opening hours (HORAIRES story, Linktree) */
  // (closed: holidays, a festival weekend, as 'YYYY-MM-DD' in Neuchâtel time: the bar, the dock and the sign say "Fermé" all
  // day and point to the next day that opens. Empty until the client sends their dates: audit, to confirm)
  const mins = hm => { const [h, m] = hm.split(':').map(Number); return h * 60 + m; };
  function zurich(now) {
    const parts = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Zurich', year: 'numeric', month: '2-digit', day: '2-digit', weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
      .formatToParts(now).map(p => [p.type, p.value]));
    return { day: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(parts.weekday), m: +parts.hour * 60 + +parts.minute, ymd: [parts.year, parts.month, parts.day] };
  }
  function status(now = new Date(), closed = SITE.closed) {
    const { day, m, ymd: [y, mo, d] } = zurich(now);
    // (k days from today, as the list writes it: date arithmetic in UTC, so a change of clocks never shifts a day)
    const shut = k => closed.includes(new Date(Date.UTC(y, mo - 1, +d + k)).toISOString().slice(0, 10));
    if (!shut(0)) for (const [a, b] of HOURS[day]) if (m >= mins(a) && m < mins(b)) return { open: true, state: SITE.open, sub: SITE.until.replace('{h}', b), day };
    const later = !shut(0) && HOURS[day].find(([a]) => mins(a) > m);
    let k = 1; while (k < 60 && shut(k)) k++;
    const d2 = (day + k) % 7;
    const next = later ? SITE.at.replace('{h}', later[0]) : (k === 1 ? SITE.tomorrow : SITE.on).replace('{d}', SITE.days[d2]).replace('{h}', HOURS[d2][0][0]);
    return { open: false, state: SITE.shut, sub: next, day };
  }
  window.__statusAt = (iso, closed) => status(new Date(iso), closed); // for func.mjs
  function paintStatus() {
    const s = status();
    // (two parts: one line in the bar, two in the phone dock, where one line pushed "Itinéraire" off a 390 px screen)
    $$('[data-status]').forEach(el => { el.classList.toggle('is-open', s.open); $('.st-state', el).textContent = s.state; $('.st-next', el).textContent = s.sub; });
    const neon = $('[data-neon]');
    neon.classList.toggle('is-open', s.open);
    $('.neon-word', neon).textContent = s.state;
    $('.neon-sub', neon).textContent = s.sub;
    $$('.hours [data-day]').forEach(r => r.toggleAttribute('data-today', +r.dataset.day === s.day));
  }
  $('.hours').style.setProperty('--now', JSON.stringify($('.hours').dataset.now));
  paintStatus();
  setInterval(paintStatus, 60000);

  /* ---------------------------------------------------------------- the special: counts down, and leaves the page on its own */
  const dead = () => $$('[data-until]').filter(el => Date.now() >= new Date(el.dataset.until)).map(el => el.remove()).length;
  dead();
  const count = $$('.count [data-u]');
  function tickDown() {
    if (dead()) { clearInterval(cd); window.ScrollTrigger && ScrollTrigger.refresh(); return; }
    let s = Math.floor((new Date($('.secret').dataset.until) - Date.now()) / 1000);
    count.forEach(b => {
      const n = Math.floor(s / b.dataset.u), t = String(n).padStart(2, '0'); s -= n * b.dataset.u;
      if (b.textContent === t) return;
      const first = !b.textContent; b.textContent = t;
      if (!first && !reduce) b.animate([{ transform: 'translateY(-35%)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 320, easing: 'cubic-bezier(.2,.7,.2,1)' });
    });
  }
  const cd = count[0] && count[0].isConnected ? setInterval(tickDown, 1000) : 0;
  if (cd) tickDown();

  /* ---------------------------------------------------------------- menu board: tabs + "en menu" prices */
  const ease = 'cubic-bezier(.2,.7,.2,1)';
  const tabs = $$('.tabs [role=tab]'), tabBar = $('.tabs'), pill = $('.tab-pill'), panels = $('.panels');
  const placePill = t => { pill.style.width = t.offsetWidth + 'px'; pill.style.transform = `translate(${t.offsetLeft}px,${t.offsetTop}px)`; };
  let swapping = [];
  /* the large plate: the row under the pointer, or the section's first one; "en menu" shows the full meal where the client has its photo */
  const frame = $('.board-photo');
  function plate(li) {
    const name = li && (toggle.checked && li.dataset.meal || li.dataset.photo), img = frame.lastElementChild;
    $$('.items li.is-on').forEach(l => l.classList.remove('is-on'));
    frame.classList.toggle('is-off', !name);
    if (!name) return;
    li.classList.add('is-on');
    if (frame.dataset.on === name || !frame.offsetWidth) return; // (phones show each photo in its row instead)
    frame.dataset.on = name;
    const next = img.cloneNode();
    next.loading = 'eager'; // (off the page, a lazy image never loads)
    next.src = `${ASSETS}dishes/${name}.webp`;
    // (the new plate slides over the old one once it has loaded; only the last one asked for ever lands)
    next.decode().catch(() => {}).then(() => {
      if (frame.dataset.on !== name) return;
      frame.append(next);
      const old = $$('img', frame).slice(0, -1);
      if (reduce) return old.forEach(o => o.remove());
      next.animate([{ clipPath: 'inset(100% 0 0 0)', transform: 'scale(1.12)' }, { clipPath: 'inset(0 0 0 0)', transform: 'none' }], { duration: 520, easing: ease }).onfinish = () => old.forEach(o => o.remove());
    });
  }
  const show = panel => plate($('li[data-photo]', panel));
  $$('.items li[data-photo]').forEach(li => li.addEventListener('pointerenter', e => e.pointerType === 'mouse' && plate(li)));
  function selectTab(t, focus) {
    const cur = tabs.find(b => b.getAttribute('aria-selected') === 'true');
    if (focus) t.focus();
    if (cur === t) return;
    swapping.forEach(a => a.finish());
    const from = $('#' + cur.getAttribute('aria-controls')), to = $('#' + t.getAttribute('aria-controls'));
    tabs.forEach(b => { const on = b === t; b.setAttribute('aria-selected', on); b.tabIndex = on ? 0 : -1; });
    placePill(t);
    show(to);
    tabBar.scrollTo({ left: t.offsetLeft - (tabBar.clientWidth - t.offsetWidth) / 2, behavior: reduce ? 'auto' : 'smooth' });
    if (reduce) { from.hidden = true; to.hidden = false; return; }
    // the old board fades out, the box eases to the new height, the new rows come in one after another
    const out = from.animate([{ opacity: 1 }, { opacity: 0, transform: 'translateY(-8px)' }], { duration: 150, easing: 'ease-in' });
    swapping = [out];
    out.onfinish = () => {
      const h0 = panels.offsetHeight;
      from.hidden = true; to.hidden = false;
      const h1 = panels.offsetHeight;
      swapping = [panels.animate([{ height: h0 + 'px' }, { height: h1 + 'px' }], { duration: 420, easing: ease }),
        ...$$('.bar-title, li, .note, .plus', to).map((el, i) => el.animate([{ opacity: 0, transform: 'translateY(16px)' }, { opacity: 1, transform: 'none' }],
          { duration: 460, delay: i * 32, easing: ease, fill: 'backwards' }))];
      swapping[0].onfinish = () => window.ScrollTrigger && ScrollTrigger.refresh();
    };
  }
  tabs.forEach((t, i) => {
    t.addEventListener('click', () => selectTab(t));
    t.addEventListener('keydown', e => {
      const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
      if (d) { e.preventDefault(); selectTab(tabs[(i + d + tabs.length) % tabs.length], true); }
    });
  });
  placePill(tabs[0]);
  // (the board hugs its tab at every width: the switch eases the box to the new height, then refreshes the scroll triggers, R4-18)
  addEventListener('resize', () => placePill(tabs.find(b => b.getAttribute('aria-selected') === 'true')));
  document.fonts && document.fonts.ready.then(() => { placePill(tabs.find(b => b.getAttribute('aria-selected') === 'true')); window.ScrollTrigger && ScrollTrigger.refresh(); });

  // prices swap to their "en menu" value: the old one leaves upwards, the new one comes from below
  const toggle = $('[data-menu-toggle]');
  function paintPrices(animate) {
    $('.board').classList.toggle('menu-on', toggle.checked);
    $$('.panel').forEach(p => {
      const plus = toggle.checked ? parseFloat(p.dataset.plus || 0) : 0;
      $$('i[data-p]', p).forEach(i => {
        const v = $('.v', i), txt = `CHF ${(parseFloat(i.dataset.p) + plus).toFixed(2)}`;
        i.classList.toggle('is-menu', !!plus);
        v.getAnimations().forEach(a => a.cancel());
        if (!animate || reduce || v.textContent === txt) { v.textContent = txt; return; }
        const out = v.animate([{ transform: 'none', opacity: 1 }, { transform: 'translateY(-55%)', opacity: 0 }], { duration: 140, easing: 'ease-in', fill: 'forwards' });
        out.onfinish = () => {
          out.cancel(); v.textContent = txt;
          v.animate([{ transform: 'translateY(55%)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 220, easing: ease });
        };
      });
    });
  }
  toggle.addEventListener('change', () => { paintPrices(true); const on = $('.items li.is-on'); if (on) plate(on); });
  paintPrices(false);
  show($('.panel'));
  // allergens open under every dish at once (their height eases in CSS, so the scroll triggers are measured again after it)
  $('[data-alg-toggle]').addEventListener('change', e => { $('.board').classList.toggle('alg-on', e.target.checked); setTimeout(() => window.ScrollTrigger && ScrollTrigger.refresh(), 480); });

  /* ---------------------------------------------------------------- reviews: the words leave upwards, the next voice comes in word by word */
  const quotes = $$('.quotes blockquote'), names = $$('.names button');
  quotes.forEach(q => { const p = $('p', q), t = p.textContent; p.setAttribute('aria-label', t); p.innerHTML = t.split(' ').map(w => `<span class="w" aria-hidden="true">${w} </span>`).join(''); });
  let qi = 0;
  function voice(i, focus) {
    if (focus) names[i].focus();
    if (i === qi) return;
    const a = quotes[qi], b = quotes[i]; qi = i;
    names.forEach((n, k) => { n.setAttribute('aria-selected', k === i); n.tabIndex = k === i ? 0 : -1; });
    quotes.forEach(q => q.getAnimations({ subtree: true }).forEach(x => x.cancel()));
    const swap = () => { if (quotes[qi] === b) quotes.forEach(q => q.classList.toggle('is-off', q !== b)); };
    if (reduce) return swap();
    a.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateY(-26px)' }], { duration: 200, easing: 'ease-in' }).onfinish = () => {
      swap();
      $$('.w', b).forEach((w, k) => w.animate([{ opacity: 0, transform: 'translateY(.55em)' }, { opacity: 1, transform: 'none' }], { duration: 520, delay: k * 26, easing: ease, fill: 'backwards' }));
    };
  }
  names.forEach((n, i) => {
    n.addEventListener('click', () => voice(i));
    n.addEventListener('keydown', e => { const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (d) { e.preventDefault(); voice((i + d + names.length) % names.length, true); } });
  });

  /* ---------------------------------------------------------------- map loads only when it is close */
  const map = $('[data-map]');
  new IntersectionObserver((es, o) => {
    if (!es[0].isIntersecting) return;
    o.disconnect();
    const f = document.createElement('iframe');
    f.src = map.dataset.map; f.title = 'Poulet Secret — Grand-Rue 8, Neuchâtel'; f.loading = 'lazy'; f.referrerPolicy = 'no-referrer-when-downgrade';
    f.addEventListener('load', () => f.classList.add('is-loaded'));
    map.append(f);
  }, { rootMargin: '600px' }).observe(map);

  // photos fade in as they arrive instead of popping
  $$('.shot img').forEach(img => { const done = () => img.classList.add('is-loaded'); img.complete ? done() : (img.addEventListener('load', done), img.addEventListener('error', done)); });
  // where the festival photos scroll sideways on their own (phones, reduced motion), the arrow keys scroll them too: the
  // strip takes a tab stop then, and only then (on wide screens the page's scroll drives it, and it has no box of its own)
  const shots = $('.shots');
  const shotsKeys = () => shots.scrollWidth > shots.clientWidth + 1 ? shots.tabIndex = 0 : shots.removeAttribute('tabindex');
  addEventListener('load', shotsKeys); addEventListener('resize', shotsKeys);

  /* a language change lands on the same spot of the other page: the section on screen, and how far into it */
  const spot = () => { const s = $$('main > .intro, main > section').filter(x => x.getBoundingClientRect().top <= 2).pop() || $('.intro'), r = s.getBoundingClientRect(), w = s.closest('.pin-spacer') || s; return [s.id || 'intro', -w.getBoundingClientRect().top / w.offsetHeight]; };
  const spotY = ([id, k]) => { const s = id === 'intro' ? $('.intro') : document.getElementById(id); return s ? s.getBoundingClientRect().top + scrollY + k * s.offsetHeight : 0; };
  let lastSpot; try { lastSpot = JSON.parse(sessionStorage.psAt || 'null'); sessionStorage.removeItem('psAt'); } catch (e) { /* storage blocked: the other language opens at its top */ }
  let leave = go => go();
  $$('.lang a').forEach(a => a.addEventListener('click', e => {
    if (e.metaKey || e.ctrlKey || e.shiftKey) return;
    e.preventDefault();
    if (a.hasAttribute('aria-current')) return;
    try { sessionStorage.psAt = JSON.stringify(spot()); } catch (e) { /* same */ }
    leave(() => { location.href = a.href; });
  }));

  /* ---------------------------------------------------------------- motion (skipped for reduced motion: the static layout is the page) */
  if (reduce || !window.gsap || !window.ScrollTrigger) {
    document.documentElement.classList.remove('covered');
    addEventListener('scroll', () => { $('.dock').classList.toggle('is-on', scrollY > innerHeight); $('.bar').classList.toggle('is-solid', scrollY > 40); }, { passive: true });
    if (lastSpot) addEventListener('load', () => scrollTo(0, spotY(lastSpot)));
    return;
  }
  gsap.registerPlugin(ScrollTrigger);
  document.documentElement.classList.add('motion');

  const lenis = window.Lenis ? new Lenis({ lerp: .11, smoothWheel: true }) : null;
  if (lenis) {
    window.lenis = lenis;
    lenis.on('scroll', ScrollTrigger.update);
    // Lenis caches the page height; a ScrollTrigger refresh briefly removes the pins, so re-measure after it
    // (otherwise Lenis later clamps the scroll to the short page: a deep link to #lieu ended 8600 px early)
    ScrollTrigger.addEventListener('refresh', () => lenis.resize());
    gsap.ticker.add(t => lenis.raf(t * 1000));
    gsap.ticker.lagSmoothing(0);
  }
  // short moves glide, with a duration that follows the distance; long ones pass behind a red curtain,
  // so a click never fast-forwards through 6000 px of pinned animation
  const curtain = $('.curtain');
  const nowY = () => lenis ? lenis.scroll : scrollY;
  let holdBar = 0; // the bar stays put during a scroll the visitor asked for
  const glide = y => {
    const d = clamp(Math.abs(y - nowY()) / 1600, .6, 1.8);
    holdBar = performance.now() + d * 1000 + 300;
    lenis ? lenis.scrollTo(y, { duration: d, easing: eio }) : window.scrollTo({ top: y, behavior: 'smooth' });
  };
  const jump = t => jumpY(t === document.body ? 0 : t.matches('.bp') ? window.__burgerY($$('.bp').indexOf(t), .62) : t.getBoundingClientRect().top + nowY());
  function jumpY(y) {
    if (Math.abs(y - nowY()) < innerHeight * 1.8) return glide(y);
    holdBar = performance.now() + 1600;
    gsap.timeline()
      .fromTo(curtain, { clipPath: 'inset(100% 0 0% 0)' }, { clipPath: 'inset(0% 0 0% 0)', duration: .5, ease: 'power3.inOut' })
      .fromTo(curtain.firstChild, { scale: .8, opacity: 0 }, { scale: 1, opacity: 1, duration: .45, ease: 'power3.out' }, .15)
      .add(() => { lenis ? lenis.scrollTo(y, { immediate: true, force: true }) : scrollTo(0, y); ScrollTrigger.update(); })
      .to(curtain, { clipPath: 'inset(0% 0 100% 0)', duration: .6, ease: 'power3.inOut' }, '+=.12')
      .to(curtain.firstChild, { scale: 1.1, opacity: 0, duration: .35, ease: 'power2.in' }, '<');
  }
  leave = go => gsap.timeline({ onComplete: go })
    .fromTo(curtain, { clipPath: 'inset(100% 0 0% 0)' }, { clipPath: 'inset(0% 0 0% 0)', duration: .45, ease: 'power3.inOut' })
    .fromTo(curtain.firstChild, { scale: .8, opacity: 0 }, { scale: 1, opacity: 1, duration: .4, ease: 'power3.out' }, .12);
  const uncover = () => {
    document.documentElement.classList.remove('covered');
    gsap.fromTo(curtain, { clipPath: 'inset(0% 0 0% 0)' }, { clipPath: 'inset(0% 0 100% 0)', duration: .6, ease: 'power3.inOut' });
  };
  addEventListener('pageshow', e => { if (e.persisted) gsap.set(curtain, { clipPath: 'inset(100% 0 0% 0)' }); }); // (back from the other language)
  $$('a[href^="#"]').forEach(a => a.addEventListener('click', e => {
    const t = a.getAttribute('href') === '#top' ? document.body : $(a.getAttribute('href'));
    if (!t) return;
    e.preventDefault();
    jump(t);
  }));

  const mobile = () => innerWidth < 900;

  /* what a scroll writes goes through here: a value that has not changed is not written again, so a held burger costs nothing */
  const seen = new WeakMap();
  const set = (el, prop, v) => {
    let m = seen.get(el); if (!m) seen.set(el, m = {});
    if (m[prop] === v) return;
    m[prop] = v; prop[0] === '-' ? el.style.setProperty(prop, v) : el.style[prop] = v;
  };
  const px = n => n.toFixed(1) + 'px';

  /* HERO: one progress value v, in screen heights. The title leaves at the page's own pace, the sun grows into the first
     wall, the side burgers go past the camera, and the middle one, which is that wall's own burger, rises into its place */
  const hero = $('.hero'), sun = $('.sun'), sunIn = $('.sun-in'), rows = $$('.hero-title').map(t => $$('.row', t)), copy = $('.hero-copy'), crew = $$('.crew a');
  const SUN = .86, RISE = .98, inn = { sun: 0, b: crew.map(() => 0) }; // (inn: the entrance, 0 to 1)
  let G = {};
  function heroGeo() {
    document.documentElement.style.setProperty('--hw', hero.clientWidth + 'px');
    const W = hero.clientWidth, H = hero.offsetHeight, L = $('.intro-pin').offsetHeight, r = sun.offsetWidth / 2, cy = sun.offsetTop + r, c = $('.c0'), b = bps[0].bur;
    G = { W, H, L, dy: L / 2 - cy, s1: 1.02 * Math.hypot(W / 2, L / 2) / r, title: rows[0][1].parentNode.offsetTop + rows[0][1].parentNode.offsetHeight,
      s0: c.offsetWidth / b.offsetWidth, y0: c.offsetTop + c.offsetHeight / 2 - b.offsetTop, x: crew.map(a => a.offsetLeft + a.offsetWidth / 2 - W / 2) };
  }
  const beat = (t, i) => Math.sin(t * 2.6 + i * 1.9); // the line-up sways like the front row of a festival
  function heroAt(v, t = 0) {
    const on = v < SUN;
    set(hero, 'visibility', on ? '' : 'hidden');
    set(bps[0].el, 'background', on ? 'transparent' : ''); // (the sun is this wall until it fills the screen)
    const calm = 1 - seg(v, 0, .3), up = iq(seg(v, 0, RISE)), b = bps[0].bur;
    set(b, 'translate', `0 calc(-50% + ${px(lerp(G.y0, 0, up) + (1 - inn.b[0]) * G.H * .5 + beat(t, 0) * 4 * calm)})`);
    set(b, 'scale', lerp(G.s0, 1, up).toFixed(4));
    if (!on) return;
    const g = iq(seg(v, .02, SUN - .02)), s = lerp(1, G.s1, g), dy = G.dy * g + (1 - inn.sun) * G.H * .5;
    set(sun, 'transform', `translate3d(0,${px(dy)},0) scale(${s.toFixed(4)})`);
    set(sunIn, 'transform', `scale(${(1 / s).toFixed(5)}) translate3d(0,${px(-dy)},0)`);
    rows.forEach(r => r.forEach((el, i) => set(el, 'transform', `translate3d(0,${px(-Math.min(v * (i ? 1 : 1.12), 1) * G.H)},0)`)));
    const o = seg(v, .04, .24);
    set(copy, 'opacity', (1 - o).toFixed(3));
    set(copy, 'transform', `translate3d(0,${px(-v * G.H * .5)},0)`);
    // what has faded out is gone: no click, no focus on the hero's links behind the burgers
    set(copy, 'visibility', o >= .98 ? 'hidden' : '');
    crew.forEach((a, i) => {
      const z = seg(v, 0, .66), k = z * z, side = Math.sign(G.x[i]);
      set(a, 'visibility', z < 1 && !(i === 0 && v > .3) ? '' : 'hidden');
      set(a, 'transform', `translate3d(${px(side * k * G.W * .62)},${px((1 - inn.b[i]) * G.H * .45 - k * G.H * .1 + beat(t, i) * 5 * calm)},0) rotate(${(beat(t + .4, i) * .7 * calm + side * k * 14).toFixed(2)}deg) scale(${(1 + k * .5).toFixed(4)})`);
    });
  }

  /* BURGERS: one progress value (in screen heights) drives every layer, so jumps and reversals stay exact.
     Each one: its wall rises over the last, the filling and the bun drop onto the base, a beat closed, then it opens on
     its ingredients and stays open until the next wall covers it */
  const bps = $$('.bp').map(el => ({ el, fg: el.style.getPropertyValue('--fg'), bg: el.style.getPropertyValue('--bg'), dome: $('.dome', el), dim: $('.dim', el), inn: $('.bp-in', el), name: $('.bp-name', el), bur: $('.burger', el), crown: $('.crown', el), fill: $('.fill', el), base: $('.base', el), pts: $$('.pt', el), desc: $('.bp-desc', el), buy: $('.bp-buy', el) }));
  const rail = $('.rail'), railB = $$('.rail button'), bars = $$('.rail s'), theme = $('meta[name=theme-color]');
  const R0 = 1.08, SPAN = 1.35, IN = .6;
  const rest = i => R0 + i * SPAN, TOTAL = rest(bps.length - 1) + .95;
  const iq = t => t < .5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
  const pct = n => n.toFixed(2) + '%';
  // the three layers: pf/pc how far the filling and the bun still are from landing, o how open the burger is, sq the squash
  function layers(b, pf, pc, o, sq) {
    // (percentages of the frame, which is 1200 wide by ~850: the same opening at every size)
    set(b.crown, 'transform', `translateY(${pct(-pc * 95 - o * 21)}) rotate(${(pc * -9 - o * 3).toFixed(2)}deg)`);
    set(b.fill, 'transform', `translateY(${pct(-pf * 60)}) rotate(${(pf * 4).toFixed(2)}deg)`);
    set(b.base, 'transform', `translateY(${pct(o * 17)})`);
    set(b.bur, 'transform', `scale(${(1 + sq * .5).toFixed(4)},${(1 - sq).toFixed(4)})`);
  }
  function burgersAt(v) {
    let cur = 0;
    bps.forEach((b, i) => {
      const r = rest(i), next = i < bps.length - 1 ? seg(v, r + SPAN - IN, r + SPAN) : 0;
      const e = i ? iq(seg(v, r - IN, r)) : 1;
      if (v > r - IN / 2) cur = i;
      // (the next wall waits just below the screen while the last burger opens: its photos are drawn before they are needed)
      const on = v > r - IN - .5 && next < 1;
      set(b.el, 'visibility', on || !i && next < 1 ? 'visible' : 'hidden');
      if (!on && i) return;
      set(b.el, 'transform', i ? `translate3d(0,${pct((1 - e) * 122)},0)` : 'none');
      set(b.dome, 'transform', `scaleY(${(1 - e).toFixed(4)})`);
      set(b.dim, 'opacity', (iq(next) * .4).toFixed(3));
      set(b.inn, 'transform', `translate3d(0,${pct(-iq(next) * 16)},0)`);
      const a = i ? seg(v, r - IN * .85, r + .08) : 1; // the assembly (the first one arrives whole, from the hero)
      const o = eio(seg(v, r + .2, r + .52));
      const land = seg(v, r + .04, r + .2);
      layers(b, 1 - eout(seg(a, .3, .85)), 1 - eout(seg(a, .42, 1)), o, Math.sin(land * Math.PI) * .035);
      // (the first name follows the hero's title up, at the same pace, and slows into place)
      const n0 = i ? 0 : 1 - eout(seg(v, .3, R0));
      set(b.name, 'transform', i ? `translate3d(0,${pct((1 - eout(seg(a, 0, .8))) * 70 - o * 4)},0)` : `translate3d(0,calc(${px(n0 * G.L)} - ${pct(o * 4)}),0)`);
      const info = i ? seg(a, .55, 1) : seg(v, R0 - .22, R0 + .06), y = `translate3d(0,${px((1 - eout(info)) * 40)},0)`;
      set(b.buy, 'opacity', info.toFixed(3)); set(b.buy, 'transform', y); set(b.buy, 'visibility', info ? '' : 'hidden');
      // (wide screens: the ingredients leave the text and go and stand by the burger)
      const d = mobile() ? info : Math.min(info, 1 - seg(o, .1, .6));
      set(b.desc, 'opacity', d.toFixed(3)); set(b.desc, 'transform', y);
      if (!mobile()) b.pts.forEach((p, k) => set(p, '--k', eout(seg(v, r + .34 + k * .025, r + .54 + k * .025)).toFixed(3)));
    });
    railB.forEach((b, i) => { if ((b.getAttribute('aria-current') === 'true') !== (i === cur)) i === cur ? b.setAttribute('aria-current', 'true') : b.removeAttribute('aria-current');
      set(bars[i], 'transform', `scaleX(${seg(v, rest(i) - IN / 2, rest(i) + SPAN - IN / 2).toFixed(3)})`); });
    set(rail, '--fg', bps[cur].fg);
    const ro = seg(v, R0 - .3, R0);
    set(rail, 'opacity', ro.toFixed(3)); rail.classList.toggle('is-off', ro < .5);
    // Safari's own bars, and the bounce past the top of the page, take the colour of the wall on screen
    if (v < TOTAL) wallColour(v < SUN / 2 ? '#D80123' : bps[cur].bg);
  }
  let wall; const wallColour = c => { if (c !== wall) { wall = c; theme.content = c; document.documentElement.style.background = document.body.style.background = c; } };

  /* one screen for both scenes, in screen heights */
  let V = 0;
  function introAt(v) { V = v; heroAt(v, performance.now() / 1000); burgersAt(v); }
  document.documentElement.style.setProperty('--total', TOTAL);
  heroGeo(); introAt(0);
  const intro = ScrollTrigger.create({ trigger: '.intro', start: 'top top', end: () => '+=' + TOTAL * hero.offsetHeight,
    onUpdate: s => introAt(s.progress * TOTAL), onRefresh: s => { heroGeo(); introAt(s.progress * TOTAL); } });
  window.__introY = v => intro.start + v / TOTAL * (intro.end - intro.start); // for the shot tools
  window.__burgerY = (i, d = .7) => window.__introY(rest(i) + d);
  railB.forEach((b, i) => b.addEventListener('click', () => jumpY(window.__burgerY(i, .62))));
  // the entrance: the sun comes up, the burgers pop up one after another; then they sway for as long as they are on screen
  gsap.timeline({ delay: .25 }).to(inn, { sun: 1, duration: 1.3, ease: 'power3.out' })
    .to(inn.b, { 0: 1, duration: 1, ease: 'back.out(1.5)' }, .15).to(inn.b, { 1: 1, 2: 1, duration: 1, ease: 'back.out(1.6)' }, .3).to(inn.b, { 3: 1, 4: 1, duration: 1, ease: 'back.out(1.6)' }, .42);
  gsap.ticker.add(t => { if (V < .3) heroAt(V, performance.now() / 1000); });
  // the other burgers' photos are decoded in the quiet after loading, not in the middle of a scroll
  addEventListener('load', async () => { for (const im of $$('.bp .ly img')) await im.decode().catch(() => {}); });

  /* LE SECRET DU MOIS: arrives in pieces, and is whole by the time it is in front of you */
  const sb = $('.secret .burger');
  if (sb) {
    const s = { crown: $('.crown', sb), fill: $('.fill', sb), base: $('.base', sb), bur: sb };
    const at = k => layers(s, (1 - eout(seg(k, .2, .85))) * .5, (1 - eout(seg(k, .35, 1))) * .62, 0, 0);
    ScrollTrigger.create({ trigger: sb, start: 'top bottom', end: 'center 52%', scrub: true, onUpdate: t => at(t.progress), onRefresh: t => at(t.progress) });
  }

  /* STORY: the festival road scrolls sideways on wide screens */
  const mmq = gsap.matchMedia();
  mmq.add('(min-width: 900px)', () => {
    const track = $('.story .track');
    const dist = () => track.scrollWidth - innerWidth;
    // a short hold on the story text before the road starts moving, and on the last panel before it leaves
    gsap.timeline({ scrollTrigger: { trigger: '.story-pin', start: 'top top', end: () => '+=' + dist() * 1.3, pin: true, scrub: true, invalidateOnRefresh: true } })
      .to(track, { x: () => -dist(), ease: 'power1.inOut', duration: 1 }, .15)
      .to({}, { duration: .15 });
  });

  /* one-shot reveals; ScrollTrigger (not an IntersectionObserver) so a jump past them still fires */
  // the stars' plates slide in from the left with the scroll
  $$('.star-cut').forEach(s => gsap.fromTo(s, { xPercent: -28, rotate: -10, opacity: 0 }, { xPercent: 0, rotate: 0, opacity: 1, ease: 'power2.out', scrollTrigger: { trigger: s, start: 'top 96%', end: 'center 62%', scrub: true } }));
  ScrollTrigger.create({ trigger: '[data-neon]', start: 'top 70%', once: true, onEnter: () => $('[data-neon]').classList.add('flick') });

  /* MENU BOARD: the screen lights up line by line as it scrolls in */
  const tvIn = $('.tv-inner');
  ScrollTrigger.create({ trigger: tvIn, start: 'top 92%', end: 'top 12%', scrub: true, onUpdate: s => {
    tvIn.style.setProperty('--scan', s.progress.toFixed(4));
    tvIn.style.setProperty('--beam', s.progress > .001 && s.progress < .999 ? 1 : 0);
  }, onRefresh: s => tvIn.style.setProperty('--scan', s.progress.toFixed(4)) });

  /* HANDOVERS: while a section comes in, the one it covers lags behind and dims (CSS reads --ho) */
  const order = ['#burgers', '#secret', '#stars', '#menu', '#histoire', '#avis', '#lieu', '#contact', '.foot'].filter(s => $(s));
  order.slice(1).forEach((b, i) => {
    const out = $(order[i]);
    ScrollTrigger.create({ trigger: b, start: 'top bottom', end: 'top top', scrub: true,
      onUpdate: s => out.style.setProperty('--ho', eio(s.progress).toFixed(4)), onLeaveBack: () => out.style.setProperty('--ho', 0),
      onLeave: () => wallColour(getComputedStyle($(b)).backgroundColor), onEnterBack: () => wallColour(i ? getComputedStyle(out).backgroundColor : bps[bps.length - 1].bg) });
  });

  /* each block rises in with the scroll (scrubbed, so a jump or a reversal always shows the right state) */
  // it starts as soon as its top enters, so a section's edge never arrives as an empty colour field
  $$('[data-rise]').forEach(el => gsap.fromTo(el, { y: 40, opacity: 0 }, { y: 0, opacity: 1, ease: 'power2.out',
    scrollTrigger: { trigger: el, start: 'top bottom', end: 'top 70%', scrub: true } }));

  /* festival names marquee, faster with scroll speed */
  const [row, rev] = $$('.marquee-row');
  for (const r of [row, rev]) r.append(...[...r.children].map(n => n.cloneNode(true)));
  let mx = 0, vel = 0;
  const tick = () => {
    vel = lerp(vel, lenis ? Math.abs(lenis.velocity) : 0, .1);
    mx -= .6 + vel * .25;
    const half = row.scrollWidth / 2;
    if (-mx > half) mx += half;
    row.style.transform = `translate3d(${mx}px,0,0)`;
    rev.style.transform = `translate3d(${-half - mx}px,0,0)`;
  };
  ScrollTrigger.create({ trigger: '.story', start: 'top bottom', end: 'bottom top', onToggle: s => s.isActive ? gsap.ticker.add(tick) : gsap.ticker.remove(tick) });

  /* bar + dock: solid after the hero, bar tucks away while scrolling down */
  const bar = $('.bar'), dock = $('.dock');
  let lastY = 0, idle;
  addEventListener('scroll', () => {
    const y = scrollY, past = y > innerHeight * .05, scene = y < intro.end - 10; // (the burgers carry their own "Commander")
    bar.classList.toggle('is-solid', past);
    if (performance.now() > holdBar) bar.classList.toggle('is-away', past && y > lastY + 2 && !mobile());
    else bar.classList.remove('is-away');
    // the dock steps aside while reading down, and comes back on the way up or after a pause
    if (scene || y > lastY + 2) dock.classList.remove('is-on'); else if (y < lastY - 2) dock.classList.add('is-on');
    clearTimeout(idle); if (!scene) idle = setTimeout(() => dock.classList.add('is-on'), 700);
    lastY = y;
  }, { passive: true });

  // deep links (/#menu): the browser jumps before the pins add their height, so land again once they exist
  addEventListener('load', () => (document.fonts ? document.fonts.ready : Promise.resolve()).then(() => {
    ScrollTrigger.refresh();
    if (lastSpot) { const y = spotY(lastSpot); lenis ? lenis.scrollTo(y, { immediate: true, force: true }) : scrollTo(0, y); return requestAnimationFrame(() => requestAnimationFrame(uncover)); }
    const t = location.hash && $(location.hash);
    if (t) requestAnimationFrame(() => lenis ? lenis.scrollTo(t, { immediate: true, force: true }) : t.scrollIntoView());
  }));
})();
