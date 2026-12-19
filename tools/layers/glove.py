# The cook's glove (R3-5): one real gloved hand from Pexels 12282853 at 26.0 s (black nitrile, like the client's reel),
# side-on, the index pressing down, the whole hand in frame and the bare forearm leaving the frame's left edge.
# Run from the repo root after eye.py: python3 tools/layers/glove.py
# Out: docs/assets/burger/glove.webp (sharp), glove-blur.webp (the same hand with the blur of its leave), and eye.json's
# "glove" rect (world units, relative to the fingertip, which burger3d.js locks onto the top bun).
# What is done to the frame: the raw patty under the finger taken out (Apple Vision subject matte, minus the patty's pink
# and white), holes filled, the fingertip's outline smoothed, edge colours pulled from the glove's inside (no pink fringe);
# the forearm continued past the frame's edge (its own columns, clamped along the arm) and taken out of focus toward the
# lens; a warm grade; a soft contact shadow under the fingertip. No pixel is generated.
import json, os, subprocess, tempfile, numpy as np, cv2
from PIL import Image

OUT, SRC = 'docs/assets/burger', 'tools/layers/src'
PX = 'review/round-2/dl/12282853/12282853-hd_1920_1080_24fps.mp4'
CUT = f'{SRC}/glove-26.0.png'  # the frame's crop with the Vision matte in alpha (cached: Vision and ffmpeg are slow)
X1, Y1 = 1100, 620             # the crop: the hand and forearm (the frame's left part)
if not os.path.exists(CUT):
    d = tempfile.mkdtemp(); tmp, tmpc = f'{d}/src.png', f'{d}/cut.png'
    subprocess.run(['ffmpeg', '-loglevel', 'error', '-y', '-ss', '26.0', '-i', PX, '-frames:v', '1', tmp], check=True)
    subprocess.run(['swift', 'tools/cutout.swift', tmp, tmpc], check=True)
    Image.open(tmpc).crop((0, 0, X1, Y1)).save(CUT, optimize=True)
c = np.asarray(Image.open(CUT).convert('RGBA')).astype(np.float32)
rgb, al = c[..., :3], c[..., 3] / 255
H, W = al.shape
yy, xx = np.mgrid[0:H, 0:W]
lum = rgb.mean(2)

# ---- the matte: the subject minus the patty (pink and white, in its ellipse); the glove is black, its gloss grey
patty = (((xx - 880) / 300.) ** 2 + ((yy - 615) / 235.) ** 2 < 1) & ((lum > 62) | ((rgb[..., 0] - rgb[..., 2] > 30) & (lum > 40)))
# under the knuckles the meat in the hand's shadow is as dark as the glove: the index finger's outline, and the curled
# fingers' line where they rest on the patty, are drawn by hand there
keep = np.zeros((H, W), np.uint8)
cv2.fillPoly(keep, [np.int32([(0, 0), (W, 0), (W, 452), (1050, 452), (1030, 446), (1000, 436), (960, 428), (925, 431), (905, 438), (930, 480), (946, 520), (950, 552), (942, 576), (918, 588),
                              (890, 583), (870, 563), (853, 532), (828, 500), (790, 468), (745, 440), (0, 440)])], 1)
m = (al > .5).astype(np.uint8)
n, lab, st, _ = cv2.connectedComponentsWithStats(1 - m)                             # the matte's holes on the gloss: filled
m = (m | np.isin(lab, 1 + np.nonzero(st[1:, 4] < 900)[0])).astype(np.uint8) & keep
m = (m > 0) & ~patty & (yy < 598)                                                   # then the meat taken out (incl. under the hand)
m = cv2.morphologyEx(m.astype(np.uint8), cv2.MORPH_OPEN, np.ones((5, 5), np.uint8))
n, lab, st, _ = cv2.connectedComponentsWithStats(m); m = (lab == 1 + np.argmax(st[1:, 4])).astype(np.uint8)
m = cv2.morphologyEx(m, cv2.MORPH_CLOSE, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (5, 5)))
m = (cv2.GaussianBlur(m.astype(np.float32), (0, 0), 2.5) > .5).astype(np.float32)  # a clean fingertip outline
a = cv2.GaussianBlur(m, (0, 0), 1.0) * np.where(yy < 300, np.clip(al * 1.2, 0, 1), 1)  # (the Vision edge on the dark back)
TIP = (int(np.median(xx[(m > .5) & (yy == int(yy[m > .5].max()))])), int(yy[m > .5].max()))  # the fingertip's lowest point
# edge colours from inside the glove (the outline had the patty's pink in it)
inner = cv2.erode(m, np.ones((7, 7), np.uint8))
band = ((cv2.dilate(m, np.ones((5, 5), np.uint8)) > 0) & (inner < .5)).astype(np.uint8)
rgb = cv2.inpaint(np.clip(rgb, 0, 255).astype(np.uint8), band, 6, cv2.INPAINT_TELEA).astype(np.float32)

# ---- the warm grade of the build's plates (the clip is cool, purple-grey); the forearm's skin a little less orange
def warm(x):
    lab_ = cv2.cvtColor(np.clip(x, 0, 255).astype(np.uint8), cv2.COLOR_RGB2LAB).astype(np.float32)
    hl = np.clip((lab_[..., 0] - 15) / 80, 0, 1)
    lab_[..., 1] = 128 + (lab_[..., 1] - 128) * .8 + 3 * hl; lab_[..., 2] = 128 + (lab_[..., 2] - 128) * .8 + 9 * hl
    return cv2.cvtColor(np.clip(lab_, 0, 255).astype(np.uint8), cv2.COLOR_LAB2RGB).astype(np.float32)
