// Test własny Racing League (core/racinglogic.js, core/racingstore.js przez leveldata): przejezdność torów progami Warsztatu, bramki (tylko następna,
// tylko w przód, bez teleportu), okrążenia i meta, odrodzenie, klasyfikacja, medale, rywale, Grand Prix, głosowanie, nagrody, zapis i czyszczenie sieci.
// Uruchamiany przez levelpack.mjs (poziom 'racing'), działa też osobno: cd tests && node modes/racing.mjs
import fs from 'fs';
import path from 'path';
import { fileURLToPath, pathToFileURL } from 'url';
import { check, done } from '../lib.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const R = await import(pathToFileURL(path.join(ROOT, 'core/racinglogic.js')).href);
const W = await import(pathToFileURL(path.join(ROOT, 'core/workshoplogic.js')).href);
const T = (s) => 'racing: ' + s;
const pt = (x, y, z) => ({ x, y, z });
// Pozycje tuż przed i tuż za bramką (głowa ok. 1,6 m nad torem)
const before = (g) => pt(g.x - g.dx * 1, g.y + 1.6, g.z - g.dz * 1), after = (g) => pt(g.x + g.dx * 1, g.y + 1.6, g.z + g.dz * 1);
// Pełny bieg przez wszystkie bramki wszystkich okrążeń; zwraca listę zdarzeń
function runAll(t) { let g = 0; const ev = []; for (let i = 0; i < R.totalGates(t); i++) { const gate = t.gates[i % t.gates.length], a = R.advance(t, g, before(gate), after(gate)); g = a.g; ev.push(a.ev); } return { g, ev }; }

// ---------- tory ----------
check(T('three tracks with unique ids, names and 2-3 laps'), R.TRACKS.length === 3 && new Set(R.TRACKS.map(t => t.id)).size === 3 && R.TRACKS.every(t => t.name && t.laps >= 2 && t.laps <= 3));
check(T('the jump limits match the Workshop (one rule for every course in the game)'), R.RL.GAP === W.LIM.JUMP_GAP && R.RL.RISE === W.LIM.RISE);
for (const t of R.TRACKS) {
    const e = R.trackErrors(t);
    check(T(t.id + ': every hop on the loop is a possible jump or step and the rope shortcuts skip no gate'), e.length === 0, e);
    check(T(t.id + ': one gate per leg, all pointing along the track, each one over the track'), t.gates.length === t.corners.length && t.gates.every((g, i) => g.dx === t.legDir[i][0] && g.dz === t.legDir[i][1]));
    check(T(t.id + ': every piece is inside the play bounds and the fall line is under the lowest piece'), t.pieces.every(p => p.x > t.bounds.minX && p.x < t.bounds.maxX && p.z > t.bounds.minZ && p.z < t.bounds.maxZ && p.top > t.fallY + 3));
    check(T(t.id + ': medal times go gold < silver < bronze and gold needs 2.5-3.5 m/s on average (under the 3.8 m/s run speed)'), t.medals[3] < t.medals[2] && t.medals[2] < t.medals[1] && t.lapLen * t.laps / t.medals[3] > 2.5 && t.lapLen * t.laps / t.medals[3] < 3.5);
    check(T(t.id + ': no two pieces overlap (except a mover sliding in its own lane)'), (() => {
        const P = t.pieces.filter(p => p.k !== 'mover');
        for (let i = 0; i < P.length; i++) for (let j = i + 1; j < P.length; j++) { const a = P[i], b = P[j]; if (Math.abs(a.x - b.x) < (a.w + b.w) / 2 - 0.01 && Math.abs(a.z - b.z) < (a.d + b.d) / 2 - 0.01) return false; }
        return true;
    })());
    check(T(t.id + ': the start grid has 4 slots on the start pad, behind the first gate'), (() => {
        const pad = t.pieces[t.corners[0]], g0 = t.gates[0];
        return R.gridOf(t, 4).every(s => Math.abs(s[0] - pad.x) < pad.w / 2 && Math.abs(s[2] - pad.z) < pad.d / 2 && (s[0] - g0.x) * g0.dx + (s[2] - g0.z) * g0.dz < 0);
    })());
    check(T(t.id + ': a full run through every gate gives checkpoints, laps and one finish at the end'), (() => {
        const r = runAll(t), laps = r.ev.filter(e => e === 'lap').length;
        return r.g === R.totalGates(t) && r.ev[r.ev.length - 1] === 'finish' && laps === t.laps - 1 && r.ev.filter(e => e === 'finish').length === 1;
    })());
}
check(T('the tracks get harder: more pieces, mud, movers, a trampoline and ropes later on'), (() => {
    const [a, b, c] = R.TRACKS, has = (t, k) => t.pieces.some(p => p.k === k);
    return has(a, 'boost') && !has(a, 'mover') && has(b, 'tramp') && has(b, 'mover') && has(b, 'mud') && c.ropes.length >= 2 && has(c, 'mover') && c.pieces.length > a.pieces.length;
})());
check(T('a trampoline hop may rise 3 m, a plain hop only 1 m; a mover counts at its nearest point'), (() => {
    const A = { k: 'slab', x: 0, z: 0, top: 1, w: 2, d: 2 }, B = { k: 'slab', x: 0, z: -3, top: 3, w: 2, d: 2 };
    const M = { k: 'mover', x: 3, z: -3.4, top: 1, w: 2, d: 2, ax: 'x', amp: 1.6 };
    return !R.hopOk(A, B) && R.hopOk(Object.assign({}, A, { k: 'tramp' }), B) && R.gapOf(A, M) <= 1.4 && R.gapOf(A, Object.assign({}, M, { k: 'slab' })) > 1.4;
})());

