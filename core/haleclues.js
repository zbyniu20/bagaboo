// ==========================================
// GABINET PROFESORA HALE: ślady w salach i poziomach (dodatek z rejestru, extras: lobby, levels, metro, hotel, dreamcore; reguły w core/halelogic.js).
// Lobby (północna ściana, x 4-9,5): podświetlony plakat "PROFESSOR HALE IS MISSING!" z rymowankami i stanem trzech trybów, stary zegar (godzina z rymowanki
// otwiera regał, gdy masz trzy tryby) i regał-przejście do levels/hale.js; złoty tryb leży pod kufrem przy ścianie (x -6,2): świeci, iskrzy, dzwoni do 8 m
// i wibruje do 2 m. Sala Levels: srebrna skrzynka z kłódką przy zachodniej ścianie (2 wywołania rysowania: alejka bestiariusza ma tylko 3 zapasu).
// Metro, Hotel, Dream Core: srebrny znak z cyfrą przy starcie (bez kolizji); podejście zapisuje cyfrę w notesie profesora. Stan: SAVE.hale (economy.js).
// Wszystko lokalne (każdy gracz zbiera własne tryby); wejście grupy: host przechodzi przez regał, goście dostają zwykłe zaproszenie z ziarnem.
// ==========================================
import { THREE, L, camera, renderer, tex } from './engine.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { Terminal, terminals, toast, AMBER, AMBER_DIM, GOLD, OK_COL, BAD_COL } from './terminal.js';
import { getHale, patchHale } from './economy.js';
import { hands } from './player.js';
import { buzz } from './haptics.js';
import * as SFX from './audio.js';
import * as P from './puzzlelogic.js';
import * as H from './halelogic.js';

const { HALE } = H;
export const ARRIVAL_FROM_HALE = [8.6, 1.2, -12.9];   // lobby: przed regałem-przejściem
const LOBBY = { poster: [4.75, -14.97], clock: [6.6, -14.6], shelf: [8.6, -14.75], trunk: [-6.2, -14.3], gold: [-6.2, 0.1, -14.02] };
const BOX = [-9.4, 2.5];   // sala Levels: zachodnia ściana
const SIGNS = { metro: { p: [-25, 2.3, 0], r: -Math.PI / 2 }, hotel: { p: [0, 2.0, -3.62], r: 0 }, dreamcore: { p: [0, 2.6, 56], r: 0 } };
let G = null, parrotSaid = false;
const _w = new THREE.Vector3();

// Rezerwacje przed budową lobby: manekiny i dekoracje sezonowe omijają plakat, zegar, regał i kufer
export function prebuild() {
    if (L.levelId !== 'lobby') return;
    L.reserved.push([LOBBY.poster[0], -14, 1.3], [LOBBY.clock[0], -14, 1.1], [LOBBY.shelf[0], -14, 1.5], [LOBBY.trunk[0], -14, 1.4]);
}
export function build() {
    G = { id: L.levelId, terms: [], t: 0, chimeT: 0, keyPoster: '', lobby: null, box: null, sign: null };
    if (G.id === 'lobby') buildLobby(); else if (G.id === 'levels') buildBox(); else if (SIGNS[G.id]) buildSign(G.id);
}
const gearGeo = () => {
    const parts = [new THREE.CylinderGeometry(0.11, 0.11, 0.04, 20), new THREE.CylinderGeometry(0.03, 0.03, 0.06, 10)];
    for (let i = 0; i < 10; i++) { const a = i * Math.PI / 5, b = new THREE.BoxGeometry(0.05, 0.035, 0.05); b.translate(Math.cos(a) * 0.125, 0, Math.sin(a) * 0.125); b.rotateY(-a); parts.push(b); }
    return mergeGeometries(parts.map(p => p.toNonIndexed()));
};
function addTerm(draw, cw, ch, w, h, x, y, z, rotY) { const t = new Terminal(draw, cw, ch), m = t.createMesh(w, h); m.position.set(x, y, z); m.rotation.y = rotY; L.root.add(m); G.terms.push(t); return t; }
// Dzwonek pozycyjny (tryby, zegar): krótki sinus z alikwotem
function ping(pos, vol, freq, dur) {
    const B = SFX.audioBus(); if (!B || vol <= 0) return;
    const out = SFX.spatial(pos); if (!out) return;
    const c = B.ctx, t0 = c.currentTime, g = c.createGain();
    g.gain.setValueAtTime(0.0001, t0); g.gain.linearRampToValueAtTime(0.22 * vol, t0 + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur); g.connect(out);
    for (const f of [freq, freq * 2.76]) { const o = c.createOscillator(); o.type = 'sine'; o.frequency.value = f; o.connect(g); o.start(t0); o.stop(t0 + dur + 0.05); }
}
function gotGear(id) {
    const r = H.addGear(getHale(), id); if (!r.isNew) return false;
    patchHale(r.state); SFX.bell && SFX.bell(); buzz('both', 0.6, 180);
    toast('Gear ' + r.count + '/3! You found the ' + H.GEAR_INFO[id].name.toLowerCase() + '.' + (r.all ? ' Now the old clock in the lobby...' : ''), '#ffd27a');
    if (G) G.keyPoster = '';
    return true;
}
// Dłoń w VR blisko punktu albo (bez gogli) gracz podszedł na DESK_R
function reached(pos) {
    if (renderer.xr.isPresenting) { for (const h of [hands.L, hands.R]) { if (!h) continue; h.getWorldPosition(_w); if (_w.distanceTo(pos) < HALE.GRAB_R) return true; } return false; }
    camera.getWorldPosition(_w); return Math.hypot(_w.x - pos.x, _w.z - pos.z) < HALE.DESK_R;
}
const camDist = (pos) => { camera.getWorldPosition(_w); return Math.hypot(_w.x - pos.x, _w.z - pos.z); };

