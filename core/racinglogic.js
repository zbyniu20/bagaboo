// ==========================================
// WYŚCIGI (Racing League): czyste funkcje, bez importów, testowane w Node (tests/modes/racing.mjs).
// Tory to dane: pętla z narożników (płyty) i odcinków między nimi (płyty, przyspieszacze, błoto, trampoliny, ruchome platformy),
// plus skróty na linach przez narożnik. Przejezdność toru jest sprawdzana tymi samymi progami co mapy Warsztatu
// (przerwa do 1,4 m, stopień do 1,0 m; z trampoliny wyżej i dalej). Bramki stoją w połowie każdego odcinka; okrążenie to wszystkie
// bramki po kolei. Postęp gracza liczy się z odcinka między dwiema kolejnymi pozycjami: liczy się tylko następna bramka, tylko w przód,
// a skok o więcej niż TELEPORT m (odrodzenie, teleport) nie przecina niczego. Host liczy postęp wszystkich z pozycji, które sam widzi.
// ==========================================
export const RL = { GAP: 1.4, RISE: 1.0, TRAMP_GAP: 2.0, TRAMP_RISE: 3.2, ROPE_GAP: 5.2, TELEPORT: 12, THICK: 0.4, MAX_IDS: 16, MAX_T: 999 };
export const KINDS = ['slab', 'boost', 'mud', 'tramp', 'mover'];
export const GP_POINTS = [10, 7, 5, 3, 2, 1];
export const RIVALS = [{ id: 'gold', name: 'Goldie', medal: 3 }, { id: 'silver', name: 'Silvio', medal: 2 }, { id: 'bronze', name: 'Bronn', medal: 1 }];
export const MEDAL_NAMES = ['', 'BRONZE', 'SILVER', 'GOLD'];
const num = (v) => typeof v === 'number' && Number.isFinite(v);
const r1 = (v) => Math.round(v * 10) / 10;

