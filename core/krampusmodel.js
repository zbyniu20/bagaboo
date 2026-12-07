// ==========================================
// KRAMPUS: potwór z poziomu Krampus' Workshop (levels/krampus.js) i figurka w bestiariuszu. Cały z prymitywów, bez plików.
// Ciemne kudłate ciało, długie rogi, świecące czerwone oczy, rozdziawiona paszcza z kłami i długim językiem, łańcuchy, worek na plecach i dzwonek na szyi.
// buildKrampus() -> { group, head, update(dt, speed) -> true w chwili kroku, dispose() }. Wysokość ok. 2,4 m, przód = +Z.
// Koszt: 6 wywołań rysowania (korpus z głową i rogami, oczy, dwie ręce, dwie nogi); dzwonek i język są w korpusie. dispose() zwalnia geometrie i materiały.
// ==========================================
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const FUR = 0x2a1a12, FUR2 = 0x3a241a, BONE = 0xd8cfb8, RED = 0x8a0808, IRON = 0x4a4a52, GOLD = 0xd8a830, SACK = 0x5a4026;
// Dodaje bryłę z jednym kolorem do listy (nieindeksowana, bez UV: da się scalić)
function part(list, geo, color, x, y, z, rx, ry, rz, sx, sy, sz) {
    const g = geo.index ? geo.toNonIndexed() : geo.clone(); g.deleteAttribute('uv');
    const m = new THREE.Matrix4().compose(new THREE.Vector3(x || 0, y || 0, z || 0), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx || 0, ry || 0, rz || 0, 'YXZ')), new THREE.Vector3(sx || 1, sy || sx || 1, sz || sx || 1));
    g.applyMatrix4(m);
    const c = new THREE.Color(color), n = g.attributes.position.count, col = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b; }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3)); list.push(g); geo.dispose();
}
const B = (w, h, d) => new THREE.BoxGeometry(w, h, d), C = (r1, r2, h, s) => new THREE.CylinderGeometry(r1, r2, h, s || 6), K = (r, h, s) => new THREE.ConeGeometry(r, h, s || 5), S = (r) => new THREE.IcosahedronGeometry(r, 0), T = (r, t, s) => new THREE.TorusGeometry(r, t, 5, s || 10);

