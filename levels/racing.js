// ==========================================
// GAME MODE: RACING LEAGUE (grupa RACE & SKILL w salonie Games): wyścigi z okrążeniami na trzech torach nad przepaścią.
// Tory (core/racinglogic.js): Sunny Circuit (łatwy, 3 okrążenia), Bounce Canyon (trampolina, błoto, ruchome platformy) i Jungle Run
// (najdłuższy, skróty na linach przez narożniki). Bramki w połowie każdego odcinka trzeba przebiec po kolei; po upadku wracasz na narożnik
// przed ostatnią bramką. Niebieskie płyty przyspieszają, brązowe (błoto) spowalniają, fioletowa trampolina wybija wysoko.
// Solo: bieg z trzema rywalami (duchy złota, srebra i brązu biegną w czasach medali), duch własnego rekordu, medale i rekordy w SAVE.racing.
// W grupie: host liczy postęp każdego z pozycji, które sam widzi (bramki po kolei, przecięcie odcinka), kolejność i czasy z własnego zegara;
// gość wysyła tylko głos na następny tor. Grand Prix: trzy tory po kolei, punkty 10-7-5-3-2-1. Każdy tor to osobne wczytanie poziomu
// (numer toru idzie do gości przez core/racingstore.js i core/leveldata.js), żeby zmieścić się w budżecie rysowania.
// ==========================================
import { THREE, L, tex, addCrispBlock, addInstancedBlocks, addBody, addConstraint, physicsMat, GROUP, CANNON } from '../core/engine.js';
import { Terminal, terminals, toast, AMBER, AMBER_DIM, GOLD, OK_COL, BAD_COL } from '../core/terminal.js';
import { buildDoor, cameraPanel, panelBg, drawInstructions, introSeen } from '../core/levelkit.js';
import { setPlayerPosition, isGrounded } from '../core/player.js';
import { levelReward, addBones, getRacing, patchRacing, unlockAchievement } from '../core/economy.js';
import { createGhost } from '../core/runkit.js';
import { stepPhase, registerFinish } from '../core/racelogic.js';
import { headOf } from '../core/roundkit.js';
import { LEVEL_DATA } from '../core/leveldata.js';
import { RS, ownData, chooseTrack, startGrandPrix, nextRound, endGrandPrix } from '../core/racingstore.js';
import * as R from '../core/racinglogic.js';
import * as N from '../core/network.js';
import * as SFX from '../core/audio.js';
import { buzz } from '../core/haptics.js';
import { PACE } from '../core/config.js';
import { ARRIVAL_FROM_RACING } from './games.js';

const WAIT = 15, SOLO_WAIT = 8, COUNTDOWN = 3, RESULTS = 10, GRACE = 25;
const SPEED = 3.8, BOOST_SPEED = 6.2, MUD_SPEED = 1.9, BOOST_T = 2.5, MAX_UP = 4.2, EXTRA_G = 1.5;
const KIND_COL = { boost: 0x30d8ff, mud: 0x6a4a2a, tramp: 0xb040ff };
const MEDAL_CSS = ['#8a8a8a', '#d08a4a', '#d8d8e0', '#ffd040'];
export const info = { id: 'racing', name: 'Racing League', spawn: [0, 2.0, 1.5] };
let S = null;
const fmt = (t) => { t = Math.max(0, t || 0); return Math.floor(t / 60) + ':' + String(Math.floor(t % 60)).padStart(2, '0') + '.' + Math.floor((t * 10) % 10); };
const solo = () => N.NET.mode === 'solo';
const toNet = (id) => id === 'me' ? (solo() ? 'me' : N.myId()) : id;
const fromNet = (id) => (!solo() && id === N.myId()) ? 'me' : id;

