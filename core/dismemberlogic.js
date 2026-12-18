// ==========================================
// BECOME THE MONSTER: urwane kończyny (czysta logika, bez THREE i sieci; testy: tests/modes/monster.mjs)
// Gdy potwór złapie gracza, host (albo gracz solo) losuje, co ofiara traci: lewą rękę, prawą rękę, obie ręce albo głowę.
// Kod to maska bitów: 1 = lewa ręka, 2 = prawa ręka (3 = obie), 4 = głowa. Przez sieć idzie tylko mapa id -> kod, a odbiorca przyjmuje ją przez cleanDismember.
// Pokazywanie jest opcją każdego gracza (SETTINGS.gore, domyślnie włączona). Kod rozstrzyga o życiu (catchOutcome): jedna ręka = gracz żyje, dwie ręce albo głowa = odpada.
// ==========================================
export const DM = { LEFT: 1, RIGHT: 2, HEAD: 4 };
export const DM_CODES = [1, 2, 3, 4];
export const MAX_ENTRIES = 16;
// Kod w sieci i w zapisie stanu: dowolna niepusta maska bitów (np. 5 = lewa ręka i potem głowa, przy urywaniu w dłoni potwora)
export const validCode = (c) => Number.isInteger(c) && c >= 1 && c <= 7;
export function pickDismember(rand) { return DM_CODES[Math.min(DM_CODES.length - 1, Math.floor(rand() * DM_CODES.length))]; }
// Skutek złapania: pierwsza urwana RĘKA nie zabija (gracz gra dalej z jedną ręką), dwie ręce albo głowa zabijają.
// prev = kod, który gracz już ma; pick = wylosowany; wylosowanie ręki, której już nie ma, urywa drugą (więc drugie złapanie zawsze zabija).
// Zwraca { code: nowy kod, dead: czy gracz odpada z rundy }.
export const GRACE = 3.0;   // s ochrony po przeżytym złapaniu: potwór stojący przy ofierze nie urwie jej od razu drugiej ręki
export function catchOutcome(prev, pick) {
    prev = validCode(prev) ? prev : 0; if (!DM_CODES.includes(pick)) pick = DM.LEFT;
    if ((pick === DM.LEFT || pick === DM.RIGHT) && (prev & pick)) pick = pick === DM.LEFT ? DM.RIGHT : DM.LEFT;
    const code = prev | pick;
    return { code: code, dead: (code & DM.HEAD) !== 0 || (code & 3) === 3 };
}
export const lostLeft = (c) => (c & DM.LEFT) !== 0;
export const lostRight = (c) => (c & DM.RIGHT) !== 0;
export const lostHead = (c) => (c & DM.HEAD) !== 0;
export function dismemberText(c) { return (c & 4) ? 'your head' : ((c & 3) === 3 ? 'both hands' : ((c & 1) ? 'your left hand' : ((c & 2) ? 'your right hand' : ''))); }   // po bitach: 5-7 (ręka, potem głowa) też mają tekst
// Mapa od hosta: tylko poprawne kody i rozsądne klucze; reszta jest odrzucana (zwraca zawsze nowy obiekt bez prototypu)
export function cleanDismember(raw) {
    const out = Object.create(null);
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
    let n = 0;
    for (const k of Object.keys(raw)) {
        if (n >= MAX_ENTRIES) break;
        if (typeof k !== 'string' || !k || k.length > 64 || k === '__proto__') continue;
        if (!validCode(raw[k])) continue;
        out[k] = raw[k]; n++;
    }
    return out;
}

