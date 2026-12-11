// Walidacja stanu gracza po stronie hosta (czysta logika, bez THREE). Gość wysyła pełny stan co klatkę; host NIE ufa żadnemu polu:
// każda liczba jest skończona i w zakresie, każda krotka ma właściwą długość, a wszystko poza białą listą jest odrzucane.
// Dzięki temu jedna wiadomość z NaN albo 1e9 nie psuje awatarów u innych ani logiki rund liczonej z pozycji głów.

export const LIMITS = { POS: 2000, HAND_GAP: 12, SZ_MIN: 0.25, SZ_MAX: 8, HY_MAX: 20, MAX_KEYS: 60, MAX_STR: 64, MAX_ARR: 16 };

const num = (v, lo, hi, d) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d);
const bit = (v) => (v ? 1 : 0);

// Krotka liczb o dokładnej długości, każda w zakresie; inaczej null
export function tuple(a, n, lim) {
    if (!Array.isArray(a) || a.length !== n) return null;
    const out = new Array(n);
    for (let i = 0; i < n; i++) { const v = a[i]; if (typeof v !== 'number' || !Number.isFinite(v) || Math.abs(v) > lim) return null; out[i] = v; }
    return out;
}
// Kwaternion: skończony, o długości zbliżonej do 1 (inaczej obrót awatara się psuje), normalizowany
export function quat(a) {
    const q = tuple(a, 4, 1.01); if (!q) return null;
    const l = Math.hypot(q[0], q[1], q[2], q[3]); if (l < 0.5 || l > 1.5) return null;
    return [q[0] / l, q[1] / l, q[2] / l, q[3] / l];
}
function pose(o, withGrip) {
    if (!o || typeof o !== 'object') return null;
    const p = tuple(o.p, 3, LIMITS.POS), q = quat(o.q); if (!p || !q) return null;
    const r = { p: p, q: q };
    if (withGrip) r.g = num(o.g, 0, 1, 0);
    return r;
}
// Profil wyglądu: tylko płaskie wartości proste i krótkie listy krótkich napisów (nazwy i dowody tożsamości sprawdza host osobno)
export function cleanProfile(p) {
    if (!p || typeof p !== 'object' || Array.isArray(p)) return null;
    const out = {}; let n = 0;
    for (const k of Object.keys(p)) {
        if (++n > LIMITS.MAX_KEYS) break;
        if (!/^[A-Za-z0-9_]{1,24}$/.test(k) || k === '__proto__') continue;
        const v = p[k];
        if (typeof v === 'string') out[k] = v.slice(0, LIMITS.MAX_STR);
        else if (typeof v === 'number') { if (Number.isFinite(v) && Math.abs(v) < 1e9) out[k] = v; }
        else if (typeof v === 'boolean') out[k] = v;
        else if (v === null) out[k] = null;
        else if (Array.isArray(v)) out[k] = v.slice(0, LIMITS.MAX_ARR).filter((x) => typeof x === 'string').map((x) => x.slice(0, 24));
    }
    return out;
}
// Pełny stan gracza -> oczyszczona kopia albo null (brak głowy, profilu albo dłoni = odrzucony). `now` to Date.now() (do ograniczenia bana z przyszłości).
export function cleanState(pl, now) {
    if (!pl || typeof pl !== 'object' || Array.isArray(pl)) return null;
    const profile = cleanProfile(pl.profile), head = pose(pl.head, false), h1 = pose(pl.h1, true), h2 = pose(pl.h2, true);
    if (!profile || !head || !h1 || !h2) return null;
    // Dłonie nie mogą być setki metrów od głowy (ramię ma ok. 1 m): chroni przed rozciągniętymi ramionami z fałszywego stanu
    for (const h of [h1, h2]) if (Math.hypot(h.p[0] - head.p[0], h.p[1] - head.p[1], h.p[2] - head.p[2]) > LIMITS.HAND_GAP * 8) return null;
    const out = { profile: profile, head: head, h1: h1, h2: h2 };
    out.lvl = typeof pl.lvl === 'string' ? pl.lvl.slice(0, 40) : '';
    out.ses = num(pl.ses, 0, 1e6, 0);
    out.pc = Math.round(num(pl.pc, 0, 2, 0));
    out.pt = Array.isArray(pl.pt) ? pl.pt.slice(0, 8).map((x) => (typeof x === 'number' && Number.isFinite(x) ? x : (typeof x === 'string' ? x.slice(0, 24) : 0))) : undefined;
    out.inv = bit(pl.inv); out.sz = num(pl.sz, LIMITS.SZ_MIN, LIMITS.SZ_MAX, 1); out.hy = num(pl.hy, -2, LIMITS.HY_MAX, 1.6);
    out.sb = num(pl.sb, 0, (now || 0) + 7 * 864e5 + 1, 0);
    out.sl = bit(pl.sl); out.sp = bit(pl.sp);
    out.vl = num(pl.vl, 0, 1, 0); out.vp = num(pl.vp, 0, 1, 0.5);
    if (pl.em && typeof pl.em === 'object' && typeof pl.em.id === 'string' && pl.em.id.length <= 24) out.em = { id: pl.em.id, t: num(pl.em.t, 0, 600, 0) };
    const s = pl.s && typeof pl.s === 'object' ? pl.s : {};
    out.s = { h: num(s.h, 0, 1e4, 0), j: num(s.j, 0, 1e7, 0), e: num(s.e, 0, 1e8, 0) };
    return out;
}

// Limit częstości TYLKO dla wiadomości, które następna klatka i tak nadpisuje (playerUpdate, objectMove): wiadro żetonów na połączenie.
// NIGDY nie odrzucamy wiadomości zdarzeń (strzały, `lvl`, auth, modreq, zgłoszenia): ich utrata to błąd rozgrywki, a nie pominięta klatka.
// Nie ma automatycznego odłączania: po przestoju hosta (budowa dużego poziomu trwa sekundy) kolejka dochodzi naraz i uczciwy gość wyglądałby jak zalew.
// Wiadro jest hojne (realne szczyty to 120 Hz stanu + 120 Hz objectMove przy trzymanej piłce), a ochroną przed zalewem jest samo odrzucanie nadmiaru.
export const RATE = { perSec: 400, burst: 600 };
export const THROTTLED = new Set(['playerUpdate', 'objectMove']);
export const isThrottled = (type) => THROTTLED.has(type);
export function newBucket(now) { return { tokens: RATE.burst, t: now || 0, dropped: 0 }; }
export function take(b, now) {
    const dt = Math.max(0, (now - b.t) / 1000); b.t = now;
    b.tokens = Math.min(RATE.burst, b.tokens + dt * RATE.perSec);
    if (b.tokens >= 1) { b.tokens -= 1; return true; }
    b.dropped++; return false;
}
