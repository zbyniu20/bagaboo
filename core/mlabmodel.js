// ==========================================
// LABORATORIUM POTWORÓW: model potwora z części (core/mlablogic.js PARTS). Same prymitywy, scalone po materiale: skóra (kolor z palety), ciemne
// rogi/pazury/skrzydła, kość (zęby, żebra), świecące oczy, czyli najwyżej 4 wywołania rysowania na potwora.
// buildMonsterModel(build) -> { group, update(dt, moving, t), dispose() }: stopy w y = 0, przód w +Z (jak manekin bota), wysokość ok. 2,1 m.
// avatarExtras(build) -> { head, back, dispose() }: głowa (rogi/kaptur/pysk i oczy) w układzie głowy awatara (przód w -Z) i grzbiet (kolce/skrzydła/ogon)
// w układzie tułowia: gracz-potwór w Become the Monster nosi je na swoim awatarze (śledzenie głowy, rąk i tułowia zostaje).
// ==========================================
import { THREE } from './engine.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { COLORS, SLOTS, PARTS } from './mlablogic.js';

const EYE_COL = { two: 0xff2a10, many: 0x9aff30, none: 0x000000, lamp: 0xffd040 };
const HEAD_Y = 1.75;
const partId = (b, slot) => PARTS[slot][b.p[SLOTS.indexOf(slot)]][0];

// Zbieracz geometrii po materiale; każda geometria trafia na swoje miejsce przez przesunięcie i obrót
function bag() {
    const g = { skin: [], dark: [], bone: [], glow: [] };
    const put = (k, geo, x, y, z, rx, ry, rz) => { if (rx) geo.rotateX(rx); if (rz) geo.rotateZ(rz); if (ry) geo.rotateY(ry); geo.translate(x || 0, y || 0, z || 0); g[k].push(geo.index ? geo.toNonIndexed() : geo); return geo; };
    return { g, put };
}
const cyl = (r1, r2, h, s) => new THREE.CylinderGeometry(r1, r2, h, s || 8);
const sph = (r, a, b) => new THREE.SphereGeometry(r, a || 12, b || 9);
const cone = (r, h, s) => new THREE.ConeGeometry(r, h, s || 7);
const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
// Odcinek walca od punktu a do punktu b ([x, y, z])
function seg(put, k, a, b, r1, r2) {
    const v = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]), len = v.length(), geo = cyl(r2 === undefined ? r1 : r2, r1, len, 7);
    geo.translate(0, len / 2, 0); geo.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), v.normalize())); geo.translate(a[0], a[1], a[2]);
    put(k, geo);
}

