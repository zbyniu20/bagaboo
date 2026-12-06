// ==========================================
// SCARY GTA: KOLCZATKI (czysta logika, bez THREE). Od 3 gwiazdek (3★ jedna, 4★ dwie, 5★ trzy; najwyżej SP.MAX) host kładzie na ulicach pasy kolców w poprzek jezdni, na węzłach grafu ulic
// PRZED graczem z najwyższym poziomem (w kierunku jego jazdy, gdy jedzie szybciej niż SP.MIN_SPEED, inaczej gdziekolwiek w pierścieniu SP.NEAR..SP.FAR), z dala od siebie (SP.SPACING).
// Pasy znikają po SP.CLEAR_AFTER s bez 3 gwiazdek. Kolczatka NIE ma ciała fizyki ani wpisu w przeszkodach (jak barykada: tylko znacznik); działa wyłącznie na KIEROWCĘ swobodnie jadącego auta:
// trafiony lokalnie (własny pojazd, własna pozycja, bez opóźnienia) dostaje na SP.SLOW_TIME s niższy limit prędkości (mnożnik SP.MUL, potem płynny powrót w SP.RAMP s) przez ten sam iloczyn `vmul`
// co paliwo i uszkodzenia (core/vehicles.js): zmienia TYLKO limit w `driveStep`, zwalnianie nie jest ostrzejsze niż BRAKE, a wolniejsza poza zawsze przechodzi `poseOk` u hosta, więc host
// nie dostaje nowych sprawdzeń ani wiadomości od gości. Przez sieć idą tylko indeksy węzłów (`sp` w migawce, `cleanSpikes`). Nic nie płaci i nie rani. 3D: core/gtaspikesfx.js.
// Testy: tests/logic.mjs (blok "kolczatki").
// ==========================================
import { streetGraph } from './cityai.js';
import { CITY } from './citylayout.js';

