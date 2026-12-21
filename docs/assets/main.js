(() => {
  'use strict';
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
  const seg = (u, a, b) => clamp((u - a) / (b - a));
  const lerp = (a, b, t) => a + (b - a) * t;
  const eio = t => t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
  const eout = t => 1 - Math.pow(1 - t, 3);
  const back = t => { const c = 1.7; return 1 + (c + 1) * Math.pow(t - 1, 3) + c * Math.pow(t - 1, 2); };

  // ponytail: the site's Lightspeed link (mylightspeed.app/PPKJXNGL/C-ordering/menu) answered "page not found"
  // on 3 Nov 2026 and is missing from their Linktree; paste a working ordering URL here to show every "Commander".
  const ORDER_URL = '';
  if (ORDER_URL) $$('[data-order]').forEach(a => Object.assign(a, { href: ORDER_URL, target: '_blank', rel: 'noopener', hidden: false }));

  /* ---------------------------------------------------------------- opening hours (HORAIRES story, Linktree) */
  const HOURS = { 1: [['11:30', '14:00'], ['18:00', '21:30']], 2: [['11:30', '14:00'], ['18:00', '21:30']], 3: [['11:30', '14:00'], ['18:00', '21:30']],
    4: [['11:30', '14:00'], ['18:00', '21:30']], 5: [['11:30', '14:00'], ['18:00', '22:00']], 6: [['11:30', '22:00']], 0: [['11:30', '21:30']] };
  // closing days (holidays, a festival weekend), as 'YYYY-MM-DD' in Neuchâtel time: the bar, the dock and the sign say
  // "Fermé" all day and point to the next day that opens. Empty until the client sends their dates (audit, to confirm).
  const CLOSED = [];
  const mins = hm => { const [h, m] = hm.split(':').map(Number); return h * 60 + m; };
  function zurich(now) {
    const parts = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Zurich', year: 'numeric', month: '2-digit', day: '2-digit', weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
      .formatToParts(now).map(p => [p.type, p.value]));
    return { day: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(parts.weekday), m: +parts.hour * 60 + +parts.minute, ymd: [parts.year, parts.month, parts.day] };
  }
  const DAYS = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];
  function status(now = new Date(), closed = CLOSED) {
    const { day, m, ymd: [y, mo, d] } = zurich(now);
    // (k days from today, as the list writes it: date arithmetic in UTC, so a change of clocks never shifts a day)
    const shut = k => closed.includes(new Date(Date.UTC(y, mo - 1, +d + k)).toISOString().slice(0, 10));
    if (!shut(0)) for (const [a, b] of HOURS[day]) if (m >= mins(a) && m < mins(b)) return { open: true, state: 'Ouvert', sub: `jusqu'à\u00a0${b}`, day };
    const later = !shut(0) && HOURS[day].find(([a]) => mins(a) > m);
    let k = 1; while (k < 60 && shut(k)) k++;
    const next = later ? `ouvre à\u00a0${later[0]}` : `ouvre ${k === 1 ? 'demain' : DAYS[(day + k) % 7]} à\u00a0${HOURS[(day + k) % 7][0][0]}`;
    return { open: false, state: 'Fermé', sub: next, day };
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
    $$('.hours [data-days]').forEach(r => r.toggleAttribute('data-today', r.dataset.days.split(' ').includes(String(s.day))));
  }
  paintStatus();
  setInterval(paintStatus, 60000);

  /* ---------------------------------------------------------------- menu board: tabs + "en menu" prices */
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const ease = 'cubic-bezier(.2,.7,.2,1)';
  const tabs = $$('.tabs [role=tab]'), tabBar = $('.tabs'), pill = $('.tab-pill'), panels = $('.panels');
  const placePill = t => { pill.style.width = t.offsetWidth + 'px'; pill.style.transform = `translate(${t.offsetLeft}px,${t.offsetTop}px)`; };
  let swapping = [];
  function selectTab(t, focus) {
    const cur = tabs.find(b => b.getAttribute('aria-selected') === 'true');
    if (focus) t.focus();
    if (cur === t) return;
    swapping.forEach(a => a.finish());
    const from = $('#' + cur.getAttribute('aria-controls')), to = $('#' + t.getAttribute('aria-controls'));
    tabs.forEach(b => { const on = b === t; b.setAttribute('aria-selected', on); b.tabIndex = on ? 0 : -1; });
    placePill(t);
    // the tab's own photo: the old one fades, the new one comes in (a tab without a photo leaves the frame empty)
    const ph = to.dataset.photo, frame = $('.board-photo'), img = frame.firstChild;
    frame.classList.toggle('is-off', !ph);
    if (ph && !img.src.endsWith(ph + '.webp')) {
      if (reduce) img.src = `assets/img/${ph}.webp`;
      else img.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 150 }).onfinish = () => {
        img.src = `assets/img/${ph}.webp`;
        img.animate([{ opacity: 0, transform: 'scale(1.04)' }, { opacity: 1, transform: 'none' }], { duration: 420, easing: ease });
      };
    }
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
  $$('i[data-p]').forEach(i => { i.innerHTML = '<span class="v"></span><small>en menu</small>'; });
  function paintPrices(animate) {
    $('.board').classList.toggle('menu-on', toggle.checked);
    $$('.panel').forEach(p => {
      const plus = toggle.checked ? parseFloat(p.dataset.plus || 0) : 0;
      $$('i[data-p]', p).forEach(i => {
        // (the menu's own string while the toggle is off, R3-23; the computed "en menu" price when it is on)
        const v = $('.v', i), txt = !plus && i.dataset.t || `CHF ${(parseFloat(i.dataset.p) + plus).toFixed(2)}`;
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
  toggle.addEventListener('change', () => paintPrices(true));
  paintPrices(false);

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

  // a link can open a menu tab on its way there (the Secret's "Le menu" opens the Burgers)
  $$('a[data-tab]').forEach(a => a.addEventListener('click', () => selectTab($('#' + a.dataset.tab))));

  /* ---------------------------------------------------------------- motion (skipped for reduced motion: the static layout is the page) */
  if (reduce || !window.gsap || !window.ScrollTrigger) { $$('.star').forEach(s => s.classList.add('is-in')); addEventListener('resize', window.__heroRest); return; }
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
  $$('a[href^="#"]').forEach(a => a.addEventListener('click', e => {
    const t = a.getAttribute('href') === '#top' ? document.body : $(a.getAttribute('href'));
    if (!t) return;
    e.preventDefault();
    jump(t);
  }));

  const mobile = () => innerWidth < 900;
  // (when it is in, the page is drawn again: the photo stood in for it until then)
  const load3d = () => load3d.p || (load3d.p = import('./burger3d.js?v=4').then(() => introAt(intro.progress * TOTAL), () => {}));
  // (as soon as the first view is in and the page is idle: the hero photo gets the link first, R4-10)
  addEventListener('load', () => (window.requestIdleCallback || setTimeout)(load3d, { timeout: 1500 }));
  // (and at the first sign of scrolling: on a slow link every second counts, R3-7)
  for (const ev of ['wheel', 'touchstart', 'keydown']) addEventListener(ev, () => load3d(), { once: true, passive: true });

  /* HERO: the logo is a window onto fried chicken on black. Scrolling dollies in, in one move, onto one piece; then a
     focus pull (blurred twin + darkening) and the burger's own fillet (burger3d.js) takes that piece's place */
  const holeG = $('.hole-g'), rimG = $('.rim-g'), photo = $('.hero-photo'), soft = $('.hero-soft'), copy = $('.hero-copy'), cue = $('.scroll-cue');
  const build = $('.build'), mstage = $('.making-stage'), still = $('.build-still');
  const F = { x: 846, y: 1186 }, S_MAX = 12;
  const HP = { x: .34, y: .775 }; // the hero piece in hero-fried.webp (normalised): its craggy top
  let G = {};
  function heroGeo() {
    // the resting frame (inline script in the page): window size and place, and the photo's scale behind it
    const { vw, vh, m, h0, k, w0, cx, top, D, k0, py } = window.__heroRest();
    // the photo at cover (object-position 51% 100%), and the hero piece on it
    const ox = (vw - D) * .51, oy = vh - D, bx = ox + HP.x * D, by = oy + HP.y * D;
    // where the build's camera looks when it starts (the photo frame's centre): the push ends there, in the crust
    build.style.scale = '';
    const st = mstage.getBoundingClientRect(), r = bphoto.getBoundingClientRect();
    const dest = { x: r.left - st.left + r.width / 2, y: r.top - st.top + r.height / 2 };
    // the end scale keeps the photo covering the screen with the piece on that spot
    // (the push stops at the 2000 px source's own scale where cover allows: past it the photo went soft at 1440, R4-15)
    const sc1 = 1.02 * Math.max(Math.min(1.5, 2000 / D / 1.02), dest.x / (bx - ox), (vw - dest.x) / (ox + D - bx), dest.y / (by - oy), (vh - dest.y) / (oy + D - by));
    G = { vw, vh, m, k, ox, oy, D, fs0: { x: cx - w0 / 2 + k * F.x, y: top + k * F.y }, pc: { x: cx - vw / 2, y: top + h0 / 2 - vh / 2 - py },
      k0, b: { x: bx, y: by }, dest, sc1,
      // phones: how far the burger steps back for the reveal, so its base (86% of the box) clears the reveal's title
      rs: clamp((reveal.offsetTop - build.offsetTop - 14) / (.86 * build.offsetHeight), .55, .8) };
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
    // the dolly: one continuous curve, no plateau, carrying the hero piece to where the fillet will be
    const sc = lerp(G.k0, 1, eio(seg(p, .03, .55))) * lerp(1, G.sc1, eio(seg(p, .25, 1))) * lerp(1, 1.3, eio(seg(h, 0, .55))); // (the build's camera starts on the whole fillet now: a shorter push, R4-2)
    const d = eio(seg(p, .2, 1));
    let tx = lerp(G.pc.x, G.dest.x - G.vw / 2 - sc * (G.b.x - G.vw / 2), d), ty = lerp(G.pc.y, G.dest.y - G.vh / 2 - sc * (G.b.y - G.vh / 2), d);
    // once the window is wider than the photo's margin, the photo always covers the screen: no edge ever shows
    const cov = seg(s, 1.4, 2.4), fit = (t, o, size, v) => { const lo = v / 2 - sc * (o + size - v / 2), hi = -v / 2 - sc * (o - v / 2); return sc * size < v ? t : lerp(t, clamp(t, lo, hi), cov); };
    tx = fit(tx, G.ox, G.D, G.vw); ty = fit(ty, G.oy, G.D, G.vh);
    photo.style.transform = soft.style.transform = `translate3d(${tx}px,${ty}px,0) scale(${sc})`;
    // the rack focus: the push goes soft, and under it the build's camera is already in the fillet's crust, close enough to
    // be soft too; it pulls back through step 01 and the crust comes sharp (burger3d.js)
    soft.style.opacity = seg(h, 0, .4) * (1 - seg(h, .56, .66)); // (out only once the build is mostly in: no dip in the light, R3-8)
    photo.style.opacity = 1 - seg(h, .36, .42); // under the soft twin by then
    const bin = seg(h, .45, .6);
    mstage.style.setProperty('--in', bin.toFixed(3));
    build.style.opacity = bin;
    const o = seg(p, 0, .22);
    copy.style.opacity = 1 - o;
    copy.style.translate = `${-60 * eout(o)}px 0`;
    // what has faded out is gone: no click, no focus on the hero's links behind the build
    copy.style.visibility = o >= .98 ? 'hidden' : '';
    cue.style.opacity = 1 - seg(p, 0, .05);
    cue.style.visibility = p >= .05 ? 'hidden' : '';
  }

  /* LE SECRET DU MOIS: one progress value drives every layer, so jumps and reversals stay exact */
  // the build itself is 3D (burger3d.js, a module that loads on its own): this hands it the progress and runs the copy
  const bphoto = $('.build-photo'), steps = $$('.step'), reveal = $('.reveal'), rail = $('.rail'), railB = $$('.rail button'), redact = $('.redact');
  const UNITS = 9, STARTS = [.7, 1.8, 2.8, 3.8, 4.8, 5.8, 6.8, 7.85, UNITS + 1];
  // each text block fades and rises in over its first .25 unit and leaves over its last .25: windows abut, never overlap
  const show = (el, k, dy) => { el.style.opacity = k.toFixed(3); el.style.translate = `0 calc(var(--ho, 0) * 28vh + ${dy.toFixed(1)}px)`; el.style.visibility = k > .001 ? 'visible' : 'hidden'; };
  function makingAt(u) {
    window.__burgerU = u;
    if (window.__burger) window.__burger(u);
    redact.style.setProperty('--r', eio(seg(u, 3.15, 3.55)).toFixed(3));
    // the 3D burger ends exactly on the photo; the photo then stays (it is sharper, and it is what reduced motion shows).
    // Until the 3D is ready (it loads after the first paint; window.__burger is set once its photos are in), the fillet
    // still stands in for it, and the finished burger shows only at the reveal, as it would have (R3-7)
    const ready = !!window.__burger;
    bphoto.style.opacity = ready ? seg(u, 8.16, 8.26) : seg(u, 7.85, 8.0);
    still.style.setProperty('--so', (1 - seg(u, 7.85, 8.0)).toFixed(3)); // (once the 3D is in, the still fades out under it: styles.css)
    steps.forEach((s, i) => {
      const a = STARTS[i], b = STARTS[i + 1], k = eout(seg(u, a, a + .25)), o = eio(seg(u, b - .25, b));
      show(s, k * (1 - o), 26 * (1 - k) - 26 * o);
    });
    const r = eout(seg(u, 7.95, 8.3));
    show(reveal, r, 30 * (1 - r));
    // (its link stays in the tab order: focused before the reveal is on screen, the page goes to the reveal, R4-21)
    reveal.style.visibility = 'visible'; reveal.style.pointerEvents = r > .5 ? '' : 'none';
    const cur = STARTS.findLastIndex(s => u >= s) + 1;
    railB.forEach((b, i) => b.classList.toggle('is-on', cur === i + 1));
  }
  makingAt(0);

  /* one pin for both scenes, in screen heights: the dive 0-1.3, the hand-off 1.2-1.65, the build from 1.45 */
  const DIVE = 1.3, HAND = [1.2, 1.65], BUILD = 1.45, UNIT = .62, TOTAL = BUILD + UNITS * UNIT;
  function introAt(v) {
    const h = seg(v, ...HAND), u = clamp((v - BUILD) / UNIT, 0, UNITS);
    if (v > .02) { load3d(); if (!photo.sizes.includes('140')) photo.sizes = 'max(140vw, 140svh)'; } // (the dive asks for the 2000 px photo once: R4-15)
    heroAt(seg(v, 0, DIVE), h);
    makingAt(u);
    // the rack focus: the build comes sharp over the hand-off, and starts in the hero photo's gold (its crumb), then warms
    // to the fillet's own colour over the first half unit (R3-8)
    const f = 14 * (1 - seg(h, .55, .95)), g = 1 - seg(u, 0, .5);
    const fl = (f > .2 ? `blur(${f.toFixed(1)}px) ` : '') + (g > .01 ? `brightness(${(1 + .52 * g).toFixed(3)}) saturate(${(1 - .2 * g).toFixed(3)})` : ''); // (no hue shift: it turned crumbs lime, R4-2)
    for (const el of [mstage.querySelector('.build-3d'), still]) if (el) el.style.filter = h > .45 ? fl : '';
    // the canvas mask (a floor of .62 under the step copy) comes in with the first step only: no murky right half on the
    // hand-off, where there is no copy to read (R3-19)
    mstage.style.setProperty('--mk', (1 - .38 * seg(u, .55, .8)).toFixed(3));
    // the rail arrives once the crust is sharp (R3-8)
    // (it stays in the tab order: hidden by opacity only, it shows when a key brings focus to it, R4-21)
    const ro = seg(u, .3, .6) * (1 - seg(u, 7.6, 7.85));
    rail.style.opacity = ro; rail.style.pointerEvents = ro > .01 ? '' : 'none';
    // on phones the burger steps back for the reveal's copy, before the copy comes in (the 3D camera follows the box)
    build.style.scale = G.m ? lerp(1, G.rs, eio(seg(u, 7.5, 8.0))) : '';
  }
  heroGeo();
  const intro = ScrollTrigger.create({ trigger: '.intro', start: 'top top', end: `+=${TOTAL * 100}%`, pin: '.intro-pin', scrub: true,
    onUpdate: s => introAt(s.progress * TOTAL), onRefresh: s => { heroGeo(); introAt(s.progress * TOTAL); } });
  const MIDS = [1.2, 2.4, 3.45, 4.5, 5.45, 6.55, 7.45];
  window.__introY = v => intro.start + v / TOTAL * (intro.end - intro.start); // for the shot tools
  window.__buildY = u => window.__introY(BUILD + u * UNIT);
  railB.forEach((b, i) => b.addEventListener('click', () => (load3d(), jumpY(intro.start + (BUILD + MIDS[i] * UNIT) / TOTAL * (intro.end - intro.start)))));
  addEventListener('burger-ready', () => introAt(intro.progress * TOTAL));
  reveal.addEventListener('focusin', () => { if (+reveal.style.opacity < .5) jumpY(window.__buildY(8.5)); });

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
  $$('.star').forEach(s => ScrollTrigger.create({ trigger: s, start: 'top 80%', once: true, onEnter: () => s.classList.add('is-in') }));
  ScrollTrigger.create({ trigger: '[data-neon]', start: 'top 70%', once: true, onEnter: () => $('[data-neon]').classList.add('flick') });

  /* MENU BOARD: the screen lights up line by line as it scrolls in */
  const tvIn = $('.tv-inner');
  ScrollTrigger.create({ trigger: tvIn, start: 'top 92%', end: 'top 12%', scrub: true, onUpdate: s => {
    tvIn.style.setProperty('--scan', s.progress.toFixed(4));
    tvIn.style.setProperty('--beam', s.progress > .001 && s.progress < .999 ? 1 : 0);
  }, onRefresh: s => tvIn.style.setProperty('--scan', s.progress.toFixed(4)) });

  /* HANDOVERS: while a section comes in, the one it covers lags behind and dims (CSS reads --ho) */
  [['#secret', '#stars'], ['#stars', '#menu'], ['#menu', '#histoire'], ['#histoire', '#lieu'], ['#lieu', '#contact'], ['#contact', '.foot']].forEach(([a, b]) => {
    const out = $(a);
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
    const y = scrollY, past = y > innerHeight * 1.4;
    bar.classList.toggle('is-solid', y > innerHeight * .3);
    if (performance.now() > holdBar) bar.classList.toggle('is-away', past && y > lastY + 2 && !mobile());
    else bar.classList.remove('is-away');
    // the dock steps aside while reading down, and comes back on the way up or after a pause
    if (!past || y > lastY + 2) dock.classList.remove('is-on'); else if (y < lastY - 2) dock.classList.add('is-on');
    clearTimeout(idle); if (past) idle = setTimeout(() => dock.classList.add('is-on'), 700);
    lastY = y;
  }, { passive: true });

  // deep links (/#menu): the browser jumps before the pins add their height, so land again once they exist
  addEventListener('load', () => (document.fonts ? document.fonts.ready : Promise.resolve()).then(() => {
    ScrollTrigger.refresh();
    const t = location.hash && $(location.hash);
    if (t) requestAnimationFrame(() => lenis ? lenis.scrollTo(t, { immediate: true, force: true }) : t.scrollIntoView());
  }));
})();
