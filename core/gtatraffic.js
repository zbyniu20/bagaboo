// ==========================================
// SCARY GTA: RUCH ULICZNY WG PORY DNIA I POGODY (czysta logika, bez THREE). Tylko wizualne i lokalne (przechodnie i auta z core/gtacrowd.js to dekoracja): w nocy ulice są pustsze,
// w szarym dniu pełniejsze, a w ulewie ludzie chowają się w domach (mniej przechodniów). Mnożniki działają na LICZBĘ (górny limit z jakości zostaje), zmieniają się gładko wraz z porą dnia
// i deszczem, więc nic nie znika nagle. Testy: tests/logic.mjs (blok "ruch wg pory dnia").
// ==========================================
export const TRAFFIC = { NIGHT_CARS: 0.6, NIGHT_PEDS: 0.75, RAIN_PEDS: 0.5, DAY_PEAK: 0.62 };
const fin = (n) => typeof n === 'number' && Number.isFinite(n);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
// k = jasność dnia 0..DAY_PEAK (S.day.k), rain = natężenie deszczu 0..1; zwraca { ped, cars } mnożniki 0..1
export function trafficMul(k, rain) {
    const d = fin(k) ? clamp(k / TRAFFIC.DAY_PEAK, 0, 1) : 0, r = fin(rain) ? clamp(rain, 0, 1) : 0;
    const cars = TRAFFIC.NIGHT_CARS + (1 - TRAFFIC.NIGHT_CARS) * d;
    const peds = (TRAFFIC.NIGHT_PEDS + (1 - TRAFFIC.NIGHT_PEDS) * d) * (1 - (1 - TRAFFIC.RAIN_PEDS) * r);
    return { ped: peds, cars: cars };
}
// Docelowa liczba z górnego limitu (jakość) i mnożnika; zawsze całkowita, 0 tylko gdy limit to 0
export const wanted = (max, mul) => max <= 0 ? 0 : Math.max(1, Math.round(max * clamp(fin(mul) ? mul : 1, 0, 1)));
