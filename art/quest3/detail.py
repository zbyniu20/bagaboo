# Faktury materiałów świata: 8 kafli 512 x 512 w jednym pionowym pasku (w Unity: Texture2DArray). Powtarzalne bez szwów, liczone od zera.
# R, G = normalna (0,5 = płasko), B = zmienność koloru (0,5 = bez zmian), A = gładkość. Użycie: python art/quest3/detail.py <plik.png>
import sys, numpy as np
from PIL import Image
N = 512; rng = np.random.default_rng(7); yy, xx = np.mgrid[0:N, 0:N] / N
def noise(fx, fy, octaves=4, seed=0, gain=.5):
    out = np.zeros((N, N)); amp = 1; tot = 0
    for o in range(octaves):
        r = np.random.default_rng(seed * 31 + o); gx, gy = max(1, fx << o), max(1, fy << o); g = r.random((gy, gx)); x, y = xx * gx, yy * gy; x0, y0 = x.astype(int), y.astype(int); u, v = x - x0, y - y0; u, v = u * u * (3 - 2 * u), v * v * (3 - 2 * v)
        s = lambda a, b: g[b % gy, a % gx]; out += amp * ((s(x0, y0) * (1 - u) + s(x0 + 1, y0) * u) * (1 - v) + (s(x0, y0 + 1) * (1 - u) + s(x0 + 1, y0 + 1) * u) * v); tot += amp; amp *= gain
    return out / tot
def cells(n, seed):   # Voronoi bez szwów: odległość do krawędzi i numer komórki
    r = np.random.default_rng(seed); p = (np.stack(np.meshgrid(np.arange(n), np.arange(n)), -1).reshape(-1, 2) + r.random((n * n, 2)) * .85) / n; d1 = np.full((N, N), 9.); d2 = d1.copy(); idx = np.zeros((N, N), int)
    for i, (px, py) in enumerate(p): dx, dy = np.abs(xx - px), np.abs(yy - py); d = np.hypot(np.minimum(dx, 1 - dx), np.minimum(dy, 1 - dy)); m = d < d1; d2 = np.where(m, d1, np.minimum(d2, d)); idx = np.where(m, i, idx); d1 = np.where(m, d, d1)
    return (d2 - d1) * n, idx, r.random(n * n)
def blocks(cols, rows, shift, gap, seed):   # cegły, płyty, deski
    r = np.random.default_rng(seed); row = (yy * rows).astype(int); x = (xx + (row % 2) * shift / cols) % 1; col = (x * cols).astype(int); u, v = (x * cols) % 1, (yy * rows) % 1; e = np.minimum(np.minimum(u, 1 - u) * cols ** -1, np.minimum(v, 1 - v) * rows ** -1); return np.clip(e / gap, 0, 1), r.random((rows, cols))[row, col]
def tile(h, var, smooth, k):
    gx, gy = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * k, (np.roll(h, -1, 0) - np.roll(h, 1, 0)) * k; l = np.sqrt(gx * gx + gy * gy + 1); return np.stack([.5 - gx / l / 2, .5 + gy / l / 2, var, smooth], -1)
fine = noise(48, 48, 3, 1); mid = noise(8, 8, 5, 2); big = noise(3, 3, 4, 3)
def generic(): return tile(mid * .4 + fine * .15, .36 + .28 * mid, .25 + .2 * mid, 5)
def stone():
    e, c = blocks(3, 5, .5, .012, 4); e = e ** .5; h = e * .7 + mid * .35 + fine * .12; cr, _, _ = cells(5, 9); crack = np.clip(cr * 12, 0, 1); crack = 1 - (1 - crack) * (big > .55); return tile(h * (.6 + .4 * crack), np.clip((.30 + .22 * c + .20 * mid) * (.45 + .55 * e) * (.7 + .3 * crack) + .06, 0, 1), .12 + .2 * mid, 13)
def concrete():
    cr, _, _ = cells(4, 11); crack = np.clip(cr * 22, 0, 1); crack = 1 - (1 - crack) * (big > .5); e, c = blocks(2, 2, 0, .006, 6); pits = np.clip((fine - .72) * 6, 0, 1); return tile(mid * .35 + fine * .1 + e * .35 - pits * .2, np.clip((.36 + .26 * mid + .10 * c) * (.55 + .45 * crack) * (.6 + .4 * e) + .04, 0, 1), .35 + .45 * big, 11)
def plaster():
    f = np.clip((noise(5, 5, 5, 12) - .5) * 9, 0, 1); return tile(f * .5 + fine * .08 + mid * .15, .28 + .24 * f + .12 * mid, .15 + .1 * f, 16)
def wood():
    e, c = blocks(1, 6, 0, .010, 13); g = noise(3, 60, 4, 14); k = noise(2, 14, 3, 15); return tile(e * .7 + g * .16, np.clip((.32 + .16 * c + .20 * g * k + .06) * (.45 + .55 * e), 0, 1), .22 + .12 * g, 9)
def metal():
    e, c = blocks(2, 2, 0, .008, 16); s = noise(4, 120, 3, 17); u, v = (xx * 2) % 1, (yy * 2) % 1; bolt = np.zeros((N, N))
    for a in (.08, .92):
        for b in (.08, .92): bolt = np.maximum(bolt, np.clip(1 - np.hypot(u - a, v - b) / .028, 0, 1) ** .5)
    return tile(e * .5 + bolt * .5 + s * .05, np.clip(.40 + .10 * c + .12 * s - .2 * (1 - e) - .12 * (big > .62), 0, 1), .62 + .25 * s, 16)
def cloth():
    w = (np.sin(xx * 2 * np.pi * 64) * np.sin(yy * 2 * np.pi * 64)) * .5 + .5; return tile(w * .35 + mid * .4, .34 + .22 * mid + .10 * w, np.full((N, N), .08), 12)
def rust():
    p = np.clip((noise(6, 6, 5, 18) - .47) * 8, 0, 1); return tile(p * .5 + fine * .2, .22 + .36 * (1 - p) + .12 * fine, .1 + .5 * (1 - p), 18)
t = np.concatenate([np.clip(f(), 0, 1) for f in (generic, stone, concrete, plaster, wood, metal, cloth, rust)]); Image.fromarray((t * 255).round().astype(np.uint8), 'RGBA').save(sys.argv[1], optimize=True)
