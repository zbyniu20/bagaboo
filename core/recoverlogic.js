// Odzyskiwanie po utknięciu (czysta logika; używa core/player.js): ostatnie bezpieczne miejsce gracza i decyzja, co zrobić, gdy ciało nie daje się wypchnąć z bryły.
// Blisko zapisanego miejsca (do NEAR) gracz wraca tam po STUCK_AFTER, jak dotąd. Daleko (np. po długim locie z rąk, gdy nie dotykał ziemi) wraca dopiero po FAR_AFTER ciągłego zaklinowania:
// krótkie dotknięcie ściany lub bryły (ułamek sekundy) nigdy nie wywołuje skoku na odległe miejsce, a tylko prawdziwe, długie utknięcie. Płynne wysuwanie nie działa (pushOut cofa ciało szybciej).
export const RECOVER = { SAVE_AFTER: 0.5, STUCK_AFTER: 0.4, FAR_AFTER: 1.2, NEAR: 2.5, LIFT: 0.05 };
export const newSafe = () => ({ x: 0, y: 0, z: 0, ok: false, gen: -1, t: 0, stuck: 0 });
const fin = (v) => typeof v === 'number' && Number.isFinite(v);
// Teleport (portal, odrodzenie): stare bezpieczne miejsce jest nieaktualne
export function invalidate(s) { s.ok = false; s.stuck = 0; s.t = 0; }
// o = { gen, x, y, z, unresolved, grounded, skip, dt }; zwraca null (nic) albo { x, y, z, snap: true }: miejsce, na które wraca ciało (trzeba wyzerować prędkość)
export function step(s, o) {
    if (!o || !fin(o.x) || !fin(o.y) || !fin(o.z) || !fin(o.dt) || o.dt <= 0) return null;
    if (s.gen !== o.gen) { s.gen = o.gen; invalidate(s); }
    if (o.skip) { s.stuck = 0; return null; }
    if (o.unresolved) {
        s.stuck += o.dt;
        if (s.stuck <= RECOVER.STUCK_AFTER || !s.ok) return null;
        const d = Math.hypot(s.x - o.x, s.y + RECOVER.LIFT - o.y, s.z - o.z);
        if (d > RECOVER.NEAR && s.stuck <= RECOVER.FAR_AFTER) return null;
        s.stuck = 0; return { x: s.x, y: s.y + RECOVER.LIFT, z: s.z, snap: true };
    }
    s.stuck = 0; s.t += o.dt;
    if (o.grounded && s.t > RECOVER.SAVE_AFTER) { s.t = 0; s.x = o.x; s.y = o.y; s.z = o.z; s.ok = true; }
    return null;
}
