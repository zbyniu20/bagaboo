// ==========================================
// LAB (id 'biolab'): czysta logika poziomu (bez THREE).
// Opuszczone laboratorium-serwerownia na trzech piętrach (podłogi 0, 5 i 10 m, kompleks 26 x 26 m): parter (recepcja i hala serwerów), piętro 1 (zbiorniki
// i biura), piętro 2 (stanowiska kontrolne i rdzeń serwerowy). Między piętrami: SCHODY (parter -> piętro 1, zachodnia ściana) i DRABINY (wschodni szyb, parter ->
// piętro 1 -> piętro 2). Trzy karty dostępu (po jednej na piętrze) otwierają bramę wyjścia na parterze (drzwi z napisem EXIT).
// Cała bryła poziomu to lista prostopadłościanów (solids()): z niej buduje się 3D (levels/biolab.js) i na niej testy sprawdzają osiągalność i kolizje.
// Potwór (Okaz) nie ma nawigacji po przestrzeni: chodzi po GRAFIE węzłów (NODES/EDGES; po schodach i drabinach wolniej), a jego percepcja
// (perceive) to oddech z bliska, światło latarki, bieg, upadek i głos z mikrofonu. Wszystkie prędkości są bazą * PACE i potwór jest zawsze wolniejszy od biegu gracza.
// ==========================================
export const PACE = 1.15;   // = PACE z core/config.js (test w tests/modes/biolab.mjs pilnuje zgodności)
export const GEOM = { HW: 13, OUT: 14, WT: 0.4, FLOORS: [0, 5, 10], SLAB: 0.5, CLEAR: 4.5, TOP: 15.5, BOTTOM: -1 };
const FL = GEOM.FLOORS;
const box = (k, x0, x1, y0, y1, z0, z1) => ({ k: k, x0: x0, x1: x1, y0: y0, y1: y1, z0: z0, z1: z1 });

// ---------- SCHODY, DRABINA, OTWORY W STROPACH ----------
export const STAIR = { x0: -13, x1: -11, z0: -12, run: 0.5, rise: 0.25, n: 20 };   // z 0 -> piętro 1: stopień i zajmuje z od z0 + run * i, wierzch na rise * (i + 1)
export const LADDER = { x: 12.78, z: 8.5, width: 1.3, foot: 12.0, bottom: 0.8, step: 0.8 };   // szczeble na wschodniej ścianie (x = 13), od parteru do piętra 2
export const HOLES = {
    1: [{ x0: -13, x1: -11, z0: -7.5, z1: -2 }, { x0: 11.3, x1: 13, z0: 7.6, z1: 9.4 }],   // piętro 1: nad schodami i nad drabiną
    2: [{ x0: 11.3, x1: 13, z0: 7.6, z1: 9.4 }]                                              // piętro 2: nad drabiną
};
// Płyta stropu (x i z od -14 do 14) z otworami: siatka z punktów podziału, komórki poza otworami scalane w poziome pasy
export function slabRects(holes) {
    const O = GEOM.OUT, xs = [-O, O], zs = [-O, O];
    for (const h of holes) { xs.push(h.x0, h.x1); zs.push(h.z0, h.z1); }
    const ux = [...new Set(xs)].sort((a, b) => a - b), uz = [...new Set(zs)].sort((a, b) => a - b), out = [];
    for (let j = 0; j < uz.length - 1; j++) {
        let start = null;
        for (let i = 0; i <= ux.length - 1; i++) {
            const inside = i < ux.length - 1 && !holes.some(h => ux[i] >= h.x0 - 1e-6 && ux[i + 1] <= h.x1 + 1e-6 && uz[j] >= h.z0 - 1e-6 && uz[j + 1] <= h.z1 + 1e-6);
            if (inside && start === null) start = ux[i];
            if (!inside && start !== null) { out.push({ x0: start, x1: ux[i], z0: uz[j], z1: uz[j + 1] }); start = null; }
        }
    }
    return out;
}

