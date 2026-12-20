// ==========================================
// GAME MODE: BECOME THE MONSTER (wejście z salonu BagaBoo Games)
// Host losuje jednego gracza na potwora. Potwór łapie dłonią resztę. Runda trwa 2 minuty.
// Kto nie zostanie złapany, dostaje 200 Bagabucks. Potwór dostaje 200, jeśli złapie wszystkich.
// Gdy grasz sam, goni cię manekin-bot.
// MAPY: stacja kolejowa i pięć generowanych map (core/monstermaps.js: Hedge Maze, Container Yard, Night Supermarket, City Rooftops, Ruined Temple).
// LOBBY: po wejściu (i po każdej rundzie) wszyscy trafiają do sali z trzema polami, po jednym na każdą z 3 LOSOWYCH map (z sześciu, bez ostatnio granej). Gracz głosuje, stając na polu; host (albo gracz solo) liczy głosy z pozycji głów (lobbylogic.js: padOf, countVotes, gateStep),
// a wygrana mapa (remis losuje) ładuje się dla wszystkich. Przycisk START NOW na tablicy (tylko host) kończy głosowanie od razu. Przez sieć idą liczniki głosów (cleanVotes), numer mapy i ziarno (cleanMapPick).
// ==========================================
import { applySurfaces, prefetchMap } from '../core/mtex.js';
import { addMapDecals } from '../core/decals.js';
import { THREE, L, tex, camera, addCrispBlock, addInstancedBlocks, world, lighting, scene } from '../core/engine.js';
import { setDread, DREAD } from '../core/ambience.js';
import { HUNT, pulseAt, finalHunt, monsterBoost, botBoost, fearLevel } from '../core/huntlogic.js';
import * as T from '../core/textures.js';
import { buildMannequin } from '../core/mannequin.js';
import { loadGlbMonster } from '../core/glbmonster.js';
import { BOT_KINDS } from '../core/glblogic.js';
import { levelReward, getLook, SAVE, CURRENCY, getMlab, patchMlab, unlockAchievement } from '../core/economy.js';
import { buildMonsterModel } from '../core/mlabmodel.js';
import * as MSL from '../core/mshoplogic.js';
import * as MLB from '../core/mlablogic.js';
import { getShop, buyItem, buyPack, useRound, hasItem } from '../core/mshopstore.js';
import { toast, Terminal, AMBER, AMBER_DIM, GOLD, OK_COL } from '../core/terminal.js';
import { hands, setPlayerPosition, playerBody } from '../core/player.js';
import * as N from '../core/network.js';
import * as SFX from '../core/audio.js';
import { buzz } from '../core/haptics.js';
import { buildDoor, cameraPanel, panelBg, drawInstructions, createJumpscare , introSeen } from '../core/levelkit.js';
import { createHead } from '../core/avatar.js';
import { ARRIVAL_FROM_MONSTER } from './games.js';
import { MAPS, generateMap, pickMap, cleanMapPick, lobbyMap, cleanVotes, cleanOptions, pickOptions, LOBBY } from '../core/monstermaps.js';
import { GATE, countVotes, winnerOf, gateStep } from '../core/lobbylogic.js';
import { GAMES_CALM, SETTINGS } from '../core/settings.js';
import { startSpectate, stopSpectate, isSpectating } from '../core/spectate.js';
import { forwardFromQuat } from '../core/spectatelogic.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { clone as skClone } from 'three/addons/utils/SkeletonUtils.js';   // kopia ręki ze SkinnedMesh musi dostać własne kości (core/avatar.js rigidSkin)
import { TOTEM, placeTotems, newTotems, totemStep, cleanTotems, litCount, isLit } from '../core/totemlogic.js';
import { RESCUE, newFallen, nearestRescuer, rescueStep, secondsLeft, cleanFallen, canMark, groundBelow } from '../core/rescuelogic.js';
import { pickDismember, cleanDismember, lostLeft, lostRight, lostHead, dismemberText, catchOutcome, GRACE, DM, GRAB, gripped, grabTarget, tearPart, tearReady, handVelocity, throwVelocity, cleanHold, cleanThrow } from '../core/dismemberlogic.js';
import { PACE } from '../core/config.js';   // mnożnik tempa ruchu gracza (core/config.js): prędkości potworów skalowane razem z ruchem

const WAIT = 10, WAIT_AFTER_VOTE = 6, ROUND = 120, RESULTS = 8, REWARD = 200;
// Zasięg łapania, szybkość potwora i bota, puls węchu, strach i poświata idą z budowy potwora (Laboratorium potworów, core/mlablogic.js abilities -> S.ab);
// domyślna budowa daje dawne stałe: łapanie 0,5 m, potwór x1,15, bot 4,2-5,4 (razy PACE), bot łapie z 1,0 m
const BOT_GRAVITY = 18, BOT_JUMP_MAX = 4.2;   // BOT_JUMP_MAX: domyślnie, mapa może dać własny (md.botJump)
const _unusedJump = 0;    // bot skacze na perony, wagony i schody (do 4,2 m w górę)
const SCARE_MIN = 25, SCARE_MAX = 55;       // co ile sekund (losowo) jumpscare
export const info = { id: 'monster', name: 'Become the Monster', spawn: [0, 1.0, 12] };
let S = null;
const _p = new THREE.Vector3(), _h = new THREE.Vector3();

export function build() {
    S = { clock: 0, phase: 'lobby', t: 0, gate: { ph: 'open', t: 0 }, opts: pickOptions(-1, Math.random), lastMap: -1, votes: [0, 0, 0], win: -1, mon: null, caught: new Set(), surv: [], lastHostMsg: -10, netT: 0, introT: 10, hudT: 0, rewarded: false, tinted: false, bot: null, map: -1, seed: 0, md: null, mapGroup: null, mapObs: [], mapBodies: [], mapPortals: [], dm: Object.create(null), dmApplied: new Set(), localDm: 0, tearT: 0, flashA: 0, final: false, pulseWarn: -1, pulseN: -1, pulseActive: false, marks: [], fear: null, fogBase: null, hemiBase: 0, tpl: null, tot: newTotems(), tfx: null, tflash: [0, 0, 0] };
    prefetchOpts();
    // Wszyscy zaczynają w lobby; mapa ładuje się po głosowaniu (gość: po wiadomości od hosta)
    applyLobby(false);
    S.board = mapBoard.createMesh(6, 3.75); L.root.add(S.board); placeBoard();
    S.shop = shopBoard.createMesh(3.2, 2); S.shop.position.set(-13.75, 1.8, 3); S.shop.rotation.y = Math.PI / 2; L.root.add(S.shop); S.rstep = MSL.newRound('lobby'); S.radar = MSL.newRadar();   // sklep na zachodniej ścianie lobby (poza polami głosowania i drzwiami GAMES)
    toast('Stand on a pad to vote for a map', GOLD);
    {   // podpowiedzi interakcji (core/hints.js): pola głosowania i ratowanie złapanych
        const hv = new THREE.Vector3();
        L.hints.push({ dyn: () => { if (!S || S.phase !== 'lobby' || !S.md || !S.md.pads) return null; camera.getWorldPosition(hv); let b = null, bd = 100; for (const pd of S.md.pads) { const d = (pd[0] - hv.x) ** 2 + (pd[1] - hv.z) ** 2; if (d < bd) { bd = d; b = pd; } } return b ? { id: 'monster:pad', group: 'monster-pad', x: b[0], y: 0.6, z: b[1], r: 8, pri: 3, vr: 'Stand on a pad to vote for that map', pc: 'Stand on a pad to vote for that map' } : null; } });
        L.hints.push({ dyn: () => { if (!S || S.phase !== 'play') return null; camera.getWorldPosition(hv); let b = null, bd = 144; for (const f of fallenList()) { if (f.id === 'me') continue; const d = (f.x - hv.x) ** 2 + (f.z - hv.z) ** 2; if (d < bd) { bd = d; b = f; } } return b ? { id: 'monster:rescue', group: 'monster-rescue', x: b.x, y: b.y + 1.0, z: b.z, r: 12, pri: 4, vr: 'Stand in the ring for 3 seconds to bring your friend back', pc: 'Stand in the ring for 3 seconds to bring your friend back', view: false } : null; } });
    }
    // Znacznik potwora (czerwona poświata i napis nad głową)
    const mc = T.makeCanvas(256, 64), mx = mc.getContext('2d');
    mx.font = 'bold 48px sans-serif'; mx.textAlign = 'center'; mx.textBaseline = 'middle'; mx.fillStyle = '#ff3a2a'; mx.shadowColor = '#ff0000'; mx.shadowBlur = 16; mx.fillText('MONSTER', 128, 34);
    S.tag = new THREE.Sprite(new THREE.SpriteMaterial({ map: T.toTex(mc, false), transparent: true, depthWrite: false })); S.tag.scale.set(1.2, 0.3, 1); S.tag.visible = false; L.root.add(S.tag);
    S.flash = new THREE.Mesh(new THREE.PlaneGeometry(3, 3), new THREE.MeshBasicMaterial({ color: 0x8a0000, transparent: true, opacity: 0, depthTest: false })); S.flash.position.z = -0.3; S.flash.renderOrder = 1004; S.flash.visible = false; camera.add(S.flash);
    S.fallen = Object.create(null); S.rescued = new Set(); S.fallenNet = []; S.rmarks = [];   // ratowanie złapanych: znaczniki upadku (host liczy, goście dostają listę)
    S.tearParts = [];
    // Pas: pęk mokrych, czerwonych włókien (gruby rdzeń i dwie cienkie nitki) ze strzępami ciała na końcach; głowa: skóra z twarzą w agonii i krwawym kikutem szyi
    S.sinewGeo = new THREE.CylinderGeometry(1, 1, 1, 8); S.sinewMat = new THREE.MeshStandardMaterial({ color: 0xa01010, emissive: 0x4a0000, roughness: 0.22, metalness: 0.1 });
    S.blobGeo = new THREE.SphereGeometry(1, 10, 8); S.tornHeads = [];   // głowa ofiary to jej własny awatar (createHead z jej strojem), sprzątana przy wyjściu z trybu
    S.neckGeo = new THREE.CylinderGeometry(0.075, 0.11, 0.14, 10); S.neckMat = new THREE.MeshStandardMaterial({ color: 0x8a0a0a, emissive: 0x3a0000, roughness: 0.25 });
    // Czerwona winieta strachu (uciekinier, gdy potwór jest blisko) i reżyser grozy w trybie spokojnym (kroki, oddech, latarka, mgła; bez jumpscare'ów i zjaw)
    { const c = T.makeCanvas(256, 256), x = c.getContext('2d'), gr = x.createRadialGradient(128, 128, 50, 128, 128, 150); gr.addColorStop(0, 'rgba(120,0,0,0)'); gr.addColorStop(0.65, 'rgba(120,0,0,0.5)'); gr.addColorStop(1, 'rgba(30,0,0,0.95)'); x.fillStyle = gr; x.fillRect(0, 0, 256, 256);
      S.fear = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 1.6), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, opacity: 0, depthTest: false })); S.fear.position.z = -0.32; S.fear.renderOrder = 1003; S.fear.visible = false; camera.add(S.fear); }
    setDread(() => { if (S.phase !== 'play' || !S.mon || S.mon === 'me') return []; if (S.mon === 'bot') return S.bot ? [{ x: S.bot.x, y: S.bot.y, z: S.bot.z }] : []; const h = headOf(S.mon); return h ? [{ x: h.x, y: h.y - 1.5, z: h.z }] : []; }, { calm: true, apparitions: false });
    S.aura = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex.dot, color: 0xff1a00, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.7 })); S.aura.scale.set(2.2, 2.2, 1); S.aura.visible = false; L.root.add(S.aura);
    S.auraLight = new THREE.PointLight(0xff2010, 0, 8, 2); L.root.add(S.auraLight);
    // Bot (gdy grasz sam)
    const b = buildMannequin(T.mkRng(666)); b.group.scale.setScalar(1.25); b.group.visible = false; L.root.add(b.group);
    for (const sx of [-1, 1]) { const e = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex.dot, color: 0xff2000, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })); e.scale.set(0.1, 0.1, 1); e.position.set(sx * 0.04, 0.152, 0.11); b.head.add(e); }
    S.botMesh = b; S.mannequin = b;
    S.builds = Object.create(null); S.mbT = 0; S.lab = null; setBuild(null);   // budowy potworów graczy (host: zgłoszone przez gości) i bieżąca budowa rundy
    N.setSpectatorCheck((id) => !!(S && S.phase === 'play' && S.caught.has(id)));   // host: flaga sp gracza jest wiarygodna tylko dla złapanych w trwającej rundzie
    // Model z pliku assets/monsters/<rodzaj>.glb (core/glbmonster.js, losowy z BOT_KINDS): gdy jest, zastępuje manekina bota; brak pliku = manekin zostaje
    const lvl = S, kind = BOT_KINDS[(Math.random() * BOT_KINDS.length) | 0]; loadGlbMonster(kind).then((g) => {
        if (!g) return;
        if (S !== lvl) { g.dispose(); return; }   // poziom zdążył się zmienić podczas ładowania
        g.group.visible = false; g.kind = kind; L.root.add(g.group); b.group.visible = false; S.glb = g; S.botMesh = g;
    });
    S.hud = cameraPanel(1024, 200, 0.42, 0.082, 0.2, -0.75, 990);
    // Jumpscare'y w losowych chwilach: twarz pod nosem albo postać, która wyskakuje zza rogu i rzuca się na gracza
    S.scare = createJumpscare({ seed: 9911 });
    S.catchScare = createJumpscare({ seed: 5151, calmOk: true, soft: true, scale: 2.1 });   // pysk potwora przy złapaniu (bot i gracz-potwór), obok animacji urwania
    S.nextScare = SCARE_MIN + Math.random() * (SCARE_MAX - SCARE_MIN);
    const ap = buildMannequin(T.mkRng(31337)); ap.group.visible = false; L.root.add(ap.group);
    ap.group.traverse(o => { if (o.isMesh && o.material && o.material.map) o.material = new THREE.MeshStandardMaterial({ color: 0x2a2420, roughness: 0.9 }); });
    for (const sx of [-1, 1]) { const e = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex.dot, color: 0xffffff, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })); e.scale.set(0.09, 0.09, 1); e.position.set(sx * 0.04, 0.152, 0.11); ap.head.add(e); }
    S.appar = { m: ap, t: -1 };
    S.skins = {};   // modele potworów (skórki z zakładki BagaBoo Games)
    S.intro = cameraPanel(1280, 760, 1.0, 0.594, -0.04, -1.05, 995); S.intro.last = -1;
    N.onLevelMsg(onNet);
}

