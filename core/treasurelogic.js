// ==========================================
// SKARB UPIORA-PIRATA (czysta logika, bez THREE): ukryte poszukiwanie skarbu kapitana Blackbonesa.
// Łańcuch (core/treasureclues.js): butelka z wiadomością w lobby (zachodnia ściana) daje zagadkę do pierwszego kawałka mapy; każdy z sześciu
// kawałków (Cemetery, Catacombs, Nursery, Mine, Laundry, Hospital) ma symbol i zagadkę do następnego. Istnieje tylko następny kawałek (step).
// Złożona mapa otwiera drzwi COVE w lobby do ukrytego poziomu levels/cove.js: wyspa nocą, kopce piasku na liniach między punktami orientacyjnymi
// ("From the WRECK, walk 6 paces toward the SKULL ROCK"), upiór-pirat przychodzi na hałas kopania. Pierwszy skarb: skrzynia z zamkiem z sześciu
// symboli w kolejności mapy. Potem co tydzień (tydzień od poniedziałku 00:00 UTC, weekOf) nowy kopiec z ziarna tygodnia, ten sam dla wszystkich.
// Stan: SAVE.treasure (normalizeTreasure). W grupie zatokę liczy host (digStep, ghostStep, pressSymbol), goście wysyłają tylko akcje (cleanAction),
// a numer tygodnia i tryb idą do gości przez core/leveldata.js (cleanData). Testy: tests/modes/cove.mjs, tests/logic.mjs, tests/treasure.mjs.
// ==========================================
export const TREASURE = {
    PICK_R: 1.4, GRAB_R: 0.4, GLINT_R: 14, BUZZ_R: 3,                 // zbieranie: podejście (bez gogli) albo dłoń; dzwonek kompasu do 14 m, wibracja do 3 m
    WORK: 6, DESK_RATE: 2, VR_RATE: 4, DIG_R: 1.4, HOST_R: 2.4,        // kopanie: 6 jednostek; E bez gogli 2/s, dłoń w piasku do 4/s; host przyjmuje z 2,4 m
    MAX_ACT: 0.8,                                                       // najwięcej pracy w jednej akcji gościa
    GHOST_WALK: 1.1, GHOST_RUN: 1.5, GHOST_CATCH: 0.9, GHOST_HEAR: 16, GHOST_CALM: 6,   // upiór: chód, pościg, złapanie, słuch, czas pościgu po hałasie
    REWARD_FIRST: 1500, REWARD_WEEK: 300, MAX_T: 36000, MAX_IDS: 16, SAVE_V: 1
};
export const SYMBOLS = ['skull', 'anchor', 'parrot', 'coin', 'moon', 'key'];
// Łańcuch: poziom, miejsce kawałka [x, y podłogi, z] (wolne miejsca z sondy: poza przeszkodami, z prostą drogą od startu), symbol na kawałku
export const CHAIN = [
    { level: 'cemetery', p: [-3.4, 0, -6.3], sym: 'skull' },
    { level: 'catacombs', p: [-20.8, 0, -5.3], sym: 'anchor' },
    { level: 'nursery', p: [-21, 0, -5.3], sym: 'parrot' },
    { level: 'mine', p: [5, 0, 6.5], sym: 'coin' },
    { level: 'laundry', p: [3.1, 0, -3.8], sym: 'moon' },
    { level: 'hospital', p: [-3.7, 0, 1], sym: 'key' }
];
export const BOTTLE = [-13.6, 0.9, -8.6];   // lobby: na beczce przy zachodniej ścianie
export const DOOR = [-14.6, -5.6];          // lobby: drzwi COVE w zachodniej ścianie
// Zagadka po kroku s (s = 1 butelka, 2-6 kawałki 1-5) prowadzi do CHAIN[s - 1]; po kroku 7 mapa jest cała
export const RIDDLES = [
    '',
    'Me first piece rests where the dead sleep under crosses and stones.',
    'Next, go down where old bones line the tunnels and torches burn.',
    'Next, find the room where toys never sleep and a lullaby plays.',
    'Next, dig deep under the hill, where carts ride the rails and lamps flicker.',
    'Next, where sheets are washed and dryers hum all night long.',
    'Last, where the statues move when you look away.',
    'Me map is whole! Find the old COVE door in the lobby, by the barrel.'
];
export const LANDMARKS = { wreck: [-10, -8], rock: [9, -10], tree: [10, 6], palm: [-9, 7], cannon: [0, -2], lantern: [0, -15] };
export const LM_NAMES = { wreck: 'WRECK', rock: 'SKULL ROCK', tree: 'DEAD TREE', palm: 'PALM', cannon: 'CANNON', lantern: 'LANTERN' };
// Kopce: od punktu A k kroków (metrów) w stronę punktu B
export const MOUNDS = [['wreck', 'rock', 6], ['rock', 'tree', 7], ['tree', 'palm', 8], ['palm', 'wreck', 6], ['cannon', 'rock', 5], ['cannon', 'palm', 5], ['lantern', 'wreck', 5], ['tree', 'cannon', 5]]
    .map(([a, b, n]) => { const k = Number(n), A = LANDMARKS[a], B = LANDMARKS[b], d = Math.hypot(B[0] - A[0], B[1] - A[1]); return { a: String(a), b: String(b), k: k, x: A[0] + (B[0] - A[0]) / d * k, z: A[1] + (B[1] - A[1]) / d * k }; });
