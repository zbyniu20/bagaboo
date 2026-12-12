// ==========================================
// SCARY GTA: POSZUKIWANIE (czysta logika, bez THREE; używa go levels/scarygta.js, testy: tests/logic.mjs).
// "Heat" 0-100 na gracza (osobny dla każdego, bo w trybie FFA host liczy gwiazdki per gracz) zamienia się na 0-5 gwiazdek. Rośnie od hałasu, szkła, alarmu, strzałów i widzenia
// przez helikopter, maleje, gdy jesteś niewidoczny i schowany. Gwiazdki określają, ile policji jest w mieście, jak szybka i jak czujna oraz czy działa helikopter.
// ==========================================
export const HEAT = { MAX: 100, STAR_AT: [12, 32, 55, 78, 95], SEEN_GRACE: 15, DECAY_HIDDEN: 6, DECAY_FREE: 1.2, FREE_AFTER: 4,
    EVENTS: { run: 4, glass: 15, alarm: 30, shout: 8, heli: 12, shot: 12, kill: 35, carry: 0.6 } };   // run, heli, carry: na sekundę; reszta jednorazowo
// Sufity poszukiwania wg wykroczenia (heat, odpowiada gwiazdkom): drobne (alarm, szkło, krzyk, kradzież auta) maks. 2 gwiazdki, strzał i napad (kradzież, skarbiec, sklep) maks. 3,
// zabicie 4; 5 gwiazdek tylko za kolejne zabójstwo, gdy już masz 4 (szał). Pasywne źródła (helikopter, bieg) podnoszą heat tylko do sufitu popełnionych wykroczeń (min. 1 gwiazdka), nie do 5.
export const CRIME_CAP = { minor: 54, shot: 77, heist: 77, kill: 94, rampage: 100 };
export const PASSIVE_FLOOR = 31;
export const newHeat = () => ({ v: 0, seenT: 99, cap: 0 });
export const clampHeat = (v) => Math.max(0, Math.min(HEAT.MAX, v));
export const starsOf = (v) => { let n = 0; for (const t of HEAT.STAR_AT) if (v >= t) n++; return n; };
export const DIFF_HEAT = { easy: 0.7, normal: 1, nightmare: 1.5 };
// kind: rodzaj wykroczenia z CRIME_CAP (podnosi sufit i obcina wynik do niego), 'passive' = helikopter/bieg (do sufitu, bez podnoszenia go); bez kind: bez sufitu (debug, stare wywołania)
export function addHeat(h, amount, diff, kind) {
    let v = clampHeat(h.v + amount * (DIFF_HEAT[diff] || 1)), cap = h.cap || 0;
    if (kind === 'passive') v = Math.min(v, Math.max(cap, PASSIVE_FLOOR, h.v));
    else if (kind) { const k = kind === 'kill' && h.v >= HEAT.STAR_AT[3] ? 'rampage' : kind; cap = Math.max(cap, CRIME_CAP[k] === undefined ? HEAT.MAX : CRIME_CAP[k]); v = Math.min(v, Math.max(cap, h.v)); }
    return { v: v, seenT: h.seenT, cap: cap };
}
// Czy policja w ogóle reaguje na gracza z taką liczbą gwiazdek (pościg, łapanie, hałas biegu): od pierwszej gwiazdki albo gdy niesie torbę
export const policeCares = (stars, carrying) => (stars | 0) > 0 || (carrying | 0) > 0;
export function eventHeat(name, dt) { const e = HEAT.EVENTS[name]; if (e === undefined) return 0; return (name === 'run' || name === 'heli' || name === 'carry') ? e * Math.max(0, dt) : e; }
// Krok czasu: seen = ktoś cię teraz widzi (policjant, helikopter), hidden = stoisz w kryjówce
export function heatStep(h, dt, o) {
    const d = Math.min(Math.max(dt, 0), 0.5); let v = h.v, seenT = o.seen ? 0 : h.seenT + d;
    if (!o.seen) { if (o.hidden && seenT > HEAT.SEEN_GRACE) v -= HEAT.DECAY_HIDDEN * d; else if (seenT > HEAT.FREE_AFTER) v -= HEAT.DECAY_FREE * d; }
    v = clampHeat(v); return { v: v, seenT: seenT, cap: v <= 0 ? 0 : Math.max(h.cap || 0, 0) };   // sufit znika, gdy poszukiwanie wygaśnie do zera
}
// Policja pościgowa jedzie ZAWSZE z tą samą prędkością (AI.CHASE * PACE, ok. 5,5 m/s: tyle co szybki bieg gracza), niezależnie od gwiazdek (speedMul = 1); gwiazdki zmieniają liczbę policji, wzrok i czujność.
// Przy 0 gwiazdek policja NIE goni, nie łapi dotykiem i nie bada hałasu biegu: zwykły bieg w VR (4-6 m/s) to normalny ruch, nie przestępstwo.
// Reguły policji dla liczby gwiazdek
export function starRules(stars) {
    const s = Math.max(0, Math.min(5, stars | 0));
    return { maxCops: [3, 4, 6, 8, 9, 10][s], speedMul: 1, sight: 16 + 2.5 * s, alert: s >= 2, radio: s >= 3 ? 6 : 0, heli: s >= 3 ? (s >= 4 ? 'chase' : 'investigate') : 'patrol', swat: s >= 5 ? 2 : 0, blockades: s >= 4, noticeT: [4, 3, 2.2, 1.6, 1.2, 0.8][s] };
}
// Złapanie (BUSTED): heat spada tak, żeby gwiazdek było o jedną mniej (minimum 0)
export function afterBust(h) { const n = starsOf(h.v); if (n <= 0) return { v: 0, seenT: 99, cap: 0 }; const to = n - 1, v = to === 0 ? 0 : Math.max(0, HEAT.STAR_AT[to - 1] + 1); return { v: v, seenT: 99, cap: Math.min(h.cap || 0, Math.max(v, PASSIVE_FLOOR)) }; }
export const heatBar = (h) => h.v / HEAT.MAX;
// Odrodzenie po śmierci w BEZPIECZNYM miejscu: z listy kryjówek bierze najbliższą graczowi (`from`), która jest "czysta" (policjant dalej niż COP_CLEAR m, zabójca dalej niż KILLER_CLEAR m);
// gdy żadna nie jest czysta, bierze tę, która jest najdalej od zagrożeń (zamiast pierwszej z listy, która mogła stać tuż przy policji). cops/killer: [{x, z}] / {x, z} | null.
export const SPAWN_CLEAR = { COP: 25, KILLER: 40 };
// `own` (opcjonalnie): własna kryjówka właściciela (core/gtahome.js, { id, x, z }); jest PREFEROWANA, gdy jest czysta (spełnia te same warunki co każda kryjówka), a gdy nie, bierze udział w zwykłym wyborze jako kolejny kandydat
export function pickSafehouse(houses, from, cops, killer, own) {
    const base = (Array.isArray(houses) ? houses : []), mine = own && Number.isFinite(own.x) && Number.isFinite(own.z) ? own : null;
    const list = base.concat(mine ? [mine] : []).filter(h => h && Number.isFinite(h.x) && Number.isFinite(h.z)); if (!list.length) return null;
    const cs = (Array.isArray(cops) ? cops : []).filter(c => c && Number.isFinite(c.x) && Number.isFinite(c.z)), f = from && Number.isFinite(from.x) && Number.isFinite(from.z) ? from : { x: 0, z: 0 };
    const danger = (h) => Math.min(cs.reduce((m, c) => Math.min(m, Math.hypot(c.x - h.x, c.z - h.z)), Infinity) / SPAWN_CLEAR.COP, killer && Number.isFinite(killer.x) && Number.isFinite(killer.z) ? Math.hypot(killer.x - h.x, killer.z - h.z) / SPAWN_CLEAR.KILLER : Infinity);
    if (mine && danger(mine) >= 1) return mine;
    let best = null, bd = Infinity;
    for (const h of list) if (danger(h) >= 1) { const d = Math.hypot(h.x - f.x, h.z - f.z); if (d < bd) { bd = d; best = h; } }
    if (best) return best;
    let bs = -1; for (const h of list) { const sc = danger(h); if (sc > bs) { bs = sc; best = h; } }
    return best;
}
