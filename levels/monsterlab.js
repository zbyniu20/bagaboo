// ==========================================
// UKRYTY POZIOM: LABORATORIUM POTWORÓW (Monster Lab), wejście drzwiami LAB w poczekalni Become the Monster (levels/monster.js, sala głosowania).
// Edytor: terminal przy stole obrotowym, na którym stoi twój potwór. Sześć gniazd części (< >), kolor, nazwa z listy, losowanie, trzy sloty i USE
// (ten potwór wychodzi w rundzie). Budżet części i statystyki liczy core/mlablogic.js, model składa core/mlabmodel.js, zapis SAVE.mlab (patchMlab).
// Komora testów (wschód, za szybą): twój potwór goni trzy manekiny (chamberStep), wynik w sekundach; liczone lokalnie u każdego gracza.
// Bestiariusz graczy (zachodnia ściana): tablica i trzy gabloty. W grupie potwory graczy z pokoju (gość wysyła swój wpis, host czyści i rozsyła listę),
// solo twoje trzy sloty. Liczniki rund są z zapisu każdego gracza (lokalne, niesprawdzane). Wyjście: drzwi EXIT na południu, z powrotem do poczekalni.
// ==========================================
import { THREE, L, tex, addInstancedBlocks } from '../core/engine.js';
import { Terminal, terminals, AMBER, AMBER_DIM, GOLD, OK_COL, BAD_COL } from '../core/terminal.js';
import { buildDoor } from '../core/levelkit.js';
import { getMlab, patchMlab } from '../core/economy.js';
import { buildMonsterModel } from '../core/mlabmodel.js';
import { pulseAt } from '../core/huntlogic.js';
import * as M from '../core/mlablogic.js';
import * as N from '../core/network.js';
import * as SFX from '../core/audio.js';

export const info = { id: 'monsterlab', name: 'Monster Lab', spawn: [0, 1.0, 5.5] };
let S = null;
const W = 10, D = 8, H = 4.5;
const PED = [-2.4, -1.2], CASES = [[-9.2, -5.4], [-9.2, -2.6], [-9.2, 0.2]];
const STAT_COL = { speed: '#7fd0ff', reach: '#ff9a4a', sniff: '#9aff60', stealth: '#c8a0ff' };