// ---------- BUDOWA ----------
export function build() {
    const data = LEVEL_DATA.current || ownData(), tr = R.validTrack(data.t) ? data.t : 0, T = R.TRACKS[tr];
    const grid = R.gridOf(T, 4);
    L.spawn = grid[termSide(T) < 0 ? 2 : 1].slice(); L.bounds = T.bounds; L.floorY = T.fallY - 30;   // start: środkowe miejsce siatki dalej od terminala
    L.moveScale = PACE; L.maxUp = MAX_UP; L.maxSpeedXZ = SPEED;
    S = { tr: tr, T: T, gp: data.gp, clock: 0, phase: 'wait', t: solo() ? SOLO_WAIT : WAIT, t0: 0, lastHostMsg: -10, netT: 0, hudT: 0, introT: 10,
        order: [], times: {}, pg: {}, prev: {}, votes: {}, vt: R.TRACKS.map(() => 0), total: 1, gpPts: Object.assign({}, RS.pts),
        me: { g: 0, prev: null, finished: false, falls: 0, t: 0, boost: 0, onBoost: false, lastLap: 1 }, rewarded: false, movers: [], rivals: [], terms: [], leaving: false,
        ghost: createGhost('racing_' + T.id), lastBeep: -1, result: null };
    buildCourse(T); buildPaddock(T);
    if (solo()) buildRivals();
    S.hud = cameraPanel(1024, 200, 0.42, 0.082, 0.2, -0.75, 990);
    S.intro = cameraPanel(1280, 760, 1.0, 0.594, -0.04, -1.05, 995); S.intro.last = -1;
    N.onLevelMsg(onNet);
}
function buildCourse(T) {
    const lists = { slab: [], boost: [], mud: [], tramp: [] }, trampAt = [];
    for (const p of T.pieces) {
        if (p.k === 'mover') continue;
        const col = p.corner === 0 ? 0x5a5a6a : (KIND_COL[p.k] || (p.corner !== undefined ? T.edge : T.color));
        lists[p.k].push({ x: p.x, y: p.top - R.RL.THICK / 2, z: p.z, w: p.w, h: R.RL.THICK, d: p.d, color: col });
    }
    for (const k of Object.keys(lists)) {
        const n0 = L.obstacles.length; addInstancedBlocks(lists[k], tex.wood, { uvMeters: 1 });
        if (k === 'tramp') for (let i = n0; i < L.obstacles.length; i++) { L.trampolines.push({ box3: L.obstacles[i].box3 }); trampAt.push(L.obstacles[i].box3); }
    }
    for (const p of T.pieces) if (p.k === 'mover') {
        const m = addCrispBlock(p.x, p.top - R.RL.THICK / 2, p.z, p.w, R.RL.THICK, p.d, 0xe0a030, 0x402000);
        S.movers.push({ p: p, mesh: m, ob: L.obstacles[L.obstacles.length - 1], off: 0 });
    }
    for (const r of T.ropes) rope(r);
    // Bramki: dwa słupki i belka (jedna siatka instancji); następna bramka świeci na zielono, ostatnia (meta) na złoto
    const n = T.gates.length;
    S.gateMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }), n * 3);
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), s = new THREE.Vector3();
    T.gates.forEach((g, i) => {
        const lx = -g.dz, lz = g.dx, rot = g.dx ? Math.PI / 2 : 0; e.set(0, rot, 0); q.setFromEuler(e);
        for (const sd of [-1, 1]) { m4.compose(v.set(g.x + lx * sd * (g.hw - 1), g.y + 1.4, g.z + lz * sd * (g.hw - 1)), q, s.set(0.2, 3.2, 0.2)); S.gateMesh.setMatrixAt(i * 3 + (sd + 1) / 2, m4); }
        m4.compose(v.set(g.x, g.y + 3.0, g.z), q, s.set((g.hw - 1) * 2 + 0.2, 0.25, 0.25)); S.gateMesh.setMatrixAt(i * 3 + 2, m4);
    });
    S.gateMesh.frustumCulled = false; L.root.add(S.gateMesh); S.gateKey = '';
    // Przepaść pod torem i dwa światła
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(400, 400), new THREE.MeshStandardMaterial({ color: T.sky === 'jungle' ? 0x1e3a1e : (T.sky === 'dusk' ? 0x4a2e1e : 0x2e4a5a), roughness: 1 }));
    ground.rotation.x = -Math.PI / 2; ground.position.set(0, T.fallY - 18, -20); L.root.add(ground);
    const b = T.bounds, cx = (b.minX + b.maxX) / 2, cz = (b.minZ + b.maxZ) / 2;
    for (const [x, y, z, c] of [[0, 9, 0, 0xffe0b0], [cx, 14, cz, 0xffffff]]) { const l = new THREE.PointLight(c, 160, 60, 1.4); l.position.set(x, y, z); L.root.add(l); }
    S.trampBoxes = trampAt;
}
function rope(r) {
    const len = r.anchor - r.bottom, g = new THREE.Group(), mat = new THREE.MeshStandardMaterial({ color: 0x6a4a2a, roughness: 0.9 });
    const m = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, len, 8), mat); g.add(m);
    const knot = new THREE.Mesh(new THREE.SphereGeometry(0.12, 10, 8), mat); knot.position.y = -len / 2; g.add(knot);
    L.root.add(g);
    const body = addBody(new CANNON.Body({ mass: 10, shape: new CANNON.Box(new CANNON.Vec3(0.08, len / 2, 0.08)), material: physicsMat, position: new CANNON.Vec3(r.x, r.anchor - len / 2, r.z), linearDamping: 0.3, angularDamping: 0.3, collisionFilterGroup: GROUP.ROPE, collisionFilterMask: GROUP.ENV }));
    const anchor = addBody(new CANNON.Body({ mass: 0, position: new CANNON.Vec3(r.x, r.anchor, r.z) }));
    addConstraint(new CANNON.PointToPointConstraint(body, new CANNON.Vec3(0, len / 2, 0), anchor, new CANNON.Vec3(0, 0, 0)));
    L.ropes.push({ mesh: g, body: body, halfHeight: len / 2 });
}
const termSide = (T) => T.legDir[T.legDir.length - 1][0] < 0 ? -1 : 1;
function buildPaddock(T) {
    const pad = T.pieces[T.corners[0]], top = pad.top, edge = pad.z + pad.d / 2;
    buildDoor({ x: pad.x, y: top, z: edge - 0.03, rotY: Math.PI, label: 'GAMES', color: '#d080ff', wood: 0x3a3048, portal: { target: 'games', spawn: ARRIVAL_FROM_RACING, onEnter: () => toast('Back to BagaBoo Games') } });
    addCrispBlock(pad.x, top + 2, edge + 0.3, 3.4, 4, 0.4, 0x3a3248, 0x302040);
    // Terminal po stronie płyty, z której nie wjeżdża ostatni odcinek
    const side = termSide(T), tx = pad.x + side * (pad.w / 2 - 0.6), tz = pad.z + 1.2;
    S.term = new Terminal(drawTerm, 1024, 800); const tm = S.term.createMesh(1.7, 1.33);
    tm.position.set(tx, top + 1.45, tz); tm.rotation.y = side > 0 ? -Math.PI / 2 : Math.PI / 2; L.root.add(tm); S.terms.push(S.term);
    addCrispBlock(tx + side * 0.12, top + 0.6, tz, 0.15, 1.2, 0.8, 0x2a2a34, 0x4a4a5a);
    // Linia startu i mety na płycie startowej (szachownica)
    const fin = T.gates[T.gates.length - 1], c = document.createElement('canvas'); c.width = 64; c.height = 16; const x = c.getContext('2d');
    for (let i = 0; i < 16; i++) for (let j = 0; j < 4; j++) { x.fillStyle = (i + j) % 2 ? '#111' : '#fff'; x.fillRect(i * 4, j * 4, 4, 4); }
    const ct = new THREE.CanvasTexture(c); ct.magFilter = THREE.NearestFilter;
    const banner = new THREE.Mesh(new THREE.PlaneGeometry((fin.hw - 1) * 2, 0.5), new THREE.MeshBasicMaterial({ map: ct, side: THREE.DoubleSide }));
    banner.position.set(fin.x, fin.y + 3.45, fin.z); banner.rotation.y = fin.dx ? Math.PI / 2 : 0; L.root.add(banner);
}
function buildRivals() {
    for (const rv of R.RIVALS) {
        const col = [0, 0xd08a4a, 0xd8d8e0, 0xffd040][rv.medal], mat = new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.45, depthWrite: false, toneMapped: false });
        const g = new THREE.Group(); const b = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.26, 1.0, 10), mat); b.position.y = 0.55; g.add(b);
        const h = new THREE.Mesh(new THREE.SphereGeometry(0.17, 12, 10), mat); h.position.y = 1.25; g.add(h);
        g.visible = false; L.root.add(g); S.rivals.push({ rv: rv, g: g });
    }
}

