// Ciało gracza: dopasowanie do wzrostu i pochylenie tułowia (czysta logika, bez THREE). Awatar jest tylko od pasa w górę (bez nóg).
// Gracz niski dostaje podniesiony rig (lift), a tułów awatara nigdy nie schodzi poniżej podłogi.
export const BODY = {
    REF: 1.5,          // wzorcowa wysokość głowy nad rigiem (m); niżsi gracze są podnoszeni do niej
    MAX_LIFT: 0.3,     // najwyżej tyle (ręce muszą nadal sięgać podłogi)
    STANCE: 0.35,      // przesunięcie postawy goryla (jak gorillaStanceOffset w player.js)
    BELLY: 0.34,       // dół tułowia pod jego początkiem
    GAP: 0.04,         // odstęp od podłogi
    HY_MAX: 4
};
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const liftFor = standRef => (Number.isFinite(standRef) && standRef >= 0.5) ? clamp(BODY.REF - standRef, 0, BODY.MAX_LIFT) : 0;
export const cleanHy = v => (Number.isFinite(+v) && +v >= 0.1 && +v <= BODY.HY_MAX) ? +v : 0;   // 0 = nieznana (stary klient)
// Wysokość początku tułowia: zwykle pod głową, ale dół tułowia zawsze nad podłogą
export function torsoY(headY, hy, scale, drop) {
    const nominal = headY - drop;
    if (!hy) return nominal;
    return Math.max(nominal, headY - hy + (BODY.BELLY + BODY.GAP) * scale);
}
// Pochylenie tułowia za głową jak w Gorilla Tag: zadarta głowa kładzie goryla na plecach, pochylona ciągnie tułów do przodu, przechył głowy przechyla tułów.
// Kąty w radianach (pitch > 0 = patrzy w górę, roll = przechył jak w Euler 'YXZ'); martwa strefa, żeby zwykłe spojrzenie w dół na dłonie niczego nie ruszało.
export const TILT = { UP_DEAD: 0.26, UP_GAIN: 1.1, UP_MAX: 1.45, DN_DEAD: 0.5, DN_GAIN: 0.7, DN_MAX: 1.1, ROLL_DEAD: 0.12, ROLL_GAIN: 0.6, ROLL_MAX: 0.9, RATE: 9 };
export const newTilt = () => ({ x: 0, z: 0 });
export function tiltTarget(pitch, roll) {
    const p = Number.isFinite(pitch) ? pitch : 0, r = Number.isFinite(roll) ? roll : 0, T = TILT;
    const x = p > 0 ? Math.min(Math.max(p - T.UP_DEAD, 0) * T.UP_GAIN, T.UP_MAX) : -Math.min(Math.max(-p - T.DN_DEAD, 0) * T.DN_GAIN, T.DN_MAX);
    const z = Math.sign(r) * Math.min(Math.max(Math.abs(r) - T.ROLL_DEAD, 0) * T.ROLL_GAIN, T.ROLL_MAX);
    return { x: x, z: z };
}
// Jeden krok wygładzania (t = { x, z } zmieniane w miejscu): tułów dogania cel z lekkim opóźnieniem, niezależnie od liczby klatek
export function tiltStep(t, pitch, roll, dt) {
    const g = tiltTarget(pitch, roll), k = 1 - Math.exp(-TILT.RATE * clamp(Number.isFinite(dt) ? dt : 0, 0, 0.25));
    t.x += (g.x - t.x) * k; t.z += (g.z - t.z) * k; return t;
}
// Najniższa wysokość początku tułowia przy znanej wysokości głowy nad podłogą (hy): odchylony tułów nie wchodzi pod podłogę; -Infinity = nieznana
export const torsoMinY = (headY, hy, scale) => hy ? headY - hy + (BODY.BELLY + BODY.GAP) * scale : -Infinity;
export const HEIGHT = { lift: 0 };   // bieżące podniesienie rigu (ustawia player.js, czyta network.js: bez cyklu importów)
