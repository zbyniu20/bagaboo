// ==========================================
// POZIOM: LAB (id 'biolab'): opuszczone laboratorium-serwerownia w stylu korporacyjnych horrorów.
// Kompleks 26 x 26 m na trzech piętrach (podłogi 0, 5 i 10 m): parter (recepcja i hala serwerów), piętro 1 (szklane zbiorniki i biura), piętro 2 (stanowiska i rdzeń serwerowy).
// Między piętrami są SCHODY (parter -> piętro 1) i DRABINY (wschodni szyb, parter -> piętro 1 -> piętro 2; szczeble można chwytać). Trzy karty dostępu leżą po jednej na każdym piętrze
// i otwierają bramę wyjścia na parterze (drzwi EXIT). Okaz (czerwony kanciasty potwór z core/labmonster.js) chodzi po grafie z core/biolablogic.js: widzi światło latarki
// (G albo prawy spust gasi i zapala), słyszy bieg, upadek, głos z mikrofonu i podniesioną kartę (alarm). Układ i kolizje: lista brył z solids() w core/biolablogic.js.
// ==========================================
import { THREE, L, tex, camera, addCrispBlock, addInstancedBlocks, addCollider, renderer, lighting } from '../core/engine.js';
import * as T from '../core/textures.js';
import { levelReward, recordTime, diffOf } from '../core/economy.js';
import { toast } from '../core/terminal.js';
import { hintMeshes } from '../core/hints.js';
import { setPlayerPosition, releaseAll } from '../core/player.js';
import * as SFX from '../core/audio.js';
import { buzz } from '../core/haptics.js';
import { createGhost } from '../core/runkit.js';
import { createEvents } from '../core/events.js';
import { LIGHT_PRESETS } from '../core/config.js';
import { ARRIVAL_FROM_BIOLAB } from './levels.js';
import { buildDoor, cameraPanel, panelBg, drawInstructions, createJumpscare, introSeen, takeRespawn } from '../core/levelkit.js';
import { setDread, heardVoice } from '../core/ambience.js';
import * as BL from '../core/biolablogic.js';
import { buildLabMonster, buildLabHead, disposeLabHead } from '../core/labmonster.js';

const FL = BL.GEOM.FLOORS, HW = BL.GEOM.HW;
const CARDS = BL.CARDS, NCARDS = CARDS.length;
const REWARD_FIRST = 3600, REWARD_REPEAT = 360, INTRO_TIME = 10, CATCH_DIST = 1.2, LOSE_TIME = 6;
export const info = { id: 'biolab', name: 'LAB', spawn: [0, 1.0, 10.5] };
let S = null;

// Lampy: [x, y, z, kolor, moc, tryb]; tryb 'p' = pulsuje (alarm), 'f' = lekko migocze
const LAMPS = [
    [0, 3.7, 6.5, 0xcfe8ff, 14, 'f'], [0, 3.7, -6.3, 0x6aa8ff, 16, 'f'], [-12, 3.2, -12.2, 0xff2a18, 16, 'p'],
    [0, 8.5, 0, 0xbfe0ff, 14, 'f'], [-2, 8.2, -9, 0x40ffb0, 18, 'f'], [4, 8.5, 8, 0xcfe8ff, 12, 'f'], [-6, 8.3, 0, 0xff2a18, 12, 'p'],
    [0, 13.6, 6, 0xcfe8ff, 14, 'f'], [0, 13.2, -7, 0xff3020, 18, 'p']
];

// ---------- TEKSTURY (canvas, zwalniane w dispose) ----------
function canvasTex(w, h, draw) {
    const c = T.makeCanvas(w, h), x = c.getContext('2d'); draw(x, w, h);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; S.tex.push(t); return t;
}
function rackTexture() {   // front szafy: ciemna blacha, wnęki dysków i szczeliny wentylacyjne
    return canvasTex(128, 256, (x, w, h) => {
        x.fillStyle = '#23292d'; x.fillRect(0, 0, w, h);
        for (let i = 0; i < 8; i++) { const y = 10 + i * 30; x.fillStyle = '#14181b'; x.fillRect(8, y, w - 16, 22); x.fillStyle = '#394148'; for (let k = 0; k < 6; k++) x.fillRect(12 + k * 18, y + 4, 12, 14); }
        x.fillStyle = '#0c0f11'; for (let i = 0; i < 12; i++) x.fillRect(8, 248 - i * 1.5, w - 16, 0.8);
    });
}
function screenTexture() {   // monitor: zielony tekst na ciemnym tle
    return canvasTex(128, 96, (x, w, h) => {
        x.fillStyle = '#04120a'; x.fillRect(0, 0, w, h); x.fillStyle = '#35ff80';
        const R = T.mkRng(31); for (let i = 0; i < 9; i++) { x.globalAlpha = 0.5 + R() * 0.5; x.fillRect(8, 8 + i * 9, 20 + R() * 90, 3); } x.globalAlpha = 1;
        x.fillStyle = '#ff3a2a'; x.fillRect(8, 86, 40, 4);
    });
}
function grilleTexture() {   // kratka wentylacyjna
    return canvasTex(64, 40, (x, w, h) => { x.fillStyle = '#4a5358'; x.fillRect(0, 0, w, h); x.fillStyle = '#050607'; for (let i = 0; i < 7; i++) x.fillRect(4, 4 + i * 5, w - 8, 2.4); });
}
function signTexture(text, sub, color) {
    return canvasTex(256, 96, (x, w, h) => {
        x.fillStyle = '#101416'; x.fillRect(0, 0, w, h); x.strokeStyle = color; x.lineWidth = 4; x.strokeRect(4, 4, w - 8, h - 8);
        x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillStyle = color; x.font = 'bold 40px "Courier New", monospace'; x.fillText(text, w / 2, 38);
        x.font = 'bold 20px "Courier New", monospace'; x.fillStyle = '#c8d0d4'; x.fillText(sub, w / 2, 72);
    });
}

