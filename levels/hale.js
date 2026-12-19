// ==========================================
// POZIOM: GABINET PROFESORA HALE (ukryty escape room dla ok. 12-latków, solo i w grupie, bez straszenia; wejście przez regał w lobby, core/haleclues.js)
// Sień z listem profesora i papugą Pióro, potem trzy pokoje. Każdy pokój dzieli ścianka: po jednej stronie mechanizm, po drugiej wskazówka (solo obchodzisz
// ściankę, w grupie jeden czyta, drugi działa). 1: szyfr (koło szyfrowe i 16 szuflad), 2: waga (dokładnie 37), 3: lustra i filtry (kolor z tablicy, 5 s światła).
// Reguły i układ z ziarna: core/halelogic.js (genRun, applyAction, tick). Stan liczy host (albo gracz solo), goście wysyłają akcje; z sieci tylko przez cleanAction / cleanState.
// Pióro daje podpowiedzi (+30 s do czasu). Za ostatnimi drzwiami: znak EXIT, nagroda i czas drużyny. Dalsze pokoje (4-6) dojdą w kolejnej części.
// ==========================================
import { THREE, L, tex, addCrispBlock, world } from '../core/engine.js';
import * as T from '../core/textures.js';
import { levelReward, getHale, patchHale } from '../core/economy.js';
import { Terminal, terminals, toast, AMBER, AMBER_DIM, GOLD, OK_COL, BAD_COL } from '../core/terminal.js';
import { buildDoor, cameraPanel, panelBg, drawInstructions, introSeen } from '../core/levelkit.js';
import * as SFX from '../core/audio.js';
import { buzz } from '../core/haptics.js';
import * as N from '../core/network.js';
import * as H from '../core/halelogic.js';
import { ARRIVAL_FROM_HALE } from '../core/haleclues.js';

