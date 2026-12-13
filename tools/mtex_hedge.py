#!/usr/bin/env python3
"""Generuje bezszwowy żywopłot ścienny dla Become the Monster (wall_hedge): warstwy ostrych liści z żyłką i półcieniem.
Użycie: python3 tools/mtex_hedge.py <katalog_wyjściowy>   (zapisuje wall_hedge_albedo.png, _normal.png, _roughness.png, 1024 px)
Liście rysowane są z kopiami przesuniętymi o rozmiar obrazu, więc krawędzie zawijają się bez szwu."""
import sys, math, random
import numpy as np
from PIL import Image, ImageDraw

N = 1024; SS = 2; W = N * SS
rnd = random.Random(1234)

def leaf_poly(cx, cy, length, width, ang, bend):
    pts_l, pts_r = [], []
    for i in range(0, 13):
        t = i / 12.0
        w = width * math.sin(math.pi * (t ** 0.8))  # szeroki w pierwszej połowie, zaostrzony koniec
        x = (t - 0.5) * length
        y = bend * length * (t - 0.5) ** 2
        pts_l.append((x, y - w / 2)); pts_r.append((x, y + w / 2))
    pts = pts_l + pts_r[::-1]
    ca, sa = math.cos(ang), math.sin(ang)
    return [(cx + x * ca - y * sa, cy + x * sa + y * ca) for x, y in pts], (cx + (-0.5 * length) * ca, cy + (-0.5 * length) * sa), (cx + (0.5 * length) * ca, cy + (0.5 * length) * sa)

# warstwy od najgłębszej (ciemna) do wierzchniej (jasna): kolor bazowy (sRGB) i liczba liści
LAYERS = [((16, 30, 14), 2600), ((26, 48, 20), 2200), ((38, 70, 28), 1800), ((52, 92, 36), 1400), ((70, 116, 44), 1000)]
alb = Image.new('RGB', (W, W), (7, 12, 7))
hgt = Image.new('L', (W, W), 0)
da, dh = ImageDraw.Draw(alb), ImageDraw.Draw(hgt)

def draw_leaf(cx, cy, length, width, ang, bend, base, hval):
    tone = rnd.uniform(0.82, 1.18)   # raz na liść: kopie po drugiej stronie krawędzi mają ten sam kolor (inaczej szew)
    for ox in (-W, 0, W):
        for oy in (-W, 0, W):
            if ox and abs(cx + ox - W / 2) > W / 2 + length: continue
            if oy and abs(cy + oy - W / 2) > W / 2 + length: continue
            poly, p0, p1 = leaf_poly(cx + ox, cy + oy, length, width, ang, bend)
            col = tuple(max(0, min(255, int(c * tone))) for c in base)
            da.polygon(poly, fill=col)
            half = poly[:len(poly) // 2]   # półcień: jedna strona liścia ciemniejsza
            da.polygon(half + [p1, p0], fill=tuple(int(c * 0.8) for c in col)) if False else None
            dh.polygon(poly, fill=hval)
            mid = [(0.5 * (poly[i][0] + poly[-1 - i][0]), 0.5 * (poly[i][1] + poly[-1 - i][1])) for i in range(len(poly) // 2)]
            da.line(mid, fill=tuple(min(255, int(c * 1.45)) for c in col), width=max(1, SS))
            dh.line(mid, fill=min(255, hval + 14), width=max(1, SS))

for li, (base, cnt) in enumerate(LAYERS):
    hval = 40 + li * 44
    for _ in range(cnt):
        L = rnd.uniform(36, 66) * SS; Wd = L * rnd.uniform(0.38, 0.5)
        draw_leaf(rnd.uniform(0, W), rnd.uniform(0, W), L, Wd, rnd.uniform(0, 2 * math.pi), rnd.uniform(-0.25, 0.25), base, hval)

# kilka gałązek i suchych liści (mało, drobne)
for _ in range(90):
    L = rnd.uniform(30, 50) * SS
    draw_leaf(rnd.uniform(0, W), rnd.uniform(0, W), L, L * 0.42, rnd.uniform(0, 6.28), rnd.uniform(-0.2, 0.2), (92, 70, 38), 160 + rnd.randint(0, 40))
for _ in range(70):
    x, y, a, ln = rnd.uniform(0, W), rnd.uniform(0, W), rnd.uniform(0, 6.28), rnd.uniform(60, 120) * SS
    for ox in (-W, 0, W):
        for oy in (-W, 0, W):
            e = (x + ox + math.cos(a) * ln, y + oy + math.sin(a) * ln)
            da.line([(x + ox, y + oy), e], fill=(38, 30, 18), width=2 * SS); dh.line([(x + ox, y + oy), e], fill=130, width=2 * SS)

alb = alb.reduce(SS)   # uśrednianie SS x SS: nie psuje zawijania krawędzi (Lanczos i GaussianBlur z PIL by je zepsuły)
hgt = hgt.reduce(SS)
a = np.asarray(alb).astype(np.float32)
h = np.asarray(hgt).astype(np.float32) / 255.0
h = (h * 2 + np.roll(h, 1, 0) + np.roll(h, -1, 0) + np.roll(h, 1, 1) + np.roll(h, -1, 1)) / 6.0   # lekkie rozmycie z zawijaniem
# albedo jaśniejsze (gra mnoży przez ciemny kolor): wyciągamy do średniej ~118 jasności, nasycenie zostaje
g = a.mean(axis=2, keepdims=True); a = g + (a - g) * 0.55   # nasycenie w dół: ma wyglądać jak martwy, nocny żywopłot, nie jak jaskrawa trawa
a = a * (118.0 / max(1.0, a.mean()))
a = np.clip(a, 0, 255)
# normalna OpenGL (+Y w górę) z wysokości, z zawijaniem krawędzi
k = 6.0
dx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * k
dy = (np.roll(h, 1, 0) - np.roll(h, -1, 0)) * k   # +Y = w górę obrazu
inv = 1.0 / np.sqrt(dx * dx + dy * dy + 1.0)
nrm = np.stack([-dx * inv * 0.5 + 0.5, dy * inv * 0.5 + 0.5, inv * 0.5 + 0.5], axis=2) * 255
rough = np.clip(205 + (h - 0.5) * 50, 150, 240)
out = sys.argv[1] if len(sys.argv) > 1 else '.'
Image.fromarray(a.astype(np.uint8)).save(f'{out}/wall_hedge_albedo.png')
Image.fromarray(nrm.astype(np.uint8)).save(f'{out}/wall_hedge_normal.png')
Image.fromarray(rough.astype(np.uint8), 'L').save(f'{out}/wall_hedge_roughness.png')
print('ok', a.mean().round(1), 'nstd', nrm[..., 2].std().round(1))