// ---------- części ----------
function addBody(put, id) {
    if (id === 'bulk') { put('skin', box(0.95, 0.9, 0.6), 0, 1.15, 0); put('skin', sph(0.35), 0, 1.5, -0.12); }
    else if (id === 'ribs') { put('skin', cyl(0.13, 0.16, 0.9), 0, 1.12, -0.05); for (let i = 0; i < 5; i++) put('bone', new THREE.TorusGeometry(0.26 - i * 0.02, 0.028, 5, 14), 0, 1.45 - i * 0.14, 0.02, Math.PI / 2); }
    else if (id === 'slime') { const s = sph(0.5, 16, 12); s.scale(1, 1.15, 0.9); put('skin', s, 0, 1.1, 0); for (const [x, z] of [[-0.3, 0.2], [0.25, 0.25], [0.1, -0.3]]) put('skin', sph(0.09), x, 0.62, z); }
    else { put('skin', new THREE.CapsuleGeometry(0.3, 0.55, 4, 10), 0, 1.15, 0); }
}
function shoulderX(body) { return body === 'bulk' ? 0.55 : (body === 'slime' ? 0.5 : 0.38); }
function addHead(put, id, av) {   // av: tylko dodatki na awatar (bez kuli głowy, którą awatar ma własną)
    if (id === 'snout') { if (!av) put('skin', sph(0.22), 0, HEAD_Y, -0.02); put('skin', box(0.2, 0.17, 0.42), 0, HEAD_Y - 0.07, 0.3); for (let i = 0; i < 4; i++) put('bone', cone(0.018, 0.07, 4), -0.07 + i * 0.047, HEAD_Y - 0.17, 0.45, Math.PI); }
    else if (id === 'horns') { if (!av) put('skin', sph(0.25), 0, HEAD_Y, 0); for (const s of [-1, 1]) { put('dark', cone(0.06, 0.3), s * 0.2, HEAD_Y + 0.2, -0.02, 0, 0, -s * 0.7); put('dark', cone(0.035, 0.18), s * 0.35, HEAD_Y + 0.33, -0.05, 0, 0, -s * 1.5); } }
    else if (id === 'hood') { if (!av) put('skin', sph(0.22), 0, HEAD_Y, 0); put('dark', new THREE.ConeGeometry(0.36, 0.62, 12, 1, true), 0, HEAD_Y + 0.08, -0.06); }
    else { if (av) return; put('skin', sph(0.26), 0, HEAD_Y, 0); put('skin', box(0.32, 0.09, 0.24), 0, HEAD_Y - 0.2, 0.07); for (let i = 0; i < 5; i++) put('bone', cone(0.02, 0.07, 4), -0.12 + i * 0.06, HEAD_Y - 0.13, 0.18); }
}
function addEyes(put, id, head) {
    const fz = head === 'snout' ? 0.19 : (head === 'hood' ? 0.17 : 0.22), y = HEAD_Y + 0.05;
    if (id === 'many') { for (const [x, dy] of [[-0.1, 0.05], [0, 0.08], [0.1, 0.05], [-0.07, -0.02], [0.07, -0.02], [0, 0.01]]) put('glow', sph(0.028, 8, 6), x, y + dy, fz); }
    else if (id === 'none') put('dark', box(0.2, 0.025, 0.02), 0, y, fz + 0.02);
    else if (id === 'lamp') { seg(put, 'dark', [0, HEAD_Y + 0.2, 0], [0, HEAD_Y + 0.42, 0.14], 0.02); put('glow', sph(0.08, 12, 9), 0, HEAD_Y + 0.44, 0.17); }
    else for (const x of [-0.09, 0.09]) put('glow', sph(0.045, 10, 8), x, y, fz);
}
function addArms(put, id, body) {
    const sx = shoulderX(body), sy = 1.45;
    for (const s of [-1, 1]) {
        const a = [s * sx, sy, 0];
        if (id === 'tentacles') { let p = a; for (let i = 0; i < 5; i++) { const q = [p[0] + s * 0.1, p[1] - 0.24, p[2] + 0.12 * Math.sin(i * 1.4)]; seg(put, 'skin', p, q, 0.07 - i * 0.011, 0.06 - i * 0.011); p = q; } continue; }
        const len = id === 'long' ? 1.25 : (id === 'stubs' ? 0.42 : 0.85), e = [s * (sx + 0.12), sy - len * 0.55, 0.12], h = [s * (sx + 0.08), sy - len, 0.3];
        seg(put, 'skin', a, e, 0.08, 0.07); seg(put, 'skin', e, h, 0.07, 0.06);
        for (let i = -1; i <= 1; i++) put('dark', cone(0.02, 0.12, 4), h[0] + i * 0.035, h[1] - 0.05, h[2] + 0.05, Math.PI * 0.85);
    }
}
function addLegs(put, id) {
    if (id === 'spider') { for (let i = 0; i < 6; i++) { const s = i < 3 ? -1 : 1, k = i % 3, z = -0.25 + k * 0.25, h = [s * 0.2, 0.85, z], kn = [s * 0.65, 1.0, z * 1.6], f = [s * 0.85, 0, z * 2.2]; seg(put, 'dark', h, kn, 0.04); seg(put, 'dark', kn, f, 0.035, 0.015); } return; }
    if (id === 'crawler') { for (const [x, z] of [[-0.3, 0.25], [0.3, 0.25], [-0.3, -0.25], [0.3, -0.25]]) { seg(put, 'skin', [x * 0.7, 0.75, z * 0.6], [x * 1.4, 0.3, z * 1.3], 0.1); seg(put, 'skin', [x * 1.4, 0.3, z * 1.3], [x * 1.5, 0, z * 1.4], 0.09, 0.07); } return; }
    for (const s of [-1, 1]) {
        const hip = [s * 0.18, 0.78, 0], kn = id === 'hooves' ? [s * 0.2, 0.42, 0.16] : [s * 0.19, 0.4, 0.04], ft = id === 'hooves' ? [s * 0.2, 0.08, -0.08] : [s * 0.19, 0.04, 0];
        seg(put, 'skin', hip, kn, 0.11, 0.09); seg(put, 'skin', kn, ft, 0.09, 0.07);
        if (id === 'hooves') put('dark', cyl(0.07, 0.09, 0.1), ft[0], 0.05, ft[2]); else put('skin', box(0.16, 0.08, 0.3), ft[0], 0.04, 0.08);
    }
}
function addBack(put, id) {
    if (id === 'spikes') { for (let i = 0; i < 5; i++) put('dark', cone(0.05, 0.22), 0, 1.55 - i * 0.17, -0.3, -Math.PI / 2 - 0.5); }
    else if (id === 'wings') { for (const s of [-1, 1]) { const sh = new THREE.Shape(); sh.moveTo(0, 0); sh.lineTo(s * 0.9, 0.35); sh.lineTo(s * 1.05, -0.25); sh.lineTo(s * 0.7, -0.1); sh.lineTo(s * 0.45, -0.45); sh.lineTo(s * 0.25, -0.15); sh.lineTo(0, -0.3); const g = new THREE.ShapeGeometry(sh); g.rotateY(-s * 0.35); put('dark', g, s * 0.12, 1.5, -0.28); } }
    else if (id === 'tail') { let p = [0, 0.85, -0.25]; for (let i = 0; i < 5; i++) { const q = [Math.sin(i) * 0.08, p[1] - 0.13 + i * 0.02, p[2] - 0.22]; seg(put, 'skin', p, q, 0.08 - i * 0.013, 0.07 - i * 0.013); p = q; } put('dark', cone(0.06, 0.16), p[0], p[1], p[2] - 0.06, -Math.PI / 2); }
}

