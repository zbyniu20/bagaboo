// ==========================================
// SCARY GTA: WŁASNA KRYJÓWKA GRACZA (czysta logika, bez THREE i sieci; testy: tests/logic.mjs (blok "kryjówka GTA"), w przeglądarce tests/gtahome.mjs; 3D, panel i integracja: core/gtahomefx.js, levels/scarygta.js).
// Gracz KUPUJE za Bucks jedną z wolnych nieruchomości (motele z INTERIORS poza dawnym `HOME.REF`, w którym jest jajko z pokojem 13 i tajemnica detektywa; lista liczona z układu, nie na sztywno).
// Trzy poziomy (Studio, Apartment, Penthouse: 15 000 / 40 000 / 90 000 $; podniesienie poziomu kosztuje różnicę): 2, 3 i 4 meble oraz garaż na 1, 1 i 2 auta.
// Co daje: (1) miejsce odrodzenia (preferowane, gdy czyste: `pickSafehouse` z 5. argumentem), (2) schronienie przed policją (głęboko w środku policja traci gracza z oczu jak przy śmietniku; z ulicy przez drzwi nadal widzi),
// (3) garaż: auto z FREE_CARS (nie policyjne) parkuje na stałe przy kryjówce i tam wraca (`setParkOverride` w core/vehiclelogic.js), (4) meble (dekoracja bez kolizji).
// ZAUFANIE: zakup i zapis są LOKALNE u właściciela (portfel jest lokalny, jak w sklepie Become the Monster). Gość wysyła hostowi swoją kryjówkę (`ev home`, `cleanHomeMsg`), host rozstrzyga konflikty (`resolveHomes`), ukrywa gościa przed policją
// z JEGO widoku głowy i rozsyła listę `hm` w migawce; garaże (`garageMap`) ustawia każdy klient z tej samej listy. Host nie dowodzi płatności (nic tu nie daje Bucks: to wydatek, nie zarobek).
// Zapis: SAVE.gta.home { id, level, car, car2 } zawsze przez normalizeHome (jawna lista w `normalizeGta`).
// ==========================================
import { CITY, INTERIORS, blockRect, bagSpots, hideSpots, SAFEHOUSES, RAILS, cityWithInteriors, doorOut } from './citylayout.js';
import { frame, furniture } from './interiorlogic.js';
import { FREE_CARS, VEHICLES, startPoint } from './vehiclelogic.js';
import { specOf, circles, doorPoint } from './drivelogic.js';
import { normalizeBucks } from './ammulogic.js';
const fin = (n) => typeof n === 'number' && Number.isFinite(n);
export const HOME = {
    REF: '2,1,0',   // jedyny klucz referencyjny: motel z jajkiem (pokój 13) i tajemnicą detektywa nie jest na sprzedaż
    LEVELS: [{ name: 'Studio', price: 15000, furniture: 2, cars: 1 }, { name: 'Apartment', price: 40000, furniture: 3, cars: 1 }, { name: 'Penthouse', price: 90000, furniture: 4, cars: 2 }],
    MAX_LEVEL: 3, REACH: 4.2, CAR_REACH: 12, HIDE_DEPTH: 2.5, OUT: 2.6, ALONG: [6.5, 14], MIN: 4, MAX: 8
};
// Id nieruchomości na sprzedaż: motele z tabeli wnętrz poza referencyjnym, w stałej kolejności (j, i, k)
export const homeIds = () => Object.keys(INTERIORS).filter(k => INTERIORS[k].kind === 'motel' && k !== HOME.REF).sort((a, b) => { const p = a.split(',').map(Number), q = b.split(',').map(Number); return p[1] - q[1] || p[0] - q[0] || p[2] - q[2]; });
export const isHomeId = (id) => typeof id === 'string' && homeIds().includes(id);
export const isHomeCar = (id) => typeof id === 'string' && FREE_CARS.some(c => c.id === id && !c.police);
export const newHome = () => ({ id: '', level: 0, car: '', car2: '' });
// Zapis: nieznane id nieruchomości, poziom poza 0-3, auto spoza listy (albo policyjne) i drugie auto bez Penthouse'u są odrzucane
export function normalizeHome(raw) {
    const out = newHome(); if (!raw || typeof raw !== 'object') return out;
    if (!isHomeId(raw.id)) return out;
    const lv = fin(raw.level) ? Math.floor(raw.level) : 0; if (lv < 1) return out;
    out.id = raw.id; out.level = Math.min(HOME.MAX_LEVEL, lv);
    if (isHomeCar(raw.car)) out.car = raw.car;
    if (out.level >= 3 && isHomeCar(raw.car2) && raw.car2 !== out.car) out.car2 = raw.car2;
    return out;
}
export const levelInfo = (level) => HOME.LEVELS[Math.max(1, Math.min(HOME.MAX_LEVEL, level | 0)) - 1];
export const garageSlots = (home) => (home && home.level > 0 ? levelInfo(home.level).cars : 0);
export const furnitureCount = (home) => (home && home.level > 0 ? levelInfo(home.level).furniture : 0);
// Cena zakupu albo podniesienia poziomu: różnica cen (pierwszy zakup: cała cena poziomu)
export const priceFor = (home, level) => { const h = normalizeHome(home), cur = h.level > 0 ? levelInfo(h.level).price : 0; return levelInfo(level).price - cur; };
// Zakup: { ok, reason ('id' | 'level' | 'moved' | 'poor'), home, bucks, paid }. Jedna kryjówka na gracza (bez przeprowadzki), poziom tylko w górę.
export function buyHome(homeRaw, bucks, id, level) {
    const home = normalizeHome(homeRaw), have = normalizeBucks(bucks), lv = fin(level) ? Math.floor(level) : 0;
    const no = (reason) => ({ ok: false, reason: reason, home: home, bucks: have, paid: 0 });
    if (!isHomeId(id)) return no('id');
    if (lv < 1 || lv > HOME.MAX_LEVEL) return no('level');
    if (home.level > 0 && home.id !== id) return no('moved');
    if (lv <= home.level) return no('level');
    const price = priceFor(home, lv); if (price > have) return no('poor');
    const next = normalizeHome(Object.assign({}, home, { id: id, level: lv }));
    return { ok: true, reason: '', home: next, bucks: have - price, paid: price };
}
// Przypisanie auta do miejsca w garażu (slot 1 albo 2): auto z listy, nie policyjne, nie to samo w obu miejscach, slot 2 dopiero w Penthousie
export function assignCar(homeRaw, slot, carId) {
    const home = normalizeHome(homeRaw);
    if (home.level < 1 || !isHomeCar(carId)) return { ok: false, home: home };
    if (slot !== 1 && slot !== 2) return { ok: false, home: home };
    if (slot > garageSlots(home)) return { ok: false, home: home };
    if ((slot === 1 ? home.car2 : home.car) === carId) return { ok: false, home: home };
    return { ok: true, home: normalizeHome(Object.assign({}, home, slot === 1 ? { car: carId } : { car2: carId })) };
}
export const ownCars = (homeRaw) => { const h = normalizeHome(homeRaw); return [h.car, h.car2].filter(Boolean).slice(0, garageSlots(h)); };