// ---------- BUDOWA ----------
const SOLID_COLOR = { wall: 0xaab4b8, pillar: 0x8c969a, step: 0x727a7e, rail: 0xd2a82a, desk: 0x56626a, rack: 0xffffff, core: 0xd09090 };
function buildShell() {
    const solids = BL.solids(), groups = { wall: [], desk: [], rack: [] };
    for (const b of solids) {
        const w = b.x1 - b.x0, h = b.y1 - b.y0, d = b.z1 - b.z0, cx = (b.x0 + b.x1) / 2, cy = (b.y0 + b.y1) / 2, cz = (b.z0 + b.z1) / 2;
        if (b.k === 'shell') addCrispBlock(cx, cy, cz, w, h, d, 0x8a979c, 0x05080a, tex.wall);
        else if (b.k === 'slab') addCrispBlock(cx, cy, cz, w, h, d, 0x6c777c, 0x05080a, tex.floor);
        else if (b.k === 'gate') { S.gate = addCrispBlock(cx, cy, cz, w, h, d, 0x2f3438, 0xff3020, tex.wall); S.gateOb = L.obstacles[L.obstacles.length - 1]; }
        else if (b.k === 'tank') addCollider(b.x0, b.y0, b.z0, b.x1, b.y1, b.z1);
        else { const l = (b.k === 'rack' || b.k === 'core') ? groups.rack : (b.k === 'desk' ? groups.desk : groups.wall); l.push({ x: cx, y: cy, z: cz, w: w, h: h, d: d, color: SOLID_COLOR[b.k] }); }
    }
    addInstancedBlocks(groups.wall, tex.wall, { uvMeters: 2 });
    addInstancedBlocks(groups.desk, tex.wall, { uvMeters: 1 });
    addInstancedBlocks(groups.rack, rackTexture(), { uvMeters: 1 });
    addInstancedBlocks(BL.ladderParts(), tex.wall, { uvMeters: 1 });
}
// Diody szaf: jedna siatka instancjonowana, kolory zmieniane co 0,2 s (deterministyczny wzór z ledState)
function buildLeds() {
    const pos = [];
    for (const r of BL.racks()) {
        const alongX = r.face[0] === 'x', sgn = r.face[1] === '+' ? 1 : -1, off = (alongX ? BL.RACK.d : BL.RACK.d) / 2 + 0.012;
        for (let row = 0; row < 5; row++) for (const c of [-0.22, 0.22]) pos.push(alongX ? [r.x + sgn * off, FL[r.f] + 0.5 + row * 0.38, r.z + c, true] : [r.x + c, FL[r.f] + 0.5 + row * 0.38, r.z + sgn * off, false]);
    }
    const geo = new THREE.BoxGeometry(0.06, 0.035, 0.024), mat = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });
    const im = new THREE.InstancedMesh(geo, mat, pos.length), m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(1, 1, 1), c = new THREE.Color();
    pos.forEach((p, i) => { q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), p[3] ? Math.PI / 2 : 0); m4.compose(new THREE.Vector3(p[0], p[1], p[2]), q, s); im.setMatrixAt(i, m4); im.setColorAt(i, c.set(0x101010)); });
    im.frustumCulled = false; L.root.add(im); S.leds = im; S.ledN = pos.length;
}
const LED_COL = [0x0a0c0d, 0x30ff60, 0xffb020, 0xff2010];
function updateLeds(t) {
    const c = new THREE.Color(), im = S.leds, red = Math.sin(t * 3) > 0 ? 3 : 0;
    for (let i = 0; i < S.ledN; i++) { let st = BL.ledState(i, t); if (st === 3 && !red) st = 0; im.setColorAt(i, c.set(LED_COL[st])); }
    im.instanceColor.needsUpdate = true;
}
function buildMonitors() {
    const list = BL.DESKS.filter(d => d.z !== -12);
    const geo = new THREE.BoxGeometry(0.62, 0.4, 0.05), mat = new THREE.MeshBasicMaterial({ map: screenTexture(), toneMapped: false });
    const im = new THREE.InstancedMesh(geo, mat, list.length), m4 = new THREE.Matrix4();
    list.forEach((d, i) => { m4.makeTranslation(d.x, FL[d.f] + BL.DESK_H + 0.32, d.z - 0.15); im.setMatrixAt(i, m4); });
    im.frustumCulled = false; L.root.add(im); S.monitors = mat;
}
function buildTanks() {
    const glassGeo = new THREE.CylinderGeometry(0.75, 0.75, 3.4, 20, 1, false), liqGeo = new THREE.CylinderGeometry(0.66, 0.66, 2.8, 16);
    const glass = new THREE.InstancedMesh(glassGeo, new THREE.MeshStandardMaterial({ color: 0x9affd8, transparent: true, opacity: 0.22, roughness: 0.1, metalness: 0.2, depthWrite: false }), BL.TANKS.length);
    const liquid = new THREE.InstancedMesh(liqGeo, new THREE.MeshStandardMaterial({ color: 0x20ff90, emissive: 0x10c060, emissiveIntensity: 1.5, transparent: true, opacity: 0.55, roughness: 0.3 }), BL.TANKS.length);
    const m4 = new THREE.Matrix4(), m5 = new THREE.Matrix4();
    BL.TANKS.forEach((t, i) => { m4.makeTranslation(t.x, FL[t.f] + t.h / 2, t.z); glass.setMatrixAt(i, m4); m5.makeTranslation(t.x, FL[t.f] + 0.2 + 1.4, t.z); liquid.setMatrixAt(i, m5); });
    glass.renderOrder = 3; glass.frustumCulled = false; liquid.frustumCulled = false; L.root.add(liquid, glass);
}
// Rury, kable, kratki, lampy sufitowe i światła alarmowe: dekoracje bez kolizji (po jednej siatce instancjonowanej na rodzaj)
function buildDecor() {
    const R = T.mkRng(8801), m4 = new THREE.Matrix4(), c = new THREE.Color(), q = new THREE.Quaternion(), e = new THREE.Euler(), p = new THREE.Vector3(), s = new THREE.Vector3(1, 1, 1);
    const inst = (geo, mat, list, withColor) => {
        const im = new THREE.InstancedMesh(geo, mat, list.length);
        list.forEach((o, i) => { e.set(o.rx || 0, o.ry || 0, o.rz || 0); q.setFromEuler(e); m4.compose(p.set(o.x, o.y, o.z), q, o.s ? s.set(o.s[0], o.s[1], o.s[2]) : s.set(1, 1, 1)); im.setMatrixAt(i, m4); if (withColor) im.setColorAt(i, c.set(o.c !== undefined ? o.c : 0xffffff)); });
        im.frustumCulled = false; L.root.add(im); return im;
    };
    // rury pod stropem (wzdłuż x i z) oraz pionowe w narożnikach
    const pipes = [];
    for (let f = 0; f < 3; f++) { const y = FL[f] + 4.12; for (const z of [-12.3, 12.3, -6.8]) pipes.push({ x: 0, y: y - (z === -6.8 ? 0.15 : 0), z: z, rz: Math.PI / 2, s: [1, 25.6, 1], c: R() < 0.5 ? 0x7a6a50 : 0x5a666c }); pipes.push({ x: 12.3, y: y, z: 0, rx: Math.PI / 2, s: [1, 25.6, 1], c: 0x5a666c }); }
    for (const [x, z] of [[-12.6, -12.6], [12.6, -12.6], [12.6, 12.6], [-12.6, 12.6]]) pipes.push({ x: x, y: 7.5, z: z, s: [1.4, 15, 1.4], c: 0x6a5a48 });
    inst(new THREE.CylinderGeometry(0.1, 0.1, 1, 8), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.55, metalness: 0.6 }), pipes, true);
    // kable zwisające z sufitu
    const cables = [];
    for (let i = 0; i < 26; i++) { const f = (R() * 3) | 0, len = 0.8 + R() * 2.2; cables.push({ x: (R() - 0.5) * 24, y: FL[f] + 4.5 - len / 2, z: (R() - 0.5) * 24, s: [1, len, 1] }); }
    inst(new THREE.CylinderGeometry(0.018, 0.018, 1, 5), new THREE.MeshStandardMaterial({ color: 0x101214, roughness: 0.9 }), cables, false);
    // kratki wentylacyjne na ścianach zewnętrznych
    const grates = [];
    for (let f = 0; f < 3; f++) {
        for (const x of [-9, -4.5, 4.5, 9]) { grates.push({ x: x, y: FL[f] + 3.3, z: -12.96 }); grates.push({ x: x, y: FL[f] + 3.3, z: 12.96, ry: Math.PI }); }
        for (const z of [-9, 9]) grates.push({ x: 12.96, y: FL[f] + 3.3, z: z, ry: -Math.PI / 2 });
        grates.push({ x: -12.96, y: FL[f] + 3.3, z: 10, ry: Math.PI / 2 });
    }
    inst(new THREE.BoxGeometry(1, 0.62, 0.06), new THREE.MeshStandardMaterial({ map: grilleTexture(), roughness: 0.6, metalness: 0.5 }), grates, false);
    // panele oświetleniowe pod stropem (część miga)
    const panels = [];
    for (let f = 0; f < 3; f++) for (const [x, z] of [[-6, 6], [6, 6], [0, 1.5], [-6, -2], [6, -2], [-6, -8], [6, -8], [0, -12]]) panels.push({ x: x, y: FL[f] + 4.42, z: z });
    S.panelMat = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });
    S.panels = inst(new THREE.BoxGeometry(1.3, 0.04, 0.3), S.panelMat, panels, true); S.panelN = panels.length;
    // czerwone lampy alarmowe: jeden wspólny materiał pulsuje
    const alarms = [[-12.7, 3.6, -12.7], [12.7, 3.6, 12.7], [-12.7, 8.6, 0], [12.7, 8.6, -12.7], [0, 13.6, -12.7], [-12.7, 13.6, 12.7], [12.7, 13.6, 0]].map(a => ({ x: a[0], y: a[1], z: a[2] }));
    S.alarmMat = new THREE.MeshBasicMaterial({ color: 0xff2010, toneMapped: false });
    inst(new THREE.BoxGeometry(0.22, 0.22, 0.22), S.alarmMat, alarms, false);
    // tabliczki
    const signs = [['SERVER HALL', 'LEVEL 0 // B-ACCESS', '#4aa0ff', 0, 2.9, -12.96, 0], ['SPECIMENS', 'LEVEL 1 // BIO-HAZARD', '#40ff90', -12.96, 8.0, 1, Math.PI / 2], ['CONTROL', 'LEVEL 2 // AUTHORIZED', '#ff5a3a', 0, 13.0, 12.96, Math.PI], ['GATE LOCKED', '3 ACCESS CARDS', '#ff3a2a', 0, 3.4, -11.65, 0]];
    for (const [a, b, col, x, y, z, ry] of signs) {
        const m = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 0.52), new THREE.MeshBasicMaterial({ map: signTexture(a, b, col), toneMapped: false }));
        m.position.set(x, y, z); m.rotation.y = ry; L.root.add(m); if (a === 'GATE LOCKED') S.gateSign = m;
    }
    S.lamps = LAMPS.map((a, i) => { const l = new THREE.PointLight(a[3], a[4], 15, 1.7); l.position.set(a[0], a[1], a[2]); L.root.add(l); return { l: l, base: a[4], mode: a[5], ph: i * 1.9 }; });
}
function buildCards() {
    S.cardMesh = CARDS.map((cd) => {
        const g = new THREE.Group(); g.position.set(cd.x, cd.y, cd.z);
        g.add(new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.2, 0.025), new THREE.MeshStandardMaterial({ color: cd.color, emissive: cd.color, emissiveIntensity: 1.1, roughness: 0.4 })));
        const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.04, 0.03), new THREE.MeshStandardMaterial({ color: 0x101214 })); stripe.position.y = 0.04; g.add(stripe);
        const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex.dot, color: cd.color, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.8 })); glow.scale.set(0.9, 0.9, 1); g.add(glow);
        L.root.add(g); return g;
    });
}
function addSpecimen(i, startNode) {
    const lm = buildLabMonster(); L.root.add(lm.group);
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex.dot, color: 0xff2010, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.2 })); glow.scale.set(2.6, 2.6, 1); glow.position.y = 1.6; lm.group.add(glow);
    const n = BL.NODES[startNode], c = { lm: lm, node: startNode, last: startNode, path: [], mode: 'patrol', pos: new THREE.Vector3(n.x, n.y, n.z), prev: new THREE.Vector3(n.x, n.y, n.z), dir: Math.PI, wait: 3, noticeT: 0, lostT: 0, huntT: 0, stepT: 0, goal: -1, repath: 0, speed: 0 };
    lm.group.position.copy(c.pos); S.bots.push(c);
}

