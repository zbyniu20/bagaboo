// ==========================================
// SCARY GTA: SPIS SEKRETÓW I PROSTE PODPOWIEDZI (czysta logika, bez THREE). Jedno źródło prawdy dla (1) podpowiedzi na telefonie (pickHint: rotuje po grupach, pomija znalezione) i (2) pliku dla graczy (tools/gtasecrets-doc.mjs
// buduje z niego docs/gta-secrets.html z rozwiązaniami). Podpowiedź (`hint`) jest po angielsku, prosta i bez współrzędnych, mieści się w dwóch liniach telefonu (najwyżej MAX_HINT znaków ASCII); rozwiązanie (`answer`) jest po polsku
// i trafia tylko do pliku, nigdy do gry. Grupy śledzone w zapisie (jajka, skoki, sprawa detektywa, spotkania, paczki-graffiti) mają podpowiedź w grze; "ciekawostki" (TRIVIA) to mechaniki bez zapisu, są tylko w pliku.
// Test: tests/logic.mjs (blok "spis sekretów GTA") pilnuje, że KAŻDE id z gtaeggs, gtastunts, gtamystery i gtaencounters ma wpis. Nowy sekret = wpis w jego module ORAZ tutaj (test to wymusza).
// ==========================================
import { EGGS, EGG_IDS } from './gtaeggs.js';
import { DEFS as STUNT_DEFS } from './gtastunts.js';
import { CLUES } from './gtamystery.js';
import { ENC, NAMES as ENC_NAMES } from './gtaencounters.js';

export const SEC = { PERIOD: 9, MAX_HINT: 112 };   // sekundy na jedną podpowiedź i najdłuższa podpowiedź (dwie linie po 56 znaków)
export const GROUPS = ['eggs', 'mystery', 'encounters', 'stunts', 'tags'];
export const GROUP_NAMES = { eggs: 'Easter eggi', mystery: 'Tajemnica "Zaginiony detektyw"', encounters: 'Dziwne spotkania', stunts: 'Skoki kaskaderskie', tags: 'Paczki-graffiti', trivia: 'Ciekawostki i ukryte mechaniki' };

