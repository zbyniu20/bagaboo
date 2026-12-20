# Lista kontrolna testów w goglach (Quest)

Większość systemów była sprawdzana tylko w przeglądarce na komputerze (testy w `tests/`, zrzuty), a wpisy w `docs/systemy.md` mówią „nie sprawdzano w VR”. Ta lista zbiera to w jedno miejsce. Każdy punkt ma **próg**: przechodzi albo nie. Wynik wpisz w kolumnie „Wynik” (OK / UWAGA + liczba lub zdanie) i zacommituj, żeby następna osoba widziała, co już sprawdzono.

Przed testem: FPS mierzy sonda w grze. Na Quest otwórz grę z `?perf=tour` (sama przejdzie przez lobby, szpital, labirynt, Scary GTA i metro, po 20 s w każdym, i zapisze wynik w `localStorage` pod `bagaboo_perf`, a raport wypisze w konsoli: `chrome://inspect` albo `adb logcat`). Z `?perf=1` sonda zbiera w tle, a wynik daje `BAGABOO_DEBUG.perf()`. Na komputerze `cd tests && node perfreport.mjs` robi to samo, ale w kontenerze bez GPU liczą się tylko wywołania rysowania, nie FPS. Komfort oceniaj sam. Zasada komfortu: jeśli po 5 minutach czujesz mdłości, punkt jest „UWAGA”, niezależnie od liczb.

Po teście: zdejmij gogle (zapis idzie sam), na stronie startowej kliknij "Options", potem "Last session report (for bug reports)", potem "Copy" i wklej tekst. W goglach, gdy coś jest nie tak, wciśnij w menu pauzy "Flag bug", a raport zapamięta poziom, miejsce i FPS.

## 1. Wydajność (najpierw: od tego zależy reszta)

| # | Co zrobić | Próg | Wynik |
|---|---|---|---|
| 1.1 | Lobby 3 minuty, jakość Medium | średnio ≥ 72 FPS, ani jednej klatki > 25 ms w serii 10 s | |
| 1.2 | Lobby, jakość High | ≥ 60 FPS albo regulator obniża rozdzielczość bez widocznego migania | |
| 1.3 | Scary GTA: ulica w centrum, 5 gwiazdek, helikopter | ≥ 60 FPS | |
| 1.4 | Scary GTA: wnętrze kasyna (najcięższy widok, ok. 186 z 260 wywołań) | ≥ 60 FPS | |
| 1.5 | Lustro w lobby z 3 m (odbicie co 2. klatkę) | brak spadku poniżej 60 FPS | |
| 1.6 | Pokój z 4 zdalnymi graczami (nogi i ręce awatarów) | ≥ 60 FPS | |
| 1.7 | Become the Monster, stacja (534 kolizje) | ≥ 72 FPS | |
| 1.8 | Lobby z pokazem sylwestrowym (`?nyt=2026-12-31T23:59:30`): fajerwerki, zegar, wystrój | ≥ 72 FPS, zegar czytelny z 10 m | |
| 1.9 | Become the Monster: zapalenie 3 totemów i ucieczka przez bramę (solo i z drugim graczem) | słup światła widać zza ścian, gość widzi ten sam postęp co host | |

## 2. Lokomocja i komfort

| # | Co zrobić | Próg | Wynik |
|---|---|---|---|
| 2.1 | Poślizg na brzuchu (rzut) 10 razy na płaskiej podłodze | ląduje, ślizga się 2–4 m, bez „wyrzutu” nad podłogę | |
| 2.2 | Poślizg gracza po biegu na wąskiej platformie (lawa, Last Tile) | metr poślizgu nie zrzuca z krawędzi przy normalnym zatrzymaniu | |
| 2.3 | Skok z `PACE` 1,15 na platformówkach z rekordami | żadna luka nie jest za łatwa ani niemożliwa | |
| 2.4 | Chwyt rusztowań (kasyno, wieża, dźwig) | chwyt trzyma, brak „zsuwania” | |
| 2.5 | Schody i szczeble w LAB (stawianie stóp rękami) | da się wejść na 3 piętra bez utknięcia | |
| 2.6 | Odzyskiwanie po utknięciu (wciśnięcie w ścianę) | po ok. 0,4 s wraca na bezpieczne miejsce | |
| 2.7 | Racing League: bieg po torze rękami, przyspieszacz, błoto, trampolina w kanionie, ruchome platformy, lina w dżungli; terminal z 1,5 m | każdy skok osiągalny, przyspieszenie nie zrzuca z płyty, lina trzyma; czasy medali osiągalne | |

