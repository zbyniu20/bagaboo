// ==========================================
// BECOME THE MONSTER: TOTEMY UCIECZKI (czysta logika, bez THREE; 3D i runda w levels/monster.js, testy: tests/modes/monster.mjs blok "totems").
// Na każdej mapie rundy stoją 3 totemy i zamknięta brama. Ocalały, który stoi przy totemie (głowa w promieniu R), zapala go w NEED sekund (szybciej, gdy stoi was kilku);
// bez nikogo postęp opada, a potwór bliżej niż DANGER wstrzymuje zapalanie. Każdy zapalony totem błyska słupem światła i dźwiękiem, które słyszy też potwór.
// Gdy płoną wszystkie trzy, brama się otwiera: kto przez nią przejdzie (głowa w promieniu GATE_R), ucieka (bezpieczny do końca rundy, premia BONUS).
// Rozmieszczenie jest z danych mapy i ziarna (placeTotems), więc każdy klient liczy je sam; przez sieć idą tylko postępy, flaga bramy i lista uciekinierów (cleanTotems).
// Liczy TYLKO host albo gracz solo z własnego widoku pozycji głów.
// ==========================================
export const TOTEM = { COUNT: 3, R: 1.8, VERT: 2.4, NEED: 4, DECAY: 0.5, DANGER: 3.0, GATE_R: 1.8, BONUS: 150, CELL: 1.0, CLEAR: 1.0, MAX_ESC: 16 };
const fin = (v) => typeof v === 'number' && isFinite(v);
function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

// Kolumna gracza na podłodze (0..1,6 m) jest wolna, gdy żadna bryła wyższa niż 0,45 m nie wchodzi w kwadrat o połowie boku m wokół (x, z)
const blocks = (b, x, z, m) => b.y + b.h / 2 > 0.45 && b.y - b.h / 2 < 1.6 && Math.abs(x - b.x) < b.w / 2 + m && Math.abs(z - b.z) < b.d / 2 + m;
export const floorFree = (boxes, x, z, m) => !boxes.some(b => blocks(b, x, z, m));

// Komórki siatki (krok CELL) osiągalne pieszo po podłodze od startów ocalałych: [{ x, z }]
export function reachableCells(md) {
    const A = md.A, boxes = md.boxes.concat(md.inst || []), C = TOTEM.CELL, n = Math.floor((2 * A - 2) / C) + 1, x0 = -A + 1;
    const key = (i, j) => i * n + j, ok = new Map(), at = (i, j) => { const k = key(i, j); if (!ok.has(k)) ok.set(k, floorFree(boxes, x0 + i * C, x0 + j * C, 0.3)); return ok.get(k); };
    const seen = new Set(), q = [], out = [];
    for (const s of md.survivors || []) { const i = Math.round((s[0] - x0) / C), j = Math.round((s[2] - x0) / C); if (i >= 0 && j >= 0 && i < n && j < n && at(i, j) && !seen.has(key(i, j))) { seen.add(key(i, j)); q.push([i, j]); } }
    while (q.length) {
        const [i, j] = q.pop(); out.push({ x: x0 + i * C, z: x0 + j * C });
        for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const a = i + di, b = j + dj; if (a < 0 || b < 0 || a >= n || b >= n || seen.has(key(a, b)) || !at(a, b)) continue; seen.add(key(a, b)); q.push([a, b]); }
    }
    return out;
}

