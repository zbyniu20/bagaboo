// ==========================================
// SKARB UPIORA-PIRATA: ślady w lobby i sześciu poziomach (dodatek z rejestru, extras: lobby, cemetery, catacombs, nursery, mine, laundry, hospital;
// reguły w core/treasurelogic.js). Lobby (zachodnia ściana, z od -9 do -5): beczka z butelką (wiadomość kapitana Blackbonesa) i drzwi COVE z tablicą
// CAPTAIN'S LOG (zebrane symbole i bieżąca zagadka); drzwi wpuszczają do levels/cove.js dopiero z całą mapą. W poziomie z następnym kawałkiem leży
// świecący zwój na podłodze: "kompas" to dzwonek z jego miejsca do 14 m (częstszy z bliska) i wibracja do 3 m. Zbiera się dłonią (VR) albo podejściem.
// Wszystko lokalne (każdy gracz ma własny łańcuch, SAVE.treasure).
// ==========================================
import { THREE, L, camera, renderer, tex } from './engine.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { Terminal, terminals, toast, AMBER, AMBER_DIM, GOLD, OK_COL } from './terminal.js';
import { getTreasure, patchTreasure, unlockAchievement } from './economy.js';
import { hands } from './player.js';
import { buzz } from './haptics.js';
import * as SFX from './audio.js';
import * as T from './treasurelogic.js';

const { TREASURE } = T;
export const ARRIVAL_FROM_COVE = [-12.4, 1.2, T.DOOR[1]];   // lobby: przed drzwiami COVE
const SYM_COL = { skull: '#f0ece0', anchor: '#9ab8d8', parrot: '#5ad05a', coin: '#ffd040', moon: '#c8c8ff', key: '#e0a050' };
let G = null;
const _w = new THREE.Vector3();

