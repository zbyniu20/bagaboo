// ==========================================
// SYLWESTER W LOBBY (3D; reguły i czas w czystym core/newyearlogic.js). Od 24 do 31 grudnia (lokalnie) i przez pół godziny po północy:
// złote i srebrne medaliony, łańcuchy ze światełkami, pęki balonów i pudełka z czapkami przy ścianach (rozmieszczenie jak świąteczne: X.placeDecor),
// zegar odliczający do północy na wschodniej ścianie i fajerwerki pod świetlikiem. Koszt: 2 scalone siatki dekoracji, zegar (2) i fajerwerki (1 chmura punktów).
// Bez świateł i bez błysków na cały ekran (komfort VR): iskry gasną płynnie, dźwięk wybuchu bez wibracji. Każdy gracz liczy pokaz ze swojego zegara (nic przez sieć).
// ==========================================
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { L } from './engine.js';
import * as X from './xmaslogic.js';
import * as NL from './newyearlogic.js';
import * as SFX from './audio.js';
import { toast } from './terminal.js';
import { makeCanvas, toTex } from './textures.js';

let Y = null;
const SET = { wreaths: 10, strands: 12, trees: 4, gifts: 10 };
const GOLD = 0xe8b830, SILVER = 0xd8dce4, BLACK = 0x1c1a22, MAXB = 8, PARTS = NL.BURST.PARTS;
const AREA = { minX: -14, maxX: 14, minZ: -14, maxZ: 14, y0: 11.5, y1: 17 };
const CLOCK = { x: 14.85, y: 8.6, z: 7.5, ry: -Math.PI / 2, w: 5.2, h: 2.6 };   // wschodnia ściana, pod muralami nic nie wisi na tej wysokości
const search = () => (typeof location !== 'undefined' ? location.search : ''), T0 = Date.now(), now = () => NL.nyNow(search(), new Date(), Date.now() - T0);   // ?nyt= płynie od wczytania modułu
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new THREE.Vector3(), _s = new THREE.Vector3();
function put(list, geo, color, x, y, z, ry, rx, rz, sx, sy, sz) {   // kopia geometrii w miejscu, z jednym kolorem (do scalenia)
    const g = geo.index ? geo.toNonIndexed() : geo.clone(); g.deleteAttribute('uv');
    _e.set(rx || 0, ry || 0, rz || 0, 'YXZ'); _q.setFromEuler(_e); _p.set(x, y, z); _s.set(sx || 1, sy || sx || 1, sz || sx || 1);
    g.applyMatrix4(_m.compose(_p, _q, _s));
    const c = new THREE.Color(color), n = g.attributes.position.count, col = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b; }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3)); list.push(g);
}
function decor(body, glow, d, fy) {
    const G = { disc: new THREE.CylinderGeometry(0.42, 0.42, 0.05, 20), star: new THREE.OctahedronGeometry(1, 0), ball: new THREE.SphereGeometry(1, 10, 8), box: new THREE.BoxGeometry(1, 1, 1), cone: new THREE.ConeGeometry(1, 1, 10), cyl: new THREE.CylinderGeometry(1, 1, 1, 5) };
    for (const w of d.wreaths) {   // medalion: złoty krąg ze srebrną gwiazdą (na miejscu wieńca)
        const ry = Math.atan2(w.nx, w.nz);
        put(body, G.disc, GOLD, w.x, w.y, w.z, ry, Math.PI / 2, 0);
        put(glow, G.star, SILVER, w.x + w.nx * 0.05, w.y, w.z + w.nz * 0.05, ry, 0, 0, 0.26, 0.3, 0.06);
    }
    for (const s of d.strands) {   // łańcuch: złote i srebrne ogniwa z białymi i złotymi światełkami, lekko zwisający
        for (let i = 0; i <= s.n; i++) {
            const k = i / s.n, x = s.x0 + (s.x1 - s.x0) * k, z = s.z0 + (s.z1 - s.z0) * k, y = s.y - Math.sin(Math.PI * k) * 0.35;
            put(body, G.ball, i % 2 ? SILVER : GOLD, x, y, z, 0, 0, 0, 0.07);
            if (i % 2 === 0) put(glow, G.ball, i % 4 ? 0xfff2c0 : 0xffd040, x, y - 0.09, z, 0, 0, 0, 0.045);
        }
    }
    const BAL = [0xffd040, 0xd8dce4, 0xff4a6a, 0x5ab4ff, 0x1c1a22];
    for (const t of d.trees) {   // pęk balonów na sznurkach przy ścianie
        for (let k = 0; k < 5; k++) {
            const a = k * 1.26, x = t.x + Math.cos(a) * 0.28, z = t.z + Math.sin(a) * 0.28, y = fy + 1.7 + (k % 3) * 0.25;
            put(body, G.ball, BAL[k], x, y, z, 0, 0, 0, 0.24, 0.29, 0.24);
            put(body, G.cyl, 0xe0e0e0, (x + t.x) / 2, (y + fy + 0.1) / 2, (z + t.z) / 2, 0, 0, 0, 0.006, y - fy - 0.1, 0.006);
        }
        put(body, G.box, BLACK, t.x, fy + 0.08, t.z, 0, 0, 0, 0.22, 0.16, 0.22);   // ciężarek
    }
    for (const g of d.gifts) {   // pudełko z czapkami imprezowymi
        put(body, G.box, g.c % 2 ? BLACK : GOLD, g.x, fy + g.h / 2, g.z, g.rot, 0, 0, g.w, g.h, g.d);
        put(body, G.cone, g.c % 2 ? GOLD : SILVER, g.x, fy + g.h + 0.11, g.z, 0, 0, 0, 0.07, 0.22, 0.07);
    }
    for (const k of Object.keys(G)) G[k].dispose();
}
function drawClock() {
    const x = Y.cv.getContext('2d'), W = Y.cv.width, H = Y.cv.height, d = now(), ph = NL.nyPhase(d);
    x.fillStyle = '#100c18'; x.fillRect(0, 0, W, H); x.strokeStyle = '#e8b830'; x.lineWidth = 10; x.strokeRect(5, 5, W - 10, H - 10);
    x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillStyle = '#ffd040';
    if (ph === 'show') { x.font = 'bold 120px sans-serif'; x.fillText('HAPPY 2027!', W / 2, H / 2); }
    else {
        x.font = 'bold 54px sans-serif'; x.fillText('NEW YEAR IN', W / 2, H * 0.27);
        x.font = 'bold 120px monospace'; x.fillStyle = ph === 'count' ? '#ff6a6a' : '#fff2c0'; x.fillText(NL.countdownText(NL.secondsToNewYear(d)), W / 2, H * 0.64);
    }
    Y.tex.needsUpdate = true; return ph;
}
export function addLobbyNewYear() {
    disposeNewYear();
    if (!NL.nyOn(now(), search())) return null;
    const root = new THREE.Group(); root.name = 'newyear'; root.userData.noBake = true; L.root.add(root);
    Y = { root: root, mats: [], geos: [], t: 0, next: 1, n: 0, bursts: [], tick: 0, phase: '', count: 0 };
    const bx = L.obstacles.filter(b => b.box3).map(b => ({ minX: b.box3.min.x, maxX: b.box3.max.x, minY: b.box3.min.y, maxY: b.box3.max.y, minZ: b.box3.min.z, maxZ: b.box3.max.z }));
    const portals = L.portals.filter(p => p.box3).map(p => ({ minX: p.box3.min.x, maxX: p.box3.max.x, minZ: p.box3.min.z, maxZ: p.box3.max.z }));
    const d = X.placeDecor({ seed: 2027, set: SET, area: L.bounds, floorY: L.floorY || 0, boxes: bx, spawn: L.spawn, reserved: L.reserved, portals: portals });
    const body = [], glow = []; decor(body, glow, d, L.floorY || 0); Y.count = X.countOf(d);
    const mk = (list, mat) => { if (!list.length) return; const g = mergeGeometries(list, false); for (const q of list) q.dispose(); Y.geos.push(g); Y.mats.push(mat); const m = new THREE.Mesh(g, mat); m.frustumCulled = false; root.add(m); };
    mk(body, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.4, metalness: 0.5, envMapIntensity: 0.6 }));
    mk(glow, new THREE.MeshBasicMaterial({ vertexColors: true, fog: false, toneMapped: false }));
    // Zegar: rama i ekran z płótna (przerysowany raz na sekundę)
    Y.cv = makeCanvas(1024, 512); Y.tex = toTex(Y.cv, false);
    const fm = new THREE.MeshStandardMaterial({ color: BLACK, metalness: 0.6, roughness: 0.4 }), sm = new THREE.MeshBasicMaterial({ map: Y.tex, toneMapped: false });
    const fg = new THREE.BoxGeometry(CLOCK.w + 0.3, CLOCK.h + 0.3, 0.12), sg = new THREE.PlaneGeometry(CLOCK.w, CLOCK.h); Y.geos.push(fg, sg); Y.mats.push(fm, sm);
    const frame = new THREE.Mesh(fg, fm), screen = new THREE.Mesh(sg, sm); frame.position.set(CLOCK.x, CLOCK.y, CLOCK.z); frame.rotation.y = CLOCK.ry;
    screen.position.set(CLOCK.x - 0.07, CLOCK.y, CLOCK.z); screen.rotation.y = CLOCK.ry; root.add(frame, screen); Y.screen = screen;
    Y.phase = drawClock();
    // Fajerwerki: jedna chmura punktów (MAXB wybuchów naraz po PARTS iskier), kolory w wierzchołkach, mieszanie addytywne (czarny = niewidoczny)
    const n = MAXB * PARTS, pg = new THREE.BufferGeometry(); pg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3)); pg.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    const pm = new THREE.PointsMaterial({ size: 0.32, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, toneMapped: false });
    Y.geos.push(pg); Y.mats.push(pm); Y.pts = new THREE.Points(pg, pm); Y.pts.frustumCulled = false; root.add(Y.pts);
    return root;
}
const _c = new THREE.Color();
function stepFireworks(dt, ph) {
    const rate = NL.RATE[ph === 'none' ? 'days' : ph];
    Y.next -= dt;
    if (rate > 0 && Y.next <= 0) {
        Y.next = rate * (0.6 + 0.8 * ((Y.n * 0.618) % 1));
        if (Y.bursts.length < MAXB) { const b = NL.burst(Y.n++, AREA); Y.bursts.push({ b: b, age: 0 }); }
    }
    const pos = Y.pts.geometry.attributes.position, col = Y.pts.geometry.attributes.color, R = NL.BURST.RISE, LIFE = NL.BURST.LIFE;
    for (let s = 0; s < MAXB; s++) {
        const e = Y.bursts[s];
        for (let k = 0; k < PARTS; k++) {
            const i = s * PARTS + k;
            if (!e) { col.setXYZ(i, 0, 0, 0); continue; }
            const b = e.b;
            if (e.age < R) {   // rakieta: kilka iskier w smudze pod nią
                const u = e.age / R, y = b.y - 6 * (1 - u) - k * 0.02;
                pos.setXYZ(i, b.x, y, b.z); const f = k < 8 ? 0.9 * (1 - k / 8) : 0; col.setXYZ(i, f, f * 0.8, f * 0.5);
            } else {
                const a = (e.age - R) / LIFE, d = NL.sparkDir(b.seed, k), r = b.r * (1 - Math.pow(1 - Math.min(1, a), 3)), drop = 1.6 * a * a;
                pos.setXYZ(i, b.x + d[0] * r, b.y + d[1] * r - drop, b.z + d[2] * r);
                const f = Math.max(0, 1 - a) ** 2; _c.setHex(b.c); col.setXYZ(i, _c.r * f, _c.g * f, _c.b * f);
            }
        }
        if (e) {
            const was = e.age < R; e.age += dt;
            if (was && e.age >= R && SFX.firework) SFX.firework({ x: e.b.x, y: e.b.y, z: e.b.z });
        }
    }
    Y.bursts = Y.bursts.filter(e => e.age < R + LIFE);
    pos.needsUpdate = true; col.needsUpdate = true;
}
export function updateNewYear(dt) {
    if (!Y) return;
    Y.t += dt; Y.tick -= dt;
    if (Y.tick <= 0) {
        Y.tick = 1; const prev = Y.phase; Y.phase = drawClock();
        if (Y.phase === 'count' && prev !== 'count') toast('One minute to midnight! Look up...', '#ffd040');
        if (Y.phase === 'show' && prev !== 'show') { toast('HAPPY NEW YEAR 2027!', '#ffd040'); if (SFX.bell) SFX.bell(); }
    }
    stepFireworks(Math.min(dt, 0.1), Y.phase);
}
export function disposeNewYear() {
    if (!Y) return;
    if (Y.root.parent) Y.root.parent.remove(Y.root);
    for (const g of Y.geos) g.dispose(); for (const m of Y.mats) m.dispose(); if (Y.tex) Y.tex.dispose();
    Y = null;
}
export const debugNewYear = () => (Y ? { decor: Y.count, phase: Y.phase, bursts: Y.bursts.length, fired: Y.n, clock: !!Y.screen } : null);   // dla testów (tests/newyear.mjs)
