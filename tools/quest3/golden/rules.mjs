// Dane porównawcze reguł: wejścia i wyniki z ORYGINALNYCH modułów JS. Użycie: node tools/quest3/golden/rules.mjs <plik wyjściowy>
import { register } from 'node:module';
import { readFileSync, writeFileSync } from 'node:fs';
register('./stub-hooks.mjs', import.meta.url);
globalThis.localStorage = { getItem: () => null, setItem: () => {} };
const core = (f) => import('../../../core/' + f + '.js'), src = (f) => readFileSync(new URL('../../../' + f, import.meta.url), 'utf8');
const T = await core('textures'), G = await core('gridmaze'), W = await core('workshoplogic'), M = await core('mutators'), MG = await core('minigames'), SI = await core('silencelogic'), ME = await core('memorylogic'), SE = await core('secretlogic'), CL = await core('climblogic'), Z = await core('ziplogic'), SL = await core('slidelogic'), VL = await core('vehiclelogic'), BL = await core('bodylogic');
const out = {}, R = T.mkRng(20261223);

out.rng = [0, 1, 12345, 4294967295].map(seed => { const r = T.mkRng(seed); return { seed, v: Array.from({ length: 12 }, () => r()) }; });

// generate() z levels/maze.js nie jest eksportowane: wycinamy jego kod ze źródła
const mz = src('levels/maze.js'), from = mz.indexOf('function generate('), to = mz.indexOf('// ---------- BUDOWA');
const maze = new Function('T', 'N', 'CELL', 'HALF', 'START_I', 'START_NODE', 'END_NODE', mz.slice(from, to) + '; return { generate, bfs };')(T, 25, 4, 50, 12, 625, 626);
out.maze = [1, 7, 99999, 123456789, 999999999].map(seed => {
    const m = maze.generate(seed), b = maze.bfs(m, 625), path = []; for (let n = 626; n >= 0; n = b.prev[n]) path.push(n);
    return { seed, h: m.hW.map(r => r.map(Number).join('')).join('/'), v: m.vW.map(r => r.map(Number).join('')).join('/'), path: path.reverse(), far: Math.max(...b.dist) };
});
// Pościg z levels/maze.js: prawdziwa funkcja chase, gracz idzie drogą do wyjścia wolniej niż manekin, potem stoi
const cf = mz.indexOf('function chase('), ce = mz.indexOf('// Bliźniak (tylko Nightmare)'), NODES = 'START_NODE = 625, END_NODE = 626', PC = (await core('config')).PACE;
out.mazeChase = [[7, 1], [99999, 1.25], [123456789, .8]].map(([seed, df]) => {
    const M0 = maze.generate(seed), S0 = { M: M0, df: { speed: df }, playerNode: -1, dist: null }, q = { x: 0, z: 52.6, yaw: Math.PI / 2, target: null, group: { position: { set() {} }, rotation: { set() {} } }, head: { rotation: { y: 0 } }, aura: {} };
    const chase = new Function('S', 'N', 'CELL', 'HALF', 'START_I', 'SPEED_START', 'SPEED_MAX', 'SPEED_RAMP', 'T', 'const ' + NODES + ';' + mz.slice(from, to) + mz.slice(cf, ce) + '; return { chase, nodeCenter };')(S0, 25, 4, 50, 12, 3 * PC, 5 * PC, 90, T);
    const b = maze.bfs(M0, 625), path = []; for (let n = 626; n >= 0; n = b.prev[n]) path.push(n); path.reverse();
    const way = path.slice(0, 40).map(chase.nodeCenter), p = { x: way[0][0], z: way[0][1] }, at = []; let k = 1, ct = 0;
    for (let f = 0; f < 2400; f++) {
        const dt = f % 7 ? 1 / 72 : 1 / 45; ct += dt; let go = 2.4 * dt; while (go > 0 && k < way.length) { const dx = way[k][0] - p.x, dz = way[k][1] - p.z, d = Math.hypot(dx, dz); if (d <= go) { p.x = way[k][0]; p.z = way[k][1]; go -= d; k++; } else { p.x += dx / d * go; p.z += dz / d * go; go = 0; } }
        chase.chase(dt, ct, p, q, S0, ct); if (f % 60 === 0) at.push([q.x, q.z, q.yaw]);
    }
    return { seed, df, at };
});
out.grid = [[9, 4, 11, 6], [11, 3.5, 777, 10], [7, 5, 42, 0]].map(([N, P, seed, loops]) => {
    const g = G.createGridMaze({ N, P, WT: 0.4, H: 4, seed, loops }), dm = g.distMap([0, 0]), links = [];
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) links.push((g.link(i, j, 1, 0) ? 1 : 0) + (g.link(i, j, 0, 1) ? 2 : 0));
    return { N, P, seed, loops, links: links.join(''), dist: [...Array(N * N).keys()].map(k => dm.get(k)), path: g.bfs([0, 0], [N - 1, N - 1]), dead: g.pickDeadEnds(4, [0, 0], [[0, 0]], 4) };
});