export function build() {
    L.spawn = info.spawn.slice();
    L.bounds = { minX: -W + 0.4, maxX: W - 0.4, minZ: -D + 0.4, maxZ: D - 0.4, maxY: H - 0.3 };
    S = { clock: 0, netT: 0, sendT: 0, terms: [], model: null, modelKey: '', cases: [], caseKey: '', board: {}, entries: {}, lastHostMsg: -10, ch: null, chBest: null, chModel: null, chKey: '', nameI: 0 };
    buildRoom();
    S.ed = addTerm(drawEditor, 1024, 800, 2.0, 1.5625, -5.4, 1.55, 0.6, 0.55);   // obok stołu, skośnie do gracza: potwór na stole zostaje widoczny
    S.ct = addTerm(drawChamber, 768, 480, 1.6, 1.0, 6, 3.35, 2.25, 0);   // nad szybą komory: widać i tablicę, i pościg
    S.bt = addTerm(drawBoard, 900, 640, 2.4, 1.71, -9.93, 2.6, 3.2, Math.PI / 2);
    // Manekiny komory: jedna siatka instancji (świecą w pulsie węchu)
    const dg = new THREE.CapsuleGeometry(0.22, 0.9, 4, 8); dg.translate(0, 0.67, 0);
    S.dummies = new THREE.InstancedMesh(dg, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.6 }), M.CH.DUMMIES); S.dummies.frustumCulled = false; L.root.add(S.dummies);
    resetChamber(false);
    buildDoor({ x: 0, z: D - 0.03, rotY: Math.PI, label: 'EXIT', color: '#9aff60', glow: 0x60ff80, wood: 0x2a3a2a, light: true, portal: { target: 'monster', spawn: M.ARRIVAL_FROM_LAB } });
    N.onLevelMsg(onNet);
}
function addTerm(draw, cw, ch, w, h, x, y, z, rotY) { const t = new Terminal(draw, cw, ch), m = t.createMesh(w, h); m.position.set(x, y, z); m.rotation.y = rotY; L.root.add(m); S.terms.push(t); return t; }
function buildRoom() {
    const wall = 0x3a4440, b = [];
    b.push({ x: 0, y: -0.1, z: 0, w: 2 * W, h: 0.2, d: 2 * D, color: 0x2a302e }, { x: 0, y: H + 0.1, z: 0, w: 2 * W, h: 0.2, d: 2 * D, color: 0x1a201e });
    b.push({ x: 0, y: H / 2, z: -D - 0.1, w: 2 * W, h: H, d: 0.2, color: wall }, { x: 0, y: H / 2, z: D + 0.1, w: 2 * W, h: H, d: 0.2, color: wall });
    b.push({ x: -W - 0.1, y: H / 2, z: 0, w: 0.2, h: H, d: 2 * D, color: wall }, { x: W + 0.1, y: H / 2, z: 0, w: 0.2, h: H, d: 2 * D, color: wall });
    b.push({ x: PED[0], y: 0.2, z: PED[1], w: 1.6, h: 0.4, d: 1.6, color: 0x5a6460 });   // stół obrotowy
    for (const [x, z] of CASES) b.push({ x: x + 0.2, y: 0.35, z: z, w: 1.0, h: 0.7, d: 1.6, color: 0x4a3a2a });   // postumenty gablot
    const C = M.CHAMBER;   // niska ścianka komory testów (gracz patrzy przez nią, nie wchodzi)
    b.push({ x: (C.x0 + C.x1) / 2, y: 0.55, z: C.z1 + 0.15, w: C.x1 - C.x0 + 0.3, h: 1.1, d: 0.2, color: 0x5a6a66 }, { x: C.x0 - 0.15, y: 0.55, z: (C.z0 + C.z1) / 2, w: 0.2, h: 1.1, d: C.z1 - C.z0, color: 0x5a6a66 });
    addInstancedBlocks(b, tex.floor);
    const glass = new THREE.Mesh(new THREE.BoxGeometry(C.x1 - C.x0, 1.6, 0.04), new THREE.MeshStandardMaterial({ color: 0x9adfd0, transparent: true, opacity: 0.12, roughness: 0.05, depthWrite: false }));
    glass.position.set((C.x0 + C.x1) / 2, 1.9, C.z1 + 0.15); L.root.add(glass);
    for (const [x, z, c] of [[-2.4, -1, 0x80ffb0], [6, -2.5, 0xa0d0ff], [-8, -2.6, 0xffd090]]) { const l = new THREE.PointLight(c, 9, 12, 1.6); l.position.set(x, H - 0.6, z); L.root.add(l); }
}

