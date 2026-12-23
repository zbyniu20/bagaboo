// ==========================================
// UKRYTY POZIOM: ZATOKA UPIORA (Blackbones' Cove), wejście drzwiami COVE w lobby po złożeniu mapy (core/treasureclues.js, core/treasurelogic.js).
// Wyspa nocą: sześć punktów orientacyjnych z tabliczkami (wrak, skała-czaszka, martwe drzewo, palma, armata, latarnia) i osiem kopców piasku
// na liniach między nimi. Tablica przy łodzi podaje wskazówkę ("From the WRECK, walk 6 paces toward the SKULL ROCK"). Kopie się dłonią w piasku
// (VR) albo trzymając E przy kopcu (bez gogli). Kopanie hałasuje: upiór-pirat idzie do kopiącego, a złapany wraca do łodzi, kopiec traci połowę pracy.
// Pierwszy skarb: skrzynia z zamkiem z sześciu symboli w kolejności mapy (nagroda tylko z własną całą mapą). Potem skarb tygodnia: inny kopiec
// co tydzień (UTC), bez zamka, liczy się czas do otwarcia. W grupie host liczy kopanie (gracz przy kopcu, limit tempa), upiora i zamek; gość wysyła
// tylko akcje. Tryb i tydzień idą do gości przez core/covestore.js. Wyjście: drzwi EXIT przy łodzi.
// ==========================================
import { THREE, L, camera, renderer, tex } from '../core/engine.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { Terminal, terminals, toast, AMBER, AMBER_DIM, GOLD, OK_COL, BAD_COL } from '../core/terminal.js';
import { buildDoor, cameraPanel, drawInstructions, introSeen } from '../core/levelkit.js';
import { setPlayerPosition, hands, gripDown } from '../core/player.js';
import { getTreasure, patchTreasure, addBones, unlockAchievement } from '../core/economy.js';
import { LEVEL_DATA } from '../core/leveldata.js';
import { ownData } from '../core/covestore.js';
import { ARRIVAL_FROM_COVE, drawSym } from '../core/treasureclues.js';
import * as T from '../core/treasurelogic.js';
import * as N from '../core/network.js';
import * as SFX from '../core/audio.js';
import { buzz } from '../core/haptics.js';

const { TREASURE } = T;
export const info = { id: 'cove', name: "Blackbones' Cove", spawn: [0, 1.0, 12] };   // przy łodzi (T.BOAT)
let S = null;
const _w = new THREE.Vector3();
const solo = () => N.NET.mode === 'solo';
const fmt = (t) => Math.floor(t / 60) + ':' + String(Math.floor(t % 60)).padStart(2, '0');