const { HALE } = H;
const W = 6.5, ZS = 8, ZN = -28, HT = 3.6, BEAM_Y = 1.25;
const DOORS = [{ x: -3, z: -8, w: 2 }, { x: -3, z: -16, w: 2 }, { x: -5.7, z: -24, w: 1.6 }];
const cellX = (c) => -5.6 + c * 1.2, cellZ = (r) => -17.6 - r * 1.2;
const BEAM_COL = { white: 0xfff4d0, red: 0xff3030, blue: 0x3a6aff, yellow: 0xffe030, purple: 0xb040ff, green: 0x30e060, orange: 0xff8a20, brown: 0x8a5a30 };
const CSS_COL = { '': '#7a6a50', red: '#ff4040', blue: '#4a7aff', yellow: '#ffe040', purple: '#b84cff', green: '#3ae070', orange: '#ff9a30', white: '#fff4d0', brown: '#9a6a40' };
const EVENTS = ['ok', 'bad', 'lock', 'solved', 'heavy', 'light', 'hint', 'turn'];
const PARROT = 'Pi\u00f3ro';
export const info = { id: 'hale', name: "Professor Hale's Study", spawn: [0, 1.0, 5] };
let S = null;
const mmss = (s) => { s = Math.max(0, Math.round(s)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };

export function build() {
    L.spawn = info.spawn.slice();
    L.bounds = { minX: -W + 0.35, maxX: W - 0.35, minZ: ZN + 0.35, maxZ: ZS - 0.35, maxY: HT - 0.2 };
    const seed = L.levelSeed !== undefined ? L.levelSeed : (Math.random() * 1e9) | 0, run = H.genRun(seed);
    S = { run: run, st: H.newState(run), clock: 0, lastHostMsg: -10, netT: 0, hudT: 0, terms: [], doors: [], keys: {}, leaving: false, shownRoom: 0, lastEv: '', hint: '', introT: introSeen('hale') ? 0 : 9 };
    buildShell(); buildFoyer(); buildRoom1(); buildRoom2(); buildRoom3(); buildEnd();
    N.onLevelMsg(onNet);
    S.hud = cameraPanel(1024, 150, 0.42, 0.062, 0.2, -0.75, 990);
    S.intro = cameraPanel(1280, 820, 1.0, 0.64, -0.04, -1.05, 995); drawIntro();
}

// ---------- BRYŁA ----------
const paperCol = 0xd8e0c8, trim = 0x2a1a10;
// Tapeta gabinetu: zielone pasy ze złotą linią (wspólne tekstury ścian mają zacieki i odciski dłoni, a to poziom dla dzieci)
let paperTex = null;
function paper() {
    if (paperTex) return paperTex;
    const c = T.makeCanvas(512, 512), x = c.getContext('2d');
    x.fillStyle = '#3e5a46'; x.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 8; i++) { x.fillStyle = i % 2 ? '#456650' : '#3a5442'; x.fillRect(i * 64, 0, 64, 512); x.fillStyle = 'rgba(214,180,90,0.55)'; x.fillRect(i * 64 + 30, 0, 3, 512); }
    for (let k = 0; k < 900; k++) { x.fillStyle = 'rgba(0,0,0,0.05)'; x.fillRect((k * 97) % 512, (k * 53) % 512, 2, 2); }
    paperTex = T.toTex(c, true); return paperTex;
}
function wallX(z, x0, x1, t) { addCrispBlock((x0 + x1) / 2, HT / 2, z, x1 - x0, HT, t || 0.3, paperCol, trim, paper()); }
function wallZ(x, z0, z1, t) { addCrispBlock(x, HT / 2, (z0 + z1) / 2, t || 0.3, HT, z1 - z0, paperCol, trim, paper()); }
function buildShell() {
    addCrispBlock(0, -0.1, (ZS + ZN) / 2, 2 * W + 0.6, 0.2, ZS - ZN + 0.6, 0x7a5434, 0x2a1a0e, tex.wood);
    addCrispBlock(0, HT + 0.1, (ZS + ZN) / 2, 2 * W + 0.6, 0.2, ZS - ZN + 0.6, 0x6a4a30, 0x1a120a, tex.wood);
    wallZ(-W - 0.15, ZN, ZS); wallZ(W + 0.15, ZN, ZS); wallX(ZS + 0.15, -W, W); wallX(ZN - 0.15, -W, W);
    wallX(0, -W, -1.2); wallX(0, 1.2, W);   // sień | pokój 1 (szerokie przejście)
    for (const d of DOORS) { if (d.x - d.w / 2 > -W + 0.05) wallX(d.z, -W, d.x - d.w / 2); wallX(d.z, d.x + d.w / 2, W); }
    for (const [z0, z1] of [[-8, -1.5], [-16, -9.5], [-24, -17.5]]) wallZ(0, z0, z1, 0.2);   // ścianki dzielące pokoje na połowy
    DOORS.forEach((d, i) => {
        const m = addCrispBlock(d.x, HT / 2, d.z, d.w, HT, 0.22, 0x4a2e1a, 0xffc040, tex.wood);
        S.doors.push({ m: m, ob: L.obstacles[L.obstacles.length - 1], slide: 0, open: false, i: i });
    });
    for (const [x, z, c] of [[0, 5, 0xffd8a0], [-3, 2.5, 0xffc890], [-3, -4, 0xffd0a0], [3.2, -4, 0xffd0a0], [-3, -12, 0xffd0a0], [3.2, -12, 0xffd0a0], [-3, -20, 0xffd8b0], [3.2, -20, 0xffd0a0], [-3, -26, 0xffe0b0]]) {
        const l = new THREE.PointLight(c, 13, 11, 1.6); l.position.set(x, HT - 0.5, z); L.root.add(l);
        const s = new THREE.Mesh(new THREE.SphereGeometry(0.16, 12, 8), new THREE.MeshStandardMaterial({ color: 0xfff0d0, emissive: c, emissiveIntensity: 1.6 })); s.position.set(x, HT - 0.25, z); L.root.add(s);
    }
}
// Panel na ścianie: Terminal z obrotem (0 = patrzy na +z)
function panel(draw, cw, ch, w, h, x, y, z, rotY) {
    const t = new Terminal(draw, cw, ch), m = t.createMesh(w, h); m.position.set(x, y, z); m.rotation.y = rotY; L.root.add(m); S.terms.push(t); return t;
}
function frame(x, y, z, w, h, rotY) {   // drewniana rama za panelem
    const f = new THREE.Mesh(new THREE.BoxGeometry(w + 0.12, h + 0.12, 0.05), new THREE.MeshStandardMaterial({ color: 0x3a2414, roughness: 0.7, map: tex.wood }));
    f.position.set(x, y, z); f.rotation.y = rotY; f.translateZ(-0.03); L.root.add(f);
}
function shelf(x, z, rotY, len) {   // regał z książkami (instancje)
    const R = H.mkRng(Math.round(x * 31 + z * 17) >>> 0), g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = rotY; L.root.add(g);
    const body = new THREE.Mesh(new THREE.BoxGeometry(len, 2.4, 0.4), new THREE.MeshStandardMaterial({ color: 0x4a2e1a, map: tex.wood, roughness: 0.75 })); body.position.set(0, 1.2, -0.05); g.add(body);
    const n = Math.floor(len / 0.09) * 4, books = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ roughness: 0.8 }), n), m4 = new THREE.Matrix4(), c = new THREE.Color();
    const cols = [0x8a2a2a, 0x2a4a7a, 0x2a6a3a, 0x7a6a2a, 0x5a2a6a, 0x9a5a2a];
    let k = 0; for (let row = 0; row < 4; row++) for (let bx = -len / 2 + 0.07; bx < len / 2 - 0.07 && k < n; bx += 0.09) {
        const hgt = 0.3 + R() * 0.14; m4.makeScale(0.07, hgt, 0.26).setPosition(bx, 0.28 + row * 0.56 + hgt / 2, 0.08); books.setMatrixAt(k, m4); books.setColorAt(k, c.setHex(cols[Math.floor(R() * cols.length)])); k++;
    }
    books.count = k; g.add(books);
}
// Papuga Pióro: zielona, z żółtym dziobem i czerwonym ogonem
function parrot(x, y, z, rotY) {
    const g = new THREE.Group(); g.position.set(x, y, z); g.rotation.y = rotY; L.root.add(g);
    const green = new THREE.MeshStandardMaterial({ color: 0x2fbf4f, roughness: 0.6 }), yel = new THREE.MeshStandardMaterial({ color: 0xffc020 }), red = new THREE.MeshStandardMaterial({ color: 0xd8302a }), blk = new THREE.MeshBasicMaterial({ color: 0x080808 });
    const add = (geo, mat, px, py, pz, sx, sy, sz) => { const m = new THREE.Mesh(geo, mat); m.position.set(px, py, pz); if (sx) m.scale.set(sx, sy, sz); g.add(m); return m; };
    add(new THREE.SphereGeometry(0.12, 12, 10), green, 0, 0.14, 0, 0.9, 1.25, 0.9);
    const head = add(new THREE.SphereGeometry(0.085, 12, 10), green, 0, 0.32, 0.03);
    add(new THREE.ConeGeometry(0.03, 0.08, 8), yel, 0, 0.3, 0.12).rotation.x = Math.PI / 2 + 0.5;
    for (const s of [-1, 1]) add(new THREE.SphereGeometry(0.014, 6, 5), blk, s * 0.05, 0.34, 0.08);
    add(new THREE.BoxGeometry(0.06, 0.2, 0.03), red, 0, 0.0, -0.1).rotation.x = -0.5;
    add(new THREE.CylinderGeometry(0.012, 0.012, 0.36, 6), new THREE.MeshStandardMaterial({ color: 0x5a3a1a }), 0, 0, 0).rotation.z = Math.PI / 2;
    return { g: g, head: head };
}