const maps = [W.demoMap(), W.emptyMap(), { v: 1, n: 'Żółw <b>!', b: [[0, 0, 0, 2, 2, 1], [3, 0, 1, 2, 2, 1], [6, 1, 1, 1, 1, 2]], s: [0, 0], f: [6, 1] }, { v: 1, n: 'same', b: [[0, 0, 0, 2, 2, 1], [2, 0, 0, 2, 2, 1]], s: [0, 0], f: [0, 0] }, { v: 1, n: 'bad', b: [[0, 0, 0, 9, 2, 1], [18, 18, 0, 4, 1, 1], [1, 2, 3]], s: [0, 0], f: [30, 1] }, { v: 1, n: 'float', b: [[0.5, 0, 0, 2, 2, 1], [2, 0, 0, 2, 2, 1]], s: null, f: [2, 0] }];
for (let k = 0; k < 60; k++) { const b = []; const n = 2 + ((R() * 14) | 0); for (let i = 0; i < n; i++) b.push([(R() * 15) | 0, (R() * 15) | 0, (R() * 4) | 0, 1 + ((R() * 6) | 0), 1 + ((R() * 6) | 0), 1 + ((R() * 3) | 0)]); const at = (q) => [q[0], q[1]]; maps.push({ v: 1, n: 'r' + k, b, s: at(b[0]), f: at(b[n - 1]) }); }
const cases = maps.map(m => W.encodeMap(m)).concat(['', '!!', 'abc', 'bm90IGpzb24', W.encodeMap({ n: 'x', b: 5 })]);
out.workshop = cases.map(code => { const d = W.decodeMap(code), r = d.map && W.route(d.map); return { code, errors: d.errors, back: d.map ? W.encodeMap(d.map) : null, hops: r ? r.hops : -1, length: r ? r.length : -1, par: d.map ? W.parOf(d.map) : -1 }; });

out.moods = Array.from({ length: 40 }, (_, i) => { const r = (i + 0.5) / 40; return [r, M.rollMood(() => r).id]; });
out.visits = ['hospital', 'maze', 'metro', 'lobby'].flatMap(l => [false, true].flatMap(d => M.MUT_ORDER.map(id => { M.setMutatorChoice(l, id); const v = M.beginRun(l, d, () => 0.9); return { l, d, id, mut: v.mutator ? v.mutator.id : null, mood: v.mood.id, f: ['events', 'whisper', 'hear', 'hemi', 'fog'].map(M.mutFactor) }; })));

const near = (c, s) => c + (R() - 0.5) * s;
out.hoop = Array.from({ length: 200 }, () => { const a = { x: near(-14.35, 1), y: near(3.2, 0.5), z: near(10.9, 1) }, b = { x: near(-14.35, 1), y: near(2.9, 0.5), z: near(10.9, 1) }; return [a.x, a.y, a.z, b.x, b.y, b.z, MG.hoopScored(a, b) ? 1 : 0]; });
out.target = Array.from({ length: 200 }, () => { const a = { x: near(-14.5, 0.2), y: near(1.9, 1.2), z: near(9.35, 1.2) }, b = { x: near(-14.65, 0.1), y: near(1.9, 1.2), z: near(9.35, 1.2) }; return [a.x, a.y, a.z, b.x, b.y, b.z, MG.targetPoints(a, b)]; });
{ let s = MG.newMinigames(); out.hoopSeries = [1, 5, 19, 40, 41, 56, 71.5].map(t => { s = MG.addHoop(s, t); return [t, s.hoops, s.streak, s.bestStreak]; }); }

