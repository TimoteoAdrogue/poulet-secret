# The kitchen set, from the client's own reel (poulet-secret-v2 film/land and film/pour, read only): their printed tray
# paper on their pass, the cook in the POULET SECRET tee behind; and their pour and their set-down.
# Run from the repo root: python3 tools/layers/set.py
# Out (docs/assets/burger/): set-ground.webp (the paper, top-down), set-back.webp (the shop's poster wall, out of focus),
# stream-reel.webp (the cheddar stream, pour frames 034-078, keyed), set.json (where each sits in the world, and per
# frame the burger's height above the paper as the cook sets it down).
import json, os, sys, numpy as np, cv2
from PIL import Image
sys.path.insert(0, os.path.dirname(__file__))
import cam

FILM = os.path.expanduser('~/Documents/PROJECTS/poulet-secret-v2/docs/assets/film/')
OUT = 'docs/assets/burger'
rd = lambda f: np.asarray(Image.open(FILM + f + '.webp').convert('RGB')).astype(np.float32)
hsv = lambda im: cv2.cvtColor(np.clip(im, 0, 255).astype(np.uint8), cv2.COLOR_RGB2HSV).astype(np.float32)
def to_lab(x): return cv2.cvtColor(np.clip(x, 0, 255).astype(np.uint8), cv2.COLOR_RGB2LAB).astype(np.float32)

# the reel's camera, in land/d/030's pixels: level, its horizon at row 321.75, f = 687 px; 3.4 cm above the paper (.307
# units), 2.34 units in front of the burger. Measured on the paper: two round badges (aspect .19 at row 482, .15 at 453 in
# frame 003, which is 030 zoomed by 1/.947), the burger's base row and its width (1.04 units, our bun)
RF, RCX, RCY, RH, RZ = 687., 360., 321.75, .307, 2.34
def reel_px(X, Y, Z):
    t = RZ - Z
    return RCX + RF * X / t, RCY - RF * (Y - RH) / t

# ---------------------------------------------------------------- the clean pass (in 030's frame)
def paper_rows(im):
    h = hsv(im); p = (h[..., 2] > 150) & (h[..., 1] < 95)
    frac = np.concatenate([p[:, :140], p[:, 580:]], 1).mean(1)
    rows = np.nonzero(frac[280:680] > .35)[0] + 280
    return rows.min(), rows.max()
def to030(im):
    """the frame zoomed and moved so its paper edges land on 030's (the reel's camera drifts a little)"""
    t, b = paper_rows(im); t0, b0 = P030
    k = (b0 - t0) / (b - t)
    A = np.float32([[k, 0, RCX - RCX * k], [0, k, t0 - t * k]])
    return cv2.warpAffine(im, A, (720, 720), flags=cv2.INTER_CUBIC, borderMode=cv2.BORDER_REFLECT), A

D030 = rd('land/d/030'); P030 = paper_rows(D030)
d003, _ = to030(rd('land/d/003'))  # the burger still in the air: the paper under it is clean
# the burger (and its shadow) above the seam, painted out of 030: it stands in front of the dark tee
h30 = hsv(D030)
burger = (((h30[..., 1] > 70) & (h30[..., 2] > 70) & ((h30[..., 0] < 25) | (h30[..., 0] > 170))) | (h30[..., 2] > 150))
burger[:150] = False; burger[:, :170] = False; burger[:, 580:] = False
burger = cv2.morphologyEx(burger.astype(np.uint8), cv2.MORPH_CLOSE, np.ones((15, 15), np.uint8))
n_, lab_, st_, _ = cv2.connectedComponentsWithStats(burger)
burger = (lab_ == 1 + np.argmax(st_[1:, 4])).astype(np.uint8)
burger = cv2.dilate(burger, np.ones((25, 25), np.uint8)) > 0
# filled row by row with the tee beside it (the median of the columns left and right of the burger), then softened:
# behind the burger there is only the cook's black tee
side_px = np.concatenate([D030[:, 120:175], D030[:, 585:640]], 1)
row_col = np.median(side_px, 1)
fill = np.repeat(cv2.GaussianBlur(row_col.reshape(-1, 1, 3), (0, 0), 6), 720, 1)
# a wide, soft fill: a burger-shaped patch would read as a dark ghost of the burger behind ours
hole = cv2.dilate(burger.astype(np.uint8), np.ones((41, 41), np.uint8))
fm = cv2.GaussianBlur(hole.astype(np.float32), (0, 0), 24)[..., None]
# the tee's own shading carried in from around the hole (a flat fill showed as a dark box behind the burger)
small = cv2.inpaint(cv2.resize(np.clip(D030, 0, 255).astype(np.uint8), None, fx=.5, fy=.5, interpolation=cv2.INTER_AREA),
                    cv2.resize(hole, None, fx=.5, fy=.5, interpolation=cv2.INTER_NEAREST), 12, cv2.INPAINT_TELEA)
