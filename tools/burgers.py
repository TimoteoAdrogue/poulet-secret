# The client's burger photos (pouletsecret.ch/menu, source/photos/*.jpg) taken apart into three layers each: crown, filling, base.
# python3 tools/burgers.py [name…]  → docs/assets/burgers/<name>-{crown,fill,base}.webp + burgers.json (sizes, layer seams)
# The points below are traced by hand on the photo at 3x (raclette: 2x); OpenCV's intelligent scissors walks the photo's own
# edges between them. What a layer hid in the photo (the fillet under a mayo bead, the bun behind a drip) is filled from
# the same photo's neighbouring pixels. No generated imagery.
import json, os, subprocess, sys, tempfile
import cv2, numpy as np
from scipy.ndimage import minimum_filter1d, gaussian_filter1d, distance_transform_edt

OUT = 'docs/assets/burgers'
P = {
 'original': dict(s=3, heel=1005,
  crown=[(365,592),(405,601),(450,604),(505,609),(560,612),(610,616),(670,619),(760,620),(830,620),(900,623),(960,629),(1040,632),(1110,632),(1170,629),(1215,620),(1250,604),(1278,585)],
  fill=[(275,785),(340,802),(378,804),(362,850),(344,888),(372,900),(400,880),(415,838),(445,806),(500,802),(542,822),(538,870),(520,905),(532,914),(552,890),(562,828),(640,832),(684,852),(700,890),(711,985),(722,900),(738,858),(770,872),(810,874),(850,856),(905,838),(955,828),(1000,785),(1012,850),(1000,930),(1015,968),(1050,994),(1078,980),(1074,948),(1046,890),(1044,800),(1062,776),(1120,768),(1180,768),(1240,772),(1290,752),(1335,705)],
  base=[(350,800),(343,900),(344,960),(355,1010),(385,1060),(430,1090),(500,1102),(600,1110),(720,1112),(850,1108),(980,1100),(1090,1095),(1160,1080),(1220,1055),(1252,1010),(1268,960),(1276,915),(1290,892),(1282,850),(1264,805),(1244,775)]),
 'spicy': dict(s=3, heel=1040,
  crown=[(300,598),(350,606),(450,610),(520,612),(600,610),(700,608),(800,607),(900,605),(1000,600),(1100,599),(1200,605),(1280,612),(1355,613)],
  fill=[(236,812),(262,840),(300,850),(340,868),(388,876),(366,902),(342,916),(362,944),(380,965),(382,1010),(380,1060),(384,1112),(402,1130),(430,1122),(441,1090),(443,1040),(440,980),(447,930),(452,900),(442,872),(500,864),(562,856),(600,828),(655,803),(700,832),(740,846),(800,850),(836,862),(848,920),(816,940),(822,962),(860,966),(895,962),(904,935),(902,880),(950,884),(1000,891),(1050,896),(1100,894),(1160,891),(1210,888),(1240,876),(1262,866),(1300,864),(1322,846),(1350,830),(1385,790)],
  base=[(290,872),(250,886),(216,914),(236,934),(214,960),(180,984),(150,1006),(154,1030),(186,1034),(222,1008),(258,972),(262,1000),(276,1050),(296,1090),(326,1126),(362,1154),(412,1175),(470,1186),(550,1193),(650,1198),(750,1200),(850,1198),(950,1194),(1050,1188),(1110,1178),(1200,1182),(1245,1186),(1255,1168),(1294,1158),(1332,1120),(1356,1080),(1374,1030),(1380,980),(1386,942),(1374,900),(1362,862),(1350,830)]),
 'bbq': dict(s=3, heel=1025,
  crown=[(234,578),(260,585),(300,583),(360,578),(420,576),(480,569),(530,576),(580,586),(650,588),(720,588),(780,585),(850,577),(900,571),(960,565),(1050,561),(1110,563),(1160,569),(1230,575),(1300,576),(1346,574)],
  fill=[(95,732),(236,728),(256,765),(268,812),(284,842),(298,884),(330,900),(385,906),(430,912),(462,906),(480,930),(515,948),(556,952),(578,930),(590,898),(640,902),(700,906),(740,918),(800,928),(850,938),(920,945),(970,936),(1020,930),(1080,936),(1130,947),(1200,962),(1250,966),(1300,966),(1350,962),(1402,936),(1428,900),(1440,860),(1460,810),(1464,772),(1482,748),(1560,748)],
  base=[(290,890),(283,930),(286,980),(302,1030),(342,1080),(400,1120),(462,1146),(560,1166),(700,1176),(850,1178),(1000,1172),(1100,1165),(1200,1144),(1270,1110),(1328,1070),(1352,1042),(1400,1045),(1450,1040),(1480,1012),(1488,985),(1474,958),(1458,930),(1430,922),(1408,936)]),
 'mcb': dict(s=3, heel=1045,
  crown=[(252,478),(300,478),(345,480),(388,498),(420,520),(452,520),(482,502),(492,480),(540,480),(600,478),(612,506),(632,528),(672,535),(712,525),(742,508),(752,484),(788,482),(798,506),(832,521),(872,521),(902,505),(914,484),(960,478),(984,486),(994,501),(1030,510),(1066,501),(1090,478),(1120,476),(1160,488),(1200,514),(1250,524),(1310,523),(1376,508)],
  fill=[(214,748),(238,776),(300,790),(345,804),(395,818),(420,848),(500,866),(560,870),(610,860),(642,842),(632,880),(664,908),(690,896),(712,856),(735,828),(790,816),(850,812),(930,816),(960,814),(1010,812),(1100,812),(1160,826),(1195,862),(1230,862),(1262,848),(1300,836),(1350,838),(1396,826),(1410,790)],
  base=[(300,820),(262,830),(236,858),(240,890),(256,930),(260,980),(266,1020),(262,1050),(280,1090),(302,1112),(342,1130),(400,1145),(500,1160),(600,1168),(700,1174),(850,1173),(1000,1165),(1100,1156),(1200,1140),(1280,1114),(1330,1080),(1358,1040),(1364,990),(1364,940),(1370,900),(1384,868),(1408,846),(1396,838)]),
 'bcb': dict(s=3, heel=1045,
  crown=[(250,698),(292,704),(302,742),(322,772),(342,786),(368,752),(382,702),(432,692),(444,722),(482,741),(522,739),(546,720),(562,692),(608,672),(622,702),(652,716),(700,718),(740,706),(762,680),(794,660),(822,681),(870,684),(920,680),(946,656),(968,640),(1012,636),(1032,648),(1062,656),(1110,650),(1140,638),(1152,664),(1176,692),(1206,700),(1226,680),(1236,658),(1262,676),(1286,662),(1290,628),(1286,572),(1302,560),(1350,555),(1374,540)],
  fill=[(120,792),(152,802),(168,822),(176,852),(232,878),(300,900),(342,924),(392,938),(450,944),(482,962),(522,972),(580,986),(640,1000),(690,1006),(730,1012),(790,1030),(850,1026),(920,1020),(980,1002),(1000,982),(1050,970),(1080,950),(1092,920),(1112,882),(1160,872),(1196,892),(1214,936),(1250,962),(1290,970),(1322,958),(1342,930),(1382,892),(1420,880),(1450,840)],
  base=[(230,905),(214,912),(208,968),(226,988),(226,1010),(236,1050),(270,1098),(320,1130),(400,1155),(500,1172),(620,1180),(800,1184),(950,1180),(1100,1175),(1200,1156),(1290,1126),(1340,1094),(1356,1082),(1384,1096),(1412,1090),(1442,1060),(1470,1040),(1490,990),(1495,945),(1470,920),(1440,884),(1420,880)]),
 'raclette': dict(s=2,
  crown=[(278,512),(300,522),(345,518),(392,492),(450,491),(500,495),(560,500),(630,502),(660,506),(700,512),(780,526),(850,536),(940,543),(990,538),(1040,534),(1100,546),(1150,551),(1200,560),(1250,566),(1300,571),(1350,573),(1420,561),(1450,562),(1500,571),(1560,591),(1598,604)],
  fill=[(208,870),(210,960),(240,1010),(280,1050),(330,1080),(380,1088),(422,1084),(428,1052),(500,1062),(540,1056),(600,1076),(660,1070),(700,1062),(760,1076),(850,1070),(900,1060),(950,1040),(990,1022),(1040,1026),(1090,1046),(1150,1040),(1200,1026),(1260,1011),(1330,1010),(1400,1022),(1440,1026),(1480,1032),(1530,1060),(1580,1080),(1630,1085),(1662,1060),(1684,1020),(1722,1020),(1762,980),(1800,900)],
  base=None),
}

