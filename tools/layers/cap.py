# R4-1 prototype: the cheddar collecting on the crown at eye level, from the client's own reel (pour frames 25-112,
# read only from poulet-secret-v2). Each frame is registered on frame 010 (ECC on the heel and pickles), the cheddar keyed
# by hue (cheddar hue >= 18.5, the brioche <= 16.5), the stream and the old sauce under the lip cut away, holes filled,
# edge colours pulled from inside. The reel crown (x 187-502, y 165-260 in frame 010) maps onto our eye crown rect.
# Out: docs/assets/burger/eye-cap.webp (atlas) and eye.json "cap" = [x, y, w, h, n, cols].
# run from the repo root after eye.py: python3 tools/layers/cap.py
import json, numpy as np, cv2
from PIL import Image
from scipy import ndimage
FILM = '/Users/adroguetimoteo/Documents/PROJECTS/poulet-secret-v2/docs/assets/film/pour/d/'
OUT = 'docs/assets/burger/'
rd = lambda f: np.asarray(Image.open(FILM + '%03d.webp' % f).convert('RGB'))
FR = [25, 33, 41, 49, 57, 65, 73, 81, 88, 95, 103, 112]
COLS, TW, TH = 4, 512, 240
RX0, RY0, RX1, RY1 = 140, 110, 550, 300          # the tile's region in frame 010's pixels
CX0, CX1, CY0, CY1 = 187, 502, 150, 260          # the reel crown in frame 010 (its top taken 15 px high: the cap sits on our flatter crown)
ref = cv2.cvtColor(rd(10), cv2.COLOR_RGB2GRAY).astype(np.float32)
reg = np.zeros(ref.shape, np.uint8); reg[300:440, 190:520] = 1
h10 = cv2.cvtColor(rd(10), cv2.COLOR_RGB2HSV).astype(np.float32)
old = (h10[..., 0] >= 18) & (h10[..., 1] > 140)                    # the sauce already under the crown in 010
lip = np.interp(np.arange(720), [180, 200, 260, 350, 450, 500, 520], [236, 252, 260, 262, 258, 250, 240])
yy, xx = np.mgrid[0:720, 0:720]
def poly(pts):
    m = np.zeros((720, 720), np.uint8); cv2.fillPoly(m, [np.int32(pts)], 1); return m
TRACE = {  # the cap's outline on the registered frames (frame 010's pixels), traced on work/capgrid-*.jpg
    95: [(152, 260), (167, 222), (190, 185), (230, 152), (257, 125), (290, 125), (320, 145), (365, 152), (415, 165), (460, 180), (490, 205), (507, 230), (500, 245), (475, 250), (430, 255), (390, 260), (365, 265), (340, 272), (310, 275), (280, 275), (250, 260), (230, 260), (195, 255), (175, 267), (155, 269)],
    103: [(150, 260), (165, 232), (185, 200), (220, 162), (250, 132), (280, 132), (310, 142), (360, 145), (410, 157), (460, 180), (495, 207), (507, 235), (500, 250), (480, 255), (430, 260), (365, 265), (340, 270), (320, 277), (280, 280), (250, 277), (230, 265), (200, 260), (175, 270), (155, 270)],
    112: [(147, 257), (170, 215), (190, 185), (217, 160), (247, 132), (275, 130), (305, 137), (355, 141), (400, 152), (440, 170), (475, 192), (500, 217), (510, 240), (505, 255), (480, 265), (430, 272), (365, 275), (340, 280), (320, 290), (295, 297), (260, 290), (240, 275), (225, 269), (200, 270), (175, 275), (155, 270)]}