// Proste podpowiedzi (EN) i rozwiązania (PL) jajek
const EGG_TEXT = {
    duck: { hint: 'Climb the radio tower. Something yellow sits on top.', answer: 'Wejdź po rusztowaniu na wieżę radiową i dotknij dłonią złotej kaczki na szczycie.' },
    slots: { hint: 'Go into the casino. Find the gold slot machine and pull it.', answer: 'W kasynie stoi jeden złoty automat. Pociągnij dłonią jego dźwignię: posypią się monety.' },
    room13: { hint: 'Stand still next to the bloody bed in the motel for a while.', answer: 'Pokój 13 w motelu: stań nieruchomo przy skrwawionym łóżku przez ok. 8 s. Usłyszysz szept z twoim nickiem, a przed szafą pojawi się postać.' },
    kraken: { hint: 'Stand at the end of the pier and stare at the water.', answer: 'Na końcu pirsu patrz w morze ok. 6 s. Z wody wynurza się wielkie oko.' },
    dumpster: { hint: 'Knock on a dumpster three times with your hand.', answer: 'Jeden ze śmietników jest zajęty: zapukaj w niego trzy razy dłonią (w VR) albo trzy razy w klawisz akcji.' },
    sixth: { hint: 'Get five stars, climb the crane, stand still on top.', answer: 'Zdobądź 5 gwiazdek poszukiwania, wejdź na szczyt dźwigu i stój tam nieruchomo ok. 8 s. Radio powie "stand down", ale ciepło się nie zmieni.' },
    rooftop: { hint: 'Go to the casino roof and shout into your microphone.', answer: 'Na dachu kasyna krzyknij do mikrofonu (głośno, ok. 0,3 s). Usłyszysz echo. Policja słyszy krzyk jak zwykle.' },
    ghost: { hint: 'Ride a getaway pickup during a blackout.', answer: 'W trakcie blackoutu jedź pickupem ucieczki po szynach. Na pace stoi milcząca pasażerka-widmo; jajko liczy się po ok. 5 s takiej jazdy, gdy dojedziesz do celu.' }
};
const MYSTERY_TEXT = {
    radio: { hint: 'Wait for a storm and listen to the police radio.', answer: 'W czasie burzy (ok. 14 s po jej początku) dyspozytor mówi o jednostce 9 i wiadomości na ścianie. Powtarza to co 60 s, dopóki nie odczytasz wskazówki.' },
    wall: { hint: 'In motel room 13, look at the back wall in a blackout.', answer: 'Napis UNIT 9 i trzy cyfry (317) na tylnej ścianie pokoju 13 widać tylko w blackoucie; patrz na niego ok. 1,2 s z 3,5 m.' },
    boothA: { hint: 'Find a phone booth and type the three digits.', answer: 'Budka telefoniczna A (klawiatura): wpisz 317. Głos wskazuje dźwig. Trzy złe numery blokują budkę na 20 s.' },
    crate: { hint: 'Look at the east foot of the crane for a crate.', answer: 'Po budce A pojawia się skrzynka u wschodniej stopy dźwigu. Notatka w środku: BADGE 4096.' },
    boothB: { hint: 'Call the booth near the harbour. Use the badge number.', answer: 'Budka B przy pirsie odpowiada dopiero po skrzynce: wpisz 4096. Głos mówi, że jednostka 9 czeka na końcu pirsu.' },
    case: { hint: 'Go to the end of the pier and open the briefcase.', answer: 'Na pirsie przed drzwiami EXIT pojawia się walizka (po budce B). Dotknij jej: sprawa zamknięta, osiągnięcie gta_detective (czapka detektywa).' }
};
const ENC_TEXT = {
    hitchhiker: { hint: 'At night, watch the roadside for a hitchhiker. Walk up to him.', answer: 'Co 100-170 s przy krawężniku 30-75 m od ciebie staje autostopowicz-widmo (radio zapowiada go ze stroną miasta). Podejdź na 4 m, zanim zniknie po 90 s.' },
    limo: { hint: 'In a blackout, a black limo rolls down the boulevard. Get close.', answer: 'Tylko w blackoucie bezszelestna czarna limuzyna jedzie bulwarem. Liczy się, gdy przejedzie bliżej niż 11 m.' },
    sealights: { hint: 'In a storm or blackout, look at the sea from far away.', answer: 'W burzy albo blackoucie patrz ok. 4 s na morze za pirsem z odległości do 70 m: pulsują tam czerwone światła.' }
};
const TAG_TEXT = { hint: 'Touch hidden graffiti packages in alleys, on scaffolds and on the crane.', answer: '13 paczek-graffiti: 10 leży w zaułkach starego miasta, reszta na rusztowaniach kasyna i wieży oraz na dźwigu. Dotknięcie dłonią płaci 25 Bagabucksów raz; 6 paczek daje premię 100, a 13 premię 300. Telefon z mapą pokazuje licznik TAGS.' };

const nameOfEgg = (id) => (EGGS.find(e => e.id === id) || { name: id }).name;
const stuntAnswer = (d) => 'Start na dachu "' + d.from + '", lądowanie na dachu "' + d.to + '" (klucze budynków z mapy miasta). Wybij się z pasa przy krawędzi i wyląduj w strefie celu; brak obrażeń od upadku. ' + (d.after ? 'Najpierw musisz wylądować na dachu startowym. ' : '') + 'Podpowiedź: ' + d.hint;

// Pełny spis sekretów śledzonych w zapisie: { id, group, name, hint, answer }
export const LIST = [].concat(
    EGG_IDS.map(id => ({ id: 'egg:' + id, group: 'eggs', name: nameOfEgg(id), hint: EGG_TEXT[id] ? EGG_TEXT[id].hint : '', answer: EGG_TEXT[id] ? EGG_TEXT[id].answer : '' })),
    CLUES.map(id => ({ id: 'clue:' + id, group: 'mystery', name: 'Clue: ' + id, hint: MYSTERY_TEXT[id] ? MYSTERY_TEXT[id].hint : '', answer: MYSTERY_TEXT[id] ? MYSTERY_TEXT[id].answer : '' })),
    ENC.IDS.map(id => ({ id: 'enc:' + id, group: 'encounters', name: ENC_NAMES[id] || id, hint: ENC_TEXT[id] ? ENC_TEXT[id].hint : '', answer: ENC_TEXT[id] ? ENC_TEXT[id].answer : '' })),
    STUNT_DEFS.map(d => ({ id: 'stunt:' + d.id, group: 'stunts', name: d.name, hint: d.hint, answer: stuntAnswer(d) })),
    [{ id: 'tags', group: 'tags', name: 'Graffiti packages', hint: TAG_TEXT.hint, answer: TAG_TEXT.answer }]
);

