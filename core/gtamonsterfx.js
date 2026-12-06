// ==========================================
// SCARY GTA: POTWORY ULICZNE I BOSSOWIE (3D; reguły w czystym core/gtamonsters.js). Modele proceduralne (bez plików): dla każdego potwora JEDNA scalona siatka z kolorami w wierzchołkach
// (korpus) i jedna mała siatka świecących oczu, czyli 2 wywołania rysowania na potwora; do tego wspólnie JEDNA siatka instancjonowana znaczników ataku (telegraf na ziemi) i JEDNA pasków zdrowia.
// Najwyżej 4 potwory naraz (2 bossy + stalker + łowca nagród): razem najwyżej 10 wywołań rysowania. Dalej niż VIS metrów od kamery potwór jest ukryty (kulowanie dystansem).
// W VR nic nie rusza kamerą: bossa zdradza tylko pochylenie sylwetki i czerwony znacznik na ziemi, który rośnie przez 1,2 s przed ciosem.
// Wszystko co klatkę dostaje listę widoków (u hosta jego stan, u gościa migawka po cleanBoss) i płynnie je dogania. Tylko wizualne i lokalne.
// ==========================================
import { THREE, L, camera } from './engine.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import * as M from './gtamonsters.js';

const VIS = 140;
const paint = (g, c) => { const n = g.attributes.position.count, a = new Float32Array(n * 3), col = new THREE.Color(c); for (let i = 0; i < n; i++) { a[i * 3] = col.r; a[i * 3 + 1] = col.g; a[i * 3 + 2] = col.b; } g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g; };
const box = (w, h, d, x, y, z, c, rx, rz) => { const g = new THREE.BoxGeometry(w, h, d); if (rx) g.rotateX(rx); if (rz) g.rotateZ(rz); return paint(g.translate(x, y, z), c); };
const cyl = (r0, r1, h, x, y, z, c, seg) => paint(new THREE.CylinderGeometry(r1, r0, h, seg || 10).translate(x, y, z), c);
const cone = (r, h, x, y, z, c, rx, rz) => { const g = new THREE.ConeGeometry(r, h, 8); if (rx) g.rotateX(rx); if (rz) g.rotateZ(rz); return paint(g.translate(x, y, z), c); };
const ball = (r, x, y, z, c, sx, sy, sz) => paint(new THREE.SphereGeometry(r, 12, 9).scale(sx || 1, sy || 1, sz || 1).translate(x, y, z), c);
const ring = (r, t, x, y, z, c) => paint(new THREE.TorusGeometry(r, t, 6, 18).rotateX(Math.PI / 2).translate(x, y, z), c);
const merge = (parts) => { const g = mergeGeometries(parts); for (const p of parts) p.dispose(); return g; };