## 3. Auta (Scary GTA)

| # | Co zrobić | Próg | Wynik |
|---|---|---|---|
| 3.0 | Scary GTA: Ghost Cam w telefonie, dojście do ducha po EMF i zdjęcie | pisk i migotanie czytelne, zdjęcie trafia przy patrzeniu na ducha | |
| 3.1 | Jazda skradzionym autem 5 minut, lewa gałka i spusty | bez mdłości; skręt przy 10 m/s czytelny | |
| 3.2 | Wyrównanie widoku do kursu (skok 30°) przy ciasnym zakręcie | nie męczy; da się wyłączyć (Free view) | |
| 3.3 | Mokra jezdnia (burza) | auto nadal sterowne, różnica czytelna | |
| 3.4 | Wysokość oczu na siedzeniu, kabina, szyba (pięść, 1,8 m/s) | oczy na wysokości fotela; szyba rozbija się za 1–2 uderzeniami | |
| 3.5 | Wysiadanie jednym chwytem (0,3 s) | nie wysadza przy zwykłym chwytaniu kierownicy | |
| 3.6 | Motocykl i buggy | ciasne okręgi kolizji nie blokują wsiadania | |
| 3.7 | Pasażer na pace przy skręcie | brak „piłokształtnego” szarpania | |
| 3.8 | Radiowóz obok auta, kolczatki, barykady | czytelne z 30 m | |

## 4. Broń, interfejs i dłonie

| # | Co zrobić | Próg | Wynik |
|---|---|---|---|
| 4.1 | Pistolet, strzelba, SMG: spust i kabura (chwyt) | nie strzela przy chwytaniu ściany | |
| 4.2 | Haptyka strzelby (0,95 / 110 ms) | wyczuwalna, nie bolesna | |
| 4.3 | Granat lewym spustem (rzut z ruchu dłoni) | leci w kierunku ruchu | |
| 4.4 | Telefon (lewa gałka) i mod menu na lewej dłoni | czytelny z 0,4 m; laser prawą dłonią trafia w przyciski | |
| 4.5 | Panel zaproszenia i ekran ładowania przy dołączaniu | czytelne, odliczanie widać | |
| 4.6 | Podpowiedzi interakcji (płaszczyzna −0,7 m) | tekst czytelny, nie zasłania widoku | |
| 4.7 | Pauza: Y, prawa gałka, dodatkowe przyciski lewego kontrolera | pauza otwiera się zawsze | |
| 4.8 | Samouczek, krok "menu pauzy": otwórz pauzę | panel samouczka i dymek podpowiedzi znikają, całe menu widać | |
| 4.9 | Tablica sekretów w lobby (obok skrzyni nocnej) | podpowiedzi czytelne z ok. 1,5 m | |

## 5. Awatar i ciało

| # | Co zrobić | Próg | Wynik |
|---|---|---|---|
| 5.1 | Niski gracz (lift ≤ 0,3 m) i wysoki | głowa nie pod podłogą, nogi dotykają ziemi | |
| 5.2 | Nogi z IK widziane przez drugiego gracza | kroki z prędkości, bez „ślizgania” | |
| 5.3 | Potwór-gracz (Become the Monster): ręce, ruchy, skala 1,25 | pełna ruchliwość | |
| 5.4 | Urwanie ręki i głowy z widoku ofiary (Gore) | nie wywołuje mdłości; da się wyłączyć (Horror: Gentle/Medium) | |
| 5.5 | Własne dłonie z bliska: chwyt, puszczenie, palce przy spuście i gripie (dłonie jako jedna siatka ze skinningiem) | palce zginają się bez szpar i przeskoków, cień dłoni jest | |

## 6. Świat i atmosfera

