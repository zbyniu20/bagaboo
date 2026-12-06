// ==========================================
// POZIOM: FLOODED METRO (zalany tunel metra)
// Dwa perony, zalane torowisko między nimi i trzy wagony z bezpiecznikami (core/metrologic.js: cała bryła to lista prostopadłościanów z solids()). Z trzema bezpiecznikami
// otwiera się zapora przed drzwiami EXIT na wschodnim końcu. Konduktor słyszy: w wodzie każdy szybszy ruch chlapie (skrót przez torowisko jest głośny), na suchym peronie dopiero bieg,
// a do tego głos z mikrofonu i podniesiony bezpiecznik. Chodzi po grafie węzłów (perony, wagony, torowisko). Wolno stać i skradać się: powolny ruch w wodzie jest cichy.
// ==========================================
import { THREE, L, tex, addCrispBlock } from '../core/engine.js';
import * as T from '../core/textures.js';
import { buildMannequin, addMonsterFace } from '../core/mannequin.js';
import { swapModel } from '../core/glbmonster.js';
import { levelReward, recordTime, diffOf } from '../core/economy.js';
import { toast } from '../core/terminal.js';
import { hintMeshes } from '../core/hints.js';
import { setPlayerPosition, releaseAll } from '../core/player.js';
import * as SFX from '../core/audio.js';
import { buzz } from '../core/haptics.js';
import { createGhost } from '../core/runkit.js';
import { createEvents } from '../core/events.js';
import { ARRIVAL_FROM_METRO } from './levels.js';
import { buildDoor, cameraPanel, panelBg, drawInstructions, createJumpscare, introSeen, takeRespawn, addStoryProps } from '../core/levelkit.js';
import { setDread, heardVoice } from '../core/ambience.js';
import * as ML from '../core/metrologic.js';

const { HX, HZ, H, BED } = ML.GEOM;
const FUSES = ML.FUSES, NF = FUSES.length;
const REWARD_FIRST = 3400, REWARD_REPEAT = 340, INTRO_TIME = 10, CATCH_DIST = 1.15, LOSE_TIME = 6, PICK_R = 1.0;
const IRON = 0x2b2b30;
const STYLE = {   // rodzaj bryły -> [kolor, tekstura, kolor krawędzi]
    bed: [0x2c3236, 'floorWet', 0x0a0c0e], plat: [0x7b8086, 'floor', 0x101214], cross: [0x7b8086, 'floor', 0x101214], ceil: [0x34383c, 'wall', 0x080a0c], wall: [0x5a6068, 'wall', 0x0c0e10], pillar: [0x6a7076, 'wall', 0x0c0e10],
    wfloor: [0x3a3a40, 'wall', 0x0a0a0c], wroof: [0x2e4a5a, 'wall', 0x0a1218], wwall: [0x3c5a6c, 'wall', 0x0a1218], wend: [0x2a3a46, 'wall', 0x0a1218], bench: [0x8a5a2a, 'wood', 0x1a0e04], gate: [IRON, 'wall', 0xff3030]
};
export const info = { id: 'metro', name: 'Flooded Metro', spawn: [ML.START.x, 1.0, ML.START.z] };
let S = null;
// Punkty odrodzenia po bezpiecznikach (Easy i Normal): peron przy wagonie
const CHECKPOINTS = [{ x: -22, z: -7.8 }, { x: -10, z: 7.8 }, { x: 10, z: -7.8 }];

