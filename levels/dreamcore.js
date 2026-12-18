// ==========================================
// POZIOM: DREAM CORE. Opis i liczby: core/dreamlogic.js (czysta logika), modele: core/starmanmodel.js (Starman) i core/limbsmodel.js (potwór z zamienionymi kończynami).
// Łąka z pięcioma domami (drzwi otwierają się, gdy podejdziesz) i miły Starman, który wścieka się od dotykania, wpadania na niego i krzyku. W jednym domu (losowanym co rundę) są schody w dół:
// na ich końcu dziura, spadek na czarną platformę, schody w górę na arenę wielkości lobby z czarną trawą i oczami w suficie, gdzie goni Potwór. Po 20 s na arenie wyrasta tor 10 platform,
// ostatnia odsyła na łąkę i odblokowuje drzwi EXIT. Dwie strefy (łąka i podziemie) leżą daleko od siebie; światło przełącza się przy "spadku" (applyLighting).
// ==========================================
import { THREE, L, tex, addCrispBlock, addCollider, addInstancedBlocks, camera, lighting, applyLighting } from '../core/engine.js';
import * as T from '../core/textures.js';
import { LIGHT_PRESETS } from '../core/config.js';
import { levelReward, recordTime } from '../core/economy.js';
import { toast } from '../core/terminal.js';
import { setPlayerPosition, releaseAll, hands } from '../core/player.js';
import * as SFX from '../core/audio.js';
import { buzz } from '../core/haptics.js';
import { createGhost } from '../core/runkit.js';
import { ARRIVAL_FROM_DREAMCORE } from './levels.js';
import { buildDoor, cameraPanel, panelBg, drawInstructions, createJumpscare, introSeen } from '../core/levelkit.js';
import { setDread, heardVoice } from '../core/ambience.js';
import { buildStarman, eyeTexture } from '../core/starmanmodel.js';
import { buildLimbs } from '../core/limbsmodel.js';
import { discoverBeast } from '../core/bestiary.js';
import * as DL from '../core/dreamlogic.js';

const { MOVE, TIMES, SURFACE, HOUSE, ARENA, LIMBS, TRACK } = DL;
const REWARD_FIRST = 4200, REWARD_REPEAT = 420;
export const info = { id: 'dreamcore', name: 'Dream Core', spawn: [SURFACE.START.x, 1.0, SURFACE.START.z] };
let S = null;
const _v = new THREE.Vector3(), _d = new THREE.Object3D();

// Pomocnik: blok z kolizją przypięty do grupy strefy (addCrispBlock dodaje go do L.root, tu przenosimy), żeby chować całą strefę naraz
const crisp = (g, x, y, z, w, h, d, color, edge, t, o) => { const m = addCrispBlock(x, y, z, w, h, d, color, edge, t, o); g.add(m); return m; };
const boxOf = (g, b, color, edge, t) => crisp(g, (b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2, (b.z0 + b.z1) / 2, b.x1 - b.x0, b.y1 - b.y0, b.z1 - b.z0, color, edge, t);
function plane(g, r, y, mat, uvm) {   // płaski prostokąt (podłoga) z kafelkowaną teksturą (uvm = metry na kafel)
    const geo = new THREE.PlaneGeometry(r.x1 - r.x0, r.z1 - r.z0); geo.rotateX(-Math.PI / 2);
    const uv = geo.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * (r.x1 - r.x0) / uvm, uv.getY(i) * (r.z1 - r.z0) / uvm);
    const m = new THREE.Mesh(geo, mat); m.position.set((r.x0 + r.x1) / 2, y, (r.z0 + r.z1) / 2); m.receiveShadow = true; g.add(m); return m;
}
function grassTexture() {
    const c = T.makeCanvas(256, 256), x = c.getContext('2d'), R = T.mkRng(77);
    x.fillStyle = '#4e9a38'; x.fillRect(0, 0, 256, 256);
    const cols = ['#5db346', '#3d8a2e', '#6cc152', '#47922f', '#80cc5a'];
    for (let i = 0; i < 3200; i++) { x.fillStyle = cols[(R() * cols.length) | 0]; x.fillRect(R() * 256, R() * 256, 2, 3 + R() * 6); }
    const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; return t;
}