// ---------- TERMINAL ----------
function drawTerm(t) {
    const T = S.T, sv = getRacing(), canPick = (S.phase === 'wait' || S.phase === 'results') && S.gp < 0, host = N.NET.mode !== 'guest';
    t.background(); t.header('RACING LEAGUE', S.gp >= 0 ? 'GRAND PRIX race ' + (S.gp + 1) + ' of ' + R.TRACKS.length : T.name + ', ' + T.laps + ' laps', S.gp >= 0 ? GOLD : AMBER_DIM);
    R.TRACKS.forEach((tk, i) => {
        const y = 92 + i * 108, best = sv.best[tk.id], md = sv.medal[tk.id] || 0;
        const label = (i === S.tr ? '> ' : '') + tk.name + (S.vt[i] ? '  (' + S.vt[i] + ' vote' + (S.vt[i] > 1 ? 's' : '') + ')' : '');
        t.btn('tk' + i, 24, y, 560, 92, label, () => pickTrack(i), { size: 28, active: i === S.tr, disabled: !canPick });
        t.text(best ? fmt(best) : '--', 610, y + 30, 28, AMBER, 'left', true);
        t.text(R.MEDAL_NAMES[md] || 'no medal', 610, y + 66, 24, MEDAL_CSS[md], 'left', true);
        t.text('gold ' + tk.medals[3] + ' s', 820, y + 46, 22, AMBER_DIM, 'left');
    });
    const wait = S.phase === 'wait';
    t.btn('start', 24, 430, 300, 90, solo() || host ? 'START NOW' : 'HOST STARTS', startNow, { size: 30, tone: 'ok', disabled: !wait || !host });
    t.btn('gp', 344, 430, 300, 90, S.gp >= 0 ? 'GP RUNNING' : 'GRAND PRIX', startCup, { size: 30, tone: 'gold', disabled: !wait || !host || S.gp >= 0 });
    t.text(wait ? 'Starts in ' + Math.ceil(S.t) + ' s' : (S.phase === 'race' ? 'Race on!' : (S.phase === 'countdown' ? 'Get ready...' : 'Results')), 670, 475, 30, wait ? GOLD : OK_COL, 'left', true);
    drawTable(t, 560);
    t.scanlines();
}
function drawTable(t, y0) {
    const rows = tableRows();
    t.text(S.gp >= 0 ? 'GRAND PRIX POINTS' : (S.phase === 'results' ? 'RESULTS' : 'STANDINGS'), 24, y0, 26, AMBER_DIM, 'left', true);
    rows.slice(0, 4).forEach((r, i) => t.text((i + 1) + '. ' + r.name + '   ' + r.info, 24, y0 + 44 + i * 40, 26, r.me ? GOLD : AMBER, 'left', r.me));
    if (!rows.length) t.text('Cross the gates in order. Falls send you back a little.', 24, y0 + 44, 24, AMBER_DIM, 'left');
}
// Wiersze tabeli: Grand Prix = punkty, wyniki = czasy mety, w trakcie = kolejność z postępu
function tableRows() {
    const nm = (id) => id === 'me' ? 'You' : (R.RIVALS.find(r => r.id === id) || {}).name || N.nameOfPlayer(id);
    if (S.gp >= 0 && Object.keys(S.gpPts).length) return R.gpOrder(S.gpPts, S.order.map(toNet)).map(id => ({ name: nm(fromNet(id)), info: S.gpPts[id] + ' pts', me: fromNet(id) === 'me' }));
    if (solo()) {
        if (!S.result) return [];
        return soloOrder().map(id => ({ name: nm(id), info: fmt(id === 'me' ? S.result.time : S.T.medals[R.RIVALS.find(r => r.id === id).medal]), me: id === 'me' }));
    }
    return standingsNow().map(id => ({ name: nm(id), info: S.times[id] !== undefined ? fmt(S.times[id]) : 'lap ' + R.lapOf(S.T, S.pg[id] || 0), me: id === 'me' }));
}
function pickTrack(i) {
    if (!R.validTrack(i)) return;
    if (N.NET.mode === 'guest') { N.sendLevelMsg({ k: 'a', a: { k: 'vote', v: i } }); toast('Vote sent: ' + R.TRACKS[i].name, '#9fe8ff'); return; }
    if (solo()) { if (i !== S.tr) reloadTo(i, -1); return; }
    S.votes.me = i; countVotes(); S.term.dirty = true;
}
function startNow() { if (S.phase === 'wait' && N.NET.mode !== 'guest') S.t = 0; }
function startCup() { if (S.phase !== 'wait' || N.NET.mode === 'guest') return; startGrandPrix(); reloadTo(0, 0); }
function reloadTo(t, gp) {
    if (S.leaving || !S.ctx) return; S.leaving = true; chooseTrack(t); if (gp < 0) endGrandPrix();
    S.ctx.goto('racing', null);
}
function countVotes() { S.vt = R.TRACKS.map((_, i) => Object.values(S.votes).filter(v => v === i).length); }

