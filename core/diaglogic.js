// Raport sesji (czysta logika, bez THREE): po graniu w goglach gracz kopiuje ze strony startowej krótki tekst i wkleja go deweloperowi.
// Zawiera: środowisko (przeglądarka, jakość, VR), listę odwiedzonych poziomów z czasem, błędy i ostrzeżenia (zliczane, bez powtórek), FPS na poziom
// oraz ZNACZNIKI "Flag bug" z menu pauzy (poziom, pozycja, aktualne FPS i ostatni błąd): gracz nie musi nic pisać, tylko nacisnąć przycisk, gdy coś jest nie tak.
// NIC stąd nie idzie przez sieć: raport żyje w localStorage i trafia do dewelopera tylko wtedy, gdy gracz sam go wklei. Nie zawiera nicku, kont ani adresów.

export const DIAG = { MAX_EVENTS: 60, MAX_LEVELS: 40, MAX_MARKS: 30, MSG: 220, KEY: 'bagaboo_diag', PREV_KEY: 'bagaboo_diag_prev', MIN_LEVELS: 3, MIN_SECONDS: 90 };

export function newDiag(now) { return { t0: now || 0, env: {}, events: [], levels: [], marks: [] }; }
const clip = (s, n) => String(s == null ? '' : s).replace(/[\r\n\t]+/g, ' ').slice(0, n);
const fin = (v, d) => (typeof v === 'number' && Number.isFinite(v) ? v : d);