// ---------- ŁĄKA ----------
function buildSky() {
    const g = S.sky = new THREE.Group(); S.surf.add(g);
    const dome = new THREE.SphereGeometry(320, 24, 12), col = new Float32Array(dome.attributes.position.count * 3), c0 = new THREE.Color(0xc4e4ff), c1 = new THREE.Color(0x2f86e8), c = new THREE.Color();
    for (let i = 0; i < dome.attributes.position.count; i++) { c.copy(c0).lerp(c1, Math.pow(Math.max(0, dome.attributes.position.getY(i) / 320), 0.6)); col.set([c.r, c.g, c.b], i * 3); }
    dome.setAttribute('color', new THREE.BufferAttribute(col, 3));
    const sky = new THREE.Mesh(dome, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false, toneMapped: false })); sky.renderOrder = -10; sky.frustumCulled = false; g.add(sky);
    const sp = (size, op) => { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex.dot, color: 0xfff2b8, transparent: true, opacity: op, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, toneMapped: false })); s.scale.set(size, size, 1); s.position.set(0.4, 0.62, 0.26).normalize().multiplyScalar(300); g.add(s); return s; };
    sp(70, 1); sp(180, 0.35);
    // chmury: spłaszczone elipsoidy, wszystkie w jednej siatce (jedno wywołanie rysowania)
    const R = DL.rng(2468), blobs = [], base = new THREE.SphereGeometry(1, 9, 6);
    for (let i = 0; i < SURFACE.CLOUDS; i++) {
        const a = R() * 6.283, r = 70 + R() * 210, cx = Math.cos(a) * r, cz = Math.sin(a) * r, cy = 95 + R() * 55, n = 4 + ((R() * 3) | 0);
        for (let k = 0; k < n; k++) {
            const gg = base.clone(), s = new THREE.Vector3(14 + R() * 16, 5 + R() * 4, 10 + R() * 8);
            gg.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(cx + (k - n / 2) * 15 + R() * 6, cy + R() * 4, cz + R() * 12), new THREE.Quaternion(), s));
            const cc = new Float32Array(gg.attributes.position.count * 3); for (let j = 0; j < gg.attributes.position.count; j++) { const sh = 0.8 + 0.2 * Math.min(1, Math.max(0, (gg.attributes.position.getY(j) - cy) / 6 + 0.5)); cc.set([sh, sh, sh], j * 3); }
            gg.setAttribute('color', new THREE.BufferAttribute(cc, 3)); gg.deleteAttribute('uv'); blobs.push(gg.toNonIndexed());
        }
    }
    const merged = mergeBlobs(blobs); S.cloudGeo = merged;
    const clouds = new THREE.Mesh(merged, new THREE.MeshBasicMaterial({ vertexColors: true, fog: false, toneMapped: false })); clouds.frustumCulled = false; g.add(clouds); S.clouds = clouds;
}
function mergeBlobs(list) {   // scalanie bez importu: wspólny bufor pozycji i kolorów
    let n = 0; for (const g of list) n += g.attributes.position.count;
    const pos = new Float32Array(n * 3), col = new Float32Array(n * 3); let o = 0;
    for (const g of list) { pos.set(g.attributes.position.array, o * 3); col.set(g.attributes.color.array, o * 3); o += g.attributes.position.count; g.dispose(); }
    const m = new THREE.BufferGeometry(); m.setAttribute('position', new THREE.BufferAttribute(pos, 3)); m.setAttribute('color', new THREE.BufferAttribute(col, 3)); m.computeVertexNormals(); return m;
}
function buildGround() {
    const g = S.surf, gt = S.grassTex = grassTexture(), mat = new THREE.MeshStandardMaterial({ map: gt, roughness: 1, metalness: 0 }); S.mats.push(mat);
    const hole = S.cellar !== null ? DL.stairwell(DL.HOUSES[S.cellar]) : null;
    for (const r of DL.groundRects(SURFACE.HALF + 20, hole)) { plane(g, r, 0, mat, 7); addCollider(r.x0, -4, r.z0, r.x1, 0, r.z1); }
    // kępki trawy i drzewa: po jednym wywołaniu rysowania
    const R = DL.rng(9090), clear = (x, z, pad) => DL.HOUSES.some(h => DL.inRect(DL.houseRect(h, pad), x, z)) || Math.hypot(x - SURFACE.START.x, z - SURFACE.START.z) < 5 || Math.hypot(x - SURFACE.EXIT.x, z - SURFACE.EXIT.z) < 4;
    const tufts = [], tg = new THREE.ConeGeometry(0.05, 0.3, 4), tm = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1 }); S.mats.push(tm); S.geos.push(tg);
    for (let i = 0; i < 2400; i++) { const x = (R() - 0.5) * 2 * (SURFACE.HALF - 1), z = (R() - 0.5) * 2 * (SURFACE.HALF - 1); if (!clear(x, z, 0.6)) tufts.push([x, z, 0.7 + R() * 0.9]); }
    const im = new THREE.InstancedMesh(tg, tm, tufts.length), m4 = new THREE.Matrix4(), cc = new THREE.Color();
    tufts.forEach((t, i) => { m4.compose(new THREE.Vector3(t[0], 0.18 * t[2], t[1]), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), R() * 6), new THREE.Vector3(1, t[2], 1)); im.setMatrixAt(i, m4); im.setColorAt(i, cc.setHSL(0.27 + R() * 0.05, 0.6, 0.22 + R() * 0.12)); });
    im.frustumCulled = false; g.add(im);
    const trees = []; while (trees.length < 16) { const x = (R() - 0.5) * 2 * (SURFACE.HALF - 6), z = (R() - 0.5) * 2 * (SURFACE.HALF - 6); if (!clear(x, z, 6) && !trees.some(t => Math.hypot(t[0] - x, t[1] - z) < 9)) trees.push([x, z, 0.8 + R() * 0.6]); }
    const tr = new THREE.CylinderGeometry(0.22, 0.3, 2.6, 7), cr = new THREE.IcosahedronGeometry(1.7, 0); S.geos.push(tr, cr);
    const trm = new THREE.MeshStandardMaterial({ color: 0x6a4a2a, roughness: 1 }), crm = new THREE.MeshStandardMaterial({ color: 0x3f9a3c, roughness: 0.9, flatShading: true }); S.mats.push(trm, crm);
    const tI = new THREE.InstancedMesh(tr, trm, trees.length), cI = new THREE.InstancedMesh(cr, crm, trees.length);
    trees.forEach((t, i) => { const s = t[2]; m4.compose(new THREE.Vector3(t[0], 1.3 * s, t[1]), new THREE.Quaternion(), new THREE.Vector3(s, s, s)); tI.setMatrixAt(i, m4); m4.compose(new THREE.Vector3(t[0], 3.5 * s, t[1]), new THREE.Quaternion(), new THREE.Vector3(s, s * 0.9, s)); cI.setMatrixAt(i, m4); addCollider(t[0] - 0.3 * s, 0, t[1] - 0.3 * s, t[0] + 0.3 * s, 2.6 * s, t[1] + 0.3 * s); });
    for (const m of [tI, cI]) { m.frustumCulled = false; m.castShadow = true; g.add(m); }
}
function buildHouses() {
    const g = S.surf, props = [], floorMat = new THREE.MeshStandardMaterial({ map: tex.wood, color: 0xb08a5a, roughness: 0.8 }); S.mats.push(floorMat);
    S.houses = DL.HOUSES.map((h, hi) => {
        const cellar = hi === S.cellar;
        for (const b of DL.houseBoxes(h, false)) boxOf(g, b, b.k === 'roof' ? h.roof : h.wall, 0x1a1008, b.k === 'roof' ? tex.wall : tex.plaster);
        if (cellar) {   // schody i ściany studni: instancje (jedno wywołanie rysowania), reszta jak w pozostałych domach
            const sb = DL.houseBoxes(h, true).filter(b => b.k === 'step' || b.k === 'shaft');
            const im = addInstancedBlocks(sb.map(b => ({ x: (b.x0 + b.x1) / 2, y: (b.y0 + b.y1) / 2, z: (b.z0 + b.z1) / 2, w: b.x1 - b.x0, h: b.y1 - b.y0, d: b.z1 - b.z0, rotY: 0, color: b.k === 'step' ? 0x6a5a4a : 0x3a342e })), tex.wall); if (im) g.add(im);
        }
        for (const r of DL.rectsAround(DL.houseRect(h, -HOUSE.T), cellar ? DL.stairwell(h) : null)) plane(g, r, 0.02, floorMat, 3);
        const odd = h.face % 2 === 1, rw = (odd ? HOUSE.D : HOUSE.W) / 2 + 0.55, rd = (odd ? HOUSE.W : HOUSE.D) / 2 + 0.55;
        const cg = new THREE.ConeGeometry(1, 2.4, 4, 1); cg.rotateY(Math.PI / 4); S.geos.push(cg);
        const rm = new THREE.MeshStandardMaterial({ color: h.roof, roughness: 0.85, flatShading: true }); S.mats.push(rm);
        const roof = new THREE.Mesh(cg, rm); roof.scale.set(rw / 0.7071, 1, rd / 0.7071); roof.position.set(h.x, HOUSE.H + HOUSE.ROOF_T + 1.2, h.z); roof.castShadow = true; g.add(roof);
        props.push(...DL.houseProps(h));
        return buildDoorOf(h, hi);
    });
    const pim = addInstancedBlocks(props, tex.wood); if (pim) g.add(pim);
    S.homeLight = new THREE.PointLight(0xffe2b0, 14, 13, 1.8); S.homeLight.visible = false; g.add(S.homeLight);
    if (S.cellar !== null) { const w = DL.stairwell(DL.HOUSES[S.cellar]); S.shaftLight = new THREE.PointLight(0x6a8aff, 6, 9, 1.8); S.shaftLight.position.set((w.x0 + w.x1) / 2, -1.5, (w.z0 + w.z1) / 2); g.add(S.shaftLight); }
}
function buildDoorOf(h, hi) {
    const d = DL.doorOf(h), pivot = new THREE.Group(); pivot.position.set(d.hx, 0, d.hz); pivot.rotation.y = d.rotY; S.surf.add(pivot);
    const pg = new THREE.BoxGeometry(d.w, d.h, 0.09), pm = new THREE.MeshStandardMaterial({ map: tex.wood, color: h.door, roughness: 0.7 }), kg = new THREE.SphereGeometry(0.06, 8, 6), km = new THREE.MeshStandardMaterial({ color: 0xd8b040, metalness: 0.8, roughness: 0.3 });
    S.geos.push(pg, kg); S.mats.push(pm, km);
    const panel = new THREE.Mesh(pg, pm); panel.position.set(d.w / 2, d.h / 2, 0); panel.castShadow = true; pivot.add(panel);
    const knob = new THREE.Mesh(kg, km); knob.position.set(d.w - 0.18, 1.1, 0.07); pivot.add(knob);
    const a = DL.toWorld(h, -HOUSE.DOOR_W / 2, HOUSE.D / 2 - HOUSE.T), b = DL.toWorld(h, HOUSE.DOOR_W / 2, HOUSE.D / 2);
    addCollider(Math.min(a[0], b[0]), 0, Math.min(a[1], b[1]), Math.max(a[0], b[0]), d.h, Math.max(a[1], b[1]));
    return { h: h, i: hi, pivot: pivot, angle: 0, ob: L.obstacles[L.obstacles.length - 1], solid: true, near: false };
}
function updateDoors(dt, p) {
    for (const o of S.houses) {
        const d = DL.doorOf(o.h), dist = Math.hypot(p.x - d.cx, p.z - d.cz), near = dist < (o.near ? DL.DOOR.CLOSE_R : DL.DOOR.OPEN_R) && p.y < HOUSE.H + 1;
        if (near && !o.near) { SFX.creak && SFX.creak(0.5, { x: d.hx, y: 1.2, z: d.hz }); }
        o.near = near; o.angle = DL.doorStep(o.angle, near, dt); o.pivot.rotation.y = d.rotY + o.angle;
        const pass = DL.doorPassable(o.angle);
        if (pass && o.solid) { const k = L.obstacles.indexOf(o.ob); if (k >= 0) L.obstacles.splice(k, 1); o.solid = false; }
        else if (!pass && !o.solid) { L.obstacles.push(o.ob); o.solid = true; }
    }
}
function buildExit() {
    const e = SURFACE.EXIT, door = buildDoor({ x: e.x, z: e.z, rotY: Math.PI, label: 'EXIT', color: '#9affb0', glow: 0x60ff90, wood: 0x4a5a4a, light: false,
        portal: { target: 'levels', spawn: ARRIVAL_FROM_DREAMCORE, onEnter: () => toast('Back to the levels'), cond: () => !!(S && S.exitOpen), deny: 'The exit is locked. Find the way down first.' } });
    S.surf.add(door.group);
    const lg = new THREE.PlaneGeometry(1.3, 2.3), lm = new THREE.MeshBasicMaterial({ color: 0xff3030, transparent: true, opacity: 0.45, side: THREE.DoubleSide, toneMapped: false }); S.geos.push(lg); S.mats.push(lm);
    S.exitLock = new THREE.Mesh(lg, lm); S.exitLock.position.set(0, 1.15, 0.22); door.group.add(S.exitLock);
    for (const s of [-1, 1]) addCollider(e.x + s * 0.9 - 0.12, 0, e.z - 0.2, e.x + s * 0.9 + 0.12, 2.5, e.z + 0.3);
}

