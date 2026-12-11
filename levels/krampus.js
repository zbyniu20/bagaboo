// ==========================================
// POZIOM: KRAMPUS' WORKSHOP (świąteczny, dostępny od 1 do 23 grudnia: core/xmaslogic.js)
// Zamrożony warsztat Mikołaja: trzy strefy rozdzielone przegrodami, choinka pośrodku, skrzynie, regały i taśmociągi jako osłona (core/krampuslogic.js: cała bryła to lista
// prostopadłościanów z solids()). Znajdź 5 zepsutych prezentów; z piątym otwiera się zapora przed drzwiami EXIT na wschodzie. Krampus chodzi po grafie węzłów i słyszy oddech z bliska,
// bieg, głos z mikrofonu i podniesiony prezent (dzwoni jak dzwonek). Jego dzwonki słychać z daleka, a gdy milkną, stoi i nasłuchuje: wolno stać i skradać się.
// ==========================================
import { THREE, L, tex, addCrispBlock } from '../core/engine.js';
import * as T from '../core/textures.js';
import { levelReward, recordTime, diffOf } from '../core/economy.js';
import { toast } from '../core/terminal.js';
import { hintMeshes } from '../core/hints.js';
import { setPlayerPosition, releaseAll } from '../core/player.js';
import * as SFX from '../core/audio.js';
import { buzz } from '../core/haptics.js';
import { createGhost } from '../core/runkit.js';
import { createEvents } from '../core/events.js';
import { ARRIVAL_FROM_KRAMPUS } from './levels.js';
import { buildDoor, cameraPanel, panelBg, drawInstructions, createJumpscare, introSeen, takeRespawn, addStoryProps } from '../core/levelkit.js';
import { setDread, heardVoice } from '../core/ambience.js';
import { buildKrampus } from '../core/krampusmodel.js';
import * as KL from '../core/krampuslogic.js';

const { HX, HZ, H } = KL.GEOM;
const GIFTS = KL.GIFTS, NG = GIFTS.length;
const REWARD_FIRST = 3200, REWARD_REPEAT = 320, INTRO_TIME = 10, CATCH_DIST = 1.15, LOSE_TIME = 6, PICK_R = 1.0;
const STYLE = {   // rodzaj bryły -> [kolor, tekstura, kolor krawędzi]
    floor: [0x6a4a32, 'wood', 0x1a1008], ceil: [0x2a1a18, 'wall', 0x080404], wall: [0x7a4a3c, 'wall', 0x140806], part: [0x8a5a44, 'wall', 0x140806],
    belt: [0x3a3a42, 'wall', 0x0a0a0c], crate: [0x9a6a3a, 'wood', 0x1a0e04], shelf: [0x6a4a2a, 'wood', 0x120a04], tree: [0x1f6a2c, 'wall', 0x0a2a10], gate: [0xa01818, 'wall', 0xff3030]
};
export const info = { id: 'krampus', name: "Krampus' Workshop", spawn: [KL.START.x, 1.0, KL.START.z] };
let S = null;

