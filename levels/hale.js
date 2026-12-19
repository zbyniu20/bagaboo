// ==========================================
// POZIOM: GABINET PROFESORA HALE (ukryty escape room dla ok. 12-latków, solo i w grupie, bez straszenia; wejście przez regał w lobby, core/haleclues.js)
// Sień z listem profesora i papugą Pióro, potem sześć pokoi. Każdy pokój dzieli ścianka: po jednej stronie mechanizm, po drugiej wskazówka (solo obchodzisz
// ściankę, w grupie jeden czyta, drugi działa). 1: szyfr (koło szyfrowe i 16 szuflad), 2: waga (dokładnie 37), 3: lustra i filtry (kolor z tablicy, 5 s światła),
// 4: radio (Morse, tabela za ścianką), 5: pokój-pętla (drzwi pętli wracają na początek, co etap zmienia się jedna rzecz), 6: maszyna (5 tarcz z działań na liczbach
// z pokoi 1-4, 5 dźwigni opadających po 4 s; w grupie PULL wszyscy, od 3 graczy jeden trzyma POWER). Od 3 graczy każdy pokój ma dodatkowe zadanie (H.big).
// Bieg dnia: przycisk na liście w sieni (ziarno z daty, rekord dnia w zapisie).
// Reguły i układ z ziarna: core/halelogic.js (genRun, applyAction, tick). Stan liczy host (albo gracz solo), goście wysyłają akcje; z sieci tylko przez cleanAction / cleanState.
// Pióro daje podpowiedzi (+30 s do czasu). Za ostatnimi drzwiami profesor, tablica z gwiazdkami pokoi, czasem i top 5 drużyny, znak EXIT i nagrody
// (Bagabucks, osiągnięcia: okulary profesora, cylinder za mniej niż 30 min, Bagabucks za same złote gwiazdki).
// ==========================================
import { THREE, L, tex, addCrispBlock, world } from '../core/engine.js';
import * as T from '../core/textures.js';
import { levelReward, getHale, patchHale, unlockAchievement, dailyDate } from '../core/economy.js';
import { playerBody, setPlayerPosition } from '../core/player.js';
import { Terminal, terminals, toast, AMBER, AMBER_DIM, GOLD, OK_COL, BAD_COL } from '../core/terminal.js';
import { buildDoor, cameraPanel, panelBg, drawInstructions, introSeen } from '../core/levelkit.js';
import * as SFX from '../core/audio.js';
import { buzz } from '../core/haptics.js';
import * as N from '../core/network.js';
import * as H from '../core/halelogic.js';
import { ARRIVAL_FROM_HALE } from '../core/haleclues.js';