// ---------- PODZIEMIE ----------
function buildUnderground() {
    const g = S.ug = new THREE.Group(); L.root.add(g); g.visible = false;
    const dark = 0x0b0b0e, edge = 0x587078, A = DL.PLAT_A;
    crisp(g, A.x, -0.5, A.z, A.w, 1, A.d, dark, edge);
    const sb = DL.ascentSteps(), sim = addInstancedBlocks(sb.map(s => ({ x: (s.x0 + s.x1) / 2, y: (s.y0 + s.y1) / 2, z: (s.z0 + s.z1) / 2, w: s.x1 - s.x0, h: s.y1 - s.y0, d: s.z1 - s.z0, rotY: 0, color: 0x1a1c22 })), tex.wall); if (sim) g.add(sim);
    crisp(g, ARENA.x, ARENA.top - 0.5, ARENA.z, ARENA.w, 1, ARENA.d, 0x060608, edge);
    const cy = DL.ceilingY(), zc = (DL.UG_BOUNDS().minZ + DL.UG_BOUNDS().maxZ) / 2, zl = DL.UG_BOUNDS().maxZ - DL.UG_BOUNDS().minZ;
    const cg = new THREE.PlaneGeometry(40, zl); cg.rotateX(Math.PI / 2); const cm = new THREE.MeshBasicMaterial({ color: 0x020202 }); S.geos.push(cg); S.mats.push(cm);
    const ceil = new THREE.Mesh(cg, cm); ceil.position.set(DL.UG.X, cy, zc); g.add(ceil);
    // kolumny: od areny po sufit
    const ph = cy - ARENA.top, pg = new THREE.CylinderGeometry(1.2, 1.35, ph, 10), pm = new THREE.MeshStandardMaterial({ color: 0x15161a, roughness: 0.9 }); S.geos.push(pg); S.mats.push(pm);
    for (const p of DL.PILLARS) { const m = new THREE.Mesh(pg, pm); m.position.set(p.x, ARENA.top + ph / 2, p.z); g.add(m); addCollider(p.x - 1.2, ARENA.top, p.z - 1.2, p.x + 1.2, cy, p.z + 1.2); }
    // czarna trawa
    const bg = new THREE.ConeGeometry(0.07, 1, 4), bm = new THREE.MeshStandardMaterial({ color: 0x050706, roughness: 0.6, metalness: 0.2 }); S.geos.push(bg); S.mats.push(bm);
    const gr = DL.blackGrass(1357, 900), bim = new THREE.InstancedMesh(bg, bm, gr.length), m4 = new THREE.Matrix4();
    gr.forEach((b, i) => { m4.compose(new THREE.Vector3(b.x, ARENA.top + b.h / 2, b.z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), b.rot), new THREE.Vector3(1, b.h, 1)); bim.setMatrixAt(i, m4); });
    bim.frustumCulled = false; g.add(bim);
    // sufit pełen oczu: jedna instancja na oko, obracane w stronę gracza partiami
    S.eyeTex = eyeTexture('#8a1a1a'); const eg = new THREE.SphereGeometry(1, 14, 10), em = new THREE.MeshBasicMaterial({ map: S.eyeTex, color: 0xe0e0e0 }); S.geos.push(eg); S.mats.push(em);
    S.eyeList = DL.ceilingEyes(8642, 230); S.eyes = new THREE.InstancedMesh(eg, em, S.eyeList.length); S.eyes.frustumCulled = false; S.eyeI = 0;
    S.eyeList.forEach((e, i) => placeEye(i, DL.UG.X, 0, e.z)); g.add(S.eyes);
    // tor platform (wyrasta po 20 s) i światło lądowiska
    S.track = DL.trackPlatforms().map(p => ({ p: p, mesh: null })); S.trackShown = 0; S.trackT = 0;
    const lamp = new THREE.PointLight(0x6a8aa8, 5, 12, 1.8); lamp.position.set(A.x, 3, A.z); g.add(lamp);
    S.limbs = { m: buildLimbs(), pos: { x: 0, z: 0, h: 0 }, active: false, stepT: 0 }; S.limbs.m.group.visible = false; g.add(S.limbs.m.group);
}
function placeEye(i, tx, ty, tz) {
    const e = S.eyeList[i]; _d.position.set(e.x, DL.ceilingY() - e.r * 0.5, e.z); _d.scale.setScalar(e.r); _d.lookAt(tx, ty, tz); _d.updateMatrix(); S.eyes.setMatrixAt(i, _d.matrix); S.eyes.instanceMatrix.needsUpdate = true;
}
function growTrack(dt) {
    S.trackT += dt;
    while (S.trackShown < TRACK.N && S.trackT >= TIMES.TRACK_STEP * (S.trackShown + 1) - TIMES.TRACK_STEP) {
        const t = S.track[S.trackShown], p = t.p; S.trackShown++;
        t.mesh = crisp(S.ug, p.x, p.y - TRACK.thick / 2, p.z, p.w, TRACK.thick, p.d, p.last ? 0x103840 : 0x0c0c10, p.last ? 0x70ffff : 0x587078); t.mesh.userData.rise = 2.2;
        SFX.stinger && SFX.stinger({ x: p.x, y: p.y, z: p.z }); buzz('both', 0.3, 80);
        if (p.last) buildPad(p);
    }
    for (const t of S.track) if (t.mesh && t.mesh.userData.rise > 0) { t.mesh.userData.rise = Math.max(0, t.mesh.userData.rise - dt * 4); t.mesh.position.y = t.p.y - TRACK.thick / 2 - t.mesh.userData.rise; }
}
function buildPad(p) {
    const g = S.ug, dg = new THREE.CylinderGeometry(1.5, 1.5, 0.08, 24), dm = new THREE.MeshBasicMaterial({ color: 0x9fffff, toneMapped: false }), bg = new THREE.CylinderGeometry(1.2, 1.2, 7, 20, 1, true), bm = new THREE.MeshBasicMaterial({ color: 0x70ffff, transparent: true, opacity: 0.25, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false });
    S.geos.push(dg, bg); S.mats.push(dm, bm);
    const d = new THREE.Mesh(dg, dm); d.position.set(p.x, p.y + 0.05, p.z); g.add(d); const b = new THREE.Mesh(bg, bm); b.position.set(p.x, p.y + 3.5, p.z); g.add(b); S.padBeam = b;
    const l = new THREE.PointLight(0x9fffff, 12, 16, 1.8); l.position.set(p.x, p.y + 2, p.z); g.add(l);
    toast('A light appeared above the last platform. Climb!', '#9fffff');
}

