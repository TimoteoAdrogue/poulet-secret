# The Cheesy Bacon as real 3D layers that wear the client's photo (run from the repo root: python3 tools/layers/build.py).
# Each ingredient is a closed volume seen from the photographer's camera (cam.py). Its texture is a plate in photo space:
# the pixels the photo shows of it, and, where the cheddar hides it, the same ingredient from the client's reel frame
# (tools/layers/src/reel-prepour.webp), re-projected onto the volume from eye level and blended into those pixels. Seen from the photo's camera with every layer in place, the render is the photo itself.
# Out: docs/assets/burger/{layer}.webp plates, cheese-bits.png (masks), layers.bin (depths per grid vertex), layers.json.
import json, os, sys, heapq, numpy as np, cv2
from PIL import Image, ImageDraw
from scipy import ndimage
sys.path.insert(0, os.path.dirname(__file__))
import segment as S
from cam import C, R, U, F, FPX, N, TARGET, FOV, ELEV, DIST

OUT = 'docs/assets/burger'; os.makedirs(OUT, exist_ok=True)
rgb, alpha = S.rgb.copy(), S.alpha.astype(np.float32) / 255
img = lambda f: np.asarray(Image.open(f'docs/assets/img/{f}').convert('RGB'))

# ---------------------------------------------------------------- every pixel of the cut-out belongs to one layer
ORDER = ['bun', 'pickle', 'chicken', 'bacon', 'cheese', 'bits']
vis = {k: getattr(S, k).copy() for k in ORDER}
lab = np.zeros((N, N), np.int8) - 1
for i, k in enumerate(ORDER): lab[vis[k]] = i
_, (iy, ix) = ndimage.distance_transform_edt(lab < 0, return_indices=True)
lab = np.where(alpha > 0, lab[iy, ix], -1)
vis = {k: lab == i for i, k in enumerate(ORDER)}
# white glints the segmentation gave the fillet or the bacon are the cheddar's highlights
hsv_ = cv2.cvtColor(rgb, cv2.COLOR_RGB2HSV)
glint = cv2.dilate(((hsv_[..., 2] > 200) & (hsv_[..., 1] < 110)).astype(np.uint8), np.ones((5, 5), np.uint8)) > 0
for k in ('chicken', 'bacon'): g_ = vis[k] & glint; vis[k] &= ~g_; vis['cheese'] |= g_

# ---------------------------------------------------------------- the volumes (value <= 0 inside), in world units
from shapes import supere, waves, disc, CHK, chicken, bunB, bunT, bacon, pickle, SHAPES

def march(fn, cen, rad, px, py, n=200):
    """first and last t inside along each pixel ray, and the t of closest approach where the ray misses"""
    a = (px - N / 2) / FPX; b = -(py - N / 2) / FPX
    d = F + a[..., None] * R + b[..., None] * U
    tc = (np.asarray(cen) - C) @ F
    ts = np.linspace(tc - rad * 1.15, tc + rad * 1.15, n)
    near = np.full(px.shape, np.nan); far = near.copy(); best = near.copy(); vmin = np.full(px.shape, np.inf)
    for t in ts:
        v = fn(C + t * d)
        ins = v <= 0
        near = np.where(ins & np.isnan(near), t, near); far = np.where(ins, t, far)
        better = v < vmin; vmin = np.where(better, v, vmin); best = np.where(better, t, best)
    miss = np.isnan(near)
    return np.where(miss, best, near), np.where(miss, best, far), vmin

def world(t, px, py):
    a = (px - N / 2) / FPX; b = -(py - N / 2) / FPX
    return C + t[..., None] * (F + a[..., None] * R + b[..., None] * U)

def normals(fn, P, e=.004):
    g = np.stack([fn(P + o) - fn(P - o) for o in np.eye(3) * e], -1)
    return g / (np.linalg.norm(g, axis=-1, keepdims=True) + 1e-9)

# ---------------------------------------------------------------- per-pixel volume of each layer (at half resolution, then up)
yy, xx = np.mgrid[0:N:2, 0:N:2].astype(np.float64) + .5
full = lambda m: cv2.resize(m.astype(np.float32), (N, N), interpolation=cv2.INTER_LINEAR)
hull = {}
for k, (fn, cen, rad) in SHAPES.items():
    tn, tf, vmin = march(fn, cen, rad, xx, yy)
    hull[k] = dict(tn=full(tn), tf=full(tf), sil=full(vmin) <= 0)
