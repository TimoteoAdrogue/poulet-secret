# Split the client's Cheesy Bacon photo (docs/assets/img/p08.webp) into what each pixel shows:
# cheddar, bacon bits, pickle, bottom bun, chicken, bacon. Output: tools/layers/out/vis-<layer>.png (0/255 masks).
import sys, os, numpy as np, cv2
from PIL import Image, ImageDraw
OUT = os.path.join(os.path.dirname(__file__), 'out'); os.makedirs(OUT, exist_ok=True)
rgb = np.asarray(Image.open('docs/assets/img/p08.webp').convert('RGB'))
alpha = np.asarray(Image.open('docs/assets/img/p08-cut.webp'))[..., 3]
hsv = cv2.cvtColor(rgb, cv2.COLOR_RGB2HSV).astype(np.float32)  # H 0-180, S/V 0-255
H, S, Vv = hsv[..., 0] * 2, hsv[..., 1] / 255, hsv[..., 2] / 255
fg = alpha > 128
poly = lambda pts: np.asarray((lambda im: (ImageDraw.Draw(im).polygon(pts, fill=255), im)[1])(Image.new('L', (900, 900))))>0
clean = lambda m, k=3: cv2.morphologyEx(cv2.morphologyEx(m.astype(np.uint8), cv2.MORPH_OPEN, np.ones((k, k), np.uint8)), cv2.MORPH_CLOSE, np.ones((k, k), np.uint8)) > 0

cheese = fg & (H > 28) & (H < 58) & (S > .55) & (Vv > .55)
cheese |= fg & (S < .35) & (Vv > .85) & cv2.dilate(cheese.astype(np.uint8), np.ones((9, 9), np.uint8)).astype(bool)  # its white highlights
cheese = clean(cheese)
# the photo's warm grade makes the pickle olive-brown and the bun orange-brown: those two are traced by hand
solid = alpha > 200
pickle = solid & ~cheese & poly([(450, 600), (472, 584), (540, 583), (586, 598), (592, 640), (572, 666), (500, 663), (455, 642)])
bun = solid & ~cheese & ~pickle & (poly([(224, 592), (252, 584), (322, 590), (332, 640), (318, 692), (238, 688), (226, 650)])
      | poly([(428, 628), (456, 642), (500, 664), (572, 667), (592, 652), (598, 702), (428, 706)])
      | poly([(633, 616), (676, 602), (702, 640), (694, 697), (638, 699)]))
dome = poly([(110, 300), (250, 200), (450, 185), (650, 205), (800, 330), (810, 470), (105, 470)])
edge = cv2.erode(solid.astype(np.uint8), np.ones((7, 7), np.uint8)) == 0
bits = solid & ~edge & ~cheese & dome
bits |= solid & ~cheese & poly([(580, 545), (645, 545), (645, 600), (580, 600)])
bits = clean(bits, 2)
bacon_poly = poly([(222, 505), (300, 500), (340, 530), (335, 600), (300, 610), (240, 590)]) | poly([(735, 515), (790, 505), (830, 560), (825, 625), (760, 625), (740, 580)])
rest = fg & ~cheese & ~pickle & ~bits & ~bun
bacon = clean(rest & bacon_poly, 3)
chicken = clean(rest & ~bacon_poly, 3)
masks = dict(cheese=cheese, bits=bits, pickle=pickle, bun=bun, bacon=bacon, chicken=chicken)
for k, m in masks.items(): Image.fromarray((m * 255).astype(np.uint8)).save(f'{OUT}/vis-{k}.png')
# overlay to check
col = dict(cheese=(255, 200, 0), bits=(255, 0, 255), pickle=(0, 255, 0), bun=(0, 160, 255), bacon=(255, 0, 0), chicken=(120, 60, 0))
ov = rgb.astype(np.float32) * .35
for k, m in masks.items(): ov[m] = ov[m] * .3 + np.array(col[k]) * .7
left = (fg & ~np.any(np.stack(list(masks.values())), 0))
ov[left] = [255, 255, 255]
Image.fromarray(ov.astype(np.uint8)).save(f'{OUT}/seg-overlay.png')
print({k: int(m.sum()) for k, m in masks.items()}, 'unassigned', int(left.sum()))
