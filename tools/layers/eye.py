# The build's eye-level plates (run from the repo root: python3 tools/layers/eye.py, before build.py).
# While the burger is built the camera stays level with it, so every layer shows a photo taken from that level:
#   fillet, top bun, pickles, heel: one Unsplash shot (8JklXjB2X3w), so they share one light;
#   bacon: the client's own strips, cut from p08 (a folded strip and a curl), laid over each end of the fillet;
#   sauce: the client's own yellow runs, from their reel's landing shot (V2 film/land/m/030).
# burger3d.js projects each plate along z onto its layer's volume (shapes.py) and blends to the p08 plate as the camera cranes.
# Out: docs/assets/burger/eye-<k>.webp + eye.json (each plate's rectangle in world x/y, the rest pose), tools/layers/out/eye.png.
import json, os, sys, subprocess, numpy as np, cv2
from PIL import Image, ImageDraw
sys.path.insert(0, os.path.dirname(__file__))
from shapes import SHAPES, TOP

OUT, SRC = 'docs/assets/burger', 'tools/layers/src'
A_JPG = 'review/round-1/candidates/unsplash/full/crispy-chicken-sandwich-2-8JklXjB2X3w.jpg'
PX = 'review/round-2/dl/12282853/12282853-hd_1920_1080_24fps.mp4'
REEL = os.path.expanduser('~/Documents/PROJECTS/poulet-secret-v2/docs/assets/film/land/m/030.webp')
rd = lambda f: np.asarray(Image.open(f).convert('RGB'))
def poly(shape, pts):
    im = Image.new('L', (shape[1], shape[0])); ImageDraw.Draw(im).polygon([tuple(map(float, p)) for p in pts], fill=255); return np.asarray(im) > 0
def to_lab(x): return cv2.cvtColor(np.clip(x, 0, 255).astype(np.uint8), cv2.COLOR_RGB2LAB).astype(np.float32)
def lab_shift(img, mask, ref_px, k):
    """moves img's colours (statistics over mask) toward the reference pixels in Lab: mean fully, spread by k"""
    s, r = to_lab(img), to_lab(ref_px.reshape(-1, 1, 3)).reshape(-1, 3)
    m, sd = s[mask].mean(0), s[mask].std(0) + 1e-3
    out = (s - m) * (r.std(0) / sd) ** k + m + (r.mean(0) - m) * k
    return cv2.cvtColor(np.clip(out, 0, 255).astype(np.uint8), cv2.COLOR_LAB2RGB)
def smooth1d(v, s): return cv2.GaussianBlur(v.astype(np.float32).reshape(1, -1), (0, 0), s).ravel()

# ---------------------------------------------------------------- photo A and its subject matte (Apple Vision, cached)
A = rd(A_JPG)
cut = f'{SRC}/a-alpha.png'
if not os.path.exists(cut):
    tmp = '/tmp/eye-a-cut.png'; subprocess.run(['swift', 'tools/cutout.swift', A_JPG, tmp], check=True)
    Image.fromarray(np.asarray(Image.open(tmp))[..., 3]).save(cut, optimize=True)
al = np.asarray(Image.open(cut)).astype(np.float32) / 255
H, W = al.shape
yy, xx = np.mgrid[0:H, 0:W]
L = cv2.GaussianBlur(to_lab(A)[..., 0], (0, 0), 1.5)
hsv = cv2.cvtColor(A, cv2.COLOR_RGB2HSV)
green = (hsv[..., 0] > 30) & (hsv[..., 0] < 92) & (hsv[..., 1] > 80)

# the crown's lip: the lower edge of its pale skirt, traced on the photo (the dark gap under it is the shadow on the fillet)
xs = np.arange(W)
LIP = [(326, 540), (345, 556), (380, 561), (450, 557), (550, 556), (650, 556), (750, 554), (850, 552), (950, 551), (1050, 549),
       (1150, 547), (1250, 546), (1330, 545), (1385, 540), (1415, 528)]
lip = smooth1d(np.interp(xs, *zip(*LIP)), 4)

