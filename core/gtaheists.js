// ==========================================
// SCARY GTA: NAPADY W KAŻDEJ DZIELNICY (czysta logika, bez THREE i sieci; testy: tests/logic.mjs (blok "napady"), w przeglądarce tests/heists.mjs). Krótkie zadania we wnętrzach budynków:
//  (1) JUBILER "smash and grab" (6 budynków): trzy gabloty pod tylną ścianą; dotknięcie pierwszej dłonią uruchamia alarm i zegar HEIST.WINDOW s, trzeba dotknąć wszystkich trzech (w dowolnej kolejności).
//  (2) STACJA, KASYNO i SKLEP "kasa" (7 stacji, 2 nowe kasyna, 5 sklepów): dotknięcie kasy dłonią przy głowie w HEIST.NEAR m uruchamia alarm; potem trzeba stać blisko kasy `HOLD_OF[typ]` s (stacja 6, sklep 5, kasyno 8), odejście przerywa.
// ID NAPADU = id budynku z typem: 'jewelry@6,0,1', 'casino@4,4,1', 'shop@8,0,1'. Dawny jubiler (`1,1,0`) i dawna stacja (`3,1,0`) zachowują krótkie id 'jewelry' i 'gas' (stary zapis dalej działa i oznacza właśnie je).
// WYPŁATA raz na dobę (data UTC) PER BUDYNEK, ale też DZIENNY LIMIT ŁĄCZNY `DAILY_MAX` płatnych napadów (anty-farming: bez niego 20 budynków dawałoby kilkadziesiąt tysięcy Bucks na dobę); nowe jubilery i stacje płacą x0,8
// (dawne zostają najlepsze), kasyno i sklep płacą stałą stawkę. Zero wypłat przy mutatorze i w rundzie trybu (blokuje to wywołujący przez `canPay`). Alarm to jedyna zmiana ciepła.
// Miejsca liczą się z układu budynku przez `frame` z core/interiorlogic.js (nigdy ze stałych współrzędnych; `buildCity(1337)` zostaje bez zmian), a `heistProblems` pilnuje, że nic nie stoi na torbie, w korytarzu drzwi,
// w meblach ani poza wnętrzem. Zadania wykrywa KAŻDY klient lokalnie (dłonie i głowa z własnego widoku); alarm idzie do hosta jako zwykłe zdarzenie `ev heist` z id napadu, a host sprawdza odległość od budynku z własnego widoku głowy gościa.
// Zapis: SAVE.gta.heists { date, done: [id] } zawsze przez `normalizeHeists` (pole musi być też w jawnej liście `normalizeGta`).
// ==========================================
import { frame, furniture } from './interiorlogic.js';
import { SPECIAL, INTERIORS } from './citylayout.js';
import { PAYOUT } from './ammulogic.js';
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const fin = (n) => typeof n === 'number' && Number.isFinite(n);
export const LEGACY = { jewelry: '1,1,0', gas: '3,1,0' };   // dawne budynki: krótkie id napadu
export const HEIST = {
    TYPES: ['jewelry', 'gas', 'casino', 'shop'], IDS: ['jewelry', 'gas', 'casino', 'shop'],
    KIND: { jewelry: 'cases', gas: 'till', casino: 'till', shop: 'till' },
    BONES: { jewelry: 150, gas: 100, casino: 200, shop: 50 }, BUCKS: { jewelry: PAYOUT.jewel, gas: PAYOUT.gas, casino: PAYOUT.casino, shop: PAYOUT.shop },
    HEAT: { jewelry: 35, gas: 30, casino: 40, shop: 25 }, NEWMUL: { jewelry: 0.8, gas: 0.8, casino: 1, shop: 1 },
    HOLD_OF: { gas: 6, casino: 8, shop: 5 }, DAILY_MAX: 8,
    WINDOW: 20, HOLD: 6, NEAR: 2.2, TOUCH: 0.5, COOLDOWN: 10, ALARM_R: 20, NAME: { jewelry: 'Jewelry store', gas: 'Gas station', casino: 'Casino cage', shop: 'Corner shop' }
};
// Znane budynki napadów z tabel miasta (bez budowania miasta): 'typ@i,j,k'. Kasyno bez `hollow` (dawne, z rusztowaniem) nie ma wnętrza, sklepy to wnętrza kind 'shop'.
let _known = null;
export function knownBuildings() {
    if (_known) return _known; const out = new Set();
    for (const k of Object.keys(SPECIAL)) { const s = SPECIAL[k]; if (s.hollow && (s.name === 'jewelry' || s.name === 'gas' || s.name === 'casino')) out.add(s.name + '@' + k); }
    for (const k of Object.keys(INTERIORS)) if (INTERIORS[k].kind === 'shop') out.add('shop@' + k);
    return (_known = out);
}
// Id napadu -> { type, bid, legacy } albo null (nieznane, niekanoniczne albo śmieci)
export function parseId(id) {
    if (typeof id !== 'string') return null;
    if (id === 'jewelry' || id === 'gas') return { type: id, bid: LEGACY[id], legacy: true };
    const m = /^(jewelry|gas|casino|shop)@(\d{1,2},\d,\d)$/.exec(id); if (!m || !knownBuildings().has(id)) return null;
    if (LEGACY[m[1]] === m[2]) return null;   // dawny budynek ma tylko krótkie id (jedno id na budynek)
    return { type: m[1], bid: m[2], legacy: false };
}
export const typeOf = (id) => { const p = parseId(id); return p ? p.type : null; };
// Id napadu budynku z listy miasta (albo null, gdy to nie budynek napadu)
export function heistId(b) {
    if (!b || !b.hollow) return null;
    const t = b.name === 'jewelry' || b.name === 'gas' || b.name === 'casino' ? b.name : (b.interior === 'shop' && !b.name ? 'shop' : null); if (!t) return null;
    return LEGACY[t] === b.id ? t : t + '@' + b.id;
}
// Wypłata i ciepło napadu: dawne budynki pełną stawką, nowe jubilery i stacje x NEWMUL
export function payoutOf(id) {
    const p = parseId(id); if (!p) return { bones: 0, bucks: 0, heat: 0 };
    const k = p.legacy ? 1 : HEIST.NEWMUL[p.type];
    return { bones: Math.round(HEIST.BONES[p.type] * k), bucks: Math.round(HEIST.BUCKS[p.type] * k), heat: HEIST.HEAT[p.type] };
}
export const holdOf = (id) => HEIST.HOLD_OF[typeOf(id)] || HEIST.HOLD;

