// ==========================================
// SCARY GTA: OKRĄG POSZUKIWAŃ (czysta logika, bez THREE i sieci). Jak w GTA V: policja traci cię z oczu, a w miejscu, gdzie widziano cię ostatnio, powstaje okrąg poszukiwań
// (promień rośnie z gwiazdkami). Gwiazdki znikają, gdy wyjdziesz z okręgu i przez LOSE_T sekund nikt cię nie widzi. Okrąg powoli się zwęża (SHRINK), więc zostawanie w środku
// nie jest wygodne. Zwykłe wygaszanie ciepła (heatStep) działa jak dotąd: okrąg to DRUGA droga do spokoju, nie zastępuje pierwszej.
// Liczy HOST albo solo z własnego widoku graczy (jak ciepło); goście dostają okręgi w migawce `sc` i przyjmują je tylko przez cleanSearch (tylko do rysowania na telefonie i HUD).
// Nic nie płaci i nie zmienia zasad PvP poza tym, że gracz ucieka z poszukiwania szybciej. W CO-OP (wspólne ciepło) okrąg nie działa. Testy: tests/logic.mjs (blok "okrąg poszukiwań").
// ==========================================
const fin = (n) => typeof n === 'number' && Number.isFinite(n);
const clamp = (n, a, b) => Math.max(a, Math.min(b, n));
export const SEARCH = {
    R: [0, 45, 70, 95, 125, 160],   // promień okręgu wg gwiazdek
    LOSE_T: 5,                       // tyle sekund poza okręgiem i poza wzrokiem policji zeruje gwiazdki
    SHRINK: 0.4,                     // o tyle (ułamek) okrąg zwęża się w ciągu EXPIRE sekund
    EXPIRE: 120,
    MIN_R: 25,
    MAX_ENTRIES: 10
};
export const newSearch = () => ({ on: false, x: 0, z: 0, r: 0, out: 0, age: 0 });
// Promień po zwężeniu
export const radiusNow = (s) => s.on ? Math.max(SEARCH.MIN_R, s.r * (1 - SEARCH.SHRINK * clamp(s.age / SEARCH.EXPIRE, 0, 1))) : 0;
export const inside = (s, x, z) => s.on && Math.hypot(x - s.x, z - s.z) <= radiusNow(s);
// Krok czasu: o = { stars, seen, x, z }. Zwraca { s, lost } (lost = true tylko w chwili zgubienia pościgu: wołający zeruje ciepło)
export function searchStep(s0, dt, o) {
    const d = clamp(+dt || 0, 0, 0.5), stars = clamp(Math.floor(+o.stars || 0), 0, 5);
    if (stars < 1) return { s: newSearch(), lost: false };
    const R = SEARCH.R[stars];
    if (o.seen) return { s: { on: true, x: o.x, z: o.z, r: R, out: 0, age: 0 }, lost: false };
    if (!s0 || !s0.on) return { s: { on: true, x: o.x, z: o.z, r: R, out: 0, age: 0 }, lost: false };   // gwiazdki bez żadnego widzenia (alarm, strzał): okrąg wokół gracza
    const s = { on: true, x: s0.x, z: s0.z, r: Math.max(s0.r, R), out: s0.out, age: s0.age + d };
    if (inside(s, o.x, o.z)) s.out = 0;
    else { s.out += d; if (s.out >= SEARCH.LOSE_T) return { s: newSearch(), lost: true }; }
    return { s: s, lost: false };
}
// Ile sekund zostało do zgubienia pościgu (gdy gracz jest poza okręgiem), albo -1
export const outLeft = (s, x, z) => s.on && !inside(s, x, z) ? Math.max(0, SEARCH.LOSE_T - s.out) : -1;
// Dystans do krawędzi okręgu (dodatni = jeszcze w środku)
export const edgeDist = (s, x, z) => s.on ? radiusNow(s) - Math.hypot(x - s.x, z - s.z) : 0;

// ----- sieć: mapa id -> [x, z, r, out]; gość przyjmuje ją TYLKO przez cleanSearch -----
export function snapSearch(map) {
    const out = {}; let n = 0;
    for (const id of Object.keys(map || {})) { const s = map[id]; if (!s || !s.on) continue; if (n++ >= SEARCH.MAX_ENTRIES) break; out[id] = [+s.x.toFixed(1), +s.z.toFixed(1), +radiusNow(s).toFixed(1), +s.out.toFixed(1)]; }
    return out;
}
const tidy = (id) => { const s = typeof id === 'string' ? id.replace(/[^\w:.-]/g, '').slice(0, 48) : ''; return s || null; };
export function cleanSearch(m) {
    const out = {}; if (!m || typeof m !== 'object' || Array.isArray(m)) return out; let n = 0;
    for (const k of Object.keys(m)) {
        if (n >= SEARCH.MAX_ENTRIES) break; const id = tidy(k), a = m[k];
        if (!id || !Array.isArray(a) || a.length < 4 || !a.slice(0, 4).every(fin)) continue;
        out[id] = { on: true, x: clamp(a[0], -2000, 2000), z: clamp(a[1], -2000, 2000), r: clamp(a[2], SEARCH.MIN_R, SEARCH.R[5]), out: clamp(a[3], 0, SEARCH.LOSE_T), age: 0 }; n++;
    }
    return out;
}

// ----- kontrola spójności (test) -----
export function searchProblems() {
    const bad = [], S = SEARCH;
    if (S.R.length !== 6 || S.R[0] !== 0) bad.push('search radii must have six entries starting with 0');
    for (let i = 2; i < 6; i++) if (!(S.R[i] > S.R[i - 1])) bad.push('search radius does not grow with stars');
    if (!(S.R[1] * (1 - S.SHRINK) >= S.MIN_R)) bad.push('the smallest circle shrinks below the minimum');
    // symulacja: widziany, potem ucieczka z okręgu (stoi 5 m dalej niż krawędź) kończy się zgubieniem w LOSE_T sekund
    let s = searchStep(null, 0.1, { stars: 3, seen: true, x: 0, z: 0 }).s, t = 0, lost = false;
    while (t < 20 && !lost) { const r = searchStep(s, 0.25, { stars: 3, seen: false, x: S.R[3] + 5, z: 0 }); s = r.s; lost = r.lost; t += 0.25; }
    if (!lost || t > S.LOSE_T + 0.5) bad.push('leaving the circle does not end the chase in time (' + t + ' s)');
    // stanie w środku nigdy nie zgubi pościgu
    s = searchStep(null, 0.1, { stars: 3, seen: true, x: 0, z: 0 }).s; lost = false;
    for (let i = 0; i < 2000 && !lost; i++) { const r = searchStep(s, 0.25, { stars: 3, seen: false, x: 5, z: 0 }); s = r.s; lost = r.lost; }
    if (lost) bad.push('standing inside the circle ended the chase');
    return bad;
}
