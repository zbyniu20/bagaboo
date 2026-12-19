// Test własny Laboratorium potworów (core/mlablogic.js, core/huntlogic.js): katalog części, budżet, statystyki i zdolności na WSZYSTKICH kombinacjach
// części (4^6), domyślny potwór = dawne stałe Become the Monster, edytor (cyclePart, randomBuild), zapis (normalizeMlab, noteRound) i czyszczenie sieci.
// Uruchamiany przez levelpack.mjs (poziom 'monsterlab'), działa też osobno: cd tests && node modes/monsterlab.mjs
import fs from 'fs';
import path from 'path';
import { fileURLToPath, pathToFileURL } from 'url';
import { check, done } from '../lib.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const R = await import(pathToFileURL(path.join(ROOT, 'core/mlablogic.js')).href);
const H = await import(pathToFileURL(path.join(ROOT, 'core/huntlogic.js')).href);
const T = (s) => 'monsterlab: ' + s, M = R.MLAB;
const all = []; (function rec(p) { if (p.length === R.SLOTS.length) { all.push({ n: 'x', c: 0, p: p.slice() }); return; } for (let i = 0; i < R.PARTS[R.SLOTS[p.length]].length; i++) rec(p.concat([i])); })([]);
const legal = all.filter(b => R.costOf(b) <= M.BUDGET);