const { HALE } = H;
const W = 6.5, ZS = 8, ZN = -52, HT = 3.6, BEAM_Y = 1.25;
const DOORS = [{ x: -3, z: -8, w: 2 }, { x: -3, z: -16, w: 2 }, { x: -5.7, z: -24, w: 1.6 }, { x: -3, z: -32, w: 2 }, { x: -3, z: -40, w: 2 }, { x: -3, z: -48, w: 2 }];
const cellX = (c) => -5.6 + c * 1.2, cellZ = (r) => -17.6 - r * 1.2;
const BEAM_COL = { white: 0xfff4d0, red: 0xff3030, blue: 0x3a6aff, yellow: 0xffe030, purple: 0xb040ff, green: 0x30e060, orange: 0xff8a20, brown: 0x8a5a30 };
const CSS_COL = { '': '#7a6a50', red: '#ff4040', blue: '#4a7aff', yellow: '#ffe040', purple: '#b84cff', green: '#3ae070', orange: '#ff9a30', white: '#fff4d0', brown: '#9a6a40' };
const EVENTS = ['ok', 'bad', 'lock', 'solved', 'heavy', 'light', 'hint', 'turn', 'wait', 'loop', 'drop', 'power', 'holder'];
const PAL_HEX = { red: 0xd83a30, blue: 0x3a6ad8, green: 0x3aa850, yellow: 0xf0c830 };
const PARROT = 'Pi\u00f3ro';
export const info = { id: 'hale', name: "Professor Hale's Study", spawn: [0, 1.0, 5] };
let S = null;
const mmss = (s) => { s = Math.max(0, Math.round(s)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };

export function build() {
    L.spawn = info.spawn.slice();
    L.bounds = { minX: -W + 0.35, maxX: W - 0.35, minZ: ZN + 0.35, maxZ: ZS - 0.35, maxY: HT - 0.2 };
    const seed = L.levelSeed !== undefined ? L.levelSeed : (Math.random() * 1e9) | 0, run = H.genRun(seed);
    S = { seed0: seed, run: run, st: H.newState(run), clock: 0, lastHostMsg: -10, netT: 0, hudT: 0, terms: [], doors: [], keys: {}, leaving: false, shownRoom: 0, lastEv: '', hint: '', introT: introSeen('hale') ? 0 : 9, pulls: [], tape: '', morse: null, mOn: false };
    buildShell(); buildFoyer(); buildRoom1(); buildRoom2(); buildRoom3(); buildRoom4(); buildRoom5(); buildRoom6(); buildEnd();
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
    for (const [z0, z1] of [[-8, -1.5], [-16, -9.5], [-24, -17.5], [-32, -25.5], [-40, -33.5], [-48, -41.5]]) wallZ(0, z0, z1, 0.2);   // ścianki dzielące pokoje na połowy
    DOORS.forEach((d, i) => {
        const m = addCrispBlock(d.x, HT / 2, d.z, d.w, HT, 0.22, 0x4a2e1a, 0xffc040, tex.wood);
        S.doors.push({ m: m, ob: L.obstacles[L.obstacles.length - 1], slide: 0, open: false, i: i });
    });
    for (const [x, z, c] of [[0, 5, 0xffd8a0], [-3, 2.5, 0xffc890], [-3, -4, 0xffd0a0], [3.2, -4, 0xffd0a0], [-3, -12, 0xffd0a0], [3.2, -12, 0xffd0a0], [-3, -20, 0xffd8b0], [3.2, -20, 0xffd0a0], [-1, -27.5, 0xffe0b0], [0, -36, 0xffd8b0], [0, -44, 0xffd0a0], [0, -50.2, 0xffe0b0]]) {
        const l = new THREE.PointLight(c, z < -24 ? 17 : 13, z < -24 ? 13 : 11, 1.6); l.position.set(x, HT - 0.5, z); L.root.add(l);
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
    const lines = ['Dear young detectives,', '', 'I have hidden myself behind six locked rooms.', 'Each room is split by a wall: the clue is on one side,', 'the machine on the other. Talk, look, think!', '', 'My parrot ' + PARROT + ' knows a little. Ask him,', 'but every hint costs 30 seconds.', '', 'Good luck! - Professor Hale'];
    lines.forEach((l, i) => t.text(l, 40, 100 + i * 40, 26, i === 0 || i === 9 ? GOLD : AMBER, 'left', i === 0));
    const st = S.st, sv = getHale(), best = sv.daily && sv.daily.d === dailyDate() ? '  today best ' + mmss(sv.daily.t) : '';
    t.btn('daily', 40, 520, 420, 70, st.dy ? 'DAILY RUN: ON' : 'DAILY RUN: OFF', () => act('daily', st.dy ? 0 : 1), { size: 26, tone: 'gold', active: !!st.dy, disabled: !dailyFree(st) });
    t.text('Same rooms for everyone today.' + best, 480, 555, 20, AMBER_DIM, 'left');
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
    t.background(); t.header('16 DRAWERS', lk ? 'LOCKED ' + Math.ceil(st.lk) + ' s' : (st.room > 0 ? 'OPEN!' : 'Order: ' + st.step + '/' + H.drawersNeed(st)), lk ? BAD_COL : (st.room > 0 ? OK_COL : AMBER_DIM));
    H.DRAWERS.forEach((ch, i) => {
        const opened = st.room > 0 ? S.run.word.slice(0, H.drawersNeed(st)).includes(i) : S.run.word.slice(0, st.step).includes(i);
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
    t.text(S.run.enc.slice(0, H.drawersNeed(st)).join(' '), 520, 190, 60, GOLD, 'left', true);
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
        const on = (st.pan & (1 << i)) !== 0, label = i === 4 && !H.big(st) ? nm + ' (' + S.run.w[4] + ')' : nm;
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
    const bg = H.big(S.st); H.scaleClues(S.run, S.st).forEach((l, i) => t.text(l, 400, 130 + i * (bg ? 74 : 90), bg ? 42 : 46, i === 0 ? GOLD : AMBER, 'center', true));
    t.text(bg ? 'Big team: the stone weight is only here!' : 'The stone has its weight written on it.', 400, 515, 24, bg ? OK_COL : AMBER_DIM, 'center');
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
    const need = H.doorColor(S.run, S.st), bg = H.big(S.st);
    t.background(); t.header('THE DOOR WANTS', bg ? (S.st.l2 ? 'second colour (1st was ' + S.run.need.toUpperCase() + ')' : 'first of two colours (big team)') : '', bg ? OK_COL : AMBER_DIM);
    t.text(need.toUpperCase() + ' LIGHT', 400, 140, 64, CSS_COL[need], 'center', true);
    const rows = [['red', 'blue', 'purple'], ['blue', 'yellow', 'green'], ['red', 'yellow', 'orange']], c = t.ctx;
    rows.forEach((r, i) => {
        const y = 260 + i * 100;
        r.forEach((col, k) => { c.fillStyle = CSS_COL[col]; c.beginPath(); c.arc(220 + k * 180, y, 34, 0, Math.PI * 2); c.fill(); });
        t.text('+', 310, y, 40, AMBER, 'center', true); t.text('=', 490, y, 40, AMBER, 'center', true);
    });
}

// ---------- POKÓJ 4: RADIO (MORSE) ----------
function buildRoom4() {
    addCrispBlock(-W + 0.5, 0.45, -29.9, 0.9, 0.9, 1.4, 0x5a3a22, 0x1a0e06, tex.wood);   // stolik z radiem
    addCrispBlock(-W + 0.5, 1.1, -29.9, 0.45, 0.4, 0.8, 0x6a3a1a, 0x2a160a, tex.wood);
    S.rlamp = new THREE.Mesh(new THREE.SphereGeometry(0.07, 12, 8), new THREE.MeshStandardMaterial({ color: 0xffe0a0, emissive: 0xffa030, emissiveIntensity: 0.15 }));
    S.rlamp.position.set(-W + 0.5, 1.38, -29.9); L.root.add(S.rlamp);
    S.radio = panel(drawRadio, 900, 720, 1.7, 1.36, -W + 0.02, 1.7, -27.2, Math.PI / 2); frame(-W + 0.02, 1.7, -27.2, 1.7, 1.36, Math.PI / 2);
    S.chart = panel(drawChart, 900, 720, 1.9, 1.52, W - 0.02, 1.75, -28, -Math.PI / 2); frame(W - 0.02, 1.75, -28, 1.9, 1.52, -Math.PI / 2);
    shelf(3.2, -31.75, 0, 3.6);
}
function playMorse() {
    if (!H.tuned(S.run, S.st)) { SFX.beep && SFX.beep(90, 0.05, 0.4); toast('Only noise... Turn TUNE until it goes quiet.', '#c8b890'); return; }
    S.morse = { seq: H.morseSeq(S.st.m2 ? S.run.mw2 : S.run.mw), i: -1, t: 0 }; S.tape = '';
}
function drawRadio(t) {
    const st = S.st, lk = st.lk > 0, done = st.room > 3, c = t.ctx, on = H.tuned(S.run, st), dis = st.room !== 3 || lk;
    t.background(); t.header('THE RADIO', lk ? 'LOCKED ' + Math.ceil(st.lk) + ' s' : (done ? 'MESSAGE SENT!' : (st.m2 ? 'second word (1st was ' + S.run.mw + ')' : 'tune, listen, decode')), lk ? BAD_COL : (done ? OK_COL : AMBER_DIM));
    t.btn('play', 30, 96, 200, 70, S.morse ? 'PLAYING' : 'PLAY', playMorse, { size: 28, tone: 'gold', disabled: !!S.morse || st.room !== 3 });
    c.fillStyle = S.mOn ? '#ffd040' : '#3a2a14'; c.beginPath(); c.arc(270, 131, 26, 0, Math.PI * 2); c.fill();
    t.btn('tl', 330, 96, 70, 70, '<', () => act('tune', -1), { size: 34, disabled: st.room !== 3 }); t.text('TUNE ' + st.fq, 465, 131, 28, on ? OK_COL : AMBER, 'center', true);
    t.btn('tr', 530, 96, 70, 70, '>', () => act('tune', 1), { size: 34, disabled: st.room !== 3 });
    t.text(done || on ? 'Signal clear!' : 'Only noise... ' + '~'.repeat(Math.min(12, 2 + Math.abs(st.fq - S.run.fq))), 30, 196, 26, done || on ? OK_COL : AMBER_DIM, 'left', true);
    t.text(S.tape || 'Tune in, press PLAY, watch the lamp.', 30, 244, S.tape ? 40 : 22, S.tape ? GOLD : AMBER_DIM, 'left', true);
    for (let i = 0; i < 4; i++) {
        const x = 30 + i * 120;
        t.btn('mu' + i, x, 282, 104, 56, '\u25B2', () => act('mup', i), { size: 26, disabled: dis });
        t.text(done ? S.run.mw[i] : H.letterOf(st.ml[i]), x + 52, 392, 80, done ? OK_COL : GOLD, 'center', true);
        t.btn('md' + i, x, 448, 104, 56, '\u25BC', () => act('mdn', i), { size: 26, disabled: dis });
    }
    t.btn('send', 30, 560, 464, 76, 'SEND', () => act('send', 0), { size: 34, tone: 'ok', disabled: dis });
    hintArea(t, 3, 530, 300);
    t.scanlines();
}
function drawChart(t) {
    t.background(); t.header('MORSE CODE', 'dot = short, dash = long', AMBER_DIM);
    Object.keys(H.MORSE).forEach((ch, i) => { const col = i % 3, row = Math.floor(i / 3); t.text(ch + '  ' + H.MORSE[ch].replace(/\./g, '\u2022').replace(/-/g, '\u2014'), 60 + col * 290, 110 + row * 66, 40, i % 2 ? AMBER : GOLD, 'left', true); });
}
// ---------- POKÓJ 5: POKÓJ-PĘTLA ----------
// Osiem cech pokoju; drzwi pętli (wschodnia ściana) przenoszą na początek pokoju, a każdy etap zmienia jedną cechę: kształt, liczbę albo miejsce (nie kolor).
const LOOP_TO = [-3, 1.0, -33.3], LOOP_Z = -38.6;
function buildRoom5() {
    const wood = new THREE.MeshStandardMaterial({ color: 0x6a4a2a, map: tex.wood, roughness: 0.7 }), wax = new THREE.MeshStandardMaterial({ color: 0xf4ecd8, roughness: 0.6 });
    const brass = new THREE.MeshStandardMaterial({ color: 0xd8a640, metalness: 0.8, roughness: 0.35 }), cloth = new THREE.MeshStandardMaterial({ color: 0x7a3a2a, roughness: 0.95 });
    const grp = (x, y, z) => { const g = new THREE.Group(); g.position.set(x, y, z); L.root.add(g); return g; };
    const box = (g, w, h, d, m, x, y, z) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y, z); g.add(o); return o; };
    const pic = grp(-W + 0.06, 1.9, -35); box(pic, 0.05, 0.72, 1.02, wood, 0, 0, 0); box(pic, 0.02, 0.56, 0.86, new THREE.MeshStandardMaterial({ color: 0x9cc0d8 }), 0.03, 0.04, 0);
    box(pic, 0.02, 0.2, 0.86, new THREE.MeshStandardMaterial({ color: 0x5a8a4a }), 0.04, -0.16, 0);
    addCrispBlock(-4.6, 0.4, -38.7, 1.6, 0.8, 0.7, 0x5a3a22, 0x1a0e06, tex.wood);
    const cand = grp(0, 0, 0), cs = [-5.1, -4.85, -4.6].map(x => box(cand, 0.07, 0.26, 0.07, wax, x, 0.93, -38.7));
    const books = grp(-4.1, 0.8, -38.7), bk = [0, 1, 2, 3, 4].map(k => box(books, 0.34, 0.07, 0.26, new THREE.MeshStandardMaterial({ color: [0x7a2a2a, 0x2a4a7a, 0x2a6a3a, 0x6a5a2a, 0x4a2a5a][k] }), 0, 0.04 + k * 0.075, 0));
    const chair = grp(-2.2, 0, -38.5); box(chair, 0.46, 0.05, 0.46, wood, 0, 0.46, 0); box(chair, 0.46, 0.55, 0.05, wood, 0, 0.74, 0.2); box(chair, 0.06, 0.44, 0.06, wood, 0, 0.22, 0);
    const clock = grp(W - 0.05, 2.1, -34.6), face = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.04, 24), wax); face.rotation.z = Math.PI / 2; clock.add(face);
    const hand = grp(0, 0, 0); clock.add(hand); hand.position.set(-0.03, 0, 0); box(hand, 0.02, 0.2, 0.035, brass, 0, 0.1, 0); box(clock, 0.02, 0.26, 0.025, brass, -0.035, 0.12, 0);
    const vase = grp(1.4, 0, -34.6), vm = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.17, 0.5, 14), new THREE.MeshStandardMaterial({ color: 0xd8d0c0, roughness: 0.4 })); vm.position.y = 0.25; vase.add(vm);
    const rug = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 1.1), cloth); rug.rotation.x = -Math.PI / 2; rug.position.set(3.2, 0.012, -36.6); L.root.add(rug);
    const lamp = grp(5.5, 0, -35.8); box(lamp, 0.05, 1.5, 0.05, brass, 0, 0.75, 0);
    const shade = new THREE.Mesh(new THREE.ConeGeometry(0.26, 0.3, 14, 1, true), new THREE.MeshStandardMaterial({ color: 0xfff0c8, emissive: 0xffd890, emissiveIntensity: 1.2, side: THREE.DoubleSide })); shade.position.y = 1.62; lamp.add(shade);
    S.feat = [
        (on) => { pic.rotation.x = on ? 0.35 : 0; }, (on) => { cs[2].visible = on; }, (on) => { chair.position.set(on ? -1.1 : -2.2, 0, on ? -36.9 : -38.5); chair.rotation.y = on ? 1.4 : 0; },
        (on) => { bk[3].visible = bk[4].visible = on; }, (on) => { hand.rotation.x = on ? Math.PI / 2 : -Math.PI / 2; }, (on) => { vase.position.set(on ? 5.2 : 1.4, 0, on ? -39.2 : -34.6); },
        (on) => { rug.rotation.z = on ? Math.PI / 2 : 0; }, (on) => { shade.material.emissiveIntensity = on ? 0.03 : 1.2; }
    ];
    addCrispBlock(W - 0.06, 1.1, LOOP_Z, 0.12, 2.2, 1.2, 0x4a2e1a, 0xffc040, tex.wood);
    S.loopGlow = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 1.9), new THREE.MeshBasicMaterial({ color: 0xffd27a, transparent: true, opacity: 0.6 })); S.loopGlow.position.set(W - 0.13, 1.05, LOOP_Z); S.loopGlow.rotation.y = -Math.PI / 2; L.root.add(S.loopGlow);
    S.loopT = panel(drawLoop, 900, 720, 1.6, 1.28, -0.12, 1.6, -36, -Math.PI / 2); frame(-0.12, 1.6, -36, 1.6, 1.28, -Math.PI / 2);
    S.loopSign = panel((t) => { t.background(); t.text('LOOP DOOR', 200, 70, 44, H.loopOpen(S.st) ? OK_COL : AMBER_DIM, 'center', true); }, 400, 140, 1.0, 0.35, W - 0.02, 2.5, LOOP_Z, -Math.PI / 2);
    S.loopCd = 0;
}
function drawLoop(t) {
    const st = S.st, lk = st.lk > 0, done = st.room > 4, need = H.loopNeed(st), ask = st.room === 4 && st.ls > st.la && !lk;
    t.background(); t.header('THE LOOP ROOM', lk ? 'LOCKED ' + Math.ceil(st.lk) + ' s' : (done ? 'ALL CHANGES FOUND' : (ask ? 'what changed?' : 'go through the LOOP door')), lk ? BAD_COL : (done ? OK_COL : AMBER_DIM));
    H.LOOP_FEATS.forEach((nm, i) => t.btn('f' + i, 30 + (i % 2) * 220, 96 + Math.floor(i / 2) * 96, 205, 82, (i + 1) + ' ' + nm, () => act('spot', i), { size: 22, disabled: !ask }));
    t.text('CODE: ' + S.run.ch.slice(0, need).map((f, k) => k < st.la ? String(f + 1) : '_').join(' '), 30, 515, 40, GOLD, 'left', true);
    t.text('Loop ' + Math.min(st.ls, need) + ' of ' + need + (H.big(st) ? ' (big team: one more)' : ''), 30, 575, 24, AMBER, 'left', true);
    t.text('One thing changes after every loop.', 30, 625, 22, AMBER_DIM, 'left');
    hintArea(t, 4, 520, 240);
    t.scanlines();
}
function loopDoor(dt) {
    S.loopCd -= dt; const st = S.st, p = playerBody.position;
    if (st.room !== 4 || S.loopCd > 0 || p.x < W - 1.0 || Math.abs(p.z - LOOP_Z) > 0.7) return;
    S.loopCd = 1.5;
    if (!H.loopOpen(st)) { toast(st.lk > 0 ? 'The loop door is locked for a moment.' : 'Locked: first tell the panel what changed.', '#ff9a70'); return; }
    act('loop', 0); setPlayerPosition(LOOP_TO[0], LOOP_TO[1], LOOP_TO[2]); toast('Back at the start... but something is different.', '#ffd8a0');
}
// ---------- POKÓJ 6: MASZYNA ----------
const LEVER_HEX = [0xd83a30, 0x3a6ad8, 0xf0c830, 0xe8e8e8, 0x303034], LEVER_CSS = ['#e04a40', '#4a7ae8', '#f8d840', '#e8e8e8', '#9a9aa4'], LEVER_NAME = ['RED', 'BLUE', 'YELLOW', 'E', 'ODD'];
function buildRoom6() {
    const iron = new THREE.MeshStandardMaterial({ color: 0x4a4a50, metalness: 0.7, roughness: 0.45 }), brass = new THREE.MeshStandardMaterial({ color: 0xd8a640, metalness: 0.9, roughness: 0.3 });
    addCrispBlock(-W + 0.6, 0.9, -44, 1.0, 1.8, 2.8, 0x4a4a50, 0x18181c, tex.wood);
    S.levers = H.LEVERS.map((c, i) => {
        const g = new THREE.Group(); g.position.set(-W + 1.25, 1.05, -42.9 - i * 0.55); L.root.add(g);
        const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.5, 8), iron); rod.position.y = 0.25; g.add(rod);
        const knob = new THREE.Mesh(new THREE.SphereGeometry(0.07, 12, 10), new THREE.MeshStandardMaterial({ color: LEVER_HEX[i], roughness: 0.4 })); knob.position.y = 0.5; g.add(knob);
        return g;
    });
    S.cog = new THREE.Mesh(new THREE.TorusGeometry(0.4, 0.08, 8, 12), brass); S.cog.position.set(-W + 0.6, 2.25, -44); S.cog.rotation.y = Math.PI / 2; L.root.add(S.cog);
    S.mach = panel(drawMachine, 1000, 760, 1.7, 1.29, -0.12, 1.6, -44, -Math.PI / 2); frame(-0.12, 1.6, -44, 1.7, 1.29, -Math.PI / 2);
    S.blue = panel(drawBlueprint, 1000, 700, 2.1, 1.47, W - 0.02, 1.75, -44, -Math.PI / 2); frame(W - 0.02, 1.75, -44, 2.1, 1.47, -Math.PI / 2);
}
function drawMachine(t) {
    const st = S.st, lk = st.lk > 0, done = st.room > 5, dis = st.room !== 5 || lk, bg = H.big(st);
    const sub = lk ? 'LOCKED ' + Math.ceil(st.lk) + ' s' : (done ? 'IT WORKS!' : (bg ? 'POWER on, everyone else PULLs' : (st.np >= 2 ? 'everyone presses PULL' : 'dials first, then levers and PULL')));
    t.background(); t.header('THE MACHINE', sub, lk ? BAD_COL : (done ? OK_COL : AMBER_DIM));
    H.LEVERS.forEach((c, i) => {
        const up = (st.lev & (1 << i)) !== 0, x = 20 + i * 132;
        t.btn('lv' + i, x, 92, 120, 76, LEVER_NAME[i], () => act('lever', i), { size: 22, active: up, disabled: dis }); t.ctx.fillStyle = LEVER_CSS[i]; t.ctx.fillRect(x, 172, 120, 8);
        t.text(up ? 'UP ' + Math.ceil(st.lt[i]) : 'DOWN', x + 60, 204, 22, up ? OK_COL : AMBER_DIM, 'center', true);
    });
    for (let k = 0; k < 5; k++) {
        const y = 240 + k * 66; t.text('DIAL ' + 'ABCDE'[k], 20, y + 28, 26, AMBER, 'left', true);
        t.btn('dm' + k, 170, y, 70, 56, '-', () => act('dial', k * 2), { size: 34, disabled: dis }); t.text(String(st.dial[k]), 300, y + 28, 44, GOLD, 'center', true);
        t.btn('dp' + k, 360, y, 70, 56, '+', () => act('dial', k * 2 + 1), { size: 34, disabled: dis });
    }
    t.btn('pull', 20, 590, 440, 90, 'PULL!', () => act('pull', 0), { size: 44, tone: 'ok', disabled: dis });
    if (bg) t.btn('power', 540, 590, 420, 90, st.pw > 0 ? 'POWER ON ' + Math.ceil(st.pw) + ' s' : 'HOLD POWER', () => act('power', 0), { size: 30, tone: 'gold', active: st.pw > 0, disabled: dis });
    hintArea(t, 5, 540, 250);
    t.scanlines();
}
function drawBlueprint(t) {
    const st = S.st; t.background(); t.header('BLUEPRINT', 'Prof. Hale', AMBER_DIM);
    H.DIAL_RULES.forEach((r, k) => t.text('DIAL ' + 'ABCDE'[k] + ' = ' + r, 50, 110 + k * 50, 32, GOLD, 'left', true));
    ['LEVERS UP: RED / BLUE / YELLOW = the two colours', '  of the FIRST door light in room 3,', '  E = the FIRST radio word has an E,  ODD = the KEY is odd.', 'Raised levers fall after 4 s: set the dials first!']
        .forEach((l, i) => t.text(l, 50, 380 + i * 44, 26, AMBER, 'left', i === 3));
    if (st.np >= 2) t.text(H.big(st) ? 'Big team: one holds POWER, all others PULL (3 s).' : 'Together: both of you press PULL (3 s).', 50, 600, 26, OK_COL, 'left', true);
    t.text('KEY: room 1   CUP, LAMP, STONE: room 2   TUNE: room 4', 50, 660, 22, AMBER_DIM, 'left');
}