export const FIRST_MOUND = 0;
export const BOAT = [0, 14];   // start i miejsce, do którego upiór odciąga złapanego
export const GHOST_HOME = [-10, -10.5];
const int = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi;
const num = (v) => typeof v === 'number' && Number.isFinite(v);

// ---------- łańcuch ----------
// Gdzie jest następna rzecz do znalezienia: 'lobby' (butelka), poziom kawałka albo null (mapa cała)
export function nextLevel(step) { return step === 0 ? 'lobby' : (step >= 1 && step <= CHAIN.length ? CHAIN[step - 1].level : null); }
export const mapDone = (save) => normalizeTreasure(save).step > CHAIN.length;
// Zebranie rzeczy w poziomie: tylko następnej w łańcuchu
export function collect(save, levelId) {
    const s = normalizeTreasure(save);
    if (nextLevel(s.step) !== levelId) return { ok: false, state: s };
    s.step++; return { ok: true, state: s, step: s.step, riddle: RIDDLES[s.step], sym: s.step >= 2 ? CHAIN[s.step - 2].sym : null, whole: s.step > CHAIN.length };
}
export const mapSymbols = (step) => CHAIN.slice(0, Math.max(0, Math.min(CHAIN.length, step - 1))).map(c => c.sym);
export const clueOf = (m) => { const q = MOUNDS[m]; return 'From the ' + LM_NAMES[q.a] + ', walk ' + q.k + ' paces toward the ' + LM_NAMES[q.b] + '. Dig there.'; };

// ---------- tydzień ----------
// Numer tygodnia od poniedziałku 00:00 UTC (1970-01-01 był czwartkiem, stąd +3 dni)
export const weekOf = (ms) => Math.floor((Math.floor(ms / 86400000) + 3) / 7);
export function weekMound(w) { let h = 2166136261; for (const ch of 'cove:' + w) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); } return (h >>> 0) % MOUNDS.length; }
// Data UTC poniedziałku danego tygodnia (do tablicy w zatoce)
export const weekStart = (w) => new Date((w * 7 - 3) * 86400000).toISOString().slice(0, 10);

// ---------- zapis (SAVE.treasure) ----------
export function normalizeTreasure(raw) {
    const out = { v: TREASURE.SAVE_V, step: 0, done: false, wk: -1, weeks: 0, best: 0 };
    if (!raw || typeof raw !== 'object') return out;
    if (int(raw.step, 0, CHAIN.length + 1)) out.step = raw.step;
    out.done = raw.done === true && out.step > CHAIN.length;
    if (int(raw.wk, 0, 1e6)) out.wk = raw.wk;
    if (int(raw.weeks, 0, 1e6)) out.weeks = raw.weeks;
    if (int(raw.best, 1, TREASURE.MAX_T)) out.best = raw.best;
    return out;
}
// Otwarta skrzynia: pierwszy skarb (tylko z własną całą mapą) albo skarb tygodnia (raz na tydzień, po własnej pierwszej skrzyni); czas w sekundach do rekordu
export function openChest(save, mode, week, sec) {
    const s = normalizeTreasure(save), r = { state: s, first: false, weekly: false, record: false, bones: 0 };
    if (mode === 'first') { if (s.step > CHAIN.length && !s.done) { s.done = true; r.first = true; r.bones = TREASURE.REWARD_FIRST; } return r; }
    if (mode !== 'week' || !s.done || !int(week, 0, 1e6) || week <= s.wk) return r;   // tylko po własnej pierwszej skrzyni i tylko tydzień nowszy niż ostatni
    s.wk = week; s.weeks++; r.weekly = true; r.bones = TREASURE.REWARD_WEEK;
    const t = Math.round(sec); if (int(t, 1, TREASURE.MAX_T) && (!s.best || t < s.best)) { s.best = t; r.record = true; }
    return r;
}

