# Prompt do AI: komplet tekstur dla Become the Monster

Ten plik to gotowy prompt (po angielsku, bo generatory obrazów go lepiej rozumieją) do wklejenia do AI generującego tekstury. Poniżej prompt jest podzielony na części: wklejaj CZĘŚĆ A (zasady) razem z każdą grupą materiałów (B1-B4) osobno, a nie całość naraz, bo generatory obrazów robią jedną teksturę na raz. Na końcu (część D) jest lista kontrolna do odbioru.

Co analiza gry mówi o tym, czego potrzeba:
- Gra to Become the Monster w VR (Quest 3): lobby z głosowaniem na mapy plus 7 map rund (stacja kolejowa, żywopłotowy labirynt, plac kontenerów, nocny supermarket, dachy miasta, zrujnowana świątynia, opuszczone wesołe miasteczko). Układy są generowane z prostopadłościanów, więc każda powierzchnia to tekstura nałożona na sześcian.
- Powierzchnie mają rodzaje: `wall`, `brick`, `stone`, `wood`, `metal`, `step`, `shelf`, `hedge` oraz podłoga i sufit. Dziś gra mapuje je na 4 proceduralne tekstury (`wall`, `plaster`, `floor`, `wood`), więc każda mapa wygląda podobnie.
- **Kolor klocka jest MNOŻONY z teksturą** (np. kontenery mają kolory rdzawy, niebieski, zielony, żółty). Dlatego tekstury muszą być jasne i prawie neutralne kolorystycznie (bez własnego mocnego koloru), inaczej po pomnożeniu będą zbyt ciemne albo zafarbowane.
- Jedna kafelka pokrywa ok. 4 m x 4 m (`uvMeters` = 4). Elementy takie jak cegły czy deski muszą mieć realny rozmiar w tej skali.
- Gra ma 3 mapy rodzaju: kolor (albedo), normalne i chropowatość. Metaliczność jest zbędna poza gołym metalem.
- Budżet pamięci Quest: w jednej mapie używa się ok. 8-10 materiałów naraz, więc każdy materiał ma jedną wersję 1024 px (drobne 512 px).

---

## CZĘŚĆ A: zasady wspólne (wklej przed każdym materiałem)

```
You are a senior environment texture artist making seamless PBR materials for a
first-person VR horror game called "Become the Monster" (a Gorilla-Tag-style
chase game for Meta Quest 3). Players run and climb through abandoned,
dimly lit locations while one player is a monster. The look is believable,
slightly stylized, gritty and desaturated, like Silent Hill, Backrooms and
Doors. It is NOT cartoon and NOT glossy.

TECHNICAL RULES (apply to EVERY texture):
- Output: 1024x1024 px, square, PNG, sRGB for color maps, linear for data maps.
- PERFECTLY SEAMLESS and tileable in both X and Y. No visible seam when the
  image is repeated 3x3. No single unique focal feature (no one big stain, no
  one big crack, no logo) that would be obviously repeated.
- Top-down orthographic, flat, evenly lit. NO baked shadows, NO highlights,
  NO directional light, NO perspective, NO vignette, NO borders, NO text,
  NO symbols, NO watermark.
- ALBEDO must be BRIGHT and NEUTRAL: the game multiplies it by a tint color, so
  keep average brightness around 60-70% (sRGB ~160-185), low saturation
  (mostly grey/beige), and put the character in the variation (dirt, wear,
  stains), NOT in a strong base hue. Exceptions are stated per material.
- Real-world scale: one tile covers about 4 m x 4 m unless stated otherwise.
  Size details accordingly (a brick is ~22 cm wide, a plank ~15-20 cm wide, a
  floor tile ~30-40 cm, a rivet ~2 cm).
- Wear and dirt: grime in corners of every detail, water stains running
  downwards, dust, chipped edges. Horror comes from neglect, so NO bright
  fresh paint and NO blood baked into the base material (blood is done as
  separate decals).
- Deliver each material as separate maps, same size, same name prefix:
  <id>_albedo.png, <id>_normal.png (OpenGL / +Y up, three.js convention),
  <id>_roughness.png (white = rough, black = glossy; mostly 0.6-0.95),
  <id>_ao.png (optional, white = no occlusion). Metals also get <id>_metallic.png.
- If the tool cannot output normal / roughness / AO, output only the albedo and
  I will derive the other maps from it, so make the albedo have clear height
  information (readable grooves, joints, cracks and edge wear).
```

---

## CZĘŚĆ B1: podłogi (8 materiałów, 1024 px)

Do każdego dopisz na końcu zasady z CZĘŚCI A.