// Ciekawostki i ukryte mechaniki bez zapisu postępu (tylko w pliku)
export const TRIVIA = [
    { name: 'Pay \'n\' Spray', answer: 'Dwie kabiny lakiernicze w mieście. Stój w bezruchu 2 s w pierścieniu: za 100 Bucks GTA poziom poszukiwania spada do zera. Odnowienie 90 s; nie działa, gdy policja widziała cię w ostatnich 4 s.' },
    { name: 'Przebranie w kryjówce', answer: 'Stój 2,5 s nieruchomo przy kryjówce (safehouse): przez 60 s policja widzi cię słabiej (zasięg wzroku x0,65).' },
    { name: 'Sklep z ubraniami', answer: 'W sklepach (te same budynki, w których jest kasa do napadu) 3 s bezruchu kupuje "nowy wygląd" za 300 Bucks GTA: policja widzi cię słabiej przez 120 s i spada jedna gwiazdka, jeśli nikt cię w tej chwili nie widzi.' },
    { name: 'Kryjówki-śmietniki', answer: 'Ukryty przy śmietniku tracisz ciepło szybciej, a policja nie wspina się na dachy. Dachy i linie transportu to też ucieczka.' },
    { name: 'Dźwig z liną', answer: 'Na placu stoi dźwig (chwytny jak rusztowanie). Z jego szczytu prowadzi lina zjazdowa na bulwar; to też miejsce jajka "szósta gwiazdka" i skrzynki sprawy detektywa.' },
    { name: 'Dźwignia prądu przy kasynie', answer: 'W zaułku obok kasyna dźwignia wyłącza neon i światło kwartału na 45 s, a policja w promieniu 38 m widzi o połowę mniej. Odnowienie 150 s.' },
    { name: 'Sejf w banku', answer: 'Klawiatura w banku przyjmuje kod dnia (inny niż w aneksie lobby). Kod pokazuje paragon na stacji benzynowej. Wypłata 3000 Bucks GTA raz na dobę, ale otwarcie włącza alarm (+30 ciepła).' },
    { name: 'Noc: blackout i horda', answer: 'Po ok. 150 s gry zaczyna się blackout (40 s): gasną latarnie i neony. Potem horda (60 s): 4 policjantów-zombie szuka cię celowo. Potem przerwa 200-300 s. Wiele sekretów działa tylko w blackoucie.' },
    { name: 'Napad dnia', answer: 'Co dzień (data UTC) dyspozytor wskazuje jedną z toreb jako cel z czasem docelowym 210-359 s. Wyjście z tą torbą w limicie czasu płaci raz na dobę.' },
    { name: 'DJ Hollow', answer: 'Radio Hollow co 50-95 s rzuca upiorną uwagę zależną od miasta (horda, blackout, gwiazdki, burza, sprawa detektywa). Czasem mówi twoim nickiem z lokalnego zapisu.' },
    { name: 'Billboardy', answer: 'Do 6 neonowych reklam z horrorem na budynkach (HOLLOW BEACH, DEAD AIR FM, SMILE, SLEEP IS FOR THE LIVING, NOBODY IS DRIVING, SCARY CITY VI). W blackoucie gasną razem z neonami.' },
    { name: 'Manekiny w witrynach', answer: 'Cztery manekiny w witrynach poruszają się tylko wtedy, gdy na nie nie patrzysz (do 14 m, nigdy bliżej niż 2,6 m).' },
    { name: 'Przechodnie w blackoucie', answer: 'W blackoucie przechodnie w promieniu 45 m zastygają i patrzą na ciebie, a gdy odwrócisz wzrok, skradają się. Gdy światło wraca, znikają.' },
    { name: 'Okrąg poszukiwań', answer: 'Gdy policja traci cię z oczu, szuka w okręgu wokół ostatniego miejsca zauważenia. Wyjdź z okręgu i pozostań niewidziany 5 s, a stracisz wszystkie gwiazdki.' },
    { name: 'Szyby aut', answer: 'Auta z kabiną trzeba najpierw rozbić pięścią (szybka dłoń przy oknie albo klawisz H); motocykle i buggy są odkryte. Kradzież to alarm (+30 ciepła).' },
    { name: 'Mokra jezdnia i pora dnia', answer: 'W deszczu auto ma słabszą przyczepność. Cykl noc-świt-dzień-zmierzch trwa ok. 14 min, a w dzień policja widzi lepiej, w burzy gorzej.' },
    { name: 'Łowca nagród', answer: 'Przy 3+ gwiazdkach rośnie nagroda za twoją głowę. Od 1500 wypuszczany jest łowca nagród (wolniejszy od ciebie, cios z telegrafem 1,2 s). Śmierć zeruje nagrodę.' }
];

