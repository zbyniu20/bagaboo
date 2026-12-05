// ==========================================
// SCARY GTA: BANKI, PARAGONY I SKLEPY Z BRONIĄ W KAŻDEJ DZIELNICY (czysta logika układu, bez THREE i sieci; testy: tests/logic.mjs (blok "banki i sklepy"), w przeglądarce tests/ammus.mjs, tests/gtaextras.mjs).
// (1) BANKI: każdy bank z `hollow` ma sejf z klawiaturą (panel w środku sali, tak jak dawny bank `1,0,0`). Kod dnia dawnego banku zostaje bez zmian (`gtaCode(data)`), pozostałe mają kod pochodny od daty i id banku
//     (`gtaCode(data, idBanku)`, core/gtaextras.js). PARAGON z kodem leży na stacji benzynowej: dawny bank używa dawnej stacji (`3,1,0`), każdy inny bank dostaje NAJBLIŻSZĄ jeszcze wolną stację
//     (`receiptMap`: zachłannie po odległości, jedna stacja = jeden bank, więc paragon nigdy nie jest niejednoznaczny). Panel sejfu podaje kierunek i odległość do swojej stacji.
// (2) AMMU-NATION: lada (panel Terminal) na tylnej ścianie wnętrza KAŻDEGO sklepu z bronią i miejsce klienta dwa i pół metra przed nią; host sprawdza odległość od najbliższej lady.
// (3) LAZY: panele (sejfy, paragony, sklepy) powstają tylko, gdy głowa gracza jest bliżej niż `LAZY.ON` m, i znikają dalej niż `LAZY.OFF` m (histereza), żeby 14 terminali nie kosztowało wywołań rysowania.
// Miejsca liczy `frame` z core/interiorlogic.js (nigdy ze stałych współrzędnych), a `shopProblems` pilnuje, że nic nie stoi w meblach ani poza wnętrzem.
// ==========================================
import { frame, furniture } from './interiorlogic.js';
const fin = (n) => typeof n === 'number' && Number.isFinite(n);
export const LEGACY_BANK = '1,0,0', LEGACY_GAS = '3,1,0', LEGACY_AMMU = '4,1,0';
export const LAZY = { ON: 60, OFF: 80, EVERY: 0.5 };
// Histereza: wcześniej włączony zostaje do OFF, nowy włącza się dopiero poniżej ON; nieskończona odległość = wyłączony
export const lazyOn = (was, d) => fin(d) && d >= 0 && d < (was ? LAZY.OFF : LAZY.ON);
// Obrót panelu (normalna +Z siatki), żeby patrzył od tylnej ściany ku drzwiom
export const rotOf = (door) => door === 'N' ? Math.PI : door === 'W' ? -Math.PI / 2 : door === 'E' ? Math.PI / 2 : 0;
const first = (list, legacy) => list.slice().sort((a, b) => (a.id === legacy ? -1 : 0) - (b.id === legacy ? -1 : 0));
const mid = (r) => ({ x: (r.x0 + r.x1) / 2, z: (r.z0 + r.z1) / 2 });
const at = (b, door, u, v) => mid(frame(b, door).rect(u, u, v, v));
export const centerOf = (b) => ({ x: (b.x0 + b.x1) / 2, z: (b.z0 + b.z1) / 2 });

// ----- banki -----
export const bankList = (B) => first((Array.isArray(B) ? B : []).filter(b => b && b.name === 'bank' && b.hollow), LEGACY_BANK);
export const gasList = (B) => first((Array.isArray(B) ? B : []).filter(b => b && b.name === 'gas' && b.hollow), LEGACY_GAS);
export function vaultSpot(b) { const f = frame(b, b.hollow.door), p = at(b, b.hollow.door, f.D / 2 + 1.5, 0); return { id: b.id, x: p.x, y: 1.5, z: p.z, rot: rotOf(b.hollow.door), b: b }; }
export function receiptSpot(g) { const f = frame(g, g.hollow.door), p = at(g, g.hollow.door, f.D / 2 + 1.5, 0); return { id: g.id, x: p.x, y: 1.4, z: p.z, rot: rotOf(g.hollow.door), b: g }; }
// Który bank czyta paragon z której stacji: { idBanku: idStacji }
export function receiptMap(B) {
    const banks = bankList(B), gases = gasList(B), map = {}, used = new Set();
    if (banks.some(b => b.id === LEGACY_BANK) && gases.some(g => g.id === LEGACY_GAS)) { map[LEGACY_BANK] = LEGACY_GAS; used.add(LEGACY_GAS); }
    const pairs = [];
    for (const b of banks) { if (map[b.id]) continue; const c = centerOf(b); for (const g of gases) { if (used.has(g.id)) continue; const d = centerOf(g); pairs.push([Math.hypot(c.x - d.x, c.z - d.z), b.id, g.id]); } }
    pairs.sort((p, q) => p[0] - q[0] || (p[1] < q[1] ? -1 : p[1] > q[1] ? 1 : 0) || (p[2] < q[2] ? -1 : 1));
    for (const [, bid, gid] of pairs) if (!map[bid] && !used.has(gid)) { map[bid] = gid; used.add(gid); }
    return map;
}
const DIRS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
// Podpowiedź "85 m E": północ to ujemne z (jak w całym mieście), odległość zaokrąglona do 5 m
export function directionText(from, to) {
    if (!from || !to || ![from.x, from.z, to.x, to.z].every(fin)) return '';
    const dx = to.x - from.x, dz = to.z - from.z, a = Math.atan2(dx, -dz), k = ((Math.round(a / (Math.PI / 4)) % 8) + 8) % 8;
    return Math.max(5, Math.round(Math.hypot(dx, dz) / 5) * 5) + ' m ' + DIRS[k];
}