// ---------- LOBBY ----------
function buildLobby() {
    const st = getHale(), Lb = G.lobby = { open: st.open, slide: st.open ? 1 : 0, clock: { h: 12, m: 0, lock: P.newLock(), msg: '' }, chimes: [] }, root = L.root;
    // plakat z ramką i własnym światłem
    const [px, pz] = LOBBY.poster;
    Lb.poster = addTerm(drawPoster, 768, 1024, 1.8, 2.4, px, 1.75, pz + 0.46, 0);   // na sztaludze przed rurami biegnącymi wzdłuż ściany
    const easel = mergeGeometries([new THREE.BoxGeometry(1.94, 2.54, 0.04).translate(0, 1.75, 0), new THREE.BoxGeometry(0.06, 0.6, 0.06).translate(-0.8, 0.3, -0.12), new THREE.BoxGeometry(0.06, 0.6, 0.06).translate(0.8, 0.3, -0.12)]);
    const fr = new THREE.Mesh(easel, new THREE.MeshStandardMaterial({ color: 0x5a3a1a, map: tex.wood, emissive: 0x3a2008, emissiveIntensity: 0.6 })); fr.position.set(px, 0, pz + 0.43); root.add(fr);
    const pl = new THREE.PointLight(0xffd8a0, 6, 5, 1.6); pl.position.set(px, 3.3, pz + 1.4); root.add(pl);
    const gg = gearGeo(); Lb.slots = new THREE.InstancedMesh(gg, new THREE.MeshStandardMaterial({ metalness: 0.8, roughness: 0.3, emissive: 0x201408 }), 3); Lb.slots.position.set(px, 0.42, pz + 0.5); root.add(Lb.slots);
    for (let i = 0; i < 3; i++) Lb.slots.setColorAt(i, new THREE.Color(0x2a2420));
    // zegar: skrzynia i tarcza-panel z przyciskami
    const [cx, cz] = LOBBY.clock, wood = new THREE.MeshStandardMaterial({ color: 0x4a2a14, map: tex.wood, roughness: 0.6 });
    const caseG = mergeGeometries([new THREE.BoxGeometry(0.72, 2.3, 0.42).translate(0, 1.15, 0), new THREE.BoxGeometry(0.84, 0.16, 0.5).translate(0, 2.34, 0), new THREE.BoxGeometry(0.8, 0.1, 0.48).translate(0, 0.05, 0)]);
    const cs = new THREE.Mesh(caseG, wood); cs.position.set(cx, 0, cz); root.add(cs);
    Lb.clockT = addTerm(drawClock, 400, 560, 0.6, 0.84, cx, 1.62, cz + 0.215, 0);
    // regał-przejście: za nim złote światło i napis, regał odjeżdża w bok po otwarciu
    const [sx, sz] = LOBBY.shelf; Lb.shelf = new THREE.Group(); Lb.shelf.position.set(sx + Lb.slide * 1.5, 0, sz); root.add(Lb.shelf);
    const body = new THREE.Mesh(new THREE.BoxGeometry(1.5, 2.4, 0.4), wood); body.position.y = 1.2; Lb.shelf.add(body);
    const R = H.mkRng(77), n = 52, books = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ roughness: 0.8 }), n), m4 = new THREE.Matrix4(), col = new THREE.Color();
    for (let i = 0; i < n; i++) { const row = i % 4, k = (i / 4) | 0, hg = 0.3 + R() * 0.12; m4.makeScale(0.08, hg, 0.26).setPosition(-0.66 + k * 0.105, 0.3 + row * 0.56 + hg / 2, 0.08); books.setMatrixAt(i, m4); books.setColorAt(i, col.setHSL(R(), 0.45, 0.32)); }
    Lb.shelf.add(books);
    const glowMat = new THREE.MeshBasicMaterial({ color: 0xffc860, transparent: true, opacity: Lb.open ? 0.9 : 0 }); Lb.door = new THREE.Mesh(new THREE.PlaneGeometry(1.3, 2.3), glowMat); Lb.door.position.set(sx, 1.15, sz - 0.18); root.add(Lb.door);
    Lb.sign = addTerm((t) => { t.ctx.clearRect(0, 0, t.W, t.H); t.ctx.fillStyle = '#2a1606'; t.ctx.fillRect(0, 0, t.W, t.H); t.text("PROFESSOR'S STUDY", t.W / 2, t.H / 2, 40, GOLD, 'center', true); }, 512, 96, 1.4, 0.26, sx, 2.6, sz + 0.03, 0);
    Lb.sign.mesh.visible = Lb.open;
    L.portals.push({ box3: new THREE.Box3(new THREE.Vector3(sx - 0.7, -0.5, sz - 0.2), new THREE.Vector3(sx + 0.7, 2.6, sz + 0.65)), target: 'hale', spawn: null, cond: () => !!G && !!G.lobby && G.lobby.open, deny: 'A heavy bookshelf. It does not move... yet.' });
    // kufer na nóżkach i złoty tryb pod nim
    const [tx, tz] = LOBBY.trunk, legs = [];
    for (const ox of [-0.48, 0.48]) for (const oz of [-0.22, 0.22]) legs.push(new THREE.CylinderGeometry(0.035, 0.03, 0.28, 8).translate(ox, 0.14, oz));
    const trunk = new THREE.Mesh(mergeGeometries([new THREE.BoxGeometry(1.1, 0.5, 0.56).translate(0, 0.53, 0), new THREE.BoxGeometry(1.14, 0.06, 0.6).translate(0, 0.8, 0)].concat(legs)), new THREE.MeshStandardMaterial({ color: 0x5a2e18, map: tex.wood, roughness: 0.7 }));
    trunk.position.set(tx, 0, tz); root.add(trunk);
    if (!st.gears.includes('gold')) {
        Lb.gold = new THREE.Mesh(gg, new THREE.MeshStandardMaterial({ color: H.GEAR_INFO.gold.color, metalness: 0.9, roughness: 0.25, emissive: 0x805010, emissiveIntensity: 1.2 })); Lb.gold.position.set(LOBBY.gold[0], LOBBY.gold[1], LOBBY.gold[2]); root.add(Lb.gold);
        Lb.spark = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex.dot, color: 0xffc040, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.7 })); Lb.spark.scale.set(0.9, 0.9, 1); Lb.spark.position.copy(Lb.gold.position); Lb.spark.position.y += 0.05; root.add(Lb.spark);
        Lb.goldL = new THREE.PointLight(0xffb030, 3, 3, 1.6); Lb.goldL.position.set(LOBBY.gold[0], 0.22, LOBBY.gold[2] + 0.4); root.add(Lb.goldL);
    }
}
function gearRow(t, y, id, status, ok) {
    const info = H.GEAR_INFO[id], c = t.ctx, col = '#' + info.color.toString(16).padStart(6, '0');
    c.fillStyle = col; c.beginPath(); c.arc(70, y + 20, 34, 0, Math.PI * 2); c.fill(); c.fillStyle = '#1a1008'; c.beginPath(); c.arc(70, y + 20, 12, 0, Math.PI * 2); c.fill();
    t.text(info.name.toUpperCase(), 125, y, 32, col, 'left', true);
    t.text(status, 740, y, 26, ok ? OK_COL : GOLD, 'right', true);
    info.rhyme.forEach((l, i) => t.text(l, 125, y + 44 + i * 34, 23, '#f0dcc0', 'left'));
}
function drawPoster(t) {
    const st = getHale(), Lb = G && G.lobby, c = t.ctx;
    c.fillStyle = '#efe0c0'; c.fillRect(0, 0, t.W, t.H); c.fillStyle = '#2a1a0c'; c.fillRect(16, 16, t.W - 32, t.H - 32);
    t.text('PROFESSOR HALE', t.W / 2, 80, 58, GOLD, 'center', true); t.text('IS MISSING!', t.W / 2, 144, 58, '#ff9a60', 'center', true);
    t.text('Find his three gears. They glow and chime!', t.W / 2, 206, 24, '#f0dcc0', 'center');
    const goldD = Lb && Lb.gold ? H.gearCue(camDist(Lb.gold.position)).label : 'FAR';
    const has = (g) => st.gears.includes(g);
    gearRow(t, 270, 'gold', has('gold') ? 'FOUND' : goldD, has('gold'));
    gearRow(t, 430, 'silver', has('silver') ? 'FOUND' : 'Notes: ' + H.notebook(st), has('silver'));
    gearRow(t, 590, 'copper', has('copper') ? 'FOUND' : 'any level', has('copper'));
    if (H.canOpen(st)) { t.text(st.open ? 'The study is open!' : H.CLOCK_RHYME[0], t.W / 2, 820, 26, GOLD, 'center', true); if (!st.open) t.text(H.CLOCK_RHYME[1], t.W / 2, 860, 26, GOLD, 'center', true); }
    else t.text('Gears: ' + st.gears.length + ' / 3', t.W / 2, 840, 40, AMBER, 'center', true);
    if (st.open && st.top.length) {   // ranking drużyny na tym urządzeniu (SAVE.hale.top)
        t.text('BEST TEAM TIMES', t.W / 2, 905, 24, AMBER_DIM, 'center', true);
        t.text(st.top.slice(0, 3).map((x, i) => (i + 1) + '. ' + Math.floor(x / 60) + ':' + String(x % 60).padStart(2, '0')).join('    '), t.W / 2, 950, 28, GOLD, 'center', true);
    } else t.text('Slots below light up for every gear.', t.W / 2, 960, 20, AMBER_DIM, 'center');
}
function drawClock(t) {
    const Lb = G.lobby, ck = Lb.clock, ready = H.canOpen(getHale()), c = t.ctx, cx = 200, cy = 190, locked = performance.now() / 1000 < ck.lock.until;
    c.fillStyle = '#1a0e06'; c.fillRect(0, 0, t.W, t.H);
    if (ready && !Lb.open) { const g = c.createRadialGradient(cx, cy, 120, cx, cy, 190); g.addColorStop(0, 'rgba(255,200,80,0.5)'); g.addColorStop(1, 'rgba(255,200,80,0)'); c.fillStyle = g; c.fillRect(0, 0, t.W, 380); }
    c.fillStyle = '#f4e8cc'; c.beginPath(); c.arc(cx, cy, 150, 0, Math.PI * 2); c.fill(); c.strokeStyle = '#6a4a20'; c.lineWidth = 8; c.stroke();
    for (let i = 1; i <= 12; i++) { const a = i * Math.PI / 6 - Math.PI / 2; t.text(String(i), cx + Math.cos(a) * 122, cy + Math.sin(a) * 122, 26, '#2a1a0a', 'center', true); }
    const hand = (a, len, w) => { c.strokeStyle = '#1a0e06'; c.lineWidth = w; c.lineCap = 'round'; c.beginPath(); c.moveTo(cx, cy); c.lineTo(cx + Math.cos(a) * len, cy + Math.sin(a) * len); c.stroke(); };
    hand(((ck.h % 12) + ck.m / 60) * Math.PI / 6 - Math.PI / 2, 70, 10); hand(ck.m * Math.PI / 30 - Math.PI / 2, 112, 6);
    if (Lb.open) { t.text('OPEN', cx, 400, 40, OK_COL, 'center', true); return; }
    if (!ready) { t.text('Stuck. It needs', cx, 385, 26, AMBER, 'center', true); t.text('three gears.', cx, 420, 26, AMBER, 'center', true); return; }
    const dis = locked;
    t.btn('h-', 20, 366, 80, 60, 'H-', () => setClock(-1, 0), { size: 26, disabled: dis }); t.btn('h+', 110, 366, 80, 60, 'H+', () => setClock(1, 0), { size: 26, disabled: dis });
    t.btn('m-', 210, 366, 80, 60, 'M-', () => setClock(0, -5), { size: 26, disabled: dis }); t.btn('m+', 300, 366, 80, 60, 'M+', () => setClock(0, 5), { size: 26, disabled: dis });
    t.btn('set', 100, 446, 200, 64, locked ? 'WAIT' : 'SET', clockSet, { size: 30, tone: 'ok', disabled: dis });
    if (ck.msg) t.text(ck.msg, cx, 535, 20, BAD_COL, 'center', true);
}
function setClock(dh, dm) { const ck = G.lobby.clock; ck.h = ((ck.h - 1 + dh + 12) % 12) + 1; ck.m = (ck.m + dm + 60) % 60; ck.msg = ''; G.lobby.clockT.dirty = true; ping(new THREE.Vector3(LOBBY.clock[0], 1.6, LOBBY.clock[1]), 0.5, 2200, 0.08); }
function clockSet() {
    const Lb = G.lobby, ck = Lb.clock, ok = H.clockCheck(ck.h, ck.m), lk = P.lockStep(ck.lock, ok ? 'ok' : 'bad', performance.now() / 1000);
    ck.lock = lk.lock; Lb.clockT.dirty = true;
    if (!ok) { ck.msg = lk.locked ? 'Too many tries. Wait.' : 'Not that time.'; SFX.beep && SFX.beep(160, 0.06, 0.3); return; }
    Lb.open = true; patchHale(Object.assign({}, getHale(), { open: true })); Lb.chimes = [0, 0.8, 1.6]; Lb.sign.mesh.visible = true; G.keyPoster = '';
    toast('DONG, DONG, DONG! The bookshelf slides away: PROFESSOR\'S STUDY!', '#ffd27a'); buzz('both', 0.7, 300);
}
function updateLobby(dt, t) {
    const Lb = G.lobby, st = getHale();
    if (Lb.open && Lb.slide < 1) { Lb.slide = Math.min(1, Lb.slide + dt / 2); Lb.shelf.position.x = LOBBY.shelf[0] + Lb.slide * 1.5; Lb.door.material.opacity = 0.9 * Lb.slide; }
    if (Lb.chimes.length) { for (let i = Lb.chimes.length - 1; i >= 0; i--) { Lb.chimes[i] -= dt; if (Lb.chimes[i] <= 0) { Lb.chimes.splice(i, 1); SFX.bell && SFX.bell(); } } }
    // plakat: wiersze trybów i NEAR/FAR odświeżane, gdy coś się zmienia
    const near = Lb.gold ? H.gearCue(camDist(Lb.gold.position)).label : '', key = st.gears.join() + st.digits.join() + st.open + near;
    if (key !== G.keyPoster) { G.keyPoster = key; Lb.poster.dirty = true; }
    if (!parrotSaid && st.gears.length < 3 && camDist(new THREE.Vector3(LOBBY.poster[0], 0, LOBBY.poster[1])) < 4.5) { parrotSaid = true; toast('A parrot squawks somewhere: "Find three gears! They glow and chime!"', '#9fe870'); }
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), s = new THREE.Vector3(1, 1, 1), p = new THREE.Vector3(), col = new THREE.Color();
    HALE.GEARS.forEach((g, i) => { const found = st.gears.includes(g); q.setFromEuler(e.set(Math.PI / 2, found ? t * 1.2 * (i % 2 ? -1 : 1) : 0, 0)); m4.compose(p.set((i - 1) * 0.5, 0, 0), q, s); Lb.slots.setMatrixAt(i, m4); Lb.slots.setColorAt(i, col.setHex(found ? H.GEAR_INFO[g].color : 0x2a2420)); });
    Lb.slots.instanceMatrix.needsUpdate = true; if (Lb.slots.instanceColor) Lb.slots.instanceColor.needsUpdate = true;
    // zegar tyka i świeci, gdy są trzy tryby, a regał jeszcze stoi
    G.chimeT -= dt;
    if (G.chimeT <= 0) {
        G.chimeT = 1;
        if (H.canOpen(st) && !Lb.open) { const cp = new THREE.Vector3(LOBBY.clock[0], 1.6, LOBBY.clock[1]); ping(cp, 0.6, 1600, 0.06); Lb.clockT.dirty = true; }
        if (Lb.gold) { const cue = H.gearCue(camDist(Lb.gold.position)); if (cue.vol > 0 && Math.floor(G.t) % 2 === 0) ping(Lb.gold.position, cue.vol, 1320, 0.9); if (cue.buzz) buzz('both', 0.25, 60); }
    }
    if (Lb.gold) {
        Lb.gold.rotation.y = t * 1.5; Lb.spark.material.opacity = 0.45 + 0.35 * Math.sin(t * 5); Lb.spark.material.rotation = t;
        if (reached(Lb.gold.position)) { gotGear('gold'); for (const o of [Lb.gold, Lb.spark, Lb.goldL]) L.root.remove(o); Lb.gold = Lb.spark = Lb.goldL = null; }
    }
}