tiles = []
for i, f in enumerate(FR):
    im = rd(f); g = cv2.cvtColor(im, cv2.COLOR_RGB2GRAY).astype(np.float32)
    W = np.eye(2, 3, dtype=np.float32)
    _, W = cv2.findTransformECC(ref, g, W, cv2.MOTION_AFFINE, (cv2.TERM_CRITERIA_EPS | cv2.TERM_CRITERIA_COUNT, 200, 1e-6), reg, 5)
    im = cv2.warpAffine(im, W, (720, 720), flags=cv2.INTER_CUBIC | cv2.WARP_INVERSE_MAP, borderMode=cv2.BORDER_REPLICATE)
    h = cv2.cvtColor(im, cv2.COLOR_RGB2HSV).astype(np.float32)
    a = np.clip((h[..., 0] - 17) / 2.5, 0, 1) * np.clip((h[..., 1] - 120) / 40, 0, 1) * np.clip((h[..., 2] - 100) / 40, 0, 1)
    ov = np.interp(f, [85, 112], [2, 40])
    a *= (yy < lip[None, :] + ov) & (yy > 100)
    a *= ~(old & (yy > lip[None, :] + 1))
    m = cv2.morphologyEx((a > .5).astype(np.uint8), cv2.MORPH_OPEN, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (15, 5)))  # the stream is thin: gone
    if f in TRACE: m |= poly(TRACE[f]) & (h[..., 2] > 70)                                    # the shadow side keys like brioche: traced
    n, lab, st, _ = cv2.connectedComponentsWithStats(m)
    big = 1 + np.argmax(st[1:, 4]); keep = np.isin(lab, [big] + [k for k in range(1, n) if st[k, 4] > 300 and st[k, 2] > 16])
    keep = ndimage.binary_fill_holes(cv2.morphologyEx(keep.astype(np.uint8), cv2.MORPH_CLOSE, np.ones((7, 7), np.uint8)))
    keep = cv2.GaussianBlur(keep.astype(np.float32), (0, 0), 2.2) > .5                # no stair steps
    a = np.where(keep, np.maximum(a, cv2.erode(keep.astype(np.uint8), np.ones((5, 5), np.uint8)).astype(np.float32)), 0)
    a = cv2.GaussianBlur(a.astype(np.float32), (0, 0), .7)
    band = ((a > .02) & (cv2.erode((a > .9).astype(np.uint8), np.ones((5, 5), np.uint8)) == 0)).astype(np.uint8)
    im = cv2.inpaint(im, band, 4, cv2.INPAINT_TELEA)                      # no black or red fringe
    h2 = cv2.cvtColor(im, cv2.COLOR_RGB2HSV)                              # nor the red flecks (sauce, ketchup) on the sheet
    red = ((h2[..., 0] < 9) | (h2[..., 0] > 165)) & (h2[..., 1] > 90) & (a > .02)
    im = cv2.inpaint(im, cv2.dilate(red.astype(np.uint8), np.ones((5, 5), np.uint8)), 5, cv2.INPAINT_TELEA)
    t = np.dstack([im, (a * 255).astype(np.uint8)])[RY0:RY1, RX0:RX1]
    tiles.append(cv2.resize(t, (TW, TH), interpolation=cv2.INTER_CUBIC))