// ---------- SIEĆ ----------
function isAuthority() { if (N.NET.mode !== 'guest') return true; const hs = N.hostState(); return !(hs && hs.lvl === 'racing' && S.clock - S.lastHostMsg < 1.5); }
function participants() {
    const list = ['me'];
    if (N.NET.mode === 'host') for (const id in N.playersState) { if (id === N.myId()) continue; const st = N.playersState[id]; if (st && st.lvl === 'racing' && st.head) list.push(id); }
    return list;
}
function onNet(msg, from) {
    if (!S || !msg || typeof msg !== 'object') return;
    if (N.NET.mode === 'host') {
        const p = N.playersState[from]; if (msg.k !== 'a' || !p || p.lvl !== 'racing') return;
        const a = R.cleanAction(msg.a); if (a && (S.phase === 'wait' || S.phase === 'results') && S.gp < 0) { S.votes[from] = a.v; countVotes(); S.term.dirty = true; }
        return;
    }
    if (msg.k !== 'st') return;
    const st = R.cleanState(msg.s); if (!st || st.tr !== S.tr) return;   // inny tor: host zaraz nas przeniesie (sendFollow)
    S.lastHostMsg = S.clock;
    const prev = S.phase; S.phase = st.ph; S.t = st.t; S.total = st.n; S.vt = st.vt;
    S.order = st.ord.map(fromNet); S.times = {}; for (const id in st.tm) S.times[fromNet(id)] = st.tm[id];
    S.pg = {}; for (const id in st.pg) S.pg[fromNet(id)] = st.pg[id];
    S.gpPts = st.gp; S.gp = st.rd;
    if (S.order.includes('me') && (st.ph === 'race' || st.ph === 'results')) finishMe();
    if (st.ph === 'countdown' && prev !== 'countdown') startedCountdown();
    if (st.ph === 'race' && prev !== 'race') startedRace();
    if (st.ph === 'results' && prev !== 'results') roundOver();
}
function broadcast() {
    const tm = {}, pg = {}; for (const id in S.times) tm[toNet(id)] = S.times[id]; for (const id in S.pg) pg[toNet(id)] = S.pg[id];
    N.sendLevelMsg({ k: 'st', s: { ph: S.phase, t: S.t, tr: S.tr, ord: S.order.map(toNet), tm: tm, pg: pg, gp: S.gpPts, rd: S.gp, vt: S.vt, n: participants().length } });
}