```
B1-01 floor_lobby  (Lobby hall, warm light)
Worn industrial hall floor: large pale-brown concrete tiles (60 cm) with dark
grout lines, scuffed by thousands of footsteps, faint scratches, dried mop
marks, a few chipped corners, dust in the joints. Warm brown-grey, neutral.

B1-02 floor_station  (Train station platform)
Weathered grey concrete platform slabs with thin expansion joints every 1.5 m,
oil drips, chewing-gum dots, cracked patches filled with tar, worn anti-slip
speckle, rain streaks. Cold neutral grey.

B1-03 floor_hedge  (Hedge maze ground)
Damp dark earth and patchy short grass with fallen leaves, small twigs, mud
patches and tiny pebbles. Natural, not lawn-like. Neutral olive-brown, low
saturation, mostly darker mid-tone to still tint well.

B1-04 floor_yard  (Container yard)
Cracked asphalt with oil stains, scattered gravel, faded paint remnants,
tyre marks, puddle rings, weeds pushing through cracks. Neutral grey.

B1-05 floor_supermarket  (Night supermarket)
Dirty checkerboard vinyl floor, 30 cm tiles in light grey and mid grey (not
black/white), scuffed, with dirty grout, sticky stains, dried spills, a few
cracked or missing tiles. Neutral.

B1-06 floor_rooftop  (City rooftops)
Weathered roofing: bitumen/tar-paper with embedded grey gravel, seams between
rolled sheets, blistered patches, rust runs and old puddle stains. Neutral dark
grey, bright enough to tint.

B1-07 floor_temple  (Ruined temple)
Ancient cracked flagstones (60-90 cm, irregular), sand and moss in the joints,
chipped edges, worn smooth in the middle, lichen spots. Warm neutral sand-grey.

B1-08 floor_carnival  (Abandoned carnival)
Trampled dirt and sawdust ground with straw, old confetti specks, cigarette
butts, a few embedded wooden boards, wheel ruts. Neutral brown-grey.
```

---

## CZĘŚĆ B2: ściany i bryły (14 materiałów)

```
B2-01 wall_concrete  (kind "wall": walls in station, yard, rooftops, lobby)
Poured concrete wall with formwork panel lines every 1.2 m, tie-hole dimples,
hairline cracks, water streaks from the top, efflorescence, patches of old
paint peeling. Light neutral grey.

B2-02 wall_plaster  (lobby and supermarket walls)
Dirty painted plaster: off-white with large water stains and mold at the
bottom, flaking paint exposing darker plaster, small holes and scuffs at
waist height. Neutral off-white.

B2-03 brick  (kind "brick")
Old soot-stained red-brown brick in running bond, 22x7 cm bricks with recessed
crumbly mortar, uneven bricks, chipped corners, efflorescence and damp near the
bottom. Slightly desaturated, keep brightness high for tinting.

B2-04 stone  (kind "stone": temple walls and pillars, lobby pillars)
Weathered sandstone / limestone ashlar blocks, 40x60 cm, rough chiseled
faces, deep joints, cracks, lichen, erosion pits, chipped edges. Warm light
neutral beige-grey.

B2-05 wood_planks  (kind "wood": crates, pallets, plank bridges, stall boards)
Weathered grey-brown wooden planks 15-20 cm wide, visible grain, knots, nail
heads, splits, gaps between boards, dried dirt in the grooves. Neutral grey-brown.

B2-06 metal_corrugated  (kind "metal": shipping containers, train carriages)
Vertically corrugated steel panels (ribs ~10 cm apart) with chipped paint
down to bare rust at the edges, scratches, dents, light rust streaks.
Base paint must be LIGHT NEUTRAL GREY-WHITE so any tint color (red, blue,
green, yellow) looks right. Rust only as small variation, not as base color.

B2-07 metal_plate  (kind "metal": train bodies, counters, machinery)
Riveted flat steel plates, panel seams, bolt rows, scuffs, dried oil, rust
bleeding from seams. Mid neutral grey. Metallic map: bare steel scratches
metallic, painted areas not.

B2-08 metal_tread  (kind "step": stairs, fire escapes, walkways)
Diamond tread plate steel, slightly worn at the nose, dirty grooves, rust in
low spots. Mid grey. Include height detail for the diamond pattern.

B2-09 concrete_step  (kind "step": concrete stairs and platform edges)
Worn concrete step surface with chipped, rounded edges, dark dirt in the
corners, rubber scuffs, cracks. Neutral grey.

B2-10 shelf  (kind "shelf": supermarket shelving)
Powder-coated light grey steel shelving with horizontal ribbing, scratches,
rust spots near the bottom, faded sticker residue, dust. Light neutral.

B2-11 hedge  (kind "hedge": hedge maze walls)
Dense privet / yew hedge wall seen from the front: thousands of small
overlapping dark-green leaves with deep shadow gaps, a few dead brown leaves
and bare twigs. Very dense, no sky showing through. Tileable. Mid-dark green;
the only material allowed a green base hue. Include strong height/AO.

B2-12 tent_canvas  (carnival tents)
Heavy canvas weave, sun-faded, with seams every 1 m, stitching lines,
mildew spots, patches, small tears. Neutral off-white (the game tints it red,
blue, yellow, purple).

B2-13 painted_wood  (carnival stalls and rides)
Peeling painted wooden boards (vertical, 12 cm), paint flaking to bare wood,
layers of old colors visible in grey-scale tones only, cracks, nail heads.
Light neutral so tinting works.

B2-14 ballast  (station tracks)
Railway ballast: angular grey crushed stones 3-6 cm, dusty, with oil and weeds
in places. Neutral dark grey but bright enough to tint. Strong height.
```