// ---------- BUDOWA ----------
function build3D() {
    for (const s of KL.solids()) {
        const st = STYLE[s.k] || STYLE.wall, t = st[1] === 'wood' ? tex.wood : tex.wall;
        const b = addCrispBlock((s.x0 + s.x1) / 2, (s.y0 + s.y1) / 2, (s.z0 + s.z1) / 2, s.x1 - s.x0, s.y1 - s.y0, s.z1 - s.z0, st[0], st[2], t);
        if (s.k === 'gate') { S.gate = b; S.gateOb = L.obstacles[L.obstacles.length - 1]; }
    }
}
// Światła (ciepłe, lekko migoczące bez stroba), choinka z bombkami i gwiazdą (sprite'y i jedna kula), dekoracje warsztatu
function buildDecor() {
    const R = T.mkRng(7171);
    S.lamps = [];
    for (const x of [-30, -18, -6, 6, 18, 30]) for (const z of [-12, 12]) {
        const l = new THREE.PointLight(0xffd8a0, 24, 20, 1.6); l.position.set(x, H - 0.7, z); L.root.add(l);
        const f = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.08, 0.3), new THREE.MeshStandardMaterial({ color: 0xfff0d0, emissive: 0xffd8a0, emissiveIntensity: 1.3 })); f.position.set(x, H - 0.1, z); L.root.add(f);
        S.lamps.push({ l: l, ph: R() * 6 + x });
    }
    const red = new THREE.PointLight(0xff3a2a, 9, 11, 1.8); red.position.set(-1.5, 2.2, 1.5); L.root.add(red);
    const green = new THREE.PointLight(0x30e060, 7, 10, 1.8); green.position.set(1.5, 3.2, -1.5); L.root.add(green);
    const ex = new THREE.PointLight(0xfff0d0, 9, 9, 1.6); ex.position.set(HX - 2.4, 2.4, 0); L.root.add(ex);
    const cols = [0xff3030, 0x40a0ff, 0xffc830, 0xff7ad0, 0x40ff80], mats = cols.map(c => new THREE.SpriteMaterial({ map: tex.dot, color: c, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
    S.bulbs = [];
    KL.TREE.tiers.forEach(([side, y0, y1], ti) => {
        for (let k = 0; k < 6; k++) {
            const a = k * 1.05 + ti * 0.5, r = side / 2 + 0.1, sp = new THREE.Sprite(mats[(k + ti) % mats.length]); sp.scale.set(0.2, 0.2, 1);
            sp.position.set(KL.TREE.x + Math.cos(a) * r, y0 + (y1 - y0) * (0.25 + 0.5 * ((k * 7) % 5) / 4), KL.TREE.z + Math.sin(a) * r); L.root.add(sp); S.bulbs.push(sp);
        }
    });
    S.mats = mats;
    const star = new THREE.Mesh(new THREE.OctahedronGeometry(0.3, 0), new THREE.MeshBasicMaterial({ color: 0xffd040, toneMapped: false })); star.scale.set(1, 1.3, 0.4); star.position.set(KL.TREE.x, 4.65, KL.TREE.z); L.root.add(star); S.star = star;
    const sc = T.makeCanvas(512, 96), cx = sc.getContext('2d'); cx.fillStyle = '#3a0c0c'; cx.fillRect(0, 0, 512, 96); cx.fillStyle = '#ffe8c0'; cx.font = 'bold 50px sans-serif'; cx.textAlign = 'center'; cx.textBaseline = 'middle'; cx.fillText("SANTA'S WORKSHOP", 256, 50);
    const sign = new THREE.CanvasTexture(sc); S.tex.push(sign);
    for (const x of [-26, -10, 10, 26]) { const m = new THREE.Mesh(new THREE.PlaneGeometry(4, 0.75), new THREE.MeshBasicMaterial({ map: sign })); m.position.set(x, 4.4, -HZ + 0.03); L.root.add(m); }
}
function buildGifts() {
    hintMeshes('krampus:gift', 'krampus-gift', () => S.giftMesh, 'Walk up to the gift to take it. It jingles loudly!', 9);
    S.giftMesh = GIFTS.map((p, i) => {
        const g = new THREE.Group(); g.position.set(p.x, p.y, p.z);
        g.add(new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.4, 0.46), new THREE.MeshStandardMaterial({ color: 0xc02020, emissive: 0x601010, emissiveIntensity: 1.2 })));
        const rib = new THREE.MeshStandardMaterial({ color: 0xffd040, emissive: 0xc08a10, emissiveIntensity: 1.4 });
        g.add(new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.42, 0.08), rib), new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.42, 0.5), rib));
        const bow = new THREE.Mesh(new THREE.OctahedronGeometry(0.1, 0), rib); bow.position.y = 0.27; g.add(bow);
        const l = new THREE.PointLight(0xffb040, 8, 8, 1.8); g.add(l); L.root.add(g); return g;
    });
}
function addKrampus(i, startNode) {
    const m = buildKrampus(); L.root.add(m.group);
    const n = KL.NODES[startNode], c = { m: m, node: startNode, last: startNode, path: [], mode: 'patrol', pos: new THREE.Vector3(n.x, n.y, n.z), dir: 0, wait: 3, lostT: 0, huntT: 0, stepT: 0, bellT: 0, goal: -1, repath: 0, moving: false, spd: 0 };
    m.group.position.copy(c.pos); S.bots.push(c);
}
export function build() {
    L.spawn = info.spawn.slice();
    L.bounds = { minX: -HX + 0.8, maxX: HX - 0.8, minZ: -HZ + 0.8, maxZ: HZ - 0.8, maxY: H - 0.3 };
    const df = diffOf('krampus');
    S = { df: df, ghost: createGhost('krampus'), ev: createEvents('krampus', { skip: ['fog'] }), clock: 0, runT: 0, introT: INTRO_TIME, phase: 'intro', gifts: 0, got: GIFTS.map(() => false), tex: [],
        bots: [], cp: -1, caughtT: -1, leaving: false, hudT: 0, seen: 0 };
    build3D(); buildDecor(); buildGifts();
    addKrampus(0, KL.farthestNode(KL.START.x, 0, KL.START.z));
    setDread(() => S.bots.map(b => b.m.group.position), { hide: (on) => S.bots.forEach(b => { b.m.group.visible = !on; }) });
    buildDoor({ x: -HX + 0.03, z: 6, rotY: Math.PI / 2, label: 'LEVELS', color: '#ffd8b0', wood: 0x4a2a22, portal: { target: 'levels', spawn: ARRIVAL_FROM_KRAMPUS, onEnter: () => toast('Back to the levels') } });
    buildDoor({ x: KL.EXIT_DOOR.x, z: KL.EXIT_DOOR.z, rotY: -Math.PI / 2, label: 'EXIT', color: '#ff9a60', glow: 0xff7030, wood: 0x2a1e18, light: true, portal: { target: 'levels', spawn: ARRIVAL_FROM_KRAMPUS, onEnter: finish } });
    S.hud = cameraPanel(1024, 200, 0.42, 0.082, 0.2, -0.75, 990);
    S.intro = cameraPanel(1280, 820, 1.0, 0.64, -0.04, -1.05, 995); S.intro.last = -1;
    S.scare = createJumpscare({ seed: 9595, variant: 'warden' });
    if (df.id !== 'normal') toast('Difficulty: ' + df.name + (df.checkpoints ? '' : ' (no checkpoints, a second Krampus after 3 gifts)'), df.color);
    addStoryProps({ seed: 313, count: 18, corpses: 1 });   // krew, ślady, napisy i ciało (core/levelkit.js)
}

