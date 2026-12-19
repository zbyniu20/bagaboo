// Test własny Gabinetu Profesora Hale (core/halelogic.js): zapis i odblokowanie, kłódka, zegar, układ pokoi z ziarna (szyfr, waga 37, lustra i filtry),
// akcje i krok czasu liczone przez hosta oraz filtry wiadomości z sieci. Uruchamiany przez levelpack.mjs (poziom 'hale'), działa też osobno: cd tests && node modes/hale.mjs
import fs from 'fs';
import path from 'path';
import { fileURLToPath, pathToFileURL } from 'url';
import { check, done } from '../lib.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const H = await import(pathToFileURL(path.join(ROOT, 'core/halelogic.js')).href);
const T = (s) => 'hale: ' + s;
const { HALE } = H;

// ---------- zapis i odblokowanie ----------
check(T('junk save becomes an empty, closed study'), (() => { const s = H.normalizeHale({ gears: ['gold', 'gold', 'x', 7], digits: ['metro', 'lava'], open: 'yes', runs: -3, best: 1.5 }); return s.gears.join() === 'gold' && s.digits.join() === 'metro' && s.open === false && s.runs === 0 && s.best === 0; })());
check(T('null and arrays normalize to defaults'), H.normalizeHale(null).gears.length === 0 && H.normalizeHale([1, 2]).open === false);
check(T('three different gears unlock the clock, a repeat gear does not count twice'), (() => {
    let s = H.normalizeHale(null), r = H.addGear(s, 'gold'); s = r.state; const a = r.isNew && r.count === 1 && !r.all;
    r = H.addGear(s, 'gold'); const b = !r.isNew && r.count === 1;
    s = H.addGear(H.addGear(s, 'silver').state, 'copper').state; return a && b && H.canOpen(s) && !H.addGear(s, 'brass').isNew;
})());
check(T('the padlock code comes from the three digit signs in code order'), H.padlockCode() === HALE.CODE.map(l => HALE.DIGITS[l]).join('') && H.padlockCode().length === 3 && H.padlockCheck(H.padlockCode()) && !H.padlockCheck('000'));
check(T('digits are noted once, unknown levels are ignored, the notebook shows ? for missing ones'), (() => {
    let s = H.normalizeHale(null); const r = H.noteDigit(s, 'hotel'); s = r.state; const again = H.noteDigit(s, 'hotel');
    return r.isNew && r.digit === HALE.DIGITS.hotel && !again.isNew && !H.noteDigit(s, 'maze').isNew && H.notebook(s) === '? ' + HALE.DIGITS.hotel + ' ?';
})());
check(T('the clock opens only at the time from the rhyme (half past nine)'), H.clockCheck(9, 30) && !H.clockCheck(9, 0) && !H.clockCheck(3, 30) && H.CLOCK_RHYME.join(' ').includes('HALF PAST NINE'));
check(T('copper gear: any level from the Levels hall, never the study itself, never a hub or a game'), (() => { const kind = (id) => ({ maze: 'level', hale: 'level', lobby: 'hub', lava: 'game' })[id]; return H.copperFor('maze', kind) && !H.copperFor('hale', kind) && !H.copperFor('lobby', kind) && !H.copperFor('lava', kind); })());
check(T('gear cues: chime fades with distance, buzz only close, NEAR/FAR label'), (() => { const a = H.gearCue(1), b = H.gearCue(7), c = H.gearCue(20); return a.buzz && a.vol > b.vol && b.vol > 0 && !b.buzz && c.vol === 0 && c.label === 'FAR' && a.label === 'NEAR' && H.gearCue(NaN).vol === 0; })());
check(T('a finished run counts and keeps the best time'), (() => { let s = H.normalizeHale(null); let r = H.finishRun(s, 900); s = r.state; const a = r.best && s.best === 900; r = H.finishRun(s, 1200); return a && !r.best && r.state.best === 900 && r.state.runs === 2; })());
check(T('every rhyme fits on the poster (short lines)'), Object.values(H.GEAR_INFO).every(g => g.rhyme.length === 2 && g.rhyme.every(l => l.length <= 46)) && H.CLOCK_RHYME.every(l => l.length <= 46));

