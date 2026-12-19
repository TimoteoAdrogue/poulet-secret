# The sauce and the bacon at eye level (R4-4, R4-5), both the client's own, both cards on the fillet's front.
# Run from the repo root after eye.py: python3 tools/layers/toppings.py
# - The sauce as filmed: their reel's pour frame 010 (poulet-secret-v2, read only), the glossy run under the crown and its
#   drip, keyed by hue, its own colour, a soft edge (no alphaTest), the run alone (no satellite), a 4 px soft shadow under it,
#   mapped at the reel crown's scale, its big run on the fillet's front-left third. Out: eye-sauce.webp, eye-sauce-t.png
#   (arrival: top first, drip last), eye.json "sauce".
# - The bacon: two of the client's own rashers cut from p08 (the end photo), traced by hand, the cheddar keyed out, laid
#   overlapping over the fillet's top as one card with their soft shadow on the crust. Out: eye-rasher.webp, eye.json "rasher".
import json, numpy as np, cv2
from PIL import Image
from scipy import ndimage
OUT = 'docs/assets/burger/'
FILM = '/Users/adroguetimoteo/Documents/PROJECTS/poulet-secret-v2/docs/assets/film/pour/d/'
E = json.load(open(OUT + 'eye.json'))

def soft_shadow(a, dy, sigma, k):
    sh = np.zeros_like(a); sh[dy:] = a[:-dy]
    return cv2.GaussianBlur(sh, (0, 0), sigma) * k

def defringe(im, a):
    band = ((a > .02) & (cv2.erode((a > .95).astype(np.uint8), np.ones((5, 5), np.uint8)) == 0)).astype(np.uint8)
    return cv2.inpaint(im, band, 4, cv2.INPAINT_TELEA)

# ------------------------------------------------------------------------------------------------------------ the sauce
im = np.asarray(Image.open(FILM + '010.webp').convert('RGB'))
h = cv2.cvtColor(im, cv2.COLOR_RGB2HSV).astype(np.float32)
yy, xx = np.mgrid[0:720, 0:720]
lip = np.interp(np.arange(720), [180, 200, 260, 350, 450, 500, 520], [236, 252, 260, 262, 258, 250, 240])
a = np.clip((h[..., 0] - 16.5) / 2.5, 0, 1) * np.clip((h[..., 1] - 120) / 40, 0, 1) * np.clip((h[..., 2] - 90) / 40, 0, 1)
a *= (yy > lip[None, :] - 8) & (yy < 440) & (xx > 150) & (xx < 560)
m = cv2.morphologyEx((a > .5).astype(np.uint8), cv2.MORPH_OPEN, np.ones((3, 3), np.uint8))
n, lab, st, _ = cv2.connectedComponentsWithStats(m)
ok = [k for k in range(1, n) if not (st[k, 1] > 330 and st[k, 0] > 230)]   # (the pickle slice on the heel is not sauce)
keep = lab == max(ok, key=lambda k: st[k, 4])                         # the run alone: no satellite blob, no lip wedge
keep = ndimage.binary_fill_holes(cv2.morphologyEx(keep.astype(np.uint8), cv2.MORPH_CLOSE, np.ones((5, 5), np.uint8)))
keep = cv2.GaussianBlur(keep.astype(np.float32), (0, 0), 1.6) > .5
a = cv2.GaussianBlur(keep.astype(np.float32), (0, 0), 1.1)            # a soft edge, like a liquid's
im = defringe(im, a)
sh = soft_shadow(a, 4, 3, .35) * (1 - a)
ys, xs = np.nonzero(a > .02); x0, x1, y0, y1 = xs.min() - 6, xs.max() + 7, ys.min() - 2, ys.max() + 10
rgb = (im * a[..., None]) / np.maximum(a + sh, 1e-4)[..., None]          # the shadow is black: colour only where the sauce is
t = np.dstack([np.clip(rgb, 0, 255).astype(np.uint8), (np.clip(a + sh, 0, 1) * 255).astype(np.uint8)])[y0:y1, x0:x1]
t = cv2.resize(t, None, fx=2, fy=2, interpolation=cv2.INTER_LANCZOS4)  # 720-px reel, drawn ~2x at 1440
Image.fromarray(t).save(OUT + 'eye-sauce.webp', quality=90, method=6, exact=True)
tm = np.clip((yy - ys.min()) / (y1 - ys.min()), 0, 1)[y0:y1, x0:x1]
Image.fromarray(cv2.resize((tm * 255).astype(np.uint8), None, fx=2, fy=2, interpolation=cv2.INTER_LINEAR)).save(OUT + 'eye-sauce-t.png')
bx, by, bw, bh = E['bunT']; k = bw / (502 - 187)
cx = (np.nonzero(a[y0:y1, x0:x1] > .5)[1].mean() + x0)                   # the run's centre of mass, reel px
fx, fw = E['chicken'][0], E['chicken'][2] * .82                          # the fillet as trimmed (eye.py)
E['sauce'] = [round(fx + fw / 3 - (cx - x0) * k, 4), round(E['chicken'][1] + E['chicken'][3] + .006 - (y1 - (ys.min())) * k, 4), round((x1 - x0) * k, 4), round((y1 - y0) * k, 4)]  # its top at the fillet's top edge
# it stays on the fillet (never hanging in the air below it): the fillet's own alpha (eye.py), eroded, in the card's pixels
sx, sy, sw, sh_ = E['sauce']; fx0, fy0, fw0, fh0 = E['chicken']
fa = np.asarray(Image.open(OUT + 'eye-chicken.webp'))[..., 3].astype(np.float32) / 255
fa = cv2.erode(fa, np.ones((7, 7), np.uint8))
jj, ii = np.meshgrid(np.arange(t.shape[1]), np.arange(t.shape[0]))
wx, wy = sx + (jj + .5) / t.shape[1] * sw, sy + sh_ - (ii + .5) / t.shape[0] * sh_
on = cv2.remap(fa, ((wx - fx0) / fw0 * fa.shape[1]).astype(np.float32), ((fy0 + fh0 - wy) / fh0 * fa.shape[0]).astype(np.float32), cv2.INTER_LINEAR, borderValue=0)
t[..., 3] = (t[..., 3] * cv2.GaussianBlur(on, (0, 0), 1.5)).astype(np.uint8)
Image.fromarray(t).save(OUT + 'eye-sauce.webp', quality=90, method=6, exact=True)