// ---------- RUNDA ----------
function think(dt) {
    const all = participants();
    let r = stepPhase(S.phase, S.t, dt, { play: 'race', countdown: COUNTDOWN, roundMax: S.T.medals[1] * 1.6 + 30, results: RESULTS, wait: solo() ? SOLO_WAIT : WAIT, allFinished: S.phase === 'race' && all.every(id => S.order.includes(id)) });
    if (r.event === 'countdown' && !solo() && S.gp < 0) {   // koniec głosowania: inny tor = przeładowanie dla wszystkich
        const w = R.tally(S.votes, S.tr); if (w !== S.tr) { reloadTo(w, -1); return; }
    }
    S.phase = r.phase; S.t = r.t;
    if (r.event === 'countdown') { S.total = all.length; startedCountdown(); }
    else if (r.event === 'play') startedRace();
    else if (r.event === 'results') { if (S.gp >= 0) scoreCup(); roundOver(); }
    else if (r.event === 'wait') afterResults();
}
// Postęp wszystkich (autorytet): odcinek od poprzedniej do obecnej pozycji głowy, tylko następna bramka
function trackAll() {
    for (const id of participants()) {
        const h = headOf(id); if (!h) continue;
        const cur = { x: h.x, y: h.y, z: h.z }, g = S.pg[id] || 0, a = R.advance(S.T, g, S.prev[id], cur);
        S.prev[id] = cur; S.pg[id] = a.g;
        if (a.ev === 'finish') { registerFinish(S, id, Math.max(0, S.clock - S.t0), GRACE); if (id === 'me') finishMe(); }
    }
}
function startedCountdown() {
    S.rewarded = false; S.result = null; S.order = []; S.times = {}; S.pg = {}; S.prev = {}; S.votes = {}; countVotes();
    Object.assign(S.me, { g: 0, prev: null, finished: false, falls: 0, t: 0, boost: 0, lastLap: 1 });
    S.ghost.reset();
    const grid = R.gridOf(S.T, 4), slot = solo() ? 1 : Math.abs(hash(N.myId())) % 4, p = grid[slot]; setPlayerPosition(p[0], p[1], p[2]);
    toast(S.T.name + ': get ready!', '#ffd27a');
}
function startedRace() { S.t0 = S.clock; S.me.t = 0; toast('GO!', '#7fff90'); SFX.roar && SFX.roar(0.4); buzz('both', 0.6, 250); }
const hash = (s) => { let h = 7; for (const ch of String(s)) h = (h * 31 + ch.charCodeAt(0)) | 0; return h; };
// Kolejność solo: ja i rywale według czasu (bez mety = na końcu)
function soloOrder() {
    const mine = S.result && S.result.time > 0 ? S.result.time : Infinity, list = [{ id: 'me', t: mine }].concat(R.RIVALS.map(r => ({ id: r.id, t: S.T.medals[r.medal] })));
    return list.sort((a, b) => a.t - b.t || (a.id === 'me' ? -1 : 1)).map(e => e.id);
}
// Miejsce w biegu solo: rywal jest przed tobą, gdy przebiegł większą część trasy (czas / czas medalu) niż ty (bramki / wszystkie bramki)
function soloPos() { const mine = S.me.g / R.totalGates(S.T), e = S.clock - S.t0; return 1 + R.RIVALS.filter(r => e / S.T.medals[r.medal] > mine).length; }
function standingsNow() {
    if (solo()) return ['me'];
    const ids = N.NET.mode === 'host' ? participants() : Array.from(new Set(['me'].concat(Object.keys(S.pg))));
    return R.standings(S.T, ids.map(id => ({ id: id, g: S.pg[id] || 0, pos: id === 'me' || N.NET.mode === 'host' ? headOf(id) : null })), S.order);
}
// Grand Prix: punkty za wyścig (autorytet). Solo: ja i trzej rywale; w grupie: kolejność mety
function scoreCup() {
    if (solo()) { S.result = { time: S.times.me || 0 }; RS.pts = R.addPoints(RS.pts, soloOrder()); }
    else RS.pts = R.addPoints(RS.pts, S.order.map(toNet));
    RS.last = solo() ? soloOrder() : S.order.map(toNet); S.gpPts = Object.assign({}, RS.pts);
}
function afterResults() {
    if (S.gp < 0) { S.order = []; S.times = {}; return; }
    if (S.gp < R.TRACKS.length - 1) { nextRound(); S.leaving = false; if (S.ctx) { S.leaving = true; S.ctx.goto('racing', null); } return; }
    endGrandPrix(); S.gp = -1; S.order = []; S.times = {};
}
// Koniec wyścigu u każdego gracza: rekord, medal, duch, nagrody i osiągnięcia (zapis lokalny)
function roundOver() {
    if (S.rewarded) return; S.rewarded = true;
    const time = S.times.me !== undefined ? S.times.me : (S.me.finished ? Math.round(S.me.t * 10) / 10 : 0), n = solo() ? 1 : Math.max(S.total, S.order.length, 1);
    const place = solo() ? (time > 0 ? R.placeVsRivals(S.T, time) : 0) : (S.order.indexOf('me') + 1);
    S.result = { time: time, place: place };
    if (!(time > 0)) { toast('You did not finish this time.', '#e0533f'); return cupEnd(); }
    const won = !solo() && place === 1 && n >= 2, run = R.applyRun(getRacing(), S.T.id, time, won);
    patchRacing(run.state); S.ghost.finish(run.record, time);
    const rw = R.runReward({ medal: run.medal, prevMedal: run.prevMedal, place: place, players: n });
    toast('Finished in ' + fmt(time) + (run.record ? ' - new track record!' : '') + (run.medal ? '  ' + R.MEDAL_NAMES[run.medal] + ' medal' : '') + (solo() ? '  (place ' + place + ' of 4)' : '  (place ' + place + ' of ' + n + ')'), '#7fc47f');
    if (rw.medal) addBones(rw.medal, 'new ' + R.MEDAL_NAMES[run.medal].toLowerCase() + ' medal on ' + S.T.name);
    if (rw.race) levelReward('racing', rw.race, rw.race, won ? 'won a race' : 'place ' + place + ' in a race');
    if (won) unlockAchievement('race_win');
    if (R.allGold(getRacing())) unlockAchievement('race_gold');
    cupEnd();
}
// Ostatni wyścig Grand Prix: zwycięzca tabeli (przy remisie lepszy w ostatnim wyścigu)
function cupEnd() {
    if (S.gp !== R.TRACKS.length - 1 || !Object.keys(S.gpPts).length) return;
    const top = R.gpOrder(S.gpPts, RS.last.length ? RS.last : S.order.map(toNet))[0], mine = toNet('me');
    if (top === mine) { toast('GRAND PRIX CHAMPION!', '#ffd040'); levelReward('racing', 400, 400, 'won the Grand Prix'); unlockAchievement('race_cup'); const s = getRacing(); s.cups++; patchRacing(s); }
    else toast('Grand Prix over. Champion: ' + ((R.RIVALS.find(r => r.id === top) || {}).name || N.nameOfPlayer(fromNet(top))), '#ffd27a');
}