// ---------- zatoka: kopanie, zamek, upiór (liczy host albo gracz solo) ----------
export function newCove(mode, week) {
    const target = mode === 'first' ? FIRST_MOUND : weekMound(week);
    return { ph: 'hunt', mode: mode, wk: week, target: target, work: MOUNDS.map(() => 0), dug: MOUNDS.map(() => 0), code: 0, g: { x: GHOST_HOME[0], z: GHOST_HOME[1], chase: '', calm: 0 }, t: 0, tOpen: 0 };
}
// Praca przy kopcu m od gracza w odległości dist (z widoku liczącego); zwraca zdarzenie: '' | 'junk' (pusty kopiec) | 'chest'
export function digStep(st, m, amount, dist) {
    if (st.ph !== 'hunt' || !int(m, 0, MOUNDS.length - 1) || st.dug[m] || !num(amount) || amount <= 0 || !num(dist) || dist > TREASURE.HOST_R) return '';
    st.work[m] = Math.min(TREASURE.WORK, st.work[m] + Math.min(amount, TREASURE.MAX_ACT));
    if (st.work[m] < TREASURE.WORK) return '';
    st.dug[m] = 1;
    if (m !== st.target) return 'junk';
    st.ph = st.mode === 'first' ? 'lock' : 'open'; if (st.ph === 'open') st.tOpen = st.t;
    return 'chest';
}
// Zamek pierwszej skrzyni: symbole w kolejności mapy; zły symbol zeruje wpisywanie
export function pressSymbol(st, sym) {
    if (st.ph !== 'lock' || !SYMBOLS.includes(sym)) return '';
    if (CHAIN[st.code].sym !== sym) { st.code = 0; return 'wrong'; }
    st.code++; if (st.code < CHAIN.length) return 'ok';
    st.ph = 'open'; st.tOpen = st.t; return 'open';
}
// Krok upiora: hałas kopania ściąga go do kopiącego (ids: { id: {x, z} } pozycje graczy), po GHOST_CALM s ciszy wraca do wędrówki.
// Zwraca id złapanego gracza albo ''. Złapany wraca do łodzi, a kopiec, przy którym kopał, traci połowę pracy (robi to wywołujący).
export function ghostStep(st, ids, noisy, dt) {
    const g = st.g; if (!num(dt) || dt <= 0) return '';
    for (const id of noisy || []) { const p = ids[id]; if (p && Math.hypot(p.x - g.x, p.z - g.z) < TREASURE.GHOST_HEAR) { g.chase = id; g.calm = TREASURE.GHOST_CALM; } }
    if (g.chase && !ids[g.chase]) g.chase = '';
    if (g.chase) { g.calm -= dt; if (g.calm <= 0) g.chase = ''; }
    let tx, tz, sp;
    if (g.chase) { tx = ids[g.chase].x; tz = ids[g.chase].z; sp = TREASURE.GHOST_RUN; }
    else { const a = st.t * 0.12; tx = GHOST_HOME[0] + Math.cos(a) * 6 + 6; tz = GHOST_HOME[1] + Math.sin(a) * 6 + 6; sp = TREASURE.GHOST_WALK; }   // wędrówka po pętli przy wraku
    const d = Math.hypot(tx - g.x, tz - g.z), step = Math.min(d, sp * dt);
    if (d > 1e-6) { g.x += (tx - g.x) / d * step; g.z += (tz - g.z) / d * step; }
    for (const id in ids) { const p = ids[id]; if (Math.hypot(p.x - g.x, p.z - g.z) < TREASURE.GHOST_CATCH) { g.chase = ''; g.calm = 0; g.x = GHOST_HOME[0]; g.z = GHOST_HOME[1]; return id; } }
    return '';
}
export const nearestMound = (x, z) => { let best = -1, bd = 1e9; MOUNDS.forEach((q, i) => { const d = Math.hypot(q.x - x, q.z - z); if (d < bd) { bd = d; best = i; } }); return { m: best, d: bd }; };

// ---------- sieć ----------
const ID = /^[A-Za-z0-9_-]{1,64}$/;
export const PHASES = ['hunt', 'lock', 'open'];
// Akcje gościa: praca przy kopcu (ile, najwyżej MAX_ACT) albo symbol na zamku
export function cleanAction(raw) {
    if (!raw || typeof raw !== 'object') return null;
    if (raw.k === 'dig' && int(raw.m, 0, MOUNDS.length - 1) && num(raw.w) && raw.w > 0) return { k: 'dig', m: raw.m, w: Math.min(raw.w, TREASURE.MAX_ACT) };
    if (raw.k === 'sym' && SYMBOLS.includes(raw.v)) return { k: 'sym', v: raw.v };
    return null;
}
// Dane wczytania od hosta: tryb (f: 1 pierwszy skarb, 0 tygodnia) i numer tygodnia
export function cleanData(raw) {
    if (!raw || typeof raw !== 'object' || !int(raw.w, 0, 1e6) || (raw.f !== 0 && raw.f !== 1)) return null;
    return { w: raw.w, f: raw.f };
}
// Stan od hosta
export function cleanState(raw) {
    if (!raw || typeof raw !== 'object' || !PHASES.includes(raw.ph) || !num(raw.t) || raw.t < 0 || raw.t > TREASURE.MAX_T) return null;
    const arr = (a, ok) => Array.isArray(a) && a.length === MOUNDS.length && a.every(ok);
    if (!arr(raw.work, v => num(v) && v >= 0 && v <= TREASURE.WORK) || !arr(raw.dug, v => v === 0 || v === 1) || !int(raw.code, 0, CHAIN.length)) return null;
    if (!raw.g || !num(raw.g.x) || !num(raw.g.z) || Math.abs(raw.g.x) > 60 || Math.abs(raw.g.z) > 60) return null;
    const chase = typeof raw.g.c === 'string' && ID.test(raw.g.c) ? raw.g.c : '';
    return { ph: raw.ph, t: raw.t, work: raw.work.slice(), dug: raw.dug.slice(), code: raw.code, g: { x: raw.g.x, z: raw.g.z, c: chase } };
}