// ---------- BUDOWA ----------
export function build() {
    const data = LEVEL_DATA.current || ownData(), mode = data.f === 1 ? 'first' : 'week';
    L.spawn = info.spawn.slice(); L.bounds = { minX: -21, maxX: 21, minZ: -20, maxZ: 18, maxY: 12 };
    S = { st: T.newCove(mode, data.w), mode: mode, week: data.w, clock: 0, netT: 0, lastHostMsg: -10, sendT: 0, pend: 0, pendM: -1, lastAct: {}, noisy: {}, introT: 10,
        prevHand: [null, null], scrapeT: 0, terms: [], rewarded: false, chestRise: 0, shownPh: 'hunt', dugSeen: T.MOUNDS.map(() => 0) };
    buildIsland(); buildLandmarks(); buildMounds(); buildGhost(); buildBoat();
    S.intro = cameraPanel(1280, 760, 1.0, 0.594, -0.04, -1.05, 995); S.intro.last = -1;
    N.onLevelMsg(onNet);
}
function buildIsland() {
    const sand = new THREE.Mesh(new THREE.CircleGeometry(23, 48), new THREE.MeshStandardMaterial({ color: 0xc8b088, roughness: 1 }));
    sand.rotation.x = -Math.PI / 2; sand.position.set(0, 0.005, -1); L.root.add(sand);
    const sea = new THREE.Mesh(new THREE.PlaneGeometry(240, 240), new THREE.MeshStandardMaterial({ color: 0x0a1a2a, roughness: 0.25, metalness: 0.3, emissive: 0x02060c }));
    sea.rotation.x = -Math.PI / 2; sea.position.y = -0.05; L.root.add(sea);
    const moon = new THREE.Mesh(new THREE.SphereGeometry(6, 20, 14), new THREE.MeshBasicMaterial({ color: 0xe8f0ff, fog: false })); moon.position.set(-40, 45, -110); L.root.add(moon);
    const ml = new THREE.DirectionalLight(0x8aa8d0, 0.9); ml.position.set(-20, 30, -40); L.root.add(ml);
}
// Punkty orientacyjne: jedna siatka na materiał, tabliczki z nazwami w jednej teksturze
function buildLandmarks() {
    const LM = T.LANDMARKS, wood = [], stone = [], green = [], metal = [];
    const at = (g, x, y, z) => g.translate(x, y, z).toNonIndexed();
    { const [x, z] = LM.wreck;   // wrak: przechylony kadłub, maszt i burty
        const hull = new THREE.BoxGeometry(5.5, 1.6, 2.2); hull.rotateZ(0.18); hull.rotateY(0.5); wood.push(at(hull, x, 0.6, z));
        const mast = new THREE.CylinderGeometry(0.12, 0.15, 5, 8); mast.rotateZ(0.35); wood.push(at(mast, x + 0.6, 2.6, z - 0.3));
        const plank = new THREE.BoxGeometry(2.2, 0.1, 0.4); plank.rotateY(1.2); wood.push(at(plank, x - 2.2, 0.06, z + 1.6)); }
    { const [x, z] = LM.rock; stone.push(at(new THREE.SphereGeometry(1.5, 14, 10), x, 1.2, z)); stone.push(at(new THREE.BoxGeometry(1.4, 1, 1.2), x, 0.4, z + 0.5)); }
    { const [x, z] = LM.tree; const tr = new THREE.CylinderGeometry(0.18, 0.32, 4, 8); wood.push(at(tr, x, 2, z));
        for (const [a, y, l] of [[0.8, 3.2, 1.6], [-0.9, 2.6, 1.3], [2.4, 3.6, 1.2]]) { const b = new THREE.CylinderGeometry(0.06, 0.1, l, 6); b.rotateZ(Math.PI / 2 - 0.5); b.rotateY(a); wood.push(at(b, x + Math.cos(a) * l * 0.4, y, z - Math.sin(a) * l * 0.4)); } }
    { const [x, z] = LM.palm; const tr = new THREE.CylinderGeometry(0.14, 0.22, 5, 8); tr.rotateZ(0.12); wood.push(at(tr, x - 0.3, 2.5, z));
        for (let i = 0; i < 6; i++) { const lf = new THREE.ConeGeometry(0.35, 2.4, 4); lf.rotateZ(Math.PI / 2 + 0.5); lf.rotateY(i * Math.PI / 3); green.push(at(lf, x - 0.6 + Math.cos(i * Math.PI / 3) * 1.0, 4.8, z - Math.sin(i * Math.PI / 3) * 1.0)); } }
    { const [x, z] = LM.cannon; const b = new THREE.CylinderGeometry(0.22, 0.28, 1.8, 12); b.rotateX(Math.PI / 2 - 0.25); metal.push(at(b, x, 0.75, z));
        for (const s of [-1, 1]) { const wh = new THREE.CylinderGeometry(0.35, 0.35, 0.1, 12); wh.rotateZ(Math.PI / 2); wood.push(at(wh, x + s * 0.4, 0.35, z + 0.3)); } }
    { const [x, z] = LM.lantern; wood.push(at(new THREE.CylinderGeometry(0.08, 0.1, 2.4, 8), x, 1.2, z));
        const l = new THREE.PointLight(0xffb050, 14, 14, 1.6); l.position.set(x, 2.6, z); L.root.add(l);
        const glow = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.4, 0.3), new THREE.MeshBasicMaterial({ color: 0xffc060 })); glow.position.set(x, 2.6, z); L.root.add(glow); }
    const add = (list, m) => { if (list.length) L.root.add(new THREE.Mesh(mergeGeometries(list), m)); };
    add(wood, new THREE.MeshStandardMaterial({ color: 0x4a3420, map: tex.wood, roughness: 0.9 }));
    add(stone, new THREE.MeshStandardMaterial({ color: 0x8a8a90, roughness: 1 }));
    add(green, new THREE.MeshStandardMaterial({ color: 0x2a5a2a, roughness: 0.9, side: THREE.DoubleSide }));
    add(metal, new THREE.MeshStandardMaterial({ color: 0x2a2a30, metalness: 0.8, roughness: 0.4 }));
    // Oczy skały-czaszki (ciemne wgłębienia) i kolizje punktów orientacyjnych
    const eyes = new THREE.Mesh(mergeGeometries([-1, 1].map(s => at(new THREE.SphereGeometry(0.3, 10, 8), LM.rock[0] + s * 0.5, 1.5, LM.rock[1] + 1.25))), new THREE.MeshBasicMaterial({ color: 0x050505 })); L.root.add(eyes);
    for (const k of Object.keys(LM)) { const r = k === 'wreck' ? 2.4 : (k === 'rock' ? 1.5 : 0.4); const [x, z] = LM[k]; addColliderBox(x, z, r); }
    // Tabliczki: jedna tekstura z sześcioma napisami, sześć płaszczyzn w jednej siatce
    const keys = Object.keys(LM), cv = document.createElement('canvas'); cv.width = 512; cv.height = 128 * keys.length; const c = cv.getContext('2d');
    keys.forEach((k, i) => { c.fillStyle = '#3a2412'; c.fillRect(0, i * 128, 512, 128); c.strokeStyle = '#8a6030'; c.lineWidth = 8; c.strokeRect(4, i * 128 + 4, 504, 120); c.fillStyle = '#ffe0a0'; c.font = 'bold 58px serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(T.LM_NAMES[k], 256, i * 128 + 66); });
    const tx = new THREE.CanvasTexture(cv); tx.colorSpace = THREE.SRGBColorSpace;
    const signs = keys.map((k, i) => {
        const g = new THREE.PlaneGeometry(1.4, 0.35), uv = g.attributes.uv; for (let j = 0; j < uv.count; j++) uv.setY(j, 1 - (i + 1 - uv.getY(j)) / keys.length);
        const [x, z] = LM[k], dx = T.BOAT[0] - x, dz = T.BOAT[1] - z, d = Math.hypot(dx, dz), off = k === 'wreck' ? 3.2 : (k === 'rock' ? 2.2 : 1.0);
        g.rotateY(Math.atan2(dx, dz)); return g.translate(x + dx / d * off, 1.6, z + dz / d * off).toNonIndexed();   // tabliczka po stronie łodzi, zwrócona do niej
    });
    L.root.add(new THREE.Mesh(mergeGeometries(signs), new THREE.MeshBasicMaterial({ map: tx, side: THREE.DoubleSide, toneMapped: false })));
}
function addColliderBox(x, z, r) { L.obstacles.push({ obj: null, body: null, box3: new THREE.Box3(new THREE.Vector3(x - r, 0, z - r), new THREE.Vector3(x + r, 2.5, z + r)) }); }
// Kopce piasku (instancje) i dołki po wykopaniu (instancje)
function buildMounds() {
    const n = T.MOUNDS.length, m4 = new THREE.Matrix4();
    S.mounds = new THREE.InstancedMesh(new THREE.SphereGeometry(0.75, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0xb89870, roughness: 1 }), n);
    S.holes = new THREE.InstancedMesh(new THREE.CircleGeometry(0.7, 16).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x2a1e12 }), n);
    T.MOUNDS.forEach((q, i) => { m4.makeScale(1, 0.4, 1).setPosition(q.x, 0, q.z); S.mounds.setMatrixAt(i, m4); m4.makeScale(0.001, 1, 0.001).setPosition(q.x, 0.012, q.z); S.holes.setMatrixAt(i, m4); });
    L.root.add(S.mounds); L.root.add(S.holes);
}
function setMound(i, work, dug) {
    const q = T.MOUNDS[i], m4 = new THREE.Matrix4(), h = dug ? 0.001 : 0.4 * (1 - work / TREASURE.WORK * 0.6);
    m4.makeScale(1, h, 1).setPosition(q.x, 0, q.z); S.mounds.setMatrixAt(i, m4); S.mounds.instanceMatrix.needsUpdate = true;
    if (dug) { m4.makeScale(1, 1, 1).setPosition(q.x, 0.012, q.z); S.holes.setMatrixAt(i, m4); S.holes.instanceMatrix.needsUpdate = true; }
}
// Upiór-pirat: półprzezroczysta szata, trójgraniasty kapelusz, świecące oczy
function buildGhost() {
    const g = new THREE.Group(), robe = new THREE.MeshStandardMaterial({ color: 0x60c0a8, emissive: 0x20806a, emissiveIntensity: 0.8, transparent: true, opacity: 0.55, depthWrite: false });
    const body = new THREE.Mesh(mergeGeometries([new THREE.ConeGeometry(0.55, 1.7, 12, 1, true).translate(0, 0.95, 0).toNonIndexed(), new THREE.SphereGeometry(0.26, 12, 10).translate(0, 1.95, 0).toNonIndexed(),
        new THREE.CylinderGeometry(0.4, 0.4, 0.05, 16).translate(0, 2.18, 0).toNonIndexed(), new THREE.ConeGeometry(0.25, 0.3, 3).translate(0, 2.33, 0).toNonIndexed()]), robe);
    g.add(body);
    const eyes = new THREE.Mesh(mergeGeometries([-1, 1].map(s => new THREE.SphereGeometry(0.05, 8, 6).translate(s * 0.1, 1.98, -0.22).toNonIndexed())), new THREE.MeshBasicMaterial({ color: 0xff3020 })); g.add(eyes);
    g.position.set(T.GHOST_HOME[0], 0, T.GHOST_HOME[1]); L.root.add(g); S.ghost = g;
}
// Łódź (start), tablica ze wskazówką, drzwi EXIT
function buildBoat() {
    const [bx, bz] = T.BOAT;
    const hull = new THREE.Mesh(mergeGeometries([new THREE.BoxGeometry(2.2, 0.5, 4.2).translate(0, 0.25, 0).toNonIndexed(), new THREE.BoxGeometry(2.4, 0.12, 0.3).translate(0, 0.5, 2.0).toNonIndexed(), new THREE.BoxGeometry(2.4, 0.12, 0.3).translate(0, 0.5, -2.0).toNonIndexed()]),
        new THREE.MeshStandardMaterial({ color: 0x5a3a22, map: tex.wood, roughness: 0.9 }));
    hull.position.set(bx + 3.2, 0, bz + 1); L.root.add(hull);
    S.board = new Terminal(drawBoard, 768, 640); const bm = S.board.createMesh(1.6, 1.33); bm.position.set(bx - 2.6, 1.55, bz - 0.5); bm.rotation.y = 0.5; L.root.add(bm); S.terms.push(S.board);
    buildDoor({ x: bx, z: bz + 3.4, rotY: Math.PI, label: 'EXIT', color: '#a0ffd0', glow: 0x60ffc0, wood: 0x3a2a1a, light: true, portal: { target: 'lobby', spawn: ARRIVAL_FROM_COVE, onEnter: () => toast('Back to the lobby. The sea whispers: come back next week...', '#a0ffd0') } });
    const lamp = new THREE.PointLight(0xffd8a0, 10, 10, 1.6); lamp.position.set(bx - 1.6, 2.6, bz); L.root.add(lamp);
}
function drawBoard(t) {
    const st = S.st, sv = getTreasure(), c = t.ctx;
    c.fillStyle = '#e8d4a8'; c.fillRect(0, 0, t.W, t.H); c.fillStyle = '#24160a'; c.fillRect(12, 12, t.W - 24, t.H - 24);
    t.text(S.mode === 'first' ? "CAPTAIN'S CLUE" : 'TREASURE OF THE WEEK', t.W / 2, 60, 44, GOLD, 'center', true);
    if (S.mode === 'week') t.text('week of ' + T.weekStart(S.week) + (sv.wk === S.week ? '  (found)' : ''), t.W / 2, 104, 24, AMBER_DIM, 'center');
    const clue = T.clueOf(st.target), w = clue.split('. ');
    w.forEach((l, i) => t.text(l + (i < w.length - 1 ? '.' : ''), t.W / 2, 160 + i * 46, 30, '#f0dcc0', 'center', true));
    if (S.mode === 'first') {
        t.text('The lock wants the symbols in map order:', t.W / 2, 300, 24, AMBER, 'center');
        T.CHAIN.forEach((q, i) => drawSym(c, q.sym, 104 + i * 112, 380, 40));
    } else t.text(sv.best ? 'Best time: ' + fmt(sv.best) : 'Dig fast: your time counts!', t.W / 2, 330, 28, AMBER, 'center', true);
    const ph = st.ph === 'hunt' ? 'Dig at the right mound (hold E or use your hand).' : (st.ph === 'lock' ? 'The chest is up! Press the symbols.' : 'The chest is open!');
    t.text(ph, t.W / 2, 480, 24, st.ph === 'open' ? OK_COL : GOLD, 'center', true);
    t.text('Digging is loud. The ghost captain hears it...', t.W / 2, 560, 22, BAD_COL, 'center');
}
// Skrzynia na właściwym kopcu: wynurza się po wykopaniu, z zamkiem symboli w trybie pierwszego skarbu
function buildChest() {
    if (S.chest) return;
    const q = T.MOUNDS[S.st.target], g = new THREE.Group();
    const wood = new THREE.MeshStandardMaterial({ color: 0x6a3a18, map: tex.wood, roughness: 0.7 }), gold = new THREE.MeshStandardMaterial({ color: 0xd4a640, metalness: 1, roughness: 0.3, emissive: 0x402000 });
    g.add(new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.6, 0.7).translate(0, 0.3, 0), wood));
    g.add(new THREE.Mesh(mergeGeometries([new THREE.BoxGeometry(1.14, 0.06, 0.74).translate(0, 0.62, 0).toNonIndexed(), new THREE.BoxGeometry(0.08, 0.64, 0.74).translate(-0.4, 0.3, 0).toNonIndexed(), new THREE.BoxGeometry(0.08, 0.64, 0.74).translate(0.4, 0.3, 0).toNonIndexed()]), gold));
    S.lid = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.12, 0.7).translate(0, 0.06, 0.35), wood); S.lid.position.set(0, 0.62, -0.35); g.add(S.lid);
    S.coins = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.12, 0.6), new THREE.MeshStandardMaterial({ color: 0xffd040, emissive: 0x806000, emissiveIntensity: 0.8, metalness: 0.9, roughness: 0.3 })); S.coins.position.y = 0.55; S.coins.visible = false; g.add(S.coins);
    const dx = T.BOAT[0] - q.x, dz = T.BOAT[1] - q.z; g.rotation.y = Math.atan2(dx, dz);
    g.position.set(q.x, -0.7, q.z); L.root.add(g); S.chest = g;
    if (S.mode === 'first') {
        S.lock = new Terminal(drawLock, 640, 400); const lm = S.lock.createMesh(0.9, 0.5625); lm.position.set(0, 0.9, 0.36); lm.rotation.x = -0.35; g.add(lm); S.terms.push(S.lock);
    }
}
function drawLock(t) {
    const st = S.st; t.background(); t.header('CHEST LOCK', st.code + ' / ' + T.CHAIN.length, GOLD);
    T.SYMBOLS.forEach((sym, i) => { const x = 30 + (i % 3) * 200, y = 96 + Math.floor(i / 3) * 140; t.btn('s_' + sym, x, y, 180, 124, '', () => pressSym(sym), { size: 20, disabled: st.ph !== 'lock' }); drawSym(t.ctx, sym, x + 90, y + 62, 44); });
}
function pressSym(sym) {
    if (S.st.ph !== 'lock') return;
    if (N.NET.mode === 'guest' && !isAuthority()) { N.sendLevelMsg({ k: 'a', a: { k: 'sym', v: sym } }); return; }
    symResult(T.pressSymbol(S.st, sym));
}
function symResult(r, who) {   // who: kto nacisnął ('me' albo id gościa u hosta); zły symbol budzi upiora na niego
    if (r === 'wrong') { if (!who || who === 'me') toast('Wrong symbol! The lock resets. Check the map order on the board.', '#ff8a6a'); SFX.beep && SFX.beep(160, 0.08, 0.3); S.st.g.chase = who || 'me'; S.st.g.calm = TREASURE.GHOST_CALM; }
    else if (r === 'ok') SFX.beep && SFX.beep(900, 0.04, 0.06);
    if (S.lock) S.lock.dirty = true;
}