// ---------- CO KLATKĘ ----------
export function update(dt, t, ctx) {
    if (!S) return;
    S.clock += dt; S.ctx = ctx;
    const p = ctx.body.position, auth = isAuthority();
    ctx.body.velocity.y -= EXTRA_G * dt;
    if (S.introSkip === undefined) { S.introSkip = introSeen('racing'); if (S.introSkip) S.introT = Math.min(S.introT, 3); }
    if (S.introT > 0) { S.introT -= dt; drawIntro(); S.intro.mesh.visible = S.introT > 0 && !S.introSkip; }
    moveMovers(p);
    if (auth) {
        if (S.phase === 'race') trackAll();
        think(dt); if (!S) return;
        if (N.NET.mode === 'host') { S.netT -= dt; if (S.netT <= 0) { S.netT = 0.2; broadcast(); } }
    }
    if (S.phase === 'countdown') { ctx.body.velocity.set(0, 0, 0); const sec = Math.ceil(S.t); if (sec !== S.lastBeep && sec > 0) { S.lastBeep = sec; SFX.step && SFX.step(0.6); toast(String(sec), '#ffd27a'); } }
    if (S.phase === 'race') myRace(dt, p, ctx);
    surfaces(dt, p, ctx);
    S.ghost.tick(dt, p, S.phase === 'race' && !S.me.finished);
    rivals();
    gates();
    if (S.term) { const k = S.phase + Math.ceil(S.t) + S.vt.join() + S.gp + (S.result ? 1 : 0) + Object.keys(S.gpPts).length + JSON.stringify(S.pg); if (k !== S.termKey) { S.termKey = k; S.term.dirty = true; } }
    S.hudT -= dt; if (S.hudT <= 0) { S.hudT = 0.15; drawHud(); }
}
// Mój bieg (lokalnie): okrążenia i bramki do HUD i odrodzenia, upadek, meta
function myRace(dt, p, ctx) {
    const me = S.me; if (me.finished) return;
    me.t += dt;
    const cur = { x: p.x, y: p.y + 0.7, z: p.z }, a = R.advance(S.T, me.g, me.prev, cur); me.prev = cur; me.g = a.g;
    if (a.ev === 'cp') { SFX.beep && SFX.beep(880, 0.04, 0.06); }
    else if (a.ev === 'lap') { toast('LAP ' + R.lapOf(S.T, me.g) + ' of ' + S.T.laps, '#9fe8ff'); SFX.beep && SFX.beep(1200, 0.05, 0.1); buzz('both', 0.3, 80); }
    else if (a.ev === 'finish') finishMe();
    if (p.y < S.T.fallY) {
        const r = R.respawnOf(S.T, me.g); setPlayerPosition(r[0], r[1], r[2]); ctx.body.velocity.set(0, 0, 0); me.falls++; me.prev = null;
        toast('Fell! Back to the last corner', '#ff6a4a'); buzz('both', 0.6, 160);
    }
}
// Moja meta: z własnego biegu, z autorytetu (ta sama klatka kończy rundę solo) albo ze stanu hosta, zawsze raz
function finishMe() {
    const me = S.me; if (me.finished) return;
    me.finished = true; me.g = R.totalGates(S.T); if (S.times.me !== undefined) me.t = S.times.me;
    toast('FINISH! ' + fmt(me.t), '#7fc47f'); SFX.bell && SFX.bell();
}
// Przyspieszacz i błoto pod stopami (tylko własny ruch gracza)
function surfaces(dt, p, ctx) {
    const me = S.me; me.boost = Math.max(0, me.boost - dt);
    let kind = '';
    if (isGrounded()) {
        const feet = p.y - 0.35, q = S.T.pieces.find(k => (k.k === 'boost' || k.k === 'mud') && Math.abs(p.x - k.x) <= k.w / 2 && Math.abs(p.z - k.z) <= k.d / 2 && Math.abs(k.top - feet) < 0.45);
        if (q) kind = q.k;
        if (q && q.k === 'boost' && !me.onBoost) {   // wjazd na przyspieszacz: pchnięcie wzdłuż odcinka i 2,5 s większej prędkości
            const d = S.T.legDir[q.leg]; ctx.body.velocity.x += d[0] * 4; ctx.body.velocity.z += d[1] * 4; me.boost = BOOST_T; SFX.beep && SFX.beep(1500, 0.03, 0.08);
        }
    }
    me.onBoost = kind === 'boost';
    L.maxSpeedXZ = me.boost > 0 ? BOOST_SPEED : (kind === 'mud' ? MUD_SPEED : SPEED);
    L.moveScale = me.boost > 0 ? PACE * 1.5 : (kind === 'mud' ? PACE * 0.6 : PACE);
    me.surface = kind;
}
function moveMovers(p) {
    for (const m of S.movers) {
        const off = Math.sin(S.clock * m.p.sp + m.p.ph) * m.p.amp, d = off - m.off, b = m.ob.box3, ax = m.p.ax;
        const on = p.x > b.min.x - 0.1 && p.x < b.max.x + 0.1 && p.z > b.min.z - 0.1 && p.z < b.max.z + 0.1 && Math.abs(p.y - 0.35 - b.max.y) < 0.2;
        m.off = off; m.mesh.position[ax] = m.p[ax] + off; b.min[ax] += d; b.max[ax] += d;
        if (m.ob.body) m.ob.body.position[ax] = m.p[ax] + off;
        if (on) p[ax] += d;
    }
}
function rivals() {
    const on = S.phase === 'race';
    for (const r of S.rivals) {
        r.g.visible = on; if (!on) continue;
        const q = R.rivalPos(S.T, r.rv.medal, S.clock - S.t0); r.g.position.set(q.x + (r.rv.medal - 2) * 0.8, q.y, q.z); r.g.visible = !q.done;
    }
}
function gates() {
    const n = S.T.gates.length, next = S.phase === 'race' && !S.me.finished ? S.me.g % n : -1, k = next + ',' + S.phase;
    if (k === S.gateKey) return; S.gateKey = k;
    const c = new THREE.Color();
    for (let i = 0; i < n; i++) { c.set(i === next ? 0x40ff70 : (i === n - 1 ? 0xffd040 : 0xf0f0f0)); for (let j = 0; j < 3; j++) S.gateMesh.setColorAt(i * 3 + j, c); }
    S.gateMesh.instanceColor.needsUpdate = true;
}
function drawHud() {
    const x = S.hud.ctx, me = S.me, T = S.T; panelBg(S.hud, 'rgba(8,14,28,0.72)');
    x.textBaseline = 'middle'; x.textAlign = 'left';
    x.font = 'bold 70px "Courier New", monospace'; x.fillStyle = '#e0f0ff';
    x.fillText(S.phase === 'race' || me.finished ? fmt(me.t) : fmt(S.t), 26, 70);
    x.font = 'bold 30px "Courier New", monospace';
    let msg, col = '#e0f0ff';
    if (S.phase === 'wait') { msg = 'Race starts soon (terminal)'; col = '#ffb030'; }
    else if (S.phase === 'countdown') { msg = 'Get ready... ' + Math.ceil(S.t); col = '#ffd27a'; }
    else if (S.phase === 'results') { msg = S.result && S.result.place ? 'Place ' + S.result.place : 'Round over'; col = '#9aff60'; }
    else if (me.finished) { msg = 'FINISHED'; col = '#9aff60'; }
    else { const pos = solo() ? soloPos() : standingsNow().indexOf('me') + 1; msg = 'LAP ' + R.lapOf(T, me.g) + '/' + T.laps + '  POS ' + pos + '/' + (solo() ? 4 : Math.max(S.total, 1)); col = '#7fff90'; }
    x.fillStyle = col; x.fillText(msg, 330, 50);
    const target = [3, 2, 1].find(m => me.t <= T.medals[m]);
    x.fillStyle = me.boost > 0 ? '#30d8ff' : (me.surface === 'mud' ? '#c89060' : '#c0d0e0');
    x.fillText(me.boost > 0 ? 'BOOST!' : (me.surface === 'mud' ? 'MUD: slow' : (target ? R.MEDAL_NAMES[target] + ' under ' + T.medals[target] + ' s' : 'no medal time')), 330, 108);
    x.font = '22px "Courier New", monospace'; x.fillStyle = '#90a0b8'; x.fillText(T.name + (S.gp >= 0 ? '  GRAND PRIX ' + (S.gp + 1) + '/' + R.TRACKS.length : '') + '   falls ' + me.falls, 26, 162);
    S.hud.update();
}
function drawIntro() {
    const sec = Math.max(0, Math.ceil(S.introT)); if (sec === S.intro.last) return; S.intro.last = sec;
    drawInstructions(S.intro, 'RACING LEAGUE', ['Run the laps and cross every gate in order: the next gate glows green, the gold one is the finish line.',
        'Blue pads boost you, brown mud slows you, the purple pad bounces you up. Ropes are shortcuts across corners.',
        'Fall off and you go back to the last corner. Pick a track or a GRAND PRIX on the terminal.',
        'Alone you race three rivals: the gold, silver and bronze medal times. Beat them for medals and Bagabucks.'],
    'This closes in ' + sec + ' s', { bg: 'rgba(6,14,28,0.9)', border: '#7ad0ff', title: '#d8f0ff', text: '#dcecf4', footer: '#ffb030', size: 29 });
}