def vision(img):
    exe = f'{tempfile.gettempdir()}/ps-cutout'
    if not os.path.exists(exe): subprocess.run(['swiftc', '-O', 'tools/cutout.swift', '-o', exe], check=True, capture_output=True)
    with tempfile.TemporaryDirectory() as d:
        cv2.imwrite(f'{d}/i.png', img); subprocess.run([exe, f'{d}/i.png', f'{d}/o.png'], check=True, capture_output=True)
        return cv2.imread(f'{d}/o.png', -1)[..., 3]

def spline(pts, n=12):
    q = np.array([pts[0], *pts, pts[-1]], float); u = np.linspace(0, 1, n, endpoint=False)[:, None]
    return np.vstack([.5 * (2 * q[i] + (q[i + 1] - q[i - 1]) * u + (2 * q[i - 1] - 5 * q[i] + 4 * q[i + 1] - q[i + 2]) * u ** 2 + (3 * q[i] - q[i - 1] - 3 * q[i + 1] + q[i + 2]) * u ** 3) for i in range(1, len(q) - 2)] + [q[-1:]])

def outline(img, pts, heel):
    """the base's outline: the photo's edges down the sides, a smooth curve under the bun (the checked paper there has edges
    of its own that the walk would follow), a hair inside so no paper shows"""
    lo = [i for i, p in enumerate(pts) if p[1] >= heel]; a, b = lo[0], lo[-1]
    c = spline([(x, y - 5) for x, y in pts[a:b + 1]])
    return np.vstack([scissors(img, pts[:a + 1])[:-1], c, scissors(img, pts[b:])[1:]]).astype(np.int32)