# ---- top bun: the matte above the lip; the toothpick, its ribbon and its hole painted out
dome_top = np.array([(np.nonzero(al[250:600, x] > .5)[0][:1] + 250).tolist()[0] if (al[250:600, x] > .5).any() else 600 for x in xs], float)
g = (xs < 796) | (xs > 846); dome_top = np.interp(xs, xs[g], dome_top[g])
bunT_rgb = cv2.inpaint(A, poly(A.shape, [(798, 248), (846, 248), (850, 284), (794, 284)]).astype(np.uint8), 6, cv2.INPAINT_TELEA)
a_top = np.where((xs[None, :] > 790) & (xs[None, :] < 852), np.clip((yy - dome_top[None, :] + 1) / 2, 0, 1), al) * (yy >= 248)
a_top *= np.clip((lip[None, :] - yy) / 2.5, 0, 1)  # a 2.5 px feather on the lip, as the lens draws it

# ---- fillet: from just under the lip (its top is in the bun's shadow) down to the pickles and lettuce; the lower edge
# falls into its own shadow, as a fillet's underside does
BOT = [(222, 790), (300, 800), (360, 812), (450, 850), (560, 872), (700, 878), (820, 872), (920, 858), (1010, 842), (1100, 824),
       (1200, 804), (1300, 782), (1380, 750), (1440, 730)]
bot = smooth1d(np.interp(xs, *zip(*BOT)), 10)
ftop = lip + 30  # below the white sauce on its top (the client's sauce is yellow, and comes in step 03)
a_fil = al * np.clip((yy - ftop[None, :]) / 4, 0, 1) * np.clip((bot[None, :] - yy) / 6, 0, 1)
a_fil *= ~(cv2.dilate(green.astype(np.uint8), np.ones((5, 5), np.uint8)) > 0)
a_fil = cv2.GaussianBlur(a_fil.astype(np.float32), (0, 0), .8)
shade = np.clip((yy - (bot[None, :] - 70)) / 70, 0, 1) * .5 + np.clip((ftop[None, :] + 16 - yy) / 16, 0, 1) * .3
fil_rgb = (A * (1 - shade[..., None])).astype(np.uint8)

# ---- pickles: four slices edge-on, the lettuce frill stripped
pk = poly(A.shape, [(545, 880), (700, 872), (860, 868), (985, 885), (990, 960), (960, 1010), (900, 1040), (800, 1062), (700, 1062), (620, 1030), (560, 990), (545, 930)])
leaf = (hsv[..., 0] > 36) & (hsv[..., 0] < 92) & (hsv[..., 1] > 90)
pk &= ~(cv2.dilate(leaf.astype(np.uint8), np.ones((5, 5), np.uint8)) > 0)
pk = cv2.morphologyEx(pk.astype(np.uint8), cv2.MORPH_OPEN, np.ones((7, 7), np.uint8))
n, lab, st, _ = cv2.connectedComponentsWithStats(pk); pk = (lab == 1 + np.argmax(st[1:, 4])).astype(np.float32)
a_pk = cv2.GaussianBlur(pk, (0, 0), 1.1)

# ---- heel: the photo's own, with the sauce, lettuce and pickles on its left painted out by its clean right side
# (column by column, so the toasted rim and the bottom crust line up), Poisson-blended in
RIM = [(372, 1012), (450, 1031), (600, 1046), (750, 1052), (900, 1053), (1000, 1049), (1100, 1043), (1200, 1037), (1300, 1029),
       (1360, 1018), (1400, 1004)]
rim = smooth1d(np.interp(xs, *zip(*RIM)), 6)
hb = np.array([(np.nonzero(al[1000:1300, x] > .5)[0][-1:] + 1000).tolist()[0] if (al[1000:1300, x] > .5).any() else 1000 for x in xs], float)
hb = smooth1d(hb, 2)
SAUCE = [(366, 1000), (480, 996), (700, 996), (900, 1000), (1004, 1030), (1006, 1100), (950, 1108), (880, 1124), (820, 1140),
         (760, 1142), (690, 1140), (656, 1152), (650, 1205), (628, 1232), (560, 1238), (514, 1222), (498, 1170), (470, 1128),
         (430, 1112), (395, 1090), (366, 1060)]  # sauce, lettuce and pickles over the heel's left, traced on the photo