# our crown's outline in tile pixels: the pool keeps to the crown until it sheets over it (frame 95 on)
E0 = json.load(open(OUT + 'eye.json')); bx_, by_, bw_, bh_ = E0['bunT']
cr = np.asarray(Image.open('docs/assets/burger/eye-bunT.webp'))[..., 3].astype(np.float32) / 255
ty_, tx_ = np.mgrid[0:TH, 0:TW].astype(np.float32)
rx_, ry_ = RX0 + (tx_ + .5) / TW * (RX1 - RX0), RY0 + (ty_ + .5) / TH * (RY1 - RY0)
X_, Y_ = bx_ + (rx_ - CX0) / (CX1 - CX0) * bw_, by_ + bh_ - (ry_ - CY0) / (CY1 - CY0) * bh_
crown = cv2.remap(cr, ((X_ - bx_) / bw_ * cr.shape[1]).astype(np.float32), ((by_ + bh_ - Y_) / bh_ * cr.shape[0]).astype(np.float32), cv2.INTER_LINEAR, borderValue=0)
crown = cv2.GaussianBlur(cv2.dilate((crown > .5).astype(np.uint8), np.ones((9, 9), np.uint8)).astype(np.float32), (0, 0), 2)
# the client's p08 cheddar: the reel's is more orange; the cap takes p08's colour (Lab mean, half its spread)
P8 = np.asarray(Image.open('docs/assets/img/p08.webp').convert('RGB'))
vc = np.asarray(Image.open('tools/layers/out/vis-cheese.png').convert('L')) > 0
vc = cv2.erode(vc.astype(np.uint8), np.ones((7, 7), np.uint8)) > 0
lab = lambda x: cv2.cvtColor(x, cv2.COLOR_RGB2LAB).astype(np.float32)
ref_lab = lab(P8[vc].reshape(-1, 1, 3)).reshape(-1, 3)
for i, t in enumerate(tiles):
    g = 0 if FR[i] < 95 else {95: 15, 103: 31, 112: 0}[FR[i]]       # the sheet is let past the crown edge step by step (112 unclipped)
    if FR[i] < 112:
        k = crown if not g else cv2.GaussianBlur(cv2.dilate((crown > .5).astype(np.uint8), np.ones((g, g), np.uint8)).astype(np.float32), (0, 0), 2)
        t[..., 3] = (t[..., 3] * k).astype(np.uint8)
    # the clip leaves thin slivers where the reel's pool runs past our crown's slope: they read as spikes on the rim (R4-1)
    o = cv2.morphologyEx((t[..., 3] > 128).astype(np.uint8), cv2.MORPH_OPEN, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (11, 11)))
    t[..., 3] = np.minimum(t[..., 3], cv2.GaussianBlur(o.astype(np.float32) * 255, (0, 0), 1.5)).astype(np.uint8)
    m = t[..., 3] > 128; L = lab(np.ascontiguousarray(t[..., :3])); mu, sd = L[m].mean(0), L[m].std(0) + 1e-3
    L = (L - mu) * (ref_lab.std(0) / sd) ** .5 + ref_lab.mean(0)
    t[..., :3] = cv2.cvtColor(np.clip(L, 0, 255).astype(np.uint8), cv2.COLOR_LAB2RGB)
rows = -(-len(FR) // COLS)
atlas = np.zeros((rows * TH, COLS * TW, 4), np.uint8)
for i, t in enumerate(tiles): atlas[(i // COLS) * TH:(i // COLS + 1) * TH, (i % COLS) * TW:(i % COLS + 1) * TW] = t
# a touch of crispness: the reel is soft at this scale
rgb = atlas[..., :3].astype(np.float32); rgb = np.clip(rgb * 1.3 - cv2.GaussianBlur(rgb, (0, 0), 1.2) * .3, 0, 255)
atlas[..., :3] = rgb.astype(np.uint8)
Image.fromarray(atlas).save(OUT + 'eye-cap.webp', quality=88, method=6)
E = json.load(open(OUT + 'eye.json')); bx, by, bw, bh = E['bunT']
sx, sy = bw / (CX1 - CX0), bh / (CY1 - CY0)
E['cap'] = [round(bx + (RX0 - CX0) * sx, 4), round(by + bh - (RY1 - CY0) * sy, 4), round((RX1 - RX0) * sx, 4), round((RY1 - RY0) * sy, 4), len(FR), COLS]
json.dump(E, open(OUT + 'eye.json', 'w'), separators=(',', ':'))
Image.fromarray(np.vstack([np.hstack([np.dstack([t[..., :3] * (t[..., 3:] / 255.) + 40 * (1 - t[..., 3:] / 255.)]).astype(np.uint8) for t in tiles[r * 4:r * 4 + 4]]) for r in range(rows)])).save('tools/layers/out/cap-tiles.jpg', quality=85)
print('cap', E['cap'], atlas.shape)
