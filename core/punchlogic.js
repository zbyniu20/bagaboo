// ==========================================
// UDERZENIA PIĘŚCIĄ (czysta logika, bez THREE; testy: tests/logic.mjs, blok "punch"). Używają jej: wybijanie szyby auta w Scary GTA (core/vehicles.js) i uderzanie przechodniów (core/gtacrowdfx.js).
// Śledzenie dłoni liczy prędkość z różnic pozycji między klatkami (VR: dwie dłonie; komputer: klawisz H daje jedno "wirtualne" uderzenie przed kamerą). Uderzenie to dłoń szybsza niż `SPEED`
// w zasięgu celu; po uderzeniu dłoń ma odnowienie `COOLDOWN`, żeby jedno machnięcie nie liczyło się kilka razy. Wszystko lokalne i wizualne: nic nie idzie przez sieć.
// ==========================================
export const PUNCH = { SPEED: 2.2, MAX_SPEED: 14, JUMP: 1.5, COOLDOWN: 0.45, PED_R: 0.55, PED_Y0: 0.3, PED_Y1: 1.95, DESK_SPEED: 5, DESK_REACH: 0.95, DESK_Y: 1.25, MAX_DT: 0.1 };
const fin = (n) => typeof n === 'number' && Number.isFinite(n);
const pt = (a) => Array.isArray(a) && a.length === 3 && a.every(fin) ? a : null;
export const newTracker = () => ({ prev: [], cd: [0, 0, 0, 0] });
// Krok śledzenia: points = [[x,y,z], ...] (najwyżej 4 dłonie), dt w s. Zwraca { st, hands: [{ i, p, v, speed }] }.
// Skok pozycji większy niż JUMP w jednej klatce (teleport, zmiana poziomu, wejście do auta) nie liczy się jako uderzenie.
export function trackStep(st, points, dt) {
    const d = fin(dt) ? Math.min(Math.max(dt, 0.004), PUNCH.MAX_DT) : 1 / 72, list = Array.isArray(points) ? points.slice(0, 4) : [], hands = [], prev = [], cd = (st && st.cd ? st.cd : [0, 0, 0, 0]).map(c => Math.max(0, c - d));
    for (let i = 0; i < list.length; i++) {
        const p = pt(list[i]); if (!p) { prev.push(null); continue; }
        const q = st && st.prev ? st.prev[i] : null; let v = [0, 0, 0], speed = 0;
        if (q) { const dx = p[0] - q[0], dy = p[1] - q[1], dz = p[2] - q[2], dist = Math.hypot(dx, dy, dz); if (dist <= PUNCH.JUMP) { v = [dx / d, dy / d, dz / d]; speed = Math.min(PUNCH.MAX_SPEED, dist / d); const k = speed / Math.max(1e-9, Math.hypot(v[0], v[1], v[2])); v = v.map(c => c * k); } }
        prev.push(p); hands.push({ i: i, p: p, v: v, speed: speed });
    }
    return { st: { prev: prev, cd: cd }, hands: hands };
}
export const isPunch = (h) => !!h && fin(h.speed) && h.speed >= PUNCH.SPEED;
// Czy dłoń h może teraz uderzyć (odnowienie) i zużywa je
export function usePunch(st, i) { if (!st || !st.cd || st.cd[i] > 0) return false; st.cd[i] = PUNCH.COOLDOWN; return true; }
// Punkt wirtualnego uderzenia z komputera: przed kamerą na wysokości klatki piersiowej, prędkość w stronę patrzenia
export function deskPunch(cam, dir) {
    const c = pt(cam), d = Array.isArray(dir) && dir.length >= 2 ? dir : null; if (!c || !d || !fin(d[0]) || !fin(d[1])) return null;
    const l = Math.hypot(d[0], d[1]); if (l < 1e-6) return null; const fx = d[0] / l, fz = d[1] / l;
    return { i: 3, p: [c[0] + fx * PUNCH.DESK_REACH, PUNCH.DESK_Y, c[2] + fz * PUNCH.DESK_REACH], v: [fx * PUNCH.DESK_SPEED, 0, fz * PUNCH.DESK_SPEED], speed: PUNCH.DESK_SPEED };
}
// Trafienie dłonią w punkt (szyba): odległość 3D w zasięgu r i uderzenie
export const hitsPoint = (h, x, y, z, r) => isPunch(h) && Math.hypot(h.p[0] - x, h.p[1] - y, h.p[2] - z) <= r;
// Trafienie w przechodnia (walec): odległość pozioma od środka w PED_R, wysokość dłoni w PED_Y0..PED_Y1
export const hitsPed = (h, ped) => isPunch(h) && !!ped && fin(ped.x) && fin(ped.z) && Math.hypot(h.p[0] - ped.x, h.p[2] - ped.z) <= PUNCH.PED_R && h.p[1] >= PUNCH.PED_Y0 && h.p[1] <= PUNCH.PED_Y1;
// Kierunek upadku po uderzeniu: poziomy kierunek ruchu dłoni (yaw = atan2(vx, vz)); gdy dłoń prawie stoi, od dłoni w stronę przechodnia
export function knockYaw(h, ped) {
    if (h && Math.hypot(h.v[0], h.v[2]) > 0.3) return Math.atan2(h.v[0], h.v[2]);
    return ped && h ? Math.atan2(ped.x - h.p[0], ped.z - h.p[2]) : 0;
}
