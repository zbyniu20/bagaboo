// ==========================================
// SCARY GTA: PALIWO W SKRADZIONYCH AUTACH (czysta logika, bez THREE i sieci). Każde auto, którym jedziesz swobodnie, ma bak 0-100%, który spala się z prędkością jazdy.
// Pusty bak NIE zatrzymuje auta (żadnego zablokowania): obniża limit prędkości do EMPTY_MUL (jak uszkodzenia, core/cardamage.js), a limit zmienia się płynnie od LOW_RAMP w dół,
// więc w VR nie ma szarpnięcia (hamowanie nadal rządzi `BRAKE` z drivelogic.js). Na stacjach benzynowych (budynki `gas`) trzeba stanąć przy budynku na REFILL_T sekund:
// tankowanie kosztuje Bucks GTA (COST za procent, lokalny portfel jak w Ammu-Nation), a gdy nie stać na minimum MIN_BUY, nie robi nic.
// Stan jest lokalny u kierowcy (kierowca jest autorytatywny, host nic nie sprawdza, bo mniejsza prędkość zawsze przechodzi poseOk). Jazda po szynach nie ma paliwa.
// Nic nie płaci. Testy: tests/logic.mjs (blok "paliwo"), w przeglądarce tests/fuel.mjs.
// ==========================================
const fin = (n) => typeof n === 'number' && Number.isFinite(n);
const clamp = (n, a, b) => Math.max(a, Math.min(b, n));
export const FUEL = {
    MAX: 100,
    IDLE: 0.015,         // spalanie na sekundę ze stojącym silnikiem (%)
    PER_MS: 0.021,       // dodatkowo na sekundę za każdy m/s prędkości: przy 10 m/s razem ok. 0,22 %/s, czyli bak starcza na ok. 7-8 minut pełnej jazdy
    LOW: 20,             // poniżej tego ostrzeżenie
    LOW_RAMP: 8,         // poniżej tego limit prędkości spada płynnie do EMPTY_MUL
    EMPTY_MUL: 0.3,
    STATION_R: 7,        // tyle metrów od obrysu budynku stacji liczy się jako "przy dystrybutorze"
    STOP_V: 1.5,         // wolniej niż tyle m/s = stoi
    REFILL_T: 3,         // tyle sekund trzeba stać
    COST: 1.5,           // Bucks GTA za procent
    MIN_BUY: 10          // mniej niż tyle procent nie opłaca się tankować (a bez pieniędzy nie ma nic)
};
export const newFuel = () => FUEL.MAX;
export const normalizeFuel = (f) => fin(f) ? clamp(f, 0, FUEL.MAX) : FUEL.MAX;
// Krok czasu w jeździe: speed w m/s (wartość bezwzględna)
export function fuelStep(f, dt, speed) {
    const d = clamp(+dt || 0, 0, 0.5), v = Math.abs(fin(speed) ? speed : 0);
    return clamp(normalizeFuel(f) - (FUEL.IDLE + FUEL.PER_MS * v) * d, 0, FUEL.MAX);
}
// Mnożnik limitu prędkości: 1 do LOW_RAMP, potem płynnie do EMPTY_MUL (nigdy 0)
export const fuelMul = (f) => { const x = normalizeFuel(f); return x >= FUEL.LOW_RAMP ? 1 : FUEL.EMPTY_MUL + (1 - FUEL.EMPTY_MUL) * (x / FUEL.LOW_RAMP); };
export const isLow = (f) => normalizeFuel(f) < FUEL.LOW;
export const isEmpty = (f) => normalizeFuel(f) <= 0.05;
// Odległość punktu od obrysu prostokąta budynku (0 w środku)
export const distToRect = (b, x, z) => Math.hypot(Math.max(b.x0 - x, 0, x - b.x1), Math.max(b.z0 - z, 0, z - b.z1));
// Najbliższa stacja (obiekt budynku z name 'gas') w zasięgu STATION_R albo null
export function stationNear(buildings, x, z) {
    let best = null, bd = FUEL.STATION_R; for (const b of (Array.isArray(buildings) ? buildings : [])) { if (!b || b.name !== 'gas') continue; const d = distToRect(b, x, z); if (d <= bd) { bd = d; best = b; } }
    return best;
}
// Tankowanie: st = { t }; o = { near (stacja w zasięgu), speed, fuel, bucks }. Zwraca { st, fill (procent do dolania), cost, why } gdy czas minął
export const newRefill = () => ({ t: 0 });
export function refillStep(st, dt, o) {
    const d = clamp(+dt || 0, 0, 0.5);
    if (!o.near || Math.abs(o.speed) > FUEL.STOP_V || normalizeFuel(o.fuel) > FUEL.MAX - FUEL.MIN_BUY) return { st: newRefill(), fill: 0, cost: 0, why: '' };
    const t = st.t + d; if (t < FUEL.REFILL_T) return { st: { t: t }, fill: 0, cost: 0, why: '' };
    const want = FUEL.MAX - normalizeFuel(o.fuel), afford = Math.floor(Math.max(0, +o.bucks || 0) / FUEL.COST), fill = Math.min(Math.round(want), afford);
    if (fill < FUEL.MIN_BUY && want >= FUEL.MIN_BUY) return { st: { t: 0 }, fill: 0, cost: 0, why: 'broke' };
    return { st: { t: 0 }, fill: fill, cost: Math.ceil(fill * FUEL.COST), why: fill > 0 ? 'ok' : '' };
}
// Wskazanie dla HUD: tekst i kolor
export function fuelText(f) { const x = Math.round(normalizeFuel(f)); return { text: 'FUEL ' + x + '%' + (isEmpty(f) ? ' EMPTY' : isLow(f) ? ' LOW' : ''), color: isEmpty(f) ? '#ff4a4a' : isLow(f) ? '#ffb030' : '#9aff60' }; }

// ----- kontrola spójności (test) -----
export function fuelProblems() {
    const bad = [], F = FUEL;
    if (!(F.EMPTY_MUL > 0 && F.EMPTY_MUL < 1)) bad.push('the empty multiplier must keep the car moving');
    if (!(F.LOW_RAMP < F.LOW)) bad.push('the slowdown must start after the warning');
    // bak starcza na kilka minut pełnej jazdy, ale nie w nieskończoność
    let f = F.MAX, t = 0; while (f > 0.05 && t < 5000) { f = fuelStep(f, 0.25, 10); t += 0.25; }
    if (t < 240 || t > 720) bad.push('a full tank lasts ' + t + ' s at top speed (want 4-12 min)');
    // płynność: mnożnik nie skacze o więcej niż 0,05 na procent
    for (let x = F.LOW_RAMP; x >= 0; x -= 0.5) if (Math.abs(fuelMul(x) - fuelMul(x - 0.5)) > 0.05) bad.push('fuel multiplier jumps near ' + x);
    if (fuelMul(0) <= 0) bad.push('empty fuel stops the car');
    // pełne tankowanie jest osiągalne za rozsądną cenę
    if (F.COST * F.MAX > 300) bad.push('a full tank is too expensive');
    return bad;
}