// ---------- układ z ziarna ----------
const SEEDS = Array.from({ length: 500 }, (_, i) => (i * 2654435761) >>> 0);
check(T('the same seed gives the same run, different seeds differ'), JSON.stringify(H.genRun(42)) === JSON.stringify(H.genRun(42)) && new Set(SEEDS.slice(0, 50).map(s => JSON.stringify(H.genRun(s)))).size > 40);
check(T('cipher: 3 different drawers, shift 1-5, decoding the note with the key gives the drawers'), SEEDS.every(s => { const r = H.genRun(s); return new Set(r.word).size === 3 && r.shift >= 1 && r.shift <= 5 && r.enc.every((ch, i) => H.shiftLetter(ch, -r.shift) === H.DRAWERS[r.word[i]] && ch !== H.DRAWERS[r.word[i]]); }));
check(T('scale: weights follow the board and a set weighing exactly 37 always exists'), SEEDS.every(s => {
    const r = H.genRun(s), [cup, book, lamp, globe, stone] = r.w;
    return r.w.length === 5 && book === 2 * cup && lamp === book + r.d && globe === lamp + cup && stone >= 4 && stone <= 15 && H.panWeight(r, r.sol) === HALE.TARGET && H.scaleClues(r).length === 4;
}));
check(T('mirrors: exactly one of the 81 mirror settings brings the beam to the door, and it is not the starting one'), (() => {
    let wins = 0; for (let m = 0; m < 81; m++) { const mir = [m % 3, ((m / 3) | 0) % 3, ((m / 9) | 0) % 3, ((m / 27) | 0) % 3]; if (H.traceBeam(mir, [0, 0]).hit) wins++; }
    return wins === 1 && H.traceBeam(H.LIGHT_SOL, [0, 0]).hit && SEEDS.every(s => H.genRun(s).mir0.join() !== H.LIGHT_SOL.join());
})());
check(T('colour: the beam needs BOTH filters to reach the colour from the board'), SEEDS.slice(0, 60).every(s => {
    const r = H.genRun(s), f = H.filterSolution(r.need), ok = (fil) => H.lightOk(r, { mir: H.LIGHT_SOL, fil: fil });
    return ok(f) && ok([f[1], f[0]]) && !ok([f[0], 0]) && !ok([0, f[1]]) && !ok([0, 0]);
}));
check(T('colour mixing table'), H.mixColor(['red', 'blue']) === 'purple' && H.mixColor(['yellow', 'blue']) === 'green' && H.mixColor(['red', 'yellow']) === 'orange' && H.mixColor([]) === 'white' && H.mixColor(['red', 'red']) === 'red' && H.mixColor(['red', 'blue', 'yellow']) === 'brown');

// ---------- akcje i czas (host) ----------
const run = H.genRun(7), act = (st, k, v) => H.applyAction(run, st, { k: k, v: v });
check(T('room 1: the right drawers in order solve it, a wrong one resets the order'), (() => {
    let st = H.newState(run), r = act(st, 'drawer', run.word[0]); st = r.st; const a = r.ev === 'ok' && st.step === 1;
    const wrong = (run.word[1] + 1) % 16 === run.word[2] ? (run.word[1] + 2) % 16 : (run.word[1] + 1) % 16;
    r = act(st, 'drawer', wrong); const b = r.ev === 'bad' && r.st.step === 0; st = r.st;
    for (const d of run.word) st = act(st, 'drawer', d).st;
    return a && b && st.room === 1;
})());
check(T('room 1: three wrong drawers lock the cabinet for 20 s, the lock runs out with time'), (() => {
    let st = H.newState(run), r; const bad = (run.word[0] + 1) % 16;
    for (let i = 0; i < 3; i++) { r = act(st, 'drawer', bad === run.word[0] ? 15 : bad); st = r.st; }
    const locked = r.ev === 'lock' && st.lk === HALE.LOCK && act(st, 'drawer', run.word[0]).ev === '';
    for (let i = 0; i < 41; i++) st = H.tick(run, st, 0.5).st;
    return locked && st.lk === 0 && act(st, 'drawer', run.word[0]).ev === 'ok';
})());
check(T('room 2: weighing says heavy/light, the right set balances and opens room 3'), (() => {
    let st = H.newState(run); st.room = 1; st = act(st, 'weigh', 0).st; const light = st.wres === 'light';
    st.pan = 31; const w31 = H.panWeight(run, 31), heavy = w31 === 37 || act(st, 'weigh', 0).st.wres === (w31 > 37 ? 'heavy' : 'light');
    st.pan = 0; for (let i = 0; i < 5; i++) if (run.sol & (1 << i)) st = act(st, 'pan', i).st;
    const r = act(st, 'weigh', 0); return light && heavy && r.ev === 'solved' && r.st.room === 2;
})());
check(T('room 3: the right mirrors and filters must hold the light for 5 s, turning anything resets the charge'), (() => {
    let st = H.newState(run); st.room = 2; st.mir = H.LIGHT_SOL.slice(); st.fil = H.filterSolution(run.need);
    for (let i = 0; i < 8; i++) st = H.tick(run, st, 0.5).st; const half = st.room === 2 && st.charge === 4;
    const turned = act(st, 'mirror', 0).st; let ev = '';
    for (let i = 0; i < 3 && st.room === 2; i++) { const r = H.tick(run, st, 0.5); st = r.st; ev = r.ev || ev; }
    return half && turned.charge === 0 && st.room === 3 && ev === 'solved';
})());
check(T('actions for other rooms do nothing'), (() => { const st = H.newState(run); return act(st, 'weigh', 0).ev === '' && act(st, 'mirror', 1).ev === '' && act(st, 'pan', 2).st.pan === 0; })());
check(T('hints: only for the current room, at most 3, each adds 30 s'), (() => {
    let st = H.newState(run); const other = act(st, 'hint', 1).ev === '';
    for (let i = 0; i < 5; i++) st = act(st, 'hint', 0).st;
    st.t = 100; return other && st.hints[0] === 3 && st.pen === 90 && H.totalTime(st) === 190 && H.HINTS.every(h => h.length === 3 && h.every(l => l.length <= 70));
})());
check(T('the run clock stops when all rooms are done'), (() => { let st = H.newState(run); st.room = HALE.ROOMS; st.t = 50; st = H.tick(run, st, 0.5).st; return st.t === 50; })());