// ---------- budowa toru z opisu ----------
// def.pts: narożniki [x, z, wysokość górnej ścianki] w kolejności jazdy (pętla wraca do pierwszego, odcinki tylko wzdłuż osi).
// def.legs[i]: odcinek z narożnika i do i+1: seg (długość płyty), gap (przerwa), k (wzór rodzajów płyt), tops (jawne wysokości),
// amp i sp (ruchome platformy: zasięg w poprzek i tempo). def.ropes: skróty [odcinek, płyt przed narożnikiem, płyt za narożnikiem].
function buildTrack(def) {
    const P = def.pts, m = P.length, pieces = [], route = [], gates = [], corners = [], legDir = [];
    const size = (i) => i === 0 ? def.pad : def.corner;
    for (let i = 0; i < m; i++) {
        const a = P[i], b = P[(i + 1) % m], dx = Math.sign(b[0] - a[0]), dz = Math.sign(b[1] - a[1]);
        legDir.push([dx, dz]);
    }
    for (let i = 0; i < m; i++) {
        const c = { k: 'slab', x: P[i][0], z: P[i][1], top: P[i][2], w: size(i), d: size(i), corner: i };
        corners.push(pieces.length); route.push(pieces.length); pieces.push(c);
        const a = P[i], b = P[(i + 1) % m], [dx, dz] = legDir[i], leg = def.legs[i];
        const len = Math.abs(b[0] - a[0]) + Math.abs(b[1] - a[1]), avail = len - size(i) / 2 - size((i + 1) % m) / 2;
        const n = leg.tops ? leg.tops.length : Math.max(1, Math.round((avail - leg.gap) / (leg.seg + leg.gap)));
        const segLen = (avail - (n + 1) * leg.gap) / n, s0 = size(i) / 2;
        for (let j = 0; j < n; j++) {
            const along = s0 + leg.gap + segLen / 2 + j * (segLen + leg.gap);
            const top = leg.tops ? leg.tops[j] : a[2] + (b[2] - a[2]) * (j + 1) / (n + 1);
            const k = leg.k ? leg.k[j % leg.k.length] : 'slab';
            const p = { k: k, x: a[0] + dx * along, z: a[1] + dz * along, top: r1(top), w: dx ? segLen : def.w, d: dz ? segLen : def.w, leg: i };
            if (k === 'mover') { p.ax = dx ? 'z' : 'x'; p.amp = leg.amp || 1.5; p.sp = leg.sp || 0.7; p.ph = j * 1.3; }
            route.push(pieces.length); pieces.push(p);
        }
        // Bramka w połowie odcinka, w poprzek toru, przodem w kierunku jazdy
        const half = size(i) / 2 + avail / 2, gy = a[2] + (b[2] - a[2]) / 2;
        gates.push({ x: a[0] + dx * half, z: a[1] + dz * half, y: r1(gy), dx: dx, dz: dz, hw: def.w / 2 + 1.5, leg: i });
    }
    const ropes = (def.ropes || []).map(([leg, before, after]) => {
        const next = (leg + 1) % m, from = corners[next] - before, to = corners[next] + after, A = pieces[from], B = pieces[to];
        return { from: from, to: to, x: r1((A.x + B.x) / 2), z: r1((A.z + B.z) / 2), anchor: Math.max(A.top, B.top) + 6.5, bottom: Math.min(A.top, B.top) + 0.9, leg: leg };
    });
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity, maxY = 0, minY = Infinity;
    for (const p of pieces) {
        const ex = p.ax === 'x' ? p.amp : 0, ez = p.ax === 'z' ? p.amp : 0;
        minX = Math.min(minX, p.x - p.w / 2 - ex); maxX = Math.max(maxX, p.x + p.w / 2 + ex); minZ = Math.min(minZ, p.z - p.d / 2 - ez); maxZ = Math.max(maxZ, p.z + p.d / 2 + ez);
        maxY = Math.max(maxY, p.top); minY = Math.min(minY, p.top);
    }
    const t = { id: def.id, name: def.name, laps: def.laps, level: def.level, color: def.color, edge: def.edge, sky: def.sky, pieces: pieces, route: route, gates: gates, corners: corners, ropes: ropes, legDir: legDir,
        bounds: { minX: minX - 8, maxX: maxX + 8, minZ: minZ - 8, maxZ: maxZ + 8, maxY: maxY + 14 }, fallY: minY - 5 };
    t.lapLen = lapLength(t); t.medals = medalsOf(t);
    return t;
}
// Długość okrążenia po środku toru (narożnik do narożnika)
function lapLength(t) { let s = 0; const c = t.corners.map(i => t.pieces[i]); for (let i = 0; i < c.length; i++) { const a = c[i], b = c[(i + 1) % c.length]; s += Math.hypot(b.x - a.x, b.z - a.z) + Math.abs(b.top - a.top); } return r1(s); }
// Czasy medali z długości trasy: złoto wymaga prawie pełnej prędkości i przyspieszaczy, brąz to spokojny bieg
export function medalsOf(t) { const L = t.lapLen * t.laps, k = t.level || 1; return [0, Math.round(L / 2.0 * k + 20), Math.round(L / 2.6 * k + 10), Math.round(L / 3.3 * k + 4)]; }