// Zdarzenie (błąd, ostrzeżenie): kolejne identyczne zwiększają licznik zamiast zapychać listę; lista ma limit (najstarsze odpadają)
export function addEvent(d, type, msg, level, now) {
    const t = type === 'error' || type === 'warn' || type === 'reject' ? type : 'info', m = clip(msg, DIAG.MSG);
    const same = d.events.find((e) => e.type === t && e.msg === m);
    if (same) { same.n++; same.last = fin(now, 0); return same; }
    const ev = { type: t, msg: m, n: 1, level: clip(level, 40), t: fin(now, 0), last: fin(now, 0) };
    d.events.push(ev); if (d.events.length > DIAG.MAX_EVENTS) d.events.shift();
    return ev;
}
// Wejście do poziomu: zamyka poprzedni wpis (czas pobytu) i otwiera nowy; ten sam poziom pod rząd nie dubluje wpisu
export function enterLevel(d, id, now) {
    const cur = d.levels[d.levels.length - 1];
    if (cur && cur.id === id && cur.t1 == null) return cur;
    if (cur && cur.t1 == null) cur.t1 = fin(now, cur.t0);
    const e = { id: clip(id, 40), t0: fin(now, 0), t1: null };
    d.levels.push(e); if (d.levels.length > DIAG.MAX_LEVELS) d.levels.shift();
    return e;
}
export function closeSession(d, now) { const cur = d.levels[d.levels.length - 1]; if (cur && cur.t1 == null) cur.t1 = fin(now, cur.t0); }
// Znacznik "tu coś jest nie tak": poziom, pozycja, FPS z ostatnich sekund i ostatni błąd
export function addMark(d, info, now) {
    const p = Array.isArray(info && info.pos) ? info.pos.slice(0, 3).map((x) => Math.round(fin(x, 0) * 10) / 10) : [0, 0, 0];
    const last = d.events.length ? d.events[d.events.length - 1] : null;
    const m = { t: fin(now, 0), level: clip(info && info.level, 40), pos: p, fps: Math.round(fin(info && info.fps, 0) * 10) / 10, xr: !!(info && info.xr), err: last ? clip(last.msg, 80) : '' };
    d.marks.push(m); if (d.marks.length > DIAG.MAX_MARKS) d.marks.shift();
    return m;
}
// Odczyt z localStorage: tylko znane pola i typy (zapis mógł być uszkodzony), reszta odrzucona
export function normalizeDiag(raw) {
    const d = newDiag(0); if (!raw || typeof raw !== 'object') return d;
    d.t0 = fin(raw.t0, 0);
    if (raw.env && typeof raw.env === 'object') for (const k of Object.keys(raw.env).slice(0, 20)) d.env[clip(k, 24)] = clip(raw.env[k], 140);
    for (const e of Array.isArray(raw.events) ? raw.events.slice(-DIAG.MAX_EVENTS) : []) if (e && typeof e === 'object') d.events.push({ type: ['error', 'warn', 'reject'].includes(e.type) ? e.type : 'info', msg: clip(e.msg, DIAG.MSG), n: Math.max(1, Math.min(1e6, Math.round(fin(e.n, 1)))), level: clip(e.level, 40), t: fin(e.t, 0), last: fin(e.last, 0) });
    for (const e of Array.isArray(raw.levels) ? raw.levels.slice(-DIAG.MAX_LEVELS) : []) if (e && typeof e === 'object') d.levels.push({ id: clip(e.id, 40), t0: fin(e.t0, 0), t1: e.t1 == null ? null : fin(e.t1, 0) });
    for (const m of Array.isArray(raw.marks) ? raw.marks.slice(-DIAG.MAX_MARKS) : []) if (m && typeof m === 'object') d.marks.push({ t: fin(m.t, 0), level: clip(m.level, 40), pos: Array.isArray(m.pos) ? m.pos.slice(0, 3).map((x) => fin(x, 0)) : [0, 0, 0], fps: fin(m.fps, 0), xr: !!m.xr, err: clip(m.err, 80) });
    return d;
}
const mmss = (ms) => { const s = Math.max(0, Math.round(ms / 1000)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
// Tekst raportu. `perf` to wynik perfprobe.summarize (poziom -> { fps, p95ms, stutters, maxMs }), `now` koniec sesji
export function formatReport(d, perf, now) {
    const L = ['BAGABOO REPORT'], env = Object.keys(d.env).map((k) => k + '=' + d.env[k]).join(' | ');
    if (env) L.push(env);
    L.push('Session: ' + mmss(fin(now, d.t0) - d.t0));
    const errs = d.events.filter((e) => e.type !== 'info'), totalErr = errs.reduce((a, e) => a + e.n, 0);
    L.push('Levels: ' + (d.levels.length ? d.levels.map((e) => e.id + ' ' + mmss((e.t1 == null ? fin(now, e.t0) : e.t1) - e.t0)).join(', ') : 'none'));
    if (perf && Object.keys(perf).length) { L.push('Performance:'); for (const id of Object.keys(perf)) { const p = perf[id]; if (p && p.frames) L.push('  ' + id + ': ' + p.fps + ' FPS, p95 ' + p.p95ms + ' ms, max ' + p.maxMs + ' ms, ' + p.stutters + ' stutters'); } }
    L.push('Problems flagged: ' + d.marks.length);
    for (const m of d.marks) L.push('  FLAG ' + mmss(m.t - d.t0) + ' ' + m.level + ' @' + m.pos.join(',') + ' ' + m.fps + ' FPS' + (m.xr ? ' VR' : '') + (m.err ? ' last error: ' + m.err : ''));
    L.push('Errors and warnings: ' + errs.length + ' kinds, ' + totalErr + ' total');
    for (const e of errs.slice(-25)) L.push('  [' + e.type + ' x' + e.n + (e.level ? ' ' + e.level : '') + '] ' + e.msg);
    return L.join('\n');
}
export const isEmpty = (d) => !d.levels.length && !d.events.length && !d.marks.length;
// Czy sesja wnosi coś do zgłoszenia (znacznik, błąd, kilka poziomów albo dłuższa gra). Pusta sesja (samo odświeżenie strony) nie może wyprzeć poprzedniej zapisanej
export function isMeaningful(d) {
    if (!d) return false;
    if (d.marks.length || d.events.some((e) => e.type !== 'info')) return true;
    const ends = d.levels.map((e) => e.t1 == null ? e.t0 : e.t1);
    return d.levels.length >= DIAG.MIN_LEVELS || (ends.length > 0 && Math.max(...ends) - d.t0 >= DIAG.MIN_SECONDS * 1000);
}
// Wynik trasy ?perf=tour zapisany w localStorage (perfprobe.serialize): tekst do dołączenia do raportu; uszkodzony zapis daje pusty tekst
export function formatTour(raw, now) {
    if (!raw || typeof raw !== 'object' || !raw.levels || typeof raw.levels !== 'object') return '';
    const L = [], ids = Object.keys(raw.levels).slice(0, 12);
    for (const id of ids) { const p = raw.levels[id]; if (p && typeof p === 'object' && fin(p.fps, 0) > 0) L.push('  ' + clip(id, 30) + ': ' + fin(p.fps, 0) + ' FPS, p95 ' + fin(p.p95ms, 0) + ' ms, max ' + fin(p.maxMs, 0) + ' ms, ' + fin(p.stutters, 0) + ' stutters'); }
    if (!L.length) return '';
    const ago = fin(raw.at, 0) > 0 && fin(now, 0) > 0 ? ', ' + Math.max(0, Math.round((now - raw.at) / 60000)) + ' min ago' : '';
    return 'Perf tour (' + (raw.xr ? 'VR' : 'no VR') + ', ' + clip(raw.quality, 12) + ago + '):\n' + L.join('\n');
}