band = (xx >= 366) & (xx < 1006) & (yy > 960) & (yy < 1112)  # sauce and lettuce over the rim, left of the clean side
drip = poly(A.shape, SAUCE) & (yy >= 1100)                      # the long drip
# a tileable strip of the clean side (x 1010-1290), in rim-to-bottom coordinates, its ends crossfaded; the dirty area takes
# it column by column, so the toasted rim and the bottom crust line up and no copy seam shows
NT, TW, XF = 320, 240, 40
tn = np.linspace(-.08, 1.0, NT)
strip = np.stack([cv2.remap(A.astype(np.float32), np.full((NT, 1), x, np.float32), (rim[x] + tn * (hb[x] - rim[x])).astype(np.float32).reshape(-1, 1), cv2.INTER_LINEAR)[:, 0] for x in range(1010, 1010 + TW + XF)], 1)
tile = strip[:, XF:].copy(); k = np.linspace(0, 1, XF)[None, :, None]
tile[:, TW - XF:] = strip[:, TW:] * (1 - k) + strip[:, :XF] * k
fillimg = A.astype(np.float32).copy()
for x in range(360, 1060):
    v = np.arange(int(rim[x]) - 6, int(hb[x]) + 2); t = (v - rim[x]) / max(hb[x] - rim[x], 1)
    j = (x - 1010) % TW
    if len(v) < 2: continue
    fillimg[v, x] = cv2.remap(tile, np.full((len(v), 1), j, np.float32), ((t + .08) / 1.08 * (NT - 1)).astype(np.float32).reshape(-1, 1), cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)[:, 0]
dirt = band | drip
fm = cv2.GaussianBlur(cv2.dilate(dirt.astype(np.uint8), np.ones((17, 17), np.uint8)).astype(np.float32), (0, 0), 7)
fm = np.where(dirt, 1, fm)[..., None] * (xx < 1060)[..., None]
heel = np.clip(A * (1 - fm) + fillimg * fm, 0, 255).astype(np.uint8)
hea = al * np.clip((yy - rim[None, :] + 1) / 2.5, 0, 1) * (yy > 960) * (xx > 360)

# ---- bacon: one continuous row of crispy bacon across the fillet (R3-4), from varied real pieces: the client's own two
# ends from p08 (a folded strip and a curl, their cheddar taken off) and two crispy strips from Pexels 12282853 at 72 s
# (no hands), graded to the client's bacon. Each piece varies in scale (.95-1.35), rotation and side, so no stamp repeats;
# they overlap and shade each other, so the row reads as one layer. Split in two plates (the p08 volumes left and right)
P8 = rd('docs/assets/img/p08.webp').astype(np.float32)
vb = np.asarray(Image.open('tools/layers/out/vis-bacon.png').convert('L')) > 0
def fill_clean(m, close=5):
    m = cv2.morphologyEx(m.astype(np.uint8), cv2.MORPH_OPEN, np.ones((3, 3), np.uint8))
    n, lab, st, _ = cv2.connectedComponentsWithStats(m); m = (lab == 1 + np.argmax(st[1:, 4])).astype(np.uint8)
    m = cv2.morphologyEx(m, cv2.MORPH_CLOSE, np.ones((close, close), np.uint8))
    ff = m.copy(); cv2.floodFill(ff, np.zeros((m.shape[0] + 2, m.shape[1] + 2), np.uint8), (0, 0), 1)
    m = ((m | (1 - ff)) > 0).astype(np.float32)                       # holes filled
    return (cv2.GaussianBlur(m, (0, 0), 2.2) > .5).astype(np.float32)  # the low-res mask's stair steps rounded
