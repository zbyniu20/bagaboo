#!/usr/bin/env python3
"""Składa atlas dekali Become the Monster: 16 dekali po 256 px w siatce 4 x 4 (komórka 0 w lewym górnym rogu, wierszami), RGBA, do assets/mtex/decals.png.
Użycie: python3 tools/mtex_decals.py <katalog_z_dekalami_v1> <wyjście.png>   (pliki <nazwa>_v1.png, 512 px RGBA, przezroczysty margines)
Kolejność komórek = MON_DECALS w core/monstermaps.js. Kolor pikseli przezroczystych jest zastąpiony średnim kolorem dekala (bez ciemnych obwódek po mipmapach)."""
import sys
import numpy as np
from PIL import Image, ImageFile
ImageFile.MAXBLOCK = 1 << 24
NAMES = ['blood_splatter', 'blood_drips', 'blood_smear', 'handprints', 'claw_gouges', 'footprints', 'water_stain', 'mould_patch',
         'crack_set', 'soot_smudge', 'mud_track', 'leaf_litter', 'rust_streak', 'torn_poster', 'chalk_x', 'cobweb_corner']
src, out = sys.argv[1], sys.argv[2]
C = 256; atlas = np.zeros((C * 4, C * 4, 4), np.uint8)
for i, n in enumerate(NAMES):
    im = Image.open(f'{src}/{n}_v1.png').convert('RGBA').resize((C, C), Image.LANCZOS); a = np.asarray(im).astype(np.float32)
    w = a[..., 3:4] / 255.0; col = (a[..., :3] * w).sum((0, 1)) / max(w.sum(), 1e-6)   # średni kolor ważony krytem
    a[..., :3] = a[..., :3] * w + col * (1 - w)
    atlas[(i // 4) * C:(i // 4 + 1) * C, (i % 4) * C:(i % 4 + 1) * C] = a.clip(0, 255).astype(np.uint8)
Image.fromarray(atlas, 'RGBA').save(out, optimize=True)
print('ok', len(NAMES), 'dekali')