// ---------- ŚCIANY DZIAŁOWE (grubość WT, wysokość CLEAR nad podłogą piętra) ----------
// [oś, współrzędna, [[od, do], ...]]: oś 'z' = ściana wzdłuż x w płaszczyźnie z = współrzędna; przerwy między odcinkami to drzwi (2,2-2,4 m)
export const WALLS = [
    [0, 'z', 1, [[-13, -6], [-3.6, 4], [6.4, 13]]],
    [0, 'x', -1.9, [[-13, -11.7]]], [0, 'x', 1.9, [[-13, -11.7]]],            // wnęka bramy wyjścia (brama stoi między nimi)
    [0, 'x', -7, [[9, 13]]], [0, 'x', 7.5, [[9.2, 13]]],                      // wnęki w recepcji
    [1, 'z', -3.2, [[-10.4, -8], [-5.8, 3], [5.2, 13]]],
    [1, 'z', 3.4, [[-13, -4], [-1.8, 6], [8.2, 13]]],
    [2, 'z', -1, [[-13, -3.2], [-0.8, 8], [10.4, 13]]]
];
// ---------- MEBLE I URZĄDZENIA ----------
// Szafy serwerowe: rzędy na parterze (front +z) i dwa rzędy pod ścianami rdzenia na piętrze 2 (front do środka). 0,8 x 1,0 x 2,3 m.
export const RACK = { w: 0.8, d: 1.0, h: 2.3, pitch: 0.85 };
export function racks() {
    const out = [];
    for (const z of [-3, -6.3, -9.6]) {
        for (let j = 0; j < 9; j++) { out.push({ f: 0, x: -8.4 + j * RACK.pitch, z: z, face: 'z+' }); out.push({ f: 0, x: 1.6 + j * RACK.pitch, z: z, face: 'z+' }); }
    }
    for (let j = 0; j < 9; j++) { out.push({ f: 2, x: -12.2, z: -10 + j * RACK.pitch, face: 'x+' }); out.push({ f: 2, x: 12.2, z: -10 + j * RACK.pitch, face: 'x-' }); }
    return out;
}
const rackBox = (r) => { const alongX = r.face[0] === 'x', w = alongX ? RACK.d : RACK.w, d = alongX ? RACK.w : RACK.d; return box('rack', r.x - w / 2, r.x + w / 2, FL[r.f], FL[r.f] + RACK.h, r.z - d / 2, r.z + d / 2); };
// Biurka i konsole (h 0,8 m): piętro, środek, rozmiar
export const DESKS = [
    { f: 0, x: 11.5, z: -12, w: 1.4, d: 0.8 }, { f: 0, x: -3.5, z: 8.8, w: 3, d: 0.8 }, { f: 0, x: 9.5, z: 11.5, w: 2.4, d: 0.8 }, { f: 0, x: -10.5, z: 4.5, w: 1.6, d: 0.8 },
    { f: 1, x: 11, z: -12, w: 1.4, d: 0.8 }, { f: 1, x: -10.5, z: 6.2, w: 1.6, d: 0.8 }, { f: 1, x: -7, z: 6.2, w: 1.6, d: 0.8 }, { f: 1, x: -10.5, z: 10, w: 1.6, d: 0.8 }, { f: 1, x: -7, z: 10, w: 1.6, d: 0.8 },
    { f: 1, x: 2.5, z: 10.5, w: 1.6, d: 0.8 }, { f: 1, x: 5.5, z: 10.5, w: 1.6, d: 0.8 }, { f: 1, x: 9, z: 5.5, w: 1.6, d: 0.8 },
    { f: 2, x: -10.5, z: -12, w: 1.4, d: 0.8 },
    { f: 2, x: -9, z: 3, w: 1.6, d: 0.8 }, { f: 2, x: -5.5, z: 3, w: 1.6, d: 0.8 }, { f: 2, x: 5.5, z: 3, w: 1.6, d: 0.8 }, { f: 2, x: 9, z: 3, w: 1.6, d: 0.8 },
    { f: 2, x: -9, z: 8.5, w: 1.6, d: 0.8 }, { f: 2, x: -5.5, z: 8.5, w: 1.6, d: 0.8 }, { f: 2, x: 2.5, z: 8.5, w: 1.6, d: 0.8 }, { f: 2, x: 5.5, z: 8.5, w: 1.6, d: 0.8 }
];
export const DESK_H = 0.8;
// Szklane zbiorniki na piętrze 1 (promień 0,75, wysokość 3,4): kolizja jako pudełko 1,6 x 1,6
export const TANKS = [-8, -4.5, -1, 2.5].map(x => ({ f: 1, x: x, z: -9, r: 0.75, h: 3.4, plinth: 0.2 }));
export const PILLARS = [[-3, 5], [3, 5]];   // filary w recepcji (0,6 x 0,6)
export const CORE = { f: 2, x0: -1.6, x1: 1.6, z0: -8.6, z1: -5.4, h: 4 };   // rdzeń serwerowy w sali na piętrze 2
export const GATE = { x0: -1.7, x1: 1.7, y0: 0, y1: 3.0, z0: -12.0, z1: -11.7 };   // brama wyjścia (znika po trzech kartach)
export const EXIT_DOOR = { x: 0, z: -13 + 0.03, rotY: 0 };
export const START = { x: 0, y: 1.0, z: 10.5 };