// ---------- SIEŃ ----------
function buildFoyer() {
    buildDoor({ x: 0, z: ZS - 0.03, rotY: Math.PI, label: 'LOBBY', color: '#ffd8a0', wood: 0x5a3a22, portal: { target: 'lobby', spawn: ARRIVAL_FROM_HALE, onEnter: () => toast('Back to the lobby. The study waits for you.', '#ffd8a0') } });
    shelf(-W + 0.25, 4, Math.PI / 2, 3.2); shelf(W - 0.25, 4, -Math.PI / 2, 3.2);
    const desk = addCrispBlock(-3.2, 0.42, 1.6, 2.0, 0.84, 0.9, 0x5a3a22, 0x1a0e06, tex.wood);
    desk.castShadow = true;
    S.parrot = parrot(-3.9, 0.84, 1.6, 0.4);
    const rug = new THREE.Mesh(new THREE.PlaneGeometry(4, 3), new THREE.MeshStandardMaterial({ color: 0x7a2a2a, roughness: 0.95 })); rug.rotation.x = -Math.PI / 2; rug.position.set(0, 0.01, 4.4); L.root.add(rug);
    S.letter = panel(drawLetter, 900, 620, 1.8, 1.24, 3.2, 1.7, 0.17, 0); frame(3.2, 1.7, 0.17, 1.8, 1.24, 0);
}
function drawLetter(t) {
    t.background(); t.header('A LETTER ON THE WALL', 'Prof. Hale', AMBER_DIM);
    const lines = ['Dear young detectives,', '', 'I have hidden myself behind three locked rooms.', 'Each room is split by a wall: the clue is on one side,', 'the machine on the other. Talk, look, think!', '', 'My parrot ' + PARROT + ' knows a little. Ask him,', 'but every hint costs 30 seconds.', '', 'Good luck! - Professor Hale'];
    lines.forEach((l, i) => t.text(l, 40, 110 + i * 46, 28, i === 0 || i === 9 ? GOLD : AMBER, 'left', i === 0));
    t.scanlines();
}

