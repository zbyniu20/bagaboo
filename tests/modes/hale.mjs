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
check(T('cipher: 4 different drawers (the 4th only for a big team), shift 1-5, decoding the note with the key gives the drawers'), SEEDS.every(s => { const r = H.genRun(s); return new Set(r.word).size === 4 && r.shift >= 1 && r.shift <= 5 && r.enc.every((ch, i) => H.shiftLetter(ch, -r.shift) === H.DRAWERS[r.word[i]] && ch !== H.DRAWERS[r.word[i]]); }));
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

// ---------- część 2 i 3: pokoje 4-6, duża drużyna, gwiazdki, ranking, codzienny bieg ----------
const at = (room, extra) => Object.assign(H.newState(run), { room: room }, extra || {});
const radio = (st, word) => { [...word].forEach((c, i) => { for (let k = 0; k < c.charCodeAt(0) - 65; k++) st = act(st, 'mup', i).st; }); return act(st, 'send', 0); };
const light = (st, need) => { st.mir = H.LIGHT_SOL.slice(); st.fil = H.filterSolution(need); let ev = ''; for (let i = 0; i < 12 && !ev; i++) { const r = H.tick(run, st, 0.5); st = r.st; ev = r.ev; } return { st: st, ev: ev }; };
const loopAll = (st) => { for (let k = 0; k < 5 && st.room === 4; k++) { st = act(st, 'loop', 0).st; st = act(st, 'spot', run.ch[st.la]).st; } return st; };
const machine = (st) => { const m = H.machineSol(run); st.dial = m.dial.slice(); st.lev = m.lev; return act(st, 'pull', 0); };
check(T('room 4: every word has four letters with Morse, the signal has one flash per dot or dash'), H.WORDS.every(w => /^[A-Z]{4}$/.test(w)) && H.WORDS.every(w => H.morseSeq(w).filter(q => q.on).length === [...w].reduce((n, c) => n + H.MORSE[c].length, 0)));
check(T('room 4: TUNE finds the one clear frequency, three wrong words lock the radio, the right word solves'), (() => {
    for (let sd = 1; sd <= 500; sd++) { const g = H.genRun(sd); if (!(g.fq >= 6 && g.fq <= 18) || g.mw2 === g.mw || g.need2 === g.need) return false; }
    let st = at(3); const deaf = !H.tuned(run, st); for (let i = 0; i < run.fq; i++) st = act(st, 'tune', 1).st;
    let q = at(3); for (let i = 0; i < 3; i++) q = act(q, 'send', 0).st;
    return deaf && H.tuned(run, st) && q.lk === HALE.LOCK && q.lks === 8 && radio(at(3), run.mw).st.room === 4;
})());
check(T('big team (3+): room 1 needs a 4th drawer, room 2 hides the stone weight on the far board'), (() => {
    let s1 = at(0, { np: 3 }); for (const d of run.word.slice(0, 3)) s1 = act(s1, 'drawer', d).st; const four = s1.room === 0 && s1.step === 3 && act(s1, 'drawer', run.word[3]).st.room === 1;
    let s0 = at(0); for (const d of run.word.slice(0, 3)) s0 = act(s0, 'drawer', d).st;
    return four && s0.room === 1 && H.scaleClues(run, at(1, { np: 3 })).length === 5 && H.scaleClues(run, at(1)).length === 4;
})());
check(T('big team: room 3 wants a second colour, room 4 a second word; a team shrinking to one finishes the room on the next tick'), (() => {
    let r = light(at(2, { np: 3 }), run.need); const first = r.ev === 'ok' && r.st.l2 === 1 && r.st.room === 2 && H.doorColor(run, r.st) === run.need2;
    const second = light(r.st, run.need2).st.room === 3, shrink3 = H.tick(run, Object.assign(r.st, { np: 1 }), 0.1).st.room === 3;
    const w = radio(at(3, { np: 3 }), run.mw), word2 = w.ev === 'ok' && w.st.m2 === 1 && radio(w.st, run.mw2).st.room === 4, shrink4 = H.tick(run, Object.assign(w.st, { np: 2 }), 0.1).st.room === 4;
    return first && second && shrink3 && word2 && shrink4 && light(at(2), run.need).st.room === 3;
})());
check(T('room 5: 500 seeds pick 5 different changes; the loop door opens only after the change is named, each loop changes one more thing'), (() => {
    for (let sd = 1; sd <= 500; sd++) { const g = H.genRun(sd); if (new Set(g.ch).size !== 5 || !g.ch.every(f => f >= 0 && f < H.LOOP_FEATS.length)) return false; }
    let st = at(4); const early = act(st, 'spot', run.ch[0]).ev === '' && H.loopOpen(st);
    st = act(st, 'loop', 0).st; const shut = !H.loopOpen(st) && act(st, 'loop', 0).ev === '' && H.featChanged(run, st, run.ch[0]) && !H.featChanged(run, st, run.ch[1]);
    const wrong = act(st, 'spot', (run.ch[0] + 1) % 8 === run.ch[0] ? 0 : run.ch.includes((run.ch[0] + 1) % 8) ? run.ch.find((f, i) => i > 0) : (run.ch[0] + 1) % 8);
    st = act(st, 'spot', run.ch[0]).st; const open = st.la === 1 && H.loopOpen(st);
    return early && shut && wrong.ev === 'bad' && open && loopAll(at(4)).room === 5 && loopAll(at(4)).la === 4 && loopAll(at(4, { np: 4 })).la === 5;
})());
check(T('room 5: a big team that shrinks after four changes finishes without the fifth'), (() => { let st = at(4, { np: 3 }); for (let k = 0; k < 4; k++) { st = act(st, 'loop', 0).st; st = act(st, 'spot', run.ch[k]).st; } return st.room === 4 && H.tick(run, Object.assign(st, { np: 1 }), 0.1).st.room === 5; })());
check(T('room 6: 500 seeds give every dial a value 0-20 from the blueprint rules; levers: door colours, E in the word, odd key'), (() => {
    for (let sd = 1; sd <= 500; sd++) { const g = H.genRun(sd), m = H.machineSol(g); if (m.dial.length !== 5 || !m.dial.every(x => Number.isInteger(x) && x >= 0 && x <= H.DIAL_MAX)) return false;
        if (!!(m.lev & 8) !== g.mw.includes('E') || !!(m.lev & 16) !== (g.shift % 2 === 1)) return false; }
    const m = H.machineSol(run), cols = [0, 1, 2].filter(i => m.lev & (1 << i)).map(i => H.LEVERS[i]).sort().join();
    return cols === H.filterSolution(run.need).map(k => H.COLORS[k]).sort().join() && H.DIAL_RULES.length === 5 && m.dial[0] === run.shift + run.w[0] && m.dial[4] === 20 - run.w[4];
})());
check(T('room 6: dials wrap 0-20, a wrong PULL moves one dial and counts a mistake, the right setting solves'), (() => {
    const st = at(5), wrap = act(st, 'dial', 0).st.dial[0] === H.DIAL_MAX && act(st, 'dial', 9).st.dial[4] === 1, bad = act(st, 'pull', 0);
    return wrap && bad.ev === 'bad' && bad.st.dial.join() !== st.dial.join() && machine(at(5)).st.room === HALE.ROOMS;
})());
check(T('room 6: a raised lever falls after 4 s, raising another resets every raised lever'), (() => {
    let st = act(at(5), 'lever', 0).st; for (let i = 0; i < 6; i++) st = H.tick(run, st, 0.5).st; const held = st.lev === 1;
    st = act(st, 'lever', 1).st; const reset = st.lt[0] === HALE.LEVER_HOLD && st.lt[1] === HALE.LEVER_HOLD;
    let ev = ''; for (let i = 0; i < 9; i++) { const r = H.tick(run, st, 0.5); st = r.st; ev = r.ev || ev; }
    return held && reset && st.lev === 0 && ev === 'drop';
})());
check(T('PULL: solo one press, a pair both, a big team everyone but the POWER holder and only while POWER is on'), (() => {
    const solo = H.pullCheck([], 'me', 1, 1).ready, a = H.pullCheck([], 'a', 1, 2), pair = H.pullCheck(a.pulls, 'b', 2, 2).ready && !a.ready && !H.pullCheck(a.pulls, 'a', 2, 2).ready;
    const noPw = H.pullCheck([], 'a', 1, 3, 'c', false), holder = H.pullCheck([], 'c', 1, 3, 'c', true), b1 = H.pullCheck([], 'a', 1, 3, 'c', true), b2 = H.pullCheck(b1.pulls, 'b', 2, 3, 'c', true);
    const f1 = H.pullCheck([], 'a', 1, 4, 'd', true), f2 = H.pullCheck(f1.pulls, 'b', 1.5, 4, 'd', true), f3 = H.pullCheck(f2.pulls, 'c', 2, 4, 'd', true), late = H.pullCheck(b1.pulls, 'b', 5, 3, 'c', true);
    return solo && pair && noPw.power && holder.holder && !b1.ready && b2.ready && !f2.ready && f3.ready && f3.need === 3 && !late.ready && act(at(5), 'power', 0).st.pw === HALE.POWER_T;
})());
check(T('a whole run of six rooms through actions and time: splits grow, the clock stops, stars from hints and locks'), (() => {
    let st = H.newState(run); const wait = () => { for (let i = 0; i < 20; i++) st = H.tick(run, st, 0.5).st; };
    wait(); for (const d of run.word.slice(0, 3)) st = act(st, 'drawer', d).st;
    wait(); for (let i = 0; i < 5; i++) if (run.sol & (1 << i)) st = act(st, 'pan', i).st; st = act(st, 'weigh', 0).st;
    st = light(st, run.need).st; st = act(st, 'hint', 3).st; st = radio(st, run.mw).st; st = loopAll(st); st = machine(st).st;
    const t = st.t; st = H.tick(run, st, 0.5).st; const grow = st.sp.every((x, i) => x > 0 && (!i || x >= st.sp[i - 1]));
    return st.room === 6 && st.t === t && grow && H.roomStars(st).join() === '3,3,3,2,3,3';
})());
check(T('stars: gold without hints and lock, silver with at most one hint, bronze otherwise, 0 when unsolved; a lock marks its room'), (() => {
    const st = H.newState(run); st.sp = [10, 20, 30, 40, 0, 0]; st.hints = [0, 1, 0, 2, 0, 0]; st.lks = 1 << 2;
    let q = H.newState(run); for (let i = 0; i < 3; i++) q = act(q, 'drawer', run.word[0] === 15 ? 14 : 15).st;
    return H.roomStars(st).join() === '3,2,2,1,0,0' && q.lks === 1;
})());
check(T('save: part-1 saves lose only their times; top 5 with rank, best stars, all-gold, under 30 min; daily best per day'), (() => {
    const old = H.normalizeHale({ best: 900, runs: 2, gears: ['gold'], open: true }), mig = old.best === 0 && old.top.length === 0 && old.runs === 2 && old.open;
    let s = H.normalizeHale({ v: 2, best: 900, top: [900] }); for (const t of [1500, 700, 2000, 1200, 1100]) s = H.finishRun(s, t).state;
    const r = H.finishRun(s, 800, [3, 3, 3, 3, 3, 3]), r2 = H.finishRun(r.state, 1790, [1, 2, 3, 1, 1, 1]);
    const d1 = H.finishRun(r2.state, 1000, null, '2026-12-19'), d2 = H.finishRun(d1.state, 1200, null, '2026-12-19'), d3 = H.finishRun(d2.state, 1300, null, '2026-12-20');
    const daily = d1.dailyBest && !d2.dailyBest && d2.state.daily.t === 1000 && d3.dailyBest && d3.state.daily.d === '2026-12-20' && H.normalizeHale(d3.state).daily.t === 1300 && !H.normalizeHale({ v: 2, daily: { d: 'x', t: 5 } }).daily;
    const seed = H.dailySeed('2026-12-19') === H.dailySeed('2026-12-19') && H.dailySeed('2026-12-19') !== H.dailySeed('2026-12-20');
    return mig && r.rank === 2 && r.state.top.join() === '700,800,900,1100,1200' && r.allGold && r.fast && r2.state.stars.join() === '3,3,3,3,3,3' && !r2.allGold && daily && seed;
})());
check(T('save: junk stars and top are dropped'), (() => { const s = H.normalizeHale({ v: 2, stars: [9, 0, 0, 0, 0, 0], top: [5, -1, 'x', 3, 1e9] }); return s.stars.join() === '0,0,0,0,0,0' && s.top.join() === '3,5'; })());
check(T('net: new actions are cleaned, cleanState refuses bad loop, dial and lever values'), H.cleanAction({ k: 'pull', v: 'x' }).v === 0 && H.cleanAction({ k: 'loop', v: 7 }).v === 0 && !H.cleanAction({ k: 'spot', v: 8 }) && !H.cleanAction({ k: 'daily', v: 2 }) && !H.cleanAction({ k: 'tune', v: 0 })
    && !H.cleanState(at(4, { la: 2, ls: 1 })) && !H.cleanState(at(5, { dial: [0, 0] })) && !H.cleanState(at(5, { lev: 32 })) && H.cleanState(at(5, { lt: [9, 0, 0, 0, 0], pw: 99, l2: 5 })).lt[0] === HALE.LEVER_HOLD && H.cleanState(at(5, { pw: 99 })).pw === HALE.POWER_T);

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
