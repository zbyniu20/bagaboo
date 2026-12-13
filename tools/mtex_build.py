#!/usr/bin/env python3
"""Pakuje tekstury PBR dla Become the Monster do assets/mtex/ (<id>.jpg albedo, <id>_n.jpg normalna OpenGL, <id>_r.jpg roughness).
Użycie: python3 tools/mtex_build.py <wyjście> nazwa=katalog [nazwa=katalog ...]
Źródła (wygenerowane przez AI wg docs/prompt-tekstury-become-the-monster.md, poprawki w kolejnych paczkach) są poza repozytorium; tu zapisana jest tylko tabela wyboru.
Rozmiary: albedo 1024 dla głównych podłóg i ścian, 512 dla reszty; normalna 512; roughness 256 (pamięć GPU na Quest: ok. 30 MB na mapę)."""
import sys, os
from PIL import Image, ImageFile
ImageFile.MAXBLOCK = 1 << 24   # bez tego optimize=True kończy się błędem 'Suspension not allowed here' przy dużych obrazach

# id: (klucz źródła, rozmiar albedo)
SETS = {
    'floor_lobby': ('a', 1024), 'floor_station': ('a', 1024), 'floor_supermarket': ('a', 1024), 'floor_rooftop': ('a', 1024),
    'floor_carnival': ('b', 1024), 'floor_temple': ('c', 1024), 'floor_hedge': ('d', 1024), 'floor_yard': ('d', 1024),
    'wall_concrete': ('d', 1024), 'wall_brick': ('b', 1024), 'wall_stone': ('a', 1024), 'wall_hedge': ('h', 1024), 'wall_plaster': ('c', 1024),
    'wall_painted_wood': ('c', 512), 'wall_wood': ('a', 512), 'wall_metal_corrugated': ('e', 512), 'wall_shelf': ('e', 512),
    'wall_concrete_step': ('e', 512), 'wall_tent_canvas': ('d', 512), 'ceiling_tiles': ('c', 512), 'ceiling_concrete': ('b', 512),
}
out = sys.argv[1]; src = dict(a.split('=', 1) for a in sys.argv[2:])
os.makedirs(out, exist_ok=True)
total = 0
for sid, (key, size) in SETS.items():
    find = lambda f: next(p for p in [f'{src[key]}/{f}'] + [f'{v}/{f}' for v in src.values()] if os.path.exists(p))   # niektóre pliki jednego materiału wylądowały w innej paczce
    alb = Image.open(find(f'{sid}_albedo.png')).convert('RGB').resize((size, size), Image.LANCZOS)
    nrm = Image.open(find(f'{sid}_normal.png')).convert('RGB').resize((512, 512), Image.LANCZOS)
    rgh = Image.open(find(f'{sid}_roughness.png')).convert('L').resize((256, 256), Image.LANCZOS)
    for im, name, kw in ((alb, f'{sid}.jpg', dict(quality=88)), (nrm, f'{sid}_n.jpg', dict(quality=92, subsampling=0)), (rgh, f'{sid}_r.jpg', dict(quality=90))):
        p = f'{out}/{name}'; im.save(p, 'JPEG', optimize=True, **kw); total += os.path.getsize(p)
print(len(SETS), 'zestawów,', round(total / 1e6, 1), 'MB')
