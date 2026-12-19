// ==========================================
// GABINET PROFESORA HALE (czysta logika, bez THREE): ukryty poziom-escape room dla ok. 12-latków, solo i w grupie, bez straszenia.
// Odblokowanie (lobby, core/haleclues.js): plakat "PROFESSOR HALE IS MISSING!" i trzy tryby: złoty (nisko pod kufrem w lobby), srebrny (skrzynka z kłódką
// w sali Levels; trzy cyfry stoją przy starcie Metro, Hotelu i Dream Core) i miedziany (przejście dowolnego poziomu, levelReward w core/economy.js).
// Z trzema trybami zegar w lobby przyjmuje godzinę z rymowanki (HALF PAST NINE), regał odjeżdża i otwiera przejście. Stan: SAVE.hale (normalizeHale).
// Pokoje (levels/hale.js): 1 szyfr na szufladach, 2 waga (dokładnie 37), 3 lustra i filtry (kolor z tablicy, światło trzymane HOLD s). Układ z ziarna
// (genRun), stan pokoi liczy host (applyAction, tick), goście wysyłają tylko akcje, a wszystko z sieci przechodzi przez cleanAction / cleanState.
// Testy: tests/modes/hale.mjs (logika), tests/hale.mjs (przeglądarka, od czystego zapisu), tests/logic.mjs (miedziany tryb w economy.js).
// ==========================================
export const HALE = {
    GEARS: ['gold', 'silver', 'copper'], DIGITS: { metro: 4, hotel: 7, dreamcore: 2 }, CODE: ['metro', 'hotel', 'dreamcore'], CLOCK: { h: 9, m: 30 },
    TRIES: 3, LOCK: 20, HINT_PEN: 30, HOLD: 5, ROOMS: 3, TARGET: 37, REWARD_FIRST: 300, REWARD_REPEAT: 60,
    SIGN_R: 4, CHIME_R: 8, BUZZ_R: 2, GRAB_R: 0.35, DESK_R: 1.3, MAX_T: 36000
};
export const POSTER_TITLE = 'PROFESSOR HALE IS MISSING!';
export const GEAR_INFO = {
    gold: { name: 'Gold gear', color: 0xffc23a, rhyme: ['Gold sleeps low where the old trunk stands.', 'Get down on your knees and use your hands!'] },
    silver: { name: 'Silver gear', color: 0xd8e4f0, rhyme: ['Silver is locked in the Levels hall.', 'Find three digits: Metro, Hotel, Dream Core.'] },
    copper: { name: 'Copper gear', color: 0xd2763a, rhyme: ['Copper is earned and never found:', 'clear any level, safe and sound.'] }
};
export const CLOCK_RHYME = ['Three gears turning? Then set the clock:', 'HALF PAST NINE, and hear it knock!'];
const int = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi;

