# Grafika BagaBoo Quest 3

Kierunek (decyzja właściciela z 23.12.2026): **kanciaste bryły low-poly, płaskie cieniowanie, malowana faktura, żywe kolory**, w duchu gier VR z gorylami poruszającymi się rękami. Wszystkie modele są własne; nie kopiujemy siatek, tekstur ani postaci z innych gier.

## Goryl (`gorilla.py`)

    python -m venv v && v/bin/pip install bpy numpy scikit-image
    v/bin/python art/quest3/gorilla.py <katalog> [--draft]

- **Bez nóg** (decyzja właściciela, zastępuje „nogi z IK” z pierwszego zlecenia). Tułów kończy się zaokrąglonym dołem.
- Kosmetyki: początek układu to środek głowy jak w `assets/avatar/avatar.glb`, blendshape `MaskFit` chowa pysk i uszy pod maski.
- 37 kości: żuchwa, oczy, powieki, po trzy człony na dwa palce i kciuk w każdej dłoni. Mimika: BrowUp, BrowAngry, BrowSad, Smile, Frown, MouthO, Snarl, Puff, MaskFit.
- Trzy poziomy szczegółów: 4350, 2174 i ok. 950 trójkątów. Jeden materiał z maską `Gorilla_M.png` (R skóra, G faktura i cień, B ciemne miejsca), kolor futra nadaje shader; osobny materiał oczu i zębów z kolorów wierzchołków.
- Kontrola rigu zapisuje `rig-report.json` (wagi do 4 kości, zacisk pięści, ruch tylko właściwej dłoni, otwarcie ust, wymiary głowy). Ostatni wynik i podgląd: `previews/`.

## Manekin (`mannequin.py`)

    v/bin/python art/quest3/mannequin.py <katalog>

- Kanciasta lalka: 16 osobnych części, ok. 2600 trójkątów, kolory w wierzchołkach, osobne świecące oczy. Bez szkieletu i animacji: chód i bieg liczy `Game/Doll.cs` z przebytej drogi, więc stopy nie ślizgają się przy zmianie prędkości.
