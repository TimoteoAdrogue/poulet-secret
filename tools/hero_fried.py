# The hero's photo (Unsplash Sj6oEgQGZBY, @barcellosfusion): black top, the pile below, no plate in the frame.
# python3 tools/hero_fried.py  ->  docs/assets/img/hero-fried.webp (1600), hero-fried-soft.webp (the focus pull's
# blurred twin), hero-fried-2000.webp (native pixels for srcset) and the 24 px placeholder that styles.css carries inline (printed).
import base64, io, subprocess, tempfile
from PIL import Image, ImageFilter
SRC = 'review/round-1/candidates/unsplash/full/fried-chicken-black-background-6-Sj6oEgQGZBY.jpg'
OUT = 'docs/assets/img/'
crop = Image.open(SRC).convert('RGB').crop((0, 300, 2000, 2300))
with tempfile.NamedTemporaryFile(suffix='.png') as f:
    crop.resize((1600, 1600), Image.LANCZOS).save(f.name)
    subprocess.run(['cwebp', '-quiet', '-q', '76', '-m', '6', f.name, '-o', OUT + 'hero-fried.webp'], check=True)
    crop.save(f.name)  # the source's own pixels, for screens at 1.5x and up (srcset)
    subprocess.run(['cwebp', '-quiet', '-q', '78', '-m', '6', f.name, '-o', OUT + 'hero-fried-2000.webp'], check=True)
crop.resize((400, 400), Image.LANCZOS).filter(ImageFilter.GaussianBlur(6)).save(OUT + 'hero-fried-soft.webp', quality=60, method=6)
b = io.BytesIO(); crop.resize((24, 24), Image.LANCZOS).filter(ImageFilter.GaussianBlur(1)).save(b, 'webp', quality=50)
print('data:image/webp;base64,' + base64.b64encode(b.getvalue()).decode())
