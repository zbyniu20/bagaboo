// ==========================================
// SCARY GTA: GANGI (3D i symulacja; reguły w czystym core/gtagangs.js, testy: tests/gangs.mjs). Członkowie to figury w stylu przechodniów: DWIE siatki instancjonowane (ciała z kurtką i opaską w kolorze frakcji
// oraz głowy), czyli +2 wywołania rysowania bez względu na liczbę (najwyżej 8 naraz, na Medium 6, na Low i w BagaBoo Games 0), ukrywane dalej niż 85 m. Bez ciał fizyki i bez wpisów w S.boxes.
// HOST (albo solo) symuluje gangsterów i liczy ich strzały z własnego widoku głów graczy (zasłanianie budynkami `lineBlocked`); obrażenia przekazuje wywołaniem api.hurt (ścieżka hurt/bust z powodem `shot`
// w levels/scarygta.js). GOŚĆ dostaje tylko migawkę (`apply`) i rysuje. Policja i gangi się nie biją.
// ==========================================
import { THREE, L } from './engine.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { SETTINGS, GAMES_CALM } from './settings.js';
import { lineBlocked } from './cityai.js';
import * as GA from './gtagangs.js';

const paint = (g, r, gr, b) => { const n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) { a[i * 3] = r; a[i * 3 + 1] = gr; a[i * 3 + 2] = b; } g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g; };
const box = (w, h, d, x, y, z, c) => paint(new THREE.BoxGeometry(w, h, d).translate(x, y, z), c[0], c[1], c[2]);
export const GANG_CAP = { high: 8, medium: 6, low: 0 };
export const gangCap = (quality, calm) => calm ? 0 : (GANG_CAP[quality] !== undefined ? GANG_CAP[quality] : GANG_CAP.medium);