// ---------- PRZEBIEG ----------
function finish() {
    if (S.leaving) return; S.leaving = true;
    toast('You saved Christmas... for now!', '#ffd27a');
    levelReward('krampus', REWARD_FIRST, REWARD_REPEAT, 'escaping the workshop');
    S.ghost.finish(recordTime('krampus', S.runT) && !S.carried, S.runT);
}
function caught() {
    if (S.caughtT >= 0) return;
    S.caughtT = 0; S.scare.trigger(); releaseAll(); buzz('both', 1, 400);
    toast('Krampus caught you...', '#e0533f');
}
const mul = () => KL.DIFF_MUL[S.df.id] || 1;
// Hałas: Krampusy w zasięgu idą sprawdzić miejsce
function makeNoise(x, y, z, range) {
    for (const c of S.bots) {
        if (c.mode === 'chase') continue;
        if (Math.hypot(x - c.pos.x, z - c.pos.z) < range * mul()) { c.mode = 'investigate'; c.goal = KL.nearestNode(x, y, z); c.wait = 0; replan(c, c.goal); }
    }
}
function takeGift(i, p) {
    S.got[i] = true; S.gifts++; S.giftMesh[i].visible = false; SFX.bell && SFX.bell(); buzz('both', 0.8, 250);
    toast('Gift ' + S.gifts + '/' + NG + '. Bells rang through the workshop!', '#ffd27a');
    makeNoise(GIFTS[i].x, 0, GIFTS[i].z, KL.SENSE.GIFT);
    if (S.df.checkpoints) { S.cp = i; toast('Checkpoint saved', '#7fc47f'); }
    if (S.gifts === 3 && S.df.id === 'nightmare' && S.bots.length < 2) { addKrampus(1, KL.farthestNode(p.x, 0, p.z)); toast('A second Krampus wakes up...', '#ff4a2a'); SFX.stinger && SFX.stinger(); }
    if (KL.gateOpen(S.gifts)) {
        const k = L.obstacles.indexOf(S.gateOb); if (k >= 0) L.obstacles.splice(k, 1);
        if (S.gateOb.body) S.gateOb.body.position.y = -50;
        S.gate.visible = false; SFX.bell && SFX.bell();
        toast('The gate is open! Run to the EXIT in the east!', '#ffd27a');
    }
}

