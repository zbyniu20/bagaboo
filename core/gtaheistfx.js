// ==========================================
// SCARY GTA: NAPADY W KAŻDEJ DZIELNICY (3D i zapis; reguły w czystym core/gtaheists.js, testy: tests/logic.mjs (blok "napady"), w przeglądarce tests/heists.mjs).
// Jedna scalona siatka z kolorami w wierzchołkach dla WSZYSTKICH budynków napadów (gabloty jubilerów, lady stacji, klatki kasyn, kasy sklepów; materiał bez oświetlenia, żeby było widać w ciemnym wnętrzu)
// i jeden pasek postępu nad celem: razem +2 wywołania rysowania bez względu na liczbę budynków.
// Dotyk dłonią i odległość głowy liczy KAŻDY klient lokalnie (dłonie przez `touching` z core/gtaprops.js, głowa z `api.head`), ale tylko w budynkach bliżej niż 16 m. Alarm idzie przez `api.alarm(id)`
// (host: ciepło i hałas, gość: żądanie `ev heist` z id napadu, które host sprawdza z własnego widoku głowy gościa). Wypłata przez `claimHeist` (raz na dobę na budynek i najwyżej DAILY_MAX łącznie),
// tylko gdy `api.canPay()` (bez mutatora i bez rundy trybu).
// ==========================================
import { THREE, L } from './engine.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { toast } from './terminal.js';
import { addBones, dailyDate } from './economy.js';
import { getGta, setGta, earnBucks, markRep } from './gtastore.js';
import * as GG from './gtagangs.js';
import { touching } from './gtaprops.js';
import * as H from './gtaheists.js';

const paint = (g, r, gr, b) => { const n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) { a[i * 3] = r; a[i * 3 + 1] = gr; a[i * 3 + 2] = b; } g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g; };
const box = (x0, x1, y0, y1, z0, z1, c) => paint(new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0).translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2).toNonIndexed(), c[0], c[1], c[2]);
const TILL = { gas: [0.3, 1.3, 0.5], casino: [1.4, 1.1, 0.2], shop: [0.3, 1.3, 0.5] };