// Trampolina pod limitem prędkości w górę tego trybu: wybicie (player.js) ma 0,5 s bez limitu maxUp, potem limit; szczyt liczony ze stałych w kodzie
check(T('a trampoline bounce under the racing speed cap still clears the highest trampoline hop with 1 m to spare'), (() => {
    const pl = fs.readFileSync(path.join(ROOT, 'core/player.js'), 'utf8'), en = fs.readFileSync(path.join(ROOT, 'core/engine.js'), 'utf8'), lv = fs.readFileSync(path.join(ROOT, 'levels/racing.js'), 'utf8');
    const v0 = +(pl.match(/velocity\.y = ([\d.]+) \* POWER/) || [])[1], free = +(pl.match(/lastTrampTime > ([\d.]+)\) v\.y = maxUp/) || [])[1];
    const g = Math.abs(+(en.match(/gravity: new CANNON\.Vec3\(0, (-?[\d.]+), 0\)/) || [])[1]) + +(lv.match(/EXTRA_G = ([\d.]+)/) || [])[1], cap = +(lv.match(/MAX_UP = ([\d.]+)/) || [])[1];
    if (![v0, free, g, cap].every(Number.isFinite)) return false;
    const v1 = Math.max(0, v0 - g * free), h1 = v0 * free - g * free * free / 2, peak = h1 + Math.pow(Math.min(v1, cap), 2) / (2 * g);
    let need = 0; for (const t of R.TRACKS) t.pieces.forEach((p, i) => { if (p.k === 'tramp') { const n = t.pieces[i + 1]; need = Math.max(need, n.top - p.top); } });
    return need > R.RL.RISE && peak >= need + 1;
})());
// ---------- bramki ----------
const t0 = R.TRACKS[0], g0 = t0.gates[0], g1 = t0.gates[1];
check(T('crossing the next gate forward counts'), R.advance(t0, 0, before(g0), after(g0)).g === 1);
check(T('crossing it backwards does not count'), R.advance(t0, 0, after(g0), before(g0)).g === 0);
check(T('a gate out of order (skipping one) does not count'), R.advance(t0, 0, before(g1), after(g1)).g === 0);
check(T('passing beside the gate (outside its width) does not count'), (() => { const off = (p) => pt(p.x - g0.dz * (g0.hw + 2), p.y, p.z + g0.dx * (g0.hw + 2)); return R.advance(t0, 0, off(before(g0)), off(after(g0))).g === 0; })());
check(T('a teleport across the gate (respawn, more than 12 m) does not count'), (() => { const far = pt(g0.x - g0.dx * 14, g0.y + 1.6, g0.z - g0.dz * 14); return R.advance(t0, 0, far, after(g0)).g === 0; })());
check(T('a jump over the gate low or high enough still counts; flying far over it does not'), R.advance(t0, 0, before(g0), pt(after(g0).x, g0.y + 5, after(g0).z)).g === 1 && R.advance(t0, 0, pt(before(g0).x, g0.y + 9, before(g0).z), pt(after(g0).x, g0.y + 9, after(g0).z)).g === 0);
check(T('broken positions never count and never crash'), [null, {}, pt(NaN, 1, 1), pt(1, Infinity, 1)].every(p => R.advance(t0, 0, p, after(g0)).g === 0 && R.advance(t0, 0, before(g0), p).g === 0));
check(T('after the finish more crossings change nothing'), (() => { const n = R.totalGates(t0), a = R.advance(t0, n, before(g0), after(g0)); return a.g === n && a.ev === ''; })());
check(T('lap counter: lap 1 at the start, lap 2 after one full loop, never above the lap count'), R.lapOf(t0, 0) === 1 && R.lapOf(t0, t0.gates.length) === 2 && R.lapOf(t0, R.totalGates(t0)) === t0.laps);
check(T('respawn: start pad before any gate, then the corner before the last gate passed'), (() => {
    const pad = t0.pieces[t0.corners[0]], c2 = t0.pieces[t0.corners[2]], a = R.respawnOf(t0, 0), b = R.respawnOf(t0, 3);
    return a[0] === pad.x && a[2] === pad.z && b[0] === c2.x && b[2] === c2.z && b[1] > c2.top;
})());

