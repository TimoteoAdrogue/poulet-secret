# The Cheesy Bacon's layer volumes (value <= 0 inside), in world units: y up, the paper is y = 0, 1 unit ~ 11 cm.
# build.py textures them with the client's photo; eye.py fits the eye-level plates inside their silhouettes.
import numpy as np

def supere(P, c, r, p=2., q=2.):
    d = (P - c) / r
    return (np.abs(d[..., 0]) ** p + np.abs(d[..., 2]) ** p) ** (q / p) + np.abs(d[..., 1]) ** q - 1

def waves(P, k, seed):  # smooth lumps: a few random plane waves
    rng, s = np.random.default_rng(seed), 0
    for i in range(7):
        w = rng.normal(size=3); w /= np.linalg.norm(w)
        s = s + np.sin(P @ (w * k * (1 + i * .41)) + rng.uniform(0, 6.3)) / (1 + i * .6)
    return s / 2.6

def disc(P, c, n, r, th):
    d = P - c; n = np.asarray(n, float) / np.linalg.norm(n); h = d @ n
    rad = np.linalg.norm(d - h[..., None] * n, axis=-1)
    return (np.abs(h) / th) ** 4 + (rad / r) ** 4 - 1

# sized to hold the eye-level plates (eye.py prints how much of each plate falls outside its volume): the stack is a
# little taller than the photo's burger, which only shows from the photo's camera, where depth does not change a pixel
CHK = dict(c=np.array([.04, .335, .06]), r=np.array([.63, .145, .52]), p=2.4, q=2.6)
def chicken(P): return supere(P, **CHK) + .16 * waves(P, 11, 1)
def bunB(P): return supere(P, np.array([0, .097, 0]), np.array([.52, .097, .52]), 2, 4)
TOP = .445
def bunT(P):
    d = P - [0, TOP, 0]; up = d[..., 1] > 0
    y = np.where(up, d[..., 1] / .235, -d[..., 1] / .03)
    return ((d[..., 0] ** 2 + d[..., 2] ** 2) / .47 ** 2) ** np.where(up, 1.1, 2) + np.abs(y) ** np.where(up, 2.2, 4) - 1
def box(P, c, h):  # a rounded box
    d = np.abs(P - c) / h
    return (d ** 6).sum(-1) ** (1 / 6) - 1
def bacon(P):  # the p08 clumps (its two curls), and the strips over each end of the fillet that the eye plates show
    v = supere(P, **CHK)
    x0 = np.where(P[..., 0] < .1, -.265, .47) + .025 * np.sin(14 * P[..., 2])
    old = np.maximum.reduce([(.06 - v) * 4, (v - .3) * 4, (np.abs(P[..., 0] - x0) - .075) * 12, (.19 - P[..., 1]) * 8, (-.12 - P[..., 2]) * 8])
    return np.minimum.reduce([old, box(P, np.array([-.5, .5, .05]), np.array([.2, .12, .45])), box(P, np.array([.48, .5, .05]), np.array([.2, .12, .45]))])
def pickle(P):
    return np.minimum(disc(P, np.array([.09, .135, .565]), [0, .5, .87], .1, .013), disc(P, np.array([-.06, .215, .5]), [0, .25, .97], .3, .03))

SHAPES = dict(bun=(bunB, (0, .097, 0), .64), pickle=(pickle, (-.06, .215, .5), .4), chicken=(chicken, (.04, .335, .06), .8),
              bacon=(bacon, (.0, .4, .05), .95), bunT=(bunT, (0, .55, 0), .7))