export function build() {
    L.spawn = info.spawn.slice();
    L.bounds = { minX: -12.8, maxX: 12.8, minZ: -12.8, maxZ: 12.8, maxY: 14.2 };
    const df = diffOf('biolab');
    S = { df: df, tex: [], ghost: createGhost('biolab'), ev: createEvents('biolab', { skip: ['fog'] }), clock: 0, runT: 0, introT: INTRO_TIME, phase: 'intro', cards: 0, got: CARDS.map(() => false),
        lampOn: true, lampBase: LIGHT_PRESETS.biolab.flashlight, bots: [], cp: -1, caughtT: -1, leaving: false, hudT: 0, seen: 0, pvy: 0, ledT: 0, alarmT: 0, flicker: 0 };
    buildShell(); buildLeds(); buildMonitors(); buildTanks(); buildDecor(); buildCards();
    addSpecimen(0, BL.farthestNode(info.spawn[0], 0, info.spawn[2]));
    setDread(() => S.bots.map(b => b.lm.group.position), { hide: (on) => S.bots.forEach(b => { b.lm.group.visible = !on; }) });
    buildDoor({ x: 0, z: HW - 0.03, rotY: Math.PI, label: 'LEVELS', color: '#bfe8ff', wood: 0x30383c, portal: { target: 'levels', spawn: ARRIVAL_FROM_BIOLAB, onEnter: () => toast('Back to the levels') } });
    buildDoor({ x: BL.EXIT_DOOR.x, z: BL.EXIT_DOOR.z, rotY: BL.EXIT_DOOR.rotY, label: 'EXIT', color: '#ff9a60', glow: 0xff7030, wood: 0x2a2e30, light: true, portal: { target: 'levels', spawn: ARRIVAL_FROM_BIOLAB, onEnter: finish } });
    S.hud = cameraPanel(1024, 200, 0.42, 0.082, 0.2, -0.75, 990);
    S.intro = cameraPanel(1280, 820, 1.0, 0.64, -0.04, -1.05, 995); S.intro.last = -1;
    S.head = buildLabHead();
    S.scare = createJumpscare({ seed: 9494, variant: 'lab', head: S.head, eyes: false, scale: 1.7 });
    L.onTrigger = (i) => { if (renderer.xr.isPresenting && i === 1) toggleLamp(); };   // VR: spust prawej ręki (na komputerze: klawisz G)
    L.onKeyG = toggleLamp;
    hintMeshes('lab:card', 'lab-card', () => S.cardMesh, 'Walk up to the access card to take it. It sets off the alarm!', 9);
    if (df.id !== 'normal') toast('Difficulty: ' + df.name + (df.checkpoints ? '' : ' (no checkpoints, a second Specimen after 2 cards)'), df.color);
}