// ---------- MAPY: wymiana areny w trakcie gry ----------
const prefetchOpts = () => { for (const i of S.opts) prefetchMap(MAPS[i].id); };   // mapy z głosowania wczytują zestawy PBR zawczasu (po starcie rundy nie widać podmiany)
const TEX = { wall: () => tex.wall, hedge: () => tex.plaster, brick: () => tex.wall, stone: () => tex.wall, shelf: () => tex.plaster, metal: () => tex.floor, step: () => tex.floor, wood: () => tex.wood };
function buildGenerated(md) {
    const A = md.A, H = md.H, surf = (m, k) => { m.userData.surf = k; return m; };   // rodzaj powierzchni: po wczytaniu zestawu PBR materiał jest podmieniany (core/mtex.js, SURF_SETS)
    surf(addCrispBlock(0, -0.5, 0, A * 2 + 2, 1, A * 2 + 2, md.floor, 0x101018, tex.floor, { rough: tex.floorRough }), 'floor');
    surf(addCrispBlock(0, H + 0.5, 0, A * 2 + 2, 1, A * 2 + 2, md.ceil, 0x101018), 'ceil');
    for (const [x, z, w, d] of [[0, -A - 0.5, A * 2 + 2, 1], [0, A + 0.5, A * 2 + 2, 1], [-A - 0.5, 0, 1, A * 2], [A + 0.5, 0, 1, A * 2]]) surf(addCrispBlock(x, H / 2, z, w, H, d, md.wall, 0x2a2a20, tex.wall), 'edge');
    for (const b of md.boxes) surf(addCrispBlock(b.x, b.y, b.z, b.w, b.h, b.d, b.c, 0x101018, (TEX[b.k] || TEX.wall)()), b.k || 'wall');
    if (md.inst) {   // dużo małych brył (stacja: wagony, tory, schody, szyby): jedna siatka instancjonowana na rodzaj powierzchni zamiast osobnej siatki na bryłę
        const by = {}; for (const b of md.inst) (by[b.k] || (by[b.k] = [])).push({ x: b.x, y: b.y, z: b.z, w: b.w, h: b.h, d: b.d, color: b.c });
        for (const k of Object.keys(by)) { const im = addInstancedBlocks(by[k], (TEX[k] || TEX.wall)(), { uvMeters: 4 }); if (im) surf(im, k); }
    }
    for (const l of md.lights) { const pl = new THREE.PointLight(md.lightColor || 0xe8f0ff, md.lightPower || 20, 26, 1.6); pl.position.set(l[0], l[1], l[2]); L.root.add(pl); }
}
function removeFrom(arr, items) { const set = new Set(items); for (let i = arr.length - 1; i >= 0; i--) if (set.has(arr[i])) arr.splice(i, 1); }
function clearMap() {
    if (!S.mapGroup) return;
    for (const b of S.mapBodies) world.removeBody(b);
    removeFrom(L.bodies, S.mapBodies); removeFrom(L.obstacles, S.mapObs); removeFrom(L.portals, S.mapPortals);
    S.mapGroup.traverse((o) => {
        if (o.geometry) o.geometry.dispose();
        if (o.isInstancedMesh) o.dispose();
        const mats = o.material ? (Array.isArray(o.material) ? o.material : [o.material]) : [];
        for (const m of mats) { for (const k of ['map', 'emissiveMap', 'normalMap', 'roughnessMap']) if (m[k] && !Object.values(tex).includes(m[k])) m[k].dispose(); m.dispose(); }
    });
    L.root.remove(S.mapGroup); S.mapGroup = null; S.mapObs = []; S.mapBodies = []; S.mapPortals = [];
}
// Buduje mapę idx (numer z MAPS) z ziarnem seed; teleport = przenieś gracza do wejścia nowej mapy
function applyMap(idx, seed, teleport) { applyLayout(generateMap(MAPS[idx].id, seed), idx, seed, teleport); }
function applyLobby(teleport) { applyLayout(lobbyMap(), -1, 0, teleport); }
function applyLayout(md, idx, seed, teleport) {
    clearMap();
    const g = new THREE.Group(), root0 = L.root, n = { o: L.obstacles.length, b: L.bodies.length, p: L.portals.length };
    L.root = g;   // wszystko, co buduje mapa, trafia do jednej grupy: da się ją potem usunąć
    try {
        buildGenerated(md);
        if (md.pads) buildPads(md);
        S.tpl = placeTotems(md, seed); S.tot = newTotems(); S.tfx = S.tpl ? buildTotems(S.tpl) : null;   // totemy ucieczki (core/totemlogic.js): w grupie mapy, sprząta je clearMap
        buildDoor({ x: 0, z: md.A - 0.03, rotY: Math.PI, label: 'GAMES', color: '#d080ff', wood: 0x3a3048, portal: { target: 'games', spawn: ARRIVAL_FROM_MONSTER, onEnter: () => toast('Back to BagaBoo Games') } });
        if (md.pads) buildDoor({ x: MLB.LAB_DOOR.x, z: MLB.LAB_DOOR.z, rotY: -Math.PI / 2, label: 'LAB', color: '#9aff60', wood: 0x2a3a2a, portal: { target: 'monsterlab', spawn: null, onEnter: () => toast('Monster Lab: build your own monster', '#9aff60') } });   // Laboratorium potworów: tylko w sali głosowania (nie da się wyjść z rundy)
    } finally { L.root = root0; }
    root0.add(g); applySurfaces(g, md.id);
    S.mapGroup = g; S.mapObs = L.obstacles.slice(n.o); S.mapBodies = L.bodies.slice(n.b); S.mapPortals = L.portals.slice(n.p);
    addMapDecals(g, md, seed, S.mapPortals.filter(p => p.box3).map(p => ({ minX: p.box3.min.x, maxX: p.box3.max.x, minY: p.box3.min.y, maxY: p.box3.max.y, minZ: p.box3.min.z, maxZ: p.box3.max.z })));   // krew, pazury, ślady (core/decals.js)
    S.md = md; S.map = idx; S.seed = seed; if (!md.pads) S.padLabels = null;
    if (S.hemi0 === undefined) S.hemi0 = lighting.hemi.intensity;   // światło otoczenia z presetu; lobby ma je mocniejsze (md.hemiMul), mapy rund wracają do wartości z presetu
    if (!S.final) lighting.hemi.intensity = S.hemi0 * ambientMul(md);
    L.spawn = md.entry.slice();
    L.bounds = { minX: -md.A + 0.4, maxX: md.A - 0.4, minZ: -md.A + 0.4, maxZ: md.A - 0.4, maxY: md.H - 0.4 };
    if (S.board) placeBoard();
    mapBoard.dirty = true;
    if (teleport) { setPlayerPosition(md.entry[0], md.entry[1], md.entry[2]); toast(md.pads ? 'Vote: stand on a pad' : 'Map: ' + md.name, GOLD); }
}
// Pola głosowania: nazwa mapy i liczba głosów nad każdym polem (napisy przerysowują się przy zmianie liczników)
const PAD_COL = ['#ff8a7a', '#8ac4ff', '#ffd860', '#9aff90', '#e0a0ff', '#e8d8b0'];
function buildPads(md) {
    S.padLabels = md.pads.map((pd, i) => {
        const c = T.makeCanvas(512, 160), x = c.getContext('2d'), tx = T.toTex(c, false);
        const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tx, transparent: true, depthWrite: false })); sp.scale.set(3.0, 0.94, 1); sp.position.set(pd[0], 2.5, pd[1]); L.root.add(sp);
        return { ctx: x, tex: tx, drawn: '' };
    });
}
function drawPadLabels() {
    if (!S.padLabels) return;
    S.padLabels.forEach((pl, i) => {
        const key = S.opts[i] + ':' + S.votes[i] + ':' + (S.win === i && S.gate.ph === 'launching' ? 1 : 0); if (pl.drawn === key) return; pl.drawn = key;
        const x = pl.ctx, win = S.win === i && S.gate.ph === 'launching'; x.clearRect(0, 0, 512, 160);
        x.fillStyle = 'rgba(8,4,4,0.72)'; x.beginPath(); x.roundRect(6, 6, 500, 148, 22); x.fill();
        x.textAlign = 'center'; x.textBaseline = 'middle'; x.shadowColor = win ? '#ffffff' : PAD_COL[i % 6]; x.shadowBlur = win ? 26 : 12;
        x.fillStyle = win ? '#ffffff' : PAD_COL[i % 6]; x.font = 'bold 50px sans-serif'; x.fillText(MAPS[S.opts[i]].name, 256, 54);
        x.fillStyle = '#ffd8d0'; x.font = 'bold 44px sans-serif'; x.fillText(S.votes[i] + (S.votes[i] === 1 ? ' vote' : ' votes'), 256, 112);
        pl.tex.needsUpdate = true;
    });
}
// Tablica z wynikami na północnej ścianie lobby (wisi w miejscu md.board, zwrócona do wejścia)
function placeBoard() { const b = S.md.board || LOBBY.BOARD; S.board.position.set(b[0], b[1], b[2]); S.board.rotation.y = 0; }
const isAuth = () => S && N.NET.mode !== 'guest';   // głosowanie kończy host albo gracz solo
const inLobby = () => S && S.phase === 'lobby';
// Host kończy głosowanie od razu: wygrywa mapa z największą liczbą głosów (brak głosów = losowa)
function startNow() {
    if (!isAuth() || !inLobby() || S.gate.ph === 'launching') return;
    S.win = winnerOf(S.votes, Math.random); S.gate = { ph: 'launching', t: GATE.LAUNCH_SEC }; S.t = S.gate.t; S.netT = 0; mapBoard.dirty = true;
}
const mapBoard = new Terminal((t) => {
    t.background();
    if (!S) return;
    const g = S.gate, lobby = S.phase === 'lobby';
    const sub = !lobby ? 'Round in progress' : g.ph === 'launching' ? 'Loading ' + (S.win >= 0 ? MAPS[S.opts[S.win]].name : 'a random map of the 3') + ' in ' + Math.max(0, Math.ceil(g.t)) + ' s' : g.ph === 'counting' ? 'Voting ends in ' + Math.max(0, Math.ceil(g.t)) + ' s' : 'Stand on a pad to vote';
    t.header('Vote for the map', sub, AMBER_DIM);
    const lead = Math.max(0, ...S.votes);
    S.opts.forEach((mi, i) => {
        const m = MAPS[mi], y = 150 + i * 90, top = lead > 0 && S.votes[i] === lead;
        t.text((i + 1) + '. ' + m.name, 40, y, 32, top ? OK_COL : AMBER, 'left');
        t.text(S.votes[i] + (S.votes[i] === 1 ? ' vote' : ' votes'), 640, y, 32, top ? OK_COL : AMBER_DIM, 'right');
    });
    t.btn('start', 690, 154, 294, 130, 'START NOW', startNow, { tone: 'ok', size: 34, disabled: !isAuth() || !lobby || g.ph === 'launching' });
    t.text(isAuth() ? 'Host: ends the vote' : 'The host can end the vote', 837, 316, 20, AMBER_DIM, 'center');
    t.text(S.win >= 0 && g.ph === 'launching' ? MAPS[S.opts[S.win]].blurb : 'Vote for one of 3 random maps. Most votes wins, a tie is drawn at random, no votes = a random one of the 3.', 40, 574, 22, GOLD, 'left');
    t.text('The votes are counted from where you stand. The GAMES door takes you back.', 40, 610, 20, AMBER_DIM, 'left');
    t.scanlines();
});