def p8piece(x0, y0, x1, y1, keep):
    rgb = P8[y0:y1, x0:x1].copy(); h_ = cv2.cvtColor(rgb.astype(np.uint8), cv2.COLOR_RGB2HSV).astype(np.float32)
    ched = (h_[..., 0] > 13) & (h_[..., 1] > 130) & (h_[..., 2] > 140)   # their cheddar, touching the bacon
    m = vb[y0:y1, x0:x1] & poly((y1 - y0, x1 - x0), [(x - x0, y - y0) for x, y in keep]) & ~(cv2.dilate(ched.astype(np.uint8), np.ones((5, 5), np.uint8)) > 0)
    return rgb, cv2.GaussianBlur(cv2.erode(fill_clean(m), np.ones((3, 3), np.uint8)), (0, 0), .7)
fold = p8piece(205, 500, 365, 615, [(226, 540), (290, 500), (330, 520), (348, 548), (336, 588), (300, 612), (245, 612), (228, 585)])
curl = p8piece(745, 515, 830, 640, [(752, 528), (800, 515), (830, 560), (830, 628), (770, 632), (750, 600)])
F72 = f'{SRC}/px-72-bacon.png'   # (cached crop of the clip's frame at 72 s)
if not os.path.exists(F72):
    subprocess.run(['ffmpeg', '-loglevel', 'error', '-y', '-ss', '72', '-i', PX, '-frames:v', '1', '-vf', 'crop=400:200:1480:440', F72], check=True)
F72 = rd(F72).astype(np.float32)
bref = P8[vb & (cv2.erode(vb.astype(np.uint8), np.ones((5, 5), np.uint8)) > 0)]
def strip(pts, pad=6):
    pts = [(x - 1480, y - 440) for x, y in pts]
    xs_, ys_ = zip(*pts); x0, y0, x1, y1 = min(xs_) - pad, min(ys_) - pad, max(xs_) + pad, max(ys_) + pad
    rgb = F72[y0:y1, x0:x1].copy()
    m = fill_clean(poly(rgb.shape, [(x - x0, y - y0) for x, y in pts]) & ((rgb[..., 0] - rgb[..., 1]) > 38), 9)  # bacon is red, the griddle brown
    s_, r_ = to_lab(rgb), to_lab(bref.reshape(-1, 1, 3)).reshape(-1, 3); mm = m > .5
    mu, sd = s_[mm].mean(0), s_[mm].std(0) + 1e-3
    rgb = cv2.cvtColor(np.clip((s_ - mu) * (r_.std(0) / sd) ** .6 + mu + (r_.mean(0) - mu) * .75, 0, 255).astype(np.uint8), cv2.COLOR_LAB2RGB).astype(np.float32)
    rgb = cv2.resize(rgb, None, fx=.7, fy=.7, interpolation=cv2.INTER_AREA); m = cv2.resize(m, None, fx=.7, fy=.7, interpolation=cv2.INTER_AREA)
    return rgb, cv2.GaussianBlur(cv2.erode(m, np.ones((3, 3), np.uint8)), (0, 0), .7)
sA = strip([(1500, 500), (1545, 487), (1605, 475), (1660, 467), (1705, 465), (1750, 475), (1765, 495), (1755, 525), (1705, 530), (1640, 555), (1580, 565), (1530, 555), (1500, 530)])
sB = strip([(1660, 545), (1730, 540), (1780, 537), (1830, 540), (1852, 545), (1850, 560), (1820, 590), (1770, 610), (1720, 620), (1670, 615), (1640, 590)])
def place(canvas, alpha, pc, x, y, s, rot=0, flip=False, tone=1.):
    rgb, a = pc
    if flip: rgb, a = rgb[:, ::-1], a[:, ::-1]
    M = cv2.getRotationMatrix2D((rgb.shape[1] / 2, rgb.shape[0] / 2), rot, s); M[:, 2] += [x - rgb.shape[1] / 2, y - rgb.shape[0] / 2]
    r = cv2.warpAffine(np.ascontiguousarray(rgb), M, canvas.shape[1::-1], flags=cv2.INTER_LANCZOS4) * tone
    aa = cv2.warpAffine(np.ascontiguousarray(a), M, canvas.shape[1::-1], flags=cv2.INTER_LINEAR)[..., None]
    sh = cv2.GaussianBlur(cv2.warpAffine(aa[..., 0], np.float32([[1, 0, 0], [0, 1, 5]]), canvas.shape[1::-1]), (0, 0), 4)[..., None] * alpha[..., None]
    canvas[:] = canvas * (1 - .35 * sh * (1 - aa))                   # each piece shades the ones it lies on
    canvas[:] = canvas * (1 - aa) + r * aa; alpha[:] = alpha + aa[..., 0] * (1 - alpha)
