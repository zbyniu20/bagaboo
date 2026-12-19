// Test własny Skarbu Upiora-Pirata (core/treasurelogic.js, core/covestore.js przez leveldata): łańcuch kawałków mapy tylko po kolei, zagadki i symbole,
// zapis (normalizeTreasure) i nagrody (openChest: pierwszy skarb raz, skarb tygodnia raz na tydzień, rekord), tydzień od poniedziałku UTC, kopce zatoki,
// kopanie (odległość, limit akcji, pusty kopiec i skrzynia), zamek symboli, upiór (słuch, pościg, cisza, złapanie) i czyszczenie wiadomości sieci.
// Uruchamiany przez levelpack.mjs (poziom 'cove'), działa też osobno: cd tests && node modes/cove.mjs
import path from 'path';
import { fileURLToPath, pathToFileURL } from 'url';
import { check, done } from '../lib.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const R = await import(pathToFileURL(path.join(ROOT, 'core/treasurelogic.js')).href);
const T = (s) => 'cove: ' + s, K = R.TREASURE, N = R.CHAIN.length;
const day = (s) => Date.parse(s + 'T00:00:00Z');

// ---------- łańcuch ----------
check(T('six pieces in six different levels, six different symbols from the lock set'), N === 6 && new Set(R.CHAIN.map(c => c.level)).size === 6 && new Set(R.CHAIN.map(c => c.sym)).size === 6 && R.CHAIN.every(c => R.SYMBOLS.includes(c.sym)));
check(T('a riddle after the bottle, after every piece and for the whole map'), R.RIDDLES.length === N + 2 && R.RIDDLES.slice(1).every(r => typeof r === 'string' && r.length > 20 && r.length < 90));
check(T('next thing to find: bottle in the lobby, then the pieces in order, then nothing'), R.nextLevel(0) === 'lobby' && R.CHAIN.every((c, i) => R.nextLevel(i + 1) === c.level) && R.nextLevel(N + 1) === null);
check(T('the whole chain from a fresh save, only in order; out of order nothing changes'), (() => {
    let s = R.normalizeTreasure(null);
    if (R.collect(s, 'cemetery').ok || R.collect(s, 'cove').ok) return false;
    const a = R.collect(s, 'lobby'); if (!a.ok || a.step !== 1 || a.sym !== null || a.riddle !== R.RIDDLES[1] || a.whole) return false; s = a.state;
    for (let i = 0; i < N; i++) {
        const wrong = R.CHAIN[(i + 1) % N].level; if (R.collect(s, wrong).ok || R.collect(s, 'lobby').ok) return false;
        const r = R.collect(s, R.CHAIN[i].level); if (!r.ok || r.sym !== R.CHAIN[i].sym || r.riddle !== R.RIDDLES[i + 2] || r.whole !== (i === N - 1)) return false; s = r.state;
    }
    return R.mapDone(s) && !R.collect(s, 'hospital').ok && !R.collect(s, 'lobby').ok;
})());
check(T('collect does not change the save it was given'), (() => { const s = { step: 2 }; R.collect(s, 'catacombs'); return s.step === 2; })());
check(T('map symbols shown: none before the first piece, then one per piece, at most six'), R.mapSymbols(0).length === 0 && R.mapSymbols(1).length === 0 && R.mapSymbols(2).join() === 'skull' && R.mapSymbols(N + 1).join() === R.CHAIN.map(c => c.sym).join() && R.mapSymbols(99).length === N);