// ---------- LATARKA ----------
function toggleLamp() {
    if (!S || S.phase !== 'play') return;
    S.lampOn = !S.lampOn; SFX.beep(S.lampOn ? 1100 : 700, 0.1, 0.05); buzz(1, 0.25, 40);
}
function updateLamp() { const lamp = lighting.headLamp; lamp.visible = S.lampOn; lamp.distance = S.lampBase.distance; }
function lampShines() { return S.lampOn; }

// ---------- PRZEBIEG ----------
function finish() {
    if (S.leaving) return; S.leaving = true;
    toast('You made it out of the lab!', '#ffb070');
    levelReward('biolab', REWARD_FIRST, REWARD_REPEAT, 'escaping the lab');
    S.ghost.finish(recordTime('biolab', S.runT) && !S.carried, S.runT);
}
function caught() {
    if (S.caughtT >= 0) return;
    S.caughtT = 0; S.scare.trigger(); releaseAll(); buzz('both', 1, 400);
    toast('The Specimen got you...', '#e0533f');
}
const mul = () => BL.DIFF_MUL[S.df.id] || 1;
// Hałas: Okazy w zasięgu idą sprawdzić miejsce (zasięg liczy się w 3D, więc przez piętro słychać słabiej)
function makeNoise(x, y, z, range) {
    for (const c of S.bots) {
        if (c.mode === 'chase') continue;
        if (Math.hypot(x - c.pos.x, (y - c.pos.y) * 1.6, z - c.pos.z) < range * mul()) { c.mode = 'investigate'; c.goal = BL.nearestNode(x, y - 1, z); c.wait = 0; replan(c, c.goal); }
    }
}
function takeCard(i) {
    const cd = CARDS[i];
    S.got[i] = true; S.cards++; S.cardMesh[i].visible = false; SFX.beep(1500, 0.12, 0.07); buzz('both', 0.8, 220);
    toast('Access card ' + S.cards + '/' + NCARDS + ' (' + cd.name + '). The alarm went off!', '#7fd0ff'); S.alarmT = 4;
    makeNoise(cd.x, cd.y, cd.z, BL.SENSE.CARD);
    if (S.df.checkpoints) { S.cp = i; toast('Checkpoint saved', '#7fc47f'); }
    if (S.cards === 2 && S.df.id === 'nightmare' && S.bots.length < 2) { const p = S.bots[0].pos; addSpecimen(1, BL.farthestNode(p.x, p.y, p.z)); toast('A second Specimen breaks out of its tank...', '#ff4a2a'); SFX.stinger && SFX.stinger(); }
    if (S.cards === NCARDS) {
        const k = L.obstacles.indexOf(S.gateOb); if (k >= 0) L.obstacles.splice(k, 1);
        if (S.gateOb.body) S.gateOb.body.position.y = -50;
        S.gate.visible = false; if (S.gateSign) S.gateSign.visible = false; SFX.bell && SFX.bell();
        toast('The gate is open! Get to the EXIT on the ground floor!', '#ffd27a');
    }
}