// ---------- CHWYT, RZUT I URYWANIE (gracz-potwór; liczy host z własnego widoku dłoni i głów, ofiara tylko wykonuje jego polecenia) ----------
// Potwór zaciska dłoń (squeeze, grip >= ON) przy głowie albo tułowiu gracza: trzyma go w tej dłoni (ofiara wisi głową w jego dłoni).
// Puszczenie (grip < OFF) rzuca ofiarę z prędkością dłoni (razy THROW_MUL, do THROW_MAX m/s). Po MAX_HOLD s ofiara wypada sama (bez rzutu), żeby potwór jej nie więził.
// Druga dłoń zaciśnięta przy głowie albo dłoni trzymanego gracza chwyta tę część; rozciągnięcie obu dłoni o TEAR_PULL m ją urywa (kod jak przy złapaniu: catchOutcome).
export const GRAB = { ON: 0.8, OFF: 0.45, REACH: 0.5, BODY_DROP: 0.45, MAX_HOLD: 8, TEAR_REACH: 0.35, TEAR_PULL: 0.4, THROW_MUL: 1.6, THROW_MAX: 12, THROW_UP: 1.5, VEL_WINDOW: 0.15 };
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
// Histereza zacisku: zaciśnięta dłoń puszcza dopiero poniżej OFF (drżenie spustu nie rzuca ofiarą)
export const gripped = (g, was) => (was ? g > GRAB.OFF : g >= GRAB.ON);
// hands: [{ x, y, z, on }] (dłonie potwora), cands: [{ id, x, y, z }] (głowy wolnych graczy) -> { id, hand } najbliższej ofiary w zasięgu głowy albo tułowia, albo null
export function grabTarget(hands, cands) {
    let best = null, bd = Infinity;
    (hands || []).forEach((h, i) => {
        if (!h || !h.on) return;
        for (const c of cands || []) {
            const d = Math.min(dist(h, c), dist(h, { x: c.x, y: c.y - GRAB.BODY_DROP, z: c.z }));
            if (d < GRAB.REACH && d < bd) { bd = d; best = { id: c.id, hand: i }; }
        }
    });
    return best;
}
// Część trzymanego gracza pod wolną dłonią: v = { head, l, r } (pozycje albo null), prev = kod, który już stracił -> DM.HEAD / DM.LEFT / DM.RIGHT albo 0
export function tearPart(hand, v, prev) {
    let best = 0, bd = GRAB.TEAR_REACH;
    const opts = [[DM.HEAD, v && v.head], [DM.LEFT, v && v.l], [DM.RIGHT, v && v.r]];
    for (const [code, p] of opts) { if (!p || (prev & code)) continue; const d = dist(hand, p); if (d < bd) { bd = d; best = code; } }
    return best;
}
// Urwanie: dłonie potwora rozsunięte o TEAR_PULL od chwili chwycenia części
export const tearReady = (d0, d) => Number.isFinite(d0) && Number.isFinite(d) && d - d0 >= GRAB.TEAR_PULL;
// Prędkość dłoni z próbek z ostatnich VEL_WINDOW s: samples = [{ t, x, y, z }] (rosnący czas) -> { x, y, z }
export function handVelocity(samples) {
    const s = samples || [], n = s.length; if (n < 2) return { x: 0, y: 0, z: 0 };
    let i = 0; while (i < n - 2 && s[n - 1].t - s[i + 1].t >= GRAB.VEL_WINDOW) i++;
    const a = s[i], b = s[n - 1], dt = b.t - a.t; if (!(dt > 1e-3)) return { x: 0, y: 0, z: 0 };
    return { x: (b.x - a.x) / dt, y: (b.y - a.y) / dt, z: (b.z - a.z) / dt };
}
// Prędkość rzutu: prędkość dłoni razy THROW_MUL, co najmniej THROW_UP w górę, długość najwyżej THROW_MAX; zawsze skończone liczby
export function throwVelocity(v) {
    const f = (x) => (Number.isFinite(x) ? x : 0);
    let x = f(v && v.x) * GRAB.THROW_MUL, y = Math.max(GRAB.THROW_UP, f(v && v.y) * GRAB.THROW_MUL), z = f(v && v.z) * GRAB.THROW_MUL;
    const l = Math.hypot(x, y, z); if (l > GRAB.THROW_MAX) { const k = GRAB.THROW_MAX / l; x *= k; y *= k; z *= k; }
    return [x, y, z];
}
// Od hosta: trzymany gracz [id, dłoń 0|1] albo null; rzut [id, vx, vy, vz, numer] albo null (prędkość przycięta jak throwVelocity)
export function cleanHold(raw) {
    if (!Array.isArray(raw) || raw.length !== 2 || typeof raw[0] !== 'string' || !raw[0] || raw[0].length > 64 || (raw[1] !== 0 && raw[1] !== 1)) return null;
    return { id: raw[0], hand: raw[1] };
}
export function cleanThrow(raw) {
    if (!Array.isArray(raw) || raw.length !== 5 || typeof raw[0] !== 'string' || !raw[0] || raw[0].length > 64 || !Number.isInteger(raw[4]) || raw[4] < 0) return null;
    if (![raw[1], raw[2], raw[3]].every(Number.isFinite)) return null;
    const l = Math.hypot(raw[1], raw[2], raw[3]), k = l > GRAB.THROW_MAX ? GRAB.THROW_MAX / l : 1;
    return { id: raw[0], v: [raw[1] * k, raw[2] * k, raw[3] * k], n: raw[4] };
}