// ---------- BUDOWA ----------
function build3D() {
    for (const s of ML.solids()) {
        const st = STYLE[s.k] || STYLE.wall, t = st[1] === 'wood' ? tex.wood : (st[1] === 'floor' ? tex.floor : (st[1] === 'floorWet' ? tex.floorWet : tex.wall));
        const b = addCrispBlock((s.x0 + s.x1) / 2, (s.y0 + s.y1) / 2, (s.z0 + s.z1) / 2, s.x1 - s.x0, s.y1 - s.y0, s.z1 - s.z0, st[0], st[2], t);
        if (s.k === 'gate') { S.gate = b; S.gateOb = L.obstacles[L.obstacles.length - 1]; }
    }
}
// Woda: półprzezroczysta tafla nad torowiskiem (bez kolizji), lekko faluje tekstura
function buildWater() {
    const geo = new THREE.PlaneGeometry(2 * (HX - ML.GEOM.CROSS), 2 * ML.GEOM.PLAT_Z), mat = new THREE.MeshStandardMaterial({ color: 0x1a3a40, roughness: 0.08, metalness: 0.4, transparent: true, opacity: 0.62, depthWrite: false });
    const w = new THREE.Mesh(geo, mat); w.rotation.x = -Math.PI / 2; w.position.set(0, BED + 0.4, 0); L.root.add(w); S.water = w;
}
// Szyny, podkłady i tablice (instancje, bez kolizji), lampy z migotaniem i światła awaryjne
function buildDecor() {
    const R = T.mkRng(6161), m4 = new THREE.Matrix4(), dark = new THREE.MeshStandardMaterial({ color: 0x2a2c30, roughness: 0.5, metalness: 0.7 });
    const n = 56, sleepers = new THREE.InstancedMesh(new THREE.BoxGeometry(0.2, 0.08, 2.0), new THREE.MeshStandardMaterial({ color: 0x3a2a1c, roughness: 0.9 }), n * 2);
    for (let i = 0; i < n; i++) for (let k = 0; k < 2; k++) { m4.makeTranslation(-HX + ML.GEOM.CROSS + 1 + i * 1.0, BED + 0.04, k ? -3.7 : 3.7); sleepers.setMatrixAt(i * 2 + k, m4); }
    L.root.add(sleepers);
    for (const z of [-4.4, -3.0, 3.0, 4.4]) { const r = new THREE.Mesh(new THREE.BoxGeometry(2 * (HX - ML.GEOM.CROSS), 0.1, 0.07), dark); r.position.set(0, BED + 0.13, z); L.root.add(r); }
    S.lamps = [];
    for (const x of [-24, -8, 8, 24]) for (const z of [-7.2, 7.2]) {
        const l = new THREE.PointLight(0xbfe8d8, 16, 17, 1.7); l.position.set(x, H - 0.6, z); L.root.add(l);
        const f = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.08, 0.2), new THREE.MeshStandardMaterial({ color: 0xdff8ee, emissive: 0xbfe8d8, emissiveIntensity: 1.4 })); f.position.copy(l.position); f.position.y = H - 0.1; L.root.add(f);
        S.lamps.push({ l: l, ph: R() * 6 + x });
    }
    for (const [x, z] of [[-31, 0], [30.5, 0]]) { const l = new THREE.PointLight(x < 0 ? 0xff5a3a : 0xff3a2a, 10, 10, 1.8); l.position.set(x, 3.2, z); L.root.add(l); }
    const ex = new THREE.PointLight(0xfff0d0, 9, 9, 1.6); ex.position.set(HX - 2.4, 2.4, 0); L.root.add(ex);
    // Tablice stacji (jedna scalona siatka tekstury na ścianach bocznych)
    const sc = T.makeCanvas(512, 96), cx = sc.getContext('2d'); cx.fillStyle = '#0c2a3a'; cx.fillRect(0, 0, 512, 96); cx.fillStyle = '#e8f4ff'; cx.font = 'bold 54px sans-serif'; cx.textAlign = 'center'; cx.textBaseline = 'middle'; cx.fillText('FLOODED  LINE 9', 256, 50);
    const sign = new THREE.CanvasTexture(sc); S.tex.push(sign);
    for (const s of [-1, 1]) for (const x of [-20, 0, 20]) { const m = new THREE.Mesh(new THREE.PlaneGeometry(4, 0.75), new THREE.MeshBasicMaterial({ map: sign })); m.position.set(x, 3.4, s * (HZ - 0.03)); m.rotation.y = s < 0 ? 0 : Math.PI; L.root.add(m); }
}
function buildFuses() {
    hintMeshes('metro:fuse', 'metro-fuse', () => S.fuseMesh, 'Walk up to the fuse to take it. It rings out loudly!', 9);
    S.fuseMesh = FUSES.map((p) => {
        const g = new THREE.Group(); g.position.set(p.x, p.y, p.z);
        g.add(new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.45, 12), new THREE.MeshStandardMaterial({ color: 0xffc040, emissive: 0xe08a10, emissiveIntensity: 1.6 })));
        for (const y of [-0.2, 0.2]) { const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.06, 12), new THREE.MeshStandardMaterial({ color: 0x2a2a30, metalness: 0.7, roughness: 0.4 })); cap.position.y = y; g.add(cap); }
        const l = new THREE.PointLight(0xffb040, 8, 8, 1.8); g.add(l); L.root.add(g); return g;
    });
}
function addConductor(i, startNode) {
    const m = buildMannequin(T.mkRng(7300 + i)); m.group.scale.set(1.15, 1.45, 1.15); L.root.add(m.group);
    m.group.traverse(o => { if (o.isMesh && o.material) o.material = new THREE.MeshStandardMaterial({ color: 0x14181c, roughness: 1 }); });
    addMonsterFace(m.head, { width: 0.058, open: 0.05, teeth: 12, toothColor: 0xd8d8c8, long: 1.5, tears: 0x6a0a0a }); swapModel(m, 'blind');
    for (const sx of [-1, 1]) { const e = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex.dot, color: 0x60ffd0, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })); e.scale.set(0.13, 0.13, 1); e.position.set(sx * 0.04, 0.152, 0.11); m.head.add(e); }
    const n = ML.NODES[startNode], c = { m: m, node: startNode, last: startNode, path: [], mode: 'patrol', pos: new THREE.Vector3(n.x, n.y, n.z), dir: 0, wait: 3, noticeT: 0, lostT: 0, huntT: 0, stepT: 0, goal: -1, repath: 0 };
    m.group.position.copy(c.pos); S.bots.push(c);
}

