// The build's stand-in while the 3D loads (R4-10): its own frame at u .5 (set, paper, heel, fillet), the canvas's raw pixels,
// for desktop (1440x900) and phones (390x844). node tools/still.mjs http://127.0.0.1:8766/  -> docs/assets/img/build-still(-m).jpg
import { chromium } from '/Users/adroguetimoteo/.npm/_npx/9833c18b2d85bc59/node_modules/playwright/index.mjs';
import fs from 'fs';
const b = await chromium.launch({ channel: 'chrome', args: ['--use-mock-keychain', '--password-store=basic', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
for (const [w, h, out, q] of [[1440, 900, 'build-still.jpg', .72], [390, 844, 'build-still-m.jpg', .72]]) {
  const m = w < 900, p = await (await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1, isMobile: m, hasTouch: m })).newPage();
  await p.goto(process.argv[2], { waitUntil: 'networkidle' });
  await p.waitForFunction(() => window.__burger && document.documentElement.dataset.ready === '1', null, { timeout: 60000 });
  await p.evaluate(() => { window.lenis.scrollTo(window.__buildY(.5), { immediate: true, force: true }); ScrollTrigger.update(); });
  await p.waitForTimeout(600);
  const url = await p.evaluate(q => { window.__burger.frame(); return document.querySelector('.build-3d').toDataURL('image/jpeg', q); }, q);
  fs.writeFileSync('docs/assets/img/' + out, Buffer.from(url.split(',')[1], 'base64'));
  console.log(out, fs.statSync('docs/assets/img/' + out).size, 'bytes');
}
await b.close();
