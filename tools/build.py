"""docs/index.src.html + source/site.json (dishes, prices, hours, links, the special) + source/i18n.json (German, English)
-> docs/index.html, docs/de/index.html, docs/en/index.html. A line without a translation stops the build."""
import html, json, re
from pathlib import Path
root = Path(__file__).resolve().parent.parent
S = json.loads((root / 'source/site.json').read_text())
I = json.loads((root / 'source/i18n.json').read_text()); I = {**I['client'], **I['ours']}
BJ = json.loads((root / 'docs/assets/burgers/burgers.json').read_text())
src = (root / 'docs/index.src.html').read_text().replace('<!--CHK_PATH-->', (root / 'tools/chicken-path.d').read_text().strip())
# names and codes that stay the same in the three languages
SAME = {"L'Original", 'MCB', 'Spicy', 'BBQ', 'BCB', 'Fried Chicken', 'Crispy Wings', 'Secret Tenders', 'Tenders', 'Legends', 'Special', 'Bites', 'Burger', 'Coleslaw', 'Sauce', 'Desserts', 'Raclette',
        'Hibiscus Special', 'Coca-Cola', 'Fanta', 'Sprite', 'Moretti', '50 cl', '250 g', 'Poulet Secret', 'Fresh Mayo', 'Satay', 'Big Sauces 190 g', 'Classic / Spicy', 'Brookie', 'Poulet Secret, Fresh Mayo, Satay, Poulet Spicy, Bbq, Ketchup'}
LANGS = ['fr', 'de', 'en']; DAYS = ['Dimanche', 'Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi']