def scissors(img, pts):
    """the photo's own edges between the traced points (each walk only looks at its own small crop: it is slow on a full photo)"""
    g = cv2.GaussianBlur(img, (0, 0), 1.6); h, w = g.shape[:2]; out = []
    for a, b in zip(pts, pts[1:]):
        x0, y0 = max(min(a[0], b[0]) - 16, 0), max(min(a[1], b[1]) - 16, 0)
        roi = g[y0:min(max(a[1], b[1]) + 17, h), x0:min(max(a[0], b[0]) + 17, w)].copy()
        t = cv2.segmentation.IntelligentScissorsMB(); t.setEdgeFeatureCannyParameters(30, 90); t.setGradientMagnitudeMaxLimit(200)
        t.applyImage(roi); cl = lambda p: (int(np.clip(p[0] - x0, 0, roi.shape[1] - 1)), int(np.clip(p[1] - y0, 0, roi.shape[0] - 1)))
        t.buildMap(cl(a)); c = t.getContour(cl(b)).reshape(-1, 2) + [x0, y0]
        # (a walk that strays far from the straight line found another edge: keep the hand-traced line there)
        n = np.array([a[1] - b[1], b[0] - a[0]], float); n /= np.linalg.norm(n) + 1e-6
        out += c.tolist() if len(c) and np.abs((c - a) @ n).max() < 13 else [a, b]
    return np.array(out, np.int32)

def below(shape, line):
    h, w = shape; m = np.zeros(shape, np.uint8)
    cv2.fillPoly(m, [np.vstack([[(-5, line[0][1])], line, [(w + 5, line[-1][1])], [(w + 5, h + 5)], [(-5, h + 5)]]).astype(np.int32)], 255)
    return m > 0

def smooth(m, r=2.2): return cv2.GaussianBlur(m.astype(np.float32), (0, 0), r) > .5

def top_of(mask):  # first row of the mask in each column (h where empty)
    return np.where(mask.any(0), mask.argmax(0), mask.shape[0])

