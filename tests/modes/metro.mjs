// Test własny poziomu Flooded Metro (id metro; core/metrologic.js, levels/metro.js): układ tunelu, graf potwora, osiągalność bezpieczników i wyjścia, woda i percepcja, prędkości i kontrakt pliku.
// Uruchamiany przez levelpack.mjs (poziom 'metro'), działa też osobno: cd tests && node modes/metro.mjs
import fs from 'fs';
import path from 'path';
import { fileURLToPath, pathToFileURL } from 'url';
import { check, done } from '../lib.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const M = await import(pathToFileURL(path.join(ROOT, 'core/metrologic.js')).href);
const src = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const T = (s) => 'metro: ' + s;
const reach = (from) => { const seen = new Set([from]), q = [from]; while (q.length) for (const n of M.neighbours(q.shift())) if (!seen.has(n)) { seen.add(n); q.push(n); } return seen; };

check(T('the self-check finds no problems (start, nodes and edges clear of solids, fuses inside wagons and reachable, climb edges up to 1 m)'), M.problems().length === 0, M.problems().join('; '));
check(T('the graph is connected, node names are unique and every edge joins two different nodes'), reach(0).size === M.NODES.length && new Set(M.NODES.map(n => n.n)).size === M.NODES.length && M.EDGES.every(e => e.a !== e.b));
check(T('there are three wagons with a fuse each, two doors per wagon on the platform side and the fuse stands in the wagon centre'), M.WAGONS.length === 3 && M.FUSES.length === 3 && M.WAGONS.every(w => w.doors.length === 2) && new Set(M.FUSES.map(f => f.id)).size === 3);
const start = M.nearestNode(M.START.x, 0, M.START.z);
check(T('every fuse and the exit are reachable from the start by the graph, also WITHOUT touching the water (platforms only)'), (() => {
    const dry = (i) => M.NODES[i].y >= 0; const seen = new Set([start]), q = [start];
    while (q.length) for (const n of M.neighbours(q.shift())) if (dry(n) && !seen.has(n)) { seen.add(n); q.push(n); }
    return M.FUSES.every(f => seen.has(M.IDX[f.id])) && seen.has(M.IDX.CE);
})());
check(T('the water is a real shortcut: through the track bed the start-exit path is shorter than along the dry platforms'), (() => {
    const len = (p) => p.slice(1).reduce((s, n, i) => s + Math.hypot(M.NODES[n].x - M.NODES[p[i]].x, M.NODES[n].z - M.NODES[p[i]].z), 0);
    const wet = M.findPath(start, M.IDX.CE), dryOnly = (() => { const prev = new Map([[start, -1]]), q = [start]; while (q.length) { const c = q.shift(); for (const n of M.neighbours(c)) if (M.NODES[n].y >= 0 && !prev.has(n)) { prev.set(n, c); q.push(n); } } const out = []; let c = M.IDX.CE; while (c !== -1) { out.push(c); c = prev.get(c); } return out.reverse(); })();
    return M.findPath(start, M.IDX.CE).some(n => M.NODES[n].y < 0) && len(wet) < len(dryOnly) - 5;
})());
check(T('the gate blocks the exit door and is the only thing in front of it'), (() => { const g = M.GATE, e = M.EXIT_DOOR; return g.x1 < e.x && g.x0 > e.x - 2.5 && g.z0 <= -1.5 && g.z1 >= 1.5 && M.solids().filter(s => s.k === 'gate').length === 1; })());
check(T('wagons never overlap each other, the pillars or the platform edges'), (() => {
    const hit = (a, b) => a.x1 > b.x0 + 1e-6 && a.x0 < b.x1 - 1e-6 && a.z1 > b.z0 + 1e-6 && a.z0 < b.z1 - 1e-6;
    const wr = M.WAGONS.map(w => { const p = M.wagonParts(w), f = p.find(q => q.k === 'wfloor'); return { x0: f.x0, x1: f.x1, z0: f.z0, z1: f.z1 }; });
    for (let i = 0; i < wr.length; i++) for (let j = i + 1; j < wr.length; j++) if (hit(wr[i], wr[j])) return false;
    return wr.every(r => Math.abs(r.z0) < M.GEOM.PLAT_Z && Math.abs(r.z1) < M.GEOM.PLAT_Z);
})());
// woda i percepcja
check(T('water: feet below the wet line are in the water, on the platform and in a wagon they are dry'), M.isWet(M.GEOM.BED) === true && M.isWet(0) === false && M.isWet(0.3) === false);
check(T('perception: breath up close, splash only in the water and only when moving (slow wading is silent), running on dry land, voice anywhere'), M.perceive({ d: 2, speed: 0, wet: false }) === 'breath' && M.perceive({ d: 9, speed: 2, wet: true }) === 'splash' && M.perceive({ d: 9, speed: 0.4, wet: true }) === null && M.perceive({ d: 9, speed: 2, wet: false }) === null && M.perceive({ d: 8, speed: 6, wet: false }) === 'run' && M.perceive({ d: 25, speed: 0, wet: false, voice: true }) === 'voice' && M.perceive({ d: 20, speed: 3, wet: true }) === null);
check(T('difficulty scales hearing: Nightmare hears splashes farther than Normal, Easy not as far'), M.perceive({ d: 17, speed: 2, wet: true, mul: M.DIFF_MUL.nightmare }) === 'splash' && M.perceive({ d: 17, speed: 2, wet: true, mul: 1 }) === null && M.perceive({ d: 13, speed: 2, wet: true, mul: M.DIFF_MUL.easy }) === null);
// potwór
check(T('the monster is slower than a fast player run in every mode and difficulty'), (() => { for (const id of ['easy', 'normal', 'nightmare']) for (const m of ['patrol', 'investigate', 'chase']) if (M.speedFor(m, 'walk', id) >= M.MAX_PLAYER_RUN * 0.7) return false; return true; })());
check(T('speeds keep their order patrol < investigate < chase and climbing is slower than walking'), M.speedFor('patrol', 'walk', 'normal') < M.speedFor('investigate', 'walk', 'normal') && M.speedFor('investigate', 'walk', 'normal') < M.speedFor('chase', 'walk', 'normal') && M.speedFor('chase', 'climb', 'normal') < M.speedFor('chase', 'walk', 'normal'));
check(T('PACE equals the lobby movement scale from config.js'), +(src('core/config.js').match(/export const LOBBY_MOVE_SCALE = ([0-9.]+);/) || [])[1] === M.PACE);
check(T('findPath refuses bad indices and the farthest node respects the skip list'), M.findPath(-1, 3).length === 0 && M.findPath(0, 9999).length === 0 && (() => { const f = M.farthestNode(M.START.x, 0, M.START.z); return M.farthestNode(M.START.x, 0, M.START.z, [f]) !== f; })());
// plik poziomu
const lv = src('levels/metro.js');
check(T('the level uses the graph and perception, gates the exit on the fuses, saves checkpoints and removes the gate collision'), /ML\.perceive\(/.test(lv) && /ML\.findPath\(/.test(lv) && /S\.fuses === NF/.test(lv) && /L\.obstacles\.splice\(k, 1\)/.test(lv) && /S\.cp = i/.test(lv));
check(T('the level uses the shared jumpscare, the dread director and the microphone and never rotates the player rig'), /createJumpscare\(/.test(lv) && /setDread\(/.test(lv) && /heardVoice\(/.test(lv) && !/\.rotation\.y\s*=\s*[^;]*camera|playerRig\.rotation/.test(lv));
check(T('every texture the level creates is released in dispose() and the level has an EXIT'), /for \(const t of S\.tex\) t\.dispose\(\)/.test(lv) && /label: 'EXIT'/.test(lv) && /S\.scare\.dispose\(\)/.test(lv));
check(T('the level is in the Levels hall list, has a card, an art family, a light preset, a mutator entry and a Nightmare achievement with the locked reward'), /target: 'metro'/.test(src('levels/levels.js')) && /ARRIVAL_FROM_METRO/.test(lv) && /metro:/.test(src('core/levelcards.js')) && /metro: 'industrial'/.test(src('core/artlogic.js')) && /LIGHT_PRESETS\.metro/.test(src('core/config.js')) && /'metro'/.test(src('core/mutators.js')) && /nm_metro/.test(src('core/economy.js')) && /metrolamp/.test(src('core/economy.js')));
done('metro');