export const TRACKS = [
    buildTrack({ id: 'sunny', name: 'Sunny Circuit', laps: 3, level: 1, w: 4, pad: 8, corner: 4.4, color: 0x5aa0e0, edge: 0xfff0a0, sky: 'day',
        pts: [[0, 0, 1], [0, -30, 1], [20, -30, 2.4], [20, 0, 1.6]],
        legs: [{ seg: 3.2, gap: 0.7, k: ['slab', 'slab', 'boost'] }, { seg: 2.6, gap: 0.9 }, { seg: 3, gap: 0.8, k: ['slab', 'boost'] }, { seg: 3, gap: 0.6 }] }),
    buildTrack({ id: 'canyon', name: 'Bounce Canyon', laps: 2, level: 1.12, w: 3.6, pad: 8, corner: 4.2, color: 0xd08a4a, edge: 0xffd070, sky: 'dusk',
        pts: [[0, 0, 1], [0, -32, 1], [-22, -32, 4.6], [-22, 0, 2.2]],
        legs: [{ seg: 2.6, gap: 1.0, k: ['slab', 'mud', 'slab', 'boost'] }, { tops: [1.2, 1.0, 4.0, 4.4], seg: 3, gap: 1.0, k: ['slab', 'tramp', 'slab', 'slab'] },
            { seg: 2.2, gap: 1.1, k: ['slab', 'mover', 'slab', 'mover'], amp: 1.6, sp: 0.6 }, { seg: 2.6, gap: 1.0, k: ['slab', 'boost', 'mud'] }] }),
    buildTrack({ id: 'jungle', name: 'Jungle Run', laps: 2, level: 1.2, w: 3.2, pad: 8, corner: 4, color: 0x4a9a4a, edge: 0xc8ff80, sky: 'jungle',
        pts: [[0, 0, 1], [0, -24, 1], [16, -24, 2.2], [16, -44, 3.2], [-10, -44, 4.4], [-10, 0, 1.8]],
        legs: [{ seg: 2.6, gap: 1.1, k: ['slab', 'boost'] }, { seg: 2.4, gap: 1.2, k: ['slab', 'mud', 'slab'] }, { seg: 2.2, gap: 1.0, k: ['slab', 'mover', 'slab'], amp: 1.4, sp: 0.8 },
            { seg: 2.4, gap: 1.2, k: ['slab', 'slab', 'boost'] }, { tops: [4.4, 4.0, 3.6, 3.2, 1.2, 3.0, 2.8, 2.6, 2.4, 2.2], seg: 2.6, gap: 1.2, k: ['slab', 'slab', 'slab', 'slab', 'tramp', 'slab', 'mover', 'slab', 'boost', 'slab'], amp: 1.2, sp: 0.7 },
            { seg: 2.4, gap: 1.0 }],
        ropes: [[1, 1, 1], [3, 1, 1]] })
];
export const trackIndex = (id) => TRACKS.findIndex(t => t.id === id);
export const validTrack = (i) => Number.isInteger(i) && i >= 0 && i < TRACKS.length;

// ---------- przejezdność ----------
function rectGap(A, B, oa, ob) {
    const ax = A.x + (A.ax === 'x' ? oa : 0), az = A.z + (A.ax === 'z' ? oa : 0), bx = B.x + (B.ax === 'x' ? ob : 0), bz = B.z + (B.ax === 'z' ? ob : 0);
    const gx = Math.max(0, Math.abs(bx - ax) - (A.w + B.w) / 2), gz = Math.max(0, Math.abs(bz - az) - (A.d + B.d) / 2);
    return Math.hypot(gx, gz);
}
// Najmniejsza przerwa między płytami (ruchoma platforma podjeżdża: liczy się jej najbliższe położenie)
export function gapOf(A, B) {
    const offs = (p) => p.k === 'mover' ? [-p.amp, -p.amp / 2, 0, p.amp / 2, p.amp] : [0];
    let g = Infinity; for (const a of offs(A)) for (const b of offs(B)) g = Math.min(g, rectGap(A, B, a, b));
    return r1(g * 100) / 100;
}
// Czy z płyty A da się dostać na B (skok, stopień w górę, z trampoliny wyżej i dalej; w dół zawsze)
export function hopOk(A, B) {
    const g = gapOf(A, B), rise = B.top - A.top;
    if (A.k === 'tramp') return g <= RL.TRAMP_GAP && rise <= RL.TRAMP_RISE;
    return g <= RL.GAP && rise <= RL.RISE + 1e-9;
}
// Lista błędów toru (pusta = tor przejezdny w obie strony pętli i z poprawnymi bramkami i skrótami)
export function trackErrors(t) {
    const e = [], R = t.route, P = t.pieces;
    for (let i = 0; i < R.length; i++) { const A = P[R[i]], B = P[R[(i + 1) % R.length]]; if (!hopOk(A, B)) e.push(t.id + ': hop ' + i + ' gap ' + gapOf(A, B) + ' rise ' + r1(B.top - A.top)); }
    for (const p of P) { if (!KINDS.includes(p.k)) e.push(t.id + ': bad kind ' + p.k); if (!(p.w > 0.8 && p.d > 0.8)) e.push(t.id + ': piece too small'); }
    if (t.gates.length !== t.corners.length) e.push(t.id + ': one gate per leg');
    t.gates.forEach((g, i) => { if (Math.abs(g.dx) + Math.abs(g.dz) !== 1) e.push(t.id + ': gate ' + i + ' direction'); });
    for (const r of t.ropes) {
        const ia = R.indexOf(r.from), ib = R.indexOf(r.to);
        if (ia < 0 || ib < 0 || ib <= ia) e.push(t.id + ': rope must go forward on the route');
        const g = gapOf(P[r.from], P[r.to]); if (g > RL.ROPE_GAP || g <= RL.GAP) e.push(t.id + ': rope gap ' + g);
        // Skrót nie może ominąć bramki: obie płyty między tą samą parą bramek (za bramką odcinka i przed bramką następnego)
        const gateA = t.gates[r.leg], gateB = t.gates[(r.leg + 1) % t.gates.length], A = P[r.from], B = P[r.to];
        const ahead = (g2, p) => (p.x - g2.x) * g2.dx + (p.z - g2.z) * g2.dz;
        if (!(ahead(gateA, A) > 0 && ahead(gateB, B) < 0)) e.push(t.id + ': rope skips a gate');
    }
    return e;
}

