// ==========================================
// KRAMPUS' WORKSHOP (id 'krampus'): czysta logika poziomu świątecznego (bez THREE). Dostępny tylko w sezonie (core/xmaslogic.js: od 1 do 23 grudnia).
// Hala warsztatu Mikołaja 48 x 28 m: trzy strefy (start na zachodzie, środek z choinką i taśmami, wyjście na wschodzie) rozdzielone dwiema przegrodami z szerokimi przejściami,
// skrzynie, regały i taśmociągi jako osłona. W warsztacie leży 5 zepsutych prezentów; z piątym otwiera się zapora przed drzwiami EXIT na wschodzie.
// Krampus chodzi po GRAFIE węzłów siatki 4 m (budowanym z tych samych brył co 3D) i słyszy: oddech z bliska, bieg, głos z mikrofonu i podniesiony prezent (dzwoni jak dzwonek).
// Jego dzwonki słychać z daleka, ale gdy milkną, stoi i nasłuchuje. Cała bryła poziomu to lista prostopadłościanów (solids()): z niej powstaje 3D (levels/krampus.js) i na niej działają testy.
// ==========================================
export const PACE = 1.15;   // = PACE z core/config.js (test w tests/modes/krampus.mjs pilnuje zgodności)
export const GEOM = { HX: 24, HZ: 14, H: 6.5, WT: 0.6 };
const box = (k, x0, x1, y0, y1, z0, z1) => ({ k: k, x0: x0, x1: x1, y0: y0, y1: y1, z0: z0, z1: z1 });
export const START = { x: -22, z: 0 };
export const EXIT_DOOR = { x: GEOM.HX - 0.03, z: 0 };
export const GATE = { x0: GEOM.HX - 1.6, x1: GEOM.HX - 1.3, y0: 0, y1: 3, z0: -2, z1: 2 };
export const GIFTS = [{ id: 'G1', x: -19, y: 0.9, z: -10.5 }, { id: 'G2', x: -13, y: 0.9, z: 11 }, { id: 'G3', x: 1.5, y: 0.9, z: 11.6 }, { id: 'G4', x: 14, y: 0.9, z: -11 }, { id: 'G5', x: 17, y: 0.9, z: 10.5 }];
export const CHECKPOINTS = [{ x: -18, z: -6 }, { x: -12, z: 6 }, { x: 0, z: 3 }, { x: 12, z: -6 }, { x: 18, z: 6 }];   // punkty odrodzenia po kolejnych prezentach (Easy i Normal)
export const TREE = { x: 0, z: 0, tiers: [[3.4, 0, 1.5], [2.4, 1.5, 3.0], [1.4, 3.0, 4.3]] };   // choinka: [bok, dół, góra]
const CRATES = [[-16, 6], [-14, -5], [-20, 8], [-3, 6.1], [4, -6.2], [12, 5], [16, -3], [20, 9], [19, -8], [-9.5, -12], [9.5, 12]];
const SHELVES = [[-22, -17, 12.6, 13.6], [-6, -1, -13.6, -12.6], [4, 9, 12.6, 13.6], [12, 17, -13.6, -12.6], [-12, -8.4, 13.2, 13.6]];

