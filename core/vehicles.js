// ==========================================
// SCARY GTA: POJAZDY (3D i sterowanie ciałem gracza; reguły, trasy i flota w czystym core/vehiclelogic.js; testy: tests/vehicles.mjs).
// Trzy pickupy ucieczki (jedna scalona siatka na auto = jedno wywołanie rysowania, bez światła w locie). Dotknięcie klamki zabiera gracza na stojąco na pakę; jazda to tylko PRZESUNIĘCIE ciała
// (kamera się nie obraca, prędkość trafia do playerBody, więc działa komfortowa winieta). Jazdę przerywasz, trzymając obie chwyty przez pół sekundy.
// Stan floty trzyma poziom (host liczy, goście odtwarzają migawkę); ten moduł rysuje auta i prowadzi TYLKO ciało lokalnego gracza.
// SWOBODNA JAZDA (core/drivelogic.js): dotknięcie DRZWI KIEROWCY (lewy bok przy kabinie) kradnie auto i pozwala jechać gdzie chcesz: gaz, hamulec i skręt z `api.drive.input()`, kolizje z `api.drive.world()`.
// Ciało stoi przy tylnej osi, kamera się NIE obraca, prędkość trafia do playerBody (komfortowa winieta), a po uderzeniu ciało dochodzi do auta gładko (0,18 s). Porzucone auto zostaje tam, gdzie je zostawiono
// (nie da się wtedy jechać nim po szynach), a po 45 s bez kierowcy i z graczem dalej niż 40 m wraca na miejsce parkowania. Poza innych kierowców (sieć) przychodzi przez `setRemote`.
// ==========================================
import { THREE, L } from './engine.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { playerBody, releaseAll, gripDown, turnRig, seatBodyY } from './player.js';
import { newAlign, alignStep } from './alignlogic.js';
import * as CD from './cardamage.js';
import { touching } from './gtaprops.js';
import * as VL from './vehiclelogic.js';
import * as DL from './drivelogic.js';
import { hintState } from './hints.js';