// Rezerwacje: rekwizyty, zestawy i dekoracje sezonowe omijają beczkę, drzwi i miejsce kawałka
export function prebuild() {
    if (L.levelId === 'lobby') L.reserved.push([T.BOTTLE[0], T.BOTTLE[2], 1.2], [-14, T.DOOR[1], 1.6]);
    const c = T.CHAIN.find(q => q.level === L.levelId); if (c) L.reserved.push([c.p[0], c.p[2], 1.2]);
}
export function build() {
    G = { id: L.levelId, terms: [], t: 0, chimeT: 0, buzzT: 0, lobby: null, piece: null };
    if (G.id === 'lobby') buildLobby(); else if (T.CHAIN.some(q => q.level === G.id)) buildPiece();
}
function addTerm(draw, cw, ch, w, h, x, y, z, rotY) { const t = new Terminal(draw, cw, ch), m = t.createMesh(w, h); m.position.set(x, y, z); m.rotation.y = rotY; L.root.add(m); G.terms.push(t); return t; }
// Dzwonek kompasu z miejsca rzeczy (pozycyjny)
function ping(pos, vol, freq, dur) {
    const B = SFX.audioBus(); if (!B || vol <= 0) return;
    const out = SFX.spatial(pos); if (!out) return;
    const c = B.ctx, t0 = c.currentTime, g = c.createGain();
    g.gain.setValueAtTime(0.0001, t0); g.gain.linearRampToValueAtTime(0.2 * vol, t0 + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur); g.connect(out);
    for (const f of [freq, freq * 1.5]) { const o = c.createOscillator(); o.type = 'triangle'; o.frequency.value = f; o.connect(g); o.start(t0); o.stop(t0 + dur + 0.05); }
}
// Dłoń w VR blisko punktu albo (bez gogli) gracz podszedł na PICK_R
function reached(pos) {
    if (renderer.xr.isPresenting) { for (const h of [hands.L, hands.R]) { if (!h) continue; h.getWorldPosition(_w); if (_w.distanceTo(pos) < TREASURE.GRAB_R) return true; } return false; }
    camera.getWorldPosition(_w); return Math.hypot(_w.x - pos.x, _w.z - pos.z) < TREASURE.PICK_R;
}
const camDist = (pos) => { camera.getWorldPosition(_w); return Math.hypot(_w.x - pos.x, _w.z - pos.z); };
// Symbol mapy narysowany na płótnie (tablica w lobby, zwoje, zamek skrzyni w zatoce)
export function drawSym(c, sym, x, y, r, col) {
    c.save(); c.translate(x, y); c.fillStyle = col || SYM_COL[sym] || '#fff'; c.strokeStyle = c.fillStyle; c.lineWidth = r * 0.16; c.lineCap = 'round';
    const dot = (px, py, pr) => { c.beginPath(); c.arc(px, py, pr, 0, Math.PI * 2); c.fill(); };
    if (sym === 'skull') { dot(0, -r * 0.15, r * 0.62); c.fillRect(-r * 0.35, r * 0.25, r * 0.7, r * 0.45); c.fillStyle = '#1a1008'; dot(-r * 0.24, -r * 0.2, r * 0.17); dot(r * 0.24, -r * 0.2, r * 0.17); }
    else if (sym === 'anchor') { c.beginPath(); c.moveTo(0, -r * 0.6); c.lineTo(0, r * 0.75); c.moveTo(-r * 0.4, -r * 0.3); c.lineTo(r * 0.4, -r * 0.3); c.stroke(); c.beginPath(); c.arc(0, r * 0.2, r * 0.6, 0.15 * Math.PI, 0.85 * Math.PI); c.stroke(); c.beginPath(); c.arc(0, -r * 0.75, r * 0.18, 0, Math.PI * 2); c.stroke(); }
    else if (sym === 'parrot') { dot(0, r * 0.1, r * 0.48); dot(r * 0.1, -r * 0.45, r * 0.3); c.fillStyle = '#ffb020'; c.beginPath(); c.moveTo(r * 0.35, -r * 0.5); c.lineTo(r * 0.7, -r * 0.35); c.lineTo(r * 0.35, -r * 0.25); c.fill(); c.fillStyle = '#e03030'; c.fillRect(-r * 0.2, r * 0.5, r * 0.4, r * 0.4); }
    else if (sym === 'coin') { dot(0, 0, r * 0.7); c.fillStyle = '#8a6010'; c.font = 'bold ' + Math.round(r * 0.9) + 'px serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('$', 0, r * 0.05); }
    else if (sym === 'moon') { dot(0, 0, r * 0.7); c.fillStyle = '#1a1008'; dot(r * 0.32, -r * 0.18, r * 0.58); }
    else if (sym === 'key') { c.beginPath(); c.arc(-r * 0.4, 0, r * 0.3, 0, Math.PI * 2); c.stroke(); c.beginPath(); c.moveTo(-r * 0.1, 0); c.lineTo(r * 0.75, 0); c.moveTo(r * 0.5, 0); c.lineTo(r * 0.5, r * 0.3); c.moveTo(r * 0.7, 0); c.lineTo(r * 0.7, r * 0.25); c.stroke(); }
    c.restore();
}

// ---------- LOBBY ----------
function buildLobby() {
    const st = getTreasure(), [bx, , bz] = T.BOTTLE, dz = T.DOOR[1], Lb = G.lobby = {};
    // Jedna siatka drewna: beczka z obręczami, rama i deski drzwi COVE na zachodniej ścianie
    const parts = [new THREE.CylinderGeometry(0.34, 0.3, 0.8, 14).translate(bx, 0.4, bz)];
    for (const y of [0.15, 0.65]) parts.push(new THREE.CylinderGeometry(0.36, 0.36, 0.06, 14).translate(bx, y, bz));
    parts.push(new THREE.BoxGeometry(0.12, 2.5, 1.6).translate(-14.52, 1.25, dz), new THREE.BoxGeometry(0.2, 0.16, 1.9).translate(-14.48, 2.55, dz));
    for (const s of [-1, 1]) parts.push(new THREE.BoxGeometry(0.2, 2.6, 0.14).translate(-14.48, 1.3, dz + s * 0.86));
    const wood = new THREE.Mesh(mergeGeometries(parts.map(p => p.toNonIndexed())), new THREE.MeshStandardMaterial({ color: 0x5a3a20, map: tex.wood, roughness: 0.8, emissive: 0x1a0c04, emissiveIntensity: 0.6 }));
    L.root.add(wood);
    Lb.log = addTerm(drawLog, 640, 800, 1.1, 1.375, -14.4, 1.35, dz, Math.PI / 2);
    if (st.step === 0) {
        const bottle = new THREE.Group(); bottle.position.set(bx, 0.8, bz);
        const glass = new THREE.Mesh(mergeGeometries([new THREE.CylinderGeometry(0.06, 0.06, 0.2, 12).translate(0, 0.1, 0).toNonIndexed(), new THREE.CylinderGeometry(0.022, 0.05, 0.1, 10).translate(0, 0.25, 0).toNonIndexed()]),
            new THREE.MeshStandardMaterial({ color: 0x40a070, transparent: true, opacity: 0.75, roughness: 0.1, emissive: 0x104020, emissiveIntensity: 0.8 }));
        bottle.rotation.z = 1.2; bottle.add(glass); L.root.add(bottle); Lb.bottle = bottle;
        Lb.spark = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex.dot, color: 0x80ffc0, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.6 }));
        Lb.spark.scale.set(0.7, 0.7, 1); Lb.spark.position.set(bx, 0.9, bz); L.root.add(Lb.spark);
    }
    L.portals.push({ box3: new THREE.Box3(new THREE.Vector3(-14.6, -0.5, dz - 0.7), new THREE.Vector3(-13.9, 2.6, dz + 0.7)), target: 'cove', spawn: null,
        cond: () => T.mapDone(getTreasure()), deny: 'The COVE door is locked. The Captain\'s Log hangs on it...' });
}
function drawLog(t) {
    const st = getTreasure(), c = t.ctx, n = T.CHAIN.length;
    c.fillStyle = '#e8d4a8'; c.fillRect(0, 0, t.W, t.H); c.fillStyle = '#24160a'; c.fillRect(14, 14, t.W - 28, t.H - 28);
    t.text("CAPTAIN'S LOG", t.W / 2, 64, 50, GOLD, 'center', true);
    t.text('Cap\'n Blackbones\' map', t.W / 2, 112, 24, AMBER_DIM, 'center');
    const syms = T.mapSymbols(st.step);
    for (let i = 0; i < n; i++) {
        const x = 70 + (i % 3) * 250, y = 190 + Math.floor(i / 3) * 130, has = i < syms.length;
        c.strokeStyle = has ? '#d8b060' : '#5a4428'; c.lineWidth = 4; c.strokeRect(x - 50, y - 50, 100, 100);
        if (has) drawSym(c, syms[i], x, y, 40); else t.text('?', x, y, 50, '#5a4428', 'center', true);
    }
    const lines = st.step === 0 ? ['A bottle washed up by the barrel...', 'Pick it up and read the message!'] : wrap(T.RIDDLES[Math.min(st.step, n + 1)], 34);
    lines.forEach((l, i) => t.text(l, t.W / 2, 470 + i * 40, 28, st.step > n ? OK_COL : '#f0dcc0', 'center', st.step > n));
    t.text('Pieces: ' + Math.max(0, st.step - 1) + ' / ' + n, t.W / 2, 650, 32, AMBER, 'center', true);
    if (st.done) t.text('Weekly treasures: ' + st.weeks + (st.best ? '   best ' + Math.floor(st.best / 60) + ':' + String(st.best % 60).padStart(2, '0') : ''), t.W / 2, 720, 24, GOLD, 'center');
    else if (st.step > n) t.text('Walk through the door!', t.W / 2, 720, 26, GOLD, 'center', true);
}
const wrap = (s, n) => { const out = []; let line = ''; for (const w of String(s).split(' ')) { if ((line + ' ' + w).trim().length > n) { out.push(line.trim()); line = w; } else line += ' ' + w; } if (line.trim()) out.push(line.trim()); return out; };
function updateLobby(dt, t) {
    const Lb = G.lobby; if (!Lb.bottle) return;
    Lb.spark.material.opacity = 0.4 + Math.sin(t * 3) * 0.25;
    chime(dt, Lb.bottle.position);
    if (!reached(Lb.bottle.position)) return;
    if (!take('lobby')) return;
    L.root.remove(Lb.bottle); L.root.remove(Lb.spark); Lb.bottle = null;
}
// Zebranie rzeczy z łańcucha (butelka albo kawałek): zapis, dzwonek, zagadka
function take(levelId) {
    const r = T.collect(getTreasure(), levelId); if (!r.ok) return false;
    patchTreasure(r.state); SFX.bell && SFX.bell(); buzz('both', 0.7, 200);
    if (r.step === 1) toast('A message from Captain Blackbones! ' + r.riddle, '#a0ffd0');
    else toast('Map piece ' + (r.step - 1) + '/' + T.CHAIN.length + ' (' + r.sym + ')! ' + r.riddle, '#ffd27a');
    if (r.whole) unlockAchievement('pirate_map');
    for (const x of G.terms) x.dirty = true;
    return true;
}
// Kompas: dzwonek z miejsca rzeczy, częstszy z bliska; wibracja tuż obok
function chime(dt, pos) {
    const d = camDist(pos); G.chimeT -= dt; G.buzzT -= dt;
    if (d < TREASURE.GLINT_R && G.chimeT <= 0) { G.chimeT = 0.6 + d * 0.18; ping(pos, 1 - d / TREASURE.GLINT_R * 0.7, 1320, 0.5); }
    if (d < TREASURE.BUZZ_R && G.buzzT <= 0) { G.buzzT = 0.5; buzz('both', 0.25 * (1 - d / TREASURE.BUZZ_R) + 0.1, 40); }
}

