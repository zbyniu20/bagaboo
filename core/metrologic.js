// ==========================================
// FLOODED METRO (id 'metro'): czysta logika poziomu (bez THREE).
// Zalany tunel metra 64 x 20 m: dwa perony (północny i południowy, 0 m) po bokach, między nimi zalane torowisko (-0,9 m), a na obu końcach poprzeczne perony
// (start na zachodzie, wyjście na wschodzie). Na torach stoją trzy wagony (dwa przy północnym, jeden przy południowym peronie): drzwi od strony peronu, w każdym leży
// bezpiecznik. Z trzema bezpiecznikami otwiera się zapora przed drzwiami EXIT. Potwór (Konduktor) chodzi po GRAFIE węzłów (perony, wagony, torowisko) i SŁYSZY:
// w wodzie każdy szybszy ruch chlapie (SPLASH), na suchym peronie dopiero bieg. Skrót przez wodę jest szybki, ale głośny; peronami jest dłużej i cicho.
// Cała bryła poziomu to lista prostopadłościanów (solids()): z niej buduje się 3D (levels/metro.js) i na niej testy sprawdzają osiągalność i kolizje.
// ==========================================
export const PACE = 1.15;   // = PACE z core/config.js (test w tests/modes/metro.mjs pilnuje zgodności)
export const GEOM = { HX: 32, HZ: 10, H: 6, BED: -0.9, PLAT_Z: 5.5, WT: 0.6, CROSS: 3.5, WET_Y: -0.4 };
const T = 0.15, DOOR_H = 2.2, WAG_H = 2.9;
const box = (k, x0, x1, y0, y1, z0, z1) => ({ k: k, x0: x0, x1: x1, y0: y0, y1: y1, z0: z0, z1: z1 });

// Wagony: x0-x1 wzdłuż tunelu, strona peronu ('N' północny, 'S' południowy), drzwi jako przedziały wzdłuż wagonu (od x0), bezpiecznik w środku
export const WAGONS = [
    { id: 'W1', x0: -26, x1: -14, side: 'N', doors: [[2, 4], [8, 10]] },
    { id: 'W2', x0: -8, x1: 4, side: 'S', doors: [[2, 4], [8, 10]] },
    { id: 'W3', x0: 8, x1: 20, side: 'N', doors: [[2, 4], [8, 10]] }
];
const zIn = (w) => (w.side === 'N' ? -2.1 : 2.1), zOut = (w) => (w.side === 'N' ? -5.3 : 5.3);
export const wagonCenter = (w) => ({ x: (w.x0 + w.x1) / 2, z: (zIn(w) + zOut(w)) / 2 });
export const FUSES = WAGONS.map(w => { const c = wagonCenter(w); return { id: w.id, x: c.x, y: 0.9, z: c.z }; });
export const START = { x: -30, z: 0 };
export const EXIT_DOOR = { x: GEOM.HX - 0.03, z: 0 };
export const GATE = { x0: GEOM.HX - 1.6, x1: GEOM.HX - 1.3, y0: 0, y1: 3, z0: -2, z1: 2 };

