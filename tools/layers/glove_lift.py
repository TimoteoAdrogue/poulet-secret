# The glove's real lift-off (R4-7): Pexels 12282853 at 26 s + 1/24 ... 8/24 (24 fps), the index leaving the crown and the
# hand rising with the clip's own motion blur. Same crop, forearm extension, depth of field and grade as glove.py, so every
# frame shares glove.webp's canvas and fingertip anchor (the camera is static). No contact shadow: the finger is off.
# Cleaned: the arm's top edge filled row-wise (no nicks), the patty's glint at the fingertip taken out.
# Frame 0 (the hand on the crown, with a soft contact shadow) is glove.webp, cut the same way from 26 s + 1/24 (round 3's,
# from 26.0 s, had a straight cut along the curled fingers and the patty's glint on the fingertip).
# Run from the repo root after glove.py (it sets the rect): python3 tools/layers/glove_lift.py. Out: docs/assets/burger/
# glove.webp, glove-lv1..8.webp
# (the hand crops with their Apple Vision matte are cached in tools/layers/src/lv/, lossless: Vision and ffmpeg are slow).
import json, os, subprocess, tempfile, numpy as np, cv2
from scipy import ndimage
from PIL import Image
OUT, SRC = 'docs/assets/burger', 'tools/layers/src/lv'
PX = 'review/round-2/dl/12282853/12282853-hd_1920_1080_24fps.mp4'
X1, Y1, EXT, PAD, XF = 1100, 620, 700, 40, 90
CUFF = EXT + 380
os.makedirs(SRC, exist_ok=True)

def warm(x):
    l = cv2.cvtColor(np.clip(x, 0, 255).astype(np.uint8), cv2.COLOR_RGB2LAB).astype(np.float32)
    hl = np.clip((l[..., 0] - 15) / 80, 0, 1)
    l[..., 1] = 128 + (l[..., 1] - 128) * .8 + 3 * hl; l[..., 2] = 128 + (l[..., 2] - 128) * .8 + 9 * hl
    return cv2.cvtColor(np.clip(l, 0, 255).astype(np.uint8), cv2.COLOR_LAB2RGB).astype(np.float32)