// ---------- POKÓJ 1: SZYFR ----------
function buildRoom1() {
    addCrispBlock(-W + 0.2, 0.95, -4.6, 0.4, 1.9, 1.9, 0x4a2e1a, 0x1a0e06, tex.wood);   // szafka z szufladami
    S.cab = panel(drawCabinet, 640, 640, 1.5, 1.5, -W + 0.42, 1.2, -4.6, Math.PI / 2);
    S.wheel = panel(drawWheel, 900, 720, 1.6, 1.28, -0.12, 1.55, -4.6, -Math.PI / 2); frame(-0.12, 1.55, -4.6, 1.6, 1.28, -Math.PI / 2);
    S.key = panel(drawKey, 800, 520, 1.8, 1.17, W - 0.02, 1.7, -4.6, -Math.PI / 2); frame(W - 0.02, 1.7, -4.6, 1.8, 1.17, -Math.PI / 2);
    shelf(3.2, -7.75, 0, 3.6);
}
function drawCabinet(t) {
    const st = S.st, lk = st.lk > 0;
    t.background(); t.header('16 DRAWERS', lk ? 'LOCKED ' + Math.ceil(st.lk) + ' s' : (st.room > 0 ? 'OPEN!' : 'Order: ' + st.step + '/3'), lk ? BAD_COL : (st.room > 0 ? OK_COL : AMBER_DIM));
    H.DRAWERS.forEach((ch, i) => {
        const opened = st.room > 0 ? S.run.word.includes(i) : S.run.word.slice(0, st.step).includes(i);
        t.btn('d' + i, 30 + (i % 4) * 148, 92 + Math.floor(i / 4) * 134, 132, 118, ch, () => act('drawer', i), { size: 52, active: opened, tone: opened ? 'ok' : undefined, disabled: lk || st.room > 0 });
    });
}
function drawWheel(t) {
    const st = S.st, w = st.wheel, cx = 250, cy = 400, R1 = 200, R2 = 150;
    t.background(); t.header('CIPHER WHEEL', 'turned ' + w, AMBER_DIM);
    const c = t.ctx;
    for (let i = 0; i < 26; i++) {
        const a = -Math.PI / 2 + i * Math.PI * 2 / 26, ch = String.fromCharCode(65 + i);
        t.text(ch, cx + Math.cos(a) * R1, cy + Math.sin(a) * R1, 24, AMBER, 'center', true);
        t.text(H.shiftLetter(ch, -w), cx + Math.cos(a) * R2, cy + Math.sin(a) * R2, 22, GOLD, 'center', false);
    }
    c.strokeStyle = AMBER_DIM; c.lineWidth = 2; c.beginPath(); c.arc(cx, cy, 175, 0, Math.PI * 2); c.stroke(); c.beginPath(); c.arc(cx, cy, 125, 0, Math.PI * 2); c.stroke();
    t.btn('wl', cx - 120, cy - 30, 100, 60, '<', () => act('wheel', -1), { size: 40 }); t.btn('wr', cx + 20, cy - 30, 100, 60, '>', () => act('wheel', 1), { size: 40 });
    t.text('NOTE:', 520, 130, 28, AMBER_DIM, 'left', true);
    t.text(S.run.enc.join('  '), 520, 190, 64, GOLD, 'left', true);
    t.text('Outer ring = note,', 520, 260, 22, AMBER, 'left'); t.text('inner ring = drawer.', 520, 290, 22, AMBER, 'left');
    hintArea(t, 0, 520, 360);
    t.scanlines();
}
function drawKey(t) {
    t.background(); t.header('THE KEY', '', AMBER_DIM);
    t.text(String(S.run.shift), 400, 230, 190, GOLD, 'center', true);
    t.text('Turn the wheel ' + S.run.shift + (S.run.shift === 1 ? ' step.' : ' steps.'), 400, 390, 34, AMBER, 'center', true);
    t.text(S.st.grp ? 'Tell your team!' : 'Remember it, then go back.', 400, 450, 26, AMBER_DIM, 'center');
}
// Podpowiedź papugi na panelu pokoju: przycisk i ostatnia podpowiedź
function hintArea(t, room, x, y) {
    const st = S.st, n = st.hints[room], left = H.HINTS[room].length - n, here = st.room === room;
    t.btn('hint' + room, x, y, 340, 62, left > 0 ? 'ASK ' + PARROT.toUpperCase() + ' +30s' : 'NO MORE HINTS', () => act('hint', room), { size: 22, tone: 'gold', disabled: !here || left <= 0 });
    if (n > 0) { const lines = wrap(H.HINTS[room][n - 1], 26); lines.forEach((l, i) => t.text(l, x, y + 100 + i * 30, 22, GOLD, 'left')); }
}
function wrap(s, max) { const out = []; let cur = ''; for (const w of s.split(' ')) { if ((cur + ' ' + w).trim().length > max) { out.push(cur); cur = w; } else cur = (cur + ' ' + w).trim(); } if (cur) out.push(cur); return out; }

// ---------- POKÓJ 2: WAGA ----------
function buildRoom2() {
    S.scaleT = panel(drawScale, 900, 720, 1.7, 1.36, -W + 0.02, 1.55, -12, Math.PI / 2); frame(-W + 0.02, 1.55, -12, 1.7, 1.36, Math.PI / 2);
    S.board2 = panel(drawBoard2, 800, 560, 1.8, 1.26, W - 0.02, 1.7, -12, -Math.PI / 2); frame(W - 0.02, 1.7, -12, 1.8, 1.26, -Math.PI / 2);
    const brass = new THREE.MeshStandardMaterial({ color: 0xc8a040, metalness: 0.8, roughness: 0.35 }), g = new THREE.Group(); g.position.set(-3.2, 0, -12.6); L.root.add(g);
    addCrispBlock(-3.2, 0.4, -12.6, 0.9, 0.8, 0.6, 0x5a3a22, 0x1a0e06, tex.wood);
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.05, 0.9, 10), brass); post.position.y = 1.25; g.add(post);
    const beam = new THREE.Group(); beam.position.y = 1.7; g.add(beam);
    const bar = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.05, 0.05), brass); beam.add(bar);
    S.pans = [];
    for (const s of [-1, 1]) {
        const pan = new THREE.Group(); pan.position.x = s * 0.68; beam.add(pan);
        const dish = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.2, 0.04, 16), brass); dish.position.y = -0.42; pan.add(dish);
        const rope = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.4, 4), brass); rope.position.y = -0.2; pan.add(rope);
        S.pans.push(pan);
    }
    const wt = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 0.16, 12), new THREE.MeshStandardMaterial({ color: 0x3a3a40, metalness: 0.7, roughness: 0.4 })); wt.position.y = -0.32; S.pans[1].add(wt);
    const mat = (c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.6 });
    const geos = [new THREE.CylinderGeometry(0.05, 0.04, 0.09, 10), new THREE.BoxGeometry(0.16, 0.04, 0.12), new THREE.ConeGeometry(0.06, 0.14, 10), new THREE.SphereGeometry(0.07, 12, 10), new THREE.DodecahedronGeometry(0.06)];
    const cols = [0xf0f0f0, 0x8a2a2a, 0xffd060, 0x3a7ac0, 0x8a8a80], off = [[-0.12, 0], [0.1, 0.06], [0, -0.1], [0.1, -0.08], [-0.08, 0.1]];
    S.items = geos.map((geo, i) => { const m = new THREE.Mesh(geo, mat(cols[i])); m.position.set(off[i][0], -0.33, off[i][1]); m.visible = false; S.pans[0].add(m); return m; });
    S.beam = beam;
    shelf(3.2, -15.75, 0, 3.6);
}
function drawScale(t) {
    const st = S.st, solved = st.room > 1, res = solved ? 'ok' : st.wres;
    t.background(); t.header('THE SCALE', 'needs exactly ' + HALE.TARGET, AMBER_DIM);
    H.ITEMS.forEach((nm, i) => {
        const on = (st.pan & (1 << i)) !== 0, label = i === 4 ? nm + ' (' + S.run.w[4] + ')' : nm;
        t.btn('it' + i, 30, 96 + i * 82, 340, 68, (on ? '[x] ' : '[ ] ') + label, () => act('pan', i), { size: 26, active: on, disabled: st.room !== 1 });
    });
    t.btn('weigh', 30, 520, 340, 76, 'WEIGH', () => act('weigh', 0), { size: 34, tone: 'ok', disabled: st.room !== 1 });
    const word = { ok: 'BALANCED!', heavy: 'TOO HEAVY', light: 'TOO LIGHT' }[res] || 'Put things on the pan';
    t.text(word, 640, 150, res ? 52 : 26, res === 'ok' ? OK_COL : (res ? BAD_COL : AMBER_DIM), 'center', true);
    hintArea(t, 1, 470, 230);
    t.scanlines();
}
function drawBoard2(t) {
    t.background(); t.header('WHAT THINGS WEIGH', '', AMBER_DIM);
    H.scaleClues(S.run).forEach((l, i) => t.text(l, 400, 140 + i * 90, 46, i === 0 ? GOLD : AMBER, 'center', true));
    t.text('The stone has its weight written on it.', 400, 510, 24, AMBER_DIM, 'center');
}