// ---------- katalog ----------
check(T('six slots, four parts each, unique ids per slot, names and costs 0-3'), R.SLOTS.length === 6 && R.SLOTS.every(k => R.PARTS[k].length === 4 && new Set(R.PARTS[k].map(q => q[0])).size === 4 && R.PARTS[k].every(q => q[1].length > 2 && q[1].length <= 14 && Number.isInteger(q[2]) && q[2] >= 0 && q[2] <= 3)));
check(T('the first part of every slot is free and has no stats (the default monster)'), R.SLOTS.every(k => R.PARTS[k][0][2] === 0 && Object.keys(R.PARTS[k][0][3]).length === 0));
check(T('every part pays for its gain: plus minus minus is never above its cost, and every part with a plus has a minus'), R.SLOTS.every(k => R.PARTS[k].every(q => { const v = Object.values(q[3]), net = v.reduce((a, b) => a + b, 0); return Object.keys(q[3]).every(n => R.STATS.includes(n)) && net <= q[2] && (!v.some(x => x > 0) || v.some(x => x < 0)); })));
check(T('palette of 8 dark colours'), R.COLORS.length === 8 && R.COLORS.every(c => /^#[0-9a-f]{6}$/.test(c)));

// ---------- statystyki i zdolności na wszystkich kombinacjach ----------
check(T('4096 builds checked, a fair share of them fits the budget'), all.length === 4096 && legal.length > 400 && legal.length < all.length);
check(T('every stat of every legal build stays within -3..+3'), legal.every(b => { const s = R.statsOf(b); return R.STATS.every(n => Number.isInteger(s[n]) && Math.abs(s[n]) <= M.CAP); }));
check(T('total gain of a legal build is at most the budget'), legal.every(b => { const s = R.statsOf(b); return R.STATS.reduce((a, n) => a + s[n], 0) <= M.BUDGET; }));
check(T('no legal build is +3 in everything (there is always a trade-off)'), legal.every(b => { const s = R.statsOf(b); return R.STATS.some(n => s[n] < M.CAP); }));
check(T('every stat can reach +3 and -3 inside the budget (each choice matters)'), R.STATS.every(n => legal.some(b => R.statsOf(b)[n] === M.CAP) && legal.some(b => R.statsOf(b)[n] <= -2)));
check(T('the default monster and no monster give exactly the old Become the Monster constants'), (() => {
    const a = R.abilities(R.defaultBuild(0)), z = R.abilities(null);
    return JSON.stringify(a) === JSON.stringify(z) && a.move === 1.15 && a.catchDist === 0.5 && a.botSpeed === 4.2 && a.botMax === 5.4 && a.botCatch === 1.0 && a.pulseEvery === H.HUNT.PULSE_EVERY && a.pulseLast === H.HUNT.PULSE_LAST_EVERY && a.pulseLen === H.HUNT.PULSE_LEN && a.fear === H.HUNT.FEAR_RANGE && a.heart === 12 && a.aura === 5;
})());
check(T('the base keeps the old monster constants (x1.15, catch 0.5, bot 4.2-5.4, bot catch 1.0) and levels/monster.js takes all of them from the build'), (() => { const src = fs.readFileSync(path.join(ROOT, 'levels/monster.js'), 'utf8'), B = R.BASE;
    return B.MOVE === 1.15 && B.CATCH === 0.5 && B.BOT_SPEED === 4.2 && B.BOT_MAX === 5.4 && B.BOT_CATCH === 1.0 && !/MONSTER_BOOST =|CATCH_DIST =|BOT_SPEED_MAX =/.test(src)
        && ['monsterBoost(S.ab.move, S.t)', 'S.ab.catchDist', 'S.ab.botSpeed * PACE', 'S.ab.botMax * PACE', '< S.ab.botCatch', 'alive.length, S.ab)', ', S.ab.fear)', '/ S.ab.heart', '? S.ab.aura : 0'].every(x => src.includes(x)); })());
check(T('monster: the host cleans the reported builds and guests clean the broadcast one; my build gets the round stats'), (() => { const src = fs.readFileSync(path.join(ROOT, 'levels/monster.js'), 'utf8');
    return /msg\.k === 'mb' \? MLB\.cleanBuild\(msg\.b\)/.test(src) && /st\.lvl === 'monster'\) S\.builds\[from\] = b/.test(src) && /setBuild\(msg\.ph === 'play' \|\| msg\.ph === 'results' \? MLB\.cleanBuild\(msg\.mb\)/.test(src) && /patchMlab\(MLB\.noteRound\(/.test(src) && /unlockAchievement\('mlab_win'\)/.test(src) && /dropLab\(\)/.test(src); })());
check(T('network: the monster look carries the build into the avatar look and frees its parts'), (() => { const n = fs.readFileSync(path.join(ROOT, 'core/network.js'), 'utf8');
    return /setMonsterLook\(id, on, build\) \{ if \(on\) monsterLook\.set\(id, build \|\| null\)/.test(n) && /mlab: monsterLook\.get\(id\)/.test(n) && /remoteAvatars\[id\]\.extras\.dispose\(\)/.test(n); })());
check(T('ability ranges over all legal builds stay sane (speed 0.89-1.11, catch 0.35-0.65 m, pulse every 16-28 s and 1.7-3.3 s long, fear 5-11 m)'), legal.every(b => { const a = R.abilities(b), sp = a.move / 1.15; return sp >= 0.89 && sp <= 1.11 && a.catchDist >= 0.349 && a.catchDist <= 0.651 && a.botCatch >= 0.69 && a.botCatch <= 1.31 && a.pulseEvery >= 16 && a.pulseEvery <= 28 && a.pulseLast >= 7 && a.pulseLast <= 13 && a.pulseLen >= 1.74 && a.pulseLen <= 3.26 && a.pulseLen < a.pulseLast - 1 && a.fear >= 5 && a.fear <= 11 && a.heart > 0 && a.aura >= 0; }));
check(T('pulse: no monster = old timing; a sniffer smells more often and longer, a dull nose less often'), (() => {
    const p0 = [], pd = [], ps = [], pn = [], sn = R.abilities({ n: 'a', c: 0, p: [1, 3, 0, 0, 0, 0] }), dn = R.abilities({ n: 'a', c: 0, p: [3, 2, 0, 0, 0, 0] });
    for (let t = 0; t < 120; t += 0.1) { p0.push(H.pulseAt(t, 3).active); pd.push(H.pulseAt(t, 3, R.abilities(null)).active); ps.push(H.pulseAt(t, 3, sn).active); pn.push(H.pulseAt(t, 3, dn).active); }
    const cnt = (a) => a.filter(Boolean).length; return p0.join() === pd.join() && sn.pulseEvery < 22 && dn.pulseEvery > 22 && cnt(ps) > cnt(p0) && cnt(pn) < cnt(p0);
})());
check(T('fear: default range is the old one, a stealthy monster is felt closer'), H.fearLevel(5) === H.fearLevel(5, 8) && H.fearLevel(6, 6) === 0 && H.fearLevel(6) > 0 && H.fearLevel(3, 'x') === H.fearLevel(3));

// ---------- edytor ----------
check(T('cycling a part goes round the slot and skips parts that break the budget'), (() => {
    let b = R.defaultBuild(0); const seen = []; for (let i = 0; i < 4; i++) { const r = R.cyclePart(b, 'head', 1); b = r.b; seen.push(b.p[0]); }
    if (seen.join() !== '1,2,3,0') return false;
    let rich = { n: 'a', c: 0, p: [1, 0, 3, 1, 0, 0] };   // 3 + 3 + 3 = 9: w gnieździe nóg mieści się tylko Crawler (1)
    const r1 = R.cyclePart(rich, 'legs', 1); return R.costOf(rich) === 9 && r1.b.p[4] === 3 && R.costOf(r1.b) <= M.BUDGET && R.cyclePart(rich, 'legs', -1).b.p[4] === 3 && !R.cyclePart(rich, 'bogus', 1).ok;
})());
check(T('random builds always fit the budget'), (() => { let s = 7; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647; for (let i = 0; i < 500; i++) { const b = R.randomBuild(rnd, 'R'); if (!R.cleanBuild(b)) return false; } return true; })());

// ---------- zapis ----------
check(T('save: junk becomes three default monsters, slot 0, zero counts'), [null, 5, 'x', [], { slots: 'x', cur: 9, r: -1 }].every(x => { const s = R.normalizeMlab(x); return s.slots.length === 3 && s.slots.every((b, i) => b.n === 'Monster ' + (i + 1) && R.costOf(b) === 0) && s.cur === 0 && s.r === 0 && s.c === 0 && s.w === 0 && s.v === 1; }));
check(T('save: good monsters are kept, over-budget or broken ones fall back to the default'), (() => {
    const good = { n: 'Gnasher', c: 3, p: [1, 1, 1, 0, 0, 0] }, rich = { n: 'Cheat', c: 0, p: [1, 1, 1, 1, 1, 2] };
    const s = R.normalizeMlab({ slots: [good, rich, { n: 'x', c: 99, p: [0, 0, 0, 0, 0, 0] }], cur: 1, r: 5, c: 9, w: 7 });
    return s.slots[0].n === 'Gnasher' && s.slots[0].p.join() === '1,1,1,0,0,0' && s.slots[1].n === 'Monster 2' && s.slots[2].n === 'Monster 3' && s.cur === 1 && s.r === 5 && s.c === 9 && s.w === 5;
})());
check(T('save: rounds, catches and wins count up and stay consistent'), (() => { let s = R.normalizeMlab(null); s = R.noteRound(s, 3, true); s = R.noteRound(s, 0, false); s = R.noteRound(s, -1, true); s = R.noteRound(s, 1.5, true); return s.r === 2 && s.c === 3 && s.w === 1; })());

// ---------- sieć ----------
check(T('names: only safe characters, at most 16, empty becomes Monster'), R.cleanName('<b>Big  Bad</b>!!') === 'bBig Badb' && R.cleanName('x'.repeat(40)).length === 16 && R.cleanName(5) === '' && R.cleanBuild({ n: '<<>>', c: 0, p: [0, 0, 0, 0, 0, 0] }).n === 'Monster');
check(T('build: wrong part, colour, length or an over-budget monster is refused'), [null, { c: 0, p: [0, 0, 0, 0, 0] }, { c: 0, p: [0, 0, 0, 0, 0, 4] }, { c: 8, p: [0, 0, 0, 0, 0, 0] }, { c: 0, p: [0, 0, 0, 0, 0, 1.5] }, { c: 0, p: [1, 1, 1, 1, 1, 2] }, { c: 0, p: 'x' }].every(x => R.cleanBuild(x) === null));
check(T('build: a clean copy without extra fields'), (() => { const raw = { n: 'Ok', c: 2, p: [3, 0, 0, 0, 3, 0], hack: 1 }, b = R.cleanBuild(raw); raw.p[0] = 0; return b && b.p[0] === 3 && !('hack' in b) && b.c === 2; })());
check(T('board: bad ids and bad builds drop out, counts are cleaned, at most 16 entries'), (() => {
    const raw = { p1: { b: { n: 'A', c: 1, p: [1, 0, 0, 0, 0, 0] }, r: 4, c: 2, w: 9 }, 'bad id!': { b: { n: 'B', c: 0, p: [0, 0, 0, 0, 0, 0] } }, p2: { b: { c: 0, p: [1, 1, 1, 1, 1, 2] } }, p3: 7 };
    for (let i = 0; i < 30; i++) raw['q' + i] = { b: { n: 'Q', c: 0, p: [0, 0, 0, 0, 0, 0] } };
    const o = R.cleanBoard(raw); return o.p1 && o.p1.r === 4 && o.p1.w === 4 && !o['bad id!'] && !o.p2 && !o.p3 && Object.keys(o).length === 16 && Object.keys(R.cleanBoard(null)).length === 0;
})());
check(T('guest entry: a clean build with counts, junk refused'), R.cleanEntry({ b: { n: 'Z', c: 0, p: [0, 0, 0, 0, 0, 0] }, r: 2 }).r === 2 && R.cleanEntry({ b: null }) === null && R.cleanEntry('x') === null);

// ---------- komora testów ----------
const runCh = (b, seed) => { let s = seed; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647, ab = R.abilities(b), st = R.newChamber(R.CHAMBER, rnd); let n = 0; while (!st.done && n < 5000) { R.chamberStep(st, ab, 0.05, H.pulseAt(st.t, R.CH.DUMMIES - st.caught, ab).active); n++; } return st; };
const avg = (b) => [1, 2, 3, 4, 5, 6].reduce((a, k) => a + runCh(b, k * 7919).t, 0) / 6;
check(T('chamber: the monster and dummies stay inside the glass box and the test always ends'), (() => { for (const b of [null, legal[17], legal[300], legal[legal.length - 1]]) { let s = 3; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647, ab = R.abilities(b), st = R.newChamber(R.CHAMBER, rnd), C = R.CHAMBER, inb = (p) => p.x > C.x0 && p.x < C.x1 && p.z > C.z0 && p.z < C.z1; let n = 0; while (!st.done && n < 2000) { R.chamberStep(st, ab, 0.05, false); if (!inb(st.mon) || !st.dum.every(inb)) return false; n++; } if (!st.done || st.t > R.CH.MAX + 0.1) return false; } return true; })());
check(T('chamber: a faster monster catches the dummies sooner than a slow one'), (() => { const fast = R.cleanBuild({ n: 'f', c: 0, p: [2, 0, 2, 3, 2, 0] }), slow = R.cleanBuild({ n: 's', c: 0, p: [0, 0, 3, 2, 3, 3] }); return R.statsOf(fast).speed === 3 && R.statsOf(slow).speed === -3 && avg(fast) < avg(null) && avg(null) < avg(slow); })());
check(T('chamber: dummies only run once the monster is within its fear range'), (() => { const st = R.newChamber(R.CHAMBER, () => 0.5), q = st.dum[0], x0 = q.x, z0 = q.z, far = { botSpeed: 0, botCatch: 0.1, fear: 0.5 }; R.chamberStep(st, far, 0.1, false); const walk = Math.hypot(q.x - x0, q.z - z0); const st2 = R.newChamber(R.CHAMBER, () => 0.5), q2 = st2.dum[0], a = q2.x, b2 = q2.z; R.chamberStep(st2, { botSpeed: 0, botCatch: 0.1, fear: 50 }, 0.1, false); return walk < 0.1 && Math.hypot(q2.x - a, q2.z - b2) > 0.3; })());
check(T('chamber: one catch per step, done after three, nothing after done'), (() => { const st = runCh(null, 11); return st.done && st.caught === 3 && R.chamberStep(st, R.abilities(null), 0.05, false) === -1 && st.dum.every(q => q.c); })());
check(T('the LAB door is on the east wall of the vote lobby, the arrival is in front of it, the names are safe'), R.LAB_DOOR.x > 13.5 && R.LAB_DOOR.x < 14 && Math.abs(R.ARRIVAL_FROM_LAB[2] - R.LAB_DOOR.z) < 0.01 && R.ARRIVAL_FROM_LAB[0] < R.LAB_DOOR.x - 1 && R.NAMES.every(n => R.cleanName(n) === n));
done('monsterlab');