// o: { buildings, api: { head() -> {x,y,z}, alarm(id), canPay() -> bool } }
export function createGtaHeists(o) {
    const sp = H.heistSpots(o.buildings), list = H.heistList(sp), api = o.api, parts = [], jobs = {}, seenToast = {}, ctr = {};
    for (const s of list) { jobs[s.id] = H.newJob(); seenToast[s.id] = -9; ctr[s.id] = H.centerOf(s.b); }
    for (const s of list) {
        if (s.cases) for (const c of s.cases) { const r = c.rect; parts.push(box(r.x0, r.x1, 0, 0.9, r.z0, r.z1, [0.08, 0.1, 0.14]), box(r.x0 + 0.05, r.x1 - 0.05, 0.9, 1.05, r.z0 + 0.05, r.z1 - 0.05, [0.2, 0.95, 1.2])); }
        else {
            const r = s.counter, t = s.till, tc = TILL[s.type];
            if (s.type === 'gas') parts.push(box(r.x0, r.x1, 0, 1.0, r.z0, r.z1, [0.22, 0.14, 0.08]), box(t.x - 0.25, t.x + 0.25, 1.0, 1.2, t.z - 0.2, t.z + 0.2, tc));
            else if (s.type === 'casino') parts.push(box(r.x0, r.x1, 0, 1.0, r.z0, r.z1, [0.3, 0.05, 0.12]), box(r.x0 + 0.1, r.x1 - 0.1, 1.0, 1.08, r.z0 + 0.1, r.z1 - 0.1, [1.2, 0.9, 0.2]), box(t.x - 0.25, t.x + 0.25, 1.08, 1.2, t.z - 0.2, t.z + 0.2, tc));
            else parts.push(box(t.x - 0.25, t.x + 0.25, 1.1, 1.3, t.z - 0.2, t.z + 0.2, tc));   // kasa stoi na istniejącej ladzie sklepu
        }
    }
    const geo = parts.length ? mergeGeometries(parts) : null; for (const g of parts) g.dispose();
    const mat = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }), mesh = geo ? new THREE.Mesh(geo, mat) : null;
    if (mesh) { mesh.frustumCulled = false; L.root.add(mesh); }
    const barGeo = new THREE.BoxGeometry(1, 0.1, 0.1), barMat = new THREE.MeshBasicMaterial({ color: 0xff4a2a, toneMapped: false, depthTest: false }), bar = new THREE.Mesh(barGeo, barMat);
    bar.visible = false; bar.renderOrder = 997; bar.frustumCulled = false; L.root.add(bar);
    const target = (id) => { const s = sp[id]; return s.cases ? { x: s.cases[1].x, y: 1.9, z: s.cases[1].z } : { x: s.till.x, y: 1.9, z: s.till.z }; };
    const label = (id) => H.HEIST.NAME[H.typeOf(id)];
    function finish(id, ev) {
        const t = H.typeOf(id);
        if (ev === 'start') { api.alarm(id); toast(t === 'jewelry' ? 'Alarm! Touch all three cases before time runs out' : t === 'casino' ? 'Alarm! Hold the cage until the safe opens' : 'Alarm! Stay by the register until the drawer opens', '#ff6a6a'); }
        else if (ev === 'fail') toast('The ' + label(id).toLowerCase() + ' job failed', '#ffb030');
        else if (ev === 'done') {
            { const gang = GG.gangOfHeist(id); if (gang !== GG.NEUTRAL) { const was = GG.repState(getGta().rep[gang]), rep = markRep({ type: 'heist', gang: gang }); if (was !== 'hostile' && GG.repState(rep[gang]) === 'hostile') toast(GG.gangName(gang) + ' want you dead now', '#ff6a6a'); } }   // gangi: zdarzenie `rep` (wypłaty bez zmian)
            const gta = getGta(), today = dailyDate();
            if (!api.canPay()) { toast('Job done, but no payout during a mutator or a mode round', '#ffd27a'); return; }
            const r = H.claimHeist(gta, today, id);
            if (r.ok) { setGta(r.gta); addBones(r.bones, label(id) + ' job'); earnBucks(r.bucks); toast(label(id) + ' robbed! +' + r.bones, '#9aff60'); }
            else toast(r.reason === 'limit' ? 'You have done enough jobs today' : 'Already robbed today', '#ffd27a');
        }
    }
    function update(dt, clock) {
        const head = api.head(); if (!head) return; let shown = null; const gta = getGta(), today = dailyDate(), limit = H.limitReached(gta, today);
        for (const s of list) {
            const id = s.id, c = ctr[id], far = Math.hypot(head.x - c.x, head.z - c.z) > 16;
            if (far) { if (jobs[id].ph === 'run') jobs[id] = H.newJob(); continue; }
            const done = H.doneToday(gta, today, id) || limit;
            let ev, hasTouch;
            if (s.cases) { let touch = -1; for (let i = 0; i < 3; i++) if (touching(s.cases[i].x, s.cases[i].y, s.cases[i].z, H.HEIST.TOUCH)) { touch = i; break; } ev = { touch: touch }; hasTouch = touch >= 0; }
            else { const t = s.till; ev = { touch: touching(t.x, t.y, t.z, H.HEIST.TOUCH), near: Math.hypot(head.x - t.x, head.z - t.z) < H.HEIST.NEAR }; hasTouch = ev.touch; }
            if (done && jobs[id].ph === 'idle') { if (hasTouch && clock - seenToast[id] > 6) { seenToast[id] = clock; toast(limit && !H.doneToday(gta, today, id) ? 'You have done enough jobs today' : 'You already robbed this place today', '#ffd27a'); } continue; }
            const r = s.cases ? H.jewelStep(jobs[id], dt, ev) : H.tillStep(jobs[id], dt, ev, H.holdOf(id));
            jobs[id] = r.st; if (r.event) finish(id, r.event);
            if (jobs[id].ph === 'run') shown = id;
        }
        if (shown) { const p = H.progress(shown, jobs[shown]), t = target(shown); bar.visible = true; bar.scale.x = Math.max(0.02, 1.4 * p); bar.position.set(t.x, t.y, t.z); } else bar.visible = false;
    }
    return {
        update, jobs: () => jobs, spots: () => sp,
        debug: () => { const out = { bar: bar.visible, barScale: bar.scale.x, mesh: !!mesh && mesh.parent === L.root, draw: (mesh ? 1 : 0) + 1, count: list.length }; for (const s of list) out[s.id] = Object.assign({}, jobs[s.id]); return out; },
        dispose() { if (mesh) { mesh.removeFromParent(); mesh.geometry.dispose(); } mat.dispose(); bar.removeFromParent(); barGeo.dispose(); barMat.dispose(); }
    };
}
