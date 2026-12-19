// ==========================================
// GABINET PROFESORA HALE (czysta logika, bez THREE): ukryty poziom-escape room dla ok. 12-latków, solo i w grupie, bez straszenia.
// Odblokowanie (lobby, core/haleclues.js): plakat "PROFESSOR HALE IS MISSING!" i trzy tryby: złoty (nisko pod kufrem w lobby), srebrny (skrzynka z kłódką
// w sali Levels; trzy cyfry stoją przy starcie Metro, Hotelu i Dream Core) i miedziany (przejście dowolnego poziomu, levelReward w core/economy.js).
// Z trzema trybami zegar w lobby przyjmuje godzinę z rymowanki (HALF PAST NINE), regał odjeżdża i otwiera przejście. Stan: SAVE.hale (normalizeHale).
// Pokoje (levels/hale.js): 1 szyfr na szufladach, 2 waga (dokładnie 37), 3 lustra i filtry (kolor z tablicy, światło trzymane HOLD s), 4 radio (Morse),
// 5 pokój-pętla (drzwi pętli wracają do tego samego pokoju z jedną zmianą), 6 maszyna (5 tarcz z działań na liczbach z pokoi 1-4, 5 dźwigni opadających po 4 s,
// PULL naciskają wszyscy, od 3 graczy ktoś trzyma zasilanie). Od 3 graczy każdy pokój ma dodatkowe zadanie (exN, liczone w chwili sprawdzenia). Układ z ziarna
// (genRun), stan pokoi liczy host (applyAction, tick), goście wysyłają tylko akcje, a wszystko z sieci przechodzi przez cleanAction / cleanState.
// Wynik: międzyczasy pokoi (sp), gwiazdki (roomStars), rekord i top 5 drużyny w SAVE.hale (finishRun).
// Testy: tests/modes/hale.mjs (logika), tests/hale.mjs (przeglądarka, od czystego zapisu), tests/logic.mjs (miedziany tryb w economy.js).
// ==========================================
export const HALE = {
    GEARS: ['gold', 'silver', 'copper'], DIGITS: { metro: 4, hotel: 7, dreamcore: 2 }, CODE: ['metro', 'hotel', 'dreamcore'], CLOCK: { h: 9, m: 30 },
    TRIES: 3, LOCK: 20, HINT_PEN: 30, HOLD: 5, ROOMS: 6, TARGET: 37, TOP_N: 5, FAST_T: 1800, PULL_WIN: 3, FQ_MAX: 19, SAVE_V: 2, LEVER_HOLD: 4, POWER_T: 6, BIG: 3, REWARD_FIRST: 300, REWARD_REPEAT: 60,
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
const zeros = () => Array(HALE.ROOMS).fill(0);

// ---------- zapis (SAVE.hale) ----------
export function normalizeHale(raw) {
    const out = { v: HALE.SAVE_V, gears: [], digits: [], open: false, runs: 0, best: 0, stars: zeros(), top: [], daily: null };
    if (!raw || typeof raw !== 'object') return out;
    if (Array.isArray(raw.gears)) for (const g of raw.gears) if (HALE.GEARS.includes(g) && !out.gears.includes(g)) out.gears.push(g);
    if (Array.isArray(raw.digits)) for (const d of raw.digits) if (HALE.CODE.includes(d) && !out.digits.includes(d)) out.digits.push(d);
    out.open = raw.open === true;
    if (int(raw.runs, 0, 1e6)) out.runs = raw.runs;
    if (raw.v !== HALE.SAVE_V) return out;   // zapis z części 1 (3 pokoje): czasy nie pasują do 6 pokoi, zostają tryby, cyfry, wejście i licznik biegów
    if (int(raw.best, 1, HALE.MAX_T)) out.best = raw.best;
    if (Array.isArray(raw.stars) && raw.stars.length === HALE.ROOMS && raw.stars.every(x => int(x, 0, 3))) out.stars = raw.stars.slice();
    if (Array.isArray(raw.top)) out.top = raw.top.filter(x => int(x, 1, HALE.MAX_T)).sort((a, b) => a - b).slice(0, HALE.TOP_N);
    if (raw.daily && typeof raw.daily.d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw.daily.d) && int(raw.daily.t, 1, HALE.MAX_T)) out.daily = { d: raw.daily.d, t: raw.daily.t };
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
// Koniec biegu: { state, best, rank, allGold, fast } (best = nowy rekord drużyny na tym urządzeniu, rank = miejsce w top 5 albo 0,
// allGold = trzy gwiazdki w każdym pokoju tego biegu, fast = poniżej FAST_T). stars: gwiazdki pokoi z roomStars (najlepsze zostają w zapisie).
// day: data codziennego biegu ('RRRR-MM-DD') albo nic; najlepszy czas dnia w daily (dailyBest = nowy rekord dnia)
export function finishRun(st, sec, stars, day) {
    const s = copy(st), t = Math.max(1, Math.min(HALE.MAX_T, Math.round(sec))); s.runs++;
    const best = !s.best || t < s.best; if (best) s.best = t;
    const top = s.top.concat([t]).sort((a, b) => a - b).slice(0, HALE.TOP_N), i = top.indexOf(t); s.top = top;
    const ok = Array.isArray(stars) && stars.length === HALE.ROOMS && stars.every(x => int(x, 0, 3));
    if (ok) s.stars = s.stars.map((x, k) => Math.max(x, stars[k]));
    const dailyBest = typeof day === 'string' && (!s.daily || s.daily.d !== day || t < s.daily.t); if (dailyBest) s.daily = { d: day, t: t };
    return { state: s, best: best, rank: i >= 0 ? i + 1 : 0, allGold: ok && stars.every(x => x === 3), fast: t < HALE.FAST_T, dailyBest: dailyBest };
}

// Codzienny bieg: to samo ziarno dla wszystkich w danym dniu (data z economy.dailyDate)
export function dailySeed(day) { let h = 2166136261; for (const ch of 'hale:' + day) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; }
// Duża drużyna (od BIG graczy): dodatkowe zadanie w każdym pokoju
export const big = (st) => st.np >= HALE.BIG;
export const drawersNeed = (st) => big(st) ? 4 : 3;
export const loopNeed = (st) => big(st) ? 5 : 4;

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
    while (word.length < 4) { const d = pick(16); if (!word.includes(d)) word.push(d); }
    const enc = word.map(i => shiftLetter(DRAWERS[i], shift));
    let w = null, sol = 0, d = 0;
    for (let k = 0; k < 100 && !w; k++) {
        const cup = 3 + pick(3), book = 2 * cup; d = 2 + pick(4); const lamp = book + d, globe = lamp + cup, base = [cup, book, lamp, globe], subs = [];
        for (let m = 1; m < 16; m++) { let s = 0; for (let i = 0; i < 4; i++) if (m & (1 << i)) s += base[i]; const st = HALE.TARGET - s; if (st >= 4 && st <= 15 && st !== cup) subs.push([m, st]); }
        if (subs.length) { const [m, st] = subs[pick(subs.length)]; w = base.concat([st]); sol = m | 16; }
    }
    const need = NEEDS[pick(3)];
    let mir0 = LIGHT_SOL.slice(); while (mir0.join() === LIGHT_SOL.join()) mir0 = MIRRORS.map(() => pick(3));
    const mw = WORDS[pick(WORDS.length)], ch = [];
    let mw2 = mw; while (mw2 === mw) mw2 = WORDS[pick(WORDS.length)];
    let need2 = need; while (need2 === need) need2 = NEEDS[pick(3)];
    while (ch.length < 5) { const k = pick(LOOP_FEATS.length); if (!ch.includes(k)) ch.push(k); }
    const fq = 6 + pick(HALE.FQ_MAX - 6);
    return { seed: seed >>> 0, shift: shift, word: word, enc: enc, w: w, sol: sol, d: d, need: need, need2: need2, mir0: mir0, mw: mw, mw2: mw2, ch: ch, fq: fq };
}
// Pokój 4: radio nadaje słowo alfabetem Morse'a na jednej fali (gałka: szum milknie na fq), tabela wisi za ścianką; gracze ustawiają cztery litery i wysyłają
export const MORSE = { A: '.-', B: '-...', C: '-.-.', D: '-..', E: '.', F: '..-.', G: '--.', H: '....', I: '..', J: '.---', K: '-.-', L: '.-..', M: '--', N: '-.', O: '---', P: '.--.', Q: '--.-', R: '.-.', S: '...', T: '-', U: '..-', V: '...-', W: '.--', X: '-..-', Y: '-.--', Z: '--..' };
export const WORDS = ['FISH', 'BIRD', 'CAKE', 'STAR', 'MOON', 'FROG', 'LAMP', 'BOAT', 'DOOR', 'KITE', 'TREE', 'BELL'];
export const MORSE_T = { dot: 0.2, dash: 0.6, gap: 0.2, letter: 0.7, word: 2.0 };
// Sygnał słowa: [{ on, d }] (on = lampka i dźwięk); na końcu przerwa przed powtórką
export function morseSeq(word) {
    const out = [];
    [...word].forEach((ch, i) => { [...MORSE[ch]].forEach((m, k) => { if (k) out.push({ on: false, d: MORSE_T.gap }); out.push({ on: true, d: m === '.' ? MORSE_T.dot : MORSE_T.dash }); }); out.push({ on: false, d: i < word.length - 1 ? MORSE_T.letter : MORSE_T.word }); });
    return out;
}
export const letterOf = (i) => ABC[((i % 26) + 26) % 26];
// Pokój 5: pokój-pętla. Drzwi pętli wracają na początek tego samego pokoju, a każdy etap (ls) zmienia jedną cechę (run.ch[ls-1]): kształt, liczba
// albo miejsce, nigdy sam kolor. Na panelu gracze mówią, co się zmieniło (la = odgadnięte); każda zmiana to cyfra kodu (numer cechy).
export const LOOP_FEATS = ['PICTURE', 'CANDLES', 'CHAIR', 'BOOKS', 'CLOCK', 'VASE', 'RUG', 'LAMP'];
export const featChanged = (run, st, f) => run.ch.indexOf(f) >= 0 && run.ch.indexOf(f) < st.ls;
export const loopOpen = (st) => st.room === 4 && st.la === st.ls && st.ls < loopNeed(st) && st.lk <= 0;
// Pokój 6: maszyna. Pięć tarcz (0..DIAL_MAX) z działań na liczbach widocznych w pokojach 1-4 i pięć dźwigni
export const LEVERS = ['red', 'blue', 'yellow', 'E', 'ODD'], DIAL_MAX = 20;
export const DIAL_RULES = ['KEY + CUP', 'STONE + CUP', 'TUNE - KEY', 'LAMP - KEY', '20 - STONE'];
export function machineSol(run) {
    const key = run.shift, cup = run.w[0], stone = run.w[4], lamp = run.w[2];
    const lev = [0, 1, 2].reduce((m, i) => m | (NEED_COLS[run.need].includes(LEVERS[i]) ? 1 << i : 0), 0) | (run.mw.includes('E') ? 8 : 0) | (key % 2 ? 16 : 0);
    return { dial: [key + cup, stone + cup, run.fq - key, lamp - key, 20 - stone], lev: lev };
}
// PULL (liczy host po id nadawcy): w grupie naciskają wszyscy w ciągu PULL_WIN s, od BIG graczy oprócz tego, kto trzyma zasilanie (pwOn, pwWho).
// { pulls, ready, power (brak zasilania), holder (naciska ten, kto trzyma zasilanie), need }
export function pullCheck(pulls, who, now, np, pwWho, pwOn) {
    const bigTeam = np >= HALE.BIG, need = bigTeam ? np - 1 : Math.max(1, np), keep = (Array.isArray(pulls) ? pulls : []).filter(q => now - q.t <= HALE.PULL_WIN && q.who !== who);
    if (bigTeam && !pwOn) return { pulls: keep, ready: false, power: true, holder: false, need: need };
    if (bigTeam && who === pwWho) return { pulls: keep, ready: false, power: false, holder: true, need: need };
    const p = keep.concat([{ who: who, t: now }]);
    return { pulls: p.length >= need ? [] : p, ready: p.length >= need, power: false, holder: false, need: need };
}
// Tablica na drugiej połowie pokoju 2: trzy porównania i jedna znana waga (kamień ma wagę na sobie)
export const scaleClues = (run, st) => ['CUP = ' + run.w[0], 'BOOK = 2 x CUP', 'LAMP = BOOK + ' + run.d, 'GLOBE = LAMP + CUP'].concat(st && big(st) ? ['STONE = ' + run.w[4]] : []);   // duża drużyna: waga kamienia tylko tu
export const panWeight = (run, pan) => run.w.reduce((s, x, i) => s + (pan & (1 << i) ? x : 0), 0);
export const doorColor = (run, st) => st.l2 ? run.need2 : run.need;
export const lightOk = (run, st) => { const b = traceBeam(st.mir, st.fil); return b.hit && b.color === doorColor(run, st); };