// ---------- SIEĆ ----------
function isAuthority() { if (N.NET.mode !== 'guest') return true; const hs = N.hostState(); return !(hs && hs.lvl === 'cove' && S.clock - S.lastHostMsg < 1.5); }
const toNet = (id) => id === 'me' ? (solo() ? 'me' : N.myId()) : id;
const fromNet = (id) => (!solo() && id === N.myId()) ? 'me' : id;
function others() { const out = {}; if (N.NET.mode !== 'host') return out; for (const id in N.playersState) { if (id === N.myId()) continue; const p = N.playersState[id]; if (p && p.lvl === 'cove' && p.head && Array.isArray(p.head.p)) out[id] = { x: p.head.p[0], z: p.head.p[2] }; } return out; }
function onNet(msg, from) {
    if (!S || !msg || typeof msg !== 'object') return;
    if (N.NET.mode === 'host') {
        const p = N.playersState[from]; if (msg.k !== 'a' || !p || p.lvl !== 'cove' || !p.head || !Array.isArray(p.head.p)) return;
        const a = T.cleanAction(msg.a); if (!a) return;
        const hx = p.head.p[0], hz = p.head.p[2];
        if (a.k === 'dig') {   // tempo: najwyżej VR_RATE na sekundę od ostatniej akcji tego gracza; odległość z własnego widoku głowy
            const last = S.lastAct[from] !== undefined ? S.lastAct[from] : S.clock - 0.25, w = Math.min(a.w, TREASURE.VR_RATE * Math.max(0, S.clock - last)); S.lastAct[from] = S.clock;
            const q = T.MOUNDS[a.m]; digOn(a.m, w, Math.hypot(hx - q.x, hz - q.z), from);
        } else if (a.k === 'sym') { const q = T.MOUNDS[S.st.target]; if (Math.hypot(hx - q.x, hz - q.z) < 3) symResult(T.pressSymbol(S.st, a.v), from); }
        return;
    }
    if (msg.k === 'caught') { if (typeof msg.id === 'string' && msg.id === N.myId()) caughtMe(); return; }
    if (msg.k !== 'st') return;
    const st = T.cleanState(msg.s); if (!st) return;
    S.lastHostMsg = S.clock;
    Object.assign(S.st, { ph: st.ph, t: st.t, work: st.work, dug: st.dug, code: st.code }); S.st.g.x = st.g.x; S.st.g.z = st.g.z; S.st.g.chase = fromNet(st.g.c);
}
function broadcast() { const g = S.st.g; N.sendLevelMsg({ k: 'st', s: { ph: S.st.ph, t: S.st.t, work: S.st.work.map(v => Math.round(v * 100) / 100), dug: S.st.dug, code: S.st.code, g: { x: g.x, z: g.z, c: g.chase ? toNet(g.chase) : '' } } }); }

