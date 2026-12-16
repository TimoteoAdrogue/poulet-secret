// Screenshots of the 3D Secret du mois at chosen build positions u (0-9, as makingAt):
// node tools/shots3d.mjs <url> <outdir> <WxH> <u…>   (files: <outdir>/d-u<u>.png, or m-u<u>.png below 900 px)
import { chromium } from '/Users/adroguetimoteo/.npm/_npx/9833c18b2d85bc59/node_modules/playwright/index.mjs';
import { mkdirSync } from 'node:fs';
const [base, out, vp, ...us] = process.argv.slice(2);
const [width, height] = vp.split('x').map(Number);
mkdirSync(out, { recursive: true });
const b = await chromium.launch({ channel: 'chrome', args: ['--use-mock-keychain', '--password-store=basic', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const mob = width < 900;
const p = await (await b.newContext({ viewport: { width, height }, deviceScaleFactor: 1, isMobile: mob, hasTouch: mob })).newPage();
const errs = []; p.on('pageerror', e => errs.push(String(e))); p.on('console', m => m.type() === 'error' && errs.push(m.text()));
await p.goto(base, { waitUntil: 'networkidle' });
await p.waitForFunction(() => window.__burger && window.__burger.frame, null, { timeout: 20000 });
for (const u of us) {
  await p.evaluate(u => {
    const y = window.__buildY(+u);
    window.lenis ? window.lenis.scrollTo(y, { immediate: true, force: true }) : scrollTo(0, y);
    window.ScrollTrigger && ScrollTrigger.update();
  }, u);
  await p.waitForTimeout(500);
  await p.evaluate(() => window.__burger.frame());
  await p.screenshot({ path: `${out}/${mob ? 'm' : 'd'}-u${String(u).replace('.', '_')}.png` });
}
console.log(errs.length ? 'ERRORS\n' + errs.join('\n') : 'no errors');
await b.close();