// Części wagonu: podłoga, dach, ściana od strony toru, ściana od strony peronu z drzwiami (nadproża nad nimi), dwie ściany czołowe i trzy ławki
export function wagonParts(w) {
    const a = Math.min(zIn(w), zOut(w)), b = Math.max(zIn(w), zOut(w)), out = [];
    out.push(box('wfloor', w.x0, w.x1, -0.3, 0, a, b), box('wroof', w.x0, w.x1, WAG_H, WAG_H + 0.2, a, b));
    const inner = w.side === 'N' ? [b - T, b] : [a, a + T], outer = w.side === 'N' ? [a, a + T] : [b - T, b];
    out.push(box('wwall', w.x0, w.x1, 0, WAG_H, inner[0], inner[1]));
    let cur = 0; for (const [u0, u1] of w.doors) { if (u0 > cur) out.push(box('wwall', w.x0 + cur, w.x0 + u0, 0, WAG_H, outer[0], outer[1])); out.push(box('wwall', w.x0 + u0, w.x0 + u1, DOOR_H, WAG_H, outer[0], outer[1])); cur = u1; }
    if (cur < w.x1 - w.x0) out.push(box('wwall', w.x0 + cur, w.x1, 0, WAG_H, outer[0], outer[1]));
    out.push(box('wend', w.x0, w.x0 + T, 0, WAG_H, a, b), box('wend', w.x1 - T, w.x1, 0, WAG_H, a, b));
    const bz = w.side === 'N' ? [b - T - 0.5, b - T] : [a + T, a + T + 0.5];
    for (const u of [1.2, 5.2, 9.0]) out.push(box('bench', w.x0 + u, w.x0 + u + 2.2, 0, 0.5, bz[0], bz[1]));
    return out;
}
// Filary na peronach (co ok. 10 m przy krawędzi, nie na drodze potwora z torowiska): osłona przed wzrokiem i uchwyty
export const PILLARS = [-26, -16, -5, 5, 16, 26].flatMap(x => [-1, 1].map(s => ({ x: x, z: s * (GEOM.PLAT_Z + 0.7) })));
// Wszystkie bryły poziomu (z nich powstaje 3D i na nich działają testy)
export function solids() {
    const { HX, HZ, H, BED, PLAT_Z, WT, CROSS } = GEOM, o = [];
    o.push(box('bed', -HX, HX, BED - 1, BED, -HZ, HZ));
    for (const s of [-1, 1]) o.push(box('plat', -HX, HX, -1, 0, s < 0 ? -HZ : PLAT_Z, s < 0 ? -PLAT_Z : HZ));
    for (const s of [-1, 1]) o.push(box('cross', s < 0 ? -HX : HX - CROSS, s < 0 ? -HX + CROSS : HX, BED - 1, 0, -HZ, HZ));
    o.push(box('ceil', -HX - WT, HX + WT, H, H + 1, -HZ - WT, HZ + WT));
    o.push(box('wall', -HX - WT, -HX, BED - 1, H + 1, -HZ - WT, HZ + WT), box('wall', HX, HX + WT, BED - 1, H + 1, -HZ - WT, HZ + WT));
    o.push(box('wall', -HX, HX, BED - 1, H + 1, -HZ - WT, -HZ), box('wall', -HX, HX, BED - 1, H + 1, HZ, HZ + WT));
    for (const p of PILLARS) o.push(box('pillar', p.x - 0.35, p.x + 0.35, 0, H, p.z - 0.35, p.z + 0.35));
    for (const w of WAGONS) o.push(...wagonParts(w));
    o.push(Object.assign(box('gate', GATE.x0, GATE.x1, GATE.y0, GATE.y1, GATE.z0, GATE.z1)));
    return o;
}