// Wszystkie bryły poziomu (kolejność nie ma znaczenia). k: shell (ściany zewnętrzne), slab (podłoga i stropy), wall, step, rail, rack, desk, pillar, core, tank, gate
let SOLIDS = null;
export function solids() {
    if (SOLIDS) return SOLIDS;
    const S = [], O = GEOM.OUT, H = GEOM.HW;
    S.push(box('slab', -O, O, GEOM.BOTTOM, 0, -O, O));
    S.push(box('slab', -O, O, FL[2] + GEOM.CLEAR, GEOM.TOP, -O, O));
    S.push(box('shell', -O, -H, GEOM.BOTTOM, GEOM.TOP, -O, O), box('shell', H, O, GEOM.BOTTOM, GEOM.TOP, -O, O), box('shell', -H, H, GEOM.BOTTOM, GEOM.TOP, -O, -H), box('shell', -H, H, GEOM.BOTTOM, GEOM.TOP, H, O));
    for (const k of [1, 2]) for (const r of slabRects(HOLES[k])) S.push(box('slab', r.x0, r.x1, FL[k] - GEOM.SLAB, FL[k], r.z0, r.z1));
    for (const [f, axis, c, segs] of WALLS) for (const [a, b] of segs) {
        if (axis === 'z') S.push(box('wall', a, b, FL[f], FL[f] + GEOM.CLEAR, c - GEOM.WT / 2, c + GEOM.WT / 2));
        else S.push(box('wall', c - GEOM.WT / 2, c + GEOM.WT / 2, FL[f], FL[f] + GEOM.CLEAR, a, b));
    }
    for (let i = 0; i < STAIR.n; i++) S.push(box('step', STAIR.x0, STAIR.x1, 0, STAIR.rise * (i + 1), STAIR.z0 + STAIR.run * i, STAIR.z0 + STAIR.run * (i + 1)));
    S.push(box('rail', -10.95, -10.85, FL[1], FL[1] + 1.0, -7.5, -2.4));
    for (const r of racks()) S.push(rackBox(r));
    for (const d of DESKS) S.push(box('desk', d.x - d.w / 2, d.x + d.w / 2, FL[d.f], FL[d.f] + DESK_H, d.z - d.d / 2, d.z + d.d / 2));
    for (const t of TANKS) S.push(box('tank', t.x - t.r - 0.05, t.x + t.r + 0.05, FL[t.f], FL[t.f] + t.h, t.z - t.r - 0.05, t.z + t.r + 0.05));
    for (const [x, z] of PILLARS) S.push(box('pillar', x - 0.3, x + 0.3, 0, GEOM.CLEAR, z - 0.3, z + 0.3));
    S.push(box('core', CORE.x0, CORE.x1, FL[CORE.f], FL[CORE.f] + CORE.h, CORE.z0, CORE.z1));
    S.push(box('gate', GATE.x0, GATE.x1, GATE.y0, GATE.y1, GATE.z0, GATE.z1));
    return (SOLIDS = S);
}
// Szczeble i szyny drabiny (instancje z uchwytami): { x, y, z, w, h, d, color }; dwa odcinki: parter -> piętro 1 i piętro 1 -> piętro 2
export function ladderParts() {
    const out = [], x = LADDER.x, z = LADDER.z;
    for (let k = 0; k < 2; k++) {
        const y0 = FL[k] + LADDER.bottom, y1 = FL[k + 1] - 0.2;
        for (let y = y0; y <= y1 + 0.01; y += LADDER.step) out.push({ x: x, y: y, z: z, w: 0.44, h: 0.1, d: LADDER.width, color: 0x8a949a });
        for (const s of [-0.7, 0.7]) out.push({ x: 12.9, y: (FL[k] + y1 + 0.8) / 2, z: z + s, w: 0.2, h: y1 - FL[k] + 0.8, d: 0.1, color: 0x5a646a });
    }
    return out;
}