// ---------- KOPANIE ----------
// Praca przy kopcu (autorytet): zdarzenie, hałas dla upiora
function digOn(m, w, dist, who) {
    const ev = T.digStep(S.st, m, w, dist); if (w > 0 && dist <= TREASURE.HOST_R) S.noisy[who] = 0.6;
    if (ev === 'junk') { const junk = ['a rusty spoon', 'an old boot', 'a crab (it pinches!)', 'a broken bottle', 'seaweed']; toast('Only ' + junk[m % junk.length] + '. Wrong mound!', '#c8b088'); }
    if (ev === 'chest') { toast(S.mode === 'first' ? 'CLUNK! A chest! Press the symbols on its lock.' : 'CLUNK! The treasure of the week!', '#ffd040'); SFX.bell && SFX.bell(); }
}
// Mój ruch kopania w tej klatce: dłoń w piasku przy kopcu (VR) albo E przy kopcu (bez gogli)
function myDig(dt) {
    let amount = 0, m = -1;
    if (renderer.xr.isPresenting) {
        [hands.L, hands.R].forEach((h, i) => {
            if (!h) return; h.getWorldPosition(_w); const prev = S.prevHand[i], cur = _w.clone(); S.prevHand[i] = cur;
            if (!prev || cur.y > 0.3) return; const nm = T.nearestMound(cur.x, cur.z); if (nm.d > TREASURE.DIG_R) return;
            const mv = cur.distanceTo(prev); m = nm.m; amount += Math.min(mv * 6, TREASURE.VR_RATE * dt);
        });
    } else if (gripDown(1)) {
        camera.getWorldPosition(_w); const nm = T.nearestMound(_w.x, _w.z); if (nm.d <= TREASURE.DIG_R) { m = nm.m; amount = TREASURE.DESK_RATE * dt; }
    }
    if (m < 0 || amount <= 0 || S.st.dug[m] || S.st.ph !== 'hunt') return;
    S.scrapeT -= dt; if (S.scrapeT <= 0) { S.scrapeT = 0.3; SFX.step && SFX.step(0.35); buzz('both', 0.2, 30); }
    camera.getWorldPosition(_w); const q = T.MOUNDS[m], d = Math.hypot(_w.x - q.x, _w.z - q.z);
    if (isAuthority()) { digOn(m, amount, d, 'me'); return; }
    S.pend += amount; S.pendM = m;   // gość: zbiera pracę i wysyła co 0,25 s
}
function flushDig(dt) {
    S.sendT -= dt; if (S.sendT > 0 || S.pend <= 0) return;
    S.sendT = 0.25; N.sendLevelMsg({ k: 'a', a: { k: 'dig', m: S.pendM, w: Math.min(S.pend, TREASURE.MAX_ACT) } }); S.pend = 0;
}
function caughtMe() {
    setPlayerPosition(info.spawn[0], info.spawn[1], info.spawn[2]); buzz('both', 0.9, 300); SFX.roar && SFX.roar(0.5);
    toast('The ghost captain caught you! "Arr, that be MY gold!" Back to the boat...', '#ff6a4a');
}