// Modele (przód = +Z, stopy na y = 0). Zwracają { body, eyes } (geometrie)
const MODELS = {
    stalker() {   // chudy i wysoki (2,6 m): długie kończyny, blada głowa bez twarzy, wąskie białe oczy
        const dk = 0x15131a, pale = 0xb4b0ac, p = [];
        for (const s of [-1, 1]) { p.push(box(0.1, 1.25, 0.1, s * 0.13, 0.62, 0, dk)); p.push(box(0.09, 1.45, 0.08, s * 0.27, 1.35, 0.02, dk, 0, s * 0.06)); p.push(box(0.12, 0.2, 0.05, s * 0.3, 0.55, 0.04, pale)); for (let k = 0; k < 3; k++) p.push(cone(0.012, 0.18, s * 0.3 + (k - 1) * 0.035, 0.38, 0.05, 0x222222, Math.PI)); }
        p.push(box(0.34, 0.95, 0.2, 0, 1.7, 0, dk)); p.push(box(0.07, 0.35, 0.07, 0, 2.28, 0, pale)); p.push(box(0.2, 0.34, 0.2, 0, 2.5, 0, pale));
        for (let i = 0; i < 5; i++) p.push(box(0.3, 0.025, 0.02, 0, 1.4 + i * 0.17, 0.105, 0x3a3640));   // żebra
        return { body: merge(p), eyes: merge([box(0.07, 0.018, 0.01, -0.055, 2.54, 0.102, 0xffffff), box(0.07, 0.018, 0.01, 0.055, 2.54, 0.102, 0xffffff)]) };
    },
    collector() {   // 3,8 m: płaszcz, worek na plecach pełen "zbiorów", maska z kości, kapelusz, hak w prawej ręce
        const coat = 0x2a1c14, coat2 = 0x3a281a, bone = 0xcfc6b0, p = [];
        for (const s of [-1, 1]) p.push(box(0.4, 1.4, 0.4, s * 0.3, 0.7, 0, coat));
        p.push(box(1.15, 1.3, 0.75, 0, 1.75, 0, coat2)); p.push(box(1.45, 1.0, 0.85, 0, 2.7, 0.05, coat)); p.push(box(1.6, 0.18, 0.95, 0, 3.22, 0.05, coat2));
        p.push(ball(0.78, 0, 2.55, -0.78, 0x4a3420, 1, 1.05, 0.9));   // worek
        for (let i = 0; i < 6; i++) { const a = i * 1.05; p.push(box(0.09, 0.5, 0.09, Math.sin(a) * 0.4, 3.0 + (i % 3) * 0.1, -0.85 - Math.cos(a) * 0.3, bone, 0.5 + i * 0.3, 0.4 - i * 0.2)); }   // kości wystające z worka
        p.push(box(0.4, 1.7, 0.4, -0.95, 2.25, 0.05, coat2)); p.push(box(0.4, 0.4, 0.4, -0.95, 1.25, 0.05, bone));
        p.push(box(0.36, 1.6, 0.36, 0.95, 2.6, 0.3, coat2, -0.5)); p.push(cyl(0.05, 0.05, 0.9, 0.95, 3.45, 0.75, 0x6a6a72, 6)); p.push(cone(0.09, 0.5, 0.95, 3.1, 0.75, 0x8a8a92, 0.0, Math.PI)); p.push(ring(0.22, 0.04, 0.95, 3.95, 0.75, 0x8a8a92));   // hak
        p.push(box(0.58, 0.64, 0.56, 0, 3.55, 0.1, bone)); p.push(cyl(0.55, 0.55, 0.06, 0, 3.9, 0.1, 0x14100c, 14)); p.push(cyl(0.3, 0.3, 0.42, 0, 4.1, 0.1, 0x14100c, 12));
        for (let i = 0; i < 7; i++) p.push(box(0.1, 0.12, 0.08, -0.55 + i * 0.18, 1.95, 0.4, i % 2 ? bone : 0x8a2a20));   // trofea przy pasie
        p.push(box(1.2, 0.08, 0.8, 0, 1.2, 0.02, 0x14100c));
        return { body: merge(p), eyes: merge([box(0.14, 0.07, 0.02, -0.14, 3.6, 0.385, 0xff8a1a), box(0.14, 0.07, 0.02, 0.14, 3.6, 0.385, 0xff8a1a), box(0.3, 0.05, 0.02, 0, 3.4, 0.385, 0xc04010)]) };
    },
    hunter() {   // 2,4 m: chudy łowca w długim płaszczu i kapeluszu z szerokim rondem, listy gończe przypięte do płaszcza, czerwone ślepia
        const coat = 0x2a2a30, coat2 = 0x3a3a42, paper = 0xd8cfae, p = [];
        for (const s of [-1, 1]) p.push(box(0.16, 1.1, 0.18, s * 0.14, 0.55, 0, 0x16161a));
        p.push(box(0.62, 1.35, 0.34, 0, 1.5, 0, coat)); p.push(box(0.5, 0.5, 0.3, 0, 0.75, 0, coat2));
        for (const s of [-1, 1]) p.push(box(0.14, 1.15, 0.14, s * 0.4, 1.55, 0.08, coat2, -0.25));
        for (let i = 0; i < 4; i++) p.push(box(0.16, 0.2, 0.01, -0.18 + (i % 2) * 0.36, 1.2 + Math.floor(i / 2) * 0.3, 0.18, paper));   // listy gończe
        p.push(box(0.26, 0.3, 0.26, 0, 2.35, 0, 0xb8b0a0)); p.push(cyl(0.5, 0.5, 0.05, 0, 2.52, 0, 0x14100c, 14)); p.push(cyl(0.2, 0.2, 0.28, 0, 2.68, 0, 0x14100c, 12));
        p.push(cyl(0.03, 0.03, 0.9, 0.52, 1.0, 0.25, 0x6a6a72, 6));   // strzelba w ręce
        return { body: merge(p), eyes: merge([box(0.05, 0.035, 0.01, -0.07, 2.37, 0.135, 0xff2020), box(0.05, 0.035, 0.01, 0.07, 2.37, 0.135, 0xff2020)]) };
    },
    warden() {   // 3,8 m: wysoka postać w płaszczu przeciwdeszczowym z kapturem, łańcuchy, kotwica i latarnia
        const robe = 0x1c3028, rust = 0x5a4a30, p = [];
        p.push(cyl(0.95, 0.5, 2.5, 0, 1.25, 0, robe, 12)); p.push(box(1.5, 0.4, 0.7, 0, 2.6, 0, 0x14241e)); p.push(cone(0.55, 1.0, 0, 3.4, 0.05, 0x10201a)); p.push(ball(0.34, 0, 3.05, 0.12, 0x050808, 1, 1.2, 0.9));
        for (const y of [0.9, 1.5, 2.1]) p.push(ring(0.78 - (y - 0.9) * 0.15, 0.045, 0, y, 0, 0x7a7a7a));
        p.push(box(0.16, 2.9, 0.16, 1.15, 2.1, 0.1, rust)); p.push(box(0.9, 0.14, 0.14, 1.15, 3.3, 0.1, rust)); p.push(ring(0.18, 0.04, 1.15, 3.6, 0.1, rust));
        p.push(cone(0.18, 0.6, 0.8, 0.7, 0.1, rust, 0, 0.9)); p.push(cone(0.18, 0.6, 1.5, 0.7, 0.1, rust, 0, -0.9));
        p.push(box(0.3, 1.6, 0.3, 0.85, 2.0, 0.2, robe, -0.3)); p.push(box(0.3, 1.4, 0.3, -0.85, 2.0, 0.25, robe, -0.6));
        p.push(cyl(0.2, 0.2, 0.34, -0.9, 1.35, 0.7, 0x3a3a3e, 8));
        return { body: merge(p), eyes: merge([box(0.1, 0.05, 0.02, -0.12, 3.1, 0.43, 0x40ffe0), box(0.1, 0.05, 0.02, 0.12, 3.1, 0.43, 0x40ffe0), cyl(0.15, 0.15, 0.26, -0.9, 1.35, 0.7, 0x60ffd8, 8)]) };
    }
};
const DEAD_FALL = 0.8;
// Dla bestiariusza (witryny w sali Levels): geometrie modelu potwora ({ body, eyes }), które woła zwalnia (dispose) i rysuje ten, kto je zamówił
export const buildMonsterModel = (kind) => MODELS[kind] ? MODELS[kind]() : null;

