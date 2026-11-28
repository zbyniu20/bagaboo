// ==========================================
// SCARY GTA: DYM Z USZKODZONYCH AUT (3D; reguły w czystym core/cardamage.js, testy: tests/freecars.mjs). JEDNA siatka punktów dla wszystkich dymiących aut i radiowozów (+1 wywołanie rysowania, najwyżej `MAX_SRC` źródeł po `PUFFS` kłębów).
// Kłęby unoszą się wolno i w górę (bez migotania i błysków, komfort VR); położenie liczone z czasu (bez stanu na kłąb). Tylko wizualne i lokalne: każdy klient rysuje dym ze zdrowia, które zna (własne auto, migawka hosta).
// ==========================================
import { THREE, L } from './engine.js';
const MAX_SRC = 12, PUFFS = 6, RISE = 2.4, PERIOD = 2.6;
export function createSmoke() {
    const n = MAX_SRC * PUFFS, pos = new Float32Array(n * 3), geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const mat = new THREE.PointsMaterial({ color: 0x3a3a3e, size: 0.8, sizeAttenuation: true, transparent: true, opacity: 0.45, depthWrite: false, fog: true });
    const pts = new THREE.Points(geo, mat); pts.frustumCulled = false; pts.visible = false; pts.name = 'carSmoke'; L.root.add(pts);
    let t = 0;
    // list: [{ x, z, level 0..1 }] -> kłęby; poziom steruje liczbą widocznych kłębów (reszta chowa się pod ziemią)
    function update(list, dt) {
        t += Math.min(Math.max(dt, 0), 0.1); const m = Math.min(list.length, MAX_SRC); let k = 0;
        for (let i = 0; i < m; i++) {
            const s = list[i], show = Math.max(1, Math.round(PUFFS * s.level));
            for (let j = 0; j < PUFFS; j++) {
                const age = ((t / PERIOD) + j / PUFFS + i * 0.37) % 1, vis = j < show;
                pos[k++] = s.x + Math.sin((age + j) * 6.1) * 0.25 * age; pos[k++] = vis ? 1.0 + age * RISE : -50; pos[k++] = s.z + Math.cos((age + j) * 5.3) * 0.25 * age;
            }
        }
        for (; k < n * 3; k += 3) { pos[k] = 0; pos[k + 1] = -50; pos[k + 2] = 0; }
        geo.attributes.position.needsUpdate = true; pts.visible = m > 0;
    }
    return { update, visible: () => pts.visible, debug: () => ({ visible: pts.visible, n: n, draw: 1, parent: pts.parent === L.root }), dispose() { pts.removeFromParent(); geo.dispose(); mat.dispose(); } };
}