// ---------- SALA LEVELS: SREBRNA SKRZYNKA ----------
function buildBox() {
    const st = getHale(), [bx, bz] = BOX;
    const geo = mergeGeometries([new THREE.BoxGeometry(0.5, 0.75, 0.5).translate(0, 0.375, 0), new THREE.BoxGeometry(0.6, 0.5, 0.7).translate(0, 1.0, 0), new THREE.BoxGeometry(0.64, 0.06, 0.74).translate(0, 1.28, 0)]);
    const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: 0xd8e4f0, metalness: 0.9, roughness: 0.25, emissive: 0x405870, emissiveIntensity: 0.8 })); mesh.position.set(bx, 0, bz); L.root.add(mesh);
    G.box = { typed: '', msg: '', lock: P.newLock(), gear: null, rise: 0 };
    if (st.gears.includes('silver')) { G.box.term = null; return; }
    G.box.term = addTerm(drawBox, 480, 600, 0.46, 0.575, bx + 0.31, 1.02, bz, Math.PI / 2);
}
function drawBox(t) {
    const B = G.box, st = getHale(), locked = performance.now() / 1000 < B.lock.until;
    t.background(); t.header('SILVER BOX', 'Notes: ' + H.notebook(st), GOLD);
    t.text((B.typed + '___').slice(0, 3).split('').join(' '), 240, 112, 60, locked ? BAD_COL : GOLD, 'center', true);
    t.text(locked ? 'LOCKED - wait' : (B.msg || 'Digits are in Metro,'), 240, 160, 22, locked ? BAD_COL : AMBER, 'center');
    if (!locked && !B.msg) t.text('Hotel and Dream Core.', 240, 186, 22, AMBER, 'center');
    ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'CLR', '0', 'OK'].forEach((k, i) => t.btn('k' + k, 30 + (i % 3) * 145, 214 + Math.floor(i / 3) * 94, 130, 80, k, () => boxPress(k), { size: 32, tone: k === 'OK' ? 'ok' : (k === 'CLR' ? 'bad' : undefined), disabled: locked }));
}
function boxPress(k) {
    const B = G.box; if (!B || !B.term || performance.now() / 1000 < B.lock.until) return;
    if (k === 'CLR') B.typed = ''; else if (k === 'OK') boxEnter(); else if (B.typed.length < 3) B.typed += k;
    SFX.beep && SFX.beep(700, 0.04, 0.05); if (B.term) B.term.dirty = true;   // po dobrym kodzie panelu już nie ma
}
function boxEnter() {
    const B = G.box, ok = H.padlockCheck(B.typed), lk = P.lockStep(B.lock, ok ? 'ok' : 'bad', performance.now() / 1000);
    B.lock = lk.lock; B.typed = '';
    if (!ok) { B.msg = lk.locked ? 'Too many tries.' : 'Wrong code.'; SFX.beep && SFX.beep(150, 0.06, 0.3); return; }
    B.msg = 'CLICK!'; const g = new THREE.Mesh(gearGeo(), new THREE.MeshStandardMaterial({ color: H.GEAR_INFO.silver.color, metalness: 0.95, roughness: 0.2, emissive: 0x506070 }));
    g.position.set(BOX[0], 1.35, BOX[1]); L.root.add(g); B.gear = g; B.rise = 0;
    const i = terminals.indexOf(B.term); if (i >= 0) terminals.splice(i, 1); L.root.remove(B.term.mesh); B.term = null;
    toast('Click! The silver box opens...', '#d8e4f0');
}
function updateBox(dt, t) {
    const B = G.box;
    if (B.term) B.term.mesh.visible = camDist(B.term.mesh.position) < 6;   // panel kłódki tylko z bliska: z alejki bestiariusza jest nieczytelny, a budżet rysowania ma tam mało zapasu
    if (!B.gear) return;
    B.rise = Math.min(1, B.rise + dt / 1.4); B.gear.position.y = 1.35 + B.rise * 0.45; B.gear.rotation.x = Math.PI / 2; B.gear.rotation.z = t * 3;
    if (B.rise >= 1) { gotGear('silver'); L.root.remove(B.gear); B.gear = null; }
}

