// Every visible line of the three pages must be the client's: in their saved pages (source/pouletsecret-ch*.html, not in git)
// or in source/SOURCE.md. Our own translations (`ours` in source/i18n.json) are counted apart; whatever is left is printed.
import { launch } from './pw.mjs';
import fs from 'fs';
const flat = s => s.toLowerCase().normalize('NFC').replace(/<br\s*\/?>/g, ' ').replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&nbsp;|\u00a0/g, ' ').replace(/\\(['"])/g, '$1').replace(/[’']/g, "'").replace(/[*_]/g, '').replace(/\s+/g, ' ').trim();
const saved = fs.readdirSync('source').filter(f => /^pouletsecret-ch.*\.html$/.test(f)).map(f => fs.readFileSync('source/' + f, 'utf8').replace(/data:[a-z/+-]+;base64,[\w+/=]+/g, ''));
const src = flat(fs.readFileSync('source/SOURCE.md', 'utf8')) + ' ' + saved.map(flat).join(' ');
const ours = Object.entries(JSON.parse(fs.readFileSync('source/i18n.json', 'utf8')).ours).flatMap(([fr, t]) => [fr, ...t].map(flat)).join(' | ');
// (numbers are masked: menu prices are worked out from the dish + its supplement, and tools/func.mjs checks them)
const mask = s => flat(s).replace(/\+?\d+(\.\d+)?( ?%)?( chf)?/g, '').replace(/\s+/g, ' ').trim(), srcN = mask(src), oursN = mask(ours);
const b = await launch(); let bad = 0;
await Promise.all(['', 'de/', 'en/'].map(async path => {
  const p = await (await b.newContext({ viewport: { width: 1440, height: 900 }, javaScriptEnabled: true, reducedMotion: 'reduce' })).newPage();
  await p.goto(process.argv[2] + path, { waitUntil: 'load' }); await p.waitForTimeout(500);
  const [lines, ui] = await p.evaluate(() => { document.querySelectorAll('[hidden]').forEach(e => e.hidden = false); document.querySelectorAll('.alg').forEach(e => e.style.display = 'block');
    const ui = [...document.querySelectorAll('[data-ui]')].map(e => e.innerText.replace(/\s+/g, ' ').trim()); document.querySelectorAll('[data-ui]').forEach(e => e.remove());
    return [[...new Set(document.body.innerText.split('\n').map(s => s.trim()).filter(Boolean))], [...new Set(ui)].filter(Boolean)]; });
  const miss = lines.filter(l => /\p{L}/u.test(l) && !src.includes(flat(l)) && !srcN.includes(mask(l))), mine = miss.filter(l => oursN.includes(mask(l))), left = miss.filter(l => !mine.includes(l)); bad += left.length;
  console.log(`/${path}: ${lines.length} lines, ${lines.length - miss.length} the client's, ${mine.length} our translation, ${left.length} from neither${left.map(l => '\n  · ' + l).join('')}\n  interface labels: ${ui.join(' | ').slice(0, 300)}`);
}));
await b.close(); process.exit(bad ? 1 : 0);