export function build() {
    L.spawn = info.spawn.slice();
    L.bounds = { minX: -HX + 0.8, maxX: HX - 0.8, minZ: -HZ + 0.8, maxZ: HZ - 0.8, maxY: H - 0.3 };
    const df = diffOf('metro');
    S = { df: df, ghost: createGhost('metro'), ev: createEvents('metro', { skip: ['fog'] }), clock: 0, runT: 0, introT: INTRO_TIME, phase: 'intro', fuses: 0, got: FUSES.map(() => false), tex: [],
        bots: [], cp: -1, caughtT: -1, leaving: false, hudT: 0, seen: 0, pvy: 0, wadeT: 0, wet: false };
    build3D(); buildWater(); buildDecor(); buildFuses();
    addConductor(0, ML.farthestNode(ML.START.x, 0, ML.START.z));
    setDread(() => S.bots.map(b => b.m.group.position), { hide: (on) => S.bots.forEach(b => { b.m.group.visible = !on; }) });
    buildDoor({ x: -HX + 0.03, z: 4, rotY: Math.PI / 2, label: 'LEVELS', color: '#bfe8ff', wood: 0x2a3238, portal: { target: 'levels', spawn: ARRIVAL_FROM_METRO, onEnter: () => toast('Back to the levels') } });
    buildDoor({ x: ML.EXIT_DOOR.x, z: ML.EXIT_DOOR.z, rotY: -Math.PI / 2, label: 'EXIT', color: '#ff9a60', glow: 0xff7030, wood: 0x2a1e18, light: true, portal: { target: 'levels', spawn: ARRIVAL_FROM_METRO, onEnter: finish } });
    S.hud = cameraPanel(1024, 200, 0.42, 0.082, 0.2, -0.75, 990);
    S.intro = cameraPanel(1280, 820, 1.0, 0.64, -0.04, -1.05, 995); S.intro.last = -1;
    S.scare = createJumpscare({ seed: 9494, variant: 'warden' });
    if (df.id !== 'normal') toast('Difficulty: ' + df.name + (df.checkpoints ? '' : ' (no checkpoints, a second Conductor after 2 fuses)'), df.color);
    addStoryProps({ seed: 303, count: 22, corpses: 2 });   // krew, ślady, napisy i ciała (core/levelkit.js)
}