// ---------- POTWÓR ----------
function replan(c, goal) {
    const from = BL.nearestNode(c.pos.x, c.pos.y, c.pos.z);
    let path = BL.findPath(from, goal);
    if (path.length > 1) {   // już jesteśmy w drodze od pierwszego węzła do drugiego: nie wracamy
        const a = BL.NODES[path[0]], b = BL.NODES[path[1]], dab = Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z), dcb = Math.hypot(c.pos.x - b.x, c.pos.y - b.y, c.pos.z - b.z);
        if (dcb < dab) path = path.slice(1);
    }
    c.path = path.length > 1 && path[0] === from && Math.hypot(c.pos.x - BL.NODES[from].x, c.pos.y - BL.NODES[from].y, c.pos.z - BL.NODES[from].z) < 0.05 ? path.slice(1) : path;
}
function patrolTarget(c, p) {
    const cur = BL.nearestNode(c.pos.x, c.pos.y, c.pos.z);
    if (c.huntT > 0 && p) { const pn = BL.nearestNode(p.x, p.y - 1, p.z), ns = BL.neighbours(pn).concat([pn]); return ns[(Math.random() * ns.length) | 0]; }
    let g = cur; for (let k = 0; k < 6 && g === cur; k++) g = (Math.random() * BL.NODES.length) | 0;
    return g;
}
function moveSpecimen(c, dt) {
    if (!c.path.length) return false;
    const tn = BL.NODES[c.path[0]], dx = tn.x - c.pos.x, dy = tn.y - c.pos.y, dz = tn.z - c.pos.z, dist = Math.hypot(dx, dy, dz);
    const kind = BL.edgeKind(c.last, c.path[0]), sp = BL.speedFor(c.mode === 'chase' ? 'chase' : (c.mode === 'investigate' ? 'investigate' : 'patrol'), kind, S.df.id);
    const step = sp * dt;
    if (dist <= step) { c.pos.set(tn.x, tn.y, tn.z); c.last = c.path[0]; c.node = c.path.shift(); }
    else { c.pos.x += dx / dist * step; c.pos.y += dy / dist * step; c.pos.z += dz / dist * step; if (Math.hypot(dx, dz) > 0.05) c.dir = Math.atan2(dx, dz); }
    return true;
}
function startChase(c) {
    c.mode = 'chase'; c.lostT = 0; c.repath = 0; c.wait = 0; c.noticeT = 0;
    SFX.growl && SFX.growl({ x: c.pos.x, y: c.pos.y + 1.5, z: c.pos.z }); buzz('both', 0.5, 160);
}
function thinkSpecimens(dt, p, ctx) {
    const feetY = p.y - 1.0, run = Math.hypot(ctx.body.velocity.x, ctx.body.velocity.z), vy = ctx.body.velocity.y, lamp = lampShines();
    let seenBy = 0;
    if (S.pvy < -7 && vy > -2) { makeNoise(p.x, p.y, p.z, BL.SENSE.LANDING); toast('You hit the floor hard!', '#ffb070'); buzz('both', 0.6, 160); }   // lądowanie po upadku robi hałas
    S.pvy = vy;
    for (const c of S.bots) {
        const d = Math.hypot(p.x - c.pos.x, p.y - (c.pos.y + 1.0), p.z - c.pos.z);
        const cue = BL.perceive({ d: d, lamp: lamp, runSpeed: run, vy: vy, voice: heardVoice(d, S.df.id === 'nightmare' ? 1.3 : 1), mul: mul() });
        const pn = BL.nearestNode(p.x, feetY, p.z);
        if (cue === 'breath') { if (c.mode !== 'chase') startChase(c); c.lostT = 0; }
        else if (cue === 'light-near') { c.noticeT += dt; if (c.noticeT >= 0.5 && c.mode !== 'chase') startChase(c); if (c.mode === 'chase') c.lostT = 0; }
        else if (cue === 'light') { c.noticeT += dt; if (c.mode === 'chase') c.lostT = 0; else if (c.noticeT >= 1.2 && c.mode !== 'investigate') { c.mode = 'investigate'; c.goal = pn; c.wait = 0; replan(c, pn); } }
        else if (cue === 'voice' || cue === 'run') { if (c.mode === 'chase') c.lostT = 0; else if (c.mode !== 'investigate' || c.goal !== pn) { c.mode = 'investigate'; c.goal = pn; c.wait = 0; replan(c, pn); } }
        else { c.noticeT = Math.max(0, c.noticeT - dt); if (c.mode === 'chase') { c.lostT += dt; if (c.lostT > LOSE_TIME) { c.mode = 'patrol'; c.huntT = 14; c.wait = 1.5; c.path = []; toast('It lost you. Stay quiet...', '#7fc47f'); } } }
        if (c.mode === 'chase') {
            seenBy++; c.repath -= dt;
            if (c.repath <= 0) { c.repath = 0.35; replan(c, pn); }
            const dh = Math.hypot(p.x - c.pos.x, p.z - c.pos.z);
            if (!c.path.length) {   // doszedł do węzła przy graczu: ostatnie metry prosto, ale tylko na tym samym piętrze i z bliska (nie przez ściany)
                if (Math.abs(p.y - (c.pos.y + 1.0)) < 2.4 && dh < 4.5) { const st = BL.speedFor('chase', null, S.df.id) * dt; if (dh > 0.01) { c.pos.x += (p.x - c.pos.x) / dh * Math.min(st, dh); c.pos.z += (p.z - c.pos.z) / dh * Math.min(st, dh); c.dir = Math.atan2(p.x - c.pos.x, p.z - c.pos.z); } }
            } else moveSpecimen(c, dt);
        } else if (c.path.length) { moveSpecimen(c, dt); }
        else if (c.wait > 0) { c.wait -= dt; c.dir += Math.sin(S.clock * 2) * dt * 0.8; }   // staje i nasłuchuje
        else if (c.mode === 'investigate') { c.mode = 'patrol'; c.huntT = 10; c.wait = 2.2; }
        else { const g = patrolTarget(c, p); c.huntT = Math.max(0, c.huntT - 5); c.wait = 1.2 + Math.random() * 2.5; replan(c, g); }
        if (d < CATCH_DIST) { caught(); return; }
        if (d < 14) SFX.heartbeat(Math.max(0, 1 - d / 14) * 0.9);
    }
    S.seen = seenBy;
}
function resetSpecimens(x, y, z) { S.bots.forEach((c, i) => { const n = BL.farthestNode(x, y, z, i === 0 ? null : [S.bots[0].node]), q = BL.NODES[n]; c.pos.set(q.x, q.y, q.z); c.prev.copy(c.pos); c.node = c.last = n; c.path = []; c.mode = 'patrol'; c.wait = 3; c.noticeT = 0; c.lostT = 0; c.huntT = 0; }); }
function animate(dt) {
    for (const c of S.bots) {
        const mv = Math.hypot(c.pos.x - c.prev.x, c.pos.z - c.prev.z) / Math.max(dt, 1e-3); c.speed += (Math.min(mv, 8) - c.speed) * Math.min(1, dt * 8); c.prev.copy(c.pos);
        c.lm.group.position.copy(c.pos); c.lm.group.rotation.y = c.dir;
        if (c.lm.update(dt, c.speed) && c.pos.distanceTo(camera.position) < 26) SFX.step(c.mode === 'chase' ? 0.7 : 0.5, { x: c.pos.x, y: c.pos.y + 0.1, z: c.pos.z });
    }
}

