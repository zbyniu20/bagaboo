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

## Odtworzenie testów

```
npm ci
node tools/quest3/golden/locomotion.mjs unity/BagaBooQuest/Assets/BagaBoo/Tests/EditMode/Golden/locomotion.json
node tools/quest3/golden/rules.mjs unity/BagaBooQuest/Assets/BagaBoo/Tests/EditMode/Golden/rules.json
node tools/quest3/export-data.mjs --check
node tools/quest3/parity.mjs --check
cd tools/quest3/dotnet/Tests && dotnet test
```

## Następny krok

Model goryla ze szkieletem w Blenderze, potem edytor Unity 6 LTS, projekt i pierwszy `BagaBoo-Quest3-Preview.apk`.
