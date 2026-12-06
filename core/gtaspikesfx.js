// ==========================================
// SCARY GTA: KOLCZATKI (3D; reguły w czystym core/gtaspikes.js, testy: tests/logic.mjs). Jedna siatka instancjonowana (+1 wywołanie rysowania, najwyżej SP.MAX sztuk): ciemna listwa z dwoma rzędami
// srebrnych kolców w poprzek ulicy. Tylko wizualne i stałe (bez migotania): bez ciała fizyki i bez wpisu w przeszkodach; efekt dla kierowcy liczy lokalnie core/gtaspikes.js (`hitStep`).
// ==========================================
import { THREE, L } from './engine.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import * as SK from './gtaspikes.js';

const paint = (g, r, gr, b) => { const n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) { a[i * 3] = r; a[i * 3 + 1] = gr; a[i * 3 + 2] = b; } g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g; };
const DARK = [0.06, 0.06, 0.08], STEEL = [0.78, 0.8, 0.85], LAMP = [2.2, 0.2, 0.1];

export function createGtaSpikes() {
    const parts = [], len = SK.SP.HALF * 2, n = 16;
    parts.push(paint(new THREE.BoxGeometry(0.9, 0.07, len).translate(0, 0.035, 0), DARK[0], DARK[1], DARK[2]));
    for (const dx of [-0.2, 0.2]) for (let i = 0; i < n; i++) {
        const z = -len / 2 + (i + 0.5) * (len / n);
        parts.push(paint(new THREE.ConeGeometry(0.07, 0.34, 4).translate(dx, 0.24, z), STEEL[0], STEEL[1], STEEL[2]));
    }
    for (const sgn of [-1, 1]) parts.push(paint(new THREE.BoxGeometry(0.16, 0.16, 0.16).translate(0, 0.14, sgn * (len / 2 + 0.2)), LAMP[0], LAMP[1], LAMP[2]));   // dwa stałe czerwone światełka na końcach
    const geo = mergeGeometries(parts); for (const g of parts) g.dispose();
    const mat = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }), mesh = new THREE.InstancedMesh(geo, mat, SK.SP.MAX);
    mesh.frustumCulled = false; mesh.count = 0; mesh.visible = false; L.root.add(mesh);
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), p = new THREE.Vector3(), s = new THREE.Vector3(1, 1, 1);
    let key = '';
    // nodes: indeksy węzłów grafu ulic (z decyzji hosta albo z migawki po cleanSpikes); długi bok pasa jest w poprzek ulicy: wzdłuż Z, gdy ulica biegnie wzdłuż X
    function sync(nodes) {
        const k = nodes.join(','); if (k === key) return; key = k;
        let c = 0;
        for (const i of nodes) { const pos = SK.nodePos(i); if (!pos) continue; e.set(0, SK.streetAlongX(i) ? 0 : Math.PI / 2, 0); q.setFromEuler(e); mesh.setMatrixAt(c++, m4.compose(p.set(pos.x, 0, pos.z), q, s)); }
        mesh.count = c; mesh.visible = c > 0; mesh.instanceMatrix.needsUpdate = true;
    }
    return {
        sync,
        debug: () => ({ count: mesh.count, visible: mesh.visible, parent: mesh.parent === L.root }),
        dispose() { mesh.removeFromParent(); mesh.dispose(); geo.dispose(); mat.dispose(); }
    };
}