// ---------- EDYTOR ----------
const cur = () => { const st = getMlab(); return { st, b: M.activeBuild(st) }; };
function setBuild(nb) { const st = getMlab(); st.slots[st.cur] = nb; patchMlab(st); S.ed.dirty = true; S.ct.dirty = true; SFX.beep && SFX.beep(700, 0.03, 0.05); }
function drawEditor(t) {
    const { st, b } = cur(), s = M.statsOf(b), cost = M.costOf(b);
    t.background(); t.header('MONSTER LAB: ' + b.n.toUpperCase(), 'budget ' + cost + ' / ' + M.MLAB.BUDGET, cost > M.MLAB.BUDGET ? BAD_COL : GOLD);
    for (let i = 0; i < M.MLAB.SLOTS; i++) t.btn('slot' + i, 24 + i * 120, 84, 110, 50, 'M' + (i + 1), () => { const q = getMlab(); q.cur = i; patchMlab(q); S.ed.dirty = true; S.ct.dirty = true; }, { active: st.cur === i, size: 24 });
    t.text('This one goes hunting in Become the Monster.', 400, 109, 20, AMBER_DIM);
    M.SLOTS.forEach((k, i) => {
        const y = 150 + i * 72, q = M.partOf(b, k);
        t.text(k.toUpperCase(), 24, y + 28, 22, AMBER_DIM, 'left', true);
        t.btn('p_' + k + '_-1', 130, y + 4, 52, 50, '<', () => setBuild(M.cyclePart(b, k, -1).b), { size: 30 });
        t.text(q[1], 330, y + 22, 26, GOLD, 'center', true);
        t.text('cost ' + q[2] + '  ' + Object.keys(q[3]).map(n => (q[3][n] > 0 ? '+' : '') + q[3][n] + ' ' + M.STAT_NAMES[n]).join('  '), 330, y + 48, 17, AMBER_DIM, 'center');
        t.btn('p_' + k + '_1', 478, y + 4, 52, 50, '>', () => setBuild(M.cyclePart(b, k, 1).b), { size: 30 });
    });
    M.STATS.forEach((n, i) => {
        const y = 170 + i * 74; t.text(M.STAT_NAMES[n], 570, y, 22, STAT_COL[n], 'left', true); t.text((s[n] > 0 ? '+' : '') + s[n], 990, y, 24, STAT_COL[n], 'right', true);
        t.bar(570, y + 18, 420, 18, (s[n] + M.MLAB.CAP) / (2 * M.MLAB.CAP), STAT_COL[n]);
    });
    t.bar(570, 470, 420, 14, cost / M.MLAB.BUDGET, cost >= M.MLAB.BUDGET ? GOLD : OK_COL); t.text('parts budget', 570, 500, 18, AMBER_DIM);
    t.ctx.fillStyle = M.COLORS[b.c]; t.ctx.fillRect(570, 528, 60, 50);
    t.btn('color', 640, 528, 170, 50, 'COLOUR', () => setBuild(Object.assign({}, b, { c: (b.c + 1) % M.COLORS.length })), { size: 22 });
    t.btn('name', 820, 528, 170, 50, 'NAME', () => { S.nameI = (S.nameI + 1) % M.NAMES.length; setBuild(Object.assign({}, b, { n: M.NAMES[S.nameI] })); }, { size: 22 });
    t.btn('random', 570, 592, 200, 50, 'RANDOM', () => setBuild(M.randomBuild(Math.random, b.n)), { size: 22 });
    t.btn('reset', 790, 592, 200, 50, 'RESET', () => setBuild(Object.assign(M.defaultBuild(st.cur), { n: b.n, c: b.c })), { size: 22, tone: 'bad' });
    t.text('Rounds ' + st.r + '   caught ' + st.c + '   wins ' + st.w, 512, 690, 22, AMBER, 'center', true);
    t.text('Speed: run faster.  Reach: catch from further.  Sniff: smell survivors more often.', 512, 730, 17, AMBER_DIM, 'center');
    t.text('Stealth: survivors feel you later and hear a quieter heartbeat.', 512, 756, 17, AMBER_DIM, 'center');
}
// Model na stole obrotowym: przebudowa przy zmianie potwora
function refreshModel() {
    const b = M.activeBuild(getMlab()), key = JSON.stringify(b);
    if (key === S.modelKey) return;
    S.modelKey = key; if (S.model) S.model.dispose();
    S.model = buildMonsterModel(b); S.model.group.position.set(PED[0], 0.4, PED[1]); L.root.add(S.model.group);
}