// ---------- CYFRY W POZIOMACH ----------
function buildSign(id) {
    const d = SIGNS[id], c = document.createElement('canvas'); c.width = 512; c.height = 512; const x = c.getContext('2d');
    const g = x.createLinearGradient(0, 0, 512, 512); g.addColorStop(0, '#f4f8ff'); g.addColorStop(0.5, '#a8b8cc'); g.addColorStop(1, '#e8f0ff');
    x.fillStyle = g; x.beginPath(); x.roundRect(8, 8, 496, 496, 48); x.fill(); x.strokeStyle = '#ffffff'; x.lineWidth = 10; x.stroke();
    x.fillStyle = '#3a4a5c'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.font = 'bold 300px serif'; x.fillText(String(HALE.DIGITS[id]), 256, 250);
    x.font = 'bold 34px sans-serif'; x.fillText("PROFESSOR HALE'S DIGIT", 256, 450);
    x.beginPath(); for (let i = 0; i < 16; i++) { const a = i * Math.PI / 8, r = i % 2 ? 30 : 40; x.lineTo(256 + Math.cos(a) * r, 70 + Math.sin(a) * r); } x.closePath(); x.fill();
    const tx = new THREE.CanvasTexture(c); tx.colorSpace = THREE.SRGBColorSpace;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 1.2), new THREE.MeshBasicMaterial({ map: tx, toneMapped: false, transparent: true, side: THREE.DoubleSide }));
    m.position.set(d.p[0], d.p[1], d.p[2]); m.rotation.y = d.r; L.root.add(m);
    G.sign = { m: m, y: d.p[1], seen: getHale().digits.includes(id) };
}
function updateSign(dt, t) {
    const sg = G.sign; sg.m.position.y = sg.y + Math.sin(t * 1.6) * 0.06;
    if (sg.seen || camDist(sg.m.position) > HALE.SIGN_R) return;
    sg.seen = true; const r = H.noteDigit(getHale(), G.id); if (!r.isNew) return;
    patchHale(r.state); SFX.bell && SFX.bell();
    toast("Professor Hale's digit: " + r.digit + '. Your notes: ' + H.notebook(r.state), '#d8e4f0');
}

