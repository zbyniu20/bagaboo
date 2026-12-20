// ==========================================
// PODPOWIEDZI INTERAKCJI (3D): stała płaszczyzna przed oczami pod komunikatami (toast), dwa wiersze, przerysowywana tylko przy zmianie tekstu.
// Reguły wyboru, zmęczenie i lista zakazana są w czystym core/hintlogic.js. Kandydaci:
//  1) AUTOMATYCZNIE z tablic poziomu: L.portals (drzwi), terminale z przyciskami, L.throwables (piłki), L.ropes, L.trampolines,
//  2) RĘCZNIE: poziom dopisuje do L.hints { id, x, y, z albo pos() -> {x,y,z}, r, pri, group, vr, pc, when() } (czyszczone przy zmianie poziomu),
//  3) STAN: hintState(klucz, vr, pc) wołane co klatkę, gdy tryb jest aktywny (jazda, broń, latarka); świeci przez pierwsze sekundy po aktywacji.
// Teksty są po angielsku jak reszta gry; vr = wersja dla kontrolerów, pc = wersja dla klawiatury i myszy. Wyłącza je SETTINGS.hints (menu pauzy).
// ==========================================
import * as THREE from 'three';
import { camera, renderer, L, scene } from './engine.js';
import { SETTINGS } from './settings.js';
import { PAUSE } from './pause.js';
import { terminals } from './terminal.js';
import { LEVEL_BY_ID } from './registry.js';
import * as HL from './hintlogic.js';

const W = 1024, H = 176;
const cvs = document.createElement('canvas'); cvs.width = W; cvs.height = H;
const ctx = cvs.getContext('2d');
const tex = new THREE.CanvasTexture(cvs); tex.colorSpace = THREE.SRGBColorSpace;
const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthTest: false, depthWrite: false, toneMapped: false, opacity: 0 });
const mesh = new THREE.Mesh(new THREE.PlaneGeometry(0.6, 0.103), mat);
mesh.position.set(0, -0.235, -0.7); mesh.renderOrder = 998; mesh.visible = false; camera.add(mesh);

const S = { text: '', id: null, group: null, acc: 0, clock: 0, fatigue: HL.newFatigue(), state: HL.newState(), states: new Map(), shownState: false, vis: 0, lastPick: null };
const pool = []; let poolN = 0;
function cand(id, x, y, z, r, pri, group, vr, pc, view, fatigue) {
    const c = pool[poolN] || (pool[poolN] = {}); poolN++;
    c.id = id; c.x = x; c.y = y; c.z = z; c.r = r; c.pri = pri; c.group = group; c.vr = vr; c.pc = pc; c.view = view; c.fatigue = fatigue;
    return c;
}
const _p = new THREE.Vector3(), _h = new THREE.Vector3(), _f = new THREE.Vector3(), _b = new THREE.Vector3();

function draw(text) {
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = 'rgba(8,16,24,0.82)'; ctx.strokeStyle = '#7ad0ff'; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.roundRect(6, 6, W - 12, H - 12, 26); ctx.fill(); ctx.stroke();
    const lines = HL.wrap(text);
    let fs = lines.length > 1 ? 44 : 50;   // czcionka dopasowana do szerokości najdłuższego wiersza (bez ucinania)
    for (; fs > 24; fs -= 2) { ctx.font = 'bold ' + fs + 'px "Courier New", monospace'; if (lines.every(l => ctx.measureText(l).width <= W - 70)) break; }
    ctx.fillStyle = '#dff3ff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    const lh = lines.length > 1 ? Math.round(fs * 1.4) : 0;
    lines.forEach((ln, i) => ctx.fillText(ln, W / 2, H / 2 + (i - (lines.length - 1) / 2) * lh));
    tex.needsUpdate = true;
}

// Podpowiedź stanu: wołaj co klatkę, dopóki tryb trwa (np. 'drive'); po ~0,3 s bez wołania wygasa
export function hintState(key, vr, pc, pri) {
    let e = S.states.get(key); if (!e) { e = { vr: vr, pc: pc, pri: pri || 0, t: 0 }; S.states.set(key, e); }
    e.vr = vr; e.pc = pc; e.pri = pri || 0; e.t = S.clock;
}