// Światło otoczenia mapy: preset razy mnożnik mapy (lobby jasne) razy Night eyes ze sklepu na mapach rund (lokalnie, tylko wygląd)
const ambientMul = (md) => (md.hemiMul || 1) * (md.id === 'lobby' ? 1 : MSL.nightMul(getShop()));
// Układ drzewka (współrzędne płótna 1024x640): lewa kolumna to korzenie, dalej dzieci; linie łączą rodzica z dzieckiem
const SHOP_POS = { radar: [150, 250], early: [400, 250], map: [650, 250], boots: [150, 430], night: [400, 430] };
const SHOP_SHORT = { radar: 'arrow to the monster', early: 'sniff warning +3 s', map: 'hiding spots, 5 s', boots: 'run 6% faster', night: 'brighter map' };   // krótki opis pod węzłem
const SHOP_GREEN = '#3cff3c', SHOP_RED = '#e8261a';
function shopRivets(c, x, y, w, h) { c.fillStyle = '#9aa4ae'; for (const [rx, ry] of [[x + 14, y + 14], [x + w - 14, y + 14], [x + 14, y + h - 14], [x + w - 14, y + h - 14]]) { c.beginPath(); c.arc(rx, ry, 6, 0, 6.3); c.fill(); } }
// Wezeł drzewka jako przycisk: zielony kwadrat = masz (z licznikiem rund), czerwony okrąg z ceną = można kupić, ciemny = zablokowany (najpierw rodzic)
function shopNode(t, id, cx, cy, kind, label, sub, price, action) {
    const c = t.ctx, hov = t.hover.has(id), r = 46 + (hov ? 4 : 0);
    c.save(); c.lineWidth = 5; c.strokeStyle = hov ? '#ffffff' : '#10161c';
    if (kind === 'own') { c.fillStyle = SHOP_GREEN; t.rrect(cx - r, cy - r, r * 2, r * 2, 14); c.fill(); c.stroke(); c.fillStyle = '#145014'; c.fillRect(cx - r + 14, cy - 5, r * 2 - 28, 10); c.fillRect(cx - 5, cy - r + 14, 10, r * 2 - 28); }
    else if (kind === 'buy') { c.fillStyle = SHOP_RED; c.beginPath(); c.arc(cx, cy, r, 0, 6.3); c.fill(); c.stroke(); c.fillStyle = '#ffd0c8'; c.font = 'bold 30px "Courier New", monospace'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(String(price), cx, cy - 6); c.font = 'bold 15px "Courier New", monospace'; c.fillText(CURRENCY, cx, cy + 20); }
    else { c.fillStyle = '#4a1612'; t.rrect(cx - r, cy - r, r * 2, r * 2, 14); c.fill(); c.stroke(); c.fillStyle = '#b8a8a4'; c.font = 'bold 22px "Courier New", monospace'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('LOCKED', cx, cy - 6); c.font = 'bold 17px "Courier New", monospace'; c.fillText(String(price), cx, cy + 18); }
    c.restore();
    t.rrect(cx - 112, cy + r + 8, 224, 56, 6); c.fillStyle = 'rgba(10,16,22,0.88)'; c.fill();
    t.text(label, cx, cy + r + 26, 22, kind === 'lock' ? '#8a9096' : '#ffffff', 'center', true); t.text(sub, cx, cy + r + 52, 17, kind === 'own' ? '#9aff9a' : '#9fb4c8', 'center');
    if (action) t.buttons.push({ id: id, x: cx - 112, y: cy - r, w: 224, h: r * 2 + 64, action: action });
}
// Sklep w lobby (plansza jak w grach z drzewkiem ulepszeń): przedmioty ułatwiające uciekinierowi grę; kupno dodaje 5 rund (najwyżej 10), pakiety to kilka przedmiotów taniej (core/mshoplogic.js); wszystko lokalne
const shopBoard = new Terminal((t) => {
    const c = t.ctx; c.fillStyle = '#16202a'; c.fillRect(0, 0, t.W, t.H);
    if (!S) return;
    const shop = getShop(), M = MSL.MSHOP, fail = (b) => toast(b.reason === 'poor' ? 'Not enough ' + CURRENCY : b.reason === 'full' ? 'Already at the ' + M.MAX + ' round limit' : b.reason === 'locked' ? 'Unlock ' + (MSL.itemOf(b.req) ? MSL.itemOf(b.req).name : 'the previous item') + ' first' : 'Cannot buy', '#e0533f');
    // niebieska tablica z nitami
    t.rrect(10, 150, t.W - 20, t.H - 160, 18); c.fillStyle = '#1f5a9a'; c.fill(); c.lineWidth = 10; c.strokeStyle = '#7a828a'; c.stroke(); shopRivets(c, 10, 150, t.W - 20, t.H - 160);
    // tabliczka z tytułem i liczbą punktów
    t.rrect(150, 8, 640, 118, 10); c.fillStyle = '#1b6ab0'; c.fill(); c.lineWidth = 8; c.strokeStyle = '#8a9096'; c.stroke(); shopRivets(c, 150, 8, 640, 118);
    t.text('UNLOCK GADGETS', 470, 42, 46, '#ffffff', 'center', true); t.text('FOR THE RUNNER', 470, 88, 34, '#d8ecff', 'center', true);
    t.text('+' + M.ROUNDS + ' rounds per buy, max ' + M.MAX + '. Only you feel the effects.', 470, 115, 15, '#cfe4ff', 'center');
    t.rrect(808, 20, 150, 112, 14); c.fillStyle = '#10161c'; c.fill(); c.lineWidth = 5; c.strokeStyle = '#8a9096'; c.stroke();
    t.text(String(SAVE.wallet), 883, 66, String(SAVE.wallet).length > 5 ? 34 : 44, '#ffffff', 'center', true); t.text(CURRENCY.toUpperCase(), 883, 108, 20, '#cfd6dc', 'center', true);
    // legenda
    t.text('LEGEND', 790, 188, 20, '#ffffff', 'left', true);
    c.fillStyle = SHOP_GREEN; c.fillRect(790, 208, 22, 22); t.text('Owned', 822, 220, 17, '#e8f2ff', 'left');
    c.fillStyle = SHOP_RED; c.beginPath(); c.arc(801, 254, 12, 0, 6.3); c.fill(); t.text('Buy (price)', 822, 254, 17, '#e8f2ff', 'left');
    c.fillStyle = '#4a1612'; c.fillRect(790, 276, 22, 22); t.text('Locked', 822, 288, 17, '#e8f2ff', 'left');
    t.text('Buy the parent', 790, 326, 15, '#cfe4ff', 'left'); t.text('to unlock its child.', 790, 346, 15, '#cfe4ff', 'left');
    t.text('Scout', 40, 178, 20, '#cfe4ff', 'left', true); t.text('Gear', 40, 368, 20, '#cfe4ff', 'left', true);
    // linie drzewa: zielone, gdy rodzic jest kupiony
    c.lineWidth = 8; c.lineCap = 'round';
    for (const it of M.ITEMS) if (it.req) { const a = SHOP_POS[it.req], b = SHOP_POS[it.id]; c.strokeStyle = MSL.isOwned(shop, it.req) ? '#2bd62b' : '#0f3a66'; c.beginPath(); c.moveTo(a[0] + 50, a[1]); c.lineTo(b[0] - 50, b[1]); c.stroke(); }
    for (const it of M.ITEMS) {
        const [cx, cy] = SHOP_POS[it.id], left = MSL.roundsLeft(shop, it.id), r = MSL.canBuy(shop, SAVE.wallet, it.id), locked = r.reason === 'locked', own = MSL.isOwned(shop, it.id);
        const sub = locked ? 'needs ' + MSL.itemOf(it.req).name : (left > 0 ? left + '/' + M.MAX + (left === 1 ? ' round' : ' rounds') + (r.reason === 'full' ? ' (MAX)' : ' - tap +' + M.ROUNDS) : (own ? 'expired - tap +' + M.ROUNDS : SHOP_SHORT[it.id] || ''));
        shopNode(t, 'buy' + it.id, cx, cy, locked ? 'lock' : (own ? 'own' : 'buy'), it.name, sub, it.price, () => { const b = buyItem(it.id); if (b.ok) { toast(it.name + ' +' + M.ROUNDS + ' rounds', '#9aff60'); shopBoard.dirty = true; } else fail(b); });
    }
    M.BUNDLES.forEach((b, i) => {
        const r = MSL.canBuyBundle(shop, SAVE.wallet, b.id), save = MSL.bundleFull(b) - b.price, x = 40 + i * 330, y = 548, hov = t.hover.has('pack' + b.id);
        t.rrect(x, y, 310, 62, 10); c.fillStyle = r.ok ? (hov ? '#5aff5a' : '#1e9a1e') : '#2a3a4a'; c.fill(); c.lineWidth = hov ? 5 : 3; c.strokeStyle = hov ? '#ffffff' : '#10161c'; c.stroke();
        t.text(b.name, x + 155, y + 22, 24, r.ok ? '#ffffff' : '#7f93a6', 'center', true); t.text(b.price + ' ' + CURRENCY + ' (save ' + save + ')', x + 155, y + 46, 17, r.ok ? '#e8ffe8' : '#7f93a6', 'center');
        t.buttons.push({ id: 'pack' + b.id, x: x, y: y, w: 310, h: 62, action: () => { const q = buyPack(b.id); if (q.ok) { toast(b.name + ': +' + M.ROUNDS + ' rounds each', '#9aff60'); shopBoard.dirty = true; } else fail(q); } });
    });
});

// Map sense (Runner shop): przez MAP_SECS s od startu rundy uciekinier widzi znaczniki kryjówek (md.hides, tylko stacja); jedna siatka punktów bez głębi i mgły, lokalnie
function clearMapSense() { if (S && S.mapSense) { S.mapSense.pts.removeFromParent(); S.mapSense.pts.geometry.dispose(); S.mapSense.pts.material.dispose(); S.mapSense = null; } }
function startMapSense(hides) {
    clearMapSense(); if (!hides || !hides.length) return;
    const pos = new Float32Array(hides.length * 3); hides.forEach((h, i) => { pos[i * 3] = h[0]; pos[i * 3 + 1] = h[1] + 1.1; pos[i * 3 + 2] = h[2]; });
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const pts = new THREE.Points(g, new THREE.PointsMaterial({ color: 0x70ffc0, size: 14, sizeAttenuation: false, depthTest: false, depthWrite: false, fog: false, transparent: true, opacity: 0.9 }));
    pts.frustumCulled = false; pts.renderOrder = 998; pts.visible = false; L.root.add(pts); S.mapSense = { pts: pts, t: MSL.MSHOP.MAP_SECS };
}
function updateMapSense(dt) {
    const m = S.mapSense; if (!m) return;
    if (S.phase !== 'play') { clearMapSense(); return; }
    m.t -= dt; if (m.t <= 0) { clearMapSense(); return; }
    m.pts.visible = S.mon !== 'me' && !S.caught.has('me');
}

// ---------- SIEĆ I ROLA ----------
function isAuthority() {
    if (N.NET.mode !== 'guest') return true;
    const hs = N.hostState();
    return !(hs && hs.lvl === 'monster' && S.clock - S.lastHostMsg < 1.5);
}
function participants() {
    if (S.testParts) return S.testParts.slice();   // tylko testy (debugGrab): udawany gracz-potwór bez sieci
    const list = ['me'];
    if (N.NET.mode === 'host') for (const id in N.playersState) { if (id === N.myId()) continue; const st = N.playersState[id]; if (st && st.lvl === 'monster' && st.head) list.push(id); }
    return list;
}
const toNet = (id) => id === 'me' ? N.myId() : id;
const fromNet = (id) => id === N.myId() ? 'me' : id;
// Laboratorium potworów: host wybiera budowę na starcie rundy (gracz-potwór: jego zgłoszona i oczyszczona, bot: własna), rozsyła ją w 'st' i każdy liczy z niej
// to samo (puls, strach, bicie serca, poświata). Zasięg łapania i bota liczy host; szybkość ruchu potwora ustawia jego własny klient (jak dawniej MONSTER_BOOST).
const myBuild = () => MLB.activeBuild(getMlab());
const plainBuild = (b) => !b || (b.c === 0 && b.p.every(v => v === 0));
function setBuild(b) { S.mb = b || null; S.ab = MLB.abilities(S.mb); }
function onNet(msg, from) {
    if (!S || !msg) return;
    if (N.NET.mode === 'host') { const st = N.playersState[from], b = msg.k === 'mb' ? MLB.cleanBuild(msg.b) : null; if (b && st && st.lvl === 'monster') S.builds[from] = b; return; }
    if (msg.k !== 'st') return;
    S.lastHostMsg = S.clock;
    const pk = cleanMapPick(msg.mp, msg.sd);   // mapa od hosta: tylko liczby z zakresów
    if (msg.ph === 'lobby') {
        if (S.map !== -1) applyLobby(true);
        const op = cleanOptions(msg.op); if (op && op.join() !== S.opts.join()) { S.opts = op; prefetchOpts(); }   // 3 losowe mapy od hosta (tylko liczby z zakresu)
        const vt = cleanVotes(msg.vt); if (vt) S.votes = vt;
        S.gate = { ph: msg.gp === 'counting' || msg.gp === 'launching' ? msg.gp : 'open', t: Number.isFinite(msg.t) ? Math.max(0, Math.min(60, msg.t)) : 0 };
        S.win = Number.isInteger(msg.wn) && msg.wn >= 0 && msg.wn < LOBBY.OPTIONS ? msg.wn : -1;
        S.phase = 'lobby'; S.t = S.gate.t; S.mon = null; setBuild(null); S.caught = new Set(); S.surv = []; S.dm = cleanDismember(null); S.fallenNet = []; S.hold = null; S.tot = newTotems();
        return;
    }
    if (pk && (pk.i !== S.map || pk.seed !== S.seed)) applyMap(pk.i, pk.seed, true);
    const prev = S.phase;
    S.phase = msg.ph; S.t = msg.t; S.mon = msg.mon ? fromNet(msg.mon) : null;
    setBuild(msg.ph === 'play' || msg.ph === 'results' ? MLB.cleanBuild(msg.mb) : null);   // budowa potwora od hosta: tylko poprawne części w budżecie
    const wasCaught = S.caught.has('me');
    S.caught = new Set((msg.caught || []).map(fromNet)); S.surv = (msg.surv || []).map(fromNet); S.dm = cleanDismember(msg.dm);   // urwane kończyny od hosta (tylko poprawne kody)
    S.fallenNet = cleanFallen(msg.fl).map(e => Object.assign(e, { id: fromNet(e.id) }));   // znaczniki upadku od hosta (tylko poprawne liczby)
    const tt = msg.ph === 'play' ? cleanTotems(msg.tm, msg.es) : null;   // totemy od hosta: postępy w zakresie, uciekinierzy jako napisy
    if (tt) { tt.esc = tt.esc.map(fromNet); totemFx(S.tot, tt); S.tot = tt; } else if (msg.ph !== 'play') S.tot = newTotems();
    const hd = cleanHold(msg.hd); S.hold = hd && msg.ph === 'play' ? { id: fromNet(hd.id), hand: hd.hand } : null;   // kogo potwór trzyma w dłoni (od hosta)
    const tw = cleanThrow(msg.tw);   // rzut albo upuszczenie: każdy numer raz; pierwszy stan po wejściu tylko zapamiętuje numer
    if (S.lastTw === undefined) S.lastTw = tw ? tw.n : -1;
    else if (tw && tw.n !== S.lastTw) { S.lastTw = tw.n; if (fromNet(tw.id) === 'me') applyThrow(tw.v); }
    if (!wasCaught && S.caught.has('me')) localCaught();
    if (wasCaught && !S.caught.has('me') && msg.ph === 'play') savedNotice();   // koledzy cię podnieśli
    if (msg.ph === 'play' && prev !== 'play') startedRound();
    if (msg.ph === 'results' && prev !== 'results') roundOver();
}
function broadcast() {
    N.sendLevelMsg({ k: 'st', mp: S.map, sd: S.seed, op: S.opts, vt: S.votes, gp: S.gate.ph, wn: S.win, ph: S.phase, t: S.t, mon: S.mon && S.mon !== 'bot' ? toNet(S.mon) : null, caught: [...S.caught].map(toNet), surv: S.surv.map(toNet), dm: Object.assign({}, S.dm),
        hd: S.grab ? [toNet(S.grab.id), S.grab.hand] : null, tw: S.tw || null, fl: fallenList().map(e => [toNet(e.id), +e.x.toFixed(2), +e.y.toFixed(2), +e.z.toFixed(2), +e.p.toFixed(2), +e.r.toFixed(1)]),
        tm: S.tot.p.map(v => +v.toFixed(2)).concat([S.tot.open ? 1 : 0]), es: S.tot.esc.map(toNet), mb: S.phase === 'play' || S.phase === 'results' ? S.mb : null });
}
function startedRound() {
    S.rewarded = false;
    // Potwór i uciekający startują w różnych końcach stacji
    const md = S.md;   // starty są z wolnych miejsc mapy, bez losowego przesunięcia
    if (S.mon === 'me') setPlayerPosition(md.monster[0], md.monster[1], md.monster[2]);
    else { const sp = md.survivors[(Math.random() * md.survivors.length) | 0]; setPlayerPosition(sp[0], sp[1], sp[2]); }
    // Start potwora: jumpscare u wszystkich uciekających (potwór dostaje ryk i wibrację)
    if (S.mon !== 'me' && S.scare) S.scare.trigger();
    if (S.mon !== 'me' && S.md && S.md.monster) SFX.roar(0.55, { x: S.md.monster[0], y: S.md.monster[1] + 1.5, z: S.md.monster[2] });   // uciekinierzy słyszą ryk z miejsca startu potwora
    if (S.mon === 'me') { toast('You are the MONSTER! Catch everyone!', '#ff4a2a'); SFX.roar(0.8); buzz('both', 0.8, 400); }
    else if (S.mon === 'bot') toast((plainBuild(S.mb) ? 'The mannequin' : S.mb.n) + ' is hunting you. Survive 2 minutes!', '#ff6a4a');
    else toast('Run! Do not let the monster touch you!', '#ff6a4a');
}
function roundOver() {
    if (S.rewarded) return; S.rewarded = true;
    if (S.surv.includes('me') && escaped('me')) { toast('You escaped through the gate! +' + TOTEM.BONUS + ' bonus', '#7fc47f'); levelReward('monster', REWARD + TOTEM.BONUS, REWARD + TOTEM.BONUS, 'escaped through the gate'); }
    else if (S.surv.includes('me')) { toast('You survived!', '#7fc47f'); levelReward('monster', REWARD, REWARD, 'survived the monster'); }
    else if (S.mon === 'me' && S.surv.length === 0) { toast('You caught everyone!', '#7fc47f'); levelReward('monster', REWARD, REWARD, 'caught everyone'); }
    else if (S.mon === 'me') toast('Time is up. Some escaped you.', '#ffb030');
    else toast('You were caught. No reward this round.', '#e0533f');
    // Bestiariusz graczy: rundy, złapani i wygrane mojej budowy (gracz-potwór albo mój bot solo); osiągnięcie za złapanie wszystkich własnym potworem
    const mine = S.mon === 'me' || (S.mon === 'bot' && N.NET.mode !== 'guest'), caught = S.mon === 'bot' ? (S.caught.has('me') ? 1 : 0) : S.caught.size, all = caught > 0 && S.surv.length === 0;
    if (mine) patchMlab(MLB.noteRound(getMlab(), caught, all));
    if (S.mon === 'me' && all && !plainBuild(S.mb)) unlockAchievement('mlab_win');
}