def heal(img, hole, src):
    """fill `hole` with patches of `src` (same photo): nearest visible pixel first, then a patch search to give it texture"""
    ys, xs = np.where(hole)
    if not len(ys): return img
    img = img.copy(); pad = 90
    y0, y1, x0, x1 = max(ys.min() - pad, 0), ys.max() + pad, max(xs.min() - pad, 0), xs.max() + pad
    im, ho, sr = img[y0:y1, x0:x1], hole[y0:y1, x0:x1], src[y0:y1, x0:x1]
    # mirror each hidden pixel about its nearest visible one: colour and grain carry on across the edge
    idx = distance_transform_edt(~sr, return_distances=False, return_indices=True)
    yy, xx = np.mgrid[:im.shape[0], :im.shape[1]]
    my, mx = np.clip(2 * idx[0] - yy, 0, im.shape[0] - 1), np.clip(2 * idx[1] - xx, 0, im.shape[1] - 1)
    ok = sr[my, mx]; my, mx = np.where(ok, my, idx[0]), np.where(ok, mx, idx[1])
    fill = im[my, mx]; soft = cv2.inpaint(im, (ho | ~sr).astype(np.uint8) * 255, 5, cv2.INPAINT_TELEA)
    fill = np.where(ok[..., None], fill, soft)
    a = cv2.GaussianBlur(ho.astype(np.float32), (0, 0), 1.2)[..., None]; a = np.where(ho[..., None], np.maximum(a, .85), 0)
    img[y0:y1, x0:x1] = (im * (1 - a) + fill * a).astype(np.uint8)
    return img

def bleed(img, mask, r=6):
    """the outline's own colours come from inside the layer: no brick or paper fringe on a flat colour"""
    core = cv2.erode(mask.astype(np.uint8), np.ones((2 * r + 1,) * 2)) > 0
    i = distance_transform_edt(~core, return_distances=False, return_indices=True)
    return np.where(core[..., None], img, img[i[0], i[1]])

def shade(img, line_top, depth, k):
    """the part of a layer that lies under the one above gets that layer's shadow"""
    h, w = img.shape[:2]; d = (np.arange(h)[:, None] - line_top[None]) / depth
    g = 1 - k * np.clip(1 - d, 0, 1) ** 1.5
    return np.clip(img * np.where(d < 0, 1 - k, g)[..., None], 0, 255).astype(np.uint8)