| # | Co zrobić | Próg | Wynik |
|---|---|---|---|
| 6.1 | Dekoracje świąteczne i śnieg (grudzień) | gęstość nie zasłania widoku | |
| 6.2 | Pora dnia i mgła w GTA | nie za jasno, neon czytelny | |
| 6.3 | Żywe miasto: tłum zastygający w blackoucie | nie zasłania widoku | |
| 6.4 | Krampus: dzwonki, hala 72 x 40 m | słychać z daleka, droga czytelna | |
| 6.5 | Dźwięk przestrzenny (kroki, szepty, głos potwora z nickiem) | kierunek się zgadza | |
| 6.6 | Muzyka lobby (zapętlony utwór) po Play i Enter VR; wyjście do innego poziomu i powrót | gra od razu bez klikania, zapętla się, milknie poza lobby, nie zagłusza głosów graczy | |
| 6.7 | Scary GTA: lewa gałka wyjmuje telefon nad lewą dłonią; ekran główny, otwarcie każdej z 5 aplikacji prawym laserem, HOME, UP / DOWN | tekst czytelny z 0,5 m, klik w telefon nie strzela z broni, lewa gałka chowa telefon | |
| 6.8 | Telefon: Contacts z dzwoniącą osobą (ACCEPT / DECLINE), Messages z plakietką nieprzeczytanych | przyciski działają jak panel w świecie; na koncie ekipy telefon nie zasłania się z menu modów | |
| 6.9 | Gabinet Hale: złoty tryb pod kufrem w lobby (przykucnij i sięgnij), dzwonienie do 8 m, wibracja do 2 m | da się sięgnąć bez wychodzenia poza strefę; dzwonek słychać z kierunku trybu | |
| 6.10 | Gabinet Hale: panele (zegar, kłódka, szuflady, koło szyfrowe, waga, lustra) laserem | przyciski trafialne z 1-2 m; tekst czytelny; promień światła widoczny | |
| 6.11 | Gabinet Hale: radio (lampka i piszczenie Morse'a), półka z ośmioma rzeczami, maszyna z dźwigniami | lampkę widać z 2 m, dźwięk słychać; kolory rzeczy odróżnialne w goglach; dźwignie widać po przełączeniu | |
| 6.12 | Gabinet Hale: koniec (profesor, tablica z gwiazdkami i top 5), okulary i cylinder profesora na awatarze | tablica czytelna z 2 m; okulary nie zasłaniają widoku w lustrze, cylinder nie wchodzi w twarz | |
| 6.13 | Gabinet Hale część 3: drzwi pętli w pokoju 5 (przeniesienie na początek pokoju), osiem zmian (obraz, świece, krzesło, książki, zegar, wazon, dywan, lampa), maszyna z 5 tarczami i 5 dźwigniami, POWER od 3 graczy | przeniesienie nie wywołuje mdłości (brak wygaszenia ekranu); każdą zmianę widać bez rozróżniania kolorów; dźwignie opadają widocznie po 4 s; POWER i PULL trafialne laserem | |
| 6.14 | Skarb Upiora-Pirata: butelka na beczce w lobby, kawałki mapy na podłodze w sześciu poziomach (dzwonek kompasu, wibracja), kopanie dłonią w piasku zatoki, upiór-pirat, zamek skrzyni | kawałek da się podnieść bez wchodzenia w ścianę; dzwonek słychać z 10 m; kopanie rusza po schyleniu dłoni poniżej 0,3 m i kończy się w ok. 2 s; upiór widoczny z 10 m w nocy; tablice czytelne z 2 m; symbole zamka trafialne laserem | |
| 6.15 | Laboratorium potworów: drzwi LAB w lobby potwora, edytor laserem, model na stole, komora testów, gabloty, tablica bestiariusza, potwór z budowy jako bot solo i jako awatar gracza-potwora | edytor trafialny laserem z 1,5 m; napisy czytelne z 2 m; komora widoczna nad szybą; rogi, kaptur i skrzydła nie zasłaniają widoku potwora i nie migają przy obrocie głowy; model bota widać z 10 m | |

## 7. Dwóch prawdziwych klientów (sieć)

| # | Co zrobić | Próg | Wynik |
|---|---|---|---|
| 7.1 | Host i gość w różnych sieciach (jedno na Wi-Fi, drugie na LTE) | połączenie w ≤ 15 s; jeśli nie, potrzebny TURN (`core/netconfig.js`) | |
| 7.2 | Gość jedzie autem, host patrzy | auto płynne, bez skoków > 1 m | |
| 7.3 | Strzelanie gość ↔ host, trafienia, obrażenia | HP u obu klientów się zgadza | |
| 7.4 | Zaproszenie hosta do poziomu: ACCEPT / DECLINE | gość nie jest ściągany siłą | |
| 7.5 | Wyjście hosta, migracja hosta | pokój przeżywa albo wraca do lobby bez zawieszenia | |

## Jak wpisać wynik

1. Zmień kolumnę „Wynik” (np. `OK 74 FPS` albo `UWAGA: mdłości po 3 min`).
2. Jeśli próg nie przechodzi, dopisz zadanie w `docs/systemy.md` przy odpowiednim wpisie, nie tutaj.
3. Commit: `VR: wyniki listy kontrolnej (data, urządzenie)`.
