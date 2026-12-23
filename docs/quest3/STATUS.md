# BagaBoo Quest 3: stan prac

- Baza: `170e5d5f450a77b800a180521e5cdbd8daed9e9d` (origin/main)
- Gałąź: `feature/bagaboo-unity-quest3`
- Ostatni commit: `git log -1` na tej gałęzi (SHA etapu wpisuje następny etap)
- **APK: jeszcze nie istnieje.** Unity 6000.3.31f1 z modułem Android jest zainstalowane, ale bez licencji nie otwiera projektu (kod 198, „No valid Unity Editor license found”).
- Miejsca przebudowane w całości: **0 z 38**

## Etap 1: rdzeń zasad w C# (bez Unity)

| Zakres | Wynik | Dowód |
| --- | --- | --- |
| Ruch gracza: 26 przebiegów z oryginału, różnica do 1e-6 m | PASS | `PlayerMotorGoldenTests` |
| Układy Maze, siatki i warsztatu, nastroje, mutatory, pamięć potwora, punktacja lobby | PASS | `RulesGoldenTests` |
| Zapis odporny na przerwanie, import zapisu z przeglądarki | PASS | `SaveTests` |
| Rejestr, karty i katalog jako dane | PASS | `GameDataTests` |
| Kompilacja i testy w Unity, scena, APK | NOT RUN | wymaga edytora Unity |
| Zachowanie na goglach | PENDING_DEVICE | `QUEST3_LATER.md` |

Pełny spis funkcji z wynikami i brakami: `PARITY.csv` (stan w `parity-status.json`).

## Etap 2: goryl, dane i oświetlenie poziomów, kod warstwy Unity

- Ostatni SHA poprzedniego etapu: `39a3ed97cd74704f917edf7337a1465129e0bf1c`

| Zakres | Wynik | Dowód |
| --- | --- | --- |
| Goryl low-poly bez nóg: 37 kości, 3 poziomy szczegółu, 9 min twarzy | wygenerowany w Blenderze | `art/quest3/gorilla.py`, `art/quest3/previews/` |
| 38 poziomów: kolizje, drzwi, bramy, siatki, napisy | PASS | `LevelDataTests.LevelLoads` |
| Dojście od startu do każdych drzwi (bramy otwarte celem poziomu) | PASS, przybliżenie na siatce 0,5 m | `LevelDataTests.EveryDoorIsReachable` |
| Budżet kadru: do 180 tys. trójkątów i 120 sektorów | PASS, liczone z danych, nie zmierzone na goglach | `LevelDataTests.ViewFitsTheQuestBudget` |
| Światło: miękkie cienie, jedno odbicie, cieniowanie zakamarków, 8 faktur, połysk, niebo, poświaty lamp | obejrzane w podglądzie Three.js | `tools/quest3/levels/view.mjs` |
| Gracz, menu gościa, drzwi, zapis, dźwięki, shadery, skrypt budowania | NOT RUN: kod napisany, nigdy nie skompilowany | `Assets/BagaBoo/Game`, `Editor`, `Resources/Shaders` |

Siatki poziomów są na razie sceną i kolizjami. Potwory, zagadki, przedmioty do rzucania, liny i cele poziomów nie są jeszcze przeniesione, więc żadne miejsce nie liczy się jako przebudowane.

### Poprawki w grze WWW

- `levels/maze.js`, `levels/well.js`: NaN w Daily Run.
- `levels/cove.js`: poziom nie ustawiał `L.spawn`, więc odbicia i rekwizyty liczyły się od startu poprzedniego poziomu.

## Etap 3: The Maze jako pierwszy grywalny poziom, kontrola bez licencji, skrypt budowania

- Ostatni SHA poprzedniego etapu: `06bcdfae11ed037338cb699a0eacae890bc89967`

| Zakres | Wynik | Dowód |
| --- | --- | --- |
| Pościg zgodny z oryginałem klatka po klatce (3 ziarna, 3 trudności, 2400 klatek, różnica do 1e-9 m) | PASS | `MazeRunTests.ChaseIsIdentical` |
| Przebieg: klatka, ucieczka, złapanie, trzy powroty, bliźniak, nagroda, rekord, osiągnięcie | PASS w rdzeniu | `MazeRunTests` |
| Nowy układ przy każdej wizycie: ściany, lampy z cieniami i światłem odbitym, strzałki, klatka, zapadnia | PASS: do 162 tys. trójkątów, 87 sektorów, dojście do obu drzwi | `MazeBuildTests` |
| Cały kod C# (gra, edytor, testy) na bibliotekach Unity 6000.3.31f1 | PASS, sama kontrola typów | `tools/quest3/typecheck.py` |
| 7 shaderów: Vulkan, zwykły i stereo multiview (28 wariantów) | PASS, kompilacja DXC z instalacji Unity | `tools/quest3/shadercheck.py` |
| Skrypt budowania: klucz, podpis, suma, instrukcja | PASS na atrapie edytora; z prawdziwym Unity zatrzymuje się na licencji | `tools/quest3/build.ps1` |
| Import zasobów, testy i uruchomienie w Unity, IL2CPP, APK | BLOCKED: licencja Unity | log edytora |
| Manekin low-poly z 16 części na stawach | wygenerowany w Blenderze | `art/quest3/mannequin.py`, `art/quest3/previews/` |

W The Maze brakuje jeszcze: wyboru trudności w terminalu Levels, Daily Run, ducha rekordu, zdarzeń losowych, mutatora, gry wieloosobowej. Podgląd labiryntu pochodzi z przeglądarki Three.js, nie z Unity.

Poprawka w obu wersjach gry: manekin wychodził z pokoju startowego linią x = 2, czyli przez róg ściany; teraz idzie środkiem przejścia (`levels/maze.js`).

Siatki poziomów są teraz w repozytorium w formacie BGZ1 (13 MB zamiast 65 MB), więc projekt jest kompletny od razu po pobraniu.

## Odtworzenie testów

```
npm ci
node tools/quest3/golden/locomotion.mjs unity/BagaBooQuest/Assets/BagaBoo/Tests/EditMode/Golden/locomotion.json
node tools/quest3/golden/rules.mjs unity/BagaBooQuest/Assets/BagaBoo/Tests/EditMode/Golden/rules.json
node tools/quest3/export-data.mjs --check
node tools/quest3/parity.mjs --check
(cd tests && npm ci) && (cd tools/quest3 && npm ci) && CHROMIUM_PATH=<przeglądarka> tools/quest3/levels/build.sh
cd tools/quest3/dotnet/Tests && dotnet test
python3 tools/quest3/typecheck.py <katalog Editor z Unity> <katalog roboczy>
python3 tools/quest3/shadercheck.py <katalog Editor z Unity>
```

## Następny krok

Aktywna licencja Unity Personal, a potem `tools/quest3/Buduj-APK.cmd`: pierwsze prawdziwe uruchomienie warstwy Unity, poprawki i `BagaBoo-Quest3-Preview.apk`.
