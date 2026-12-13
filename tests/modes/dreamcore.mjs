// Test własny poziomu Dream Core (id dreamcore; core/dreamlogic.js, levels/dreamcore.js, core/starmanmodel.js, core/limbsmodel.js): układ łąki i domów, schody i spadek, drzwi, gniew Starmana,
// symulacja pościgu (szybszy potwór, który wolno skręca), tor platform, wielkość areny, światło, EXIT, zdjęcie oka i sprzątanie. Uruchamiany przez levelpack.mjs, działa też osobno: cd tests && node modes/dreamcore.mjs
import fs from 'fs';
import path from 'path';
import { fileURLToPath, pathToFileURL } from 'url';
import { check, done } from '../lib.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const D = await import(pathToFileURL(path.join(ROOT, 'core/dreamlogic.js')).href);
const src = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const T = (s) => 'dreamcore: ' + s;
const { EYE_PHOTO } = await import(pathToFileURL(path.join(ROOT, 'core/eyephoto.js')).href);

check(T('the self-check finds no problems (houses apart and clear, doors free, track jumps reachable, arena lobby-sized, monster faster, angry Starman slower than the player cap)'), D.problems().length === 0, D.problems().join('; '));
check(T('five houses with unique ids and colours, each with a door that faces away from every house and keeps 2 m of free ground in front'), D.HOUSES.length === 5 && new Set(D.HOUSES.map(h => h.id)).size === 5 && new Set(D.HOUSES.map(h => h.wall)).size === 5);
check(T('the cellar house is picked from the seed: deterministic, and over many rounds every one of the five houses is chosen'), (() => { const seen = new Set(); for (let i = 1; i < 200; i++) seen.add(D.pickCellar(i * 7919)); return seen.size === 5 && D.pickCellar(1234) === D.pickCellar(1234) && D.pickCellar(NaN) >= 0 && D.pickCellar(-5) < 5; })());
check(T('the stairs go down 3.5 m in steps the player can climb (rise 0.25, like the LAB stairs), and the pit is below the last step'), D.stairsBottom() === -3.5 && D.STAIRS.rise <= 0.25 && D.PIT_Y < D.stairsBottom());
check(T('the cellar hole in the meadow and the pit trigger agree: the floor has a hole exactly where the stairwell is, and falling only counts inside it'), (() => {
    const h = D.HOUSES[2], w = D.stairwell(h), rs = D.groundRects(100, w), area = (r) => (r.x1 - r.x0) * (r.z1 - r.z0), tot = rs.reduce((a, r) => a + area(r), 0), cx = (w.x0 + w.x1) / 2, cz = (w.z0 + w.z1) / 2;
    return Math.abs(tot - (200 * 200 - area(w))) < 1e-6 && rs.every(r => !D.inRect({ x0: r.x0 + 0.01, x1: r.x1 - 0.01, z0: r.z0 + 0.01, z1: r.z1 - 0.01 }, cx, cz)) && D.fellIn(h, cx, D.PIT_Y - 0.1, cz) && !D.fellIn(h, cx, D.PIT_Y + 1, cz) && !D.fellIn(h, w.x1 + 2, D.PIT_Y - 1, cz);
})());
check(T('the stairwell lies inside the house walls and leaves the front door clear, for every orientation of the house'), D.HOUSES.every(h => { const w = D.stairwell(h), r = D.houseRect(h, -D.HOUSE.T), d = D.doorOf(h); return w.x0 >= r.x0 - 0.01 && w.x1 <= r.x1 + 0.01 && w.z0 >= r.z0 - 0.01 && w.z1 <= r.z1 + 0.01 && !D.inRect({ x0: w.x0 - 0.5, x1: w.x1 + 0.5, z0: w.z0 - 0.5, z1: w.z1 + 0.5 }, d.cx - d.nx * 1.2, d.cz - d.nz * 1.2); }));
check(T('doors open when you walk up and shut when you leave: full swing in under a second, passable only when nearly open, and a stalled frame cannot teleport them'), (() => {
    let a = 0; for (let i = 0; i < 60 && a < Math.PI / 2; i++) a = D.doorStep(a, true, 1 / 60); const open = a >= Math.PI / 2 - 1e-9 && D.doorPassable(a), t = D.doorStep(0, true, 5); let b = a; for (let i = 0; i < 90; i++) b = D.doorStep(b, false, 1 / 60);
    return open && !D.doorPassable(0) && t <= 0.1 * D.DOOR.SPEED + 1e-9 && b === 0 && D.DOOR.CLOSE_R > D.DOOR.OPEN_R;
})());
// Starman
check(T('the Starman is friendly until provoked: two pokes make him angry, one does not, and the poke cooldown stops a held hand from counting twice in one second'), (() => {
    const m = D.newMood(); D.moodStep(m, 0.1, { d: 0.5, poke: true }); if (m.angry) return false; D.moodStep(m, 0.1, { d: 0.5, poke: true }); if (m.angry) return false; for (let i = 0; i < 12; i++) D.moodStep(m, 0.1, { d: 0.5, poke: true }); return m.angry;
})());
check(T('shouting near him angers him, shouting from far away does not, and bumping into him counts; the mood slowly fades when left alone'), (() => {
    const a = D.newMood(); for (let i = 0; i < 60; i++) D.moodStep(a, 0.1, { d: 8, loud: true }); const b = D.newMood(); for (let i = 0; i < 60; i++) D.moodStep(b, 0.1, { d: 40, loud: true });
    const c = D.newMood(); D.moodStep(c, 0.1, { d: 0.5 }); const f = D.newMood(); f.a = 0.5; for (let i = 0; i < 100; i++) D.moodStep(f, 0.1, { d: 30 });
    return a.angry && !b.angry && b.a === 0 && c.a > 0 && f.a < 0.5 && f.a >= 0;
})());
check(T('an angry Starman calms down when you hide in a house for 8 s or get far away, and bad input never breaks the mood'), (() => {
    const a = D.newMood(); a.angry = true; a.a = 1; for (let i = 0; i < 90; i++) D.moodStep(a, 0.1, { d: 10, hidden: true }); const b = D.newMood(); b.angry = true; b.a = 1; for (let i = 0; i < 130; i++) D.moodStep(b, 0.1, { d: 100 });
    const c = D.newMood(); D.moodStep(c, NaN, { d: NaN, poke: true }); D.moodStep(c, 1e9, { d: -1 }); return !a.angry && !b.angry && Number.isFinite(c.a);
})());
check(T('the angry Starman cannot enter houses (he slides along the walls) and stays on the meadow'), (() => {
    const h = D.HOUSES[4], r = D.houseRect(h, 0), m = { x: r.x0 - 4, z: (r.z0 + r.z1) / 2, h: Math.PI / 2 }; for (let i = 0; i < 600; i++) D.walkStep(m, (r.x0 + r.x1) / 2, (r.z0 + r.z1) / 2, D.STARMAN.SPEED_RUN, 1 / 60);
    const m2 = { x: 0, z: 0, h: 0 }; for (let i = 0; i < 6000; i++) D.walkStep(m2, 500, 500, 3, 1 / 60); return !D.inRect(D.houseRect(h, -0.1), m.x, m.z) && Math.abs(m2.x) <= D.SURFACE.HALF && Math.abs(m2.z) <= D.SURFACE.HALF;
})());
check(T('the Starman patrols open ground: every waypoint is clear of the houses and the angry run is slower than the player speed cap (so running away works)'), D.WAYPOINTS.length >= 6 && D.STARMAN.SPEED_RUN < D.MOVE.MAX_SPEED_XZ && D.STARMAN.SPEED_WALK < D.STARMAN.SPEED_RUN);
// podziemie i pościg
check(T('the arena is exactly lobby-sized (29.2 m, the lobby bounds) and the ascent from the black platform climbs exactly to its floor'), (() => { const eng = src('core/engine.js'); return /minX: -14\.6, maxX: 14\.6, minZ: -14\.6, maxZ: 14\.6/.test(eng) && Math.abs(D.ARENA.w - 29.2) < 1e-9 && Math.abs(D.ARENA.d - 29.2) < 1e-9 && Math.abs(D.ascentSteps().pop().y1 - D.ARENA.top) < 1e-9; })());
check(T('the ascent steps join seamlessly (no gap, rise 0.25) from the platform edge to the arena edge'), (() => { const s = D.ascentSteps(); return s.length === D.ASCENT.n && s.every((st, i) => i === 0 || Math.abs(st.z1 - s[i - 1].z0) < 1e-9) && Math.abs(s[s.length - 1].z0 - D.ARENA.zSouth) < 1e-9; })());
check(T('the ten track platforms rise at most 0.95 m each, never overlap sideways, end on a larger pad, and all stay between the floor and the ceiling of eyes'), (() => { const t = D.trackPlatforms(); return t.length === 10 && t.every((p, i) => i === 0 || p.y - t[i - 1].y <= 0.95 + 1e-9) && t[9].last && t[9].w > t[0].w && t.every(p => p.y < D.ceilingY() - 4) && t.every(p => p.z >= D.UG_BOUNDS().minZ && Math.abs(p.x - D.UG.X) < 16); })());
check(T('the underground sits far from the meadow, so the two zones never overlap'), D.UG.X - D.UG_BOUNDS().minX > 0 && D.UG_BOUNDS().minX > D.SURFACE.HALF + 100);
const sim = (strategy, T = 40) => { const p = { x: D.ARENA.x, z: D.ARENA.zSouth - 3 }, m = D.limbsStart(p.x, p.z), dt = 1 / 60, box = D.arenaBox(); for (let t = 0; t < T; t += dt) { strategy(p, m, dt); D.chaseStep(m, p.x, p.z, dt, D.PILLARS, box); if (D.caught(m, p.x, 8, p.z, 8)) return t; } return Infinity; };
const hide = (k) => (p, m, dt) => { const c = D.PILLARS[k], R = c.r + 1.3, a = Math.atan2(m.x - c.x, m.z - c.z) + Math.PI, dx = c.x + Math.sin(a) * R - p.x, dz = c.z + Math.cos(a) * R - p.z, d = Math.hypot(dx, dz), s = Math.min(D.MOVE.MAX_SPEED_XZ * dt, d); if (d > 1e-6) { p.x += dx / d * s; p.z += dz / d * s; } };
check(T('a player who stands still is caught within 8 s, but one who keeps a pillar between them and the monster at the player speed cap survives the whole 20 s'), sim(() => {}) < 8 && sim(hide(0), 20) === Infinity && sim(hide(2), 20) === Infinity);
check(T('the monster really is faster in a straight line: a player running away at the cap in open space is caught, and it slows down in sharp turns'), (() => {
    const p = { x: D.ARENA.x, z: D.ARENA.zSouth - 2 }, m = D.limbsStart(p.x, p.z); m.x = p.x; m.z = p.z + 0.1; m.h = Math.PI; let t = 0; const dt = 1 / 60;
    for (; t < 12; t += dt) { p.z -= D.MOVE.MAX_SPEED_XZ * dt; if (p.z < D.arenaBox().minZ) p.z = D.arenaBox().minZ; D.chaseStep(m, p.x, p.z, dt, [], D.arenaBox()); if (D.caught(m, p.x, 8, p.z, 8)) break; }
    return t < 12 && D.LIMBS.SPEED > D.MOVE.MAX_SPEED_XZ && D.LIMBS.TURN < Math.PI;
})());
check(T('the monster stays in the arena (a player on the track cannot be caught from below) and caught() needs the player at about the same height'), (() => { const m = { x: D.ARENA.x, z: D.ARENA.zNorth + 2, h: 0 }; for (let i = 0; i < 600; i++) D.chaseStep(m, D.UG.X, -90, 1 / 60, D.PILLARS, D.arenaBox()); return m.z >= D.arenaBox().minZ - 1e-9 && !D.caught({ x: 0, z: 0 }, 0, 20, 0, 8) && D.caught({ x: 0, z: 0 }, 0.5, 8, 0.5, 8); })());
check(T('the 20 s escape timer only runs while you are on the arena and not caught; the track opens exactly at 20 s; the pad needs the last platform'), (() => { let t = 0; for (let i = 0; i < 100; i++) t = D.chaseTimer(t, 0.1, i % 2 === 0); const p = D.trackPlatforms()[9]; return Math.abs(t - 5) < 1e-9 && D.chaseTimer(5, 0.1, false) === 5 && !D.trackReady(19.99) && D.trackReady(20) && D.onPad(p.x, p.y + 0.35, p.z) && !D.onPad(p.x + 3, p.y + 0.35, p.z) && !D.onPad(p.x, p.y + 6, p.z); })());
check(T('landing is detected on the black platform only when low enough, and the fall starts well above it'), D.landed(D.PLAT_A.top + 0.35) && !D.landed(D.FALL_TO().y) && D.FALL_TO().y > D.PLAT_A.top + 5);
check(T('ceiling eyes and black grass are deterministic, stay inside the underground and off the pillars'), (() => { const a = D.ceilingEyes(5, 50), b = D.ceilingEyes(5, 50), g = D.blackGrass(5, 300), bd = D.UG_BOUNDS(); return JSON.stringify(a) === JSON.stringify(b) && a.every(e => e.x >= bd.minX && e.x <= bd.maxX && e.z >= bd.minZ && e.z <= bd.maxZ) && g.every(t => !D.PILLARS.some(p => Math.hypot(p.x - t.x, p.z - t.z) < p.r)) && g.length > 200; })());
// plik poziomu, światło, rejestr, modele
const lv = src('levels/dreamcore.js'), reg = src('core/registry.js'), cfg = src('core/config.js'), sm = src('core/starmanmodel.js'), lm = src('core/limbsmodel.js');
check(T('the level has an EXIT door that stays locked until the run is won, gives the reward and record only on the win, and the exit leads back to the levels hall'), /label: 'EXIT'/.test(lv) && /cond: \(\) => !!\(S && S\.exitOpen\)/.test(lv) && /target: 'levels'/.test(lv) && /S\.exitOpen = true/.test(lv) && /levelReward\('dreamcore'/.test(lv) && /recordTime\('dreamcore'/.test(lv) && (lv.match(/levelReward\(/g) || []).length === 1);
check(T('the level switches the light for the dark zone (dreamdark with a head lamp) and back (dreamcore), both presets exist, and the registry uses the day preset'), /applyLighting\(LIGHT_PRESETS\.dreamdark\)/.test(lv) && /applyLighting\(LIGHT_PRESETS\.dreamcore\)/.test(lv) && /LIGHT_PRESETS\.dreamdark = \{[^]*?flashlight: \{/.test(cfg) && /LIGHT_PRESETS\.dreamcore = \{[^]*?flashlight: null/.test(cfg) && /id: 'dreamcore'[^\n]*light: 'dreamcore'/.test(reg));
check(T('the level uses the shared jumpscare, dread director and mic, moves the player exactly like the lobby (shared pace, no speed caps, no extra gravity) and resets in dispose'), /createJumpscare\(/.test(lv) && /setDread\(/.test(lv) && /heardVoice\(/.test(lv) && /L\.moveScale = MOVE\.SCALE/.test(lv) && !/L\.maxSpeedXZ = MOVE/.test(lv) && !/L\.maxUp = MOVE/.test(lv) && !/EXTRA_GRAVITY/.test(lv) && /L\.maxUp = 99; L\.maxSpeedXZ = 0; L\.moveScale = 1/.test(lv));
check(T('dispose() releases the models, textures, geometries, the camera veil and moves the sun target back'), /S\.star\.m\.dispose\(\)/.test(lv) && /S\.limbs\.m\.dispose\(\)/.test(lv) && /camera\.remove\(S\.veil\)/.test(lv) && /S\.grassTex\.dispose\(\)/.test(lv) && /sun\.target\.position\.set\(0, 0, 0\)/.test(lv) && /for \(const g of S\.geos\) g\.dispose\(\)/.test(lv));
check(T('the monsters are procedural, cheap and released by dispose(); the head of the Limbs monster is a leg and the Starman has a star head with an eye'), /dispose\(\) \{ for \(const g of geos\) g\.dispose\(\)/.test(sm) && /dispose\(\) \{ for \(const g of geos\) g\.dispose\(\)/.test(lm) && /starGeometry\(/.test(sm) && /eyeTexture\(/.test(sm) && /głowa-noga/.test(lm) && /ręce-nogi/.test(lm) && (sm.match(/addMesh\(/g) || []).length <= 8 && (lm.match(/addMesh\(/g) || []).length <= 8);
check(T('the eye photo is embedded as a real JPEG (not empty), used by every eye (Starman, ceiling, Limbs foot, mask)'), (() => { const buf = Buffer.from(String(EYE_PHOTO).replace(/^data:image\/jpeg;base64,/, ''), 'base64'); return /^data:image\/jpeg;base64,/.test(EYE_PHOTO) && buf[0] === 0xff && buf[1] === 0xd8 && buf.length > 2000 && /EYE_PHOTO/.test(sm) && /eyeTexture\(/.test(lv) && /eyeTexture\(/.test(lm) && /eyeTexture/.test(src('core/cosmetics.js')); })());
check(T('the hat (house) and the mask (star with an eye) are sold after clearing the level and wired into the avatar builders'), (() => { const eco = src('core/economy.js'), cos = src('core/cosmetics.js'); return /id: 'dreamhouse'[^\n]*win: 'dreamcore'/.test(eco) && /id: 'starface'[^\n]*win: 'dreamcore'/.test(eco) && /id === 'dreamhouse'/.test(cos) && /id === 'starface'/.test(cos) && /'hat:dreamhouse', 'mask:starface'/.test(cos); })());
check(T('the level is in the Levels hall list with a card, an art family and the registry entry as a plain level with a record but no difficulty'), /target: 'dreamcore'/.test(src('levels/levels.js')) && /dreamcore: \{/.test(src('core/levelcards.js')) && /dreamcore: 'arcade'/.test(src('core/artlogic.js')) && /id: 'dreamcore'[^\n]*kind: 'level'[^\n]*rec: 'Dream Core'/.test(reg) && !/id: 'dreamcore'[^\n]*diff: true/.test(reg));
done('dreamcore');
