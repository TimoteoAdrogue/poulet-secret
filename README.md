# Poulet Secret — redesign pitch

Staging: https://timoteoadrogue.github.io/poulet-secret/ (noindex) · Before/after for the owner: `audit.html` on the same address

A redesign of https://pouletsecret.ch/ (fried chicken, Grand-Rue 8, Neuchâtel), in French, German and English. The words, prices
and photos are the client's (see `source/SOURCE.md`).

## Change something

Edit, then `python3 tools/build.py` (writes `docs/index.html`, `docs/de/` and `docs/en/`).

- **A price, a dish, an allergen, the hours, a closing day (`closed`), the order link, a review:** `source/site.json`.
- **The Secret du mois:** `secret` in `source/site.json` plus its row in `menu`, both with `until`. After that date the section and
  the row remove themselves, even on a page left open.
- **A sentence:** `docs/index.src.html`, and its German and English in `source/i18n.json` (`client` = their words, `ours` = our
  translation). A line without a translation stops the build.

## How it is made

- `docs/assets/main.js`: the first screen that turns into the first burger's wall, the five burgers that open on scroll, menu tabs, live status, countdown, reviews.
- `tools/burgers.py` cuts the client's burger photos into bun, filling and base; `tools/dishes.py` cuts the other dishes. Both read
  `source/photos/`. `tools/crew.py` then makes the first screen's closed burgers and the lighter layers phones load (`burgers/m/`).
- iPhone: `--sh` / `--lh` in `styles.css` are the screen with Safari's bars out and folded. Everything that moves there is a transform
  or an opacity, and what is off screen is hidden: a hidden SVG mask once cost every frame of the burgers 60 ms in Safari.

## Checks (serve first: `python3 -m http.server 8766 -d docs`)

- `node tools/func.mjs http://localhost:8766/ [part…]`: hours, prices, links, burgers, menu, reviews, languages, phones, reduced
  motion, no scripts, the special's last day, first-screen weight.
- `swiftc -O tools/webkit.swift -o /tmp/ps-wk && /tmp/ps-wk perf http://localhost:8766/ 390 664 0 7.4 7`: frame times in Safari's engine
  (17 ms = 60 a second; `ZOOM=1.5` for an iPhone's 3x). `shot` takes pictures there.
- `node tools/copycheck.mjs http://localhost:8766/`: every visible line against the client's.

Font: Mona Sans (SIL OFL). Motion: GSAP 3.12.5, ScrollTrigger, Lenis 1.1. No AI imagery, no stock photos.

`docs/assets/burger/`, `burger3d.js`, `vendor/three*`, `tools/layers/` `tools/solid.py`, `tools/pole.py` and the `img/` files `hero-chicken*`, `build-still*`, `hero-fried*`, `m-*`, `p08*`
belong to the retired 3D Cheesy Bacon (its month ended on 31 October) and to the first screen before 26 December. The site no longer loads them.