export function update(dt, t) {
    if (!G || G.broken) return;
    try {
        G.t += dt;
        if (G.lobby) updateLobby(dt, t); else if (G.box) updateBox(dt, t); else if (G.sign) updateSign(dt, t);
    } catch (e) { G.broken = true; }   // ślad nie może zatrzymać pętli poziomu
}
export function dispose() {
    if (!G) return;
    for (const t of G.terms) { const i = terminals.indexOf(t); if (i >= 0) terminals.splice(i, 1); }
    G = null;
}
// Dla testów: stan śladów i naciśnięcia prawdziwych przycisków paneli
export const debugClues = () => G ? { id: G.id, open: G.lobby ? G.lobby.open : null, gold: G.lobby ? !!G.lobby.gold : null, box: G.box ? !!G.box.term : null, sign: G.sign ? G.sign.seen : null, broken: !!G.broken } : null;
export function debugCluePress(which, id) {
    const term = which === 'clock' ? G && G.lobby && G.lobby.clockT : (which === 'box' ? G && G.box && G.box.term : null); if (!term) return false;
    term.redraw(); const b = term.buttons.find(q => q.id === id); if (!b) return false; b.action(); term.redraw(); return true;
}
export const LOBBY_SPOTS = LOBBY, BOX_SPOT = BOX, SIGN_SPOTS = SIGNS;