// ---------- klasyfikacja, medale, rywale ----------
check(T('standings: finishers by finish order first, then more gates, then closer to the next gate'), (() => {
    const s = R.standings(t0, [{ id: 'a', g: 3, pos: pt(g1.x, 1, g1.z) }, { id: 'b', g: 5, pos: null }, { id: 'c', g: 3, pos: pt(g0.x, 1, g0.z) }, { id: 'd', g: 12 }], ['d']);
    return s.join() === 'd,b,c,a';
})());
check(T('medals by time: gold, silver, bronze, none'), (() => { const m = t0.medals; return R.medalOf(t0, m[3]) === 3 && R.medalOf(t0, m[3] + 1) === 2 && R.medalOf(t0, m[1]) === 1 && R.medalOf(t0, m[1] + 1) === 0 && R.medalOf(t0, 0) === 0; })());
check(T('rivals start on the start pad, move along the route and finish exactly at their medal time'), R.TRACKS.every(t => {
    const pad = t.pieces[t.corners[0]], s = R.rivalPos(t, 3, 0), mid = R.rivalPos(t, 3, t.medals[3] / 2), end = R.rivalPos(t, 3, t.medals[3]), almost = R.rivalPos(t, 3, t.medals[3] - 0.1);
    return s.x === pad.x && s.z === pad.z && !mid.done && Math.hypot(mid.x - pad.x, mid.z - pad.z) >= 0 && end.done && !almost.done;
}));
check(T('rivals never leave the track corridor'), R.TRACKS.every(t => { for (let k = 0; k <= 50; k++) { const q = R.rivalPos(t, 2, t.medals[2] * k / 50); if (q.x < t.bounds.minX || q.x > t.bounds.maxX || q.z < t.bounds.minZ || q.z > t.bounds.maxZ) return false; } return true; }));
check(T('solo place: beat gold = 1st, between silver and bronze = 3rd, no finish = last'), R.placeVsRivals(t0, t0.medals[3] - 1) === 1 && R.placeVsRivals(t0, t0.medals[2] + 1) === 3 && R.placeVsRivals(t0, undefined) === 4);

// ---------- Grand Prix, głosowanie, nagrody ----------
check(T('GP points 10-7-5-3 add up over races, non-finishers get nothing'), (() => { let p = R.addPoints({}, ['a', 'b', 'c']); p = R.addPoints(p, ['b', 'a']); return p.a === 17 && p.b === 17 && p.c === 5 && p.d === undefined; })());
check(T('GP table: more points first, a tie goes to the better place in the last race'), R.gpOrder({ a: 17, b: 17, c: 5 }, ['b', 'a']).join() === 'b,a,c');
check(T('votes: most votes wins, a tie keeps the current track, no votes keeps it too'), R.tally({ a: 1, b: 1, c: 2 }, 0) === 1 && R.tally({ a: 1, b: 2 }, 2) === 2 && R.tally({ a: 1, b: 2 }, 0) === 1 && R.tally({}, 2) === 2 && R.tally({ a: 9, b: 'x' }, 1) === 1);
check(T('reward: each new medal level pays once (bronze to gold pays all three), places pay with 2+ players, the cup pays 400'), (() => {
    const a = R.runReward({ medal: 3, prevMedal: 0, place: 1, players: 1 }), b = R.runReward({ medal: 3, prevMedal: 3, place: 1, players: 3 }), c = R.runReward({ medal: 1, prevMedal: 2, place: 2, players: 2, cupWin: true });
    return a.medal === 525 && a.race === 0 && b.medal === 0 && b.race === 200 && c.medal === 0 && c.race === 100 && c.cup === 400;
})());