hull0 = {k: h['sil'].copy() for k, h in hull.items()}  # the whole (amodal) outline: the eye plates (eye.py) need all of it

# visible pixels the segmentation gave a layer but that sit far from its volume are cheddar rim: give them back to the cheese
for k, h in (('chicken', 'chicken'), ('bacon', 'bacon'), ('bun', 'bun'), ('pickle', 'pickle')):
    near = cv2.dilate(hull[h]['sil'].astype(np.uint8), np.ones((21, 21), np.uint8)) > 0
    stray = vis[k] & ~near; vis[k] &= near; vis['cheese'] |= stray

# ---------------------------------------------------------------- fills: real textures on the volume, matched to the photo
def to_lab(x): return cv2.cvtColor(x.astype(np.uint8), cv2.COLOR_RGB2LAB).astype(np.float32)
def match(src, ref_pixels, mask, k=.5):
    """shift src's colours (inside mask) to the mean of the reference pixels, in Lab; k: how far its spread follows too"""
    s, r = to_lab(src), to_lab(ref_pixels.reshape(-1, 1, 3)).reshape(-1, 3)
    m, sd = s[mask].mean(0), s[mask].std(0) + 1e-3
    out = (s - m) * (r.std(0) / sd) ** k + r.mean(0)
    return cv2.cvtColor(np.clip(out, 0, 255).astype(np.uint8), cv2.COLOR_LAB2RGB)

def sample(tex, u, v):
    u, v = np.nan_to_num(u).astype(np.float32), np.nan_to_num(v).astype(np.float32)
    return cv2.remap(tex, u, v, cv2.INTER_LINEAR, borderMode=cv2.BORDER_REFLECT_101)

PIX = np.mgrid[0:N, 0:N][::-1].astype(np.float64) + .5
def mapped(fn, k, tex_side, tex_top, scale_side, scale_top):
    """texture of the volume's front, as the camera sees it: cylindrical on the sides, planar on top"""
    P = world(hull[k]['tn'], *PIX)
    n = normals(fn, P)
    ang = np.arctan2(P[..., 0], P[..., 2])
    th, tw = tex_side.shape[:2]
    side = sample(tex_side, (ang / np.pi * .5 + .5) * scale_side[0] * tw, (scale_side[1] - P[..., 1]) * scale_side[2] * th)
    top = sample(tex_top, (P[..., 0] * scale_top + .5) * tex_top.shape[1], (P[..., 2] * scale_top + .5) * tex_top.shape[0])
    w = np.clip((n[..., 1] - .45) / .3, 0, 1)[..., None]
    return (side * (1 - w) + top * w).astype(np.uint8), n

def cols(m):
    ys, xs = np.nonzero(m); c = np.unique(xs)
    top, bot = np.full(m.shape[1], np.nan), np.full(m.shape[1], np.nan)
    top[c] = ndimage.minimum(ys, xs, c); bot[c] = ndimage.maximum(ys, xs, c)
    return xs.min(), xs.max(), top, bot

def fit(tgt, src, src_img):
    """a region of the reel stretched onto a region of the photo, column by column (left to right, top to bottom)"""
    out = np.zeros((N, N, 3), np.uint8)
    nl, lab_ = cv2.connectedComponents(tgt.astype(np.uint8))
    for i in range(1, nl):
        t = lab_ == i
        if t.sum() < 30: continue
        tx0, tx1, tt, tb = cols(t); sx0, sx1, st, sb = cols(src)
        X, Y = PIX - .5; Xi = X.astype(int)
        xs = sx0 + (X - tx0) / max(tx1 - tx0, 1) * (sx1 - sx0)
        xsi = np.clip(np.round(xs).astype(int), sx0, sx1)
        v = np.clip((Y - tt[Xi]) / np.maximum(tb[Xi] - tt[Xi], 1), 0, 1)
        out[t] = sample(src_img, xs, st[xsi] + v * (sb[xsi] - st[xsi]))[t]
    return out

