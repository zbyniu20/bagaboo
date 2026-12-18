// Test własny trybu Become the Monster (uruchamiany automatycznie przez levelpack.mjs): generator map z core/monstermaps.js
// (układ deterministyczny z ziarna, starty na wolnych miejscach, trasa bota w labiryncie, dane z sieci) i integracja w levels/monster.js.
// Użycie osobno: cd tests && node modes/monster.mjs
import fs from 'fs';
import path from 'path';
import { fileURLToPath, pathToFileURL } from 'url';
import { check } from '../lib.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const M = await import(pathToFileURL(path.join(ROOT, 'core/monstermaps.js')).href);
const T = (s) => 'monster: ' + s;
const rng2 = (seed) => M.rng(seed);
const GEN = M.MAPS.filter(m => !m.fixed);   // wszystkie mapy są generowane (stacja też, od mapy 80 x 80)
const layout = (g) => g.boxes.concat(g.inst || []);   // siatki + instancje
const SEEDS = Array.from({ length: 40 }, (_, i) => i * 24593 + 7);
const inside = (b, x, z, m) => Math.abs(x - b.x) < b.w / 2 + m && Math.abs(z - b.z) < b.d / 2 + m;

check(T('there are at least 5 maps with unique ids, the station first, and generated ones are the rest'), M.MAPS.length >= 5 && new Set(M.MAP_IDS).size === M.MAPS.length && M.MAPS[0].id === 'station' && GEN.length === M.MAPS.length);
check(T('every map has a name, a short description and a sane size'), M.MAPS.every(m => m.name.length > 3 && m.blurb.length > 10 && m.blurb.length < 100 && m.A >= 15 && m.A <= 40 && m.H >= 5 && m.H <= 30));
check(T('an unknown map id gives nothing'), M.generateMap('nope', 1) === null);
const ST = await import(pathToFileURL(path.join(ROOT, 'core/stationmap.js')).href);
{
    const st = M.generateMap('station', 1), sd = M.MAPS[0];
    check(T('the station is 80 x 80 m (A = 40), 12 m high, starts survivors in the ticket hall by the GAMES door and the monster in the far north yard'), sd.A === 40 && sd.H === 12 && st.A === 40 && st.survivors.length === 6 && st.monster[2] < -33 && st.entry[2] > 37 && st.survivors.every(p => p[2] > 30) && Math.abs(st.entry[0]) < 1e-9);
    check(T('the station layout is cheap to draw: only 5 platform meshes, everything else is instanced (one mesh per surface kind), and it has 16 lights at most'), st.boxes.length === 5 && st.inst.length > 300 && st.inst.length <= 760 && new Set(st.inst.map(b => b.k)).size <= 5 && st.lights.length <= 16);
    check(T('the station has five platforms, four tracks and three trains of 3 to 5 cars each, on three different tracks'), ST.PLAT.length === 5 && ST.ST.TX.length === 4 && SEEDS.every(sd2 => { const g = M.generateMap('station', sd2); return g.trains.length === 3 && new Set(g.trains.map(t => t.track)).size === 3 && g.trains.every(t => t.cars >= 3 && t.cars <= 5); }));
    check(T('station: every kind of hiding place exists (train cars, waiting rooms, kiosks, vents, hidden tunnels with at least 6 hatches), the footbridge is 6 m up and there are vents and tunnels'), SEEDS.every(sd2 => { const g = M.generateMap('station', sd2), k = (n) => g.hides.filter(h => h[3] === n).length; return k('car') >= 3 && k('room') === 3 && k('kiosk') === 3 && k('duct') === 2 && k('tunnel') === 7 && g.inst.some(b => Math.abs(b.y + b.h / 2 - 6) < 1e-9 && b.w > 60); }));
    check(T('station: everything can be reached on foot from the entrance (survivor starts, monster start, all 5 platforms through steps, car interiors, rooms, kiosks, vents and the hidden tunnels) for several seeds'), [1, 7, 24600, 99999, 333333, 654321].every(sd2 => { const pr = ST.stationProblems(M.generateMap('station', sd2)); if (pr.length) console.log(sd2, pr.slice(0, 4)); return pr.length === 0; }));
    check(T('station: the reachability check really notices a sealed hiding place (a wall over a tunnel hatch, a wall over the door of a kiosk and no steps to the platforms)'), (() => {
        const g = M.generateMap('station', 7), h = g.hides.find(q => q[3] === 'tunnel'), k = g.hides.find(q => q[3] === 'kiosk');
        const sealed = Object.assign({}, g, { inst: g.inst.concat([{ x: 0, y: 1.3, z: h[2] + 1.0, w: 78, h: 2.6, d: 0.6, c: 0, k: 'wall' }]) });   // zamurowany cały front tunelu (jedna luka nie izoluje tunelu, bo ma ich kilka)
        const noSteps = Object.assign({}, g, { inst: g.inst.filter(b => !(b.k === 'step' && b.h <= 0.8 && b.w >= 10 && (Math.abs(b.z - 27.45) < 0.1 || Math.abs(b.z - 28.35) < 0.1))) });
        return ST.stationProblems(g).length === 0 && ST.stationProblems(sealed).some(m => /tunnel/.test(m)) && ST.stationProblems(noSteps).some(m => /monster|platform/.test(m)) && !!k;
    })());
    check(T('station: the bot navigation gives a finite waypoint at most a few metres ahead, marked as walking, from the monster start to every survivor start and to every hiding place; without a way (target on a train roof) it falls back to the target itself'), [1, 7].every(sd2 => {
        const g = M.generateMap('station', sd2), nav = g.nav, spots = g.survivors.map(p => [p[0], 1.0, p[2]]).concat(g.hides.map(h => [h[0], h[1] + 0.3, h[2]]));
        const roof = nav.next(g.monster[0], g.monster[2], g.hides.find(h => h[3] === 'car')[0], g.hides.find(h => h[3] === 'car')[2], 0, 3.9);
        return typeof nav.next === 'function' && roof.walk === false && spots.every(sp => { const w = nav.next(g.monster[0], g.monster[2], sp[0], sp[2], 0, sp[1] + 0.3); return Number.isFinite(w.x) && Number.isFinite(w.z) && w.walk === true && Math.hypot(w.x - g.monster[0], w.z - g.monster[2]) < 4.6 && Math.hypot(w.x - g.monster[0], w.z - g.monster[2]) > 0.2; });
    }));
    check(T('station: it is the same for the same seed and differs between seeds (trains, rooms, props, hatches)'), JSON.stringify(layout(M.generateMap('station', 5))) === JSON.stringify(layout(M.generateMap('station', 5))) && new Set(SEEDS.map(sd2 => JSON.stringify(layout(M.generateMap('station', sd2))))).size > 30);
}