export function buildKrampus() {
    const geos = [], mats = [], group = new THREE.Group();
    const furMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, metalness: 0 }); mats.push(furMat);
    const eyeMat = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false, fog: false }); mats.push(eyeMat);
    const mesh = (list, mat, parent) => { const g = mergeGeometries(list, false); geos.push(g); const m = new THREE.Mesh(g, mat); m.castShadow = true; parent.add(m); return m; };
    // korpus: tułów z kudłami, worek, dzwonek na łańcuchu, łańcuchy na pasie, głowa z rogami, paszczą i językiem
    const body = [], torso = new THREE.Group(); torso.position.y = 1.15; group.add(torso);
    part(body, B(0.78, 0.95, 0.46), FUR, 0, 0.45, 0);
    for (let i = 0; i < 9; i++) { const a = i * 0.7; part(body, K(0.1, 0.34, 4), i % 2 ? FUR : FUR2, Math.cos(a) * 0.34, 0.78 - (i % 3) * 0.28, Math.sin(a) * 0.2 + 0.05, Math.PI, a, 0.2); }   // kudły
    part(body, B(0.62, 0.7, 0.34), SACK, 0, 0.55, -0.36, 0.15, 0, 0); part(body, S(0.18), SACK, 0, 0.98, -0.4, 0, 0, 0, 1, 0.7, 0.8);   // worek na plecach
    part(body, T(0.36, 0.035, 12), IRON, 0, 0.05, 0, Math.PI / 2, 0, 0.1); part(body, T(0.3, 0.03, 12), IRON, 0, 0.12, 0, Math.PI / 2 + 0.2, 0, -0.1);   // łańcuchy na pasie
    part(body, T(0.2, 0.025, 12), IRON, 0, 0.85, 0.03, 1.2, 0, 0); part(body, S(0.07), GOLD, 0, 0.72, 0.28, 0, 0, 0); part(body, K(0.02, 0.05, 4), IRON, 0, 0.66, 0.28, Math.PI, 0, 0);   // dzwonek
    const head = new THREE.Group(); head.position.set(0, 1.08, 0.05); torso.add(head);
    const hl = [];
    part(hl, B(0.44, 0.4, 0.42), FUR2, 0, 0.2, 0); part(hl, B(0.3, 0.14, 0.2), FUR, 0, 0.05, 0.28);   // czaszka i pysk
    part(hl, B(0.26, 0.07, 0.04), 0x050000, 0, 0.04, 0.38); for (const sx of [-1, 1]) { for (let k = 0; k < 3; k++) part(hl, K(0.022, 0.07, 4), BONE, sx * (0.04 + k * 0.05), 0.075, 0.385, Math.PI, 0, 0); }   // paszcza i kły
    part(hl, B(0.07, 0.26, 0.02), RED, 0, -0.1, 0.39, 0.1, 0, 0);   // długi język
    for (const sx of [-1, 1]) {   // rogi: dwa segmenty, wygięte do przodu
        part(hl, K(0.06, 0.34, 6), BONE, sx * 0.19, 0.52, -0.02, 0.25, 0, -sx * 0.35); part(hl, K(0.04, 0.3, 6), BONE, sx * 0.34, 0.72, 0.06, 0.65, 0, -sx * 0.2);
        part(hl, K(0.05, 0.16, 4), FUR, sx * 0.22, 0.38, 0.1, 0.4, 0, -sx * 0.5);   // uszy
    }
    mesh(hl, furMat, head);
    mesh(body, furMat, torso);
    const eyes = []; for (const sx of [-1, 1]) { part(eyes, B(0.075, 0.04, 0.02), 0xff2010, sx * 0.1, 0.25, 0.215, 0, 0, sx * 0.3); }
    mesh(eyes, eyeMat, head);
    // ręce (długie, z pazurami i kajdanami) i nogi (z kopytami): osobne siatki do wymachu
    const mkLimb = (isArm, sx) => {
        const l = [], pivot = new THREE.Group();
        if (isArm) { part(l, B(0.17, 0.78, 0.17), FUR, 0, -0.39, 0); part(l, T(0.1, 0.025, 8), IRON, 0, -0.66, 0, Math.PI / 2, 0, 0); for (let k = -1; k <= 1; k++) part(l, K(0.025, 0.14, 4), BONE, k * 0.05, -0.85, 0.02, Math.PI, 0, 0); pivot.position.set(sx * 0.5, 1.88, 0); }
        else { part(l, B(0.21, 0.74, 0.22), FUR, 0, -0.37, 0); part(l, B(0.24, 0.1, 0.32), 0x120a08, 0, -0.76, 0.05); part(l, K(0.1, 0.16, 4), 0x120a08, 0, -0.78, 0.2, Math.PI / 2, 0, 0); pivot.position.set(sx * 0.22, 0.78, 0); }
        mesh(l, furMat, pivot); group.add(pivot); return pivot;
    };
    const armL = mkLimb(true, -1), armR = mkLimb(true, 1), legL = mkLimb(false, -1), legR = mkLimb(false, 1);
    group.traverse(o => { if (o.isMesh) o.frustumCulled = true; });
    let phase = 0, lastSide = 0;
    return {
        group, head,
        // speed: poziomy (m/s). Zwraca true w chwili kroku (do dźwięku)
        update(dt, speed) {
            const sp = Math.max(0, speed || 0); phase += dt * (2.2 + sp * 1.6);
            const sw = Math.min(1, sp / 1.6) * 0.6, s = Math.sin(phase);
            legL.rotation.x = s * sw; legR.rotation.x = -s * sw; armL.rotation.x = -s * sw * 0.8 - 0.1; armR.rotation.x = s * sw * 0.8 - 0.1;
            torso.position.y = 1.15 + Math.abs(Math.cos(phase)) * 0.04 * Math.min(1, sp);
            head.rotation.y = Math.sin(phase * 0.5) * 0.12 * (sp < 0.2 ? 1.8 : 0.4);
            const side = s > 0 ? 1 : -1, step = sp > 0.3 && side !== lastSide; lastSide = side;
            return step;
        },
        dispose() { for (const g of geos) g.dispose(); for (const m of mats) m.dispose(); }
    };
}