// ---------- część 2: pokoje 4-6, gwiazdki, ranking ----------
const at = (room) => Object.assign(H.newState(run), { room: room });
check(T('room 4: every word has four letters with Morse, the signal has one flash per dot or dash'), H.WORDS.every(w => /^[A-Z]{4}$/.test(w)) && H.WORDS.every(w => H.morseSeq(w).filter(q => q.on).length === [...w].reduce((n, c) => n + H.MORSE[c].length, 0))
    && H.morseSeq('ET').map(q => q.d).join() === [H.MORSE_T.dot, H.MORSE_T.letter, H.MORSE_T.dash, H.MORSE_T.word].join());
check(T('room 4: TUNE finds the one clear frequency (500 seeds in range, not at the start), the dials wrap A-Z, the right word solves, three wrong lock the radio'), (() => {
    for (let sd = 1; sd <= 500; sd++) { const g = H.genRun(sd); if (!(g.fq > 0 && g.fq <= HALE.FQ_MAX)) return false; }
    let st = at(3); const deaf = !H.tuned(run, st); for (let i = 0; i < run.fq; i++) st = act(st, 'tune', 1).st; const clear = H.tuned(run, st);
    for (let i = 0; i < 40; i++) st = act(st, 'tune', 1).st; const capped = st.fq === HALE.FQ_MAX;
    st = at(3); const down = act(st, 'mdn', 0).st.ml[0] === 25 && deaf && clear && capped;
    let r = act(st, 'send', 0); const bad = r.ev === 'bad'; st = r.st; st = act(st, 'send', 0).st; r = act(st, 'send', 0); const lock = r.ev === 'lock' && r.st.lk === HALE.LOCK && act(r.st, 'send', 0).ev === '';
    st = at(3); [...run.mw].forEach((c, i) => { for (let k = 0; k < c.charCodeAt(0) - 65; k++) st = act(st, 'mup', i).st; });
    r = act(st, 'send', 0); return down && bad && lock && r.ev === 'solved' && r.st.room === 4;
})());
check(T('room 5: 500 seeds change exactly three colours, picking allows three, the right three solve and a wrong check clears the picks'), (() => {
    for (let sd = 1; sd <= 500; sd++) { const g = H.genRun(sd); let n = 0; for (let i = 0; i < 8; i++) { const d = g.pc[i] !== g.rc[i]; if (d !== !!(g.dm & (1 << i))) return false; n += d ? 1 : 0; } if (n !== 3) return false; }
    let st = at(4); const ids = [0, 1, 2, 3, 4, 5, 6, 7], wrong = ids.filter(i => !(run.dm & (1 << i))).slice(0, 4);
    for (const i of wrong) st = act(st, 'pick', i).st; const three = st.sel !== 0 && wrong.slice(0, 3).every(i => st.sel & (1 << i)) && !(st.sel & (1 << wrong[3]));
    let r = act(st, 'check', 0); const bad = r.ev === 'bad' && r.st.sel === 0; st = r.st;
    for (const i of ids) if (run.dm & (1 << i)) st = act(st, 'pick', i).st;
    r = act(st, 'check', 0); return three && bad && r.ev === 'solved' && r.st.room === 5;
})());
check(T('room 6: the machine wants the key, the stone and the two colours of the door light; the dials wrap 0-15'), (() => {
    const m = H.machineSol(run); let st = at(5); const wrap = act(st, 'dial', 0).st.dial[0] === H.DIAL_MAX && act(st, 'dial', 3).st.dial[1] === 1;
    const wrong = act(st, 'pull', 0), bad = wrong.ev === 'bad' && wrong.st.dial.join() !== st.dial.join();   // maszyna się broni: przestawia jedno pokrętło
    st.dial = [m.a, m.b]; for (let i = 0; i < 3; i++) if (m.lev & (1 << i)) st = act(st, 'lever', i).st;
    const r = act(st, 'pull', 0), cols = H.LEVERS.filter((c, i) => m.lev & (1 << i)).sort().join();
    return wrap && bad && r.ev === 'solved' && r.st.room === HALE.ROOMS && m.a === run.shift && m.b === run.w[4] && cols === H.filterSolution(run.need).map(k => H.COLORS[k]).sort().join();
})());
check(T('a whole run of six rooms through actions and time: splits grow, the clock stops, stars from time and hints'), (() => {
    let st = H.newState(run); const step = (s) => { for (let i = 0; i < 20; i++) st = H.tick(run, st, 0.5).st; return s; };
    step(); for (const d of run.word) st = act(st, 'drawer', d).st;
    step(); for (let i = 0; i < 5; i++) if (run.sol & (1 << i)) st = act(st, 'pan', i).st; st = act(st, 'weigh', 0).st;
    st.mir = H.LIGHT_SOL.slice(); st.fil = H.filterSolution(run.need); for (let i = 0; i < 12 && st.room === 2; i++) st = H.tick(run, st, 0.5).st;
    st = act(st, 'hint', 3).st; [...run.mw].forEach((c, i) => { for (let k = 0; k < c.charCodeAt(0) - 65; k++) st = act(st, 'mup', i).st; }); st = act(st, 'send', 0).st;
    for (let i = 0; i < 8; i++) if (run.dm & (1 << i)) st = act(st, 'pick', i).st; st = act(st, 'check', 0).st;
    const m = H.machineSol(run); st.dial = [m.a, m.b]; st.lev = m.lev; st = act(st, 'pull', 0).st;
    const t = st.t; st = H.tick(run, st, 0.5).st; const sp = st.sp, grow = sp.every((x, i) => x > 0 && (!i || x >= sp[i - 1]));
    const stars = H.roomStars(st);
    return st.room === 6 && st.t === t && grow && stars.join() === '3,3,3,2,3,3';
})());
check(T('stars: gold without hints and lock, silver with at most one hint, bronze otherwise, 0 when unsolved; a lock marks its room'), (() => {
    const st = H.newState(run); st.sp = [10, 20, 30, 40, 0, 0]; st.hints = [0, 1, 0, 2, 0, 0]; st.lks = 1 << 2;
    let q = H.newState(run); for (let i = 0; i < 3; i++) q = act(q, 'drawer', run.word[0] === 15 ? 14 : 15).st;
    return H.roomStars(st).join() === '3,2,2,1,0,0' && q.lks === 1;
})());
check(T('3-4 players: PULL needs two different players within 3 s, one or two players need one press'), (() => {
    const one = H.pullCheck([], 'a', 10, 2).ready, p1 = H.pullCheck([], 'a', 10, 3), same = H.pullCheck(p1.pulls, 'a', 11, 3), two = H.pullCheck(same.pulls, 'b', 12, 3), late = H.pullCheck(p1.pulls, 'b', 13.5, 3);
    return one && !p1.ready && !same.ready && same.pulls.length === 1 && two.ready && two.pulls.length === 0 && !late.ready;
})());
check(T('part-1 saves (3 rooms) lose only their times; finishRun keeps the top 5 sorted with the rank, best stars per room, all-gold and under-30-minutes flags'), (() => {
    const old = H.normalizeHale({ best: 900, runs: 2, gears: ['gold'], open: true }), v2 = H.normalizeHale({ v: 2, best: 900, top: [900] });
    const mig = old.best === 0 && old.top.length === 0 && old.runs === 2 && old.open && old.gears.join() === 'gold' && v2.best === 900 && v2.top.join() === '900' && JSON.stringify(H.normalizeHale(old)) === JSON.stringify(old);
    let s = v2;
    for (const t of [1500, 700, 2000, 1200, 1100]) s = H.finishRun(s, t).state;
    const r = H.finishRun(s, 800, [3, 3, 3, 3, 3, 3]), r2 = H.finishRun(r.state, 1790, [1, 2, 3, 1, 1, 1]), r3 = H.finishRun(r2.state, 5000, 'x');
    return mig && r.rank === 2 && r.state.top.join() === '700,800,900,1100,1200' && r.allGold && r.fast && r2.state.stars.join() === '3,3,3,3,3,3' && !r2.allGold && r2.fast && r2.rank === 0 && r3.rank === 0 && !r3.fast && r3.state.runs === 8 && r3.state.v === 2;
})());
check(T('save: junk stars and top are dropped'), (() => { const s = H.normalizeHale({ v: 2, stars: [9, 0, 0, 0, 0, 0], top: [5, -1, 'x', 3, 1e9] }); return s.stars.join() === '0,0,0,0,0,0' && s.top.join() === '3,5'; })());
check(T('net: new actions are cleaned, cleanState refuses four picks and bad dials'), H.cleanAction({ k: 'pull', v: 'x' }).v === 0 && !H.cleanAction({ k: 'pick', v: 8 }) && H.cleanAction({ k: 'hint', v: 5 }).v === 5
    && !H.cleanState(Object.assign(H.newState(run), { sel: 15 })) && !H.cleanState(Object.assign(H.newState(run), { dial: [0, 16] })) && !H.cleanState(Object.assign(H.newState(run), { ml: [0, 0, 0] })) && !H.cleanAction({ k: 'tune', v: 0 }) && !H.cleanState(Object.assign(H.newState(run), { fq: 99 })) && H.cleanState(Object.assign(H.newState(run), { sel: 7, np: 4 })).np === 4);