function materials(b) {
    const col = new THREE.Color(COLORS[b.c] || COLORS[0]);
    return {
        skin: new THREE.MeshStandardMaterial({ color: col, roughness: 0.75, emissive: col.clone().multiplyScalar(0.25) }),
        dark: new THREE.MeshStandardMaterial({ color: 0x15100c, roughness: 0.6, side: THREE.DoubleSide }),
        bone: new THREE.MeshStandardMaterial({ color: 0xd8ccb0, roughness: 0.5 }),
        glow: new THREE.MeshBasicMaterial({ color: EYE_COL[partId(b, 'eyes')] || 0xff2a10 })
    };
}
function meshes(g, mats, into) { const out = []; for (const k of Object.keys(g)) { if (!g[k].length) continue; const m = new THREE.Mesh(mergeGeometries(g[k]), mats[k]); into.add(m); out.push(m); } return out; }
const freeAll = (list, mats) => { for (const m of list) m.geometry.dispose(); for (const k in mats) mats[k].dispose(); };

export function buildMonsterModel(b) {
    const { g, put } = bag(), body = partId(b, 'body');
    addBody(put, body); addHead(put, partId(b, 'head')); addEyes(put, partId(b, 'eyes'), partId(b, 'head')); addArms(put, partId(b, 'arms'), body); addLegs(put, partId(b, 'legs')); addBack(put, partId(b, 'back'));
    const group = new THREE.Group(), inner = new THREE.Group(); group.add(inner);
    const mats = materials(b), list = meshes(g, mats, inner);
    return {
        group,
        update(dt, moving, t) { const k = moving ? 1 : 0.25; inner.position.y = Math.abs(Math.sin(t * 8)) * 0.05 * k; inner.rotation.z = Math.sin(t * 4) * 0.05 * k; inner.rotation.x = moving ? 0.08 : 0; },
        dispose() { group.removeFromParent(); freeAll(list, mats); }
    };
}
// Dodatki na awatar gracza-potwora: głowa awatara ma promień ok. 0,13 (przód w -Z), tułów zwisa pod szyją
export function avatarExtras(b) {
    const mats = materials(b), head = new THREE.Group(), back = new THREE.Group(), lists = [];
    { const { g, put } = bag(), ey = partId(b, 'eyes'); addHead(put, partId(b, 'head'), true); if (ey === 'many' || ey === 'lamp') addEyes(put, ey, partId(b, 'head'));
      for (const k in g) g[k] = g[k].map(x => x.translate(0, -HEAD_Y, 0).scale(0.55, 0.55, 0.55).rotateY(Math.PI));
      lists.push(...meshes(g, mats, head)); }
    { const { g, put } = bag(); addBack(put, partId(b, 'back'));
      for (const k in g) g[k] = g[k].map(x => x.translate(0, -1.45, 0).scale(0.45, 0.45, 0.45).rotateY(Math.PI));
      lists.push(...meshes(g, mats, back)); }
    return { head, back, color: COLORS[b.c] || COLORS[0], dispose() { head.removeFromParent(); back.removeFromParent(); freeAll(lists, mats); } };
}
