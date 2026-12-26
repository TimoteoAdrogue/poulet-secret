"""The first screen's five burgers, closed: each one's three layers (tools/burgers.py) pasted back together, 860 px wide.
python3 tools/crew.py -> docs/assets/burgers/<name>.webp, and the layers for phones in m/"""
import json
from pathlib import Path
from PIL import Image
D = Path(__file__).resolve().parent.parent / 'docs/assets/burgers'
for n, b in json.loads((D / 'burgers.json').read_text()).items():
    im = Image.new('RGBA', (b['w'], b['h']))
    for k in ('base', 'fill', 'crown'):
        im.alpha_composite(Image.open(D / f'{n}-{k}.webp').convert('RGBA'), (0, b['layers'][k][0]))
    if n != 'raclette': im.resize((860, round(b['h'] * 860 / b['w'])), Image.LANCZOS).save(D / f'{n}.webp', quality=80, method=6)
# the layers at an iPhone's own resolution (a burger is at most 350 px wide there, on a 3x screen): lighter to load, the same picture
(D / 'm').mkdir(exist_ok=True)
for n in ('spicy', 'bbq', 'mcb', 'bcb'):
    im = Image.open(D / f'{n}.webp'); im.resize((620, round(im.height * 620 / 860)), Image.LANCZOS).save(D / 'm' / f'{n}.webp', quality=78, method=6)
for f in sorted(D.glob('*-*.webp')):
    im = Image.open(f); im.resize((960, round(im.height * .8)), Image.LANCZOS).save(D / 'm' / f.name, quality=72, method=4)