// ----- podpowiedź na telefon -----
// st: { eggs: [id], stunts: [id], clues: [id], enc: [id], tagsLeft: liczba, note: napis }; zwraca { group, id, text } albo null, gdy nic nie zostało.
// Grupy bez niezaliczonych pozycji są pomijane; grupy zmieniają się co SEC.PERIOD s po kolei, a w obrębie grupy pozycje też po kolei (kolejny obrót).
// Sprawa detektywa pokazuje TYLKO następny krok (kolejne wskazówki wymagają poprzednich), a gdy gracz ma już jakąś wskazówkę, jej notatka z telefonu.
const list = (a) => (Array.isArray(a) ? a : []);
export function candidates(st) {
    const s = st || {}, out = {};
    const eggs = list(s.eggs), stunts = list(s.stunts), clues = list(s.clues), enc = list(s.enc);
    out.eggs = LIST.filter(e => e.group === 'eggs' && !eggs.includes(e.id.slice(4)));
    const nextClue = CLUES.find(id => !clues.includes(id));
    out.mystery = nextClue ? LIST.filter(e => e.id === 'clue:' + nextClue).map(e => (clues.length && typeof s.note === 'string' && s.note ? Object.assign({}, e, { hint: s.note }) : e)) : [];
    out.encounters = LIST.filter(e => e.group === 'encounters' && !enc.includes(e.id.slice(4)));
    out.stunts = LIST.filter(e => e.group === 'stunts' && !stunts.includes(e.id.slice(6)));
    out.tags = (+s.tagsLeft > 0) ? LIST.filter(e => e.group === 'tags') : [];
    return out;
}
export function pickHint(st, t) {
    const c = candidates(st), groups = GROUPS.filter(g => c[g].length > 0); if (!groups.length) return null;
    const slot = Math.max(0, Math.floor((Number.isFinite(+t) ? +t : 0) / SEC.PERIOD)), g = groups[slot % groups.length], items = c[g], e = items[Math.floor(slot / groups.length) % items.length];
    return { group: g, id: e.id, text: e.hint };
}

// Kontrola spisu: każdy sekret z modułów ma podpowiedź i rozwiązanie, podpowiedzi są ASCII i się mieszczą (zwraca listę problemów)
export function secretProblems() {
    const bad = [];
    for (const e of LIST) {
        if (!e.hint || e.hint.length > SEC.MAX_HINT || !/^[A-Za-z0-9 ,.'!?:;"()\-]+$/.test(e.hint)) bad.push('hint of ' + e.id + ' is missing, too long or not ASCII');
        if (!e.answer || e.answer.length < 20) bad.push('answer of ' + e.id + ' is missing');
    }
    if (new Set(LIST.map(e => e.id)).size !== LIST.length) bad.push('duplicate ids in the secret list');
    for (const q of TRIVIA) if (!q.name || !q.answer) bad.push('trivia entry without text');
    return bad;
}