// Miejsca zadań: jubiler (trzy gabloty 1 x 1 m przy tylnej ścianie), stacja (lada z kasą), kasyno (klatka z kasą w rogu za automatami), sklep (kasa na ladzie). Wysokość dotyku (y) to blat.
// Zwraca { id: miejsce } dla WSZYSTKICH budynków napadów (dawne pod krótkimi id 'jewelry' i 'gas').
export function heistSpots(B) {
    const out = {};
    for (const b of (Array.isArray(B) ? B : [])) {
        const id = heistId(b); if (!id || out[id]) continue;
        const t = typeOf(id), f = frame(b, b.hollow.door), mid = (r) => ({ x: (r.x0 + r.x1) / 2, z: (r.z0 + r.z1) / 2 });
        if (t === 'jewelry') {
            const cases = [-2.8, 0, 2.8].map(v => { const r = f.rect(f.D - 1.9, f.D - 0.9, v - 0.5, v + 0.5); return Object.assign({ rect: r, y: 1.05 }, mid(r)); });
            out[id] = { id: id, type: t, kind: 'cases', door: b.hollow.door, b: b, cases: cases };
        } else {
            const r = t === 'gas' ? f.rect(f.D - 1.7, f.D - 0.7, -1.2, 1.2) : t === 'casino' ? f.rect(f.D - 2.3, f.D - 1.1, 2.7, 4.1) : f.rect(7.1, 7.8, -2.9, -2.1), c = mid(r);
            out[id] = { id: id, type: t, kind: 'till', door: b.hollow.door, b: b, counter: r, till: { x: c.x, y: t === 'shop' ? 1.25 : 1.15, z: c.z } };
        }
    }
    return out;
}
export const heistList = (sp) => (sp && typeof sp === 'object' ? Object.keys(sp).map(k => sp[k]) : []);
// Środek budynku (do sprawdzania odległości alarmu przez hosta)
export const centerOf = (b) => ({ x: (b.x0 + b.x1) / 2, z: (b.z0 + b.z1) / 2 });