// ---------- PRZEBIEG ----------
function finish() {
    if (S.leaving) return; S.leaving = true;
    toast('You made it out of the metro!', '#9ae8ff');
    levelReward('metro', REWARD_FIRST, REWARD_REPEAT, 'escaping the metro');
    S.ghost.finish(recordTime('metro', S.runT) && !S.carried, S.runT);
}
function caught() {
    if (S.caughtT >= 0) return;
    S.caughtT = 0; S.scare.trigger(); releaseAll(); buzz('both', 1, 400);
    toast('The Conductor found you...', '#e0533f');
}
const mul = () => ML.DIFF_MUL[S.df.id] || 1;
// Hałas: Konduktorzy w zasięgu idą sprawdzić miejsce
function makeNoise(x, y, z, range) {
    for (const c of S.bots) {
        if (c.mode === 'chase') continue;
        if (Math.hypot(x - c.pos.x, y - c.pos.y, z - c.pos.z) < range * mul()) { c.mode = 'investigate'; c.goal = ML.nearestNode(x, y - 1, z); c.wait = 0; replan(c, c.goal); }
    }
}
function takeFuse(i, p) {
    S.got[i] = true; S.fuses++; S.fuseMesh[i].visible = false; SFX.scream && SFX.scream(S.fuseMesh[i].position); buzz('both', 0.8, 250);
    toast('Fuse ' + S.fuses + '/' + NF + '. The wagon rang like a bell!', '#ffd27a');
    makeNoise(FUSES[i].x, FUSES[i].y, FUSES[i].z, ML.SENSE.FUSE);
    if (S.df.checkpoints) { S.cp = i; toast('Checkpoint saved', '#7fc47f'); }
    if (S.fuses === 2 && S.df.id === 'nightmare' && S.bots.length < 2) { addConductor(1, ML.farthestNode(p.x, p.y - 1, p.z)); toast('A second Conductor wakes up...', '#ff4a2a'); SFX.stinger && SFX.stinger(); }
    if (S.fuses === NF) {
        const k = L.obstacles.indexOf(S.gateOb); if (k >= 0) L.obstacles.splice(k, 1);
        if (S.gateOb.body) S.gateOb.body.position.y = -50;
        S.gate.visible = false; SFX.bell && SFX.bell();
        toast('The power is back! Run to the EXIT in the east!', '#9ae8ff');
    }
}