def page(lang):
    def t(s): return s if lang == 'fr' or s in SAME else I[s][lang == 'en']   # KeyError = a line to translate
    e = lambda s: html.escape(t(s), quote=False)
    chf = lambda p: f'{p:.2f}'
    meal = lambda p: t('ou {p} CHF en menu').replace('{p}', chf(p).removesuffix('.00'))
    order = lambda cls: f'<a class="btn {cls}" href="{S["order"]}" target="_blank" rel="noopener">{e("Commander")}</a>'

    def burger(img, desc=None, pts=(), alt=None, now=False):
        """the burger in its three layers; pts = labels tied to an ingredient of the client's own description, by its rank"""
        b, words = BJ[img], [w.rstrip('.') for w in t(desc).split(', ')] if desc else []
        tag = lambda i, x, y, s: f'<span class="pt {s}" style="--x:{x / 12:.1f};--y:{y / b["h"] * 100:.1f}%"><i></i><b>{html.escape(words[i])}</b></span>'
        ly = ''.join(f'<div class="ly {k}"><img src="assets/burgers/{img}-{k}.webp" srcset="assets/burgers/m/{img}-{k}.webp 960w, assets/burgers/{img}-{k}.webp 1200w" sizes="(max-width: 899px) 320px, 1200px" alt="" width="1200" height="{b["layers"][k][1]}" style="top:{b["layers"][k][0] / b["h"] * 100:.2f}%" {"fetchpriority=high" if now else "loading=lazy"}>'
                     + ''.join(tag(i, x, y, s) for i, k2, x, y, s in pts if k2 == k) + '</div>' for k in ('base', 'fill', 'crown'))
        return f'<div class="burger" style="aspect-ratio:1200/{b["h"]}" ' + (f'role="img" aria-label="{html.escape(t(alt))}"' if alt else 'aria-hidden="true"') + f'>{ly}</div>'

    dish = {d['n']: d for d in S['menu'][0]['g'][0]['i']}
    def panels():
        out = ''
        for i, b in enumerate(S['burgers']):
            d = dish[b['n']]
            btn = 'btn-white' if b['bg'] == '#D80123' else 'btn-ink' if b['bg'] == '#FFB62C' else 'btn-red'
            out += f'''
    <article class="bp" id="b-{d['img']}" style="--bg:{b['bg']};--fg:{b['fg']};--nm:{b['name']};--w:{b['w']}"><i class="dome" aria-hidden="true"></i><div class="bp-clip"><div class="bp-in">
      <h3 class="bp-name">{e(b['n'])}</h3>
      {burger(d['img'], d['d'], b['pts'], now=not i)}
      <p class="bp-desc">{e(d['d'])}</p>
      <div class="bp-buy"><p class="p">{chf(d['p'])}<small> CHF</small></p><p class="alt">{meal(d['p'] + 7)}</p>{order(btn)}</div>
    </div></div><i class="dim" aria-hidden="true"></i></article>'''
        return out
    # the first screen's line-up: L'Original in the middle, two on each side; each one leads to its own wall
    def crew():
        out = ''
        for i in (0, 1, 3, 2, 4):
            n = S['burgers'][i]['n']; img = dish[n]['img']; h = round(BJ[img]['h'] * 860 / 1200)
            out += f'<a class="c{i}" href="#b-{img}" aria-label="{html.escape(t(n))}"><img src="assets/burgers/{img}.webp"' + (f' srcset="assets/burgers/m/{img}.webp 620w, assets/burgers/{img}.webp 860w" sizes="(max-width: 899px) 180px, 29vw"' if i else '') + f' alt="" width="860" height="{h}"{" loading=lazy" if not i or i in (2, 4) else ""}><b aria-hidden="true">{e(n)}</b></a>'
        return out
    rail = lambda: ''.join(f'<button type="button"><span>{e(b["n"])}</span><i><s></s></i></button>' for b in S['burgers'])

    small = lambda s: re.sub(r' (\(.+)', r' <small>\1</small>', s)   # Raclette (édition limitée)
    def rows(sec):
        out = ''
        for g in sec['g']:
            if g.get('t'): out += f'\n          <h3 class="bar-title">{e(g["t"])}</h3>'
            out += '\n          <ul class="items">'
            for d in g['i']:
                alg = d.get('alg'); words = t('Aucun des 14 allergènes déclarés') if alg == 'none' else ', '.join(t(S['allergens'][a]) for a in alg.split()) if alg else ''
                if d.get('sauce'): words += ' ' + t('+ allergènes de la sauce choisie')
                img = d.get('img')
                out += (f'\n            <li{" data-photo=" + chr(34) + img + chr(34) if img else ""}{" data-meal=" + chr(34) + d["meal"] + chr(34) if d.get("meal") else ""}{" data-until=" + chr(34) + d["until"] + chr(34) if d.get("until") else ""}>'
                        + (f'<img src="assets/dishes/{img}.webp" alt="" width="550" height="440" loading="lazy">' if img else '')
                        + f'<div><b>{small(e(d["n"]))}</b>' + (f'<span>{e(d["d"])}</span>' if d.get('d') else '') + (f'<span>{e(d["inc"])}</span>' if d.get('inc') else '')
                        + (f'<p class="alg"><small>{e("Allergènes")} : {words}</small></p>' if words else '') + f'</div><i data-p="{d["p"]}"><span class="v">CHF {chf(d["p"])}</span><small>{e("en menu")}</small></i></li>')
            out += '\n          </ul>'
        if sec.get('note'): out += f'\n          <p class="note">{e(sec["note"])}</p>'
        if sec.get('plus'): out += f'\n          <p class="plus"><b>+{chf(sec["plus"])} CHF {e("Menu")}</b> {e(sec["with"])}</p>'
        return out
    def tabs(): return ''.join(f'<button type="button" role="tab" id="t-{s["id"]}" aria-controls="c-{s["id"]}" aria-selected="{str(not i).lower()}"{" tabindex=-1" if i else ""}>{e(s["t"])}</button>' for i, s in enumerate(S['menu']))
    def boards(): return ''.join(f'\n        <div class="panel" role="tabpanel" id="c-{s["id"]}" aria-labelledby="t-{s["id"]}" data-plus="{s.get("plus", 0)}"{" hidden" if i else ""}>{rows(s)}\n        </div>' for i, s in enumerate(S['menu']))

    def hours(): return ''.join(f'<div data-day="{d}"><dt>{e(DAYS[d])}</dt><dd>' + '<span> · </span>'.join(f'{a} – {b}' for a, b in S['hours'][str(d)]) + '</dd></div>' for d in (1, 2, 3, 4, 5, 6, 0))
    def quotes(): return ''.join(f'<blockquote id="q{i}" role="tabpanel" aria-labelledby="qt{i}" lang="{l}"{"" if not i else " class=is-off"}><p>{html.escape(q, quote=False)}</p></blockquote>' for i, (l, _, q) in enumerate(S['reviews']))
    def names(): return ''.join(f'<button type="button" role="tab" id="qt{i}" aria-controls="q{i}" aria-selected="{str(not i).lower()}"{" tabindex=-1" if i else ""}>{n}</button>' for i, (_, n, _) in enumerate(S['reviews']))
    up = '' if lang == 'fr' else '../'
    def langs(): return ''.join(f'<a href="{up + ("" if l == "fr" else l + "/") or "./"}" lang="{l}" hreflang="{l}"{" aria-current=page" if l == lang else ""}>{l.upper()}</a>' for l in LANGS)
    def hreflang(): return '\n'.join(f'<link rel="alternate" hreflang="{l}" href="{S["url"]}{"" if l in ("fr", "x-default") else l + "/"}">' for l in LANGS + ['x-default'])

    def jsonld():
        en = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
        item = lambda d, g=None: {'@type': 'MenuItem', 'name': f'{g["t"]} – {t(d["n"])}' if g and g.get('t') and t(d['n']) not in g['t'] else t(d['n']), **({'description': t(d['d'])} if d.get('d') else {}), **({'image': f'{S["url"]}assets/dishes/{d["img"]}.webp'} if d.get('img') else {}),
                                  'offers': {'@type': 'Offer', 'price': chf(d['p']), 'priceCurrency': 'CHF', **({'availabilityEnds': d['until']} if d.get('until') else {})}}
        return json.dumps({'@context': 'https://schema.org', '@type': 'Restaurant', 'name': 'Poulet Secret', 'url': 'https://pouletsecret.ch/', 'servesCuisine': 'Fried chicken', 'priceRange': 'CHF', 'image': S['url'] + 'assets/img/og.jpg',
            'address': {'@type': 'PostalAddress', 'streetAddress': 'Grand-Rue 8', 'postalCode': '2000', 'addressLocality': 'Neuchâtel', 'addressCountry': 'CH'}, 'geo': {'@type': 'GeoCoordinates', 'latitude': 46.9921955, 'longitude': 6.9290293},
            'email': 'info@pouletsecret.ch', 'hasMap': S['map'], 'sameAs': ['https://www.instagram.com/pouletsecret.ch/', 'https://www.tiktok.com/@pouletsecret', 'https://linktr.ee/poulet.secret'],
            'potentialAction': {'@type': 'OrderAction', 'target': S['order']},
            'openingHoursSpecification': [{'@type': 'OpeningHoursSpecification', 'dayOfWeek': en[int(d)], 'opens': a, 'closes': b} for d, hs in S['hours'].items() for a, b in hs],
            'hasMenu': {'@type': 'Menu', 'inLanguage': lang, 'hasMenuSection': [{'@type': 'MenuSection', 'name': t(s['t']), 'hasMenuItem': [item(d, g) for g in s['g'] for d in g['i']]} for s in S['menu']]}}, ensure_ascii=False)
    def config():
        nb = lambda s: t(s).replace(' {h}', '\u00a0{h}')
        return json.dumps({'hours': S['hours'], 'closed': S['closed'], 'open': t('Ouvert'), 'shut': t('Fermé'), 'until': nb("jusqu'à {h}"), 'at': nb('ouvre à {h}'), 'tomorrow': nb('ouvre demain à {h}'), 'on': nb('ouvre {d} à {h}'),
                           'days': [t(d).lower() if lang == 'fr' else t(d) for d in DAYS]}, ensure_ascii=False)

    sec = S['secret']
    blocks = {'PANELS': panels, 'CREW': crew, 'RAIL': rail, 'TABS': tabs, 'BOARDS': boards, 'HOURS': hours, 'QUOTES': quotes, 'NAMES': names, 'LANGS': langs, 'HREFLANG': hreflang, 'JSONLD': jsonld, 'CONFIG': config, 'LANG': lambda: lang,
              'SECRET_BURGER': lambda: burger(sec['img'], sec['d'], sec['pts'], sec['alt']), 'SECRET_NAME': lambda: e(sec['n']), 'SECRET_DESC': lambda: e(sec['d']), 'SECRET_P': lambda: chf(sec['p']), 'SECRET_MEAL': lambda: meal(sec['p'] + sec['menu']),
              'SECRET_UNTIL': lambda: sec['until'], 'SECRET_UNTIL_TEXT': lambda: e(sec['untilText']), 'SPICY': lambda: burger('spicy'), 'ORDER': lambda: S['order'], 'MAP': lambda: S['map'], 'REVIEW': lambda: S['review'], 'ORIGIN': lambda: e(S['origin'])}
    out = re.sub(r'<!--=(\w+)-->|%([A-Z_]{3,})%', lambda m: blocks[m[1] or m[2]](), src)
    out = re.sub(r'\{\{(.+?)\}\}', lambda m: t(m[1]), out)
    if up: out = re.sub(r'(?<=["( ])assets/', '../assets/', out)
    f = root / 'docs' / ('' if lang == 'fr' else lang) / 'index.html'; f.parent.mkdir(exist_ok=True); f.write_text(out)
    print(lang, len(out) // 1024, 'KB')

for l in LANGS: page(l)
