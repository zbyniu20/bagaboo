// Ciało gracza: dopasowanie do wzrostu i nogi liczone z głowy (czysta logika, bez THREE).
// Gracz niski dostaje podniesiony rig (lift), a tułów i nogi awatara nigdy nie schodzą poniżej podłogi.
export const BODY = {
    REF: 1.5,          // wzorcowa wysokość głowy nad rigiem (m); niżsi gracze są podnoszeni do niej
    MAX_LIFT: 0.3,     // najwyżej tyle (ręce muszą nadal sięgać podłogi)
    STANCE: 0.35,      // przesunięcie postawy goryla (jak gorillaStanceOffset w player.js)
    BELLY: 0.34,       // dół tułowia pod jego początkiem
    GAP: 0.04,         // odstęp od podłogi
    HIP: 0.3,          // biodra pod początkiem tułowia
    LAT: 0.11,         // rozstaw nóg w bok
    STRIDE: 0.32,      // wychył stopy w przód i w tył
    FOOT_LIFT: 0.1,    // unoszenie stopy w kroku
    STEP: 0.55,        // droga jednego kroku (m) na pół cyklu
    SEG_MIN: 0.18, SEG_MAX: 0.7, HY_MAX: 4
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
export const TILT = { UP_DEAD: 0.26, UP_GAIN: 1.1, UP_MAX: 1.45, DN_DEAD: 0.5, DN_GAIN: 0.7, DN_MAX: 1.1, ROLL_DEAD: 0.12, ROLL_GAIN: 0.6, ROLL_MAX: 0.9, RATE: 9, LEGS_OFF: 0.8 };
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
export const newGait = () => ({ phase: 0, x: NaN, z: NaN, sp: 0 });
export function gaitStep(g, x, z, dt) {
    const d = clamp(Number.isFinite(dt) ? dt : 0.016, 0.001, 0.1);
    if (Number.isFinite(g.x) && Number.isFinite(x)) {
        const v = Math.min(10, Math.hypot(x - g.x, z - g.z) / d);
        g.sp += (v - g.sp) * Math.min(1, d * 8);
        g.phase = (g.phase + g.sp * d / BODY.STEP * Math.PI) % (Math.PI * 2);
    }
    g.x = x; g.z = z;
    return g;
}
// Cele stóp (lewa, prawa) pod biodrami; stopy zawsze na podłodze albo nad nią
export function footTargets(g, hx, hz, yaw, floorY, scale) {
    const fx = -Math.sin(yaw), fz = -Math.cos(yaw), rx = Math.cos(yaw), rz = -Math.sin(yaw), moving = Math.min(1, g.sp / 1.2), out = [];
    for (const s of [-1, 1]) {
        const ph = g.phase + (s > 0 ? Math.PI : 0), f = Math.sin(ph) * BODY.STRIDE * moving * scale;
        out.push({ x: hx + rx * s * BODY.LAT * scale + fx * f, y: floorY + Math.max(0, Math.cos(ph)) * BODY.FOOT_LIFT * moving * scale, z: hz + rz * s * BODY.LAT * scale + fz * f });
    }
    return out;
}
// Dwukostkowe IK: kolano wypchnięte w przód (wektor fwd); długość kości dopasowana do wysokości bioder
export function segLength(reach, scale) { return clamp(reach * 0.55, BODY.SEG_MIN * scale, BODY.SEG_MAX * scale); }
export function kneeFor(hip, foot, seg, fwd) {
    let dx = foot.x - hip.x, dy = foot.y - hip.y, dz = foot.z - hip.z, d = Math.hypot(dx, dy, dz) || 1e-6;
    const maxD = 2 * seg - 1e-4; if (d > maxD) { const k = maxD / d; dx *= k; dy *= k; dz *= k; d = maxD; }
    const ax = dx / d, ay = dy / d, az = dz / d, dot = fwd.x * ax + fwd.y * ay + fwd.z * az;
    let px = fwd.x - ax * dot, py = fwd.y - ay * dot, pz = fwd.z - az * dot, pl = Math.hypot(px, py, pz);
    if (pl < 1e-6) { px = 0; py = 0; pz = -1; pl = 1; }
    px /= pl; py /= pl; pz /= pl;
    const h = Math.sqrt(Math.max(0, seg * seg - (d / 2) * (d / 2)));
    return { x: hip.x + dx / 2 + px * h, y: hip.y + dy / 2 + py * h, z: hip.z + dz / 2 + pz * h, foot: { x: hip.x + dx, y: hip.y + dy, z: hip.z + dz } };
}
export const HEIGHT = { lift: 0 };   // bieżące podniesienie rigu (ustawia player.js, czyta network.js: bez cyklu importów)
