// Sonda wydajności (czysta logika, bez THREE): zbiera czasy klatek, wywołania rysowania i trójkąty na poziom, a z próbek liczy FPS, percentyl 95 i liczbę zacięć.
// Użycie: adres z `?perf=tour` (sam przechodzi przez poziomy z `TOUR.levels` i zapisuje wynik) albo `?perf=1` (zbiera w tle, wynik z `BAGABOO_DEBUG.perf()`).
// To jedyny sposób, żeby dostać liczby z prawdziwego Quest: wynik ląduje w localStorage (`bagaboo_perf`) i w konsoli (chrome://inspect), a `tests/perfreport.mjs` robi to samo na komputerze.

export const TOUR = {
    levels: ['lobby', 'hospital', 'maze', 'scarygta', 'metro'],   // pięć poziomów o różnym koszcie: sala, korytarze, labirynt, duże miasto, zalany tunel
    seconds: 20,    // czas zbierania w jednym poziomie
    settle: 4,      // sekundy po wejściu, które pomijamy (ładowanie, kompilacja shaderów, strumieniowanie)
    maxSamples: 4000,
    stutterMs: 25,  // klatka dłuższa niż to = zacięcie (72 FPS to 13,9 ms; 25 ms to wyraźnie widoczne)
};
export const STORE_KEY = 'bagaboo_perf';

export function newProbe(opts) { return { levels: Object.create(null), order: [], opts: Object.assign({ stutterMs: TOUR.stutterMs, maxSamples: TOUR.maxSamples }, opts || {}) }; }
// Jedna próbka. `ms` to czas klatki; `calls` i `tris` z renderer.info; NaN, ujemne i absurdalne wartości są pomijane (karta przełączona w tło daje klatki po kilka sekund).
export function sample(p, level, ms, calls, tris) {
    if (!level || typeof ms !== 'number' || !Number.isFinite(ms) || ms <= 0 || ms > 2000) return false;
    let l = p.levels[level];
    if (!l) { l = p.levels[level] = { ms: [], calls: 0, tris: 0 }; p.order.push(level); }
    if (l.ms.length >= p.opts.maxSamples) l.ms.shift();
    l.ms.push(ms);
    if (Number.isFinite(calls) && calls > l.calls) l.calls = calls;
    if (Number.isFinite(tris) && tris > l.tris) l.tris = tris;
    return true;
}
const pct = (sorted, q) => sorted.length ? sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))] : 0;
export function summarizeLevel(l, stutterMs) {
    const n = l.ms.length; if (!n) return { frames: 0, fps: 0, p95ms: 0, p99ms: 0, maxMs: 0, stutters: 0, calls: l.calls, tris: l.tris };
    const s = l.ms.slice().sort((a, b) => a - b), sum = s.reduce((a, b) => a + b, 0), lim = stutterMs || TOUR.stutterMs;
    return { frames: n, fps: Math.round(1000 / (sum / n) * 10) / 10, p95ms: Math.round(pct(s, 0.95) * 10) / 10, p99ms: Math.round(pct(s, 0.99) * 10) / 10, maxMs: Math.round(s[n - 1] * 10) / 10, stutters: s.filter((x) => x > lim).length, calls: l.calls, tris: l.tris };
}
export function summarize(p) { const out = {}; for (const id of p.order) out[id] = summarizeLevel(p.levels[id], p.opts.stutterMs); return out; }
// Ocena względem progów z docs/vr-checklist.md: 72 FPS (Medium) i brak klatek powyżej 25 ms w serii. Wywołań rysowania NIE oceniamy: renderer.info wlicza przebieg cieni (od three r161),
// więc liczba jest ok. 3x większa niż budżet 260 z smoke.mjs (ten mierzy z wyłączonymi cieniami); raport podaje ją tylko informacyjnie.
export function verdict(s, target) {
    const t = target || 72, issues = [];
    if (!s.frames) return { ok: false, issues: ['brak próbek'] };
    if (s.fps < t) issues.push('FPS ' + s.fps + ' < ' + t);
    if (s.stutters > 0) issues.push(s.stutters + ' zacięć > ' + TOUR.stutterMs + ' ms');
    return { ok: issues.length === 0, issues: issues };
}
export function report(p, target) {
    const sum = summarize(p), lines = [];
    for (const id of p.order) { const v = verdict(sum[id], target), s = sum[id]; lines.push((v.ok ? 'OK    ' : 'UWAGA ') + id + ': ' + s.fps + ' FPS, p95 ' + s.p95ms + ' ms, max ' + s.maxMs + ' ms, ' + s.calls + ' wywołań, ' + Math.round(s.tris / 1000) + ' tys. tr.' + (v.ok ? '' : ' (' + v.issues.join('; ') + ')')); }
    return lines.join('\n');
}

// Plan trasy: który poziom zbierać w danej sekundzie od startu trasy. Zwraca { index, level, phase: 'settle' | 'collect' | 'done', left }
export function tourAt(t, tour) {
    const T = tour || TOUR, per = T.seconds + T.settle, i = Math.floor(Math.max(0, t) / per);
    if (i >= T.levels.length) return { index: T.levels.length, level: null, phase: 'done', left: 0 };
    const local = t - i * per;
    return { index: i, level: T.levels[i], phase: local < T.settle ? 'settle' : 'collect', left: per - local };
}
export const tourLength = (tour) => ((tour || TOUR).seconds + (tour || TOUR).settle) * (tour || TOUR).levels.length;
// Parametr adresu ?perf=: 'tour' (trasa), '1' (tło) albo nic
export function modeFromQuery(search) { const m = /[?&]perf=([a-z0-9]+)/i.exec(String(search || '')); const v = m ? m[1].toLowerCase() : ''; return v === 'tour' ? 'tour' : v === '1' ? 'on' : 'off'; }
export function serialize(p, meta) { return JSON.stringify({ at: meta && meta.at || 0, ua: String(meta && meta.ua || '').slice(0, 160), xr: !!(meta && meta.xr), quality: meta && meta.quality || '', levels: summarize(p) }); }