// ---------- GRAF POTWORA ----------
const XS = [-30, -22, -10, 0, 10, 22, 30], BEDX = [-22, -10, 0, 10, 22];
const inWagon = (w, x) => x >= w.x0 - 0.01 && x <= w.x1 + 0.01;
const nodes = [], edges = [];
const addN = (n, x, y, z) => { nodes.push({ n: n, x: x, y: y, z: z }); return nodes.length - 1; };
const idx = {};
const reg = (n, x, y, z) => { idx[n] = addN(n, x, y, z); };
for (const x of XS) { reg('PN' + x, x, 0, -7.8); reg('PS' + x, x, 0, 7.8); }
reg('CW', -30, 0, 0); reg('CE', 30, 0, 0);
for (const x of BEDX) reg('BC' + x, x, GEOM.BED, 0);
for (const w of WAGONS) { const c = wagonCenter(w); reg(w.id, c.x, 0, c.z); w.doors.forEach(([u0, u1], i) => reg(w.id + 'd' + i, w.x0 + (u0 + u1) / 2, 0, w.side === 'N' ? -5.4 : 5.4)); }
export const NODES = nodes, IDX = idx;
const E = (a, b, kind) => { edges.push({ a: idx[a], b: idx[b], kind: kind || 'walk' }); };
for (let i = 0; i < XS.length - 1; i++) { E('PN' + XS[i], 'PN' + XS[i + 1]); E('PS' + XS[i], 'PS' + XS[i + 1]); }
for (let i = 0; i < BEDX.length - 1; i++) E('BC' + BEDX[i], 'BC' + BEDX[i + 1]);
E('PN-30', 'CW'); E('CW', 'PS-30'); E('PN30', 'CE'); E('CE', 'PS30'); E('BC-22', 'CW', 'climb'); E('BC22', 'CE', 'climb');
for (const x of BEDX) {   // z torowiska na peron tam, gdzie nie stoi wagon
    if (!WAGONS.some(w => w.side === 'N' && inWagon(w, x)) && idx['PN' + x] !== undefined) E('BC' + x, 'PN' + x, 'climb');
    if (!WAGONS.some(w => w.side === 'S' && inWagon(w, x)) && idx['PS' + x] !== undefined) E('BC' + x, 'PS' + x, 'climb');
}
for (const w of WAGONS) w.doors.forEach(([u0, u1], i) => {
    const dx = w.x0 + (u0 + u1) / 2, pre = w.side === 'N' ? 'PN' : 'PS', near = XS.reduce((b, x) => (Math.abs(x - dx) < Math.abs(b - dx) ? x : b), XS[0]);
    E(w.id + 'd' + i, w.id); E(w.id + 'd' + i, pre + near);
});
export const EDGES = edges;
const ADJ = NODES.map(() => []);
for (const e of EDGES) { ADJ[e.a].push(e.b); ADJ[e.b].push(e.a); }
export const neighbours = (i) => (ADJ[i] || []).slice();
export const edgeKind = (a, b) => { const e = EDGES.find(q => (q.a === a && q.b === b) || (q.a === b && q.b === a)); return e ? e.kind : null; };
export function nearestNode(x, y, z) { let best = 0, bd = Infinity; for (let i = 0; i < NODES.length; i++) { const q = NODES[i], d = (q.x - x) ** 2 + (q.y - y) ** 2 + (q.z - z) ** 2; if (d < bd) { bd = d; best = i; } } return best; }
export function findPath(from, to) {
    if (!(from >= 0 && from < NODES.length && to >= 0 && to < NODES.length)) return [];
    if (from === to) return [from];
    const prev = new Array(NODES.length).fill(-1); prev[from] = from; const q = [from];
    while (q.length) { const cur = q.shift(); for (const nx of ADJ[cur]) if (prev[nx] < 0) { prev[nx] = cur; if (nx === to) { const out = [to]; let c = to; while (c !== from) { c = prev[c]; out.push(c); } return out.reverse(); } q.push(nx); } }
    return [];
}
export function farthestNode(x, y, z, skip) { let best = 0, bd = -1; for (let i = 0; i < NODES.length; i++) { if (skip && skip.includes(i)) continue; const q = NODES[i], d = (q.x - x) ** 2 + (q.y - y) ** 2 + (q.z - z) ** 2; if (d > bd) { bd = d; best = i; } } return best; }