// ---------- POTWÓR ----------
function replan(c, goal) {
    const from = KL.nearestNode(c.pos.x, 0, c.pos.z);
    let path = KL.findPath(from, goal);
    if (path.length > 1) {
        const a = KL.NODES[path[0]], b = KL.NODES[path[1]], dab = Math.hypot(a.x - b.x, a.z - b.z), dcb = Math.hypot(c.pos.x - b.x, c.pos.z - b.z);
        if (dcb < dab) path = path.slice(1);
    }
    c.path = path.length > 1 && path[0] === from && Math.hypot(c.pos.x - KL.NODES[from].x, c.pos.z - KL.NODES[from].z) < 0.05 ? path.slice(1) : path;
}
function patrolTarget(c, p) {
    const cur = KL.nearestNode(c.pos.x, 0, c.pos.z);
    if (c.huntT > 0 && p) { const pn = KL.nearestNode(p.x, 0, p.z), ns = KL.neighbours(pn).concat([pn]); return ns[(Math.random() * ns.length) | 0]; }
    let g = cur; for (let k = 0; k < 6 && g === cur; k++) g = (Math.random() * KL.NODES.length) | 0;
    return g;
}
function moveKrampus(c, dt) {
    c.moving = false; c.spd = 0;
    if (!c.path.length) return false;
    const tn = KL.NODES[c.path[0]], dx = tn.x - c.pos.x, dz = tn.z - c.pos.z, dist = Math.hypot(dx, dz);
    const sp = KL.speedFor(c.mode === 'chase' ? 'chase' : (c.mode === 'investigate' ? 'investigate' : 'patrol'), S.df.id), step = sp * dt;
    c.moving = true; c.spd = sp;
    if (dist <= step) { c.pos.set(tn.x, 0, tn.z); c.last = c.path[0]; c.node = c.path.shift(); }
    else { c.pos.x += dx / dist * step; c.pos.z += dz / dist * step; if (dist > 0.05) c.dir = Math.atan2(dx, dz); }
    return true;
}
function startChase(c) {
    c.mode = 'chase'; c.lostT = 0; c.repath = 0; c.wait = 0;
    SFX.growl && SFX.growl({ x: c.pos.x, y: c.pos.y + 1.8, z: c.pos.z }); buzz('both', 0.5, 160);
}
function thinkKrampus(dt, p, ctx) {
    const speed = S.dbgSpeed !== undefined ? S.dbgSpeed : Math.hypot(ctx.body.velocity.x, ctx.body.velocity.z);
    let seenBy = 0;
    for (const c of S.bots) {
        const d = Math.hypot(p.x - c.pos.x, p.z - c.pos.z), pn = KL.nearestNode(p.x, 0, p.z);
        const cue = KL.perceive({ d: d, speed: speed, voice: heardVoice(d, S.df.id === 'nightmare' ? 1.3 : 1), mul: mul() });
        if (cue === 'breath') { if (c.mode !== 'chase') startChase(c); c.lostT = 0; }
        else if (cue) { if (c.mode === 'chase') c.lostT = 0; else if (c.mode !== 'investigate' || c.goal !== pn) { c.mode = 'investigate'; c.goal = pn; c.wait = 0; replan(c, pn); } }
        else if (c.mode === 'chase') { c.lostT += dt; if (c.lostT > LOSE_TIME) { c.mode = 'patrol'; c.huntT = 14; c.wait = 1.5; c.path = []; toast('He lost you. Stay quiet...', '#7fc47f'); } }
        if (c.mode === 'chase') {
            seenBy++; c.repath -= dt;
            if (c.repath <= 0) { c.repath = 0.35; replan(c, pn); }
            if (!c.path.length && Math.abs(p.y - 1.0 - c.pos.y) < 2.4) {
                const dx = p.x - c.pos.x, dz = p.z - c.pos.z, dd = Math.hypot(dx, dz), st = KL.speedFor('chase', S.df.id) * dt; c.moving = dd > 0.05; c.spd = KL.speedFor('chase', S.df.id);
                if (dd > 0.01) { c.pos.x += dx / dd * Math.min(st, dd); c.pos.z += dz / dd * Math.min(st, dd); c.dir = Math.atan2(dx, dz); }
            } else moveKrampus(c, dt);
        } else if (c.path.length) { moveKrampus(c, dt); }
        else {
            c.moving = false; c.spd = 0;
            if (c.wait > 0) { c.wait -= dt; c.dir += Math.sin(S.clock * 2) * dt * 0.8; }   // stoi i nasłuchuje: dzwonki milkną
            else if (c.mode === 'investigate') { c.mode = 'patrol'; c.huntT = 10; c.wait = 2.2; }
            else { const g = patrolTarget(c, p); c.huntT = Math.max(0, c.huntT - 5); c.wait = 1.2 + Math.random() * 2.5; replan(c, g); }
        }
        // dzwonki: głośniejsze z bliska, milczą, gdy stoi
        const bl = KL.bellLevel(d, c.moving);
        c.bellT -= dt; if (c.bellT <= 0 && bl > 0) { c.bellT = KL.BELL.EVERY * (1.15 - bl * 0.6); SFX.beep && SFX.beep(2300 + Math.random() * 500, 0.07, 0.015 + bl * 0.05); }
        c.stepT -= dt; if (c.stepT <= 0 && c.moving && d < 26) { c.stepT = c.mode === 'chase' ? 0.3 : 0.7; SFX.step(0.55, { x: c.pos.x, y: 0.1, z: c.pos.z }); }
        if (d < CATCH_DIST && Math.abs(p.y - 1.0 - c.pos.y) < 1.6) { caught(); return; }
        if (d < 14) SFX.heartbeat(Math.max(0, 1 - d / 14) * 0.9);
    }
    S.seen = seenBy;
}
function resetKrampus(p) { S.bots.forEach((c, i) => { const n = KL.farthestNode(p[0], p[1], p[2], i === 0 ? null : [S.bots[0].node]), q = KL.NODES[n]; c.pos.set(q.x, 0, q.z); c.node = c.last = n; c.path = []; c.mode = 'patrol'; c.wait = 3; c.lostT = 0; c.huntT = 0; }); }