export function dispose() {
    N.onLevelMsg(null);
    if (!S) return;
    for (const t of S.terms) { const i = terminals.indexOf(t); if (i >= 0) terminals.splice(i, 1); }
    S.ghost.dispose(); S.hud.dispose(); S.intro.dispose();
    L.moveScale = 1; L.maxUp = 99; L.maxSpeedXZ = 0;
    S = null;
}
// Dla testów: stan, przyciski terminala i wiadomości sieci
export const testState = () => S ? { tr: S.tr, gp: S.gp, phase: S.phase, t: S.t, me: Object.assign({}, S.me, { prev: null }), pg: Object.assign({}, S.pg), order: S.order.slice(), times: Object.assign({}, S.times),
    vt: S.vt.slice(), gpPts: Object.assign({}, S.gpPts), result: S.result, maxSpeed: L.maxSpeedXZ, movers: S.movers.length, ropes: L.ropes.length, tramps: L.trampolines.length } : null;
export function debugPress(id) { if (!S || !S.term) return false; S.term.redraw(); const b = S.term.buttons.find(q => q.id === id); if (!b) return false; b.action(); S.term.redraw(); return true; }
export const debugNet = (msg, from) => onNet(msg, from);
export function debugSkipResults() { if (!S || S.phase !== 'results' || N.NET.mode === 'guest') return false; S.t = 0; return true; }   // dla testów: koniec ekranu wyników od razu (jak upływ RESULTS)
