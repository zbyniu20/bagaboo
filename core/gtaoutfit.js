// ==========================================
// SCARY GTA: SKLEP Z UBRANIAMI (czysta logika, bez THREE i sieci). W sklepach (budynki z wnętrzem `shop`, te same, które mają kasę do napadu) można zmienić wygląd: stoisz 3 s w środku,
// płacisz OUTFIT.COST Bucks GTA (lokalny portfel jak w Ammu-Nation) i przez FOR sekund policja widzi cię słabiej (SIGHT). Jak w starym GTA: jeśli w tej chwili nikt cię nie widzi (UNSEEN sekund bez wzroku),
// przy okazji spada JEDNA gwiazdka (ciepło jak po areszcie: afterBust). Gdy ktoś cię widzi, sprzedawca nie pomoże (bez opłaty).
// To TYLKO efekt rozgrywki: NIE zmienia wyglądu w profilu (zmiana `lookKey` odtworzyłaby awatar u wszystkich) i działa osobno od darmowego przebrania w kryjówce (60 s, SIGHT 0,65):
// oba efekty nie mnożą się, liczy się silniejszy (`sightOf`: minimum), a razem z `crewMul` i `globalSight` w citysim.js całość ma dolny limit SIGHT_FLOOR.
// Gość płaci u siebie i wysyła hostowi `ev outfit`; host sprawdza z WŁASNEGO widoku głowy gościa (budynek sklepu, brak wzroku policji, odnowienie) i dopiero wtedy przyznaje efekt i gwiazdkę.
// Nic nie płaci graczowi. Testy: tests/logic.mjs (blok "sklep z ubraniami"), w przeglądarce tests/outfit.mjs.
// ==========================================
import { afterBust } from './wantedlogic.js';
const fin = (n) => typeof n === 'number' && Number.isFinite(n);
const clamp = (n, a, b) => Math.max(a, Math.min(b, n));
export const OUTFIT = {
    R: 5,            // tyle metrów od środka sklepu (w poziomie) liczy się jako "przy ladzie"
    MAX_Y: 3.5,      // głowa nie wyżej (dach, rusztowanie)
    HOLD: 3,         // sekundy bezruchu
    STILL: 0.6,      // wolniej niż tyle m/s = bezruch
    COST: 300,       // Bucks GTA
    SIGHT: 0.55,     // mnożnik zasięgu wzroku policji
    FOR: 120,        // sekundy działania
    UNSEEN: 4,       // tyle sekund bez wzroku policji, żeby spadła gwiazdka
    CD: 45,          // odnowienie po zakupie
    SIGHT_FLOOR: 0.3 // najmniejszy łączny mnożnik wzroku (razem z crewMul i globalSight)
};
export const newOutfit = () => ({ hold: 0, cd: 0, left: 0 });
// Krok czasu: o = { near, y, speed, seenT, stars, bucks, busted }. Zwraca { st, event: '' | 'buy' | 'broke' | 'seen', cost, dropStar }
export function outfitStep(st0, dt, o) {
    const d = clamp(+dt || 0, 0, 0.5), st = { hold: st0.hold, cd: Math.max(0, st0.cd - d), left: Math.max(0, st0.left - d) };
    const res = (ev, cost, drop) => ({ st: st, event: ev, cost: cost || 0, dropStar: !!drop });
    if (!o.near || o.busted || !(o.y < OUTFIT.MAX_Y) || Math.abs(+o.speed || 0) > OUTFIT.STILL || st.cd > 0) { st.hold = 0; return res(''); }
    st.hold += d; if (st.hold < OUTFIT.HOLD) return res('');
    st.hold = 0;
    const stars = clamp(Math.floor(+o.stars || 0), 0, 5), seen = stars > 0 && !(o.seenT >= OUTFIT.UNSEEN);
    if (seen) { st.cd = 5; return res('seen'); }
    if (!(+o.bucks >= OUTFIT.COST)) { st.cd = 8; return res('broke'); }
    st.cd = OUTFIT.CD; st.left = OUTFIT.FOR; return res('buy', OUTFIT.COST, stars > 0);
}
// Spadek jednej gwiazdki: to samo ciepło co po areszcie (afterBust z wantedlogic.js); scarygta.js woła to tutaj, bo areszt zdejmuje gwiazdki gdzie indziej (test "police: wired")
export const dropStar = (h) => afterBust(h);
// Łączny mnożnik wzroku z dwóch efektów gracza (przebranie, nowy wygląd): silniejszy, nie iloczyn
export const sightOf = (disguise, outfitLeft) => Math.min(fin(disguise) ? disguise : 1, outfitLeft > 0 ? OUTFIT.SIGHT : 1);
// Dolny limit łącznego mnożnika (przebranie x crewMul x globalSight itd.)
export const floorSight = (m) => Math.max(OUTFIT.SIGHT_FLOOR, fin(m) ? m : 1);
// Sklepy: budynki z wnętrzem `shop` bez własnej nazwy (jak w napadach), z punktem w środku
export const shopsOf = (buildings) => (Array.isArray(buildings) ? buildings : []).filter(b => b && b.interior === 'shop' && !b.name && fin(b.x0) && fin(b.x1) && fin(b.z0) && fin(b.z1)).map(b => ({ id: b.id, x: (b.x0 + b.x1) / 2, z: (b.z0 + b.z1) / 2 }));
export const nearShop = (shops, x, z, extra) => { let best = null, bd = OUTFIT.R + (extra || 0); for (const s of shops) { const d = Math.hypot(s.x - x, s.z - z); if (d <= bd) { bd = d; best = s; } } return best; };
// Host: czy zgłoszenie gościa jest wiarygodne (głowa przy sklepie, nikt go nie widzi, odnowienie minęło)
export function hostAccepts(o) { return !!o.shop && o.cdUntil <= o.now && (o.stars < 1 || o.seenT >= OUTFIT.UNSEEN - 1); }

// ----- kontrola spójności (test) -----
export function outfitProblems() {
    const bad = [], O = OUTFIT;
    if (!(O.SIGHT > 0 && O.SIGHT < 1)) bad.push('the outfit sight multiplier must reduce sight');
    if (!(O.SIGHT_FLOOR > 0 && O.SIGHT_FLOOR <= O.SIGHT)) bad.push('the sight floor must not undo the outfit');
    if (!(O.CD < O.FOR)) bad.push('the cooldown must be shorter than the effect (allow a refresh)');
    let st = newOutfit(), ev = '', n = 0; while (ev !== 'buy' && n++ < 40) { const r = outfitStep(st, 0.25, { near: true, y: 1.5, speed: 0, seenT: 99, stars: 3, bucks: 999 }); st = r.st; ev = r.event; }
    if (ev !== 'buy' || n * 0.25 < O.HOLD - 0.3 || n * 0.25 > O.HOLD + 0.6) bad.push('buying takes ' + n * 0.25 + ' s, expected about ' + O.HOLD);
    return bad;
}
