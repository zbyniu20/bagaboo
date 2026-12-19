// ==========================================
// LABORATORIUM POTWORÓW (czysta logika, bez THREE): gracz składa własnego potwora z części (6 gniazd po 4 części), każda część ma koszt i statystyki
// (zaleta z wadą), suma kosztów mieści się w BUDGET. Statystyki (speed, reach, sniff, stealth; każda w zakresie -CAP..+CAP) zmieniają się w mnożniki
// dla Become the Monster (levels/monster.js): szybkość ruchu potwora (klient potwora, jak MONSTER_BOOST; host jej nie sprawdza), zasięg łapania (host),
// okres i długość pulsu węchu (każdy klient z tego samego potwora rundy), zasięg strachu, bicia serca i poświaty u uciekinierów. Domyślny potwór
// (same części za 0, statystyki 0) daje dokładnie dawne stałe trybu, więc kto nie był w laboratorium, gra jak dotąd.
// Zapis: SAVE.mlab (normalizeMlab): 3 sloty potworów, aktywny slot, liczniki rund (lokalne, niesprawdzane). Sieć: cleanBuild (części z katalogu, budżet,
// kolor z palety, nazwa z bezpiecznych znaków), cleanBoard (tablica bestiariusza graczy w laboratorium). Poziom: levels/monsterlab.js.
// ==========================================
export const MLAB = { BUDGET: 10, CAP: 3, SLOTS: 3, NAME_MAX: 16, MAX_IDS: 16, MAX_N: 1e6, SAVE_V: 1 };
export const STATS = ['speed', 'reach', 'sniff', 'stealth'];
export const STAT_NAMES = { speed: 'SPEED', reach: 'REACH', sniff: 'SNIFF', stealth: 'STEALTH' };
export const COLORS = ['#3a1815', '#2a3a1a', '#1a2a3a', '#4a3a2a', '#3a2a4a', '#5a1a1a', '#2a2a2a', '#6a5a4a'];
// Części: [id, nazwa, koszt, { statystyki }]. Pierwsza część w gnieździe jest darmowa i bez statystyk (domyślny potwór).
export const PARTS = {
    head: [['skull', 'Bare skull', 0, {}], ['snout', 'Long snout', 3, { sniff: 2, stealth: -1 }], ['horns', 'Ram horns', 2, { reach: 1, speed: 1, stealth: -1 }], ['hood', 'Shadow hood', 3, { stealth: 2, sniff: -1 }]],
    eyes: [['two', 'Glowing eyes', 0, {}], ['many', 'Spider eyes', 2, { sniff: 1, reach: 1, stealth: -1 }], ['none', 'Eyeless', 0, { sniff: -1, stealth: 1 }], ['lamp', 'Lantern eye', 2, { sniff: 2, stealth: -2 }]],
    body: [['lean', 'Lean body', 0, {}], ['bulk', 'Hulk body', 2, { reach: 2, speed: -1 }], ['ribs', 'Rib cage', 2, { speed: 2, stealth: -1 }], ['slime', 'Slime body', 3, { stealth: 2, speed: -1 }]],
    arms: [['claws', 'Clawed arms', 0, {}], ['long', 'Long arms', 3, { reach: 2, stealth: -1 }], ['tentacles', 'Tentacles', 3, { reach: 1, sniff: 1, speed: -1 }], ['stubs', 'Stubby arms', 0, { reach: -1, speed: 1 }]],
    legs: [['walker', 'Two legs', 0, {}], ['spider', 'Spider legs', 3, { speed: 1, stealth: 1, reach: -1 }], ['hooves', 'Hooves', 2, { speed: 2, stealth: -2 }], ['crawler', 'Crawler', 1, { stealth: 2, speed: -1 }]],
    back: [['none', 'Bare back', 0, {}], ['spikes', 'Spikes', 1, { reach: 1, stealth: -1 }], ['wings', 'Bat wings', 3, { speed: 1, sniff: 1, stealth: -1 }], ['tail', 'Tail', 2, { stealth: 1, reach: 1, speed: -1 }]]
};
export const SLOTS = Object.keys(PARTS);
// Dawne stałe Become the Monster (wartości dla statystyk 0)
export const BASE = { MOVE: 1.15, CATCH: 0.5, BOT_SPEED: 4.2, BOT_MAX: 5.4, BOT_CATCH: 1.0, PULSE_EVERY: 22, PULSE_LAST: 10, PULSE_LEN: 2.5, FEAR: 8, HEART: 12, AURA: 5 };
const int = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi;
const clampI = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