// ---------- bramki i postęp ----------
// Czy odcinek p -> q (pozycje głowy {x, y, z}) przecina bramkę w przód. Odcinek dłuższy niż TELEPORT (odrodzenie) nie liczy się.
export function crossGate(g, p, q) {
    if (!p || !q || ![p.x, p.y, p.z, q.x, q.y, q.z].every(num)) return false;
    if (Math.hypot(q.x - p.x, q.y - p.y, q.z - p.z) > RL.TELEPORT) return false;
    const sp = (p.x - g.x) * g.dx + (p.z - g.z) * g.dz, sq = (q.x - g.x) * g.dx + (q.z - g.z) * g.dz;
    if (!(sp < 0 && sq >= 0)) return false;
    const k = sp / (sp - sq), ix = p.x + (q.x - p.x) * k, iy = p.y + (q.y - p.y) * k, iz = p.z + (q.z - p.z) * k;
    const lat = Math.abs((ix - g.x) * -g.dz + (iz - g.z) * g.dx);
    return lat <= g.hw && iy > g.y - 3 && iy < g.y + 7;
}
// Postęp: g = liczba przebytych bramek (okrążenie = gates.length). Zwraca { g, ev: '' | 'cp' | 'lap' | 'finish' }.
export function advance(t, g, p, q) {
    const n = t.gates.length, total = n * t.laps;
    if (!Number.isInteger(g) || g < 0 || g >= total) return { g: Number.isInteger(g) ? Math.max(0, Math.min(total, g)) : 0, ev: '' };
    if (!crossGate(t.gates[g % n], p, q)) return { g: g, ev: '' };
    const ng = g + 1;
    return { g: ng, ev: ng >= total ? 'finish' : (ng % n === 0 ? 'lap' : 'cp') };
}
export const lapOf = (t, g) => Math.min(t.laps, Math.floor(g / t.gates.length) + 1);
export const totalGates = (t) => t.gates.length * t.laps;
// Odrodzenie: narożnik przed ostatnią przebytą bramką (kara: kawałek odcinka trzeba przebiec jeszcze raz), na starcie płyta startowa
export function respawnOf(t, g) {
    const k = g > 0 ? (g - 1) % t.gates.length : 0, c = t.pieces[t.corners[k]];
    return [c.x, c.top + 1.0, c.z];
}
// Miejsca startowe na płycie startowej: rząd w poprzek toru, za linią
export function gridOf(t, n) {
    const c = t.pieces[t.corners[0]], [dx, dz] = t.legDir[0], out = [];
    for (let i = 0; i < n; i++) { const lat = (i % 4 - 1.5) * 1.6, back = -1.6 - Math.floor(i / 4) * 1.6; out.push([c.x - dz * lat + dx * back, c.top + 1.0, c.z + dx * lat + dz * back]); }
    return out;
}
// Klasyfikacja: najpierw ci na mecie (kolejność mety), potem więcej bramek, potem bliżej następnej bramki
export function standings(t, entries, order) {
    const fin = (order || []).filter(id => entries.some(e => e.id === id));
    const rest = entries.filter(e => !fin.includes(e.id)).map(e => ({ id: e.id, g: e.g, d: e.pos ? distToGate(t, e.g, e.pos) : 999 }));
    rest.sort((a, b) => b.g - a.g || a.d - b.d || (a.id < b.id ? -1 : 1));
    return fin.concat(rest.map(e => e.id));
}
export function distToGate(t, g, p) { const gate = t.gates[Math.min(g, totalGates(t) - 1) % t.gates.length]; return num(p.x) && num(p.z) ? Math.hypot(p.x - gate.x, p.z - gate.z) : 999; }