out.silence = [0.05, 0.02].map(base => { const st = SI.newSilence(), rnd = T.mkRng(5), steps = []; for (let i = 0; i < 1800; i++) { const t = i * 0.1, a = t > 90 && t < 100 ? 0.6 : t > 140 ? 0.4 : base, r = SI.silenceStep(st, 0.1, a, i % 400 === 399, t < 160, rnd); if (r.event || i % 50 === 0) steps.push([i, r.gain, r.event]); } return { base, steps }; });
out.memory = ['easy', 'normal', 'nightmare'].map(diff => { const rnd = T.mkRng(9), m = ME.newMemory(rnd, diff), ev = []; for (let i = 0; i < 6000; i++) { const p = i % 700, spot = p < 60 ? 3 : p > 200 && p < 260 ? 1 : p > 400 && p < 430 ? 7 : null; ME.hideStep(m, 0.1, spot); const c = ME.checkTick(m, 0.1, spot === null, diff, rnd); if (c !== null) ev.push([i, c]); } return { diff, ev, visits: m.visits, fav: ME.favorite(m) }; });
{ let st = SE.normalizeSecrets(null); out.secrets = ['rope', 'rope', 'nest', 'zzz', 'plush', 'beam', 'crates', 'stairs', 'barrels'].map(id => { const r = SE.findSecret(st, id); st = r.state; return [id, r.bones, st.found.length]; }); }
{ let st = CL.newClimb(), best = 0; out.climb = []; for (let i = 0; i < 900; i++) { const s = i === 5 || i === 80 || i === 200 || i === 330, e = i === 12 || i === 60 || i === 180 || i === 300 || i === 380, r = CL.climbStep(st, s, e, 0.1, best); st = r.st; if (r.event) { if (r.event === 'record') best = st.last; out.climb.push([i, r.event, st.last]); } } }
out.rail = [Z.ZIP, SL.SLIDE].map(rail => { let st = Z.newZip(); const v = []; for (let i = 0; i < 400; i++) { const r = Z.railStep(rail, st, i % 90 > 80, 1 / 30); st = r.st; if (r.event || i % 25 === 0) v.push([i, r.event, ...(r.body && r.event !== 'end' ? r.body : [0, 0, 0])]); } return v; });
{ const l = VL.newLock('door', 12.5); out.lock = [12.5, 13, 16.1, 17.49, 17.5, 20].map(t => [t, VL.enterLocked(l, 'door', t) ? 1 : 0, VL.lockLeft(l, 'door', t)]); }
{ const t = BL.newTilt(); out.tilt = Array.from({ length: 60 }, (_, i) => { const p = Math.sin(i / 7) * 1.4, r = Math.cos(i / 5), dt = 1 / 72; BL.tiltStep(t, p, r, dt); return [p, r, dt, t.x, t.z]; }); }

// Tryby rundowe: harmonogram płytek wycięty z levels/lasttile.js, fazy i wyniki biegu z core/racelogic.js, straż mety z core/netguard.js
{ const lt = src('levels/lasttile.js'), a = lt.indexOf('function makeSchedule('), b = lt.indexOf('function resetTiles('), S = { tiles: Array(64).fill(0) }, mk = new Function('S', 'T', 'FIRST_FALL', lt.slice(a, b) + 'return makeSchedule;')(S, T, 8);
  out.lastTile = [1, 2, 777, 999999].map(seed => { mk(seed); return { seed, fall: Array.from({ length: 64 }, (_, i) => S.fall[i] ?? -1) }; }); }
{ const RL = await core('racelogic'), NG = await core('netguard'); let ph = 'wait', t = 2; out.race = Array.from({ length: 600 }, (_, i) => { const all = i > 300 && i < 303, r = RL.stepPhase(ph, t, 0.25, { play: 'play', countdown: 3, roundMax: 40, results: 8, wait: 4, allFinished: all }); ph = r.phase; t = r.t; return [all, ph, t, r.event]; });
  out.raceEnd = [[[0], 1, 100], [[0], 1, 106], [[], 1, 0], [[0, 1], 2, 50], [[1, 0], 2, 50], [[1], 3, 0]].map(([order, total, time]) => { const o = RL.raceOutcome(order, total, { 0: time }, 105, 0); return { order, total, time, kind: o.kind, place: o.place || 0, reward: RL.outcomeReward(o) }; });
  out.finish = [-60, -48, -44.1, -44, -43.9, 0].map(z => [z, NG.pastFinishLine({ x: 0, y: 1, z }, -48) ? 1 : 0]); }