// ---------- pokoje: stan i akcje (liczy host) ----------
export const HINTS = [
    ['The note is in code. The KEY is on the other side of the wall.', 'Turn the wheel by the key number. Read the inner ring.', 'Open the drawers in the same order as the letters on the note.'],
    ['The board behind the wall says what everything weighs.', 'Start with the cup. A book weighs two cups.', 'Put things on the pan until the scale says BALANCED.'],
    ['The colour the door wants is on the board behind the wall.', 'Two filters mix: red + blue = purple, blue + yellow = green.', 'Turn the mirrors so the beam ends on the crystal in the door.'],
    ['Turn the TUNE knob until the noise stops, then press PLAY.', 'Short flash = dot, long = dash. The chart is behind the wall.', 'The word has four letters. Set them on the dials and press SEND.'],
    ['Look around and remember the room, then go through the LOOP door.', 'After each loop ONE thing is different: tilted, moved, more or less.', 'Tell the panel what changed. Each answer opens the loop door again.'],
    ['The blueprint behind the wall says how to set each dial.', 'KEY is from room 1, CUP, LAMP and STONE from room 2, TUNE from room 4.', 'Set the dials first: raised levers fall after 4 seconds.']
];
export const ACTS = {
    wheel: [-1, 1], drawer: [0, 15], pan: [0, 4], weigh: [0, 0], mirror: [0, 3], filter: [0, 1], hint: [0, 5],
    mup: [0, 3], mdn: [0, 3], tune: [-1, 1], send: [0, 0], spot: [0, 7], loop: [0, 0], lever: [0, 4], dial: [0, 9], pull: [0, 0], power: [0, 0], daily: [0, 1]
};
const ZERO = ['weigh', 'send', 'loop', 'pull', 'power'];
export function newState(run) {
    return {
        room: 0, step: 0, bad: 0, lk: 0, wheel: 0, pan: 0, wres: '', mir: run.mir0.slice(), fil: [0, 0], charge: 0, pen: 0, hints: zeros(), t: 0, grp: false, np: 1,
        ml: [0, 0, 0, 0], lev: 0, dial: [0, 0, 0, 0, 0], sp: zeros(), fq: 0, lks: 0, ls: 0, la: 0, lt: [0, 0, 0, 0, 0], pw: 0, l2: 0, m2: 0, dy: 0
    };
}
const clone = (s) => Object.assign({}, s, { mir: s.mir.slice(), fil: s.fil.slice(), hints: s.hints.slice(), ml: s.ml.slice(), dial: s.dial.slice(), sp: s.sp.slice(), lt: s.lt.slice() });
export const tuned = (run, st) => st.fq === run.fq;
const solve = (st) => { st.sp[st.room] = Math.max(0.1, Math.round(st.t * 10) / 10); st.room++; st.bad = 0; st.lk = 0; return { st: st, ev: 'solved' }; };
const miss = (st) => { st.bad++; if (st.bad < HALE.TRIES) return { st: st, ev: 'bad' }; st.bad = 0; st.lk = HALE.LOCK; st.lks |= 1 << st.room; return { st: st, ev: 'lock' }; };
// Gwiazdki pokoi: 3 (złota) = bez podpowiedzi i bez blokady, 2 (srebrna) = najwyżej jedna podpowiedź, 1 (brązowa) = rozwiązany, 0 = jeszcze nie
export const roomStars = (st) => st.sp.map((t, i) => !(t > 0) ? 0 : (st.hints[i] === 0 && !(st.lks & (1 << i)) ? 3 : (st.hints[i] <= 1 ? 2 : 1)));
// Akcja gracza: { st, ev }; ev: '' (nic), 'ok', 'bad', 'lock', 'solved', 'heavy', 'light', 'hint', 'turn'
export function applyAction(run, st0, a) {
    const st = clone(st0), v = a.v;
    if (a.k === 'hint') { if (v !== st.room || v >= HALE.ROOMS || st.hints[v] >= HINTS[v].length) return { st: st, ev: '' }; st.hints[v]++; st.pen += HALE.HINT_PEN; return { st: st, ev: 'hint' }; }
    if (a.k === 'wheel') { st.wheel = (st.wheel + v + 26) % 26; return { st: st, ev: 'turn' }; }
    if (a.k === 'drawer' && st.room === 0) {
        if (st.lk > 0) return { st: st, ev: '' };
        if (v === run.word[st.step]) { st.step++; st.bad = 0; if (st.step < drawersNeed(st)) return { st: st, ev: 'ok' }; return solve(st); }
        st.step = 0; return miss(st);
    }
    if (a.k === 'pan' && st.room === 1) { st.pan ^= 1 << v; st.wres = ''; return { st: st, ev: 'turn' }; }
    if (a.k === 'weigh' && st.room === 1) {
        const s = panWeight(run, st.pan); st.wres = s > HALE.TARGET ? 'heavy' : (s < HALE.TARGET ? 'light' : 'ok');
        if (st.wres !== 'ok') return { st: st, ev: st.wres }; return solve(st);
    }
    if (a.k === 'mirror' && st.room === 2) { st.mir[v] = (st.mir[v] + 1) % 3; st.charge = 0; return { st: st, ev: 'turn' }; }
    if (a.k === 'filter' && st.room === 2) { st.fil[v] = (st.fil[v] + 1) % COLORS.length; st.charge = 0; return { st: st, ev: 'turn' }; }
    if ((a.k === 'mup' || a.k === 'mdn') && st.room === 3) { st.ml[v] = (st.ml[v] + (a.k === 'mup' ? 1 : 25)) % 26; return { st: st, ev: 'turn' }; }
    if (a.k === 'tune' && st.room === 3) { st.fq = Math.max(0, Math.min(HALE.FQ_MAX, st.fq + v)); return { st: st, ev: 'turn' }; }
    if (a.k === 'send' && st.room === 3 && st.lk <= 0) {
        if (st.ml.map(letterOf).join('') !== (st.m2 ? run.mw2 : run.mw)) return miss(st);
        if (!st.m2 && big(st)) { st.m2 = 1; st.bad = 0; st.ml = [0, 0, 0, 0]; return { st: st, ev: 'ok' }; }   // duża drużyna: drugie słowo
        return solve(st);
    }
    if (a.k === 'spot' && st.room === 4 && st.lk <= 0 && st.ls > st.la) { if (v !== run.ch[st.la]) return miss(st); st.la++; st.bad = 0; return st.la >= loopNeed(st) ? solve(st) : { st: st, ev: 'ok' }; }
    if (a.k === 'loop' && loopOpen(st)) { st.ls++; return { st: st, ev: 'loop' }; }
    if (a.k === 'lever' && st.room === 5) { st.lev ^= 1 << v; if (st.lev & (1 << v)) st.lt = st.lt.map((x, i) => st.lev & (1 << i) ? HALE.LEVER_HOLD : 0); else st.lt[v] = 0; return { st: st, ev: 'turn' }; }
    if (a.k === 'dial' && st.room === 5) { const k = v >> 1; st.dial[k] = (st.dial[k] + (v & 1 ? 1 : DIAL_MAX)) % (DIAL_MAX + 1); return { st: st, ev: 'turn' }; }
    if (a.k === 'power' && st.room === 5) { st.pw = HALE.POWER_T; return { st: st, ev: 'turn' }; }
    if (a.k === 'pull' && st.room === 5 && st.lk <= 0) {
        const m = machineSol(run); if (st.dial.join() === m.dial.join() && st.lev === m.lev) return solve(st);
        const k = (run.seed + st.bad) % 5; st.dial[k] = (st.dial[k] + 1 + (run.seed + st.bad) % 3) % (DIAL_MAX + 1);   // maszyna się broni: błąd przestawia jedno pokrętło
        return miss(st);
    }
    return { st: st, ev: '' };
}
// Krok czasu (host): zegar biegu, blokada szuflad, ładowanie kryształu w pokoju 3
export function tick(run, st0, dt) {
    const st = clone(st0), d = Number.isFinite(dt) ? Math.min(Math.max(dt, 0), 0.5) : 0;
    if (st.room < HALE.ROOMS) st.t = Math.min(HALE.MAX_T, st.t + d);
    st.lk = Math.max(0, st.lk - d);
    if (st.room === 2) {
        if (st.l2 && !big(st)) return solve(st);   // drużyna zmalała: drugi kolor już niepotrzebny
        st.charge = lightOk(run, st) ? st.charge + d : 0;
        if (st.charge >= HALE.HOLD) { if (!st.l2 && big(st)) { st.l2 = 1; st.charge = 0; return { st: st, ev: 'ok' }; } st.charge = HALE.HOLD; return solve(st); }
    }
    if (st.room === 3 && st.m2 && !big(st)) return solve(st);
    if (st.room === 4 && st.la >= loopNeed(st)) return solve(st);
    if (st.room === 5) {
        let drop = false; st.lt = st.lt.map((x, i) => { const y = Math.max(0, x - d); if (x > 0 && y === 0 && (st.lev & (1 << i))) { st.lev &= ~(1 << i); drop = true; } return y; });
        st.pw = Math.max(0, st.pw - d); if (drop) return { st: st, ev: 'drop' };
    }
    return { st: st, ev: '' };
}
export const totalTime = (st) => Math.round(st.t + st.pen);