fill = .5 * fill + .5 * cv2.GaussianBlur(cv2.resize(small, D030.shape[1::-1], interpolation=cv2.INTER_CUBIC).astype(np.float32), (0, 0), 6)
plate = D030 * (1 - fm) + fill * fm
seam = np.clip((np.arange(720) - (P030[0] - 12)) / 8, 0, 1)[:, None, None]
plate = plate * (1 - seam) + d003 * seam

# the paper takes the light of the client's photo (p08: the same paper, whiter)
P8 = np.asarray(Image.open('docs/assets/img/p08.webp').convert('RGB')).astype(np.float32)
P8a = np.asarray(Image.open('docs/assets/img/p08-cut.webp'))[..., 3]
p8_paper = (np.arange(900)[:, None] > 560) & (cv2.dilate((P8a > 10).astype(np.uint8), np.ones((31, 31), np.uint8)) == 0)
reel_paper = np.zeros((720, 720), bool); reel_paper[P030[0] + 20:P030[1] - 10] = True
rl, pl = to_lab(plate)[reel_paper], to_lab(P8)[p8_paper]
grade = lambda im: cv2.cvtColor(np.clip((to_lab(im) - rl.mean(0)) * (pl.std(0) / rl.std(0)) ** .5 + rl.mean(0) + (pl.mean(0) - rl.mean(0)) * .8, 0, 255).astype(np.uint8), cv2.COLOR_LAB2RGB).astype(np.float32)
paper_g = grade(plate)

# ---------------------------------------------------------------- the backdrop: the shop's own poster wall, out of focus
# (reel land/m/001, the frame before the cook steps in: the wall right of their burger, mirrored once; R3-1). It replaces
# the cook's black tee, which read as black slabs between the layers
ink = np.array([14, 12, 11], np.float32)
BZ, BX, BY, BS = -5.2, (-7.0, 7.0), (-.3, 6.0), 112
bx = np.linspace(*BX, int((BX[1] - BX[0]) * BS)); by = np.linspace(BY[1], BY[0], int((BY[1] - BY[0]) * BS))
BXg, BYg = np.meshgrid(bx, by)
WALL = rd('land/m/001')[0:560, 385:720]                    # right of their burger: posters, the window frame, the bar
WALL = np.concatenate([WALL[:, ::-1], WALL], 1)
WK, WX0 = 70.0, 4.8                                       # 1 reel px = 1/70 unit; the bar's edge (row 520) at y .05
back = cv2.remap(WALL, ((BXg + WX0) * WK).astype(np.float32), (520 - (BYg - .05) * WK).astype(np.float32), cv2.INTER_CUBIC, borderMode=cv2.BORDER_REFLECT)
back = cv2.GaussianBlur(back, (0, 0), 9)                   # further out of focus than the reel had it
lab = to_lab(back)                                         # warm, a stop and a half under the burger
lab[..., 0] *= .55; lab[..., 1] = 128 + (lab[..., 1] - 128) * .5 + 6; lab[..., 2] = 128 + (lab[..., 2] - 128) * .45 + 14
back = cv2.cvtColor(np.clip(lab, 0, 255).astype(np.uint8), cv2.COLOR_LAB2RGB).astype(np.float32)
vigf = lambda X, Y: np.clip(1.3 - np.sqrt((X / 4.2) ** 2 + ((Y - 1.2) / 3.2) ** 2), 0, 1) ** 1.1
# the room's dark is the wall's own foot (warm), not ink: the paper's far edge and the wall's foot fade to the same colour,
# so there is no horizon line, and the low gaps of the stack (which look onto the far paper) stay warm (R3-6)
J = back[(BYg > .05) & (BYg < .6) & (np.abs(BXg) < 2.5)].mean(0)
bot = np.clip((BYg - .02) / .7, 0, 1)[..., None] ** 1.5
vig = vigf(BXg, BYg)[..., None]
back = (back * bot + J * (1 - bot)) * vig + ink * (1 - vig)
back += np.random.default_rng(7).normal(0, 1.2, back.shape[:2])[..., None]  # a little grain: dark gradients band without it
Image.fromarray(np.clip(back, 0, 255).astype(np.uint8)).save(f'{OUT}/set-back.webp', quality=88, method=6)