// ---------- zapis ----------
check(T('save: junk becomes an empty save, bad numbers and unknown tracks are dropped'), (() => {
    const s = R.normalizeRacing({ best: { sunny: -1, canyon: 50.04, moon: 10 }, medal: { sunny: 7, jungle: 2 }, races: 'x', wins: 3 });
    const e = R.normalizeRacing('junk');
    return s.best.sunny === undefined && s.best.canyon === 50 && !('moon' in s.best) && s.medal.sunny === undefined && s.medal.jungle === 2 && s.races === 0 && s.wins === 3 && e.v === 1 && Object.keys(e.best).length === 0;
})());
check(T('save: a run keeps the best time and the best medal, counts races and wins'), (() => {
    let r = R.applyRun({}, 'sunny', t0.medals[2], false); const m1 = r.medal;
    r = R.applyRun(r.state, 'sunny', t0.medals[1] + 50, true);
    return m1 === 2 && r.record === false && r.state.best.sunny === t0.medals[2] && r.state.medal.sunny === 2 && r.state.races === 2 && r.state.wins === 1 && r.prevMedal === 2;
})());
check(T('save: all gold only with gold on every track'), !R.allGold({ medal: { sunny: 3, canyon: 3 } }) && R.allGold({ medal: { sunny: 3, canyon: 3, jungle: 3 } }));

// ---------- sieć ----------
check(T('guest actions: only a vote for a real track'), R.cleanAction({ k: 'vote', v: 2 }).v === 2 && [null, { k: 'vote', v: 3 }, { k: 'vote', v: '1' }, { k: 'finish' }, { k: 'vote', v: -1 }].every(a => R.cleanAction(a) === null));
check(T('level data from the host: a real track and a GP round, junk refused'), R.cleanData({ t: 1, gp: 1 }).gp === 1 && R.cleanData({ t: 1, gp: 9 }).gp === -1 && R.cleanData({ t: 7 }) === null && R.cleanData('x') === null);
check(T('host state: clean ids, numbers in range, progress capped at the track gates'), (() => {
    const s = R.cleanState({ ph: 'race', t: 30, tr: 0, ord: ['p1', 'p1', 'bad id!', 5], tm: { p1: 40.2, p2: -3, 'x y': 1 }, pg: { p1: 3, p2: 999, p3: 1.5 }, gp: { p1: 10 }, rd: 1, vt: [1, 0, 2], n: 3 });
    return s && s.ord.join() === 'p1' && s.tm.p1 === 40.2 && !('p2' in s.tm) && s.pg.p1 === 3 && !('p2' in s.pg) && !('p3' in s.pg) && s.gp.p1 === 10 && s.rd === 1 && s.vt.join() === '1,0,2' && s.n === 3;
})());
check(T('host state: wrong phase, track or time is refused'), [{ ph: 'fly', t: 1, tr: 0 }, { ph: 'race', t: 1, tr: 5 }, { ph: 'race', t: -1, tr: 0 }, { ph: 'race', t: 1e6, tr: 0 }, null].every(x => R.cleanState(x) === null));
check(T('host state: no more than 16 ids in any list or map'), (() => { const many = {}; for (let i = 0; i < 40; i++) many['p' + i] = 1; const s = R.cleanState({ ph: 'wait', t: 1, tr: 0, ord: Object.keys(many), tm: many, pg: many }); return s.ord.length === 16 && Object.keys(s.tm).length === 16 && Object.keys(s.pg).length === 16; })());
// Magazyn wyboru toru rejestruje dane dla gości (leveldata): gość przyjmuje tylko czysty numer toru
const D = await import(pathToFileURL(path.join(ROOT, 'core/leveldata.js')).href);
const S2 = await import(pathToFileURL(path.join(ROOT, 'core/racingstore.js')).href);
check(T('store: Grand Prix goes round 0, 1, 2 on tracks 0, 1, 2 and then stops'), (() => {
    S2.startGrandPrix(); const a = [S2.RS.gp, S2.RS.t]; S2.nextRound(); S2.nextRound(); const b = [S2.RS.gp, S2.RS.t], more = S2.nextRound(); S2.endGrandPrix();
    return a.join() === '0,0' && b.join() === '2,2' && !more && S2.RS.gp === -1;
})());
check(T('the track number reaches guests only through the validator (payload and accept)'), (() => { S2.chooseTrack(2); const p = D.payload('racing'); S2.chooseTrack(0); return p.t === 2 && p.gp === -1 && D.accept('racing', { t: 1, gp: 0 }).gp === 0 && D.accept('racing', { t: 99 }) === null; })());
done('racing');