rgb = warm(rgb)

# ---- the forearm continued past the frame's left edge (a forearm is a cylinder along its own axis: its edge columns,
# clamped), then out of focus toward the lens: sharp at the glove's cuff, softer down the arm (depth of field)
EXT, PAD, XF = 700, 40, 90
prof = rgb[:, 4:40].mean(1, keepdims=True); profa = a[:, 4:40].mean(1, keepdims=True)
k_ = np.clip(np.arange(XF) / XF, 0, 1)[None, :]                                      # the clamp fades into the real arm
rgb[:, :XF] = prof * (1 - k_[..., None]) + rgb[:, :XF] * k_[..., None]; a[:, :XF] = profa * (1 - k_) + a[:, :XF] * k_
rgb = np.concatenate([np.repeat(prof, EXT, 1), rgb], 1); a = np.concatenate([np.repeat(profa, EXT, 1), a], 1)
rgb = np.concatenate([np.zeros((PAD, rgb.shape[1], 3), np.float32), rgb], 0); a = np.concatenate([np.zeros((PAD, a.shape[1]), np.float32), a], 0)
TIP = (TIP[0] + EXT, TIP[1] + PAD)
H, W = a.shape
CUFF = EXT + 380                                         # where the glove starts on the arm
dof = np.clip((CUFF - np.arange(W)) / 800, 0, 1) ** .8   # 0 at the cuff, 1 far down the arm
pm = rgb * a[..., None]
levels = [(pm, a)] + [(cv2.GaussianBlur(pm, (0, 0), s), cv2.GaussianBlur(a, (0, 0), s)) for s in (3, 7, 14)]
t = dof * (len(levels) - 1); i0 = np.minimum(t.astype(int), len(levels) - 2); f = (t - i0)[None, :]
pm2 = np.zeros_like(pm); a2 = np.zeros_like(a)
for k in range(len(levels) - 1):
    sel = (i0 == k)[None, :]
    pm2 += np.where(sel[..., None], levels[k][0] * (1 - f[..., None]) + levels[k + 1][0] * f[..., None], 0)
    a2 += np.where(sel, levels[k][1] * (1 - f) + levels[k + 1][1] * f, 0)
rgb, a = pm2 / np.maximum(a2[..., None], 1e-4), a2
# and the arm leaves the pool of light: darker and less orange away from the hand, into the room's dark
lab_ = cv2.cvtColor(np.clip(rgb, 0, 255).astype(np.uint8), cv2.COLOR_RGB2LAB).astype(np.float32)
fall = np.clip((CUFF + 60 - np.arange(W)) / 700, 0, 1)[None, :]
lab_[..., 0] *= 1 - .62 * fall ** .9; lab_[..., 1:] = 128 + (lab_[..., 1:] - 128) * (1 - .45 * fall)[..., None]
rgb = cv2.cvtColor(np.clip(lab_, 0, 255).astype(np.uint8), cv2.COLOR_LAB2RGB).astype(np.float32)
# a soft contact shadow under the fingertip, on the crown (light from above: straight down, short and tight)
sh = np.exp(-((np.arange(W)[None, :] - TIP[0]) / 34.) ** 2 - ((np.arange(H)[:, None] - TIP[1] - 4) / 9.) ** 2) * .5
sh *= np.arange(H)[:, None] > TIP[1] - 14
rgb = rgb * a[..., None] / np.maximum(a + sh * (1 - a), 1e-4)[..., None]   # black under the glove's transparent edge
a = a + sh * (1 - a)

def save(rgb_, a_, name, k=.7):
    im = np.dstack([np.clip(rgb_, 0, 255), np.clip(a_ * 255, 0, 255)]).astype(np.uint8)
    im = cv2.resize(im, None, fx=k, fy=k, interpolation=cv2.INTER_AREA)
    Image.fromarray(im).save(f'{OUT}/{name}', quality=88, method=6)
    return im.shape
shape = save(rgb, a, 'glove.webp')
# the leave: the hand's blur as it lifts away up and to the left (a 25 px streak at -35 degrees)
kk = np.zeros((25, 25), np.float32); kk[12] = 1
kk = cv2.warpAffine(kk, cv2.getRotationMatrix2D((12, 12), -35, 1), (25, 25)); kk /= kk.sum()
pb, ab = cv2.filter2D(rgb * a[..., None], -1, kk), cv2.filter2D(a, -1, kk)
save(pb / np.maximum(ab[..., None], 1e-4), ab, 'glove-blur.webp')

# world size: GS units per source px. The patty under this finger is the size of our bun; the hand is drawn smaller than
# that scale (.74): at the true scale its dark mass read three times the bun (round-3 review), and the palm is now a little
# narrower than the crown
GS = .00115
E = json.load(open(f'{OUT}/eye.json'))
E['glove'] = [round(-TIP[0] * GS, 4), round(-(H - TIP[1]) * GS, 4), round(W * GS, 4), round(H * GS, 4)]
json.dump(E, open(f'{OUT}/eye.json', 'w'), separators=(',', ':'))
print('glove', shape[1], 'x', shape[0], 'tip', TIP, 'rect', E['glove'])