ROW = [  # back to front: (piece, x, y, scale, rotation, mirrored, tone) on a 1400 px row (1.16 units). As in the client's
    # photo, the folded strip sticks out at the left end and the curl at the right; strips carry the row between them, a
    # continuous back band (under the crown) and a front band whose lower edge droops over the fillet
    (sA, 300, 205, 1.3, 3, False, .86), (sB, 520, 200, 1.35, -4, True, .88), (sA, 760, 205, 1.3, -2, False, .85), (sB, 990, 200, 1.35, 5, False, .88),
    (sA, 1150, 208, 1.15, -6, True, .86),
    (sB, 420, 232, 1.2, 2, False, 1.), (sA, 650, 236, 1.25, -3, True, 1.), (sB, 880, 234, 1.2, 4, True, .97), (sA, 1065, 236, 1.1, -4, False, 1.),
    (fold, 150, 222, 1.35, 6, False, 1.), (curl, 1238, 228, 1.0, -12, False, 1.)]
row = np.zeros((300, 1400, 3), np.float32); row_a = np.zeros((300, 1400), np.float32)
for pc, x, y, s_, rot, fl, tone in ROW: place(row, row_a, pc, x, y, s_, rot, fl, tone)
ys_, xs_ = np.nonzero(row_a > .02); ry0, ry1, rx0, rx1 = ys_.min(), ys_.max() + 1, xs_.min(), xs_.max() + 1
row, row_a = np.clip(row[ry0:ry1, rx0:rx1], 0, 255).astype(np.uint8), row_a[ry0:ry1, rx0:rx1]
RW, RX0, MID = 1.16 * (rx1 - rx0) / 1400, -.58 + 1.16 * rx0 / 1400, (rx1 - rx0) // 2  # the row's width and left edge in world x
bacL = (row[:, :MID + 8], row_a[:, :MID + 8]); bacR = (row[:, MID - 8:], row_a[:, MID - 8:])  # 16 px overlap: no seam

# ---- sauce: the client's yellow runs, from under their bun down their fillet (reel landing shot, cook gone: frame 030)
R0 = rd(REEL); rh = cv2.cvtColor(R0, cv2.COLOR_RGB2HSV).astype(np.float32)
region = poly(R0.shape, [(150, 640), (585, 640), (585, 790), (150, 790)])
yel = region & (rh[..., 0] * 2 > 30) & (rh[..., 0] * 2 < 62) & (rh[..., 1] > 105) & (rh[..., 2] > 110)
yel = cv2.morphologyEx(yel.astype(np.uint8), cv2.MORPH_CLOSE, np.ones((3, 3), np.uint8))
n, lab, st, _ = cv2.connectedComponentsWithStats(yel); yel = np.isin(lab, 1 + np.nonzero(st[1:, 4] > 40)[0]).astype(np.float32)
sau = cv2.resize(R0, None, fx=2, fy=2, interpolation=cv2.INTER_LANCZOS4)
sau = cv2.addWeighted(sau, 1.35, cv2.GaussianBlur(sau, (0, 0), 1.4), -.35, 0)  # the reel is soft: a little crispening at 2x
hole = (cv2.morphologyEx(yel.astype(np.uint8), cv2.MORPH_CLOSE, np.ones((13, 13), np.uint8)) > 0) & (yel < .5)  # dark gaps inside a run
yel = np.maximum(yel, hole.astype(np.float32))
sau = cv2.inpaint(sau, cv2.resize(cv2.dilate(hole.astype(np.uint8), np.ones((3, 3), np.uint8)), None, fx=2, fy=2, interpolation=cv2.INTER_NEAREST), 5, cv2.INPAINT_TELEA)
sa = cv2.GaussianBlur(cv2.resize(yel, None, fx=2, fy=2, interpolation=cv2.INTER_LINEAR), (0, 0), 1.0)
ys_, xs2 = np.nonzero(sa > .05); sx0, sx1, sy0, sy1 = xs2.min(), xs2.max() + 1, ys_.min(), ys_.max() + 1
sauce = (sau[sy0:sy1, sx0:sx1], sa[sy0:sy1, sx0:sx1])
# the arrival time of the sauce: how far down its run each pixel is, from the run's top (the reveal grows each run downward)
st_ = sauce[1] > .05; top = np.array([np.nonzero(st_[:, x])[0][0] if st_[:, x].any() else 0 for x in range(st_.shape[1])])
top = cv2.erode(top.astype(np.float32).reshape(1, -1), np.ones((1, 9))).ravel()
arr = np.clip((np.arange(st_.shape[0])[:, None] - top[None, :]) / 150, 0, 1)