// ---------- medale, rywale, punkty ----------
export const medalOf = (t, sec) => !num(sec) || sec <= 0 ? 0 : (sec <= t.medals[3] ? 3 : (sec <= t.medals[2] ? 2 : (sec <= t.medals[1] ? 1 : 0)));
// Trasa rywala: łamana przez narożniki (pętla x okrążenia); rywal biegnie stałym tempem i kończy dokładnie w czasie swojego medalu
export function rivalPos(t, medal, sec) {
    const T = t.medals[medal], c = t.corners.map(i => t.pieces[i]), n = c.length, f = Math.max(0, Math.min(1, sec / T));
    let s = f * t.lapLen * t.laps; s = s >= t.lapLen * t.laps ? t.lapLen * t.laps : s % t.lapLen;
    if (f >= 1) return { x: c[0].x, y: c[0].top, z: c[0].z, done: true };
    for (let i = 0; i < n; i++) {
        const a = c[i], b = c[(i + 1) % n], len = Math.hypot(b.x - a.x, b.z - a.z) + Math.abs(b.top - a.top);
        if (s <= len) { const k = s / len; return { x: a.x + (b.x - a.x) * k, y: a.top + (b.top - a.top) * k, z: a.z + (b.z - a.z) * k, done: false }; }
        s -= len;
    }
    return { x: c[0].x, y: c[0].top, z: c[0].z, done: false };
}
// Miejsce gracza wśród rywali w biegu solo (rywale kończą w czasach złota, srebra, brązu)
export const placeVsRivals = (t, sec) => 1 + RIVALS.filter(r => !num(sec) || t.medals[r.medal] < sec).length;
// Punkty Grand Prix za kolejność mety (gracze bez mety nie dostają punktów); zwraca nową tabelę
export function addPoints(pts, order) { const out = Object.assign({}, pts || {}); (order || []).forEach((id, i) => { out[id] = (out[id] || 0) + (GP_POINTS[i] || 0); }); return out; }
// Kolejność w tabeli Grand Prix: więcej punktów wyżej, przy remisie kolejność z ostatniego wyścigu
export function gpOrder(pts, last) { const ids = Object.keys(pts || {}); return ids.sort((a, b) => (pts[b] - pts[a]) || (rank(last, a) - rank(last, b)) || (a < b ? -1 : 1)); }
const rank = (order, id) => { const i = (order || []).indexOf(id); return i < 0 ? 99 : i; };
// Głosowanie na następny tor: najwięcej głosów; remis albo brak głosów = obecny tor, jeśli jest wśród remisowych, inaczej najniższy numer
export function tally(votes, current) {
    const c = new Array(TRACKS.length).fill(0); for (const id in votes || {}) if (validTrack(votes[id])) c[votes[id]]++;
    const best = Math.max(...c); if (best === 0) return current;
    const top = c.map((v, i) => v === best ? i : -1).filter(i => i >= 0);
    return top.includes(current) ? current : top[0];
}
// Nagroda za bieg: medal lepszy niż dotąd (jednorazowo za każdy poziom medalu), miejsce w wyścigu z innymi, zwycięstwo w Grand Prix
export const MEDAL_BONUS = [0, 75, 150, 300];
export function runReward(o) {
    let b = 0; for (let m = (o.prevMedal || 0) + 1; m <= (o.medal || 0); m++) b += MEDAL_BONUS[m];
    const race = o.players >= 2 ? (o.place === 1 ? 200 : (o.place === 2 ? 100 : (o.place > 0 ? 40 : 0))) : 0;
    return { medal: b, race: race, cup: o.cupWin ? 400 : 0 };
}