// ---------- KARTY DOSTĘPU ----------
// y to wysokość nad podłogą piętra 1,1 m (nad blatem); karta wisi przy przedniej krawędzi biurka. Pole `node` to węzeł grafu obok.
export const CARDS = [
    { id: 'A', f: 0, x: 11.5, y: 1.1, z: -11.7, node: 'CA', color: 0x40a0ff, name: 'blue' },
    { id: 'B', f: 1, x: 11, y: 6.1, z: -11.7, node: 'CB', color: 0xffd040, name: 'yellow' },
    { id: 'C', f: 2, x: -10.5, y: 11.1, z: -11.7, node: 'KC', color: 0xff5040, name: 'red' }
];
export const PICK_R = 1.4;

// ---------- GRAF POTWORA ----------
const N = (n, x, y, z) => ({ n: n, x: x, y: y, z: z });
const stairNode = (i) => N('S' + i, -12, STAIR.rise * (i + 1), STAIR.z0 + STAIR.run * i + STAIR.run / 2);
export const NODES = [
    // parter: recepcja
    N('L0', 0, 0, 7.5), N('L1', -8, 0, 6), N('L2', 8, 0, 6.5), N('LB0', LADDER.foot, 0, LADDER.z), N('D0a', -4.8, 0, 1), N('D0b', 5.2, 0, 1),
    // parter: hala serwerów
    N('H1', -4.8, 0, -1), N('H2', 0, 0, -1), N('H3', 5.2, 0, -1), N('AA', 0, 0, -3), N('X1', -5, 0, -4.65), N('X2', 0, 0, -4.65), N('X3', 5, 0, -4.65),
    N('Y1', -5, 0, -7.95), N('Y2', 0, 0, -7.95), N('Y3', 5, 0, -7.95), N('M', 0, 0, -9.6), N('N0', -6, 0, -10.9), N('EX', 0, 0, -10.9), N('N2', 6, 0, -10.9), N('CA', 10.4, 0, -11.0), N('SB', -12, 0, -12.6),
    // schody
    stairNode(0), stairNode(5), stairNode(10), stairNode(15), stairNode(19),
    // piętro 1: korytarz, laboratorium zbiorników, biura
    N('F1W', -12, 5, -0.8), N('C1a', -6, 5, 0), N('C1b', 0, 5, 0), N('C1c', 6, 5, 0), N('C1E', 11, 5, 0), N('DA', -6.9, 5, -3.2), N('DB', 4.1, 5, -3.2),
    N('T1', -6.9, 5, -5.5), N('T3', -2.75, 5, -5.5), N('T4', 0.75, 5, -5.5), N('T2', 4.1, 5, -5.5), N('T6', 8, 5, -6), N('U1', -6.25, 5, -9), N('U2', -2.75, 5, -9), N('U3', 0.75, 5, -9),
    N('V1', -6.25, 5, -11.5), N('V2', -2.75, 5, -11.5), N('V3', 0.75, 5, -11.5), N('V4', 6, 5, -11.5), N('CB', 9.9, 5, -11.0),
    N('DC', -2.9, 5, 3.4), N('DD', 7.1, 5, 3.4), N('O1', -2.9, 5, 6.5), N('O2', 7.1, 5, 6.5), N('O3', 1.5, 5, 8.5), N('O4', -8.75, 5, 8.2), N('F1E', 10.5, 5, LADDER.z), N('LT0', LADDER.foot, 5, LADDER.z),
    // piętro 2: hala kontrolna i sala rdzenia
    N('LT1', LADDER.foot, 10, LADDER.z), N('F2E', 10.5, 10, LADDER.z), N('W1', 6, 10, 6), N('W2', 0, 10, 6), N('W3', -6, 10, 6), N('W4', -11, 10, 6), N('P1h', -2, 10, 1.5), N('P2h', 11, 10, 1.5),
    N('DP1', -2, 10, -1), N('DP2', 9.2, 10, -1), N('K1', -2, 10, -3.5), N('K2', -4.5, 10, -6.5), N('K3', -4.5, 10, -11), N('K4', 0, 10, -11), N('K5', 4.5, 10, -11), N('K6', 4.5, 10, -6.5), N('K7', 7, 10, -3.5), N('KC', -9.4, 10, -11.0)
];
export const IDX = Object.fromEntries(NODES.map((q, i) => [q.n, i]));
const E = (a, b, kind) => ({ a: IDX[a], b: IDX[b], kind: kind || 'walk' });
export const EDGES = [
    E('L0', 'L1'), E('L0', 'L2'), E('L2', 'LB0'), E('L1', 'D0a'), E('L2', 'D0b'), E('D0a', 'H1'), E('D0b', 'H3'), E('H1', 'H2'), E('H2', 'H3'), E('H2', 'AA'), E('AA', 'X2'),
    E('X2', 'X1'), E('X2', 'X3'), E('X2', 'Y2'), E('Y2', 'Y1'), E('Y2', 'Y3'), E('Y2', 'M'), E('M', 'EX'), E('EX', 'N0'), E('EX', 'N2'), E('N2', 'CA'), E('N0', 'SB'),
    E('SB', 'S0', 'stairs'), E('S0', 'S5', 'stairs'), E('S5', 'S10', 'stairs'), E('S10', 'S15', 'stairs'), E('S15', 'S19', 'stairs'), E('S19', 'F1W'),
    E('F1W', 'C1a'), E('C1a', 'C1b'), E('C1b', 'C1c'), E('C1c', 'C1E'), E('C1a', 'DA'), E('C1c', 'DB'), E('DA', 'T1'), E('DB', 'T2'), E('T1', 'T3'), E('T3', 'T4'), E('T4', 'T2'), E('T2', 'T6'),
    E('T1', 'U1'), E('T3', 'U2'), E('T4', 'U3'), E('U1', 'V1'), E('U2', 'V2'), E('U3', 'V3'), E('V1', 'V2'), E('V2', 'V3'), E('V3', 'V4'), E('T6', 'V4'), E('V4', 'CB'),
    E('C1b', 'DC'), E('C1c', 'DD'), E('DC', 'O1'), E('DD', 'O2'), E('O1', 'O3'), E('O3', 'O2'), E('O1', 'O4'), E('O2', 'F1E'), E('F1E', 'LT0'),
    E('LB0', 'LT0', 'ladder'), E('LT0', 'LT1', 'ladder'), E('LT1', 'F2E'),
    E('F2E', 'W1'), E('W1', 'W2'), E('W2', 'W3'), E('W3', 'W4'), E('W2', 'P1h'), E('P1h', 'DP1'), E('F2E', 'P2h'), E('P2h', 'DP2'),
    E('DP1', 'K1'), E('K1', 'K2'), E('K2', 'K3'), E('K3', 'K4'), E('K4', 'K5'), E('K5', 'K6'), E('K6', 'K7'), E('K7', 'DP2'), E('K3', 'KC')
];
const ADJ = NODES.map(() => []);
for (const e of EDGES) { ADJ[e.a].push(e.b); ADJ[e.b].push(e.a); }
export const neighbours = (i) => (ADJ[i] || []).slice();
export const edgeKind = (a, b) => { const e = EDGES.find(q => (q.a === a && q.b === b) || (q.a === b && q.b === a)); return e ? e.kind : null; };
export function nearestNode(x, y, z) {
    let best = 0, bd = Infinity;
    for (let i = 0; i < NODES.length; i++) { const q = NODES[i], d = (q.x - x) ** 2 + (q.y - y) ** 2 + (q.z - z) ** 2; if (d < bd) { bd = d; best = i; } }
    return best;
}
// Najkrótsza ścieżka (Dijkstra po długości 3D, drabiny i schody liczone jako dłuższe, bo potwór idzie nimi wolniej): lista indeksów od `from` do `to`; pusta, gdy brak
export function findPath(from, to) {
    const n = NODES.length;
    if (!(from >= 0 && from < n && to >= 0 && to < n)) return [];
    if (from === to) return [from];
    const dist = new Array(n).fill(Infinity), prev = new Array(n).fill(-1), done = new Array(n).fill(false); dist[from] = 0;
    for (let it = 0; it < n; it++) {
        let u = -1; for (let i = 0; i < n; i++) if (!done[i] && (u < 0 || dist[i] < dist[u])) u = i;
        if (u < 0 || dist[u] === Infinity) break; done[u] = true; if (u === to) break;
        for (const v of ADJ[u]) { const a = NODES[u], b = NODES[v], w = Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z) * (edgeKind(u, v) === 'walk' ? 1 : 1.6); if (dist[u] + w < dist[v]) { dist[v] = dist[u] + w; prev[v] = u; } }
    }
    if (prev[to] < 0) return [];
    const out = [to]; let c = to; while (c !== from) { c = prev[c]; out.push(c); }
    return out.reverse();
}
// Piętro (0, 1, 2), na którym stoi punkt (y = wysokość stóp)
export function floorOf(y) { let best = 0; for (let i = 0; i < FL.length; i++) if (y >= FL[i] - 1.2) best = i; return best; }
export function farthestNode(x, y, z, skip) {
    let best = 0, bd = -1;
    for (let i = 0; i < NODES.length; i++) { if (skip && skip.includes(i)) continue; const q = NODES[i], d = (q.x - x) ** 2 + ((q.y - y) * 2) ** 2 + (q.z - z) ** 2; if (d > bd) { bd = d; best = i; } }
    return best;
}