// ---------- POTWÓR ----------
function replan(c, goal) {
    const from = ML.nearestNode(c.pos.x, c.pos.y, c.pos.z);
    let path = ML.findPath(from, goal);
    if (path.length > 1) {
        const a = ML.NODES[path[0]], b = ML.NODES[path[1]], dab = Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z), dcb = Math.hypot(c.pos.x - b.x, c.pos.y - b.y, c.pos.z - b.z);
        if (dcb < dab) path = path.slice(1);
    }
    c.path = path.length > 1 && path[0] === from && Math.hypot(c.pos.x - ML.NODES[from].x, c.pos.y - ML.NODES[from].y, c.pos.z - ML.NODES[from].z) < 0.05 ? path.slice(1) : path;
}
function patrolTarget(c, p) {
    const cur = ML.nearestNode(c.pos.x, c.pos.y, c.pos.z);
    if (c.huntT > 0 && p) { const pn = ML.nearestNode(p.x, p.y - 1, p.z), ns = ML.neighbours(pn).concat([pn]); return ns[(Math.random() * ns.length) | 0]; }
    let g = cur; for (let k = 0; k < 6 && g === cur; k++) g = (Math.random() * ML.NODES.length) | 0;
    return g;
}
function moveConductor(c, dt) {
    if (!c.path.length) return false;
    const tn = ML.NODES[c.path[0]], dx = tn.x - c.pos.x, dy = tn.y - c.pos.y, dz = tn.z - c.pos.z, dist = Math.hypot(dx, dy, dz);
    const kind = ML.edgeKind(c.last, c.path[0]), sp = ML.speedFor(c.mode === 'chase' ? 'chase' : (c.mode === 'investigate' ? 'investigate' : 'patrol'), kind, S.df.id), step = sp * dt;
    if (dist <= step) { c.pos.set(tn.x, tn.y, tn.z); c.last = c.path[0]; c.node = c.path.shift(); }
    else { c.pos.x += dx / dist * step; c.pos.y += dy / dist * step; c.pos.z += dz / dist * step; if (Math.hypot(dx, dz) > 0.05) c.dir = Math.atan2(dx, dz); }
    return true;
}
function startChase(c) {
    c.mode = 'chase'; c.lostT = 0; c.repath = 0; c.wait = 0; c.noticeT = 0;
    SFX.growl && SFX.growl({ x: c.pos.x, y: c.pos.y + 1.5, z: c.pos.z }); buzz('both', 0.5, 160);
}
function thinkConductors(dt, p, ctx) {
    const feetY = p.y - 1.0, speed = S.dbgSpeed !== undefined ? S.dbgSpeed : Math.hypot(ctx.body.velocity.x, ctx.body.velocity.z), vy = ctx.body.velocity.y, wet = ML.isWet(feetY);
    let seenBy = 0;
    if (S.pvy < -4 && vy > -2 && wet) { makeNoise(p.x, p.y, p.z, 20); toast('SPLASH! That was loud.', '#ffb070'); buzz('both', 0.6, 160); }
    S.pvy = vy; S.wet = wet;
    if (wet && speed > ML.SENSE.SPLASH_MOVE) { S.wadeT -= dt; if (S.wadeT <= 0) { S.wadeT = 0.45; SFX.step(0.35, { x: p.x, y: BED + 0.2, z: p.z }); } }
    for (const c of S.bots) {
        const d = Math.hypot(p.x - c.pos.x, p.y - (c.pos.y + 1.0), p.z - c.pos.z), pn = ML.nearestNode(p.x, feetY, p.z);
        const cue = ML.perceive({ d: d, speed: speed, wet: wet, voice: heardVoice(d, S.df.id === 'nightmare' ? 1.3 : 1), mul: mul() });
        if (cue === 'breath') { if (c.mode !== 'chase') startChase(c); c.lostT = 0; }
        else if (cue) { if (c.mode === 'chase') c.lostT = 0; else if (c.mode !== 'investigate' || c.goal !== pn) { c.mode = 'investigate'; c.goal = pn; c.wait = 0; replan(c, pn); } }
        else if (c.mode === 'chase') { c.lostT += dt; if (c.lostT > LOSE_TIME) { c.mode = 'patrol'; c.huntT = 14; c.wait = 1.5; c.path = []; toast('It lost you. Stay quiet...', '#7fc47f'); } }
        if (c.mode === 'chase') {
            seenBy++; c.repath -= dt;
            if (c.repath <= 0) { c.repath = 0.35; replan(c, pn); }
            if (!c.path.length && Math.abs(p.y - (c.pos.y + 1.0)) < 2.4) {
                const dx = p.x - c.pos.x, dz = p.z - c.pos.z, dd = Math.hypot(dx, dz), st = ML.speedFor('chase', null, S.df.id) * dt; if (dd > 0.01) { c.pos.x += dx / dd * Math.min(st, dd); c.pos.z += dz / dd * Math.min(st, dd); c.dir = Math.atan2(dx, dz); }
            } else moveConductor(c, dt);
        } else if (c.path.length) { moveConductor(c, dt); }
        else if (c.wait > 0) { c.wait -= dt; c.dir += Math.sin(S.clock * 2) * dt * 0.8; }
        else if (c.mode === 'investigate') { c.mode = 'patrol'; c.huntT = 10; c.wait = 2.2; }
        else { const g = patrolTarget(c, p); c.huntT = Math.max(0, c.huntT - 5); c.wait = 1.2 + Math.random() * 2.5; replan(c, g); }
        c.stepT -= dt; if (c.stepT <= 0 && c.path.length && d < 26) { c.stepT = c.mode === 'chase' ? 0.3 : 0.7; SFX.step(0.5, { x: c.pos.x, y: c.pos.y + 0.1, z: c.pos.z }); }
        if (d < CATCH_DIST) { caught(); return; }
        if (d < 14) SFX.heartbeat(Math.max(0, 1 - d / 14) * 0.9);
    }
    S.seen = seenBy;
}
function resetConductors(p) { S.bots.forEach((c, i) => { const n = ML.farthestNode(p[0], p[1], p[2], i === 0 ? null : [S.bots[0].node]), q = ML.NODES[n]; c.pos.set(q.x, q.y, q.z); c.node = c.last = n; c.path = []; c.mode = 'patrol'; c.wait = 3; c.noticeT = 0; c.lostT = 0; c.huntT = 0; }); }