# the same burger before the pour, from their own reel (720x720 frame); regions traced by hand on it
reel = np.asarray(Image.open('tools/layers/src/reel-prepour.webp').convert('RGB'))
rpoly = lambda pts: np.asarray((lambda im: (ImageDraw.Draw(im).polygon(pts, fill=255), im)[1])(Image.new('L', (720, 720)))) > 0
REEL = dict(
    bunT=rpoly([(190, 242), (194, 214), (214, 195), (250, 178), (300, 168), (350, 166), (400, 170), (440, 180), (470, 195), (492, 215), (500, 240), (470, 249), (330, 251), (210, 249)]),
    chicken=rpoly([(148, 300), (160, 275), (190, 262), (240, 256), (330, 258), (420, 255), (480, 252), (540, 262), (570, 290), (578, 330), (565, 360), (520, 368), (440, 362), (360, 358), (260, 360), (190, 352), (155, 330)]),
    bacon=rpoly([(486, 262), (530, 258), (556, 280), (565, 320), (560, 360), (530, 372), (505, 350), (492, 305)]),
    pickle=rpoly([(366, 358), (400, 355), (434, 359), (436, 376), (400, 381), (368, 378)]),
    bun=rpoly([(198, 362), (250, 358), (360, 360), (450, 358), (498, 364), (500, 386), (490, 404), (440, 411), (300, 412), (222, 407), (202, 392)]))
clean = lambda k, e=4: rgb[vis[k] & (cv2.erode(vis[k].astype(np.uint8), np.ones((e * 2 + 1, e * 2 + 1))) > 0)]