# ---------------------------------------------------------------- the ground: the paper seen from straight above
GX, GZ, GS = (-5.0, 5.0), (-5.0, 5.0), 112  # world extent, texels per unit (to z 5: a phone's camera sees that far, R3-6)
gx = np.linspace(*GX, int((GX[1] - GX[0]) * GS)); gz = np.linspace(*GZ, int((GZ[1] - GZ[0]) * GS))
X, Z = np.meshgrid(gx, gz)
u, v = reel_px(X, 0 * X, np.minimum(Z, 2.2))  # the reel's paper ends at its counter edge (z ~1.45); past it the fade below is ink
ground = cv2.remap(paper_g, u.astype(np.float32), v.astype(np.float32), cv2.INTER_CUBIC, borderMode=cv2.BORDER_REFLECT)
# near the burger, the client's photo's own paper (sharper, and the very paper of the last frame)
P = np.stack([X, 0 * X, np.minimum(Z, 3.0)], -1)
with np.errstate(all='ignore'): pp = cam.project(P)
pp[~np.isfinite(pp) | (Z[..., None] > 2.9)] = -1e4  # behind the photo's camera
p8 = cv2.remap(P8, pp[..., 0].astype(np.float32), pp[..., 1].astype(np.float32), cv2.INTER_CUBIC)
ok = cv2.remap(cv2.GaussianBlur(p8_paper.astype(np.float32), (0, 0), 14) * (p8_paper > 0), pp[..., 0].astype(np.float32), pp[..., 1].astype(np.float32), cv2.INTER_LINEAR, borderValue=0)
edge = np.clip(np.minimum.reduce([pp[..., 0], 900 - pp[..., 0], 900 - pp[..., 1]]) / 60, 0, 1)
w8 = np.clip(ok * edge * 1.4, 0, 1)[..., None]
ground = ground * (1 - w8) + p8 * w8
# one pool of light on the burger, a smooth round falloff (no knee: a knee drew a line on phones), longer toward the back;
# outside it the room: the wall's warm foot at the back, ink toward the lens
dz = Z + .25
pool = np.exp(-2.1 * ((X / 2.1) ** 2 + (dz / np.where(dz > 0, 2.3, 3.4)) ** 2))[..., None]
far = np.clip((.5 - Z) / 4.0, 0, 1); far = (far * far * (3 - 2 * far))[..., None]
room = ink + (J - ink) * vigf(X, 0 * X)[..., None] * far
ground = ground * pool + room * (1 - pool)
near = np.clip((1.43 - Z) / .98, 0, 1)[..., None] ** 1.5  # the reel's counter edge (z ~1.45) fades out toward the lens
ground = ground * near + ink * (1 - near)
Image.fromarray(np.clip(ground, 0, 255).astype(np.uint8)).save(f'{OUT}/set-ground.webp', quality=82, method=6)

# ---------------------------------------------------------------- the set-down: the burger's height above the paper (frames 004-026)
# (the cook's gloves of these frames were keyed and tried as an overlay; at 1440 the 720 px reel is soft beside the plates
# and the key left loose forearm and shelf patches, so the build keeps their motion, not their pixels)
def bun_bottom(im):
    h = hsv(im); b = (h[..., 0] > 9) & (h[..., 0] < 26) & (h[..., 1] > 100) & (h[..., 2] > 150)
    rows = np.nonzero(b[:P030[1] - 6, 320:410].sum(1) > 25)[0]
    return rows.max(), rows.min()