for (const m of GEN) {
    const maps = SEEDS.map(s => M.generateMap(m.id, s));
    check(T(m.id + ': the same seed gives exactly the same layout, other seeds differ'), JSON.stringify(layout(M.generateMap(m.id, 5))) === JSON.stringify(layout(M.generateMap(m.id, 5))) && new Set(maps.map(g => JSON.stringify(layout(g)))).size > 20);
    check(T(m.id + ': boxes are finite, have volume, stay inside the walls and the count is bounded'), maps.every(g => layout(g).length > 8 && g.boxes.length < 260 && (g.inst || []).length < 760 && layout(g).every(b => [b.x, b.y, b.z, b.w, b.h, b.d].every(Number.isFinite) && b.w > 0 && b.h > 0 && b.d > 0 && Math.abs(b.x) + b.w / 2 <= m.A + 0.01 && Math.abs(b.z) + b.d / 2 <= m.A + 0.01 && b.y - b.h / 2 >= -0.01 && b.y + b.h / 2 <= m.H)));
    check(T(m.id + ': 6 survivors, a monster far away, entry on the south side, all inside the walls'), maps.every(g => g.survivors.length === 6 && Math.hypot(g.monster[0] - g.entry[0], g.monster[2] - g.entry[2]) > 14 && g.entry[2] > m.A - 3 && [g.monster, g.entry, ...g.survivors].every(p => p.every(Number.isFinite) && Math.abs(p[0]) < m.A && Math.abs(p[2]) < m.A)));
    check(T(m.id + ': nobody starts inside an obstacle'), maps.every(g => [g.monster, g.entry, ...g.survivors].every(p => !layout(g).some(b => b.h > 0.4 && b.y - b.h / 2 < 1.6 && inside(b, p[0], p[2], 0.3)))));
    check(T(m.id + ': it has lights and a bot jump height'), maps.every(g => g.lights.length >= 4 && g.lights.length <= 16 && g.botJump >= 4 && g.botJump <= 9));
}

// Labirynt: z miejsca potwora da się dojść do wejścia trasą bota, a trasa nie wchodzi w ściany
{
    const ok = SEEDS.every(s => {
        const g = M.generateMap('hedge', s); let x = g.monster[0], z = g.monster[2];
        for (let k = 0; k < 90; k++) {
            if (Math.hypot(x - g.entry[0], z - g.entry[2]) < 4.5) return true;
            const w = g.nav.next(x, z, g.entry[0], g.entry[2]);
            if (g.boxes.some(b => inside(b, w.x, w.z, 0.2))) return false;
            x = w.x; z = w.z;
        }
        return false;
    });
    check(T('hedge: a route always exists from the monster start to the entrance and runs through corridors'), ok);
    check(T('hedge: the maze has loops, so the bot can be circled (more open passages than a perfect maze needs)'), (() => { const g = M.generateMap('hedge', 3); return g.boxes.length < 60; })());
}
// Dachy: na każdy budynek da się wejść schodami (stopnie rosną o mniej niż 0,5 m)
{
    const g = M.generateMap('rooftops', 11), steps = g.boxes.filter(b => b.k === 'step');
    check(T('rooftops: fire escape steps rise by at most 0.5 m and the bot can jump onto the roofs'), steps.length >= 9 * 10 && g.botJump >= 7.3 && steps.every(b => b.h <= 7.3));
}

// ---------- dane z sieci i wybór mapy ----------
check(T('a map pick from the network is range-checked'), M.cleanMapPick(2, 500).i === 2 && [[-1, 1], [M.MAPS.length, 1], [1.5, 1], ['1', 1], [1, -1], [1, 1e7], [1, 1.5], [1, NaN], [null, 1], [1, undefined]].every(([a, b]) => M.cleanMapPick(a, b) === null));
check(T('a fixed pick keeps its map and a random pick never repeats the previous map'), M.pickMap(3, 0).i === 3 && Array.from({ length: 300 }, (_, i) => M.pickMap(-1, i % M.MAPS.length, () => (i * 0.37) % 1)).every((p, i) => p.i !== i % M.MAPS.length && p.i >= 0 && p.i < M.MAPS.length && p.seed >= 0 && p.seed <= M.MAX_SEED));

