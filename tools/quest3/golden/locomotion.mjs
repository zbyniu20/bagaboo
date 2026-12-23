// Wzorzec ruchu: uruchamia ORYGINALNY core/player.js na ustalonych próbkach śledzenia i zapisuje trajektorie.
// Użycie: node tools/quest3/golden/locomotion.mjs <plik wyjściowy>
import { register } from 'node:module';
import { writeFileSync } from 'node:fs';
register('./stub-hooks.mjs', import.meta.url);
globalThis.localStorage = { getItem: () => null, setItem: () => {} };
const S = await import('./stubs.mjs'), P = await import('../../../core/player.js'), { SETTINGS } = await import('../../../core/settings.js'), { MOD } = await import('../../../core/modstate.js'), BL = await import('../../../core/bodylogic.js');
const { THREE, L, camera, playerRig, STICK, LOG } = S;
P.buildHands({});
const r5 = (v) => Math.round(v * 1e5) / 1e5;
const box = (x, y, z, w, h, d, o) => Object.assign({ b: [x - w / 2, y - h / 2, z - d / 2, x + w / 2, y + h / 2, z + d / 2] }, o);
const FLOOR = box(0, -0.5, 0, 200, 1, 200);
// Machnięcie: dłoń nisko jedzie do tyłu (pcha), wysoko wraca do przodu
const swing = (t, hz, low, amp, side, headY) => { const p = ((t * hz) % 1 + 1) % 1, push = p < 0.5, u = push ? p * 2 : (p - 0.5) * 2; return [side, push ? headY - low : headY - low + 0.35 * Math.sin(u * Math.PI), push ? -amp + 2 * amp * u : amp - 2 * amp * u]; };
const rest = (side, headY) => [side, headY - 0.35, -0.3];
const run = (low = 0.92, amp = 0.35, hz = 1.4) => (t, h) => ({ l: swing(t, hz, low, amp, -0.25, h), r: swing(t + 0.5 / hz, hz, low, amp, 0.25, h) });
const both = (t0, dur, from, to, h, side) => (t) => { const u = Math.max(0, Math.min(1, (t - t0) / dur)); return [side, h + from[0] + (to[0] - from[0]) * u, from[1] + (to[1] - from[1]) * u]; };
const jump = (t, h) => { const c = t % 1.6; if (c < 0.8) return { l: rest(-0.25, h), r: rest(0.25, h) }; const f = both(0.8, 0.18, [-0.75, -0.1], [-1.15, 0.12], h, -0.25), g = both(0.8, 0.18, [-0.75, -0.1], [-1.15, 0.12], h, 0.25); return c < 1.0 ? { l: f(c), r: g(c) } : { l: rest(-0.25, h), r: rest(0.25, h) }; };
const climb = (t, h) => { const f = (tt, s) => { const p = (tt * 2.2) % 1; return p < 0.6 ? [s, h + 0.25 - 0.8 * p / 0.6, -0.55 + 0.25 * p / 0.6] : [s, h - 0.55 + 0.8 * (p - 0.6) / 0.4, p < 0.93 ? 0.2 : -0.3]; }; return { l: f(t, -0.2), r: f(t + 0.227, 0.2) }; };
const SC = [
    { id: 'fall', hz: 72, sec: 2, start: [0, 3, 0], hands: (t, h) => ({ l: rest(-0.25, h), r: rest(0.25, h) }) },
    ...[60, 72, 90, 120].map(hz => ({ id: 'run' + hz, hz, sec: 5, hands: (t, h) => t < 3.2 ? run()(t, h) : { l: rest(-0.25, h), r: rest(0.25, h) } })),
    { id: 'jump', hz: 72, sec: 5, hands: jump },
    { id: 'short', hz: 72, sec: 4, head: () => [0, 1.1, 0], hands: run(0.92, 0.3) },
    { id: 'tall', hz: 90, sec: 4, head: () => [0.1, 1.85, 0.05], hands: run(0.95, 0.4) },
    { id: 'climb', hz: 72, sec: 6, start: [0, 0.35, -1.0], obs: [box(0, 5, -2, 6, 10, 1)], hands: climb },
    { id: 'climb-slippery', hz: 72, sec: 5, start: [0, 0.35, -1.0], obs: [box(0, 5, -2, 6, 10, 1, { g: 0.4 })], hands: climb },
    { id: 'wall-bounce', hz: 72, sec: 4, start: [0, 0.35, 3], obs: [box(0, 2, -3, 8, 4, 1)], hands: run(0.92, 0.4, 1.8) },
    { id: 'steps', hz: 72, sec: 6, start: [0, 0.35, 2], obs: [0, 1, 2, 3, 4].map(i => box(0, 0.1 + i * 0.1, -0.5 - i * 0.6, 3, 0.2 + i * 0.2, 0.6)), hands: run(0.92, 0.35, 1.5) },
    { id: 'belly', hz: 72, sec: 5, head: (t) => [0, t < 2.2 ? 1.6 : 0.95, 0], hands: (t, h) => t < 2.1 ? run(0.93, 0.42, 1.8)(t, 1.6) : { l: rest(-0.4, h), r: rest(0.4, h) } },
    { id: 'dive', hz: 90, sec: 5, start: [0, 0.35, 0], head: (t) => [0, t < 1.02 || (t % 1.6 > 0.45 && t % 1.6 < 1.02) ? 1.6 : 1.0, 0], hands: (t) => jump(t, 1.6) },
    { id: 'paddle', hz: 72, sec: 5, head: (t) => [0, t < 2 ? 1.6 : 1.0, 0], hands: (t) => t < 2 ? run(0.93, 0.42, 1.8)(t, 1.6) : t < 2.15 ? { l: rest(-0.3, 1.0), r: rest(0.3, 1.0) } : run(0.5, 0.3, 1.2)(t, 1.0) },
    { id: 'tramp', hz: 72, sec: 4, tramp: [[-1, 0, -1, 1, 0.3, 1]], start: [0, 1, 0], hands: (t, h) => ({ l: [-0.25, h - 0.8, -0.1], r: [0.25, h - 0.8, -0.1] }) },
    { id: 'limits', hz: 72, sec: 4, lvl: { maxUp: 2.5, maxSpeedXZ: 2, moveScale: 1 }, hands: run(0.92, 0.4, 1.8) },
    { id: 'pit', hz: 72, sec: 4, start: [0, 5, 0], lvl: { floorY: -50 }, noFloor: true, obs: [box(0, 2, 0, 3, 0.4, 3)], hands: (t, h) => t < 1.2 ? { l: rest(-0.25, h), r: rest(0.25, h) } : run(0.92, 0.4, 1.6)(t, h) },
    { id: 'turn', hz: 72, sec: 5, stick: (t) => t < 1 ? 0 : t < 3 ? 0.8 : -1, hands: run() },
    { id: 'snap', hz: 72, sec: 4, snap: true, stick: (t) => t < 1 ? 0.05 : t < 2.5 ? 0.6 : -0.95, hands: run() },
    { id: 'boost', hz: 72, sec: 3, mod: { boost: true }, hands: run() },
    { id: 'big', hz: 72, sec: 4, mod: { size: 2 }, hands: run(0.92, 0.35) },
    { id: 'noslide', hz: 72, sec: 4, lvl: { noSlide: true }, head: (t) => [0, t < 2 ? 1.6 : 0.95, 0], hands: (t) => t < 2 ? run(0.93, 0.42, 1.8)(t, 1.6) : { l: rest(-0.3, 0.95), r: rest(0.3, 0.95) } },
    { id: 'glitch', hz: 72, sec: 3, hands: (t, h) => { const o = run()(t, h); if (Math.floor(t * 72) % 50 === 0) o.l[2] += 1.5; return o; } },   // skok śledzenia
    { id: 'hitch', hz: 72, sec: 4, dt: (i) => i % 60 === 59 ? 0.21 : 1 / 72, hands: run() },   // przycięcie klatki
    { id: 'stuck', hz: 72, sec: 7, start: [0, 0.35, 0], squeeze: 2, hands: (t, h) => ({ l: rest(-0.25, h), r: rest(0.25, h) }) }
];
const EVERY = 6, out = [];
for (const s of SC) {
    const lvl = Object.assign({ moveScale: 1.15 }, s.lvl), obstacles = (s.noFloor ? [] : [FLOOR]).concat(s.obs || []);
    // jedna sesja gry: stan modułu (standRef, lift, dive) przechodzi między scenariuszami, więc przed każdym jest 1 s spokoju z tą samą pozą co w C#
    L.gen++; for (const k of ['maxUp', 'maxSpeedXZ', 'floorY', 'noSlide', 'noGlide']) L[k] = lvl[k]; L.moveScale = lvl.moveScale;
    L.bounds = { minX: -90, maxX: 90, minZ: -90, maxZ: 90, maxY: 60 };
    const mk = (o) => ({ box3: new THREE.Box3(new THREE.Vector3(...o.b.slice(0, 3)), new THREE.Vector3(...o.b.slice(3))), grip: o.g });
    L.obstacles = obstacles.map(mk); L.trampolines = (s.tramp || []).map(b => mk({ b }));
    out.push(await runOne(s, lvl, obstacles));
}
// Każdy scenariusz w świeżym procesie dałby czysty stan, ale moduł trzyma go w zmiennych: scenariusz idzie w osobnym wątku
async function runOne(s, lvl, obstacles) {
    const only = process.argv[3]; if (!only) { const { execFileSync } = await import('node:child_process'); return JSON.parse(execFileSync(process.execPath, [process.argv[1], '-', s.id], { maxBuffer: 1 << 26 })); }
    if (only !== s.id) return null;
    MOD.boost = false; MOD.size = 1; Object.assign(MOD, s.mod); SETTINGS.snapTurn = !!s.snap;
    P.setPlayerPosition(...(s.start || [0, 0.35, 0]));
    const frames = [], n = Math.round(s.sec * s.hz); let t = 0;
    for (let i = 0; i < n; i++) {
        const dt = s.dt ? s.dt(i) : 1 / s.hz; t += dt;
        const head = (s.head ? s.head(t) : [0, 1.6, 0]).map(r5), h = s.hands(t, head[1]), l = h.l.map(r5), r = h.r.map(r5), stick = s.stick ? s.stick(t) : 0;
        if (s.squeeze && i === Math.round(s.squeeze * s.hz)) for (const b of [[-3, 0, -3, 0.05, 3, 3], [-0.05, 0, -3, 3, 3, 3]]) L.obstacles.push(mk2(b));
        camera.position.set(...head); P.controllers[0].position.set(...l); P.controllers[1].position.set(...r); STICK.x = stick;
        LOG.length = 0; P.updatePlayer(dt, t);
        const b = P.playerBody.position, v = P.playerBody.velocity, f = { i: [dt, ...head, ...l, ...r, stick] };
        if (i % EVERY === 0 || i === n - 1) f.o = [b.x, b.y, b.z, v.x, v.y, v.z, P.hands.L.position.x, P.hands.L.position.y, P.hands.L.position.z, P.hands.R.position.x, P.hands.R.position.y, P.hands.R.position.z, playerRig.position.x, playerRig.position.y, playerRig.position.z, BL.HEIGHT.lift, P.isGrounded() ? 1 : 0, P.isSliding() ? 1 : 0].map(x => +x.toPrecision(12));
        frames.push(f);
    }
    process.stdout.write(JSON.stringify({ id: s.id, start: s.start || [0, 0.35, 0], level: lvl, snap: !!s.snap, mod: s.mod || {}, squeezeAt: s.squeeze ? Math.round(s.squeeze * s.hz) : -1, obstacles, trampolines: s.tramp || [], frames }));
    process.exitCode = 0; return null;
}
function mk2(b) { return { box3: new THREE.Box3(new THREE.Vector3(...b.slice(0, 3)), new THREE.Vector3(...b.slice(3))) }; }
if (!process.argv[3]) { writeFileSync(process.argv[2], '[\n' + out.map(o => JSON.stringify(o)).join(',\n') + '\n]\n'); console.log(out.map(o => { const e = o.frames.at(-1).o; return o.id + ' end ' + e.slice(0, 3).map(v => v.toFixed(2)).join(',') + ' slid ' + o.frames.some(f => f.o && f.o[17]) + ' maxY ' + Math.max(...o.frames.filter(f => f.o).map(f => f.o[1])).toFixed(2); }).join('\n')); }