export const defaultBuild = (slot) => ({ n: 'Monster ' + ((slot | 0) + 1), c: 0, p: SLOTS.map(() => 0) });
export const partOf = (b, slot) => PARTS[slot][b.p[SLOTS.indexOf(slot)]];
export const costOf = (b) => SLOTS.reduce((s, k, i) => s + PARTS[k][b.p[i]][2], 0);
// Statystyki potwora: suma części, każda przycięta do -CAP..+CAP
export function statsOf(b) {
    const s = { speed: 0, reach: 0, sniff: 0, stealth: 0 };
    SLOTS.forEach((k, i) => { const st = PARTS[k][b.p[i]][3]; for (const n of STATS) s[n] += st[n] || 0; });
    for (const n of STATS) s[n] = clampI(s[n], -MLAB.CAP, MLAB.CAP);
    return s;
}
// Mnożniki i wartości dla trybu (b = null: domyślny potwór)
export function abilities(b) {
    const s = b ? statsOf(b) : { speed: 0, reach: 0, sniff: 0, stealth: 0 }, sp = 1 + 0.035 * s.speed;
    return {
        move: BASE.MOVE * sp, botSpeed: BASE.BOT_SPEED * sp, botMax: BASE.BOT_MAX * sp,
        catchDist: BASE.CATCH + 0.05 * s.reach, botCatch: BASE.BOT_CATCH + 0.1 * s.reach,
        pulseEvery: BASE.PULSE_EVERY - 2 * s.sniff, pulseLast: BASE.PULSE_LAST - s.sniff, pulseLen: BASE.PULSE_LEN + 0.25 * s.sniff,
        fear: BASE.FEAR - s.stealth, heart: BASE.HEART - 1.5 * s.stealth, aura: BASE.AURA * Math.max(0, 1 - 0.3 * s.stealth)
    };
}
// Zmiana części w gnieździe (edytor): następna/poprzednia; odmowa, gdy przekracza budżet
export function cyclePart(b, slot, dir) {
    const i = SLOTS.indexOf(slot); if (i < 0) return { ok: false, b: b };
    const n = PARTS[slot].length, nb = { n: b.n, c: b.c, p: b.p.slice() };
    nb.p[i] = (b.p[i] + (dir < 0 ? n - 1 : 1)) % n;
    for (let k = 0; k < n && costOf(nb) > MLAB.BUDGET; k++) nb.p[i] = (nb.p[i] + (dir < 0 ? n - 1 : 1)) % n;   // za drogie części pomija
    return { ok: nb.p[i] !== b.p[i], b: nb };
}
// Losowy potwór w budżecie (przycisk RANDOM); rnd: funkcja 0..1
export function randomBuild(rnd, name) {
    for (let t = 0; t < 50; t++) { const b = { n: name || 'Monster', c: Math.floor(rnd() * COLORS.length) % COLORS.length, p: SLOTS.map(k => Math.floor(rnd() * PARTS[k].length) % PARTS[k].length) }; if (costOf(b) <= MLAB.BUDGET) return b; }
    return defaultBuild(0);
}

