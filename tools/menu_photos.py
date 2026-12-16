# The client's own menu photos for Stars and Le menu (run from the repo root: python3 tools/menu_photos.py).
# Source: the TV menu PDF (source/TV-MENU-RESTAURANTE.pdf), the only copies we have (457 px wide), so they are shown at
# most 1:1. Classical retouching only: the BBQ photo's printed text and red label are replaced by mirrored clones of the
# bun (light-matched); on the others the red label sits on the paper strip at the bottom and is cropped away.
# Out (docs/assets/img/): m-bbq.webp, m-bites.webp, m-wings.webp, m-frites.webp.
import subprocess, tempfile
import numpy as np, cv2
from PIL import Image

OUT = 'docs/assets/img'
tmp = tempfile.mkdtemp(prefix='menu-')
subprocess.run(['pdfimages', '-j', 'source/TV-MENU-RESTAURANTE.pdf', f'{tmp}/m'], check=True)  # one image per page: m-000 = page 1
im = np.asarray(Image.open(f'{tmp}/m-001.jpg').convert('RGB'))[541:800, 0:457].copy()  # the BBQ row under the grey band
h, w = im.shape[:2]
f32 = lambda a: a.astype(np.float32)
blur = lambda a, s: cv2.GaussianBlur(f32(a), (0, 0), s)

# ------------------------------------------------------------------ 1. retouch (457 px)
# a) white caps text over the top bun's right shoulder: the bun is close to symmetric about x = 218, so fill the
#    letters with the mirrored left shoulder, light-matched by the ratio of the two sides around the text
hsv = cv2.cvtColor(im, cv2.COLOR_RGB2HSV)
txt = np.zeros((h, w), np.uint8); txt[0:46, 262:410] = (hsv[0:46, 262:410, 1] < 70) & (hsv[0:46, 262:410, 2] > 170)
txt = cv2.dilate(txt, np.ones((7, 7), np.uint8))  # with the letters' dark outline
mir = im[:, np.clip(2 * 218 - np.arange(w), 0, w - 1)]
ring = (cv2.dilate(txt, np.ones((15, 15), np.uint8)) > 0) & (txt == 0)
a, b = blur(np.where(ring[..., None], im, 0), 6), blur(np.where(ring[..., None], mir, 0), 6)
mir = np.clip(f32(mir) * (a + 1) / (b + 1), 0, 255)
m = blur(txt, 1.5)[..., None]
im = (f32(im) * (1 - m) + mir * m).astype(np.uint8)

# b) red "BBQ" label over the bottom bun's right end: mirrored clone of the left end about the bun's centre (x = 241),
#    so the right end gets a real bun end. The left end carries a sauce drip; it is filled from the bun around it
#    first, so it is not duplicated. One gain per channel, measured on bare bun just left of the label, matches the light.
red = (im[..., 0] > 170) & (im[..., 1] < 70) & (im[..., 2] < 80)
n, lab, st, _ = cv2.connectedComponentsWithStats(red.astype(np.uint8))
k = 1 + np.argmax(st[1:, cv2.CC_STAT_AREA])  # the label is the biggest solid red block (checker squares are small)
x0, y0, x1, y1 = st[k, 0] - 2, st[k, 1] - 2, st[k, 0] + st[k, 2] + 2, st[k, 1] + st[k, 3] + 2
CX, PAD = 241, 14
xs = np.arange(x0 - PAD, x1)
src = im[:, 2 * CX - xs].copy()  # mirrored columns for the label box plus a blend margin on its left
r, g, bl = [f32(src[..., i]) for i in range(3)]
hs = cv2.cvtColor(src, cv2.COLOR_RGB2HSV).astype(np.float32)
spot = (g / (r + 1) < .55) & (bl <= g + 12) & (r < 225)  # dark orange sauce on the pale bun (the left end's drip)
spot[:, ((2 * CX - xs) < 85) | ((2 * CX - xs) > 125)] = False
spot[:y0 - 6] = False
under = np.zeros_like(spot); under[y0 - 4:y0 + 9, (2 * CX - xs) > 115] = True  # the left pickle's lower edge, mirrored
spot |= under & ((hs[..., 2] < 175) | ((hs[..., 0] > 20) & (hs[..., 0] < 45)))
spot = cv2.dilate(spot.astype(np.uint8), np.ones((5, 5), np.uint8))
src = cv2.inpaint(src, spot, 6, cv2.INPAINT_TELEA)
# light: match the real bun where the clone starts, easing to the mirrored end's own light at the far end
bun = lambda a: (cv2.cvtColor(a, cv2.COLOR_RGB2HSV)[..., 2] > 150) & (cv2.cvtColor(a, cv2.COLOR_RGB2HSV)[..., 1] < 175)
tg, sg = im[y0 + 12:h, x0 - 12:x0 - 2], src[y0 + 12:h, PAD - 12:PAD - 2]
both = bun(tg) & bun(sg)
g0 = np.median(tg[both].astype(np.float32), 0) / np.maximum(np.median(sg[both].astype(np.float32), 0), 1)
ramp = np.clip((xs - x0) / 70, 0, 1); ramp = ramp * ramp * (3 - 2 * ramp)
src = np.clip(f32(src) * (g0[None, None] * (1 - ramp[None, :, None]) + ramp[None, :, None]), 0, 255)
print('label box', x0, y0, x1, y1, 'edge gain', g0.round(3), 'spots px', int(spot.sum()))
# the whole right end of the bun, from the label's top down to the image bottom, comes from the mirror; soft on the
# left (into the real bun) and on the top (under the real pickle)
patch = f32(im).copy(); patch[:, x0 - PAD:x1] = src
sm = lambda v: np.clip(v, 0, 1) ** 2 * (3 - 2 * np.clip(v, 0, 1))
mk = np.zeros((h, w), np.float32)
mk[:, x0 - PAD:x1] = sm((xs - (x0 - PAD)) / PAD)[None, :] * sm((np.arange(h) - (y0 - 5)) / 6)[:, None]
im = (f32(im) * (1 - mk[..., None]) + patch * mk[..., None]).astype(np.uint8)
Image.fromarray(im).save(f'{OUT}/m-bbq.webp', quality=82, method=6)

# the other three: their rows of the other pages, cropped above the red label strip (and, for the wings, below the text)
for name, page, box in (('bites', 2, (0, 333, 457, 519)), ('wings', 0, (0, 560, 457, 752)), ('frites', 3, (270, 0, 457, 322))):
    Image.open(f'{tmp}/m-{page:03d}.jpg').convert('RGB').crop(box).save(f'{OUT}/m-{name}.webp', quality=82, method=6)