// ----- zapis -----
export const newHeists = () => ({ date: '', done: [] });
export function normalizeHeists(raw) {
    const out = newHeists(); if (!raw || typeof raw !== 'object') return out;
    if (typeof raw.date === 'string' && DATE.test(raw.date)) out.date = raw.date;
    if (out.date && Array.isArray(raw.done)) for (const id of raw.done) { if (out.done.length >= HEIST.DAILY_MAX) break; if (parseId(id) && !out.done.includes(id)) out.done.push(id); }
    return out;
}
export const doneToday = (gta, today, id) => !!(gta && gta.heists && gta.heists.date === today && gta.heists.done.includes(id));
export const countToday = (gta, today) => (gta && gta.heists && gta.heists.date === today ? gta.heists.done.length : 0);
export const limitReached = (gta, today) => countToday(gta, today) >= HEIST.DAILY_MAX;
// Wypłata raz na dobę na napad i najwyżej DAILY_MAX napadów łącznie: { gta, bones, bucks, ok, reason }; stary dzień zaczyna się od zera
export function claimHeist(gta, today, id) {
    const no = (reason) => ({ gta: gta, bones: 0, bucks: 0, ok: false, reason: reason });
    if (!DATE.test(String(today))) return no('date'); if (!parseId(id)) return no('unknown');
    if (doneToday(gta, today, id)) return no('done'); if (limitReached(gta, today)) return no('limit');
    const cur = gta && gta.heists && gta.heists.date === today ? gta.heists.done : [], p = payoutOf(id);
    return { gta: Object.assign({}, gta, { heists: { date: today, done: cur.concat([id]) } }), bones: p.bones, bucks: p.bucks, ok: true, reason: 'paid' };
}

// ----- zadania (maszyny stanów; czas jako dt) -----
export const newJob = () => ({ ph: 'idle', t: 0, hit: [false, false, false] });
// Jubiler: ev { touch: indeks gabloty dotkniętej w tym kroku albo -1 }. Zdarzenia: 'start' (alarm), 'done', 'fail'. Po porażce jest odnowienie COOLDOWN.
export function jewelStep(st, dt, ev) {
    const d = Math.min(Math.max(fin(dt) ? dt : 0, 0), 0.5), s = { ph: st.ph, t: st.t, hit: st.hit.slice() }, e = ev || {}; let event = null;
    if (s.ph === 'cool') { s.t -= d; if (s.t <= 0) { s.ph = 'idle'; s.t = 0; s.hit = [false, false, false]; } return { st: s, event: null }; }
    if (s.ph === 'idle') { if (e.touch >= 0 && e.touch < 3) { s.ph = 'run'; s.t = 0; s.hit = [false, false, false]; s.hit[e.touch] = true; event = 'start'; } return { st: s, event: event }; }
    s.t += d; if (e.touch >= 0 && e.touch < 3) s.hit[e.touch] = true;
    if (s.hit.every(Boolean)) { s.ph = 'cool'; s.t = HEIST.COOLDOWN; return { st: s, event: 'done' }; }
    if (s.t >= HEIST.WINDOW) { s.ph = 'cool'; s.t = HEIST.COOLDOWN; return { st: s, event: 'fail' }; }
    return { st: s, event: null };
}
// Kasa (stacja, kasyno, sklep): ev { touch: bool (dłoń na kasie), near: bool (głowa w HEIST.NEAR m od kasy) }. Po alarmie trzeba wytrwać `hold` s blisko (domyślnie HEIST.HOLD); odejście = porażka.
export function tillStep(st, dt, ev, hold) {
    const d = Math.min(Math.max(fin(dt) ? dt : 0, 0), 0.5), s = { ph: st.ph, t: st.t, hit: st.hit.slice() }, e = ev || {}, need = fin(hold) && hold > 0 ? hold : HEIST.HOLD;
    if (s.ph === 'cool') { s.t -= d; if (s.t <= 0) { s.ph = 'idle'; s.t = 0; } return { st: s, event: null }; }
    if (s.ph === 'idle') { if (e.touch && e.near) { s.ph = 'run'; s.t = 0; return { st: s, event: 'start' }; } return { st: s, event: null }; }
    if (!e.near) { s.ph = 'cool'; s.t = HEIST.COOLDOWN; return { st: s, event: 'fail' }; }
    s.t += d; if (s.t >= need) { s.ph = 'cool'; s.t = HEIST.COOLDOWN; return { st: s, event: 'done' }; }
    return { st: s, event: null };
}
export const progress = (id, st) => st.ph !== 'run' ? 0 : typeOf(id) === 'jewelry' ? st.hit.filter(Boolean).length / 3 : Math.min(1, st.t / holdOf(id));