function collect() {
    poolN = 0;
    for (const p of L.portals) {
        if (!p.box3 || HL.isBanned('portal:' + p.target)) continue;
        p.box3.getCenter(_b);
        const lv = LEVEL_BY_ID[p.target], name = (lv && lv.name) || p.target, locked = p.cond && !p.cond();
        const t = locked ? (typeof p.deny === 'string' ? p.deny : 'This door is locked.') : 'Walk through the door: ' + name;
        cand('portal:' + p.target, _b.x, _b.y, _b.z, 3.6, locked ? 3 : 2, locked ? 'portal-locked' : 'portal', t, t, true);
    }
    for (const t of terminals) {
        if (!t.meshes || !t.buttons || !t.buttons.length) continue;
        for (const m of t.meshes) {
            let o = m, ok = true;
            while (o) { if (o.visible === false || o === camera) { ok = false; break; } if (o === scene) break; o = o.parent; }
            if (!ok || o !== scene) continue;
            m.getWorldPosition(_p);
            cand('terminal', _p.x, _p.y, _p.z, 3.2, 1, 'terminal', 'Point at the screen and pull the trigger', 'Aim the dot at the screen and click', true);
        }
    }
    for (const m of L.throwables) {
        if (!m.visible || (m.userData && m.userData.id === L.heldId)) continue;
        m.getWorldPosition(_p);
        cand('throw', _p.x, _p.y, _p.z, 1.8, 1, 'throw', 'Hold the grip to pick it up, let go to throw', 'Press E to pick it up, release E to throw', true);
    }
    for (const r of L.ropes) { if (r.mesh) { r.mesh.getWorldPosition(_p); cand('rope', _p.x, _p.y, _p.z, 2.2, 1, 'rope', 'Grab the rope with the grip and swing', 'Hold E near the rope to grab it', true); } }
    for (const t of L.trampolines) { if (t.box3) { t.box3.getCenter(_b); cand('trampoline', _b.x, _b.y, _b.z, 3.5, 1, 'trampoline', 'Land on the pad to bounce high', 'Land on the pad to bounce high', false); } }
    for (const h of L.hints) {
        if (h.when && !h.when()) continue;
        if (h.dyn) { const q = h.dyn(); if (q) cand(q.id, q.x, q.y, q.z, q.r || 4, q.pri || 3, q.group || q.id, q.vr, q.pc, q.view, q.fatigue); continue; }   // dyn: wpis liczy treść i miejsce sam (np. auto)
        let x = h.x, y = h.y, z = h.z;
        if (h.pos) { const q = h.pos(); if (!q) continue; x = q.x; y = q.y; z = q.z; }
        const t = h.text;
        cand(h.id, x, y, z, h.r || 3, h.pri || 2, h.group || h.id, h.vr || t, h.pc || t, h.view, h.fatigue);
    }
}

export function updateHints(dt) {
    S.clock += dt;
    const vr = renderer.xr.isPresenting;
    if (L.onKeyG) hintState('lamp', 'Right trigger: lamp on and off', 'G: lamp on and off', 1);   // poziomy z latarką na hełmie (kopalnia, LAB, hotel)
    // 1) stan (najwyższy priorytet, jeśli jeszcze świeci)
    let key = null, best = null;
    for (const [k, e] of S.states) { if (S.clock - e.t > 0.3) { S.states.delete(k); continue; } if (!best || e.pri >= best.pri) { best = e; key = k; } }
    const on = SETTINGS.hints !== false && !PAUSE.on;   // przy otwartym menu pauzy nic nie podpowiadamy (menu to też terminal, dymek zasłaniał jego wiersze)
    const showState = on && HL.stateStep(S.state, key, dt) && !!best;
    let text = '', id = null, group = null;
    if (showState) { text = HL.textFor(best, vr); id = 'state:' + key; }
    else if (on) {
        S.acc += dt;
        if (S.acc >= 1 / HL.HINT.HZ) {
            S.acc = 0;
            camera.getWorldPosition(_h); camera.getWorldDirection(_f);
            collect();
            const i = HL.pickHint(pool, poolN, _h, _f, S.id, S.fatigue);
            if (i >= 0) { const c = pool[i]; S.lastPick = { id: c.id, group: c.group || c.id, text: HL.textFor(c, vr) }; } else S.lastPick = null;
        }
        if (S.lastPick) { text = S.lastPick.text; id = S.lastPick.id; group = S.lastPick.group; }
    }
    if (id !== S.id) S.id = id;
    if (text && text !== S.text) { S.text = text; draw(text); }
    if (group) HL.fatigueAdd(S.fatigue, group, dt);
    S.vis += ((text ? 1 : 0) - S.vis) * Math.min(1, dt * 8);
    mat.opacity = S.vis; mesh.visible = S.vis > 0.02;
}

// Podpowiedź przy najbliższym widocznym obiekcie z listy (np. zasilacze w kopalni): list() zwraca tablicę Object3D, ukryte (zebrane) są pomijane
export function hintMeshes(id, group, list, text, r, pri) {
    const hv = new THREE.Vector3(), q = new THREE.Vector3();
    L.hints.push({ dyn: () => {
        const arr = list(); if (!arr) return null;
        camera.getWorldPosition(hv); let b = null, bd = r * r;
        for (const m of arr) { if (!m || !m.visible) continue; m.getWorldPosition(q); const d = (q.x - hv.x) ** 2 + (q.z - hv.z) ** 2; if (d < bd) { bd = d; b = m; } }
        if (!b) return null; b.getWorldPosition(q);
        return { id: id, group: group, x: q.x, y: q.y, z: q.z, r: r, pri: pri || 3, vr: text, pc: text };
    } });
}

// Do testów
export const hintDebug = () => ({ text: S.id ? S.text : '', id: S.id, visible: mesh.visible, state: S.state.key, tired: Object.assign({}, S.fatigue), count: L.hints.length });
export const debugHint = () => ({ text: S.text, shown: mesh.visible });   // dla testów
export function hintsReset() { S.fatigue = HL.newFatigue(); S.state = HL.newState(); S.states.clear(); S.id = null; S.text = ''; S.lastPick = null; }