// ---------- POKÓJ 3: LUSTRA I FILTRY ----------
function buildRoom3() {
    S.desk3 = panel(drawDesk3, 800, 560, 1.4, 0.98, -5.2, 1.6, -16.17, Math.PI); frame(-5.2, 1.6, -16.17, 1.4, 0.98, Math.PI);
    S.board3 = panel(drawBoard3, 800, 600, 1.8, 1.35, W - 0.02, 1.7, -20, -Math.PI / 2); frame(W - 0.02, 1.7, -20, 1.8, 1.35, -Math.PI / 2);
    const metal = new THREE.MeshStandardMaterial({ color: 0x5a4a3a, metalness: 0.6, roughness: 0.45 }), glass = new THREE.MeshStandardMaterial({ color: 0xd8e8ff, metalness: 1, roughness: 0.05, emissive: 0x203040 });
    const lamp = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.16, 0.3, 14), new THREE.MeshStandardMaterial({ color: 0xfff0c0, emissive: 0xfff0c0, emissiveIntensity: 2 })); lamp.rotation.z = Math.PI / 2; lamp.position.set(-W + 0.15, BEAM_Y, cellZ(0)); L.root.add(lamp);
    S.mirrors = H.MIRRORS.map(([c, r], i) => {
        const x = cellX(c), z = cellZ(r), post = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.05, BEAM_Y - 0.3, 8), metal); post.position.set(x, (BEAM_Y - 0.3) / 2, z); L.root.add(post);
        const g = new THREE.Group(); g.position.set(x, BEAM_Y, z); L.root.add(g);
        const plate = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.5, 0.03), glass); g.add(plate);
        const term = panel((t) => drawStand(t, 'MIRROR ' + (i + 1), ['/', '\\', 'flat'][S.st.mir[i]], () => act('mirror', i), 'TURN'), 256, 160, 0.4, 0.25, x, 0.75, z + 0.2, 0);
        return { g: g, plate: plate, term: term };
    });
    S.filters = H.FILTERS.map(([c, r], i) => {
        const x = cellX(c), z = cellZ(r), post = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.05, BEAM_Y - 0.3, 8), metal); post.position.set(x, (BEAM_Y - 0.3) / 2, z); L.root.add(post);
        const ring = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.025, 8, 24), metal); ring.position.set(x, BEAM_Y, z); ring.rotation.y = c === 3 ? 0 : Math.PI / 2; L.root.add(ring);
        const pane = new THREE.Mesh(new THREE.CircleGeometry(0.21, 24), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.55, side: THREE.DoubleSide, depthWrite: false })); pane.position.copy(ring.position); pane.rotation.copy(ring.rotation); L.root.add(pane);
        const term = panel((t) => drawStand(t, 'FILTER ' + (i + 1), (H.COLORS[S.st.fil[i]] || 'none').toUpperCase(), () => act('filter', i), 'COLOUR', CSS_COL[H.COLORS[S.st.fil[i]]]), 256, 160, 0.4, 0.25, x + 0.3, 0.75, z + 0.2, 0);
        return { pane: pane, term: term };
    });
    const bm = new THREE.BoxGeometry(1, 1, 1);
    S.beamSegs = []; for (let i = 0; i < 8; i++) { const m = new THREE.Mesh(bm, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false })); m.visible = false; L.root.add(m); S.beamSegs.push(m); }
    S.crystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.18), new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0x6a40a0, emissiveIntensity: 0.4, roughness: 0.2 }));
    S.crystal.position.set(cellX(0), BEAM_Y, -23.85); L.root.add(S.crystal);
}
function drawStand(t, title, value, fn, label, col) {
    t.ctx.fillStyle = '#140c05'; t.ctx.fillRect(0, 0, t.W, t.H);
    t.text(title, 128, 24, 22, AMBER_DIM, 'center', true); t.text(value, 128, 62, 34, col || GOLD, 'center', true);
    t.btn('turn', 28, 96, 200, 52, label, fn, { size: 26, disabled: S.st.room !== 2 });
}
function drawDesk3(t) {
    const st = S.st, b = H.traceBeam(st.mir, st.fil), solved = st.room > 2;
    t.background(); t.header('LIGHT LAB', solved ? 'DOOR OPEN' : 'hold ' + HALE.HOLD + ' s', solved ? OK_COL : AMBER_DIM);
    t.text(b.hit ? 'The beam hits the crystal' : 'The beam misses the crystal', 30, 110, 28, b.hit ? OK_COL : AMBER, 'left', true);
    t.text('Beam colour: ' + b.color.toUpperCase(), 30, 160, 28, CSS_COL[b.color] || AMBER, 'left', true);
    t.bar(30, 200, 360, 30, solved ? 1 : st.charge / HALE.HOLD, OK_COL);
    hintArea(t, 2, 430, 100);
}
function drawBoard3(t) {
    const need = S.run.need;
    t.background(); t.header('THE DOOR WANTS', '', AMBER_DIM);
    t.text(need.toUpperCase() + ' LIGHT', 400, 140, 64, CSS_COL[need], 'center', true);
    const rows = [['red', 'blue', 'purple'], ['blue', 'yellow', 'green'], ['red', 'yellow', 'orange']], c = t.ctx;
    rows.forEach((r, i) => {
        const y = 260 + i * 100;
        r.forEach((col, k) => { c.fillStyle = CSS_COL[col]; c.beginPath(); c.arc(220 + k * 180, y, 34, 0, Math.PI * 2); c.fill(); });
        t.text('+', 310, y, 40, AMBER, 'center', true); t.text('=', 490, y, 40, AMBER, 'center', true);
    });
}