// ---------- zapis (SAVE.racing) ----------
export function normalizeRacing(raw) {
    const s = raw && typeof raw === 'object' ? raw : {}, best = {}, medal = {};
    for (const t of TRACKS) {
        const b = s.best && s.best[t.id]; if (num(b) && b > 0 && b <= RL.MAX_T) best[t.id] = r1(b);
        const m = s.medal && s.medal[t.id]; if (Number.isInteger(m) && m >= 0 && m <= 3) medal[t.id] = m;
    }
    const cnt = (v) => Number.isInteger(v) && v >= 0 && v < 1e7 ? v : 0;
    return { v: 1, best: best, medal: medal, races: cnt(s.races), wins: cnt(s.wins), cups: cnt(s.cups) };
}
// Wynik biegu na torze: rekord, medal (najlepszy dotąd zostaje), licznik biegów. Zwraca { state, record, medal, prevMedal }
export function applyRun(save, trackId, sec, won) {
    const s = normalizeRacing(save), t = TRACKS[trackIndex(trackId)]; if (!t || !num(sec) || sec <= 0) return { state: s, record: false, medal: 0, prevMedal: 0 };
    const prev = s.best[t.id], record = prev === undefined || sec < prev, m = medalOf(t, sec), pm = s.medal[t.id] || 0;
    if (record) s.best[t.id] = r1(sec);
    s.medal[t.id] = Math.max(pm, m); s.races++; if (won) s.wins++;
    return { state: s, record: record, medal: m, prevMedal: pm };
}
export const allGold = (save) => TRACKS.every(t => (normalizeRacing(save).medal[t.id] || 0) === 3);

// ---------- sieć ----------
export const PHASES = ['wait', 'countdown', 'race', 'results'];
const okId = (id) => typeof id === 'string' && id.length > 0 && id.length <= 64 && /^[A-Za-z0-9_-]+$/.test(id);
// Akcja gościa do hosta: głos na tor (numer toru). Wszystko inne odpada.
export function cleanAction(raw) { if (!raw || typeof raw !== 'object' || raw.k !== 'vote' || !validTrack(raw.v)) return null; return { k: 'vote', v: raw.v }; }
// Dane toru od hosta (sendFollow): numer toru i runda Grand Prix (-1 = zwykły wyścig)
export function cleanData(raw) {
    if (!raw || typeof raw !== 'object' || !validTrack(raw.t)) return null;
    const gp = Number.isInteger(raw.gp) && raw.gp >= -1 && raw.gp < TRACKS.length ? raw.gp : -1;
    return { t: raw.t, gp: gp };
}
function cleanMap(raw, max, int) {
    const out = {}; if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
    let n = 0; for (const k of Object.keys(raw)) { if (n >= RL.MAX_IDS) break; const v = raw[k]; if (okId(k) && num(v) && v >= 0 && v <= max && (!int || Number.isInteger(v))) { out[k] = v; n++; } }
    return out;
}
// Stan wyścigu od hosta (co 0,2 s). null, gdy coś jest nie tak (gość zostaje przy poprzednim stanie)
export function cleanState(raw) {
    if (!raw || typeof raw !== 'object' || !PHASES.includes(raw.ph) || !num(raw.t) || raw.t < 0 || raw.t > RL.MAX_T || !validTrack(raw.tr)) return null;
    const t = TRACKS[raw.tr], ord = Array.isArray(raw.ord) ? raw.ord.filter(okId).slice(0, RL.MAX_IDS) : [];
    return {
        ph: raw.ph, t: raw.t, tr: raw.tr, ord: ord.filter((id, i) => ord.indexOf(id) === i), tm: cleanMap(raw.tm, RL.MAX_T, false), pg: cleanMap(raw.pg, totalGates(t), true),
        gp: cleanMap(raw.gp, GP_POINTS[0] * TRACKS.length, true), rd: Number.isInteger(raw.rd) && raw.rd >= -1 && raw.rd < TRACKS.length ? raw.rd : -1,
        vt: (Array.isArray(raw.vt) && raw.vt.length === TRACKS.length && raw.vt.every(v => Number.isInteger(v) && v >= 0 && v <= RL.MAX_IDS)) ? raw.vt.slice() : TRACKS.map(() => 0),
        n: Number.isInteger(raw.n) && raw.n >= 1 && raw.n <= RL.MAX_IDS ? raw.n : 1
    };
}