// ---------- ZAKOŃCZENIE ----------
function buildEnd() {
    buildDoor({ x: 3.5, z: ZN + 0.03, rotY: 0, label: 'EXIT', color: '#ffd27a', glow: 0xffc060, wood: 0x5a3a22, light: true, portal: { target: 'lobby', spawn: ARRIVAL_FROM_HALE, onEnter: finish } });
    S.endSign = panel(drawEnd, 1000, 720, 2.0, 1.44, -3.4, 1.75, ZN + 0.02, 0); frame(-3.4, 1.75, ZN + 0.02, 2.0, 1.44, 0);
    const g = new THREE.Group(); g.position.set(0, 0, ZN + 1.2); L.root.add(g);   // profesor Hale: zielony surdut, siwe włosy, okrągłe okulary
    const add = (geo, col, y, z) => { const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: col, roughness: 0.6 })); m.position.set(0, y, z || 0); g.add(m); return m; };
    add(new THREE.CylinderGeometry(0.22, 0.3, 1.2, 14), 0x2f5a3a, 0.6); add(new THREE.SphereGeometry(0.17, 14, 12), 0xf0c8a0, 1.4);
    add(new THREE.TorusGeometry(0.15, 0.05, 6, 14), 0xe8e8e8, 1.47).rotation.x = Math.PI / 2;
    for (const sx of [-1, 1]) { const r = add(new THREE.TorusGeometry(0.045, 0.008, 6, 14), 0xd4a640, 1.42, 0.16); r.position.x = sx * 0.06; }
    S.prof = g; parrot(0.35, 1.2, ZN + 1.2, 0.3);
}
function drawEnd(t) {
    const st = S.st, done = st.room >= HALE.ROOMS, stars = H.roomStars(st), sv = getHale();
    t.background(); t.text(done ? 'YOU FOUND ME!' : 'Professor Hale is here...', 500, 70, 52, GOLD, 'center', true);
    t.text('"Thank you, detectives!" - Prof. Hale', 500, 130, 26, AMBER, 'center');
    stars.forEach((n, i) => { const x = 110 + i * 156; t.text('ROOM ' + (i + 1), x, 200, 22, AMBER_DIM, 'center', true); t.text('\u2605'.repeat(n) + '\u2606'.repeat(3 - n), x, 245, 34, n === 3 ? GOLD : AMBER, 'center', true); });
    t.text('Your time: ' + mmss(H.totalTime(st)) + (st.pen ? '  (hints +' + st.pen + ' s)' : ''), 500, 320, 36, AMBER, 'center', true);
    t.text('BEST TEAM TIMES', 500, 400, 28, AMBER_DIM, 'center', true);
    const top = sv.top.length ? sv.top : [];
    if (!top.length) t.text('No finished runs yet: be the first!', 500, 450, 24, AMBER, 'center');
    top.forEach((x, i) => t.text((i + 1) + '.  ' + mmss(x), 500, 450 + i * 44, 30, i === 0 ? GOLD : AMBER, 'center', true));
    t.text('Under 30 min = top hat!' + (sv.daily && sv.daily.d === dailyDate() ? '   Daily run today: ' + mmss(sv.daily.t) : ''), 500, 690, 22, AMBER_DIM, 'center');
}
function finish() {
    if (!S || S.leaving) return; S.leaving = true;
    if (S.st.room < HALE.ROOMS) return;
    const sec = H.totalTime(S.st), stars = H.roomStars(S.st), r = H.finishRun(getHale(), sec, stars, S.st.dy ? dailyDate() : undefined); patchHale(r.state);
    const gold = stars.filter(n => n === 3).length;
    toast('You found Professor Hale in ' + mmss(sec) + (r.best ? ' - a new team record!' : (r.rank ? ' - place ' + r.rank + ' in your top 5!' : '')) + (r.dailyBest ? ' Best daily run today!' : '') + ' Gold stars: ' + gold + '/6', '#ffd27a');
    levelReward('hale', HALE.REWARD_FIRST, HALE.REWARD_REPEAT, "Professor Hale's Study");
    unlockAchievement('hale_done'); if (r.fast) unlockAchievement('hale_fast'); if (r.allGold) unlockAchievement('hale_gold');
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
    if (isAuthority()) apply(a, 'me'); else N.sendLevelMsg({ k: 'a', a: a });
}
// Bieg dnia przełącza się tylko w sieni przed pierwszym ruchem (nowe ziarno = nowy układ wszystkich pokoi)
const dailyFree = (st) => st.room === 0 && st.step === 0 && st.bad === 0 && st.hints[0] === 0 && st.lk <= 0;
function apply(a, who) {
    const ev = (e) => { feedback(e); S.lastEv = e; S.netT = 0; };
    if (a.k === 'daily') {
        if (!dailyFree(S.st) || (a.v === 1) === !!S.st.dy) return;
        const old = S.st; S.run = H.genRun(a.v ? H.dailySeed(dailyDate()) : S.seed0); S.st = H.newState(S.run);
        S.st.np = old.np; S.st.grp = old.grp; S.st.t = old.t; S.st.wheel = old.wheel; S.st.dy = a.v; S.keys = {}; S.pulls = []; ev('ok'); return;
    }
    if (a.k === 'power' && S.st.room === 5) S.pwWho = who;   // kto trzyma zasilanie (host po id nadawcy)
    if (a.k === 'pull' && S.st.room === 5 && S.st.lk <= 0) {   // w grupie wszyscy w ciągu PULL_WIN s; od 3 graczy oprócz trzymającego POWER
        const p = H.pullCheck(S.pulls, who, S.clock, S.st.np, S.pwWho, S.st.pw > 0); S.pulls = p.pulls;
        if (!p.ready) { ev(p.power ? 'power' : (p.holder ? 'holder' : 'wait')); return; }
    }
    const r = H.applyAction(S.run, S.st, a); S.st = r.st; if (r.ev) { feedback(r.ev); S.lastEv = r.ev; } S.netT = 0;
}
function onNet(msg, from) {
    if (!S || !msg || typeof msg !== 'object') return;
    if (N.NET.mode === 'host') {
        const p = N.playersState[from]; if (msg.k !== 'a' || !p || p.lvl !== 'hale') return;
        const a = H.cleanAction(msg.a); if (a) apply(a, from); return;
    }
    if (msg.k !== 'st') return;
    const st = H.cleanState(msg.s); if (!st) return;
    if (Number.isInteger(msg.sd) && msg.sd >= 0 && msg.sd <= 4294967295 && msg.sd !== S.run.seed) { S.run = H.genRun(msg.sd); S.keys = {}; }   // układ hosta (gdy gość wszedł sam)
    S.lastHostMsg = S.clock; S.st = st;
    if (EVENTS.includes(msg.ev)) feedback(msg.ev, true);
}
const BAD_MSG = ['Wrong drawer! The order starts again.', '', '', 'The radio crackles: wrong word.', 'No, that did not change. Look again!', 'The machine coughs and one dial jumps!'];
const LOCK_NAME = ['cabinet', '', '', 'radio', 'loop panel', 'machine'];
const OK_MSG = ['', '', 'First colour done! Now the board wants a second colour.', 'First word right! Listen again: a second word.', 'Right! Go through the LOOP door again.', ''];
function feedback(ev, remote) {
    const room = S.st.room;
    if (ev === 'ok') { SFX.beep && SFX.beep(880, 0.05, 0.08); if (OK_MSG[room]) toast(OK_MSG[room], '#9fe8ff'); }
    else if (ev === 'loop') { SFX.beep && SFX.beep(300, 0.05, 0.3); }
    else if (ev === 'drop') { SFX.beep && SFX.beep(200, 0.05, 0.15); toast('Clunk! The levers fell down. Dials first, then levers, then PULL.', '#ffb070'); }
    else if (ev === 'power') { SFX.beep && SFX.beep(240, 0.05, 0.2); toast('No power! One player must HOLD POWER first.', '#9fe8ff'); }
    else if (ev === 'holder') { SFX.beep && SFX.beep(520, 0.05, 0.12); toast('The POWER holder cannot PULL: everyone else, PULL!', '#9fe8ff'); }
    else if (ev === 'turn') SFX.beep && SFX.beep(620, 0.03, 0.04);
    else if (ev === 'bad') { SFX.beep && SFX.beep(180, 0.06, 0.25); toast(BAD_MSG[room] || 'Not quite. Try again!', '#ff9a70'); }
    else if (ev === 'lock') { SFX.beep && SFX.beep(120, 0.08, 0.5); toast('Three mistakes: the ' + (LOCK_NAME[room] || 'machine') + ' locks for ' + HALE.LOCK + ' s.', '#ff7a5a'); }
    else if (ev === 'wait') { SFX.beep && SFX.beep(520, 0.05, 0.12); toast('Everyone must press PULL within ' + HALE.PULL_WIN + ' s!', '#9fe8ff'); }
    else if (ev === 'heavy' || ev === 'light') SFX.beep && SFX.beep(ev === 'heavy' ? 220 : 440, 0.05, 0.2);
    else if (ev === 'hint') { const r = Math.min(room, HALE.ROOMS - 1), h = H.HINTS[r][Math.max(0, S.st.hints[r] - 1)]; toast(PARROT + ': "' + h + '" (+30 s)', '#9fe870'); S.parrotT = 1.2; SFX.beep && SFX.beep(1400, 0.04, 0.06); }
    else if (ev === 'solved') { SFX.bell && SFX.bell(); buzz('both', 0.5, 160); toast(room >= HALE.ROOMS ? 'The machine roars to life! The last door is open.' : 'Room ' + room + ' solved! A door slides open.', '#ffd27a'); }
    if (!remote) S.keys = {};
}

