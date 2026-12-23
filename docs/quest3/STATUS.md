# BagaBoo Quest 3: stan prac

- Baza: `170e5d5f450a77b800a180521e5cdbd8daed9e9d` (origin/main)
- Gałąź: `feature/bagaboo-unity-quest3`
- Ostatni commit: `git log -1` na tej gałęzi (SHA etapu wpisuje następny etap)
- **APK: jeszcze nie istnieje.** Nie ma też projektu otwartego w Unity: edytor nie jest zainstalowany w tym środowisku.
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

## Odtworzenie testów

```
npm ci
node tools/quest3/golden/locomotion.mjs unity/BagaBooQuest/Assets/BagaBoo/Tests/EditMode/Golden/locomotion.json
node tools/quest3/golden/rules.mjs unity/BagaBooQuest/Assets/BagaBoo/Tests/EditMode/Golden/rules.json
node tools/quest3/export-data.mjs --check
node tools/quest3/parity.mjs --check
(cd tests && npm ci) && (cd tools/quest3 && npm ci) && CHROMIUM_PATH=<przeglądarka> tools/quest3/levels/build.sh
cd tools/quest3/dotnet/Tests && dotnet test
```

## Następny krok

Edytor Unity 6 LTS z modułem Android, kompilacja warstwy Unity i pierwszy `BagaBoo-Quest3-Preview.apk`.