// ---------- zapis i nagrody ----------
check(T('save: junk becomes a fresh save'), [null, 5, 'x', [], { step: -1 }, { step: 1.5 }, { step: 99 }].every(x => { const s = R.normalizeTreasure(x); return s.step === 0 && !s.done && s.wk === -1 && s.weeks === 0 && s.best === 0 && s.v === K.SAVE_V; }));
check(T('save: done only with the whole map; bad week, count and record are dropped'), (() => {
    const a = R.normalizeTreasure({ step: 3, done: true }), b = R.normalizeTreasure({ step: N + 1, done: true, wk: 2973, weeks: 4, best: 95 }), c = R.normalizeTreasure({ step: N + 1, done: 'yes', wk: -5, weeks: 1.5, best: 0 });
    return !a.done && b.done && b.wk === 2973 && b.weeks === 4 && b.best === 95 && !c.done && c.wk === -1 && c.weeks === 0 && c.best === 0 && R.normalizeTreasure({ best: K.MAX_T + 1 }).best === 0;
})());
check(T('first chest: only with the whole map, once, 1500 bones'), (() => {
    const no = R.openChest({ step: N }, 'first', 1, 60); if (no.first || no.bones) return false;
    const a = R.openChest({ step: N + 1 }, 'first', 1, 60); if (!a.first || a.bones !== K.REWARD_FIRST || !a.state.done) return false;
    const b = R.openChest(a.state, 'first', 1, 60); return !b.first && b.bones === 0;
})());
check(T('weekly chest: once a week, 300 bones, record only when faster, a new week pays again'), (() => {
    const s0 = { step: N + 1, done: true };
    const a = R.openChest(s0, 'week', 2973, 120); if (!a.weekly || a.bones !== K.REWARD_WEEK || !a.record || a.state.best !== 120 || a.state.weeks !== 1) return false;
    const b = R.openChest(a.state, 'week', 2973, 10); if (b.weekly || b.bones || b.state.best !== 120) return false;
    const c = R.openChest(a.state, 'week', 2974, 200); if (!c.weekly || c.record || c.state.best !== 120 || c.state.weeks !== 2) return false;
    const d = R.openChest(c.state, 'week', 2975, 90.4); return d.record && d.state.best === 90 && d.state.weeks === 3;
})());
check(T('weekly chest: bad mode, week or time gives nothing or no record'), (() => {
    const s = { step: N + 1, done: true };
    if (R.openChest(s, 'gold', 5, 10).bones || R.openChest(s, 'week', -1, 10).bones || R.openChest(s, 'week', 1.5, 10).bones) return false;
    const a = R.openChest(s, 'week', 5, NaN), b = R.openChest(s, 'week', 5, K.MAX_T * 2);
    return a.weekly && !a.record && a.state.best === 0 && b.weekly && !b.record;
})());

check(T('weekly chest: nothing without your own first chest (a guest following a host), nothing for an older week'), (() => {
    const fresh = R.openChest(null, 'week', 2973, 60), mapOnly = R.openChest({ step: N + 1 }, 'week', 2973, 60), back = R.openChest({ step: N + 1, done: true, wk: 2974, weeks: 1 }, 'week', 2973, 60);
    return !fresh.weekly && fresh.bones === 0 && fresh.state.weeks === 0 && !mapOnly.weekly && mapOnly.bones === 0 && !back.weekly && back.bones === 0 && back.state.wk === 2974;
})());

// ---------- tydzień ----------
check(T('the week changes on Monday 00:00 UTC, not on Sunday'), R.weekOf(day('2026-12-21')) === R.weekOf(day('2026-12-27') + 86399999) && R.weekOf(day('2026-12-21')) === R.weekOf(day('2026-12-20') + 86399999) + 1);
check(T('known weeks: Monday 2026-12-21 is week 2973 and its start date reads back'), R.weekOf(day('2026-12-21')) === 2973 && R.weekStart(2973) === '2026-12-21' && R.weekStart(R.weekOf(day('2027-01-01'))) === '2026-12-28');
check(T('every week start is a Monday across a year boundary'), (() => { for (let w = 2960; w < 2990; w++) { const d = new Date(R.weekStart(w) + 'T00:00:00Z'); if (d.getUTCDay() !== 1 || R.weekOf(d.getTime()) !== w) return false; } return true; })());
check(T('weekly mound: same for everyone, always a real mound, and not stuck on one mound'), (() => {
    const seen = new Set(); for (let w = 2900; w < 3100; w++) { const m = R.weekMound(w); if (m !== R.weekMound(w) || !Number.isInteger(m) || m < 0 || m >= R.MOUNDS.length) return false; seen.add(m); }
    return seen.size === R.MOUNDS.length;
})());