// ---------- BUDOWA ----------
export function build() {
    L.spawn = info.spawn.slice(); L.floorY = -90;
    L.bounds = surfaceBounds(); L.moveScale = MOVE.SCALE;   // ruch jak w lobby: bez limitów prędkości i dodatkowej grawitacji (domyślne L.maxUp i L.maxSpeedXZ z clearLevel)
    S = { seed: (Math.random() * 2147483647) | 0, cellar: null, phase: 'surface', clock: 0, runT: 0, introT: TIMES.INTRO, hudT: 0, leaving: false, won: false, exitOpen: false, caughtT: -1, chaseT: 0,
        mats: [], geos: [], tex: [], fade: null, anger: 0, seen: 0 };
    S.cellar = DL.pickCellar(S.seed);
    S.surf = new THREE.Group(); L.root.add(S.surf);
    buildSky(); buildGround(); buildHouses(); buildExit(); buildUnderground();
    const st = S.star = { m: buildStarman(), pos: { x: DL.WAYPOINTS[0][0], z: DL.WAYPOINTS[0][1], h: 0 }, mood: DL.newMood(), wp: 1, wait: 2, stuck: 0, last: { x: 0, z: 0 }, wave: false, spd: 0 };
    S.surf.add(st.m.group);
    S.ghost = createGhost('dreamcore');
    S.scare = createJumpscare({ seed: 5151, variant: 'warden' });
    const vg = new THREE.PlaneGeometry(3, 3), vm = new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0, depthTest: false, depthWrite: false, toneMapped: false }); S.geos.push(vg); S.mats.push(vm);
    S.veil = new THREE.Mesh(vg, vm); S.veil.position.set(0, 0, -0.35); S.veil.renderOrder = 999; S.veil.visible = false; camera.add(S.veil);
    S.hud = cameraPanel(1024, 200, 0.42, 0.082, 0.2, -0.75, 990);
    S.intro = cameraPanel(1280, 820, 1.0, 0.64, -0.04, -1.05, 995); S.intro.last = -1;
    setDread(() => activeMonsters(), { hide: (on) => { S.star.m.group.visible = !on || S.phase === 'dark'; if (S.limbs) S.limbs.m.group.visible = !on && S.limbs.active; }, apparitions: false });
}
const surfaceBounds = () => ({ minX: -SURFACE.HALF + 2, maxX: SURFACE.HALF - 2, minZ: -SURFACE.HALF + 2, maxZ: SURFACE.HALF - 2, maxY: 60 });
function activeMonsters() {
    const out = [];
    if (S.phase === 'dark' && S.limbs.active) out.push(new THREE.Vector3(S.limbs.pos.x, DL.ARENA.top + 1.5, S.limbs.pos.z));
    else if (S.phase !== 'dark' && S.star.mood.angry) out.push(new THREE.Vector3(S.star.pos.x, 1.5, S.star.pos.z));
    return out;
}

