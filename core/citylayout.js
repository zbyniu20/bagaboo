// ==========================================
// SCARY GTA: UKŁAD MIASTA (czysta logika, bez THREE; używa go levels/scarygta.js, testy: tests/logic.mjs).
// Miasto 670 x 419 m (ok. 280 700 m^2, 2x poprzednie 480 x 305; wcześniej 4x dawne 240 x 150), nocne, neonowe: siatka 17 x 10 kwartałów po 24 m (ulice 14 m; wiersze j 0-2 leżą nad bulwarem jak dawniej, wiersze j 3-9 NA PÓŁNOC od wiersza 0), bulwar, plaża z pirsem i marina. Kwartał dzieli się na cztery działki 10 m
// z zaułkami 4 m (zaułek da się przeskoczyć po dachach, ulicy 14 m nie). Układ jest deterministyczny (ziarno), a budynki specjalne (bank, kasyno, jubiler, stacja benzynowa,
// wieża radiowa) są zadane w tabeli. Chunk = jeden kwartał (poza renderem, gdy gracz jest dalej niż VIS_R, tnie to budżet rysowania).
// Reguły ruchu (po zmianie tempa gracza na 1,15): ulice >= 12 m, zaułki <= 5 m, ściany budynków śliskie (GRIP), wspinaczka tylko po rusztowaniach (SCAFFOLD).
// ==========================================
export const CITY = {
    X0: -80, X1: 590, Z0: -344, Z1: 75, GX: -69, GZ: -70, PITCH: 38, BLOCK: 24, COLS: 17, COLS_BASE: 4, COLS_OLD: 6, COLS_P1: 12, ROWS: 10, ROWS_OLD: 3, ROWS_P1: 7, LOT: 10, ALLEY: 4, STREET: 14, MIN_AREA: 280000, P1: { X1: 400, Z0: -230 },
    MAX_H: 48, BLV: [30, 50], BEACH_Z: 50, SEA_Z: 58, PIER: { x: 0, z0: 52, z1: 72, w: 5 }, VIS_R: 85, GRIP: 0.3, WALL_T: 0.6, DOOR_W: 3.2,
    SPAWN: [0, 1, 56], EXIT: [0, 0, 70], EXIT_R: 3.2
};
// Dawne miasto to kolumny 0-5 w wierszach 0-2 (kolumny 0-3: ciąg losowy Rb, 4-5: Re), a reszta (kolumny 6-11 wierszy 0-2 i wiersze 3-6) to NOWE DZIELNICE z trzeciego, osobnego generatora (patrz buildCity), więc dawne budynki się nie zmieniły.
// Role: downtown (wieżowce), casino, old (stare miasto), motel, industrial, warehouse, plaza, marina oraz nowe: suburb (osiedle niskich domów), mall (niskie, szerokie centra handlowe), docks (port towarowy), park (jak plac: bez budynków, palmy).
export const ROLES = [
    ['downtown', 'downtown', 'casino', 'casino', 'downtown', 'industrial', 'downtown', 'downtown', 'mall', 'suburb', 'suburb', 'suburb', 'suburb', 'mall', 'campus', 'campus', 'farm'],
    ['old', 'old', 'motel', 'industrial', 'casino', 'old', 'old', 'casino', 'mall', 'suburb', 'suburb', 'park', 'suburb', 'hospital', 'hospital', 'park', 'suburb'],
    ['marina', 'plaza', 'motel', 'warehouse', 'warehouse', 'plaza', 'motel', 'docks', 'docks', 'docks', 'warehouse', 'suburb', 'docks', 'container', 'container', 'docks', 'warehouse'],
    ['old', 'old', 'old', 'downtown', 'downtown', 'downtown', 'downtown', 'mall', 'mall', 'suburb', 'suburb', 'suburb', 'mall', 'stadium', 'stadium', 'suburb', 'suburb'],
    ['old', 'park', 'old', 'downtown', 'casino', 'downtown', 'downtown', 'suburb', 'suburb', 'suburb', 'park', 'suburb', 'suburb', 'park', 'suburb', 'hospital', 'campus'],
    ['industrial', 'industrial', 'warehouse', 'industrial', 'park', 'downtown', 'suburb', 'suburb', 'park', 'suburb', 'suburb', 'suburb', 'suburb', 'suburb', 'suburb', 'park', 'farm'],
    ['industrial', 'warehouse', 'industrial', 'docks', 'docks', 'warehouse', 'industrial', 'suburb', 'suburb', 'suburb', 'suburb', 'suburb', 'suburb', 'suburb', 'farm', 'farm', 'farm'],
    ['downtown', 'downtown', 'casino', 'downtown', 'campus', 'campus', 'hospital', 'mall', 'suburb', 'suburb', 'suburb', 'suburb', 'airport', 'airport', 'airport', 'airport', 'airport'],
    ['old', 'industrial', 'warehouse', 'downtown', 'stadium', 'stadium', 'park', 'suburb', 'suburb', 'park', 'suburb', 'suburb', 'runway', 'runway', 'runway', 'runway', 'runway'],
    ['industrial', 'container', 'container', 'warehouse', 'industrial', 'suburb', 'suburb', 'suburb', 'farm', 'farm', 'farm', 'suburb', 'airport', 'farm', 'farm', 'airport', 'airport']
];
export const ROLE_H = { downtown: [22, 44], casino: [9, 16], old: [8, 14], motel: [6, 9], industrial: [8, 12], warehouse: [7, 9], plaza: [4, 5], marina: [3, 4], suburb: [5, 9], mall: [4, 7], docks: [4, 9], park: [3, 4],
    airport: [6, 10], runway: [3, 4], stadium: [12, 18], hospital: [10, 18], campus: [6, 12], container: [4, 8], farm: [3, 4] };
