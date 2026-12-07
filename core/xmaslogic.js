// ==========================================
// Święta (czysta logika, bez THREE): okno sezonu, poziomy sezonowe i rozmieszczanie dekoracji. Rysuje je core/xmas.js (jedna siatka na poziom).
// Sezon trwa od 1 do 23 grudnia włącznie (data UTC jak dailyDate()): 24 grudnia dekoracje i poziom Krampus' Workshop znikają przy najbliższym
// wejściu do sali albo poziomu. Zapisy graczy (rekord, osiągnięcia, kosmetyki, bestiariusz) zostają. Śnieg ma osobne okno (core/winterlogic.js: do 6 stycznia).
// Adres z ?xmas=1 wymusza sezon (testy, podgląd), ?xmas=0 go wyłącza.
// Rozmieszczanie używa wspólnych reguł z core/spotlogic.js: dekoracje wiszą na płaskich ścianach i stoją przy ścianach, nigdy na drodze gracza (bez kolizji).
// ==========================================
import { makeSpots, wallFaces, faceIntervals } from './spotlogic.js';

export const XMAS = { FROM: '12-01', TO: '12-23' };
export const SEASONAL = { krampus: true };   // poziomy dostępne tylko w sezonie (id bazowe)
const ISO = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
export function xmasActive(iso) {
    if (!ISO.test(String(iso))) return false;
    const s = String(iso).slice(5);
    return s >= XMAS.FROM && s <= XMAS.TO;
}
// Wymuszenie z adresu: '?xmas=1' -> true, '?xmas=0' -> false, inaczej null (decyduje data)
export function xmasOverride(search) {
    const m = /[?&]xmas=([01])(?:&|$)/.exec(String(search || ''));
    return m ? m[1] === '1' : null;
}
export function xmasOn(iso, search) { const o = xmasOverride(search); return o === null ? xmasActive(iso) : o; }
export const baseId = (id) => String(id || '').split(/[_:\-.]/)[0];
export const isSeasonal = (id) => SEASONAL[baseId(id)] === true;
// Czy poziom wolno wczytać: sezonowy tylko w sezonie
export function levelAvailable(id, iso, search) { return !isSeasonal(id) || xmasOn(iso, search); }

// Zestaw wg rodzaju z rejestru: ile czego. Sale (hub) dostają najwięcej, poziomy mniej, gry tylko rzeczy na ścianach (podłoga w arenie zostaje wolna);
// virtual nic. Room 000 jest pominięty (ściany z siatki, bez L.obstacles).
export const DECOR_SKIP = ['room000'];
export const DECOR = {
    hub: { wreaths: 14, strands: 14, trees: 4, gifts: 14 },
    level: { wreaths: 6, strands: 8, trees: 2, gifts: 6 },
    game: { wreaths: 5, strands: 6, trees: 0, gifts: 0 }
};
export const QUALITY_MUL = { low: 0.5, medium: 0.8, high: 1 };
export function decorSet(levelId, kind, quality) {
    const base = DECOR[kind];
    if (!base || DECOR_SKIP.includes(baseId(levelId))) return null;
    const k = QUALITY_MUL[quality] === undefined ? QUALITY_MUL.medium : QUALITY_MUL[quality];
    const o = {}; for (const key of Object.keys(base)) o[key] = base[key] > 0 ? Math.max(1, Math.round(base[key] * k)) : 0;
    return o;
}
export const COLORS = [0xff3030, 0x30d060, 0xffc830, 0x40a0ff, 0xff7ad0];   // żarówki i papier prezentów