// api: { cue(kind, name, x, z) } opcjonalnie (dźwięki)
export function createGtaMonsters(o) {
    const api = (o && o.api) || {}, geos = [], mats = [], items = {};
    const bodyMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, metalness: 0.05 }), eyeMat = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false, fog: false });
    mats.push(bodyMat, eyeMat);
    // znaczniki ataku: pierścień (jasny) i tarcza (przygaszona) w jednej geometrii z kolorami wierzchołków; mnożone kolorem instancji, rysowane addytywnie
    const rg = new THREE.RingGeometry(0.9, 1, 40).rotateX(-Math.PI / 2), dg = new THREE.CircleGeometry(0.9, 32).rotateX(-Math.PI / 2);
    paint(rg, 0xffffff); paint(dg, 0x555555);
    const ringGeo = mergeGeometries([rg, dg]); rg.dispose(); dg.dispose(); geos.push(ringGeo);
    const ringMat = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, fog: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }); mats.push(ringMat);
    const rings = new THREE.InstancedMesh(ringGeo, ringMat, 4); rings.frustumCulled = false; rings.count = 0; rings.visible = false; rings.renderOrder = 4; L.root.add(rings);
    const barGeo = new THREE.PlaneGeometry(1, 1); geos.push(barGeo);
    const barMat = new THREE.MeshBasicMaterial({ toneMapped: false, fog: false, side: THREE.DoubleSide, depthWrite: false }); mats.push(barMat);
    const bars = new THREE.InstancedMesh(barGeo, barMat, 4); bars.frustumCulled = false; bars.count = 0; bars.visible = false; bars.renderOrder = 5; L.root.add(bars);
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), pos = new THREE.Vector3(), sc = new THREE.Vector3(), col = new THREE.Color(), up = new THREE.Vector3(0, 1, 0), cw = new THREE.Vector3();
    let lastDebug = [];

    function make(kind) {
        const mdl = MODELS[kind](); geos.push(mdl.body, mdl.eyes);
        const root = new THREE.Group(), inner = new THREE.Group(); root.add(inner);
        const body = new THREE.Mesh(mdl.body, bodyMat), eyes = new THREE.Mesh(mdl.eyes, eyeMat); body.frustumCulled = false; eyes.frustumCulled = false; inner.add(body, eyes);
        root.visible = false; L.root.add(root);
        return { root: root, inner: inner, x: 0, z: 0, yaw: 0, st: '', n: -1, init: false, t: 0, vis: false };
    }
    function update(list, dt, clock) {
        const d = Math.min(Math.max(dt || 0, 0), 0.1), seen = new Set(), k = 1 - Math.exp(-d * 12); camera.getWorldPosition(cw);
        let rc = 0, bc = 0; lastDebug = [];
        for (const v of list || []) {
            seen.add(v.id); const P = M.paramOf(v.id) || M.MON.WARDEN;
            let it = items[v.id]; if (!it) it = items[v.id] = make(v.id);
            if (!it.init || it.n !== v.n || Math.hypot(v.x - it.x, v.z - it.z) > 8) { it.x = v.x; it.z = v.z; it.yaw = v.yaw; it.init = true; it.t = 0; }
            else { it.x += (v.x - it.x) * k; it.z += (v.z - it.z) * k; let dy = v.yaw - it.yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy)); it.yaw += dy * Math.min(1, k * 0.8); }
            if (it.st !== v.st || it.n !== v.n) { if (api.cue) api.cue(v.id, v.st, it.x, it.z, it.st); it.st = v.st; it.n = v.n; it.t = 0; }
            it.t += d;
            const dist = Math.hypot(cw.x - it.x, cw.z - it.z), on = dist < VIS; it.root.visible = on; it.vis = on; if (!on) { lastDebug.push({ id: v.id, vis: false }); continue; }
            const py = v.id === 'warden' ? 0.08 : 0, tp = M.teleProgress(v);
            it.root.position.set(it.x, py, it.z); it.root.rotation.y = it.yaw;
            // pozy: ruch całej sylwetki (nigdy kamery)
            const w = clock || 0; let rx = 0, rz = 0, sy = 1, bob = 0;
            if (v.st === 'dead') { const f = Math.min(1, v.tt / DEAD_FALL); rx = -f * f * (Math.PI / 2); bob = -f * 0.25; }
            else if (v.st === 'tele') { rx = -0.3 * tp; sy = 1 + 0.07 * tp; }
            else if (v.st === 'rec') { rx = Math.min(0.5, it.t * 3); }
            else if (v.st === 'stagger') { rz = Math.sin(it.t * 18) * 0.12; rx = 0.2; }
            else if (v.st === 'frozen') { sy = 1.02; }
            else { rz = Math.sin(w * (v.id === 'stalker' ? 1.3 : 2.2) + v.n) * (v.id === 'stalker' ? 0.05 : 0.03); bob = Math.abs(Math.sin(w * 2.6)) * (v.id === 'stalker' ? 0.03 : 0.07); }
            it.inner.rotation.set(rx, 0, rz); it.inner.scale.set(1, sy, 1); it.inner.position.y = bob;
            if (v.id !== 'stalker') {
                if (v.st === 'tele' && rc < 4) {   // znaczniki: collector jeden, warden do dwóch
                    const pts = v.id === 'warden' && (v.tx2 !== v.tx || v.tz2 !== v.tz) ? [[v.tx, v.tz], [v.tx2, v.tz2]] : [[v.tx, v.tz]], R = v.id === 'warden' ? P.hitR : P.slamR;
                    for (const pt of pts) { if (rc >= 4) break; pos.set(pt[0], py + 0.05, pt[1]); sc.set(R, 1, R); m4.compose(pos, q.identity(), sc); rings.setMatrixAt(rc, m4); const a = 0.25 + 0.75 * tp; rings.setColorAt(rc, col.setRGB(a, a * 0.12, a * 0.06)); rc++; }
                }
                if (v.st !== 'dead' && bc < 4) {   // pasek zdrowia nad głową: tło i wypełnienie zwrócone do kamery (obrót tylko wokół osi pionowej)
                    const a = Math.atan2(cw.x - it.x, cw.z - it.z), w0 = 2.4, fr = Math.max(0.001, v.hp / v.max), y = py + P.h + 0.7, rx2 = Math.cos(a), rz2 = -Math.sin(a);
                    q.setFromAxisAngle(up, a);
                    pos.set(it.x, y, it.z); sc.set(w0 + 0.1, 0.2, 1); m4.compose(pos, q, sc); bars.setMatrixAt(bc, m4); bars.setColorAt(bc, col.setRGB(0.05, 0.03, 0.04)); bc++;
                    const off = -(w0 - w0 * fr) / 2; pos.set(it.x + rx2 * off + Math.sin(a) * 0.02, y, it.z + rz2 * off + Math.cos(a) * 0.02); sc.set(w0 * fr, 0.14, 1); m4.compose(pos, q, sc); bars.setMatrixAt(bc, m4); bars.setColorAt(bc, col.setRGB(0.85, 0.12, 0.1)); bc++;
                }
            }
            lastDebug.push({ id: v.id, vis: true, st: v.st, x: +it.x.toFixed(1), z: +it.z.toFixed(1), tp: +tp.toFixed(2) });
        }
        for (const id of Object.keys(items)) if (!seen.has(id)) { items[id].root.visible = false; items[id].init = false; items[id].n = -1; }
        rings.count = rc; rings.visible = rc > 0; if (rc) { rings.instanceMatrix.needsUpdate = true; if (rings.instanceColor) rings.instanceColor.needsUpdate = true; }
        bars.count = bc; bars.visible = bc > 0; if (bc) { bars.instanceMatrix.needsUpdate = true; if (bars.instanceColor) bars.instanceColor.needsUpdate = true; }
    }
    function drawCalls() { let n = 0; for (const id in items) if (items[id].root.visible) n += 2; if (rings.visible) n++; if (bars.visible) n++; return n; }
    return {
        update: update,
        debug: () => ({ items: lastDebug, calls: drawCalls(), rings: rings.count, bars: bars.count }),
        dispose() {
            for (const id in items) L.root.remove(items[id].root);
            L.root.remove(rings, bars); rings.dispose(); bars.dispose();
            for (const g of geos) g.dispose(); for (const m of mats) m.dispose();
        }
    };
}