def crop(rgb, a, thr=.02):
    ys, xs_ = np.nonzero(a > thr); y0, y1, x0, x1 = ys.min(), ys.max() + 1, xs_.min(), xs_.max() + 1
    return rgb[y0:y1, x0:x1], a[y0:y1, x0:x1]
TOPY = TOP + .006  # the crown's lip just above its volume's flat underside, so that underside never shows a texel
PL = {'bunT': crop(bunT_rgb, a_top), 'chicken': crop(fil_rgb, a_fil), 'pickle': crop(A, a_pk), 'bun': crop(heel, hea),
      'baconL': bacL, 'baconR': bacR}
# one grade per plate: halfway (mean and spread, in Lab) to the client's own pixels of that layer in p08, so the eye-level
# plates and the photo they cross-fade into share their light
for k, ref in (('bunT', 'bun'), ('bun', 'bun'), ('chicken', 'chicken'), ('pickle', 'pickle')):
    r, a = PL[k]; vm = np.asarray(Image.open(f'tools/layers/out/vis-{ref}.png').convert('L')) > 0
    vm = cv2.erode(vm.astype(np.uint8), np.ones((5, 5), np.uint8)) > 0
    PL[k] = (lab_shift(r, a > .5, P8[vm].astype(np.uint8), .5), a)