// ---------- KONIEC CZĘŚCI ----------
function buildEnd() {
    buildDoor({ x: -5.7, z: ZN + 0.03, rotY: 0, label: 'EXIT', color: '#ffd27a', glow: 0xffc060, wood: 0x5a3a22, light: true, portal: { target: 'lobby', spawn: ARRIVAL_FROM_HALE, onEnter: finish } });
    S.endSign = panel(drawEnd, 800, 420, 1.6, 0.84, 1.5, 1.7, ZN + 0.02, 0);
}
function drawEnd(t) {
    t.background(); t.text('THE TRAIL GOES ON...', 400, 120, 44, GOLD, 'center', true);
    t.text('A note: "Rooms 4, 5 and 6 are still locked.', 400, 220, 26, AMBER, 'center'); t.text('Come back soon!" - Prof. Hale', 400, 262, 26, AMBER, 'center');
    t.text('Your time: ' + mmss(H.totalTime(S.st)), 400, 340, 34, AMBER, 'center', true);
}
function finish() {
    if (!S || S.leaving) return; S.leaving = true;
    const sec = H.totalTime(S.st), r = H.finishRun(getHale(), sec); patchHale(r.state);
    toast('Three rooms solved in ' + mmss(sec) + (r.best ? ' - a new team record!' : '') + ' The trail goes on...', '#ffd27a');
    levelReward('hale', HALE.REWARD_FIRST, HALE.REWARD_REPEAT, "Professor Hale's rooms");
}

