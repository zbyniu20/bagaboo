# BagaBoo Quest 3: stan prac

- Baza: `170e5d5f450a77b800a180521e5cdbd8daed9e9d` (origin/main)
- Gałąź: `feature/bagaboo-unity-quest3`
- Ostatni commit: `git log -1` na tej gałęzi (SHA etapu wpisuje następny etap)
- **Silnik: Godot 4.8 (MIT, C#)** od etapu 4, decyzja właściciela: silnik bez licencji i konta. Etapy 1–3 opisują wcześniejszą wersję w Unity; rdzeń zasad, poziomy i modele przeszły bez zmian.
- **APK: `BagaBoo-Quest3-Preview.apk` powstaje i jest podpisany** (`tools/quest3/build-apk.py`), ale nikt nie uruchomił go jeszcze na goglach.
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

## Etap 4: przejście z Unity na Godot, pierwszy podpisany APK

- Ostatni SHA poprzedniego etapu: `170c7ad1e23c9cf9f6ddd281e4904afda981acd2`
- Powód: Unity bez aktywnej licencji nie otwiera projektu, a właściciel nie chce silnika z licencją. Godot buduje APK z gotowego szablonu, więc niepotrzebne jest też SDK Google i jego umowa.

| Zakres | Wynik | Dowód |
| --- | --- | --- |
| Rdzeń zasad po przeniesieniu do projektu Godot | PASS: 188, pominięty 1 | `tools/quest3/dotnet/Tests` |
| Lobby i The Maze w prawdziwym silniku (Vulkan, renderer Mobile) | PASS, obejrzane; 22 i 93 wywołania rysowania, 68 i 156 tys. trójkątów | `game/DevTools.cs` |
| Spakowana gra na Linuksie | PASS | preset `Linux` |
| Sesja OpenXR: dwa widoki, hełm i dwa kontrolery, obraz stereo | PASS w symulatorze Monado | `-- xrtest=1` |
| APK: podpis v2 i v3, manifest VR, arm64, biblioteki, kod gry | PASS, kontrola pliku | `tools/quest3/build-apk.py` |
| Uruchomienie i płynność na Queście 3 i 3S | PENDING_DEVICE | `QUEST3_LATER.md` |

Poprawki znalezione w prawdziwym silniku:

- goryl miał ściany odwrócone do środka (`art/quest3/gorilla.py` teraz to sprawdza),
- domyślna mapa akcji OpenXR podawała ścieżkę, przez którą środowisko mogło odrzucić cały profil kontrolerów Touch,
- menu startowe zostawało nad głową, gdy gracz opadał na podłogę,
- wczytywanie poziomu liczy się teraz w tle, żeby obraz w goglach nie stawał.

Godot opisuje C# na Androidzie jako funkcję eksperymentalną. To ryzyko, które rozstrzygnie dopiero próba na goglach.

## Etap 5: gra razem

- Ostatni SHA poprzedniego etapu: `740582bdd8cc7e296473cad8f97ed7c4e209222e`

| Zakres | Wynik | Dowód |
| --- | --- | --- |
| Zasady pokoju: 10 miejsc, kody, zaproszenia, wyciszanie, zgłoszenia, usuwanie, nicki ekipy, śmieciowe dane, zalew wiadomości | PASS: 19 testów | `RoomTests` |
| Cztery procesy gry przez prawdziwy WebRTC i serwer PeerJS: wejście, pozy, głos (ramki Opus), wspólny labirynt | PASS na jednym komputerze | `-- net=host`, `-- net=guest` (`game/DevTools.cs`) |
| Zmiana gospodarza | PASS: ok. 1 s po wyjściu, ok. 10 s po uśpieniu gogli; po nagłym zerwaniu do 60 s, bo tyle serwer trzyma kod | jw. i `RoomTests` |
| Publiczny serwer PeerJS, dwie różne sieci domowe, mikrofon Questa | PENDING_DEVICE | `QUEST3_LATER.md` |

Zasady i ograniczenia:

- Pokoje mają własny przedrostek, więc nie spotykają się z pokojami gry WWW.
- Gogle łączą się bezpośrednio. Bez serwera TURN część sieci komórkowych, szkolnych i firmowych się nie połączy. Własny serwer lub TURN wpisuje się w `user://net.json`: `{"server":"wss://...","ice":[{"url":"turn:...","user":"...","password":"..."}]}`.
- Gracze w pokoju poznają nawzajem swoje adresy IP (tak działa WebRTC). Głos nie jest nagrywany.
- Konta, rangi ekipy, bany na nick i miejsce szefa nie są jeszcze przeniesione. Do tego czasu nicki ekipy są zablokowane dla wszystkich.
- W The Maze każdy gracz ma własny pościg w tym samym układzie, tak jak w oryginale.

## Etap 6: Last Tile, Red Light, Floor is Lava

- Ostatni SHA poprzedniego etapu: `38b317f810c8865797f4208e3bdf1799fef76164`

| Zakres | Wynik | Dowód |
| --- | --- | --- |
| Harmonogram płytek, fazy biegu, wyniki i nagrody jak w oryginale | PASS | `ModeTests`, dane z `golden/rules.mjs` |
| Rundy w pokoju: wspólne ziarno, gospodarz liczy upadki i metę, gość bez gospodarza gra sam | PASS | `ModeTests`, próba na dwóch procesach |
| Liny: chwyt, wspinanie, bujanie; przelot nad przepaścią w Lava | PASS w silniku ruchu | `RopesCarryThePlayerOverTheLavaPit` |
| Duch rekordu, instrukcja, wynik nad wzrokiem | PASS w podglądzie | zdjęcia robocze |
| Liczba wywołań rysowania na oko | 80 / 53 / 59 | `-- tour=...` |

Zmiany względem oryginału:

- Last Tile: przed rundą pod graczem i pod drzwiami GAMES nie było podłogi, więc gracz spadał, a drzwi były nieosiągalne. Dodana platforma startowa, zamknięta w czasie rundy.
- Rozbujanie liny ruchem dłoni: bez tego lot nad lawą zależał wyłącznie od rozbiegu.
- Lawa podświetla otoczenie, w Last Tile są neony i łuna z przepaści, w Red Light światła hali zmieniają kolor razem z sygnałem.

## Etap 7: Hospital, Cemetery, Catacombs, Nursery, Fur Den i światło wszystkich miejsc

- Ostatni SHA poprzedniego etapu: `081df1862fba5a963038c399edd1a948464e25c6`

| Zakres | Wynik | Dowód |
| --- | --- | --- |
| Ruch potworów zgodny z oryginałem klatka po klatce | PASS, różnica poniżej 1e-6 | `HuntTests`, dane z `golden/rules.mjs` |
| Zasady pięciu poziomów i automatyczny gracz, który je kończy | PASS | `HuntTests` |
| Cały przebieg w silniku: przedmiot, złapanie, odrodzenie, brama, EXIT, nagroda, zapis | PASS, 5 z 5; próba przenosi gracza między punktami | `-- tour=<poziom>:70::play` |
| Pięć własnych modeli potworów (2,6–6,7 tys. trójkątów) | obejrzane w grze | `art/quest3/mannequin.py` |
| Wywołania rysowania na oko | 40–74, do 134 tys. trójkątów | `-- tour=...` |
| Wspólna wizyta w pokoju, płynność i strach w goglach | NOT RUN, PENDING_DEVICE | `QUEST3_LATER.md` |

Światło: przechwytywanie poziomów gubiło prawie wszystkie lampy, bo oryginał gasi je i świeci kopiami kilku najbliższych (`core/lightpool.js`). Wszystkie 38 miejsc ma teraz komplet lamp z cieniami oraz płomienie i poświaty (np. lobby: 30 lamp zamiast 2). Kolizje poziomów się nie zmieniły.

Każdy gracz ma w tych poziomach własne potwory, tak jak w oryginale. Brakuje jeszcze zdarzeń losowych i wyboru trudności w terminalu Levels.

## Etap 8: działające terminale i Krampus' Workshop

- Ostatni SHA poprzedniego etapu: `6e89788541946d832ec4bcb0267cc2bf105ceb49`

| Zakres | Wynik | Dowód |
| --- | --- | --- |
| Terminale w Levels (5) i BagaBoo Games (6): lista, karta, trudność, Daily Run, mutator, rekordy, start laserem; ekrany ścienne z kartą miejsca | PASS w silniku na PC | `game/HallLevel.cs`, `HallTests` |
| Ziarno Daily Run identyczne z grą WWW, osobne czasy dnia i jeden bonus na dzień | PASS | `HallTests.DailySeedIsIdentical`, `DailyRunHasItsOwnTimesAndOneBonusADay` |
| Mutatory (Pitch black, Restless): bez nagród i rekordów | PASS | `HallTests.MutatorGivesNoRewardsAndIsNotSaved` |
| Krampus' Workshop: własny model, dzwonki, nasłuch, graf identyczny z oryginałem, przejście od wejścia do nagrody w silniku | PASS | `HuntTests`, przebieg `tour=krampus::play` |
| Zachowanie i czytelność na goglach | PENDING_DEVICE | `QUEST3_LATER.md` |

Zmiana względem oryginału: Krampus, który stał na węźle obok gracza, co 0,35 s zawracał do węzła i mógł nigdy gracza nie dosięgnąć. Teraz z tego samego węzła idzie prosto na gracza.
Miejsca bez przeniesionych zasad są na terminalu oznaczone COMING SOON i nie dają się uruchomić.

## Etap 9: admin, Staff room, zaproszenia i pokój 30 osób

- Ostatni SHA poprzedniego etapu: `8f93f27dfd2838cab52e40b0bda11243636c880b`

| Zakres | Wynik | Dowód |
| --- | --- | --- |
| Jeden admin, BoyIsGamer. Ranga tylko z podpisanego dowodu (ten sam klucz co w grze WWW); nie ma rangi moderatora i nikt inny nie dostanie uprawnień | PASS | `StaffTests`, w tym `NobodyElseCanEverGetPowers`; dowód z C# przyjął oryginalny kod JS |
| BagaBooModMenu (BOOST, FLY, NO CLIP, SIZE, XRAY, INVISIBLE), młotki Kick, Ban, Nothing, tabliczki ról | PASS w silniku na PC | `game/AdminTools.cs` |
| Staff room: telewizor z listą graczy, komputer z banami i młotkami, manekin, narastający strach; ściany rozjaśnione, bo były prawie czarne | PASS w silniku na PC | `game/StaffLevel.cs`, `HauntTests` |
| Zaproszenia gracza do gracza: 10 s na odpowiedź, 3 próby bez zgody, limit liczy gospodarz | PASS | `InviteTests`, próba trzech gier przez WebRTC |
| Runda w trybie Games bez gospodarza pokoju: prowadzi obecny gracz o najniższym numerze | PASS | `GuestsPlayTogetherWithoutTheHost`, ta sama próba |
| 30 graczy: każdy widzi każdego, głos z miejsca gracza, 6 najbliższych mówiących naraz | PASS w symulacji | `StaffTests`, 187 wywołań rysowania w Lobby |
| Logowanie nickiem i hasłem na prawdziwym serwerze kont | NOT RUN | serwer niedostępny ze środowiska budowania |
| Publiczny serwer PeerJS, dwie prawdziwe sieci, prawdziwy mikrofon | NOT RUN | j.w. |
| Gogle | PENDING_DEVICE | `QUEST3_LATER.md` 13-16 |

Zmiany względem oryginału: licznik zaproszeń zeruje zgoda zaproszonego albo nowy pokój, ponowne wejście go nie zeruje. Gospodarz przechodzący przez drzwi nadal zaprasza wszystkich, ale kto trzy razy nie poszedł, tego pyta już tylko osobiście.
W pokoju nie ma strony Moderators na komputerze.

## Etap 10: języki

- Ostatni SHA poprzedniego etapu: `bd6e00cda4c2041b10f6e1ac168d11ebc06245c4`
- Na życzenie właściciela (zmiana wobec master promptu, który zostawiał język gry bez zmian): gra startuje po angielsku, a w menu jest przycisk `Language` z wyborem: English, Polski, Deutsch, Español, Français, Italiano, Português (brazylijski). Język zmienia się od razu i zostaje w zapisie (`lang`).
- Teksty: `godot/BagaBooQuest/lang/*.txt`, wiersz w wiersz z `en.txt`. Zasady i sieć zostają po angielsku, tłumaczenie robi `core/Rules/Lang.cs` tuż przed wyświetleniem, więc gracze w jednym pokoju mogą mieć różne języki.
- Za długi napis zmniejsza litery do szerokości przycisku, a karta poziomu do wysokości ekranu.
- Po angielsku celowo zostają: nazwy miejsc i postaci, napisy wypalone na ścianach poziomów, Staff room, BagaBooModMenu i narzędzia admina oraz karty miejsc jeszcze nieprzeniesionych (tłumaczenie dochodzi razem z poziomem; pilnuje tego `LangTests`).

| Sprawdzenie | Wynik |
| --- | --- |
| `dotnet test`: 296 testów, w tym 4 języków (te same wiersze, działy i wstawki we wszystkich plikach, karty wszystkich gotowych miejsc) | PASS |
| Zdjęcia: menu, wybór języka, gra online, konto, terminale, najdłuższa karta, tablica zasad, licznik, zaproszenie (pl, de, es, fr) | PASS |
| Trzy gry na WebRTC, jedna po polsku, dwie po angielsku: 24 kroki | PASS |
| Zdjęcia po włosku i portugalsku | NOT RUN |
| Korekta tłumaczeń przez osoby, dla których to język ojczysty | NOT RUN |
| Czytelność na goglach | PENDING_DEVICE |

Braki: języki spoza alfabetu łacińskiego (np. ukraiński, japoński) wymagają innych krojów pisma na terminalach.

## Odtworzenie

```
tools/quest3/setup.sh                 # Godot, szablony, WebRTC, OpenXR z sumami kontrolnymi
python3 tools/quest3/build-apk.py     # podpisany APK w ../BagaBoo-Builds/Quest3
cd tools/quest3/dotnet/Tests && dotnet test
```

Dane z gry WWW (po zmianie poziomów lub zasad):

```
npm ci
T=tools/quest3/dotnet/Tests/Golden
node tools/quest3/golden/locomotion.mjs $T/locomotion.json
node tools/quest3/golden/rules.mjs $T/rules.json
node tools/quest3/export-data.mjs --check
node tools/quest3/parity.mjs --check
(cd tests && npm ci) && (cd tools/quest3 && npm ci) && CHROMIUM_PATH=<przeglądarka> tools/quest3/levels/build.sh
```

## Następny krok

Kolejne poziomy z sali Levels (room000, metro, biolab, mine, memory, well), każdy z tłumaczeniami, i dekoracje gotowych poziomów.
