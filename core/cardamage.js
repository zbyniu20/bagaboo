// ==========================================
// SCARY GTA: USZKODZENIA AUT I RADIOWOZÓW (czysta logika, bez THREE; testy: tests/logic.mjs (blok "car damage"), w przeglądarce tests/freecars.mjs i tests/copcars.mjs).
// AUTO GRACZA ma zdrowie 0-100 (`hp`). Kierowca liczy je u siebie z uderzeń (`impact` z `driveStep`; auto-hamowanie sprawia, że uderzenia są małe, dlatego próg to 0,5 m/s, a nie 1,0 jak w odruchu "bump"):
// 12 pkt na każdy m/s ponad próg (zmierzone fuzzem po mieście: 2-4 uderzenia na minutę chaotycznej jazdy, mediana 0,7 m/s, najmocniejsze ok. 4,2 m/s przy limicie jazdy 10 m/s, czyli do ok. 45 pkt naraz). Poniżej `SMOKE_AT` auto dymi,
// a poniżej `FULL_AT` traci prędkość maksymalną (mnożnik `speedMul` od 1 do `MIN_MUL`, nigdy do zera: nie ma zablokowania, gracz może wysiąść). Mnożnik zmienia TYLKO limit w `driveStep` (core/drivelogic.js: `world.vmul`),
// który zwalnia auto hamowaniem nie ostrzejszym niż BRAKE, więc utrata mocy w pełnej prędkości nie jest nagłym szarpnięciem (test to mierzy). Zdrowie rośnie tylko przez powrót auta na parking.
// Kierowca-gość wysyła `hp` w pozie, a host przyjmuje najwyżej tyle, ile miał zapisane (zdrowie nie rośnie w trakcie jazdy), i rozsyła je w migawce `fd`.
// RADIOWOZY nie dają się taranować (auto hamuje samo kilka metrów przed nimi, uderzenie poniżej 1 m/s), więc tracą zdrowie od STRZAŁÓW: promień strzału kontra dwie kule na radiowóz (te same co okręgi kolizji).
// Poniżej `CRUISER_SLOW_AT` jadą wolniej, przy 0 są wyłączone (stoją, dymią i po `DISABLED_STAY` s znikają).
// ==========================================
export const CD = { HP: 100, IMPACT_MIN: 0.5, PER_MS: 12, SMOKE_AT: 50, FULL_AT: 60, MIN_MUL: 0.3, CRUISER_SHOT: 8, CRUISER_SLOW_AT: 50, CRUISER_MIN_MUL: 0.4, DISABLED_STAY: 15, SPHERE_R: 1.25, SPHERE_Y: 0.9 };
export const HP = CD.HP;   // `import * as CD` w modułach 3D czyta CD.HP, CD.cleanHp itd. (stała jest też w obiekcie CD)
const fin = (n) => typeof n === 'number' && Number.isFinite(n);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const cleanHp = (v) => fin(v) ? clamp(v, 0, CD.HP) : CD.HP;
// Punkty zdrowia utracone przy uderzeniu o sile `impact` (m/s)
export const impactDamage = (impact) => fin(impact) && impact > CD.IMPACT_MIN ? (impact - CD.IMPACT_MIN) * CD.PER_MS : 0;
export const takeDamage = (hp, dmg) => clamp(cleanHp(hp) - (fin(dmg) ? Math.max(0, dmg) : 0), 0, CD.HP);
// Mnożnik prędkości maksymalnej auta gracza: 1 przy zdrowiu od FULL_AT, w dół do MIN_MUL przy zerze
export const speedMul = (hp) => { const h = cleanHp(hp); return h >= CD.FULL_AT ? 1 : clamp(CD.MIN_MUL + (1 - CD.MIN_MUL) * h / CD.FULL_AT, CD.MIN_MUL, 1); };
export const smoking = (hp) => cleanHp(hp) < CD.SMOKE_AT;
// Poziom dymu 0..1 (0 = brak): rośnie, im mniej zdrowia
export const smokeLevel = (hp) => smoking(hp) ? clamp(1 - cleanHp(hp) / CD.SMOKE_AT, 0.15, 1) : 0;
// Komunikat przy przekroczeniu progu (a -> b): 'smoke' gdy auto zaczyna dymić, 'fail' gdy zdrowie spada poniżej 20, inaczej null
export const warnText = (before, after) => { const a = cleanHp(before), b = cleanHp(after); if (a >= 20 && b < 20) return 'fail'; if (a >= CD.SMOKE_AT && b < CD.SMOKE_AT) return 'smoke'; return null; };
// Radiowóz: mnożnik prędkości (0 = wyłączony), strzał
export const cruiserMul = (hp) => { const h = cleanHp(hp); return h <= 0 ? 0 : h >= CD.CRUISER_SLOW_AT ? 1 : clamp(CD.CRUISER_MIN_MUL + (1 - CD.CRUISER_MIN_MUL) * h / CD.CRUISER_SLOW_AT, CD.CRUISER_MIN_MUL, 1); };
export const shotDamage = () => CD.CRUISER_SHOT;
// Środki dwóch kul radiowozu (przód i tył, jak okręgi kolizji w copcarlogic.js) na wysokości SPHERE_Y
export const spheresOf = (c, half) => [half, -half].map(o => [c.x + Math.sin(c.yaw) * o, CD.SPHERE_Y, c.z + Math.cos(c.yaw) * o]);
// Najbliższe trafienie promienia (o, d: trzyelementowe, d jednostkowy) w radiowóz: { id, t, e } albo null; tylko żywe (hp > 0) i do `range` metrów
export function cruiserRay(o, d, cars, half, range) {
    let best = null;
    for (const c of (cars || [])) {
        if (!c || !(cleanHp(c.hp) > 0)) continue;
        for (const s of spheresOf(c, half)) {
            const ox = o[0] - s[0], oy = o[1] - s[1], oz = o[2] - s[2], b = ox * d[0] + oy * d[1] + oz * d[2], cc = ox * ox + oy * oy + oz * oz - CD.SPHERE_R * CD.SPHERE_R, disc = b * b - cc;
            if (disc < 0) continue; const t = -b - Math.sqrt(disc); if (!(t > 0) || t > (range || 60)) continue;
            if (!best || t < best.t) best = { id: c.id, t: t, e: [o[0] + d[0] * t, o[1] + d[1] * t, o[2] + d[2] * t] };
        }
    }
    return best;
}
