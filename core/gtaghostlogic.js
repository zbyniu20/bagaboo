// ==========================================
// SCARY GTA: KAMERA DUCHÓW (czysta logika, bez THREE; 3D i dźwięk w core/gtaghostcam.js, aplikacja Ghost Cam w core/gtaphone.js, testy: tests/logic.mjs blok "kamera duchów").
// Codziennie GHOST.COUNT niewidzialnych duchów stoi na skrzyżowaniach miasta (losowanie z daty, takie samo dla wszystkich graczy). Miernik EMF w telefonie pokazuje poziom 0-5
// (z odległości do najbliższego nieobfotografowanego ducha) i kierunek sygnału. Zdjęcie trafia, gdy duch jest bliżej niż PHOTO_R i w stożku patrzenia (CONE).
// Każdy duch płaci raz na dobę GHOST.BUCKS, komplet dnia dokłada ALL_BONUS. Zapis SAVE.gta.ghosts = { date, got: [indeksy], total } (normalizeGhosts w normalizeGta).
// Liczone lokalnie, jak jajka i skoki: nic nie idzie przez sieć.
// ==========================================
import { streetLinesV, streetLinesH } from './citylayout.js';

export const GHOST = { COUNT: 5, BUCKS: 250, ALL_BONUS: 750, BANDS: [6, 12, 25, 45, 80], PHOTO_R: 12, CONE: 0.5, MIN_GAP: 60, MAX_TOTAL: 99999 };
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const fin = (v) => typeof v === 'number' && isFinite(v);
function hash(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

// Wszystkie skrzyżowania ulic (przecięcia linii pionowych i poziomych z citylayout.js)
export const crossings = () => { const out = []; for (const x of streetLinesV()) for (const z of streetLinesH()) out.push({ x: x, z: z }); return out; };

// Duchy dnia: GHOST.COUNT różnych skrzyżowań, co najmniej MIN_GAP od siebie (deterministycznie z daty)
export function ghostSpots(iso) {
    const all = crossings(), R = rng(hash('ghosts:' + iso)), out = [];
    for (let t = 0; t < 400 && out.length < GHOST.COUNT; t++) {
        const c = all[(R() * all.length) | 0];
        if (out.some(p => Math.hypot(p.x - c.x, p.z - c.z) < GHOST.MIN_GAP)) continue;
        out.push({ id: out.length, x: c.x, z: c.z });
    }
    return out;
}

// Poziom EMF 0-5 z odległości (5 = bliżej niż BANDS[0])
export function emfLevel(d) { if (!fin(d)) return 0; const i = GHOST.BANDS.findIndex(b => d < b); return i < 0 ? 0 : 5 - i; }

// Najbliższy nieobfotografowany duch: { id, d, dx, dz } albo null
export function nearest(spots, got, x, z) {
    let best = null;
    for (const s of spots) { if (got.includes(s.id)) continue; const d = Math.hypot(s.x - x, s.z - z); if (!best || d < best.d) best = { id: s.id, d: d, dx: s.x - x, dz: s.z - z }; }
    return best;
}

// Kierunek na róży wiatrów: północ to -z (wiersze miasta na północ mają mniejsze z), wschód to +x
const ROSE = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
export function heading(dx, dz) { const a = Math.atan2(dx, -dz); return ROSE[((Math.round(a / (Math.PI / 4)) % 8) + 8) % 8]; }

// Czy zdjęcie z (px, pz) w kierunku dir { x, z } trafia ducha s
export function aimHit(s, px, pz, dir) {
    const dx = s.x - px, dz = s.z - pz, d = Math.hypot(dx, dz), dl = Math.hypot(dir.x, dir.z);
    if (!(d <= GHOST.PHOTO_R) || !(dl > 1e-6)) return false;
    if (d < 1) return true;   // stoisz w duchu
    return Math.acos(Math.max(-1, Math.min(1, (dx * dir.x + dz * dir.z) / (d * dl)))) <= GHOST.CONE;
}

export const newGhosts = () => ({ date: '', got: [], total: 0 });
export function normalizeGhosts(raw) {
    const out = newGhosts(); if (!raw || typeof raw !== 'object') return out;
    if (typeof raw.date === 'string' && DATE.test(raw.date)) out.date = raw.date;
    if (out.date && Array.isArray(raw.got)) for (const i of raw.got) if (Number.isInteger(i) && i >= 0 && i < GHOST.COUNT && !out.got.includes(i)) out.got.push(i);
    if (fin(raw.total) && raw.total >= 0) out.total = Math.min(GHOST.MAX_TOTAL, Math.floor(raw.total));
    return out;
}
// Duchy złapane dzisiaj (inny dzień = pusta lista)
export const gotToday = (st, iso) => st.date === iso ? st.got : [];

// Zdjęcie: { state, hit (id albo -1), bucks, all (komplet dnia) }; stan bez zmian, gdy pudło
export function snap(st, spots, px, pz, dir, iso) {
    const got = gotToday(st, iso), s = spots.find(q => !got.includes(q.id) && aimHit(q, px, pz, dir));
    if (!s) return { state: st, hit: -1, bucks: 0, all: false };
    const g2 = got.concat([s.id]), all = g2.length >= spots.length;
    return { state: { date: iso, got: g2, total: Math.min(GHOST.MAX_TOTAL, st.total + 1) }, hit: s.id, bucks: GHOST.BUCKS + (all ? GHOST.ALL_BONUS : 0), all: all };
}