// ---------- AKTUALIZACJA ----------
export function update(dt, t) {
    if (!S) return;
    S.clock += dt;
    if (isAuthority()) {
        if (N.NET.mode === 'host') { S.st.np = playersHere(); S.st.grp = S.st.np > 1; } else if (N.NET.mode === 'guest') { S.st.np = 1; S.st.grp = false; }   // gość przejął po ciszy hosta: sam musi dać radę z maszyną
        const r = H.tick(S.run, S.st, dt); S.st = r.st; if (r.ev) { feedback(r.ev); S.lastEv = r.ev; }
        if (N.NET.mode === 'host') { S.netT -= dt; if (S.netT <= 0) { S.netT = 0.2; N.sendLevelMsg({ k: 'st', sd: S.run.seed, s: S.st, ev: S.lastEv }); S.lastEv = ''; } }
    }
    loopDoor(dt);
    render(dt, t);
}
function dirtyIf(term, key) { if (S.keys[term] !== key) { S.keys[term] = key; S[term].dirty = true; } }
function render(dt, t) {
    const st = S.st;
    for (const d of S.doors) {
        if (st.room > d.i && !d.open) { d.open = true; if (d.ob) { world.removeBody(d.ob.body); const k = L.obstacles.indexOf(d.ob); if (k >= 0) L.obstacles.splice(k, 1); d.ob = null; } SFX.creak && SFX.creak(0.4, { x: d.m.position.x, y: 1.5, z: d.m.position.z }); }
        if (d.open && d.slide < 1) { d.slide = Math.min(1, d.slide + dt / 1.6); d.m.position.y = HT / 2 - d.slide * (HT + 0.05); if (d.slide >= 1) d.m.visible = false; }
    }
    dirtyIf('cab', st.room + ',' + st.step + ',' + Math.ceil(st.lk) + ',' + H.big(st) + ',' + S.run.seed);
    dirtyIf('wheel', st.wheel + ',' + st.hints[0] + ',' + st.room + ',' + H.big(st) + ',' + S.run.seed);
    dirtyIf('key', st.grp + ',' + S.run.seed);
    dirtyIf('scaleT', st.pan + ',' + st.wres + ',' + st.room + ',' + st.hints[1] + ',' + H.big(st) + ',' + S.run.seed);
    dirtyIf('board2', S.run.seed + ',' + H.big(st)); dirtyIf('board3', S.run.seed + ',' + H.big(st) + ',' + st.l2); dirtyIf('endSign', H.totalTime(st) + ',' + st.room + ',' + getHale().top.join());
    dirtyIf('desk3', st.mir.join() + st.fil.join() + ',' + st.room + ',' + Math.round(st.charge * 10) + ',' + st.hints[2]);
    runMorse(dt);
    dirtyIf('radio', st.ml.join() + ',' + st.fq + ',' + st.m2 + ',' + st.room + ',' + Math.ceil(st.lk) + ',' + st.hints[3] + ',' + S.tape + ',' + S.mOn + ',' + !!S.morse);
    dirtyIf('chart', String(S.run.seed)); dirtyIf('blue', S.run.seed + ',' + Math.min(st.np, 3));
    dirtyIf('letter', st.dy + ',' + dailyFree(st) + ',' + (getHale().daily || {}).t);
    const lo = H.loopOpen(st), fk = S.run.seed + ',' + st.ls;
    dirtyIf('loopT', st.ls + ',' + st.la + ',' + st.room + ',' + Math.ceil(st.lk) + ',' + st.hints[4] + ',' + H.big(st)); dirtyIf('loopSign', lo);
    if (S.featKey !== fk) { S.featKey = fk; S.feat.forEach((f, i) => f(H.featChanged(S.run, st, i))); }
    S.loopGlow.visible = lo;
    dirtyIf('mach', st.lev + ',' + st.dial.join() + ',' + st.room + ',' + Math.ceil(st.lk) + ',' + st.hints[5] + ',' + Math.min(st.np, 3) + ',' + st.lt.map(Math.ceil).join() + ',' + Math.ceil(st.pw));
    // dźwignia w górze stoi pionowo, w dole pochyla się do gracza
    S.levers.forEach((g, i) => { const want = (st.lev & (1 << i)) ? 0.15 : -0.95; g.rotation.z += (want - g.rotation.z) * Math.min(1, dt * 8); });
    if (st.room >= HALE.ROOMS) S.cog.rotation.x += dt * 1.5;
    S.rlamp.material.emissiveIntensity = S.mOn ? 3 : 0.15;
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
// Sygnał radia (lokalnie u każdego gracza): lampka, piszczenie i taśma z kropkami i kreskami
function runMorse(dt) {
    const m = S.morse; if (!m) { S.mOn = false; return; }
    m.t -= dt; if (m.t > 0) return;
    m.i++; if (m.i >= m.seq.length) { S.morse = null; S.mOn = false; return; }
    const q = m.seq[m.i]; m.t += q.d; S.mOn = q.on;
    if (q.on) { S.tape += q.d > H.MORSE_T.dot ? '-' : '.'; SFX.beep && SFX.beep(760, 0.06, q.d); } else if (q.d >= H.MORSE_T.letter) S.tape += '  ';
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
    const room = st.room >= HALE.ROOMS ? 'Professor found!' : 'Room ' + (st.room + 1) + ' of ' + HALE.ROOMS;
    x.fillText(room + '   ' + mmss(st.t) + (st.pen ? '  (+' + st.pen + ' s)' : ''), W2 / 2, 76);
    p.update();
}
function drawIntro() {
    const lines = ['Six locked rooms. Each one has a clue on one side of a wall and a machine on the other.', 'Point and click (or use the laser) on the panels to work the machines.',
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
export const testState = () => S ? { st: S.st, run: S.run, doors: S.doors.map(d => d.open), terms: S.terms.length, leaving: S.leaving, tape: S.tape, playing: !!S.morse } : null;
export function debugPress(term, id) {
    if (!S || !S[term]) return false; const T2 = S[term]; T2.redraw();
    const b = T2.buttons.find(q => q.id === id); if (!b) return false; b.action(); T2.redraw(); return true;
}
export const debugMirror = (i) => { if (!S) return false; const T2 = S.mirrors[i].term; T2.redraw(); const b = T2.buttons.find(q => q.id === 'turn'); if (b) b.action(); return !!b; };
export const debugFilter = (i) => { if (!S) return false; const T2 = S.filters[i].term; T2.redraw(); const b = T2.buttons.find(q => q.id === 'turn'); if (b) b.action(); return !!b; };
export const debugNet = (msg, from) => onNet(msg, from);