// Druga rozbudowa dokłada role: airport (hangary i terminale), runway (pas startowy: otwarty teren z oznaczeniami), stadium (wielkie hale), hospital (szpital), campus (uniwersytet), container (port kontenerowy), farm (pola: otwarty teren)
export const OPEN_ROLES = ['plaza', 'marina', 'park', 'runway', 'farm'];   // kwartały bez zwykłych budynków (plac, marina, park, pas startowy, pola): bez śmietnika, graffiti i autostopowicza
export const isOpenRole = (role) => OPEN_ROLES.includes(role);
// Dawne miasto (wiersze 0-2, kolumny 0-5)
export const isOldBlock = (i, j) => i < CITY.COLS_OLD && j < CITY.ROWS_OLD;
// Druga rozbudowa (kolumny 12-16 i wiersze 7-9): ma osobny generator losowy, więc dawne i pierwsze nowe dzielnice (miasto 480 x 305 m, `CITY.P1`) są bez zmian
export const isP2Block = (i, j) => i >= CITY.COLS_P1 || j >= CITY.ROWS_P1;
// Kwartał (i, j): prostokąt i środek
// Wiersze j 0-2 idą na południe od GZ (jak dawniej), wiersze j >= 3 leżą na PÓŁNOC od wiersza 0: j=3 -> GZ - PITCH, j=6 -> GZ - 4 * PITCH (z0 = GZ - PITCH * (j - 2))
export const rowZ = (j) => j < CITY.ROWS_OLD ? CITY.GZ + CITY.PITCH * j : CITY.GZ - CITY.PITCH * (j - CITY.ROWS_OLD + 1);
export const blockRect = (i, j) => { const x0 = CITY.GX + CITY.PITCH * i, z0 = rowZ(j); return { x0: x0, x1: x0 + CITY.BLOCK, z0: z0, z1: z0 + CITY.BLOCK }; };
export const lotRect = (i, j, k) => { const b = blockRect(i, j), a = k % 2, c = Math.floor(k / 2), x0 = b.x0 + a * (CITY.LOT + CITY.ALLEY), z0 = b.z0 + c * (CITY.LOT + CITY.ALLEY); return { x0: x0, x1: x0 + CITY.LOT, z0: z0, z1: z0 + CITY.LOT }; };
export const chunkId = (i, j) => i + ',' + j;
export const chunkCenter = (i, j) => { const b = blockRect(i, j); return [(b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2]; };
// Budynki specjalne: klucz "i,j,k". hollow: parter z drzwiami (strona S/N/E/W) i wysokością bazy; scaffold: rusztowanie do wspinania na dach (strona); bag: torba łupu
export const SPECIAL = {
    '1,0,0': { name: 'bank', h: 38, hollow: { door: 'S', baseH: 6 }, bag: 'bank' },
    '2,0,0': { name: 'casino', h: 46, scaffold: { face: 'S' }, bag: 'casino', roofBag: true },
    '1,1,0': { name: 'jewelry', h: 8, hollow: { door: 'S', baseH: 8 }, bag: 'jewelry' },
    '3,1,0': { name: 'gas', h: 5, hollow: { door: 'W', baseH: 5 }, bag: 'gas' },
    '3,0,3': { name: 'radio', h: 42, scaffold: { face: 'W' }, bag: 'radio', roofBag: true, tower: true },
    '4,1,0': { name: 'ammu', h: 6, hollow: { door: 'W', baseH: 5 } },   // AMMU-NATION (wschodnia dzielnica): sklep z bronią, wnętrze w INTERIORS; bez torby
    // ----- NOWE DZIELNICE (kolumny 6-11 wierszy 0-2 i wiersze 3-6): obiekty do obrabowania w każdej dzielnicy, wszystkie BEZ toreb (toreb jest dokładnie 6). Klucze i drzwi pilnuje cityProblems (drzwi od ulicy). -----
    // 3 banki (puste wnętrze, bez rusztowania)
    '7,0,2': { name: 'bank', h: 30, hollow: { door: 'S', baseH: 6 } }, '5,3,3': { name: 'bank', h: 28, hollow: { door: 'S', baseH: 6 } }, '5,5,1': { name: 'bank', h: 34, hollow: { door: 'N', baseH: 6 } },
    // 2 kasyna (wnętrze: INTERIORS kind 'casino')
    '4,4,1': { name: 'casino', h: 16, hollow: { door: 'N', baseH: 5 } }, '7,1,3': { name: 'casino', h: 14, hollow: { door: 'S', baseH: 5 } },
    // 5 jubilerów
    '6,0,1': { name: 'jewelry', h: 8, hollow: { door: 'N', baseH: 8 } }, '3,3,2': { name: 'jewelry', h: 8, hollow: { door: 'S', baseH: 8 } }, '8,3,0': { name: 'jewelry', h: 8, hollow: { door: 'N', baseH: 8 } },
    '0,4,3': { name: 'jewelry', h: 8, hollow: { door: 'S', baseH: 8 } }, '8,1,1': { name: 'jewelry', h: 8, hollow: { door: 'E', baseH: 8 } },
    // 6 stacji benzynowych
    '11,0,2': { name: 'gas', h: 5, hollow: { door: 'S', baseH: 5 } }, '9,3,2': { name: 'gas', h: 5, hollow: { door: 'W', baseH: 5 } }, '0,5,1': { name: 'gas', h: 5, hollow: { door: 'N', baseH: 5 } },
    '5,6,2': { name: 'gas', h: 5, hollow: { door: 'S', baseH: 5 } }, '10,5,3': { name: 'gas', h: 5, hollow: { door: 'E', baseH: 5 } }, '8,2,0': { name: 'gas', h: 5, hollow: { door: 'W', baseH: 5 } },
    // 5 nowych sklepów AMMU-NATION (wnętrze: INTERIORS kind 'ammu')
    '10,0,0': { name: 'ammu', h: 6, hollow: { door: 'W', baseH: 5 } }, '2,3,1': { name: 'ammu', h: 6, hollow: { door: 'N', baseH: 5 } }, '7,5,0': { name: 'ammu', h: 6, hollow: { door: 'W', baseH: 5 } },
    '2,6,3': { name: 'ammu', h: 6, hollow: { door: 'E', baseH: 5 } }, '9,2,1': { name: 'ammu', h: 6, hollow: { door: 'E', baseH: 5 } },
    // wieże z rusztowaniem do wspinania (bez toreb, bez bonusu dachu): wspinaczka jest dostępna w różnych dzielnicach
    '4,3,1': { name: 'tower', h: 46, scaffold: { face: 'N' } }, '6,4,0': { name: 'tower', h: 40, scaffold: { face: 'W' } }, '7,0,0': { name: 'tower', h: 44, scaffold: { face: 'N' } },
    '0,3,0': { name: 'tower', h: 34, scaffold: { face: 'W' } }, '3,6,1': { name: 'tower', h: 36, scaffold: { face: 'N' } }, '11,3,3': { name: 'tower', h: 28, scaffold: { face: 'E' } },
    // ----- DRUGA ROZBUDOWA (kolumny 12-16 i wiersze 7-9; generator Rp): kolejne obiekty do obrabowania i wieże, znów BEZ toreb. Liczby: NEW_SPECIAL2. -----
    // 3 banki
    '0,7,2': { name: 'bank', h: 32, hollow: { door: 'S', baseH: 6 } }, '3,7,3': { name: 'bank', h: 36, hollow: { door: 'E', baseH: 6 } }, '12,3,3': { name: 'bank', h: 26, hollow: { door: 'E', baseH: 6 } },
    // 2 kasyna
    '2,7,0': { name: 'casino', h: 15, hollow: { door: 'N', baseH: 5 } }, '7,7,1': { name: 'casino', h: 13, hollow: { door: 'E', baseH: 5 } },
    // 4 jubilerzy
    '13,0,3': { name: 'jewelry', h: 8, hollow: { door: 'S', baseH: 8 } }, '12,3,0': { name: 'jewelry', h: 8, hollow: { door: 'N', baseH: 8 } }, '7,7,0': { name: 'jewelry', h: 8, hollow: { door: 'N', baseH: 8 } }, '3,8,2': { name: 'jewelry', h: 8, hollow: { door: 'W', baseH: 8 } },
    // 5 stacji benzynowych (jedna na lotnisku)
    '16,1,3': { name: 'gas', h: 5, hollow: { door: 'E', baseH: 5 } }, '12,4,1': { name: 'gas', h: 5, hollow: { door: 'N', baseH: 5 } }, '8,8,2': { name: 'gas', h: 5, hollow: { door: 'W', baseH: 5 } },
    '12,7,3': { name: 'gas', h: 5, hollow: { door: 'S', baseH: 5 } }, '4,9,3': { name: 'gas', h: 5, hollow: { door: 'S', baseH: 5 } },
    // 4 sklepy AMMU-NATION
    '1,7,3': { name: 'ammu', h: 6, hollow: { door: 'E', baseH: 5 } }, '9,7,3': { name: 'ammu', h: 6, hollow: { door: 'S', baseH: 5 } }, '16,4,2': { name: 'ammu', h: 6, hollow: { door: 'W', baseH: 5 } }, '10,8,1': { name: 'ammu', h: 6, hollow: { door: 'E', baseH: 5 } },
    // 6 wież z rusztowaniem (jedna to wieża kontrolna lotniska)
    '1,7,0': { name: 'tower', h: 44, scaffold: { face: 'N' } }, '14,0,0': { name: 'tower', h: 40, scaffold: { face: 'N' } }, '15,4,3': { name: 'tower', h: 34, scaffold: { face: 'E' } },
    '12,7,0': { name: 'tower', h: 36, scaffold: { face: 'N' } }, '16,7,1': { name: 'tower', h: 38, scaffold: { face: 'E' } }, '0,9,3': { name: 'tower', h: 32, scaffold: { face: 'E' } }
};
// Które z kluczy SPECIAL należą do drugiej rozbudowy (kolumny 12-16 albo wiersze 7-9)
export const isP2Key = (k) => { const [i, j] = k.split(',').map(Number); return isP2Block(i, j); };
function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
// Wnętrza (core/interiorlogic.js): tabela po ID ISTNIEJĄCYCH budynków, stosowana PO buildCity (buildCity(1337) zostaje bez zmian bajt w bajt: losuje r1-r3 i odcień dla każdej działki,
// więc nowe wpisy w SPECIAL przesunęłyby wysokości i odcienie wszystkich kolejnych budynków). Drzwi zawsze od strony ulicy (działka k: a = k % 2, c = floor(k / 2); zewnętrzne ściany
// k=0 to N i W, k=1 N i E, k=2 S i W, k=3 S i E; ściany od zaułków nie mogą mieć drzwi).
export const INTERIORS = {
    '3,0,0': { kind: 'casino', door: 'W', baseH: 5 }, '2,1,0': { kind: 'motel', door: 'N', baseH: 3.2 },
    '1,1,1': { kind: 'shop', door: 'N', baseH: 4.5 }, '3,2,0': { kind: 'warehouse', door: 'W', baseH: 6 }, '4,1,0': { kind: 'ammu', door: 'W', baseH: 5 },
    // nowe dzielnice: AMMU-NATION i kasyna to budynki specjalne (drzwi i baseH jak w SPECIAL), reszta to zwykłe pełnowymiarowe działki 10 x 10 m
    '10,0,0': { kind: 'ammu', door: 'W', baseH: 5 }, '2,3,1': { kind: 'ammu', door: 'N', baseH: 5 }, '7,5,0': { kind: 'ammu', door: 'W', baseH: 5 }, '2,6,3': { kind: 'ammu', door: 'E', baseH: 5 }, '9,2,1': { kind: 'ammu', door: 'E', baseH: 5 },
    '4,4,1': { kind: 'casino', door: 'N', baseH: 5 }, '7,1,3': { kind: 'casino', door: 'S', baseH: 5 },
    '8,0,1': { kind: 'shop', door: 'N', baseH: 4.5 }, '8,3,1': { kind: 'shop', door: 'N', baseH: 4.5 }, '1,3,0': { kind: 'shop', door: 'N', baseH: 4.5 }, '9,5,2': { kind: 'shop', door: 'S', baseH: 4.5 },
    '3,5,0': { kind: 'warehouse', door: 'W', baseH: 6 }, '1,6,2': { kind: 'warehouse', door: 'S', baseH: 6 }, '8,2,3': { kind: 'warehouse', door: 'S', baseH: 6 },
    '6,2,2': { kind: 'motel', door: 'S', baseH: 3.2 }, '10,2,0': { kind: 'motel', door: 'N', baseH: 3.2 },
    // druga rozbudowa: AMMU-NATION i kasyna to budynki specjalne (drzwi i baseH jak w SPECIAL)
    '1,7,3': { kind: 'ammu', door: 'E', baseH: 5 }, '9,7,3': { kind: 'ammu', door: 'S', baseH: 5 }, '16,4,2': { kind: 'ammu', door: 'W', baseH: 5 }, '10,8,1': { kind: 'ammu', door: 'E', baseH: 5 },
    '2,7,0': { kind: 'casino', door: 'N', baseH: 5 }, '7,7,1': { kind: 'casino', door: 'E', baseH: 5 },
    // druga rozbudowa: 5 sklepów (kind shop), 3 magazyny (każdy ze skrzynią ze strzelbą) i 2 motele
    '0,8,2': { kind: 'shop', door: 'S', baseH: 4.5 }, '15,7,1': { kind: 'shop', door: 'N', baseH: 4.5 }, '14,3,0': { kind: 'shop', door: 'N', baseH: 4.5 }, '16,3,1': { kind: 'shop', door: 'E', baseH: 4.5 }, '11,7,0': { kind: 'shop', door: 'N', baseH: 4.5 },
    '2,8,0': { kind: 'warehouse', door: 'N', baseH: 6 }, '3,9,2': { kind: 'warehouse', door: 'W', baseH: 6 }, '16,2,2': { kind: 'warehouse', door: 'S', baseH: 6 },
    '12,5,1': { kind: 'motel', door: 'N', baseH: 3.2 }, '8,7,0': { kind: 'motel', door: 'N', baseH: 3.2 }
};
export const INTERIOR_NAMES = ['ammu', 'casino'];   // budynki specjalne, które też mają wnętrze z INTERIORS (reszta wnętrz to zwykłe budynki bez nazwy)
export function cityWithInteriors(seed) {
    const B = buildCity(seed);
    for (const bb of B) { const b = /** @type {any} */ (bb), it = INTERIORS[b.id]; if (it && !b.hollow && !b.name) { b.hollow = { door: it.door, baseH: it.baseH }; b.interior = it.kind; } else if (it && INTERIOR_NAMES.includes(b.name) && b.hollow) b.interior = it.kind; }
    return B;
}
// Lista budynków miasta. Każdy: { id, i, j, k, role, x0, x1, z0, z1, h, hollow, scaffold, bag, roofBag, name, tint }
// KOLEJNOŚĆ LOSOWAŃ jest zamrożona: dawne kwartały (wiersze 0-2, kolumny 0-5) iterują jak dotąd (Rb dla kolumn 0-3, Re dla 4-5) i trafiają na POCZĄTEK listy, więc dostają identyczne wartości i `find` po nazwie
// zwraca najpierw dawny budynek; nowe dzielnice (kolumny 6-11 wierszy 0-2 oraz wiersze 3-6) losuje trzeci, osobny generator Rn, a drugą rozbudowę (kolumny 12-16 i wiersze 7-9) czwarty, Rp; trafiają kolejno na koniec (testy pinują skróty dawnych i pierwszych nowych budynków, a drugiej rozbudowy osobno).
export function buildCity(seed) {
    const sd = seed || 1337, Rb = rng(sd), Re = rng(sd * 31 + 7), Rn = rng(sd * 131 + 11), Rp = rng(sd * 197 + 23), out = [];
    const quarter = (i, j, R) => {
        const role = ROLES[j][i];
        for (let k = 0; k < 4; k++) {
            const sp = SPECIAL[i + ',' + j + ',' + k], hr = ROLE_H[role], lot = lotRect(i, j, k), r1 = R(), r2 = R(), r3 = R();
            if (!sp && isOpenRole(role)) continue;                                                // plac, marina i park: bez zwykłych budynków
            if (!sp && r1 < 0.2) continue;                                                       // ok. 20% działek to parking (pusto)
            let h = sp ? sp.h : Math.round(hr[0] + r2 * (hr[1] - hr[0]));
            let x0 = lot.x0, x1 = lot.x1, z0 = lot.z0, z1 = lot.z1;
            if (sp && sp.tower) { x0 += 3.5; x1 -= 3.5; z0 += 3.5; z1 -= 3.5; }               // wieża radiowa: smukła
            else if (!sp && r3 < 0.35) { x1 -= 2; z1 -= 2; }                                    // część budynków ma mniejszy obrys (różnorodność)
            out.push({ id: i + ',' + j + ',' + k, i: i, j: j, k: k, role: role, x0: x0, x1: x1, z0: z0, z1: z1, h: h, hollow: sp && sp.hollow ? sp.hollow : null, scaffold: sp && sp.scaffold ? sp.scaffold : null,
                bag: sp && sp.bag ? sp.bag : null, roofBag: !!(sp && sp.roofBag), name: sp ? sp.name : '', tint: R() });
        }
    };
    for (let j = 0; j < CITY.ROWS_OLD; j++) for (let i = 0; i < CITY.COLS_OLD; i++) quarter(i, j, i < CITY.COLS_BASE ? Rb : Re);   // dawne miasto
    for (let j = 0; j < CITY.ROWS; j++) for (let i = 0; i < CITY.COLS; i++) if (!isOldBlock(i, j) && !isP2Block(i, j)) quarter(i, j, Rn);          // nowe dzielnice (pierwsza rozbudowa)
    for (let j = 0; j < CITY.ROWS; j++) for (let i = 0; i < CITY.COLS; i++) if (isP2Block(i, j)) quarter(i, j, Rp);                           // druga rozbudowa: czwarty, osobny generator
    return out;
}
// Torby łupu: 5 w budynkach specjalnych (parter albo dach) i jedna na jachcie w marinie
export const YACHT = { x: -57, z: 18, w: 5, d: 14, h: 3 };
export function bagSpots(buildings) {
    const out = [];
    for (const b of buildings) if (b.bag) {
        const cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2;
        out.push({ id: b.bag, x: cx, y: b.roofBag ? b.h + 0.5 : 0.7, z: cz });
    }
    out.push({ id: 'yacht', x: YACHT.x, y: YACHT.h + 0.7, z: YACHT.z });
    return out;
}
// Bryły ścian budynku z drzwiami (hollow): lista { x0, x1, y0, y1, z0, z1 }; baza pusta w środku (ściany grubości WALL_T + drzwi szerokości DOOR_W), dach bazy i pełny blok nad nią
export function hollowBoxes(b) {
    const t = CITY.WALL_T, bh = b.hollow.baseH, door = b.hollow.door, dw = CITY.DOOR_W, out = [];
    const cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2, DH = 2.9;
    const wallZ = (z0, z1, withDoor) => { if (!withDoor) out.push({ x0: b.x0, x1: b.x1, y0: 0, y1: bh, z0: z0, z1: z1 }); else { out.push({ x0: b.x0, x1: cx - dw / 2, y0: 0, y1: bh, z0: z0, z1: z1 }, { x0: cx + dw / 2, x1: b.x1, y0: 0, y1: bh, z0: z0, z1: z1 }, { x0: cx - dw / 2, x1: cx + dw / 2, y0: DH, y1: bh, z0: z0, z1: z1 }); } };
    const wallX = (x0, x1, withDoor) => { if (!withDoor) out.push({ x0: x0, x1: x1, y0: 0, y1: bh, z0: b.z0 + t, z1: b.z1 - t }); else { out.push({ x0: x0, x1: x1, y0: 0, y1: bh, z0: b.z0 + t, z1: cz - dw / 2 }, { x0: x0, x1: x1, y0: 0, y1: bh, z0: cz + dw / 2, z1: b.z1 - t }, { x0: x0, x1: x1, y0: DH, y1: bh, z0: cz - dw / 2, z1: cz + dw / 2 }); } };
    wallZ(b.z0, b.z0 + t, door === 'N'); wallZ(b.z1 - t, b.z1, door === 'S'); wallX(b.x0, b.x0 + t, door === 'W'); wallX(b.x1 - t, b.x1, door === 'E');
    if (b.h > bh) out.push({ x0: b.x0, x1: b.x1, y0: bh, y1: b.h, z0: b.z0, z1: b.z1 });   // dach bazy i reszta budynku (pełne)
    else out.push({ x0: b.x0, x1: b.x1, y0: bh - 0.4, y1: bh, z0: b.z0, z1: b.z1 });       // sam dach
    return out;
}
// Rusztowanie przy ścianie: płyta grubości 0.5 m i szerokości 4 m na całej wysokości (chwyt 1, w przeciwieństwie do śliskich ścian)
export function scaffoldBox(b) {
    const w = 4, t = 0.5, f = b.scaffold.face, cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2;
    if (f === 'S') return { x0: cx - w / 2, x1: cx + w / 2, y0: 0, y1: b.h, z0: b.z1, z1: b.z1 + t };
    if (f === 'N') return { x0: cx - w / 2, x1: cx + w / 2, y0: 0, y1: b.h, z0: b.z0 - t, z1: b.z0 };
    if (f === 'E') return { x0: b.x1, x1: b.x1 + t, y0: 0, y1: b.h, z0: cz - w / 2, z1: cz + w / 2 };
    return { x0: b.x0 - t, x1: b.x0, y0: 0, y1: b.h, z0: cz - w / 2, z1: cz + w / 2 };
}
const rectsOverlap = (a, b) => a.x0 < b.x1 && b.x0 < a.x1 && a.z0 < b.z1 && b.z0 < a.z1;
// Liczba NOWYCH budynków specjalnych do obrabowania w nowych dzielnicach (cityProblems to pilnuje; dawne budynki tych nazw się nie liczą)
// NEW_SPECIAL: wszystkie nowe dzielnice razem (pierwsza i druga rozbudowa), NEW_SPECIAL2: sama druga rozbudowa (kolumny 12-16, wiersze 7-9), NEW_SPECIAL1: sama pierwsza
export const NEW_SPECIAL1 = { ammu: 5, jewelry: 5, gas: 6, bank: 3, casino: 2 };
export const NEW_SPECIAL2 = { ammu: 4, jewelry: 4, gas: 5, bank: 3, casino: 2 };
export const NEW_SPECIAL = Object.fromEntries(Object.keys(NEW_SPECIAL1).map(k => [k, NEW_SPECIAL1[k] + NEW_SPECIAL2[k]]));
export const NEW_TOWERS_MIN = 4, NEW_TOWERS_MIN2 = 6;
// Zewnętrzne ściany działki k (drzwi muszą być od ulicy, nie od zaułka): k=0 N i W, k=1 N i E, k=2 S i W, k=3 S i E
export const outerSides = (k) => k === 0 ? ['N', 'W'] : k === 1 ? ['N', 'E'] : k === 2 ? ['S', 'W'] : ['S', 'E'];
// Punkt 2 m przed drzwiami budynku (na ulicy)
export function doorOut(b) {
    const d = b.hollow.door, cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2;
    return d === 'N' ? { x: cx, z: b.z0 - 2 } : d === 'S' ? { x: cx, z: b.z1 + 2 } : d === 'W' ? { x: b.x0 - 2, z: cz } : { x: b.x1 + 2, z: cz };
}
// Usterki układu (pusta lista = dobrze)
export function cityProblems(seed) {
    const bad = [], B = buildCity(seed), bags = bagSpots(B);
    if ((CITY.X1 - CITY.X0) * (CITY.Z1 - CITY.Z0) < CITY.MIN_AREA) bad.push('the city is smaller than ' + CITY.MIN_AREA + ' m^2 (4x the previous 240 x 150 m)');
    if (CITY.STREET < 12) bad.push('streets are narrow enough to jump across');
    if (CITY.ALLEY > 5) bad.push('alleys are too wide to hop over');
    if (CITY.PITCH !== CITY.BLOCK + CITY.STREET) bad.push('pitch does not equal block + street');
    if (2 * CITY.LOT + CITY.ALLEY !== CITY.BLOCK) bad.push('lots and alley do not fill the block');
    for (let j = 0; j < CITY.ROWS; j++) for (let i = 0; i < CITY.COLS; i++) { const r = blockRect(i, j); if (r.x0 < CITY.X0 + 4 || r.x1 > CITY.X1 - 4 || r.z0 < CITY.Z0 + 4 || r.z1 > CITY.BLV[0]) bad.push('block ' + i + ',' + j + ' is outside the city'); }
    const last = blockRect(CITY.COLS - 1, CITY.ROWS_OLD - 1); if (last.z1 > CITY.BLV[0]) bad.push('the row next to the boulevard runs into the boulevard');   // wiersz j=2 leży przy bulwarze
    const north = blockRect(0, CITY.ROWS - 1); if (north.z0 < CITY.Z0 + 4) bad.push('the northernmost row leaves the map');
    for (let j = CITY.ROWS_OLD; j < CITY.ROWS; j++) { const r = blockRect(0, j), q = blockRect(0, j === CITY.ROWS_OLD ? 0 : j - 1); if (j > CITY.ROWS_OLD && Math.abs(q.z0 - r.z1 - CITY.STREET) > 1e-9) bad.push('rows ' + (j - 1) + ' and ' + j + ' are not a street apart'); }
    if (Math.abs(blockRect(0, CITY.ROWS_OLD).z1 + CITY.STREET - blockRect(0, 0).z0) > 1e-9) bad.push('the first northern row is not a street away from row 0');
    if (ROLES.length !== CITY.ROWS || ROLES.some(r => r.length !== CITY.COLS)) bad.push('ROLES must be ' + CITY.ROWS + ' rows of ' + CITY.COLS);
    for (const r of ROLES) for (const q of r) if (!ROLE_H[q]) bad.push('role ' + q + ' has no height range');
    for (const b of B) {
        const lot = lotRect(b.i, b.j, b.k);
        if (b.x0 < lot.x0 - 1e-9 || b.x1 > lot.x1 + 1e-9 || b.z0 < lot.z0 - 1e-9 || b.z1 > lot.z1 + 1e-9) bad.push(b.id + ' leaves its lot');
        if (b.h > CITY.MAX_H || b.h < 3) bad.push(b.id + ' has a bad height');
        if (b.hollow && (b.x1 - b.x0 < 8 || b.z1 - b.z0 < 8)) bad.push(b.id + ' is too small to enter');
        if (b.hollow) {
            const bs = hollowBoxes(b), dh = bs.filter(q => q.y0 >= 2.9 - 1e-9 && q.y1 <= b.hollow.baseH + 1e-9);
            if (b.hollow.baseH < 4 + 1e-9 && b.hollow.baseH < 5) bad.push(b.id + ' interior is too low');
            if (!dh.length) bad.push(b.id + ' has no door lintel');
        }
        if (b.scaffold) { const s = scaffoldBox(b); if (s.y1 < b.h - 1e-9) bad.push(b.id + ' scaffold does not reach the roof'); const blk = blockRect(b.i, b.j); if (s.x0 < blk.x0 - 1 || s.x1 > blk.x1 + 1 || s.z0 < blk.z0 - 1 || s.z1 > blk.z1 + 1) bad.push(b.id + ' scaffold sticks out of the block'); }
    }
    for (let a = 0; a < B.length; a++) for (let c = a + 1; c < B.length; c++) if (rectsOverlap(B[a], B[c])) bad.push(B[a].id + ' overlaps ' + B[c].id);
    const specials = Object.keys(SPECIAL); for (const key of specials) if (!B.some(b => b.id === key)) bad.push('special building ' + key + ' is missing');
    // nowe dzielnice: dokładna liczba budynków do obrabowania, drzwi od ulicy (nie od zaułka), nie przy brzegu mapy i niezasłonięte, żadnych toreb
    const fresh = B.filter(b => !isOldBlock(b.i, b.j) && SPECIAL[b.id]);
    for (const nm of Object.keys(NEW_SPECIAL)) { const n = fresh.filter(b => b.name === nm).length; if (n !== NEW_SPECIAL[nm]) bad.push('the new districts must have ' + NEW_SPECIAL[nm] + ' ' + nm + ' buildings, found ' + n); }
    if (fresh.filter(b => b.name === 'tower' && b.scaffold && !b.roofBag && !b.bag).length < NEW_TOWERS_MIN + NEW_TOWERS_MIN2) bad.push('the new districts need at least ' + (NEW_TOWERS_MIN + NEW_TOWERS_MIN2) + ' climbable towers');
    for (const nm of Object.keys(NEW_SPECIAL2)) { const n = fresh.filter(b => isP2Block(b.i, b.j) && b.name === nm).length; if (n !== NEW_SPECIAL2[nm]) bad.push('the second expansion must have ' + NEW_SPECIAL2[nm] + ' ' + nm + ' buildings, found ' + n); }
    if (fresh.filter(b => isP2Block(b.i, b.j) && b.name === 'tower' && b.scaffold).length < NEW_TOWERS_MIN2) bad.push('the second expansion needs at least ' + NEW_TOWERS_MIN2 + ' climbable towers');
    for (const key of Object.keys(SPECIAL)) if (isP2Key(key) !== isP2Block(...key.split(',').map(Number))) bad.push('isP2Key disagrees about ' + key);
    for (const b of fresh) {
        if (b.bag || b.roofBag) bad.push(b.id + ': a new building must not carry a bag');
        if (isOpenRole(b.role)) bad.push(b.id + ': a special building sits in an open (park, plaza, marina) block');
        if (!b.hollow) continue;
        if (!outerSides(b.k).includes(b.hollow.door)) bad.push(b.id + ': the door faces an alley, not a street');
        const o = doorOut(b);
        if (o.x < CITY.X0 + 6 || o.x > CITY.X1 - 6 || o.z < CITY.Z0 + 6 || o.z > CITY.BLV[0] + 6) bad.push(b.id + ': the door opens at the map edge');
        if (B.some(q => q !== b && o.x > q.x0 - 0.2 && o.x < q.x1 + 0.2 && o.z > q.z0 - 0.2 && o.z < q.z1 + 0.2)) bad.push(b.id + ': the door is blocked by another building');
    }
    if (bags.length !== 6 || new Set(bags.map(x => x.id)).size !== 6) bad.push('there must be six distinct bags');
    for (const g of bags) {
        if (g.id === 'yacht') continue;
        const b = B.find(q => q.bag === g.id);
        if (!b) { bad.push('bag ' + g.id + ' has no building'); continue; }
        if (g.x < b.x0 || g.x > b.x1 || g.z < b.z0 || g.z > b.z1) bad.push('bag ' + g.id + ' is outside its building');
        if (!b.roofBag && !b.hollow) bad.push('bag ' + g.id + ' is inside a solid building');
        if (b.roofBag && !b.scaffold) bad.push('roof bag ' + g.id + ' cannot be climbed to');
        if (g.y > CITY.MAX_H) bad.push('bag ' + g.id + ' is too high');
    }
    const yb = { x0: YACHT.x - YACHT.w / 2, x1: YACHT.x + YACHT.w / 2, z0: YACHT.z - YACHT.d / 2, z1: YACHT.z + YACHT.d / 2 }, mb = blockRect(0, 2);
    if (yb.x0 < mb.x0 || yb.x1 > mb.x1 || yb.z0 < mb.z0 || yb.z1 > mb.z1) bad.push('the yacht is outside the marina block');
    const sp = CITY.SPAWN, ex = CITY.EXIT;
    if (sp[2] < CITY.BEACH_Z || sp[2] > CITY.SEA_Z) bad.push('spawn is not on the beach');
    if (ex[2] < CITY.PIER.z0 || ex[2] > CITY.PIER.z1 || Math.abs(ex[0] - CITY.PIER.x) > CITY.PIER.w / 2) bad.push('the exit is not on the pier');
    if (CITY.BLV[1] > CITY.BEACH_Z) bad.push('boulevard overlaps the beach');
    if (CITY.PIER.z1 + 2 > CITY.Z1) bad.push('the pier leaves the map');
    return bad;
}
export const cityChunks = () => { const o = []; for (let j = 0; j < CITY.ROWS; j++) for (let i = 0; i < CITY.COLS; i++) o.push({ id: chunkId(i, j), i: i, j: j, center: chunkCenter(i, j), role: ROLES[j][i] }); return o; };

// Kryjówki w zaułkach (śmietnik pośrodku zaułka kwartału) i punkty odrodzenia po złapaniu (kryjówki bezpieczne): jedna na każdy kwartał z pustym środkiem zaułka
export const alleyCenter = (i, j) => { const b = blockRect(i, j); return [(b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2]; };
export function hideSpots() { const out = []; for (let j = 0; j < CITY.ROWS; j++) for (let i = 0; i < CITY.COLS; i++) { const role = ROLES[j][i]; if (isOpenRole(role)) continue; const c = alleyCenter(i, j); out.push({ id: 'h' + i + j, x: c[0], z: c[1] + 3.2 }); } return out; }
// Linie ulic (środki): północ-południe (x) i wschód-zachód (z). Używa ich graf ulic (core/cityai.js) i kontrola lądowania lin (railProblems). Ulice N-S: zachodnia krawędź, ulice między kolumnami kwartałów i wschodnia krawędź;
// ulice W-E: północna krawędź, ulice za kwartałami wierszy 6..3 (nowe dzielnice) i 0, 1 oraz środek bulwaru.
export const streetLinesV = () => [CITY.X0 + 5].concat(Array.from({ length: CITY.COLS - 1 }, (_, i) => blockRect(i, 0).x1 + CITY.STREET / 2), [blockRect(CITY.COLS - 1, 0).x1 + CITY.STREET / 2 + 3]);
export const streetLinesH = () => [CITY.Z0 + 2].concat([9, 8, 7, 6, 5, 4, 3, 0, 1].filter(j => j < CITY.ROWS).map(j => blockRect(0, j).z1 + CITY.STREET / 2), [(CITY.BLV[0] + CITY.BLV[1]) / 2]);
// Kryjówki odrodzenia (skrzyżowania ulic, poza budynkami). S1-S10 to dawne miasto; S11-S34 rozmieszczone co ok. 76 m, S35-S51 w drugiej rozbudowie (co drugie skrzyżowanie) po nowych dzielnicach: z każdego punktu ulic najbliższa kryjówka jest bliżej niż 80 m (test: tests/logic.mjs)
export const SAFEHOUSES = [{ id: 'S1', x: -38, z: -39 }, { id: 'S2', x: 38, z: -1 }, { id: 'S3', x: 0, z: -39 }, { id: 'S4', x: -38, z: 40 }, { id: 'S5', x: 38, z: 40 }, { id: 'S6', x: 0, z: 40 }, { id: 'S7', x: 76, z: -39 }, { id: 'S8', x: 114, z: -1 }, { id: 'S9', x: 114, z: 40 }, { id: 'S10', x: 76, z: 40 },
    { id: 'S11', x: 266, z: -115 }, { id: 'S12', x: 38, z: -191 }, { id: 'S13', x: 342, z: -77 }, { id: 'S14', x: 266, z: -191 }, { id: 'S15', x: 266, z: -1 }, { id: 'S16', x: 342, z: -191 }, { id: 'S17', x: 152, z: -153 }, { id: 'S18', x: -38, z: -153 }, { id: 'S19', x: 342, z: -1 }, { id: 'S20', x: 190, z: -39 }, { id: 'S21', x: 152, z: -191 }, { id: 'S22', x: -38, z: -191 }, { id: 'S23', x: 76, z: -115 }, { id: 'S24', x: 190, z: 40 }, { id: 'S25', x: 342, z: -153 }, { id: 'S26', x: 228, z: -191 }, { id: 'S27', x: 152, z: -77 }, { id: 'S28', x: -38, z: -115 }, { id: 'S29', x: 228, z: -77 }, { id: 'S30', x: 114, z: -191 }, { id: 'S31', x: 38, z: -77 }, { id: 'S32', x: 304, z: -39 }, { id: 'S33', x: 190, z: -115 }, { id: 'S34', x: 342, z: 40 },
    // druga rozbudowa (S35-S51): kolejne skrzyżowania co ok. 68-76 m w kolumnach 12-16 i wierszach 7-9 (test pokrycia: z każdego punktu najbliższa kryjówka bliżej niż 80 m)
    { id: 'S35', x: 494, z: -191 }, { id: 'S36', x: 494, z: -39 }, { id: 'S37', x: 190, z: -305 }, { id: 'S38', x: 418, z: -305 }, { id: 'S39', x: 0, z: -305 }, { id: 'S40', x: 532, z: -305 }, { id: 'S41', x: 304, z: -305 }, { id: 'S42', x: 418, z: -153 }, { id: 'S43', x: 456, z: -1 }, { id: 'S44', x: 76, z: -305 }, { id: 'S45', x: 532, z: -1 }, { id: 'S46', x: 532, z: -153 }, { id: 'S47', x: -38, z: -305 }, { id: 'S48', x: 380, z: -267 }, { id: 'S49', x: 380, z: -115 }, { id: 'S50', x: 532, z: -267 }, { id: 'S51', x: 532, z: -115 }];   // rogi ulic: bezpieczne punkty odrodzenia po złapaniu
// Linie szybkiego transportu (zjazd na linie, ta sama szyna co tyrolka w aneksie: railStep w core/ziplogic.js). Trzy pierwsze to dawne linie (bez zmian); kolejne: pięć zjazdów z wież `tower` nowych dzielnic (A tuż za rusztowaniem, 1,4 m nad dachem)
// i dwa z nowych dźwigów (`crane: true`, patrz CRANES). Lądowanie na dowolnej ULICY (środek ulicy N-S albo W-E z tolerancją 3 m), nie tylko na bulwarze.
export const RAILS = [
    { id: 'casino', A: [12, 47.4, -59], B: [12, 4.6, 40], SPEED: 6.5, HANG: 0.8, COOLDOWN: 3, MAX_DT: 0.1 },
    { id: 'bank', A: [-26, 39.4, -59], B: [-26, 4.6, 40], SPEED: 6.5, HANG: 0.8, COOLDOWN: 3, MAX_DT: 0.1 },
    { id: 'crane', A: [-19, 30.9, 18], B: [-19, 4.6, 40], SPEED: 6.5, HANG: 0.8, COOLDOWN: 3, MAX_DT: 0.1, crane: true },   // z wierzchołka dźwigu na placu
    { id: 'tower700', A: [202, 45.4, -71], B: [263.5, 4.6, -102], SPEED: 6.5, HANG: 0.8, COOLDOWN: 3, MAX_DT: 0.1, extra: true },
    { id: 'tower030', A: [-70, 35.4, -103], B: [-70, 4.6, -188.5], SPEED: 6.5, HANG: 0.8, COOLDOWN: 3, MAX_DT: 0.1, extra: true },
    { id: 'tower431', A: [102, 47.4, -109], B: [116.5, 4.6, -175], SPEED: 6.5, HANG: 0.8, COOLDOWN: 3, MAX_DT: 0.1, extra: true },
    { id: 'tower640', A: [158, 41.4, -141], B: [78.5, 4.6, -173], SPEED: 6.5, HANG: 0.8, COOLDOWN: 3, MAX_DT: 0.1, extra: true },
    { id: 'tower361', A: [64, 37.4, -223], B: [149.5, 4.6, -223], SPEED: 6.5, HANG: 0.8, COOLDOWN: 3, MAX_DT: 0.1, extra: true },
    { id: 'crane2', A: [95, 30.9, -172], B: [74, 4.6, -193.5], SPEED: 6.5, HANG: 0.8, COOLDOWN: 3, MAX_DT: 0.1, crane: true, extra: true },
    { id: 'crane3', A: [323, 30.9, -134], B: [302, 4.6, -155.5], SPEED: 6.5, HANG: 0.8, COOLDOWN: 3, MAX_DT: 0.1, crane: true, extra: true },
    // druga rozbudowa: sześć zjazdów z nowych wież i dwa z nowych dźwigów (parki w kolumnie 15 wiersza 1 i kolumnie 9 wiersza 8)
    { id: 'crane4', A: [513, 30.9, -20], B: [494, 4.6, -50], SPEED: 6.5, HANG: 0.8, COOLDOWN: 3, MAX_DT: 0.1, crane: true, extra: true },
    { id: 'crane5', A: [285, 30.9, -286], B: [266, 4.6, -314], SPEED: 6.5, HANG: 0.8, COOLDOWN: 3, MAX_DT: 0.1, crane: true, extra: true },
    { id: 'tower170', A: [-26, 45.4, -261], B: [38, 4.6, -314], SPEED: 6.5, HANG: 0.8, COOLDOWN: 3, MAX_DT: 0.1, extra: true },
    { id: 'tower1400', A: [468, 41.4, -71], B: [494, 4.6, -152], SPEED: 6.5, HANG: 0.8, COOLDOWN: 3, MAX_DT: 0.1, extra: true },
    { id: 'tower1543', A: [526, 35.4, -127], B: [532, 4.6, -212], SPEED: 6.5, HANG: 0.8, COOLDOWN: 3, MAX_DT: 0.1, extra: true },
    { id: 'tower1270', A: [392, 37.4, -261], B: [319, 4.6, -305], SPEED: 6.5, HANG: 0.8, COOLDOWN: 3, MAX_DT: 0.1, extra: true },
    { id: 'tower1671', A: [564, 39.4, -255], B: [565, 4.6, -153], SPEED: 6.5, HANG: 0.8, COOLDOWN: 3, MAX_DT: 0.1, extra: true },
    { id: 'tower093', A: [-44, 33.4, -317], B: [25, 4.6, -267], SPEED: 6.5, HANG: 0.8, COOLDOWN: 3, MAX_DT: 0.1, extra: true }
];
// Dźwigi wspinaczkowe: lite wieże 3 x 3 m, chwytne jak rusztowanie, z liną na ulicę. CRANE to dawny dźwig na placu (używają go jajka, tajemnica i graffiti), CRANES to wszystkie (nowe stoją w środku parków: kwartały 4,5, 10,4, 15,1 i 9,8).
export const CRANE = { x: -19, z: 18, w: 3, h: 30 };   // wspinaczkowy dźwig w środku placu (kwartał 1,2): lita wieża 3 x 3 m, chwytna jak rusztowanie
export const CRANES = [CRANE, { x: 95, z: -172, w: 3, h: 30 }, { x: 323, z: -134, w: 3, h: 30 }, { x: 513, z: -20, w: 3, h: 30 }, { x: 285, z: -286, w: 3, h: 30 }];   // dwa ostatnie: druga rozbudowa (parki)
// Dodatkowe linie są rysowane i liczone tylko w zasięgu RAIL_VIS od któregoś z końców albo środka (linia ma najwyżej 140 m); poza nim nic nie kosztują
export const RAIL_VIS = 130;
export const railNear = (r, x, z) => Math.min(Math.hypot(x - r.A[0], z - r.A[2]), Math.hypot(x - r.B[0], z - r.B[2]), Math.hypot(x - (r.A[0] + r.B[0]) / 2, z - (r.A[2] + r.B[2]) / 2)) < RAIL_VIS;
export const craneOf = (r) => r.crane ? (CRANES.find(c => Math.hypot(c.x - r.A[0], c.z - r.A[2]) < 0.5) || null) : null;
export function railProblems() {
    const bad = [], B = buildCity(1337), V = streetLinesV(), H = streetLinesH(), ids = new Set();
    // linia nad budynkami: każdy punkt toru (co 0,5 m) co najmniej 1 m nad dachem budynku (albo rusztowania) w promieniu 1 m od niego; własna wieża (przy starcie) 0,3 m
    const clearance = (r, own) => {
        let mn = 1e9; const n = Math.ceil(Math.hypot(r.B[0] - r.A[0], r.B[2] - r.A[2]) / 0.5);
        for (let i = 1; i <= n; i++) {
            const t = i / n, x = r.A[0] + (r.B[0] - r.A[0]) * t, y = r.A[1] + (r.B[1] - r.A[1]) * t, z = r.A[2] + (r.B[2] - r.A[2]) * t;
            for (const b of B) { const need = b === own ? 0.3 : 1.0; if (x > b.x0 - 1 && x < b.x1 + 1 && z > b.z0 - 1 && z < b.z1 + 1) mn = Math.min(mn, y - b.h - need); if (b.scaffold) { const s = scaffoldBox(b); if (x > s.x0 - 1 && x < s.x1 + 1 && z > s.z0 - 1 && z < s.z1 + 1) mn = Math.min(mn, y - s.y1 - need); } }
            for (const c of CRANES) if (!(r.crane && Math.hypot(c.x - r.A[0], c.z - r.A[2]) < 0.5) && Math.abs(x - c.x) < c.w / 2 + 1 && Math.abs(z - c.z) < c.w / 2 + 1) mn = Math.min(mn, y - c.h - 1.0);
        }
        return mn;
    };
    for (const r of RAILS) {
        if (ids.has(r.id)) bad.push('duplicate rail ' + r.id); ids.add(r.id);
        const len = Math.hypot(r.B[0] - r.A[0], r.B[1] - r.A[1], r.B[2] - r.A[2]);
        if (r.SPEED > 7) bad.push(r.id + ' is too fast'); if (len > 140) bad.push(r.id + ' is too long'); if (r.A[1] - r.B[1] < 20) bad.push(r.id + ' does not descend enough');
        if (r.B[1] - r.HANG < 1.2 || r.B[1] > 6) bad.push(r.id + ' ends at a bad height');
        // lądowanie: na ulicy (środek ulicy W-E albo N-S z tolerancją 3 m), nie w budynku
        if (!(H.slice(1).some(z => Math.abs(r.B[2] - z) <= 3) || V.some(x => Math.abs(r.B[0] - x) <= 3))) bad.push(r.id + ' does not land on a street');
        if (B.some(b => r.B[0] > b.x0 - 1 && r.B[0] < b.x1 + 1 && r.B[2] > b.z0 - 1 && r.B[2] < b.z1 + 1)) bad.push(r.id + ' lands inside a building');
        if (!r.extra && (r.B[2] < CITY.BLV[0] || r.B[2] > CITY.BLV[1])) bad.push(r.id + ' (an original rail) must keep landing on the boulevard');
        const cr = craneOf(r), top = r.crane ? (cr ? { h: cr.h } : null) : B.filter(b => r.A[0] >= b.x0 - 3 && r.A[0] <= b.x1 + 3 && r.A[2] >= b.z0 - 4 && r.A[2] <= b.z1 + 4).sort((a, c) => c.h - a.h)[0];
        if (!top || r.A[1] < top.h + 0.8 || r.A[1] > top.h + 2.5) bad.push(r.id + ' does not start near a roof');
        if (r.A[0] < CITY.X0 || r.A[0] > CITY.X1 || r.B[0] < CITY.X0 || r.B[0] > CITY.X1 || r.A[2] < CITY.Z0 || r.B[2] < CITY.Z0 || r.B[2] > CITY.Z1) bad.push(r.id + ' leaves the map');
        if (r.extra) { const own = r.crane ? null : B.find(b => b.scaffold && b.name === 'tower' && r.A[0] >= b.x0 - 3 && r.A[0] <= b.x1 + 3 && r.A[2] >= b.z0 - 4 && r.A[2] <= b.z1 + 4); if (clearance(r, own) < 0) bad.push(r.id + ' passes through a building or a crane'); if (!r.crane && !own) bad.push(r.id + ' does not start at a climbable tower'); }
    }
    for (const c of CRANES) { if (B.some(b => c.x > b.x0 - c.w && c.x < b.x1 + c.w && c.z > b.z0 - c.w && c.z < b.z1 + c.w)) bad.push('a crane at ' + c.x + ',' + c.z + ' is inside a building'); }
    if (RAILS.filter(r => r.extra && !r.crane).length < 4) bad.push('there must be at least four new tower rails');
    if (RAILS.filter(r => r.crane).length !== CRANES.length) bad.push('every crane needs a rail');
    return bad;
}