const paint = (g, r, gr, b) => { const n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) { a[i * 3] = r; a[i * 3 + 1] = gr; a[i * 3 + 2] = b; } g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g; };
const box = (w, h, d, x, y, z, c) => paint(new THREE.BoxGeometry(w, h, d).translate(x, y, z), c[0], c[1], c[2]);
// SZYBY: w geometriach aut szkło to bryły w jednym kolorze wierzchołków (GLASS_RGB), scalone z karoserią. Rozdzielamy je na osobną siatkę z półprzezroczystym materiałem,
// żeby przez szyby było widać wnętrze i świat (czysta funkcja na atrybutach, wynik cache'owany po geometrii)
const GLASS_RGB = [0.08, 0.14, 0.2], _splitCache = new WeakMap();
export function splitGlass(g) {
    if (_splitCache.has(g)) return _splitCache.get(g);
    const idx = g.index, pos = g.attributes.position, col = g.attributes.color, nor = g.attributes.normal, uv = g.attributes.uv, n = idx ? idx.count : pos.count;
    const isGlass = (v) => Math.abs(col.getX(v) - GLASS_RGB[0]) < 1e-4 && Math.abs(col.getY(v) - GLASS_RGB[1]) < 1e-4 && Math.abs(col.getZ(v) - GLASS_RGB[2]) < 1e-4;
    const acc = { body: { p: [], n: [], u: [], c: [] }, glass: { p: [], n: [], u: [], c: [] } };
    for (let t = 0; t < n; t += 3) {
        const a = idx ? idx.getX(t) : t, d = isGlass(a) ? acc.glass : acc.body;
        for (let k = 0; k < 3; k++) { const v = idx ? idx.getX(t + k) : t + k; d.p.push(pos.getX(v), pos.getY(v), pos.getZ(v)); if (nor) d.n.push(nor.getX(v), nor.getY(v), nor.getZ(v)); if (uv) d.u.push(uv.getX(v), uv.getY(v)); d.c.push(col.getX(v), col.getY(v), col.getZ(v)); }
    }
    const make = (d) => { if (!d.p.length) return null; const o = new THREE.BufferGeometry(); o.setAttribute('position', new THREE.Float32BufferAttribute(d.p, 3)); if (d.n.length) o.setAttribute('normal', new THREE.Float32BufferAttribute(d.n, 3)); if (d.u.length) o.setAttribute('uv', new THREE.Float32BufferAttribute(d.u, 2)); o.setAttribute('color', new THREE.Float32BufferAttribute(d.c, 3)); return o; };
    const out = { body: make(acc.body), glass: make(acc.glass) };
    _splitCache.set(g, out); return out;
}
const BODY = { bank: [0.9, 0.15, 0.15], casino: [0.55, 0.15, 0.8], motel: [0.15, 0.55, 0.75], oldtown: [0.2, 0.55, 0.38], uptown: [0.9, 0.52, 0.1], suburb: [0.3, 0.32, 0.85], eastside: [0.8, 0.22, 0.55] };
const wheel = (r, w, x, y, z) => { const g = new THREE.CylinderGeometry(r, r, w, 12); g.rotateZ(Math.PI / 2); g.translate(x, y, z); return paint(g, 0.04, 0.04, 0.05); };
// Platforma towarowa: kabina z przodu, długi pokład 1 m nad ziemią (stoi się na nim), niskie burty
function haulerGeometry(col) {
    const dark = [0.08, 0.08, 0.1], glass = [0.08, 0.14, 0.2], parts = [box(2.1, 0.35, 6.2, 0, 0.55, 0, dark), box(2.1, 1.4, 1.7, 0, 1.35, 2.3, col), box(1.9, 0.5, 0.06, 0, 1.7, 3.17, glass), box(2.3, 0.2, 4.1, 0, 0.9, -1.0, [0.35, 0.3, 0.25])];
    for (const sx of [-1.1, 1.1]) parts.push(box(0.08, 0.3, 4.1, sx, 1.1, -1.0, col));
    parts.push(box(2.3, 0.3, 0.08, 0, 1.1, -3.05, col));
    for (const sx of [-1, 1]) { parts.push(box(0.3, 0.18, 0.06, sx * 0.7, 0.8, 3.18, [3, 3, 2.2])); parts.push(box(0.3, 0.14, 0.06, sx * 0.8, 0.8, -3.12, [2.4, 0.2, 0.2])); for (const z of [-2.2, 0, 2.3]) parts.push(wheel(0.45, 0.3, sx * 1.1, 0.45, z)); }
    return mergeGeometries(parts);
}
// Buggy: niska rama, podłoga 0,5 m nad ziemią, klatka bezpieczeństwa i duże koła
function buggyGeometry(col) {
    const dark = [0.07, 0.07, 0.09], parts = [box(1.5, 0.22, 3.2, 0, 0.42, 0, dark), box(1.5, 0.08, 1.4, 0, 0.53, -0.7, [0.3, 0.3, 0.32]), box(1.3, 0.4, 1.1, 0, 0.7, 1.0, col), box(1.2, 0.5, 0.2, 0, 0.95, 0.45, [0.1, 0.1, 0.12])];
    for (const sx of [-0.7, 0.7]) for (const z of [-1.0, 0.4]) parts.push(box(0.06, 1.1, 0.06, sx, 1.0, z, col));
    parts.push(box(1.45, 0.06, 0.06, 0, 1.55, 0.4, col), box(1.45, 0.06, 0.06, 0, 1.55, -1.0, col), box(0.06, 0.06, 1.5, -0.7, 1.55, -0.3, col), box(0.06, 0.06, 1.5, 0.7, 1.55, -0.3, col));
    for (const sx of [-1, 1]) { parts.push(box(0.3, 0.12, 0.06, sx * 0.4, 0.75, 1.58, [3, 3, 2.2])); parts.push(box(0.2, 0.12, 0.06, sx * 0.5, 0.6, -1.62, [2.4, 0.2, 0.2])); for (const z of [-1.0, 1.1]) parts.push(wheel(0.45, 0.35, sx * 0.9, 0.45, z)); }
    return mergeGeometries(parts);
}
// Motocykl: rama, dwa koła, kierownica i podnóżek (stoi się na nim), bez miejsca dla pasażera
function motoGeometry(col) {
    const dark = [0.06, 0.06, 0.08], parts = [box(0.28, 0.4, 1.3, 0, 0.7, 0.1, col), box(0.3, 0.2, 0.6, 0, 0.95, 0.5, col), box(0.2, 0.06, 0.9, 0, 0.42, -0.5, [0.3, 0.3, 0.32]), box(0.6, 0.06, 0.7, 0, 0.4, -0.35, [0.3, 0.3, 0.32]), box(0.7, 0.05, 0.05, 0, 1.2, 0.8, dark), box(0.06, 0.6, 0.06, 0, 0.9, 0.75, dark), box(0.14, 0.14, 0.06, 0, 0.95, 1.12, [3, 3, 2.2]), box(0.16, 0.1, 0.05, 0, 0.7, -0.85, [2.4, 0.2, 0.2])];
    for (const z of [-0.7, 0.85]) parts.push(wheel(0.4, 0.16, 0, 0.4, z));
    return mergeGeometries(parts);
}
// Patrolowy pickup: granatowy pickup z kogutem (czerwono-niebieski, STAŁY, bez migotania) na dachu kabiny
function patrolGeometry() {
    const bar = mergeGeometries([box(0.55, 0.16, 0.4, -0.38, 2.03, 1.25, [3.0, 0.2, 0.2]), box(0.55, 0.16, 0.4, 0.38, 2.03, 1.25, [0.2, 0.45, 3.0]), box(1.9, 0.05, 0.1, 0, 1.97, 1.25, [0.05, 0.05, 0.08])]), base = carGeometry([0.05, 0.07, 0.16]), g = mergeGeometries([base, bar]); bar.dispose(); base.dispose(); return g;
}
// Auto z kabiny (SPEC.CAB jest jedynym źródłem wymiarów: ten sam kształt, w którym siedzi gracz): podwozie, maska, tył (bagażnik, ładownia albo odkryty), słupki, dach i szkło. Lewy bok kabiny zostaje otwarty: tam jest wybijana szyba kierowcy (osobna tafla).
function cabGeometry(kind, col) {
    const q = DL.SPECS[kind], c = q.CAB, hw = c.w / 2, dark = [0.06, 0.06, 0.08], glass = [0.08, 0.14, 0.2], tr = c.floor + 0.02, hood = Math.max(0.2, c.belt - c.floor - 0.12), parts = [];
    parts.push(box(c.w, 0.28, c.front - c.back, 0, c.floor - 0.14, (c.front + c.back) / 2, dark));   // podwozie
    parts.push(box(c.w, c.belt - c.floor, c.z1 - c.z0, 0, (c.floor + c.belt) / 2, (c.z0 + c.z1) / 2, col));   // dolna część kabiny
    parts.push(box(c.w, hood, c.front - c.z1, 0, tr + hood / 2, (c.z1 + c.front) / 2, col));   // maska
    if (c.rear === 'van') parts.push(box(c.w, c.roof - c.floor, c.z0 - c.back, 0, (c.floor + c.roof) / 2, (c.z0 + c.back) / 2, col));
    else if (c.rear === 'open') { parts.push(box(c.w, 0.3, c.z0 - c.back, 0, tr + 0.15, (c.z0 + c.back) / 2, col)); parts.push(box(c.w, 0.06, 0.06, 0, c.roof, c.z0 + 0.05, dark), box(0.06, 0.06, c.z1 - c.z0, hw - 0.04, c.roof, (c.z0 + c.z1) / 2, dark), box(0.06, 0.06, c.z1 - c.z0, -hw + 0.04, c.roof, (c.z0 + c.z1) / 2, dark)); }
    else parts.push(box(c.w, hood, c.z0 - c.back, 0, tr + hood / 2, (c.z0 + c.back) / 2, col));   // bagażnik
    if (c.rear !== 'open') parts.push(box(c.w, 0.08, c.z1 - c.z0, 0, c.roof, (c.z0 + c.z1) / 2, col));   // dach
    else parts.push(box(c.w, 0.06, 0.06, 0, c.roof, c.z1, dark));
    for (const sx of [-1, 1]) for (const z of [c.z0, c.z1]) parts.push(box(0.07, c.roof - c.belt, 0.07, sx * (hw - 0.04), (c.belt + c.roof) / 2, z, col));   // słupki
    parts.push(box(c.w - 0.14, c.roof - c.belt - 0.1, 0.05, 0, (c.belt + c.roof) / 2, c.z1, glass));   // przednia szyba
    if (c.rear !== 'open') parts.push(box(c.w - 0.14, c.roof - c.belt - 0.1, 0.05, 0, (c.belt + c.roof) / 2, c.z0, glass));   // tylna szyba
    if (c.rear !== 'open') parts.push(box(0.05, c.roof - c.belt - 0.1, c.z1 - c.z0 - 0.12, -(hw - 0.04), (c.belt + c.roof) / 2, (c.z0 + c.z1) / 2, glass));   // prawy bok: szkło (lewy: wybijana szyba)
    const ws = q.CIRCLES[0], we = q.CIRCLES[q.CIRCLES.length - 1];
    for (const sx of [-1, 1]) { parts.push(box(0.3, 0.14, 0.06, sx * (hw - 0.35), tr + hood * 0.6, c.front, [3, 3, 2.2])); parts.push(box(0.3, 0.12, 0.06, sx * (hw - 0.3), tr + hood * 0.6, c.back, [2.4, 0.2, 0.2])); for (const z of [ws, we]) parts.push(wheel(0.38, 0.26, sx * (hw - 0.02), 0.38, z)); }
    return mergeGeometries(parts);
}
// Taksówka: sedan z jasnożółtym znakiem na dachu
function taxiGeometry(col) {
    const base = cabGeometry('taxi', col), sign = box(0.55, 0.16, 0.3, 0, 1.72, 0.1, [3, 2.6, 0.4]), g = mergeGeometries([base, sign]); base.dispose(); sign.dispose(); return g;
}
// Coupe: niski sedan ze spojlerem na tylnej klapie
function coupeGeometry(col) {
    const base = cabGeometry('coupe', col), parts = [base, box(1.6, 0.06, 0.34, 0, 0.9, -1.95, [0.06, 0.06, 0.08]), box(0.06, 0.2, 0.06, -0.6, 0.78, -1.9, [0.06, 0.06, 0.08]), box(0.06, 0.2, 0.06, 0.6, 0.78, -1.9, [0.06, 0.06, 0.08])], g = mergeGeometries(parts); for (const q of parts) q.dispose(); return g;
}
// Ciężarówka dostawcza: długi pokład 1,1 m nad ziemią, kabina z przodu i skrzynia ładunkowa (kabina siedzi gracz, ładunek to dekoracja)
function truckGeometry(col) {
    const dark = [0.07, 0.07, 0.09], glass = [0.08, 0.14, 0.2], cargo = [col[0] * 0.55 + 0.3, col[1] * 0.55 + 0.3, col[2] * 0.55 + 0.3], parts = [box(2.2, 0.4, 7.4, 0, 0.6, -0.1, dark), box(2.2, 1.45, 1.6, 0, 1.575, 2.8, col), box(2.0, 0.6, 0.06, 0, 1.9, 3.62, glass), box(2.4, 0.2, 5.6, 0, 1.0, -0.9, [0.35, 0.3, 0.25]), box(2.2, 1.7, 2.4, 0, 2.0, -2.4, cargo), box(1.6, 1.0, 1.2, -0.3, 1.7, 0.1, cargo)];
    for (const sx of [-1, 1]) { parts.push(box(0.4, 0.2, 0.06, sx * 0.75, 0.9, 3.62, [3, 3, 2.2])); parts.push(box(0.3, 0.16, 0.06, sx * 0.8, 0.8, -3.82, [2.4, 0.2, 0.2])); for (const z of [-2.3, 0, 2.5]) parts.push(wheel(0.5, 0.34, sx * 1.15, 0.5, z)); }
    const g = mergeGeometries(parts); for (const q of parts) q.dispose(); return g;
}
// Motocykl terenowy (cross): wysoki przedni błotnik, długie widły, siedzisko i duże koła
function crossGeometry(col) {
    const dark = [0.06, 0.06, 0.08], parts = [box(0.28, 0.4, 1.1, 0, 0.75, 0, col), box(0.26, 0.12, 0.7, 0, 1.02, -0.3, dark), box(0.2, 0.05, 0.5, 0, 1.0, 0.85, col), box(0.06, 0.7, 0.06, 0, 0.7, 0.78, dark), box(0.7, 0.05, 0.05, 0, 1.12, 0.7, dark), box(0.14, 0.12, 0.06, 0, 0.95, 1.12, [3, 3, 2.2]), box(0.14, 0.1, 0.05, 0, 0.8, -0.85, [2.4, 0.2, 0.2]), box(0.6, 0.05, 0.2, 0, 0.45, -0.1, [0.3, 0.3, 0.32])];
    for (const z of [-0.65, 0.85]) parts.push(wheel(0.42, 0.16, 0, 0.42, z));
    const g = mergeGeometries(parts); for (const q of parts) q.dispose(); return g;
}
// Quad: nisko, cztery grube koła, kierownica i bagażnik z tyłu (tam stoi pasażer)
function quadGeometry(col) {
    const dark = [0.06, 0.06, 0.08], parts = [box(1.0, 0.35, 1.7, 0, 0.65, 0, col), box(0.6, 0.12, 0.9, 0, 0.95, -0.25, dark), box(0.9, 0.05, 0.05, 0, 1.12, 0.55, dark), box(0.06, 0.4, 0.06, 0, 0.95, 0.55, dark), box(0.7, 0.05, 0.5, 0, 0.9, -0.95, dark), box(0.2, 0.12, 0.06, -0.3, 0.8, 0.88, [3, 3, 2.2]), box(0.2, 0.12, 0.06, 0.3, 0.8, 0.88, [3, 3, 2.2])];
    for (const sx of [-1, 1]) for (const z of [-0.8, 0.8]) parts.push(wheel(0.4, 0.3, sx * 0.62, 0.4, z));
    const g = mergeGeometries(parts); for (const q of parts) q.dispose(); return g;
}
// Kolory: stałe dla dawnych aut (BODY2), taxi żółte, reszta z palety po numerze w id (zależnie od rodzaju, żeby sąsiednie auta różniły się kolorem)
const PALETTE = [[0.7, 0.7, 0.72], [0.15, 0.3, 0.6], [0.55, 0.12, 0.12], [0.2, 0.4, 0.2], [0.12, 0.12, 0.14], [0.85, 0.85, 0.8], [0.45, 0.2, 0.55], [0.8, 0.45, 0.1]];
const colorOf = (f) => (BODY2[f.id] || (f.kind === 'taxi' ? [0.95, 0.78, 0.05] : PALETTE[(parseInt((f.id.match(/\d+/) || ['0'])[0], 10) * 3 + f.kind.length) % PALETTE.length]));
const BODY2 = { hauler: [0.85, 0.45, 0.1], buggy: [0.65, 0.85, 0.15], moto: [0.1, 0.1, 0.12], moto2: [0.5, 0.05, 0.05], sedan1: [0.7, 0.7, 0.72], sedan2: [0.15, 0.3, 0.6], sedan3: [0.55, 0.12, 0.12], sport1: [0.95, 0.75, 0.05], sport2: [0.05, 0.85, 0.75], van1: [0.85, 0.85, 0.8], jeep1: [0.2, 0.4, 0.2], jeep2: [0.55, 0.45, 0.25] };
const GEO = { hauler: haulerGeometry, buggy: buggyGeometry, moto: motoGeometry, moto2: motoGeometry, patrol1: patrolGeometry, patrol2: patrolGeometry };
const KIND_GEO = { buggy: buggyGeometry, moto: motoGeometry, truck: truckGeometry, cross: crossGeometry, quad: quadGeometry, taxi: taxiGeometry, coupe: coupeGeometry };   // nowe auta (Faza 2B) dostają model po rodzaju
for (const f of VL.FREE_CARS) if (!GEO[f.id] && KIND_GEO[f.kind]) GEO[f.id] = KIND_GEO[f.kind];
for (const f of VL.FREE_CARS) if (!GEO[f.id] && DL.SPECS[f.kind] && DL.SPECS[f.kind].CAB && f.kind !== 'pickup' && f.kind !== 'hauler' && f.kind !== 'patrol') GEO[f.id] = (col) => cabGeometry(f.kind, col);
function carGeometry(col) {
    const dark = [0.06, 0.06, 0.08], glass = [0.08, 0.14, 0.2], parts = [box(2.0, 0.55, 4.4, 0, 0.65, 0, col), box(1.9, 0.75, 1.5, 0, 1.2, 1.25, col), box(1.7, 0.4, 0.06, 0, 1.3, 2.02, glass), box(1.8, 0.1, 2.3, 0, 0.95, -1.15, dark)];
    for (const sx of [-0.95, 0.95]) parts.push(box(0.08, 0.35, 2.3, sx, 1.1, -1.15, col));
    parts.push(box(1.9, 0.35, 0.08, 0, 1.1, -2.3, col));
    for (const sx of [-1, 1]) { parts.push(box(0.3, 0.18, 0.06, sx * 0.65, 0.7, 2.22, [3, 3, 2.2])); parts.push(box(0.3, 0.14, 0.06, sx * 0.7, 0.7, -2.22, [2.4, 0.2, 0.2])); for (const z of [-1.4, 1.4]) { const w = new THREE.CylinderGeometry(0.38, 0.38, 0.26, 12); w.rotateZ(Math.PI / 2); w.translate(sx * 1.0, 0.38, z); parts.push(paint(w, 0.04, 0.04, 0.05)); } }
    return mergeGeometries(parts);
}
// api: { clock() -> s, myKey: 'me', requestStart(carId, routeIndex), onBoard(carId, routeId), onArrive(), dismount(), drive: { requestFree(carId), world() -> { boxes, bounds, blockers }, input() -> { gas, brake, steer },
//   onStart(carId), onStop(carId), requestBoard(carId), onPassStart(carId), onPassStop(carId, notify), onBump(impact), onRunOver(listaPrzechodniów), onPose(poza), auth() -> bool (host albo solo: tylko on cofa porzucone auta na parking) } }
export function createVehicles(api) {
    const G = { geos: [], mats: [], cars: [], ride: null, drv: null, pass: null, lastReq: -9, lock: null, hold: 0, arrived: false, boards: 0, dismounts: 0, bumps: 0, ranOver: 0, lastPose: 0 };
    // PODPOWIEDŹ przy aucie (core/hints.js, wpis `dyn` liczony 10 razy na sekundę): najbliższe auto w zasięgu 7 m i to, co gracz może z nim teraz zrobić
    G.carHint = () => {
        if (G.drv || G.pass || G.ride) return null;
        const px = playerBody.position.x, pz = playerBody.position.z; let best = null, bd = 49;
        for (const car of G.cars) { if (!car.m.visible) continue; const d = (car.m.position.x - px) ** 2 + (car.m.position.z - pz) ** 2; if (d < bd) { bd = d; best = car; } }
        if (!best) return null;
        const car = best, fr = car.free, cp = fr ? fr.pose : VL.parkedPose(car.id);
        if (VL.enterLocked(G.lock, car.id, api.clock())) return { id: 'car:wait', group: 'car-wait', x: cp.x, y: 1.1, z: cp.z, r: 5, pri: 4, vr: 'You can get back in this car in ' + VL.lockLeft(G.lock, car.id, api.clock()) + ' s', pc: 'You can get back in this car in ' + VL.lockLeft(G.lock, car.id, api.clock()) + ' s' };
        if (fr && fr.driver && fr.driver !== api.myKey) {
            for (let k = 0; k < car.spec.SEATS; k++) if (!fr.pass[k]) { const sp = DL.seatPos(fr.pose, car.spec, k); return { id: 'car:seat', group: 'car-seat', x: sp.x, y: 1.1, z: sp.z, r: 5, pri: 4, vr: 'Touch the free seat to ride along', pc: 'Touch the free seat to ride along' }; }
            return null;
        }
        if (fr && fr.driver) return null;
        if (VL.isPolice(car.id)) return { id: 'car:police', group: 'car-police', x: cp.x, y: 1.1, z: cp.z, r: 5, pri: 4, vr: 'Police pickup: only cops can take it', pc: 'Police pickup: only cops can take it' };
        if (car.pane && !car.broken) { const w = DL.windowPoint(cp, car.spec); return { id: 'car:smash', group: 'car-smash', x: w.x, y: w.y, z: w.z, r: 5, pri: 4, vr: 'Smash the window with a fast punch to get in', pc: 'Smash the window: press H next to it' }; }
        const dp = DL.doorPoint(cp, car.spec);
        if (!fr && car.handles && car.handles.length) return { id: 'car:rail', group: 'car-door', x: dp.x, y: 1.0, z: dp.z, r: 5, pri: 4, vr: 'Driver door: drive it. Glowing handle: ride a set route', pc: 'Touch the driver door to drive, or a glowing handle for a set route' };
        return { id: 'car:door', group: 'car-door', x: dp.x, y: 1.0, z: dp.z, r: 5, pri: 4, vr: 'Touch the driver door to get in and drive', pc: 'Touch the driver door to get in and drive' };
    };
    L.hints.push({ dyn: () => G.carHint() });
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.4, metalness: 0.5 }); G.mats.push(mat);
    // SZYBA: cienka tafla w oknie kierowcy każdego auta z kabiną (OPEN: buggy i motocykl jej nie mają); wybita pięścią znika, a odłamki lecą z jednej instancjonowanej siatki (+1 wywołanie rysowania)
    const glassMat = new THREE.MeshStandardMaterial({ color: 0x7fb8d8, transparent: true, opacity: 0.26, roughness: 0.05, metalness: 0.3, side: THREE.DoubleSide, depthWrite: false }); G.mats.push(glassMat);   // szyby kabiny: przezroczyste (jedno wywołanie rysowania na widoczne auto)
    // Siatka auta: karoseria + osobna przezroczysta siatka szkła (jeśli geometria ma szyby); pierwotna geometria zostaje w G.geos, wynik podziału też
    const carMesh = (g) => { const sp = splitGlass(g); if (!sp.glass || !sp.body) return new THREE.Mesh(g, mat); if (!G.split) G.split = new Set(); if (!G.split.has(sp.body)) { G.split.add(sp.body); G.geos.push(sp.body, sp.glass); } const m = new THREE.Mesh(sp.body, mat), gl = new THREE.Mesh(sp.glass, glassMat); gl.renderOrder = 2; m.add(gl); return m; };
    const paneGeo = new THREE.PlaneGeometry(0.85, 0.42); paneGeo.rotateY(Math.PI / 2); G.geos.push(paneGeo);
    const paneMat = new THREE.MeshStandardMaterial({ color: 0x9fd8ff, transparent: true, opacity: 0.32, roughness: 0.05, metalness: 0.2, side: THREE.DoubleSide, depthWrite: false }); G.mats.push(paneMat);
    const addPane = (car) => { if (!DL.needsSmash(car.spec)) return; const q = car.spec, p = new THREE.Mesh(paneGeo, paneMat); p.position.set(q.DOOR.SIDE - 0.2, q.WINDOW.y, q.DOOR.FWD); car.m.add(p); car.pane = p; car.broken = false; };
    const SH_N = 28, shardGeo = new THREE.BoxGeometry(0.05, 0.05, 0.012); G.geos.push(shardGeo);
    const shardMat = new THREE.MeshStandardMaterial({ color: 0xbfe6ff, transparent: true, opacity: 0.7, roughness: 0.1, metalness: 0.3 }); G.mats.push(shardMat);
    const shards = new THREE.InstancedMesh(shardGeo, shardMat, SH_N); shards.frustumCulled = false; shards.count = 0; L.root.add(shards); G.shards = { mesh: shards, list: [] };
    const _m4 = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new THREE.Vector3(), _sc = new THREE.Vector3(1, 1, 1);
    G.burst = (x, y, z) => { const sl = G.shards.list; for (let i = 0; i < SH_N && sl.length < SH_N; i++) sl.push({ x: x, y: y + (Math.random() - 0.5) * 0.3, z: z, vx: (Math.random() - 0.5) * 2.4, vy: 0.6 + Math.random() * 1.6, vz: (Math.random() - 0.5) * 2.4, rx: Math.random() * 6, ry: Math.random() * 6, t: 0 }); };
    const stepShards = (dt) => {
        const sl = G.shards.list; for (let i = sl.length - 1; i >= 0; i--) { const q = sl[i]; q.t += dt; q.vy -= 9.8 * dt; q.x += q.vx * dt; q.y = Math.max(0.03, q.y + q.vy * dt); q.z += q.vz * dt; q.rx += dt * 5; if (q.y <= 0.03) { q.vy = 0; q.vx *= 0.8; q.vz *= 0.8; } if (q.t > 2.2) sl.splice(i, 1); }
        for (let i = 0; i < sl.length; i++) { const q = sl[i]; _e.set(q.rx, q.ry, 0); _q.setFromEuler(_e); _p.set(q.x, q.y, q.z); _m4.compose(_p, _q, _sc); shards.setMatrixAt(i, _m4); } shards.count = sl.length; shards.instanceMatrix.needsUpdate = true;
    };
    for (const v of VL.VEHICLES) {
        const g = carGeometry(BODY[v.id] || [0.5, 0.5, 0.5]); G.geos.push(g);
        const m = carMesh(g); const pp = VL.parkedPose(v.id); m.position.set(pp.x, 0, pp.z); m.rotation.y = pp.yaw; L.root.add(m);
        const c0 = { id: v.id, m: m, handles: VL.handlePoints(v.id), yaw: pp.yaw, free: null, spec: DL.specOf('pickup') }; G.cars.push(c0); addPane(c0);
    }
    const gcache = new Map();
    for (const v of VL.FREE_CARS) {   // auta tylko do swobodnej jazdy: bez klamek jazdy po szynach
        const col = colorOf(v), key = v.kind + '|' + v.id.replace(/\d+$/, '') + '|' + col.join(','); let g = gcache.get(key); if (!g) { g = GEO[v.id](col); gcache.set(key, g); G.geos.push(g); }   // auta tego samego rodzaju i koloru dzielą geometrię
        const m = carMesh(g); m.position.set(v.park.x, 0, v.park.z); m.rotation.y = v.park.yaw; L.root.add(m);
        const c1 = { id: v.id, m: m, handles: [], yaw: v.park.yaw, free: null, spec: DL.specOf(v.kind) }; G.cars.push(c1); addPane(c1);
    }
    // fleet: tablica { id, occ, route, t0 } od poziomu; c: { clock }
    G.update = (dt, fleet) => {
        const now = api.clock(); let mine = null; stepShards(Math.min(dt, 0.05));
        const hands = api.hands ? api.hands() : [];
        for (const car of G.cars) {
            const f = fleet.find(q => q.id === car.id), ride = f && f.occ ? VL.rideFor(f) : null;
            if (ride) {
                const p = VL.posAt(ride, now - f.t0); car.m.position.set(p.x, 0, p.z);
                let da = p.yaw - car.yaw; da = Math.atan2(Math.sin(da), Math.cos(da)); car.yaw += da * Math.min(1, dt * 6); car.m.rotation.y = car.yaw;
                if (f.occ === api.myKey) mine = { car: car.id, route: f.route, ride: ride, pose: p, age: now - f.t0 };
            } else if (car.free) {   // auto wzięte do swobodnej jazdy (moje albo cudze) albo porzucone w miejscu, gdzie je zostawiono
                const fr = car.free; if (fr.remote && fr.target) fr.pose = DL.blendPose(fr.pose, fr.target, dt);
                car.m.position.set(fr.pose.x, 0, fr.pose.z); car.yaw = fr.pose.yaw; car.m.rotation.y = fr.pose.yaw;
                if (fr.remote && fr.driver && api.drive.onRunOver) { const sp = DL.runOverSpot(fr.pose, car.spec); if (sp) api.drive.onRunOver(sp.x, sp.z, sp.r, fr.pose.yaw, true); }   // cudze auto też potrąca MOICH (lokalnych) przechodniów: każdy klient przetwarza to, co widzi (jak strzały)
                if (!fr.driver && (!fr.remote || (api.drive.auth && api.drive.auth()))) { const r = DL.returnStep(fr.idle, dt, false, G.playerDist ? G.playerDist(fr.pose.x, fr.pose.z) : 0); fr.idle = r.idle; if (r.back) { car.free = null; if (car.pane) { car.pane.visible = true; car.broken = false; } } }
            } else { const pp = VL.parkedPose(car.id); car.m.position.set(pp.x, 0, pp.z); car.yaw = pp.yaw; car.m.rotation.y = pp.yaw; }
            // CULLING DYSTANSOWY (core/vehiclelogic.js: CAR_VIS): poza zasięgiem auto nie jest rysowane (z szybą i dymem), a dotyk klamki, drzwi, szyby i miejsc sprawdzamy tylko w jego pobliżu
            const dcam = Math.hypot(car.m.position.x - playerBody.position.x, car.m.position.z - playerBody.position.z), vis = VL.carVisible(dcam, car.m.visible);
            if (car.m.visible !== vis) car.m.visible = vis;
            // start jazdy po szynach: dotknięcie klamki wolnego auta stojącego na miejscu parkowania (rzadkie żądania); drzwi kierowcy: swobodna jazda
            const locked = VL.enterLocked(G.lock, car.id, now);   // 5 s po wysiadce nie wsiadasz do tego samego auta
            if (!mine && !G.ride && !G.drv && (!f || !f.occ) && now - G.lastReq > 1 && VL.carTouchable(dcam) && !locked) {
                if (!car.free) for (const h of car.handles) if (touching(h.x, h.y, h.z, VL.RIDE.HANDLE_R)) { G.lastReq = now; api.requestStart(car.id, h.route); break; }
                const cp = car.free ? car.free.pose : VL.parkedPose(car.id);
                if (car.pane && !car.broken && !G.drv && !G.pass) for (const h of hands) if (DL.smashHit(h, cp, car.spec)) { car.broken = true; car.pane.visible = false; const w = DL.windowPoint(cp, car.spec); G.burst(w.x, w.y, w.z); G.smashes = (G.smashes || 0) + 1; if (api.drive.onSmash) api.drive.onSmash(car.id, w.x, w.y, w.z); break; }   // szyba: najpierw trzeba ją wybić
                if (now - G.lastReq > 1 && api.drive && (!car.free || !car.free.driver) && (!DL.needsSmash(car.spec) || car.broken)) { const dp = DL.doorPoint(cp, car.spec); if (touching(dp.x, 1.0, dp.z, DL.DRIVE.DOOR.R) || (hands.some(h => DL.reachIn(h, cp, car.spec)) && car.broken)) { G.lastReq = now; api.drive.requestFree(car.id); } }
            }
        }
        // PASAŻER: dotknięcie wolnego miejsca na pokładzie auta z kierowcą (host sprawdza `DL.boardCheck`)
        if (!mine && !G.ride && !G.drv && !G.pass && api.drive && api.drive.requestBoard && now - G.lastReq > 1) for (const car of G.cars) {
            const fr = car.free; if (!fr || !fr.driver || fr.driver === api.myKey || !car.m.visible || VL.enterLocked(G.lock, car.id, now)) continue;
            for (let k = 0; k < car.spec.SEATS; k++) if (!fr.pass[k]) { const sp = DL.seatPos(fr.pose, car.spec, k); if (touching(sp.x, 1.1, sp.z, DL.BOARD.TOUCH_R)) { G.lastReq = now; api.drive.requestBoard(car.id); break; } }
            if (now - G.lastReq < 0.01) break;
        }
        // swobodna jazda: kierowca liczy auto lokalnie (bez opóźnienia wejścia), ciało przypięte przy tylnej osi
        if (G.drv) {
            const d = G.drv, car = G.cars.find(c => c.id === d.car), step = Math.min(dt, DL.DRIVE.MAX_DT * 2), n = Math.max(1, Math.ceil(step / DL.DRIVE.MAX_DT));
            let impact = 0; for (let k = 0; k < n; k++) { const w = api.drive.world(); w.vmul = CD.speedMul(car && car.free ? car.free.hp : CD.HP) * (api.drive.fuelMul ? api.drive.fuelMul(d.car) : 1) * (api.drive.spikeMul ? api.drive.spikeMul() : 1); w.grip = api.drive.grip ? api.drive.grip() : 1; const r = DL.driveStep(d.st, api.drive.input(), step / n, w, d.spec); d.st = r.car; impact = Math.max(impact, r.impact); }
            if (car && car.free) { car.free.pose = { x: d.st.x, z: d.st.z, yaw: d.st.yaw, v: d.st.v }; car.free.idle = 0; }
            const sp = DL.runOverSpot(d.st, d.spec); if (sp && api.drive.onRunOver) { const hit = api.drive.onRunOver(sp.x, sp.z, sp.r, d.st.yaw); if (hit) G.ranOver += hit; }
            if (api.drive.align && api.drive.align()) { const t = alignStep(d.align, d.st.yaw, d.st.v, step, true); if (t) { turnRig(t); G.turns = (G.turns || 0) + 1; } }   // widok kierowcy skacze o 30° za kursem auta (core/alignlogic.js)
            if (car && car.free) { const dm = CD.impactDamage(impact); if (dm > 0) { const before = car.free.hp; car.free.hp = CD.takeDamage(before, dm); const wt = CD.warnText(before, car.free.hp); if (wt && api.drive.onDamage) api.drive.onDamage(wt, car.free.hp, d.car); } }
            if (impact > 1.0) { G.bumps++; d.impactT = 0.4; if (api.drive.onBump) api.drive.onBump(impact); }
            // ciało: dochodzi do punktu przy tylnej osi; zwykła jazda to różnica rzędu milimetrów, a po uderzeniu (auto stanęło) ciało gładko hamuje zamiast stanąć w jednej klatce
            const tgt = DL.bodyPos(d.st, d.spec), px = d.shown.x + d.vx * step, pz = d.shown.z + d.vz * step, ex = tgt.x - px, ez = tgt.z - pz, big = Math.hypot(ex, ez) > 0.03, al = big ? 1 - Math.exp(-step / 0.18) : 1;
            const nx = px + ex * al, nz = pz + ez * al; d.vx = (nx - d.shown.x) / Math.max(step, 1e-3); d.vz = (nz - d.shown.z) / Math.max(step, 1e-3); d.shown.x = nx; d.shown.z = nz;
            playerBody.position.set(nx, seatBodyY(DL.eyeOf(d.spec)), nz); playerBody.velocity.set(d.vx, 0, d.vz);
            { const ex = Math.floor(now / 5) % 2 === 1; hintState('drive', ex ? 'To get out: hold a grip for a moment' : 'Right trigger gas, left trigger brake, left stick steer', ex ? 'To get out: press X' : 'W gas, S brake and reverse, A D steer, H punch', 5); }
            d.hold = gripDown(0) || gripDown(1) ? d.hold + dt : 0; if (d.hold >= VL.RIDE.EXIT_HOLD || (api.drive.wantExit && api.drive.wantExit())) { G.dismounts++; G.endFree(); }
            else if (api.drive.onPose && now - G.lastPose > 1 / DL.DRIVE.POSE_RATE) { G.lastPose = now; api.drive.onPose({ car: d.car, x: d.st.x, z: d.st.z, yaw: d.st.yaw, v: d.st.v, hp: car && car.free ? car.free.hp : CD.HP }); }
        }
        // pasażer: ciało stoi na pokładzie przy swoim miejscu; pozycja z ekstrapolacji ostatniej pozy auta (prędkość i kurs), wygładzona jak u kierowcy (bez 8 Hz piłokształtnej prędkości)
        if (G.pass) {
            const d = G.pass, car = G.cars.find(c => c.id === d.car), fr = car && car.free;
            if (!fr || !fr.driver || fr.driver === api.myKey || fr.pass[d.k] !== api.myKey) G.endPass(false);
            else {
                const step = Math.min(dt, 0.1), base = fr.target ? DL.extrapolate(fr.target, now - (fr.tAt || now)) : fr.pose, seat = DL.seatPos(base, car.spec, d.k);
                const fw = Math.sin(base.yaw), fz = Math.cos(base.yaw), cv = fr.target && Number.isFinite(fr.target.v) ? fr.target.v : 0, nxt = DL.followStep({ x: d.shown.x, z: d.shown.z, vx: d.vx, vz: d.vz }, seat, { x: fw * cv, z: fz * cv }, step);
                const nx = nxt.x, nz = nxt.z; d.vx = nxt.vx; d.vz = nxt.vz; d.shown.x = nx; d.shown.z = nz;
                playerBody.position.set(nx, seatBodyY(DL.eyeOf(car.spec) - 0.05), nz); playerBody.velocity.set(d.vx, 0, d.vz);
                { const ex = Math.floor(now / 5) % 2 === 1; hintState('pass', ex ? 'To get off: hold the left grip for a moment' : 'You are a passenger. Hold on, the driver steers', ex ? 'To get off: press X' : 'You are a passenger. The driver steers', 5); }
                d.hold = gripDown(0) ? d.hold + dt : 0; if (d.hold >= VL.RIDE.EXIT_HOLD || (api.drive.wantExit && api.drive.wantExit())) G.endPass(true);
            }
        }
        // jazda lokalnego gracza po szynach: tylko przesunięcie ciała (kamera się nie obraca)
        if (mine && !mine.pose.done) {
            if (!G.ride) { releaseAll(); G.ride = mine; G.arrived = false; G.boards++; api.onBoard(mine.car, mine.route); }
            G.ride = mine; const p = mine.pose, sx = Math.sin(p.yaw), sz = Math.cos(p.yaw);
            playerBody.position.set(p.x - sx * VL.RIDE.BED_BACK, VL.RIDE.BED_Y + 1.0, p.z - sz * VL.RIDE.BED_BACK); playerBody.velocity.set(sx * p.speed, 0, sz * p.speed);
            hintState('ride', 'Stand still and hold on. Hold both grips to jump off', 'Stand still and hold on. You get off at the end', 5);
            G.hold = gripDown(0) && gripDown(1) ? G.hold + dt : 0; if (G.hold >= VL.RIDE.DISMOUNT_HOLD) { G.hold = 0; G.dismounts++; api.dismount(); }
        } else if (G.ride) {   // dojazd (albo host zwolnił auto): zatrzymujemy ciało na ziemi
            const done = mine && mine.pose.done; if (done) { const p = mine.pose; playerBody.position.set(p.x - Math.sin(p.yaw) * VL.RIDE.BED_BACK, 1.1, p.z - Math.cos(p.yaw) * VL.RIDE.BED_BACK); }
            playerBody.velocity.set(0, 0, 0); if (G.ride && G.ride.car) G.lock = VL.newLock(G.ride.car, now); G.ride = null; G.hold = 0; if (done && !G.arrived) { G.arrived = true; api.onArrive(); }
        }
    };
    // ----- swobodna jazda lokalnego gracza -----
    G.beginFree = (carId) => {   // wołane po zatwierdzeniu startu (solo i host od razu, gość po odpowiedzi hosta)
        const car = G.cars.find(c => c.id === carId); if (!car || G.drv || G.ride) return false;
        const pose = car.free ? (car.free.target || car.free.pose) : VL.parkedPose(carId), st = DL.newCar(pose.x, pose.z, pose.yaw), b = DL.bodyPos(st, car.spec);
        const hp0 = car.free ? CD.cleanHp(car.free.hp) : CD.HP;   // uszkodzone auto zostaje uszkodzone, dopóki nie wróci na parking (nie ma darmowej naprawy przez wysiadkę i wsiadkę)
        releaseAll(); car.free = { pose: { x: st.x, z: st.z, yaw: st.yaw, v: 0 }, driver: api.myKey, idle: 0, remote: false, hp: hp0, pass: new Array(car.spec.SEATS).fill(null) };
        G.drv = { car: carId, st: st, spec: car.spec, align: newAlign(st.yaw), shown: { x: b.x, z: b.z }, vx: 0, vz: 0, hold: 0, impactT: 0 }; if (api.drive.onStart) api.drive.onStart(carId); return true;
    };
    G.endFree = () => {   // wysiadasz przy drzwiach kierowcy; auto zostaje, gdzie jest
        if (!G.drv) return; const car = G.cars.find(c => c.id === G.drv.car), st = G.drv.st; if (car && car.free) { car.free.driver = null; car.free.idle = 0; car.free.pose.v = 0; car.free.pass.fill(null); }
        const dp = DL.doorPoint(st, G.drv.spec), id = G.drv.car; G.lock = VL.newLock(id, api.clock()); playerBody.position.set(dp.x + Math.cos(st.yaw) * 0.6, 1.1, dp.z - Math.sin(st.yaw) * 0.6); playerBody.velocity.set(0, 0, 0); G.drv = null; if (api.drive.onStop) api.drive.onStop(id);
    };
    // tylko testy: teleport auta za kierownicą i ustawienie licznika bezczynności porzuconego auta
    G.teleport = (x, z, yaw) => { if (!G.drv) return false; const car = G.cars.find(c => c.id === G.drv.car); G.drv.st = DL.newCar(x, z, yaw); const b = DL.bodyPos(G.drv.st, G.drv.spec); G.drv.shown = { x: b.x, z: b.z }; G.drv.vx = 0; G.drv.vz = 0; if (car && car.free) car.free.pose = { x: x, z: z, yaw: yaw, v: 0 }; return true; };
    G.testIdle = (carId, idle) => { const c = G.cars.find(q => q.id === carId); if (c && c.free) c.free.idle = idle; };
    G.driving = () => !!G.drv;
    G.driveCar = () => G.drv ? { id: G.drv.car, x: G.drv.st.x, z: G.drv.st.z, yaw: G.drv.st.yaw, v: G.drv.st.v } : null;
    G.isFree = (carId) => { const c = G.cars.find(q => q.id === carId); return !!(c && c.free); };   // auto nie stoi na miejscu parkowania (ktoś nim jechał)
    G.freeDriver = (carId) => { const c = G.cars.find(q => q.id === carId); return c && c.free ? c.free.driver : null; };
    // cudze swobodne auto (sieć): kierowca id (albo null, gdy porzucone) i ostatnia poza; interpolacja w update
    G.setRemote = (carId, driver, pose, pass) => {
        const car = G.cars.find(q => q.id === carId); if (!car || (G.drv && G.drv.car === carId)) return;
        if (!driver && !pose) { if (car.free && car.free.remote) car.free = null; return; }
        if (!car.free) car.free = { pose: pose ? { x: pose.x, z: pose.z, yaw: pose.yaw, v: pose.v || 0 } : VL.parkedPose(carId), driver: driver, idle: 0, remote: true, target: null, tAt: 0, hp: pose && Number.isFinite(pose.hp) ? CD.cleanHp(pose.hp) : CD.HP, pass: new Array(car.spec.SEATS).fill(null) };
        car.free.remote = true; car.free.driver = driver; car.free.idle = 0; if (pose) { car.free.target = { x: pose.x, z: pose.z, yaw: pose.yaw, v: pose.v || 0 }; car.free.tAt = api.clock(); }
        if (pose && Number.isFinite(pose.hp)) car.free.hp = CD.cleanHp(pose.hp);
        if (pass) G.setPass(carId, pass); else if (!driver) car.free.pass.fill(null);
    };
    // wszystkie swobodne auta (moje, cudze i porzucone) z ostatnią znaną pozą i kierowcą (host wysyła to w migawce)
    G.freePoses = () => G.cars.filter(c => c.free).map(c => { const q = c.free.target || c.free.pose; return { car: c.id, x: +q.x.toFixed(2), z: +q.z.toFixed(2), yaw: +q.yaw.toFixed(3), v: +(q.v || 0).toFixed(2), driver: c.free.driver, pass: c.free.pass.slice(), hp: +CD.cleanHp(c.free.hp).toFixed(1) }; });
    G.freePoseOf = (who) => { const c = G.cars.find(q => q.free && q.free.driver === who); return c ? { x: c.free.pose.x, z: c.free.pose.z, v: (c.free.target || c.free.pose).v || 0 } : null; };   // poza auta, którym jedzie `who` (radiowozy: przyszpilenie)
    G.freeCarOf = (who) => { const c = G.cars.find(q => q.free && q.free.driver === who); return c ? c.id : null; };
    G.freeSpeedOf = (who) => { const c = G.cars.find(q => q.free && (q.free.driver === who || q.free.pass.includes(who))); return c ? Math.abs((c.free.target || c.free.pose).v || 0) : 0; };
    G.releaseDriver = (who) => { for (const c of G.cars) if (c.free && c.free.driver === who) { c.free.driver = null; c.free.idle = 0; c.free.pass.fill(null); if (c.free.target) { c.free.pose = Object.assign({}, c.free.target); c.free.target = null; } c.free.pose.v = 0; } };
    G.clearRemoteExcept = (ids) => { for (const c of G.cars) if (c.free && c.free.remote && !ids.has(c.id)) c.free = null; };
    // ----- pasażer (host zapisuje miejsca, goście dostają listę w migawce `fd`) -----
    G.addPass = (carId, who, k) => { const c = G.cars.find(q => q.id === carId); if (!c || !c.free || !c.free.driver || k < 0 || k >= c.spec.SEATS || c.free.pass[k]) return false; c.free.pass[k] = who; return true; };
    G.removePass = (who) => { let n = 0; for (const c of G.cars) if (c.free) for (let k = 0; k < c.free.pass.length; k++) if (c.free.pass[k] === who) { c.free.pass[k] = null; n++; } return n; };
    G.setPass = (carId, ids) => { const c = G.cars.find(q => q.id === carId); if (!c || !c.free) return; c.free.pass = new Array(c.spec.SEATS).fill(null).map((_, k) => (ids && typeof ids[k] === 'string' ? ids[k] : null)); };
    G.passCarOf = (who) => { const c = G.cars.find(q => q.free && q.free.pass.includes(who)); return c ? c.id : null; };
    G.beginPass = (carId) => {   // wołane po zatwierdzeniu miejsca (solo i host od razu, gość po migawce z moim id)
        const car = G.cars.find(c => c.id === carId); if (!car || !car.free || G.drv || G.ride || G.pass) return false; const k = car.free.pass.indexOf(api.myKey); if (k < 0) return false;
        releaseAll(); const base = car.free.target ? DL.extrapolate(car.free.target, api.clock() - (car.free.tAt || api.clock())) : car.free.pose, seat = DL.seatPos(base, car.spec, k);
        G.pass = { car: carId, k: k, shown: { x: seat.x, z: seat.z }, vx: 0, vz: 0, hold: 0 }; playerBody.position.set(seat.x, seatBodyY(DL.eyeOf(car.spec) - 0.05), seat.z); if (api.drive.onPassStart) api.drive.onPassStart(carId); return true;
    };
    G.endPass = (notify) => {   // zejście na ziemię po prawej stronie auta (notify: sam wysiadłem; false: host odebrał miejsce)
        if (!G.pass) return; const d = G.pass, car = G.cars.find(c => c.id === d.car); G.pass = null; G.lock = VL.newLock(d.car, api.clock());
        const yaw = car && car.free ? car.free.pose.yaw : 0; playerBody.position.set(d.shown.x - Math.cos(yaw) * 1.3, 1.1, d.shown.z + Math.sin(yaw) * 1.3); playerBody.velocity.set(0, 0, 0);
        if (api.drive.onPassStop) api.drive.onPassStop(d.car, !!notify);
    };
    G.passing = () => !!G.pass;
    G.passInfo = () => G.pass ? { car: G.pass.car, k: G.pass.k, x: +G.pass.shown.x.toFixed(2), z: +G.pass.shown.z.toFixed(2) } : null;
    // dymiące auta (zdrowie poniżej progu): środki dymu przy masce; dla jednej wspólnej siatki dymu poziomu
    G.smokeSources = () => G.cars.filter(c => c.free && c.m.visible && CD.smoking(c.free.hp)).map(c => { const p = c.free.target || c.free.pose; return { x: p.x + Math.sin(p.yaw) * 1.4, z: p.z + Math.cos(p.yaw) * 1.4, level: CD.smokeLevel(c.free.hp) }; });
    G.setHp = (carId, hp) => { const c = G.cars.find(q => q.id === carId); if (c && c.free) c.free.hp = CD.cleanHp(hp); };   // tylko testy
    G.hpOf = (carId) => { const c = G.cars.find(q => q.id === carId); return c && c.free ? c.free.hp : null; };
    G.playerDist = (x, z) => Math.hypot(playerBody.position.x - x, playerBody.position.z - z);   // odległość gracza od punktu (porzucone auto wraca, gdy gracz jest daleko)
    G.riding = () => !!G.ride;
    G.debug = () => ({ hps: G.cars.filter(c => c.free).map(c => [c.id, +c.free.hp.toFixed(1)]), turns: G.turns || 0, passing: G.passInfo(), pass: G.cars.filter(c => c.free && c.free.pass.some(Boolean)).map(c => [c.id, c.free.pass.slice()]), driving: !!G.drv, drive: G.drv ? { car: G.drv.car, x: +G.drv.st.x.toFixed(2), z: +G.drv.st.z.toFixed(2), yaw: +G.drv.st.yaw.toFixed(3), v: +G.drv.st.v.toFixed(2), steer: +G.drv.st.steer.toFixed(3) } : null, bumps: G.bumps, ranOver: G.ranOver, free: G.cars.filter(c => c.free).map(c => [c.id, +c.free.pose.x.toFixed(1), +c.free.pose.z.toFixed(1), c.free.driver, c.free.remote, +(c.free.target || c.free.pose).x.toFixed(2), +(c.free.target || c.free.pose).z.toFixed(2)]), riding: !!G.ride, boards: G.boards, dismounts: G.dismounts, cars: G.cars.map(c => [c.id, +c.m.position.x.toFixed(1), +c.m.position.z.toFixed(1)]), speed: G.ride ? +G.ride.pose.speed.toFixed(2) : 0 });
    G.dispose = () => { G.shards.mesh.removeFromParent(); G.shards.mesh.dispose(); for (const c of G.cars) c.m.removeFromParent(); for (const g of G.geos) g.dispose(); for (const m of G.mats) m.dispose(); };
    return G;
}
