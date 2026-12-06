// ==========================================
// Zimowe sale (czysta logika, bez THREE): sezon, dni prezentowe i spadający śnieg wokół gracza. Rysuje go core/snow.js jako jedną siatkę punktów
// (jedno wywołanie rysowania). Tylko wizualne i lokalne; jedyny wpływ na zapis to pewna rzadka nagroda ze skrzyni nocnej w dni prezentowe.
// Daty to ISO UTC (jak zadania dzienne i skrzynia nocna: dailyDate()).
// ==========================================
export const WINTER = { R: 7, H: 4.6, size: 0.06, opacity: 0.8, fall: 0.7, sway: 0.28, counts: { low: 0, medium: 160, high: 320 }, gifts: ['12-24', '12-25', '12-26'] };
const DATE = /^\d{4}-(\d{2})-(\d{2})$/;
const md = (iso) => { const m = DATE.exec(String(iso)); return m ? m[1] + '-' + m[2] : null; };
// Sezon: od 1 grudnia do 6 stycznia włącznie
export function isWinter(iso) { const s = md(iso); return s !== null && (s >= '12-01' || s <= '01-06') && /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(String(iso)); }
// Dni prezentowe (Wigilia i dwa dni świąt): skrzynia nocna daje pewną rzadką nagrodę
export function isGiftDay(iso) { const s = md(iso); return s !== null && WINTER.gifts.includes(s) && isWinter(iso); }
// Ile płatków: 0 poza sezonem, przy wyłączonym ustawieniu, w trybie spokojnym gier, poza salami i na jakości Low
export function snowCount(quality, o) {
    const { winter, enabled, calm, hub } = o || {};
    if (!winter || !enabled || calm || !hub) return 0;
    const n = WINTER.counts[quality];
    return Number.isFinite(n) ? n : WINTER.counts.medium;
}
export function wrap(v, c, r) { const span = 2 * r; let d = (v - (c - r)) % span; if (d < 0) d += span; return c - r + d; }
// Krok jednego płatka: opada i lekko kołysze się w bok (i to numer płatka: faza), potem zawija wokół środka c
export function snowStep(p, i, t, dt, c) {
    const ph = i * 12.9898;
    const x = p.x + Math.sin(t * 0.6 + ph) * WINTER.sway * dt, z = p.z + Math.cos(t * 0.5 + ph * 0.7) * WINTER.sway * dt, y = p.y - WINTER.fall * (0.75 + 0.5 * ((i * 7919) % 100) / 100) * dt;
    return { x: wrap(x, c.x, WINTER.R), y: wrap(y, c.y + (WINTER.H - 1.2) / 2, (WINTER.H + 1.2) / 2), z: wrap(z, c.z, WINTER.R) };
}