function mulberry(seed) { let a = (Number.isFinite(seed) ? Math.floor(seed) : 1) >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
export const seedFor = (levelId, visit) => 7700 + baseId(levelId).length * 53 + (String(levelId).charCodeAt(0) || 0) + ((visit || 0) % 997);

// o: { seed, set, area, floorY, boxes, spawn, reserved, portals }. Zwraca { wreaths: [{ x, y, z, nx, nz }], strands: [{ x0, z0, x1, z1, y, n, c }], trees: [{ x, z, h }], gifts: [{ x, z, w, d, h, c, rot }] }
export function placeDecor(o) {
    const out = { wreaths: [], strands: [], trees: [], gifts: [] }, set = o.set, A = o.area;
    if (!set || !A) return out;
    const R = mulberry(o.seed), fy = o.floorY || 0, SP = makeSpots(o);
    const faces = wallFaces(o).filter(f => f.top - fy >= 2.4 && f.len >= 1.6), totalLen = faces.reduce((a, f) => a + f.len, 0);
    if (!faces.length) {   // arena bez ścian (Last Tile): tylko pierścień światełek nad brzegiem obszaru, w powietrzu, z dala od startu, portali i rezerwacji
        const m = 1.0, sides = [[A.minX + m, A.minZ + m, 1, 0, A.maxX - A.minX - 2 * m], [A.minX + m, A.maxZ - m, 1, 0, A.maxX - A.minX - 2 * m], [A.minX + m, A.minZ + m, 0, 1, A.maxZ - A.minZ - 2 * m], [A.maxX - m, A.minZ + m, 0, 1, A.maxZ - A.minZ - 2 * m]];
        for (let t = 0; t < set.strands * 20 && out.strands.length < set.strands; t++) {
            const [sx, sz, dx, dz, len] = sides[(R() * 4) | 0]; if (!(len > 5)) continue;
            const l = 3 + R() * 3, u0 = R() * (len - l), x0 = sx + dx * u0, z0 = sz + dz * u0, x1 = sx + dx * (u0 + l), z1 = sz + dz * (u0 + l);
            if (!SP.clear(x0, z0) || !SP.clear(x1, z1) || !SP.clear((x0 + x1) / 2, (z0 + z1) / 2)) continue;
            out.strands.push({ x0: x0, z0: z0, x1: x1, z1: z1, y: fy + 3.2, n: Math.max(4, Math.round(l / 0.45)), c: (R() * COLORS.length) | 0 });
        }
        return out;
    }
    const pickFace = () => { let r = R() * totalLen; for (const f of faces) { r -= f.len; if (r <= 0) return f; } return faces[faces.length - 1]; };
    const near = (arr, x, z, d) => arr.some(p => Math.hypot(p.x - x, p.z - z) < d);
    // Wieńce: na wysokości oczu, z dala od portali i rezerwacji
    for (let t = 0; t < set.wreaths * 40 && out.wreaths.length < set.wreaths; t++) {
        const f = pickFace(), ivs = faceIntervals(f, o, 0.9).filter(([a, b]) => b - a >= 0.8); if (!ivs.length) continue;
        const iv = ivs[(R() * ivs.length) | 0], u = iv[0] + 0.4 + R() * (iv[1] - iv[0] - 0.8), x = f.cx + f.tx * u + f.nx * 0.05, z = f.cz + f.tz * u + f.nz * 0.05;
        if (near(out.wreaths, x, z, 2.2)) continue;
        out.wreaths.push({ x: x, y: Math.min(fy + 1.9, f.top - 0.5), z: z, nx: f.nx, nz: f.nz });
    }
    // Girlandy ze światełkami: odcinek wzdłuż ściany, lekko zwisający
    for (let t = 0; t < set.strands * 40 && out.strands.length < set.strands; t++) {
        const f = pickFace(), ivs = faceIntervals(f, o, 0.6).filter(([a, b]) => b - a >= 2); if (!ivs.length) continue;
        const iv = ivs[(R() * ivs.length) | 0], len = Math.min(iv[1] - iv[0], 3 + R() * 3), u0 = iv[0] + R() * (iv[1] - iv[0] - len), u1 = u0 + len, y = Math.min(fy + 2.7, f.top - 0.4);
        const x0 = f.cx + f.tx * u0 + f.nx * 0.05, z0 = f.cz + f.tz * u0 + f.nz * 0.05, x1 = f.cx + f.tx * u1 + f.nx * 0.05, z1 = f.cz + f.tz * u1 + f.nz * 0.05;
        out.strands.push({ x0: x0, z0: z0, x1: x1, z1: z1, y: y, n: Math.max(4, Math.round(len / 0.45)), c: (R() * COLORS.length) | 0 });
    }
    // Choinki i prezenty stoją przy ścianie (0,9 m i 0,5 m od niej), poza startem, rezerwacjami i portalami, w wolnym miejscu
    for (let t = 0; t < set.trees * 60 && out.trees.length < set.trees; t++) {
        const f = pickFace(), u = (R() - 0.5) * (f.len - 1.6), x = f.cx + f.tx * u + f.nx * 1.0, z = f.cz + f.tz * u + f.nz * 1.0;
        if (!SP.clear(x, z) || !SP.free(x, z, 0.9) || !SP.inside(x, z, 0.5) || near(out.trees, x, z, 6)) continue;
        out.trees.push({ x: x, z: z, h: 2.1 + R() * 0.5 });
    }
    for (let t = 0; t < set.gifts * 60 && out.gifts.length < set.gifts; t++) {
        const f = pickFace(), u = (R() - 0.5) * (f.len - 1.0), x = f.cx + f.tx * u + f.nx * 0.5, z = f.cz + f.tz * u + f.nz * 0.5, w = 0.28 + R() * 0.26;
        if (!SP.clear(x, z) || !SP.free(x, z, 0.45) || !SP.inside(x, z, 0.3) || near(out.gifts, x, z, 0.7) || near(out.trees, x, z, 1.4)) continue;
        out.gifts.push({ x: x, z: z, w: w, d: 0.26 + R() * 0.26, h: 0.22 + R() * 0.28, c: (R() * COLORS.length) | 0, rot: R() * Math.PI });
    }
    return out;
}
export const countOf = (d) => d.wreaths.length + d.strands.length + d.trees.length + d.gifts.length;
