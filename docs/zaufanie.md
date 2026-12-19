# Model zaufania

Gra nie ma własnego serwera rozgrywki. Host jednego z graczy jest autorytetem w pokoju, a serwer kont (`bagaboo-api`, poza tym repozytorium) potwierdza tylko tożsamość. Z tego wynikają reguły poniżej.

## Co jest lokalne (i fałszowalne)

- **Zapis gry** (`SAVE`, `core/economy.js`): portfel Bagabucksów, rekordy, osiągnięcia, kosmetyki, Bucks GTA. Podpis FNV z solą w kodzie wykrywa przypadkowe uszkodzenie, nie fałszerstwo. Każdy, kto otworzy konsolę, może dać sobie dowolną liczbę.
- **Rekordy czasów i wyniki** w poziomach: liczone u gracza. Nie ma rankingu online, więc nie ma komu ich fałszować na szkodę innych.
- **Zakupy w sklepach** (Become the Monster, Ammu-Nation, ubrania, paliwo): portfel jest lokalny, host nie zna salda gościa. Host sprawdza tylko to, co może zmierzyć z własnego widoku (odległość od lady, odnowienie), nie to, że zapłacono.

Konsekwencja: nic, co gracz zapisuje lokalnie, nie może dawać przewagi NAD INNYMI graczami w pokoju. Przedmioty z lokalnego portfela są kosmetyką albo efektem widocznym tylko u kupującego.

## Co sprawdza host

- **Stan gracza** (`core/statelogic.js`): każde pole z wiadomości `playerUpdate` przechodzi `cleanState` (skończone liczby, zakresy, białe listy, długości). Gość przyjmuje stan od hosta przez ten sam walidator.
- **Częstość wiadomości**: wiadro żetonów na połączenie (150/s, salwa 200). Uporczywy zalew odłącza gościa.
- **Pozycje**: rundy, trafienia, łapanie i napady liczy host z WŁASNEGO widoku głów graczy, nigdy z pozycji zgłoszonej w osobnej wiadomości.
- **Wiadomości trybów i poziomów**: każda przechodzi przez własny `clean*` (limity, typy, białe listy).
- **Gabinet Profesora Hale** (`levels/hale.js`, `core/halelogic.js`): zagadki pokoi liczy host (albo gracz solo); gość wysyła tylko akcje (`cleanAction`: znany rodzaj i liczba z zakresu), a host przyjmuje je wyłącznie od gracza, którego stan mówi, że jest w gabinecie. Gość przyjmuje od hosta tylko stan po `cleanState` (zakresy, długości tablic, przycięte czasy). Tryby, cyfry i otwarcie regału są lokalne (`SAVE.hale`): oszust otworzy sobie gabinet, ale nie zmieni zagadek innych graczy. W grupie PULL maszyny (pokój 6) muszą nacisnąć wszyscy w ciągu 3 s, a od 3 graczy wszyscy oprócz tego, kto trzyma POWER: host liczy to po identyfikatorze nadawcy wiadomości (`pullCheck`, trzymający zasilanie zapamiętany przy akcji `power`), a nie po tym, co zgłasza klient. Drzwi pętli w pokoju 5 sprawdza klient u siebie (pozycja gracza), ale host przyjmuje akcję `loop` tylko, gdy logika pozwala (`loopOpen`); oszust może więc jedynie przejść pętlę szybciej, nie zgadnie za drużynę. Bieg dnia (`daily`) host przełącza tylko w sieni przed pierwszym ruchem; sygnał Morse'a w radiu odtwarza się lokalnie i nie idzie przez sieć. Nagrody, gwiazdki i ranking (`finishRun`) każdy gracz zapisuje u siebie z ostatniego czystego stanu.
- **Racing League** (`levels/racing.js`, `core/racinglogic.js`): postęp (bramki po kolei, tylko przecięcie odcinka w przód, bez skoku ponad 12 m), kolejność i czasy mety liczy host z własnego widoku głów i własnego zegara; gość wysyła wyłącznie głos na tor (`cleanAction`), przyjmowany tylko od gracza na torze w czekaniu lub wynikach i poza Grand Prix. Gość przyjmuje stan hosta przez `cleanState` (id z białej listy znaków, najwyżej 16, liczby w zakresie, postęp nie większy niż liczba bramek), a numer toru przy wczytaniu przez `cleanData`. Rekordy, medale i nagrody są lokalne (jak wszystkie zapisy).
- **Skarb Upiora-Pirata** (`levels/cove.js`, `core/treasurelogic.js`): kopanie, zamek skrzyni i upiora liczy host (albo gracz solo); gość wysyła tylko akcje (`cleanAction`), host przyjmuje kopanie z odległości do 2,4 m od własnego widoku głowy i z limitem 4 jednostek/s na gracza, symbol tylko przy skrzyni; stan od hosta przechodzi przez `cleanState`, a dane wejścia przez `cleanData`. Łańcuch mapy i nagrody są lokalne (`SAVE.treasure`).
- **Laboratorium potworów** (`levels/monster.js`, `core/mlablogic.js`): budowę gracza-potwora host przyjmuje tylko po `cleanBuild` (znane części, budżet 10) i tylko od graczy na poziomie `monster`; gość czyści budowę od hosta tak samo. Zasięg łapania i bota liczy host z budowy, szybkość ruchu potwora ustawia jego klient (jak wcześniej x1,15, nie jest sprawdzana). Tablica bestiariusza (`cleanBoard`, `cleanEntry`) pokazuje liczniki zgłoszone przez graczy.
- **Chwyt, rzut i urywanie w Become the Monster**: host decyduje z własnego widoku dłoni i zacisku potwora (`grabTick`); ofiara tylko wykonuje stan hosta (`cleanHold`, `cleanThrow`: prędkość rzutu najwyżej 12 m/s, każdy rzut raz). Gość nie może nikogo chwycić ani rzucić własną wiadomością, bo wiadomości poziomu od gościa nie idą do innych gości.

## Tożsamość i uprawnienia

- Nick zgłoszony przez klienta (`profile.name`) NIE daje żadnych uprawnień. Rangi, bany i listy liczą się z nicku potwierdzonego dowodem (`conn.vNick`).
- Wszystkie decyzje o zaufaniu idą przez `trustOf(id)` w `core/network.js` (nick, ranga, ekipa, menu moderatora). Nowa rola lub uprawnienie dopisuje się tam, nie w kolejnym rozproszonym `rankOf(...)`.
- Nicki ekipy (`RESERVED_NICKS`) wymagają dowodu z serwera kont albo klucza lokalnego (`core/staffkey.js`). Host też dowodzi tożsamości gościom (`hostProof`).

## Czego ta gra NIE gwarantuje

- Ochrony przed hostem, który modyfikuje własną grę (host jest autorytetem w swoim pokoju).
- Prywatności adresów IP: WebRTC ujawnia adresy uczestnikom pokoju (i serwerowi STUN/TURN).
- Uczciwych rankingów online. Gdyby miały powstać, wymagają serwera, który sam liczy wyniki z danych zdarzeń, a nie przyjmuje wyniku od klienta.

## Łączność

Domyślnie gra używa publicznego PeerJS Cloud i publicznego STUN. Bez TURN gracze za symetrycznym NAT nie połączą się. Własny serwer sygnalizacyjny i TURN ustawia się w `core/netconfig.js` (`NET_CONFIG`) albo w `localStorage` pod kluczem `bagaboo_net` (ten sam format), bez przebudowy gry. Poświadczenia TURN w kodzie strony są jawne dla graczy: używaj poświadczeń czasowych.