// ---------- zapis (SAVE.hale) ----------
export function normalizeHale(raw) {
    const out = { gears: [], digits: [], open: false, runs: 0, best: 0 };
    if (!raw || typeof raw !== 'object') return out;
    if (Array.isArray(raw.gears)) for (const g of raw.gears) if (HALE.GEARS.includes(g) && !out.gears.includes(g)) out.gears.push(g);
    if (Array.isArray(raw.digits)) for (const d of raw.digits) if (HALE.CODE.includes(d) && !out.digits.includes(d)) out.digits.push(d);
    out.open = raw.open === true;
    if (int(raw.runs, 0, 1e6)) out.runs = raw.runs;
    if (int(raw.best, 1, HALE.MAX_T)) out.best = raw.best;
    return out;
}
const copy = (st) => normalizeHale(st);
// Znaleziony tryb: { state, isNew, count, all }
export function addGear(st, id) {
    const s = copy(st); if (!HALE.GEARS.includes(id) || s.gears.includes(id)) return { state: s, isNew: false, count: s.gears.length, all: canOpen(s) };
    s.gears.push(id); return { state: s, isNew: true, count: s.gears.length, all: canOpen(s) };
}
// Cyfra zobaczona przy starcie poziomu: { state, isNew, digit }
export function noteDigit(st, level) {
    const s = copy(st); if (!HALE.CODE.includes(level)) return { state: s, isNew: false, digit: -1 };
    const isNew = !s.digits.includes(level); if (isNew) s.digits.push(level);
    return { state: s, isNew: isNew, digit: HALE.DIGITS[level] };
}
export const padlockCode = () => HALE.CODE.map(l => HALE.DIGITS[l]).join('');
export const padlockCheck = (typed) => String(typed) === padlockCode();
export const clockCheck = (h, m) => h === HALE.CLOCK.h && m === HALE.CLOCK.m;
export const canOpen = (st) => HALE.GEARS.every(g => st.gears.includes(g));
// Notes profesora: cyfry w kolejności kodu, nieznane jako '?'
export const notebook = (st) => HALE.CODE.map(l => st.digits.includes(l) ? String(HALE.DIGITS[l]) : '?').join(' ');
// Miedziany tryb: przejście dowolnego poziomu z sali Levels (nie samego gabinetu). kindOf(id) -> kind z rejestru
export const copperFor = (level, kindOf) => level !== 'hale' && kindOf(level) === 'level';
// Wskazówki przy trybie: dzwonienie w promieniu CHIME_R (głośniej bliżej), wibracja do BUZZ_R, napis NEAR / FAR na plakacie
export function gearCue(dist) {
    const d = Number.isFinite(dist) ? Math.max(0, dist) : Infinity;
    return { vol: d < HALE.CHIME_R ? 1 - d / HALE.CHIME_R : 0, buzz: d < HALE.BUZZ_R, label: d < 6 ? 'NEAR' : 'FAR' };
}
// Koniec biegu: { state, best } (best = nowy rekord drużyny na tym urządzeniu)
export function finishRun(st, sec) {
    const s = copy(st), t = Math.max(1, Math.min(HALE.MAX_T, Math.round(sec))); s.runs++;
    const best = !s.best || t < s.best; if (best) s.best = t;
    return { state: s, best: best };
}