# ---- the cut edges (R3-3): the plates were cut where the next layer sat in the photo, so they ran ruler-straight. Only alpha
# is taken away (no pixel is invented): the fillet's top and underside get a lumpy breading outline with a darker lip (the
# crust turns away from the lens) and its right end is rounded; the bun faces bow gently, with a toasted lip
rng = np.random.default_rng(3)
def fbm(n, sc):
    o = np.zeros(n)
    for st_, amp in sc: k_ = rng.normal(0, 1, n // st_ + 3); o += amp * np.interp(np.arange(n) / st_, np.arange(len(k_)), k_)
    return o
def recut(rgb, a, side, drop, lip, dark):
    H_ = a.shape[0]; yy_ = np.arange(H_)[:, None]; m = a > .5
    if side == 'top':
        ne = np.where(m.any(0), m.argmax(0), H_) + drop
        keep, d = np.clip((yy_ - ne) / 1.6, 0, 1), yy_ - ne
    else:
        ne = np.where(m.any(0), H_ - 1 - m[::-1].argmax(0), -1) - drop
        keep, d = np.clip((ne - yy_) / 1.6, 0, 1), ne - yy_
    rim = np.clip(1 - d / lip, 0, 1) * (d >= 0)
    return (rgb * (1 - dark * rim[..., None])).clip(0, 255).astype(np.uint8), a * keep
sm = lambda v, s_=1.2: cv2.GaussianBlur(v.reshape(1, -1).astype(np.float32), (0, 0), s_).ravel()
r, a = PL['chicken']; H_, W_ = a.shape
r, a = recut(r, a, 'top', sm(4 + np.abs(fbm(W_, [(90, 7), (28, 4), (7, 1.6)]))), 9, .28)
r, a = recut(r, a, 'bottom', sm(3 + np.abs(fbm(W_, [(80, 5), (24, 3), (6, 1.2)]))), 7, .2)
yy_, xx_ = np.mgrid[0:H_, 0:W_]; cx_, cy_, rx_, ry_ = .842 * W_, .49 * H_, .146 * W_, .49 * H_   # the knife-blade end, rounded
a = a * np.where(xx_ > cx_, np.clip((1 - ((xx_ - cx_) / rx_) ** 2 - ((yy_ - cy_) / ry_) ** 2) * 25, 0, 1), 1)
PL['chicken'] = (r, a)
for k, side in (('bun', 'top'), ('bunT', 'bottom')):
    r, a = PL[k]; W_ = a.shape[1]; xn = (np.arange(W_) - W_ / 2) / (W_ / 2)
    PL[k] = recut(r, a, side, sm(11 * xn ** 2 + np.abs(fbm(W_, [(60, 2.2), (15, 1.0)]))), 6, .22)


# where each plate sits, in world x/y at the layer's rest pose (projected along z): left, bottom, width, and the squash of
# its height (A's burger is chunkier than the client's; a little squash keeps the stack near their proportions)
PLACE = dict(bun=(-.5, -.004, 1.0, .8), pickle=(-.33, .105, .43, .8), chicken=(-.55, .2, 1.19, .84), bunT=(-.452, TOPY, .904, .86),
             baconL=(RX0, .385, RW * (MID + 8) / row.shape[1], .85), baconR=(RX0 + RW * (MID - 8) / row.shape[1], .385, RW * (row.shape[1] - MID + 8) / row.shape[1], .85))
VOL = {'bun': 'bun', 'pickle': 'pickle', 'chicken': 'chicken', 'bunT': 'bunT', 'baconL': 'bacon', 'baconR': 'bacon'}
meta = {}
zz = np.linspace(-.9, .9, 91)
for k, (r, a) in PL.items():
    x0, y0, w, sq = PLACE[k]; h = w * r.shape[0] / r.shape[1] * sq
    meta[k] = [round(x0, 4), round(y0, 4), round(w, 4), round(h, 4)]
    # how much of the plate (alpha > .3) has no volume behind it along z: it would be cut off
    ys_, xs_ = np.nonzero(a[::4, ::4] > .3)
    X = x0 + (xs_ * 4 + .5) / r.shape[1] * w; Y = y0 + h - (ys_ * 4 + .5) / r.shape[0] * h
    fn = SHAPES[VOL[k]][0]
    P = np.stack([np.repeat(X[:, None], len(zz), 1), np.repeat(Y[:, None], len(zz), 1), np.repeat(zz[None, :], len(X), 0)], -1)
    out = (fn(P).min(1) > 0).mean()
    print(f'{k:8s} {r.shape[1]}x{r.shape[0]}  rect {meta[k]}  outside its volume: {out * 100:.1f}%')
    Image.fromarray(np.dstack([r, np.clip(a * 255, 0, 255).astype(np.uint8)])).save(f'{OUT}/eye-{k}.webp', quality=86, method=6)
# the sauce is a card on the fillet's front: its runs start at the fillet's top edge
fx0, fy0, fw, fh = meta['chicken']; sw_ = fw * .5
meta['sauce'] = [round(fx0 + fw * .2, 4), round(fy0 + fh * .98 - sw_ * sauce[0].shape[0] / sauce[0].shape[1], 4), round(sw_, 4), round(sw_ * sauce[0].shape[0] / sauce[0].shape[1], 4)]
sx_, sy_, sw2, sh2 = meta['sauce']; fr_, fa_ = PL['chicken']
jj, ii = np.meshgrid(np.arange(sauce[1].shape[1]), np.arange(sauce[1].shape[0]))
wx, wy = sx_ + (jj + .5) / sauce[1].shape[1] * sw2, sy_ + sh2 - (ii + .5) / sauce[1].shape[0] * sh2
fu, fv = (wx - fx0) / fw * fa_.shape[1], (fy0 + fh - wy) / fh * fa_.shape[0]
on_fil = cv2.remap(cv2.erode(fa_.astype(np.float32), np.ones((9, 9), np.uint8)), fu.astype(np.float32), fv.astype(np.float32), cv2.INTER_LINEAR, borderValue=0)
sauce = (sauce[0], sauce[1] * np.clip(on_fil * 1.5, 0, 1))
# R3-10: the reel's runs read as cheddar (flat, saturated yellow, cut with straight edges), and their top was one straight
# peach strip along the fillet. The strip goes (only the runs that come from under the bun keep their top); the outlines are
# rounded (no straight cut is left) and thinned; the colour goes 35 % less saturated, toward peach; glossy, a little
# translucent (CONFIRM: the sauce's real colour)
sr_, sa_ = sauce[0].astype(np.float32), sauce[1].copy()
runs = cv2.dilate((sa_[30:60] > .5).any(0).astype(np.uint8).reshape(1, -1), np.ones((1, 11), np.uint8)).ravel() > 0
sa_[:30] *= runs[None, :]
sa_ = (cv2.GaussianBlur(cv2.erode((sa_ > .5).astype(np.float32), cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (9, 9))), (0, 0), 6) > .42).astype(np.float32)
sa_ = cv2.GaussianBlur(sa_, (0, 0), .8)
lab = to_lab(sr_); hiL = np.percentile(lab[..., 0][sa_ > .5], 85)
lab[..., 0] = np.minimum(lab[..., 0] * 1.04 + 6, 255); lab[..., 1] = 128 + (lab[..., 1] - 128) * .65 + 5; lab[..., 2] = 128 + (lab[..., 2] - 128) * .65
hi = np.clip((lab[..., 0] - hiL) / max(255 - hiL, 1) * 2.5, 0, 1)[..., None]
sr_ = cv2.cvtColor(np.clip(lab, 0, 255).astype(np.uint8), cv2.COLOR_LAB2RGB).astype(np.float32)
sr_ = 255 - (255 - sr_) * (1 - .45 * hi)        # a gloss on the brightest 15 %
sauce = (sr_.clip(0, 255).astype(np.uint8), sa_ * .85)
Image.fromarray(np.dstack([sauce[0], np.clip(sauce[1] * 255, 0, 255).astype(np.uint8)])).save(f'{OUT}/eye-sauce.webp', quality=88, method=6)
Image.fromarray((arr * 255).astype(np.uint8)).resize((sauce[0].shape[1] // 2, sauce[0].shape[0] // 2), Image.BILINEAR).save(f'{OUT}/eye-sauce-t.png', optimize=True)
old = json.load(open(f'{OUT}/eye.json')) if os.path.exists(f'{OUT}/eye.json') else {}
json.dump({**old, **meta}, open(f'{OUT}/eye.json', 'w'), separators=(',', ':'))   # (glove.py's rect is kept)
print('sauce', sauce[0].shape[1], 'x', sauce[0].shape[0], meta['sauce'])

# check sheet: the closed stack at eye level on ink, every plate at its rectangle (no 3D: a flat stand-in)
S_ = 700; img = np.full((S_, S_, 3), 22, np.float32)
for k in ('bun', 'pickle', 'chicken', 'baconL', 'baconR', 'bunT', 'sauce'):
    r, a = (sauce if k == 'sauce' else PL[k]); x0, y0, w, h = meta[k]
    px0, py0 = int((x0 + .95) / 1.9 * S_), int((1.1 - (y0 + h)) / 1.9 * S_ * 1.0 + 100)
    pw, ph = max(int(w / 1.9 * S_), 1), max(int(h / 1.9 * S_), 1)
    rr = cv2.resize(r.astype(np.float32), (pw, ph), interpolation=cv2.INTER_AREA); aa = cv2.resize(a.astype(np.float32), (pw, ph))[..., None]
    sl = img[py0:py0 + ph, px0:px0 + pw]; sl[:] = sl * (1 - aa[:sl.shape[0], :sl.shape[1]]) + rr[:sl.shape[0], :sl.shape[1]] * aa[:sl.shape[0], :sl.shape[1]]
Image.fromarray(img.astype(np.uint8)).save('tools/layers/out/eye.png')