# ---------------------------------------------------------------------------------------------------------- the bacon
P8 = np.asarray(Image.open('docs/assets/img/p08.webp').convert('RGB')); h8 = cv2.cvtColor(P8, cv2.COLOR_RGB2HSV)
TRACE = [  # (photo px) the folded rasher between the left drips; the curled one at the right
    [(226, 525), (245, 515), (275, 513), (300, 520), (312, 530), (320, 545), (328, 552), (318, 560), (300, 565), (290, 575), (285, 588),
     (270, 595), (255, 598), (240, 596), (234, 590), (245, 578), (255, 565), (250, 555), (240, 548), (232, 540)],
    [(748, 522), (770, 519), (790, 533), (800, 556), (806, 583), (816, 598), (824, 612), (813, 624), (795, 626), (779, 619), (764, 606),
     (754, 590), (749, 568), (746, 545)]]
pieces = []
for P in TRACE:
    m = np.zeros(P8.shape[:2], np.uint8); cv2.fillPoly(m, [np.int32(P)], 1)
    m &= ~((h8[..., 0] >= 13) & (h8[..., 1] > 140) & (h8[..., 2] > 160))   # no cheddar
    m &= ~((h8[..., 1] < 70) & (h8[..., 2] > 150))                          # no paper
    m = cv2.morphologyEx(m.astype(np.uint8), cv2.MORPH_OPEN, np.ones((3, 3), np.uint8))
    nl, lb, st_, _ = cv2.connectedComponentsWithStats(m); m = lb == 1 + np.argmax(st_[1:, 4])
    m = ndimage.binary_fill_holes(m)
    a = cv2.GaussianBlur(m.astype(np.float32), (0, 0), .9)
    im = defringe(P8, a)
    ys, xs = np.nonzero(a > .02); X0, X1, Y0, Y1 = xs.min() - 2, xs.max() + 3, ys.min() - 2, ys.max() + 3
    pieces.append(cv2.resize(np.dstack([im, (a * 255).astype(np.uint8)])[Y0:Y1, X0:X1], None, fx=1.6, fy=1.6, interpolation=cv2.INTER_LANCZOS4).astype(np.float32) / 255)
# laid on one canvas: the folded one left of centre, the curled one overlapping its right end, turned to lie along the top
A, B = pieces
B = cv2.rotate(B, cv2.ROTATE_90_COUNTERCLOCKWISE)
H = max(A.shape[0], B.shape[0]) + 24; W = A.shape[1] + B.shape[1] - 70
can = np.zeros((H, W, 4), np.float32)
def over(c, p, x, y):
    h_, w_ = p.shape[:2]; d = c[y:y + h_, x:x + w_]; pa = p[..., 3:]
    d[..., :3] = p[..., :3] * pa + d[..., :3] * (1 - pa); d[..., 3:] = pa + d[..., 3:] * (1 - pa)
over(can, B, A.shape[1] - 70, 4); over(can, A, 0, 0)
a = can[..., 3]; sh = soft_shadow(a, 6, 5, .4) * (1 - a)
rgb = can[..., :3] * a[..., None] / np.maximum(a + sh, 1e-4)[..., None]
t = (np.dstack([rgb, np.clip(a + sh, 0, 1)]) * 255).clip(0, 255).astype(np.uint8)
Image.fromarray(t).save(OUT + 'eye-rasher.webp', quality=92, method=6, exact=True)
w = .46; hh = round(w * H / W, 4); fy, fh = E['chicken'][1], E['chicken'][3]
E['rasher'] = [round(fx + fw * .16, 4), round(fy + fh - hh * .62, 4), w, hh]     # over the top edge, left of centre
json.dump(E, open(OUT + 'eye.json', 'w'), separators=(',', ':'))
print('sauce', E['sauce'], 'rasher', t.shape, E['rasher'])
