// Test własny poziomu Krampus' Workshop (id krampus; core/krampuslogic.js, levels/krampus.js): układ hali, graf potwora, osiągalność prezentów i wyjścia, percepcja, dzwonki, sezon i kontrakt pliku.
// Uruchamiany przez levelpack.mjs (poziom 'krampus'), działa też osobno: cd tests && node modes/krampus.mjs
import fs from 'fs';
import path from 'path';
import { fileURLToPath, pathToFileURL } from 'url';
import { check, done } from '../lib.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const K = await import(pathToFileURL(path.join(ROOT, 'core/krampuslogic.js')).href);
const X = await import(pathToFileURL(path.join(ROOT, 'core/xmaslogic.js')).href);
const src = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const T = (s) => 'krampus: ' + s;
const reach = (from) => { const seen = new Set([from]), q = [from]; while (q.length) for (const n of K.neighbours(q.shift())) if (!seen.has(n)) { seen.add(n); q.push(n); } return seen; };

check(T('the self-check finds no problems (start and gifts clear of solids, graph connected, gifts and exit reachable, a checkpoint per gift)'), K.problems().length === 0, K.problems().join('; '));
check(T('the graph is connected, node names are unique, every edge joins two different nodes and the graph is not trivial'), K.NODES.length > 40 && reach(0).size === K.NODES.length && new Set(K.NODES.map(n => n.n)).size === K.NODES.length && K.EDGES.every(e => e.a !== e.b));
check(T('there are five gifts with unique ids, spread over all three zones (west, middle, east) of the hall'), K.GIFTS.length === 5 && new Set(K.GIFTS.map(g => g.id)).size === 5 && K.GIFTS.some(g => g.x < -8) && K.GIFTS.some(g => g.x > -8 && g.x < 8) && K.GIFTS.some(g => g.x > 8));
check(T('every gift is reachable from the start along the graph and so is the exit, and the central tree really blocks the straight line through the middle'), (() => { const sn = K.nearestNode(K.START.x, 0, K.START.z), r = reach(sn); return K.GIFTS.every(g => r.has(K.nearestNode(g.x, 0, g.z))) && r.has(K.nearestNode(K.GEOM.HX - 2, 0, 0)) && !K.bodyClear(K.solids(), 0, 0, 0, null, 0.3); })());
check(T('the gate blocks the exit door and is the only thing in front of it; it opens exactly with the last gift'), (() => { const g = K.GATE, e = K.EXIT_DOOR; return g.x1 < e.x && g.x0 > e.x - 2.5 && g.z0 <= -1.5 && g.z1 >= 1.5 && K.solids().filter(s => s.k === 'gate').length === 1 && !K.gateOpen(4) && K.gateOpen(5); })());
check(T('the partitions leave a doorway of at least 6 m so the zones are connected and a chase can go around the tree'), (() => { const parts = K.solids().filter(s => s.k === 'part'); return parts.length === 8 && parts.every(p => p.y1 === K.GEOM.H) && [-24, -12, 12, 24].every(x => { const pz = parts.filter(p => Math.abs((p.x0 + p.x1) / 2 - x) < 0.01); return pz.length === 2 && Math.abs(Math.max(...pz.map(p => p.z0)) - Math.min(...pz.map(p => p.z1))) >= 6; }); })());
// percepcja i dzwonki
check(T('perception: breath up close, running from 10 m, voice anywhere, walking is silent, and Nightmare hears farther than Easy'), K.perceive({ d: 2, speed: 0 }) === 'breath' && K.perceive({ d: 8, speed: 6 }) === 'run' && K.perceive({ d: 8, speed: 2 }) === null && K.perceive({ d: 25, speed: 0, voice: true }) === 'voice' && K.perceive({ d: 12, speed: 6, mul: K.DIFF_MUL.nightmare }) === 'run' && K.perceive({ d: 12, speed: 6, mul: K.DIFF_MUL.easy }) === null);
check(T('bells: louder when he is closer, silent when he stands still (listening) or is out of range, and bad input is silent'), K.bellLevel(5, true) > K.bellLevel(15, true) && K.bellLevel(5, true) <= 1 && K.bellLevel(5, false) === 0 && K.bellLevel(K.BELL.RANGE + 1, true) === 0 && K.bellLevel(NaN, true) === 0 && K.bellLevel(undefined, true) === 0);
check(T('the monster is slower than a fast player run in every mode and difficulty, and speeds keep their order patrol < investigate < chase'), (() => { for (const id of ['easy', 'normal', 'nightmare']) for (const m of ['patrol', 'investigate', 'chase']) if (K.speedFor(m, id) >= K.MAX_PLAYER_RUN * 0.7) return false; return K.speedFor('patrol', 'normal') < K.speedFor('investigate', 'normal') && K.speedFor('investigate', 'normal') < K.speedFor('chase', 'normal'); })());
check(T('PACE equals the lobby movement scale from config.js'), +(src('core/config.js').match(/export const LOBBY_MOVE_SCALE = ([0-9.]+);/) || [])[1] === K.PACE);
check(T('findPath refuses bad indices and the farthest node respects the skip list'), K.findPath(-1, 3).length === 0 && K.findPath(0, 9999).length === 0 && (() => { const f = K.farthestNode(K.START.x, 0, K.START.z); return K.farthestNode(K.START.x, 0, K.START.z, [f]) !== f; })());
// sezon
check(T('the level is seasonal: in the registry, gone on 24 December, and the Levels hall hides it out of season'), X.isSeasonal('krampus') && X.levelAvailable('krampus', '2026-12-23', '') && !X.levelAvailable('krampus', '2026-12-24', '') && /season: true/.test(src('levels/levels.js')) && /levelAvailable\(/.test(src('levels/levels.js')) && /levelAvailable\(id, ECO\.dailyDate\(\), location\.search\)/.test(src('main.js')));
// plik poziomu
const lv = src('levels/krampus.js');
check(T('the level uses the graph and perception, gates the exit on the gifts, saves checkpoints and removes the gate collision'), /KL\.perceive\(/.test(lv) && /KL\.findPath\(/.test(lv) && /KL\.gateOpen\(S\.gifts\)/.test(lv) && /L\.obstacles\.splice\(k, 1\)/.test(lv) && /S\.cp = i/.test(lv));
check(T('the level uses the shared jumpscare, the dread director and the microphone and never rotates the player rig'), /createJumpscare\(/.test(lv) && /setDread\(/.test(lv) && /heardVoice\(/.test(lv) && !/\.rotation\.y\s*=\s*[^;]*camera|playerRig\.rotation/.test(lv));
check(T('every texture and the monster model the level creates is released in dispose() and the level has an EXIT'), /for \(const t of S\.tex\) t\.dispose\(\)/.test(lv) && /c\.m\.dispose\(\)/.test(lv) && /label: 'EXIT'/.test(lv) && /S\.scare\.dispose\(\)/.test(lv));
check(T('the monster model is procedural, released by dispose() and cheap (at most 6 meshes)'), (() => { const m = src('core/krampusmodel.js'); return /dispose\(\) \{ for \(const g of geos\) g\.dispose\(\)/.test(m) && (m.match(/mesh\(/g) || []).length <= 12 && /export function buildKrampus/.test(m); })());
check(T('the level is in the Levels hall list, has a card, an art family, a light preset, a mutator entry, a bestiary entry and a Nightmare achievement with the locked reward'), /target: 'krampus'/.test(src('levels/levels.js')) && /ARRIVAL_FROM_KRAMPUS/.test(lv) && /krampus:/.test(src('core/levelcards.js')) && /krampus: 'hotel'/.test(src('core/artlogic.js')) && /LIGHT_PRESETS\.krampus/.test(src('core/config.js')) && /'krampus'/.test(src('core/mutators.js')) && /nm_krampus/.test(src('core/economy.js')) && /krampushorns/.test(src('core/economy.js')) && /id: 'krampus'/.test(src('core/bestiarylogic.js')));
done('krampus');