export function solids() {
    const { HX, HZ, H, WT } = GEOM, o = [];
    o.push(box('floor', -HX, HX, -1, 0, -HZ, HZ), box('ceil', -HX - WT, HX + WT, H, H + 1, -HZ - WT, HZ + WT));
    o.push(box('wall', -HX - WT, -HX, -1, H + 1, -HZ - WT, HZ + WT), box('wall', HX, HX + WT, -1, H + 1, -HZ - WT, HZ + WT));
    o.push(box('wall', -HX, HX, -1, H + 1, -HZ - WT, -HZ), box('wall', -HX, HX, -1, H + 1, HZ, HZ + WT));
    for (const x of [-8, 8]) { o.push(box('part', x - 0.2, x + 0.2, 0, H, -HZ, -4), box('part', x - 0.2, x + 0.2, 0, H, 4, HZ)); }   // przegrody z przejściem 8 m (z od -4 do 4)
    for (const [bx, bz] of [[-4, -9], [-4, 7.6]]) o.push(box('belt', bx, bx + 8, 0, 0.9, bz, bz + 1.4));   // taśmociągi środka
    for (const [x, z] of CRATES) o.push(box('crate', x - 0.8, x + 0.8, 0, 1.6, z - 0.8, z + 0.8));
    for (const [x0, x1, z0, z1] of SHELVES) o.push(box('shelf', x0, x1, 0, 2.6, z0, z1));
    for (const [side, y0, y1] of TREE.tiers) o.push(box('tree', TREE.x - side / 2, TREE.x + side / 2, y0, y1, TREE.z - side / 2, TREE.z + side / 2));
    o.push(box('gate', GATE.x0, GATE.x1, GATE.y0, GATE.y1, GATE.z0, GATE.z1));
    return o;
}

// ---------- GRAF POTWORA: siatka 4 m, węzły tylko tam, gdzie ciało (promień 0,5 m) mieści się w wolnej przestrzeni ----------
const range = (a, b, st) => { const r = []; for (let v = a; v <= b + 1e-9; v += st) r.push(v); return r; };
const XS = range(-22, 22, 4), ZS = range(-12, 12, 4);
const SOL = solids();
// Czy ciało (stopy y, wzrost od 0,35 do 1,7 m nad stopami, promień r) mieści się w punkcie; ignore: rodzaje brył, które się pomija
export function bodyClear(S, x, y, z, ignore, r) {
    const m = r || 0;
    return !S.some(s => !(ignore && ignore.includes(s.k)) && x > s.x0 - m && x < s.x1 + m && z > s.z0 - m && z < s.z1 + m && s.y0 < y + 1.7 && s.y1 > y + 0.35);
}
const nodes = [], edges = [], idx = {};
for (const x of XS) for (const z of ZS) if (bodyClear(SOL, x, 0, z, ['gate'], 0.5)) { idx['n' + x + '_' + z] = nodes.length; nodes.push({ n: 'n' + x + '_' + z, x: x, y: 0, z: z }); }
const segClear = (a, b) => { const len = Math.hypot(b.x - a.x, b.z - a.z), n = Math.max(2, Math.ceil(len / 0.25)); for (let i = 0; i <= n; i++) { const t = i / n; if (!bodyClear(SOL, a.x + (b.x - a.x) * t, 0, a.z + (b.z - a.z) * t, ['gate'], 0.4)) return false; } return true; };
for (const x of XS) for (const z of ZS) {
    const a = idx['n' + x + '_' + z]; if (a === undefined) continue;
    for (const [dx, dz] of [[4, 0], [0, 4]]) { const b = idx['n' + (x + dx) + '_' + (z + dz)]; if (b !== undefined && segClear(nodes[a], nodes[b])) edges.push({ a: a, b: b, kind: 'walk' }); }
}
export const NODES = nodes, EDGES = edges, IDX = idx;
const ADJ = NODES.map(() => []);
for (const e of EDGES) { ADJ[e.a].push(e.b); ADJ[e.b].push(e.a); }
export const neighbours = (i) => (ADJ[i] || []).slice();
export function nearestNode(x, y, z) { let best = 0, bd = Infinity; for (let i = 0; i < NODES.length; i++) { const q = NODES[i], d = (q.x - x) ** 2 + (q.z - z) ** 2; if (d < bd) { bd = d; best = i; } } return best; }
export function findPath(from, to) {
    if (!(from >= 0 && from < NODES.length && to >= 0 && to < NODES.length)) return [];
    if (from === to) return [from];
    const prev = new Array(NODES.length).fill(-1); prev[from] = from; const q = [from];
    while (q.length) { const cur = q.shift(); for (const nx of ADJ[cur]) if (prev[nx] < 0) { prev[nx] = cur; if (nx === to) { const out = [to]; let c = to; while (c !== from) { c = prev[c]; out.push(c); } return out.reverse(); } q.push(nx); } }
    return [];
}
export function farthestNode(x, y, z, skip) { let best = 0, bd = -1; for (let i = 0; i < NODES.length; i++) { if (skip && skip.includes(i)) continue; const q = NODES[i], d = (q.x - x) ** 2 + (q.z - z) ** 2; if (d > bd) { bd = d; best = i; } } return best; }