// ---------- LOBBY: liczenie głosów (host albo gracz solo, z własnego widoku pozycji głów) ----------
function lobbyThink(dt) {
    const heads = {};
    for (const id of participants()) { const h = headOf(id); if (h) heads[id] = { x: h.x, y: h.y, z: h.z }; }
    const v = countVotes(heads, S.md.pads);
    S.votes = v.counts;
    if (S.gate.ph === 'launching') { const r = gateStep(S.gate, dt, v.total, Object.keys(heads).length); S.gate = { ph: r.ph, t: r.t }; S.t = S.gate.t; if (r.event === 'go') launchVoted(); return; }
    const r = gateStep(S.gate, dt, v.total, Object.keys(heads).length);
    S.gate = { ph: r.ph, t: r.t }; S.t = S.gate.t;
    if (r.event === 'lock') S.win = winnerOf(v.counts, Math.random);   // remis rozstrzyga losowanie, brak głosów = -1 (losowa mapa)
    mapBoard.dirty = true;
}
function launchVoted() {
    const idx = S.win >= 0 ? S.opts[S.win] : S.opts[(Math.random() * S.opts.length) | 0], pk = pickMap(idx, -1);   // wygrana propozycja albo losowa z trzech
    S.lastMap = idx;
    S.phase = 'wait'; S.t = WAIT_AFTER_VOTE; S.gate = { ph: 'open', t: 0 }; S.win = -1; S.mon = null;
    applyMap(pk.i, pk.seed, true); S.netT = 0; mapBoard.dirty = true;
}