// ---------- CO KLATKĘ ----------
const INTRO = [
    "Santa's workshop froze over. Find 5 broken gifts hidden around the hall.",
    'Krampus wears bells: you can hear him coming. When the bells go silent, he is standing still and listening.',
    'He hears running, your voice and a gift being lifted. Walk, crouch behind crates and shelves.',
    'With all 5 gifts the gate at the east end opens. Reach the EXIT.'
];
export function update(dt, t, ctx) {
    if (!S || S.leaving) return;
    S.clock += dt; const p = ctx.body.position;
    S.ev.update(dt, S.phase === 'play' && S.caughtT < 0);
    S.scare.update(dt);
    if (S.introSkip === undefined) { S.introSkip = introSeen('krampus'); if (S.introSkip) S.introT = Math.min(S.introT, 3); }
    if (S.introT > 0) {
        S.introT -= dt;
        const sec = Math.max(0, Math.ceil(S.introT));
        if (sec !== S.intro.last) { S.intro.last = sec; drawInstructions(S.intro, "Krampus' Workshop", INTRO, 'Krampus wakes in ' + sec + ' s', { bg: 'rgba(24,6,8,0.92)', border: '#d04040', title: '#ffe8d0', text: '#ead4cc', footer: '#ff6020', size: 28 }); }
        S.intro.mesh.visible = S.introT > 0 && !S.introSkip;
        if (S.introT <= 0) { S.phase = 'play'; toast('Find 5 gifts. Listen for the bells!', '#ffd27a'); }
    }
    if (S.phase === 'play' && S.caughtT < 0) S.runT += dt;
    S.ghost.tick(dt, p, S.phase === 'play' && S.caughtT < 0);
    S.giftMesh.forEach((g, i) => { if (!S.got[i]) { g.rotation.y = t * 1.4; g.position.y = GIFTS[i].y + Math.sin(t * 2 + i) * 0.08; if (Math.hypot(p.x - GIFTS[i].x, p.z - GIFTS[i].z) < PICK_R && Math.abs(p.y - GIFTS[i].y) < 1.6) takeGift(i, p); } });
    for (const lp of S.lamps) lp.l.intensity = 24 * (0.82 + 0.18 * Math.sin(t * 7 + lp.ph) * Math.sin(t * 2.3 + lp.ph));   // łagodne falowanie, bez stroba
    if (S.star) S.star.rotation.y = t * 0.8;
    if (S.caughtT >= 0) {
        S.caughtT += dt;
        if (S.caughtT > 1.6) {
            if (S.cp >= 0 && takeRespawn(S)) {
                const q = KL.CHECKPOINTS[S.cp]; setPlayerPosition(q.x, 1.0, q.z); resetKrampus([q.x, 0, q.z]); S.caughtT = -1; S.carried = true; toast('Back at the last gift. Krampus lost you.', '#7fc47f');
            } else { S.leaving = true; ctx.goto('krampus'); return; }
        }
        animate(dt, t); return;
    }
    if (S.phase === 'play') thinkKrampus(dt, p, ctx);
    animate(dt, t);
    S.hudT -= dt; if (S.hudT <= 0) { S.hudT = 0.15; drawHud(); }
}
function animate(dt, t) {
    for (const c of S.bots) {
        c.m.group.position.set(c.pos.x, c.pos.y, c.pos.z); c.m.group.rotation.y = c.dir;
        c.m.update(dt, c.moving ? c.spd : 0);
    }
}
function fmt(s) { s = Math.max(0, Math.floor(s)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); }
function drawHud() {
    const x = S.hud.ctx; panelBg(S.hud, 'rgba(24,6,8,0.72)');
    x.textBaseline = 'middle'; x.textAlign = 'left';
    x.font = 'bold 78px "Courier New", monospace'; x.fillStyle = '#ffe8d0'; x.fillText(fmt(S.runT), 30, 74);
    if (S.df.id !== 'normal') { x.font = 'bold 22px "Courier New", monospace'; x.fillStyle = S.df.color; x.fillText(S.df.name.toUpperCase(), 330, 18); }
    x.font = 'bold 34px "Courier New", monospace'; x.fillStyle = S.gifts === NG ? '#7fff90' : '#ffd27a'; x.fillText('Gifts ' + S.gifts + '/' + NG, 330, 50);
    x.font = 'bold 26px "Courier New", monospace';
    let msg = 'Listen for the bells.', col = '#ead4cc';
    if (S.gifts === NG) { msg = 'RUN to the EXIT in the east!'; col = '#7fff90'; }
    else if (S.seen > 0) { msg = 'HE IS COMING! Break away!'; col = '#ff4a2a'; }
    x.fillStyle = col; x.fillText(msg, 330, 108);
    S.hud.update();
}
export const testState = () => S;   // dla testów: dostęp do stanu poziomu
export const debugSpeed = (v) => { if (S) S.dbgSpeed = v; };   // test: podstawia prędkość ciała gracza (fizyka w programowym renderze ją nadpisuje)
export function dispose() {
    if (S) { S.ev.dispose(); S.ghost.dispose(); S.hud.dispose(); S.intro.dispose(); S.scare.dispose(); for (const t of S.tex) t.dispose(); for (const c of S.bots) c.m.dispose(); for (const m of S.mats || []) m.dispose(); }
    S = null;
}