// ---------- PERCEPCJA POTWORA ----------
export const SENSE = { BREATH: 3.2, LIGHT_NEAR: 8, LIGHT_FAR: 17, HEAR_RUN: 11, RUN_SPEED: 3.8 * PACE, FALL_SPEED: 6 * PACE, LANDING: 26, CARD: 34 };
// o: { d (odległość 3D), lamp (latarka świeci), runSpeed (m/s poziomo), vy (m/s w pionie), voice (głos z mikrofonu usłyszany), mul (trudność: zasięg) }
// Zwraca 'breath' (oddech: pościg), 'light-near' (światło tuż obok: pościg), 'light' (światło z daleka: idzie sprawdzić), 'voice', 'run' albo null
export function perceive(o) {
    const m = o.mul || 1;
    if (o.d < SENSE.BREATH * m) return 'breath';
    if (o.lamp && o.d < SENSE.LIGHT_NEAR * m) return 'light-near';
    if (o.lamp && o.d < SENSE.LIGHT_FAR * m) return 'light';
    if (o.voice) return 'voice';
    if ((o.runSpeed > SENSE.RUN_SPEED || Math.abs(o.vy) > SENSE.FALL_SPEED) && o.d < SENSE.HEAR_RUN * m) return 'run';
    return null;
}
export const DIFF_MUL = { easy: 0.8, normal: 1, nightmare: 1.25 };
export const SPEEDS = { patrol: 1.6 * PACE, investigate: 2.5 * PACE, chase: 3.4 * PACE, stairs: 0.75, ladder: 0.5 };
export const MAX_PLAYER_RUN = 7.5 * PACE;   // szybki bieg gracza (limit wyrzutu z config.js, MAX_JUMP_SPEED * PACE)
export const speedFor = (mode, kind, id) => (SPEEDS[mode] || SPEEDS.patrol) * (kind === 'ladder' ? SPEEDS.ladder : (kind === 'stairs' ? SPEEDS.stairs : 1)) * (id === 'easy' ? 0.8 : (id === 'nightmare' ? 1.2 : 1));