// ---------- pokoje: układ z ziarna ----------
export function mkRng(seed) {
    let a = (seed >>> 0) || 1;
    return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const ABC = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
export const DRAWERS = 'ABCDEFGHIJKLMNOP'.split('');   // 16 szuflad 4 x 4
export const shiftLetter = (ch, k) => ABC[(ABC.indexOf(ch) + (k % 26) + 26) % 26];
export const ITEMS = ['CUP', 'BOOK', 'LAMP', 'GLOBE', 'STONE'];
export const COLORS = ['', 'red', 'blue', 'yellow'];
export const NEEDS = ['purple', 'green', 'orange'];
export function mixColor(set) {
    const c = [...new Set(set)].filter(Boolean).sort().join('+');
    return { '': 'white', red: 'red', blue: 'blue', yellow: 'yellow', 'blue+red': 'purple', 'blue+yellow': 'green', 'red+yellow': 'orange' }[c] || 'brown';
}
// Siatka luster 5 x 5 (kolumna c, rząd r; r rośnie w głąb pokoju). Lampa świeci z lewej w rzędzie 0, drzwi przyjmują promień wychodzący z kolumny 0 w głąb.
// Lustro: 0 = '/', 1 = '\', 2 = bokiem (promień przechodzi). Rozwiązanie luster jest jedno (LIGHT_SOL), kolor zależy od filtrów.
export const GRID = 5, MIRRORS = [[3, 0], [3, 3], [0, 3], [1, 3]], FILTERS = [[3, 1], [2, 3]], LIGHT_SOL = [1, 0, 0, 2];
export function traceBeam(mir, fil) {
    let c = -1, r = 0, dc = 1, dr = 0; const path = [[c, r]], cols = [];
    for (let i = 0; i < 40; i++) {
        c += dc; r += dr;
        if (c < 0 || c >= GRID || r < 0 || r >= GRID) break;
        const mi = MIRRORS.findIndex(m => m[0] === c && m[1] === r);
        if (mi >= 0 && mir[mi] !== 2) { const t = dc; if (mir[mi] === 0) { dc = -dr; dr = -t; } else { dc = dr; dr = t; } path.push([c, r]); }
        const fi = FILTERS.findIndex(f => f[0] === c && f[1] === r); if (fi >= 0 && fil[fi]) cols.push(COLORS[fil[fi]]);
    }
    path.push([c, r]);
    return { path: path, hit: c === 0 && r === GRID && dr === 1, color: mixColor(cols) };
}
const NEED_COLS = { purple: ['red', 'blue'], green: ['blue', 'yellow'], orange: ['red', 'yellow'] };
export const filterSolution = (need) => NEED_COLS[need].map(n => COLORS.indexOf(n));
export function genRun(seed) {
    const R = mkRng(seed), pick = (n) => Math.floor(R() * n);
    const shift = 1 + pick(5), word = [];
    while (word.length < 3) { const d = pick(16); if (!word.includes(d)) word.push(d); }
    const enc = word.map(i => shiftLetter(DRAWERS[i], shift));
    let w = null, sol = 0, d = 0;
    for (let k = 0; k < 100 && !w; k++) {
        const cup = 3 + pick(3), book = 2 * cup; d = 2 + pick(4); const lamp = book + d, globe = lamp + cup, base = [cup, book, lamp, globe], subs = [];
        for (let m = 1; m < 16; m++) { let s = 0; for (let i = 0; i < 4; i++) if (m & (1 << i)) s += base[i]; const st = HALE.TARGET - s; if (st >= 4 && st <= 15 && st !== cup) subs.push([m, st]); }
        if (subs.length) { const [m, st] = subs[pick(subs.length)]; w = base.concat([st]); sol = m | 16; }
    }
    const need = NEEDS[pick(3)];
    let mir0 = LIGHT_SOL.slice(); while (mir0.join() === LIGHT_SOL.join()) mir0 = MIRRORS.map(() => pick(3));
    return { seed: seed >>> 0, shift: shift, word: word, enc: enc, w: w, sol: sol, d: d, need: need, mir0: mir0 };
}
// Tablica na drugiej połowie pokoju 2: trzy porównania i jedna znana waga (kamień ma wagę na sobie)
export const scaleClues = (run) => ['CUP = ' + run.w[0], 'BOOK = 2 x CUP', 'LAMP = BOOK + ' + run.d, 'GLOBE = LAMP + CUP'];
export const panWeight = (run, pan) => run.w.reduce((s, x, i) => s + (pan & (1 << i) ? x : 0), 0);
export const lightOk = (run, st) => { const b = traceBeam(st.mir, st.fil); return b.hit && b.color === run.need; };

// ---------- pokoje: stan i akcje (liczy host) ----------
export const HINTS = [
    ['The note is in code. The KEY is on the other side of the wall.', 'Turn the wheel by the key number. Read the inner ring.', 'Open the drawers in the same order as the letters on the note.'],
    ['The board behind the wall says what everything weighs.', 'Start with the cup. A book weighs two cups.', 'Put things on the pan until the scale says BALANCED.'],
    ['The colour the door wants is on the board behind the wall.', 'Two filters mix: red + blue = purple, blue + yellow = green.', 'Turn the mirrors so the beam ends on the crystal in the door.']
];
export const ACTS = { wheel: [-1, 1], drawer: [0, 15], pan: [0, 4], weigh: [0, 0], mirror: [0, 3], filter: [0, 1], hint: [0, 2] };
export function newState(run) {
    return { room: 0, step: 0, bad: 0, lk: 0, wheel: 0, pan: 0, wres: '', mir: run.mir0.slice(), fil: [0, 0], charge: 0, pen: 0, hints: [0, 0, 0], t: 0, grp: false };
}
const clone = (s) => Object.assign({}, s, { mir: s.mir.slice(), fil: s.fil.slice(), hints: s.hints.slice() });
// Akcja gracza: { st, ev }; ev: '' (nic), 'ok', 'bad', 'lock', 'solved', 'heavy', 'light', 'hint', 'turn'
export function applyAction(run, st0, a) {
    const st = clone(st0), v = a.v;
    if (a.k === 'hint') { if (v !== st.room || v >= HALE.ROOMS || st.hints[v] >= HINTS[v].length) return { st: st, ev: '' }; st.hints[v]++; st.pen += HALE.HINT_PEN; return { st: st, ev: 'hint' }; }
    if (a.k === 'wheel') { st.wheel = (st.wheel + v + 26) % 26; return { st: st, ev: 'turn' }; }
    if (a.k === 'drawer' && st.room === 0) {
        if (st.lk > 0) return { st: st, ev: '' };
        if (v === run.word[st.step]) { st.step++; st.bad = 0; if (st.step < run.word.length) return { st: st, ev: 'ok' }; st.room = 1; return { st: st, ev: 'solved' }; }
        st.step = 0; st.bad++; if (st.bad < HALE.TRIES) return { st: st, ev: 'bad' };
        st.bad = 0; st.lk = HALE.LOCK; return { st: st, ev: 'lock' };
    }
    if (a.k === 'pan' && st.room === 1) { st.pan ^= 1 << v; st.wres = ''; return { st: st, ev: 'turn' }; }
    if (a.k === 'weigh' && st.room === 1) {
        const s = panWeight(run, st.pan); st.wres = s > HALE.TARGET ? 'heavy' : (s < HALE.TARGET ? 'light' : 'ok');
        if (st.wres !== 'ok') return { st: st, ev: st.wres }; st.room = 2; return { st: st, ev: 'solved' };
    }
    if (a.k === 'mirror' && st.room === 2) { st.mir[v] = (st.mir[v] + 1) % 3; st.charge = 0; return { st: st, ev: 'turn' }; }
    if (a.k === 'filter' && st.room === 2) { st.fil[v] = (st.fil[v] + 1) % COLORS.length; st.charge = 0; return { st: st, ev: 'turn' }; }
    return { st: st, ev: '' };
}
// Krok czasu (host): zegar biegu, blokada szuflad, ładowanie kryształu w pokoju 3
export function tick(run, st0, dt) {
    const st = clone(st0), d = Number.isFinite(dt) ? Math.min(Math.max(dt, 0), 0.5) : 0;
    if (st.room < HALE.ROOMS) st.t = Math.min(HALE.MAX_T, st.t + d);
    st.lk = Math.max(0, st.lk - d);
    if (st.room === 2) { st.charge = lightOk(run, st) ? st.charge + d : 0; if (st.charge >= HALE.HOLD) { st.charge = HALE.HOLD; st.room = 3; return { st: st, ev: 'solved' }; } }
    return { st: st, ev: '' };
}
export const totalTime = (st) => Math.round(st.t + st.pen);

// ---------- sieć: wszystko od innych graczy przez te filtry ----------
export function cleanAction(raw) {
    if (!raw || typeof raw !== 'object' || typeof raw.k !== 'string' || !Object.prototype.hasOwnProperty.call(ACTS, raw.k)) return null;
    const [lo, hi] = ACTS[raw.k], v = raw.k === 'weigh' ? 0 : raw.v;
    if (!int(v, lo, hi) || (raw.k === 'wheel' && v === 0)) return null;
    return { k: raw.k, v: v };
}
const num = (v, lo, hi) => typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : lo;
const intArr = (a, n, hi) => Array.isArray(a) && a.length === n && a.every(x => int(x, 0, hi)) ? a.slice() : null;
export function cleanState(raw) {
    if (!raw || typeof raw !== 'object') return null;
    const mir = intArr(raw.mir, MIRRORS.length, 2), fil = intArr(raw.fil, FILTERS.length, COLORS.length - 1), hints = intArr(raw.hints, HALE.ROOMS, 3);
    if (!mir || !fil || !hints || !int(raw.room, 0, HALE.ROOMS) || !int(raw.step, 0, 3) || !int(raw.pan, 0, 31) || !int(raw.wheel, 0, 25)) return null;
    return {
        room: raw.room, step: raw.step, bad: int(raw.bad, 0, HALE.TRIES) ? raw.bad : 0, lk: num(raw.lk, 0, HALE.LOCK), wheel: raw.wheel, pan: raw.pan,
        wres: ['heavy', 'light', 'ok'].includes(raw.wres) ? raw.wres : '', mir: mir, fil: fil, charge: num(raw.charge, 0, HALE.HOLD), pen: num(raw.pen, 0, 9 * HALE.HINT_PEN),
        hints: hints, t: num(raw.t, 0, HALE.MAX_T), grp: raw.grp === true
    };
}