// Ruch potwora: prawdziwy stepBot z core/botkit.js na przeszkodach przeniesionych poziomów, cel krąży, co drugi przebieg to pościg
const bk = src('core/botkit.js').replace(/^import.*$/gm, '').replace(/export /g, '');
out.bot = [['cemetery', 0, 2, -30, 11], ['cemetery', 1, -14, -26, 12], ['furas', 0, 0, -8, 13], ['furas', 1, 10, -42, 14], ['hospital', 1, -6, -18, 15]].map(([level, chase, x, z, seed]) => {
    const obs = JSON.parse(src(`godot/BagaBooQuest/levels/${level}.json`)).obstacles.map(o => ({ box3: { min: { x: o.b[0], y: o.b[1], z: o.b[2] }, max: { x: o.b[3], y: o.b[4], z: o.b[5] } } })), rnd = T.mkRng(seed);
    const { createBot, stepBot } = new Function('L', 'Math', bk + '; return { createBot, stepBot };')({ obstacles: obs }, Object.assign({}, Object.fromEntries(Object.getOwnPropertyNames(Math).map(k => [k, Math[k]])), { random: rnd }));
    const b = createBot(x, z), at = []; b.listen = !chase; for (let f = 0; f < 1800; f++) { const a = f / 200, tx = x + Math.cos(a) * 9, tz = z + Math.sin(a * 1.7) * 9; stepBot(b, 1 / 60, tx, tz, .65, chase ? 5.75 : 3, !!chase); if (f % 45 === 0) at.push([b.x, b.y, b.z, b.dir]); }
    return { level, chase, x, z, seed, at };
});
const cc = src('levels/catacombs.js'); out.bones = new Function('T', 'createGridMaze', cc.slice(cc.indexOf('const N = 8'), cc.indexOf('const SEE_DIST')) + cc.slice(cc.indexOf('const GM ='), cc.indexOf('export function build')).replace('KEYS, START', '4, START') + '; return { bones: BONES, keys: KEY_POS };')(T, G.createGridMaze);

// Syntetyczne zapisy podpisane tak jak w core/economy.js (sól i funkcja sign czytane ze źródła)
const eco = src('core/economy.js'), sign = new Function(eco.match(/const SALT = .*\n/)[0] + eco.match(/function sign\(text\).*\n/)[0] + 'return sign;')();
const pack = (d) => JSON.stringify({ d, s: sign(JSON.stringify(d)) });
const save = { v: 1, wallet: 1234.5, earned: 9000, owned: ['skin:none', 'hat:party', 'badge:admin', 'tool:ban', 'hat:zażółć'], equipped: { hat: 'party', badge: 'admin' }, profile: { name: 'Małpa 🐒', color: '#112233', token: 'x' }, best: { height: 12.25, jumps: 1e21 }, records: { maze: 100.5, lasttile: 80 }, achievements: { nm_maze: true }, stats: { 10: 1, 2: 5, clears: 3 }, staffBonus10k: true, session: 'secret', secrets: { found: ['rope', 'nest'], paid: [] } };
out.save = { good: pack(save), tampered: pack(save).replace('1234.5', '99999'), legacy: JSON.stringify(save), broken: pack(save).slice(0, 80), text: JSON.stringify(save), sig: sign(JSON.stringify(save)) };
// Ziarno Daily Run: ten sam wzór co dailySeed w core/economy.js, liczony oryginalną funkcją przy podstawionej dacie
{ await import('../../../tests/node-setup.mjs'); const E = await import('../../../core/economy.js'), RD = Date; out.daily = []; for (const day of ['2026-01-01', '2026-12-23', '2027-02-28']) { globalThis.Date = class extends RD { constructor(...a) { if (a.length) super(...a); else super(day + 'T12:00:00Z'); } static now() { return RD.parse(day + 'T12:00:00Z'); } }; for (const id of E.DAILY_LEVELS) out.daily.push({ id, day, seed: E.dailySeed(id) }); } globalThis.Date = RD; }
// Krampus: graf węzłów i trasy z core/krampuslogic.js
{ const K = await import('../../../core/krampuslogic.js'), n = K.NODES.length; out.krampus = { nodes: K.NODES.map(q => [q.x, q.z]), edges: K.EDGES.length, home: K.farthestNode(K.START.x, 0, K.START.z), paths: [[0, n - 1], [5, 40], [n - 1, 12], [30, 3]].map(([a, b]) => [a, b, K.findPath(a, b).length]) }; }
writeFileSync(process.argv[2], JSON.stringify(out).replace(/,"(?=[a-z]+":)/gi, ',\n"') + '\n');
console.log(Object.entries(out).map(([k, v]) => k + ':' + (Array.isArray(v) ? v.length : '-')).join(' '), 'valid maps', out.workshop.filter(w => w.back).length, 'hoops', out.hoop.filter(h => h[6]).length, 'targets', out.target.filter(h => h[6]).length, JSON.stringify(out.memory.map(m => m.ev.length)), JSON.stringify(out.climb));