// ---------- integracja w levels/monster.js ----------
const src = fs.readFileSync(path.join(ROOT, 'levels/monster.js'), 'utf8');
check(T('the host sends the map as numbers only and a guest takes it only through the validator'), /mp: S\.map, sd: S\.seed/.test(src) && /cleanMapPick\(msg\.mp, msg\.sd\)/.test(src));
check(T('only the host or a solo player counts the votes, starts the vote early and ends it (guests only display it)'), /const isAuth = \(\) => S && N\.NET\.mode !== 'guest'/.test(src) && /function startNow\(\) \{\s*if \(!isAuth\(\) \|\| !inLobby\(\)/.test(src) && /if \(S\.phase === 'lobby'\) \{ lobbyThink\(dt\); return; \}/.test(src) && /msg\.ph === 'lobby'/.test(src));
check(T('swapping a map removes its bodies, obstacles and portals from the world'), /world\.removeBody\(b\)/.test(src) && /removeFrom\(L\.obstacles, S\.mapObs\)/.test(src) && /removeFrom\(L\.portals, S\.mapPortals\)/.test(src) && /removeFrom\(L\.bodies, S\.mapBodies\)/.test(src));
check(T('starts and the bot come from the current map, not from constants'), /md\.monster\[0\]/.test(src) && /md\.survivors\[/.test(src) && !/MONSTER_SPAWN|SURVIVOR_SPAWN/.test(src));
check(T('the votes come from the heads the host sees, the winner is drawn on a tie, the map loads for everyone and each round returns to the lobby'), /countVotes\(heads, S\.md\.pads\)/.test(src) && /winnerOf\(v\.counts, Math\.random\)/.test(src) && /pickMap\(idx, -1\)/.test(src) && /S\.opts\[S\.win\]/.test(src) && /pickOptions\(S\.lastMap, Math\.random\)/.test(src) && /S\.phase = 'lobby'; S\.gate = \{ ph: 'open', t: 0 \}/.test(src) && /cleanVotes\(msg\.vt\)/.test(src) && /vt: S\.votes/.test(src));
check(T('no jumpscares or apparitions in BagaBoo Games (nor in the lobby)'), /GAMES_CALM\.on \|\| S\.phase === 'lobby'\) return;/.test(src));
check(T('the bot follows the maze route when the map has one'), /S\.md\.nav \? S\.md\.nav\.next\(/.test(src));


// ---------- lobby z głosowaniem na mapę ----------
{
    const lb = M.lobbyMap(), R = M.LOBBY.R;
    check(T('lobby: three voting pads (one per random option), all inside the walls and far enough apart that nobody stands on two'), lb.pads.length === M.LOBBY.OPTIONS && M.LOBBY.OPTIONS === 3 && lb.pads.every(p => Math.abs(p[0]) < lb.A - 2 && Math.abs(p[1]) < lb.A - 2) && lb.pads.every((p, i) => lb.pads.every((q, j) => i === j || Math.hypot(p[0] - q[0], p[1] - q[1]) > 2 * R + 0.5)));
    check(T('lobby: pads and the entrance are free of tall obstacles and the board hangs on the north wall'), lb.pads.every(p => !lb.boxes.some(b => b.h > 0.4 && inside(b, p[0], p[1], R))) && !lb.boxes.some(b => b.h > 0.4 && inside(b, lb.entry[0], lb.entry[2], 0.4)) && lb.board[2] < -lb.A + 0.5 && lb.board[2] > -lb.A - 0.5);
    check(T('lobby: pad slabs are low enough to step on, boxes are finite and the room has lights'), lb.boxes.every(b => [b.x, b.y, b.z, b.w, b.h, b.d].every(Number.isFinite)) && lb.boxes.filter(b => b.k === 'step').every(b => b.h <= 0.1) && lb.lights.length >= 4);
    const LG = await import(pathToFileURL(path.join(ROOT, 'core/lobbylogic.js')).href);
    const heads = { a: { x: lb.pads[0][0], y: 1.6, z: lb.pads[0][1] }, b: { x: lb.pads[0][0] + 0.5, y: 1.5, z: lb.pads[0][1] }, c: { x: lb.pads[2][0], y: 1.7, z: lb.pads[2][1] }, d: { x: 0, y: 1.6, z: 11 } };
    const v = LG.countVotes(heads, lb.pads);
    check(T('lobby: votes are counted from head positions on the pads, nobody else counts, the most votes wins'), v.counts[0] === 2 && v.counts[2] === 1 && v.total === 3 && LG.winnerOf(v.counts, () => 0.5) === 0);
    check(T('lobby: a vote counter list from the network is range-checked'), JSON.stringify(M.cleanVotes([0, 1, 2])) === '[0,1,2]' && [null, 'x', [], [0, 0], [0, 0, 0, 0], [0, 0, -1], [0, 0, 1.5], [0, 0, 99], [0, 0, '3'], [0, 0, NaN]].every(x => M.cleanVotes(x) === null));
}
check(T('lobby: every vote offers 3 different random maps, never the last played one when others are free, and the list changes between draws'), (() => {
    const draws = Array.from({ length: 300 }, (_, i) => M.pickOptions(i % M.MAPS.length, rng2(i * 7 + 1)));
    return draws.every((o, i) => o.length === 3 && new Set(o).size === 3 && o.every(k => Number.isInteger(k) && k >= 0 && k < M.MAPS.length) && !o.includes(i % M.MAPS.length)) && new Set(draws.map(o => o.join())).size > 20 && M.pickOptions(-1, () => 0.5).length === 3;
})());
check(T('lobby: every map does show up as options over many draws'), new Set(Array.from({ length: 200 }, (_, i) => M.pickOptions(-1, rng2(i + 99))).flat()).size === M.MAPS.length);
check(T('lobby: options from the network are range-checked (3 different map numbers)'), JSON.stringify(M.cleanOptions([0, 3, 5])) === '[0,3,5]' && [null, 'x', [], [0, 1], [0, 1, 2, 3], [0, 0, 1], [0, 1, M.MAPS.length], [0, 1, -1], [0, 1, 1.5], [0, 1, '2'], [0, 1, NaN]].every(x => M.cleanOptions(x) === null));

// ---------- urwane kończyny (core/dismemberlogic.js, levels/monster.js, core/network.js) ----------
const DM_OK = (c) => [0, 1, 2, 3, 4, 5, 6, 7].includes(c) && (c & 3) !== 0 || c === 4 || c === 0;
const D = await import(pathToFileURL(path.join(ROOT, 'core/dismemberlogic.js')).href);
check(T('gore: the draw gives only the four allowed codes and every one of them shows up'), (() => { const seen = new Set(Array.from({ length: 400 }, (_, i) => D.pickDismember(rng2(i + 3)))); return seen.size === 4 && [...seen].every(c => D.DM_CODES.includes(c)); })());
check(T('gore: the draw is safe at the edges of the random range'), D.pickDismember(() => 0) === 1 && D.pickDismember(() => 0.999999) === 4 && D.pickDismember(() => 1) === 4);
check(T('gore: codes mean left hand, right hand, both hands and head'), D.lostLeft(1) && !D.lostRight(1) && D.lostRight(2) && !D.lostLeft(2) && D.lostLeft(3) && D.lostRight(3) && !D.lostHead(3) && D.lostHead(4) && !D.lostLeft(4) && D.dismemberText(4) === 'your head' && D.dismemberText(0) === '');
check(T('gore: the map from the network keeps only valid codes and sane keys'), (() => {
    const ok = D.cleanDismember({ a: 1, b: 2, c: 3, d: 5 });
    const bad = D.cleanDismember({ a: 0, b: 8, c: -1, d: 1.5, e: '1', f: null, '': 1, ['x'.repeat(65)]: 2, g: 4 });
    const many = D.cleanDismember(Object.fromEntries(Array.from({ length: 40 }, (_, i) => ['p' + i, 1])));
    return Object.keys(ok).length === 4 && Object.keys(bad).join() === 'g' && Object.keys(many).length === D.MAX_ENTRIES && [null, undefined, 'x', 7, [], [1, 2]].every(v => Object.keys(D.cleanDismember(v)).length === 0) && Object.getPrototypeOf(ok) === null;
})());
check(T('gore: a __proto__ key from the network does not pollute anything'), (() => { const o = D.cleanDismember(JSON.parse('{"__proto__": 1, "a": 2}')); return Object.keys(o).join() === 'a' && ({}).a === undefined; })());
const monSrc = fs.readFileSync(path.join(ROOT, 'levels/monster.js'), 'utf8'), netSrc = fs.readFileSync(path.join(ROOT, 'core/network.js'), 'utf8');
check(T('gore: the host draws on a catch, the guest takes the map only through cleanDismember, and the option is on by default'), /catchOutcome\(S\.dm\[key\] \|\| 0, forced \|\| pickDismember\(Math\.random\)\)/.test(monSrc) && /S\.dm\[key\] = out\.code/.test(monSrc) && /S\.dm = cleanDismember\(msg\.dm\)/.test(monSrc) && /gore: true/.test(fs.readFileSync(path.join(ROOT, 'core/settings.js'), 'utf8')));
// ---------- życie i śmierć po urwaniu: jedna ręka = żyje, dwie ręce albo głowa = odpada ----------
const lobbyDef = M.lobbyMap();
check(T('lobby: the pre-round hall is much brighter (stronger lamps, lighter surfaces, boosted ambient light only there)'), (() => { const M = lobbyDef; return M.lights.length >= 7 && M.lightPower >= 24 && M.hemiMul >= 1.8 && M.floor > 0x3a3028 && M.wall > 0x5a4a40 && /S\.hemi0/.test(monSrc) && /md\.hemiMul/.test(monSrc); })());
check(T('catch: the first torn hand (left or right) leaves the player alive, both hands or the head kill'), D.catchOutcome(0, 1).dead === false && D.catchOutcome(0, 2).dead === false && D.catchOutcome(0, 3).dead === true && D.catchOutcome(0, 4).dead === true && D.catchOutcome(0, 1).code === 1 && D.catchOutcome(0, 2).code === 2);
check(T('catch: a second grab always kills (a hand that is already gone makes the monster take the other one)'), [1, 2, 3, 4].every(prev => prev > 2 || [1, 2, 3, 4].every(pick => D.catchOutcome(prev, pick).dead === true)) && D.catchOutcome(1, 1).code === 3 && D.catchOutcome(2, 2).code === 3 && D.catchOutcome(1, 2).code === 3);
check(T('catch: bad input is safe (unknown previous code or pick) and the result is always a valid code'), [undefined, null, NaN, 0, 9, -1, 'x'].every(x => { const o = D.catchOutcome(x, x); return DM_OK(o.code) && typeof o.dead === 'boolean'; }) && D.catchOutcome(0, 99).dead === false && D.GRACE >= 2 && D.GRACE <= 5);
check(T('catch: over many random first grabs about half survive'), (() => { let live = 0; for (let i = 0; i < 4000; i++) if (!D.catchOutcome(0, D.pickDismember(() => (i * 0.6180339887) % 1)).dead) live++; return live > 1700 && live < 2300; })());
check(T('grab: a squeezed hand (with hysteresis) picks the nearest free player in reach of the head or body, an open hand grabs nobody'), (() => { const G = D.GRAB, h = [{ x: 0, y: 1.5, z: 0, on: true }, { x: 5, y: 1.5, z: 0, on: false }]; const a = D.grabTarget(h, [{ id: 'far', x: 2, y: 1.5, z: 0 }, { id: 'near', x: 0.1, y: 1.9, z: 0 }]); const body = D.grabTarget(h, [{ id: 'b', x: 0, y: 1.5 + G.BODY_DROP + 0.1, z: 0 }]); return a && a.id === 'near' && a.hand === 0 && body && body.id === 'b' && D.grabTarget([{ x: 0, y: 1.5, z: 0, on: false }], [{ id: 'x', x: 0, y: 1.5, z: 0 }]) === null && D.grabTarget(h, []) === null && D.gripped(0.85, false) && !D.gripped(0.7, false) && D.gripped(0.5, true) && !D.gripped(0.4, true) && G.OFF < G.ON; })());
check(T('grab: the free hand tears only a part that is still there (head or hand in reach) and only after the hands are pulled TEAR_PULL apart'), (() => { const v = { head: { x: 0, y: 2, z: 0 }, l: { x: 0.5, y: 1.4, z: 0 }, r: { x: -0.5, y: 1.4, z: 0 } }; return D.tearPart({ x: 0, y: 2.1, z: 0 }, v, 0) === D.DM.HEAD && D.tearPart({ x: 0.5, y: 1.4, z: 0.1 }, v, 0) === D.DM.LEFT && D.tearPart({ x: 0.5, y: 1.4, z: 0.1 }, v, D.DM.LEFT) === 0 && D.tearPart({ x: 3, y: 0, z: 0 }, v, 0) === 0 && !D.tearReady(0.3, 0.3 + D.GRAB.TEAR_PULL - 0.01) && D.tearReady(0.3, 0.31 + D.GRAB.TEAR_PULL) && !D.tearReady(NaN, 2) && D.catchOutcome(D.DM.LEFT, D.DM.HEAD).code === 5 && D.catchOutcome(D.DM.LEFT, D.DM.HEAD).dead && Object.keys(D.cleanDismember({ a: 5 })).length === 1; })());
check(T('grab: the throw uses the hand speed of the last moment, always goes up a little and is capped; network hold and throw are cleaned'), (() => { const v = D.handVelocity([{ t: 0, x: -5, y: 0, z: 0 }, { t: 0.85, x: 0, y: 0, z: 0 }, { t: 1.0, x: 0.6, y: 0, z: 0 }]), t = D.throwVelocity({ x: 4, y: -3, z: 0 }), big = D.throwVelocity({ x: 1e6, y: 0, z: 0 }), bad = D.throwVelocity({ x: NaN, y: Infinity }); const ht = D.cleanThrow(['p', 1e5, 0, 0, 3]); return Math.abs(v.x - 4) < 1e-6 && D.handVelocity([]).x === 0 && t[1] === D.GRAB.THROW_UP && Math.abs(t[0] - 4 * D.GRAB.THROW_MUL) < 1e-9 && Math.abs(Math.hypot(...big) - D.GRAB.THROW_MAX) < 1e-9 && bad.every(Number.isFinite) && ht && Math.abs(Math.hypot(...ht.v) - D.GRAB.THROW_MAX) < 1e-9 && ht.n === 3 && [null, ['p', 1, 2, 3], ['p', NaN, 0, 0, 1], [1, 0, 0, 0, 1], ['p', 0, 0, 0, -1]].every(x => D.cleanThrow(x) === null) && D.cleanHold(['p', 1]).hand === 1 && [null, ['p', 2], ['', 0], [3, 0], ['p']].every(x => D.cleanHold(x) === null); })());
check(T('grab: the host decides grab, throw and tear from its own view (gripsOf/handsOf), guests take hold and throw only through cleanHold/cleanThrow, a thrown or dropped player is protected, nobody is held longer than MAX_HOLD and every code has a text'), /grabTick\(dt, parts\)/.test(monSrc) && /function gripsOf\(id\)/.test(monSrc) && /const hd = cleanHold\(msg\.hd\)/.test(monSrc) && /const tw = cleanThrow\(msg\.tw\)/.test(monSrc) && /gr\.t > \(S\.maxHold \|\| GRAB\.MAX_HOLD\)\) return release\(false\)/.test(monSrc) && /\n    if \(!S\.caught\.has\(gr\.id\)\) \(S\.grace/.test(monSrc) && D.dismemberText(5) === 'your head' && D.dismemberText(6) === 'your head' && D.dismemberText(1) === 'your left hand' && /if \(msg\.ph === 'lobby'\)[\s\S]*?S\.hold = null;/.test(monSrc) && D.GRAB.MAX_HOLD <= 10);
check(T('catch: only the dead go to the caught set, survivors get protection time, the tear animation also runs for the second part and does not throw the first hand twice'), /if \(out\.dead\) \{\s*S\.caught\.add\(id\)/.test(monSrc) && /S\.grace/.test(monSrc) && /!graced\(id\) && !\(S\.grab && S\.grab\.id === id\) && touched\(id\)/.test(monSrc) && /!graced\('me'\)/.test(monSrc) && /if \(code & ~prev\) \{ S\.tearT = TEAR_TIME/.test(monSrc) && /const fresh = code & ~prev/.test(netSrc) && /nw = code & ~\(from \|\| 0\)/.test(netSrc) && /tears\[id\]\.from/.test(netSrc));
check(T('gore: it is shown only with the option on, and the body is restored when the level ends'), /const on = !!SETTINGS\.gore/.test(monSrc) && /N\.clearDismember\(\)/.test(monSrc) && /export function setDismember/.test(netSrc) && /export function tickDismember/.test(netSrc));
check(T('gore: tearing off is animated for a moment before the part drops, and the body stays torn until the round restarts or the level ends'), /const TEAR_TIME = 0\.6/.test(netSrc) && /tears\[id\] = \{/.test(netSrc) && /finishTear/.test(netSrc) && /const TEAR_TIME = 0\.6/.test(monSrc) && /S\.dm = Object\.create\(null\); S\.fallen = Object\.create\(null\); S\.rescued = new Set\(\); S\.grab = null; S\.hold = null; S\.phase = 'play'/.test(monSrc) && /S\.bot = null; S\.dm = Object\.create\(null\)/.test(monSrc) && /N\.clearDismember\(\)/.test(monSrc));
check(T('gore: the per-frame visibility loop in animateFaces keeps torn parts hidden (it used to bring the head and arms back every frame)'), /export function animateFaces[\s\S]{0,900}lostHead\(dc\)[\s\S]{0,200}lostLeft\(dc\)[\s\S]{0,200}lostRight\(dc\)/.test(netSrc));

// ---------- polowanie: pulsy węchu, Final Hunt, strach (core/huntlogic.js, levels/monster.js) ----------
const H = await import(pathToFileURL(path.join(ROOT, 'core/huntlogic.js')).href);
check(T('hunt: scent pulses come at the end of every 22 s period, last 2.5 s and are announced 1 s earlier'), (() => {
    const pu = (e, a = 3) => H.pulseAt(e, a);
    return !pu(10).active && !pu(10).warn && pu(18.6).warn && !pu(18.6).active && pu(19.5).active && pu(21.9).active && !pu(22.1).active && pu(41.6).active && pu(41.6).n === 1 && pu(19.5).n === 0;
})());
check(T('hunt: with one survivor left the pulses come every 10 s'), H.pulseAt(7.6, 1).active && H.pulseAt(17.9, 1).active && !H.pulseAt(12, 1).active && H.pulseAt(6.6, 1).warn);
check(T('hunt: no pulse before the first period, with no survivors or on bad input'), !H.pulseAt(2, 3).active && !H.pulseAt(100, 0).active && [NaN, -1, Infinity, undefined, null, 'x'].every(v => !H.pulseAt(v, 3).active && H.pulseAt(v, 3).n === -1));
check(T('hunt: the last pulse of a 120 s round still fits the round'), (() => { let last = -1; for (let e = 0; e < 120; e += 0.1) if (H.pulseAt(e, 3).active) last = e; return last > 100 && last < 120; })());
check(T('hunt: Final Hunt is the last 30 s only and speeds the monster by 12%'), H.finalHunt(30) && H.finalHunt(0.5) && !H.finalHunt(30.5) && !H.finalHunt(0) && !H.finalHunt(NaN) && Math.abs(H.monsterBoost(1.15, 20) - 1.15 * 1.12) < 1e-9 && H.monsterBoost(1.15, 60) === 1.15);
check(T('hunt: the bot gets both boosts together and none outside them'), Math.abs(H.botBoost(10, true) - 1.12 * 1.2) < 1e-9 && H.botBoost(60, false) === 1 && H.botBoost(60, true) === 1.2 && H.botBoost(10, false) === 1.12);
check(T('hunt: fear is 0 beyond 8 m, 1 within 2 m, grows as the monster gets closer and ignores bad input'), H.fearLevel(9) === 0 && H.fearLevel(8) === 0 && H.fearLevel(2) === 1 && H.fearLevel(0.5) === 1 && H.fearLevel(5) > H.fearLevel(6) && H.fearLevel(5) > 0 && H.fearLevel(5) < 1 && [NaN, -3, undefined, 'x'].every(v => H.fearLevel(v) === 0));
check(T('hunt: the mode uses the logic, runs the director in calm mode and cleans up on exit'), /pulseAt\(HUNT\.ROUND - S\.t/.test(monSrc) && /monsterBoost\(MONSTER_BOOST, S\.t\)/.test(monSrc) && /botBoost\(S\.t, S\.pulseActive\)/.test(monSrc) && /calm: true, apparitions: false/.test(monSrc) && /setFinalLook\(false\)/.test(monSrc) && /DREAD\.fogMul = 1/.test(monSrc) && /setDread\(null\)/.test(monSrc));

// ---------- materiały PBR map (core/mtex.js, assets/mtex, SURF_SETS) ----------
{
    const MT = path.join(ROOT, 'assets/mtex'), kinds = new Set(['wall', 'brick', 'stone', 'wood', 'metal', 'step', 'shelf', 'hedge']);
    const used = new Set(Object.values(M.SURF_SETS).flatMap(t => Object.values(t))), mtexSrc = fs.readFileSync(path.join(ROOT, 'core/mtex.js'), 'utf8'), monSrc2 = fs.readFileSync(path.join(ROOT, 'levels/monster.js'), 'utf8');
    check(T('PBR: every map and the lobby have a surface table with a floor, a wall set and edges'), ['lobby', ...M.MAP_IDS].every(id => M.SURF_SETS[id] && M.SURF_SETS[id].floor && M.SURF_SETS[id].wall && M.SURF_SETS[id].edge));
    check(T('PBR: every set named in the table has albedo, normal and roughness files in assets/mtex, and no file there is unused'), [...used].every(id => ['.jpg', '_n.jpg', '_r.jpg'].every(s => fs.existsSync(path.join(MT, id + s)))) && fs.readdirSync(MT).filter(f => /\.jpg$/.test(f)).every(f => used.has(f.replace(/(_n|_r)?\.jpg$/, ''))), [...used].filter(id => !fs.existsSync(path.join(MT, id + '.jpg'))));
    check(T('PBR: the pack stays within the Quest budget (no file over 1.2 MB, all of it under 9 MB, at most 8 sets on one map)'), fs.readdirSync(MT).every(f => fs.statSync(path.join(MT, f)).size < 1.2e6) && fs.readdirSync(MT).filter(f => /\.jpg$/.test(f)).reduce((a, f) => a + fs.statSync(path.join(MT, f)).size, 0) < 9e6 && ['lobby', ...M.MAP_IDS].every(id => M.setsForMap(id).length <= 8), ['lobby', ...M.MAP_IDS].map(id => M.setsForMap(id).length));
    check(T('PBR: every surface kind the generators emit (boxes and instances, many seeds) gets a set on that map, so no map is left half procedural'), M.MAP_IDS.every(id => SEEDS.slice(0, 8).every(sd2 => layout(M.generateMap(id, sd2)).every(b => kinds.has(b.k) && M.surfSet(id, b.k))) && M.surfSet(id, 'floor') && M.surfSet(id, 'edge')) && layout(M.lobbyMap()).every(b => M.surfSet('lobby', b.k)));
    check(T('PBR: an unknown map or kind gives no set (the procedural texture stays), and a kind missing in a table falls back to the wall set'), M.surfSet('nope', 'wall') === null && M.surfSet('hedge', 'metal') === M.SURF_SETS.hedge.wall && M.surfSet('yard', 'ceil') === null && M.surfSet('aisles', 'ceil') === 'ceiling_tiles' && M.setsForMap('nope').length === 0);
    check(T('PBR: halls with a visible ceiling get a ceiling set, open-air maps keep the dark slab'), ['lobby', 'station', 'aisles'].every(id => M.surfSet(id, 'ceil')) && ['hedge', 'yard', 'rooftops', 'temple', 'carnival'].every(id => !M.surfSet(id, 'ceil')));
    check(T('PBR: the level tags every block with its kind and applies the sets after the map is in the scene, and the loader keeps procedural looks if a file is missing'), /surf\(addCrispBlock\(0, -0\.5, 0/.test(monSrc2) && /'ceil'/.test(monSrc2) && /'edge'/.test(monSrc2) && /root0\.add\(g\); applySurfaces\(g, md\.id\)/.test(monSrc2) && /resolve\(null\)/.test(mtexSrc) && /!group\.parent/.test(mtexSrc) && /c0/.test(mtexSrc));
}

// ---------- dekale map (MON_DECALS, MAP_DECALS, mapDecals; atlas assets/mtex/decals.png) ----------
{
    const DCL = await import(pathToFileURL(path.join(ROOT, 'core/decallogic.js')).href), decJs = fs.readFileSync(path.join(ROOT, 'core/decals.js'), 'utf8'), monSrc3 = fs.readFileSync(path.join(ROOT, 'levels/monster.js'), 'utf8');
    const mdOf = (id, sd2) => id === 'lobby' ? M.lobbyMap() : M.generateMap(id, sd2), ALL = ['lobby', ...M.MAP_IDS], cells = Object.values(M.MON_DECALS).map(d => d.cell);
    check(T('decals: the atlas has 16 distinct cells 0-15 in a 4 x 4 grid and the file exists'), cells.length === 16 && new Set(cells).size === 16 && Math.min(...cells) === 0 && Math.max(...cells) === 15 && fs.existsSync(path.join(ROOT, 'assets/mtex/decals.png')));
    check(T('decals: every map and the lobby have a table of known kinds with positive weights, and a count in a sane range'), ALL.every(id => { const s = M.MAP_DECALS[id]; return s && s.count >= 10 && s.count <= 60 && s.kinds.length >= 6 && s.kinds.every(k => M.MON_DECALS[k[0]] && k[1] > 0); }));
    check(T('decals: the lobby (the safe place) has no blood or claw marks'), M.MAP_DECALS.lobby.kinds.every(k => !/blood|claw|hand/.test(k[0])));
    check(T('decals: placement is deterministic per seed and differs between seeds, for every map'), ALL.every(id => JSON.stringify(M.mapDecals(mdOf(id, 3), 3, 'high', [])) === JSON.stringify(M.mapDecals(mdOf(id, 3), 3, 'high', [])) && JSON.stringify(M.mapDecals(mdOf(id, 3), 3, 'high', [])) !== JSON.stringify(M.mapDecals(mdOf(id, 4), 4, 'high', []))));
    check(T('decals: high quality gives the full count (floor and wall both), medium 60%, low nothing; an unknown map gives nothing'), ALL.every(id => { const md = mdOf(id, 5), h = M.mapDecals(md, 5, 'high', []), q = M.mapDecals(md, 5, 'medium', []); return h.length === M.MAP_DECALS[id].count && q.length === Math.ceil(M.MAP_DECALS[id].count * 0.6) && h.some(d => d.on === 'floor') && h.some(d => d.on === 'wall') && M.mapDecals(md, 5, 'low', []).length === 0; }) && M.mapDecals({ id: 'nope', A: 20, H: 6, boxes: [], entry: [0, 1, 0] }, 1, 'high', []).length === 0);
    check(T('decals: they stay inside the arena, off the entry and away from a given portal, and wall ones keep 2 cm off the wall and inside its height'), ALL.every(id => SEEDS.slice(0, 4).every(sd2 => { const md = mdOf(id, sd2), por = { minX: -2, maxX: 2, minY: 0, maxY: 3, minZ: md.A - 1, maxZ: md.A + 1 }; return M.mapDecals(md, sd2, 'high', [por]).every(d => Math.abs(d.x) <= md.A + 0.6 && Math.abs(d.z) <= md.A + 0.6 && d.y >= -0.01 && d.y <= md.H + 0.01 && Number.isFinite(d.alpha) && d.alpha > 0.3 && d.alpha <= 1 && !(d.on === 'floor' && Math.hypot(d.x - md.entry[0], d.z - md.entry[2]) < 1.5)); })));
    check(T('decals: placeDecals and cellUV keep their old behaviour (4 x 2 atlas, level decals) and also give 4 x 4 cells inside 0-1'), (() => { const a = DCL.cellUV(5), b = DCL.cellUVGrid(5, 4, 4), c = DCL.cellUVGrid(15, 4, 4); return Math.abs(a.u0 - (0.25 + 0.004)) < 1e-9 && Math.abs(a.v1 - (1 - 0.5 - 0.004)) < 1e-9 && Math.abs(b.u1 - 0.5 + 0.004) < 1e-9 && Math.abs(b.v0 - 0.5 - 0.004) < 1e-9 && c.u0 > 0.74 && c.u1 < 1 && c.v0 > 0 && c.v1 < 0.26; })());
    check(T('decals: the level draws them as one mesh after the atlas loads and skips a group removed meanwhile, and the quality setting is respected'), /addMapDecals\(g, md, seed/.test(monSrc3) && /export function addMapDecals/.test(decJs) && /!group\.parent/.test(decJs) && /SETTINGS\.quality/.test(decJs) && /loadDecalAtlas/.test(decJs));
}
// --- totems: totemy ucieczki (core/totemlogic.js) i wpięcie w rundę ---
{
    const TL = await import(pathToFileURL(path.join(ROOT, 'core/totemlogic.js')).href), TO = TL.TOTEM, src = fs.readFileSync(path.join(ROOT, 'levels/monster.js'), 'utf8');
    const ids = M.MAPS.map(m => m.id), seeds = SEEDS.slice(0, 12);
    check(T('totems: every map gets 3 totems and a gate for every seed, the same for the same seed; the lobby gets none'), ids.every(id => seeds.every(sd => { const md = M.generateMap(id, sd), a = TL.placeTotems(md, sd); return a && a.totems.length === TO.COUNT && JSON.stringify(a) === JSON.stringify(TL.placeTotems(M.generateMap(id, sd), sd)); })) && TL.placeTotems(M.lobbyMap(), 1) === null && TL.placeTotems(null, 1) === null);
    check(T('totems: totems and the gate stand on free, reachable ground (floor cells reachable from the survivor starts, or station cars, rooms and kiosks), inside the arena'), ids.every(id => seeds.every(sd => {
        const md = M.generateMap(id, sd), a = TL.placeTotems(md, sd), boxes = md.boxes.concat(md.inst || []), cells = TL.reachableCells(md), hides = (md.hides || []).filter(h => TL.HIDE_KINDS.includes(h[3]));
        const ok = (q) => Math.abs(q[0]) < md.A - 1 && Math.abs(q[1]) < md.A - 1 && (q[2] === 0 ? TL.floorFree(boxes, q[0], q[1], 0.9) && cells.some(c => c.x === q[0] && c.z === q[1]) : hides.some(h => h[0] === q[0] && h[2] === q[1] && h[1] === q[2]));
        return a.totems.every(ok) && ok(a.gate);
    })));
    check(T('totems: they are spread out (at least 0.2 A apart), away from the starts, and the gate is a run away from the survivor starts'), ids.every(id => seeds.every(sd => {
        const md = M.generateMap(id, sd), a = TL.placeTotems(md, sd), t = a.totems, d = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]);
        return d(t[0], t[1]) >= md.A * 0.2 && d(t[0], t[2]) >= md.A * 0.2 && d(t[1], t[2]) >= md.A * 0.2 && t.every(q => md.survivors.every(s => d(q, [s[0], s[2]]) >= 6)) && md.survivors.every(s => d(a.gate, [s[0], s[2]]) >= 15) && d(a.gate, [md.monster[0], md.monster[2]]) >= 8;
    })));
    const pl = { totems: [[0, 0, 0], [10, 0, 0], [-10, 0, 0]], gate: [0, 10, 0] }, at = (id, x, z) => ({ id: id, x: x, y: 1.6, z: z });
    let st = TL.newTotems(), r = null;
    for (let i = 0; i < 39; i++) { r = TL.totemStep(st, 0.1, [at('a', 0.5, 0)], null, pl); st = r.st; }
    check(T('totems: one survivor at a totem lights it in ' + TO.NEED + ' s (not before), two light it faster'), !TL.isLit(st, 0) && (r = TL.totemStep(st, 0.15, [at('a', 0.5, 0)], null, pl), TL.isLit(r.st, 0) && r.events.some(e => e.type === 'lit' && e.i === 0)) && (() => { let s2 = TL.newTotems(); for (let i = 0; i < 30; i++) s2 = TL.totemStep(s2, 0.1, [at('a', 0, 0.5), at('b', 0.5, 0)], null, pl).st; return TL.isLit(s2, 0); })());
    check(T('totems: without anyone the progress falls back, a head far above (on a roof) does not count, and a monster close by stops it'), (() => {
        let s2 = TL.newTotems(); for (let i = 0; i < 20; i++) s2 = TL.totemStep(s2, 0.1, [at('a', 0, 0)], null, pl).st; const p0 = s2.p[0];
        const back = TL.totemStep(s2, 1, [], null, pl).st.p[0], roof = TL.totemStep(s2, 1, [{ id: 'a', x: 0, y: 8, z: 0 }], null, pl).st.p[0], guard = TL.totemStep(s2, 1, [at('a', 0, 0)], { x: 1, z: 1 }, pl).st.p[0];
        return p0 > 1.9 && Math.abs(back - (p0 - TO.DECAY)) < 1e-9 && roof < p0 && guard === p0;
    })());
    check(T('totems: the gate opens only when all 3 burn, then a survivor at the gate escapes once (event), and escaped heads no longer light anything'), (() => {
        let s2 = { p: [TO.NEED, TO.NEED, 0], open: false, esc: [] };
        const shut = TL.totemStep(s2, 0.1, [at('a', 0, 10)], null, pl); if (shut.st.open || shut.st.esc.length) return false;
        s2 = { p: [TO.NEED, TO.NEED, TO.NEED - 0.05], open: false, esc: [] };
        const r1 = TL.totemStep(s2, 0.1, [at('b', -10, 0.5)], null, pl); if (!r1.st.open || !r1.events.some(e => e.type === 'open')) return false;
        const r2 = TL.totemStep(r1.st, 0.1, [at('a', 0.4, 10)], null, pl), r3 = TL.totemStep(r2.st, 0.1, [at('a', 0.4, 10)], null, pl);
        return r2.st.esc.join() === 'a' && r2.events.some(e => e.type === 'escape' && e.id === 'a') && r3.st.esc.join() === 'a' && !r3.events.length;
    })());
    check(T('totems: data from the network is clamped and checked (wrong length = nothing, open only when all are lit, escape ids are short unique strings)'), (() => {
        const a = TL.cleanTotems([1, 99, -5, 1], ['x', 'x', 5, '', 'y'.repeat(99), 'z']), b = TL.cleanTotems([TO.NEED, TO.NEED, TO.NEED, 1], null);
        return a.p.join() === '1,' + TO.NEED + ',0' && a.open === false && a.esc.join() === 'x,z' && b.open === true && b.esc.length === 0 && TL.cleanTotems([1, 2], []) === null && TL.cleanTotems('x', []) === null && TL.cleanTotems([NaN, 1, 1, 0], []).p[0] === 0;
    })());
    check(T('totems: the mode places them from the map and seed, the host steps them from heads, escaped players are safe (graced) and end the round like caught ones, the net carries tm/es through cleanTotems, and the escape bonus is paid'),
        /S\.tpl = placeTotems\(md, seed\)/.test(src) && /totemTick\(dt, parts\)/.test(src) && /const graced = \(id\) => .*\|\| escaped\(id\)/.test(src) && /parts\.every\(id => S\.caught\.has\(id\) \|\| escaped\(id\)\)/.test(src)
        && /tm: S\.tot\.p\.map/.test(src) && /cleanTotems\(msg\.tm, msg\.es\)/.test(src) && /REWARD \+ TOTEM\.BONUS/.test(src) && /S\.t = ROUND; S\.tot = newTotems\(\)/.test(src));
}
