# Materiały PBR map Become the Monster

Pliki: `<id>.jpg` (albedo), `<id>_n.jpg` (normalna OpenGL), `<id>_r.jpg` (roughness). Wybór zestawu na powierzchnię: `SURF_SETS` w `core/monstermaps.js`, ładowanie: `core/mtex.js`, opis i limity: wpis „Materiały PBR map” w `docs/systemy.md`.

Odtworzenie paczki: `python3 tools/mtex_hedge.py <katalog>` (żywopłot), potem `python3 tools/mtex_build.py assets/mtex a=<katalog> b=<katalog> ...` (tabela wyboru i rozmiarów w skrypcie). Źródłowe PNG (1024 px) są poza repozytorium.

Dekale: `decals.png` (atlas 4 x 4, `python3 tools/mtex_decals.py <katalog_dekali_v1> assets/mtex/decals.png`), opis w `docs/systemy.md` (Dekale map Become the Monster).