// ---------- sieć ----------
check(T('cleanAction keeps only known actions with values in range'), H.cleanAction({ k: 'drawer', v: 3 }).v === 3 && H.cleanAction({ k: 'weigh', v: 'x' }).v === 0 && H.cleanAction({ k: 'wheel', v: -1 }).v === -1
    && !H.cleanAction({ k: 'wheel', v: 0 }) && !H.cleanAction({ k: 'drawer', v: 16 }) && !H.cleanAction({ k: 'drawer', v: 1.5 }) && !H.cleanAction({ k: 'toString', v: 0 }) && !H.cleanAction({ k: 'room', v: 3 }) && !H.cleanAction(null));
check(T('cleanState accepts a real state and refuses junk'), (() => {
    const st = H.newState(run), c = H.cleanState(JSON.parse(JSON.stringify(st)));
    return JSON.stringify(c) === JSON.stringify(st) && !H.cleanState(Object.assign({}, st, { room: 9 })) && !H.cleanState(Object.assign({}, st, { mir: [0, 0, 0] })) && !H.cleanState(Object.assign({}, st, { fil: [0, 7] })) && !H.cleanState('x');
})());
check(T('cleanState clamps numbers (time, penalty, lock, charge) and drops unknown fields'), (() => {
    const c = H.cleanState(Object.assign(H.newState(run), { t: 1e12, pen: -5, lk: 999, charge: Infinity, wres: 'boom', hack: 1, grp: 1 }));
    return c.t === HALE.MAX_T && c.pen === 0 && c.lk === HALE.LOCK && c.charge === 0 && c.wres === '' && !('hack' in c) && c.grp === false;
})());
// ---------- poziom: plik używa logiki, a nie własnych kopii reguł ----------
const src = fs.readFileSync(path.join(ROOT, 'levels/hale.js'), 'utf8');
check(T('the level goes through cleanAction/cleanState and checks its own id in the host state'), /cleanAction\(/.test(src) && /cleanState\(/.test(src) && /hs\.lvl === 'hale'/.test(src));
check(T('the level builds the rooms from the seed (genRun with L.levelSeed)'), /genRun\(/.test(src) && /L\.levelSeed/.test(src));
const lvSrc = fs.readFileSync(path.join(ROOT, 'levels/levels.js'), 'utf8');
check(T('the hidden level is not on the Levels terminal (only the shelf in the lobby leads there)'), !/target: 'hale'/.test(lvSrc) && !/'hale'/.test(lvSrc));
done('hale');