// ---------- sieć: wszystko od innych graczy przez te filtry ----------
export function cleanAction(raw) {
    if (!raw || typeof raw !== 'object' || typeof raw.k !== 'string' || !Object.prototype.hasOwnProperty.call(ACTS, raw.k)) return null;
    const [lo, hi] = ACTS[raw.k], v = ZERO.includes(raw.k) ? 0 : raw.v;
    if (!int(v, lo, hi) || ((raw.k === 'wheel' || raw.k === 'tune') && v === 0)) return null;
    return { k: raw.k, v: v };
}
const num = (v, lo, hi) => typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : lo;
const intArr = (a, n, hi) => Array.isArray(a) && a.length === n && a.every(x => int(x, 0, hi)) ? a.slice() : null;
export function cleanState(raw) {
    if (!raw || typeof raw !== 'object') return null;
    const mir = intArr(raw.mir, MIRRORS.length, 2), fil = intArr(raw.fil, FILTERS.length, COLORS.length - 1), hints = intArr(raw.hints, HALE.ROOMS, 3);
    const ml = intArr(raw.ml, 4, 25), dial = intArr(raw.dial, 5, DIAL_MAX), lt = Array.isArray(raw.lt) && raw.lt.length === 5 ? raw.lt.map(x => num(x, 0, HALE.LEVER_HOLD)) : null, sp = Array.isArray(raw.sp) && raw.sp.length === HALE.ROOMS ? raw.sp.map(x => num(x, 0, HALE.MAX_T)) : null;
    if (!mir || !fil || !hints || !ml || !dial || !sp || !lt || !int(raw.room, 0, HALE.ROOMS) || !int(raw.step, 0, 4) || !int(raw.pan, 0, 31) || !int(raw.wheel, 0, 25)) return null;
    if (!int(raw.lev, 0, 31) || !int(raw.fq, 0, HALE.FQ_MAX) || !int(raw.lks, 0, 63) || !int(raw.ls, 0, 5) || !int(raw.la, 0, 5) || raw.la > raw.ls) return null;
    return {
        room: raw.room, step: raw.step, bad: int(raw.bad, 0, HALE.TRIES) ? raw.bad : 0, lk: num(raw.lk, 0, HALE.LOCK), wheel: raw.wheel, pan: raw.pan,
        wres: ['heavy', 'light', 'ok'].includes(raw.wres) ? raw.wres : '', mir: mir, fil: fil, charge: num(raw.charge, 0, HALE.HOLD), pen: num(raw.pen, 0, 3 * HALE.ROOMS * HALE.HINT_PEN),
        hints: hints, t: num(raw.t, 0, HALE.MAX_T), grp: raw.grp === true,
        np: int(raw.np, 1, 8) ? raw.np : 1, ml: ml, lev: raw.lev, dial: dial, sp: sp, fq: raw.fq, lks: raw.lks, ls: raw.ls, la: raw.la, lt: lt, pw: num(raw.pw, 0, HALE.POWER_T),
        l2: raw.l2 === 1 ? 1 : 0, m2: raw.m2 === 1 ? 1 : 0, dy: raw.dy === 1 ? 1 : 0
    };
}