// ---------- WODA I PERCEPCJA POTWORA ----------
// Stopy gracza poniżej WET_Y są w wodzie torowiska
export const isWet = (feetY) => feetY < GEOM.WET_Y;
export const SENSE = { BREATH: 3.2, SPLASH: 15, SPLASH_MOVE: 0.9, HEAR_RUN: 10, RUN_SPEED: 3.8 * PACE, FUSE: 30, CELL: 30 };
// o: { d, speed (m/s poziomo), wet, voice, mul } -> 'breath' | 'splash' | 'voice' | 'run' | null
export function perceive(o) {
    const m = o.mul || 1;
    if (o.d < SENSE.BREATH * m) return 'breath';
    if (o.wet && o.speed > SENSE.SPLASH_MOVE && o.d < SENSE.SPLASH * m) return 'splash';
    if (o.voice) return 'voice';
    if (o.speed > SENSE.RUN_SPEED && o.d < SENSE.HEAR_RUN * m) return 'run';
    return null;
}
export const DIFF_MUL = { easy: 0.8, normal: 1, nightmare: 1.25 };
export const SPEEDS = { patrol: 1.7 * PACE, investigate: 2.6 * PACE, chase: 3.5 * PACE, climb: 0.55 };
export const MAX_PLAYER_RUN = 7.5;
export const speedFor = (mode, kind, id) => (SPEEDS[mode] || SPEEDS.patrol) * (kind === 'climb' ? SPEEDS.climb : 1) * (id === 'easy' ? 0.8 : (id === 'nightmare' ? 1.2 : 1));

// ---------- KONTROLA UKŁADU (pusta lista = dobrze) ----------
const hit = (a, b) => a.x1 > b.x0 + 1e-6 && a.x0 < b.x1 - 1e-6 && a.y1 > b.y0 + 1e-6 && a.y0 < b.y1 - 1e-6 && a.z1 > b.z0 + 1e-6 && a.z0 < b.z1 - 1e-6;
// Czy ciało gracza albo potwora (stopy y, wzrost od 0,35 do 1,7 m nad stopami) mieści się w punkcie
export function bodyClear(S, x, y, z, ignore) { return !S.some(s => !(ignore && ignore.includes(s.k)) && x > s.x0 && x < s.x1 && z > s.z0 && z < s.z1 && s.y0 < y + 1.7 && s.y1 > y + 0.35); }
export function problems() {
    const bad = [], S = solids();
    if (!bodyClear(S, START.x, 0, START.z)) bad.push('start is inside a solid');
    NODES.forEach(q => { if (!bodyClear(S, q.x, q.y, q.z, ['gate'])) bad.push('node ' + q.n + ' is inside a solid'); });
    for (const e of EDGES) {
        const a = NODES[e.a], b = NODES[e.b], len = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z), n = Math.max(2, Math.ceil(len / 0.25));
        for (let i = 0; i <= n; i++) { const t = i / n, x = a.x + (b.x - a.x) * t, y = a.y + (b.y - a.y) * t, z = a.z + (b.z - a.z) * t; if (!bodyClear(S, x, y, z, ['gate'])) { bad.push('edge ' + a.n + '-' + b.n + ' crosses a solid near (' + x.toFixed(1) + ', ' + z.toFixed(1) + ')'); break; } }
        if (e.kind === 'climb' && Math.abs(b.y - a.y) > 1.0) bad.push('climb edge ' + a.n + '-' + b.n + ' is higher than 1 m');
    }
    for (const f of FUSES) { if (S.some(s => s.k !== 'wfloor' && f.x > s.x0 && f.x < s.x1 && f.z > s.z0 && f.z < s.z1 && f.y > s.y0 && f.y < s.y1)) bad.push('fuse ' + f.id + ' is inside a solid'); const w = WAGONS.find(q => q.id === f.id), c = wagonCenter(w); if (Math.hypot(f.x - c.x, f.z - c.z) > 0.01) bad.push('fuse ' + f.id + ' is not at the wagon centre'); }
    const sn = nearestNode(START.x, 0, START.z);
    for (const f of FUSES) if (!findPath(sn, IDX[f.id]).length) bad.push('fuse ' + f.id + ' is unreachable');
    if (!findPath(sn, IDX.CE).length) bad.push('the exit is unreachable');
    for (const w of WAGONS) for (const o of wagonParts(w)) for (const p of PILLARS) if (hit(o, { x0: p.x - 0.35, x1: p.x + 0.35, y0: 0, y1: GEOM.H, z0: p.z - 0.35, z1: p.z + 0.35 })) bad.push('pillar inside wagon ' + w.id);
    return bad;
}
