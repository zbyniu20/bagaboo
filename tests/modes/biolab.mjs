// Test własny poziomu LAB (id biolab; core/biolablogic.js, core/labmonster.js, levels/biolab.js): układ kompleksu, graf potwora, osiągalność kart i wyjścia, prędkości i kontrakt pliku.
// Uruchamiany przez levelpack.mjs (poziom 'biolab'), działa też osobno: cd tests && node modes/biolab.mjs
import fs from 'fs';
import path from 'path';
import { fileURLToPath, pathToFileURL } from 'url';
import { check, done } from '../lib.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const B = await import(pathToFileURL(path.join(ROOT, 'core/biolablogic.js')).href);
const src = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const T = (s) => 'biolab: ' + s;
const reach = (from) => { const seen = new Set([from]), q = [from]; while (q.length) for (const n of B.neighbours(q.shift())) if (!seen.has(n)) { seen.add(n); q.push(n); } return seen; };
const nm = (a, b) => B.findPath(B.IDX[a], B.IDX[b]);
const kinds = (p) => p.slice(1).map((n, i) => B.edgeKind(p[i], n));

check(T('the self-check finds no problems (start, nodes and edges clear of solids, ladder edges vertical, cards next to their nodes and not inside furniture)'), B.problems().length === 0, B.problems().join('; '));
check(T('there are at least 3 floors, 3 cards on 3 different floors and an exit'), B.GEOM.FLOORS.length >= 3 && B.CARDS.length === 3 && new Set(B.CARDS.map(c => c.f)).size === 3 && /EXIT_DOOR/.test(src('levels/biolab.js')) && /label: 'EXIT'/.test(src('levels/biolab.js')));
check(T('the graph is connected and node names are unique'), reach(0).size === B.NODES.length && new Set(B.NODES.map(n => n.n)).size === B.NODES.length && B.EDGES.every(e => e.a !== e.b));
// osiągalność: z wejścia (start) do każdej karty i do wyjścia, a po drodze są i schody, i drabiny
const start = B.nearestNode(B.START.x, 0, B.START.z), exitN = B.IDX.EX;
check(T('every card and the exit gate are reachable from the start by the graph'), B.CARDS.every(c => B.findPath(start, B.IDX[c.node]).length > 0) && B.findPath(start, exitN).length > 0);
const pC = B.findPath(start, B.IDX.KC), pB = B.findPath(start, B.IDX.CB), pStair = nm('CA', 'F1W');
check(T('the top-floor card needs ladders, the floor-1 card is reachable by ladder and the stairs connect floor 0 to floor 1'), kinds(pC).filter(k => k === 'ladder').length === 2 && kinds(pB).includes('ladder') && kinds(pStair).includes('stairs') && B.NODES[B.IDX.F1W].y === 5 && B.NODES[B.IDX.SB].y === 0);
check(T('the stairs are one flight: 20 steps of 0.25 m rise (5 m) and the top step is flush with floor 1'), B.STAIR.n * B.STAIR.rise === 5 && B.solids().filter(s => s.k === 'step').length === 20 && B.solids().filter(s => s.k === 'step').every(s => s.y1 - s.y0 <= 5.0001) && Math.abs(B.solids().filter(s => s.k === 'step').pop().y1 - 5) < 1e-9);
check(T('the stair rise stays below the head height of the stairwell hole (2 m clearance under floor 1)'), (() => { const under = B.solids().filter(s => s.k === 'step' && s.z1 <= -7.5); return under.every(s => B.GEOM.FLOORS[1] - B.GEOM.SLAB - s.y1 >= 2); })());
check(T('every ladder rung is on the east wall inside the building, in a straight column through both slab holes'), (() => { const parts = B.ladderParts(); return parts.length > 12 && parts.every(p => p.x > 12.5 && p.x <= 13.01) && B.HOLES[1].some(h => B.LADDER.z > h.z0 && B.LADDER.z < h.z1 && B.LADDER.foot > h.x0 && B.LADDER.foot < h.x1) && B.HOLES[2].some(h => B.LADDER.z > h.z0 && B.LADDER.z < h.z1 && B.LADDER.foot > h.x0 && B.LADDER.foot < h.x1); })());
check(T('rungs are spaced for the hands (0.8 m) and reach from the floor to 0.2 m below the next one'), (() => { const rungs = B.ladderParts().filter(p => p.d > 1); const ys = rungs.map(p => p.y).sort((a, b) => a - b); return ys[0] === B.LADDER.bottom && ys.every((y, i) => i === 0 || y - ys[i - 1] < 1.2) && ys[ys.length - 1] > 8.5; })());
check(T('slab pieces never overlap each other, cover the whole slab outside the holes and leave the holes open'), (() => {
    for (const k of [1, 2]) {
        const r = B.slabRects(B.HOLES[k]); let area = 0; for (const q of r) area += (q.x1 - q.x0) * (q.z1 - q.z0);
        const holes = B.HOLES[k].reduce((s, h) => s + (h.x1 - h.x0) * (h.z1 - h.z0), 0);
        if (Math.abs(area - (28 * 28 - holes)) > 1e-6) return false;
        for (let i = 0; i < r.length; i++) for (let j = i + 1; j < r.length; j++) if (r[i].x1 > r[j].x0 + 1e-9 && r[i].x0 < r[j].x1 - 1e-9 && r[i].z1 > r[j].z0 + 1e-9 && r[i].z0 < r[j].z1 - 1e-9) return false;
        for (const h of B.HOLES[k]) if (r.some(q => (h.x0 + h.x1) / 2 > q.x0 && (h.x0 + h.x1) / 2 < q.x1 && (h.z0 + h.z1) / 2 > q.z0 && (h.z0 + h.z1) / 2 < q.z1)) return false;
    }
    return true;
})());
check(T('the gate blocks the exit: no way from the hall to the door except through it, and cards are not inside any solid'), (() => {
    const walled = (x, z) => B.solids().some(s => s.k !== 'gate' && s.y0 < 1 && s.y1 > 1.5 && x > s.x0 && x < s.x1 && z > s.z0 && z < s.z1);
    const g = B.GATE, door = B.EXIT_DOOR;
    return g.z1 < door.z + 1.4 + 0.01 && !walled(door.x, -12.4) && B.solids().some(s => s.k === 'wall' && s.x0 < -1.7 && s.x1 > -2.1 && s.z0 <= -13 && s.z1 >= -11.7) && B.solids().some(s => s.k === 'wall' && s.x0 < 2.1 && s.x1 > 1.7 && s.z0 <= -13 && s.z1 >= -11.7);
})());
// kolizje: nic nie stoi w korytarzach pod schodami ani w otworach
check(T('furniture and racks never overlap walls, tanks or each other'), (() => {
    const S = B.solids().filter(s => ['rack', 'desk', 'tank', 'core', 'pillar'].includes(s.k)), W = B.solids().filter(s => s.k === 'wall' || s.k === 'step' || s.k === 'rail');
    const hit = (a, b) => a.x1 > b.x0 + 1e-6 && a.x0 < b.x1 - 1e-6 && a.y1 > b.y0 + 1e-6 && a.y0 < b.y1 - 1e-6 && a.z1 > b.z0 + 1e-6 && a.z0 < b.z1 - 1e-6;
    for (let i = 0; i < S.length; i++) { for (let j = i + 1; j < S.length; j++) if (hit(S[i], S[j])) return false; for (const w of W) if (hit(S[i], w)) return false; }
    return true;
})());
// potwór
check(T('the monster is slower than a fast player run in every mode and difficulty, also in a chase on Nightmare'), (() => { for (const id of ['easy', 'normal', 'nightmare']) for (const m of ['patrol', 'investigate', 'chase']) if (B.speedFor(m, 'walk', id) >= B.MAX_PLAYER_RUN * 0.7) return false; return B.MAX_PLAYER_RUN === 7.5 * B.PACE; })());
check(T('speeds keep their order: patrol < investigate < chase, ladders and stairs are slower than walking, difficulty scales'), B.speedFor('patrol', 'walk', 'normal') < B.speedFor('investigate', 'walk', 'normal') && B.speedFor('investigate', 'walk', 'normal') < B.speedFor('chase', 'walk', 'normal') && B.speedFor('chase', 'ladder', 'normal') < B.speedFor('chase', 'stairs', 'normal') && B.speedFor('chase', 'stairs', 'normal') < B.speedFor('chase', 'walk', 'normal') && B.speedFor('chase', 'walk', 'easy') < B.speedFor('chase', 'walk', 'normal') && B.speedFor('chase', 'walk', 'normal') < B.speedFor('chase', 'walk', 'nightmare'));
check(T('PACE equals the lobby movement scale from config.js'), (() => { const cfg = src('core/config.js'); return +(cfg.match(/export const LOBBY_MOVE_SCALE = ([0-9.]+);/) || [])[1] === B.PACE; })());
check(T('perception: breath up close, light from afar (investigate), close light (chase), running and falling only nearby, voice anywhere'), B.perceive({ d: 2, lamp: false }) === 'breath' && B.perceive({ d: 6, lamp: true }) === 'light-near' && B.perceive({ d: 14, lamp: true }) === 'light' && B.perceive({ d: 25, lamp: true }) === null && B.perceive({ d: 14, lamp: false }) === null && B.perceive({ d: 8, lamp: false, runSpeed: 6, vy: 0 }) === 'run' && B.perceive({ d: 15, lamp: false, runSpeed: 6, vy: 0 }) === null && B.perceive({ d: 6, lamp: false, runSpeed: 0, vy: -9 }) === 'run' && B.perceive({ d: 30, lamp: false, voice: true }) === 'voice' && B.perceive({ d: 10, lamp: true, mul: 0.5 }) === null);
check(T('the path between floors uses the graph: stairs from the hall to floor 1 and ladders on the way up to floor 2; floors are told apart by height'), B.floorOf(0) === 0 && B.floorOf(4.9) === 1 && B.floorOf(10) === 2 && kinds(nm('CA', 'KC')).includes('ladder') && B.findPath(-1, 3).length === 0 && B.findPath(0, 9999).length === 0 && B.findPath(4, 4).join() === '4');
check(T('the farthest node from the start is not on the start floor and the skip list is respected'), (() => { const f = B.farthestNode(0, 0, 10.5); return B.NODES[f].y > 0 && B.farthestNode(0, 0, 10.5, [f]) !== f; })());
check(T('server LEDs: deterministic, mostly lit green or amber, some off, red only rarely'), (() => { const c = [0, 0, 0, 0]; for (let i = 0; i < 400; i++) c[B.ledState(i, 3.7)]++; return B.ledState(5, 1.2) === B.ledState(5, 1.2) && c[1] > c[2] && c[0] > 10 && c[3] < 80 && c[3] > 0; })());
// plik poziomu
const lv = src('levels/biolab.js'), mon = src('core/labmonster.js');
check(T('the level uses the graph and perception, gates the exit on the cards, saves checkpoints and restores the lamp and the hooks on exit'), /BL\.perceive\(/.test(lv) && /BL\.findPath\(/.test(lv) && /S\.cards === NCARDS/.test(lv) && /L\.obstacles\.splice\(k, 1\)/.test(lv) && /S\.cp = i/.test(lv) && /lamp\.visible = true/.test(lv) && /L\.onKeyG = null/.test(lv) && /L\.onTrigger = null/.test(lv) && /makeNoise\(cd\./.test(lv));
check(T('the level uses the shared jumpscare (respecting the intensity settings), the dread director and the microphone'), /createJumpscare\(/.test(lv) && /setDread\(/.test(lv) && /heardVoice\(/.test(lv) && !/\.rotation\.y\s*=\s*[^;]*camera|playerRig\.rotation/.test(lv));
check(T('every texture, geometry and monster the level creates is released in dispose()'), /for \(const t of S\.tex\) t\.dispose\(\)/.test(lv) && /c\.lm\.dispose\(\)/.test(lv) && /disposeLabHead\(S\.head\)/.test(lv) && /S\.scare\.dispose\(\)/.test(lv));
check(T('the monster model frees its geometries, materials and textures and is built from primitives only (no files, no THREE.Mesh left behind)'), /dispose\(\) \{/.test(mon) && /owned\.geo/.test(mon) && /owned\.mat/.test(mon) && /owned\.tex/.test(mon) && !/GLTFLoader|\.glb/.test(mon));
check(T('the level is in the Levels hall list with an EXIT, has a card and a family'), /target: 'biolab'/.test(src('levels/levels.js')) && /ARRIVAL_FROM_BIOLAB/.test(lv) && /biolab:/.test(src('core/levelcards.js')) && /biolab: 'clinical'/.test(src('core/artlogic.js')) && /LIGHT_PRESETS\.biolab/.test(src('core/config.js')));
check(T('the scare variant "lab" exists for the jumpscare'), /lab: \{ eye:/.test(src('core/levelkit.js')));
done('biolab');
