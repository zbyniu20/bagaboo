// ==========================================
// SCARY GTA: POJAZDY NA SZYNACH (czysta logika, bez THREE). Trzy pickupy ucieczki stoją na ulicach; dotknięcie klamki zabiera gracza na stojąco na pakę i wiezie go po wyznaczonej trasie
// (graf ulic z core/cityai.js, zakręty zaokrąglone). KOMFORT VR: prędkość najwyżej 7 m/s, przyspieszenie około 2 m/s^2, przyspieszenie boczne (v^2/R) około 2 m/s^2, kamera się NIE obraca
// (przesuwa się tylko ciało gracza, a prędkość trafia do playerBody, więc działa winieta); jazdę można przerwać obiema chwytami. Pozycja zawsze liczy się z trasy i WIEKU jazdy,
// więc przez sieć idą tylko (auto, trasa, wiek, pasażer), a nie pozycje. Host trzyma flotę i waliduje start z własnego widoku głowy gracza.
// Testy: tests/logic.mjs (blok "pojazdy"), w przeglądarce tests/vehicles.mjs.
// ==========================================
import { streetGraph, nearestNode, findPath } from './cityai.js';
// Blokada ponownego wejścia: kto wysiadł z auta (kierowca, pasażer, jazda po szynach), nie wsiądzie do TEGO SAMEGO auta przez REENTER.LOCK sekund (inaczej dotyk drzwi tuż po wysiadce od razu wciągał z powrotem)
export const REENTER = { LOCK: 5 };
export const newLock = (carId, now) => ({ car: String(carId), until: (Number.isFinite(now) ? now : 0) + REENTER.LOCK });
export const enterLocked = (lock, carId, now) => !!lock && lock.car === String(carId) && Number.isFinite(now) && now < lock.until;
export const lockLeft = (lock, carId, now) => enterLocked(lock, carId, now) ? Math.ceil(lock.until - now) : 0;
export const RIDE = { VMAX: 7, ACC: 2, ALAT: 2, R: 6, DS: 0.5, BED_BACK: 1.1, BED_Y: 0.8, START_R: 3.4, HANDLE_R: 0.6, FREE_AFTER: 1.5, MAX_AGE: 120, DISMOUNT_HOLD: 0.5, EXIT_HOLD: 0.3, MIN_STOP: 12, STOP_END: 4, MAX_STOPS: 32 };
// at: gdzie stoi (przyciągane do najbliższego węzła ulicy), routes: cele (przyciągane do węzłów), nazwy po angielsku (pokazuje je napis)
export const VEHICLES = [
    { id: 'bank', name: 'Bank runner', at: [-38, -62], routes: [{ id: 'pier', name: 'To the pier', to: [0, 40] }, { id: 'marina', name: 'To the marina', to: [-38, 40] }] },
    { id: 'casino', name: 'Casino cruiser', at: [0, -62], routes: [{ id: 'plaza', name: 'To the plaza', to: [-38, 18] }, { id: 'east', name: 'To the east boulevard', to: [38, 40] }] },
    { id: 'motel', name: 'Motel mule', at: [0, -24], routes: [{ id: 'warehouse', name: 'To the warehouses', to: [38, 18] }, { id: 'north', name: 'To the north-east', to: [38, -39] }] },
    // nowe dzielnice (Faza 2B): po jednym pickupie w czterech miejscach; trasy po grafie ulic, jak dotąd (dwie różne, najwyżej 90 s jazdy)
    { id: 'oldtown', name: 'Old-town runner', at: [-38, -134], routes: [{ id: 'east', name: 'To the north-center streets', to: [114, -153] }, { id: 'south', name: 'To the old town gate', to: [-38, -1] }] },
    { id: 'uptown', name: 'Uptown cruiser', at: [76, -172], routes: [{ id: 'west', name: 'To the north-west corner', to: [-38, -191] }, { id: 'south', name: 'To the downtown towers', to: [76, -77] }] },
    { id: 'suburb', name: 'Suburb shuttle', at: [304, -96], routes: [{ id: 'north', name: 'To the north-east suburbs', to: [342, -153] }, { id: 'south', name: 'To the east boulevard', to: [304, -1] }] },
    { id: 'eastside', name: 'Eastside express', at: [266, 19.5], routes: [{ id: 'north', name: 'To the dock streets', to: [266, -77] }, { id: 'east', name: 'To the east ring road', to: [342, -1] }] },
    // druga rozbudowa: trzy kolejne pickupy (lotnisko, kampus, port kontenerowy), trasy po grafie ulic jak dotąd
    { id: 'airport', name: 'Airport shuttle', at: [418, -229], routes: [{ id: 'north', name: 'To the far runway', to: [532, -267] }, { id: 'south', name: 'To the stadium district', to: [380, -115] }] },
    { id: 'campus', name: 'Campus cruiser', at: [190, -267], routes: [{ id: 'west', name: 'To the north-west gate', to: [76, -305] }, { id: 'east', name: 'To the hospital row', to: [304, -229] }] },
    { id: 'harbor', name: 'Container carrier', at: [494, -1], routes: [{ id: 'beach', name: 'To the east beach road', to: [573, 40] }, { id: 'north', name: 'To the container yard', to: [494, -115] }] }
];
// Auta tylko do swobodnej jazdy (bez tras po szynach): stoją przy krawężnikach, każde ma rodzaj z SPECS w core/drivelogic.js (wolniejsze albo zwrotniejsze niż pickup, nigdy poza limitem komfortu RIDE).
// To osobne obiekty (nie auta z ruchu ulicznego, które są instancjami z kolizjami), więc nie ma starego pudła kolizji, które kolidowałoby z kradzionym autem.
export const FREE_CARS = [
    { id: 'hauler', name: 'Cargo hauler', kind: 'hauler', park: { x: 41, z: 12, yaw: 0 } },
    { id: 'buggy', name: 'Dune buggy', kind: 'buggy', park: { x: -20, z: 44, yaw: Math.PI / 2 } },
    { id: 'moto', name: 'Night rider', kind: 'moto', park: { x: -41, z: -6, yaw: 0 } },
    { id: 'moto2', name: 'Grave rider', kind: 'moto', park: { x: 72, z: -30, yaw: Math.PI } },
    // Cywilne auta z kabiną (kierowca siedzi, szybę trzeba wybić): sedany, sportowe, van i terenówki, rozrzucone po całym mieście (także po wschodniej dzielnicy)
    { id: 'sedan1', name: 'City sedan', kind: 'sedan', park: { x: -59.2, z: 45.1, yaw: Math.PI / 2 } },
    { id: 'sedan2', name: 'Marina sedan', kind: 'sedan', park: { x: 116.9, z: -28.1, yaw: 0 } },
    { id: 'sedan3', name: 'Old town sedan', kind: 'sedan', park: { x: -68.8, z: -68.9, yaw: 0 } },
    { id: 'sport1', name: 'Street racer', kind: 'sport', park: { x: 64.3, z: 38.4, yaw: 0 } },
    { id: 'sport2', name: 'Neon racer', kind: 'sport', park: { x: 105.7, z: 42, yaw: 0 } },
    { id: 'van1', name: 'Delivery van', kind: 'van', park: { x: -27.4, z: -37.6, yaw: Math.PI / 2 } },
    { id: 'jeep1', name: 'Harbor jeep', kind: 'jeep', park: { x: 123.1, z: 20.5, yaw: 0 } },
    { id: 'jeep2', name: 'Dock jeep', kind: 'jeep', park: { x: 150.5, z: -41.8, yaw: Math.PI / 2 } },
    // Patrolowe pickupy TYLKO dla policjantów-graczy w trybie Policja kontra złodzieje (rola `cop` w fazie `run`; host sprawdza rolę przy kradzieży i wsiadaniu, a po końcu rundy zwalnia kierowcę i pasażerów)
    { id: 'patrol1', name: 'Patrol pickup', kind: 'patrol', police: true, park: { x: -6, z: 46, yaw: 0 } },
    { id: 'patrol2', name: 'Patrol pickup', kind: 'patrol', police: true, park: { x: 8, z: 46, yaw: 0 } },
    // NOWE DZIELNICE (Faza 2B): 34 aut przy krawężnikach ulic poza dawnym miastem (rozrzucone co najmniej 38 m od siebie, po ok. 6-11 w każdej części mapy), pięć nowych rodzajów (taxi, coupe, truck, cross, quad) i warianty starych.
    // Miejsca wyliczono z układu ulic (środek odcinka między skrzyżowaniami, 5 m od osi); `parkingProblems()` w core/drivelogic.js pilnuje, że żadne nie stoi w bryle ani przy obiektach świata i że da się z niego wyjechać.
    { id: 'taxi1', name: 'Yellow cab', kind: 'taxi', park: { x: 323, z: -196, yaw: 1.5708 } },
    { id: 'coupe1', name: 'Midnight coupe', kind: 'coupe', park: { x: 337, z: 19.5, yaw: 0 } },
    { id: 'truck1', name: 'Box truck', kind: 'truck', park: { x: 57, z: -196, yaw: 1.5708 } },
    { id: 'cross1', name: 'Dirt bike', kind: 'cross', park: { x: 185, z: -172, yaw: 0 } },
    { id: 'sedan4', name: 'Suburban sedan', kind: 'sedan', park: { x: 285, z: -82, yaw: 1.5708 } },
    { id: 'quad1', name: 'Quad bike', kind: 'quad', park: { x: -43, z: -172, yaw: 0 } },
    { id: 'jeep3', name: 'Dune jeep', kind: 'jeep', park: { x: 223, z: 19.5, yaw: 0 } },
    { id: 'taxi2', name: 'Yellow cab', kind: 'taxi', park: { x: 19, z: -110, yaw: -1.5708 } },
    { id: 'coupe2', name: 'Midnight coupe', kind: 'coupe', park: { x: 109, z: -134, yaw: 0 } },
    { id: 'van2', name: 'City van', kind: 'van', park: { x: 209, z: -82, yaw: 1.5708 } },
    { id: 'cross2', name: 'Dirt bike', kind: 'cross', park: { x: 261, z: -172, yaw: 0 } },
    { id: 'sedan5', name: 'Suburban sedan', kind: 'sedan', park: { x: 337, z: -134, yaw: 0 } },
    { id: 'quad2', name: 'Quad bike', kind: 'quad', park: { x: 247, z: -34, yaw: -1.5708 } },
    { id: 'taxi3', name: 'Yellow cab', kind: 'taxi', park: { x: 337, z: -58, yaw: 0 } },
    { id: 'buggy2', name: 'Beach buggy', kind: 'buggy', park: { x: 133, z: -196, yaw: 1.5708 } },
    { id: 'coupe3', name: 'Midnight coupe', kind: 'coupe', park: { x: 285, z: 35, yaw: 1.5708 } },
    { id: 'truck2', name: 'Box truck', kind: 'truck', park: { x: 95, z: -82, yaw: 1.5708 } },
    { id: 'jeep4', name: 'Dune jeep', kind: 'jeep', park: { x: 147, z: -96, yaw: 0 } },
    { id: 'cross3', name: 'Dirt bike', kind: 'cross', park: { x: 223, z: -134, yaw: 0 } },
    { id: 'sport3', name: 'Night racer', kind: 'sport', park: { x: 299, z: -20, yaw: 0 } },
    { id: 'quad3', name: 'Quad bike', kind: 'quad', park: { x: 171, z: 4, yaw: -1.5708 } },
    { id: 'taxi4', name: 'Yellow cab', kind: 'taxi', park: { x: 19, z: -158, yaw: 1.5708 } },
    { id: 'sedan6', name: 'Suburban sedan', kind: 'sedan', park: { x: -19, z: -82, yaw: 1.5708 } },
    { id: 'coupe4', name: 'Midnight coupe', kind: 'coupe', park: { x: 347, z: -20, yaw: 3.1416 } },
    { id: 'van3', name: 'City van', kind: 'van', park: { x: 95, z: -186, yaw: -1.5708 } },
    { id: 'cross4', name: 'Dirt bike', kind: 'cross', park: { x: 57, z: -148, yaw: -1.5708 } },
    { id: 'quad4', name: 'Quad bike', kind: 'quad', park: { x: 147, z: -134, yaw: 0 } },
    { id: 'jeep5', name: 'Dune jeep', kind: 'jeep', park: { x: 185, z: -134, yaw: 0 } },
    { id: 'taxi5', name: 'Yellow cab', kind: 'taxi', park: { x: 223, z: -172, yaw: 0 } },
    { id: 'sport4', name: 'Night racer', kind: 'sport', park: { x: 261, z: -134, yaw: 0 } },
    { id: 'truck3', name: 'Box truck', kind: 'truck', park: { x: 299, z: -134, yaw: 0 } },
    { id: 'buggy3', name: 'Beach buggy', kind: 'buggy', park: { x: 337, z: -96, yaw: 0 } },
    { id: 'coupe5', name: 'Midnight coupe', kind: 'coupe', park: { x: 19, z: -196, yaw: 1.5708 } },
    { id: 'sedan7', name: 'Suburban sedan', kind: 'sedan', park: { x: -19, z: -120, yaw: 1.5708 } },
    // DRUGA ROZBUDOWA: 46 aut przy krawężnikach ulic we wschodnich kolumnach (12-16) i północnych wierszach (7-9), wybranych zachłannie najdalej od siebie i od dawnych aut; `parkingProblems()` pilnuje tych samych zasad co wyżej.
    { id: 'taxi11', name: 'Yellow cab', kind: 'taxi', park: { x: 552.5, z: -310, yaw: 1.5708 } },
    { id: 'coupe11', name: 'Midnight coupe', kind: 'coupe', park: { x: 552.5, z: -82, yaw: 1.5708 } },
    { id: 'truck11', name: 'Box truck', kind: 'truck', park: { x: 233, z: -323.5, yaw: 0 } },
    { id: 'cross11', name: 'Dirt bike', kind: 'cross', park: { x: -43, z: -323.5, yaw: 0 } },
    { id: 'sedan11', name: 'Suburban sedan', kind: 'sedan', park: { x: 413, z: -323.5, yaw: 0 } },
    { id: 'quad11', name: 'Quad bike', kind: 'quad', park: { x: 475, z: -196, yaw: 1.5708 } },
    { id: 'jeep11', name: 'Dune jeep', kind: 'jeep', park: { x: 109, z: -323.5, yaw: 0 } },
    { id: 'van11', name: 'City van', kind: 'van', park: { x: 475, z: 4, yaw: 1.5708 } },
    { id: 'buggy11', name: 'Beach buggy', kind: 'buggy', park: { x: 451, z: -96, yaw: 0 } },
    { id: 'sport11', name: 'Night racer', kind: 'sport', park: { x: 323, z: -300, yaw: 1.5708 } },
    { id: 'moto11', name: 'Grave rider', kind: 'moto', park: { x: 399, z: -234, yaw: 1.5708 } },
    { id: 'cross12', name: 'Dirt bike', kind: 'cross', park: { x: 33, z: -286, yaw: 0 } },
    { id: 'taxi12', name: 'Yellow cab', kind: 'taxi', park: { x: 552.5, z: -224, yaw: 1.5708 } },
    { id: 'coupe12', name: 'Midnight coupe', kind: 'coupe', park: { x: 171, z: -272, yaw: 1.5708 } },
    { id: 'truck12', name: 'Box truck', kind: 'truck', park: { x: 552.5, z: 4, yaw: 1.5708 } },
    { id: 'cross13', name: 'Dirt bike', kind: 'cross', park: { x: 475, z: -272, yaw: 1.5708 } },
    { id: 'sedan12', name: 'Suburban sedan', kind: 'sedan', park: { x: 261, z: -248, yaw: 0 } },
    { id: 'quad12', name: 'Quad bike', kind: 'quad', park: { x: -43, z: -248, yaw: 0 } },
    { id: 'jeep12', name: 'Dune jeep', kind: 'jeep', park: { x: 552.5, z: -158, yaw: 1.5708 } },
    { id: 'van12', name: 'City van', kind: 'van', park: { x: 413, z: -20, yaw: 0 } },
    { id: 'buggy12', name: 'Beach buggy', kind: 'buggy', park: { x: 413, z: -172, yaw: 0 } },
    { id: 'sport12', name: 'Night racer', kind: 'sport', park: { x: 95, z: -262, yaw: 1.5708 } },
    { id: 'moto12', name: 'Grave rider', kind: 'moto', park: { x: 513, z: -120, yaw: 1.5708 } },
    { id: 'cross14', name: 'Dirt bike', kind: 'cross', park: { x: 513, z: -44, yaw: 1.5708 } },
    { id: 'taxi13', name: 'Yellow cab', kind: 'taxi', park: { x: 337, z: -248, yaw: 0 } },
    { id: 'coupe13', name: 'Midnight coupe', kind: 'coupe', park: { x: 209, z: -234, yaw: 1.5708 } },
    { id: 'truck13', name: 'Box truck', kind: 'truck', park: { x: 375, z: -286, yaw: 0 } },
    { id: 'cross15', name: 'Dirt bike', kind: 'cross', park: { x: 489, z: -323.5, yaw: 0 } },
    { id: 'sedan13', name: 'Suburban sedan', kind: 'sedan', park: { x: 185, z: -323.5, yaw: 0 } },
    { id: 'quad13', name: 'Quad bike', kind: 'quad', park: { x: 475, z: -148, yaw: 1.5708 } },
    { id: 'jeep13', name: 'Dune jeep', kind: 'jeep', park: { x: 513, z: -234, yaw: 1.5708 } },
    { id: 'van13', name: 'City van', kind: 'van', park: { x: 423, z: -134, yaw: 0 } },
    { id: 'buggy13', name: 'Beach buggy', kind: 'buggy', park: { x: 271, z: -286, yaw: 0 } },
    { id: 'sport13', name: 'Night racer', kind: 'sport', park: { x: 437, z: -262, yaw: 1.5708 } },
    { id: 'moto13', name: 'Grave rider', kind: 'moto', park: { x: 513, z: -186, yaw: 1.5708 } },
    { id: 'cross16', name: 'Dirt bike', kind: 'cross', park: { x: 223, z: -286, yaw: 0 } },
    { id: 'taxi14', name: 'Yellow cab', kind: 'taxi', park: { x: 437, z: -224, yaw: 1.5708 } },
    { id: 'coupe14', name: 'Midnight coupe', kind: 'coupe', park: { x: 475, z: -44, yaw: 1.5708 } },
    { id: 'truck14', name: 'Box truck', kind: 'truck', park: { x: 513, z: -6, yaw: 1.5708 } },
    { id: 'cross17', name: 'Dirt bike', kind: 'cross', park: { x: 513, z: -82, yaw: 1.5708 } },
    { id: 'sedan14', name: 'Suburban sedan', kind: 'sedan', park: { x: 133, z: -262, yaw: 1.5708 } },
    { id: 'quad14', name: 'Quad bike', kind: 'quad', park: { x: 413, z: -58, yaw: 0 } },
    { id: 'jeep14', name: 'Dune jeep', kind: 'jeep', park: { x: -5, z: -248, yaw: 0 } },
    { id: 'van14', name: 'City van', kind: 'van', park: { x: 299, z: -248, yaw: 0 } },
    { id: 'buggy14', name: 'Beach buggy', kind: 'buggy', park: { x: 513, z: -272, yaw: 1.5708 } },
    { id: 'sport14', name: 'Night racer', kind: 'sport', park: { x: 552.5, z: -34, yaw: 1.5708 } }
];
// Auta rysowane są tylko w zasięgu (CAR_VIS.SHOW m od gracza, z histerezą CAR_VIS.HIDE), a dotyk drzwi, szyby i miejsc sprawdza się tylko w CAR_VIS.TOUCH m: ponad 50 aut w scenie nie kosztuje wywołań rysowania ani pętli dłoni.
export const CAR_VIS = { SHOW: 110, HIDE: 120, TOUCH: 14 };
export const carVisible = (d, was) => Number.isFinite(d) && d < (was ? CAR_VIS.HIDE : CAR_VIS.SHOW);
export const carTouchable = (d) => Number.isFinite(d) && d < CAR_VIS.TOUCH;
export const isPolice = (carId) => { const f = FREE_CARS.find(v => v.id === carId); return !!(f && f.police); };
export const kindOf = (carId) => { const f = FREE_CARS.find(v => v.id === carId); return f ? f.kind : 'pickup'; };
export const isCar = (carId) => typeof carId === 'string' && (VEHICLES.some(v => v.id === carId) || FREE_CARS.some(v => v.id === carId));
export const carName = (carId) => { const v = VEHICLES.find(q => q.id === carId) || FREE_CARS.find(q => q.id === carId); return v ? v.name : 'car'; };
export const allCarIds = () => VEHICLES.map(v => v.id).concat(FREE_CARS.map(v => v.id));
let G = null; const graph = () => G || (G = streetGraph());
const cache = {};
const vById = (id) => VEHICLES.find(v => v.id === id) || null;
export const routeOf = (carId, routeId) => { const v = vById(carId); return v ? (v.routes.find(r => r.id === routeId) || null) : null; };
export function startNode(carId) { const v = vById(carId); return v ? nearestNode(graph(), v.at[0], v.at[1]) : -1; }
export function startPoint(carId) { const n = startNode(carId); return n < 0 ? null : { x: graph().nodes[n].x, z: graph().nodes[n].z }; }
// Zaokrąglenie łamanej: przy każdym zakręcie łuk (krzywa Béziera) o promieniu do r
export function roundCorners(pts, r) {
    if (pts.length < 3) return pts.slice();
    const out = [pts[0]];
    for (let i = 1; i < pts.length - 1; i++) {
        const A = pts[i - 1], B = pts[i], C = pts[i + 1], ab = Math.hypot(B.x - A.x, B.z - A.z), bc = Math.hypot(C.x - B.x, C.z - B.z);
        if (ab < 1e-6 || bc < 1e-6) continue;
        const ux = (B.x - A.x) / ab, uz = (B.z - A.z) / ab, wx = (C.x - B.x) / bc, wz = (C.z - B.z) / bc;
        if (Math.abs(ux * wz - uz * wx) < 1e-3 && ux * wx + uz * wz > 0) { out.push(B); continue; }   // prosto
        const d = Math.min(r, ab / 2, bc / 2), P1 = { x: B.x - ux * d, z: B.z - uz * d }, P2 = { x: B.x + wx * d, z: B.z + wz * d };
        for (let k = 0; k <= 8; k++) { const t = k / 8, a = (1 - t) * (1 - t), b = 2 * (1 - t) * t, c = t * t; out.push({ x: a * P1.x + b * B.x + c * P2.x, z: a * P1.z + b * B.z + c * P2.z }); }
    }
    out.push(pts[pts.length - 1]);
    return out;
}
// Wielokąt trasy (zaokrąglony) ze skumulowaną długością i ścieżką węzłów grafu; null, gdy trasy nie ma
const polyCache = {};
function polyOf(carId, routeId) {
    const key = carId + ':' + routeId; if (polyCache[key] !== undefined) return polyCache[key];
    const rt = routeOf(carId, routeId); if (!rt) return (polyCache[key] = null);
    const g = graph(), a = startNode(carId), b = nearestNode(g, rt.to[0], rt.to[1]), path = findPath(g, a, b);
    if (!path || path.length < 2) return (polyCache[key] = null);
    const poly = roundCorners(path.map(i => ({ x: g.nodes[i].x, z: g.nodes[i].z })), RIDE.R), cum = [0];
    for (let i = 1; i < poly.length; i++) cum.push(cum[i - 1] + Math.hypot(poly[i].x - poly[i - 1].x, poly[i].z - poly[i - 1].z));
    return (polyCache[key] = { path: path, poly: poly, cum: cum, name: rt.name });
}
// Odległość wzdłuż jazdy (m od startu) do węzła ulicy leżącego na trasie (najbliższy punkt zaokrąglonego wielokąta); -1, gdy węzeł nie leży na trasie
export function nodeDistance(carId, routeId, node) {
    const P = polyOf(carId, routeId); if (!P || !P.path.includes(node)) return -1;
    const nd = graph().nodes[node]; let bi = 0, bd = 1e9; P.poly.forEach((q, i) => { const d = Math.hypot(q.x - nd.x, q.z - nd.z); if (d < bd) { bd = d; bi = i; } });
    return P.cum[bi];
}
// Stop jazdy (barykada): liczba całkowita metrów od startu albo 0 (brak); poza [MIN_STOP, długość - STOP_END] też 0
export function cleanStop(carId, routeId, v) {
    const P = polyOf(carId, routeId); if (!P || typeof v !== 'number' || !Number.isFinite(v)) return 0;
    const r = Math.round(v); return r >= RIDE.MIN_STOP && r <= P.cum[P.cum.length - 1] - RIDE.STOP_END ? r : 0;
}
// Jazda: próbki co RIDE.DS metrów z prędkością (limit krzywizny, potem przyspieszenia w przód i w tył) i czasem dojazdu; null, gdy trasy nie ma.
// stop > 0: jazda urywa się po `stop` metrach (przed barykadą) i tam hamuje do 0,4 m/s najwyżej z przyspieszeniem RIDE.ACC (klucz pamięci podręcznej ma stop zaokrąglony do 1 m)
const stopKeys = [];
export function buildRide(carId, routeId, stop) {
    const st = stop ? cleanStop(carId, routeId, stop) : 0, key = carId + ':' + routeId + (st ? ':' + st : ''); if (cache[key] !== undefined) return cache[key];
    const P = polyOf(carId, routeId); if (!P) return (cache[key] = null);
    const poly = P.poly, cum = P.cum, len0 = cum[cum.length - 1], n0 = Math.max(2, Math.ceil(len0 / RIDE.DS)), ds = len0 / n0, pts = []; let j = 0;
    const n = st ? Math.max(2, Math.min(n0, Math.round(st / ds))) : n0;
    for (let k = 0; k <= n; k++) { const s = k * ds; while (j < poly.length - 2 && cum[j + 1] < s) j++; const seg = cum[j + 1] - cum[j], f = seg > 1e-9 ? (s - cum[j]) / seg : 0; pts.push({ x: poly[j].x + (poly[j + 1].x - poly[j].x) * f, z: poly[j].z + (poly[j + 1].z - poly[j].z) * f }); }
    const len = n * ds;
    const vmax = pts.map((p, i) => {
        const Pp = pts[Math.max(0, i - 1)], Q = pts[Math.min(n, i + 1)], ab = Math.hypot(p.x - Pp.x, p.z - Pp.z), bc = Math.hypot(Q.x - p.x, Q.z - p.z), ca = Math.hypot(Q.x - Pp.x, Q.z - Pp.z), cr = Math.abs((p.x - Pp.x) * (Q.z - Pp.z) - (p.z - Pp.z) * (Q.x - Pp.x));
        const R = cr < 1e-6 ? 1e9 : ab * bc * ca / (2 * cr); return Math.min(RIDE.VMAX, Math.sqrt(RIDE.ALAT * Math.max(R, 0.1)));
    });
    const v = vmax.slice(); v[0] = 0.4; v[n] = 0.4;
    for (let i = 1; i <= n; i++) v[i] = Math.min(v[i], Math.sqrt(v[i - 1] * v[i - 1] + 2 * RIDE.ACC * ds));
    for (let i = n - 1; i >= 0; i--) v[i] = Math.min(v[i], Math.sqrt(v[i + 1] * v[i + 1] + 2 * RIDE.ACC * ds));
    const t = [0]; for (let i = 1; i <= n; i++) t.push(t[i - 1] + ds / ((v[i - 1] + v[i]) / 2));
    if (st) { stopKeys.push(key); while (stopKeys.length > RIDE.MAX_STOPS) delete cache[stopKeys.shift()]; }
    return (cache[key] = { car: carId, route: routeId, pts: pts, v: v, t: t, len: len, T: t[n], ds: ds, name: P.name, stop: st });
}
// Jazda wpisu floty: JEDYNE miejsce, które zna stop z floty (host, goście i rysowanie liczą pozycję tym samym wywołaniem)
export const rideFor = (e) => e ? buildRide(e.id, e.route, e.stop || 0) : null;
// Pozycja i kierunek jazdy w chwili `age` (s od startu): { x, z, yaw, speed, done }
export function posAt(ride, age) {
    const n = ride.pts.length - 1, a = Math.max(0, Math.min(ride.T, Number.isFinite(age) ? age : 0));
    let lo = 0, hi = n; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (ride.t[m] <= a) lo = m; else hi = m; }
    const seg = ride.t[hi] - ride.t[lo], f = seg > 1e-9 ? (a - ride.t[lo]) / seg : 0, p = ride.pts[lo], q = ride.pts[hi];
    const x = p.x + (q.x - p.x) * f, z = p.z + (q.z - p.z) * f, speed = ride.v[lo] + (ride.v[hi] - ride.v[lo]) * f;
    const k = Math.min(n, hi + 3), kk = Math.max(0, lo - 0), dx = ride.pts[k].x - ride.pts[kk].x, dz = ride.pts[k].z - ride.pts[kk].z;
    return { x: x, z: z, yaw: Math.atan2(dx, dz), speed: speed, done: a >= ride.T };
}
// Granice jazdy (do testów komfortu): największa prędkość, przyspieszenie i przyspieszenie boczne
export function rideStats(ride) {
    let vmax = 0, amax = 0, lat = 0;
    for (let i = 0; i < ride.pts.length; i++) { vmax = Math.max(vmax, ride.v[i]); if (i > 0) { const dt = ride.t[i] - ride.t[i - 1]; amax = Math.max(amax, Math.abs(ride.v[i] - ride.v[i - 1]) / dt); } }
    for (let i = 1; i < ride.pts.length - 1; i++) { const p = ride.pts[i - 1], q = ride.pts[i], r = ride.pts[i + 1], a1 = Math.atan2(q.x - p.x, q.z - p.z), a2 = Math.atan2(r.x - q.x, r.z - q.z); let da = a2 - a1; da = Math.atan2(Math.sin(da), Math.cos(da)); lat = Math.max(lat, ride.v[i] * ride.v[i] * Math.abs(da) / ride.ds); }
    return { vmax: vmax, amax: amax, lat: lat };
}
// Postój: pozycja i kierunek z początku trasy 0; klamki z obu boków (trasa 0 z lewej, trasa 1 z prawej)
// Garaż właściciela (core/gtahome.js): lokalne nadpisanie miejsca parkowania auta z FREE_CARS ({ x, z, yaw } albo null); `returnStep` oddaje wtedy auto do garażu zamiast na dawny parking
const PARK_OVR = /** @type {Record<string, {x:number,z:number,yaw:number}>} */ ({});
export function setParkOverride(carId, pose) { if (typeof carId !== 'string' || !FREE_CARS.some(v => v.id === carId)) return; if (pose && Number.isFinite(pose.x) && Number.isFinite(pose.z) && Number.isFinite(pose.yaw)) PARK_OVR[carId] = { x: pose.x, z: pose.z, yaw: pose.yaw }; else delete PARK_OVR[carId]; }
export const clearParkOverrides = () => { for (const k of Object.keys(PARK_OVR)) delete PARK_OVR[k]; };
export function parkedPose(carId) { if (PARK_OVR[carId]) return Object.assign({}, PARK_OVR[carId]); const fc = FREE_CARS.find(v => v.id === carId); if (fc) return { x: fc.park.x, z: fc.park.z, yaw: fc.park.yaw }; const r = buildRide(carId, VEHICLES.find(v => v.id === carId).routes[0].id), p = startPoint(carId); return { x: p.x, z: p.z, yaw: posAt(r, 0.01).yaw }; }
export function handlePoints(carId) {
    const pp = parkedPose(carId), sx = Math.cos(pp.yaw), sz = -Math.sin(pp.yaw);   // wektor w prawo od kierunku jazdy
    return [{ route: 0, x: pp.x - sx * 1.1, y: 1.0, z: pp.z - sz * 1.1 }, { route: 1, x: pp.x + sx * 1.1, y: 1.0, z: pp.z + sz * 1.1 }];
}
// ----- flota (host trzyma stan, goście odtwarzają migawkę) -----
export const newFleet = () => VEHICLES.map(v => ({ id: v.id, occ: null, route: '', t0: 0, stop: 0 }));
const freeCar = (c) => ({ id: c.id, occ: null, route: '', t0: 0, stop: 0 });
// Start jazdy: auto istnieje i jest wolne, trasa istnieje, pasażer nie jedzie już innym, głowa gracza blisko auta (dist w m)
export function startDrive(fleet, carId, routeId, who, now, dist, stop) {
    const car = fleet.find(c => c.id === carId);
    if (!car || !buildRide(carId, routeId)) return { fleet: fleet, ok: false, reason: 'unknown' };
    if (car.occ) return { fleet: fleet, ok: false, reason: 'taken' };
    if (fleet.some(c => c.occ === who)) return { fleet: fleet, ok: false, reason: 'busy' };
    if (!Number.isFinite(dist) || dist > RIDE.START_R) return { fleet: fleet, ok: false, reason: 'far' };
    return { fleet: fleet.map(c => c === car ? { id: c.id, occ: who, route: routeId, t0: now, stop: cleanStop(carId, routeId, stop) } : c), ok: true, reason: '' };
}
export const endDriveBy = (fleet, who) => fleet.map(c => c.occ === who ? freeCar(c) : c);
// Krok: wolnimy auta po dojeździe (z zapasem) i gdy pasażera nie ma (wyszedł z poziomu, rozłączył się); present: zbiór identyfikatorów
export function fleetStep(fleet, now, present) {
    return fleet.map(c => { if (!c.occ) return c; const r = rideFor(c); return (!r || now - c.t0 > r.T + RIDE.FREE_AFTER || !present.has(c.occ)) ? freeCar(c) : c; });
}
export const fleetSnap = (fleet, now) => fleet.filter(c => c.occ).map(c => [c.id, c.route, +(now - c.t0).toFixed(2), c.occ, c.stop || 0]);
const tidy = (id) => { const s = typeof id === 'string' ? id.replace(/[^\w:.-]/g, '').slice(0, 48) : ''; return s || null; };
// Migawka z sieci: tylko znane auta i trasy, wiek 0..MAX_AGE, najwyżej jeden wpis na auto
export function cleanVehicles(a) {
    if (!Array.isArray(a)) return [];
    const out = [], seen = new Set();
    for (const e of a.slice(0, VEHICLES.length)) {
        if (!Array.isArray(e) || typeof e[0] !== 'string' || typeof e[1] !== 'string' || seen.has(e[0]) || !routeOf(e[0], e[1]) || typeof e[2] !== 'number' || !Number.isFinite(e[2])) continue;
        const occ = tidy(e[3]); if (!occ) continue; seen.add(e[0]);
        out.push({ car: e[0], route: e[1], age: Math.max(0, Math.min(RIDE.MAX_AGE, e[2])), occ: occ, stop: cleanStop(e[0], e[1], e[4]) });
    }
    return out;
}
// Żądanie gościa: { car, route } tylko ze znanych identyfikatorów
export function cleanDrive(m) { if (!m || typeof m !== 'object') return null; if (m.route === 'drive' && isCar(m.car)) return { car: m.car, route: 'drive' }; if (!routeOf(m.car, m.route)) return null; return { car: m.car, route: m.route }; }   // route 'drive' = swobodna jazda (kradzież auta, core/drivelogic.js)
// Poprawność tras (do testów): węzły startu i celów istnieją, trasy mają długość, nigdy nie wchodzą w budynki (z marginesem), prędkości w granicach
export function vehicleProblems(buildings) {
    const bad = [], ids = new Set();
    for (const v of VEHICLES) {
        if (ids.has(v.id)) bad.push('duplicate car ' + v.id); ids.add(v.id);
        const sp = startPoint(v.id); if (!sp || Math.hypot(sp.x - v.at[0], sp.z - v.at[1]) > 6) bad.push(v.id + ': the start is far from the street');
        if (new Set(v.routes.map(r => r.id)).size !== v.routes.length || v.routes.length < 2) bad.push(v.id + ': needs two distinct routes');
        for (const r of v.routes) {
            const ride = buildRide(v.id, r.id); if (!ride) { bad.push(v.id + '/' + r.id + ': no route'); continue; }
            if (ride.len < 30 || ride.T > 90) bad.push(v.id + '/' + r.id + ': bad length or time');
            const st = rideStats(ride); if (st.vmax > RIDE.VMAX + 1e-6 || st.amax > RIDE.ACC * 1.25 || st.lat > RIDE.ALAT * 1.6) bad.push(v.id + '/' + r.id + ': violates the comfort limits ' + JSON.stringify(st));
            for (const p of ride.pts) if (buildings.some(b => p.x > b.x0 - 1.2 && p.x < b.x1 + 1.2 && p.z > b.z0 - 1.2 && p.z < b.z1 + 1.2)) { bad.push(v.id + '/' + r.id + ': the route goes through a building'); break; }
            const end = ride.pts[ride.pts.length - 1]; if (Math.hypot(end.x - r.to[0], end.z - r.to[1]) > 6) bad.push(v.id + '/' + r.id + ': the destination is far from its target');
        }
    }
    return bad;
}