// ---------- CO KLATKĘ ----------
const INTRO = [
    'Find 3 access cards: one on the ground floor, one on floor 1, one on floor 2.',
    'Take the stairs on the west wall and the ladders in the east shaft. Grab the rungs with your hands.',
    'Taking a card sets off the alarm: the Specimen comes to check.',
    'It sees your lamp (G or the right trigger switches it off), hears running, falling and your voice.',
    'With all 3 cards the gate to the EXIT on the ground floor opens.'
];
export function update(dt, t, ctx) {
    if (!S || S.leaving) return;
    S.clock += dt; const p = ctx.body.position;
    S.ev.update(dt, S.phase === 'play' && S.caughtT < 0);
    S.scare.update(dt);
    if (S.introSkip === undefined) { S.introSkip = introSeen('biolab'); if (S.introSkip) S.introT = Math.min(S.introT, 3); }
    if (S.introT > 0) {
        S.introT -= dt;
        const sec = Math.max(0, Math.ceil(S.introT));
        if (sec !== S.intro.last) { S.intro.last = sec; drawInstructions(S.intro, 'LAB', INTRO, 'The Specimen wakes in ' + sec + ' s', { bg: 'rgba(6,12,14,0.92)', border: '#ff3a2a', title: '#ffd8d0', text: '#d8e6ea', footer: '#ff5a3a', size: 28 }); }
        S.intro.mesh.visible = S.introT > 0 && !S.introSkip;
        if (S.introT <= 0) { S.phase = 'play'; toast('Find 3 access cards. Mind your lamp!', '#ffd27a'); }
    }
    if (S.phase === 'play' && S.caughtT < 0) S.runT += dt;
    S.ghost.tick(dt, p, S.phase === 'play' && S.caughtT < 0);
    updateLamp();
    // diody co 0,2 s, światła: migotanie, alarm pulsuje
    S.ledT -= dt; if (S.ledT <= 0) { S.ledT = 0.2; updateLeds(t); const c = new THREE.Color(); for (let i = 0; i < S.panelN; i++) S.panels.setColorAt(i, c.setScalar(Math.sin(t * 9 + i * 7.7) * Math.sin(t * 3.1 + i) > 0.93 ? 0.15 : 0.8)); S.panels.instanceColor.needsUpdate = true; }
    S.alarmT = Math.max(0, S.alarmT - dt);
    const pulse = 0.5 + 0.5 * Math.sin(t * (S.alarmT > 0 ? 7 : 2.2));
    S.alarmMat.color.setRGB(0.25 + 0.75 * pulse, 0.03, 0.02);
    S.monitors.color.setScalar(0.8 + 0.2 * Math.sin(t * 13) * Math.sin(t * 2.3));
    for (const lt of S.lamps) lt.l.intensity = lt.mode === 'p' ? lt.base * (0.3 + 0.9 * pulse) * (S.alarmT > 0 ? 1.4 : 1) : lt.base * (0.82 + 0.18 * Math.sin(t * 8 + lt.ph) * Math.sin(t * 3.7 + lt.ph));
    S.cardMesh.forEach((g, i) => { if (!S.got[i]) { g.rotation.y = t * 1.6; g.position.y = CARDS[i].y + Math.sin(t * 2 + i) * 0.05; if (Math.hypot(p.x - CARDS[i].x, p.z - CARDS[i].z) < BL.PICK_R && Math.abs(p.y - CARDS[i].y) < 1.5) takeCard(i); } });
    if (S.caughtT >= 0) {
        S.caughtT += dt;
        if (S.caughtT > 1.6) {
            if (S.cp >= 0 && takeRespawn(S)) {
                const q = BL.NODES[BL.IDX[CARDS[S.cp].node]]; setPlayerPosition(q.x, q.y + 1.0, q.z); resetSpecimens(q.x, q.y, q.z); S.caughtT = -1; S.carried = true; toast('Back at the last card. The Specimen lost you.', '#7fc47f');
            } else { S.leaving = true; ctx.goto('biolab'); return; }
        }
        animate(dt); return;
    }
    if (S.phase === 'play') thinkSpecimens(dt, p, ctx);
    animate(dt);
    S.hudT -= dt; if (S.hudT <= 0) { S.hudT = 0.15; drawHud(p); }
}
function fmt(s) { s = Math.max(0, Math.floor(s)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); }
function drawHud(p) {
    const x = S.hud.ctx; panelBg(S.hud, 'rgba(6,12,14,0.72)');
    x.textBaseline = 'middle'; x.textAlign = 'left';
    x.font = 'bold 78px "Courier New", monospace'; x.fillStyle = '#ffe0d8'; x.fillText(fmt(S.runT), 30, 74);
    if (S.df.id !== 'normal') { x.font = 'bold 22px "Courier New", monospace'; x.fillStyle = S.df.color; x.fillText(S.df.name.toUpperCase(), 330, 18); }
    x.font = 'bold 34px "Courier New", monospace'; x.fillStyle = S.cards === NCARDS ? '#7fff90' : '#ffd27a'; x.fillText('Cards ' + S.cards + '/' + NCARDS, 330, 50);
    x.font = 'bold 30px "Courier New", monospace'; x.fillStyle = '#9ad0ff'; x.fillText('FLOOR ' + BL.floorOf(p.y - 1.0), 640, 50);
    x.font = 'bold 22px "Courier New", monospace'; x.fillStyle = '#e8d8c0'; x.fillText(S.lampOn ? 'LAMP' : 'DARK', 850, 50);
    x.font = 'bold 26px "Courier New", monospace';
    let msg = 'Light and noise draw it. Search.', col = '#d8e6ea';
    if (S.cards === NCARDS) { msg = 'GO to the EXIT, ground floor!'; col = '#7fff90'; }
    else if (S.seen > 0) { msg = 'IT IS COMING! Break away!'; col = '#ff4a2a'; }
    else if (!S.lampOn) { msg = 'Lamp off: it only finds you up close.'; col = '#9ad0ff'; }
    x.fillStyle = col; x.fillText(msg, 330, 108);
    S.hud.update();
}
export const testState = () => S;   // dla testów: dostęp do stanu poziomu
export function dispose() {
    if (S) {
        S.ev.dispose(); S.ghost.dispose(); S.hud.dispose(); S.intro.dispose(); S.scare.dispose();
        disposeLabHead(S.head);
        for (const c of S.bots) c.lm.dispose();
        for (const t of S.tex) t.dispose();
        for (const k of ['leds', 'monitors', 'panels']) { const o = S[k]; if (o && o.geometry) { o.geometry.dispose(); if (o.material) o.material.dispose(); } if (o && o.dispose) o.dispose(); }
        const lamp = lighting.headLamp; lamp.visible = true; lamp.distance = S.lampBase.distance;
    }
    L.onTrigger = null; L.onKeyG = null;
    S = null;
}
