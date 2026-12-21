# Poulet Secret — redesign pitch

Staging: https://timoteoadrogue.github.io/poulet-secret/ (noindex) · Audit: https://timoteoadrogue.github.io/poulet-secret/audit.html

A redesign of https://pouletsecret.ch/ (fried chicken, Grand-Rue 8, Neuchâtel). Every visible line is the client's own text,
word for word, from their site, their TV menu PDF and their opening-hours story (see `source/SOURCE.md`).

- `docs/` is the published site (GitHub Pages serves this folder). Edit `docs/index.src.html`, then `python3 tools/build.py`
  writes `docs/index.html` (it inlines the 100 KB traced logo path from `tools/chicken-path.d`).
- `docs/assets/main.js`: hero dive: the logo is a window that opens onto the 3D build's kitchen (the photo in it defocuses);
  the 7 steps, menu tabs and "Menu" prices, live opening status. `docs/assets/burger3d.js` (three.js) renders the
  Cheesy Bacon from the layers `tools/layers/build.py` makes (it prints the final view's difference from the photo).
  `ORDER_URL` at the top re-enables every "Commander" button once the client gives a working ordering link; `CLOSED`
  takes their closing days (`'2026-12-25'`, Neuchâtel time), which the live status skips.
- `tools/solid.py` + potrace turn the logo into the clean silhouette (lettering filled in); `tools/pole.py` finds the point the hero zooms through.
- Checks: `node tools/func.mjs <url>` (nav, deep links, rail, tabs, toggle, reveals, reduced motion, phone dock, closing days),
  `node tools/copycheck.mjs <url>` (visible text vs `source/SOURCE.md`), `node tools/perf.mjs <url> 0 1.4` (frame times),
  `python3 tools/ff_check.py <dir>` (Firefox). The Node tools get Playwright from `tools/pw.mjs`: the Mac's npx copy and
  Chrome where they exist, anywhere else the Playwright Node resolves and its Chromium, with software WebGL for the 3D
  (serve `docs/` first, e.g. `python3 -m http.server 8766 -d docs`).

Photos: the client's own (pouletsecret.ch, their reel, their TV menu PDF), plus two free photos under the Unsplash License,
used as stand-ins until the client's own shots arrive:
- hero fried chicken: https://unsplash.com/photos/Sj6oEgQGZBY (@barcellosfusion), `tools/hero_fried.py`
- the build's eye-level fillet, buns and pickles: https://unsplash.com/photos/a-chicken-sandwich-on-a-plate-next-to-a-basket-of-fries-8JklXjB2X3w,
  `tools/layers/eye.py` (graded to the client's photo)
Everything else in the 3D build is the client's own: their Cheesy Bacon photo (the end frame, the bacon, the cheddar, the
bits, `tools/layers/build.py`; the two rashers laid on the fillet at eye level, `tools/layers/toppings.py`), and their reel
(the tray paper, the shop's poster wall behind it from the reel frame land/m/001, the cheddar stream and the set-down's
motion, `tools/layers/set.py`; the sauce, pour frame 010, `tools/layers/toppings.py`; the cheddar collecting on the crown,
pour frames 025–112, `tools/layers/cap.py`), cut out with Apple Vision (`swift tools/cutout.swift in.jpg out.png`), except
one stock piece (Pexels License) until the client films their own:
- the gloved hand that sets the buns down and lifts off: https://www.pexels.com/video/12282853/ at 26 s + 1/24 to 8/24
  (its own frames), `tools/layers/glove.py` (the rect) and `tools/layers/glove_lift.py` (the nine frames)
The still that stands in for the 3D while it loads is the build's own frame, `node tools/still.mjs <url>`.
Stock video looked at and not used: https://www.pexels.com/video/29616671/ (bare hands), https://www.pexels.com/video/8477407/.
The Stars and menu photos are the client's menu-board photos
(`tools/menu_photos.py`, classical retouching of the printed labels). Font: Mona Sans (GitHub, SIL OFL).
Motion: GSAP 3.12.5, ScrollTrigger, Lenis 1.1, three.js r169 (MIT). No AI imagery.
