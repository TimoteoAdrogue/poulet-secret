# The photographer's camera, guessed from the Cheesy Bacon photo: 22° lens, 14° above the table, looking down at the burger.
# World: y up, the paper is y = 0, the burger axis is x = z = 0, 1 unit ~ 11 cm. Pixel coordinates are the 900x900 photo's.
import numpy as np
N, FOV, ELEV, DIST = 900, 22.0, 14.0, 3.66
FPX = N / 2 / np.tan(np.radians(FOV / 2))
e = np.radians(ELEV)
TARGET = np.array([-0.012, 0.245, 0.0])
C = TARGET + DIST * np.array([0, np.sin(e), np.cos(e)])
F = -np.array([0, np.sin(e), np.cos(e)]); R = np.array([1.0, 0, 0]); U = np.cross(R, F)

def rays(px, py):
    """unnormalised ray directions: P = C + t * dir, t = depth along the view axis"""
    a = (np.asarray(px, float) - N / 2) / FPX; b = -(np.asarray(py, float) - N / 2) / FPX
    return F + a[..., None] * R + b[..., None] * U

def project(P):
    d = np.asarray(P, float) - C
    z = d @ F
    return np.stack([N / 2 + FPX * (d @ R) / z, N / 2 - FPX * (d @ U) / z], -1)

if __name__ == '__main__':
    for name, p in dict(bun_base_front=(0, 0, .5), bun_top_front=(0, .17, .5), bun_left=(-.5, .08, 0), bun_right=(.5, .08, 0),
                        chk_left=(-.62, .3, 0), chk_right=(.62, .3, 0), chk_top_front=(0, .42, .6), dome_top=(0, .82, 0),
                        dome_left=(-.55, .45, 0), puddle_front=(0, 0, .75)).items():
        print(f'{name:16s}', np.round(project(p), 1))