// ---------- zatoka ----------
const inBounds = (x, z) => x > -21 && x < 21 && z > -20 && z < 18 && Math.hypot(x, z) < 20;
check(T('eight mounds on the sand, at least 3.5 m apart, at least 5 m from every landmark'), (() => {
    const M = R.MOUNDS, L = Object.values(R.LANDMARKS); if (M.length !== 8 || !M.every(q => inBounds(q.x, q.z))) return false;
    for (let i = 0; i < M.length; i++) { for (let j = i + 1; j < M.length; j++) if (Math.hypot(M[i].x - M[j].x, M[i].z - M[j].z) < 3.5) return false; if (L.some(p => Math.hypot(p[0] - M[i].x, p[1] - M[i].z) < 4.99)) return false; }
    return true;
})());
check(T('each mound sits exactly k paces from A toward B, and its clue names both landmarks'), R.MOUNDS.every((q, i) => { const A = R.LANDMARKS[q.a], B = R.LANDMARKS[q.b], d = Math.hypot(B[0] - A[0], B[1] - A[1]); const c = R.clueOf(i); return Math.abs(Math.hypot(q.x - A[0], q.z - A[1]) - q.k) < 1e-9 && d > q.k + 2 && c.includes(R.LM_NAMES[q.a]) && c.includes(R.LM_NAMES[q.b]) && c.includes(q.k + ' paces'); }));
check(T('landmarks, boat and ghost home are on the island; boat is far from every mound'), Object.values(R.LANDMARKS).every(p => inBounds(p[0], p[1])) && inBounds(R.BOAT[0], R.BOAT[1]) && inBounds(R.GHOST_HOME[0], R.GHOST_HOME[1]) && R.MOUNDS.every(q => Math.hypot(q.x - R.BOAT[0], q.z - R.BOAT[1]) > 6));
check(T('first treasure is the first-clue mound, weekly treasure is the week mound'), R.newCove('first', 2973).target === R.FIRST_MOUND && R.newCove('week', 2973).target === R.weekMound(2973));
check(T('digging: too far, bad mound, bad amount and wrong phase do nothing'), (() => {
    const st = R.newCove('first', 1);
    return [R.digStep(st, 0, 0.5, K.HOST_R + 0.1), R.digStep(st, 9, 0.5, 1), R.digStep(st, -1, 0.5, 1), R.digStep(st, 0, -1, 1), R.digStep(st, 0, NaN, 1), R.digStep(st, 0, 0.5, NaN)].every(e => e === '') && st.work.every(w => w === 0);
})());
check(T('digging: one action adds at most MAX_ACT, the mound needs WORK in total'), (() => {
    const st = R.newCove('first', 1); R.digStep(st, 3, 100, 1); if (st.work[3] !== K.MAX_ACT) return false;
    let n = 1, e = ''; while (!e && n < 100) { e = R.digStep(st, 3, 100, 1); n++; }
    return e === 'junk' && n === Math.ceil(K.WORK / K.MAX_ACT) && st.dug[3] === 1 && st.ph === 'hunt' && R.digStep(st, 3, 1, 1) === '';
})());
check(T('first treasure: the right mound gives the chest and the lock; weekly opens at once with a time'), (() => {
    const a = R.newCove('first', 1); let e = ''; while (!e) e = R.digStep(a, R.FIRST_MOUND, 1, 1);
    const b = R.newCove('week', 2973); b.t = 42; let f = ''; while (!f) f = R.digStep(b, b.target, 1, 1);
    return e === 'chest' && a.ph === 'lock' && f === 'chest' && b.ph === 'open' && b.tOpen === 42 && R.digStep(b, (b.target + 1) % 8, 1, 1) === '';
})());
check(T('lock: symbols in map order open it, a wrong one starts over, nothing before the lock'), (() => {
    const st = R.newCove('first', 1); if (R.pressSymbol(st, 'skull') !== '') return false; st.ph = 'lock';
    if (R.pressSymbol(st, 'skull') !== 'ok' || R.pressSymbol(st, 'anchor') !== 'ok' || R.pressSymbol(st, 'moon') !== 'wrong' || st.code !== 0 || R.pressSymbol(st, 'gold') !== '') return false;
    const seq = R.CHAIN.map(c => R.pressSymbol(st, c.sym)); return seq.slice(0, N - 1).every(x => x === 'ok') && seq[N - 1] === 'open' && st.ph === 'open' && R.pressSymbol(st, 'skull') === '';
})());
check(T('ghost: wanders near the wreck when it is quiet and never catches the boat'), (() => {
    const st = R.newCove('first', 1), ids = { me: { x: R.BOAT[0], z: R.BOAT[1] } };
    for (let i = 0; i < 2000; i++) { st.t += 0.05; if (R.ghostStep(st, ids, [], 0.05)) return false; if (Math.hypot(st.g.x - R.GHOST_HOME[0], st.g.z - R.GHOST_HOME[1]) > 16) return false; }
    return true;
})());
check(T('ghost: hears digging within range, chases the digger and catches them, then goes home'), (() => {
    const st = R.newCove('first', 1), far = { me: { x: 12, z: 12 } };
    R.ghostStep(st, far, ['me'], 0.05); if (st.g.chase) return false;          // za daleko, żeby usłyszeć
    const ids = { me: { x: -4, z: -4 } }; let got = '', n = 0;
    R.ghostStep(st, ids, ['me'], 0.05); if (st.g.chase !== 'me') return false;
    while (!got && n < 400) { got = R.ghostStep(st, ids, ['me'], 0.05); n++; }
    return got === 'me' && st.g.x === R.GHOST_HOME[0] && st.g.z === R.GHOST_HOME[1] && st.g.chase === '';
})());
check(T('ghost: gives up after GHOST_CALM seconds of quiet and forgets players who left'), (() => {
    const st = R.newCove('first', 1), ids = { me: { x: 15, z: 15 }, b: { x: -6, z: -6 } };
    R.ghostStep(st, ids, ['b'], 0.05); if (st.g.chase !== 'b') return false;
    R.ghostStep(st, { me: ids.me }, [], 0.05); if (st.g.chase !== '') return false;
    R.ghostStep(st, ids, ['b'], 0.05); for (let t = 0; t < K.GHOST_CALM + 0.2; t += 0.1) R.ghostStep(st, { me: ids.me, b: { x: 30, z: 30 } }, [], 0.1);
    return st.g.chase === '' && R.ghostStep(st, ids, [], 0) === '' && R.ghostStep(st, ids, [], NaN) === '';
})());
check(T('nearest mound finds the mound under the player'), R.MOUNDS.every((q, i) => { const n = R.nearestMound(q.x + 0.2, q.z - 0.2); return n.m === i && n.d < 0.3; }));

