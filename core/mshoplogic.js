// ==========================================
// BECOME THE MONSTER: SKLEP W LOBBY (czysta logika, bez THREE i sieci; testy: tests/logic.mjs (blok "monster shop"), w przeglądarce tests/mshop.mjs). Cztery przedmioty ułatwiające rozgrywkę uciekinierowi, każdy kupiony za Bagabucksy i
// ważny przez `ROUNDS` (5) rund: (1) Monster radar: strzałka i pasmo odległości do potwora (odświeżane co RADAR_EVERY s, zgrubnie, żeby groza została), (2) Early warning: ostrzeżenie o pulsie węchu o EARLY s wcześniej,
// (3) Night eyes: jaśniejsze światło otoczenia na mapie rundy, (4) Runner boots: ruch uciekiniera o 6% szybszy. WSZYSTKO dzieje się LOKALNIE u kupującego (radar, ostrzeżenie i światło to tylko jego widok; ruch gracza w tej grze liczy jego klient),
// więc nic nie idzie przez sieć i host niczego nie musi weryfikować; żaden przedmiot nie zmienia zasad liczonych przez hosta (ochrona po urwaniu ręki, czas ratowania, łapanie).
// ZASADY: kupno DODAJE `ROUNDS` (5) rund do licznika, najwyżej do `MAX` (10): można dokupić, gdy zostało 5 rund lub mniej (powód odmowy `full`). (5) Map sense pokazuje kryjówki przez `MAP_SECS` s od startu rundy, ale kryjówki ma tylko stacja
// (`md.hides`), więc runda na innej mapie NIE zużywa tego przedmiotu (`consumeRound(shop, { hasHides })`). Pakiety (`BUNDLES`) to kilka przedmiotów za jedną, niższą cenę: kupowane atomowo (wszystkie albo żaden, jedna wpłata). Runda liczy się RAZ na klienta, gdy faza zmienia się na `play` (także, gdy
// gracz jest w tej rundzie potworem albo wypadł jako pierwszy); kto wejdzie do poziomu w trakcie rundy, ta runda go nie kosztuje. Zapis w SAVE.mshop zawsze przez `normalizeShop` (core/mshopstore.js).
// ==========================================
export const MSHOP = {
    ROUNDS: 5, MAX: 10, RADAR_EVERY: 2, EARLY: 3, NIGHT: 1.8, BOOTS: 1.06, MAP_SECS: 5,
    // DRZEWO DODATKÓW: dwie gałęzie, dodatek odblokowuje się po pierwszym kupnie poprzedniego (`req`); odblokowanie jest stałe (`owned` w zapisie), rundy dalej się zużywają
    // Zwiad: Monster radar -> Early warning -> Map sense. Sprzęt: Runner boots -> Night eyes.
    ITEMS: [
        { id: 'radar', name: 'Monster radar', price: 500, branch: 'Scout', req: null, text: 'Arrow and distance to the monster, refreshed every 2 s' },
        { id: 'early', name: 'Early warning', price: 300, branch: 'Scout', req: 'radar', text: 'The sniff warning comes 3 s earlier' },
        { id: 'map', name: 'Map sense', price: 400, branch: 'Scout', req: 'early', text: 'Shows hiding spots for 5 s (Train Station only)', needs: 'hides' },
        { id: 'boots', name: 'Runner boots', price: 400, branch: 'Gear', req: null, text: 'You run 6% faster as a runner' },
        { id: 'night', name: 'Night eyes', price: 350, branch: 'Gear', req: 'boots', text: 'Brighter light on the round map' }
    ],
    BUNDLES: [
        { id: 'scout', name: 'Scout pack', price: 1000, items: ['radar', 'early', 'map'] },
        { id: 'gear', name: 'Gear pack', price: 600, items: ['boots', 'night'] }
    ]
};
const fin = (n) => typeof n === 'number' && Number.isFinite(n);
export const itemOf = (id) => MSHOP.ITEMS.find(i => i.id === id) || null;
// Zapis: { items: { id: ile rund zostało 0..ROUNDS } } tylko ze znanych przedmiotów; śmieci dają zero
export function normalizeShop(raw) {
    const out = { items: {}, owned: {} }, src = raw && typeof raw === 'object' && raw.items && typeof raw.items === 'object' ? raw.items : {}, own = raw && typeof raw === 'object' && raw.owned && typeof raw.owned === 'object' ? raw.owned : {};
    for (const it of MSHOP.ITEMS) { const v = src[it.id]; out.items[it.id] = fin(v) ? Math.max(0, Math.min(MSHOP.MAX, Math.floor(v))) : 0; out.owned[it.id] = own[it.id] === true || out.items[it.id] > 0; }
    for (const it of MSHOP.ITEMS) if (out.owned[it.id] && it.req && !out.owned[it.req]) out.owned[it.req] = true;   // zapis z dodatkiem bez poprzednika (stary zapis): poprzednik też jest odblokowany
    return out;
}
export const roundsLeft = (shop, id) => { const s = normalizeShop(shop); return s.items[id] || 0; };
export const isOwned = (shop, id) => !!normalizeShop(shop).owned[id];
export const isActive = (shop, id) => roundsLeft(shop, id) > 0;
export const bundleOf = (id) => MSHOP.BUNDLES.find(b => b.id === id) || null;
export const bundleFull = (b) => b.items.reduce((s, id) => s + itemOf(id).price, 0);
// Czy można kupić: znany przedmiot, po dokupieniu nie więcej niż MAX rund, stać gracza
export function canBuy(shop, wallet, id) {
    const it = itemOf(id); if (!it) return { ok: false, reason: 'unknown', price: 0 };
    if (it.req && !isOwned(shop, it.req)) return { ok: false, reason: 'locked', price: it.price, req: it.req };
    if (roundsLeft(shop, id) + MSHOP.ROUNDS > MSHOP.MAX) return { ok: false, reason: 'full', price: it.price };
    if (!fin(wallet) || wallet < it.price) return { ok: false, reason: 'poor', price: it.price };
    return { ok: true, reason: '', price: it.price };
}
export function buy(shop, id) { const s = normalizeShop(shop); if (!itemOf(id)) return s; s.items[id] = Math.min(MSHOP.MAX, s.items[id] + MSHOP.ROUNDS); s.owned[id] = true; return s; }
// Pakiet: wszystkie przedmioty muszą dać się dokupić (limit MAX), jedna cena; inaczej odmowa bez zmian
export function canBuyBundle(shop, wallet, id) {
    const b = bundleOf(id); if (!b) return { ok: false, reason: 'unknown', price: 0 };
    const have = Object.assign({}, normalizeShop(shop).owned);   // pakiet też trzyma się drzewa: poprzednik jest już odblokowany albo stoi w pakiecie wcześniej
    for (const i of b.items) { const r = itemOf(i).req; if (r && !have[r]) return { ok: false, reason: 'locked', price: b.price, req: r }; have[i] = true; }
    if (b.items.some(i => roundsLeft(shop, i) + MSHOP.ROUNDS > MSHOP.MAX)) return { ok: false, reason: 'full', price: b.price };
    if (!fin(wallet) || wallet < b.price) return { ok: false, reason: 'poor', price: b.price };
    return { ok: true, reason: '', price: b.price };
}
export function buyBundle(shop, id) { const b = bundleOf(id); let s = normalizeShop(shop); if (!b) return s; for (const i of b.items) s = buy(s, i); return s; }
// Po jednej rozegranej rundzie: każdy aktywny przedmiot traci jedną rundę; zwraca też listę tych, które właśnie wygasły
export function consumeRound(shop, ctx) {
    const s = normalizeShop(shop), expired = [], used = [], hasHides = !!(ctx && ctx.hasHides);
    for (const it of MSHOP.ITEMS) { if (it.needs === 'hides' && !hasHides) continue; if (s.items[it.id] > 0) { s.items[it.id]--; used.push(it.id); if (s.items[it.id] === 0) expired.push(it.id); } }
    return { shop: s, expired: expired, used: used };
}
// Licznik rund na kliencie: runda liczy się RAZ, gdy faza zmienia się na 'play'; wejście w trakcie trwającej rundy jej nie liczy
export const newRound = (phase) => ({ counted: phase === 'play' });
export function roundStep(st, phase) {
    if (phase === 'play') return st && st.counted ? { st: st, count: false } : { st: { counted: true }, count: true };
    return { st: { counted: false }, count: false };
}
// Efekty (tylko lokalne): mnożniki i wyprzedzenie, 1 albo 0, gdy przedmiot nie działa
export const earlyLead = (shop) => isActive(shop, 'early') ? MSHOP.EARLY : 0;
export const nightMul = (shop) => isActive(shop, 'night') ? MSHOP.NIGHT : 1;
export const mapSenseOn = (shop, hasHides) => !!hasHides && isActive(shop, 'map');
export const bootsMul = (shop) => isActive(shop, 'boots') ? MSHOP.BOOTS : 1;
// Radar: me {x,z}, face {x,z} (poziomy kierunek patrzenia), mon {x,z}. Zwraca kąt względem patrzenia (0 = wprost, + = w prawo), odległość zaokrągloną do 5 m i pasmo
export function radarReading(me, face, mon) {
    if (!me || !face || !mon || ![me.x, me.z, face.x, face.z, mon.x, mon.z].every(fin)) return null;
    const dx = mon.x - me.x, dz = mon.z - me.z, d = Math.hypot(dx, dz), fl = Math.hypot(face.x, face.z) || 1, fx = face.x / fl, fz = face.z / fl;
    const fwd = dx * fx + dz * fz, right = dx * -fz + dz * fx;   // prawa ręka patrzącego w stronę (fx, fz) to (-fz, fx)
    const band = d < 8 ? 'VERY CLOSE' : d < 16 ? 'CLOSE' : d < 30 ? 'NEAR' : 'FAR';
    return { angle: d < 0.5 ? 0 : Math.atan2(right, fwd), dist: Math.max(5, Math.round(d / 5) * 5), band: band };
}
export const newRadar = () => ({ t: -99, shown: null });
// Odświeża pokazywany odczyt najwyżej co RADAR_EVERY s (czas jako argument); zwraca nowy stan
export function radarStep(st, now, read) {
    if (!fin(now)) return st;
    if (st.shown && now - st.t < MSHOP.RADAR_EVERY) return st;
    const r = typeof read === 'function' ? read() : read; return r ? { t: now, shown: r } : st;
}