// ----- Ammu-Nation -----
// Lada: panel 1,7 x 1,1 m na tylnej ścianie (wysokość środka 1,7 m), klient stoi 2,6 m przed ścianą; `x, z` to miejsce klienta, `panel` to środek panelu i jego obrót.
export function ammuSpots(B) {
    const list = first((Array.isArray(B) ? B : []).filter(b => b && b.name === 'ammu' && b.hollow && b.interior === 'ammu'), LEGACY_AMMU), out = [];
    for (const b of list) { const door = b.hollow.door, f = frame(b, door), p = at(b, door, f.D - 0.05, 0), c = at(b, door, f.D - 2.6, 0); out.push({ id: b.id, x: c.x, z: c.z, panel: { x: p.x, y: 1.7, z: p.z, rot: rotOf(door) }, b: b }); }
    return out;
}
// Najbliższe miejsce z listy ({x, z}) względem punktu: { spot, d } albo null
export function nearestOf(list, x, z) {
    if (!Array.isArray(list) || !fin(x) || !fin(z)) return null; let best = null;
    for (const s of list) { if (!s || !fin(s.x) || !fin(s.z)) continue; const d = Math.hypot(s.x - x, s.z - z); if (!best || d < best.d) best = { spot: s, d: d }; }
    return best;
}

// Kontrola układu: każdy bank ma sejf i paragon w osobnej stacji, a każdy sklep z bronią ladę; miejsca leżą we wnętrzu i nie w meblach
export function shopProblems(B, bags, hides, safes) {
    const bad = [], banks = bankList(B), map = receiptMap(B), gases = gasList(B), ammu = ammuSpots(B);
    const inside = (p, b, m) => p.x > b.x0 + m && p.x < b.x1 - m && p.z > b.z0 + m && p.z < b.z1 - m;
    const near = (p, list, r) => (list || []).some(g => Math.hypot(g.x - p.x, g.z - p.z) < r);
    if (banks.length < 4) bad.push('fewer than 4 banks');
    if (!banks.some(b => b.id === LEGACY_BANK)) bad.push('the old bank is missing');
    const gids = Object.values(map); if (new Set(gids).size !== gids.length) bad.push('two banks share one receipt');
    for (const b of banks) {
        if (!map[b.id]) bad.push('bank ' + b.id + ' has no gas station receipt');
        else if (!gases.some(g => g.id === map[b.id])) bad.push('bank ' + b.id + ' points to an unknown gas station');
        const v = vaultSpot(b); if (!inside(v, b, 1)) bad.push('vault ' + b.id + ' is not inside its bank');
        if (near(v, bags, 1.5)) bad.push('vault ' + b.id + ' is on a bag'); if (near(v, hides, 1.5)) bad.push('vault ' + b.id + ' is on a hiding spot'); if (near(v, safes, 1.5)) bad.push('vault ' + b.id + ' is on a safe house');
    }
    for (const g of gases) { const r = receiptSpot(g); if (!inside(r, g, 1)) bad.push('receipt ' + g.id + ' is not inside its station'); }
    if (ammu.length < 6) bad.push('fewer than 6 Ammu-Nation shops');
    for (const a of ammu) {
        const b = a.b;
        if (!inside(a.panel, b, 0.2)) bad.push('the counter panel of ' + a.id + ' is not inside the shop'); if (!inside(a, b, 0.8)) bad.push('the customer spot of ' + a.id + ' is not inside the shop');
        for (const m of furniture(b)) if (m.solid && m.y0 < 2 && a.x > m.x0 - 0.5 && a.x < m.x1 + 0.5 && a.z > m.z0 - 0.5 && a.z < m.z1 + 0.5) bad.push('the customer spot of ' + a.id + ' is in furniture');
        if (near(a, bags, 1.5)) bad.push('the shop ' + a.id + ' counter is on a bag');
    }
    return bad;
}
