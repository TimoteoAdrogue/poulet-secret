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
    if (frame.dataset.on === name) return;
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
    addEventListener('resize', window.__heroRest);
    addEventListener('scroll', () => $('.dock').classList.toggle('is-on', scrollY > innerHeight), { passive: true });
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
  const jump = t => jumpY(t === document.body ? 0 : t.getBoundingClientRect().top + nowY());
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

  /* HERO: the logo is a window onto a pile of their fried chicken, on black. Scrolling dollies in through it, onto one
     piece; the crust goes soft and its gold becomes the first burger's wall */
  const holeG = $('.hole-g'), rimG = $('.rim-g'), photo = $('.hero-photo'), soft = $('.hero-soft'), copy = $('.hero-copy'), cue = $('.scroll-cue');
  const F = { x: 846, y: 1186 }, S_MAX = 12;
  const HP = { x: .42, y: .74 }; // the piece the dive ends on, in hero-chicken.webp (normalised)
  let G = {};
  function heroGeo() {
    // the resting frame (inline script in the page): window size and place, and the photo's scale behind it
    const { vw, vh, m, h0, k, w0, cx, top, D, k0 } = window.__heroRest();
    const ox = (vw - D) / 2, oy = (vh - D) / 2, bx = ox + HP.x * D, by = oy + HP.y * D, mx = vw / 2, my = vh / 2;
    // the end scale keeps the photo covering the screen with the piece at its centre
    const sc1 = 1.02 * Math.max(1.5, mx / (bx - ox), (vw - mx) / (ox + D - bx), my / (by - oy), (vh - my) / (oy + D - by));
    G = { vw, vh, m, k, ox, oy, D, fs0: { x: cx - w0 / 2 + k * F.x, y: top + k * F.y }, pc: { x: cx - mx, y: top + h0 / 2 - my }, k0, b: { x: bx, y: by }, sc1 };
  }
  // p: the dive (0-1), h: the hand-off (0-1); one transform for the photo and its blurred twin
  function heroAt(p, h) {
    const z = eio(seg(p, .04, .9)), s = Math.exp(Math.log(S_MAX) * z), c = eio(seg(p, .2, .86));
    const fx = lerp(G.fs0.x, G.vw / 2, c), fy = lerp(G.fs0.y, G.vh / 2, c), a = G.k * s;
    const m = `matrix(${a} 0 0 ${a} ${fx - a * F.x} ${fy - a * F.y})`;
    holeG.setAttribute('transform', m);
    rimG.setAttribute('transform', m);
    // the rim stays lit while its outline is on screen
    rimG.style.opacity = 1 - seg(s, 2, 3.6);
    rimG.style.visibility = s > 3.6 ? 'hidden' : '';
    // the dolly: one continuous curve, no plateau
    const sc = lerp(G.k0, 1, eio(seg(p, .03, .55))) * lerp(1, G.sc1, eio(seg(p, .25, 1))) * lerp(1, 1.25, h);
    const d = eio(seg(p, .2, 1));
    let tx = lerp(G.pc.x, -sc * (G.b.x - G.vw / 2), d), ty = lerp(G.pc.y, -sc * (G.b.y - G.vh / 2), d);
    // once the window is wider than the photo's margin, the photo always covers the screen: no edge ever shows
    const cov = seg(s, 1.4, 2.4), fit = (t, o, size, v) => { const lo = v / 2 - sc * (o + size - v / 2), hi = -v / 2 - sc * (o - v / 2); return sc * size < v ? t : lerp(t, clamp(t, lo, hi), cov); };
    tx = fit(tx, G.ox, G.D, G.vw); ty = fit(ty, G.oy, G.D, G.vh);
    photo.style.transform = soft.style.transform = `translate3d(${tx}px,${ty}px,0) scale(${sc})`;
    soft.style.opacity = seg(h, 0, .5);
    const o = seg(p, 0, .22);
    copy.style.opacity = 1 - o;
    copy.style.translate = `${-60 * eout(o)}px 0`;
    // what has faded out is gone: no click, no focus on the hero's links behind the burgers
    copy.style.visibility = o >= .98 ? 'hidden' : '';
    cue.style.opacity = 1 - seg(p, 0, .05);
    cue.style.visibility = p >= .05 ? 'hidden' : '';
  }

  /* BURGERS: one progress value (in screen heights) drives every layer, so jumps and reversals stay exact.
     Each one: its wall rises over the last, the filling and the bun drop onto the base, a beat closed, then it opens on
     its ingredients and stays open until the next wall covers it */
  const bps = $$('.bp').map(el => ({ el, inn: $('.bp-in', el), name: $('.bp-name', el), bur: $('.burger', el), crown: $('.crown', el), fill: $('.fill', el), base: $('.base', el), pts: $$('.pt', el), desc: $('.bp-desc', el), buy: $('.bp-buy', el) }));
  const rail = $('.rail'), railB = $$('.rail button'), stage = $('.burgers');
  const DIVE = 1.3, HAND = [1.15, 1.6], R0 = 1.85, SPAN = 1.35, IN = .6;
  const rest = i => R0 + i * SPAN, TOTAL = rest(bps.length - 1) + .95;
  const iq = t => t < .5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
  const pct = n => n.toFixed(2) + '%';
  // the three layers: pf/pc how far the filling and the bun still are from landing, o how open the burger is, sq the squash
  function layers(b, pf, pc, o, sq) {
    // (percentages of the frame, which is 1200 wide by ~850: the same opening at every size)
    b.crown.style.transform = `translateY(${pct(-pc * 95 - o * 21)}) rotate(${(pc * -9 - o * 3).toFixed(2)}deg)`;
    b.fill.style.transform = `translateY(${pct(-pf * 60)}) rotate(${(pf * 4).toFixed(2)}deg)`;
    b.base.style.transform = `translateY(${pct(o * 17)})`;
    b.bur.style.transform = `scale(${(1 + sq * .5).toFixed(4)},${(1 - sq).toFixed(4)})`;
  }
  function burgersAt(v) {
    let cur = 0;
    bps.forEach((b, i) => {
      const r = rest(i), next = i < bps.length - 1 ? seg(v, r + SPAN - IN, r + SPAN) : 0;
      const e = i ? iq(seg(v, r - IN, r)) : 1, wall = i ? 1 : seg(seg(v, ...HAND), .35, .9);
      if (v > r - IN / 2) cur = i;
      const on = e > 0 && wall > 0 && next < 1;
      b.el.style.visibility = on ? 'visible' : 'hidden';
      if (!on) return;
      b.el.style.opacity = wall;
      b.el.style.transform = `translate3d(0,${pct((1 - e) * 100)},0)`;
      b.el.style.setProperty('--arc', ((1 - e) * 22).toFixed(1) + 'svh');
      b.el.style.setProperty('--dim', iq(next).toFixed(3));
      b.inn.style.transform = `translate3d(0,${pct(-iq(next) * 16)},0)`;
      const a = i ? seg(v, r - IN * .85, r + .08) : seg(v, HAND[0] + .2, R0 + .08); // the assembly
      const o = eio(seg(v, r + .2, r + .52));
      const land = seg(v, r + .04, r + .2);
      layers(b, 1 - eout(seg(a, .3, .85)), 1 - eout(seg(a, .42, 1)), o, Math.sin(land * Math.PI) * .035);
      b.bur.style.opacity = i ? 1 : seg(a, 0, .3);
      b.name.style.transform = `translate3d(0,${pct((1 - eout(seg(a, 0, .8))) * 70 - o * 4)},0)`;
      const info = seg(a, .55, 1);
      b.buy.style.opacity = info; b.buy.style.transform = `translate3d(0,${((1 - eout(info)) * 40).toFixed(1)}px,0)`;
      // (wide screens: the ingredients leave the text and go and stand by the burger)
      const d = mobile() ? info : Math.min(info, 1 - seg(o, .1, .6));
      b.desc.style.opacity = d; b.desc.style.transform = `translate3d(0,${((1 - eout(info)) * 40).toFixed(1)}px,0)`;
      b.pts.forEach((p, k) => p.style.setProperty('--k', eout(seg(v, r + .34 + k * .025, r + .54 + k * .025)).toFixed(3)));
      if (railB[i]) $('i', railB[i]).style.setProperty('--p', 0);
    });
    railB.forEach((b, i) => { i === cur ? b.setAttribute('aria-current', 'true') : b.removeAttribute('aria-current'); $('i', b).style.setProperty('--p', seg(v, rest(i) - IN / 2, rest(i) + SPAN - IN / 2).toFixed(3)); });
    rail.style.setProperty('--fg', getComputedStyle(bps[cur].el).getPropertyValue('--fg'));
    const ro = seg(v, R0 - .3, R0);
    rail.style.opacity = ro; rail.style.pointerEvents = ro > .5 ? '' : 'none';
  }

  /* one pin for both scenes, in screen heights */
  function introAt(v) {
    if (v > .02 && !photo.sizes.includes('140')) photo.sizes = 'max(140vw, 140svh)'; // (the dive asks for the large photo once)
    heroAt(seg(v, 0, DIVE), seg(v, ...HAND));
    burgersAt(v);
  }
  heroGeo(); introAt(0);
  const intro = ScrollTrigger.create({ trigger: '.intro', start: 'top top', end: `+=${TOTAL * 100}%`, pin: '.intro-pin', scrub: true,
    onUpdate: s => introAt(s.progress * TOTAL), onRefresh: s => { heroGeo(); introAt(s.progress * TOTAL); } });
  window.__introY = v => intro.start + v / TOTAL * (intro.end - intro.start); // for the shot tools
  window.__burgerY = (i, d = .7) => window.__introY(rest(i) + d);
  railB.forEach((b, i) => b.addEventListener('click', () => jumpY(window.__burgerY(i, .62))));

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
      onUpdate: s => out.style.setProperty('--ho', eio(s.progress).toFixed(4)), onLeaveBack: () => out.style.setProperty('--ho', 0) });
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
    const y = scrollY, past = y > innerHeight * 1.4, scene = y < intro.end - 10; // (the burgers carry their own "Commander")
    bar.classList.toggle('is-solid', y > innerHeight * .3);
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
