// ==========================================
// SCARY GTA: PORA DNIA (czysta logika, bez THREE). Powolny cykl noc -> świt -> szary dzień -> zmierzch -> noc (DAY.PERIOD s, start w nocy). To jest CZYSTO WIZUALNE: "dzień" w neonowym horrorze to
// zachmurzony, szary świt (DAY.PEAK najwyżej 0,7), więc miasto dalej jest nastrojowe; faza nocy z core/gtaextras.js (blackout, horda, napady, kontrakty `dark`, jajka, spotkania, limuzyna) NIE zmienia
// się i nie czyta pory dnia. Efekt to tylko jaśniejszy, szary kolor mgły i tła oraz nieco gęstsza mgła (`fogFactor`), nakładane w JEDNYM miejscu w levels/scarygta.js (tuż po eskalacji mgły
// `S.esc`, która mnoży `DREAD.fogMul` ustawione przez pogodę). Światła otoczenia (`lighting.hemi`) NIE są ruszane: błysk burzy z core/weather.js zapamiętuje jego bazową wartość. Blackout wygasza dzień
// (cel x BLACKOUT_MUL), mutator wyłącza go całkiem (ciemność mutatora jest ustawiana po oświetleniu), a zmiana wartości jest wolna (EASE na sekundę), więc nic nie skacze ani nie miga (komfort VR).
// SIEĆ: host (albo solo) liczy czas cyklu i wysyła go jako jedną liczbę `dn` w migawce; gość przyjmuje ją tylko przez `cleanDay` i między migawkami liczy sam. Nic nie wpływa na rozgrywkę:
// ani na wzrok policji, ani na nagrody. Testy: tests/logic.mjs (blok "pora dnia").
// ==========================================
export const DAY = { PERIOD: 840, PEAK: 0.62, EASE: 0.12, BLACKOUT_MUL: 0.25, FOG_MORE: 0.2, SKY: 0x7d8aa0, FOG: 0x95a1b4, SIGHT_NIGHT: 0.9, SIGHT_DAY: 1.15, STORM_SIGHT: 0.85 };
const fin = (n) => typeof n === 'number' && Number.isFinite(n);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
// Czas cyklu 0..PERIOD z sieci albo z zapisu; śmieci dają 0 (noc)
export const cleanDay = (t) => fin(t) ? ((t % DAY.PERIOD) + DAY.PERIOD) % DAY.PERIOD : 0;
export const advance = (t, dt) => cleanDay(cleanDay(t) + clamp(fin(dt) ? dt : 0, 0, 0.5));
// Jasność dnia 0..PEAK dla czasu cyklu: gładka górka (smoothstep z kosinusa), zero w środku nocy i w pełni dnia PEAK
export function dayLevel(t) {
    const x = cleanDay(t) / DAY.PERIOD, raw = 0.5 - 0.5 * Math.cos(2 * Math.PI * x), s = raw * raw * (3 - 2 * raw);
    return DAY.PEAK * s;
}
export const phaseOf = (t) => { const x = cleanDay(t) / DAY.PERIOD, l = dayLevel(t) / DAY.PEAK; return l < 0.12 ? 'night' : (l > 0.88 ? 'day' : (x < 0.5 ? 'dawn' : 'dusk')); };
// Cel jasności: blackout wygasza dzień, wyłączenie (mutator) zeruje
export const dayTarget = (t, o) => o && o.off ? 0 : dayLevel(t) * (o && o.blackout ? DAY.BLACKOUT_MUL : 1);
// Wolne doganianie celu (najwyżej EASE na sekundę): bieżąca wartość k, cel, krok czasu
export function dayEase(k, target, dt) {
    const d = clamp(fin(dt) ? dt : 0, 0, 0.5), a = fin(k) ? clamp(k, 0, DAY.PEAK) : 0, goal = fin(target) ? clamp(target, 0, DAY.PEAK) : 0;
    return a + clamp(goal - a, -DAY.EASE * d, DAY.EASE * d);
}
// Mnożnik gęstości mgły: nieco gęstsza w dzień (zachmurzenie), 1 w nocy
export const fogFactor = (k) => 1 + DAY.FOG_MORE * clamp(fin(k) ? k : 0, 0, DAY.PEAK) / DAY.PEAK;
// Mieszanie kolorów 0xRRGGBB: k = 0 daje a, k = 1 daje b (liniowo po kanałach)
export function mixHex(a, b, k) {
    const t = clamp(fin(k) ? k : 0, 0, 1), ch = (s) => Math.round(((a >> s) & 255) * (1 - t) + ((b >> s) & 255) * t);
    return (ch(16) << 16) | (ch(8) << 8) | ch(0);
}
// Kolor mgły i tła dla jasności dnia k względem kolorów bazowych poziomu: dzień ciągnie je ku DAY.FOG i DAY.SKY, ale najwyżej o PEAK
export const fogColor = (base, k) => mixHex(base, DAY.FOG, clamp(fin(k) ? k : 0, 0, DAY.PEAK));
export const skyColor = (base, k) => mixHex(base, DAY.SKY, clamp(fin(k) ? k : 0, 0, DAY.PEAK));
// WPŁYW NA ROZGRYWKĘ: mnożnik wzroku policji (host): noc 0,9, szary dzień 1,15 (k = jasność dnia 0..PEAK), burza dodatkowo x0,85 (deszcz zasłania widok); gładki, bo k dogania cel powoli
export const sightFor = (k, storm) => (DAY.SIGHT_NIGHT + (DAY.SIGHT_DAY - DAY.SIGHT_NIGHT) * clamp(fin(k) ? k : 0, 0, DAY.PEAK) / DAY.PEAK) * (storm ? DAY.STORM_SIGHT : 1);
export function dayProblems() {
    const bad = [];
    if (DAY.PEAK > 0.7) bad.push('the day is too bright for a horror city (' + DAY.PEAK + ')');
    if (DAY.PERIOD < 300) bad.push('the cycle is too fast');
    if (sightFor(0, false) > 1 || sightFor(DAY.PEAK, true) < 0.7) bad.push('day sight multiplier out of its fair range');
    if (dayLevel(0) !== 0) bad.push('the cycle does not start at night');
    let mx = 0, prev = dayLevel(0);
    for (let t = 1; t <= DAY.PERIOD; t++) { const l = dayLevel(t); mx = Math.max(mx, Math.abs(l - prev)); prev = l; }
    if (mx > DAY.EASE) bad.push('the cycle changes faster (' + mx.toFixed(3) + '/s) than the easing follows (' + DAY.EASE + '/s)');
    for (let t = 0; t <= DAY.PERIOD; t += 7) { const l = dayLevel(t); if (l < 0 || l > DAY.PEAK + 1e-9) bad.push('level out of range at ' + t); }
    return bad;
}