// ---------- KOMORA TESTÓW ----------
function resetChamber(run) { S.ch = M.newChamber(M.CHAMBER, Math.random); S.chRun = run; S.chPulse = false; if (S.ct) S.ct.dirty = true; }
function drawChamber(t) {
    const { b } = cur(), ch = S.ch;
    t.background(); t.header('TEST CHAMBER', b.n, GOLD);
    t.text('Your monster hunts three dummies.', 384, 110, 24, AMBER, 'center');
    t.text(S.chRun ? (ch.done ? 'Done!' : 'Hunting... ' + ch.t.toFixed(1) + ' s') : 'Press START', 384, 170, 34, S.chRun && ch.done ? OK_COL : GOLD, 'center', true);
    t.text('Caught ' + ch.caught + ' / ' + M.CH.DUMMIES + (S.chPulse ? '   SNIFF!' : ''), 384, 225, 28, AMBER, 'center', true);
    if (S.chBest) t.text('Last test: ' + S.chBest, 384, 280, 22, AMBER_DIM, 'center');
    t.btn('start', 234, 330, 300, 90, S.chRun && !ch.done ? 'RESTART' : 'START', () => resetChamber(true), { size: 36, tone: 'gold' });
}
function tickChamber(dt, t) {
    const b = M.activeBuild(getMlab()), key = JSON.stringify(b), ab = M.abilities(b);
    if (key !== S.chKey) { S.chKey = key; if (S.chModel) S.chModel.dispose(); S.chModel = buildMonsterModel(b); S.chModel.group.scale.setScalar(0.8); L.root.add(S.chModel.group); resetChamber(false); }
    const ch = S.ch;
    if (S.chRun && !ch.done) {
        S.chPulse = pulseAt(ch.t, M.CH.DUMMIES - ch.caught, ab).active;
        const got = M.chamberStep(ch, ab, Math.min(dt, 0.1), S.chPulse);
        if (got >= 0) SFX.beep && SFX.beep(220, 0.08, 0.2);
        if (ch.done) { S.chBest = ch.caught + ' caught in ' + ch.t.toFixed(1) + ' s'; SFX.bell && SFX.bell(); }
        S.ct.dirty = true;
    }
    const m = S.chModel.group, mm = ch.mon; m.position.set(mm.x, 0, mm.z);
    const tg = ch.dum.find(q => !q.c); if (tg) m.rotation.y = Math.atan2(tg.x - mm.x, tg.z - mm.z);
    S.chModel.update(dt, S.chRun && !ch.done, t);
    const m4 = new THREE.Matrix4(), c = new THREE.Color();
    ch.dum.forEach((q, i) => { m4.makeTranslation(q.x, q.c ? -5 : 0, q.z); S.dummies.setMatrixAt(i, m4); S.dummies.setColorAt(i, c.set(S.chPulse ? 0xff4020 : 0xe8e0d0)); });
    S.dummies.instanceMatrix.needsUpdate = true; if (S.dummies.instanceColor) S.dummies.instanceColor.needsUpdate = true;
}

// ---------- BESTIARIUSZ GRACZY ----------
// Wpisy do pokazania: w grupie potwory innych graczy z pokoju (od hosta), solo twoje trzy sloty
function shown() {
    if (N.NET.mode === 'solo') { const st = getMlab(); return st.slots.map((b, i) => ({ b: b, r: i === st.cur ? st.r : 0, c: i === st.cur ? st.c : 0, w: i === st.cur ? st.w : 0, mine: true, use: i === st.cur })); }
    const me = N.myId(); return Object.keys(S.board).filter(id => id !== me).map(id => S.board[id]);
}
function drawBoard(t) {
    const list = shown();
    t.background(); t.header('PLAYER BESTIARY', N.NET.mode === 'solo' ? 'your monsters' : list.length + ' in the room', GOLD);
    if (!list.length) { t.text('No other monsters here yet.', 450, 300, 28, AMBER_DIM, 'center'); t.text('Players in the lab show up here.', 450, 350, 22, AMBER_DIM, 'center'); return; }
    list.slice(0, 6).forEach((e, i) => {
        const y = 100 + i * 88, s = M.statsOf(e.b), parts = M.SLOTS.map(k => M.partOf(e.b, k)[1]).filter((n, j) => M.partOf(e.b, M.SLOTS[j])[2] > 0);
        t.ctx.fillStyle = M.COLORS[e.b.c]; t.ctx.fillRect(24, y, 18, 70);
        t.text(e.b.n + (e.use ? '  (in use)' : ''), 56, y + 18, 26, GOLD, 'left', true);
        t.text(parts.length ? parts.join(', ') : 'default parts', 56, y + 48, 17, AMBER_DIM);
        t.text(M.STATS.map(n => M.STAT_NAMES[n][0] + (s[n] > 0 ? '+' : '') + s[n]).join(' '), 876, y + 18, 20, AMBER, 'right', true);
        t.text('rounds ' + e.r + '  caught ' + e.c + '  wins ' + e.w, 876, y + 48, 17, AMBER_DIM, 'right');
    });
    t.text('Counts come from each player\'s own save.', 450, 620, 16, AMBER_DIM, 'center');
}
// Gabloty: modele trzech pierwszych wpisów
function refreshCases() {
    const list = shown().slice(0, CASES.length), key = list.map(e => JSON.stringify(e.b)).join('|');
    if (key === S.caseKey) return; S.caseKey = key;
    for (const m of S.cases) m.dispose(); S.cases = [];
    list.forEach((e, i) => { const m = buildMonsterModel(e.b); m.group.scale.setScalar(0.45); m.group.position.set(CASES[i][0] + 0.2, 0.7, CASES[i][1]); m.group.rotation.y = Math.PI / 2; L.root.add(m.group); S.cases.push(m); });
    S.bt.dirty = true;
}

