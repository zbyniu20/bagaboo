// ==========================================
// SCARY GTA: NAPADY NA JUBILERA I STACJĘ (3D i zapis; reguły w czystym core/gtaheists.js, testy: tests/logic.mjs (blok "napady"), w przeglądarce tests/heists.mjs).
// Jedna scalona siatka z kolorami w wierzchołkach (trzy gabloty i lada z kasą; materiał bez oświetlenia, żeby było widać w ciemnym wnętrzu) i jeden pasek postępu nad celem: razem +2 wywołania rysowania.
// Dotyk dłonią i odległość głowy liczy KAŻDY klient lokalnie (dłonie przez `touching` z core/gtaprops.js, głowa z `api.head`). Alarm idzie przez `api.alarm(id)` (host: ciepło i hałas, gość: żądanie `ev heist`,
// które host sprawdza z własnego widoku głowy gościa). Wypłata raz na dobę przez `claimHeist`, tylko gdy `api.canPay()` (bez mutatora i bez rundy trybu).
// ==========================================
import { THREE, L } from './engine.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { toast } from './terminal.js';
import { addBones, dailyDate } from './economy.js';
import { getGta, setGta, earnBucks } from './gtastore.js';
import { PAYOUT } from './ammulogic.js';
import { touching } from './gtaprops.js';
import * as H from './gtaheists.js';

const paint = (g, r, gr, b) => { const n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) { a[i * 3] = r; a[i * 3 + 1] = gr; a[i * 3 + 2] = b; } g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g; };
const box = (x0, x1, y0, y1, z0, z1, c) => paint(new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0).translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2).toNonIndexed(), c[0], c[1], c[2]);

// o: { buildings, api: { head() -> {x,y,z}, alarm(id), canPay() -> bool } }
export function createGtaHeists(o) {
    const sp = H.heistSpots(o.buildings), api = o.api, parts = [], jobs = { jewelry: H.newJob(), gas: H.newJob() }, seenToast = { jewelry: -9, gas: -9 };
    if (sp.jewelry) for (const c of sp.jewelry.cases) { const r = c.rect; parts.push(box(r.x0, r.x1, 0, 0.9, r.z0, r.z1, [0.08, 0.1, 0.14]), box(r.x0 + 0.05, r.x1 - 0.05, 0.9, 1.05, r.z0 + 0.05, r.z1 - 0.05, [0.2, 0.95, 1.2])); }
    if (sp.gas) { const r = sp.gas.counter, t = sp.gas.till; parts.push(box(r.x0, r.x1, 0, 1.0, r.z0, r.z1, [0.22, 0.14, 0.08]), box(t.x - 0.25, t.x + 0.25, 1.0, 1.2, t.z - 0.2, t.z + 0.2, [0.3, 1.3, 0.5])); }
    const geo = parts.length ? mergeGeometries(parts) : null; for (const g of parts) g.dispose();
    const mat = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }), mesh = geo ? new THREE.Mesh(geo, mat) : null;
    if (mesh) { mesh.frustumCulled = false; L.root.add(mesh); }
    const barGeo = new THREE.BoxGeometry(1, 0.1, 0.1), barMat = new THREE.MeshBasicMaterial({ color: 0xff4a2a, toneMapped: false, depthTest: false }), bar = new THREE.Mesh(barGeo, barMat);
    bar.visible = false; bar.renderOrder = 997; bar.frustumCulled = false; L.root.add(bar);
    const target = (id) => id === 'jewelry' ? { x: sp.jewelry.cases[1].x, y: 1.9, z: sp.jewelry.cases[1].z } : { x: sp.gas.till.x, y: 1.9, z: sp.gas.till.z };
    function finish(id, ev) {
        if (ev === 'start') { api.alarm(id); toast(id === 'jewelry' ? 'Alarm! Touch all three cases before time runs out' : 'Alarm! Stay by the register until the drawer opens', '#ff6a6a'); }
        else if (ev === 'fail') toast('The ' + H.HEIST.NAME[id].toLowerCase() + ' job failed', '#ffb030');
        else if (ev === 'done') {
            const gta = getGta(), today = dailyDate();
            if (!api.canPay()) { toast('Job done, but no payout during a mutator or a mode round', '#ffd27a'); return; }
            const r = H.claimHeist(gta, today, id);
            if (r.ok) { setGta(r.gta); addBones(r.bones, H.HEIST.NAME[id] + ' job'); earnBucks(id === 'jewelry' ? PAYOUT.jewel : PAYOUT.gas); toast(H.HEIST.NAME[id] + ' robbed! +' + r.bones, '#9aff60'); } else toast('Already robbed today', '#ffd27a');
        }
    }
    function update(dt, clock) {
        const head = api.head(); if (!head) return; let shown = null;
        for (const id of H.HEIST.IDS) {
            if (!sp[id]) continue;
            const c = H.centerOf(sp[id].b), far = Math.hypot(head.x - c.x, head.z - c.z) > 16;
            if (far) { if (jobs[id].ph === 'run') jobs[id] = H.newJob(); continue; }
            const gta = getGta(), today = dailyDate(), done = H.doneToday(gta, today, id);
            let touch = -1, ev;
            if (id === 'jewelry') { const cs = sp.jewelry.cases; for (let i = 0; i < 3; i++) if (touching(cs[i].x, cs[i].y, cs[i].z, H.HEIST.TOUCH)) { touch = i; break; } ev = { touch: touch }; }
            else { const t = sp.gas.till; ev = { touch: touching(t.x, t.y, t.z, H.HEIST.TOUCH), near: Math.hypot(head.x - t.x, head.z - t.z) < H.HEIST.NEAR }; }
            const hasTouch = id === 'jewelry' ? ev.touch >= 0 : ev.touch;
            if (done && jobs[id].ph === 'idle') { if (hasTouch && clock - seenToast[id] > 6) { seenToast[id] = clock; toast('You already robbed this place today', '#ffd27a'); } continue; }
            const r = id === 'jewelry' ? H.jewelStep(jobs[id], dt, ev) : H.tillStep(jobs[id], dt, ev);
            jobs[id] = r.st; if (r.event) finish(id, r.event);
            if (jobs[id].ph === 'run') shown = id;
        }
        if (shown) { const p = H.progress(shown, jobs[shown]), t = target(shown); bar.visible = true; bar.scale.x = Math.max(0.02, 1.4 * p); bar.position.set(t.x, t.y, t.z); } else bar.visible = false;
    }
    return {
        update, jobs: () => jobs, spots: () => sp,
        debug: () => ({ jewelry: Object.assign({}, jobs.jewelry), gas: Object.assign({}, jobs.gas), bar: bar.visible, barScale: bar.scale.x, mesh: !!mesh && mesh.parent === L.root, draw: (mesh ? 1 : 0) + 1 }),
        dispose() { if (mesh) { mesh.removeFromParent(); mesh.geometry.dispose(); } mat.dispose(); bar.removeFromParent(); barGeo.dispose(); barMat.dispose(); }
    };
}