// ---------- sieć ----------
check(T('guest action: dig capped at MAX_ACT, lock symbol from the set, junk refused'), (() => {
    const a = R.cleanAction({ k: 'dig', m: 2, w: 9, extra: 1 }), b = R.cleanAction({ k: 'sym', v: 'moon' });
    return a.k === 'dig' && a.m === 2 && a.w === K.MAX_ACT && !('extra' in a) && b.v === 'moon' &&
        [null, 'dig', { k: 'dig', m: 8, w: 1 }, { k: 'dig', m: 1, w: 0 }, { k: 'dig', m: 1, w: Infinity }, { k: 'sym', v: 'gold' }, { k: 'open' }].every(x => R.cleanAction(x) === null);
})());
check(T('load data: week and mode only, anything else refused'), (() => { const d = R.cleanData({ w: 2973, f: 1, hack: 1 }); return d.w === 2973 && d.f === 1 && !('hack' in d) && [null, { w: -1, f: 1 }, { w: 2973, f: 2 }, { w: '2973', f: 0 }].every(x => R.cleanData(x) === null); })());
const good = () => ({ ph: 'lock', t: 30, work: [6, 0, 1, 0, 0, 0, 0, 0], dug: [1, 0, 0, 0, 0, 0, 0, 0], code: 2, g: { x: -3, z: 4, c: 'p1' } });
check(T('host state: a good state passes as a copy, a bad chase id is dropped'), (() => { const raw = good(), s = R.cleanState(raw); raw.work[0] = 99; const s2 = R.cleanState({ ...good(), g: { x: 1, z: 1, c: 'bad id!' } }); return s && s.work[0] === 6 && s.code === 2 && s.g.c === 'p1' && s2.g.c === ''; })());
check(T('host state: wrong phase, time, arrays, lock code or ghost position is refused'), [
    { ph: 'dig' }, { t: -1 }, { t: K.MAX_T + 1 }, { work: [1, 2] }, { work: [7, 0, 0, 0, 0, 0, 0, 0] }, { dug: [2, 0, 0, 0, 0, 0, 0, 0] }, { code: 7 }, { code: 1.5 }, { g: { x: 99, z: 0 } }, { g: null }
].every(p => R.cleanState({ ...good(), ...p }) === null) && R.cleanState(null) === null);

done('cove');