// ---------- SIEĆ I STAN ----------
function isAuthority() {
    if (N.NET.mode !== 'guest') return true;
    const hs = N.hostState();
    return !(hs && hs.lvl === 'hale' && S.clock - S.lastHostMsg < 1.5);
}
function playersHere() { let n = 1; if (N.NET.mode === 'host') for (const id in N.playersState) { const p = N.playersState[id]; if (id !== N.myId() && p && p.lvl === 'hale') n++; } return n; }
function act(k, v) {
    if (!S) return; const a = H.cleanAction({ k: k, v: v }); if (!a) return;
    if (isAuthority()) apply(a); else N.sendLevelMsg({ k: 'a', a: a });
}
function apply(a) { const r = H.applyAction(S.run, S.st, a); S.st = r.st; if (r.ev) { feedback(r.ev); S.lastEv = r.ev; } S.netT = 0; }
function onNet(msg, from) {
    if (!S || !msg || typeof msg !== 'object') return;
    if (N.NET.mode === 'host') {
        const p = N.playersState[from]; if (msg.k !== 'a' || !p || p.lvl !== 'hale') return;
        const a = H.cleanAction(msg.a); if (a) apply(a); return;
    }
    if (msg.k !== 'st') return;
    const st = H.cleanState(msg.s); if (!st) return;
    if (Number.isInteger(msg.sd) && msg.sd >= 0 && msg.sd <= 4294967295 && msg.sd !== S.run.seed) { S.run = H.genRun(msg.sd); S.keys = {}; }   // układ hosta (gdy gość wszedł sam)
    S.lastHostMsg = S.clock; S.st = st;
    if (EVENTS.includes(msg.ev)) feedback(msg.ev, true);
}
function feedback(ev, remote) {
    const room = S.st.room;
    if (ev === 'ok') SFX.beep && SFX.beep(880, 0.05, 0.08);
    else if (ev === 'turn') SFX.beep && SFX.beep(620, 0.03, 0.04);
    else if (ev === 'bad') { SFX.beep && SFX.beep(180, 0.06, 0.25); toast('Wrong drawer! The order starts again.', '#ff9a70'); }
    else if (ev === 'lock') { SFX.beep && SFX.beep(120, 0.08, 0.5); toast('Three mistakes: the drawers lock for ' + HALE.LOCK + ' s.', '#ff7a5a'); }
    else if (ev === 'heavy' || ev === 'light') SFX.beep && SFX.beep(ev === 'heavy' ? 220 : 440, 0.05, 0.2);
    else if (ev === 'hint') { const r = Math.min(room, HALE.ROOMS - 1), h = H.HINTS[r][Math.max(0, S.st.hints[r] - 1)]; toast(PARROT + ': "' + h + '" (+30 s)', '#9fe870'); S.parrotT = 1.2; SFX.beep && SFX.beep(1400, 0.04, 0.06); }
    else if (ev === 'solved') { SFX.bell && SFX.bell(); buzz('both', 0.5, 160); toast(room >= HALE.ROOMS ? 'All three rooms solved! The last door is open.' : 'Room ' + room + ' solved! A door slides open.', '#ffd27a'); }
    if (!remote) S.keys = {};
}