// ----- układ (z budynków miasta: nic na sztywno) -----
const mid = (r) => ({ x: (r.x0 + r.x1) / 2, z: (r.z0 + r.z1) / 2 });
const at = (f, u, v) => mid(f.rect(u, u, v, v));
// Meble w układzie drzwi (u w głąb, v na boki) wolne w WNĘTRZU MOTELU (lewy pokój od frontu, obok istniejącego łóżka): sofa, telewizor, szafa, łóżko; każdy mebel to lista brył
export const FURN = [
    { id: 'sofa', parts: [{ u0: 1.5, u1: 2.3, v0: -4.2, v1: -2.6, y0: 0, y1: 0.85, c: [0.22, 0.3, 0.5] }] },
    { id: 'tv', parts: [{ u0: 3.0, u1: 3.35, v0: -3.9, v1: -2.9, y0: 0, y1: 0.5, c: [0.12, 0.1, 0.1] }, { u0: 3.08, u1: 3.18, v0: -3.8, v1: -3.0, y0: 0.5, y1: 1.2, c: [0.1, 0.45, 0.65] }] },
    { id: 'wardrobe', parts: [{ u0: 1.5, u1: 2.4, v0: -2.45, v1: -1.6, y0: 0, y1: 2.0, c: [0.4, 0.26, 0.14] }] },
    { id: 'bed', parts: [{ u0: 5.0, u1: 7.0, v0: -2.45, v1: -1.55, y0: 0, y1: 0.5, c: [0.55, 0.12, 0.18] }, { u0: 5.0, u1: 5.45, v0: -2.35, v1: -1.65, y0: 0.5, y1: 0.62, c: [0.85, 0.85, 0.8] }] }
];
const PANEL = { u: 0.25, v: 2.75, y: 1.7, w: 1.7, h: 1.115 }, CUSTOMER = { u: 0.95, v: 0.3 }, SPAWN = { u: 0.9, v: 0 };
const ALONG = (b) => { const t = INTERIORS[b.id].door; return t === 'N' || t === 'S' ? 'x' : 'z'; };
// Pozycja i obrót auta w garażu (slot 0 albo 1): przy ścianie z drzwiami, na ulicy, z boku od drzwi w stronę środka kwartału; drzwi kierowcy zwrócone ku ulicy
export function garagePose(b, slot) {
    const door = INTERIORS[b.id].door, ax = ALONG(b), cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2, blk = blockRect(b.i, b.j), bc = ax === 'x' ? (blk.x0 + blk.x1) / 2 : (blk.z0 + blk.z1) / 2;
    const s = (ax === 'x' ? bc - cx : bc - cz) >= 0 ? 1 : -1, a = HOME.ALONG[slot === 1 ? 1 : 0] * s;
    const p = door === 'N' ? { x: cx + a, z: b.z0 - HOME.OUT } : door === 'S' ? { x: cx + a, z: b.z1 + HOME.OUT } : door === 'W' ? { x: b.x0 - HOME.OUT, z: cz + a } : { x: b.x1 + HOME.OUT, z: cz + a };
    const sp = specOf('sedan'), center = { x: cx, z: cz };
    const best = [ax === 'x' ? Math.PI / 2 : 0, ax === 'x' ? -Math.PI / 2 : Math.PI].map(yaw => { const d = doorPoint({ x: p.x, z: p.z, yaw: yaw }, sp); return { yaw: yaw, d: Math.hypot(d.x - center.x, d.z - center.z) }; }).sort((q, r) => r.d - q.d)[0];
    return { x: +p.x.toFixed(2), z: +p.z.toFixed(2), yaw: best.yaw };
}
// Nieruchomości z miejscami: { id, b, panel: { x, y, z, rot, w, h }, customer: { x, z }, spawn: { x, z }, garage: [poza1, poza2] }
export function homeSpots(B) {
    const out = [], list = Array.isArray(B) ? B : [];
    for (const id of homeIds()) {
        const b = list.find(q => q && q.id === id); if (!b || !b.hollow) continue;
        const door = INTERIORS[id].door, f = frame(b, door), p = at(f, PANEL.u, PANEL.v), q = at(f, PANEL.u + 1, PANEL.v);
        out.push({ id: id, b: b, panel: { x: p.x, y: PANEL.y, z: p.z, rot: Math.atan2(q.x - p.x, q.z - p.z), w: PANEL.w, h: PANEL.h }, customer: at(f, CUSTOMER.u, CUSTOMER.v), spawn: at(f, SPAWN.u, SPAWN.v), garage: [garagePose(b, 0), garagePose(b, 1)] });
    }
    return out;
}
// Punkt odrodzenia właściciela jako kandydat dla `pickSafehouse` (id z zapisu musi być na liście nieruchomości, współrzędne z układu)
export function spawnOf(B, homeRaw) {
    const h = normalizeHome(homeRaw); if (h.level < 1) return null;
    const sp = homeSpots(B).find(s => s.id === h.id); return sp ? { id: 'HOME', x: sp.spawn.x, z: sp.spawn.z } : null;
}
// Wszystkie miejsca garażowe (dla ruchu ulicznego: zaparkowane auta nie stoją na nich)
export const allGarage = (B) => homeSpots(B).flatMap(s => s.garage.map(g => ({ x: g.x, z: g.z })));
// Bryły mebli właściciela w świecie: { x0, x1, y0, y1, z0, z1, c }
export function furnitureBoxes(B, homeRaw) {
    const h = normalizeHome(homeRaw), sp = h.level > 0 ? homeSpots(B).find(s => s.id === h.id) : null; if (!sp) return [];
    const f = frame(sp.b, INTERIORS[h.id].door), out = [];
    for (const item of FURN.slice(0, furnitureCount(h))) for (const p of item.parts) out.push(Object.assign(f.rect(p.u0, p.u1, p.v0, p.v1), { y0: p.y0, y1: p.y1, c: p.c, id: item.id }));
    return out;
}
// Schronienie: głowa w środku i głębiej niż HIDE_DEPTH od ściany z drzwiami (z ulicy przez drzwi policjant nadal widzi gracza w progu)
export function homeHidden(B, homeRaw, p) {
    const h = normalizeHome(homeRaw); if (h.level < 1 || !p || !fin(p.x) || !fin(p.z)) return false;
    const b = (Array.isArray(B) ? B : []).find(q => q && q.id === h.id), it = INTERIORS[h.id]; if (!b || !it) return false;
    const t = CITY.WALL_T, m = 0.3; if (!(p.x > b.x0 + t + m && p.x < b.x1 - t - m && p.z > b.z0 + t + m && p.z < b.z1 - t - m)) return false;
    if (fin(p.y) && p.y > it.baseH) return false;
    const depth = it.door === 'N' ? p.z - (b.z0 + t) : it.door === 'S' ? (b.z1 - t) - p.z : it.door === 'W' ? p.x - (b.x0 + t) : (b.x1 - t) - p.x;
    return depth >= HOME.HIDE_DEPTH;
}
// ----- SIEĆ: kryjówki wszystkich graczy (gość wysyła swoją hostowi, host rozsyła rozstrzygniętą listę w migawce `hm`) -----
// Zapis idzie jako [id, poziom, auto, auto2]; każdy odbiór przechodzi przez `normalizeHome` (nieznane id, poziom i auta odpadają). Zakup jest lokalny (portfel gościa jest lokalny), więc host
// nie dowodzi płatności: kryjówka daje tylko ukrycie przed policją, miejsce odrodzenia (liczy je gość) i garaż, nic nie płaci.
export const NET_MAX = 12;
export const homeToNet = (h) => { const n = normalizeHome(h); return [n.id, n.level, n.car, n.car2]; };
export const homeFromNet = (a) => (Array.isArray(a) ? normalizeHome({ id: a[0], level: a[1], car: a[2], car2: a[3] }) : newHome());
export const cleanHomeMsg = (m) => (m && typeof m === 'object' && m.k === 'ev' && m.kind === 'home' ? { k: 'ev', kind: 'home', h: homeToNet(homeFromNet(m.h)) } : null);
export const cleanHomes = (list) => (Array.isArray(list) ? list.slice(0, NET_MAX).map(homeFromNet).filter(h => h.level > 0) : []);
// Rozstrzygnięcie konfliktów w kolejności listy (host pierwszy, potem goście w kolejności dołączenia): nieruchomość ma jednego właściciela, auto jedno miejsce; przegrana kryjówka staje się pusta (indeksy zostają)
export function resolveHomes(list) {
    const props = new Set(), cars = new Set();
    return (Array.isArray(list) ? list : []).map(raw => {
        const h = normalizeHome(raw); if (h.level < 1 || props.has(h.id)) return newHome();
        props.add(h.id); const out = Object.assign({}, h);
        if (out.car && cars.has(out.car)) out.car = ''; if (out.car) cars.add(out.car);
        if (out.car2 && (cars.has(out.car2) || out.car2 === out.car)) out.car2 = ''; if (out.car2) cars.add(out.car2);
        return out;
    });
}
// Mapa auto -> { id nieruchomości, poza } dla garaży z listy (ten sam wynik u każdego klienta z tej samej listy)
export function garageMap(B, list) {
    const out = {}, spots = homeSpots(B);
    for (const h of resolveHomes(list)) { if (h.level < 1) continue; const sp = spots.find(q => q.id === h.id); if (!sp) continue; ownCars(h).forEach(c => { out[c] = { id: h.id, pose: sp.garage[c === h.car ? 0 : 1] }; }); }
    return out;
}
// Nieruchomość zajęta przez kogoś innego niż ja (lista rozstrzygnięta, `own` to moja kryjówka)
export const takenByOther = (list, id, own) => normalizeHome(own).id !== id && resolveHomes(list).some(h => h.id === id);
// Najbliższe auto z listy w zasięgu (poz: [{ id, x, z }]) do przypisania do garażu: { id, d } albo null
export function nearestHomeCar(cars, x, z) {
    if (!Array.isArray(cars) || !fin(x) || !fin(z)) return null; let best = null;
    for (const c of cars) { if (!c || !isHomeCar(c.id) || !fin(c.x) || !fin(c.z)) continue; const d = Math.hypot(c.x - x, c.z - z); if (d <= HOME.CAR_REACH && (!best || d < best.d)) best = { id: c.id, d: d }; }
    return best;
}
// Model panelu (do narysowania i do testów): sale (do kupienia), own (twoja), other (masz już inną)
export function offerFor(homeRaw, propId, bucks) {
    const home = normalizeHome(homeRaw), have = normalizeBucks(bucks);
    if (home.level === 0) return { kind: 'sale', options: HOME.LEVELS.map((l, i) => ({ level: i + 1, name: l.name, price: l.price, furniture: l.furniture, cars: l.cars, enabled: have >= l.price })) };
    if (home.id !== propId) return { kind: 'other', owned: home.id };
    const up = home.level < HOME.MAX_LEVEL ? { level: home.level + 1, name: levelInfo(home.level + 1).name, price: priceFor(home, home.level + 1), enabled: have >= priceFor(home, home.level + 1) } : null;
    return { kind: 'own', level: home.level, name: levelInfo(home.level).name, furniture: furnitureCount(home), slots: garageSlots(home), cars: [home.car, home.car2], upgrade: up };
}