// ---------- SIEĆ ----------
const myEntry = () => { const st = getMlab(); return { b: M.activeBuild(st), r: st.r, c: st.c, w: st.w }; };
function onNet(msg, from) {
    if (!S || !msg || typeof msg !== 'object') return;
    if (N.NET.mode === 'host') {
        const p = N.playersState[from]; if (msg.k !== 'e' || !p || p.lvl !== 'monsterlab') return;
        const e = M.cleanEntry(msg.e); if (e) S.entries[from] = e;
        return;
    }
    if (msg.k === 'bd') { S.board = M.cleanBoard(msg.l); S.lastHostMsg = S.clock; S.bt.dirty = true; }
}
function netTick(dt) {
    if (N.NET.mode === 'host') {
        S.netT -= dt; if (S.netT > 0) return; S.netT = 1;
        const l = {}; l[N.myId()] = myEntry();
        for (const id in S.entries) { const p = N.playersState[id]; if (p && p.lvl === 'monsterlab') l[id] = S.entries[id]; else delete S.entries[id]; }
        S.board = M.cleanBoard(l); N.sendLevelMsg({ k: 'bd', l: S.board }); S.bt.dirty = true;
    } else if (N.NET.mode === 'guest') {
        S.sendT -= dt; if (S.sendT > 0) return; S.sendT = 2;
        N.sendLevelMsg({ k: 'e', e: myEntry() });
    }
}

export function update(dt, t) {
    if (!S) return;
    S.clock += dt;
    refreshModel(); if (S.model) { S.model.group.rotation.y += dt * 0.5; S.model.update(dt, false, t); }
    tickChamber(dt, t);
    netTick(dt);
    refreshCases(); for (const m of S.cases) m.update(dt, false, t);
}
export function dispose() {
    N.onLevelMsg(null);
    if (!S) return;
    for (const t of S.terms) { const i = terminals.indexOf(t); if (i >= 0) terminals.splice(i, 1); }
    for (const m of [S.model, S.chModel, ...S.cases]) if (m) m.dispose();
    S = null;
}
// Dla testów
export const testState = () => S ? { model: !!S.model, modelKey: S.modelKey, ch: { t: S.ch.t, caught: S.ch.caught, done: S.ch.done, run: !!S.chRun }, best: S.chBest, board: Object.keys(S.board), cases: S.cases.length } : null;
export function debugPress(term, id) { const tt = { ed: S && S.ed, ct: S && S.ct, bt: S && S.bt }[term]; if (!tt) return false; tt.redraw(); const b = tt.buttons.find(q => q.id === id); if (!b) return false; b.action(); tt.redraw(); return true; }
export const debugNet = (msg, from) => onNet(msg, from);
