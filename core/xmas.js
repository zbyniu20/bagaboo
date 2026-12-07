// ==========================================
// Dekoracje świąteczne (3D): wieńce, girlandy ze światełkami, choinki i prezenty w KAŻDEJ sali, poziomie i grze, od 1 do 23 grudnia (core/xmaslogic.js).
// Całość to dwie scalone siatki: korpus (kolory w wierzchołkach, zwykły materiał) i żarówki (materiał bez oświetlenia, kolory w wierzchołkach): +2 wywołania rysowania.
// Bez kolizji, bez świateł, bez migotania (komfort VR; w BagaBoo Games i tak statyczne), tylko wizualne i lokalne. Wołane z main.js po zbudowaniu poziomu;
// tryb spokojny nie zmienia nic (dekoracje są nieruchome). 24 grudnia funkcja nic nie dodaje, więc przy kolejnym wejściu wszystko znika samo.
// ==========================================
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { L } from './engine.js';
import { SETTINGS } from './settings.js';
import { dailyDate } from './economy.js';
import * as X from './xmaslogic.js';

export const xmasInfo = { count: 0, on: false };
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new THREE.Vector3(), _s = new THREE.Vector3(1, 1, 1);
// Dodaje geometrię w pozycji, obrocie (Euler yxz) i skali, z jednym kolorem (nieindeksowaną, bez UV, żeby dało się scalić)
function put(list, geo, color, x, y, z, ry, rx, rz, sx, sy, sz) {
    const g = geo.index ? geo.toNonIndexed() : geo.clone();
    g.deleteAttribute('uv');
    _e.set(rx || 0, ry || 0, rz || 0, 'YXZ'); _q.setFromEuler(_e); _p.set(x, y, z); _s.set(sx || 1, sy || sx || 1, sz || sx || 1);
    g.applyMatrix4(_m.compose(_p, _q, _s));
    const c = new THREE.Color(color), n = g.attributes.position.count, col = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b; }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    list.push(g);
}
const G = {   // wspólne bryły (zwalniane na końcu budowy, bo scalone kopie żyją same)
    box: new THREE.BoxGeometry(1, 1, 1), ring: new THREE.TorusGeometry(0.4, 0.1, 6, 14), ball: new THREE.IcosahedronGeometry(1, 0),
    cone: new THREE.ConeGeometry(1, 1, 7), trunk: new THREE.CylinderGeometry(0.07, 0.09, 1, 6), star: new THREE.OctahedronGeometry(1, 0)
};
let FY = 0;   // wysokość podłogi poziomu (wieńce i girlandy dostają ją już z rozmieszczania, choinki i prezenty tu)
const GREEN = 0x1f6a2c, GREEN2 = 0x2c8a3c, RED = 0xc02020, GOLD = 0xffc830, WOOD = 0x5a3a1c, WIRE = 0x1a3a1a;