inside_cut = cv2.erode((alpha > .5).astype(np.uint8), np.ones((17, 17), np.uint8)).astype(np.float32)
inside_cut = cv2.GaussianBlur(inside_cut, (0, 0), 7)
inside_cut = np.clip((inside_cut - .5) * 3 + .5, 0, 1)
plates, amodal = {}, {}
def plate(k, fill, clip=alpha, clone=True):
    """visible photo pixels + the fill everywhere else on the volume, blended so the seam disappears;
    every layer stays inside the burger's outline in the photo (a hidden one, inside it with a margin)"""
    vk = vis.get(k, np.zeros((N, N), bool))
    sil = hull[k]['sil'] | vk
    v = cv2.erode(vk.astype(np.uint8), np.ones((5, 5), np.uint8)) > 0
    out = fill.copy(); out[v] = rgb[v]
    hide = (sil & ~v).astype(np.uint8) * 255
    if clone and v.any() and hide.any():
        x, y, w, h = cv2.boundingRect(hide)
        out = cv2.seamlessClone(fill, out, hide, (x + w // 2, y + h // 2), cv2.NORMAL_CLONE)
    if not clone:  # the fill keeps its own colours, and the photo's pixels are feathered into it
        f_ = np.clip(ndimage.distance_transform_edt(~vk) / 5, 0, 1)[..., None]
        out = (rgb * (1 - f_) + fill * f_).astype(np.uint8)
    out[vk] = rgb[vk]
    a = np.where(vk, alpha, sil * clip)
    # front and back sheets meet along the layer's outline, so a clipped edge reads as a rounded rim, not a hollow shell
    inner = (a > .5) | hull0[k]  # at the volume's own outline, not where the photo clips it (the eye plates show past that)
    w = np.clip(ndimage.distance_transform_edt(inner) / 14, 0, 1) ** .5
    tn, tf = hull[k]['tn'], hull[k]['tf']; mid = (tn + tf) / 2
    hull[k]['tn'], hull[k]['tf'] = mid + (tn - mid) * w, mid + (tf - mid) * w
    plates[k], amodal[k] = (out, a), hull0[k] | vk
    return out

def front(fn, k):
    n = normals(fn, world(hull[k]['tn'], *PIX))
    return np.clip((n[..., 1] - .5) / .25, 0, 1)  # 0 on the sides the reel shows, 1 on top faces

# one grade takes the reel's colours to the photo's: matched over everything both show of the layers under the cheddar
r_px = reel[REEL['bun'] | REEL['chicken'] | REEL['pickle'] | REEL['bacon']]
p_px = rgb[vis['bun'] | vis['chicken'] | vis['pickle'] | vis['bacon']]
rl, pl = to_lab(r_px.reshape(-1, 1, 3)).reshape(-1, 3), to_lab(p_px.reshape(-1, 1, 3)).reshape(-1, 3)
gain = (pl.std(0) / rl.std(0)) ** .5
reel_g = cv2.cvtColor(np.clip((to_lab(reel) - rl.mean(0)) * gain + pl.mean(0), 0, 255).astype(np.uint8), cv2.COLOR_LAB2RGB)

# the reel's fillet already carries a few runs of sauce: each is covered with the fillet's own crust from beside it
rh = cv2.cvtColor(reel, cv2.COLOR_RGB2HSV).astype(np.float32)
yellow = REEL['chicken'] & (rh[..., 0] * 2 > 30) & (rh[..., 0] * 2 < 62) & (rh[..., 1] > 110) & (rh[..., 2] > 110)
yellow = (cv2.dilate(yellow.astype(np.uint8), np.ones((7, 7), np.uint8)) > 0) & REEL['chicken']
ny_, ylab = cv2.connectedComponents(yellow.astype(np.uint8))
reel_c = reel.copy()  # the reel's own colours, cleaned the same way: the fillet keeps its golden crust
for i in range(1, ny_):
    blob_ = ylab == i
    if blob_.sum() < 12: continue
    ys_, xs_ = np.nonzero(blob_)
    for dx in [*range(-80, -300, -10), *range(80, 240, 10)]:  # the nearest copy source that is crust (almost) throughout
        sx_ = xs_ + dx
        if sx_.min() < 0 or sx_.max() >= 720 or REEL['chicken'][ys_, sx_].mean() < .85 or yellow[ys_, sx_].mean() > .03: continue
        soft = cv2.GaussianBlur(blob_.astype(np.float32), (0, 0), 2)[..., None]
        reel_g = (reel_g * (1 - soft) + np.roll(reel_g, -dx, axis=1) * soft).astype(np.uint8)
        reel_c = (reel_c * (1 - soft) + np.roll(reel_c, -dx, axis=1) * soft).astype(np.uint8)
        break
    else: print('sauce left on the reel fillet at', xs_.min(), ys_.min())

# while the burger is built the camera stays level with it, as the reel's did: the layers wear the reel's pixels as that
# camera sees them. Each point of a volume is projected through a level camera, and its layer's region of the reel is
# fitted to the layer's outline there (past the region's edge, the region's nearest pixel: never the next layer's)
EYE_ELEV, EYE_DIST, EYE_TY = 0.0, 4.6, .36
ee = np.radians(EYE_ELEV); EC = np.array([0, EYE_TY, 0]) + EYE_DIST * np.array([0, np.sin(ee), np.cos(ee)])
EF = -np.array([0, np.sin(ee), np.cos(ee)]); EU = np.cross(R, EF)
def level(P):
    d = P - EC; z = d @ EF
    return FPX * (d @ R) / z, -FPX * (d @ EU) / z

def from_reel_level(k, src, keep=None, img=None, grade=False):
    sil = hull[k]['sil'] if keep is None else keep
    ex, ey = level(world(hull[k]['tn'], *PIX))
    ys, xs = np.nonzero(REEL[src]); src_img = reel_g if img is None else img
    lit = REEL[src] & (to_lab(src_img)[..., 0] > 28)  # not the black gaps (under the top bun, between pieces)
    _, (iy, ix) = ndimage.distance_transform_edt(~lit, return_indices=True)
    reg = src_img[iy, ix]
    ref = vis.get(src, np.zeros((N, N), bool)); ref = ref & (cv2.erode(ref.astype(np.uint8), np.ones((5, 5))) > 0)
    if grade and ref.sum() > 400:  # the reel's colours taken to the photo's own pixels of that layer (mean and spread, per channel)
        a_, b_ = src_img[lit].astype(np.float32), rgb[ref].astype(np.float32)
        reg = np.clip((reg - a_.mean(0)) / (a_.std(0) + 1) * b_.std(0) + b_.mean(0), 0, 255).astype(np.uint8)
    x0, x1, y0, y1 = ex[sil].min(), ex[sil].max(), ey[sil].min(), ey[sil].max()
    u = xs.min() + (ex - x0) / (x1 - x0) * (xs.max() - xs.min()); v = ys.min() + (ey - y0) / (y1 - y0) * (ys.max() - ys.min())
    col = cv2.remap(reg, u.astype(np.float32), v.astype(np.float32), cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE)
    ref = vis.get(src, np.zeros((N, N), bool)) & (cv2.erode(vis.get(src, np.zeros((N, N), bool)).astype(np.uint8), np.ones((5, 5))) > 0)
    return col, sil

def from_reel(k, src, dst_box, img=None):
    """the reel's region moved and scaled (one affine) onto the layer's front in the photo"""
    ys, xs = np.nonzero(REEL[src]); sx0, sy0, sx1, sy1 = xs.min(), ys.min(), xs.max(), ys.max()
    x0, y0, x1, y1 = dst_box
    A = np.float32([[(x1 - x0) / (sx1 - sx0), 0, x0 - sx0 * (x1 - x0) / (sx1 - sx0)], [0, (y1 - y0) / (sy1 - sy0), y0 - sy0 * (y1 - y0) / (sy1 - sy0)]])
    A[:, 2] += A[:, :2] @ [sx0, sy0]  # the region alone: past its edges, its own edge colours, never the next layer
    crop = (reel_g if img is None else img)[sy0:sy1 + 1, sx0:sx1 + 1]
    col = cv2.warpAffine(crop, A, (N, N), flags=cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE)
    m = cv2.warpAffine(REEL[src][sy0:sy1 + 1, sx0:sx1 + 1].astype(np.float32), A, (N, N)) > .5
    return col, m

def front_box(k, lo=0, keep=None):
    m = hull[k]['sil'] & (front(*{'bun': (bunB, 'bun'), 'chicken': (chicken, 'chicken'), 'bunT': (bunT, 'bunT')}[k]) <= lo) if keep is None else keep
    ys, xs = np.nonzero(m); return xs.min(), ys.min(), xs.max(), ys.max()

def layer(k, col, m, top_fill=None, w=None, clip=alpha, clone=True):
    """the plate: reel pixels where the reel shows the layer, a soft fill on the top faces it cannot see"""
    f = col.copy()
    if top_fill is not None: f = (col * (1 - w[..., None]) + top_fill * w[..., None]).astype(np.uint8); m = m | (w > .02) & hull[k]['sil']
    hull[k]['sil'] = (hull[k]['sil'] | m) & (cv2.dilate(hull[k]['sil'].astype(np.uint8), np.ones((9, 9))) > 0) & (m | (w is not None and (w > .02)))
    plate(k, f, clip, clone)

# bottom bun: the heel's side from the reel; its toasted cut face: the heel's rim colour, lighter, with the brioche's grain
wb = front(bunB, 'bun')
col, m = from_reel_level('bun', 'bun', grade=True, img=cv2.inpaint(reel_g, cv2.dilate(REEL['pickle'].astype(np.uint8), np.ones((7, 7))), 7, cv2.INPAINT_TELEA))
layer('bun', col, m)

col, m = from_reel('pickle', 'pickle', front_box('pickle', keep=vis['pickle']))
layer('pickle', col, m | hull['pickle']['sil'])

wc = front(chicken, 'chicken')
col, m = from_reel_level('chicken', 'chicken', img=reel_c)
layer('chicken', col, m, clone=False)  # the reel's golden crust stays golden (a clone would take the shadowed photo's)

col, m = from_reel_level('bacon', 'bacon', keep=hull['bacon']['sil'] & (PIX[0] > 450))
col2, m2 = from_reel_level('bacon', 'bacon', keep=hull['bacon']['sil'] & (PIX[0] <= 450))
layer('bacon', np.where(m2[..., None], col2, col), m | m2)

col, m = from_reel('bunT', 'bunT', front_box('bunT', keep=hull['bunT']['sil'] & (inside_cut > .5)))
layer('bunT', col, m, clip=inside_cut)

# the pickles sit low between the heel's rim and the fillet: where the heel, the bacon or the fillet shows in the photo,
# the pickles' plate is empty (on the GPU's coarse depth grid their filled volume won there: a stair-stepped second pickle
# on the heel and a black hairline across the bacon, R4-6; from the crane, which is lower, those layers hide them more)
pa = plates['pickle'][1].copy(); pa[vis['bun'] | vis['bacon'] | vis['chicken']] = 0; plates['pickle'] = (plates['pickle'][0], pa)
# where another layer shows in the photo, a layer that would sit in front of it there steps back behind it
UNDER = ('bun', 'pickle', 'chicken', 'bacon', 'bunT')
for k in UNDER: hull[k]['tn'] = hull[k]['tn'].copy()
for _ in range(2):
    for j in UNDER[:4]:
        vj = cv2.dilate(vis[j].astype(np.uint8), np.ones((13, 13), np.uint8)) > 0
        for k in UNDER:
            if k == j: continue
            bad = vj & (plates[k][1] > .02) & (hull[k]['tn'] <= hull[j]['tn'] + .006)
            hull[k]['tn'][bad] = hull[j]['tn'][bad] + .014
            hull[k]['tf'] = np.maximum(hull[k]['tf'], hull[k]['tn'])

# cheddar: the photo's, with the cheese under the bacon bits filled in; its alpha also covers the bits
under = cv2.dilate(vis['bits'].astype(np.uint8), np.ones((5, 5), np.uint8))
cheese_rgb = cv2.inpaint(rgb, under, 9, cv2.INPAINT_TELEA)
# (softened under the bits, which hide it at the end: the fill's streaks read as smears on the dome until they land, R4-6)
cheese_rgb = np.where(vis['bits'][..., None], cv2.GaussianBlur(cheese_rgb, (0, 0), 3), cheese_rgb)
ch = vis['cheese'] | vis['bits']
plates['cheese'] = (np.where(ch[..., None], cheese_rgb, 0).astype(np.uint8), np.where(ch, alpha, 0))
plates['bits'] = (np.where(vis['bits'][..., None], rgb, 0).astype(np.uint8), np.where(vis['bits'], alpha, 0))

# ---------------------------------------------------------------- where the cheddar sits: just in front of whatever it covers
yy, xx = np.mgrid[0:N, 0:N].astype(np.float64) + .5
dirs = F + ((xx - N / 2) / FPX)[..., None] * R + (-(yy - N / 2) / FPX)[..., None] * U
t_ground = np.where(dirs[..., 1] < 0, -C[1] / np.minimum(dirs[..., 1], -1e-9), np.inf)
inside = [(hull[k]['tn'], plates[k][1] > .02) for k in UNDER]
t_c = np.full((N, N), np.inf)
for tn, sil in inside: t_c = np.where(sil, np.minimum(t_c, tn), t_c)
hit = np.isfinite(t_c)
# rays that pass beside the burger: the paper if it is in front, else the depth of the nearest covered pixel
_, (iy, ix) = ndimage.distance_transform_edt(~hit, return_indices=True)
t_c = np.where(hit, t_c, np.minimum(t_ground, t_c[iy, ix]))
t_c = np.minimum(t_c, t_ground)
t_cheese = np.minimum(cv2.GaussianBlur(t_c.astype(np.float32), (0, 0), 6), t_c) - .012

# ---------------------------------------------------------------- export: cropped plates, vertex grids, metadata
meta = dict(n=N, fov=FOV, elev=ELEV, dist=DIST, target=TARGET.tolist(), C=C.tolist(), R=R.tolist(), U=U.tolist(), F=F.tolist(), fpx=FPX, layers={})
blob = []
def grid(k, mask, tn, tf, step=6):
    ys, xs = np.where(mask)
    x0, y0, x1, y1 = xs.min() - 3, ys.min() - 3, xs.max() + 4, ys.max() + 4
    gx, gy = np.arange(x0, x1 + step, step), np.arange(y0, y1 + step, step)
    near = cv2.dilate(mask.astype(np.uint8), np.ones((2 * step + 1, 2 * step + 1))) > 0
    pick = lambda a: a[np.clip(gy, 0, N - 1)][:, np.clip(gx, 0, N - 1)]
    used = pick(near)
    front = np.where(used, pick(tn), np.nan).astype(np.float32)
    back = np.where(used, pick(tf), np.nan).astype(np.float32) if tf is not None else None
    off = sum(b.size for b in blob)
    blob.append(front.ravel()); back is not None and blob.append(back.ravel())
    return dict(grid=[int(gx[0]), int(gy[0]), step, len(gx), len(gy)], off=int(off), back=back is not None)

# along each layer's outline in the photo, its hidden side wears the photo's own pixels (8 px: more than a depth-grid cell):
# where the coarse grid lets the wrong layer win a sliver, the sliver is the photo, not a hairline of fill (R4-6)
# and each layer reaches 5 px under the layers in front of it, with the photo's pixels: two outlines that meet in the photo
# never leave a crack between them on the GPU (the black hairline under the bacon's edge, R4-6); covered, the photo is unchanged
for i, k in enumerate(UNDER):
    if k not in vis: continue
    col, a = plates[k]
    near_ = (cv2.dilate(vis[k].astype(np.uint8), np.ones((17, 17), np.uint8)) > 0) & ~vis[k] & (alpha > .5) & (a > .02)
    ahead = vis['cheese'] | vis['bits']
    for j in UNDER[i + 1:]: ahead = ahead | vis.get(j, False)
    ext = (cv2.dilate(vis[k].astype(np.uint8), np.ones((11, 11), np.uint8)) > 0) & ~vis[k] & ahead & (alpha > .5)
    plates[k] = (np.where((near_ | ext)[..., None], rgb, col).astype(np.uint8), np.where(ext, np.maximum(a, alpha), a))
for k in ('bun', 'pickle', 'chicken', 'bacon', 'bunT', 'cheese', 'bits'):
    col, a = plates[k]
    m = (a > .02) | amodal.get(k, False)  # the mesh covers the whole volume; the photo's alpha is 0 past its outline
    ys, xs = np.where(m); x0, y0, x1, y1 = xs.min(), ys.min(), xs.max() + 1, ys.max() + 1
    # (under its transparent texels a plate takes the colour of its nearest opaque one: filtered, a black texel there drew a
    # black hairline along every edge, R4-6; the opaque texels, so the final view, are unchanged)
    _, (iy_, ix_) = ndimage.distance_transform_edt(a < .5, return_indices=True)
    col = np.where((a < .5)[..., None], col[iy_, ix_], col)
    rgba = np.dstack([col, (np.clip(a, 0, 1) * 255).astype(np.uint8)])[y0:y1, x0:x1]
    Image.fromarray(rgba).save(f'{OUT}/{k}.webp', quality=88, method=6, exact=True)  # (exact: the encoder keeps the colour under transparent texels)
    if k == 'cheese': g = grid(k, m, ndimage.minimum_filter(t_cheese, 13), None)
    elif k == 'bits': g = grid(k, m, ndimage.minimum_filter(t_cheese, 9) - .006, None, 4)
    else: g = grid(k, m, hull[k]['tn'], hull[k]['tf'])
    meta['layers'][k] = dict(box=[int(x0), int(y0), int(x1 - x0), int(y1 - y0)], **g)

fy0, fx0 = meta['layers']['cheese']['box'][1], meta['layers']['cheese']['box'][0]
bw, bh = meta['layers']['cheese']['box'][2:]
# cheese-bits.png, three masks on the cheddar plate (burger3d.js):
# R: what is hidden until the bacon bits land (R3-17, R4-6): on the dome, all the plate holds past the cheddar's smoothed
#    outline (bits, their shadows and a brown lace read as a dark ragged rim), and the pixels that only covered bits
# G: the cheddar itself, nothing else (no crumbs, bun or bacon the photo's cut gave the plate): the drips drawn at eye level
# B: when each pixel arrives at eye level: down each column, from the plate's top to its end (every drip grows at once)
cf = cv2.morphologyEx(vis['cheese'].astype(np.uint8), cv2.MORPH_CLOSE, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (25, 25)))
cf = ndimage.binary_fill_holes(cf)                       # the cheddar's own outline, bits on it included
hc = cv2.cvtColor(cheese_rgb, cv2.COLOR_RGB2HSV).astype(np.float32)
yel = ch & (((hc[..., 0] >= 9) & (hc[..., 0] <= 28) & (hc[..., 2] > 140)) | ((hc[..., 0] >= 5) & (hc[..., 2] > 200))) & (hc[..., 1] > 100)  # the lace is darker (V < 120)
glint_ = ch & (hc[..., 2] > 190) & (hc[..., 1] < 120)
ched = cv2.morphologyEx((yel | glint_).astype(np.uint8), cv2.MORPH_OPEN, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (5, 5)))
ched = cv2.morphologyEx(ched, cv2.MORPH_CLOSE, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (9, 9)))
nl, lb, st_, _ = cv2.connectedComponentsWithStats(ched); ched = np.isin(lb, 1 + np.nonzero(st_[1:, 4] > 400)[0])
hole = ndimage.binary_fill_holes(ched) & ~ched; nl, lb, st_, _ = cv2.connectedComponentsWithStats(hole.astype(np.uint8))
ched = (ched | np.isin(lb, 1 + np.nonzero(st_[1:, 4] < 150)[0])) & ch   # glints and specks filled; the bacon seen between drips is not cheddar
nl, lb, st_, _ = cv2.connectedComponentsWithStats(ched.astype(np.uint8)); ched = lb == 1 + np.argmax(st_[1:, 4])  # one body (no island on the pickle)
ched = cv2.GaussianBlur(cv2.GaussianBlur(ched.astype(np.float32), (0, 0), 1.5).__gt__(.5).astype(np.float32), (0, 0), .8)
# (the dome's own outline until then: the cheddar's, its notches bridged and smoothed; the drips keep the photo's outline)
env = ndimage.binary_fill_holes(cv2.morphologyEx((ched > .5).astype(np.uint8), cv2.MORPH_CLOSE, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (31, 31))))
env = cv2.morphologyEx(env.astype(np.uint8), cv2.MORPH_OPEN, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (15, 15)))
env = cv2.GaussianBlur(cv2.GaussianBlur(env.astype(np.float32), (0, 0), 3).__gt__(.5).astype(np.float32), (0, 0), 1.2)
dome_ = np.clip((575 - np.arange(N, dtype=np.float32)[:, None]) / 30, 0, 1)
bo = np.maximum(ch * (1 - env) * dome_, cv2.dilate((vis['bits'] & ~cf).astype(np.uint8), np.ones((5, 5), np.uint8))) * 255
cm = ched > .02; ys_ = np.arange(N)[:, None]
top_ = cv2.GaussianBlur(np.where(cm.any(0), cm.argmax(0), N).astype(np.float32).reshape(1, -1), (0, 0), 12)[0][None, :]; bot_ = cv2.GaussianBlur(np.where(cm.any(0), N - 1 - cm[::-1].argmax(0), 0).astype(np.float32).reshape(1, -1), (0, 0), 25)[0][None, :]
rng_ = np.random.default_rng(7); wob = cv2.GaussianBlur(rng_.normal(0, 1, (N, N)).astype(np.float32), (0, 0), 18); wob /= wob.std()
arr = np.clip((ys_ - top_) / np.maximum(bot_ - top_, 1) + .03 * wob, 0, 1)
bm = np.dstack([bo, np.clip(ched * 255, 0, 255), arr * 255]).astype(np.uint8)
Image.fromarray(bm[fy0:fy0 + bh, fx0:fx0 + bw]).resize((bw // 2, bh // 2), Image.BILINEAR).save(f'{OUT}/cheese-bits.png')

# the bacon bits, one piece each, so they can fall one by one
nb, labels, stats, cents = cv2.connectedComponentsWithStats(vis['bits'].astype(np.uint8), 8)
# (l: the piece's mean lightness, Lab 0-255: a pale chip of cheddar or crust does not fall, R4-12)
lab_ = cv2.cvtColor(rgb, cv2.COLOR_RGB2LAB)[..., 0]
meta['bits'] = [dict(box=[int(v) for v in stats[i][:4]], c=[round(float(v), 1) for v in cents[i]], l=int(lab_[labels == i].mean())) for i in range(1, nb)]
# where the pour lands: the top of the cheddar dome
meta['pour'] = world(np.array(float(t_cheese[232, 450])), np.array(450.5), np.array(232.5)).round(4).tolist()
np.concatenate(blob).astype(np.float32).tofile(f'{OUT}/layers.bin')
json.dump(meta, open(f'{OUT}/layers.json', 'w'), separators=(',', ':'))
print({k: v['box'] for k, v in meta['layers'].items()}, len(meta['bits']), 'bits', sum(b.size for b in blob) * 4 // 1024, 'KB')

# check sheet: every plate over grey, and what the photo's camera sees with a depth test (alpha cut at .5) against the photo
T = {k: hull[k]['tn'] for k in UNDER}; T['cheese'] = t_cheese; T['bits'] = t_cheese - .006
zb = np.full((N, N), np.inf); comp = np.full((N, N, 3), 90, np.float32)
for k in UNDER + ('cheese', 'bits'):
    col, a = plates[k]; win = (a > .5) & (T[k] < zb)
    zb[win] = T[k][win]; comp[win] = col[win]
tiles = [np.full((N, N, 3), 90, np.float32) * (1 - plates[k][1][..., None]) + plates[k][0] * plates[k][1][..., None] for k in UNDER + ('cheese',)]
big = np.vstack([np.hstack(tiles[:3]), np.hstack(tiles[3:])])
Image.fromarray(big.astype(np.uint8)).resize((1350, 900)).save('tools/layers/out/plates.png')
ref = np.where((alpha > .5)[..., None], rgb, 90).astype(np.float32)
d = np.abs(comp - ref).max(-1)
print('final view vs photo: mean diff', round(float(d.mean()), 2), 'px off by >40:', int((d > 40).sum()))
Image.fromarray(np.hstack([comp, ref, np.repeat(np.clip(d * 3, 0, 255)[..., None], 3, -1)]).astype(np.uint8)).resize((1350, 450)).save('tools/layers/out/composite.png')