// ---------- CO KLATKĘ ----------
const INTRO = [
    'The tunnel is flooded. Find 3 fuses, one in each stalled wagon.',
    'Walk along the platforms (dry, quiet) or wade through the water (fast, loud).',
    'Fast movement in the water splashes. Move slowly and it hears nothing.',
    'The Conductor also hears running, voices and a fuse being taken.',
    'With all 3 fuses the gate at the east end opens. Reach the EXIT.'
];
export function update(dt, t, ctx) {
    if (!S || S.leaving) return;
    S.clock += dt; const p = ctx.body.position;
    S.ev.update(dt, S.phase === 'play' && S.caughtT < 0);
    S.scare.update(dt);
    if (S.introSkip === undefined) { S.introSkip = introSeen('metro'); if (S.introSkip) S.introT = Math.min(S.introT, 3); }
    if (S.introT > 0) {
        S.introT -= dt;
        const sec = Math.max(0, Math.ceil(S.introT));
        if (sec !== S.intro.last) { S.intro.last = sec; drawInstructions(S.intro, 'Flooded Metro', INTRO, 'The Conductor wakes in ' + sec + ' s', { bg: 'rgba(6,14,18,0.92)', border: '#40c0d0', title: '#d8f8ff', text: '#d0e4ea', footer: '#ff6020', size: 28 }); }
        S.intro.mesh.visible = S.introT > 0 && !S.introSkip;
        if (S.introT <= 0) { S.phase = 'play'; toast('Find 3 fuses. Mind the water!', '#9ae8ff'); }
    }
    if (S.phase === 'play' && S.caughtT < 0) S.runT += dt;
    S.ghost.tick(dt, p, S.phase === 'play' && S.caughtT < 0);
    S.fuseMesh.forEach((g, i) => { if (!S.got[i]) { g.rotation.y = t * 1.4; g.position.y = FUSES[i].y + Math.sin(t * 2 + i) * 0.08; if (Math.hypot(p.x - FUSES[i].x, p.z - FUSES[i].z) < PICK_R && Math.abs(p.y - FUSES[i].y) < 1.6) takeFuse(i, p); } });
    for (const lp of S.lamps) lp.l.intensity = 16 * (0.78 + 0.22 * Math.sin(t * 9 + lp.ph) * Math.sin(t * 3.1 + lp.ph));
    if (S.water) S.water.position.y = BED + 0.4 + Math.sin(t * 0.8) * 0.01;
    if (S.caughtT >= 0) {
        S.caughtT += dt;
        if (S.caughtT > 1.6) {
            if (S.cp >= 0 && takeRespawn(S)) {
                const q = CHECKPOINTS[S.cp]; setPlayerPosition(q.x, 1.0, q.z); resetConductors([q.x, 0, q.z]); S.caughtT = -1; S.carried = true; toast('Back at the last wagon. The Conductor lost you.', '#7fc47f');
            } else { S.leaving = true; ctx.goto('metro'); return; }
        }
        animate(t); return;
    }
    if (S.phase === 'play') thinkConductors(dt, p, ctx);
    animate(t);
    S.hudT -= dt; if (S.hudT <= 0) { S.hudT = 0.15; drawHud(); }
}
function animate(t) { for (const c of S.bots) { c.m.group.position.set(c.pos.x, c.pos.y + (c.path.length ? Math.abs(Math.sin(t * 6)) * 0.04 : 0), c.pos.z); c.m.group.rotation.y = c.dir; } }
function fmt(s) { s = Math.max(0, Math.floor(s)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); }
function drawHud() {
    const x = S.hud.ctx; panelBg(S.hud, 'rgba(6,14,18,0.72)');
    x.textBaseline = 'middle'; x.textAlign = 'left';
    x.font = 'bold 78px "Courier New", monospace'; x.fillStyle = '#d8f8ff'; x.fillText(fmt(S.runT), 30, 74);
    if (S.df.id !== 'normal') { x.font = 'bold 22px "Courier New", monospace'; x.fillStyle = S.df.color; x.fillText(S.df.name.toUpperCase(), 330, 18); }
    x.font = 'bold 34px "Courier New", monospace'; x.fillStyle = S.fuses === NF ? '#7fff90' : '#ffd27a'; x.fillText('Fuses ' + S.fuses + '/' + NF, 330, 50);
    x.font = 'bold 26px "Courier New", monospace';
    let msg = 'Water splashes. Move slowly.', col = '#d0e4ea';
    if (S.fuses === NF) { msg = 'RUN to the EXIT in the east!'; col = '#7fff90'; }
    else if (S.seen > 0) { msg = 'IT IS COMING! Break away!'; col = '#ff4a2a'; }
    else if (S.wet) { msg = 'In the water: it hears every splash.'; col = '#40c0d0'; }
    x.fillStyle = col; x.fillText(msg, 330, 108);
    S.hud.update();
}
export const testState = () => S;   // dla testów: dostęp do stanu poziomu
export const debugSpeed = (v) => { if (S) S.dbgSpeed = v; };   // test: podstawia prędkość ciała gracza (fizyka w programowym renderze ją nadpisuje)
export function dispose() {
    if (S) { S.ev.dispose(); S.ghost.dispose(); S.hud.dispose(); S.intro.dispose(); S.scare.dispose(); for (const t of S.tex) t.dispose(); }
    S = null;
}