// ---------- DIODY SERWEROWNI ----------
// Deterministyczne migotanie diody i (0..n) w chwili t (s): 0 = zgaszona, 1 = zielona, 2 = bursztynowa, 3 = czerwona (rzadko, w rytmie alarmu). Czyste, żeby test mógł pilnować proporcji.
export function ledState(i, t) {
    const h = Math.sin(i * 12.9898) * 43758.5453, r = h - Math.floor(h), rate = 0.6 + r * 2.4, ph = Math.floor(t * rate + r * 20);
    const g = Math.sin(ph * 78.233 + i * 37.719) * 43758.5453, q = g - Math.floor(g);
    if (q < 0.18) return 0;
    if (q < 0.78) return 1;
    if (q < 0.94) return 2;
    return 3;
}

// ---------- SPRAWDZENIA SPÓJNOŚCI (używają ich testy) ----------
const inBox = (b, x0, x1, y0, y1, z0, z1) => x1 > b.x0 && x0 < b.x1 && y1 > b.y0 && y0 < b.y1 && z1 > b.z0 && z0 < b.z1;
// Czy ciało (promień r) stojące stopami w y mieści się w wolnej przestrzeni (pasmo y + 0,35 ... y + 1,8); skip: rodzaje brył pomijane (np. 'gate')
export function bodyClear(x, y, z, r, skip) {
    for (const b of solids()) { if (skip && skip.includes(b.k)) continue; if (inBox(b, x - r, x + r, y + 0.35, y + 1.8, z - r, z + r)) return false; }
    return true;
}
export function problems() {
    const bad = [], S = solids();
    if (!bodyClear(START.x, 0, START.z, 0.3)) bad.push('start inside a solid');
    for (const q of NODES) if (!bodyClear(q.x, q.y, q.z, 0.3)) bad.push('node ' + q.n + ' is inside a solid');
    for (const e of EDGES) {
        const a = NODES[e.a], b = NODES[e.b], len = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z), steps = Math.ceil(len / 0.2);
        if (e.kind === 'ladder') { if (Math.hypot(a.x - b.x, a.z - b.z) > 0.01 || Math.abs(b.y - a.y) !== 5) bad.push('ladder edge ' + a.n + '-' + b.n + ' is not a vertical 5 m climb'); continue; }
        for (let s = 1; s < steps; s++) { const t = s / steps; if (!bodyClear(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t, a.z + (b.z - a.z) * t, 0.3)) { bad.push('edge ' + a.n + '-' + b.n + ' crosses a solid at t=' + t.toFixed(2)); break; } }
    }
    for (const c of CARDS) {
        const q = NODES[IDX[c.node]];
        if (!q || q.y !== FL[c.f]) bad.push('card ' + c.id + ' node missing or on another floor');
        else if (Math.hypot(q.x - c.x, q.z - c.z) > PICK_R - 0.05) bad.push('card ' + c.id + ' is too far from its node');
        for (const b of S) if (inBox(b, c.x - 0.1, c.x + 0.1, FL[c.f] + c.y - FL[c.f] - 0.1, FL[c.f] + c.y - FL[c.f] + 0.1, c.z - 0.1, c.z + 0.1) && b.k !== 'gate') bad.push('card ' + c.id + ' is inside a ' + b.k);
    }
    return bad;
}