// ---------- KAWAŁEK MAPY W POZIOMIE ----------
function buildPiece() {
    const c = T.CHAIN.find(q => q.level === G.id), st = getTreasure();
    if (T.nextLevel(st.step) !== G.id) return;   // tylko następny w łańcuchu
    const cv = document.createElement('canvas'); cv.width = 256; cv.height = 256; const x = cv.getContext('2d');
    x.fillStyle = '#e8d4a8'; x.fillRect(0, 0, 256, 256); x.strokeStyle = '#8a5a28'; x.lineWidth = 10; x.strokeRect(8, 8, 240, 240);
    x.strokeStyle = '#a04020'; x.setLineDash([12, 10]); x.lineWidth = 5; x.beginPath(); x.moveTo(30, 220); x.quadraticCurveTo(120, 60, 220, 40); x.stroke(); x.setLineDash([]);
    drawSym(x, c.sym, 128, 140, 56, '#5a2a10');
    const tx = new THREE.CanvasTexture(cv); tx.colorSpace = THREE.SRGBColorSpace;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.5), new THREE.MeshStandardMaterial({ map: tx, emissive: 0xffe0a0, emissiveIntensity: 0.35, emissiveMap: tx, side: THREE.DoubleSide }));
    m.rotation.x = -Math.PI / 2; m.position.set(c.p[0], c.p[1] + 0.03, c.p[2]); L.root.add(m);
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex.dot, color: 0xffd070, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.6 }));
    sp.scale.set(1.1, 1.1, 1); sp.position.set(c.p[0], c.p[1] + 0.35, c.p[2]); L.root.add(sp);
    G.piece = { m: m, sp: sp, pos: new THREE.Vector3(c.p[0], c.p[1] + 0.05, c.p[2]), told: false };
}
function updatePiece(dt, t) {
    const P = G.piece; if (!P.m) return;
    if (!P.told && G.t > 2) { P.told = true; toast('Your compass twitches... a map piece is somewhere here. Listen for the chime!', '#ffd27a'); }
    P.sp.material.opacity = 0.45 + Math.sin(t * 4) * 0.25; P.sp.position.y = P.pos.y + 0.3 + Math.sin(t * 2) * 0.08;
    chime(dt, P.pos);
    if (!reached(P.pos) || !take(G.id)) return;
    L.root.remove(P.m); L.root.remove(P.sp); P.m = null;
}

export function update(dt, t) {
    if (!G || G.broken) return;
    try {
        G.t += dt;
        if (G.lobby) updateLobby(dt, t); else if (G.piece) updatePiece(dt, t);
        if (G.lobby && G.lobby.log) G.lobby.log.mesh.visible = camDist(G.lobby.log.mesh.position) < 9;   // tablica czytelna tylko z bliska (budżet rysowania lobby)
    } catch (e) { G.broken = true; }   // ślad nie może zatrzymać pętli poziomu
}
export function dispose() {
    if (!G) return;
    for (const t of G.terms) { const i = terminals.indexOf(t); if (i >= 0) terminals.splice(i, 1); }
    G = null;
}
// Dla testów
export const debugTreasure = () => G ? { id: G.id, bottle: G.lobby ? !!G.lobby.bottle : null, piece: G.piece ? !!G.piece.m : null, broken: !!G.broken } : null;
export const PIECE_SPOTS = T.CHAIN.map(c => ({ level: c.level, p: c.p.slice() }));