HF = [f'{i:03d}' for i in range(4, 27, 2)]
lifts = []
land_b = bun_bottom(D030)[0]
ref = cv2.GaussianBlur(D030, (0, 0), 2)
box030 = cv2.dilate(burger.astype(np.uint8), np.ones((9, 9), np.uint8)) > 0  # where 030 has its burger the difference means nothing
for f in HF:
    bb, bt = bun_bottom(to030(rd('land/d/' + f))[0])
    lifts.append(float(land_b - bb))

# ---------------------------------------------------------------- the cheddar stream (pour frames 034-078), keyed
SF = [f'{i:03d}' for i in range(34, 80, 4)]
strips, widths, tops = [], [], []
for f in SF:
    im = rd('pour/d/' + f); h = hsv(im)
    y = (h[..., 0] > 12) & (h[..., 0] < 32) & (h[..., 1] > 120) & (h[..., 2] > 120)
    rows = [r for r in range(0, 300) if y[r, 150:600].sum() >= 2]
    tops.append(min(r for r in range(0, 400) if y[r, 150:600].sum() > 25))  # the cheese on the dome
    cx_ = int(np.median([np.nonzero(y[r, 150:600])[0].mean() + 150 for r in rows if r < tops[-1] - 8]))
    widths.append(np.median([y[r, cx_ - 16:cx_ + 16].sum() for r in range(0, tops[-1] - 8)]))
    strips.append((im, y, cx_))
SH = min(tops) - 6
st = np.zeros((SH, 32 * len(strips), 4), np.uint8)
for i, (im, y, cx_) in enumerate(strips):
    a = cv2.GaussianBlur(y.astype(np.float32), (0, 0), .7)[:SH, cx_ - 16:cx_ + 16]
    st[:, i * 32:(i + 1) * 32] = np.dstack([im[:SH, cx_ - 16:cx_ + 16], a * 255]).clip(0, 255)
Image.fromarray(st).save(f'{OUT}/stream-reel.webp', quality=88, method=6)

json.dump(dict(
    ground=dict(x=GX, z=GZ), back=dict(z=BZ, x=BX, y=BY),
    hands=dict(lift=[round(l * (RZ - .5) / RF, 4) for l in lifts]),
    stream=dict(n=len(SF), w=round(float(np.median(widths)) * RZ / RF, 4), h=round(SH * RZ / RF, 4))),
    open(f'{OUT}/set.json', 'w'), separators=(',', ':'))
print('paper rows', P030, 'hands', len(HF), 'lifts', [round(l) for l in lifts], 
      'stream w px', np.median(widths), 'h', SH)

# check sheet: the set from the reel's own camera, beside frame 030 (it must look like the reel, minus the burger)
yy, xx = np.mgrid[0:720, 0:720].astype(np.float32)
below = yy > RCY + 1
t_ = np.where(below, RF * RH / np.maximum(yy - RCY, 1e-3), 0); Zg = RZ - t_; Xg = (xx - RCX) * t_ / RF
gi = cv2.remap(np.clip(ground, 0, 255).astype(np.float32), ((Xg - GX[0]) * GS).astype(np.float32), ((Zg - GZ[0]) * GS).astype(np.float32), cv2.INTER_LINEAR)
tb = RZ - BZ; Xb = (xx - RCX) * tb / RF; Yb = RH - (yy - RCY) * tb / RF
bi = cv2.remap(back.astype(np.float32), ((Xb - BX[0]) * BS).astype(np.float32), ((BY[1] - Yb) * BS).astype(np.float32), cv2.INTER_LINEAR)
use_g = below & (Zg > -4.4)
view = np.where(use_g[..., None], gi, bi)
Image.fromarray(np.hstack([view, D030]).clip(0, 255).astype(np.uint8)).save('tools/layers/out/set.png')
