// ==========================================
// BECOME THE MONSTER: czysta logika polowania (bez THREE i sieci; testy: tests/modes/monster.mjs). Czas zawsze jako argument.
// Pulsy węchu: co PULSE_EVERY s (gdy został 1 uciekinier: co PULSE_LAST_EVERY s) potwór na PULSE_LEN s widzi uciekinierów przez ściany, a oni dostają ostrzeżenie sekundę wcześniej.
// Final Hunt: w ostatnich FINAL s potwór jest szybszy, a światło się czerwieni i miga. Strach: im bliżej potwór (FEAR_RANGE m), tym mocniejsza czerwona winieta u uciekiniera.
// Wszystko liczy każdy klient sam z zsynchronizowanego czasu rundy (nic dodatkowego nie idzie przez sieć).
// ==========================================
export const HUNT = { ROUND: 120, PULSE_EVERY: 22, PULSE_LAST_EVERY: 10, PULSE_LEN: 2.5, WARN: 1, FINAL: 30, FINAL_BOOST: 1.12, PULSE_BOT_BOOST: 1.2, FEAR_RANGE: 8, FEAR_NEAR: 2 };
const num = (v) => typeof v === 'number' && Number.isFinite(v);
// elapsed = sekundy od startu rundy, alive = liczba uciekinierów na wolności. Zwraca { active, warn, n }: n to numer pulsu (do jednorazowych zdarzeń), -1 gdy poza pulsem.
// ab (opcjonalnie): zdolności potwora z Laboratorium potworów (core/mlablogic.js abilities: pulseEvery, pulseLast, pulseLen); bez nich dawne stałe
export function pulseAt(elapsed, alive, ab) {
    if (!num(elapsed) || elapsed < 0 || !(alive >= 1)) return { active: false, warn: false, n: -1 };
    const len = ab && num(ab.pulseLen) ? ab.pulseLen : HUNT.PULSE_LEN, period = alive <= 1 ? (ab && num(ab.pulseLast) ? ab.pulseLast : HUNT.PULSE_LAST_EVERY) : (ab && num(ab.pulseEvery) ? ab.pulseEvery : HUNT.PULSE_EVERY);
    const phase = elapsed % period, start = period - len, n = Math.floor(elapsed / period);
    if (elapsed >= start && phase >= start) return { active: true, warn: false, n: n };
    if (elapsed >= start - HUNT.WARN && phase >= start - HUNT.WARN && phase < start) return { active: false, warn: true, n: n };
    return { active: false, warn: false, n: -1 };
}
export const finalHunt = (timeLeft) => num(timeLeft) && timeLeft > 0 && timeLeft <= HUNT.FINAL;
export const monsterBoost = (base, timeLeft) => base * (finalHunt(timeLeft) ? HUNT.FINAL_BOOST : 1);
export const botBoost = (timeLeft, pulseActive) => (finalHunt(timeLeft) ? HUNT.FINAL_BOOST : 1) * (pulseActive ? HUNT.PULSE_BOT_BOOST : 1);
// Strach 0..1: 0 poza FEAR_RANGE, 1 w odległości FEAR_NEAR i bliżej
export function fearLevel(dist, range) { if (!num(dist) || dist < 0) return 0; const R = num(range) && range > HUNT.FEAR_NEAR ? range : HUNT.FEAR_RANGE; return Math.max(0, Math.min(1, (R - dist) / (R - HUNT.FEAR_NEAR))); }   // range: zasięg strachu potwora (Laboratorium potworów)