for i in range(0, 9):
    # (0: the hand on the crown, glove.webp, with its contact shadow. The 26.0 s frame's curled fingers rest in the patty's
    # shadow, as dark as the glove: they cut badly. The next frame, 1/24 s later, is the same hand still on the crown)
    j = max(i, 1)
    kc = f'{SRC}/kc{j}.webp'
    if not os.path.exists(kc):
        d = tempfile.mkdtemp(); f, k_, c_ = f'{d}/f.png', f'{d}/k.png', f'{d}/c.png'
        subprocess.run(['ffmpeg', '-loglevel', 'error', '-y', '-ss', f'{26 + j / 24:.4f}', '-i', PX, '-frames:v', '1', f], check=True)
        # Vision on the hand's crop only (on the full frame it picks the patty from frame 4 on)
        Image.open(f).crop((0, 0, 1100, 600 if j <= 3 else 560)).save(k_)
        subprocess.run(['swift', 'tools/cutout.swift', k_, c_], check=True)
        Image.open(c_).save(kc, lossless=True)
    k = np.asarray(Image.open(kc).convert('RGBA')).astype(np.float32); c = np.zeros((Y1, X1, 4), np.float32); c[:len(k)] = k
    rgb, al = c[..., :3], c[..., 3] / 255
    H, W = al.shape; yy, xx = np.mgrid[0:H, 0:W]; lum = rgb.mean(2)
    patty = (yy > 400) & (xx > 560) & ((lum > 62) | ((rgb[..., 0] - rgb[..., 2] > 30) & (lum > 40))) & ~((rgb[..., 0] > 150) & (xx < 400))
    m = (al > .5).astype(np.uint8)
    n, lab, st, _ = cv2.connectedComponentsWithStats(1 - m)
    m = (m | np.isin(lab, 1 + np.nonzero(st[1:, 4] < 900)[0])).astype(np.uint8)
    m = ((m > 0) & ~patty & (yy < 598)).astype(np.uint8)
    arm = cv2.morphologyEx(m, cv2.MORPH_CLOSE, np.ones((31, 1), np.uint8))       # the streaky matte on the moving forearm
    m[:, :420] = arm[:, :420]
    # the arm's top edge, filled row-wise: each column's top no lower than the smooth line over its neighbours (no nicks)
    top = np.where(m[:, :460].any(0), m[:, :460].argmax(0), H).astype(np.float32)
    top_s = cv2.erode(top.reshape(1, -1), np.ones((1, 41))).ravel()              # the edge's upper envelope over 41 px
    top_s = cv2.GaussianBlur(top_s.reshape(1, -1), (0, 0), 6).ravel()
    bot = np.where(m[:, :460].any(0), H - 1 - m[::-1, :460].argmax(0), 0)
    fill = (yy[:, :460] >= np.minimum(top, top_s)[None, :]) & (yy[:, :460] <= bot[None, :])
    m0 = m.copy(); m[:, :460] |= fill.astype(np.uint8)
    m = cv2.morphologyEx(m, cv2.MORPH_OPEN, np.ones((5, 5), np.uint8))
    n, lab, st, _ = cv2.connectedComponentsWithStats(m); m = (lab == 1 + np.argmax(st[1:, 4])).astype(np.uint8)
    m = cv2.morphologyEx(m, cv2.MORPH_CLOSE, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (5, 5)))
    m = (cv2.GaussianBlur(m.astype(np.float32), (0, 0), 2.5) > .5).astype(np.uint8)
    # the gaps between the fingers where the patty showed through are small holes: filled (they read as white specks)
    n, lab, st, _ = cv2.connectedComponentsWithStats(1 - m)
    m = (m | np.isin(lab, 1 + np.nonzero(st[1:, 4] < 2500)[0])).astype(np.float32)
    # the moving fingers are blurred in the clip: their matte edge is softened to match (more on the later, faster frames)
    a = cv2.GaussianBlur(m, (0, 0), 1.0 + .25 * j) * np.where((yy < 300) & (xx >= 420), np.clip(al * 1.2, 0, 1), 1)
    inner = cv2.erode(m, np.ones((7, 7), np.uint8))
    band = ((cv2.dilate(m, np.ones((5, 5), np.uint8)) > 0) & (inner < .5)).astype(np.uint8)
    # the fingertip (the hand's lowest point right of the wrist): the patty's colour within 12 px of it is a glint, not glove
    ys_, xs_ = np.nonzero(m[:, 420:] > .5); ty, tx = ys_.max(), xs_[ys_ == ys_.max()].mean() + 420
    glint = ((yy - ty) ** 2 + (xx - tx) ** 2 < 144) & ((lum > 55) | (rgb[..., 0] - rgb[..., 2] > 25))
    band |= glint.astype(np.uint8)
    # and every bright or patty-coloured pixel on the hand (glints off the patty, the specks between the fingers), and what
    # the arm's fill added: all of it takes the glove's own colour from around it
    band |= ((m > .5) & (xx >= 420) & ((lum > 105) | ((rgb[..., 0] - rgb[..., 2] > 40) & (lum > 55)))).astype(np.uint8)
    band |= ((m > .5) & (m0 == 0) & (xx < 460)).astype(np.uint8)
    # (on the bare forearm, anything much darker than the skin around it is the clip's background caught in the matte)
    rg = np.clip(rgb[..., 0] - rgb[..., 1] + 128, 0, 255).astype(np.uint8)
    band |= ((m > .5) & (xx < 360) & ((lum < cv2.medianBlur(np.clip(lum, 0, 255).astype(np.uint8), 31) - 22) |
             (rg > cv2.medianBlur(rg, 31).astype(np.float32) + 14))).astype(np.uint8)
    # (filled from the glove's inside only: the clip's background behind the arm never bleeds in)
    known = (m > .5) & (cv2.dilate(band, np.ones((3, 3), np.uint8)) == 0)
    iy, ix = ndimage.distance_transform_edt(~known, return_distances=False, return_indices=True)
    rgb = rgb[iy, ix]; rgb = np.where(known[..., None], rgb, cv2.GaussianBlur(rgb, (0, 0), 2))
    rgb = warm(rgb)
    prof = rgb[:, 4:40].mean(1, keepdims=True); profa = a[:, 4:40].mean(1, keepdims=True)
    k_ = np.clip(np.arange(XF) / XF, 0, 1)[None, :]
    rgb[:, :XF] = prof * (1 - k_[..., None]) + rgb[:, :XF] * k_[..., None]; a[:, :XF] = profa * (1 - k_) + a[:, :XF] * k_
    rgb = np.concatenate([np.repeat(prof, EXT, 1), rgb], 1); a = np.concatenate([np.repeat(profa, EXT, 1), a], 1)
    rgb = np.concatenate([np.zeros((PAD, rgb.shape[1], 3), np.float32), rgb], 0); a = np.concatenate([np.zeros((PAD, a.shape[1]), np.float32), a], 0)
    H, W = a.shape
    dof = np.clip((CUFF - np.arange(W)) / 800, 0, 1) ** .8
    pm = rgb * a[..., None]
    lv = [(pm, a)] + [(cv2.GaussianBlur(pm, (0, 0), s), cv2.GaussianBlur(a, (0, 0), s)) for s in (3, 7, 14)]
    t = dof * (len(lv) - 1); i0 = np.minimum(t.astype(int), len(lv) - 2); f = (t - i0)[None, :]
    pm2 = np.zeros_like(pm); a2 = np.zeros_like(a)
    for k in range(len(lv) - 1):
        sel = (i0 == k)[None, :]
        pm2 += np.where(sel[..., None], lv[k][0] * (1 - f[..., None]) + lv[k + 1][0] * f[..., None], 0)
        a2 += np.where(sel, lv[k][1] * (1 - f) + lv[k + 1][1] * f, 0)
    rgb, a = pm2 / np.maximum(a2[..., None], 1e-4), a2
    l = cv2.cvtColor(np.clip(rgb, 0, 255).astype(np.uint8), cv2.COLOR_RGB2LAB).astype(np.float32)
    fall = np.clip((CUFF + 60 - np.arange(W)) / 700, 0, 1)[None, :]
    l[..., 0] *= 1 - .62 * fall ** .9; l[..., 1:] = 128 + (l[..., 1:] - 128) * (1 - .45 * fall)[..., None]
    rgb = cv2.cvtColor(np.clip(l, 0, 255).astype(np.uint8), cv2.COLOR_LAB2RGB).astype(np.float32)
    if i == 0:  # a soft contact shadow under the fingertip, on the crown (light from above: straight down, short and tight)
        TIP = (tx + EXT, ty + PAD)
        sh = np.exp(-((np.arange(W)[None, :] - TIP[0]) / 34.) ** 2 - ((np.arange(H)[:, None] - TIP[1] - 4) / 9.) ** 2) * .5
        sh *= np.arange(H)[:, None] > TIP[1] - 14
        rgb = rgb * a[..., None] / np.maximum(a + sh * (1 - a), 1e-4)[..., None]; a = a + sh * (1 - a)
        # the card's rect from this fingertip (world units, GS as in glove.py: the fingertip is the anchor on the crown)
        E = json.load(open(f'{OUT}/eye.json')); GS = .00115
        E['glove'] = [round(-TIP[0] * GS, 4), round(-(H - TIP[1]) * GS, 4), round(W * GS, 4), round(H * GS, 4)]
        json.dump(E, open(f'{OUT}/eye.json', 'w'), separators=(',', ':'))
        print('tip', TIP, 'rect', E['glove'])
    im = np.dstack([np.clip(rgb, 0, 255), np.clip(a * 255, 0, 255)]).astype(np.uint8)
    im = cv2.resize(im, None, fx=.7, fy=.7, interpolation=cv2.INTER_AREA)
    Image.fromarray(im).save(f'{OUT}/glove-lv{i}.webp' if i else f'{OUT}/glove.webp', quality=88, method=6)
    print(i, im.shape)
