// ==========================================
// SCARY GTA: ZNACZNIKI NAPADU Z PLANEM (3D; reguły w czystym core/gtaheistplan.js). Pierścień na ziemi i słup światła nad każdym aktywnym zadaniem (przygotowanie: do czterech, włamanie: skarbiec,
// ucieczka: auto albo drzwi EXIT na pirsie). DWIE siatki instancjonowane (pierścienie i słupy) = +2 wywołania rysowania, tylko w rundzie trybu. Słup rośnie i bieleje z postępem zadania.
// Bez sieci i bez fizyki: lista znaczników przychodzi z planu (host liczy, goście dostają migawkę `hz`). Nie migają (komfort VR): jasność jest stała.
// ==========================================
import { THREE, L } from './engine.js';

const COLORS = { alarm: 0x40c0ff, cache: 0xffb040, ids: 0xc080ff, getaway: 0x60ff90, vault: 0xffe040, exit: 0x7fffd0, pickup: 0xffd040, dropoff: 0x40ff90 };   // pickup i dropoff: prace dorywcze (core/gtajobs.js), ten sam zestaw znaczników
const MAXN = 5, BASE_Y = 0.12;
export function createPlanMarks() {
    const ringGeo = new THREE.TorusGeometry(1, 0.07, 6, 44).rotateX(Math.PI / 2), beamGeo = new THREE.CylinderGeometry(1, 1, 1, 28, 1, true).translate(0, 0.5, 0);
    const ringMat = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false, fog: false });
    const beamMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.2, side: THREE.DoubleSide, depthWrite: false, toneMapped: false, fog: false, blending: THREE.AdditiveBlending });
    const rings = new THREE.InstancedMesh(ringGeo, ringMat, MAXN), beams = new THREE.InstancedMesh(beamGeo, beamMat, MAXN);
    for (const m of [rings, beams]) { m.frustumCulled = false; m.count = 0; m.visible = false; L.root.add(m); }
    beams.renderOrder = 5;
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), pos = new THREE.Vector3(), sc = new THREE.Vector3(), col = new THREE.Color(), white = new THREE.Color(0xffffff);
    let n = 0;
    return {
        // list: [{ x, z, r, kind, pct }] (z core/gtaheistplan.js markers)
        update(list) {
            n = Math.min(MAXN, list ? list.length : 0);
            for (let i = 0; i < n; i++) {
                const k = list[i], pct = Math.max(0, Math.min(1, k.pct || 0)); pos.set(k.x, BASE_Y, k.z);
                sc.set(k.r, 1, k.r); m4.compose(pos, q.identity(), sc); rings.setMatrixAt(i, m4);
                sc.set(k.r * 0.92, 5 + pct * 14, k.r * 0.92); m4.compose(pos, q.identity(), sc); beams.setMatrixAt(i, m4);
                col.setHex(COLORS[k.kind] || 0xffffff).lerp(white, pct * 0.6); rings.setColorAt(i, col); beams.setColorAt(i, col);
            }
            for (const m of [rings, beams]) { m.count = n; m.visible = n > 0; if (n) { m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; } }
        },
        debug: () => ({ count: n, calls: n > 0 ? 2 : 0 }),
        dispose() { L.root.remove(rings, beams); rings.dispose(); beams.dispose(); ringGeo.dispose(); beamGeo.dispose(); ringMat.dispose(); beamMat.dispose(); }
    };
}