function wreath(body, glow, w) {
    const ry = Math.atan2(w.nx, w.nz);   // oś +Z pierścienia patrzy w stronę normalnej ściany
    const loc = (dx, dy, dz) => [w.x + Math.cos(ry) * dx + Math.sin(ry) * dz, w.y + dy, w.z - Math.sin(ry) * dx + Math.cos(ry) * dz];
    put(body, G.ring, GREEN2, w.x, w.y, w.z, ry, 0, 0);
    for (const [dx, dy] of [[-0.27, 0.18], [0.3, -0.08], [0.0, -0.39], [0.22, 0.26]]) { const p = loc(dx, dy, 0.1); put(body, G.ball, RED, p[0], p[1], p[2], 0, 0, 0, 0.065); }
    const b = loc(0, 0.4, 0.08);   // kokarda u góry: dwie przekrzywione kostki
    put(body, G.box, RED, b[0], b[1], b[2], ry, 0, 0.6, 0.24, 0.1, 0.05); put(body, G.box, RED, b[0], b[1], b[2], ry, 0, -0.6, 0.24, 0.1, 0.05);
    const g = loc(0, 0.4, 0.1); put(glow, G.ball, GOLD, g[0], g[1], g[2], 0, 0, 0, 0.04);
}
function strand(body, glow, s) {
    const dx = s.x1 - s.x0, dz = s.z1 - s.z0, len = Math.hypot(dx, dz), ry = Math.atan2(dx, dz), sag = Math.min(0.28, len * 0.07);
    let px = s.x0, py = s.y, pz = s.z0;
    for (let i = 1; i <= s.n; i++) {
        const u = i / s.n, x = s.x0 + dx * u, z = s.z0 + dz * u, y = s.y - sag * Math.sin(Math.PI * u);
        const sl = Math.hypot(x - px, y - py, z - pz), mx = (x + px) / 2, my = (y + py) / 2, mz = (z + pz) / 2;
        put(body, G.box, WIRE, mx, my, mz, Math.atan2(x - px, z - pz), -Math.atan2(y - py, Math.hypot(x - px, z - pz)), 0, 0.012, 0.012, sl);   // kabel
        if (i < s.n) put(glow, G.ball, X.COLORS[(s.c + i) % X.COLORS.length], x, y - 0.05, z, 0, 0, 0, 0.055);
        px = x; py = y; pz = z;
    }
}
function gift(body, g) {
    put(body, G.box, X.COLORS[g.c], g.x, FY + g.h / 2, g.z, g.rot, 0, 0, g.w, g.h, g.d);
    put(body, G.box, 0xf0e8d0, g.x, FY + g.h / 2, g.z, g.rot, 0, 0, g.w + 0.012, g.h + 0.012, 0.045);   // wstążki
    put(body, G.box, 0xf0e8d0, g.x, FY + g.h / 2, g.z, g.rot, 0, 0, 0.045, g.h + 0.012, g.d + 0.012);
    put(body, G.box, 0xf0e8d0, g.x, FY + g.h + 0.04, g.z, g.rot, 0, 0.5, 0.13, 0.06, 0.05);
}
function tree(body, glow, t) {
    const h = t.h, tiers = 3;
    put(body, G.trunk, WOOD, t.x, FY + 0.15, t.z, 0, 0, 0, 1, 0.3, 1);
    for (let i = 0; i < tiers; i++) {
        const r = (0.62 - i * 0.17) * (h / 2.3), ch = h * (0.42 - i * 0.04), y = FY + 0.25 + h * (0.2 + i * 0.27);
        put(body, G.cone, i % 2 ? GREEN : GREEN2, t.x, y + ch / 2, t.z, i * 0.7, 0, 0, r, ch, r);
        for (let k = 0; k < 4; k++) {   // bombki na obwodzie piętra
            const a = k * 1.57 + i * 0.9, rr = r * 0.62, by = y + ch * 0.28;
            put(glow, G.ball, X.COLORS[(k + i * 2) % X.COLORS.length], t.x + Math.cos(a) * rr, by, t.z + Math.sin(a) * rr, 0, 0, 0, 0.05);
        }
    }
    put(glow, G.star, GOLD, t.x, FY + 0.25 + h * 1.0, t.z, 0.4, 0, 0, 0.1, 0.13, 0.04);
}
export function addLevelXmas(levelId, kind, quality) {
    xmasInfo.count = 0; xmasInfo.on = false;
    const set = X.decorSet(levelId, kind, quality || SETTINGS.quality);
    if (!set || !X.xmasOn(dailyDate(), typeof location !== 'undefined' ? location.search : '')) return null;
    xmasInfo.on = true;
    const bx = L.obstacles.filter(b => b.box3).map(b => ({ minX: b.box3.min.x, maxX: b.box3.max.x, minY: b.box3.min.y, maxY: b.box3.max.y, minZ: b.box3.min.z, maxZ: b.box3.max.z }));
    const d = X.placeDecor({ seed: X.seedFor(levelId, L.visit), set: set, area: L.bounds, floorY: L.floorY || 0, boxes: bx, spawn: L.spawn, reserved: L.reserved, portals: L.portals.filter(p => p.box3).map(p => ({ minX: p.box3.min.x, maxX: p.box3.max.x, minZ: p.box3.min.z, maxZ: p.box3.max.z })) });
    const n = X.countOf(d); if (!n) return null;
    const body = [], glow = []; FY = L.floorY || 0;
    for (const w of d.wreaths) wreath(body, glow, w);
    for (const s of d.strands) strand(body, glow, s);
    for (const t of d.trees) tree(body, glow, t);
    for (const g of d.gifts) gift(body, g);
    const root = new THREE.Group(); root.name = 'xmas'; root.userData.noBake = true;
    const mk = (list, mat, name) => { if (!list.length) return; const g = mergeGeometries(list, false); for (const q of list) q.dispose(); if (!g) return; const m = new THREE.Mesh(g, mat); m.name = name; m.frustumCulled = false; m.userData.noBake = true; root.add(m); };
    mk(body, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, metalness: 0, envMapIntensity: 0.4 }), 'xmasBody');
    mk(glow, new THREE.MeshBasicMaterial({ vertexColors: true, fog: false, toneMapped: false }), 'xmasGlow');
    L.root.add(root); xmasInfo.count = n;
    return root;
}