// Totemy i brama dla mapy: { totems: [[x, z, y podłogi] x3], gate: [x, z, y] } albo null (lobby, brak startów, za mało miejsca). Deterministycznie z ziarna.
// Kandydaci: osiągalne komórki podłogi; mapa z kryjówkami (stacja: perony i tory są na innych wysokościach) stawia totemy w wagonach, poczekalniach i kioskach (HIDE_KINDS),
// a brama idzie w punkt najdalszy od startów ocalałych spośród podłogi i tych kryjówek.
export const HIDE_KINDS = ['car', 'room', 'kiosk'];
export function placeTotems(md, seed) {
    if (!md || md.pads || !md.survivors || !md.survivors.length) return null;
    const boxes = md.boxes.concat(md.inst || []), R = rng((seed | 0) * 7919 + 17), A = md.A;
    const shuffle = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = (R() * (i + 1)) | 0; const t = a[i]; a[i] = a[j]; a[j] = t; } return a; };
    const floor = reachableCells(md).filter(c => floorFree(boxes, c.x, c.z, TOTEM.CLEAR) && Math.abs(c.x) < A - 2 && Math.abs(c.z) < A - 2).map(c => [c.x, c.z, 0]);
    const hides = (md.hides || []).filter(h => HIDE_KINDS.includes(h[3]) && fin(h[0]) && fin(h[1]) && fin(h[2])).map(h => [h[0], h[2], h[1]]);
    const cand = shuffle(hides.length >= TOTEM.COUNT ? hides : floor), gates = floor.concat(hides);
    const far = (c, pts, d) => pts.every(p => Math.hypot(p[0] - c[0], p[1] - c[1]) >= d);
    const starts = md.survivors.map(s => [s[0], s[2]]), mon = [md.monster[0], md.monster[2]];
    for (const k of [0.6, 0.5, 0.4, 0.3, 0.2]) {   // największy możliwy rozrzut: najpierw 0,6 A między totemami, potem mniej
        const tot = [];
        for (const c of cand) { if (tot.length >= TOTEM.COUNT) break; if (far(c, tot, A * k) && far(c, starts, 6) && far(c, [mon], 6)) tot.push(c); }
        if (tot.length < TOTEM.COUNT) continue;
        let gate = null, best = -1;   // brama: najdalej od startów ocalałych (trzeba przebiec przez mapę), nie przy totemie i nie na starcie potwora
        for (const c of gates) { if (!far(c, tot, A * 0.3) || !far(c, [mon], 8)) continue; const d = Math.min(...starts.map(s => Math.hypot(s[0] - c[0], s[1] - c[1]))); if (d > best) { best = d; gate = c; } }
        if (gate) return { totems: tot.map(c => c.slice()), gate: gate.slice() };
    }
    return null;
}

export const newTotems = () => ({ p: [0, 0, 0], open: false, esc: [] });
export const isLit = (st, i) => st.p[i] >= TOTEM.NEED;
export const litCount = (st) => st.p.filter(v => v >= TOTEM.NEED).length;

// Krok hosta. heads: [{ id, x, y, z }] żywych ocalałych (bez potwora i złapanych); mon: { x, z } albo null; pl: wynik placeTotems (z wysokością podłogi każdego punktu).
// Zwraca { st, events: [{ type: 'lit', i } | { type: 'open' } | { type: 'escape', id }] }
export function totemStep(st, dt, heads, mon, pl) {
    const ev = []; if (!pl || !(dt > 0)) return { st: st, events: ev };
    const live = heads.filter(h => h && !st.esc.includes(h.id) && fin(h.x) && fin(h.y) && fin(h.z));
    const near = (h, q, r) => Math.hypot(h.x - q[0], h.z - q[1]) < r && Math.abs(h.y - q[2] - 1.4) < TOTEM.VERT;
    const p = st.p.map((v, i) => {
        if (v >= TOTEM.NEED) return v;
        const q = pl.totems[i], n = live.filter(h => near(h, q, TOTEM.R)).length;
        if (mon && Math.hypot(mon.x - q[0], mon.z - q[1]) < TOTEM.DANGER) return v;   // potwór pilnuje totemu: postęp stoi
        const nv = Math.max(0, Math.min(TOTEM.NEED, v + (n ? dt * (1 + 0.5 * (n - 1)) : -TOTEM.DECAY * dt)));
        if (nv >= TOTEM.NEED) ev.push({ type: 'lit', i: i });
        return nv;
    });
    let open = st.open, esc = st.esc;
    if (!open && p.every(v => v >= TOTEM.NEED)) { open = true; ev.push({ type: 'open' }); }
    if (open) for (const h of live) if (near(h, pl.gate, TOTEM.GATE_R) && esc.length < TOTEM.MAX_ESC) { esc = esc.concat([h.id]); ev.push({ type: 'escape', id: h.id }); }
    return { st: { p: p, open: open, esc: esc }, events: ev };
}

// Dane z sieci: postępy [p0, p1, p2] w zakresie 0..NEED, flaga bramy 0/1, uciekinierzy jako krótkie napisy (bez powtórzeń, limit)
export function cleanTotems(tm, es) {
    if (!Array.isArray(tm) || tm.length !== TOTEM.COUNT + 1) return null;
    const p = tm.slice(0, TOTEM.COUNT).map(v => fin(v) ? Math.max(0, Math.min(TOTEM.NEED, v)) : 0), esc = [];
    if (Array.isArray(es)) for (const id of es) if (typeof id === 'string' && id.length > 0 && id.length <= 64 && !esc.includes(id) && esc.length < TOTEM.MAX_ESC) esc.push(id);
    return { p: p, open: tm[TOTEM.COUNT] === 1 && p.every(v => v >= TOTEM.NEED), esc: esc };
}