// Kontrola układu: wszystkie budynki napadów są, miejsca leżą we wnętrzu, nie na torbie, nie na kryjówkach, nie w meblach (poza kasą sklepu, która stoi na ladzie) i w korytarzu drzwi
// (1,6 m po obu stronach osi na całej głębokości do początku strefy zadania), a gabloty nie nachodzą na siebie; kasa kasyna nie ma być bliżej drzwi niż automaty
export function heistProblems(B, bags, hides, safes) {
    const bad = [], sp = heistSpots(B), want = knownBuildings();
    const inside = (r, b) => r.x0 > b.x0 + 0.5 && r.x1 < b.x1 - 0.5 && r.z0 > b.z0 + 0.5 && r.z1 < b.z1 - 0.5;
    const hit = (r, x, z, pad) => x > r.x0 - pad && x < r.x1 + pad && z > r.z0 - pad && z < r.z1 + pad;
    const ov = (a, c) => a.x0 < c.x1 && a.x1 > c.x0 && a.z0 < c.z1 && a.z1 > c.z0;
    for (const w of want) { const [t, bid] = w.split('@'), id = LEGACY[t] === bid ? t : w; if (!sp[id]) bad.push('no ' + t + ' ' + bid); }
    if (Object.keys(sp).length !== want.size) bad.push('the number of heist places differs from the number of heist buildings');
    const rects = [];
    for (const id of Object.keys(sp)) { const s = sp[id]; if (s.cases) for (const c of s.cases) rects.push([c.rect, s.b, 'case', id]); else rects.push([s.counter, s.b, s.type === 'shop' ? 'register' : 'counter', id]); }
    for (const [r, b, nm, id] of rects) {
        const tag = nm + ' of ' + id;
        if (!inside(r, b)) bad.push(tag + ' is not inside its building');
        for (const g of (bags || [])) if (hit(r, g.x, g.z, 1.2)) bad.push(tag + ' is on or next to a bag');
        for (const h of (hides || [])) if (hit(r, h.x, h.z, 1.0)) bad.push(tag + ' is on a hiding spot');
        for (const h of (safes || [])) if (hit(r, h.x, h.z, 1.0)) bad.push(tag + ' is on a safe house');
        const f = frame(b, b.hollow.door), cor = f.rect(0, f.D - 2.2, -1.6, 1.6);   // korytarz od drzwi do początku strefy zadania
        if (r.x0 < cor.x1 && r.x1 > cor.x0 && r.z0 < cor.z1 && r.z1 > cor.z0) bad.push(tag + ' blocks the door corridor');
        if (nm !== 'register') for (const m of furniture(b)) if (m.solid && m.y0 < 2 && ov(r, m)) bad.push(tag + ' is inside furniture');
    }
    for (const id of Object.keys(sp)) { const s = sp[id]; if (!s.cases) continue; for (let i = 0; i < 3; i++) for (let j = i + 1; j < 3; j++) if (ov(s.cases[i].rect, s.cases[j].rect)) bad.push('display cases overlap'); }
    for (const t of HEIST.TYPES) if (!(HEIST.BONES[t] > 0 && HEIST.BONES[t] <= 300 && HEIST.BUCKS[t] > 0 && HEIST.BUCKS[t] <= 5000 && HEIST.HEAT[t] > 0)) bad.push('heist numbers are out of the sane range for ' + t);
    if (HEIST.WINDOW < 8 || HEIST.HOLD > 12 || !(HEIST.DAILY_MAX >= 4 && HEIST.DAILY_MAX <= 12)) bad.push('heist numbers are out of the sane range');
    for (const t of Object.keys(HEIST.HOLD_OF)) if (HEIST.HOLD_OF[t] > 12) bad.push('heist numbers are out of the sane range');
    return bad;
}