// ---------- PRZEBIEG ----------
function fadeTo(to, dur, cb) { S.fade = { from: S.veil.material.opacity, to: to, t: 0, dur: dur, cb: cb }; S.veil.visible = true; }
function updateFade(dt) {
    const f = S.fade; if (!f) return;
    f.t += dt; const k = Math.min(1, f.t / f.dur); S.veil.material.opacity = f.from + (f.to - f.from) * k;
    if (k >= 1) { S.fade = null; if (f.to === 0) S.veil.visible = false; if (f.cb) f.cb(); }
}
function startFall() {
    S.phase = 'falling'; releaseAll(); SFX.stinger && SFX.stinger({ x: 0, y: 0, z: 0 }); toast('The floor is gone...', '#9aa0ff');
    fadeTo(1, 0.5, () => {
        S.surf.visible = false; S.ug.visible = true; applyLighting(LIGHT_PRESETS.dreamdark); L.bounds = DL.UG_BOUNDS();
        const f = DL.FALL_TO(); setPlayerPosition(f.x, f.y, f.z); S.phase = 'fall'; S.fallT = 0;
        fadeTo(0, 1.4);
    });
}
function land() {
    S.phase = 'dark'; S.chaseT = 0; toast('The only way is up. Use your head lamp.', '#ffd27a'); SFX.thud && SFX.thud({ x: DL.PLAT_A.x, y: 0, z: DL.PLAT_A.z }); buzz('both', 0.9, 200);
}
function activateLimbs(p) {
    const s = DL.limbsStart(p.x, p.z), m = S.limbs; m.pos.x = s.x; m.pos.z = s.z; m.pos.h = Math.PI; m.active = true; m.m.group.visible = true; discoverBeast('limbs');
    toast('Something is crawling toward you. RUN around the pillars!', '#ff4a2a'); SFX.growl && SFX.growl({ x: s.x, y: ARENA.top + 1.5, z: s.z });
}
function caught(kind) {
    if (S.caughtT >= 0) return;
    S.caughtT = 0; S.caughtKind = kind; S.scare.trigger(); releaseAll(); buzz('both', 1, 400);
    toast(kind === 'star' ? 'The Starman caught you...' : 'It caught you. You wake up in the dark...', '#e0533f');
}
function winRun() {
    if (S.won) return; S.won = true; S.phase = 'won'; S.limbs.active = false; S.limbs.m.group.visible = false;
    fadeTo(1, 0.6, () => {
        S.ug.visible = false; S.surf.visible = true; applyLighting(LIGHT_PRESETS.dreamcore); L.bounds = surfaceBounds();
        const s = SURFACE.START; setPlayerPosition(s.x, 1.0, s.z);
        S.exitOpen = true; S.exitLock.visible = false; S.star.mood.a = 0; S.star.mood.angry = false; S.star.m.setMood(false);
        const w = DL.stairwell(DL.HOUSES[S.cellar]); addCollider(w.x0, -4.4, w.z0, w.x1, -3.6, w.z1);   // dziura w piwnicy zaklejona: nie ma już drogi w dół
        fadeTo(0, 1.2);
        toast('You woke up. The EXIT is open!', '#9affb0'); SFX.bell && SFX.bell();
        levelReward('dreamcore', REWARD_FIRST, REWARD_REPEAT, 'escaping the dream');
        S.ghost.finish(recordTime('dreamcore', S.runT), S.runT);
    });
}
function handNear(st) {
    for (const h of [hands.L, hands.R]) { if (!h) continue; h.getWorldPosition(_v); if (Math.hypot(_v.x - st.pos.x, _v.z - st.pos.z) < DL.ANGER.POKE_R && _v.y > 0.1 && _v.y < 2.8) return true; }
    return false;
}
function updateStar(dt, p) {
    const st = S.star, m = st.mood, d = Math.hypot(p.x - st.pos.x, p.z - st.pos.z), hidden = DL.insideHouse(p.x, p.z) >= 0 && p.y < HOUSE.H, was = m.angry, a0 = m.a;
    if (!S.won) {
        DL.moodStep(m, dt, { d: d, poke: handNear(st), loud: d < DL.ANGER.SHOUT_R && heardVoice(d, 1), hidden: hidden });
        if (!was && m.angry) { toast('The Starman is furious! RUN, or hide in a house.', '#ff4a2a'); SFX.growl && SFX.growl({ x: st.pos.x, y: 1.8, z: st.pos.z }); buzz('both', 0.8, 300); }
        else if (was && !m.angry) toast('The Starman calmed down.', '#7fc47f');
        else if (!was && m.a > a0 && a0 < 0.3 && m.a < 1) toast('The Starman frowns. Better leave him alone...', '#ffb454');
    }
    S.anger = m.a; st.m.setMood(m.angry);
    let tx = st.pos.x, tz = st.pos.z, spd = 0; st.wave = false;
    if (m.angry) { tx = p.x; tz = p.z; spd = DL.STARMAN.SPEED_RUN; }
    else if (d < DL.ANGER.LOOK_R) { tx = p.x; tz = p.z; st.wave = d > 2.5; if (d > 3) spd = 0; }
    else {
        const w = DL.WAYPOINTS[st.wp]; tx = w[0]; tz = w[1]; spd = DL.STARMAN.SPEED_WALK;
        if (st.wait > 0) { st.wait -= dt; spd = 0; }
        else if (Math.hypot(tx - st.pos.x, tz - st.pos.z) < 1.6 || st.stuck > 3) { st.wp = (st.wp + 1) % DL.WAYPOINTS.length; st.wait = 1 + Math.random() * 2; st.stuck = 0; }
        else { st.stuck = Math.hypot(st.pos.x - st.last.x, st.pos.z - st.last.z) < spd * dt * 0.3 ? st.stuck + dt : 0; }
    }
    st.last.x = st.pos.x; st.last.z = st.pos.z;
    DL.walkStep(st.pos, tx, tz, spd, dt);
    st.spd = spd;
    st.m.group.position.set(st.pos.x, 0, st.pos.z); st.m.group.rotation.y = st.pos.h;
    if (st.m.update(dt, spd, { wave: st.wave, look: { x: p.x, y: p.y + 1.2, z: p.z } })) SFX.step(0.4, { x: st.pos.x, y: 0.1, z: st.pos.z });
    if (m.angry && d < DL.STARMAN.CATCH_R && Math.abs(p.y - DL.BODY_Y) < 2.2) caught('star');
    if (m.angry && d < 14) SFX.heartbeat(Math.max(0, 1 - d / 14) * 0.9);
}
function updateDark(dt, t, p, ctx) {
    if (p.y < DL.ABYSS_Y) { respawnA(); return; }
    const m = S.limbs;
    if (!m.active && S.caughtT < 0 && DL.onArena(p.x, p.y, p.z)) activateLimbs(p);
    const on = m.active && S.caughtT < 0 && DL.onArena(p.x, p.y, p.z);
    S.chaseT = DL.chaseTimer(S.chaseT, dt, on);
    if (DL.trackReady(S.chaseT) || S.trackShown > 0) growTrack(dt);
    if (m.active) {
        if (S.caughtT < 0) DL.chaseStep(m.pos, p.x, p.z, dt, DL.PILLARS, DL.arenaBox());
        m.m.group.position.set(m.pos.x, ARENA.top, m.pos.z); m.m.group.rotation.y = m.pos.h;
        if (m.m.update(dt, S.caughtT < 0 ? LIMBS.SPEED : 0)) SFX.step(0.8, { x: m.pos.x, y: ARENA.top + 0.1, z: m.pos.z });
        const d = Math.hypot(p.x - m.pos.x, p.z - m.pos.z);
        if (S.caughtT < 0 && DL.caught(m.pos, p.x, p.y, p.z, ARENA.top + DL.BODY_Y)) caught('limbs');
        if (d < 16) SFX.heartbeat(Math.max(0, 1 - d / 16) * 0.9);
    }
    // oczy w suficie wodzą za graczem (partiami, żeby nie przeliczać wszystkich w jednej klatce)
    for (let k = 0; k < 24; k++) { S.eyeI = (S.eyeI + 1) % S.eyeList.length; placeEye(S.eyeI, p.x, p.y + 1.2, p.z); }
    if (S.padBeam) S.padBeam.rotation.y = t * 0.8;
    if (S.trackShown >= TRACK.N && DL.onPad(p.x, p.y, p.z) && S.caughtT < 0) winRun();
}
function respawnA() {
    const a = DL.SPAWN_A(); setPlayerPosition(a.x, a.y, a.z); S.limbs.active = false; S.limbs.m.group.visible = false; S.chaseT = 0; S.caughtT = -1;
}
const INTRO = [
    'A lovely sunny day. Five houses, a friendly man with a star for a head.',
    'Do not poke him, bump into him or shout at him. If he gets angry, run or hide inside a house.',
    'Only one house has a cellar, and it changes every round. Doors open when you walk up to them.',
    'Down there the way is up. Something fast lives in the dark: run around the pillars.'
];
export function update(dt, t, ctx) {
    if (!S || S.leaving) return;
    S.clock += dt; const p = ctx.body.position;
    S.scare.update(dt); updateFade(dt);
    if (S.introSkip === undefined) { S.introSkip = introSeen('dreamcore'); if (S.introSkip) S.introT = Math.min(S.introT, 3); }
    if (S.introT > 0) {
        S.introT -= dt; const sec = Math.max(0, Math.ceil(S.introT));
        if (sec !== S.intro.last) { S.intro.last = sec; drawInstructions(S.intro, 'Dream Core', INTRO, 'Wake up in ' + sec + ' s', { bg: 'rgba(16,40,70,0.92)', border: '#7fc4ff', title: '#fff6d0', text: '#e4f0ff', footer: '#ffd27a', size: 28 }); }
        S.intro.mesh.visible = S.introT > 0 && !S.introSkip;
    }
    if (S.introT <= 0 && !S.won) S.runT += dt;
    S.ghost.tick(dt, p, S.introT <= 0 && !S.won && S.caughtT < 0);
    // niebo i słońce podążają za graczem (cień słońca też, bo jego obszar jest mały)
    if (S.surf.visible) {
        camera.getWorldPosition(_v); S.sky.position.set(_v.x, 0, _v.z); S.clouds.rotation.y = t * 0.004;
        const sun = lighting.sun; sun.position.set(p.x + 38, 70, p.z + 24); sun.target.position.set(p.x, 0, p.z); sun.target.updateMatrixWorld();
        updateDoors(dt, p);
        const hi = DL.insideHouse(p.x, p.z);
        S.homeLight.visible = hi >= 0 && p.y < HOUSE.H; if (S.homeLight.visible) S.homeLight.position.set(DL.HOUSES[hi].x, 2.6, DL.HOUSES[hi].z);
        if (S.shaftLight) S.shaftLight.intensity = 6 * (0.85 + 0.15 * Math.sin(t * 9) * Math.sin(t * 3.1));
    }
    if (S.caughtT >= 0) {
        S.caughtT += dt;
        if (S.caughtT > 1.6) { if (S.caughtKind === 'star') { S.leaving = true; ctx.goto('dreamcore'); return; } respawnA(); toast('Back on the black platform. Climb again!', '#7fc47f'); }
        else { animateOnly(dt, p); return; }
    }
    if (S.phase === 'surface' || S.phase === 'won') {
        updateStar(dt, p);
        if (S.phase === 'surface' && DL.fellIn(DL.HOUSES[S.cellar], p.x, p.y, p.z)) startFall();
    } else if (S.phase === 'fall') {
        S.fallT += dt; if (DL.landed(p.y) && S.fallT > 0.6) land();
    } else if (S.phase === 'dark') updateDark(dt, t, p, ctx);
    S.hudT -= dt; if (S.hudT <= 0) { S.hudT = 0.15; drawHud(); }
}
function animateOnly(dt, p) { if (S.phase === 'dark' && S.limbs.active) S.limbs.m.update(dt, 0); else S.star.m.update(dt, 0, { look: { x: p.x, y: p.y + 1.2, z: p.z } }); }
const fmt = (s) => { s = Math.max(0, Math.floor(s)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
function drawHud() {
    const x = S.hud.ctx; panelBg(S.hud, 'rgba(10,24,44,0.72)'); x.textBaseline = 'middle'; x.textAlign = 'left';
    x.font = 'bold 78px "Courier New", monospace'; x.fillStyle = '#e8f4ff'; x.fillText(fmt(S.runT), 30, 74);
    let line1 = 'Dream Core', msg = 'Find the house with the cellar.', col = '#e4f0ff';
    if (S.phase === 'dark') {
        if (S.trackShown >= TRACK.N) { line1 = 'The light!'; msg = 'Climb to the light!'; col = '#9fffff'; }
        else if (S.limbs.active) { const left = Math.max(0, Math.ceil(TIMES.CHASE - S.chaseT)); line1 = 'Survive ' + left + ' s'; msg = S.trackShown ? 'The way up is growing!' : 'Keep a pillar between you.'; col = '#ff8a6a'; }
        else { line1 = 'The dark'; msg = 'The way is up. Climb the stairs.'; }
    } else if (S.phase === 'fall' || S.phase === 'falling') { line1 = 'Falling'; msg = '...'; }
    else if (S.exitOpen) { line1 = 'Awake'; msg = 'The EXIT is open.'; col = '#9affb0'; }
    else if (S.star.mood.angry) { line1 = 'ANGRY'; msg = 'RUN, or hide in a house!'; col = '#ff4a2a'; }
    x.font = 'bold 30px "Courier New", monospace'; x.fillStyle = '#ffd27a'; x.fillText(line1, 330, 30);
    x.font = 'bold 24px "Courier New", monospace'; x.fillStyle = col; x.fillText(msg, 330, 76);
    if (S.phase !== 'dark' && !S.exitOpen) { x.fillStyle = '#1a2a40'; x.fillRect(330, 120, 300, 22); x.fillStyle = S.anger > 0.66 ? '#ff4a2a' : '#ffb454'; x.fillRect(330, 120, 300 * Math.min(1, S.anger), 22); x.font = 'bold 20px "Courier New", monospace'; x.fillStyle = '#e4f0ff'; x.fillText('Starman mood', 645, 132); }
    S.hud.update();
}
export const testState = () => S;   // dla testów: dostęp do stanu poziomu
export function dispose() {
    L.maxUp = 99; L.maxSpeedXZ = 0; L.moveScale = 1;
    const sun = lighting.sun; sun.target.position.set(0, 0, 0); sun.target.updateMatrixWorld();
    if (S) {
        S.ghost.dispose(); S.hud.dispose(); S.intro.dispose(); S.scare.dispose(); camera.remove(S.veil);
        S.star.m.dispose(); S.limbs.m.dispose();
        for (const g of S.geos) g.dispose(); for (const m of S.mats) m.dispose(); if (S.grassTex) S.grassTex.dispose(); if (S.eyeTex) S.eyeTex.dispose(); if (S.cloudGeo) S.cloudGeo.dispose();
    }
    S = null;
}