---

## CZĘŚĆ B3: sufity (2 materiały, 512 px wystarczy)

```
B3-01 ceiling_tiles  (supermarket, lobby)
Suspended acoustic ceiling tiles 60x60 cm in a grid, brown water stains, sagging
or stained tiles, dirty metal grid, a few punched holes. Neutral grey-white.

B3-02 ceiling_concrete  (station, yard, temple dark ceilings)
Rough dark concrete underside with formwork marks, drips, soot, exposed
rebar spots with rust, cobwebs in corners. Dark neutral grey, still readable.
```

Opcjonalnie (dachy miasta, świątynia, labirynt, wesołe miasteczko to mapy na zewnątrz zamknięte murami): `B3-03 sky_night`: equirectangular 2048x1024, dark overcast night sky, a faint moon glow, thin clouds, low saturation, no hard horizon.

---

## CZĘŚĆ B4: dekale (RGBA PNG z przezroczystością, 512 px każdy)

Dekale są nakładane osobno, żeby gra mogła je losować i nie powtarzać wzoru.

```
Isolated decal, fully transparent background (PNG with alpha), top-down,
photorealistic horror, desaturated, soft natural edges, no text, 512x512,
centered with at least 8% transparent margin. Make 3 slightly different variants
of each so the game does not repeat the same one.

B4-01 blood_splatter  - fresh wet spray with fine droplets radiating outward
B4-02 blood_drips  - vertical drips running down a wall, thick to thin ends
B4-03 blood_smear  - long dragged smear, as if a body was pulled across a floor
B4-04 handprints  - 3 smeared bloody handprints, different sizes and angles
B4-05 claw_gouges  - four parallel deep scratches (like a clawed hand) in a wall
B4-06 footprints  - bare and boot footprints, partly smeared, in dried blood
B4-07 water_stain  - brown ring-shaped stain with darker edge
B4-08 mold_patch  - black/green spotted mold blooming from a corner
B4-09 crack_set  - branching hairline cracks, thin and dark
B4-10 scorch_mark  - black soot streaks with lighter edge
B4-11 mud_track  - muddy boot tracks and smears (for floors)
B4-12 leaf_litter  - scattered dry leaves and twigs (hedge, temple)
B4-13 rust_streak  - orange-brown rust runs from a bolt or seam
B4-14 torn_poster  - weathered carnival poster, torn, half-peeled, NO readable text
B4-15 graffiti_x  - rough red spray-painted X and scratches, no letters
B4-16 cobweb_corner  - sparse cobweb across a corner
```

---

## CZĘŚĆ C: jak pracować z narzędziem

1. Wklej CZĘŚĆ A, potem jeden materiał z B1-B4. Jeden obraz = jeden materiał.
2. Jeśli generator nie robi kafelków, włącz tryb `seamless` / `tileable`. Albo wygeneruj większy obraz i popraw szwy narzędziem (Material Maker, Substance Sampler, Materialize, Poly, Krita „wrap around mode”).
3. Mapy normalnych, chropowatości i AO policz z albedo narzędziem PBR, jeśli generator ich nie daje.
4. Nazwy plików: `<id>_albedo.png`, `<id>_normal.png`, `<id>_roughness.png` (np. `B2-03_brick_albedo.png`). Wrzuć wszystko do jednego ZIP-a razem z krótkim `manifest.json` (id, nazwa, rodzaj powierzchni, czy kafelkuje).
5. Kolory wszystkich materiałów mają ze sobą współgrać: ta sama paleta spranych, przybrudzonych barw i ta sama „opowieść” o zaniedbaniu.

---

## CZĘŚĆ D: lista kontrolna odbioru

- [ ] Każdy materiał 1024 x 1024 (sufity i drobne 512), PNG, bez przezroczystości (oprócz dekali).
- [ ] Kafelkuje się 3 x 3 bez widocznych szwów i bez jednego powtarzalnego wyróżnika.
- [ ] Albedo jasne i neutralne (średnia ok. 160-185), bez wypalonych cieni i bez krwi w materiałach bazowych (oprócz stwierdzonych wyjątków: żywopłot zielony).
- [ ] Normalne w konwencji OpenGL (+Y), chropowatość w większości 0,6-0,95.
- [ ] Skala zgodna z opisem (cegła ok. 22 cm, deska 15-20 cm, kafel 30-40 cm przy kafelku 4 m).
- [ ] 8 podłóg, 14 ścian/brył, 2 sufity, 16 dekali (każdy po 3 warianty) plus opcjonalne niebo.