// ---------- AKTUALIZACJA ----------
export function update(dt, t) {
    if (!S) return;
    S.clock += dt;
    if (isAuthority()) {
        if (N.NET.mode === 'host') S.st.grp = playersHere() > 1;
        const r = H.tick(S.run, S.st, dt); S.st = r.st; if (r.ev) { feedback(r.ev); S.lastEv = r.ev; }
        if (N.NET.mode === 'host') { S.netT -= dt; if (S.netT <= 0) { S.netT = 0.2; N.sendLevelMsg({ k: 'st', sd: S.run.seed, s: S.st, ev: S.lastEv }); S.lastEv = ''; } }
    }
    render(dt, t);
}
function dirtyIf(term, key) { if (S.keys[term] !== key) { S.keys[term] = key; S[term].dirty = true; } }
function render(dt, t) {
    const st = S.st;
    for (const d of S.doors) {
        if (st.room > d.i && !d.open) { d.open = true; if (d.ob) { world.removeBody(d.ob.body); const k = L.obstacles.indexOf(d.ob); if (k >= 0) L.obstacles.splice(k, 1); d.ob = null; } SFX.creak && SFX.creak(0.4, { x: d.m.position.x, y: 1.5, z: d.m.position.z }); }
        if (d.open && d.slide < 1) { d.slide = Math.min(1, d.slide + dt / 1.6); d.m.position.y = HT / 2 - d.slide * (HT + 0.05); if (d.slide >= 1) d.m.visible = false; }
    }
    dirtyIf('cab', st.room + ',' + st.step + ',' + Math.ceil(st.lk));
    dirtyIf('wheel', st.wheel + ',' + st.hints[0] + ',' + st.room);
    dirtyIf('key', st.grp + ',' + S.run.seed);
    dirtyIf('scaleT', st.pan + ',' + st.wres + ',' + st.room + ',' + st.hints[1]);
    dirtyIf('board2', String(S.run.seed)); dirtyIf('board3', String(S.run.seed)); dirtyIf('endSign', String(H.totalTime(st)));
    dirtyIf('desk3', st.mir.join() + st.fil.join() + ',' + st.room + ',' + Math.round(st.charge * 10) + ',' + st.hints[2]);
    S.mirrors.forEach((m, i) => { const s = st.mir[i]; m.g.rotation.y = s === 0 ? -Math.PI / 4 : (s === 1 ? Math.PI / 4 : 0); m.plate.scale.y = s === 2 ? 0.12 : 1; m.plate.position.y = s === 2 ? -0.28 : 0; const k = s + ',' + st.room; if (m.key !== k) { m.key = k; m.term.dirty = true; } });
    S.filters.forEach((f, i) => { const c = H.COLORS[st.fil[i]]; f.pane.visible = !!c; if (c) f.pane.material.color.setHex(BEAM_COL[c]); const k = st.fil[i] + ',' + st.room; if (f.key !== k) { f.key = k; f.term.dirty = true; } });
    for (let i = 0; i < S.items.length; i++) S.items[i].visible = (st.pan & (1 << i)) !== 0;
    const want = st.room > 1 || st.wres === 'ok' ? 0 : (st.wres === 'heavy' ? -0.22 : (st.wres === 'light' ? 0.22 : 0.12));
    S.beam.rotation.z += (want - S.beam.rotation.z) * Math.min(1, dt * 4); for (const p of S.pans) p.rotation.z = -S.beam.rotation.z;
    drawBeam(st);
    S.crystal.rotation.y = t * 0.8; S.crystal.material.emissiveIntensity = st.room > 2 ? 2.2 : 0.4 + 1.6 * st.charge / HALE.HOLD;
    if (S.parrotT > 0) { S.parrotT -= dt; S.parrot.head.rotation.z = Math.sin(t * 18) * 0.25; } else S.parrot.head.rotation.z = 0;
    S.hudT -= dt; if (S.hudT <= 0) { S.hudT = 0.25; drawHud(); }
    if (S.introT > 0) { S.introT -= dt; S.intro.mesh.visible = S.introT > 0; } else S.intro.mesh.visible = false;
}
function drawBeam(st) {
    const b = beamSegments(st.mir, st.fil);
    S.beamSegs.forEach((m, i) => {
        const s = b[i]; m.visible = !!s; if (!s) return;
        const ax = Math.max(-W + 0.05, Math.min(-0.12, cellX(s.a[0]))), az = Math.max(-23.85, Math.min(-16.15, cellZ(s.a[1]))), bx = Math.max(-W + 0.05, Math.min(-0.12, cellX(s.b[0]))), bz = Math.max(-23.85, Math.min(-16.15, cellZ(s.b[1])));
        const dx = bx - ax, dz = bz - az, len = Math.hypot(dx, dz) || 0.01;
        m.position.set((ax + bx) / 2, BEAM_Y, (az + bz) / 2); m.rotation.set(0, Math.atan2(-dz, dx), 0); m.scale.set(len, 0.035, 0.035); m.material.color.setHex(BEAM_COL[s.color] || 0xffffff);
    });
}
// Odcinki promienia z kolorem (zmiana koloru po filtrze, zakręt na lustrze); te same reguły co H.traceBeam
function beamSegments(mir, fil) {
    const p = H.traceBeam(mir, fil).path, segs = [], cols = [];
    for (let i = 0; i + 1 < p.length; i++) {
        const a = p[i], b = p[i + 1], dc = Math.sign(b[0] - a[0]), dr = Math.sign(b[1] - a[1]); let s = a;
        for (let c = a[0], r = a[1]; c !== b[0] || r !== b[1];) {
            c += dc; r += dr;
            const fi = H.FILTERS.findIndex(f => f[0] === c && f[1] === r);
            if (fi >= 0 && fil[fi]) { segs.push({ a: s, b: [c, r], color: H.mixColor(cols) }); cols.push(H.COLORS[fil[fi]]); s = [c, r]; }
        }
        segs.push({ a: s, b: b, color: H.mixColor(cols) });
    }
    return segs;
}
function drawHud() {
    const p = S.hud, x = p.ctx, st = S.st, W2 = p.canvas.width;
    panelBg(p, 'rgba(20,12,5,0.72)', 'rgba(255,200,120,0.5)');
    x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillStyle = '#ffd8a0'; x.font = 'bold 44px serif';
    const room = st.room >= HALE.ROOMS ? 'All rooms solved!' : 'Room ' + (st.room + 1) + ' of ' + HALE.ROOMS;
    x.fillText(room + '   ' + mmss(st.t) + (st.pen ? '  (+' + st.pen + ' s)' : ''), W2 / 2, 76);
    p.update();
}
function drawIntro() {
    const lines = ['Three locked rooms. Each one has a clue on one side of a wall and a machine on the other.', 'Point and click (or use the laser) on the panels to work the machines.',
        'Stuck? Ask the parrot ' + PARROT + ' on the panel. Each hint adds 30 seconds.', 'Playing together? Split up: one reads the clue, one works the machine.'];
    drawInstructions(S.intro, "PROFESSOR HALE'S STUDY", lines, 'No monsters here. Just puzzles.', { bg: 'rgba(24,14,6,0.92)', border: '#ffc070', title: '#ffd8a0', text: '#f0e0c0', size: 32 });
    S.intro.update();
}

export function dispose() {
    N.onLevelMsg(null);
    if (!S) return;
    for (const t of S.terms) { const i = terminals.indexOf(t); if (i >= 0) terminals.splice(i, 1); }
    S.hud.dispose(); S.intro.dispose();
    S = null;
}
// Dla testów: stan, akcje przez prawdziwe przyciski paneli i rozwiązanie z logiki
export const testState = () => S ? { st: S.st, run: S.run, doors: S.doors.map(d => d.open), terms: S.terms.length, leaving: S.leaving } : null;
export function debugPress(term, id) {
    if (!S || !S[term]) return false; const T2 = S[term]; T2.redraw();
    const b = T2.buttons.find(q => q.id === id); if (!b) return false; b.action(); T2.redraw(); return true;
}
export const debugMirror = (i) => { if (!S) return false; const T2 = S.mirrors[i].term; T2.redraw(); const b = T2.buttons.find(q => q.id === 'turn'); if (b) b.action(); return !!b; };
export const debugFilter = (i) => { if (!S) return false; const T2 = S.filters[i].term; T2.redraw(); const b = T2.buttons.find(q => q.id === 'turn'); if (b) b.action(); return !!b; };
export const debugNet = (msg, from) => onNet(msg, from);
