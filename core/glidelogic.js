// ==========================================
// POŚLIZG GRACZA (czysta logika, bez THREE; testy: tests/logic.mjs (blok "glide")). Dotąd po krótkim "pędzie po biegu" (FRICTION_RUN, MOMENTUM_TIME w core/player.js) gracz zatrzymywał się NAGLE (hamowanie 0,15 na krok fizyki = prawie natychmiast).
// Teraz, gdy stoisz wyprostowany (głowa wysoko, nie kucasz), prędkość zanika wygładzonym tłumieniem exp(-dt / TAU): po zatrzymaniu rąk albo wyjściu z biegu ślizgasz się DELIKATNIE (z 5 m/s około metra, ok. sekundy do zatrzymania),
// zamiast stawać w miejscu. Kucasz (głowa niżej o CROUCH_DROP) albo masz dłoń na powierzchni, linie, lot: bez zmian (stare hamowanie), więc precyzyjne ruchy się nie zmieniają. Krok fizyki jest stały (1/90 s).
// Tylko VR, wyłączane przez L.noSlide / L.noGlide poziomu i SETTINGS.glide === false. Lokalne, nic nie idzie przez sieć.
// ==========================================
export const GLIDE = { TAU: 0.2, DT: 1 / 90, STOP_V: 0.05, CROUCH_DROP: 0.25 };
const fin = (n) => typeof n === 'number' && Number.isFinite(n);
// Współczynnik prędkości na jeden krok fizyki
export const glideK = (dt) => Math.exp(-(fin(dt) && dt > 0 ? dt : GLIDE.DT) / GLIDE.TAU);
// Czy gracz stoi wyprostowany (głowa nie niżej niż CROUCH_DROP od zwykłej wysokości)
export const isUpright = (head, standRef) => fin(head) && fin(standRef) && head > standRef - GLIDE.CROUCH_DROP;
// Jeden krok: v = { x, z } (mutowane); zwraca true, gdy poślizg się skończył (prędkość poniżej STOP_V i wyzerowana)
export function glideStep(v, dt) {
    const k = glideK(dt); v.x *= k; v.z *= k;
    if (Math.hypot(v.x, v.z) < GLIDE.STOP_V) { v.x = 0; v.z = 0; return true; }
    return false;
}
// Droga i czas poślizgu z prędkości v0 (do testów i strojenia)
export function glideRun(v0) {
    const v = { x: fin(v0) ? v0 : 0, z: 0 }; let d = 0, t = 0;
    for (let i = 0; i < 90 * 10; i++) { d += v.x * GLIDE.DT; t += GLIDE.DT; if (glideStep(v, GLIDE.DT)) break; }
    return { dist: d, time: t };
}