def cut(name, dbg=None):
    p = P[name]; s = p['s']; im0 = cv2.imread(f'source/photos/{name}.jpg')
    im = cv2.resize(im0, None, fx=s, fy=s, interpolation=cv2.INTER_LANCZOS4)
    im = np.clip(cv2.addWeighted(im, 1.35, cv2.GaussianBlur(im, (0, 0), 1.1 * s), -.35, 0), 0, 255).astype(np.uint8)
    h, w = im.shape[:2]; A = vision(im) > 127
    C, F = scissors(im, p['crown']), scissors(im, p['fill'])
    bc, bf = below((h, w), C), below((h, w), F)
    crown, fill = A & ~bc, A & bc & ~bf
    if p['base']:
        b = np.zeros((h, w), np.uint8); o = outline(im, p['base'], p['heel']); cv2.fillPoly(b, [np.vstack([o, [(o[-1][0], 0), (o[0][0], 0)]]).astype(np.int32)], 255); base = (b > 0) & bf
    else:  # (raclette: the leaves' own outline from Vision, minus the pale paper seen between them)
        v = cv2.cvtColor(cv2.GaussianBlur(im, (0, 0), 1.5), cv2.COLOR_BGR2HSV); f = im.astype(int)
        paper = (v[..., 2] > 120) & ((v[..., 1] < 60) | ((f[..., 2] - f[..., 1] > 25) & (f[..., 0] > f[..., 1] - 12) & (v[..., 1] < 150)))
        side = np.ones((h, w), bool); side[:, 440:1500] = False
        base = A & bf & ~cv2.dilate((paper & side).astype(np.uint8), np.ones((5, 5))).astype(bool)
    big = lambda m: (lambda n, l, st, _: l == 1 + st[1:, 4].argmax())(*cv2.connectedComponentsWithStats(m.astype(np.uint8)))
    crown, fill, base = big(smooth(crown)), big(smooth(fill)), big(smooth(base))
    if dbg is not None:
        d = im.copy()
        for l, c in ((C, (255, 255, 0)), (F, (0, 255, 0))): cv2.polylines(d, [l], False, c, 2)
        cs, _ = cv2.findContours(base.astype(np.uint8), cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE); cv2.drawContours(d, cs, -1, (255, 0, 255), 2)
        cv2.imwrite(f'{dbg}/dbg-{name}.jpg', d)
    # what each layer hides of the one below: a natural top edge (the seam without its drips), a little higher than the seam
    def extend(layer, upper, win, lift):
        cols = np.where(layer.any(0))[0]; x0, x1 = cols[0], cols[-1]; t = top_of(layer).astype(float)
        low = minimum_filter1d(t[x0:x1 + 1], win, mode='nearest'); low = gaussian_filter1d(low, win / 5, mode='nearest') - lift
        rg = np.random.default_rng(3); no = lambda s: (lambda z: z / z.std())(gaussian_filter1d(rg.normal(size=len(low)), s)); low += 4 * no(13) + 1.6 * no(4)
        e = np.clip((np.arange(x0, x1 + 1) - x0) / 60, 0, 1) * np.clip((x1 - np.arange(x0, x1 + 1)) / 60, 0, 1)  # round corners
        T = np.full(w, h, float); T[x0:x1 + 1] = t[x0:x1 + 1] * (1 - e) + np.minimum(low, t[x0:x1 + 1]) * e
        hid = (np.arange(h)[:, None] >= T[None]) & (np.arange(h)[:, None] < np.maximum(t, bottom(layer))[None]) & upper & ~layer
        return hid, T
    bottom = lambda m: np.where(m.any(0), h - m[::-1].argmax(0), 0)
    hf, Tf = extend(fill, crown, 170, 12); hb, Tb = extend(base, fill, 420, 8)
    fi, bi = heal(im, hf, fill & ~hf), heal(im, hb, base & ~hb)
    fill2, base2 = smooth(fill | hf, 1.6), smooth(base | hb, 1.6)
    fi, bi = shade(fi, Tf, 60, .5), shade(bi, Tb, 95, .55)
    xs = np.where((crown | fill2 | base2).any(0))[0]; ys = np.where((crown | fill2 | base2).any(1))[0]
    X0, X1, Y0, Y1 = xs[0] - 12, xs[-1] + 12, ys[0] - 12, ys[-1] + 12
    X0, Y0 = max(X0, 0), max(Y0, 0); X1, Y1 = min(X1, w), min(Y1, h)
    W = 1200; k = W / (X1 - X0); os.makedirs(OUT, exist_ok=True); meta = dict(w=W, h=round((Y1 - Y0) * k), layers={})
    for n, m, src in (('crown', crown, im), ('fill', fill2, fi), ('base', base2, bi)):
        rgb = bleed(src, m); a = cv2.GaussianBlur(cv2.erode(m.astype(np.uint8) * 255, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (7, 7))), (0, 0), 1.4)
        r = np.dstack([rgb, a])[Y0:Y1, X0:X1]
        r = cv2.resize(r, (W, meta['h']), interpolation=cv2.INTER_AREA)
        yy = np.where((r[..., 3] > 4).any(1))[0]; t, b = int(yy[0]), int(yy[-1]) + 1
        cv2.imwrite(f'{OUT}/{name}-{n}.webp', r[t:b], [cv2.IMWRITE_WEBP_QUALITY, 80]); meta['layers'][n] = [t, b - t]
    return meta

if __name__ == '__main__':
    os.makedirs(OUT, exist_ok=True); j = f'{OUT}/burgers.json'; M = json.load(open(j)) if os.path.exists(j) else {}
    for n in sys.argv[1:] or P:  # (one at a time: three at once pushed an 8 GB Mac into swap and filled its disk)
        M[n] = cut(n, os.environ.get('DBG')); print(n, M[n], sum(os.path.getsize(f'{OUT}/{n}-{x}.webp') for x in ('crown', 'fill', 'base')) // 1024, 'KB', flush=True)
    json.dump(M, open(j, 'w'))