// ---------- CO KLATKĘ ----------
export function update(dt, t, ctx) {
    if (!S) return;
    S.clock += dt;
    if (S.introSkip === undefined) { S.introSkip = introSeen('cove'); if (S.introSkip) S.introT = Math.min(S.introT, 3); }
    if (S.introT > 0) { S.introT -= dt; drawIntro(); S.intro.mesh.visible = S.introT > 0 && !S.introSkip; }
    const auth = isAuthority();
    myDig(dt);
    if (!auth) flushDig(dt);
    if (auth) {
        S.st.t += dt;
        for (const id in S.noisy) { S.noisy[id] -= dt; if (S.noisy[id] <= 0) delete S.noisy[id]; }
        const ids = others(); camera.getWorldPosition(_w); ids.me = { x: _w.x, z: _w.z };
        const caught = T.ghostStep(S.st, ids, Object.keys(S.noisy), dt);
        if (caught) {
            const nm = T.nearestMound(ids[caught].x, ids[caught].z); if (nm.d <= TREASURE.HOST_R && !S.st.dug[nm.m]) S.st.work[nm.m] /= 2;
            if (caught === 'me') caughtMe(); else N.sendLevelMsg({ k: 'caught', id: caught });
        }
        if (N.NET.mode === 'host') { S.netT -= dt; if (S.netT <= 0) { S.netT = 0.2; broadcast(); } }
    }
    // Widok: kopce, upiór, skrzynia
    for (let i = 0; i < T.MOUNDS.length; i++) { const k = S.st.work[i] + S.st.dug[i] * 10; if (k !== S.dugSeen[i]) { S.dugSeen[i] = k; setMound(i, S.st.work[i], S.st.dug[i]); } }
    const g = S.st.g; S.ghost.position.set(g.x, 0.15 + Math.sin(t * 2) * 0.12, g.z);
    camera.getWorldPosition(_w); S.ghost.lookAt(_w.x, S.ghost.position.y, _w.z);
    if (g.chase && Math.floor(S.clock * 2) !== S.whisperK) { S.whisperK = Math.floor(S.clock * 2); if (S.whisperK % 6 === 0) SFX.whisper && SFX.whisper(S.ghost.position); }
    if (S.st.ph !== 'hunt') chestUpdate(dt);
    if (S.st.ph !== S.shownPh) { S.shownPh = S.st.ph; S.board.dirty = true; if (S.st.ph === 'open') opened(); }
}
function chestUpdate(dt) {
    buildChest();
    S.chestRise = Math.min(1, S.chestRise + dt / 1.5); S.chest.position.y = -0.7 + S.chestRise * 0.72;
    if (S.st.ph === 'open') { S.lid.rotation.x = Math.max(-1.9, S.lid.rotation.x - dt * 2); S.coins.visible = true; }
    if (S.lock) S.lock.mesh.visible = S.st.ph === 'lock';
}
// Skrzynia otwarta: nagrody u każdego gracza (zapis lokalny)
function opened() {
    if (S.rewarded) return; S.rewarded = true;
    const sec = Math.max(1, S.st.t);
    const r = T.openChest(getTreasure(), S.mode, S.week, sec); patchTreasure(r.state);
    SFX.bell && SFX.bell(); buzz('both', 0.8, 400);
    if (r.first) { addBones(r.bones, "Captain Blackbones' treasure"); unlockAchievement('pirate_gold'); toast("Captain Blackbones' treasure! +" + r.bones + ' Bagabucks and the Ghost captain\'s hat. A new treasure is buried every week!', '#ffd040'); }
    else if (S.mode === 'first') toast('The chest is open! Find all six map pieces yourself to claim the captain\'s hat.', '#ffd27a');
    else if (r.weekly) { addBones(r.bones, 'treasure of the week'); toast('Treasure of the week in ' + fmt(sec) + '! +' + r.bones + ' Bagabucks' + (r.record ? ' - new best time!' : ''), '#ffd040'); if (r.state.weeks >= 5) unlockAchievement('pirate_weeks'); }
    else if (!r.state.done) toast('The chest is open! Find the six map pieces and open the captain\'s first chest yourself to claim weekly treasure.', '#ffd27a');
    else toast('You already found this week\'s treasure. A new one is buried on Monday!', '#ffd27a');
    S.board.dirty = true;
}
function drawIntro() {
    const sec = Math.max(0, Math.ceil(S.introT)); if (sec === S.intro.last) return; S.intro.last = sec;
    drawInstructions(S.intro, "BLACKBONES' COVE", ['Read the clue on the board by the boat: count your paces from a landmark.',
        'Dig at the mound with your hand in the sand (or hold E next to it on a computer).',
        'Digging is loud: the ghost captain comes for you. If he catches you, back to the boat!',
        S.mode === 'first' ? 'The chest lock wants the six map symbols in order.' : 'A new treasure is buried here every week. Be fast!'],
    'This closes in ' + sec + ' s', { bg: 'rgba(6,16,20,0.9)', border: '#60ffc0', title: '#d8fff0', text: '#dcf4ec', footer: '#ffb030', size: 29 });
}

export function dispose() {
    N.onLevelMsg(null);
    if (!S) return;
    for (const t of S.terms) { const i = terminals.indexOf(t); if (i >= 0) terminals.splice(i, 1); }
    S.intro.dispose();
    S = null;
}
// Dla testów
export const testState = () => S ? { mode: S.mode, week: S.week, ph: S.st.ph, target: S.st.target, work: S.st.work.slice(), dug: S.st.dug.slice(), code: S.st.code, ghost: { x: S.st.g.x, z: S.st.g.z, chase: S.st.g.chase }, t: S.st.t, chest: !!S.chest, rewarded: S.rewarded } : null;
export function debugPress(id) { const term = id.startsWith('s_') ? S && S.lock : S && S.board; if (!term) return false; term.redraw(); const b = term.buttons.find(q => q.id === id); if (!b) return false; b.action(); term.redraw(); return true; }
export const debugNet = (msg, from) => onNet(msg, from);
export const debugGhost = (x, z) => { if (S) { S.st.g.x = x; S.st.g.z = z; } };