// ----- kontrola układu (pusta lista = dobrze) -----
const overlapR = (a, r, m) => a.x0 < r.x1 - m && r.x0 + m < a.x1 && a.z0 < r.z1 - m && r.z0 + m < a.z1;
export function homeProblems() {
    const bad = [], B = cityWithInteriors(1337), ids = homeIds(), spots = homeSpots(B), t = CITY.WALL_T;
    if (ids.length < HOME.MIN || ids.length > HOME.MAX) bad.push('expected ' + HOME.MIN + '-' + HOME.MAX + ' homes, got ' + ids.length);
    if (spots.length !== ids.length) bad.push('some home has no building');
    if (!INTERIORS[HOME.REF] || ids.includes(HOME.REF)) bad.push('the reference motel must not be for sale');
    const boxes = B.map(b => ({ x0: b.x0, x1: b.x1, z0: b.z0, z1: b.z1 }));
    const hit = (c, bx, m) => Math.hypot(c.x - Math.min(bx.x1, Math.max(bx.x0, c.x)), c.z - Math.min(bx.z1, Math.max(bx.z0, c.z))) < c.r + m;
    const bags = bagSpots(B), hides = hideSpots(), railPts = RAILS.flatMap(r => [r.A, r.B]).map(p => ({ x: p[0], z: p[2] }));
    const starts = VEHICLES.map(v => startPoint(v.id)).filter(Boolean), world = /** @type {{x:number,z:number}[]} */ ([]).concat(bags, hides, SAFEHOUSES, railPts, /** @type {any[]} */ (starts));
    const kinds = Array.from(new Set(FREE_CARS.filter(c => !c.police).map(c => c.kind)));
    for (const s of spots) {
        const b = s.b, it = INTERIORS[s.id], f = frame(b, it.door), inner = { x0: b.x0 + t, x1: b.x1 - t, z0: b.z0 + t, z1: b.z1 - t }, inside = (p, m) => p.x > inner.x0 + m && p.x < inner.x1 - m && p.z > inner.z0 + m && p.z < inner.z1 - m;
        const solid = furniture(b).filter(m => m.solid), strip = f.rect(0, f.D - 1.8, -0.6, 0.6);
        if (it.kind !== 'motel' || !b.hollow || b.interior !== 'motel') bad.push(s.id + ': not a motel interior');
        if (!inside(s.panel, 0.2)) bad.push(s.id + ': the panel is outside the walls'); if (!inside(s.customer, 0.8)) bad.push(s.id + ': the customer spot is outside the walls'); if (!inside(s.spawn, 0.5)) bad.push(s.id + ': the spawn point is outside the walls');
        if (s.panel.y + s.panel.h / 2 > it.baseH - 0.2) bad.push(s.id + ': the panel touches the ceiling');
        for (const [nm, p] of /** @type {[string, {x:number,z:number}][]} */ ([['customer spot', s.customer], ['spawn point', s.spawn]])) for (const m of solid) if (p.x > m.x0 - 0.5 && p.x < m.x1 + 0.5 && p.z > m.z0 - 0.5 && p.z < m.z1 + 0.5 && m.y0 < 2) bad.push(s.id + ': the ' + nm + ' is in furniture');
        const mine = furnitureBoxes(B, { id: s.id, level: 3 });
        if (mine.length < 5) bad.push(s.id + ': furniture list is too short');
        for (const m of mine) {
            if (m.x0 < inner.x0 - 1e-6 || m.x1 > inner.x1 + 1e-6 || m.z0 < inner.z0 - 1e-6 || m.z1 > inner.z1 + 1e-6) bad.push(s.id + ': ' + m.id + ' is outside the walls');
            if (m.y1 > it.baseH - 0.2) bad.push(s.id + ': ' + m.id + ' touches the ceiling');
            if (overlapR(m, strip, 1e-6)) bad.push(s.id + ': ' + m.id + ' blocks the 1.2 m path from the door');
            for (const o of solid) if (overlapR(m, o, 0.04)) bad.push(s.id + ': ' + m.id + ' overlaps the motel furniture');
            for (const o of mine) if (o !== m && o.id !== m.id && overlapR(m, o, 0.04)) bad.push(s.id + ': ' + m.id + ' overlaps ' + o.id);
            for (const p of [s.panel, s.customer, s.spawn]) if (p.x > m.x0 - 0.3 && p.x < m.x1 + 0.3 && p.z > m.z0 - 0.3 && p.z < m.z1 + 0.3 && m.y0 < 1) bad.push(s.id + ': ' + m.id + ' is next to the panel or the spawn');
        }
        const out = doorOut(b);
        s.garage.forEach((g, gi) => {
            const nm = s.id + ' garage ' + (gi + 1);
            if (!(g.x > CITY.X0 + 6 && g.x < CITY.X1 - 6 && g.z > CITY.Z0 + 6 && g.z < CITY.Z1 - 6)) bad.push(nm + ' is at the map edge');
            if (world.some(p => Math.hypot(p.x - g.x, p.z - g.z) < 5.5)) bad.push(nm + ' is too close to a world object');
            if (FREE_CARS.some(c => Math.hypot(c.park.x - g.x, c.park.z - g.z) < 9)) bad.push(nm + ' is too close to a parked car');
            if (spots.some(o => o !== s && o.garage.some(q => Math.hypot(q.x - g.x, q.z - g.z) < 9))) bad.push(nm + ' is too close to another garage');
            if (Math.hypot(s.garage[0].x - s.garage[1].x, s.garage[0].z - s.garage[1].z) < 7) bad.push(s.id + ': the two garage cars are too close');
            for (const kind of kinds) {
                const q = specOf(kind), car = { x: g.x, z: g.z, yaw: g.yaw }, cs = circles(car, q);
                if (cs.some(c => boxes.some(bx => hit(c, bx, 0.3)))) bad.push(nm + ': a ' + kind + ' stands in a building');
                if (cs.some(c => Math.hypot(c.x - out.x, c.z - out.z) < c.r + 1.6)) bad.push(nm + ': a ' + kind + ' blocks the door');
                const d = doorPoint(car, q); if (boxes.some(bx => d.x > bx.x0 - 0.6 && d.x < bx.x1 + 0.6 && d.z > bx.z0 - 0.6 && d.z < bx.z1 + 0.6)) bad.push(nm + ': the ' + kind + ' door is blocked');
                const way = (dir) => { for (let tt = 0.5; tt <= 7; tt += 0.5) { const c2 = { x: car.x + Math.sin(car.yaw) * dir * tt, z: car.z + Math.cos(car.yaw) * dir * tt, yaw: car.yaw }; if (circles(c2, q).some(c => boxes.some(bx => hit(c, bx, 0.1)))) return false; } return true; };
                if (!way(1) && !way(-1)) bad.push(nm + ': a ' + kind + ' cannot drive out');
            }
        });
    }
    return bad;
}
