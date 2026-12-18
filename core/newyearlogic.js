// ==========================================
// SYLWESTER (czysta logika, bez THREE; 3D w core/newyear.js, testy: tests/logic.mjs blok "sylwester", w przeglądarce tests/newyear.mjs).
// Wystrój lobby od 24 do 31 grudnia według LOKALNEGO zegara gracza (północ jest u każdego o jego własnej porze), a pokaz fajerwerków trwa jeszcze
// SHOW_MIN minut po północy 1 stycznia. Każdy klient liczy to sam z własnego zegara: nic nie idzie przez sieć.
// Odliczanie: ostatnie COUNT_SEC sekund przed północą 31 grudnia. Okno świąt (core/xmaslogic.js: 1-23 grudnia) się z tym nie nakłada.
// Wydarzenie: w oknie roku YEAR przejdź GOAL różnych poziomów (rodzaj 'level' z rejestru), a osiągnięcie ny_2027 daje czapkę '2027 party hat'.
// Stan wydarzenia: SAVE.ny = { y, lv: [id bazowe] } (zawsze przez cleanNy: stary rok i śmieci są odrzucane).
// Adres z ?ny=1 wymusza wystrój, ?ny=0 go wyłącza; ?nyt=RRRR-MM-DDTgg:mm:ss podmienia zegar (testy, podgląd pokazu).
// ==========================================
export const NY = { FROM: '12-24', TO: '12-31', YEAR: 2026, GOAL: 5, SHOW_MIN: 30, COUNT_SEC: 60, MAX_LV: 64 };
const pad = (n) => String(n).padStart(2, '0');
// Data lokalna gracza jako 'RRRR-MM-DD' (dailyDate() w economy.js jest w UTC, tu chodzi o lokalną północ)
export const localIso = (d) => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
const ISO = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
export function nyActive(iso) {
    if (!ISO.test(String(iso))) return false;
    const s = String(iso).slice(5);
    return s >= NY.FROM && s <= NY.TO;
}
export function nyOverride(search) {
    const m = /[?&]ny=([01])(?:&|$)/.exec(String(search || ''));
    return m ? m[1] === '1' : null;
}
// Zegar: ?nyt=... (czas lokalny, płynie dalej o `since` ms od wczytania strony) albo prawdziwy; zawsze poprawna data
export function nyNow(search, real, since) {
    const m = /[?&]nyt=(\d{4}-\d\d-\d\dT\d\d:\d\d(?::\d\d)?)(?:&|$)/.exec(String(search || ''));
    const d = m ? new Date(m[1]) : null;
    if (d && Number.isFinite(d.getTime())) return new Date(d.getTime() + (Number.isFinite(since) && since > 0 ? since : 0));
    return real instanceof Date && Number.isFinite(real.getTime()) ? real : new Date();
}
// Sekundy do najbliższej północy 1 stycznia (czas lokalny)
export function secondsToNewYear(d) {
    const next = new Date(d.getFullYear() + 1, 0, 1, 0, 0, 0, 0);
    return Math.max(0, (next.getTime() - d.getTime()) / 1000);
}
// Faza: 'count' (ostatnie COUNT_SEC s 31 grudnia), 'show' (pierwsze SHOW_MIN min 1 stycznia), 'days' (reszta okna), 'none'
export function nyPhase(d) {
    const mo = d.getMonth() + 1, day = d.getDate();
    if (mo === 1 && day === 1 && d.getHours() * 60 + d.getMinutes() < NY.SHOW_MIN) return 'show';
    if (!nyActive(localIso(d))) return 'none';
    return mo === 12 && day === 31 && secondsToNewYear(d) <= NY.COUNT_SEC ? 'count' : 'days';
}
// Wystrój lobby: okno (albo pokaz po północy) lub wymuszenie z adresu
export function nyOn(d, search) { const o = nyOverride(search); return o === null ? nyPhase(d) !== 'none' : o; }
// Tekst zegara: '6d 04:12:33' albo '00:00:12'
export function countdownText(sec) {
    const s = Math.max(0, Math.floor(Number.isFinite(sec) ? sec : 0)), days = Math.floor(s / 86400), r = s % 86400;
    const hms = pad(Math.floor(r / 3600)) + ':' + pad(Math.floor((r % 3600) / 60)) + ':' + pad(r % 60);
    return days > 0 ? days + 'd ' + hms : hms;
}
// ---------- Wydarzenie: GOAL różnych poziomów w oknie roku YEAR ----------
export const eventOpen = (d) => d.getFullYear() === NY.YEAR && nyActive(localIso(d));
export const baseId = (id) => String(id || '').split(/[_:\-.]/)[0];
export function cleanNy(raw) {
    const out = { y: NY.YEAR, lv: [] };
    if (!raw || typeof raw !== 'object' || raw.y !== NY.YEAR || !Array.isArray(raw.lv)) return out;
    for (const v of raw.lv) {
        if (out.lv.length >= NY.MAX_LV) break;
        if (typeof v === 'string' && /^[a-z0-9]{1,40}$/.test(v) && !out.lv.includes(v)) out.lv.push(v);
    }
    return out;
}
// Zaliczony poziom: isLevel(id bazowe) mówi, czy to poziom (a nie tryb albo sala). Zwraca nowy stan i liczbę różnych poziomów
export function noteClear(st, levelId, isLevel, d) {
    const s = cleanNy(st), id = baseId(levelId);
    if (!eventOpen(d) || !id || !isLevel(id) || s.lv.includes(id)) return { state: s, count: s.lv.length, added: false };
    const next = { y: s.y, lv: s.lv.concat([id]) };
    return { state: next, count: next.lv.length, added: true };
}
// ---------- Fajerwerki: deterministyczny rozkład wybuchów ----------
// Co ile sekund wybuch w danej fazie (w dni okna rzadko, w odliczaniu częściej, po północy pokaz)
export const RATE = { days: 6, count: 1.6, show: 0.45, none: 0 };
export const BURST = { RISE: 1.2, LIFE: 2.4, PARTS: 48, COLORS: [0xffd040, 0xff4a6a, 0x5ab4ff, 0x9aff7a, 0xffffff, 0xd080ff] };
function hash(i, k) { let h = Math.imul((i | 0) ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(k | 0, 0xc2b2ae35); h ^= h >>> 13; h = Math.imul(h, 0x27d4eb2f); h ^= h >>> 16; return (h >>> 0) / 4294967296; }
// Wybuch numer i nad obszarem area { minX, maxX, minZ, maxZ, y0, y1 }: miejsce, kolor, promień i rozrzut kierunków (ziarno)
export function burst(i, area) {
    const m = 3, x = area.minX + m + hash(i, 1) * (area.maxX - area.minX - 2 * m), z = area.minZ + m + hash(i, 2) * (area.maxZ - area.minZ - 2 * m);
    return { x: x, y: area.y0 + hash(i, 3) * (area.y1 - area.y0), z: z, c: BURST.COLORS[Math.floor(hash(i, 4) * BURST.COLORS.length) % BURST.COLORS.length], r: 2.2 + hash(i, 5) * 2.2, seed: Math.floor(hash(i, 6) * 1e6) };
}
// Kierunek iskry k z ziarna wybuchu (równomiernie na sferze)
export function sparkDir(seed, k) {
    const u = hash(seed, k * 2 + 1) * 2 - 1, a = hash(seed, k * 2 + 2) * Math.PI * 2, s = Math.sqrt(1 - u * u);
    return [s * Math.cos(a), u, s * Math.sin(a)];
}