// ---------- PERCEPCJA ----------
export const SENSE = { BREATH: 3.2, HEAR_RUN: 10, RUN_SPEED: 3.8 * PACE, GIFT: 30 };
// o: { d, speed (m/s poziomo), voice, mul } -> 'breath' | 'voice' | 'run' | null
export function perceive(o) {
    const m = o.mul || 1;
    if (o.d < SENSE.BREATH * m) return 'breath';
    if (o.voice) return 'voice';
    if (o.speed > SENSE.RUN_SPEED && o.d < SENSE.HEAR_RUN * m) return 'run';
    return null;
}
export const DIFF_MUL = { easy: 0.8, normal: 1, nightmare: 1.25 };
export const SPEEDS = { patrol: 1.8 * PACE, investigate: 2.7 * PACE, chase: 3.6 * PACE };
export const MAX_PLAYER_RUN = 7.5;
export const speedFor = (mode, id) => (SPEEDS[mode] || SPEEDS.patrol) * (id === 'easy' ? 0.8 : (id === 'nightmare' ? 1.2 : 1));
// Dzwonki: głośność rośnie z bliskością, a gdy potwór stoi (nasłuchuje), milkną
export const BELL = { RANGE: 24, EVERY: 0.5 };
export const bellLevel = (d, moving) => (!moving || !(d >= 0) || d >= BELL.RANGE ? 0 : Math.min(1, 1 - d / BELL.RANGE));
// Zapora otwiera się po ostatnim prezencie
export const gateOpen = (got) => got >= GIFTS.length;

// ---------- KONTROLA UKŁADU (pusta lista = dobrze) ----------
export function problems() {
    const bad = [], S = SOL;
    if (!bodyClear(S, START.x, 0, START.z, null, 0.3)) bad.push('start is inside a solid');
    for (const g of GIFTS) { if (!bodyClear(S, g.x, 0, g.z, null, 0.5)) bad.push('gift ' + g.id + ' is inside a solid or against one'); }
    if (new Set(GIFTS.map(g => g.id)).size !== GIFTS.length) bad.push('gift ids are not unique');
    const sn = nearestNode(START.x, 0, START.z), seen = new Set([sn]), q = [sn];
    while (q.length) for (const n of neighbours(q.shift())) if (!seen.has(n)) { seen.add(n); q.push(n); }
    if (seen.size !== NODES.length) bad.push('the graph is not connected (' + seen.size + ' of ' + NODES.length + ' nodes)');
    for (const g of GIFTS) { const k = nearestNode(g.x, 0, g.z), n = NODES[k]; if (Math.hypot(n.x - g.x, n.z - g.z) > 3) bad.push('gift ' + g.id + ' is more than 3 m from the graph'); if (!seen.has(k)) bad.push('gift ' + g.id + ' is unreachable'); }
    const ek = nearestNode(GEOM.HX - 2, 0, 0); if (!seen.has(ek) || Math.hypot(NODES[ek].x - (GEOM.HX - 2), NODES[ek].z) > 1) bad.push('the exit is not on the graph');
    for (const c of CHECKPOINTS) if (!bodyClear(S, c.x, 0, c.z, null, 0.5)) bad.push('a checkpoint is inside a solid');
    if (CHECKPOINTS.length !== GIFTS.length) bad.push('one checkpoint per gift is needed');
    const dx = GATE.x1 - GATE.x0; if (!(dx > 0) || GATE.x1 > GEOM.HX - 0.5) bad.push('the gate is misplaced');
    return bad;
}