// ---------- czyszczenie (zapis i sieć) ----------
// Nazwa: tylko litery, cyfry, spacja, myślnik i apostrof, najwyżej NAME_MAX znaków
export function cleanName(v) { if (typeof v !== 'string') return ''; return v.replace(/[^A-Za-z0-9 '-]/g, '').replace(/\s+/g, ' ').trim().slice(0, MLAB.NAME_MAX).trim(); }
export function cleanBuild(raw) {
    if (!raw || typeof raw !== 'object' || !Array.isArray(raw.p) || raw.p.length !== SLOTS.length || !raw.p.every((v, i) => int(v, 0, PARTS[SLOTS[i]].length - 1)) || !int(raw.c, 0, COLORS.length - 1)) return null;
    const b = { n: cleanName(raw.n) || 'Monster', c: raw.c, p: raw.p.slice() };
    return costOf(b) <= MLAB.BUDGET ? b : null;
}
const cleanCounts = (raw) => { const o = raw && typeof raw === 'object' ? raw : {}; const k = (v) => int(v, 0, MLAB.MAX_N) ? v : 0; const r = { r: k(o.r), c: k(o.c), w: k(o.w) }; if (r.w > r.r) r.w = r.r; return r; };
export function normalizeMlab(raw) {
    const out = { v: MLAB.SAVE_V, slots: [0, 1, 2].map(defaultBuild), cur: 0, r: 0, c: 0, w: 0 };
    if (!raw || typeof raw !== 'object') return out;
    if (Array.isArray(raw.slots)) for (let i = 0; i < MLAB.SLOTS; i++) { const b = cleanBuild(raw.slots[i]); if (b) out.slots[i] = b; }
    if (int(raw.cur, 0, MLAB.SLOTS - 1)) out.cur = raw.cur;
    Object.assign(out, cleanCounts(raw));
    return out;
}
export const activeBuild = (st) => st.slots[st.cur];
// Runda w Become the Monster jako potwór (ja albo mój bot solo): rundy, złapani, wygrane (wszyscy złapani)
export function noteRound(st, caught, all) {
    const s = normalizeMlab(st); if (!int(caught, 0, 64)) return s;
    s.r = Math.min(MLAB.MAX_N, s.r + 1); s.c = Math.min(MLAB.MAX_N, s.c + caught); if (all) s.w = Math.min(s.r, s.w + 1);
    return s;
}
const ID = /^[A-Za-z0-9_-]{1,64}$/;
// Tablica bestiariusza graczy od hosta: { id: { b, r, c, w } }, najwyżej MAX_IDS wpisów; złe wpisy wypadają
export function cleanBoard(raw) {
    const out = {}; if (!raw || typeof raw !== 'object') return out;
    let n = 0;
    for (const id of Object.keys(raw)) {
        if (n >= MLAB.MAX_IDS) break;
        const e = raw[id]; if (!ID.test(id) || !e || typeof e !== 'object') continue;
        const b = cleanBuild(e.b); if (!b) continue;
        out[id] = Object.assign({ b: b }, cleanCounts(e)); n++;
    }
    return out;
}
// Wiadomość gościa w laboratorium: jego potwór i liczniki
export function cleanEntry(raw) { if (!raw || typeof raw !== 'object') return null; const b = cleanBuild(raw.b); return b ? Object.assign({ b: b }, cleanCounts(raw)) : null; }

// ---------- komora testów w laboratorium (lokalnie u gracza) ----------
// Twój potwór goni trzy manekiny w prostokącie box {x0, x1, z0, z1}: biegnie do najbliższego (botSpeed), łapie z odległości botCatch, w pulsie węchu
// (pulseAt z abilities) jest szybszy o PULSE_BOOST, a manekiny świecą. Manekin ucieka dopiero, gdy potwór jest bliżej niż zasięg strachu (fear),
// inaczej błądzi. Wynik: czas złapania wszystkich (albo limit CH.MAX). Pokazuje w praktyce wszystkie cztery statystyki.
export const CH = { DUMMIES: 3, DUMMY_RUN: 4.6, DUMMY_WALK: 0.8, JUKE: 1.2, PULSE_BOOST: 1.2, MAX: 60, PACE: 1.15 };
export function newChamber(box, rnd) {
    const r = typeof rnd === 'function' ? rnd : Math.random, w = box.x1 - box.x0, d = box.z1 - box.z0;
    return { box: Object.assign({}, box), t: 0, done: false, caught: 0, mon: { x: box.x0 + w * 0.5, z: box.z1 - 0.6 }, dum: [0, 1, 2].map(i => ({ x: box.x0 + w * (0.2 + 0.3 * i), z: box.z0 + d * (0.2 + 0.15 * r()), c: false, a: r() * 6.28 })) };
}
// pulse: czy trwa puls węchu (liczy wywołujący z pulseAt); zwraca indeks złapanego manekina albo -1
export function chamberStep(st, ab, dt, pulse) {
    if (st.done || !(dt > 0)) return -1;
    st.t += dt; const b = st.box, m = st.mon, cl = (v, lo, hi) => Math.max(lo + 0.3, Math.min(hi - 0.3, v));
    let tgt = null, td = 1e9; for (const q of st.dum) { if (q.c) continue; const dd = Math.hypot(q.x - m.x, q.z - m.z); if (dd < td) { td = dd; tgt = q; } }
    if (tgt) { const sp = ab.botSpeed * CH.PACE * (pulse ? CH.PULSE_BOOST : 1), k = Math.min(td, sp * dt) / Math.max(td, 1e-6); m.x = cl(m.x + (tgt.x - m.x) * k, b.x0, b.x1); m.z = cl(m.z + (tgt.z - m.z) * k, b.z0, b.z1); }
    for (const q of st.dum) {
        if (q.c) continue;
        const dx = q.x - m.x, dz = q.z - m.z, dd = Math.hypot(dx, dz);
        if (dd < ab.fear) {   // ucieka od potwora; przy ścianie biegnie wzdłuż niej, w narożniku w bok od potwora (w stronę środka komory)
            let ux = dx / Math.max(dd, 1e-6), uz = dz / Math.max(dd, 1e-6); const W = CH.JUKE;
            if ((q.x - b.x0 < W && ux < 0) || (b.x1 - q.x < W && ux > 0)) ux = 0;
            if ((q.z - b.z0 < W && uz < 0) || (b.z1 - q.z < W && uz > 0)) uz = 0;
            if (Math.hypot(ux, uz) < 0.35) { const px = -dz / Math.max(dd, 1e-6), pz = dx / Math.max(dd, 1e-6), sg = px * ((b.x0 + b.x1) / 2 - q.x) + pz * ((b.z0 + b.z1) / 2 - q.z) >= 0 ? 1 : -1; ux = px * sg; uz = pz * sg; }
            const n = Math.hypot(ux, uz) || 1; q.x = cl(q.x + ux / n * CH.DUMMY_RUN * dt, b.x0, b.x1); q.z = cl(q.z + uz / n * CH.DUMMY_RUN * dt, b.z0, b.z1);
        }
        else { q.a += dt * 0.7; q.x = cl(q.x + Math.cos(q.a) * CH.DUMMY_WALK * dt, b.x0, b.x1); q.z = cl(q.z + Math.sin(q.a) * CH.DUMMY_WALK * dt, b.z0, b.z1); }
    }
    let got = -1;
    st.dum.forEach((q, i) => { if (!q.c && got < 0 && Math.hypot(q.x - m.x, q.z - m.z) < ab.botCatch) { q.c = true; st.caught++; got = i; } });
    if (st.caught >= CH.DUMMIES || st.t >= CH.MAX) st.done = true;
    return got;
}
// Drzwi: LAB na wschodniej ścianie poczekalni Become the Monster (tylko sala głosowania), EXIT w laboratorium wraca przed nie
export const LAB_DOOR = { x: 13.97, z: 3 };
export const ARRIVAL_FROM_LAB = [12.2, 1.0, 3];
export const CHAMBER = { x0: 2.5, x1: 9.5, z0: -7, z1: 2 };
// Bezpieczne nazwy do wyboru przyciskiem NAME (bez wpisywania tekstu)
export const NAMES = ['Gnasher', 'Mr Stitches', 'Hollow Jack', 'Skitter', 'Gloom', 'Big Mouth', 'Nightcrawler', 'Rattlebones', 'Mothman Jr', 'The Smile', 'Grub', 'Wailer', 'Clawdia', 'Sir Fangs', 'Murk', 'Lurker'];