export const SP = { MAX: 3, NEAR: 45, FAR: 120, SPACING: 40, CLEAR_AFTER: 20, MIN_STARS: 3, MIN_SPEED: 3, AHEAD: 0.45, EDGE: 14, HALF: 5.2, DEPTH: 1.5, SLOW_TIME: 6, RAMP: 2, MUL: 0.3, COOLDOWN: 12 };
let G = null; const graph = () => G || (G = streetGraph());
const fin = (n) => typeof n === 'number' && Number.isFinite(n);
export const countFor = (stars) => !fin(stars) || stars < SP.MIN_STARS ? 0 : Math.min(SP.MAX, stars - SP.MIN_STARS + 1);
export const nodePos = (i) => { const n = Number.isInteger(i) ? graph().nodes[i] : null; return n ? { x: n.x, z: n.z } : null; };
// Ulica biegnie wzdłuż osi X? (pas leży wtedy w poprzek, czyli długi wzdłuż osi Z)
export function streetAlongX(i) { const g = graph(), n = Number.isInteger(i) ? g.nodes[i] : null; if (!n || !n.adj.length) return true; let dx = 0, dz = 0; for (const a of n.adj) { dx += Math.abs(g.nodes[a].x - n.x); dz += Math.abs(g.nodes[a].z - n.z); } return dx >= dz; }
let CAND = null;
// Dozwolone węzły: w granicach miasta z marginesem, nie na pirsie i plaży (poniżej linii bulwaru)
export function candidates() {
    if (CAND) return CAND;
    const g = graph(), out = [];
    for (let i = 0; i < g.nodes.length; i++) { const n = g.nodes[i]; if (fin(n.x) && fin(n.z) && n.x >= CITY.X0 + SP.EDGE && n.x <= CITY.X1 - SP.EDGE && n.z >= CITY.Z0 + SP.EDGE && n.z <= CITY.BLV[0] - SP.EDGE) out.push(i); }
    return (CAND = out);
}
export function cleanSpikes(a) {
    if (!Array.isArray(a)) return [];
    const ok = new Set(candidates()), out = [];
    for (const v of a.slice(0, SP.MAX)) if (Number.isInteger(v) && ok.has(v) && !out.includes(v)) out.push(v);
    return out;
}
export const newSpikes = () => ({ nodes: [], quiet: 0 });
// Węzły, których nie było w poprzedniej liście (zbiory, bo migawki idą 8 razy na sekundę); pierwsza migawka po dołączeniu (prev === null) niczego nie zgłasza
export const newNodes = (prev, next) => !Array.isArray(prev) || !Array.isArray(next) ? [] : next.filter(n => !prev.includes(n));
// Krok hosta: o = { stars, lead: { x, z } | null, dir: { x, z } | null (jednostkowy kierunek jazdy lidera, gdy szybszy niż MIN_SPEED) }; zwraca { st, placed, cleared }
export function spikeStep(st, dt, o, R) {
    const rnd = R || Math.random, s = { nodes: st.nodes.slice(), quiet: st.quiet }, d = Math.min(Math.max(+dt || 0, 0), 0.5), want = countFor(o.stars), g = graph(), placed = [];
    if (want > 0) {
        s.quiet = 0;
        if (o.lead && fin(o.lead.x) && fin(o.lead.z)) while (s.nodes.length < want) {
            const dir = o.dir && fin(o.dir.x) && fin(o.dir.z) ? o.dir : null;
            const pool = candidates().filter(i => {
                if (s.nodes.includes(i)) return false;
                const n = g.nodes[i], dx = n.x - o.lead.x, dz = n.z - o.lead.z, dl = Math.hypot(dx, dz);
                if (dl < SP.NEAR || dl > SP.FAR) return false;
                if (dir && (dx * dir.x + dz * dir.z) / dl < SP.AHEAD) return false;   // tylko przed graczem
                return s.nodes.every(j => Math.hypot(n.x - g.nodes[j].x, n.z - g.nodes[j].z) >= SP.SPACING);
            });
            if (!pool.length) break;
            const pick = pool[Math.floor(rnd() * pool.length) % pool.length]; s.nodes.push(pick); placed.push(pick);
        }
        return { st: s, placed: placed, cleared: false };
    }
    if (!s.nodes.length) { s.quiet = 0; return { st: s, placed: placed, cleared: false }; }
    s.quiet += d; if (s.quiet < SP.CLEAR_AFTER) return { st: s, placed: placed, cleared: false };
    return { st: newSpikes(), placed: placed, cleared: true };
}
// Prostokąt pasa w świecie: { x0, x1, z0, z1 } (głębokość wzdłuż ulicy DEPTH, szerokość w poprzek HALF)
export function stripRect(i) {
    const p = nodePos(i); if (!p) return null;
    return streetAlongX(i) ? { x0: p.x - SP.DEPTH, x1: p.x + SP.DEPTH, z0: p.z - SP.HALF, z1: p.z + SP.HALF } : { x0: p.x - SP.HALF, x1: p.x + SP.HALF, z0: p.z - SP.DEPTH, z1: p.z + SP.DEPTH };
}
// Lokalny stan kierowcy: { slow: pozostały czas spowolnienia, cool: { węzeł: do kiedy ignorować } }
export const newLocal = () => ({ slow: 0, cool: {} });
// Krok kierowcy: car = { x, z } własnego pojazdu (null poza jazdą swobodną), nodes = pasy, now = zegar poziomu; zwraca { local, hit (indeks węzła albo -1) }
export function hitStep(loc, dt, car, nodes, now) {
    const l = { slow: Math.max(0, loc.slow - Math.min(Math.max(+dt || 0, 0), 0.5)), cool: Object.assign({}, loc.cool) };
    for (const k of Object.keys(l.cool)) if (l.cool[k] <= now) delete l.cool[k];
    if (!car || !fin(car.x) || !fin(car.z) || !Array.isArray(nodes)) return { local: l, hit: -1 };
    for (const i of nodes) {
        if ((l.cool[i] || 0) > now) continue;
        const r = stripRect(i); if (!r) continue;
        if (car.x >= r.x0 && car.x <= r.x1 && car.z >= r.z0 && car.z <= r.z1) { l.slow = SP.SLOW_TIME; l.cool[i] = now + SP.COOLDOWN; return { local: l, hit: i }; }
    }
    return { local: l, hit: -1 };
}
// Mnożnik limitu prędkości od pozostałego czasu spowolnienia: MUL do SP.RAMP s przed końcem, potem liniowo do 1
export function speedMul(slow) {
    const t = fin(slow) ? Math.max(0, slow) : 0; if (t <= 0) return 1;
    if (t >= SP.RAMP) return SP.MUL;
    return SP.MUL + (1 - SP.MUL) * (1 - t / SP.RAMP);
}
export function spikeProblems() {
    const bad = [], c = candidates(); if (c.length < 8) bad.push('too few spike nodes (' + c.length + ')');
    if (SP.MUL < 0.2) bad.push('the slowdown multiplier is below the 0.2 floor of driveStep');
    for (let t = SP.RAMP; t > 0; t -= 0.05) if (Math.abs(speedMul(t) - speedMul(t - 0.05)) > 0.05) bad.push('speed multiplier jumps near ' + t.toFixed(2) + ' s');
    for (const i of c) { const r = stripRect(i); if (!r || r.x1 < r.x0 || r.z1 < r.z0) bad.push('node ' + i + ' has no strip rectangle'); }
    return bad;
}