// o: { api }; api: { hurt(id, dmg, from, gang), shot(x, z) (dźwięk), killed(m, by) opcjonalnie }
export function createGtaGangs(o) {
    const api = o.api, root = L.root, cap = gangCap(SETTINGS.quality, GAMES_CALM.on), MAXV = Math.max(1, GANG_CAP.high);
    const G = { geos: [], mats: [], members: [], view: new Map(), nextId: 1, planT: 0, spawnT: 0, losT: 0, plan: { leave: {}, drop: [], spawn: [] }, graph: null, t: 0, shots: 0, hits: 0, kills: 0 };
    const geo = (g) => { G.geos.push(g); return g; }, mat = (m) => { G.mats.push(m); return m; };
    // ciało: nogi (ciemne), kurtka (kolor frakcji), ręce, ręka z pistoletem, opaska na szyi (pełny kolor frakcji, jaśniejsza)
    const bodyG = geo(mergeGeometries([box(0.16, 0.78, 0.2, -0.1, 0.39, 0, [0.16, 0.16, 0.18]), box(0.16, 0.78, 0.2, 0.1, 0.39, 0, [0.16, 0.16, 0.18]), box(0.46, 0.64, 0.25, 0, 1.08, 0, [0.62, 0.62, 0.62]), box(0.11, 0.58, 0.13, -0.29, 1.06, 0, [0.5, 0.5, 0.5]),
        box(0.11, 0.5, 0.13, 0.29, 1.1, 0.12, [0.5, 0.5, 0.5]), box(0.05, 0.1, 0.2, 0.29, 1.28, 0.33, [0.06, 0.06, 0.07]), box(0.3, 0.1, 0.24, 0, 1.45, 0, [1, 1, 1])]));
    const headG = geo(paint(new THREE.SphereGeometry(0.12, 8, 6), 0.78, 0.74, 0.7));
    const bodyM = new THREE.InstancedMesh(bodyG, mat(new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false })), MAXV), headM = new THREE.InstancedMesh(headG, mat(new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false })), MAXV);
    const _c = new THREE.Color(), _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new THREE.Vector3(), _s1 = new THREE.Vector3(1, 1, 1), _s0 = new THREE.Vector3(0, 0, 0);
    for (const m of [bodyM, headM]) { m.frustumCulled = false; m.count = MAXV; m.visible = cap > 0; root.add(m); }
    for (let i = 0; i < MAXV; i++) { _m.compose(_p.set(0, -50, 0), _q.identity(), _s0); bodyM.setMatrixAt(i, _m); headM.setMatrixAt(i, _m); bodyM.setColorAt(i, _c.setRGB(1, 1, 1)); headM.setColorAt(i, _c.setRGB(1, 1, 1)); }
    const tint = {}; for (const g of GA.GANGS) tint[g.id] = [((g.hex >> 16) & 255) / 255, ((g.hex >> 8) & 255) / 255, (g.hex & 255) / 255];

    // rysowanie listy { x, z, yaw, gang, flash }
    function draw(list, cam) {
        for (let i = 0; i < MAXV; i++) {
            const m = list[i]; const far = m && cam && Math.hypot(m.x - cam.x, m.z - cam.z) > GA.MEMBER.DESPAWN - 5;
            if (!m || far) { bodyM.setMatrixAt(i, _m.compose(_p.set(0, -50, 0), _q.identity(), _s0)); headM.setMatrixAt(i, _m); continue; }
            _e.set(0, m.yaw, 0); _q.setFromEuler(_e);
            bodyM.setMatrixAt(i, _m.compose(_p.set(m.x, 0, m.z), _q, _s1)); const t = tint[m.gang] || [1, 1, 1], k = m.flash > 0 ? 2.6 : 1.5; bodyM.setColorAt(i, _c.setRGB(t[0] * k, t[1] * k, t[2] * k));
            headM.setMatrixAt(i, _m.compose(_p.set(m.x, 1.62, m.z), _q, _s1));
        }
        bodyM.instanceMatrix.needsUpdate = true; headM.instanceMatrix.needsUpdate = true; if (bodyM.instanceColor) bodyM.instanceColor.needsUpdate = true;
    }
    const lookOf = (p) => ({ x: p.x, y: p.head ? p.head.y : (p.y || 1.6), z: p.z });
    // ----- host / solo: symulacja. c: { players: [{ id, x, y, z, head?: {y}, rep, busted }], boxes, cam } -----
    function update(dt, c) {
        dt = Math.min(dt, 0.1); G.t += dt;
        if (cap <= 0 || !c || !c.players) { G.members.length = 0; draw([], c && c.cam); return; }
        if (!G.graph) G.graph = GA.graphOf();
        G.planT -= dt; G.spawnT -= dt;
        if (G.planT <= 0) {
            G.planT = 0.5; G.plan = GA.planRoster(G.members, c.players, true, cap);
            for (const id of G.plan.drop) { const m = G.members.find(q => q.id === id); if (m) m.gone = true; }
            if (G.spawnT <= 0 && G.plan.spawn.length) {
                const sp = G.plan.spawn[0], ow = c.players.find(q => q.id === sp.owner), spot = ow ? GA.spawnSpot(G.graph, sp.gang, ow.x, ow.z) : null;
                if (spot) { G.members.push(GA.newMember(G.nextId++, sp.gang, sp.owner, spot.x, spot.z, sp.attack)); G.spawnT = 1.2; }
            }
        }
        G.losT -= dt; const doLos = G.losT <= 0; if (doLos) G.losT = 0.25;
        for (const m of G.members) {
            const ow = c.players.find(q => q.id === m.owner); if (!ow) { m.gone = true; continue; }
            const dist = Math.hypot(ow.x - m.x, ow.z - m.z); if (dist > GA.MEMBER.DESPAWN) { m.gone = true; continue; }
            const hd = lookOf(ow);
            if (doLos || m.los === undefined) m.los = !ow.busted && dist < GA.MEMBER.RANGE + 6 && !lineBlocked([m.x, 1.4, m.z], [hd.x, hd.y - 0.1, hd.z], c.boxes || []);
            GA.memberStep(m, dt, { graph: G.graph, tx: ow.x, tz: ow.z, dist: dist, los: m.los, leave: !!G.plan.leave[m.id] });
            if (m.attack && !G.plan.leave[m.id]) {
                const r = GA.gangShotStep(m.sh, dt, { dist: dist, los: m.los && !ow.busted });
                if (r.fire) { m.flash = 0.12; G.shots++; if (api.shot) api.shot(m.x, m.z); if (r.hit) { G.hits++; api.hurt(ow.id, GA.MEMBER.DMG, { x: m.x, z: m.z }, m.gang); } }
            }
        }
        for (let i = G.members.length - 1; i >= 0; i--) if (G.members[i].gone) G.members.splice(i, 1);
        draw(G.members, c.cam);
    }
    // ----- gość: migawka od hosta -----
    function apply(list, dt, cam) {
        const seen = new Set();
        for (const e of list) { seen.add(e.id); let v = G.view.get(e.id); if (!v) { v = { x: e.x, z: e.z, yaw: e.yaw, gang: e.gang, flash: 0 }; G.view.set(e.id, v); } v.tx = e.x; v.tz = e.z; v.gang = e.gang; v.ty = e.yaw; if (e.flash) v.flash = 0.12; }
        for (const id of [...G.view.keys()]) if (!seen.has(id)) G.view.delete(id);
        const k = Math.min(1, (dt || 0.016) * 8);
        for (const v of G.view.values()) { v.x += (v.tx - v.x) * k; v.z += (v.tz - v.z) * k; let d = v.ty - v.yaw; d = Math.atan2(Math.sin(d), Math.cos(d)); v.yaw += d * k; v.flash = Math.max(0, v.flash - (dt || 0.016)); }
        draw(cap > 0 ? [...G.view.values()] : [], cam);
    }
    return {
        update, apply, cap,
        members: () => G.members,
        list: () => G.members.filter(m => !m.gone),
        // cele dla strzałów gracza: { id: 'g<id>', kind: 'gang', pos }
        targets: () => G.members.filter(m => !m.gone).map(m => ({ id: 'g' + m.id, kind: 'gang', pos: { x: m.x, z: m.z } })),
        // trafienie z broni gracza: { dead, m } albo null
        damage(tid, dmg) { const m = G.members.find(q => 'g' + q.id === tid); if (!m) return null; const r = GA.hitMember(m, dmg); if (r.dead) { m.gone = true; G.kills++; } return { dead: r.dead, m: m }; },
        snap: () => GA.snapMembers(G.members),
        // test: dodaj członka w znanym miejscu
        add(gang, owner, x, z, attack) { const m = GA.newMember(G.nextId++, gang, owner, x, z, attack !== false); G.members.push(m); return m.id; },
        debug: () => ({ n: G.members.filter(m => !m.gone).length, attack: G.members.filter(m => !m.gone && m.attack).length, view: G.view.size, shots: G.shots, hits: G.hits, kills: G.kills, cap: cap, draws: 2, visible: bodyM.visible }),
        clear() { G.members.length = 0; G.view.clear(); },
        show(v) { bodyM.visible = headM.visible = !!v && cap > 0; },   // test budżetu: przełącza obie siatki (różnica wywołań rysowania)
        dispose() { for (const m of [bodyM, headM]) { m.removeFromParent(); m.dispose(); } for (const g of G.geos) g.dispose(); for (const m of G.mats) m.dispose(); G.members.length = 0; G.view.clear(); }
    };
}