// ---------- MÓZG RUNDY (host albo gracz solo) ----------
function think(dt, p) {
    if (S.phase === 'lobby') { lobbyThink(dt); return; }   // głosowanie na mapę
    S.t -= dt;
    if (S.phase === 'wait') {
        if (S.t <= 0) {
            const parts = participants();
            S.mon = parts.length >= 2 ? parts[(Math.random() * parts.length) | 0] : 'bot';
            setBuild(S.mon === 'me' || S.mon === 'bot' ? myBuild() : S.builds[S.mon] || null);
            S.caught = new Set(); S.surv = []; S.dm = Object.create(null); S.fallen = Object.create(null); S.rescued = new Set(); S.grab = null; S.hold = null; S.phase = 'play'; S.t = ROUND; S.tot = newTotems();
            if (S.mon === 'bot') { S.bot = { x: S.md.monster[0], y: 0, z: S.md.monster[2], vy: 0, speed: S.ab.botSpeed * PACE, ground: true, stuck: 0, lastD: 99, side: 0 }; }
            startedRound();
        }
    } else if (S.phase === 'play') {
        const parts = participants().filter(id => id !== S.mon);
        if (S.mon === 'bot') moveBot(dt, p);
        else { grabTick(dt, parts); for (const id of parts) if (!S.caught.has(id) && !graced(id) && !(S.grab && S.grab.id === id) && touched(id)) catchPlayer(id); }
        rescueTick(dt, parts); totemTick(dt, parts);
        if (S.t <= 0 || parts.every(id => S.caught.has(id) || escaped(id))) {
            if (S.grab) release(false);
            S.surv = parts.filter(id => !S.caught.has(id)); S.phase = 'results'; S.t = RESULTS; roundOver();
        }
        S.hold = S.grab ? { id: S.grab.id, hand: S.grab.hand } : null;
    } else if (S.phase === 'results' && S.t <= 0) {
        setBuild(null); S.phase = 'lobby'; S.gate = { ph: 'open', t: 0 }; S.opts = pickOptions(S.lastMap, Math.random); prefetchOpts(); S.votes = [0, 0, 0]; S.win = -1; S.t = 0; S.mon = null; S.bot = null; S.dm = Object.create(null); S.fallen = Object.create(null);   // po rundzie wszyscy wracają do lobby na nowe głosowanie
        applyLobby(true);
        S.netT = 0; mapBoard.dirty = true;
    }
}
// Pozycja dłoni potwora i głowy gracza (lokalnie albo z sieci)
function handsOf(id) {
    if (id === 'me') return hands.L ? [hands.L.position, hands.R.position] : [];
    const st = N.playersState[id]; if (!st || !st.h1) return [];
    return [new THREE.Vector3().fromArray(st.h1.p), new THREE.Vector3().fromArray(st.h2.p)];
}
function headOf(id) {
    if (id === 'me') { camera.getWorldPosition(_p); return _p.clone(); }
    const st = N.playersState[id]; return st && st.head ? new THREE.Vector3().fromArray(st.head.p) : null;
}
function touched(id) {
    const hd = headOf(id); if (!hd) return false;
    const body = hd.clone(); body.y -= 0.45;
    return handsOf(S.mon).some(h => h.distanceTo(hd) < S.ab.catchDist || h.distanceTo(body) < S.ab.catchDist + 0.05);
}
// ---------- CHWYT, RZUT I URYWANIE (gracz-potwór; core/dismemberlogic.js: GRAB). Liczy host z własnego widoku dłoni i zacisku potwora, ofiara tylko wykonuje jego stan ----------
function gripsOf(id) {
    if (id === 'me') return hands.L ? [hands.L.userData.rig.grip, hands.R.userData.rig.grip] : [0, 0];
    const st = N.playersState[id]; return st && st.h1 ? [st.h1.g || 0, st.h2.g || 0] : [0, 0];
}
function grabTick(dt, parts) {
    const hp = handsOf(S.mon), g = gripsOf(S.mon), G = S.grabSt || (S.grabSt = { was: [false, false], hist: [[], []] });
    if (hp.length < 2) { if (S.grab) release(false); return; }
    const on = [0, 1].map(i => gripped(g[i], G.was[i])); G.was = on;
    for (let i = 0; i < 2; i++) { const h = G.hist[i]; h.push({ t: S.clock, x: hp[i].x, y: hp[i].y, z: hp[i].z }); while (h.length > 2 && S.clock - h[0].t > GRAB.VEL_WINDOW * 2) h.shift(); }
    const gr = S.grab;
    if (gr) {
        gr.t += dt;
        if (!parts.includes(gr.id) || S.caught.has(gr.id) || gr.t > (S.maxHold || GRAB.MAX_HOLD)) return release(false);   // wyszedł, odpadł albo potwór trzyma za długo: wypada bez rzutu
        if (!on[gr.hand]) return release(true);   // potwór otworzył dłoń: rzut
        const o = 1 - gr.hand;
        if (!on[o]) { gr.pinch = null; return; }
        const d = hp[0].distanceTo(hp[1]);
        if (!gr.pinch) { const vh = handsOf(gr.id), part = tearPart(hp[o], { head: headOf(gr.id), l: vh[0] || null, r: vh[1] || null }, S.dm[toNet(gr.id)] || 0); if (part) gr.pinch = { part: part, d0: d }; return; }
        if (tearReady(gr.pinch.d0, d)) tearOff(gr.id, gr.pinch.part);
        return;
    }
    const cands = []; for (const id of parts) { if (S.caught.has(id) || graced(id)) continue; const h = headOf(id); if (h) cands.push({ id: id, x: h.x, y: h.y, z: h.z }); }
    const tg = grabTarget(hp.map((h, i) => ({ x: h.x, y: h.y, z: h.z, on: on[i] })), cands); if (!tg) return;
    S.grab = { id: tg.id, hand: tg.hand, t: 0, pinch: null }; S.netT = 0;
    if (S.mon === 'me') { SFX.stinger(); buzz(tg.hand ? 'right' : 'left', 0.8, 200); toast('Got one! Open your hand to throw. Grab the head or an arm with your other hand and pull to rip it off.', '#ff6a4a'); }
}
// Urwana część trzymanego gracza: jedna ręka = żyje dalej w dłoni potwora, druga ręka albo głowa = odpada i wypada z dłoni
function tearOff(id, part) {
    const key = toNet(id), out = catchOutcome(S.dm[key] || 0, part); S.dm[key] = out.code; S.grab.pinch = null; S.netT = 0;
    if (S.mon === 'me') { SFX.stinger(); buzz('both', 1, 250); toast(out.dead ? (part === DM.HEAD ? 'You ripped the head off!' : 'You tore off both arms!') : 'You tore off an arm!', '#ff3a2a'); }
    if (out.dead) { S.caught.add(id); markFallen(id); if (id === 'me') localCaught(); release(false); }
}
// Puszczenie: rzut z prędkością dłoni (throw) albo upuszczenie; numer rzutu idzie w stanie (tw), ofiara stosuje każdy numer raz. Żywa ofiara (rzucona albo upuszczona) dostaje ochronę GRACE.
function release(throwIt) {
    const gr = S.grab; S.grab = null; S.hold = null; if (!gr) return;
    const v = throwIt ? throwVelocity(handVelocity(S.grabSt.hist[gr.hand])) : [0, 0, 0];
    if (!S.caught.has(gr.id)) (S.grace || (S.grace = Object.create(null)))[gr.id] = S.clock + GRACE;   // żywa ofiara (rzucona albo upuszczona po MAX_HOLD) nie zostaje od razu złapana ani chwycona znowu
    if (throwIt && S.mon === 'me') toast('Thrown!', '#ff8a4a');
    S.throwN = (S.throwN || 0) + 1; S.tw = [toNet(gr.id), +v[0].toFixed(2), +v[1].toFixed(2), +v[2].toFixed(2), S.throwN]; S.netT = 0;
    if (gr.id === 'me') applyThrow(v);
}
// U ofiary: głowa wisi w dłoni potwora (ciało przesuwane co klatkę, bez prędkości); po puszczeniu prędkość rzutu od hosta
function carryTick() {
    const h = S.hold;
    if (!h || h.id !== 'me' || S.phase !== 'play' || !S.mon || S.mon === 'me') { S.carried = false; return; }
    const hp = handsOf(S.mon)[h.hand]; if (!hp) return;
    camera.getWorldPosition(_p); const b = playerBody.position;
    setPlayerPosition(b.x + hp.x - _p.x, b.y + hp.y - 0.15 - _p.y, b.z + hp.z - _p.z);
    if (!S.carried) { S.carried = true; SFX.scare(); buzz('both', 0.9, 300); toast('The monster has you in its hand!', '#ff3a2a'); }
}
function applyThrow(v) {
    S.carried = false; S.hold = null;
    playerBody.velocity.set(v[0], v[1], v[2]);
    if (Math.hypot(v[0], v[1], v[2]) > 2) { buzz('both', 0.7, 250); toast('You were thrown!', '#ff8a4a'); }
}
// Złapanie: los (lewa ręka, prawa ręka, obie, głowa) decyduje o życiu (catchOutcome): jedna ręka = gracz żyje i gra dalej z krótką ochroną (GRACE), dwie ręce albo głowa = odpada.
// Kod urwania idzie do wszystkich w S.dm (wygląd zależy od opcji Gore), a w S.caught ląduje tylko ten, kto odpadł.
const escaped = (id) => !!(S.tot && S.tot.esc.includes(id));   // uciekł bramą: bezpieczny do końca rundy
const graced = (id) => !!(S.grace && S.grace[id] > S.clock) || escaped(id);
// ---------- RATOWANIE (core/rescuelogic.js): host albo solo liczy z własnego widoku pozycji głów ----------
const monsterSpot = () => { if (S.mon === 'bot') return S.bot ? { x: S.bot.x, z: S.bot.z } : null; const h = S.mon ? headOf(S.mon) : null; return h ? { x: h.x, z: h.z } : null; };
function markFallen(id) {
    if (S.phase !== 'play') return;
    const runners = participants().filter(x => x !== S.mon).length;
    if (!canMark(runners, S.rescued.has(id))) return;
    const hd = headOf(id); if (!hd) return;
    const boxes = L.obstacles.filter(o => o.box3).map(o => ({ minX: o.box3.min.x, maxX: o.box3.max.x, minY: o.box3.min.y, maxY: o.box3.max.y, minZ: o.box3.min.z, maxZ: o.box3.max.z }));
    S.fallen[id] = newFallen(hd.x, groundBelow(boxes, hd.x, hd.y - 1.0, hd.z, L.floorY || 0), hd.z, S.clock);   // znacznik na ziemi (albo dachu) pod miejscem złapania, także gdy ofiara wisiała w dłoni potwora
}
function fallenList() {
    const out = [];
    for (const id of Object.keys(S.fallen)) { const f = S.fallen[id]; out.push({ id: id, x: f.x, y: f.y, z: f.z, p: f.prog, r: secondsLeft(f, S.clock) }); }
    return out;
}
function rescueTick(dt, parts) {
    const ids = Object.keys(S.fallen); if (!ids.length) return;
    const mp = monsterSpot();
    for (const id of ids) {
        const f = S.fallen[id];
        const heads = []; for (const x of parts) { if (x === id || S.caught.has(x)) continue; const h = headOf(x); if (h) heads.push({ id: x, x: h.x, y: h.y, z: h.z }); }
        const who = nearestRescuer(f, heads), danger = !!mp && Math.hypot(mp.x - f.x, mp.z - f.z) < RESCUE.DANGER;
        const r = rescueStep(f, !!who, danger, dt, S.clock); f.prog = r.prog;
        if (r.state === 'done') reviveHost(id, who);
        else if (r.state === 'lost') { delete S.fallen[id]; if (id === 'me') toast('Nobody reached you in time.', '#e0533f'); }
    }
}
// Uratowany wraca z odzyskanymi rękami i dłuższą ochroną; po stronie gościa robi to stan od hosta (lista złapanych i kody urwania)
function reviveHost(id, by) {
    delete S.fallen[id]; S.caught.delete(id); S.rescued.add(id); S.dm[toNet(id)] = 0;
    (S.grace || (S.grace = Object.create(null)))[id] = S.clock + GRACE * 2;
    if (id === 'me') savedNotice();
    else if (by === 'me') { SFX.bell(); buzz('both', 0.6, 200); toast('You pulled a teammate back up!', '#7fc47f'); }
}
function savedNotice() { SFX.bell(); buzz('both', 0.8, 300); toast('You were saved! Run!', '#7fc47f'); }
// Znaczniki upadku: pierścień na ziemi, kolumna światła i tarcza, która rośnie z postępem ratowania (czerwień -> zieleń), a gaśnie, gdy kończy się czas
function tickRescueMarks(dt) {
    const list = S.phase === 'play' ? (isAuthority() ? fallenList() : S.fallenNet) : [];
    for (let i = 0; i < Math.max(list.length, S.rmarks.length); i++) {
        let mk = S.rmarks[i];
        if (i >= list.length) { if (mk) mk.g.visible = false; continue; }
        if (!mk) {
            const g = new THREE.Group(), add = (geo, col) => { const mat = new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.6, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }); const m2 = new THREE.Mesh(geo, mat); g.add(m2); return m2; };
            const ring = add(new THREE.RingGeometry(1.0, 1.4, 32).rotateX(-Math.PI / 2), 0xff2a1a), beam = add(new THREE.CylinderGeometry(0.16, 0.16, 3.2, 10, 1, true).translate(0, 1.6, 0), 0xff2a1a), disc = add(new THREE.CircleGeometry(1.0, 32).rotateX(-Math.PI / 2), 0xff2a1a);
            ring.frustumCulled = beam.frustumCulled = disc.frustumCulled = false; L.root.add(g); mk = S.rmarks[i] = { g: g, ring: ring, beam: beam, disc: disc };
        }
        const e = list[i], k = e.p, pulse = 0.5 + 0.5 * Math.sin(S.clock * 5), low = e.r < 8 ? (Math.sin(S.clock * 14) > 0 ? 1 : 0.25) : 1;   // pod koniec czasu miga
        mk.g.visible = true; mk.g.position.set(e.x, e.y + 0.03, e.z);
        const col = mk.ring.material.color.setRGB(1 - 0.7 * k, 0.16 + 0.84 * k, 0.1 + 0.3 * k); mk.beam.material.color.copy(col); mk.disc.material.color.copy(col);
        mk.ring.material.opacity = (0.45 + 0.3 * pulse) * low; mk.beam.material.opacity = (0.18 + 0.22 * k + 0.08 * pulse) * low; mk.disc.material.opacity = (0.25 + 0.3 * k) * low;
        mk.disc.scale.setScalar(Math.max(0.001, k)); mk.ring.scale.setScalar(1 + 0.04 * pulse);
    }
}
// ---------- TOTEMY UCIECZKI (core/totemlogic.js): host albo solo liczy z własnego widoku głów, goście dostają postępy (cleanTotems) ----------
function totemTick(dt, parts) {
    if (!S.tpl) return;
    const heads = []; for (const id of parts) { if (S.caught.has(id)) continue; const h = headOf(id); if (h) heads.push({ id: id, x: h.x, y: h.y, z: h.z }); }
    const r = totemStep(S.tot, dt, heads, monsterSpot(), S.tpl);
    if (r.events.length) { totemFx(S.tot, r.st); S.netT = 0; }
    for (const e of r.events) if (e.type === 'lit' && S.mon === 'bot' && S.bot) S.bot.speed = Math.min(S.ab.botMax * PACE, S.bot.speed + 0.35);   // bot słyszy zapalony totem i przyspiesza
    S.tot = r.st;
}
// Efekty zmian stanu (u hosta po kroku, u gościa po wiadomości): błysk i dźwięk zapalonego totemu (słyszy go też potwór), otwarcie bramy, ucieczka
function totemFx(prev, next) {
    if (!S.tpl) return;
    for (let i = 0; i < TOTEM.COUNT; i++) if (!isLit(prev, i) && isLit(next, i)) {
        const q = S.tpl.totems[i]; S.tflash[i] = S.clock; SFX.stinger({ x: q[0], y: q[2] + 1.6, z: q[1] });
        if (S.mon === 'me') { toast('A totem was lit! Hunt them down before the gate opens.', '#ff6a4a'); buzz('both', 0.5, 200); }
        else toast('Totem ' + litCount(next) + '/' + TOTEM.COUNT + ' lit! The monster heard it.', '#ffd27a');
    }
    if (!prev.open && next.open) { SFX.bell(); toast(S.mon === 'me' ? 'The gate is open! Guard it!' : 'All totems burn: the GATE is open! Run to it!', '#7fffd0'); }
    if (!prev.esc.includes('me') && next.esc.includes('me')) {
        SFX.bell(); buzz('both', 0.8, 300); toast('You escaped! +' + TOTEM.BONUS + ' bonus at the end of the round.', '#7fc47f');
        setTimeout(() => { if (S && escaped('me') && S.phase === 'play') startSpectate(specCandidates); }, 1200);
    }
}
// 3D: kamienne słupy z runą (jedna InstancedMesh na rodzaj), słup światła (addytywny, kolor = postęp), brama z ramą i portalem. 5 wywołań rysowania.
function buildTotems(pl) {
    const n = TOTEM.COUNT, I = (geo, mat) => { const m = new THREE.InstancedMesh(geo, mat, n); m.frustumCulled = false; L.root.add(m); return m; };
    const stone = I(new THREE.BoxGeometry(0.55, 1.3, 0.55).translate(0, 0.65, 0), new THREE.MeshStandardMaterial({ color: 0x5a5248, roughness: 0.9 }));
    const rune = I(new THREE.OctahedronGeometry(0.26).translate(0, 1.62, 0), new THREE.MeshBasicMaterial({ color: 0xffffff }));
    const beam = I(new THREE.CylinderGeometry(0.2, 0.2, 1, 10, 1, true).translate(0, 0.5, 0), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
    const m4 = new THREE.Matrix4(), c = new THREE.Color(0, 0, 0);
    pl.totems.forEach((q, i) => { m4.makeTranslation(q[0], q[2], q[1]); stone.setMatrixAt(i, m4); rune.setMatrixAt(i, m4); beam.setMatrixAt(i, m4); rune.setColorAt(i, c); beam.setColorAt(i, c); });
    const gq = pl.gate, gate = new THREE.Group(); gate.position.set(gq[0], gq[2], gq[1]); gate.lookAt(0, gq[2], 0);
    const parts = [new THREE.BoxGeometry(0.35, 3.0, 0.35).translate(-1.35, 1.5, 0), new THREE.BoxGeometry(0.35, 3.0, 0.35).translate(1.35, 1.5, 0), new THREE.BoxGeometry(3.05, 0.35, 0.4).translate(0, 3.1, 0)];
    const frame = new THREE.Mesh(mergeGeometries(parts), new THREE.MeshStandardMaterial({ color: 0x3a3430, roughness: 0.7, metalness: 0.4, emissive: 0x200404 })); parts.forEach(g => g.dispose());
    const portal = new THREE.Mesh(new THREE.PlaneGeometry(2.35, 2.9).translate(0, 1.45, 0), new THREE.MeshBasicMaterial({ color: 0x40ffc0, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
    portal.visible = false; gate.add(frame, portal); L.root.add(gate);
    return { stone: stone, rune: rune, beam: beam, gate: gate, frame: frame, portal: portal };
}
const _tc = new THREE.Color(), _tm = new THREE.Matrix4();
function tickTotems(t) {
    const fx = S.tfx; if (!fx || !S.tpl) return;
    const on = S.phase === 'play' || S.phase === 'wait', st = S.tot;
    fx.stone.visible = fx.rune.visible = fx.beam.visible = fx.gate.visible = on;
    if (!on) return;
    S.tpl.totems.forEach((q, i) => {
        const k = st.p[i] / TOTEM.NEED, lit = k >= 1, fl = Math.max(0, 1 - (S.clock - S.tflash[i]) / 1.5), pu = 0.75 + 0.25 * Math.sin(t * 4 + i);
        fx.rune.setColorAt(i, lit ? _tc.setRGB(0.5 + 0.5 * fl, 1, 1).multiplyScalar(pu) : _tc.setRGB(0.25 + 0.75 * k, 0.08 + 0.4 * k, 0.04));
        fx.beam.setColorAt(i, lit ? _tc.setRGB(0.2 + 0.8 * fl, 0.7 + 0.3 * fl, 1).multiplyScalar(0.35 + 0.65 * fl) : _tc.setRGB(0.6 * k, 0.3 * k, 0.05 * k));
        _tm.makeScale(1 + 1.5 * fl, lit ? 14 : 0.2 + 3 * k, 1 + 1.5 * fl).setPosition(q[0], q[2] + 1.6, q[1]); fx.beam.setMatrixAt(i, _tm);
    });
    fx.rune.instanceColor.needsUpdate = fx.beam.instanceColor.needsUpdate = fx.beam.instanceMatrix.needsUpdate = true;
    fx.portal.visible = st.open; if (st.open) fx.portal.material.opacity = 0.45 + 0.25 * Math.sin(t * 5);
    fx.frame.material.emissive.setHex(st.open ? 0x0a6a4a : 0x200404);
}
export function debugTotems(act, i) {   // tylko testy: stan totemów, pozycje i wymuszenie zapalenia (act 'light', i)
    if (!S) return null;
    if (act === 'light' && S.tpl) { const prev = S.tot, p = S.tot.p.slice(); p[i] = TOTEM.NEED; const nx = { p: p, open: prev.open, esc: prev.esc }; totemFx(prev, nx); S.tot = nx; }
    return { tpl: S.tpl, p: S.tot.p.slice(), open: S.tot.open, esc: S.tot.esc.slice(), built: !!S.tfx, visible: !!(S.tfx && S.tfx.stone.visible), portal: !!(S.tfx && S.tfx.portal.visible), botSpeed: S.bot ? S.bot.speed : null, phase: S.phase };
}
function catchPlayer(id, forced) {   // forced: tylko testy (debugCatch) wymuszają wylosowany kod
    const key = toNet(id), out = catchOutcome(S.dm[key] || 0, forced || pickDismember(Math.random));
    S.dm[key] = out.code;
    if (out.dead) {
        S.caught.add(id); markFallen(id);
        if (id === 'me') localCaught();
        if (S.mon === 'me') { SFX.stinger(); buzz('both', 0.7, 150); toast('Caught one!', '#ff6a4a'); }
    } else {
        (S.grace || (S.grace = Object.create(null)))[id] = S.clock + GRACE;   // przeżył: potwór nie urwie mu od razu drugiej ręki
        if (S.mon === 'me') { SFX.stinger(); buzz('both', 0.5, 120); toast('You tore off a hand! One more grab finishes them.', '#ff8a4a'); }
    }
}
// Urwane kończyny: pokazujemy je tylko, gdy gracz ma włączone Gore (menu pauzy; domyślnie włączone). Własne ręce chowamy lokalnie, cudze robi network.js (setDismember).
// Animacja u ofiary: przez TEAR_TIME s drżą kontrolery i narasta czerwony błysk, potem ręce znikają (głowa: tylko błysk i krew), a to trwa do nowej rundy albo lobby.
const TEAR_TIME = 0.6;
function localDismember(code) {
    if (code === S.localDm) return;
    const prev = S.localDm || 0; S.localDm = code;
    if (!code) { S.tearT = 0; S.flashA = 0; clearLocalTear(); if (hands.L) hands.L.visible = true; if (hands.R) hands.R.visible = true; return; }
    if (code & ~prev) { S.tearT = TEAR_TIME; S.tearNew = code & ~prev; startLocalTear(S.tearNew); if (S.catchScare) S.catchScare.trigger({ big: lostHead(S.tearNew) || (code & 3) === 3 }); toast(prev ? 'It grabs you again...' : 'The monster grabs you...', '#ff3a2a'); }   // także druga ręka po pierwszej dostaje animację
}
// Animacja widziana oczami ofiary (3D, bez napisów): z miejsca ręki (albo szyi) potwór wyciąga kopię części, która rozciąga się na żylastym pasie,
// cieniejącym i tryskającym krwią; po TEAR_TIME pas pęka, a część odlatuje łukiem i leży na ziemi. Prawdziwa ręka (śledzona) znika dopiero po zerwaniu.
const _td = new THREE.Vector3(), _ta = new THREE.Vector3(), _tu = new THREE.Vector3(0, 1, 0);
function clearLocalTear() {
    if (!S || !S.tearParts) return;
    for (const p of S.tearParts) { scene.remove(p.ghost); for (const o of p.fibers) scene.remove(o); for (const o of p.blobs) scene.remove(o); }
    S.tearParts.length = 0;
}
const _tp = new THREE.Vector3(), _tq = new THREE.Quaternion(), _te = new THREE.Euler();
function startLocalTear(fresh) {
    clearLocalTear();
    camera.getWorldDirection(_td); _td.y = 0; if (_td.lengthSq() < 1e-4) _td.set(0, 0, -1); _td.normalize();
    const f = _td.clone(), right = new THREE.Vector3(-f.z, 0, f.x);
    const add = (kind, src, dir) => {
        const ghost = skClone(src); ghost.traverse(o => { if (o.isSprite) o.visible = false; }); ghost.visible = true;
        src.getWorldPosition(ghost.position); src.getWorldQuaternion(ghost.quaternion); src.getWorldScale(ghost.scale); scene.add(ghost);
        const fibers = [0, 1, 2].map(() => { const s = new THREE.Mesh(S.sinewGeo, S.sinewMat); s.frustumCulled = false; scene.add(s); return s; });   // rdzeń i dwie nitki
        const blobs = [0, 1].map(() => { const s = new THREE.Mesh(S.blobGeo, S.sinewMat); s.frustumCulled = false; scene.add(s); return s; });   // strzępy ciała na obu końcach
        S.tearParts.push({ kind: kind, src: src, ghost: ghost, sinew: fibers[0], fibers: fibers, blobs: blobs, dir: dir.normalize(), drip: 0, base: ghost.quaternion.clone() });
    };
    if (hands.L && lostLeft(fresh)) add('L', hands.L, f.clone().multiplyScalar(0.8).addScaledVector(right, -0.45).add(new THREE.Vector3(0, 0.25, 0)));
    if (hands.R && lostRight(fresh)) add('R', hands.R, f.clone().multiplyScalar(0.8).addScaledVector(right, 0.45).add(new THREE.Vector3(0, 0.25, 0)));
    if (lostHead(fresh)) {   // głowa wyskakuje PRZED ofiarę (nie przez jej twarz), twarzą do niej: szyja jest zakotwiczona w dole kadru
        const hd = new THREE.Group(), real = createHead(getLook(), false), dir = f.clone().multiplyScalar(0.7).add(new THREE.Vector3(0, 0.55, 0)).normalize();   // prawdziwa głowa gracza: skórka, czapka, okulary, maska
        real.rotation.y = Math.PI; real.scale.multiplyScalar(1.3); hd.add(real);   // głowa awatara patrzy w -Z, a lookAt kieruje +Z
        camera.getWorldPosition(_ta); _ta.y -= 0.32; _ta.addScaledVector(f, 0.45); hd.position.copy(_ta).addScaledVector(dir, 0.3); hd.updateMatrixWorld(true);
        const bb = new THREE.Box3().setFromObject(hd), neck = new THREE.Mesh(S.neckGeo, S.neckMat); neck.position.y = bb.min.y - hd.position.y - 0.02; hd.add(neck);   // krwawy kikut szyi pod brodą
        S.tornHeads.push(hd); while (S.tornHeads.length > 4) { const o = S.tornHeads.shift(); o.traverse(x => { if (x.geometry) x.geometry.dispose(); if (x.material) x.material.dispose(); }); }
        camera.getWorldPosition(_ta); hd.lookAt(_ta);   // twarz zwrócona do ofiary
        add('H', hd, dir); S.tearParts[S.tearParts.length - 1].d0 = 0.3; S.tearParts[S.tearParts.length - 1].fwd = f.clone();
    }
}
function tickTearParts(k, dt) {
    for (const p of S.tearParts) {
        if (p.kind === 'H') { camera.getWorldPosition(_ta); _ta.y -= 0.32; _ta.addScaledVector(p.fwd, 0.45); } else p.src.getWorldPosition(_ta);   // zakotwiczenie: ręka śledzona albo szyja w dole kadru
        const dist = (p.d0 || 0) + 0.62 * k * k + 0.012 * Math.sin(k * 90), wob = p.kind === 'H' ? 0.12 : 1;   // głowa szarpie się słabiej, żeby twarz została widoczna
        p.ghost.position.copy(_ta).addScaledVector(p.dir, dist);
        _te.set(Math.sin(k * 70) * 0.5 * k * wob, Math.cos(k * 63) * 0.5 * k * wob, Math.sin(k * 55) * 0.6 * k * wob); p.ghost.quaternion.copy(p.base).multiply(_tq.setFromEuler(_te));
        const len = Math.max(0.03, dist), thin = Math.max(0.2, 1 - 0.8 * k);   // pas cienieje, im dalej jest wyciągnięty
        _tp.crossVectors(p.dir, _tu); if (_tp.lengthSq() < 0.05) _tp.set(1, 0, 0); _tp.normalize();
        p.fibers.forEach((fb, i) => {   // rdzeń prosto, dwie nitki oplatają go i rozchodzą się wraz z napięciem
            const r = i === 0 ? 0.034 * thin : 0.013 * thin, off = i === 0 ? 0 : (i === 1 ? 1 : -1) * 0.035 * (0.4 + k) * Math.sin(k * 30 + i);
            fb.position.copy(_ta).addScaledVector(p.dir, len / 2).addScaledVector(_tp, off); fb.quaternion.setFromUnitVectors(_tu, p.dir); fb.scale.set(r, len, r);
        });
        p.blobs[0].position.copy(_ta); p.blobs[0].scale.setScalar(0.05 + 0.02 * Math.sin(k * 40));   // strzęp przy ciele
        p.blobs[1].position.copy(p.ghost.position).addScaledVector(p.dir, -0.04); p.blobs[1].scale.setScalar(0.04 + 0.015 * Math.sin(k * 33 + 1));   // strzęp przy oderwanej części
        p.drip -= dt; if (p.drip <= 0) { N.bloodBurst(_ta, 3); N.bloodBurst(p.ghost.position, 2); p.drip = 0.05; }
    }
}

function tickLocalTear(dt) {
    const code = S.localDm;
    if (S.tearT > 0) {
        const td = Math.min(dt, 0.05);   // przy szarpiącym FPS animacja nadal trwa co najmniej ~12 klatek (a nie jedną długą)
        S.tearT -= td; const k = 1 - Math.max(0, S.tearT) / TEAR_TIME;
        buzz('both', 0.4 + 0.6 * k, 60); S.flashA = Math.max(S.flashA, 0.12 + 0.25 * k); tickTearParts(k, td);
        if (S.tearT <= 0) {   // urwane: ręce znikają, krew tryska z miejsca odcięcia
            for (const p of S.tearParts) {   // pas pęka: kopia odlatuje, prawdziwa ręka znika, krew tryska z miejsca zerwania
                if (p.kind === 'H') { camera.getWorldPosition(_ta); _ta.y -= 0.32; _ta.addScaledVector(p.fwd, 0.45); } else p.src.getWorldPosition(_ta);
                N.tearOffLocal(p.ghost, p.kind === 'H' ? 0.2 : 0.08); N.bloodBurst(_ta, 26);
                if (p.kind !== 'H') p.src.visible = false;
            }
            clearLocalTear(); S.tearNew = 0;
            SFX.stinger(); buzz('both', 1, 400); S.flashA = 0.8; toast('The monster tore off ' + dismemberText(code) + '!' + (S.caught.has('me') ? '' : ' You live, but the next grab is deadly!'), '#ff3a2a');
        }
    } else S.flashA = Math.max(0, S.flashA - dt * 0.9);
    S.flash.material.opacity = S.flashA; S.flash.visible = S.flashA > 0.01;
}
// Hak dla testu w przeglądarce (tests/rescue.mjs): kolega 't1' leży złapany pod graczem, a gracz stoi przy nim; zwraca stan przed i po ratowaniu
export function debugRescue(steps, off) {
    if (!S) return null;
    camera.getWorldPosition(_p); S.phase = 'play'; S.t = 90; S.introT = 0; S.mon = 'bot'; S.bot = { x: _p.x + 80, y: 0, z: _p.z, vy: 0, speed: S.ab.botSpeed * PACE, ground: true, stuck: 0, lastD: 99, side: 0 }; S.caught = new Set(['t1']); S.rescued = new Set(); S.dm = Object.assign(Object.create(null), { t1: 4 });
    S.fallen = Object.create(null); S.fallen.t1 = newFallen(_p.x, _p.y - 1.4, _p.z - (off || 0), S.clock);
    const before = { caught: S.caught.has('t1'), marks: fallenList().length };
    tickRescueMarks(0.016); const markVisible = !!(S.rmarks[0] && S.rmarks[0].g.visible);
    for (let i = 0; i < steps; i++) rescueTick(0.1, ['me', 't1']);
    tickRescueMarks(0.016);
    return { before, markVisible, caught: S.caught.has('t1'), rescued: S.rescued.has('t1'), dm: S.dm.t1 || 0, marks: fallenList().length, markHidden: !(S.rmarks[0] && S.rmarks[0].g.visible), grace: !!(S.grace && S.grace.t1 > S.clock) };
}
// Hak dla testu w przeglądarce (tests/gore.mjs): ustawia urwane kończyny TEGO gracza tak, jakby potwór go złapał (0 = przywróć). Nie zmienia przebiegu rundy.
export function debugTear() { return S && S.tearParts ? { parts: S.tearParts.length, sinews: S.tearParts.filter(p => p.sinew.parent).length, ghosts: S.tearParts.filter(p => p.ghost.parent).length } : null; }   // animacja urywania widziana przez ofiarę (tests/gore.mjs)
export function debugDismember(code) { if (!S) return false; S.dm = code ? Object.assign(Object.create(null), { [N.myId()]: code }) : Object.create(null); return true; }
// Haki dla testu w przeglądarce (tests/hunt.mjs): wymuszają rundę z botem na zadanym czasie i podają stan polowania. Nie są używane w grze.
export function debugPlay(timeLeft, botDx) { if (!S) return false; S.phase = 'play'; S.mon = 'bot'; S.t = timeLeft; S.caught = new Set(); S.dm = Object.create(null); camera.getWorldPosition(_p); S.bot = { x: _p.x + (botDx === undefined ? 40 : botDx), y: 0, z: _p.z, vy: 0, speed: S.ab.botSpeed * PACE, ground: true, stuck: 0, lastD: 99, side: 0 }; return true; }
export function debugShop() { return S ? { shop: !!S.shop, visible: S.shop ? S.shop.visible : false, radar: S.radar && S.radar.shown ? Object.assign({}, S.radar.shown) : null, round: S.rstep, phase: S.phase, mon: S.mon, moveScale: L.moveScale, mapSense: S.mapSense ? { t: S.mapSense.t, n: S.mapSense.pts.geometry.attributes.position.count, visible: S.mapSense.pts.visible } : null, hides: S.md && S.md.hides ? S.md.hides.length : 0 } : null; }   // tylko testy (tests/mshop.mjs)
export function debugLab(startRound, build) {   // tylko testy (tests/monsterlab.mjs): budowa rundy, zdolności, model bota i drzwi LAB; startRound: koniec odliczania, runda rusza prawdziwą ścieżką think(); build: budowa rundy (po cleanBuild)
    if (!S) return null;
    if (build !== undefined) { setBuild(MLB.cleanBuild(build)); return S.ab; }
    if (startRound) { S.phase = 'wait'; S.t = 0.001; return true; }
    return { phase: S.phase, mon: S.mon, mb: S.mb, ab: S.ab, speed: S.bot ? S.bot.speed : null, lab: !!(S.lab && S.lab.m.group.visible), mannequin: S.botMesh.group.visible, moveScale: L.moveScale, labDoor: L.portals.some(q => q.target === 'monsterlab') };
}
export function debugEndRound() { if (S) { S.phase = 'lobby'; S.mon = null; } }   // tylko testy: powrót do lobby (koniec rundy)
export function debugHunt() { return S ? { phase: S.phase, final: S.final, pulse: S.pulseActive, fogMul: DREAD.fogMul, fear: S.fear.material.opacity, fearVisible: S.fear.visible, marks: S.marks.length } : null; }
function syncDismember() {
    const on = !!SETTINGS.gore, seen = new Set();
    for (const k of Object.keys(S.dm)) { const id = fromNet(k); seen.add(id); const c = on ? S.dm[k] : 0; if (id === 'me') localDismember(c); else N.setDismember(id, c); }
    for (const id of S.dmApplied) if (!seen.has(id)) { if (id === 'me') localDismember(0); else N.setDismember(id, 0); }
    S.dmApplied = seen;
}
// Obserwator (core/spectate.js): po złapaniu patrzysz za plecami żywych graczy, potwora albo bota
function specCandidates() {
    if (!S || S.phase !== 'play') return [];
    const out = [];
    for (const id in N.playersState) {
        const st = N.playersState[id]; if (id === N.myId() || !st || st.lvl !== 'monster' || !st.head || !Array.isArray(st.head.p)) continue;
        if (id !== S.mon && S.caught.has(id)) continue;
        const f = forwardFromQuat(st.head.q);
        out.push({ id: id, label: (id === S.mon ? 'Monster ' : '') + ((st.profile && st.profile.name) || 'Player'), x: +st.head.p[0] || 0, y: +st.head.p[1] || 0, z: +st.head.p[2] || 0, fx: f.fx, fz: f.fz });
    }
    if (S.mon === 'bot' && S.bot) out.push({ id: 'bot', label: 'Mannequin', x: S.bot.x, y: S.bot.y + 1.5, z: S.bot.z, fx: 0, fz: -1 });
    return out;
}
export function debugMap(i, seed) { if (!S) return null; applyMap(i, seed, true); return { map: S.map, seed: S.seed, A: S.md.A, obstacles: S.mapObs.length, bodies: S.mapBodies.length, lights: S.md.lights.length, hides: S.md.hides ? S.md.hides.length : 0, spots: S.md.hides ? { car: S.md.hides.find(h => h[3] === 'car'), tunnel: S.md.hides.find(h => h[3] === 'tunnel'), room: S.md.hides.find(h => h[3] === 'room'), duct: S.md.hides.find(h => h[3] === 'duct') } : null }; }   // tylko dla testów (tests/station.mjs)
export function debugBotRun(sx, sz, px, py, pz, seconds, trace) {   // tylko dla testów (tests/station.mjs): bot rusza z (sx, sz) i goni stałą pozycję gracza (ciało: px, py, pz); zwraca, czy dotknął gracza (contact: pierwsze złapanie może tylko urwać rękę), czy go złapał i gdzie jest
    if (!S) return null;
    S.phase = 'play'; S.mon = 'bot'; S.t = 999; S.caught = new Set(); S.dm = Object.create(null); S.rescued = new Set(); S.fallen = Object.create(null); S.grace = Object.create(null);
    S.bot = { x: sx, y: 0, z: sz, vy: 0, speed: S.ab.botSpeed * PACE, ground: true, stuck: 0, lastD: 99, side: 0 };
    const pp = { x: px, y: py, z: pz }, steps = Math.round((seconds || 30) * 60), tr = []; let maxY = 0, t = 0, contactAt = -1;
    for (let i = 0; i < steps && contactAt < 0; i++) {
        moveBot(1 / 60, pp); t += 1 / 60; S.clock += 1 / 60; maxY = Math.max(maxY, S.bot.y);
        if (S.grace.me || S.caught.has('me')) contactAt = t;
        if (trace && i % (trace === 2 ? 6 : 60) === 0) tr.push([+t.toFixed(1), +S.bot.x.toFixed(2), +S.bot.y.toFixed(2), +S.bot.z.toFixed(2)]);
    }
    return { contact: contactAt >= 0, at: +contactAt.toFixed(1), x: +S.bot.x.toFixed(1), y: +S.bot.y.toFixed(2), z: +S.bot.z.toFixed(1), maxY: +maxY.toFixed(2), dist: +Math.hypot(S.bot.x - px, S.bot.z - pz).toFixed(1), trace: trace ? tr : undefined };
}
export function debugGrab(monId, maxHold) {   // tylko dla testów (tests/catch.mjs): udawany gracz-potwór monId, którego stan testy wpisują w N.playersState
    if (!S) return false; S.testParts = ['me', monId, 'idle'];   // 'idle': drugi uciekinier bez stanu, żeby runda nie skończyła się po pierwszym odpadnięciu
    S.phase = 'play'; S.mon = monId; S.t = 999; S.caught = new Set(); S.dm = Object.create(null); S.grace = Object.create(null); S.rescued = new Set(); S.fallen = Object.create(null); S.grab = null; S.hold = null; S.grabSt = null; S.maxHold = maxHold; return true;
}
export const debugGrabState = () => S ? { grab: S.grab ? { id: S.grab.id, hand: S.grab.hand, pinch: S.grab.pinch ? S.grab.pinch.part : 0 } : null, hold: S.hold, tw: S.tw || null, dm: S.dm[N.myId()] || 0, caught: S.caught.has('me'), carried: !!S.carried } : null;
export function debugCatch(id, pick) {   // tylko dla testów (tests/catch.mjs)
    if (!S) return null; catchPlayer(id, pick);
    return { dm: S.dm[toNet(id)] || 0, caught: S.caught.has(id), grace: graced(id), localDm: S.localDm || 0 };
}
export function debugGlb() {   // tylko dla testów (tests/glb.mjs)
    if (!S) return null; const g = S.glb; if (!g) return { loaded: false, mannequinVisible: S.mannequin.group.visible };
    const bx = new THREE.Box3().setFromObject(g.group); return { loaded: true, clips: g.clips, tris: g.tris, h: bx.max.y - bx.min.y, minY: bx.min.y, visible: g.group.visible, mannequinVisible: S.mannequin.group.visible, same: S.botMesh === g, kind: g.kind };
}
export function debugSpectate() { if (!S) return false; S.phase = 'play'; S.caught.add('me'); return startSpectate(specCandidates); }   // tylko dla testów (tests/spectate.mjs)
function localCaught() { SFX.scare(); toast('You were caught! Watch the others.', '#e0533f'); setTimeout(() => { if (S && S.caught.has('me') && S.phase === 'play') startSpectate(specCandidates); }, 2200); }   // po jumpscare'ie i animacji urywania
// Bot: biegnie prosto do gracza, wpada na przeszkody, wskakuje na nie (perony, wagony, schody, szyby)
// i zeskakuje w dół. Stoi na górnych ściankach pudełek kolizji.
function moveBot(dt, p) {
    const b = S.bot, R = 0.4, TALL = 1.2, jumpMax = S.md.botJump || BOT_JUMP_MAX;
    b.speed = Math.min(S.ab.botMax * PACE, b.speed + dt * 0.015);
    const goal = S.md.nav ? S.md.nav.next(b.x, b.z, p.x, p.z, b.y, p.y) : p;   // w labiryncie i na stacji bot idzie trasą po komórkach (stacja zna też wysokości: wchodzi drzwiami, a nie wskakuje na dach nad ukrytym graczem)
    let dx = goal.x - b.x, dz = goal.z - b.z; const d = Math.hypot(p.x - b.x, p.z - b.z), dg = Math.hypot(dx, dz);
    if (dg > 0.05) { dx /= dg; dz /= dg; } else { dx = 0; dz = 0; }
    if (b.side) { const sx = -dz * b.side, sz = dx * b.side; dx = dx * 0.4 + sx; dz = dz * 0.4 + sz; b.sideT -= dt; if (b.sideT <= 0) b.side = 0; }   // obejście, gdy utknie
    const ox = b.x, oz = b.z;
    const sp = b.speed * botBoost(S.t, S.pulseActive);   // Final Hunt i puls węchu: bot jest szybszy
    b.x += dx * sp * dt; b.z += dz * sp * dt;
    b.vy -= BOT_GRAVITY * dt; b.y += b.vy * dt;
    let blockedTop = null; b.ground = false;
    for (const o of L.obstacles) {
        const bb = o.box3;
        if (b.x < bb.min.x - R || b.x > bb.max.x + R || b.z < bb.min.z - R || b.z > bb.max.z + R) continue;
        if (b.y + TALL <= bb.min.y || b.y >= bb.max.y) {
            // Lądowanie na górze pudełka
            if (b.vy <= 0 && b.y < bb.max.y + 0.05 && b.y > bb.max.y - 0.5 && b.x > bb.min.x - R * 0.5 && b.x < bb.max.x + R * 0.5 && b.z > bb.min.z - R * 0.5 && b.z < bb.max.z + R * 0.5) { b.y = bb.max.y; b.vy = 0; b.ground = true; }
            continue;
        }
        // Wejście w bok przeszkody: niska krawędź (do 0,45 m) pokonuje krokiem, wyższą zapamiętuje do skoku
        const step = bb.max.y - b.y;
        if (step <= 0.45 && b.vy <= 0) { b.y = bb.max.y; b.vy = 0; b.ground = true; continue; }
        if (b.ground || b.vy <= 0) blockedTop = Math.max(blockedTop || 0, bb.max.y);
        const ex = Math.min(b.x - (bb.min.x - R), bb.max.x + R - b.x), ez = Math.min(b.z - (bb.min.z - R), bb.max.z + R - b.z);
        if (ex < ez) b.x = b.x < (bb.min.x + bb.max.x) / 2 ? bb.min.x - R : bb.max.x + R; else b.z = b.z < (bb.min.z + bb.max.z) / 2 ? bb.min.z - R : bb.max.z + R;
    }
    if (b.y <= 0) { b.y = 0; b.vy = 0; b.ground = true; }
    // Skok: na przeszkodę przed nim albo do gracza, który jest wyżej
    const wantUp = p.y - 0.35 > b.y + 0.8 && d < 3.5;
    if (b.ground && ((blockedTop !== null && !goal.walk) || wantUp)) {   // goal.walk: bot idzie drogą pieszo (stacja), więc otarcie o ścianę nie jest powodem do wskoczenia na nią
        const h = Math.min(jumpMax, Math.max(0.6, (blockedTop !== null ? blockedTop : p.y - 0.35) - b.y + 0.35));
        b.vy = Math.sqrt(2 * BOT_GRAVITY * h); b.ground = false;
    }
    // Utknął (nie zbliża się): obejście w bok
    const moved = Math.hypot(b.x - ox, b.z - oz);
    if (moved < sp * dt * 0.3 && b.ground) { b.stuck += dt; if (b.stuck > 0.8) { b.stuck = 0; b.side = Math.random() < 0.5 ? -1 : 1; b.sideT = 1.0; b.vy = Math.sqrt(2 * BOT_GRAVITY * 1.2); b.ground = false; } } else b.stuck = 0;
    if (!S.caught.has('me') && !graced('me') && Math.hypot(p.x - b.x, p.z - b.z) < S.ab.botCatch && Math.abs(p.y - (b.y + 1.0)) < 1.5) catchPlayer('me');
}

// ---------- CO KLATKĘ ----------
export function update(dt, t, ctx) {
    if (!S) return;
    S.clock += dt;
    const p = ctx.body.position, auth = isAuthority();
    if (S.introSkip === undefined) { S.introSkip = introSeen('monster'); if (S.introSkip) S.introT = Math.min(S.introT, 3); }   // samouczek tylko za pierwszym razem
    if (S.phase === 'lobby') S.intro.mesh.visible = false;
    if (S.introT > 0 && S.phase !== 'lobby') {
        S.introT -= dt;
        const sec = Math.max(0, Math.ceil(S.introT));
        if (sec !== S.intro.last) { S.intro.last = sec; drawInstructions(S.intro, 'Become the Monster', [
            'One player becomes the monster. Everyone else runs and climbs to stay out of reach.',
            'The monster catches you by touching your head or body with a hand. It can also grab you (squeeze), throw you, or rip off your head and arms.',
            'Not caught after 2 minutes = 200 Bagabucks. The monster wins 200 if it catches everyone.',
            'Playing alone? A fast mannequin hunts you instead. It can jump, so keep moving!',
            'Every ~20 s the monster smells you: a warning first, then it sees you through walls for 2.5 s. The last 30 s are the FINAL HUNT: it gets faster.',
            'Stand by the 3 TOTEMS to light them (each one alerts the monster). When all 3 burn, the GATE opens: escape through it for a +' + TOTEM.BONUS + ' bonus.',
            'Before every round you vote for 1 of 3 random maps by standing on a pad in the lobby. The GAMES door takes you back.'], 'This closes in ' + sec + ' s', { bg: 'rgba(16,4,4,0.9)', border: '#ff4a4a', title: '#ffd0c8', text: '#f4e0dc', footer: '#ffb030', size: 30 }); }
        S.intro.mesh.visible = S.introT > 0 && !S.introSkip;
    }
    if (auth) {
        think(dt, p);
        if (N.NET.mode === 'host') { S.netT -= dt; if (S.netT <= 0) { S.netT = 0.2; broadcast(); } }
    }
    if (N.NET.mode === 'guest' && S.phase !== 'play') { S.mbT -= dt; if (S.mbT <= 0) { S.mbT = 2; N.sendLevelMsg({ k: 'mb', b: myBuild() }); } }   // moja budowa z laboratorium dla hosta (na wypadek wylosowania mnie na potwora)
    carryTick();
    syncDismember(); tickLocalTear(dt);
    // Potwór: czerwona poświata nad głową, u siebie czerwone dłonie i szybszy ruch
    const mon = S.phase === 'play' ? S.mon : null;
    let mpos = null;
    if (mon === 'bot') {
        const b = S.bot, m = botMesh(); m.group.visible = true;
        m.group.position.set(b.x, b.y + (b.ground && m === S.mannequin ? Math.abs(Math.sin(t * 9)) * 0.06 : 0), b.z); m.group.rotation.y = Math.atan2(p.x - b.x, p.z - b.z);
        if (m === S.glb) S.glb.update(dt, b.speed, true);   // animacja chodu i biegu z pliku
        else if (S.lab && m === S.lab.m) m.update(dt, true, t);   // potwór z laboratorium
        mpos = new THREE.Vector3(b.x, b.y + 2.3, b.z);
        if (Math.floor(t * 2.2) !== S.step) { S.step = Math.floor(t * 2.2); SFX.step(0.8, { x: b.x, y: 0, z: b.z }); }
    } else { S.botMesh.group.visible = false; if (S.lab) S.lab.m.group.visible = false; }
    if (mon && mon !== 'bot') mpos = headOf(mon);
    updateSkins(mon, mpos, t);
    randomScares(dt, t, p);
    S.tag.visible = S.aura.visible = !!mpos && mon !== 'me';
    S.auraLight.intensity = mpos && mon !== 'me' ? S.ab.aura : 0;
    if (mpos) { S.tag.position.copy(mpos).y += 0.55; S.aura.position.copy(mpos); S.auraLight.position.copy(mpos); }
    setTint(mon === 'me');
    L.moveScale = (mon === 'me' ? monsterBoost(S.ab.move, S.t) : (mon && !S.caught.has('me') ? MSL.bootsMul(getShop()) : 1)) * PACE;   // uciekinier ma ruch jak w lobby, potwór jest szybszy od niego o S.ab.move (budowa z laboratorium, domyślnie x1,15)
    tickHunt(dt, t, mon, mpos, p);
    tickRescueMarks(dt); tickTotems(t);
    if (mpos && mon !== 'me' && !S.caught.has('me')) { _h.copy(mpos); SFX.heartbeat(Math.max(0, 1 - _h.distanceTo(p) / S.ab.heart)); }
    if (isSpectating() && (S.phase !== 'play' || (!S.caught.has('me') && !escaped('me')))) stopSpectate();   // koniec rundy albo nowa runda: wracasz tam, gdzie zostałeś złapany
    S.hudT -= dt; if (S.hudT <= 0) { S.hudT = 0.15; drawHud(); }
    if (S.board) S.board.visible = S.phase === 'lobby';
    if (S.shop) { S.shop.visible = S.phase === 'lobby'; const ss = SAVE.wallet + ':' + MSL.MSHOP.ITEMS.map(i => MSL.roundsLeft(getShop(), i.id)).join(','); if (ss !== S.shopSig) { S.shopSig = ss; shopBoard.dirty = true; } }
    { const rs = MSL.roundStep(S.rstep, S.phase); S.rstep = rs.st; if (rs.count) { const hides = S.md && S.md.hides && S.md.hides.length ? S.md.hides : null, sense = MSL.mapSenseOn(getShop(), !!hides), gone = useRound({ hasHides: !!hides }); if (sense) { startMapSense(hides); toast('Map sense: hiding spots marked', '#70ffc0'); } if (gone.length) toast(gone.join(', ') + (gone.length === 1 ? ' has' : ' have') + ' run out. Buy again in the lobby.', '#ffb030'); } }   // runda liczy się raz, gdy zaczyna się faza play
    updateMapSense(dt);
    drawPadLabels();
    const bs = S.phase + ':' + Math.ceil(S.t) + ':' + S.map + ':' + S.gate.ph + ':' + S.opts.join(',') + ':' + S.votes.join(',') + ':' + S.win; if (bs !== S.boardSig) { S.boardSig = bs; mapBoard.dirty = true; }
}
// Polowanie (core/huntlogic.js): pulsy węchu, Final Hunt i strach. Każdy klient liczy to sam z zsynchronizowanego czasu rundy.
function survivorsAlive() {
    const ids = ['me']; for (const id in N.playersState) { const st = N.playersState[id]; if (id !== N.myId() && st && st.lvl === 'monster' && st.head) ids.push(id); }
    return ids.filter(id => id !== S.mon && !S.caught.has(id) && !escaped(id));
}
function setFinalLook(on) {
    if (on) { S.hemiBase = lighting.hemi.intensity; S.fogBase = scene.fog.color.clone(); scene.fog.color.lerp(new THREE.Color(0x4a0808), 0.6); DREAD.fogMul = 1.35; }
    else { if (S.fogBase) { scene.fog.color.copy(S.fogBase); lighting.hemi.intensity = S.hemiBase; S.fogBase = null; } DREAD.fogMul = 1; if (S.md && S.hemi0 !== undefined) lighting.hemi.intensity = S.hemi0 * ambientMul(S.md); }   // po Final Hunt wraca światło aktualnej sali (lobby jest jaśniejsze)
}
function tickHunt(dt, t, mon, mpos, p) {
    const playing = S.phase === 'play', alive = playing ? survivorsAlive() : [], pu = playing ? pulseAt(HUNT.ROUND - S.t, alive.length, S.ab) : { active: false, warn: false, n: -1 }, fin = playing && finalHunt(S.t);
    S.pulseActive = pu.active;
    // Radar ze sklepu (tylko uciekinier, żywy): odczyt odświeżany co 2 s; ostrzeżenie o pulsie wcześniej (Early warning)
    if (playing && mon && mon !== 'me' && mpos && !S.caught.has('me') && hasItem('radar')) { camera.getWorldDirection(_h); S.radar = MSL.radarStep(S.radar, S.clock, () => MSL.radarReading({ x: p.x, z: p.z }, { x: _h.x, z: _h.z }, { x: mpos.x, z: mpos.z })); } else if (S.radar.shown) S.radar = MSL.newRadar();
    const lead = playing && mon !== 'me' ? MSL.earlyLead(getShop()) : 0, pw = lead ? pulseAt(HUNT.ROUND - S.t + lead, alive.length, S.ab) : pu;
    if (fin !== S.final) { S.final = fin; setFinalLook(fin); if (fin) { toast('FINAL HUNT: the monster is faster!', '#ff3a2a'); SFX.bell && SFX.bell(); } }
    if (S.final && S.fogBase) lighting.hemi.intensity = S.hemiBase * (Math.random() < 0.05 ? 0.25 : 1);   // światło miga
    if (pw.warn && S.pulseWarn !== pw.n && mon !== 'me' && !S.caught.has('me')) { S.pulseWarn = pw.n; SFX.whisper(); toast('The monster is sniffing the air...', '#ff8a6a'); }
    if (pu.active && S.pulseN !== pu.n) { S.pulseN = pu.n; if (mon === 'me') { toast('You smell them! The survivors glow for a moment.', '#ff4a2a'); SFX.roar(0.35); } else if (!S.caught.has('me')) { toast('The monster senses you!', '#ff3a2a'); buzz('both', 0.8, 300); } }
    // znaczniki uciekinierów (tylko dla potwora-gracza, przez ściany)
    const show = pu.active && mon === 'me', ids = show ? alive.filter(id => id !== 'me') : [];
    for (let i = 0; i < Math.max(ids.length, S.marks.length); i++) {
        let mk = S.marks[i];
        if (!mk && i < ids.length) { mk = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex.dot, color: 0xff2a10, transparent: true, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending })); mk.scale.set(0.7, 0.7, 1); mk.renderOrder = 999; L.root.add(mk); S.marks[i] = mk; }
        if (!mk) continue;
        const h = i < ids.length ? headOf(ids[i]) : null; mk.visible = !!h; if (h) { mk.position.copy(h); mk.material.opacity = 0.6 + 0.4 * Math.sin(t * 10); }
    }
    // strach: czerwona winieta tym mocniejsza, im bliżej potwór (uciekinier; wyłączana razem z komfortową winietą)
    let fear = 0;
    if (playing && mpos && mon !== 'me' && !S.caught.has('me') && SETTINGS.vignette) { camera.getWorldPosition(_p); fear = fearLevel(Math.hypot(mpos.x - _p.x, mpos.z - _p.z), S.ab.fear); }
    S.fear.material.opacity = fear * (0.45 + 0.15 * Math.sin(t * 9)); S.fear.visible = fear > 0.02;
}
// Czerwone, świecące dłonie gdy jesteś potworem
function setTint(on) {
    if (on === S.tinted || !hands.L) return;
    S.tinted = on;
    for (const h of [hands.L, hands.R]) h.traverse(o => { if (o.isMesh && o.material && o.material.emissive) { if (on) { o.userData.em = o.material.emissive.getHex(); o.material.emissive.setHex(0xaa1000); } else if (o.userData.em !== undefined) o.material.emissive.setHex(o.userData.em); } });
}
function fmt(t) { t = Math.max(0, Math.ceil(t)); return Math.floor(t / 60) + ':' + String(t % 60).padStart(2, '0'); }
function drawHud() {
    const x = S.hud.ctx; panelBg(S.hud, 'rgba(16,4,4,0.72)');
    x.textBaseline = 'middle'; x.textAlign = 'left';
    x.font = 'bold 80px "Courier New", monospace'; x.fillStyle = '#ffd8d0'; x.fillText(fmt(S.t), 30, 74);
    x.font = 'bold 32px "Courier New", monospace';
    let role = '', col = '#ffd8d0';
    if (S.phase === 'lobby') { role = S.gate.ph === 'open' ? 'Vote: stand on a pad' : 'Voting...'; col = '#ffb030'; }
    else if (S.phase === 'wait') { role = 'Next round starts soon'; col = '#ffb030'; }
    else if (S.phase === 'results') { role = S.surv.includes('me') ? (escaped('me') ? 'You escaped! +' + (REWARD + TOTEM.BONUS) : 'You survived! +200') : 'Round over'; col = '#9aff60'; }
    else if (escaped('me')) { role = 'You escaped! Watch the others.'; col = '#9aff60'; }
    else if (S.mon === 'me') { role = 'You are the MONSTER'; col = '#ff4a2a'; }
    else if (S.caught.has('me')) { const me = (isAuthority() ? fallenList() : S.fallenNet).find(e => e.id === 'me'); role = me ? 'Caught. A teammate can still save you (' + Math.ceil(me.r) + ' s)!' : 'Caught. Watch the others.'; col = me ? '#ffd27a' : '#ff8a6a'; }
    else { role = 'Run! Stay out of reach.'; col = '#9aff60'; }
    x.fillStyle = col; x.fillText(role, 330, 52);
    const total = participants().length;
    x.textAlign = 'right'; x.font = 'bold 26px "Courier New", monospace'; x.fillStyle = '#ffb030'; x.fillText(S.md.name, 1000, 30); x.textAlign = 'left'; x.font = 'bold 32px "Courier New", monospace';
    if (S.radar && S.radar.shown && S.phase === 'play' && S.mon !== 'me' && !S.caught.has('me')) {   // radar ze sklepu: strzałka względem patrzenia i pasmo odległości
        const r = S.radar.shown; x.save(); x.translate(690, 100); x.rotate(r.angle); x.fillStyle = r.band === 'VERY CLOSE' ? '#ff4a2a' : '#ffb030'; x.beginPath(); x.moveTo(0, -20); x.lineTo(14, 14); x.lineTo(0, 7); x.lineTo(-14, 14); x.closePath(); x.fill(); x.restore();
        x.font = 'bold 24px "Courier New", monospace'; x.fillStyle = r.band === 'VERY CLOSE' ? '#ff4a2a' : '#ffb030'; x.fillText(r.band + ' ' + r.dist + ' m', 720, 100); x.font = 'bold 32px "Courier New", monospace';
    }
    if (S.phase === 'play' && S.tpl) { x.textAlign = 'right'; x.fillStyle = S.tot.open ? '#7fffd0' : '#ffb030'; x.fillText(S.tot.open ? 'GATE OPEN: escape!' : 'Totems ' + litCount(S.tot) + '/' + TOTEM.COUNT, 1000, 110); x.textAlign = 'left'; }
    x.fillStyle = '#ffd8d0'; x.fillText(S.phase === 'play' && S.mon !== 'bot' ? 'Caught ' + S.caught.size : (N.NET.mode === 'solo' ? 'Solo vs the mannequin' : 'Players here: ' + total), 330, 110);
    S.hud.update();
}
// Wygląd potwora: gracz-potwór (u innych) ma pełny awatar w wyglądzie potwora (ciemna skóra, świecące oczy, pazury, większy), więc ma tę samą ruchomość ciała co zwykły gracz: głowa, ręce, tułów i nogi idą za śledzeniem
function updateSkins(mon, mpos, t) {
    for (const id in N.playersState) { const on = !!mon && mon !== 'me' && mon !== 'bot' && id === mon; N.setAvatarHidden(id, false); N.setMonsterLook(id, on, on && !plainBuild(S.mb) ? S.mb : null); }   // budowa z laboratorium: kolor skóry, głowa i grzbiet na awatarze
}
// Bot solo to mój potwór z laboratorium (core/mlabmodel.js); domyślna budowa zostawia manekina albo model z pliku
function botMesh() {
    if (plainBuild(S.mb)) { if (S.lab) S.lab.m.group.visible = false; return S.botMesh; }
    const k = JSON.stringify(S.mb);
    if (!S.lab || S.lab.k !== k) { dropLab(); const m = buildMonsterModel(S.mb); m.group.scale.setScalar(1.2); L.root.add(m.group); S.lab = { k: k, m: m }; }
    S.botMesh.group.visible = false; return S.lab.m;
}
function dropLab() { if (S.lab) { L.root.remove(S.lab.m.group); S.lab.m.dispose(); S.lab = null; } }
// Losowe jumpscare'y w losowym czasie i miejscu (u każdego gracza osobno)
function randomScares(dt, t, p) {
    S.scare.update(dt); if (S.catchScare) S.catchScare.update(dt);
    if (GAMES_CALM.on || S.phase === 'lobby') return;   // BagaBoo Games: bez jumpscare'ów i zjaw
    const a = S.appar;
    if (a.t >= 0) {
        a.t += dt;
        camera.getWorldPosition(_p);
        const g = a.m.group;
        if (a.t > 1.1) {   // rzuca się na gracza
            const dx = _p.x - g.position.x, dz = _p.z - g.position.z, d = Math.hypot(dx, dz);
            g.position.x += dx / d * Math.min(d, 14 * dt); g.position.z += dz / d * Math.min(d, 14 * dt);
            if (d < 0.9) { g.visible = false; a.t = -1; S.scare.trigger(); buzz('both', 1, 400); }
        } else a.m.head.rotation.z = Math.sin(t * 30) * 0.15;   // drga, zanim skoczy
        g.rotation.y = Math.atan2(_p.x - g.position.x, _p.z - g.position.z);
        return;
    }
    S.nextScare -= dt;
    if (S.nextScare > 0 || S.scare.active()) return;
    S.nextScare = SCARE_MIN + Math.random() * (SCARE_MAX - SCARE_MIN);
    if (Math.random() < 0.4) { S.scare.trigger(); return; }   // twarz znikąd
    // Postać pojawia się 4-7 m od gracza w losowym kierunku przed nim
    camera.getWorldDirection(_h); _h.y = 0; _h.normalize();
    const ang = Math.atan2(_h.x, _h.z) + (Math.random() - 0.5) * 1.6, r = 4 + Math.random() * 3;
    const A = S.md.A, x = Math.max(-A + 1, Math.min(A - 1, p.x + Math.sin(ang) * r)), z = Math.max(-A + 1, Math.min(A - 1, p.z + Math.cos(ang) * r));
    a.m.group.position.set(x, Math.max(0, p.y - 1.0), z); a.m.group.visible = true; a.t = 0;
    SFX.stinger({ x: x, y: 1.5, z: z });
}
export function dispose() {
    clearMapSense();
    stopSpectate(false);
    N.setSpectatorCheck(null);
    if (S) { S.scare.dispose(); if (S.catchScare) S.catchScare.dispose(); for (const id in N.playersState) { N.setAvatarHidden(id, false); N.setMonsterLook(id, false); } N.clearDismember(); camera.remove(S.flash); clearLocalTear(); for (const h of S.tornHeads) h.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); }); S.neckGeo.dispose(); S.neckMat.dispose(); S.blobGeo.dispose(); S.sinewGeo.dispose(); S.sinewMat.dispose(); camera.remove(S.fear); if (S.final || S.fogBase) setFinalLook(false); DREAD.fogMul = 1; for (const mk of S.marks) L.root.remove(mk); setDread(null); if (hands.L) hands.L.visible = true; if (hands.R) hands.R.visible = true; }
    if (S) { setTint(false); S.hud.dispose(); S.intro.dispose(); S.board = null; }
    if (S && S.glb) { L.root.remove(S.glb.group); S.glb.dispose(); S.glb = null; }
    if (S) dropLab();
    L.moveScale = 1;
    N.onLevelMsg(null);
    S = null;
}
