# The client's dish photos (source/photos) for the menu board, the Stars and the hero: python3 tools/dishes.py
#  docs/assets/dishes/<name>.webp   the photo as it is (menu board)
#  docs/assets/dishes/cut-*.webp    cut out with Apple Vision (Stars)
#  docs/assets/img/hero-chicken*.webp  the pile behind the logo: their own wings, laid over one another (no other photo)
import glob, os, sys
import cv2, numpy as np
sys.path.insert(0, 'tools')
from burgers import vision, bleed

os.makedirs('docs/assets/dishes', exist_ok=True)
for f in sorted(glob.glob('source/photos/*.jpg')):
    n = os.path.basename(f)[:-4]
    if n.startswith('raclette'): continue
    cv2.imwrite(f'docs/assets/dishes/{n}.webp', cv2.resize(cv2.imread(f), (550, 440), interpolation=cv2.INTER_AREA), [cv2.IMWRITE_WEBP_QUALITY, 80])
im = cv2.imread('source/photos/raclette.jpg'); cv2.imwrite('docs/assets/dishes/raclette.webp', cv2.resize(im, (825, 660), interpolation=cv2.INTER_AREA), [cv2.IMWRITE_WEBP_QUALITY, 80])

def cutout(name, s=2):
    im = cv2.imread(f'source/photos/{name}.jpg'); im = cv2.resize(im, None, fx=s, fy=s, interpolation=cv2.INTER_LANCZOS4)
    im = np.clip(cv2.addWeighted(im, 1.35, cv2.GaussianBlur(im, (0, 0), 1.1 * s), -.35, 0), 0, 255).astype(np.uint8)
    m = vision(im) > 127
    a = cv2.GaussianBlur(cv2.erode(m.astype(np.uint8) * 255, np.ones((5, 5))), (0, 0), 1.1)
    out = np.dstack([bleed(im, m, 4), a]); ys, xs = np.where(a > 8)
    return out[ys.min():ys.max() + 1, xs.min():xs.max() + 1]
# where the photo's own frame cut the tray paper straight, the paper ends in a corner instead (points at 620 px wide)
SNIP = {'bites': [[(-9, 193), (88, 239), (38, 306), (-9, 306)], [(630, 222), (600, 232), (528, 392), (630, 392)]], 'tenders': [[(96, 340), (182, 432), (90, 432)], [(284, 402), (226, 432), (300, 432)]]}
for n in ('bites', 'tenders', 'wings'):
    c = cutout(n)
    for poly in SNIP.get(n, []):
        k = np.full(c.shape[:2], 255, np.uint8); cv2.fillPoly(k, [(np.array(poly) * c.shape[1] / 620).astype(np.int32)], 0, cv2.LINE_AA); c[..., 3] = np.minimum(c[..., 3], cv2.GaussianBlur(k, (0, 0), 1))
    cv2.imwrite(f'docs/assets/dishes/cut-{n}.webp', c, [cv2.IMWRITE_WEBP_QUALITY, 82]); print(n, c.shape[1], c.shape[0])

# the hero pile, 1600 square: the wings laid from back to front, each with its shadow on the ones below
W = 1600; pile = np.full((W, W, 3), (10, 12, 14), np.float32); wings = cutout('wings', 3)
wings = wings[:int(wings.shape[0] * .93)]  # (the paper under them stays out)
hsv = cv2.cvtColor(wings[..., :3], cv2.COLOR_BGR2HSV); pale = cv2.GaussianBlur(((hsv[..., 1] < 120) & (hsv[..., 2] > 150)).astype(np.float32), (0, 0), 9)[..., None]
wings[..., :3] = np.clip(wings[..., :3] * (1 - pale * np.array([.45, .25, .12])), 0, 255)  # (the pale patches would give the repeats away)
def lay(x, y, w, rot=0, flip=False, dim=1.0):
    c = wings[:, ::-1] if flip else wings; k = w / c.shape[1]; d = int(np.hypot(*c.shape[:2]) * k) + 4
    M = cv2.getRotationMatrix2D((c.shape[1] / 2, c.shape[0] / 2), rot, k); M[:, 2] += [d / 2 - c.shape[1] / 2, d / 2 - c.shape[0] / 2]
    pre = c.astype(np.float32); pre[..., :3] *= pre[..., 3:] / 255
    r = cv2.warpAffine(pre, M, (d, d), flags=cv2.INTER_AREA if k < 1 else cv2.INTER_CUBIC); a = r[..., 3:] / 255
    sh = cv2.GaussianBlur(a[..., 0], (0, 0), 26)[..., None] * .75
    x0, y0 = int(x - d / 2), int(y - d / 2); X0, Y0, X1, Y1 = max(x0, 0), max(y0, 0), min(x0 + d, W), min(y0 + d, W)
    s = np.s_[Y0 - y0:Y1 - y0, X0 - x0:X1 - x0]; t = pile[Y0:Y1, X0:X1]
    t[:] = t * (1 - sh[s]); t[:] = t * (1 - a[s]) + np.clip(r[..., :3][s], 0, 255) * dim
for y in range(0, 1700, 330):  # a dim layer at the very back: no hole in the pile
    for x in range(0, 1700, 520): lay(x + (y // 330 % 2) * 260, y, 860, (x * 7 + y) % 50 - 25, (x + y) % 3 == 0, .42)
for a in [(250, 210, 880, -14, False, .62), (900, 150, 900, -8, True, .6), (1420, 260, 900, 12, True, .64),
          (90, 640, 900, 24, True, .78), (800, 560, 1000, 9, False, .76), (1480, 700, 940, -20, False, .8),
          (690, 900, 760, 16, True, .7), (330, 1010, 1000, -6, False, .92), (1130, 930, 1020, 10, True, .95), (60, 1450, 980, 14, True, .96), (1560, 1360, 980, -12, False, .96), (800, 1370, 1180, 0, False, 1.0)]: lay(*a)
pile = np.clip(pile * np.array([.95, 1.03, 1.1]), 0, 255).astype(np.uint8)
for n, s, q in (('hero-chicken', 1500, 60), ('hero-chicken-900', 900, 60)): cv2.imwrite(f'docs/assets/img/{n}.webp', cv2.resize(pile, (s, s), interpolation=cv2.INTER_AREA), [cv2.IMWRITE_WEBP_QUALITY, q])
cv2.imwrite('docs/assets/img/hero-chicken-soft.webp', cv2.resize(cv2.GaussianBlur(pile, (0, 0), 22), (320, 320), interpolation=cv2.INTER_AREA), [cv2.IMWRITE_WEBP_QUALITY, 70])
