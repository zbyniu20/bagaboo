// ==========================================
// POZIOM: SCARY GTA (nocne, neonowe miasto w stylu Florydy, 670 x 419 m, ok. 280 700 m^2 = 8x dawne 240 x 150 m; dawne miasto jest w południowo-zachodnim rogu). Układ w czystym core/citylayout.js (testy: tests/logic.mjs, tests/city.mjs).
// Etap 1: miasto z chunków (kwartał = jedna scalona siatka, wyłączana poza CITY.VIS_R), neony, latarnie, samochody i palmy (instancje), marina z jachtem, plaża z pirsem,
// sześć toreb łupu (jubiler, bank, kasyno na dachu, stacja benzynowa, wieża radiowa na szczycie, jacht) i wyjście łodzią z pirsu (drzwi EXIT, wymaga co najmniej jednej torby).
// Ruch jak w lobby (L.moveScale = PACE), także z torbą. Kolejne etapy: policja i gwiazdki, online i strzelanie graczy, helikopter, nowy potwór.
// ==========================================
import { THREE, CANNON, L, scene, camera, renderer, addStaticBody, world } from '../core/engine.js';
import { makeStaticSweep } from '../core/staticsweep.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { levelReward, diffOf, unlockAchievement, recordTime, addBones, dailyDate } from '../core/economy.js';
import { getGta, setGta, earnBucks, spendBucks, getBucks, setArms, getArms, markMission, finishMission } from '../core/gtastore.js';
import * as AM from '../core/ammulogic.js';
import { hintState } from '../core/hints.js';
import { toast, Terminal, wrapText, terminals, AMBER, AMBER_DIM, GOLD, OK_COL, BAD_COL } from '../core/terminal.js';
import * as GM from '../core/gtamodes.js';
import { createVehicles } from '../core/vehicles.js';
import * as VL from '../core/vehiclelogic.js';
import * as SFX from '../core/audio.js';
import { PACE } from '../core/config.js';
import { ARRIVAL_FROM_SCARYGTA } from './levels.js';
import { buildDoor, cameraPanel, panelBg, createJumpscare } from '../core/levelkit.js';
import { startSpectate, stopSpectate, isSpectating } from '../core/spectate.js';
import { forwardFromQuat } from '../core/spectatelogic.js';
import { setDread, DREAD } from '../core/ambience.js';
import { setPlayerPosition, releaseAll, hands, gripDown, triggerDown, stickX } from '../core/player.js';
import { driveKeys } from '../core/desktop.js';
import * as DRV from '../core/drivelogic.js';
import { buzz } from '../core/haptics.js';
import { MOD, PERSONAL } from '../core/modstate.js';
import { SAVE } from '../core/economy.js';
import { discoverBeast } from '../core/bestiary.js';
import { GTA_BEAST } from '../core/bestiarylogic.js';
import { safeName } from '../core/netguard.js';
import * as GU from '../core/gunlogic.js';
import * as RO from '../core/runoverlogic.js';
import * as CCl from '../core/copcarlogic.js';
import * as CD from '../core/cardamage.js';
import { createSmoke } from '../core/smokefx.js';
import { createCopCars } from '../core/gtacopcarfx.js';
import * as HL from '../core/helilogic.js';
import { createHeli } from '../core/heli.js';
import { createWeather } from '../core/weather.js';
import { createGtaProps, touching, handPoints } from '../core/gtaprops.js';
import * as PU from '../core/punchlogic.js';
import * as WP from '../core/gtaweapons.js';
import { createGtaHeists } from '../core/gtaheistfx.js';
import * as HS from '../core/gtaheists.js';
import * as SH from '../core/gtashops.js';
import { createLazyPanels } from '../core/gtalazy.js';
import * as HM from '../core/gtahome.js';   // własna kryjówka gracza (apartament z garażem)
import { createGtaHome } from '../core/gtahomefx.js';
import { createGtaEggs } from '../core/gtaeggfx.js';
import { createGtaStunts } from '../core/gtastuntfx.js';
import { createGtaMystery } from '../core/gtamysteryfx.js';
import { createGtaEncounters } from '../core/gtaencountersfx.js';
import { createGtaLife } from '../core/gtacrowdfx.js';
import * as GRP from '../core/gtagrip.js';
import * as TRF from '../core/gtatraffic.js';
import { createGtaGangs } from '../core/gtagangsfx.js';   // gangi i dzielnice (core/gtagangs.js)
import * as GA from '../core/gtagangs.js';
import { gangRep, markRep, decayGangRep, getHome } from '../core/gtastore.js';
import * as DJM from '../core/gtadj.js';
import { createGtaBillboards } from '../core/gtabillboardfx.js';
import * as X from '../core/gtaextras.js';
import { mutatorActive, mutFactor } from '../core/mutators.js';
import * as WX from '../core/cityweatherlogic.js';
import * as RD from '../core/radiologic.js';
import { textToEvents, sanitizeName } from '../core/voicelogic.js';
import { createCitySim, updateRails, ridingAny, cancelRails } from '../core/citysim.js';
import * as WL from '../core/wantedlogic.js';
import * as AI2 from '../core/cityai.js';
import * as C from '../core/citylayout.js';
import * as IL from '../core/interiorlogic.js';
import * as N from '../core/network.js';
import * as GN from '../core/gtanet.js';
import * as BL from '../core/gtaroadblock.js';
import { createGtaRoadblocks } from '../core/gtaroadblockfx.js';
import { createGtaCopMarks } from '../core/gtacopmarkfx.js';
import { createGtaCorpses } from '../core/gtacorpsefx.js';
import * as MN from '../core/gtamonsters.js';
import * as BT from '../core/gtabounty.js';
import * as SR from '../core/gtasearch.js';
import * as FU from '../core/gtafuel.js';
import * as OF from '../core/gtaoutfit.js';
import * as JB from '../core/gtajobs.js';
import * as CN from '../core/gtacontacts.js';
import * as HP from '../core/gtaheistplan.js';
import * as SRC from '../core/gtastreetrace.js';
import * as SK from '../core/gtaspikes.js';
import * as DAYL from '../core/gtadaylogic.js';
import { createGtaSpikes } from '../core/gtaspikesfx.js';
import { createPlanMarks } from '../core/gtaheistplanfx.js';
import { createGtaMonsters } from '../core/gtamonsterfx.js';
import { SETTINGS } from '../core/settings.js';
import * as DL from '../core/damagelogic.js';
import * as CTm from '../core/gtacontracts.js';
import { createStreamer } from '../core/gtastream.js';
import { STREAM } from '../core/streamlogic.js';
import * as MSN from '../core/gtamissions.js';
import * as MYS from '../core/gtamystery.js';
import * as SECL from '../core/gtasecrets.js';

export const info = { id: 'scarygta', name: 'Scary GTA', spawn: [0, 1, 56] };   // = CITY.SPAWN (test w tests/logic.mjs pilnuje zgodności)
const TILE = 8, NEON = [0xff2a9a, 0x20e0ff, 0xff8a20, 0xa050ff, 0x40ff80, 0xff3050];
const ROLE_TINT = { downtown: [0.5, 0.58, 0.72], casino: [0.62, 0.42, 0.74], old: [0.74, 0.58, 0.46], motel: [0.78, 0.5, 0.56], industrial: [0.5, 0.52, 0.5], warehouse: [0.46, 0.5, 0.56], plaza: [0.6, 0.6, 0.55], marina: [0.5, 0.45, 0.38],
    suburb: [0.76, 0.66, 0.55], mall: [0.66, 0.54, 0.78], docks: [0.46, 0.52, 0.54], park: [0.3, 0.52, 0.3],   // nowe dzielnice: osiedle, centra handlowe, port towarowy, park (zielona podstawa)
    airport: [0.58, 0.6, 0.66], runway: [0.2, 0.21, 0.24], stadium: [0.7, 0.4, 0.4], hospital: [0.78, 0.82, 0.84], campus: [0.62, 0.52, 0.42], container: [0.55, 0.38, 0.28], farm: [0.38, 0.45, 0.2] };   // druga rozbudowa: lotnisko, pas startowy, stadion, szpital, uniwersytet, port kontenerowy, pola
let S = null;
const _p = new THREE.Vector3(), _d = new THREE.Vector3();

function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
function paint(g, r, gr, b) { const n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) { a[i * 3] = r; a[i * 3 + 1] = gr; a[i * 3 + 2] = b; } g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g; }
// Prostopadłościan z UV w metrach (okna kafelkują się co TILE m), dachy i spody na jednolitym polu tekstury (róg 0,01 / 0,99)
// Mebel wnętrza: wszystkie ściany na jednolitym rogu tekstury (bez okien), kolor z wierzchołków; trafia do scalonej siatki kwartału (bez dodatkowych wywołań rysowania)
function solidGeo(q, c) {
    const g = new THREE.BoxGeometry(q.x1 - q.x0, q.y1 - q.y0, q.z1 - q.z0); g.translate((q.x0 + q.x1) / 2, (q.y0 + q.y1) / 2, (q.z0 + q.z1) / 2);
    const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, 0.01, 0.99);
    return paint(g, c[0] * 1.8, c[1] * 1.8, c[2] * 1.8);
}
function boxGeo(b, col) {
    const w = b.x1 - b.x0, h = b.y1 - b.y0, d = b.z1 - b.z0, g = new THREE.BoxGeometry(w, h, d);
    g.translate((b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2, (b.z0 + b.z1) / 2);
    const uv = g.attributes.uv;
    for (let f = 0; f < 6; f++) for (let v = 0; v < 4; v++) {
        const i = f * 4 + v, u0 = uv.getX(i), v0 = uv.getY(i);
        if (f < 2) uv.setXY(i, (u0 * d + b.z0) / TILE, (v0 * h + b.y0) / TILE);
        else if (f < 4) uv.setXY(i, 0.01, 0.99);
        else uv.setXY(i, (u0 * w + b.x0) / TILE, (v0 * h + b.y0) / TILE);
    }
    return paint(g, col[0], col[1], col[2]);
}
// Tekstury okien: 512 px = 8 x 8 m, 4 x 4 okna; część świeci (mapa emisji). Róg (0..10 px) zostaje jednolity dla dachów
function windowTextures() {
    const R = rng(77), c = document.createElement('canvas'), e = document.createElement('canvas'); c.width = c.height = e.width = e.height = 512;
    const x = c.getContext('2d'), y = e.getContext('2d'), LIT = ['#ffd27a', '#7fe8ff', '#ff7ac8', '#fff0c0'];
    x.fillStyle = '#7a7f88'; x.fillRect(0, 0, 512, 512); y.fillStyle = '#000'; y.fillRect(0, 0, 512, 512);
    for (let r = 0; r < 4; r++) for (let q = 0; q < 4; q++) {
        const wx = q * 128 + 22, wy = r * 128 + 28, lit = R() < 0.38;
        x.fillStyle = '#58606a'; x.fillRect(wx - 6, wy - 6, 96, 86);
        x.fillStyle = lit ? LIT[(R() * LIT.length) | 0] : '#10151c'; x.fillRect(wx, wy, 84, 74);
        if (lit) { y.fillStyle = x.fillStyle; y.fillRect(wx, wy, 84, 74); }
        x.fillStyle = 'rgba(0,0,0,0.25)'; x.fillRect(wx, wy + 36, 84, 4);
    }
    for (let i = 0; i < 400; i++) { x.fillStyle = 'rgba(0,0,0,' + (R() * 0.08).toFixed(3) + ')'; x.fillRect(R() * 512, R() * 512, 3, 3); }
    x.fillStyle = '#7a7f88'; x.fillRect(0, 0, 12, 12); y.fillStyle = '#000'; y.fillRect(0, 0, 12, 12);
    const mk = (cv) => { const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; return t; };
    return [mk(c), mk(e)];
}
const add = (arr, g) => { arr.push(g); return g; };

export function build() {
    const CI = C.CITY, R = rng(4242), tBuild0 = performance.now();
    L.spawn = CI.SPAWN.slice();
    L.bounds = { minX: CI.X0 + 0.6, maxX: CI.X1 - 0.6, minZ: CI.Z0 + 0.6, maxZ: CI.Z1 - 0.6, maxY: CI.MAX_H + 6 };
    L.ballBounds = { minX: CI.X0 + 0.3, maxX: CI.X1 - 0.3, minZ: CI.Z0 + 0.3, maxZ: CI.Z1 - 0.3, maxY: CI.MAX_H + 6 };   // piłki i torby nie są teleportowane do pokoju 30 x 30 (core/engine.js: containBall)
    scene.fog.density = 0.024;
    S = { neonMeshes: [], nlights: [], lampMesh: null, cells: [], geos: [], mats: [], texs: [], chunks: [], bags: [], got: 0, clock: 0, visT: 0, hudT: 0, leaving: false, buildings: C.cityWithInteriors(1337) };
    // około 800 statycznych brył miasta: domyślny SAP porównywał je ze sobą (1,35 ms na krok zamiast 0,17), więc w tym poziomie pary szuka się tylko dla ciał ruchomych (core/staticsweep.js); dispose przywraca SAP
    S.prevBP = world.broadphase; world.broadphase = new (makeStaticSweep(CANNON))(world);
    const geo = (g) => { S.geos.push(g); return g; }, mat = (m) => { S.mats.push(m); return m; };
    const [wt, et] = windowTextures(); S.texs.push(wt, et);
    const facade = mat(new THREE.MeshStandardMaterial({ map: wt, emissiveMap: et, emissive: 0xffffff, emissiveIntensity: 1.1, vertexColors: true, roughness: 0.78, metalness: 0.08 }));
    const neonMat = mat(new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }));
    // ----- podłoże: asfalt, plaża, morze, kolizja podłogi i barierka od morza -----
    const ground = new THREE.Mesh(geo(new THREE.PlaneGeometry(CI.X1 - CI.X0, CI.SEA_Z - CI.Z0)), mat(new THREE.MeshStandardMaterial({ color: 0x1a1c22, roughness: 0.55, metalness: 0.2 })));
    ground.rotation.x = -Math.PI / 2; ground.position.set((CI.X0 + CI.X1) / 2, 0, (CI.Z0 + CI.SEA_Z) / 2); ground.receiveShadow = false; L.root.add(ground);
    const sand = new THREE.Mesh(geo(new THREE.PlaneGeometry(CI.X1 - CI.X0, CI.SEA_Z - CI.BEACH_Z)), mat(new THREE.MeshStandardMaterial({ color: 0x6a5a40, roughness: 1 })));
    sand.rotation.x = -Math.PI / 2; sand.position.set((CI.X0 + CI.X1) / 2, 0.02, (CI.BEACH_Z + CI.SEA_Z) / 2); L.root.add(sand);
    const sea = new THREE.Mesh(geo(new THREE.PlaneGeometry(CI.X1 - CI.X0 + 60, CI.Z1 - CI.SEA_Z + 40)), mat(new THREE.MeshStandardMaterial({ color: 0x06121e, roughness: 0.12, metalness: 0.5 })));
    sea.rotation.x = -Math.PI / 2; sea.position.set((CI.X0 + CI.X1) / 2, -0.5, (CI.SEA_Z + CI.Z1 + 40) / 2); L.root.add(sea);
    addStaticBody((CI.X0 + CI.X1) / 2, -0.5, (CI.Z0 + CI.Z1) / 2, new CANNON.Box(new CANNON.Vec3((CI.X1 - CI.X0) / 2 + 2, 0.5, (CI.Z1 - CI.Z0) / 2 + 2)), ground, false);
    for (const [xa, xb] of [[CI.X0 - 1, CI.PIER.x - CI.PIER.w / 2], [CI.PIER.x + CI.PIER.w / 2, CI.X1 + 1]]) addStaticBody((xa + xb) / 2, 1.5, CI.SEA_Z + 0.5, new CANNON.Box(new CANNON.Vec3((xb - xa) / 2, 1.5, 0.3)), ground, false);   // barierka od morza po obu stronach pirsu (na całej szerokości mapy)
    // ----- chunki: kwartały z budynkami, rusztowaniami, neonami i podstawą chodnika -----
    // STRUMIENIOWANIE (core/streamlogic.js, core/gtastream.js): siatka, ciała fizyki i meble kwartału powstają dopiero blisko gracza (buildChunk) i są zwalniane daleko (freeChunk).
    // Wstępny przebieg po WSZYSTKICH kwartałach robi to, co ma być stałe: losowania neonów w dawnej kolejności ciągu R (układ miasta i dalsze losowania bez zmian),
    // światła (pula świateł rejestruje je raz po zbudowaniu poziomu) oraz pełną listę brył kolizji S.allBoxes (tanie dane dla sprawdzania póz aut przez hosta).
    const plan = new Map(); S.allBoxes = []; S.plan = plan;
    for (const ch of C.cityChunks()) {
        for (const b of S.buildings.filter(q => q.i === ch.i && q.j === ch.j)) {
            const pl = { neon: null }; plan.set(b, pl);
            if (b.h >= 8 && !b.tower) { const nc = NEON[(R() * NEON.length) | 0], sz = R() < 0.5, zc = sz ? b.z1 + 0.12 : b.z0 - 0.12, sw = 3 + R() * 3, xc = (b.x0 + b.x1) / 2 + (R() - 0.5) * 2; pl.neon = { nc: nc, zc: zc, sw: sw, xc: xc, y: 4.6 + R() * 2 }; }   // te same losowania i ich kolejność co dawniej
            for (const q of (b.hollow ? C.hollowBoxes(b) : [{ x0: b.x0, x1: b.x1, y0: 0, y1: b.h, z0: b.z0, z1: b.z1 }])) S.allBoxes.push(q);
            if (b.scaffold) S.allBoxes.push(C.scaffoldBox(b));
            if (b.interior) for (const m of IL.furniture(b)) if (m.solid) S.allBoxes.push(m);
            if (b.hollow) { const lc = b.interior ? IL.LIGHT[b.interior] : null, l = new THREE.PointLight(lc ? lc[0] : 0xffc880, lc ? lc[1] : 11, lc ? lc[2] : 16, 2); l.position.set((b.x0 + b.x1) / 2, Math.min(b.hollow.baseH, 6) - 1.4, (b.z0 + b.z1) / 2); L.root.add(l); }   // światła pustych budynków są stałe (pula świateł)
        }
        const nl = new THREE.PointLight(NEON[(ch.i + ch.j * 3) % NEON.length], 16, 34, 2); nl.position.set(ch.center[0], 7, ch.center[1]); L.root.add(nl); S.nlights.push({ l: nl, base: 16, chunk: ch.id });
        const bl = C.blockRect(ch.i, ch.j); S.chunks.push({ id: ch.id, c: ch.center, g: null, rect: bl, ch: ch });
    }
    const buildChunk = (cd) => {
        const ch = cd.ch, geos = [], neon = [], blk = C.blockRect(ch.i, ch.j), rt = ROLE_TINT[ch.role], o0 = L.obstacles.length, b0 = L.bodies.length;
        add(geos, boxGeo({ x0: blk.x0, x1: blk.x1, y0: 0, y1: 0.16, z0: blk.z0, z1: blk.z1 }, [rt[0] * 0.8, rt[1] * 0.8, rt[2] * 0.8]));   // chodnik (bez kolizji, tylko wygląd)
        if (ch.role === 'runway') {   // pas startowy: przerywana linia środkowa wzdłuż x, poprzeczne pasy progu na obu końcach rzędu i boczne linie krawędzi (część scalonej siatki kwartału: bez dodatkowych wywołań rysowania)
            const zc = (blk.z0 + blk.z1) / 2;
            for (let x = blk.x0 + 1; x < blk.x1 - 2; x += 5) add(geos, boxGeo({ x0: x, x1: x + 2.6, y0: 0.16, y1: 0.18, z0: zc - 0.3, z1: zc + 0.3 }, [1.9, 1.9, 1.7]));
            for (const zz of [blk.z0 + 2.2, blk.z1 - 2.2]) add(geos, boxGeo({ x0: blk.x0, x1: blk.x1, y0: 0.16, y1: 0.18, z0: zz - 0.15, z1: zz + 0.15 }, [1.5, 1.5, 1.4]));
            if (ch.i === C.CITY.COLS_P1 || ch.i === C.CITY.COLS - 1) for (let q = 0; q < 6; q++) add(geos, boxGeo({ x0: ch.i === C.CITY.COLS_P1 ? blk.x0 + 1 : blk.x1 - 3, x1: ch.i === C.CITY.COLS_P1 ? blk.x0 + 3 : blk.x1 - 1, y0: 0.16, y1: 0.18, z0: blk.z0 + 3.5 + q * 3, z1: blk.z0 + 5.5 + q * 3 }, [1.9, 1.9, 1.7]));
        }
        for (const b of S.buildings.filter(q => q.i === ch.i && q.j === ch.j)) {
            const tn = 0.78 + b.tint * 0.35, col = [rt[0] * tn, rt[1] * tn, rt[2] * tn];
            const boxes = b.hollow ? C.hollowBoxes(b) : [{ x0: b.x0, x1: b.x1, y0: 0, y1: b.h, z0: b.z0, z1: b.z1 }];
            for (const q of boxes) {
                add(geos, boxGeo(q, col));
                addStaticBody((q.x0 + q.x1) / 2, (q.y0 + q.y1) / 2, (q.z0 + q.z1) / 2, new CANNON.Box(new CANNON.Vec3((q.x1 - q.x0) / 2, (q.y1 - q.y0) / 2, (q.z1 - q.z0) / 2)), ground, false);
                L.obstacles[L.obstacles.length - 1].grip = CI.GRIP;   // ściany budynków są śliskie: na dach wchodzi się rusztowaniem
            }
            if (b.scaffold) { const s = C.scaffoldBox(b); add(geos, boxGeo(s, [0.28, 0.3, 0.34])); addStaticBody((s.x0 + s.x1) / 2, (s.y0 + s.y1) / 2, (s.z0 + s.z1) / 2, new CANNON.Box(new CANNON.Vec3((s.x1 - s.x0) / 2, (s.y1 - s.y0) / 2, (s.z1 - s.z0) / 2)), ground, false); }
            if (b.interior) for (const m of IL.furniture(b)) { add(geos, solidGeo(m, m.c)); if (m.solid) addStaticBody((m.x0 + m.x1) / 2, (m.y0 + m.y1) / 2, (m.z0 + m.z1) / 2, new CANNON.Box(new CANNON.Vec3((m.x1 - m.x0) / 2, (m.y1 - m.y0) / 2, (m.z1 - m.z0) / 2)), ground, false); }   // meble wnętrza: w siatce kwartału, duże z kolizją
            // neon na ścianie od strony ulicy (południe albo północ), 5 m nad chodnikiem (parametry z wstępnego przebiegu: losowania w dawnej kolejności)
            const nn = plan.get(b).neon; if (nn) { const nc = nn.nc; add(neon, paint(new THREE.BoxGeometry(nn.sw, 0.9, 0.2).translate(nn.xc, nn.y, nn.zc), ((nc >> 16) & 255) / 255 * 1.6, ((nc >> 8) & 255) / 255 * 1.6, (nc & 255) / 255 * 1.6)); }
        }
        const grp = new THREE.Group(); L.root.add(grp); const rec = { id: ch.id, g: grp, geos: [], neon: null, obs: L.obstacles.slice(o0), bodies: L.bodies.slice(b0) };
        for (const o of rec.obs) o.chunk = ch.id;   // znacznik: kolizje kwartału (driveWorld bierze pełną listę z S.allBoxes, nie z załadowanych)
        const fm = new THREE.Mesh(mergeGeometries(geos), facade); rec.geos.push(fm.geometry); fm.castShadow = false; fm.receiveShadow = false; grp.add(fm);
        if (neon.length) { const nm = new THREE.Mesh(mergeGeometries(neon), neonMat); rec.geos.push(nm.geometry); grp.add(nm); nm.visible = !(S.nightPh === 'blackout' || (S.powerOn && ch.id === '2,0')); rec.neon = { m: nm, chunk: ch.id }; S.neonMeshes.push(rec.neon); }   // neon od razu we właściwym stanie (blackout, prąd przy kasynie)
        S.chunks.find(q => q.id === ch.id).g = grp; return rec;
    };
    // zwolnienie kwartału: siatki i geometrie, ciała statyczne z fizyki, wpisy w L.obstacles i L.bodies (final = poziom jest sprzątany: ciała i przeszkody zwalnia clearLevel)
    const freeChunk = (rec, final) => {
        rec.g.removeFromParent(); for (const g of rec.geos) g.dispose();
        if (rec.neon) { const i = S.neonMeshes.indexOf(rec.neon); if (i >= 0) S.neonMeshes.splice(i, 1); }
        S.chunks.find(q => q.id === rec.id).g = null;
        if (final) return;
        const bs = new Set(rec.bodies), os = new Set(rec.obs);
        for (const b of rec.bodies) world.removeBody(b);
        for (let i = L.bodies.length - 1; i >= 0; i--) if (bs.has(L.bodies[i])) L.bodies.splice(i, 1);
        for (let i = L.obstacles.length - 1; i >= 0; i--) if (os.has(L.obstacles[i])) L.obstacles.splice(i, 1);
    };
    S.stream = createStreamer({ chunks: S.chunks.map(c => ({ id: c.id, rect: c.rect, ch: c.ch })), build: buildChunk, free: freeChunk, opt: (typeof location !== 'undefined' && /[?&]stream=0/.test(location.search)) ? { BUILD_R: 1e9, FREE_R: 2e9 } : {} });   // ?stream=0: wszystkie kwartały od razu jak dawniej (porównania i test tests/streaming.mjs)
    S.stream.sync({ x: CI.SPAWN[0], z: CI.SPAWN[2] });   // bezpieczny start: wszystko w promieniu budowy od punktu startu powstaje synchronicznie, reszta w tle
    buildStreets(geo, mat, R); buildPier(geo, mat); buildMarina(geo, mat);
    buildProps(geo, mat, R);
    buildBags(geo, mat);
    const df = diffOf('scarygta');
    // bryły zasłaniające (strzały, wzrok policji i helikoptera): puste budynki to ich prawdziwe ściany z otworem drzwi, nie pełne pudło (inaczej nic nie przeleci przez drzwi ani z wnętrza)
    S.boxes = S.buildings.flatMap(b => b.hollow ? C.hollowBoxes(b) : [{ x0: b.x0, x1: b.x1, y0: 0, y1: b.h, z0: b.z0, z1: b.z1 }]);
    S.sim = createCitySim({ boxes: S.boxes, diff: df.id }); S.scare = createJumpscare({ seed: 4040, variant: 'warden' });
    S.busted = -1; S.micCd = 0; S.busts = 0; S.runHeatT = 0;
    // dodatki (core/gtaprops.js): kabiny, przebranie, wspinaczki, paczki, manekiny, sejf, prąd, dźwig, telefon; noc (blackout i horda)
    S.gm = GM.newModeState(); S.gmPhase = 'idle'; buildModePanel(); buildCallPanel();
    S.punch = { st: PU.newTracker(), hands: [], hKey: false, hits: 0 }; S.fleet = VL.newFleet(); S.vehs = createVehicles({ clock: () => S.clock, myKey: 'me', hands: () => S.punch.hands, requestStart: requestDrive, onBoard: (car, route) => toast(VL.routeOf(car, route).name + '.', '#7ad0ff'), onArrive: () => { toast('You arrived.', '#7ad0ff'); const f = S.fleet && S.fleet.find(q => q.occ === 'me'); if (S.ctr && !(f && f.stop)) S.ctr.arrived = true; }, dismount: dismountMe, drive: { grip: () => GRP.gripFor(S.wx ? S.wx.rain : 0), fuelMul: (id) => FU.fuelMul(S.fuel[id]), spikeMul: () => SK.speedMul(S.spk.loc.slow), onSmash: onSmash, requestFree: requestFree, world: () => driveWorld(true), input: driveInput, align: () => (renderer.xr.isPresenting || !!S.dbgAlign) && SETTINGS.driveAlign, wantExit: () => !!S.dbgExit || (!renderer.xr.isPresenting && driveKeys().exit), onStart: (car) => toast('Driving the ' + VL.carName(car) + '.', '#7ad0ff'), auth: () => isAuth(), onPose: sendPose, onStop: () => { toast('You got out.', '#7ad0ff'); if (!isAuth()) { S.fdIgnoreUntil = S.clock + 1.5; send({ k: 'ev', kind: 'dismount' }); } }, onBump: (imp) => buzz('both', Math.min(0.8, 0.25 + imp * 0.12), 120), onRunOver: runOverPeds, onDamage: (wt, hp) => { toast(wt === 'fail' ? 'Engine failing! Get out or limp away.' : 'The engine is smoking. You are losing power.', '#ff9a4a'); buzz('both', 0.5, 140); }, requestBoard: requestBoard, onPassStart: (car) => toast('You are riding on the ' + VL.carName(car) + '.', '#7ad0ff'), onPassStop: (car, notify) => { if (notify) { if (isAuth()) S.vehs.removePass('me'); else { S.fdIgnoreUntil = S.clock + 1.5; send({ k: 'ev', kind: 'dismount' }); } } toast(notify ? 'You got off.' : 'The ride is over.', '#7ad0ff'); } } });
    S.sim.hearMul = mutatorActive() ? mutFactor('hear') : 1; S.night = X.newNight(); S.nightPh = 'calm'; S.powerOn = false; S.sprayAt = {}; S.alarmAt = {}; S.disUntil = {}; S.powerLeft = 0; S.powerCd = 0; S.disSent = false; S.powerSent = false;
    S.gx = createGtaProps({ buildings: S.buildings, api: {
        stars: () => S.sim.starsOf('me'), seenT: () => S.sim.heatOf('me').seenT,
        clearHeat: () => { if (isAuth()) S.sim.heats.me = { v: 0, seenT: 99 }; else send({ k: 'ev', kind: 'spray' }); },
        addHeat: (v) => { if (isAuth()) S.sim.addHeat('me', v, 'heist'); else send({ k: 'ev', kind: 'alarm' }); },
        setSight: (m) => { if (isAuth()) S.sim.sightMul.me = OF.sightOf(m, S.out.left); else { if (m < 1 && !S.disSent) send({ k: 'ev', kind: 'dis' }); S.disSent = m < 1; } },
        setPower: (on) => { if (on !== S.powerOn) { S.powerOn = on; applyLights(); if (isAuth()) powerZone(on ? 45 : 0); else if (on) send({ k: 'ev', kind: 'power' }); } },
        vehicles: () => S.vehs ? S.vehs.cars.map(c => ({ x: c.m.position.x, z: c.m.position.z })) : [], pickups: () => S.vehs ? S.vehs.cars.filter(c => VL.VEHICLES.some(v => v.id === c.id) && !c.free).map(c => ({ x: c.m.position.x, z: c.m.position.z })) : [], mission: () => S.mis ? missionPhone() : null, deal: () => { const n = CTm.contractInfo(getGta(), dailyDate()).list.find(q => !q.done); return n ? { id: n.id, text: n.text } : null; }, bags: () => S.bags, cops: () => S.sim.activeCops().map(c => ({ x: c.bot.x, z: c.bot.z })), heli: () => S.heli.mode !== 'away' ? { x: S.heli.x, z: S.heli.z } : null,
        stations: () => S.buildings.filter(b => b.name === 'gas').map(b => ({ x: (b.x0 + b.x1) / 2, z: (b.z0 + b.z1) / 2 })),
        job: () => S.job ? { ph: S.job.ph, t: JB.target(S.job), text: JB.jobText(S.job) } : null,
        jobCars: () => S.job && S.job.ph === 'pickup' && S.vehs ? S.vehs.cars.filter(c => !c.free && JB.rightCar(S.job.type, VL.kindOf(c.id))).map(c => ({ x: c.m.position.x, z: c.m.position.z })) : [],
        search: () => { const o = mySearch(); return o ? { x: o.x, z: o.z, r: SR.radiusNow(o) } : null; },
        eggs: () => secretsInfo(),
        msg: () => (S.msg && S.clock < S.msg.until ? S.msg.text : null),
        contacts: () => ({ list: CN.CONTACTS.map(c => ({ id: c.id, name: c.name, job: JB.JOBS[c.job].name, kind: JB.JOBS[c.job].kinds[0] })), ringing: CN.isRinging(S.calls) ? { id: S.calls.open.id, name: CN.contactById(S.calls.open.id).name, left: S.calls.open.left } : null }),   // telefon: aplikacja Contacts
        answer: (accept) => answerCall(accept),
        gangs: () => S && S.gangT ? { gang: S.gangT.gang, rep: gangRep() } : null   // telefon: tinta terytoriów i linia TURF
    } });
    S.heists = createGtaHeists({ buildings: S.buildings, api: { head: () => headOf('me'), alarm: (id) => { if (isAuth()) { const sp = S.heists && S.heists.spots()[id], c = sp ? HS.centerOf(sp.b) : null; S.sim.addHeat('me', HS.payoutOf(id).heat, 'heist');
            if (c) S.sim.addEvent('alarm', c.x, c.z); } else send({ k: 'ev', kind: 'heist', id: id }); }, canPay: () => !mutatorActive() && S.gm.phase !== 'run' } });
    S.shotSpots = WP.shotgunSpots(S.buildings); S.shotSpot = S.shotSpots[0] || null; S.gunAsk = -9; S.sgCrate = null;
    if (S.shotSpots.length) {   // skrzynie ze strzelbą w KAŻDYM magazynie z wnętrzem: jedna scalona bryła (+1 wywołanie rysowania), bez kolizji
        const gs = S.shotSpots.map(sp => new THREE.BoxGeometry(0.9, 0.45, 0.5).rotateY(0.5).translate(sp.x, 0.23, sp.z)), geo = mergeGeometries(gs), mat = new THREE.MeshStandardMaterial({ color: 0x4a3018, emissive: 0x401008, roughness: 0.8 }), m = new THREE.Mesh(geo, mat);
        for (const g of gs) g.dispose(); L.root.add(m); S.sgCrate = { m, geo, mat };
    }
    {   // podpowiedzi interakcji (core/hints.js): najbliższa torba i skrzynia ze strzelbą
        const hv = new THREE.Vector3(), near = (list, r) => { camera.getWorldPosition(hv); let b = null, bd = r * r; for (const q of list) { const d = (q.x - hv.x) ** 2 + (q.z - hv.z) ** 2; if (d < bd) { bd = d; b = q; } } return b; };
        L.hints.push({ dyn: () => { if (!S || !S.bags) return null; const b = near(S.bags.filter(q => !q.got && !q.holder), 9); return b ? { id: 'gta:bag', group: 'gta-bag', x: b.x, y: b.y + 0.5, z: b.z, r: 9, pri: 3, vr: 'Touch the bag to grab it, then run to the EXIT door on the pier', pc: 'Touch the bag to grab it, then run to the EXIT door on the pier' } : null; } });
        L.hints.push({ dyn: () => { if (!S || !S.plan || S.gm.phase !== 'run') return null; camera.getWorldPosition(_p); const m = HP.markers(S.plan).map(q => Object.assign({ d: Math.hypot(q.x - _p.x, q.z - _p.z) }, q)).sort((a, b) => a.d - b.d)[0]; if (!m) return null; const t = m.role ? HP.DESC[m.role] : (m.kind === 'vault' ? 'Everyone stand here until the vault opens' : 'Everyone gather here'); return { id: 'gta:crew-task', group: 'crew-task', x: m.x, y: 1.2, z: m.z, r: 14, pri: 4, vr: t, pc: t, view: false, fatigue: 1e9 }; } });
        L.hints.push({ dyn: () => { if (!S || !S.shops) return null; camera.getWorldPosition(_p); const b = OF.nearShop(S.shops, _p.x, _p.z, 1); const t = 'Stand still in the shop for ' + OF.OUTFIT.HOLD + ' s to change clothes (' + OF.OUTFIT.COST + ' Bucks): cops see you less'; return b ? { id: 'gta:outfit', group: 'gta-outfit', x: b.x, y: 1.2, z: b.z, r: OF.OUTFIT.R + 1, pri: 2, vr: t, pc: t, view: false } : null; } });
        L.hints.push({ dyn: () => { if (!S || !S.shotSpots) return null; const b = near(S.shotSpots, 7); return b ? { id: 'gta:shotgun', group: 'gta-shotgun', x: b.x, y: 0.5, z: b.z, r: 7, pri: 3, vr: 'Touch the crate to take a shotgun (once a minute)', pc: 'Touch the crate to take a shotgun (once a minute)' } : null; } });
    }
    S.eggs = createGtaEggs({ buildings: S.buildings, api: { stars: () => S.sim.starsOf('me'), night: () => S.nightPh, ride: eggRide } });
    const secApi = { night: () => S.nightPh, storm: () => !!S.wx && S.wx.state === 'storm' };
    S.stunts = createGtaStunts({ buildings: S.buildings }); S.mystery = createGtaMystery({ buildings: S.buildings, api: secApi }); S.enc = createGtaEncounters({ api: secApi });
    S.nearPts = SECL.nearPoints(S.buildings); S.near = SECL.newNear(); S.msg = null; S.nearAcc = 0;
    S.life = createGtaLife({ api: { night: () => S.nightPh, obstacles: lifeObstacles, traffic: () => TRF.trafficMul(S.day ? S.day.k : 0, S.wx ? S.wx.rain : 0) } });
    decayGangRep(GA.REP.DECAY); S.gangT = { gang: GA.NEUTRAL, t: 0, state: '', said: '', repT: 0, repSent: '' }; S.repOf = {}; S.homeOf = {}; S.homeSnap = []; S.homeSent = { t: 0, key: '' }; S.gangs = createGtaGangs({ api: { hurt: gangHurt, shot: (x, z) => { camera.getWorldPosition(_p); if (Math.hypot(_p.x - x, _p.z - z) < 45) SFX.shot(); } } });   // gangi: wrogość maleje raz na wejście do poziomu
    S.job = null; S.jobFx = 0; S.calls = CN.newCalls(); S.callBeep = 0; S.out = OF.newOutfit(); S.outUntil = {}; S.outCd = {}; S.shops = OF.shopsOf(S.buildings); S.fuel = {}; S.refill = FU.newRefill(); S.fuelLow = {}; S.search = {}; S.searchPos = {}; S.scSnap = {}; S.scMine = false; S.dj = DJM.newDj(); S.esc = 1; S.blocks = BL.newBlocks(); S.rbfx = createGtaRoadblocks(); S.day = { t: 0, k: 0, base: null }; S.spk = { st: SK.newSpikes(), fx: createGtaSpikes(), loc: SK.newLocal(), prev: null, dir: null }; S.mon = { d: MN.newDirector(), list: [], pend: [], pendT: 0, solved: false, solvedT: 0, h: BT.newHunter(), hTarget: null }; S.plan = null; S.race = null; S.planFx = createPlanMarks(); S.bty = BT.newBounty(); S.btyLedger = {}; S.hnav = { t: -9, x: 0, z: 0 }; S.monfx = createGtaMonsters({ api: { cue: monCue } }); S.monPaid = new Set(); S.monSeen = new Set(); S.ccF = CCl.newFleet(); S.smoke = createSmoke(); S.ccfx = createCopCars(); S.ccPins = {}; S.ccSnap = []; S.ccStat = { unloads: 0, pins: 0 }; S.ctr = { run: CTm.newRun(), spr: getGta().sprayed, arrived: false, seen: false }; S.mis = { run: MSN.newRun(getGta().missions), T: MSN.missionTargets(), say: [], prevOff: 0, started: false, warned: false }; S.cmark = createGtaCopMarks({ api: { gm: () => S.gm } }); S.corp = createGtaCorpses({ api: { gore: () => SETTINGS.gore !== false, dead: N.setAvatarDead } }); S.hitMark = { t: 0, text: '' };
    S.bb = createGtaBillboards({ buildings: S.buildings, api: { night: () => S.nightPh } });
    S.fdLast = {}; S.fdBad = {}; S.fdSeen = 0; S.fdIgnoreUntil = 0; S.peakStars = 0; S.track = {}; S.bustUntil = {}; S.rideUntil = {}; S.shoutAt = {}; S.netT = 0; S.lastHostMsg = 0; S.snap = null; S.sent = []; S.takeCd = {}; S.rideT = 0; S.gotPrev = 0;
    N.onLevelMsg(onNet);
    S.wx = WX.newWeather(Math.random, Math.random() < 0.5 ? 'clear' : 'drizzle'); S.weather = createWeather();   // pogoda lokalna: każdy klient ma własną
    S.radio = RD.newRadio(); S.fleetEv = RD.newFleetEvents(); S.patrolEv = RD.newPatrolEvents(); S.radioText = null; S.radioEnd = 0; S.flags = { swat: false, shot: false, busted: false, block: false };
    S.heli = HL.newHeli(); S.heliV = createHeli(); S.eyeOnMe = false;
    N.setSpectatorCheck((id) => !!(S && GM.isOut(S.gm, fromNet(id))));   // host: flaga sp gościa jest wiarygodna tylko dla złodzieja, który odpadł z trwającej rundy
    S.gunS = { me: GU.newShooter() }; S.mode = GU.modeFor(df.id); S.fx = []; S.feed = []; S.hurtT = 0; S.killer = null; S.gunMesh = null;
    S.home = createGtaHome({ buildings: S.buildings, api: { head: () => headOf('me'), homes: () => homeList(), cars: () => S.vehs.cars, toast: toast, buzz: () => buzz('both', 0.4, 60) } }); S.sim.homeHide = (pl) => !!S.home && HM.homeHidden(S.buildings, homeFor(pl.id), pl);   // własna kryjówka (core/gtahome.js)
    buildFx(); buildAmmu(); buildGren(); L.onTrigger = (i) => { if (i === 0) throwGrenade(); else fire(i); };
    setDread(() => S.sim.copPositions());   // reżyser grozy: kroki, oddech i napięcie od policjantów
    // drzwi: wyjście na pirsie (wymaga torby) i powrót do Levels na plaży
    buildDoor({ x: 0, z: CI.EXIT[2] - 2, rotY: Math.PI, label: 'EXIT', color: '#ff9a60', glow: 0xff7030, wood: 0x2a1e18, light: true, collider: true,
        portal: { target: 'levels', spawn: ARRIVAL_FROM_SCARYGTA, cond: () => S && S.got > 0, deny: 'Take at least one bag before you leave.', onEnter: finish } });
    buildDoor({ x: -7, z: CI.BEACH_Z + 1, rotY: 0, label: 'LEVELS', color: '#bfe8ff', wood: 0x3a3228, collider: true, portal: { target: 'levels', spawn: ARRIVAL_FROM_SCARYGTA, onEnter: () => toast('Back to the levels') } });
    S.hud = cameraPanel(1024, 300, 0.42, 0.123, 0.2, -0.75, 990);
    S.buildMs = performance.now() - tBuild0;   // czas samego build() (JS): pomiar strumieniowania; reszta loadLevel to kompilacja shaderów i zdjęcie odbić
    toast('Steal the bags. Reach the pier. Walls are slippery: climb the scaffolds.', '#ff7ac8');
}

// ----- ulice: oznaczenia pasów i latarnie (scalone w siatki po komórkach 96 m, żeby dalekie komórki znikały z renderu) -----
const CELL = 96;
function cellMeshes(parts, material, geo) {
    const cells = new Map(), grp = new THREE.Group();
    for (const g of parts) { g.computeBoundingBox(); const bb = g.boundingBox, key = Math.floor((bb.min.x + bb.max.x) / 2 / CELL) + ',' + Math.floor((bb.min.z + bb.max.z) / 2 / CELL); if (!cells.has(key)) cells.set(key, []); cells.get(key).push(g); }
    for (const [key, list] of cells) { const [a, b] = key.split(',').map(Number), m = new THREE.Mesh(geo(mergeGeometries(list)), material); m.userData.cell = [(a + 0.5) * CELL, (b + 0.5) * CELL]; grp.add(m); S.cells.push(m); }
    L.root.add(grp); return grp;
}
function buildStreets(geo, mat, R) {
    const CI = C.CITY, lines = [], lamps = [], lineMat = mat(new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false })), lampMat = mat(new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }));
    const vx = AI2.STREET_V().slice(1, -1), hz = AI2.STREET_H().slice(1, -1), bz = (CI.BLV[0] + CI.BLV[1]) / 2;   // ulice między kolumnami (16) i między wierszami kwartałów (9) plus bulwar
    const dash = (x, z, w, d) => add(lines, paint(new THREE.BoxGeometry(w, 0.02, d).translate(x, 0.04, z), 1.4, 1.2, 0.5));
    for (const x of vx) for (let z = CI.Z0 + 4; z < CI.BLV[0]; z += 6) dash(x, z, 0.2, 3);
    for (const z of hz.concat([bz])) for (let x = CI.X0 + 4; x < CI.X1 - 2; x += 6) dash(x, z, 3, 0.2);
    for (let x = CI.X0 + 3; x < CI.X1; x += 6) { add(lines, paint(new THREE.BoxGeometry(2.4, 0.02, 4).translate(x, 0.04, CI.BLV[0] + 3), 0.9, 0.9, 0.9)); }   // zebra przy bulwarze
    const post = (x, z) => { add(lamps, paint(new THREE.CylinderGeometry(0.09, 0.11, 6.2, 6).translate(x, 3.1, z), 0.08, 0.08, 0.1)); add(lamps, paint(new THREE.BoxGeometry(0.7, 0.18, 0.4).translate(x, 6.25, z), 2, 1.6, 1)); };
    for (const x of vx) for (let z = CI.Z0 + 8; z < CI.BLV[0] - 4; z += 19) { post(x - 6.5, z); post(x + 6.5, z + 9); }
    for (const z of hz.concat([bz])) for (let x = CI.X0 + 10; x < CI.X1 - 6; x += 19) { post(x, z - 6.5); post(x + 9, z + 6.5); }
    cellMeshes(lines, lineMat, geo);
    S.lampMesh = cellMeshes(lamps, lampMat, geo);   // grupa komórek: applyLights gasi ją w blackoucie jednym przełącznikiem
}
// ----- pirs: deski, słupki, łódź na końcu -----
function buildPier(geo, mat) {
    const P = C.CITY.PIER, parts = [];
    add(parts, paint(new THREE.BoxGeometry(P.w, 0.12, P.z1 - P.z0).translate(P.x, 0.02, (P.z0 + P.z1) / 2), 0.35, 0.24, 0.14));
    for (let z = P.z0 + 1; z <= P.z1; z += 3) for (const sx of [-1, 1]) add(parts, paint(new THREE.CylinderGeometry(0.14, 0.14, 2.4, 6).translate(sx * (P.w / 2 - 0.2), -0.9, z), 0.2, 0.14, 0.1));
    for (const sx of [-1, 1]) add(parts, paint(new THREE.BoxGeometry(0.1, 0.9, P.z1 - P.z0).translate(sx * P.w / 2, 0.55, (P.z0 + P.z1) / 2), 0.4, 0.3, 0.2));   // balustrada
    add(parts, paint(new THREE.BoxGeometry(7, 1.2, 9).translate(0, -0.2, P.z1 + 3), 0.8, 0.78, 0.7));   // kadłub łodzi za końcem pirsu
    add(parts, paint(new THREE.BoxGeometry(3.4, 2.2, 3.4).translate(0, 1.5, P.z1 + 2.2), 0.7, 0.68, 0.62));
    const m = new THREE.Mesh(geo(mergeGeometries(parts)), mat(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8 }))); L.root.add(m);
    const l = new THREE.PointLight(0xff9a60, 14, 20, 2); l.position.set(0, 3.5, P.z1 - 4); L.root.add(l);
}
// ----- marina: pomosty, woda (płytka, do brodzenia: tu będą aligatory), jacht z torbą -----
function buildMarina(geo, mat) {
    const b = C.blockRect(0, 2), Y = C.YACHT, parts = [];
    const water = new THREE.Mesh(geo(new THREE.PlaneGeometry(b.x1 - b.x0 - 4, b.z1 - b.z0 - 4)), mat(new THREE.MeshStandardMaterial({ color: 0x0c2a22, roughness: 0.1, metalness: 0.4, transparent: true, opacity: 0.92 })));
    water.rotation.x = -Math.PI / 2; water.position.set((b.x0 + b.x1) / 2, 0.05, (b.z0 + b.z1) / 2); L.root.add(water);
    for (let z = b.z0 + 2; z < b.z1; z += 6) add(parts, paint(new THREE.BoxGeometry(b.x1 - b.x0, 0.22, 1.4).translate((b.x0 + b.x1) / 2, 0.1, z), 0.32, 0.22, 0.13));   // pomosty
    add(parts, paint(new THREE.BoxGeometry(Y.w, 1.4, Y.d).translate(Y.x, 0.4, Y.z), 0.9, 0.9, 0.92));                                              // kadłub
    add(parts, paint(new THREE.BoxGeometry(Y.w - 0.8, 1.6, Y.d * 0.45).translate(Y.x, Y.h - 0.3, Y.z + 1.8), 0.78, 0.8, 0.85));                        // kabina
    add(parts, paint(new THREE.BoxGeometry(Y.w, 0.2, Y.d * 0.5).translate(Y.x, Y.h - 1.4 + 1.2, Y.z - 3), 0.5, 0.35, 0.2));                           // pokład dziobowy
    const m = new THREE.Mesh(geo(mergeGeometries(parts)), mat(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0.2 }))); L.root.add(m);
    addStaticBody(Y.x, 1.1, Y.z, new CANNON.Box(new CANNON.Vec3(Y.w / 2, 1.1, Y.d / 2)), m, false);   // jacht jako bryła: wchodzi się na pokład po dachu kabiny z pomostu
    for (const z of [b.z0 + 2, b.z0 + 8, b.z0 + 14, b.z0 + 20]) addStaticBody((b.x0 + b.x1) / 2, 0.1, z, new CANNON.Box(new CANNON.Vec3((b.x1 - b.x0) / 2, 0.11, 0.7)), m, false);
    const l = new THREE.PointLight(0x40ffb0, 12, 26, 2); l.position.set(Y.x, 6, Y.z); L.root.add(l);
}
// ----- rekwizyty: samochody (instancje + kolizje), palmy (instancje) -----
// Dawne miasto (x do 150, z od -65) układa się TYMI SAMYMI losowaniami co przed rozbudową (ciąg R: pierwsze 60 aut i palmy w dawnych granicach), a nowe dzielnice dostają osobny generator R2 (nie przesuwa dawnego ciągu).
function buildProps(geo, mat, R) {
    const CI = C.CITY, OLD_X = 150, cars = [], palms = [], vSpots = VL.VEHICLES.map(v => VL.startPoint(v.id)).concat(VL.FREE_CARS.map(v => v.park)).concat(HM.allGarage(S.buildings)), R2 = rng(5151), R3 = rng(7373), NEW_CARS = 110, NEW_PALMS = 330, P2_CARS = 150, P2_PALMS = 330;   // zaparkowane auta nie stoją przy stanowiskach pojazdów ucieczki (ten sam ciąg losowy: 3 losowania)
    const body = paint(new THREE.BoxGeometry(2, 0.7, 4.3).translate(0, 0.55, 0), 1, 1, 1), cab = paint(new THREE.BoxGeometry(1.7, 0.6, 2.2).translate(0, 1.15, -0.2), 0.45, 0.5, 0.55);
    const carG = geo(mergeGeometries([body, cab])), carI = new THREE.InstancedMesh(carG, mat(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.35, metalness: 0.6 })), 60 + NEW_CARS + P2_CARS);
    let n = 0, nNew = 0, n2 = 0; const col = new THREE.Color(), dummy = new THREE.Object3D();
    const inOld = (x, z) => x <= OLD_X && z >= -70;   // obszar, który dawniej obsługiwały pętle poniżej
    const put = (x, z, alongZ, Rn, isNew) => { if (isNew === 2 ? n2 >= P2_CARS : (isNew ? nNew >= NEW_CARS : n >= 60)) return; if (vSpots.some(s => Math.hypot(s.x - x, s.z - z) < 6)) { Rn(); Rn(); Rn(); return; } dummy.position.set(x, 0, z); dummy.rotation.set(0, alongZ ? 0 : Math.PI / 2, (Rn() - 0.5) * 0.04); dummy.updateMatrix(); const idx = n + nNew + n2; carI.setMatrixAt(idx, dummy.matrix); col.setHSL(Rn(), 0.55, 0.28 + Rn() * 0.2); carI.setColorAt(idx, col); if (isNew === 2) n2++; else if (isNew) nNew++; else n++; addStaticBody(x, 0.7, z, new CANNON.Box(new CANNON.Vec3(alongZ ? 1.0 : 2.15, 0.7, alongZ ? 2.15 : 1.0)), carI, false); };
    // dawne miasto: dokładnie jak przed rozbudową (pięć ulic N-S, dwie ulice W-E, bulwar do x = 150)
    const vxOld = AI2.STREET_V().slice(1, 6), hzOld = AI2.STREET_H().slice(8, 10);
    for (const x of vxOld) for (let z = -75 + 10; z < CI.BLV[0] - 6; z += 23) if (R() < 0.55) put(x + (R() < 0.5 ? -4.2 : 4.2), z + R() * 6, true, R, false);
    for (const z of hzOld) for (let x = CI.X0 + 12; x < 160 - 10; x += 27) if (R() < 0.45) put(x + R() * 6, z + (R() < 0.5 ? -4.2 : 4.2), false, R, false);
    for (let x = CI.X0 + 14; x < 160 - 10; x += 21) if (R() < 0.6) put(x, CI.BLV[0] + 3 + (R() < 0.5 ? 0 : 12), false, R, false);
    // nowe dzielnice (pierwsza rozbudowa, kolumny 0-11 do z = -230): wszystkie ulice poza dawnym obszarem, ruchome auta (gtacrowd) jeżdżą po tych samych ulicach. Ciąg R2 jest ten sam co przed drugą rozbudową
    const vxAll = AI2.STREET_V().slice(1, -1), hzAll = AI2.STREET_H().slice(1, -1), vx = vxAll.slice(0, CI.COLS_P1 - 1), hz = hzAll.slice(3);   // pierwsze 11 ulic N-S i sześć ulic W-E na południe od z = -230 (j6..j1; trzy północne, j9..j7, należą do drugiej rozbudowy)
    for (const x of vx) for (let z = CI.P1.Z0 + 10; z < CI.BLV[0] - 6; z += 23) if (R2() < 0.4) { const px = x + (R2() < 0.5 ? -4.2 : 4.2), pz = z + R2() * 6; if (!inOld(px, pz)) put(px, pz, true, R2, true); }
    for (const z of hz) for (let x = CI.X0 + 12; x < CI.P1.X1 - 10; x += 27) if (R2() < 0.35) { const px = x + R2() * 6, pz = z + (R2() < 0.5 ? -4.2 : 4.2); if (!inOld(px, pz)) put(px, pz, false, R2, true); }
    for (let x = CI.X0 + 14; x < CI.P1.X1 - 10; x += 21) if (R2() < 0.4) { const pz = CI.BLV[0] + 3 + (R2() < 0.5 ? 0 : 12); if (!inOld(x, pz)) put(x, pz, false, R2, true); }
    // druga rozbudowa (kolumny 12-16 i wiersze 7-9): te same wzory z osobnym ciągiem R3, tylko poza obszarem pierwszej rozbudowy (x >= 392 albo z < -232)
    const inP2 = (x, z) => x >= CI.P1.X1 - 8 || z < CI.P1.Z0 - 2, inP2v = (x, z) => x > 360 || z < CI.P1.Z0 - 2;   // ulice N-S pierwszej rozbudowy kończą się na x = 342, więc od 360 jest już teren drugiej
    for (const x of vxAll) for (let z = CI.Z0 + 10; z < CI.BLV[0] - 6; z += 23) if (R3() < 0.4) { const px = x + (R3() < 0.5 ? -4.2 : 4.2), pz = z + R3() * 6; if (inP2v(px, pz)) put(px, pz, true, R3, 2); }
    for (const z of hzAll) for (let x = CI.X0 + 12; x < CI.X1 - 10; x += 27) if (R3() < 0.35) { const px = x + R3() * 6, pz = z + (R3() < 0.5 ? -4.2 : 4.2); if (inP2(px, pz)) put(px, pz, false, R3, 2); }
    for (let x = CI.X0 + 14; x < CI.X1 - 10; x += 21) if (R3() < 0.4) { const pz = CI.BLV[0] + 3 + (R3() < 0.5 ? 0 : 12); if (inP2(x, pz)) put(x, pz, false, R3, 2); }
    carI.count = n + nNew + n2; carI.instanceMatrix.needsUpdate = true; if (carI.instanceColor) carI.instanceColor.needsUpdate = true; L.root.add(carI);
    S.carCount = n + nNew + n2;
    const trunk = paint(new THREE.CylinderGeometry(0.12, 0.2, 5, 6).translate(0, 2.5, 0), 0.32, 0.22, 0.12), fr = [trunk];
    for (let k = 0; k < 6; k++) { const f = paint(new THREE.BoxGeometry(2.6, 0.05, 0.55).translate(1.3, 0, 0), 0.08, 0.35, 0.12); f.rotateZ(-0.35); f.rotateY(k * Math.PI / 3); f.translate(0, 5, 0); fr.push(f); }
    const palmG = geo(mergeGeometries(fr)), palmI = new THREE.InstancedMesh(palmG, mat(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, side: THREE.DoubleSide })), 120 + NEW_PALMS + P2_PALMS);
    let m = 0, mNew = 0, m2 = 0; const putP = (x, z, Rn, isNew) => { if (isNew === 2 ? m2 >= P2_PALMS : (isNew ? mNew >= NEW_PALMS : m >= 120)) return; dummy.position.set(x, 0, z); dummy.rotation.set(0, Rn() * 6.28, 0); const sc = 0.8 + Rn() * 0.5; dummy.scale.set(sc, sc, sc); dummy.updateMatrix(); palmI.setMatrixAt(isNew === 2 ? m + mNew + m2++ : (isNew ? m + mNew++ : m++), dummy.matrix); dummy.scale.set(1, 1, 1); };
    for (let x = CI.X0 + 6; x < 160 - 4; x += 9) { putP(x, CI.BLV[0] + 1.2, R, false); putP(x + 4, CI.BLV[1] - 1.2, R, false); }
    for (let x = CI.X0 + 8; x < 160 - 4; x += 12) putP(x + R() * 3, CI.BEACH_Z + 2 + R() * 4, R, false);
    const pz = C.blockRect(1, 2); for (const [x, z] of [[pz.x0 + 3, pz.z0 + 3], [pz.x1 - 3, pz.z0 + 3], [pz.x0 + 3, pz.z1 - 3], [pz.x1 - 3, pz.z1 - 3]]) putP(x, z, R, false);
    // nowe dzielnice: palmy wzdłuż bulwaru i plaży na całej szerokości oraz w parkach
    for (let x = CI.X0 + 6 + 9 * 26; x < CI.P1.X1 - 4; x += 9) { putP(x, CI.BLV[0] + 1.2, R2, true); putP(x + 4, CI.BLV[1] - 1.2, R2, true); }
    for (let x = CI.X0 + 8 + 12 * 19; x < CI.P1.X1 - 4; x += 12) putP(x + R2() * 3, CI.BEACH_Z + 2 + R2() * 4, R2, true);
    for (const ch of C.cityChunks()) if (ch.role === 'park' && !C.isP2Block(ch.i, ch.j)) { const b = C.blockRect(ch.i, ch.j); for (let q = 0; q < 7; q++) putP(b.x0 + 3 + R2() * (C.CITY.BLOCK - 6), b.z0 + 3 + R2() * (C.CITY.BLOCK - 6), R2, true); }
    // druga rozbudowa: palmy wzdłuż bulwaru i plaży dalej na wschód (od x = 396) oraz w parkach nowych kolumn i wierszy; farmy dostają kilka drzew na skraju pola
    for (let x = CI.X0 + 6 + 9 * 53; x < CI.X1 - 4; x += 9) { putP(x, CI.BLV[0] + 1.2, R3, 2); putP(x + 4, CI.BLV[1] - 1.2, R3, 2); }
    for (let x = CI.X0 + 8 + 12 * 39; x < CI.X1 - 4; x += 12) putP(x + R3() * 3, CI.BEACH_Z + 2 + R3() * 4, R3, 2);
    for (const ch of C.cityChunks()) if (C.isP2Block(ch.i, ch.j) && (ch.role === 'park' || ch.role === 'farm')) { const b = C.blockRect(ch.i, ch.j); for (let q = 0; q < (ch.role === 'park' ? 7 : 3); q++) putP(b.x0 + 3 + R3() * (C.CITY.BLOCK - 6), b.z0 + 3 + R3() * (C.CITY.BLOCK - 6), R3, 2); }
    palmI.count = m + mNew + m2; palmI.instanceMatrix.needsUpdate = true; L.root.add(palmI);
}
// ----- torby łupu: worek, pierścień i słup światła widoczny z daleka -----
function buildBags(geo, mat) {
    const spots = C.bagSpots(S.buildings), sack = geo(new THREE.SphereGeometry(0.3, 14, 10)), knot = geo(new THREE.ConeGeometry(0.1, 0.22, 8)), ring = geo(new THREE.TorusGeometry(0.42, 0.025, 6, 20)), beam = geo(new THREE.CylinderGeometry(0.12, 0.12, 36, 8, 1, true));
    const sm = mat(new THREE.MeshStandardMaterial({ color: 0x8a6a2a, roughness: 0.8 })), gm = mat(new THREE.MeshBasicMaterial({ color: 0xffd060, toneMapped: false })), bm = mat(new THREE.MeshBasicMaterial({ color: 0xffc040, transparent: true, opacity: 0.28, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false }));
    for (const s of spots) {
        const g = new THREE.Group(); g.position.set(s.x, s.y, s.z); L.root.add(g);
        const a = new THREE.Mesh(sack, sm); a.scale.set(1, 0.9, 1); g.add(a); const k = new THREE.Mesh(knot, sm); k.position.y = 0.34; g.add(k);
        const r = new THREE.Mesh(ring, gm); r.rotation.x = Math.PI / 2; r.position.y = -0.1; g.add(r);
        const b = new THREE.Mesh(beam, bm); b.position.y = 18; g.add(b);
        const l = new THREE.PointLight(0xffc040, 9, 12, 2); l.position.y = 0.6; g.add(l);
        S.bags.push({ id: s.id, x: s.x, y: s.y, z: s.z, ox: s.x, oy: s.y, oz: s.z, g: g, got: false, holder: null });
    }
}

// ----- przebieg -----
function finish() {
    if (S.leaving) return; S.leaving = true;
    // napad dnia: wyjście z torbą celu dnia (jedna z sześciu, z daty) daje 150 Bagabucksów raz na dobę i zapisuje najlepszy czas
    if (!mutatorActive()) { const hr = X.heistResult(getGta(), dailyDate(), S.bags.filter(b => b.holder === 'me').map(b => b.id), S.clock); if (hr.won) { setGta(hr.gta); if (hr.reward) { addBones(hr.reward, 'Daily heist'); earnBucks(AM.PAYOUT.daily); } toast('Daily target secured' + (hr.underPar ? ' under par!' : '.') + (hr.record ? ' New best time.' : ''), '#ffd27a'); } }
    const n = S.got;
    if (isAuth()) modeDeliver('me', n); else send({ k: 'ev', kind: 'deliver' });   // tryby: dostawa liczy się PO napadzie dnia (zabiera torby z gracza)
    toast('Heist complete: ' + n + ' bag' + (n === 1 ? '' : 's') + '!', '#7fff90');
    levelReward('scarygta', 120 * n, 60 * n, 'a heist with ' + n + ' bags');
    if (n > 0 && !mutatorActive() && !(S.gm && S.gm.phase === 'run')) { const bk = n * ((S.exits = (S.exits || 0) + 1) > 1 ? AM.PAYOUT.bagAgain : AM.PAYOUT.bag); earnBucks(bk); toast('+' + AM.money(bk) + ' Bucks for the bags', '#9aff60'); }   // Bucks: pieniądz GTA, idzie na broń w AMMU-NATION
    if (n >= S.bags.length) { unlockAchievement('gta_heist'); recordTime('scarygta', S.clock); }   // komplet toreb: osiągnięcie i rekord czasu
    if (S.peakStars >= 5) unlockAchievement('gta_ghost');
}
const ARROWS = ['↑', '↗', '→', '↘', '↓', '↙', '←', '↖'];
function arrowTo(px, pz, tx, tz) {
    camera.getWorldDirection(_d); const head = Math.atan2(_d.x, _d.z), brg = Math.atan2(tx - px, tz - pz);
    let rel = brg - head; rel = Math.atan2(Math.sin(rel), Math.cos(rel)); return ARROWS[((Math.round(rel / (Math.PI / 4)) % 8) + 8) % 8];   // kierunek w lewo to dodatni kąt w tym układzie, więc strzałki są lustrzane do bearingu
}
const mySearch = () => { const o = isAuth() ? S.search.me : S.scSnap.me; return o && o.on ? o : null; };
function drawHud(p) {
    const x = S.hud.ctx; panelBg(S.hud, S.hurtT > 0 ? 'rgba(90,10,14,0.82)' : 'rgba(12,8,20,0.74)', S.hurtT > 0 ? '#ff2a2a' : '#ff2a9a');
    x.textBaseline = 'middle'; x.textAlign = 'left';
    const stars = S.sim.starsOf('me'), heat = S.sim.heatOf('me');
    x.font = 'bold 60px "Courier New", monospace'; x.fillStyle = S.got === S.bags.length ? '#7fff90' : '#ff7ac8'; x.fillText('BAGS ' + S.got + '/' + S.bags.length, 30, 56);
    x.font = 'bold 56px "Courier New", monospace'; x.fillStyle = stars > 0 ? '#ff3a3a' : '#5a4a6a'; x.fillText('\u2605'.repeat(stars) + '\u2606'.repeat(5 - stars), 520, 56);
    x.fillStyle = '#2a2030'; x.fillRect(520, 90, 460, 14); x.fillStyle = stars >= 4 ? '#ff2a2a' : '#ff9a3a'; x.fillRect(520, 90, 460 * WL.heatBar(heat), 14);
    let best = null, bd = 1e9; for (const b of S.bags) if (!b.got) { const d = Math.hypot(b.x - p.x, b.z - p.z); if (d < bd) { bd = d; best = b; } }
    x.font = 'bold 28px "Courier New", monospace'; x.fillStyle = '#ffd27a';
    if (S.gm.phase === 'run' && S.gm.mode === 'heist' && S.plan) { x.font = 'bold 24px "Courier New", monospace'; x.fillStyle = '#8ad0ff'; x.fillText(HP.taskText(S.plan, HP.rolesOf(S.gm.roles.me)), 30, 112); }
    else if (S.gm.phase === 'run' && S.gm.mode === 'street' && S.race) { x.font = 'bold 24px "Courier New", monospace'; x.fillStyle = '#8ad0ff'; x.fillText(SRC.progressText(S.race, S.gm.score.me || 0) + (S.vehs && S.vehs.driving() ? '' : '  (drive a stolen car)'), 30, 112); }
    else if (best) x.fillText('NEAREST ' + arrowTo(p.x, p.z, best.x, best.z) + ' ' + Math.round(bd) + ' m   (' + best.id.toUpperCase() + ')', 30, 112);
    const ex = C.CITY.EXIT; x.fillStyle = S.got > 0 ? '#7fff90' : '#8a8090'; x.fillText('PIER ' + arrowTo(p.x, p.z, ex[0], ex[2]) + ' ' + Math.round(Math.hypot(ex[0] - p.x, ex[2] - p.z)) + ' m' + (S.got > 0 ? '  (carrying: slower)' : ''), 30, 152);
    const cops = S.sim.activeCops(), near = cops.filter(c => Math.hypot(c.bot.x - p.x, c.bot.z - p.z) < 30), chasing = cops.some(c => c.st.mode === 'chase');
    x.font = 'bold 26px "Courier New", monospace'; x.fillStyle = S.eyeOnMe ? '#ff2a2a' : S.hidden ? '#9ad0ff' : (chasing ? '#ff4a2a' : (near.length ? '#ffb030' : '#8a8090'));
    x.fillText(S.busted >= 0 ? 'BUSTED... back at a safe house soon' : (S.eyeOnMe ? 'THE EYE SEES YOU! Get under a roof or hide!' : S.hidden ? 'HIDDEN: stay still, they cannot see you' : (chasing ? 'THEY SEE YOU! Run, climb or hide!' : (near.length ? 'Cops nearby (' + near.length + '). Stay out of the light.' : 'Quiet. Keep it that way.'))), 30, 196);
    x.font = '22px "Courier New", monospace'; x.fillStyle = '#8a7a9a'; if (S.radioText && S.clock < S.radioText.until) { x.fillStyle = '#9ad0ff'; x.fillText('RADIO: ' + S.radioText.t, 30, 232); } else if (S.vehs && S.vehs.driving()) { x.fillStyle = '#9ad0ff'; x.fillText('DRIVING ' + Math.abs(S.vehs.driveCar().v).toFixed(1) + ' m/s  R trigger gas, L trigger brake, L stick steer, hold a grip to get out', 30, 232); } else x.fillText('Hide next to dumpsters. Cops cannot climb: use roofs and the cable rides.', 30, 232);
    const gs = S.gunS.me, ready = gs.reloadAt < 0 || S.clock >= gs.reloadAt;
    x.font = 'bold 28px "Courier New", monospace'; const dmgP = DL.damagePct(gs.hp); x.fillStyle = DL.damageColor(dmgP); x.fillText('DAMAGE ' + dmgP + '%' + (dmgP >= 100 ? ' DEAD' : ''), 30, 270);
    x.fillStyle = ready ? '#ffd27a' : '#ff9a3a'; { const wpn = GU.weaponOf(gs); x.fillText(ready ? (wpn.id !== 'pistol' ? wpn.id.toUpperCase() + ' ' + (gs.reloadAt >= 0 ? Math.min(wpn.mag, gs.shells) : gs.ammo) + '/' + wpn.mag + ' (' + gs.shells + ')' : 'AMMO ' + (gs.reloadAt >= 0 ? GU.GUN.MAG : gs.ammo) + '/' + GU.GUN.MAG) : 'RELOADING', 330, 270); }
    x.font = 'bold 24px "Courier New", monospace'; x.fillStyle = '#9aff60'; x.fillText(AM.money(getBucks()) + ' BUCKS' + (gs.gren > 0 ? '   GRENADES ' + gs.gren : ''), 560, 232);
    if (S.job) { x.font = 'bold 22px "Courier New", monospace'; x.fillStyle = '#ffd27a'; x.fillText(JB.jobText(S.job), 30, 306); }
    if (S.out.left > 0) { x.font = 'bold 20px "Courier New", monospace'; x.fillStyle = '#9ad0ff'; x.fillText('NEW LOOK ' + Math.ceil(S.out.left) + ' s', 560, 256); }
    { const dc = S.vehs && S.vehs.driveCar && S.vehs.driveCar(); if (dc) { const ft = FU.fuelText(S.fuel[dc.id]); x.font = 'bold 22px "Courier New", monospace'; x.fillStyle = ft.color; x.fillText(ft.text, 560, 208); } }
    { const sc = mySearch(); if (S.scMine && !sc && !isAuth() && S.sim.starsOf('me') === 0) toast('You lost them. The search is over.', '#7fff90'); S.scMine = !!sc;
      if (sc && S.busted < 0) { const out = SR.outLeft(sc, p.x, p.z); x.font = 'bold 22px "Courier New", monospace'; x.fillStyle = out >= 0 ? '#7fff90' : '#ffb030'; x.fillText(out >= 0 ? 'OUT OF THE AREA: stay unseen ' + Math.ceil(out) + ' s' : 'SEARCH AREA: leave it (' + Math.round(SR.edgeDist(sc, p.x, p.z)) + ' m)', 560, 184); } }
    { const bt = BT.bountyText(BT.amtOf(S.bty, 'me')); if (bt) { x.font = 'bold 22px "Courier New", monospace'; x.fillStyle = '#ff7a4a'; x.fillText(bt, 560, 160); } }
    if (S.hitMark.t > 0) { x.font = 'bold 30px "Courier New", monospace'; x.fillStyle = S.hitMark.text === 'KILL' ? '#ff3a3a' : '#ffe040'; x.fillText(S.hitMark.text, 560, 190); }
    x.fillStyle = S.mode === 'ffa' ? '#ff6a6a' : '#8ad0ff'; x.fillText(S.gm.phase === 'run' ? GM.MODE_NAMES[S.gm.mode].split(' ')[0] + ' ' + GM.timeText(S.gm.t) + (S.gm.mode === 'cops' ? ' [' + roleOf('me').toUpperCase() + ']' : ' ' + (S.gm.score.me || 0)) : (S.mode === 'ffa' ? 'PVP' : 'CO-OP'), 430, 270);
    x.font = '22px "Courier New", monospace'; x.fillStyle = '#ffb0a0'; S.feed.filter(f => S.clock - f.t < 8).forEach((f, k) => x.fillText(f.s, 560, 232 + k * 26));
    S.hud.update();
}
export function update(dt, t, ctx) {
    if (!S || S.leaving) return;
    hintState('gta', 'Right trigger: shoot. Left trigger: grenade. Left stick click: phone', 'Click: shoot. G: grenade. H: punch. P: phone', 1);
    S.clock += dt; const p = ctx.body.position, v = ctx.body.velocity, speed = Math.hypot(v.x, v.z); _bp = { x: p.x, z: p.z };
    S.stream.update(_bp);   // strumieniowanie kwartałów: budowa przed graczem i zwalnianie za nim (core/streamlogic.js)
    S.scare.update(dt);
    S.weather.update(S.wx, WX.weatherStep(S.wx, dt), dt);
    camera.getWorldDirection(_d); S.gx.update(dt, { x: ctx.body.position.x, y: ctx.body.position.y, z: ctx.body.position.z, speed: Math.hypot(ctx.body.velocity.x, ctx.body.velocity.z), yaw: Math.atan2(_d.x, _d.z), pitchDown: Math.asin(Math.max(-1, Math.min(1, -_d.y))) });
    S.heists.update(dt, S.clock);
    nearTick(dt);
    { const hh = headOf('me'); if (hh && S.lazy) S.lazy.update(dt, hh.x, hh.z); if (S.home) S.home.update(dt); }   // panele Ammu-Nation tylko z bliska (core/gtalazy.js)
    if (S.shotSpots.length && S.busted < 0 && S.clock - S.gunAsk > 2 && S.shotSpots.some(sp => touching(sp.x, sp.y, sp.z, WP.SHOTGUN.TOUCH))) { S.gunAsk = S.clock; if (isAuth()) hostGun('me', headOf('me')); else send({ k: 'ev', kind: 'gun' }); }
    S.eggs.update(dt, { x: ctx.body.position.x, y: ctx.body.position.y, z: ctx.body.position.z, speed: Math.hypot(ctx.body.velocity.x, ctx.body.velocity.z), dx: _d.x, dy: _d.y, dz: _d.z, mic: SFX.voiceSpeaking && SFX.voiceSpeaking() ? 0 : (SFX.micLevel ? SFX.micLevel() : 0) });
    S.bb.update(dt);
    S.life.update(dt, { x: ctx.body.position.x, y: ctx.body.position.y, z: ctx.body.position.z, dx: _d.x, dz: _d.z });
    S.esc = DJM.escalationStep(S.esc, DJM.escalationTarget(S.sim.starsOf('me'), S.nightPh), dt); DREAD.fogMul *= S.esc; dayTick(dt);   // eskalacja mgły przy 4-5 gwiazdkach składa się z pogodą przez mnożenie (pogoda ustawia DREAD.fogMul tuż wyżej)
    S.stunts.update(dt, { x: ctx.body.position.x, y: ctx.body.position.y, z: ctx.body.position.z });
    S.mystery.update(dt, { x: ctx.body.position.x, y: ctx.body.position.y, z: ctx.body.position.z, dx: _d.x, dz: _d.z });
    S.enc.update(dt, { x: ctx.body.position.x, y: ctx.body.position.y, z: ctx.body.position.z, dx: _d.x, dy: _d.y, dz: _d.z });
    nightTick(dt);
    gangTurfTick(dt); fuelTick(dt); jobTick(dt); callTick(dt); radioTick(dt); contractTick(dt, ctx.body.position.y); missionTick(dt, ctx.body.position); spikeTick(dt);
    for (const f of S.fx) if (f.l.visible) { f.t -= dt; if (f.t <= 0) f.l.visible = false; }
    S.hurtT = Math.max(0, S.hurtT - dt); S.hitMark.t = Math.max(0, S.hitMark.t - dt); S.corp.update(dt); { const au = isAuth(); S.ccfx.update(au ? S.ccF.cars : S.ccSnap, dt, !au); S.smoke.update(smokeList(), dt); } monFxTick(dt); S.planFx.update(S.gm.phase === 'run' && S.gm.mode === 'heist' && S.plan ? HP.markers(S.plan) : (S.gm.phase === 'run' && S.gm.mode === 'street' && S.race ? SRC.markers(S.race, S.gm.score.me || 0) : JB.markerOf(S.job)));
    if (S.busted >= 0) { S.busted += dt; netStep(dt, p, 0); S.heliV.update(S.heli, dt); if (S.busted > 4.5) { if (GM.isOut(S.gm, 'me')) outHold(); else { if (isSpectating()) stopSpectate(false); respawn(); } } S.hudT -= dt; if (S.hudT <= 0) { S.hudT = 0.3; drawHud(p); } return; }
    L.moveScale = PACE;   // ruch jak w lobby także z torbą (wcześniej ciężar łupu zabierał 8%)
    S.visT -= dt;
    // worek, supeł i pierścień toreb toną w mgle już od ok. 130 m (wiązka-latarnia ma fog: false i zostaje): na dużej mapie to 3 wywołania rysowania na torbę
    if (S.visT <= 0) { S.visT = 0.3; camera.getWorldPosition(_p); for (const c of S.chunks) if (c.g) c.g.visible = Math.hypot(_p.x - c.c[0], _p.z - c.c[1]) < C.CITY.VIS_R + 20; for (const b of S.bags) { const far = Math.hypot(_p.x - b.ox, _p.z - b.oz) > 130; for (let q = 0; q < 3; q++) if (b.g.children[q]) b.g.children[q].visible = !far; } for (const m of S.cells) m.visible = Math.hypot(_p.x - m.userData.cell[0], _p.z - m.userData.cell[1]) < C.CITY.VIS_R + 20 + CELL * 0.75; }   // chunki i komórki ulic poza zasięgiem znikają z renderu
    for (const b of S.bags) {
        if (b.got) continue;
        b.g.rotation.y = t * 1.4; b.g.position.y = b.y + Math.sin(t * 2 + b.x) * 0.07;
        if (Math.hypot(p.x - b.x, p.z - b.z) < 1.5 && Math.abs((p.y - 1.0) - b.y) < 2.4) { if (roleOf('me') !== 'cop') { if (isAuth()) giveBag(b, 'me'); else requestTake(b); } }
    }
    updateRails(S.sim, dt, S.forceRail); S.forceRail = undefined;
    // hałas gracza: krzyk do mikrofonu (co najwyżej co 3 s), bieg przy policji
    S.micCd -= dt; const ml = SFX.micLevel ? SFX.micLevel() : 0;
    if (ml > 0.25 && S.micCd <= 0 && !S.hidden) { S.micCd = 3; if (isAuth()) { S.sim.addEvent('shout', p.x, p.z); S.sim.addHeat('me', WL.eventHeat('shout'), 'minor'); } else send({ k: 'ev', kind: 'shout' }); }
    outfitTick(dt, p, speed);
    netStep(dt, p, speed);
    punchTick(dt); grenTick(dt); if (!renderer.xr.isPresenting && driveKeys().grenade && !S.gKey) throwGrenade(); S.gKey = !!driveKeys().grenade; S.vehs.update(dt, S.fleet); S.rbfx.sync(S.blocks.nodes); S.spk.fx.sync(S.spk.st.nodes); S.cmark.update();
    S.heliV.update(S.heli, dt);
    S.eyeOnMe = HL.heliSees(S.heli, { x: p.x, y: p.y, z: p.z }, { hidden: !!S.sim.hiddenNow.me, blocked: AI2.lineBlocked([S.heli.x, S.heli.y, S.heli.z], [p.x, p.y + 0.5, p.z], S.boxes) });
    // syreny: gdy policjant ściga gracza z bliska, naprzemienne tony (cichy sygnał ostrzegawczy; nie w trybie spokojnym gier, tu go nie ma)
    S.sirenT = (S.sirenT || 0) - dt; if (S.sirenT <= 0 && (S.sim.activeCops().some(c => c.st.mode === 'chase' && Math.hypot(c.bot.x - p.x, c.bot.z - p.z) < 45) || cruisers().some(c => Math.hypot(c.x - p.x, c.z - p.z) < 45))) { S.sirenT = 0.5; S.sirenF = !S.sirenF; SFX.beep(S.sirenF ? 880 : 640, 0.04, 0.42); }
    ensureGun(); if (S.gunMesh) { const wid = GU.weaponOf(S.gunS.me).id, on = S.busted < 0; S.gunMesh.g.visible = on && wid === 'pistol'; S.gunMesh.sg.visible = on && wid === 'shotgun'; S.gunMesh.smg.visible = on && wid === 'smg'; S.gunMesh.rifle.visible = on && wid === 'rifle'; if (on && wid === 'smg' && hands.R && triggerDown(1)) fire(1); }
    if (N.NET.mode !== 'solo') { MOD.boost = MOD.fly = MOD.noclip = MOD.sizeOn = false; MOD.size = 1; PERSONAL.speed = 1; }   // PvP: bez prędkości, latania, przenikania i rozmiaru z menu admina
    S.hidden = !!S.sim.hiddenNow.me; S.peakStars = Math.max(S.peakStars, S.sim.starsOf('me'));
    S.hudT -= dt; if (S.hudT <= 0) { S.hudT = 0.2; drawHud(p); }
}
// Złapanie (BUSTED): jumpscare (z uwzględnieniem ustawień), upuszczenie toreb, o jedną gwiazdkę mniej, odrodzenie w bezpiecznym punkcie po chwili
function bust(b, remote) {
    if (S.busted >= 0) return;
    S.busted = 0; S.busts++; S.flags.busted = true; S.fleet = VL.endDriveBy(S.fleet, 'me'); S.vehs.endFree(); S.vehs.removePass('me'); S.vehs.endPass(false); S.scare.trigger(); releaseAll(); cancelRails(S.sim);
    const lost = S.got;
    const death = b.reason === 'shot' || b.reason === 'gator';   // ŚMIERĆ (strzał, potrącenie, aligator) resetuje wszystko: gwiazdki, pościg, torby wracają na swoje miejsca i licznik 5 gwiazdek; areszt przez policję zdejmuje jedną gwiazdkę, a torby wypadają
    if (death) S.peakStars = 0;
    if (!remote) { if (death) resetBags('me'); else dropBags('me', b.x, b.y || 0, b.z); clearStars('me'); }   // każda śmierć i każdy areszt kasuje WSZYSTKIE gwiazdki (w co-opie całej drużynie)
    S.gunS.me.deadUntil = S.clock + GU.GUN.RESPAWN;   // gość: torby i ciepło po stronie hosta (migawka)
    if (b.reason === 'shot') S.corp.spawn('me', b.x, b.z, { kind: 'player', yaw: b.yaw !== undefined ? b.yaw : DL.fallYaw(b.x, b.z, b.from || S.killer) });   // padasz i leżysz w kałuży krwi
    S.got = remote ? 0 : S.got;
    toast(b.reason === 'gator' ? 'A gator got you!' : (b.reason === 'shot' ? 'You were SHOT! Respawning...' : 'BUSTED!') + (lost ? ' You dropped ' + lost + ' bag' + (lost === 1 ? '' : 's') + ' here.' : ''), '#ff3a3a');
}
// Kasowanie gwiazdek po śmierci albo areszcie: ciepło gracza spada do zera, policja wraca do patrolu, a we wspólnym ciepłe co-opu (każdy ma najwyższy poziom drużyny) zerują się wszyscy, inaczej następny krok przywróciłby gwiazdki
function clearStars(id) {
    S.bty = BT.clearBounty(S.bty, id).b;   // śmierć i areszt zerują nagrodę za głowę
    S.sim.heats[id] = WL.newHeat(); S.search[id] = SR.newSearch();
    if (S.gm && S.gm.mode === 'coop' && S.gm.phase === 'run') for (const k of Object.keys(S.sim.heats)) S.sim.heats[k] = WL.newHeat();
    S.sim.calmCops();
}
// Śmierć: torby nosiciela wracają na swoje stałe miejsca (nie leżą w miejscu zgonu)
function resetBags(who) {
    for (const g of S.bags) if (g.holder === who) { g.holder = null; g.got = false; g.g.visible = true; g.x = g.ox; g.y = g.oy; g.z = g.oz; g.g.position.set(g.x, g.y, g.z); }
    S.got = S.bags.filter(q => q.holder === 'me').length;
}
// Torby nosiciela wypadają w miejscu złapania (albo wracają na swoje miejsce, gdy gracz był na dachu)
function dropBags(who, x, y, z) {
    for (const g of S.bags) if (g.holder === who) {
        g.holder = null; g.got = false; g.g.visible = true;
        if (y > 3) { g.x = g.ox; g.y = g.oy; g.z = g.oz; } else { g.x = Math.max(C.CITY.X0 + 3, Math.min(C.CITY.X1 - 3, x + (Math.random() - 0.5) * 3)); g.z = Math.max(C.CITY.Z0 + 3, Math.min(C.CITY.Z1 - 3, z + (Math.random() - 0.5) * 3)); g.y = 0.7; }
        g.g.position.set(g.x, g.y, g.z);
    }
    S.got = S.bags.filter(q => q.holder === 'me').length;
}
// Spektator rundy (Policja kontra złodzieje): złapany złodziej odpada do końca rundy i ogląda ją z kamery za plecami żywego gracza (core/spectate.js); w tym czasie zostaje w stanie BUSTED
// (nie biega, nie strzela, nie bierze toreb, policja go ignoruje), a gdy runda się skończy, wraca przez zwykły respawn
function specCandidates() {
    const out = [];
    for (const id in N.playersState) {
        const st = N.playersState[id]; if (id === N.myId() || !st || st.lvl !== 'scarygta' || !st.head || !Array.isArray(st.head.p) || !st.head.p.every(Number.isFinite)) continue;
        if (GM.isOut(S.gm, fromNet(id)) || (st.sp)) continue;
        const f = forwardFromQuat(st.head.q);
        out.push({ id: id, label: ((st.profile && st.profile.name) || 'Player') + (S.gm.roles[fromNet(id)] === 'cop' ? ' (cop)' : ''), x: +st.head.p[0] || 0, y: +st.head.p[1] || 0, z: +st.head.p[2] || 0, fx: f.fx, fz: f.fz });
    }
    return out;
}
function outHold() { S.busted = 5; if (!isSpectating()) { startSpectate(specCandidates); toast('You are OUT for this round. Watching the others.', '#ff9a6a'); } }
function respawn() {
    const p = playerBodyPos(), cops = S.sim.activeCops().map(c => ({ x: c.bot.x, z: c.bot.z })), best = WL.pickSafehouse(C.SAFEHOUSES, p, cops, S.killer, S.home ? S.home.spawn() : null) || C.SAFEHOUSES[0];   // najbliższa CZYSTA kryjówka, a gdy żadna nie jest, najdalsza od policji i zabójcy
    GU.revive(S.gunS.me, S.clock); S.killer = null;
    setPlayerPosition(best.x, 1.1, best.z); S.busted = -1; S.sim.resetCopsNear(p.x, p.z, 40); S.sim.resetCopsNear(best.x, best.z, 30); toast('You got away to safe house ' + best.id + '. Lie low.', '#9ad0ff');
}
let _bp = { x: 0, z: 0 }; const playerBodyPos = () => _bp;
// ---------- BROŃ (etap 3b): pistolet w prawej dłoni, strzał spustem (na komputerze lewy przycisk), chwyt wstrzymuje strzał; trafienia liczy host ----------
function buildFx() {
    const mk = () => { const l = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3(0, 0, -1)]), new THREE.LineBasicMaterial({ color: 0xffe0a0, transparent: true, opacity: 0.85 })); l.visible = false; l.frustumCulled = false; L.root.add(l); return { l, t: 0 }; };
    for (let i = 0; i < 8; i++) S.fx.push(mk());
}
function ensureGun() {
    if (S.gunMesh || !hands.R) return;
    const g = new THREE.Group(), metal = new THREE.MeshStandardMaterial({ color: 0x1a1a1e, metalness: 0.8, roughness: 0.35 }), wood = new THREE.MeshStandardMaterial({ color: 0x5a3a20, roughness: 0.7 });
    const parts = [[new THREE.BoxGeometry(0.04, 0.05, 0.18), metal, 0, 0.02, -0.08, 0], [new THREE.BoxGeometry(0.035, 0.09, 0.045), wood, 0, -0.03, 0, 0.25]];
    for (const [ge, ma, x, y, z, rx] of parts) { const m = new THREE.Mesh(ge, ma); m.position.set(x, y, z); m.rotation.x = rx; g.add(m); }
    const br = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, 0.08, 10), metal); br.rotation.x = Math.PI / 2; br.position.set(0, 0.03, -0.2); g.add(br);
    hands.R.add(g);
    const sg = new THREE.Group(), sgp = [[new THREE.BoxGeometry(0.045, 0.07, 0.22), metal, 0, 0.02, -0.12, 0], [new THREE.BoxGeometry(0.05, 0.05, 0.16), wood, 0, 0.0, -0.34, 0], [new THREE.BoxGeometry(0.04, 0.09, 0.26), wood, 0, -0.03, 0.1, 0.2]];
    for (const [ge, ma, x, y, z, rx] of sgp) { const m = new THREE.Mesh(ge, ma); m.position.set(x, y, z); m.rotation.x = rx; sg.add(m); }
    const sbr = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.6, 10), metal); sbr.rotation.x = Math.PI / 2; sbr.position.set(0, 0.035, -0.4); sg.add(sbr); sg.visible = false; hands.R.add(sg);
    const smg = new THREE.Group(), smgp = [[new THREE.BoxGeometry(0.045, 0.08, 0.26), metal, 0, 0.02, -0.1, 0], [new THREE.BoxGeometry(0.03, 0.14, 0.04), metal, 0, -0.08, -0.06, 0.1], [new THREE.BoxGeometry(0.035, 0.09, 0.045), wood, 0, -0.03, 0.02, 0.25]];
    for (const [ge, ma, x, y, z, rx] of smgp) { const m = new THREE.Mesh(ge, ma); m.position.set(x, y, z); m.rotation.x = rx; smg.add(m); } smg.visible = false; hands.R.add(smg);
    const rifle = new THREE.Group(), rfp = [[new THREE.BoxGeometry(0.05, 0.08, 0.3), metal, 0, 0.02, -0.14, 0], [new THREE.BoxGeometry(0.045, 0.06, 0.2), wood, 0, 0.0, 0.1, 0.1], [new THREE.BoxGeometry(0.03, 0.04, 0.1), metal, 0, 0.07, -0.1, 0]];
    for (const [ge, ma, x, y, z, rx] of rfp) { const m = new THREE.Mesh(ge, ma); m.position.set(x, y, z); m.rotation.x = rx; rifle.add(m); }
    const rbr = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.55, 10), metal); rbr.rotation.x = Math.PI / 2; rbr.position.set(0, 0.035, -0.5); rifle.add(rbr); rifle.visible = false; hands.R.add(rifle);
    S.gunMesh = { g, sg, smg, rifle, geos: parts.map(q => q[0]).concat([br.geometry]).concat(sgp.map(q => q[0])).concat([sbr.geometry]).concat(smgp.map(q => q[0])).concat(rfp.map(q => q[0])).concat([rbr.geometry]), mats: [metal, wood] };
}
const nameOf = (id) => id === 'me' ? safeName(SAVE.profile.name || 'You') : safeName(((N.playersState[id] || {}).profile || {}).name);
function drawTracer(o, e) {
    const f = S.fx.find(q => !q.l.visible) || S.fx[0], a = f.l.geometry.attributes.position; a.setXYZ(0, o[0], o[1], o[2]); a.setXYZ(1, e[0], e[1], e[2]); a.needsUpdate = true; f.l.visible = true; f.t = 0.07;
}
function fire(i) {
    if (!S || S.busted >= 0 || S.leaving || i !== 1 || !hands.R || gripDown(1) || (S.vehs && S.vehs.driving())) return;   // za kierownicą broń jest schowana (spust to gaz)
    const q = new THREE.Quaternion(); hands.R.getWorldQuaternion(q);
    const o = new THREE.Vector3(0, 0.03, -0.24).applyQuaternion(q).add(hands.R.position), d = new THREE.Vector3(0, 0, -1).applyQuaternion(q).normalize();
    camera.getWorldPosition(_p);
    const sh = GU.cleanShot({ o: [o.x, o.y, o.z], d: [d.x, d.y, d.z] }); if (!sh) return;
    const me = S.gunS.me, c = GU.shotCheck(me, sh, S.clock, { x: _p.x, y: _p.y, z: _p.z });
    if (!c.ok) { if (c.reason === 'empty') toast('Reloading...', '#ffd27a'); return; }
    SFX.shot(); buzz(1, c.weapon === 'shotgun' ? 0.95 : c.weapon === 'rifle' ? 0.8 : c.weapon === 'smg' ? 0.35 : 0.5, c.weapon === 'shotgun' ? 110 : c.weapon === 'rifle' ? 90 : c.weapon === 'smg' ? 25 : 40); S.flags.shot = true; drawTracer(sh.o, [sh.o[0] + sh.d[0] * 40, sh.o[1] + sh.d[1] * 40, sh.o[2] + sh.d[2] * 40]);
    if (isAuth()) hostShot('me', sh, true, c.weapon); else send({ k: 'shot', o: sh.o.map(v => +v.toFixed(3)), d: sh.d.map(v => +v.toFixed(4)) });
}
const headOf = (id) => { if (id === 'me') { camera.getWorldPosition(_p); return { x: _p.x, y: _p.y, z: _p.z }; } const g = guestOf(id); return g ? g.head : null; };
function hostShot(id, sh, checked, wId) {
    const head = headOf(id); if (!head) return;
    const st = S.gunS[id] || (S.gunS[id] = GU.newShooter());
    let wn = wId;
    if (!checked) { const c = GU.shotCheck(st, sh, S.clock, head); if (!c.ok) return; wn = c.weapon; }   // broń decyduje HOST (st.weapon): wiadomość strzału nie niesie broni, więc zgłoszonej przez klienta nie ma jak podrobić
    const wp = GU.WEAPONS[wn] || GU.WEAPONS.pistol;
    if ((S.bustUntil[id] || 0) > S.clock || (id === 'me' && S.busted >= 0)) return;
    S.sim.addEvent('shot', head.x, head.z); S.sim.addHeat(id, WL.eventHeat('shot'), 'shot');   // hałas i ciepło RAZ na spust, nie na pocisk
    const targets = [];
    {
        const fr = GU.friendlyFire(S.mode);
        const mine = { id: 'me', kind: 'player', head: headOf('me'), ignore: S.busted >= 0 || S.clock < S.gunS.me.protectUntil || S.clock < S.gunS.me.deadUntil }; if (GM.canHurt(S.gm, id, 'me', fr)) targets.push(mine);
        for (const g of remotes()) { const gs = S.gunS[g.id] || (S.gunS[g.id] = GU.newShooter()); if (GM.canHurt(S.gm, id, g.id, fr)) targets.push({ id: g.id, kind: 'player', head: g.head, ignore: (S.bustUntil[g.id] || 0) > S.clock || S.clock < gs.protectUntil || S.clock < gs.deadUntil }); }
    }
    S.sim.cops.forEach((c, k) => { if (c.active) targets.push({ id: 'c' + k, kind: 'cop', pos: { x: c.bot.x, z: c.bot.z } }); });
    for (const m of S.mon.list) if (m.kind !== 'stalker' && m.st !== 'dead') targets.push({ id: 'm:' + m.id, kind: 'boss', hit: (o2, d2) => MN.bossHit(o2, d2, m) });   // bossowie to cele z własnym walcem trafień
    for (const gt of S.gangs.targets()) targets.push(gt);   // gangsterzy (HP 60) są celami jak policjanci
    const dirs = wp.pellets > 1 ? GU.pelletDirs(sh.d, wp.pellets, wp.spread, Math.floor(S.clock * 1000) + (S.pelletSeq = (S.pelletSeq || 0) + 1)) : [sh.d];
    const yawShot = Math.atan2(sh.d[0], sh.d[2]);   // ciało pada w kierunku strzału (od strzelca)
    const acc = [], ends = []; let carDone = false;
    for (const d of dirs) {   // każdy pocisk osobno do celu, ale obrażenia sumuje się PER CEL (jedno `hurt`, jeden znacznik trafienia, jeden BUST i jedna linia dziennika)
        const res0 = GU.resolveShot(sh.o, d, targets, S.boxes, id);
        let carHit = null; { const ch = CD.cruiserRay(sh.o, d, cruisers(), CCl.CC.HALF, GU.GUN.RANGE); if (ch && (!res0 || ch.t < res0.t) && !AI2.lineBlocked(sh.o, ch.e, S.boxes)) carHit = ch; }   // radiowóz bliżej niż inny cel i niezasłonięty budynkiem
        const res = carHit ? null : res0;
        ends.push(carHit ? carHit.e : res ? res.e : [sh.o[0] + d[0] * 40, sh.o[1] + d[1] * 40, sh.o[2] + d[2] * 40]);
        if (carHit) {   // strzał w radiowóz: traci zdrowie (taranować się go nie da); strzelba najwyżej jedno trafienie na spust, inaczej sześć pocisków kasowałoby radiowozy
            const cr = carDone ? null : S.ccF.cars.find(q => q.id === carHit.id); carDone = true;
            if (cr) { const was = cr.hp; cr.hp = CD.takeDamage(was, CD.shotDamage()); if (id === 'me') S.hitMark = { t: DL.DMG.HIT_SHOW, text: cr.hp <= 0 ? 'CAR DISABLED' : 'HIT CAR' }; if (was > 0 && cr.hp <= 0) toast('Police car disabled!', '#7fff90'); }
        } else if (res) {
            let a = acc.find(q => q.res.id === res.id); if (!a) { a = { res: res, dmg: 0, head: false, end: res.e }; acc.push(a); }
            a.dmg += GU.damageFor(wp, res.zone, res.t); a.head = a.head || (wp.id !== 'shotgun' && res.zone === 'head');
        }
        pedShot(sh.o, ends[ends.length - 1]);   // host i solo widzą każdy strzał tu (własnego `fx` nie dostają)
    }
    let kill = false, body = null, landed = false, shown = null;
    for (const a of acc) {
        const res = a.res, zone = a.head ? 'head' : 'body';
        if (a.dmg <= 0) continue;   // pociski strzelby spoza zasięgu nic nie robią
        let k = false, bd = null, l = false;
        if (res.kind === 'boss') { const br = monShot(res.id.slice(2), a.dmg, id); l = !!br; k = !!(br && br.killed); }
        else if (res.kind === 'cop') {
            const c = S.sim.cops[+res.id.slice(1)]; c.hp = (c.hp === undefined ? GU.GUN.COP_HP : c.hp) - a.dmg; l = true;
            if (c.hp <= 0) { k = true; bd = [+c.bot.x.toFixed(2), +c.bot.z.toFixed(2), +yawShot.toFixed(2)]; S.corp.spawn(res.id, c.bot.x, c.bot.z, { kind: 'cop', yaw: yawShot }); bountyCop(id); S.sim.despawn(c); S.sim.addHeat(id, WL.eventHeat('kill'), 'kill'); }
        } else if (res.kind === 'gang') {
            l = true; k = gangShot(id, res, a.dmg, yawShot);
        } else {
            const vs = S.gunS[res.id] || (S.gunS[res.id] = GU.newShooter()), r = GU.hurt(vs, a.dmg, S.clock);
            if (!r.ignored) {
                l = true;
                if (res.id === 'me') { S.hurtT = 0.45; buzz('both', 0.7, 120); S.killer = { x: head.x, z: head.z }; }
                if (r.dead) {
                    k = true; S.sim.addHeat(id, WL.eventHeat('kill'), 'kill'); bountyKill(id, res.id);
                    const line = GU.feedLine(nameOf(id), nameOf(res.id), zone === 'head'); pushFeed(line); send({ k: 'feed', t: line });
                    const hv = headOf(res.id), px = hv ? hv.x : 0, pz = hv ? hv.z : 0, py = hv ? GN.bodyY(hv.y) : 0;
                    if (res.id === 'me') bust({ reason: 'shot', x: px, z: pz, y: py, yaw: yawShot }); else hostBust({ id: res.id, reason: 'shot', x: px, z: pz, yaw: yawShot });
                }
            }
        }
        if (l && !shown) { shown = { res: res, zone: zone, dmg: a.dmg, end: a.end }; kill = k; body = bd; landed = true; }
    }
    if (id === 'me' && landed) S.hitMark = { t: DL.DMG.HIT_SHOW, text: DL.hitText(shown.zone, shown.dmg, kill) };   // znacznik trafienia u strzelca: HIT 25% / HEADSHOT 50% / KILL (strzelba: suma pocisków)
    const o2 = sh.o.map(v => +v.toFixed(2)), fxEnd = shown ? shown.end : ends[0];
    send({ k: 'fx', s: toNet(id), o: o2, e: fxEnd.map(v => +v.toFixed(2)), h: shown && shown.res.kind === 'player' ? toNet(shown.res.id) : null, z: shown && shown.zone === 'head' ? 'h' : 'b', kill, c: shown && shown.res.kind === 'cop' ? 1 : 0, cb: body, p: shown ? Math.min(100, shown.dmg) : 0 });
    for (const e of ends.slice(1)) send({ k: 'fx', s: toNet(id), o: o2, e: e.map(v => +v.toFixed(2)), h: null, z: 'b', kill: false, c: 0, cb: null });   // reszta pocisków strzelby to same ślady
    if (id !== 'me' || dirs.length > 1) { for (const e of (id !== 'me' ? ends : ends.slice(1))) drawTracer(sh.o, e); }
    if (id !== 'me') { camera.getWorldPosition(_p); if (Math.hypot(_p.x - sh.o[0], _p.z - sh.o[2]) < 45) SFX.shot(); }
}
// ---------- RADIOWOZY (core/copcarlogic.js, core/gtacopcarfx.js): host (albo solo) liczy jazdę po grafie ulic i przyszpilenie auta gracza, goście rysują migawkę `pc` ----------
const cruisers = () => !S || !S.ccF ? [] : (isAuth() ? S.ccF.cars : S.ccSnap);
// Źródła dymu: dymiące auta graczy (własne i cudze) i radiowozy z migawki albo hosta
function smokeList() { if (!S || !S.vehs) return []; const out = S.vehs.smokeSources(); for (const c of cruisers()) if (CD.smoking(c.hp)) out.push({ x: c.x + Math.sin(c.yaw) * 1.4, z: c.z + Math.cos(c.yaw) * 1.4, level: CD.smokeLevel(c.hp) }); return out; }
// Patrolowe pickupy tylko dla policji: gdy runda się skończyła albo rola się zmieniła, kierowca i pasażerowie nie-policjanci tracą auto (host)
function policeCarGuard() {
    for (const c of S.vehs.cars) {
        if (!VL.isPolice(c.id) || !c.free) continue;
        if (c.free.driver && roleOf(c.free.driver) !== 'cop') { const d = c.free.driver; if (d === 'me') S.vehs.endFree(); S.vehs.releaseDriver(d); }
        for (let k = 0; k < c.free.pass.length; k++) { const p = c.free.pass[k]; if (p && roleOf(p) !== 'cop') S.vehs.removePass(p); }
    }
}
// ---------- POTWORY ULICZNE I BOSSOWIE (core/gtamonsters.js, core/gtamonsterfx.js): host albo solo liczy Stalkera, The Collector i Warden of the Pier z własnego widoku głów, goście dostają migawkę `mn` ----------
const _mq = new THREE.Quaternion(), _mv = new THREE.Vector3();
const monFree = (x, z, r) => MN.pointFree(S.boxes, x, z, r);
function facingOf(id) {   // kierunek patrzenia gracza w poziomie (stalker staje, gdy ktoś na niego patrzy)
    if (id === 'me') { camera.getWorldDirection(_mv); return { fx: _mv.x, fz: _mv.z }; }
    const a = N.remoteAvatars && N.remoteAvatars[id]; if (!a || !a.head) return {};
    a.head.getWorldQuaternion(_mq); _mv.set(0, 0, -1).applyQuaternion(_mq); return { fx: _mv.x, fz: _mv.z };
}
function monLights() {   // źródła światła, przed którymi Stalker ucieka: radiowozy, reflektor helikoptera, latarki policji
    const out = []; for (const c of cruisers()) if (c.hp === undefined || c.hp > 0) out.push({ x: c.x, z: c.z, r: 16 });
    if (S.heli && S.heli.mode !== 'away' && S.heli.mode !== 'leave') out.push({ x: S.heli.lx, z: S.heli.lz, r: 9 });
    for (const c of S.sim.activeCops()) out.push({ x: c.bot.x, z: c.bot.z, r: 7 });
    return out;
}
// ----- listy gończe (core/gtabounty.js): nagroda rośnie przy gwiazdkach i zabitych policjantach, od HUNT_AT wychodzi łowca; tylko host albo solo, poza Easy (CO-OP) -----
function bountyTick(dt, players) {
    if (S.mode === 'coop') { S.bty = {}; return; }
    S.bty = BT.bountyStep(S.bty, dt, players.map(p => ({ id: p.id, stars: p.busted ? 0 : S.sim.starsOf(p.id) })));
}
// Okrąg poszukiwań (core/gtasearch.js): host albo solo, z własnego widoku graczy; wyjście z okręgu i 5 s bez wzroku policji zeruje ciepło (w CO-OP ciepło jest wspólne, więc okręgu nie ma)
function searchTick(dt, players) {
    if (S.mode === 'coop') { S.search = {}; return; }
    let lostAny = false;
    for (const p of players) {
        if (p.busted) { S.search[p.id] = SR.newSearch(); continue; }
        const lp = S.searchPos[p.id]; S.searchPos[p.id] = { x: p.x, z: p.z }; if (lp && Math.hypot(p.x - lp.x, p.z - lp.z) > 60) S.search[p.id] = SR.newSearch();   // teleport albo odrodzenie (skok o ponad 60 m w klatce): stary okrąg nie ma już sensu
        const r = SR.searchStep(S.search[p.id] || SR.newSearch(), dt, { stars: S.sim.starsOf(p.id), seen: S.sim.heatOf(p.id).seenT < 0.25, x: p.x, z: p.z });
        S.search[p.id] = r.s;
        if (r.lost) { S.sim.heats[p.id] = WL.newHeat(); lostAny = true; if (p.id === 'me') toast('You lost them. The search is over.', '#7fff90'); }
    }
    if (lostAny && !players.some(p => S.sim.starsOf(p.id) > 0)) S.sim.calmCops();   // policja wraca do patrolu tylko, gdy nikt inny nie jest już ścigany
}
// Paliwo (core/gtafuel.js): lokalne u kierowcy; pusty bak tylko zwalnia auto (limit prędkości), tankowanie na stacji (stanie 3 s przy budynku) kosztuje Bucks GTA
// Pora dnia (core/gtadaylogic.js): czysto wizualna; jedyny punkt nakładania: kolor mgły i tła oraz mnożnik gęstości mgły (po S.esc). `lighting.hemi` zostaje w spokoju (błysk burzy zapamiętuje jego bazę).
function dayTick(dt) {
    const d = S.day;
    if (!d.base) d.base = { fog: scene.fog ? scene.fog.color.getHex() : null, sky: scene.background && scene.background.isColor ? scene.background.getHex() : null };   // bazowe kolory po applyArt (pierwsza klatka)
    d.t = DAYL.advance(d.t, dt); d.k = DAYL.dayEase(d.k, DAYL.dayTarget(d.t, { blackout: S.nightPh === 'blackout', off: mutatorActive() }), dt);
    if (d.base.fog !== null) scene.fog.color.setHex(DAYL.fogColor(d.base.fog, d.k));
    if (d.base.sky !== null) scene.background.setHex(DAYL.skyColor(d.base.sky, d.k));
    DREAD.fogMul *= DAYL.fogFactor(d.k);
    S.sim.envSight = mutatorActive() ? 1 : DAYL.sightFor(d.k, !!S.wx && S.wx.state === 'storm');   // pora dnia i burza zmieniają wzrok policji (liczy host; u gościa policja i tak jest lalką)
}
// Kolczatki (core/gtaspikes.js): host kładzie pasy PRZED liderem (kierunek z jego ruchu między krokami, wygładzony), kierowca trafiony lokalnie ma niższy limit prędkości przez `vmul`
function spikeDir(lead, dt) {
    const sp = S.spk, pv = sp.prev; sp.prev = lead ? { x: lead.x, z: lead.z } : null;
    if (!lead || !pv || dt <= 0) { sp.dir = null; return null; }
    const mx = lead.x - pv.x, mz = lead.z - pv.z, d = Math.hypot(mx, mz), v = d / Math.max(dt, 1e-3);
    if (v < SK.SP.MIN_SPEED || v > 40) return sp.dir;   // stoi albo przeskok (odrodzenie): zostaje ostatni kierunek
    const old = sp.dir || { x: mx / d, z: mz / d }, nx = old.x * 0.9 + mx / d * 0.1, nz = old.z * 0.9 + mz / d * 0.1, l = Math.hypot(nx, nz) || 1;
    sp.dir = { x: nx / l, z: nz / l }; return sp.dir;
}
function spikeTick(dt) {
    if (!S.vehs) return;
    const dc = S.vehs.driveCar && S.vehs.driveCar(), r = SK.hitStep(S.spk.loc, dt, dc, S.spk.st.nodes, S.clock); S.spk.loc = r.local;
    if (r.hit >= 0) { toast('Spike strip! Tires shredded: slow down and recover.', '#ff6a6a'); SFX.thud({ x: dc.x, y: 0.3, z: dc.z }); }
}
function fuelTick(dt) {
    if (!S.vehs) return;
    for (const id of Object.keys(S.fuel)) if (!S.vehs.isFree(id)) { delete S.fuel[id]; delete S.fuelLow[id]; }   // auto wróciło na parking: bak znów pełny
    const dc = S.vehs.driveCar && S.vehs.driveCar();
    if (!dc) { S.refill = FU.newRefill(); return; }
    let f = FU.fuelStep(S.fuel[dc.id], dt, dc.v);
    const st = FU.stationNear(S.buildings, dc.x, dc.z), r = FU.refillStep(S.refill, dt, { near: !!st, speed: dc.v, fuel: f, bucks: getBucks() }); S.refill = r.st;
    if (r.fill > 0 && spendBucks(r.cost)) { f = Math.min(FU.FUEL.MAX, f + r.fill); S.fuelLow[dc.id] = 0; toast('Refuelled +' + Math.round(r.fill) + '% for ' + r.cost + ' Bucks.', '#9aff60'); }
    else if (r.why === 'broke') toast('Not enough Bucks to refuel.', '#ff9a4a');
    S.fuel[dc.id] = f;
    const lvl = FU.isEmpty(f) ? 2 : FU.isLow(f) ? 1 : 0;
    if (lvl > (S.fuelLow[dc.id] || 0)) toast(lvl === 2 ? 'Out of fuel! The car crawls. Find a gas station (F on the phone).' : 'Low fuel. Gas stations are marked F on the phone.', lvl === 2 ? '#ff4a4a' : '#ffb030');
    S.fuelLow[dc.id] = lvl;
    if (st && f < FU.FUEL.MAX - FU.FUEL.MIN_BUY) hintState('fuel', 'Stop beside the pumps for ' + FU.FUEL.REFILL_T + ' s to refuel (' + FU.FUEL.COST + ' Bucks per %)', 'Stop beside the pumps for ' + FU.FUEL.REFILL_T + ' s to refuel (' + FU.FUEL.COST + ' Bucks per %)', 2);
    else if (FU.isLow(f)) hintState('fuel', 'Low fuel: stop at a gas station (F on the phone)', 'Low fuel: stop at a gas station (F on the phone)', 1);
}
// Sklep z ubraniami (core/gtaoutfit.js): 3 s bezruchu w sklepie, 300 Bucks GTA, 120 s słabszego wzroku policji i (gdy nikt cię nie widzi) jedna gwiazdka mniej. Efekt rozgrywki, nie zmiana wyglądu w profilu.
function outfitTick(dt, p, speed) {
    const shop = OF.nearShop(S.shops, p.x, p.z), h = S.sim.heatOf('me');
    const r = OF.outfitStep(S.out, dt, { near: !!shop, y: p.y, speed: riderOf('me') ? 9 : speed, seenT: h.seenT, stars: S.sim.starsOf('me'), bucks: getBucks(), busted: S.busted >= 0 });
    S.out = r.st;
    if (r.event === 'seen') toast('Not now: someone is watching you.', '#ffb030');
    else if (r.event === 'broke') toast('A new look costs ' + OF.OUTFIT.COST + ' Bucks.', '#ff9a4a');
    else if (r.event === 'buy') {
        if (!spendBucks(r.cost)) { S.out.left = 0; S.out.cd = 0; return; }
        toast('New look! Cops see you less for ' + OF.OUTFIT.FOR + ' s' + (r.dropStar ? ' and one star is gone.' : '.'), '#9ad0ff'); buzz('both', 0.3, 90);
        if (isAuth()) { S.outUntil.me = S.clock + OF.OUTFIT.FOR; if (r.dropStar) S.sim.heats.me = OF.dropStar(S.sim.heatOf('me')); } else send({ k: 'ev', kind: 'outfit' });
    }
}
// Prace dorywcze (core/gtajobs.js): lokalne, z własnego auta kierowcy; wypłata w Bucks GTA z dobowym limitem, zero z mutatorem i w rundzie trybu
const jobsAllowed = () => !mutatorActive() && !(S.gm && S.gm.phase === 'run');
function startJob(type) {
    if (S.job || !JB.isJob(type) || S.busted >= 0 || !jobsAllowed()) return false;
    camera.getWorldPosition(_p); const pts = JB.pickPoints(S.sim.graph.nodes, { x: _p.x, z: _p.z }, type);
    if (!pts) { toast('No work right now.', '#ff9a4a'); return false; }
    S.job = JB.newJob(type, pts.a, pts.b); const J = JB.JOBS[type];
    toast(J.name + ': ' + J.load + '. You need a ' + J.kinds[0].toUpperCase() + ' (marked J on the phone).', '#ffd27a'); return true;
}
function jobTick(dt) {
    if (!S.job) return;
    if (S.busted >= 0 || !jobsAllowed()) { S.job = null; return; }
    const dc = S.vehs && S.vehs.driveCar && S.vehs.driveCar(); camera.getWorldPosition(_p);
    const r = JB.jobStep(S.job, dt, { x: dc ? dc.x : _p.x, z: dc ? dc.z : _p.z, v: dc ? dc.v : 0, kind: dc ? VL.kindOf(dc.id) : '', carId: dc ? dc.id : null, driving: !!dc });
    const was = S.job; S.job = r.job;
    if (r.event === 'loaded') toast(JB.JOBS[was.type].drop + ' (' + was.limit + ' s).', '#9aff60');
    else if (r.event === 'fail') { S.job = null; toast(r.why === 'left' ? 'You left the job. It is over.' : 'Too late. The job is over.', '#ff9a4a'); }
    else if (r.event === 'done') {
        S.job = null; const f = JB.finishJob(getGta().jobs, r.job, dailyDate()); setGta(Object.assign({}, getGta(), { jobs: f.save })); earnBucks(f.pay);
        toast(JB.JOBS[was.type].name + ' done! +' + f.pay + ' Bucks' + (f.capped ? ' (daily job limit reached)' : '') + '.', '#7fff90'); SFX.bell && SFX.bell();
    } else if (r.job.need) hintState('job', 'You need a ' + JB.JOBS[was.type].kinds[0].toUpperCase() + ' to do this job', 'You need a ' + JB.JOBS[was.type].kinds[0].toUpperCase() + ' to do this job', 1);
}
// Kontakty w telefonie (core/gtacontacts.js): w spokojnej chwili dzwoni kontakt ze zleceniem; ACCEPT / DECLINE na panelu (laser albo celownik) albo klawisze Y / N. Panel stoi w świecie przed graczem.
function buildCallPanel() {
    S.callT = new Terminal((t) => {
        t.background(); const o = S.calls.open, c = o ? CN.contactById(o.id) : null;
        if (!c) { t.scanlines(); return; }
        const j = JB.JOBS[c.job];
        t.header('INCOMING CALL', Math.ceil(o.left) + ' s', o.left < 4 ? BAD_COL : AMBER_DIM);
        t.text(c.name, 512, 120, 44, GOLD, 'center', true);
        wrapText(c.line, 52).forEach((ln, i) => t.text(ln, 512, 168 + i * 30, 24, AMBER, 'center'));
        t.text('Job: ' + j.name + ' (needs a ' + j.kinds[0].toUpperCase() + '). Pay grows with distance.', 512, 244, 20, AMBER_DIM, 'center');
        t.bar(112, 262, 800, 20, CN.ringFraction(S.calls), o.left < 4 ? BAD_COL : OK_COL);
        t.btn('yes', 112, 300, 380, 90, 'ACCEPT', () => answerCall(true), { tone: 'ok', size: 38 });
        t.btn('no', 532, 300, 380, 90, 'DECLINE', () => answerCall(false), { tone: 'bad', size: 38 });
        t.text('Keys: Y accept, N decline. Declining gives you a pause before the next call.', 512, 420, 18, AMBER_DIM, 'center');
        t.scanlines();
    }, 1024, 450);
    S.callMesh = S.callT.createMesh(0.8, 0.35); S.callMesh.renderOrder = 60;
    S.callKey = (e) => { if (!S || !CN.isRinging(S.calls)) return; if (e.key === 'y' || e.key === 'Y') answerCall(true); else if (e.key === 'n' || e.key === 'N') answerCall(false); };
    window.addEventListener('keydown', S.callKey);
}
function showCall(c) {
    camera.getWorldPosition(_p); camera.getWorldDirection(_d); _d.y = 0; if (_d.lengthSq() < 0.01) _d.set(0, 0, -1); _d.normalize();
    S.callMesh.position.copy(_p).addScaledVector(_d, 0.95); S.callMesh.position.y = _p.y - 0.1; S.callMesh.lookAt(_p.x, S.callMesh.position.y, _p.z);
    L.root.add(S.callMesh); S.callT.dirty = true; S.callBeep = 0; toast(c.name + ' is calling.', '#9ad0ff');
}
function hideCall() { if (S.callMesh) L.root.remove(S.callMesh); }
function answerCall(accept) {
    if (!CN.isRinging(S.calls)) return;
    const r = CN.answerCall(S.calls, accept); S.calls = r.st; hideCall();
    if (r.contact) startJob(r.contact.job); else toast('You declined the call.', '#8a93a6');
}
function callTick(dt) {
    if (!S.callT) return;
    const r = CN.callStep(S.calls, dt, { busy: !!S.job || S.busted >= 0 || !jobsAllowed(), stars: S.sim.starsOf('me') }); S.calls = r.st;
    if (r.call) showCall(r.call);
    if (r.ended === 'missed') { hideCall(); toast('Missed call.', '#8a93a6'); }
    if (CN.isRinging(S.calls)) { S.callT.dirty = true; S.callBeep -= dt; if (S.callBeep <= 0) { S.callBeep = 1.6; SFX.beep && SFX.beep(880, 0.12, 0.05); } hintState('call', 'Incoming call: ACCEPT or DECLINE on the panel', 'Incoming call: press Y to accept or N to decline', 3); }
}
function bountyCop(id) { if (S.mode !== 'coop') S.bty = BT.addBounty(S.bty, id, BT.BOUNTY.KILL_COP); }
// Zabicie gracza z nagrodą: host wie, kto kogo zabił, a wypłata jest LOKALNA u zabójcy (jak nagroda za bossa); wołane przed zerowaniem nagrody ofiary
function bountyKill(killer, victim) {
    const amt = BT.amtOf(S.bty, victim); if (S.mode === 'coop' || !(amt >= BT.BOUNTY.CLAIM_MIN) || killer === victim) return;
    if (killer === 'me') bountyPay(amt, nameOf(victim)); else send({ k: 'bty', to: toNet(killer), a: amt, v: nameOf(victim) });
}
function bountyPay(amt, vname) {
    if (mutatorActive() || (S.gm && S.gm.phase === 'run') || S.mode === 'coop') { toast('Bounty on ' + vname + ' (no payout in this mode)', '#9ad0ff'); return; }
    const g = getGta(), r = BT.claim({ killer: 'me', victim: vname || 'x', amt: amt, ffa: true, now: S.clock, today: dailyDate(), save: g.bounty, ledger: S.btyLedger });
    if (!r.paid) { toast('Bounty on ' + vname + ': ' + (r.why === 'cooldown' ? 'same target again too soon' : r.why === 'cap' ? 'daily bounty limit reached' : 'no payout'), '#9ad0ff'); return; }
    setGta(Object.assign({}, g, { bounty: r.save })); S.btyLedger = r.ledger; earnBucks(r.bucks); toast('BOUNTY COLLECTED! +' + r.bucks + ' Bucks', '#7fff90'); SFX.bell && SFX.bell();
}
// Łowca nagród: reżyser w czystym gtabounty.js (kiedy wyjść, kiedy zrezygnować); spawn przez kolejkę potworów
function hunterTick(dt) {
    const M = S.mon; if (S.mode === 'coop') { M.list = M.list.filter(m => m.kind !== 'hunter'); return; }
    const has = M.list.some(m => m.kind === 'hunter') || M.pend.includes('hunter'), r = BT.hunterStep(M.h, dt, { wanted: BT.wanted(S.bty), has: has, targetAmt: BT.amtOf(S.bty, M.hTarget) });
    M.h = r.st;
    if (r.spawn) { M.hTarget = r.target; M.pend.push('hunter'); }
    if (r.despawn) { M.list = M.list.filter(m => m.kind !== 'hunter'); M.pend = M.pend.filter(k => k !== 'hunter'); toast('The bounty hunter lost your trail.', '#9ad0ff'); }
}
// Droga łowcy po grafie ulic (jak policja), przeliczana co sekundę; ostatnie 16 m idzie prosto (bossStep)
function hunterNav(b, t) {
    const H = S.hnav;
    if (S.clock - H.t > 1) {
        H.t = S.clock; const g = S.sg || (S.sg = AI2.streetGraph()), path = AI2.findPath(g, AI2.nearestNode(g, b.x, b.z), AI2.nearestNode(g, t.x, t.z)), n = path && path.length ? g.nodes[path[Math.min(1, path.length - 1)]] : null;
        H.x = n ? n.x : t.x; H.z = n ? n.z : t.z;
    }
    return { x: H.x, z: H.z };
}
function spawnMon(kind, players) {
    const live = players.filter(p => !p.busted); if (!live.length) return false;
    const M = S.mon;
    if (kind === 'warden') { const w = MN.wardenSpot(), b = MN.newBoss('warden', w.x, w.z, ++M.d.serial); b.yaw = 0; M.list.push(b); return true; }
    const t = (kind === 'hunter' && live.find(q => q.id === M.hTarget)) || live[Math.floor(Math.random() * live.length)], P = MN.paramOf(kind), f = facingOf(t.id);
    const spot = MN.pickSpot(t, Math.random, (x, z) => monFree(x, z, kind === 'collector' ? 1.4 : kind === 'hunter' ? 0.9 : 0.6), P.spawn[0], P.spawn[1], f.fx !== undefined ? { x: f.fx, z: f.fz } : null);
    if (!spot) return false;
    const n = ++M.d.serial; M.list.push(kind === 'stalker' ? MN.newStalker(spot.x, spot.z, n) : MN.newBoss(kind, spot.x, spot.z, n)); return true;
}
function monTick(dt, players) {
    const M = S.mon; if (!M) return;
    hunterTick(dt);
    M.solvedT -= dt; if (M.solvedT <= 0) { M.solvedT = 3; M.solved = getGta().mystery.clues.includes('case'); }
    const has = {}; for (const m of M.list) has[m.kind] = true;
    const r = MN.directorStep(M.d, { phase: S.nightPh, has: has, clock: S.clock, caseSolved: M.solved }); const ser = M.d.serial; M.d = r.d; M.d.serial = ser;
    for (const k of r.spawn) M.pend.push(k);
    M.pendT -= dt; if (M.pend.length && M.pendT <= 0) { if (spawnMon(M.pend[0], players)) M.pend.shift(); else M.pendT = 0.5; }
    if (!M.list.length) return;
    const ppl = players.map(p => Object.assign({}, p, facingOf(p.id))), lights = monLights(), next = [];
    for (const m of M.list) {
        let res;
        if (m.kind === 'stalker') {
            const f = MN.stalkerStep(m, dt, ppl, { free: (x, z) => monFree(x, z, 0.6), lights: lights, phase: S.nightPh, blocked: (p, st) => AI2.lineBlocked([p.x, (p.y || 1) + 0.6, p.z], [st.x, 1.4, st.z], S.boxes) });
            res = { b: f.s, hits: f.hits, events: f.events };
        } else res = MN.bossStep(m, dt, ppl, { free: monFree, target: M.hTarget, nav: hunterNav });
        for (const h of res.hits) monHit(h, m);
        if (res.b) next.push(res.b);
    }
    M.list = next;
}
// Trafienie potwora w gracza: zwykłe obrażenia procentowe (powód `shot`), jumpscare u Collectora; ochrona po odrodzeniu działa jak zawsze
function monHit(h, m) {
    const vs = S.gunS[h.victim] || (S.gunS[h.victim] = GU.newShooter()), r = GU.hurt(vs, h.pct, S.clock); if (r.ignored) return;
    if (h.victim === 'me') { S.hurtT = 0.45; buzz('both', 0.9, 160); S.killer = { x: m.x, z: m.z }; if (h.jump) S.scare.trigger(); }
    if (r.dead) {
        const line = nameOf(h.victim) + ' was caught by ' + MN.MON.NAMES[h.kind]; pushFeed(line); send({ k: 'feed', t: line });
        const hv = headOf(h.victim), px = hv ? hv.x : 0, pz = hv ? hv.z : 0, py = hv ? GN.bodyY(hv.y) : 0;
        if (h.victim === 'me') bust({ reason: 'shot', x: px, z: pz, y: py, yaw: m.yaw }); else hostBust({ id: h.victim, reason: 'shot', x: px, z: pz, yaw: m.yaw });
    } else vs.protectUntil = Math.max(vs.protectUntil, S.clock + 1.2);   // chwila ochrony, żeby dwa potwory nie zdjęły dwóch trafień naraz
    send({ k: 'hit', v: toNet(h.victim), by: 'mon', p: h.pct, kill: r.dead, cb: null, j: h.jump ? 1 : 0 });
}
// Strzał w bossa (host): obrażenia, a po zabiciu alarm (ciepło) u strzelca; poza tym potwory nie ruszają ciepła
function monShot(mid, dmg, shooter) {
    const i = S.mon.list.findIndex(m => m.id === mid); if (i < 0) return null;
    const r = MN.bossDamage(S.mon.list[i], dmg); S.mon.list[i] = r.b;
    if (r.killed) S.sim.addHeat(shooter, WL.eventHeat('alarm'), 'kill');
    return r;
}
// Nagroda za bossa: lokalna u każdego, kto był w pobliżu (150 m), raz na dobę na bossa, nigdy z mutatorem ani w rundzie trybu
function monReward(v) {
    const key = v.id + '#' + v.n; if (S.monPaid.has(key)) return; S.monPaid.add(key);
    const name = MN.MON.NAMES[v.id]; camera.getWorldPosition(_p); if (Math.hypot(_p.x - v.x, _p.z - v.z) > 150) return;
    if (mutatorActive() || (S.gm && S.gm.phase === 'run')) { toast(name + ' defeated (no reward in this mode)', '#9ad0ff'); return; }
    const g = getGta(), r = MN.claimBoss(g.boss, v.id, dailyDate());
    if (!r.paid) { toast(name + ' defeated. Today\'s reward is already taken.', '#9ad0ff'); return; }
    setGta(Object.assign({}, g, { boss: r.save })); earnBucks(r.bucks); addBones(r.bones, name); if (r.ach) unlockAchievement(r.ach);
    toast(name + ' defeated! +' + r.bucks + ' Bucks, +' + r.bones + ' Bagabucks', '#7fff90'); SFX.bell && SFX.bell();
}
function monCue(id, st, x, z, prev) {
    const at = { x: x, y: id === 'stalker' ? 1.6 : 2.2, z: z };   // źródło dźwięku to obiekt { x, y, z } (outAt)
    if (st === 'tele') SFX.growl && SFX.growl(at); else if (st === 'rec' && prev === 'tele') SFX.thud && SFX.thud({ x: x, y: 0.3, z: z });
    else if (st === 'flee' && id === 'stalker') SFX.whisper && SFX.whisper(at); else if (st === 'dead') SFX.roar && SFX.roar(0.6, at);
}
function monFxTick(dt) {
    if (!S.monfx || !S.mon) return;
    camera.getWorldPosition(_p);
    for (const v of S.mon.list) {
        // Bestiariusz: potwór zostaje odkryty, gdy naprawdę go spotkasz (stalker w 30 m, bossowie w 45 m); wynik pamiętany w S.monDisc, żeby nie czytać zapisu co klatkę
        const bid = GTA_BEAST[v.id]; S.monDisc = S.monDisc || new Set();
        if (bid && !S.monDisc.has(bid) && Math.hypot(_p.x - v.x, _p.z - v.z) < (v.id === 'stalker' ? 30 : 45)) { S.monDisc.add(bid); discoverBeast(bid); }
        const key = v.id + '#' + v.n;
        if (!S.monSeen.has(key)) { S.monSeen.add(key); if (v.id === 'collector') toast('Night boss: The Collector rises after the second horde. It hunts everyone. Shoot it, never turn your back.', '#ffb040'); else if (v.id === 'stalker') toast('The Stalker appears in the blackout. It only moves when you do not look at it.', '#c0a0ff'); else if (v.id === 'warden') toast('The Warden guards the pier. It only attacks near the pier.', '#40ffe0'); else if (v.id === 'hunter') toast('Your bounty is high, so a hunter was sent after you. Lose your stars or keep moving!', '#ff7a4a'); }
        if (v.st === 'dead' && v.id !== 'hunter') monReward(v);
    }
    S.monfx.update(S.mon.list, dt, S.clock);
}
function cruiserTick(dt, players, maxStars) {
    let lead = null, best = -1; for (const pl of players) { if (pl.busted) continue; const st = S.sim.starsOf(pl.id); if (st > best) { best = st; lead = pl; } }
    const fcar = (id) => S.vehs.freePoseOf(id), L2 = lead && best >= 1 ? { x: lead.x, z: lead.z, v: S.vehs.freeSpeedOf(lead.id), car: inCarNow(lead.id) } : null;
    const clear = (x1, z1, x2, z2) => !AI2.lineBlocked([x1, 1, z1], [x2, 1, z2], S.boxes);
    const cars = S.ccF.cars, others = S.vehs.cars.filter(c => c.free).map(c => ({ x: c.free.pose.x, z: c.free.pose.z, r: 1.2 }));
    const r = CCl.fleetStep(S.ccF, dt, { stars: maxStars, lead: L2, players: players.filter(q => !q.busted), clear, obstaclesFor: (c) => cars.filter(q => q !== c).map(q => ({ x: q.x, z: q.z, r: 1.2 })).concat(others) });
    if (r.spawned) { if (S.clock - (S.ccToast || -99) > 30) { S.ccToast = S.clock; toast('Police cars are closing in!', '#ff6a6a'); } }
    for (const u of r.unloads) { const n = S.sim.unloadCops(u.x, u.z, u.tx, u.tz, u.n); if (n) S.ccStat.unloads++; }
    const pp = []; for (const pl of players) { const fp = fcar(pl.id); if (!pl.busted && fp) pp.push({ id: pl.id, x: fp.x, z: fp.z, inCar: true, speed: Math.abs(fp.v) }); }
    for (const id of CCl.pinStep(S.ccPins, dt, cars, pp)) { const q = pp.find(z => z.id === id); S.ccStat.pins++; if (id === 'me') bust({ reason: 'cop', x: q.x, z: q.z }); else hostBust({ id: id, reason: 'cop', x: q.x, z: q.z }); }
    if (S.ccPins.me > 0.6 && S.clock - (S.pinToast || -9) > 3) { S.pinToast = S.clock; toast('Boxed in! Drive off now!', '#ff6a6a'); }
}
// ---------- POTRĄCANIE (core/runoverlogic.js): host (albo solo) liczy z pozy swobodnych aut i własnego widoku głów; ofiary nie są popychane ----------
const inCarNow = (id) => (!!S.fleet && S.fleet.some(c => c.occ === id)) || !!S.vehs.freeCarOf(id) || !!S.vehs.passCarOf(id);
function runOverTick(players) {
    const cars = [], prevs = S.roPrev || (S.roPrev = {}), cool = S.roCool || (S.roCool = {});
    for (const c of S.vehs.cars) {
        if (!c.free || !c.free.driver) { delete prevs[c.id]; continue; }
        const cur = { x: c.free.pose.x, z: c.free.pose.z, yaw: c.free.pose.yaw, v: c.free.pose.v || 0 }, prev = prevs[c.id] || cur; prevs[c.id] = cur;
        cars.push({ id: c.id, driver: c.free.driver, prev: prev, cur: cur, spec: c.spec });
    }
    if (!cars.length) return;
    const victims = [];
    for (const pl of players) {
        const hd = headOf(pl.id), gs = S.gunS[pl.id]; if (!hd) continue;
        victims.push({ id: pl.id, kind: 'player', x: hd.x, z: hd.z, y: hd.y, busy: inCarNow(pl.id), ignore: pl.busted || (gs && (S.clock < gs.protectUntil || S.clock < gs.deadUntil)) });
    }
    S.sim.cops.forEach((c, k) => { if (c.active) victims.push({ id: 'c' + k, kind: 'cop', x: c.bot.x, z: c.bot.z, y: 1.7 }); });
    const fr = GU.friendlyFire(S.mode);
    for (const h of RO.runOverStep(cool, { now: S.clock, cars: cars, victims: victims, canHurt: (a, b) => GM.canHurt(S.gm, a, b, fr) })) applyRunHit(h);
}
function applyRunHit(h) {
    if (h.kind === 'cop') {
        const c = S.sim.cops[+h.victim.slice(1)]; if (!c || !c.active) return;
        c.hp = (c.hp === undefined ? GU.GUN.COP_HP : c.hp) - h.dmg; let body = null;
        const kill = c.hp <= 0; if (kill) { body = [+c.bot.x.toFixed(2), +c.bot.z.toFixed(2), +h.yaw.toFixed(2)]; S.corp.spawn(h.victim, c.bot.x, c.bot.z, { kind: 'cop', yaw: h.yaw }); S.sim.despawn(c); S.sim.addHeat(h.by, WL.eventHeat('kill'), 'kill'); bountyCop(h.by); }
        if (h.by === 'me') S.hitMark = { t: DL.DMG.HIT_SHOW, text: DL.hitText('run', h.dmg, kill) };
        send({ k: 'hit', v: null, by: toNet(h.by), p: h.dmg, kill: kill, cb: body }); return;
    }
    const vs = S.gunS[h.victim] || (S.gunS[h.victim] = GU.newShooter()), r = GU.hurt(vs, h.dmg, S.clock); if (r.ignored) return;
    if (h.victim === 'me') { S.hurtT = 0.45; buzz('both', 0.7, 120); const hd = headOf(h.by); if (hd) S.killer = { x: hd.x, z: hd.z }; }
    if (r.dead) {
        S.sim.addHeat(h.by, WL.eventHeat('kill'), 'kill'); bountyKill(h.by, h.victim);
        const line = GU.feedLine(nameOf(h.by), nameOf(h.victim), false, 'run'); pushFeed(line); send({ k: 'feed', t: line });
        const hv = headOf(h.victim), px = hv ? hv.x : 0, pz = hv ? hv.z : 0, py = hv ? GN.bodyY(hv.y) : 0;
        if (h.victim === 'me') bust({ reason: 'shot', x: px, z: pz, y: py, yaw: h.yaw }); else hostBust({ id: h.victim, reason: 'shot', x: px, z: pz, yaw: h.yaw });
    }
    if (h.by === 'me') S.hitMark = { t: DL.DMG.HIT_SHOW, text: DL.hitText('run', h.dmg, r.dead) };
    send({ k: 'hit', v: toNet(h.victim), by: toNet(h.by), p: h.dmg, kill: r.dead, cb: null });
}
// Strzał w przechodniów (lokalnych): pierwszy na torze o -> e (przyciętym do budynków) pada i leży w kałuży; bez ciepła, nagrody i sieci, pocisk nie zatrzymuje się na nim
function pedShot(o, e) {
    if (!S || !S.life || !S.corp) return;
    const k = S.life.shoot(o, e, S.boxes); if (!k) return;
    S.corp.spawn('ped' + (S.pedN = (S.pedN || 0) + 1), k.x, k.z, { kind: 'ped', yaw: k.yaw });
}
function pushFeed(line) { S.feed.push({ t: S.clock, s: String(line).replace(/[^\w \-!]/g, '').slice(0, 40) }); if (S.feed.length > 3) S.feed.shift(); }
function giveBag(b, who) {
    if (b.got) return;
    b.got = true; b.holder = who; b.g.visible = false; S.sim.addHeat(who, WL.eventHeat('alarm'), 'heist'); S.sim.addEvent('alarm', b.x, b.z);   // alarm przy zabraniu torby
    S.got = S.bags.filter(q => q.holder === 'me').length;
    if (who === 'me') bagToast(b);
}
// Radio policyjne: komunikaty z radiologic.js jako napis w HUD i głos z formantów (ten sam syntezator co potwory), z trzaskiem na początku i końcu
const RADIO_VOICE = { f0: 150, formant: 1.0, rate: 9, breath: 0.45 }, DJ_VOICE = { f0: 105, formant: 0.82, rate: 6, breath: 0.6 };   // DJ: niższy, wolniejszy, bardziej szeptany
function radioTick(dt) {
    const fe = RD.fleetEvents(S.fleetEv, cruisers()), driven = S.vehs.cars.filter(q => VL.isPolice(q.id) && q.free && q.free.driver).map(q => q.id);
    const c = { stars: S.sim.starsOf('me'), heli: S.heli.mode !== 'away' && S.heli.mode !== 'leave', swat: S.flags.swat, shot: S.flags.shot, busted: S.flags.busted, block: S.flags.block, cruiser: fe.cruiser, down: fe.down, patrol: RD.patrolEvents(S.patrolEv, driven, roleOf('me') === 'cop') };
    S.flags.swat = S.flags.shot = S.flags.busted = S.flags.block = false;
    if (S.radioEnd > 0 && S.clock >= S.radioEnd) { S.radioEnd = 0; SFX.beep(1300, 0.04, 0.05); }
    const line = RD.radioStep(S.radio, dt, c);
    if (!line) {   // radio miejskie: DJ Hollow mówi tylko wtedy, gdy policja milczy i nic nie jest na ekranie (niższy priorytet)
        const busy = S.radioEnd > 0 || (S.radioText && S.clock < S.radioText.until) || S.radio.queue.length > 0, m = S.mystery ? S.mystery.info() : { n: 0, total: 6 };
        if (!busy && S.mis && S.mis.say.length) { const ml = S.mis.say.shift(); S.radioText = { t: ml, until: S.clock + RD.RADIO.SHOW }; SFX.beep(1100, 0.04, 0.05); const dur = SFX.speak(textToEvents(ml, DJ_VOICE), DJ_VOICE, undefined, 0.4); S.radioEnd = S.clock + (dur || 2) + 0.1; return; }   // linie misji: niższy priorytet niż policja, tak jak DJ
        const dj = DJM.djStep(S.dj, dt, { night: S.nightPh, storm: !!S.wx && S.wx.state === 'storm', phase: DAYL.phaseOf(S.day.t), stars: c.stars, caseOn: m.n > 0 && m.n < m.total, busy: busy, nick: sanitizeName(SAVE.profile.name || '') || 'friend' });
        S.dj = dj.st;
        if (dj.line) { S.radioText = { t: dj.line, until: S.clock + DJM.DJ.SHOW }; SFX.beep(900, 0.04, 0.05); const dur = SFX.speak(textToEvents(dj.line, DJ_VOICE), DJ_VOICE, undefined, 0.4); S.radioEnd = S.clock + (dur || 2) + 0.1; }
        return;
    }
    const nm = sanitizeName(SAVE.profile.name || ''), text = line.text.replace('{name}', nm || 'you'); S.radioText = { t: text, until: S.clock + RD.RADIO.SHOW }; SFX.beep(1700, 0.05, 0.06);
    const dur = SFX.speak(textToEvents(text, RADIO_VOICE), RADIO_VOICE, undefined, 0.45); S.radioEnd = S.clock + (dur || 1.5) + 0.1;
}
// Oświetlenie miasta: blackout (noc) i wyłączony prąd przy kasynie przyciemniają neony, latarnie i światła kwartałów
function applyLights() {
    const blackout = S.nightPh === 'blackout';
    if (S.lampMesh) S.lampMesh.visible = !blackout;
    for (const n of S.neonMeshes) n.m.visible = !(blackout || (S.powerOn && n.chunk === '2,0'));
    for (const n of S.nlights) n.l.intensity = n.base * (blackout ? 0.15 : (S.powerOn && n.chunk === '2,0' ? 0.1 : 1));
}
function powerZone(sec) {
    const p = X.powerSpot(); S.powerLeft = sec;
    S.sim.darkZones = sec > 0 ? [{ x: p.x, z: p.z, r: X.POWER.ZONE_R, mul: X.POWER.DARK_MUL }] : [];
}
// Noc (host albo solo): po 150 s blackout (40 s), potem horda dodatkowych policjantów-zombie (60 s); goście dostają fazę w migawce
function nightTick(dt) {
    if (isAuth()) {
        const r = X.nightStep(S.night, dt); S.night = r.st;
        if (r.event) setNight(S.night.ph, true);
        if (S.powerLeft > 0) { S.powerLeft -= dt; if (S.powerLeft <= 0) powerZone(0); }
    }
}
function setNight(ph, announce) {
    ph = X.cleanNight(ph); if (ph === S.nightPh) return; S.nightPh = ph;
    S.sim.globalSight = ph === 'blackout' ? X.NIGHT.SIGHT_MUL : 1; S.sim.extraCops = ph === 'horde' && isAuth() ? X.NIGHT.HORDE_COPS : 0;
    applyLights();
    if (announce !== false) { if (ph === 'blackout') toast('BLACKOUT! The whole city went dark.', '#ffe040'); else if (ph === 'horde') { toast('Midnight: the dead cops are coming!', '#ff3a3a'); SFX.roar && SFX.roar(0.5); } else toast('The night calms down.', '#9ad0ff'); }
}
// ----- tryby gry (core/gtamodes.js): host liczy role, punkty i zwycięzcę; panel przy spawnie wybiera tryb (tylko host albo solo) -----
const roleOf = (id) => S && S.gm && S.gm.phase === 'run' && S.gm.mode === 'cops' ? (S.gm.roles[id] || 'robber') : 'robber';
// ----- napad z planem (core/gtaheistplan.js): host wybiera bank, punkty zadań z grafu ulic i liczy plan z własnego widoku głów; goście dostają migawkę `hz` -----
function startPlan() {
    const banks = SH.bankList(S.buildings); if (!banks.length) return false;
    const b = banks[Math.floor(Math.random() * banks.length)], v = SH.vaultSpot(b), c = SH.centerOf(b), g = S.sg || (S.sg = AI2.streetGraph()), rings = HP.pickRings(g.nodes, c, Math.random);
    if (!rings) return false;
    S.plan = HP.newPlan({ x: c.x, z: c.z, vx: v.x, vz: v.z }, rings, HP.ownersFrom(S.gm.roles), { x: C.CITY.EXIT[0], z: C.CITY.EXIT[2] }); return true;
}
function heistStep(dt, players) {
    if (!S.plan) return;
    const crew = players.filter(q => S.gm.roles[q.id]), inCar = (id) => S.vehs.cars.some(c => c.free && c.free.driver === id);
    const r = HP.planStep(S.plan, dt, crew.map(q => ({ id: q.id, x: q.x, y: q.y, z: q.z, stars: S.sim.starsOf(q.id), busted: q.busted, inCar: inCar(q.id) }))); S.plan = r.plan;
    for (const ev of r.events) heistEvent(ev, crew);
    const dis = HP.disguisedOf(S.plan); for (const q of crew) S.sim.crewMul[q.id] = dis ? HP.PLAN.SIGHT : 1;
}
function heistEvent(ev, crew) {
    const say = (t) => { pushFeed(t); send({ k: 'feed', t: t }); };
    if (ev === 'prep:hacker') say('HACKER cut the alarm.'); else if (ev === 'prep:grifter') say('GRIFTER got the fake IDs.'); else if (ev === 'prep:driver') say('DRIVER parked the getaway car.');
    else if (ev === 'prep:gunner') { const id = S.plan.owner.gunner, st = S.gunS[id] || (S.gunS[id] = GU.newShooter()); GU.grantShotgun(st, S.clock); say('GUNNER picked up the weapons.'); if (id === 'me') toast('SHOTGUN! 8 shells. Hold the trigger hand like a pistol.', '#ffb060'); }
    else if (ev === 'stage:hit') say('Prep done. Everybody to the bank vault!');
    else if (ev === 'alarm') { for (const q of crew) S.sim.addHeat(q.id, HP.PLAN.ALARM_HEAT, 'heist'); say('ALARM! The cops are coming.'); }
    else if (ev === 'stage:escape') say('The vault is open. Get out!');
    else if (ev === 'escaped') S.gm = GM.modeEvent(S.gm, { type: 'plan', won: true });
}
// ----- wyścig uliczny (core/gtastreetrace.js): host losuje trasę z grafu ulic i zalicza punkty z widoku głów graczy w skradzionych autach; goście dostają trasę w `sr` i postęp w `score` migawki trybu -----
function startRace() {
    const g = S.sg || (S.sg = AI2.streetGraph()), me = headOf('me'), course = SRC.pickCourse(g.nodes, me || { x: 0, z: 0 }, Math.random);
    if (!course) return false;
    S.race = SRC.newRace(course); return true;
}
function raceTick(players) {
    if (!S.race) return;
    const inCar = (id) => S.vehs.cars.some(c => c.free && c.free.driver === id);
    for (const ev of SRC.raceStep(S.race, S.gm.score, players.map(q => ({ id: q.id, x: q.x, y: q.y, z: q.z, busted: q.busted, inCar: inCar(q.id) })))) {
        S.gm = GM.modeEvent(S.gm, { type: 'cp', id: ev.id, n: ev.n });
        const t = (ev.id === 'me' ? 'You' : nameOf(ev.id)) + (ev.n >= SRC.SR.COUNT ? ' crossed the finish line!' : ' passed checkpoint ' + ev.n + '/' + SRC.SR.COUNT + '.');
        pushFeed(t); send({ k: 'feed', t: t });
    }
}
function heistSnapNet() { const sn = S.plan && S.gm.phase === 'run' ? HP.snapPlan(S.plan) : null; if (sn) sn.o = sn.o.map(id => toNet(id)); return sn; }
function heistFromNet(m) { const p = HP.cleanPlan(m); if (!p) return null; for (const r of HP.ROLES) p.owner[r] = fromNet(p.owner[r]); return p; }
function modeIds() { return ['me'].concat(remotes().map(r => r.id)); }
function modeDeliver(id, n) { if (n > 0) S.gm = GM.modeEvent(S.gm, { type: 'deliver', id: id, n: n }); for (const b of S.bags) if (b.holder === id) { b.holder = null; b.got = false; b.g.visible = true; b.x = b.ox; b.y = b.oy; b.z = b.oz; b.g.position.set(b.x, b.y, b.z); } S.got = S.bags.filter(q => q.holder === 'me').length; }
function modeSnapNet() { const sn = GM.modeSnap(S.gm), map = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [toNet(k), v])); return Object.assign(sn, { r: map(sn.r), s: map(sn.s), w: sn.w === 'me' ? N.myId() : sn.w, o: sn.o.map(toNet) }); }
const winnerText = (w) => w === 'cops' ? 'THE COPS WIN' : w === 'robbers' ? 'THE ROBBERS WIN' : w === 'team' ? 'THE TEAM PULLED IT OFF' : w === 'lost' ? 'THE HEIST FAILED' : (w ? nameOf(w) + ' WINS' : 'NO WINNER');
function modePhaseToast() {
    if (S.gm.phase === S.gmPhase) return;
    const prev = S.gmPhase; S.gmPhase = S.gm.phase;
    if (S.gm.phase === 'run') toast(GM.MODE_NAMES[S.gm.mode] + ' starts!' + (S.gm.mode === 'cops' ? (roleOf('me') === 'cop' ? ' You are a COP: catch the robbers.' : ' You are a ROBBER: steal and escape.') : S.gm.mode === 'heist' ? ' You are ' + (HP.rolesOf(S.gm.roles.me).map(r => HP.ROLE_NAMES[r]).join(' + ') || 'a spectator') + '. Follow the markers.' : S.gm.mode === 'street' ? ' Steal a car and drive through the rings in order.' : ''), '#ffd27a');
    else if (S.gm.phase === 'over' && prev === 'run') toast(winnerText(S.gm.winner), '#7fff90');
    if (S.mterm) S.mterm.dirty = true;
}
function setMode(m) { if (N.NET.mode === 'guest' || S.gm.phase === 'run') return; S.gm = Object.assign(GM.stopRound(S.gm), { mode: GM.cleanModeId(m) }); if (S.mterm) S.mterm.dirty = true; }
function toggleRound() {
    if (N.NET.mode === 'guest') return;
    if (S.gm.phase === 'run') { S.gm = Object.assign(GM.stopRound(S.gm), { mode: S.gm.mode }); S.plan = null; S.race = null; }
    else { const n = modeIds().length; if (!GM.canStart(S.gm.mode, n)) { toast(S.gm.mode === 'free' ? 'Pick a mode first.' : 'Needs ' + GM.RULES[S.gm.mode].min + '+ players.', '#ff9a6a'); return; } S.gm = GM.startRound(S.gm, S.gm.mode, modeIds()); if (S.gm.mode === 'heist' && !startPlan()) { S.gm = Object.assign(GM.stopRound(S.gm), { mode: 'heist' }); toast('No bank found for the heist.', '#ff9a6a'); return; } if (S.gm.mode === 'street' && !startRace()) { S.gm = Object.assign(GM.stopRound(S.gm), { mode: 'street' }); toast('No race course found.', '#ff9a6a'); return; } }
    modePhaseToast(); if (S.mterm) S.mterm.dirty = true;
}
function buildModePanel() {
    S.mterm = new Terminal((t) => {
        const host = N.NET.mode !== 'guest', run = S.gm.phase === 'run', STEP = 50, GO = 78 + GM.MODES.length * STEP;
        t.background(); t.header('GAME MODE', run ? GM.timeText(S.gm.t) : (S.gm.phase === 'over' ? 'ROUND OVER' : ''), run ? OK_COL : AMBER_DIM);
        GM.MODES.forEach((m, i) => t.btn('m' + m, 24, 78 + i * STEP, 300, 44, GM.MODE_NAMES[m], () => setMode(m), { active: S.gm.mode === m, size: 22 }));
        t.btn('go', 24, GO, 300, 50, run ? 'STOP ROUND' : 'START ROUND', () => toggleRound(), { size: 26, tone: run ? 'bad' : 'ok' });
        t.text(host ? 'Pick a mode, then start.' : 'The host picks the mode.', 24, GO + 68, 20, AMBER_DIM, 'left');
        const X0 = 350; t.text(S.gm.phase === 'over' ? winnerText(S.gm.winner) : GM.MODE_NAMES[S.gm.mode], X0, 112, 26, S.gm.phase === 'over' ? OK_COL : GOLD, 'left', true);
        const R = { free: 'Roam, steal, shoot. No rules.', cops: 'Cops catch robbers (touch or shoot). Robbers deliver bags.', race: 'First to leave with 3 bags wins.', coop: 'Deliver 6 bags together. Heat is shared.', heist: 'Crew roles: hacker, gunner, grifter, driver. Rob the bank vault, then escape.', street: 'Steal a car and drive through 6 checkpoints in order. First to finish wins.' }[S.gm.mode];
        R.match(/.{1,34}(\s|$)/g).forEach((ln, i) => t.text(ln.trim(), X0, 150 + i * 28, 20, AMBER, 'left'));
        let y = 250; for (const id of Object.keys(S.gm.score)) { t.text((id === 'me' ? 'You' : nameOf(id)) + (S.gm.roles[id] && S.gm.mode !== 'street' ? ' (' + S.gm.roles[id] + ')' : '') + ': ' + S.gm.score[id], X0, y, 22, '#ffd27a', 'left'); y += 28; if (y > 440) break; }
        t.scanlines();
    }, 640, 480);
    const scr = S.mterm.createMesh(1.7, 1.275); scr.position.set(3.4, 1.62, 53.2); L.root.add(scr); S.mterm.dirty = true;
}
// ----- pojazdy ucieczki (core/vehicles.js, core/vehiclelogic.js): host trzyma flotę, goście proszą o start i odtwarzają migawkę -----
const riderOf = (id) => (!!S.fleet && S.fleet.some(c => c.occ === id)) || (id === 'me' && !!S.vehs && S.vehs.driving() && Math.abs(S.vehs.driveCar().v) > 2) || (id !== 'me' && !!S.vehs && S.vehs.freeSpeedOf(id) > 2) || (id === 'me' && !!S.vehs && S.vehs.passing() && S.vehs.freeSpeedOf('me') > 2);   // jadący (po szynach albo swobodnie szybciej niż 2 m/s) nie jest łapany dotykiem
// Telefon: jedna linia ze wszystkimi licznikami sekretów i podpowiedź (notatka sprawy, gdy trwa; inaczej podpowiedź do następnego jajka)
// Dzienne kontrakty: detektory z lokalnych danych (u gościa działają bez sieci); nagrody tylko poza mutatorem i poza rundą trybu
function contractTick(dt, y, evIn) {
    if (!S.ctr) return;
    const g = getGta(), night = S.nightPh, ev = evIn || { stars: S.sim.starsOf('me'), sprayed: g.sprayed > S.ctr.spr, y: y, arrived: S.ctr.arrived, night: night, busted: S.busted >= 0, got: S.got, heli: S.heli.mode !== 'away' && S.heli.mode !== 'leave' };
    if (!S.ctr.seen) { S.ctr.run.prevNight = night === 'blackout' || night === 'horde' ? night : 'calm'; S.ctr.run.prevGot = S.got; S.ctr.seen = true; }   // wejście w trakcie blackoutu ani z torbą nic nie zalicza
    S.ctr.spr = g.sprayed; S.ctr.arrived = false;
    const r = CTm.contractStep(S.ctr.run, ev); S.ctr.run = r.run;
    if (mutatorActive() || (S.gm && S.gm.phase === 'run')) return;
    for (const id of r.hits) {
        const res = CTm.completeContract(getGta(), dailyDate(), id); if (!res.reward) continue;
        setGta(res.gta); addBones(res.reward + res.bonus, 'GTA contract'); earnBucks(AM.PAYOUT.contract + (res.all ? AM.PAYOUT.contractAll : 0));
        toast('Contract done: ' + CTm.textOf(id) + '. +' + res.reward + (res.all ? ' and +' + res.bonus + ' for all three!' : ''), '#ffd27a');
    }
}
// Misje fabularne (core/gtamissions.js): lokalne detektory z danych znanych klientowi; postęp zapisuje się przy zmianie kroku; bez nagrody i bez postępu przy mutatorze albo w rundzie trybu
const missionGated = () => mutatorActive() || !!(S.gm && S.gm.phase === 'run');
function missionApply(ev, dt) {   // jeden krok maszyny stanów + skutki (zapis kroku, radio, nagroda); wołają go missionTick i hak testowy
    const M = S.mis, r = MSN.missionStep(M.run, ev, dt); M.run = r.run;
    for (const e of r.events) {
        if (e.say) M.say.push(e.say);
        if (e.t === 'fail') { markMission(e.id, e.step); toast('Mission failed: ' + (e.why === 'time' ? 'out of time' : e.why === 'heat' ? 'too much heat' : 'you lost the bag') + '. Back to step ' + (e.step + 1) + '.', '#ff7a7a'); }
        else if (e.t === 'step') { markMission(e.id, e.step); toast('Mission: ' + MSN.missionInfo(getGta()).text, '#ffd27a'); }
        else if (e.t === 'done') {
            const res = finishMission(e.id); if (!res.bucks && !res.bones) continue;
            toast('MISSION COMPLETE: ' + MSN.defOf(e.id).title + '. +' + res.bones + ' Bagabucks, +' + AM.money(res.bucks) + ' Bucks' + (res.all ? ' (campaign bonus!)' : ''), '#7fff90');
            if (res.all) { unlockAchievement('gta_campaign'); M.say.push('That is the last of them. Radio Hollow signs off. Stay out of the dark.'); }
            M.run = MSN.newRun(getGta().missions); M.started = false;
        }
    }
    return r;
}
function missionTick(dt, pos) {
    const M = S.mis; if (!M || !pos) return;
    if (missionGated()) { if (!M.warned && MSN.missionInfo(getGta()).id) { M.warned = true; toast('Missions are paused (mutator or round).', '#9a8aa8'); } return; }
    M.warned = false;
    const g = getGta(), mi = MSN.missionInfo(g); if (!mi.id) return;
    if (M.run.id !== mi.id) M.run = MSN.newRun(g.missions);
    if (!M.started) { M.started = true; M.say.push(MSN.defOf(mi.id).brief); }
    const off = cruisers().filter(c => c && typeof c.hp === 'number' && c.hp <= 0).length, down = Math.max(0, off - M.prevOff); M.prevOff = off;
    const car = S.vehs && S.vehs.driving() ? S.vehs.driveCar() : null;
    missionApply({ stars: S.sim.starsOf('me'), x: pos.x, z: pos.z, car: car ? car.id : '', bags: S.bags.filter(b => b.holder === 'me').map(b => b.id), caseSolved: MYS.solved(g.mystery), down: down, busted: S.busted >= 0, targets: M.T }, dt);
}
function missionPhone() { const mi = MSN.missionInfo(getGta()); if (!mi.id) return null; return { title: mi.title, text: mi.text, step: mi.step + 1, steps: mi.steps, n: mi.n, total: mi.total, points: MSN.missionPoints(mi.id, mi.step, S.mis.T) }; }
// Prosta podpowiedź do następnego sekretu (telefon): rotuje po grupach (jajka, sprawa, spotkania, skoki, paczki) i pomija znalezione; czysta logika w core/gtasecrets.js
function secretState(note) { const g = getGta(); return { eggs: g.eggs.found, stunts: g.stunts.done, clues: g.mystery.clues, enc: g.encounters.seen, tagsLeft: X.TAG_IDS.length - g.found.length, tags: g.found, note: note }; }
function secretHint(note) { return (SECL.pickHint(secretState(note), S.clock) || { text: '' }).text; }
// Wiadomość "jesteś blisko" na telefonie (core/gtasecrets.js: nearStep): sprawdzana co 0,5 s z pozycji kamery; powiadomienie = krótka wibracja, cichy dźwięk i napis, a treść wisi na telefonie SECL.NEAR.SHOW s
function nearTick(dt) {
    S.nearAcc += dt; if (S.nearAcc < 0.5 || S.busted >= 0) return; S.nearAcc = 0;
    camera.getWorldPosition(_p); const m = SECL.nearStep(S.near, _p.x, _p.z, S.clock, secretState(''), S.nearPts); if (!m) return;
    S.msg = { text: m.text, until: S.clock + SECL.NEAR.SHOW }; buzz('both', 0.5, 120); SFX.beep(880, 0.1, 0.12); toast('New message on your phone', '#7ad0ff');
}
function secretsInfo() {
    if (!S || !S.eggs) return null;
    const e = S.eggs.info(), st = S.stunts.info(), m = S.mystery.info(), en = S.enc.info();
    const ci = CTm.contractInfo(getGta(), dailyDate());
    return { line: 'EGGS ' + e.n + '/' + e.total + ' JUMPS ' + st.n + '/' + st.total + ' CASE ' + m.n + '/' + m.total + ' SEEN ' + en.n + '/' + en.total + ' DEALS ' + ci.n + '/' + ci.total, hint: secretHint(m.note) || (ci.next ? 'DEAL: ' + ci.next : '') };   // (misje: osobna linia w telefonie, `missionPhone`)
}
// Przeszkody dla ruchu ulicznego (tylko wizualnego): pickupy i policjanci; gracz jest dodawany w module
function lifeObstacles() { return (S.vehs ? S.vehs.cars.map(c => ({ x: c.m.position.x, z: c.m.position.z })) : []).concat(cruisers().map(c => ({ x: c.x, z: c.z })), S.sim.activeCops().map(c => ({ x: c.bot.x, z: c.bot.z })), S.blocks ? S.blocks.nodes.map(i => BL.nodePos(i)).filter(Boolean) : []); }
function eggRide() { const f = S.fleet && S.fleet.find(q => q.occ === 'me'); if (!f || !S.vehs) return null; const c = S.vehs.cars.find(q => q.id === f.id); return c ? { x: c.m.position.x, z: c.m.position.z, yaw: c.m.rotation.y } : null; }
// ---------- SWOBODNA JAZDA (core/drivelogic.js): kradzież auta dotknięciem drzwi kierowcy; kierowca liczy auto lokalnie ----------
function driveWorld(dyn) {   // przeszkody dla auta: bryły z L.obstacles na wysokości auta (bez krawężników i rusztowań nad głową) i barykady; dyn = także ruchome radiowozy (tylko lokalna jazda i auto-hamowanie, nigdy sprawdzanie pozy przez hosta)
    const boxes = []; for (const o of L.obstacles) { if (o.chunk) continue; const b = o.box3; if (b.max.y < 0.45 || b.min.y > 1.4) continue; boxes.push({ x0: b.min.x, x1: b.max.x, z0: b.min.z, z1: b.max.z }); }
    for (const b of S.allBoxes) { if (b.y1 < 0.45 || b.y0 > 1.4) continue; boxes.push({ x0: b.x0, x1: b.x1, z0: b.z0, z1: b.z1 }); }   // bryły KWARTAŁÓW z pełnej listy (kwartały są strumieniowane, a host sprawdza pozy gości także daleko od siebie)
    for (const i of (S.blocks ? S.blocks.nodes : [])) { const p = BL.nodePos(i); if (!p) continue; const ax = BL.streetAlongX(i); boxes.push(ax ? { x0: p.x - 0.5, x1: p.x + 0.5, z0: p.z - 4.4, z1: p.z + 4.4 } : { x0: p.x - 4.4, x1: p.x + 4.4, z0: p.z - 0.5, z1: p.z + 0.5 }); }   // barykada stoi w poprzek ulicy (8,8 m): pojazdy ją omijają, piesi nie
    return { boxes: boxes, bounds: { x0: C.CITY.X0, x1: C.CITY.X1, z0: C.CITY.Z0, z1: 52 }, blockers: dyn ? CCl.blockersOf(cruisers()) : [] };
}
function driveInput() {
    if (S.dbgIn) return S.dbgIn;   // tylko testy
    if (renderer.xr.isPresenting) return { gas: triggerDown(1) ? 1 : 0, brake: triggerDown(0) ? 1 : 0, steer: stickX('left') };
    return driveKeys();
}
// Pięści: śledzenie dłoni (VR) albo klawisz H (komputer); uderzenie przechodnia z dłoni szybszej niż PUNCH.SPEED zwala go na ziemię jak strzał (lokalnie, bez ciepła i nagrody)
function punchTick(dt) {
    const P = S.punch; if (!P) return;
    const r = PU.trackStep(P.st, handPoints(), dt); P.st = r.st; const list = r.hands.slice();
    if (!renderer.xr.isPresenting) { const hk = !!driveKeys().hit; if (hk && !P.hKey) { camera.getWorldPosition(_p); camera.getWorldDirection(_d); const dp = PU.deskPunch([_p.x, _p.y, _p.z], [_d.x, _d.z]); if (dp) list.push(dp); } P.hKey = hk; }
    P.hands = list;
    if (S.busted >= 0 || !S.life || !S.corp || S.vehs.driving() || S.vehs.passing() || S.vehs.riding()) return;
    for (const h of list) {
        if (!PU.isPunch(h) || P.st.cd[h.i] > 0) continue;
        const k = S.life.punch(h); if (!k) continue; PU.usePunch(P.st, h.i); P.hits++;
        S.corp.spawn('ped' + (S.pedN = (S.pedN || 0) + 1), k.x, k.z, { kind: 'ped', yaw: k.yaw }); SFX.thud({ x: k.x, y: 1.2, z: k.z }); buzz(h.i === 0 ? 0 : 1, 0.7, 90);
    }
}
function onSmash(carId, x, y, z) { SFX.glass({ x, y, z }); buzz('both', 0.8, 140); if (S.sim) { S.sim.addEvent('alarm', x, z); } toast('Window smashed. Climb in!', '#7ad0ff'); }
function runOverPeds(x, z, r, yaw, quiet) {   // przechodnie przed jadącym autem padają (lokalnie, jak po strzale: bez ciepła i nagrody)
    if (!S.life) return 0; const list = S.life.runOver(x, z, r, yaw); for (const k of list) S.corp.spawn('ped' + (S.pedN = (S.pedN || 0) + 1), k.x, k.z, { kind: 'ped', yaw: yaw }); if (list.length && !quiet) buzz('both', 0.6, 160); return list.length;
}
function requestFree(carId) {
    if (!S || S.busted >= 0) return;
    if (VL.isPolice(carId) && roleOf('me') !== 'cop') { if (S.clock - (S.polToast || -9) > 3) { S.polToast = S.clock; toast('Police only. Join a Police vs Thieves round as a cop.', '#7ad0ff'); } return; }   // tylko podpowiedź: host rozstrzyga sam
    if (isAuth()) { camera.getWorldPosition(_p); hostFree('me', carId, { x: _p.x, z: _p.z }); } else send({ k: 'ev', kind: 'drive', car: carId, route: 'drive' });
}
// Host (albo solo) zatwierdza kradzież: auto wolne (nie jedzie po szynach, nikt nim nie jeździ), gracz nie jedzie niczym innym, głowa blisko drzwi; start z miejsca parkowania to alarm (+30 ciepła)
function hostFree(who, carId, head) {
    const car = S.vehs.cars.find(c => c.id === carId); if (!car || !head) return false;
    if (who !== 'me' && (S.bustUntil[who] || 0) > S.clock) return false;
    if (VL.isPolice(carId) && roleOf(who) !== 'cop') return false;   // patrolowy pickup tylko dla policjanta-gracza w rundzie
    if (S.fleet.some(f => f.id === carId && f.occ) || S.fleet.some(f => f.occ === who) || S.vehs.freeDriver(carId)) return false;
    const pose = car.free ? car.free.pose : VL.parkedPose(carId), door = DRV.doorPoint(pose, car.spec); if (Math.hypot(head.x - door.x, head.z - door.z) > VL.RIDE.START_R) return false;
    const fresh = (!car.free || car.free.remote) && !(S.home && S.home.ownsBy(homeFor(who), carId));   // własne auto z garażu to nie kradzież (bez alarmu)   // start z miejsca parkowania (albo cudze porzucone auto) to kradzież: alarm
    if (who === 'me') { if (!S.vehs.beginFree(carId)) return false; }
    else { S.vehs.setRemote(carId, who, { x: pose.x, z: pose.z, yaw: pose.yaw, v: 0 }); S.fdLast[carId] = { t: S.clock, pose: { x: pose.x, z: pose.z, yaw: pose.yaw, v: 0 } }; S.fdBad[who] = 0; }   // gość jedzie: host zna go jako kierowcę, a pozę dostaje od niego (hostPose)
    if (fresh) { S.sim.addHeat(who, WL.eventHeat('alarm'), 'minor'); S.sim.addEvent('alarm', door.x, door.z); }
    return true;
}
// Gość kierowca wysyła pozę auta (8 Hz); host przyjmuje ją tylko od kierowcy tego auta i tylko, gdy jest wiarygodna (ruch i obrót w granicach, nie w bryle, w mieście, głowa blisko auta)
function sendPose(p) { if (!isAuth()) send({ k: 'drv', car: p.car, x: +p.x.toFixed(2), z: +p.z.toFixed(2), yaw: +p.yaw.toFixed(3), v: +p.v.toFixed(2), hp: +CD.cleanHp(p.hp).toFixed(1) }); }
function hostPose(g, msg) {
    const car0 = S.vehs.cars.find(c => c.id === msg.car); if (!car0) return;
    const p = DRV.cleanPose(msg, car0.spec); if (!p) return;
    const car = car0; if (!car.free || car.free.driver !== g.id) return;
    const last = S.fdLast[p.car] || { t: S.clock - 0.125, pose: car.free.target || car.free.pose }, b = DRV.bodyPos(p, car.spec);
    if (Math.hypot(g.head.x - b.x, g.head.z - b.z) > 6) { S.vehs.releaseDriver(g.id); return; }   // głowa gościa nie jest w aucie
    if (!DRV.poseOk(last.pose, p, S.clock - last.t, driveWorld(), car.spec)) { if ((S.fdBad[g.id] = (S.fdBad[g.id] || 0) + 1) > 12) { S.vehs.releaseDriver(g.id); S.fdBad[g.id] = 0; } return; }   // długo niewiarygodna poza: gość przestaje być kierowcą
    S.fdBad[g.id] = 0; p.hp = Math.min(CD.cleanHp(car.free.hp), p.hp); S.fdLast[p.car] = { t: S.clock, pose: p }; S.vehs.setRemote(p.car, g.id, p);   // zdrowie auta nie rośnie w trakcie jazdy: host zapisuje najwyżej tyle, ile miał
}
// PASAŻER: dotknięcie wolnego miejsca na aucie z kierowcą; host zatwierdza (pierwsze wolne miejsce, głowa w 3,4 m od niego, auto wolniejsze niż 2 m/s, gracz nie jedzie niczym ani nie jest złapany)
function requestBoard(carId) {
    if (!S || S.busted >= 0 || S.vehs.driving() || S.vehs.passing()) return;
    if (isAuth()) { camera.getWorldPosition(_p); hostBoard('me', carId, { x: _p.x, z: _p.z }); } else send({ k: 'ev', kind: 'board', car: carId });
}
function hostBoard(who, carId, head) {
    const car = S.vehs.cars.find(c => c.id === carId); if (!car || !car.free || !head) return false;
    if (who !== 'me' && (S.bustUntil[who] || 0) > S.clock) return false;
    if (VL.isPolice(carId) && roleOf(who) !== 'cop') return false;   // złodziej nie jedzie z policją
    const fr = car.free, busy = inCarNow(who) || !!S.vehs.passCarOf(who) || (who === 'me' && (S.vehs.driving() || S.busted >= 0));
    const r = DRV.boardCheck({ car: { pose: fr.target || fr.pose, driver: fr.driver, pass: fr.pass, spec: car.spec }, who: who, head: head, busy: busy }); if (!r.ok) return false;
    if (!S.vehs.addPass(carId, who, r.seat)) return false;
    if (who === 'me') S.vehs.beginPass(carId);
    return true;
}
function dismountMe() { S.fleet = VL.endDriveBy(S.fleet, 'me'); if (!isAuth()) send({ k: 'ev', kind: 'dismount' }); }
function requestDrive(carId, idx) {
    const v = VL.VEHICLES.find(q => q.id === carId), route = v && v.routes[idx]; if (!route || S.busted >= 0) return;
    if (BL.rideBlock(carId, route.id, S.blocks.nodes).kind === 'blocked') { if (S.clock - (S.rbToast || -9) > 2) { S.rbToast = S.clock; toast('Road blocked. Take the other route or run.', '#ff6a6a'); } return; }
    if (isAuth()) { camera.getWorldPosition(_p); hostDrive('me', carId, route.id, { x: _p.x, z: _p.z }); } else send({ k: 'ev', kind: 'drive', car: carId, route: route.id });
}
function hostDrive(who, carId, routeId, head) {
    const sp = VL.startPoint(carId); if (!sp || !head || S.vehs.isFree(carId)) return;   // auto, którym ktoś jechał swobodnie, nie jest na miejscu parkowania: po szynach nie pojedzie
    if (who !== 'me' && (S.bustUntil[who] || 0) > S.clock) return;
    const rb = BL.rideBlock(carId, routeId, S.blocks.nodes); if (rb.kind === 'blocked') return;   // barykada tuż przy starcie: auto nie rusza (gość dostaje napis od siebie)
    const r = VL.startDrive(S.fleet, carId, routeId, who, S.clock, Math.hypot(head.x - sp.x, head.z - sp.z), rb.stop); if (!r.ok) return;
    S.fleet = r.fleet; S.sim.addHeat(who, WL.eventHeat('alarm'), 'minor'); S.sim.addEvent('alarm', sp.x, sp.z);   // kradzież auta to alarm; jazda nic nie płaci
}
function bagToast(b) { toast('Bag ' + S.got + '/' + S.bags.length + ': ' + b.id + (S.got === 1 ? '. You are slower while carrying loot. Head for the pier!' : ''), '#ffd27a'); SFX.bell && SFX.bell(); }
// ---------- SIEĆ (etap 3a): host liczy policję, ciepło i torby dla wszystkich; goście dostają migawki (8 Hz) i odtwarzają je bez własnej AI ----------
const BAG_IDS = () => S.bags.map(q => q.id);
const toNet = (id) => id === 'me' ? N.myId() : id;
const fromNet = (id) => id === N.myId() ? 'me' : id;
function isAuth() {
    if (N.NET.mode !== 'guest') return true;
    const hs = N.hostState();
    return !(hs && hs.lvl === 'scarygta' && S.clock - S.lastHostMsg < GN.GN.HOST_LOST);
}
function remotes() {
    const out = [];
    if (N.NET.mode === 'host') for (const id in N.playersState) { if (id === N.myId()) continue; const st = N.playersState[id]; if (st && st.lvl === 'scarygta' && st.head && Array.isArray(st.head.p) && st.head.p.every(Number.isFinite)) out.push({ id, head: { x: st.head.p[0], y: st.head.p[1], z: st.head.p[2] } }); }
    return out;
}
const guestOf = (id) => remotes().find(r => r.id === id) || null;
const send = (m) => { S.sent.push(m); if (S.sent.length > 60) S.sent.shift(); N.sendLevelMsg(m); };   // skrzynka nadawcza dla testów (ostatnie 60)
function requestTake(b) { if (S.takeCd[b.id] > S.clock) return; S.takeCd[b.id] = S.clock + 0.6; send({ k: 'take', b: b.id }); }
function netStep(dt, p, speed) {
    const auth = isAuth(), guests = auth ? remotes() : [];
    S.sim.puppet = !auth;
    if (auth) {
        const players = [{ id: 'me', riding: riderOf('me'), x: p.x, y: p.y, z: p.z, speed: riderOf('me') ? 0 : speed, busted: S.busted >= 0 || roleOf('me') === 'cop' || GM.isOut(S.gm, 'me'), carrying: S.got }];
        const ids = new Set(['me']);
        for (const g of guests) {
            S.sim.sightMul[g.id] = OF.sightOf((S.disUntil[g.id] || 0) > S.clock ? X.DISGUISE.SIGHT : 1, (S.outUntil[g.id] || 0) - S.clock);
            ids.add(g.id); const tr = S.track[g.id] || (S.track[g.id] = GN.newTrack()), sp = GN.trackStep(tr, g.head.x, g.head.z, S.clock);
            players.push({ id: g.id, riding: riderOf(g.id), x: g.head.x, y: GN.bodyY(g.head.y), z: g.head.z, speed: (S.rideUntil[g.id] || 0) > S.clock || riderOf(g.id) ? 0 : sp, busted: (S.bustUntil[g.id] || 0) > S.clock || roleOf(g.id) === 'cop' || GM.isOut(S.gm, g.id), carrying: S.bags.filter(q => q.holder === g.id).length });
        }
        for (const id of Object.keys(S.track)) if (!ids.has(id)) delete S.track[id];
        S.fleet = VL.fleetStep(S.fleet, S.clock, ids);   // auta wolne po dojeździe i gdy pasażera już nie ma
        for (const c of S.vehs.cars) if (c.free && c.free.driver && !ids.has(c.free.driver)) S.vehs.releaseDriver(c.free.driver);   // kierowca wyszedł z poziomu albo się rozłączył: auto zostaje porzucone
        for (const id of Object.keys(S.gunS)) { if (id !== 'me' && !ids.has(id)) { delete S.gunS[id]; continue; } const st = S.gunS[id]; if (id !== 'me' && st.deadUntil > 0 && S.clock >= st.deadUntil) GU.revive(st, S.clock); }
        // gracz, który wyszedł z poziomu albo się rozłączył, traci torby (wracają na swoje miejsca)
        for (const b of S.bags) if (b.holder && !ids.has(b.holder)) { b.holder = null; b.got = false; b.g.visible = true; b.x = b.ox; b.y = b.oy; b.z = b.oz; b.g.position.set(b.x, b.y, b.z); }
        if (speed > 4.3 && WL.policeCares(S.sim.starsOf('me'), S.got) && !ridingAny(S.sim) && S.sim.activeCops().some(c => Math.hypot(c.bot.x - p.x, c.bot.z - p.z) < 12) && !S.sim.hiddenNow.me) S.sim.addHeat('me', WL.eventHeat('run', dt), 'passive');
        for (const g of players.slice(1)) if (g.speed > 4.3 && WL.policeCares(S.sim.starsOf(g.id), g.carrying) && !S.sim.hiddenNow[g.id] && S.sim.activeCops().some(c => Math.hypot(c.bot.x - g.x, c.bot.z - g.z) < 12)) S.sim.addHeat(g.id, WL.eventHeat('run', dt), 'passive');
        let seenAny = false, lead = null, maxStars = 0;
        for (const pl of players) { if (pl.busted) continue; const hid = !!S.sim.hiddenNow[pl.id], blocked = AI2.lineBlocked([S.heli.x, S.heli.y, S.heli.z], [pl.x, pl.y + 0.5, pl.z], S.boxes); if (HL.heliSees(S.heli, pl, { hidden: hid, blocked })) { S.sim.extSeen[pl.id] = true; S.sim.addHeat(pl.id, WL.eventHeat('heli', dt), 'passive'); seenAny = true; } }
        runOverTick(players);
        gangStep(dt, players);
        const out = S.sim.update(dt, players);
        // tryby: czas rundy, łapanie złodziei przez policjantów-graczy, wspólne ciepło w co-opie
        if (S.gm.phase === 'run') {
            S.gm = GM.modeStep(S.gm, dt);
            if (S.gm.mode === 'cops') {
                for (const cp of players.filter(q => roleOf(q.id) === 'cop')) for (const rb of players.filter(q => roleOf(q.id) === 'robber' && !q.busted)) {
                    if (cp.riding) break;   // policjant w jadącym aucie nie łapie dotykiem (potrąca albo wysiada)
                    if (AI2.caughtBy({ x: cp.x, z: cp.z, y: cp.y }, { x: rb.x, y: rb.y, z: rb.z })) { S.gm = GM.modeEvent(S.gm, { type: 'bust', by: cp.id, id: rb.id }); if (rb.id === 'me') bust({ reason: 'cop', x: rb.x, z: rb.z }); else hostBust({ id: rb.id, reason: 'cop', x: rb.x, z: rb.z }); break; }
                }
            } else if (S.gm.mode === 'street') { raceTick(players);
            } else if (S.gm.mode === 'heist') { heistStep(dt, players);
            } else if (S.gm.mode === 'coop') { const mx = Math.max(...players.map(q => S.sim.heatOf(q.id).v)); for (const q of players) S.sim.heats[q.id] = { v: mx, seenT: S.sim.heatOf(q.id).seenT }; }
        }
        if (S.gm.phase !== 'run' && S.plan) S.plan = null;
        if (S.gm.phase !== 'run' && S.race) S.race = null;
        modePhaseToast();
        for (const pl of players) { if (pl.busted) continue; const st = S.sim.starsOf(pl.id); if (st > maxStars || (st === maxStars && !lead)) { maxStars = st; lead = { x: pl.x, z: pl.z }; } }
        { const br = BL.blockStep(S.blocks, dt, { stars: maxStars, lead: lead }); S.blocks = br.st; if (br.placed.length) { S.flags.block = true; } }
        S.spk.st = SK.spikeStep(S.spk.st, dt, { stars: maxStars, lead: lead, dir: spikeDir(lead, dt) }).st;
        cruiserTick(dt, players, maxStars); policeCarGuard(); bountyTick(dt, players); searchTick(dt, players); monTick(dt, players);
        const ev = HL.heliStep(S.heli, dt, { stars: maxStars, lead: maxStars > 0 ? lead : null, seen: seenAny });
        if (ev.spawn) toast('A police helicopter is coming. Get under cover!', '#ff6a6a');
        if (ev.swat) S.flags.swat = true;
        if (ev.swat && lead) { const n = S.sim.dropSwat(lead.x, lead.z, HL.HELI.SWAT_N); if (n) toast('SWAT is rappelling in!', '#ff3a3a'); }
        for (const b of out.busts) { if (b.id === 'me') { bust(b); break; } else hostBust(b); }
        S.netT -= dt; if (S.netT <= 0 && N.NET.mode === 'host') { S.netT = 1 / GN.GN.HZ; broadcastState(players); }
    } else {
        // gość: policja i ciepło z migawki; tylko aligatory liczy lokalnie (zgłasza własne złapanie)
        const sn = S.snap; if (sn) S.sim.applyCops(sn.cops, dt);
        gangGuest(dt);
        const out = S.sim.update(dt, [{ id: 'me', x: p.x, y: p.y, z: p.z, speed: ridingAny(S.sim) ? 0 : speed, busted: S.busted >= 0, carrying: S.got }]);
        for (const b of out.busts) if (b.reason === 'gator') { bust(b, true); send({ k: 'gbust' }); break; }
        S.micCd = Math.max(0, S.micCd);
        S.rideT -= dt; if (ridingAny(S.sim) && S.rideT <= 0) { S.rideT = 0.4; send({ k: 'ev', kind: 'ride' }); }
    }
}
// ---------- GANGI I DZIELNICE (core/gtagangs.js, core/gtagangsfx.js): host albo solo symuluje gangsterów i strzela z własnego widoku głów; goście rysują migawkę `gg` ----------
function gangStep(dt, players) {
    camera.getWorldPosition(_p);
    const list = players.map(pl => ({ id: pl.id, x: pl.x, y: pl.y, z: pl.z, head: headOf(pl.id), rep: pl.id === 'me' ? gangRep() : S.repOf[pl.id], busted: !!pl.busted }));
    S.gangs.update(dt, { players: list, boxes: S.boxes, cam: { x: _p.x, z: _p.z } });
    for (const id of Object.keys(S.repOf)) if (!players.some(q => q.id === id)) delete S.repOf[id];
    for (const id of Object.keys(S.homeOf)) if (!players.some(q => q.id === id)) delete S.homeOf[id];
}
function gangGuest(dt) { camera.getWorldPosition(_p); S.gangs.apply(S.gangSnap || [], dt, { x: _p.x, z: _p.z }); }
// Obrażenia od gangsterów (tylko host albo solo): ta sama ścieżka co potrącenie autem (hurt -> bust z powodem `shot`), bez ciepła i bez Bagabucksów
function gangHurt(id, dmg, from, gang) {
    if (!isAuth()) return;
    const vs = S.gunS[id] || (S.gunS[id] = GU.newShooter()), r = GU.hurt(vs, dmg, S.clock); if (r.ignored) return;
    if (id === 'me') { S.hurtT = 0.45; buzz('both', 0.7, 120); S.killer = { x: from.x, z: from.z }; }
    if (r.dead) {
        const line = GA.gangName(gang) + ' killed ' + nameOf(id); pushFeed(line); send({ k: 'feed', t: line });
        const hv = headOf(id), px = hv ? hv.x : 0, pz = hv ? hv.z : 0, py = hv ? GN.bodyY(hv.y) : 0, yaw = Math.atan2(px - from.x, pz - from.z);
        if (id === 'me') bust({ reason: 'shot', x: px, z: pz, y: py, yaw: yaw }); else hostBust({ id: id, reason: 'shot', x: px, z: pz, yaw: yaw });
    }
    send({ k: 'hit', v: toNet(id), by: 'gang', p: dmg, kill: r.dead, cb: null });
}
// Członek gangu trafiony z broni gracza (host): obrażenia, ciało i wrogość zabójcy (własny gracz od razu, gość dostaje `gk`)
function gangShot(shooter, res, dmg, yaw) {
    const r = S.gangs.damage(res.id, dmg); if (!r) return false;
    if (r.dead) {
        const m = r.m; S.corp.spawn('gk' + m.x.toFixed(1) + ',' + m.z.toFixed(1), m.x, m.z, { kind: 'ped', yaw: yaw });
        if (shooter === 'me') markRep({ type: 'kill', gang: m.gang });
        send({ k: 'gk', g: m.gang, x: +m.x.toFixed(2), z: +m.z.toFixed(2), a: +yaw.toFixed(2), by: toNet(shooter) });
    }
    return r.dead;
}
// Terytorium pod graczem: napis w HUD przy wejściu i zmianie nastawienia gangu (radio), a gość raz na 6 s zgłasza hostowi swoją wrogość
function gangTurfTick(dt) {
    const T = S.gangT; T.t -= dt; if (T.t > 0) return; T.t = 0.5;
    camera.getWorldPosition(_p); const gang = GA.territoryAt(_p.x, _p.z), rep = gangRep(), st = gang === GA.NEUTRAL ? '' : GA.repState(rep[gang]);
    T.gang = gang; T.state = st;   // telefon czyta T.gang od razu; napis w radiu ponawia się, dopóki inny napis (misje, DJ) go wypiera
    const key = gang === GA.NEUTRAL ? '' : gang + ':' + st;
    if (key !== T.said) {
        if (!key) T.said = '';
        else if (S.busted < 0 && !(S.radioText && S.clock < S.radioText.until)) { const line = GA.turfLine(gang, rep[gang]); T.said = key; if (line) { S.radioText = { t: line, until: S.clock + 4 }; SFX.beep(st === 'hostile' ? 520 : 1100, 0.05, 0.06); } }
    }
    if (!isAuth()) { const hn = JSON.stringify(HM.homeToNet(getHome())); if (hn !== S.homeSent.key && S.clock - S.homeSent.t > 2) { S.homeSent = { t: S.clock, key: hn }; send({ k: 'ev', kind: 'home', h: HM.homeToNet(getHome()) }); } }
    if (!isAuth()) { T.repT -= 0.5; const key = JSON.stringify(rep); if (key !== T.repSent && T.repT <= 0) { T.repT = 6; T.repSent = key; send({ k: 'ev', kind: 'rep', r: rep }); } }
}
// Kryjówki graczy: host liczy rozstrzygniętą listę (on pierwszy, potem goście w kolejności dołączenia), gość bierze listę `hm` z migawki; cudze zapisy przechodzą przez `cleanHomeMsg` i `cleanHomes`
const homeEntries = () => [{ who: 'me', home: getHome() }].concat(Object.keys(S.homeOf).map(id => ({ who: id, home: S.homeOf[id] })));
function homeList() { if (!S) return []; if (!isAuth()) return S.homeSnap || []; return HM.resolveHomes(homeEntries().map(e => e.home)).filter(h => h.level > 0); }
function homeFor(who) { if (!isAuth()) return who === 'me' ? getHome() : HM.normalizeHome(null); const es = homeEntries(), i = es.findIndex(e => e.who === who); return i < 0 ? HM.normalizeHome(null) : HM.resolveHomes(es.map(e => e.home))[i]; }
function broadcastState(players) {
    const heats = {}; for (const pl of players) heats[toNet(pl.id)] = [+S.sim.heatOf(pl.id).v.toFixed(1), S.sim.hiddenNow[pl.id] ? 1 : 0];
    const hp = {}, sg = {}, wk = {}, gc = {}; for (const pl of players) { const q = S.gunS[pl.id] || (S.gunS[pl.id] = GU.newShooter()); hp[toNet(pl.id)] = q.hp; if (q.weapon !== 'pistol' && q.shells > 0) { sg[toNet(pl.id)] = q.shells; wk[toNet(pl.id)] = q.weapon; } if (q.gren > 0) gc[toNet(pl.id)] = q.gren; }
    send({ k: 'st', cops: S.sim.copSnap(), bags: S.bags.map(b => [b.id, +b.x.toFixed(2), +b.y.toFixed(2), +b.z.toFixed(2), b.holder ? toNet(b.holder) : null]), heats, hp, sg, wk, gc, m: S.mode, hl: HL.heliSnap(S.heli), gg: S.gangs.snap(), pc: CCl.snap(S.ccF), mn: MN.snapMon(S.mon.list), sc: Object.fromEntries(Object.entries(SR.snapSearch(S.search)).map(([k, v]) => [toNet(k), v])), bt: Object.fromEntries(Object.entries(BT.snapBounty(S.bty)).map(([k, v]) => [toNet(k), v])), fd: S.vehs.freePoses().map(f => [f.car, f.driver ? toNet(f.driver) : null, f.x, f.z, f.yaw, f.v, f.pass.map(q => q ? toNet(q) : null), f.hp]), nt: S.nightPh, hm: homeList().map(HM.homeToNet), rb: S.blocks.nodes, sp: S.spk.st.nodes, dn: +S.day.t.toFixed(1), pw: S.powerLeft > 0 ? 1 : 0, gm: modeSnapNet(), hz: heistSnapNet(), sr: S.race && S.gm.phase === 'run' && S.gm.mode === 'street' ? SRC.snapCourse(S.race) : null, veh: VL.fleetSnap(S.fleet.map(c => c.occ ? Object.assign({}, c, { occ: toNet(c.occ) }) : c), S.clock) });
}
function hostBust(b) {
    const g = guestOf(b.id); if (!g || (S.bustUntil[b.id] || 0) > S.clock) return;
    S.fleet = VL.endDriveBy(S.fleet, b.id); S.vehs.releaseDriver(b.id); S.vehs.removePass(b.id); S.bustUntil[b.id] = S.clock + GN.GN.BUST_PROTECT; if (b.reason === 'shot' || b.reason === 'gator') resetBags(b.id); else dropBags(b.id, b.x, bodyYOf(g), b.z);
    (S.gunS[b.id] || (S.gunS[b.id] = GU.newShooter())).deadUntil = S.clock + GU.GUN.RESPAWN;
    const yaw = b.reason === 'shot' ? (b.yaw !== undefined ? b.yaw : DL.fallYaw(b.x, b.z, null)) : undefined;
    if (yaw !== undefined) S.corp.spawn(b.id, b.x, b.z, { kind: 'player', yaw: yaw });   // gość zabity: ciało w miejscu śmierci także u hosta
    clearStars(b.id); { const bm = { k: 'bust', id: b.id, r: b.reason === 'gator' || b.reason === 'shot' ? b.reason : 'cop', x: +b.x.toFixed(2), z: +b.z.toFixed(2) }; if (yaw !== undefined) bm.a = +yaw.toFixed(2); send(bm); }
}
const bodyYOf = (g) => GN.bodyY(g.head.y);
// Wiadomości: host przyjmuje żądania gości (z weryfikacją przez własny widok gracza), gość przyjmuje migawki hosta
function onNet(msg, from) {
    if (!S || !msg || typeof msg !== 'object') return;
    if (N.NET.mode === 'host') {
        const g = guestOf(from); if (g && msg.k === 'shot') { const sh = GU.cleanShot(msg); if (sh) hostShot(g.id, sh, false); return; }
        if (g && msg.k === 'gren') { const thr = AM.cleanThrow(msg); if (thr) hostGrenade(g.id, thr); return; }
        if (g && msg.k === 'drv') { hostPose(g, msg); return; }
        const rq = GN.cleanRequest(msg, BAG_IDS()); if (!g || !rq) return;
        if (rq.k === 'take') { const b = S.bags.find(q => q.id === rq.b); if (b && !b.got && roleOf(g.id) !== 'cop' && (S.bustUntil[g.id] || 0) <= S.clock && GN.validTake(b, g.head, b.holder)) { giveBag(b, g.id); send({ k: 'st', cops: S.sim.copSnap(), bags: S.bags.map(q => [q.id, q.x, q.y, q.z, q.holder ? toNet(q.holder) : null]), heats: {} }); } }
        else if (rq.k === 'ev' && rq.kind === 'shout') { if ((S.shoutAt[g.id] || 0) <= S.clock) { S.shoutAt[g.id] = S.clock + GN.GN.SHOUT_GAP; S.sim.addEvent('shout', g.head.x, g.head.z); S.sim.addHeat(g.id, WL.eventHeat('shout'), 'minor'); } }
        else if (rq.k === 'ev' && rq.kind === 'home') S.homeOf[g.id] = HM.homeFromNet(rq.h);   // kryjówka gościa (po cleanHomeMsg): ukrycie przed policją i garaż
        else if (rq.k === 'ev' && rq.kind === 'rep') S.repOf[g.id] = rq.r;   // wrogość gangów gościa (po cleanRepMsg): tylko liczba patroli wokół niego
        else if (rq.k === 'ev' && rq.kind === 'ride') S.rideUntil[g.id] = S.clock + 1;
        else if (rq.k === 'ev') hostExtra(g, rq.kind, rq);
        else if (rq.k === 'gbust') hostBust({ id: g.id, reason: 'gator', x: g.head.x, z: g.head.z });
        return;
    }
    if (N.NET.mode !== 'guest' || from !== 'host') return;
    if (msg.k === 'st') {
        S.lastHostMsg = S.clock;
        const cops = GN.cleanCops(msg.cops), bags = GN.cleanBags(msg.bags, BAG_IDS()), heats = GN.cleanHeats(msg.heats);
        S.snap = { cops }; S.ccSnap = CCl.cleanCruisers(msg.pc); S.mon.list = MN.cleanBoss(msg.mn); S.plan = heistFromNet(msg.hz); S.race = SRC.cleanCourse(msg.sr); S.spk.st = { nodes: SK.cleanSpikes(msg.sp), quiet: 0 }; if (typeof msg.dn === 'number') S.day.t = DAYL.cleanDay(msg.dn); S.scSnap = Object.fromEntries(Object.entries(SR.cleanSearch(msg.sc)).map(([k, v]) => [fromNet(k), v])); S.bty = Object.fromEntries(Object.entries(BT.cleanBounty(msg.bt)).map(([k, v]) => [fromNet(k), v])); S.gangSnap = GA.cleanGangs(msg.gg); S.homeSnap = HM.cleanHomes(msg.hm);   // gangsterzy hosta: gość ich tylko rysuje
        for (const e of bags) { const b = S.bags.find(q => q.id === e.id); if (!b) continue; const mine = e.holder === N.myId(); b.holder = e.holder ? (mine ? 'me' : e.holder) : null; b.got = !!e.holder; b.x = e.x; b.y = e.y; b.z = e.z; b.g.visible = !e.holder; b.g.position.set(e.x, e.y, e.z); }
        if (bags.length) { const was = S.got; S.got = S.bags.filter(q => q.holder === 'me').length; if (S.got > was) { const nb = S.bags.find(q => q.holder === 'me'); if (nb) bagToast(nb); } }
        const hl = GN.cleanHeli(msg.hl); if (hl) { const h = S.heli; h.x = hl.x; h.y = hl.y; h.z = hl.z; h.yaw = hl.yaw; h.lx = hl.lx; h.lz = hl.lz; h.mode = hl.mode; } else if (msg.hl === null) S.heli.mode = 'away';
        { const ms = GM.cleanModeSnap(msg.gm), map = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [fromNet(k), v])); S.gm = Object.assign(ms, { roles: map(ms.roles), score: map(ms.score), out: map(ms.out), winner: ms.winner === N.myId() ? 'me' : ms.winner }); modePhaseToast(); }
        {   // swobodne auta od hosta: cudze interpolujemy, a gdy host uznał MNIE za kierowcę, zaczynam jechać (wejście potwierdza host); gdy host przestał mnie wymieniać, wysiadam
            const fd = DRV.cleanFree(msg.fd, VL.isCar), seen = new Set();
            for (const e of fd) { seen.add(e.car); const drv = e.driver ? fromNet(e.driver) : null, pas = (e.pass || []).map(q => q ? fromNet(q) : null); if (drv === 'me') { if (S.vehs.driving()) { S.fdSeen = S.clock; S.vehs.setPass(e.car, pas); } else if (S.clock >= S.fdIgnoreUntil && S.vehs.beginFree(e.car)) S.fdSeen = S.clock; } else { S.vehs.setRemote(e.car, drv, Object.assign({}, e.pose, { hp: e.hp }), pas); if (pas.includes('me') && !S.vehs.passing() && !S.vehs.driving() && S.clock >= S.fdIgnoreUntil) S.vehs.beginPass(e.car); } }
            S.vehs.clearRemoteExcept(seen); if (S.vehs.driving() && S.clock - S.fdSeen > 1.2) S.vehs.endFree();
        }
        { const veh = VL.cleanVehicles(msg.veh); S.fleet = VL.newFleet().map(c => { const e = veh.find(q => q.car === c.id); return e ? { id: c.id, occ: fromNet(e.occ), route: e.route, t0: S.clock - e.age, stop: e.stop } : c; }); { const nb = BL.cleanBlocks(msg.rb); if (BL.newNodes(S.rbSeen ? S.blocks.nodes : null, nb).length) S.flags.block = true; S.rbSeen = true; S.blocks = { nodes: nb, quiet: 0 }; } }
        setNight(msg.nt); if (msg.pw === 1 || msg.pw === 0) { const on = msg.pw === 1; if (on !== S.powerOn && !S.gx.debug().power) { S.powerOn = on; applyLights(); } }
        const hpm = GU.cleanHp(msg.hp); if (Number.isFinite(hpm[N.myId()])) S.gunS.me.hp = hpm[N.myId()]; { const sy = GU.syncShells(S.gunS.me, GU.cleanShells(msg.sg)[N.myId()] || 0, S.sgLast || 0, S.clock, GU.cleanKinds(msg.wk)[N.myId()]); S.sgLast = sy.last; if (sy.granted) toast(sy.kind.toUpperCase() + '! ' + S.gunS.me.shells + ' rounds.', '#ffb060'); S.gunS.me.gren = GU.cleanGrenCounts(msg.gc)[N.myId()] || 0; } if (msg.m === 'coop' || msg.m === 'ffa') S.mode = msg.m;
        const mh = heats[N.myId()]; if (mh) { S.sim.heats.me = { v: mh.v, seenT: 0 }; S.sim.hiddenNow.me = mh.hidden; }
    } else if (msg.k === 'gr') {   // cudzy rzut granatem (host): wszyscy liczą ten sam lot z tych samych brył miasta; własny rzut gość już pokazał sam
        const thr = AM.cleanThrow(msg); if (thr && fromNet(msg.s) !== 'me') throwSpawn(fromNet(msg.s), thr);
    } else if (msg.k === 'fx') {
        const fx = GU.cleanFx(msg); if (!fx) return;
        pedShot(fx.o, fx.e);   // także własne strzały gościa wracają tu jako `fx`
        if (fromNet(fx.s) !== 'me') { drawTracer(fx.o, fx.e); camera.getWorldPosition(_p); if (Math.hypot(_p.x - fx.o[0], _p.z - fx.o[2]) < 45) SFX.shot(); }
        if (fx.hit === N.myId()) { S.hurtT = 0.45; buzz('both', 0.7, 120); }
        if (fromNet(fx.s) === 'me' && (fx.hit || fx.cop || fx.kill)) S.hitMark = { t: DL.DMG.HIT_SHOW, text: DL.hitText(fx.zone, fx.dmg > 0 ? fx.dmg : GU.damageOf(fx.zone), fx.kill) };
        if (fx.body) S.corp.spawn('c' + fx.body[0].toFixed(1) + ',' + fx.body[1].toFixed(1), fx.body[0], fx.body[1], { kind: 'cop', yaw: fx.body[2] });
    } else if (msg.k === 'hit') {   // potrącenie autem (host): czerwony błysk ofiary, znacznik RUN OVER u sprawcy, ciało zabitego policjanta
        const ht = GU.cleanHit(msg); if (!ht) return;
        if (ht.victim === N.myId()) { S.hurtT = 0.45; buzz('both', 0.7, 120); if (msg.j === 1) S.scare.trigger(); }
        if (fromNet(ht.by) === 'me') S.hitMark = { t: DL.DMG.HIT_SHOW, text: DL.hitText('run', ht.pct, ht.kill) };
        if (ht.body) S.corp.spawn('c' + ht.body[0].toFixed(1) + ',' + ht.body[1].toFixed(1), ht.body[0], ht.body[1], { kind: 'cop', yaw: ht.body[2] });
    } else if (msg.k === 'gk') {   // śmierć członka gangu (host): ciało u każdego klienta, wrogość tylko u zabójcy
        const gk = GA.cleanGangKill(msg); if (!gk) return;
        S.corp.spawn('gk' + gk.x.toFixed(1) + ',' + gk.z.toFixed(1), gk.x, gk.z, { kind: 'ped', yaw: gk.yaw });
        if (fromNet(gk.by) === 'me') markRep({ type: 'kill', gang: gk.gang });
    } else if (msg.k === 'bty') {   // host: ten gracz zabił kogoś z nagrodą (wypłata lokalna u zabójcy)
        const q = BT.cleanPayout(msg); if (q && msg.to === N.myId()) bountyPay(q.a, q.v);
    } else if (msg.k === 'feed') {
        if (typeof msg.t === 'string') pushFeed(msg.t);
    } else if (msg.k === 'bust') {
        const bu = GN.cleanBust(msg); if (bu && bu.id === N.myId()) bust({ reason: bu.reason, x: bu.x, z: bu.z, yaw: bu.yaw }, true);
        else if (bu && bu.reason === 'shot') S.corp.spawn(bu.id, bu.x, bu.z, { kind: 'player', yaw: bu.yaw !== undefined ? bu.yaw : DL.fallYaw(bu.x, bu.z, null) });   // cudza śmierć: ciało leży w kałuży krwi
    }
}
export const debugFinish = (stars) => { if (!S) return false; if (stars !== undefined) S.peakStars = stars; finish(); return true; };
export const testState = () => S;   // dla testów
export const debugStream = () => S && S.stream ? Object.assign(S.stream.stats(), { buildMs: S.buildMs, busted: S.busted, bodies: world.bodies.filter(b => b.mass === 0).length, obstacles: L.obstacles.length, chunkObs: L.obstacles.filter(o => o.chunk).length, allBoxes: S.allBoxes.length, rootChildren: L.root.children.length, ids: S.stream.ids() }) : null;   // test: tests/streaming.mjs
export const debugStreamFlush = (x, z, tight) => S && S.stream ? S.stream.flush({ x: x, z: z }, tight ? { FREE_R: STREAM.BUILD_R } : null) : 0;   // test: zbuduj od razu wszystko w promieniu budowy od (x, z) i zwolnij daleko
export const debugCity = () => S ? { chunks: S.chunks.length, loaded: S.stream ? S.stream.count() : S.chunks.length, visible: S.chunks.filter(c => c.g && c.g.visible).length, bags: S.bags.length, got: S.got, moveScale: L.moveScale, cars: S.carCount, buildings: S.buildings.length } : null;
export const debugFuel = (v) => { if (!S) return null; const dc = S.vehs && S.vehs.driveCar && S.vehs.driveCar(); if (dc && v !== undefined) S.fuel[dc.id] = v; return { car: dc ? dc.id : null, fuel: dc ? S.fuel[dc.id] : null, mul: dc ? FU.fuelMul(S.fuel[dc.id]) : null, refill: S.refill.t, bucks: getBucks() }; };
export const debugOutfit = (patch) => { if (!S) return null; if (patch) S.out = Object.assign({}, S.out, patch); return { out: Object.assign({}, S.out), shops: S.shops.length, sight: S.sim.sightMul.me, bucks: getBucks(), stars: S.sim.starsOf('me'), until: Object.assign({}, S.outUntil) }; };
export const debugJob = (act, a, b, c) => { if (!S) return null; if (act === 'start') startJob(a); else if (act === 'set') { const p = Object.assign({}, S.job, a); S.job = p; } else if (act === 'at') S.job = JB.newJob(a, b, c); return { job: S.job ? Object.assign({}, S.job) : null, jobs: getGta().jobs, bucks: getBucks() }; };
export const debugCall = (act) => { if (!S) return null; if (act === 'ring') { const c = CN.CONTACTS[0]; S.calls = Object.assign({}, S.calls, { open: { id: c.id, left: CN.CALL.RING_T }, last: c.id }); showCall(c); } else if (act === 'accept') answerCall(true); else if (act === 'decline') answerCall(false); else if (act === 'soon') S.calls = Object.assign({}, S.calls, { t: 0.1, calm: 99 }); return { calls: Object.assign({}, S.calls), ringing: CN.isRinging(S.calls), onScene: !!S.callMesh && S.callMesh.parent === L.root, job: S.job ? S.job.type : null }; };
export const debugSearch = () => { if (!S) return null; const o = mySearch(); return { mine: o ? { x: +o.x.toFixed(1), z: +o.z.toFixed(1), r: +SR.radiusNow(o).toFixed(1), out: +o.out.toFixed(2) } : null, stars: S.sim.starsOf('me'), heat: +S.sim.heatOf('me').v.toFixed(1), seenT: +S.sim.heatOf('me').seenT.toFixed(1) }; };
export const debugSim = () => S ? { stars: S.sim.starsOf('me'), heat: S.sim.heatOf('me').v, cops: S.sim.activeCops().length, modes: S.sim.activeCops().map(c => c.st.mode), busted: S.busted, busts: S.busts, hidden: S.hidden, got: S.got, gators: S.sim.gators.length, rails: S.sim.rails.map(r => r.st.ph), events: S.sim.events.length } : null;
export function debugBustAs(reason) { if (S) bust({ id: 'me', reason: reason, x: 0, z: 0, yaw: 0 }); }   // test: śmierć albo areszt z podanym powodem
export function debugCopAt(x, z, dir) { if (!S) return -1; const c = S.sim.cops.find(q => !q.active); if (!c) return -1; S.sim.spawnCop(c, 0); c.bot.x = x; c.bot.z = z; c.bot.dir = dir || 0; return S.sim.cops.indexOf(c); }   // test: policjant w wybranym miejscu
export function debugHeat(v) { if (S) S.sim.addHeat('me', v); }
export function debugBust() { if (S) bust({ id: 'me', reason: 'cop', x: 0, z: 0 }); }
export const debugNet = (msg, from) => { if (S) onNet(msg, from); };   // test: wiadomość jakby przyszła od `from`
export const debugOutbox = () => S ? S.sent : [];
export const debugWeather = () => S ? { state: S.wx.state, rain: +S.wx.rain.toFixed(2), fog: +S.wx.fog.toFixed(2), bolts: S.weather.bolts, thunders: S.weather.thunders, mesh: S.weather.mesh.visible, n: S.weather.n, radio: S.radioText ? S.radioText.t : null } : null;
export const debugWx = (state, flash) => { if (!S) return; if (state) { S.wx.state = state; S.wx.hold = 1e6; } if (flash) { S.wx.flash = WX.WX.FLASH; S.weather.pending.push(0.1); S.weather.bolts++; } };
// ---------- AMMU-NATION I GRANATY (core/ammulogic.js): sklep za Bucks, broń i granaty przyznaje HOST, klient płaci lokalnie ----------
function buildAmmu() {
    S.ammuSpots = SH.ammuSpots(S.buildings); S.ammuSpot = S.ammuSpots[0] || null; S.ammuMsg = 'Pick a weapon. Step up to the counter.'; S.armAt = -99; S.ammuT = null; S.lazy = createLazyPanels();
    for (const sp of S.ammuSpots) S.lazy.add({ key: 'ammu:' + sp.id, x: sp.panel.x, z: sp.panel.z, make: () => {   // lada w każdym sklepie, ale panel (Terminal) powstaje tylko, gdy gracz jest blisko
        const tm = new Terminal((tm) => {
            tm.background(); tm.header('AMMU-NATION', AM.money(getBucks()), OK_COL);
            const arms = getArms(), ids = AM.ITEM_IDS;
            ids.forEach((id, i) => { const it = AM.AMMU.ITEMS[id], own = it.kind === 'weapon' && arms.owned.includes(id); tm.btn('a' + id, 24, 76 + i * 62, 380, 54, (own ? 'EQUIP ' : '') + it.name + '  ' + AM.money(own ? it.refill : it.price), () => armBuy(id), { size: 24, active: own }); tm.text(it.blurb, 420, 104 + i * 62, 18, AMBER_DIM, 'left'); });
            tm.text(S.ammuMsg, 24, 346, 20, AMBER, 'left'); tm.text('Grenades: ' + arms.gren + ' in pocket', 24, 376, 20, '#9aff60', 'left');
            tm.scanlines();
        }, 640, 420);
        const scr = tm.createMesh(1.7, 1.115); scr.position.set(sp.panel.x, sp.panel.y, sp.panel.z); scr.rotation.y = sp.panel.rot; tm.dirty = true; S.ammuT = tm; return tm;
    } });
}
function ammuSay(t) { S.ammuMsg = t; if (S.lazy) S.lazy.dirtyAll(); }
// Zakup: klient sprawdza odległość i odnowienie, płaci lokalnie (portfel jest lokalny) i prosi hosta o przyznanie przedmiotu; host sprawdza odległość z WŁASNEGO widoku głowy gracza
function armBuy(id) {
    if (!S || !S.ammuSpots || !S.ammuSpots.length || S.busted >= 0) return;
    camera.getWorldPosition(_p); const nr = SH.nearestOf(S.ammuSpots, _p.x, _p.z);   // najbliższa lada ze wszystkich sklepów
    if (!nr || nr.d > AM.AMMU.REACH) { ammuSay('Step closer to the counter.'); return; }
    const wait = AM.AMMU.COOLDOWN - (S.clock - S.armAt); if (wait > 0) { ammuSay('Wait ' + Math.ceil(wait) + ' s.'); return; }
    const r = AM.buyItem(getArms(), getBucks(), id);
    if (!r.ok) { ammuSay(r.reason === 'poor' ? 'Not enough Bucks.' : r.reason === 'full' ? 'Pockets full.' : 'Not available.'); return; }
    setArms(r.arms, r.bucks); S.armAt = S.clock;
    if (isAuth()) hostArm('me', id, headOf('me')); else send({ k: 'ev', kind: 'arm', item: id });
    ammuSay((r.reason === 'refill' ? 'Re-armed: ' : 'Bought: ') + AM.AMMU.ITEMS[id].name + ' (-' + AM.money(r.paid) + ')'); buzz('both', 0.4, 60);
}
function hostArm(id, item, head) {
    if (!S.ammuSpots || !S.ammuSpots.length) return; const st = S.gunS[id] || (S.gunS[id] = GU.newShooter()), nr = SH.nearestOf(S.ammuSpots, head && head.x, head && head.z); if (!nr) return;   // lada NAJBLIŻSZEGO sklepu, odległość z widoku hosta
    if (!AM.claimCheck(st.gunAt, item, head, nr.spot, S.clock, st.deadUntil).ok) return;
    const it = AM.AMMU.ITEMS[item]; if (it.kind === 'gren') st.gren = Math.min(AM.AMMU.GREN_MAX, (st.gren || 0) + it.qty); else GU.grantWeapon(st, item, S.clock);
    st.gunAt = S.clock; if (id === 'me' && it.kind !== 'gren') toast(it.name.toUpperCase() + '! ' + st.shells + ' rounds.', '#ffb060');
}
function buildGren() {
    const geo = new THREE.SphereGeometry(0.07, 8, 6), mat = new THREE.MeshStandardMaterial({ color: 0x2a3a22, roughness: 0.6 }), bg = new THREE.SphereGeometry(1, 12, 8), pool = [], mats = [mat];
    for (let i = 0; i < 4; i++) { const bm = new THREE.MeshBasicMaterial({ color: 0xffa030, transparent: true, opacity: 0.8, depthWrite: false }); mats.push(bm); const g = new THREE.Mesh(geo, mat), b = new THREE.Mesh(bg, bm); g.visible = b.visible = false; L.root.add(g, b); pool.push({ g, b, t: -1, f: null, by: '', boom: -1 }); }
    S.gr = { geos: [geo, bg], mats, pool, live: [], thrown: 0, blasts: 0 };
}
function throwSpawn(by, thr) {
    if (!S.gr) return; const slot = S.gr.pool.find(q => q.t < 0); if (!slot) return;
    slot.f = AM.flight(thr.o, thr.v, S.boxes); slot.t = 0; slot.by = by; slot.boom = -1; slot.g.visible = true; S.gr.live.push(slot); S.gr.thrown++;
}
// Host (albo solo): rzut granatem z widoku głowy rzucającego (początek najwyżej 2,5 m od głowy, odstęp 1,2 s, liczba granatów trzymana przez hosta)
function hostGrenade(id, thr) {
    const st = S.gunS[id] || (S.gunS[id] = GU.newShooter()), head = headOf(id); if (!head) return;
    if ((S.bustUntil[id] || 0) > S.clock || (id === 'me' && S.busted >= 0)) return;
    if (!AM.throwCheck(st, thr, head, S.clock).ok) return;
    S.sim.addEvent('shot', head.x, head.z); S.sim.addHeat(id, WL.eventHeat('shot'), 'shot');
    throwSpawn(id, thr); send({ k: 'gr', s: toNet(id), o: thr.o, v: thr.v });
}
// Rzut lokalnego gracza: lewy spust (VR) albo klawisz G; kierunek z ruchu lewej dłoni
function throwGrenade() {
    if (!S || S.busted >= 0 || S.leaving || !hands.L || (S.vehs && (S.vehs.driving() || S.vehs.passing()))) return;
    const me = S.gunS.me; if (!(me.gren > 0) || S.clock - (me.grAt || -99) < AM.GREN.COOLDOWN) return;
    hands.L.getWorldPosition(_p); camera.getWorldDirection(_d); const hv = S.punch && S.punch.hands.find(h => h.i === 0), v = AM.throwVelocity(hv ? hv.v : null, [_d.x, _d.y, _d.z]);
    const thr = AM.cleanThrow({ o: [_p.x, _p.y, _p.z], v: v }); if (!thr) return;
    me.gren--; me.grAt = S.clock; buzz(0, 0.5, 60);
    if (isAuth()) { me.gren++; hostGrenade('me', thr); } else { throwSpawn('me', thr); send({ k: 'gren', o: thr.o, v: thr.v }); }
}
// Zapłon (każdy klient: wygląd i dźwięk; host: obrażenia graczom i policji w promieniu, z uwzględnieniem osłony budynków)
function detonate(s) {
    const e = s.f.end; s.g.visible = false; s.b.visible = true; s.b.position.set(e[0], e[1], e[2]); S.gr.blasts++; SFX.boom(e);
    camera.getWorldPosition(_p); if (Math.hypot(_p.x - e[0], _p.z - e[2]) < 25) buzz('both', 0.9, 160);
    if (S.life) for (const k of S.life.runOver(e[0], e[2], 4, 0)) S.corp.spawn('ped' + (S.pedN = (S.pedN || 0) + 1), k.x, k.z, { kind: 'ped', yaw: Math.atan2(k.x - e[0], k.z - e[2]) });
    if (isAuth()) hostBlast(s.by, e);
}
function hostBlast(by, e) {
    S.sim.addEvent('shot', e[0], e[2]);
    const fr = GU.friendlyFire(S.mode), blocked = (hx, hy, hz) => AI2.lineBlocked([e[0], Math.max(0.5, e[1] + 0.4), e[2]], [hx, hy, hz], S.boxes), cand = [];
    { const hm = headOf('me'); if (hm && by !== 'me' && GM.canHurt(S.gm, by, 'me', fr)) cand.push({ id: 'me', head: hm, ign: S.busted >= 0 || S.clock < S.gunS.me.protectUntil || S.clock < S.gunS.me.deadUntil }); }
    for (const g of remotes()) { if (g.id === by || !GM.canHurt(S.gm, by, g.id, fr)) continue; const gs = S.gunS[g.id] || (S.gunS[g.id] = GU.newShooter()); cand.push({ id: g.id, head: g.head, ign: (S.bustUntil[g.id] || 0) > S.clock || S.clock < gs.protectUntil || S.clock < gs.deadUntil }); }
    for (const c of cand) {
        const d = Math.hypot(c.head.x - e[0], c.head.y - 0.6 - e[1], c.head.z - e[2]), dmg = AM.blastDamage(d); if (dmg <= 0 || c.ign || blocked(c.head.x, c.head.y - 0.5, c.head.z)) continue;
        const vs = S.gunS[c.id] || (S.gunS[c.id] = GU.newShooter()), r = GU.hurt(vs, dmg, S.clock); if (r.ignored) continue;
        if (c.id === 'me') { S.hurtT = 0.45; buzz('both', 0.9, 160); S.killer = { x: e[0], z: e[2] }; }
        if (r.dead) { const line = GU.feedLine(nameOf(by), nameOf(c.id), false).replace(' shot ', ' blew up '); pushFeed(line); send({ k: 'feed', t: line }); S.sim.addHeat(by, WL.eventHeat('kill'), 'kill'); bountyKill(by, c.id); const yaw = Math.atan2(c.head.x - e[0], c.head.z - e[2]); if (c.id === 'me') bust({ reason: 'shot', x: c.head.x, z: c.head.z, y: GN.bodyY(c.head.y), yaw: yaw }); else hostBust({ id: c.id, reason: 'shot', x: c.head.x, z: c.head.z, yaw: yaw }); }
    }
    S.sim.cops.forEach((c, k) => {
        if (!c.active) return; const d = Math.hypot(c.bot.x - e[0], 0.9 - e[1], c.bot.z - e[2]), dmg = AM.blastDamage(d); if (dmg <= 0 || blocked(c.bot.x, 0.9, c.bot.z)) return;
        c.hp = (c.hp === undefined ? GU.GUN.COP_HP : c.hp) - dmg; if (c.hp <= 0) { S.corp.spawn('c' + k, c.bot.x, c.bot.z, { kind: 'cop', yaw: Math.atan2(c.bot.x - e[0], c.bot.z - e[2]) }); S.sim.despawn(c); S.sim.addHeat(by, WL.eventHeat('kill'), 'kill'); }
    });
}
function grenTick(dt) {
    const G = S.gr; if (!G) return;
    for (const s of G.live) {
        s.t += Math.min(dt, 0.05);
        if (s.t < s.f.fuse) { const p = AM.posAt(s.f, s.t); s.g.position.set(p[0], p[1], p[2]); }
        else { if (s.boom < 0) { s.boom = 0; detonate(s); } s.boom += Math.min(dt, 0.05); const k = s.boom / 0.45; s.b.scale.setScalar(0.4 + k * AM.GREN.R * 0.5); s.b.material.opacity = Math.max(0, 0.85 * (1 - k)); if (k >= 1) { s.b.visible = false; s.t = -1; } }
    }
    G.live = G.live.filter(q => q.t >= 0);
}
// Host (albo solo): podniesienie skrzyni ze strzelbą, tylko z bliska (z WŁASNEGO widoku głowy gracza) i raz na minutę; broń przyznaje i trzyma host, goście dostają liczbę naboi w migawce (`sg`)
function hostGun(id, head) {
    if (!S.shotSpots || !S.shotSpots.length) return; const st = S.gunS[id] || (S.gunS[id] = GU.newShooter()), nr = SH.nearestOf(S.shotSpots, head && head.x, head && head.z); if (!nr) return;   // odległość liczy się od NAJBLIŻSZEJ skrzyni z widoku hosta
    if (!GU.pickupCheck(st, head, nr.spot, S.clock, WP.SHOTGUN.REACH, WP.SHOTGUN.COOLDOWN).ok) return;
    GU.grantShotgun(st, S.clock); if (id === 'me') toast('SHOTGUN! 8 shells. Hold the trigger hand like a pistol.', '#ffb060');
}
function hostExtra(g, kind, rq) {
    if (kind === 'gun') { hostGun(g.id, g.head); return; }
    if (kind === 'arm') { hostArm(g.id, rq.item, g.head); return; }
    if (kind === 'board') { hostBoard(g.id, rq.car, g.head); return; }
    if (kind === 'drive') { if (rq.route === 'drive') hostFree(g.id, rq.car, g.head); else hostDrive(g.id, rq.car, rq.route, g.head); return; }
    if (kind === 'dismount') { S.fleet = VL.endDriveBy(S.fleet, g.id); S.vehs.releaseDriver(g.id); S.vehs.removePass(g.id); return; }
    if (kind === 'deliver') { modeDeliver(g.id, S.bags.filter(b => b.holder === g.id).length); return; }
    const near = (pts, r) => pts.some(q => Math.hypot(g.head.x - q.x, g.head.z - q.z) < r), id = g.id, bank = S.buildings.filter(b => b.name === 'bank' && b.hollow), ps = X.powerSpot();
    if (kind === 'spray' && near(X.SPRAY.SPOTS, X.SPRAY.R + 3) && (S.sprayAt[id] || 0) <= S.clock) { S.sprayAt[id] = S.clock + 60; S.sim.heats[id] = { v: 0, seenT: 99 }; }
    else if (kind === 'alarm' && bank.some(bk => near([{ x: (bk.x0 + bk.x1) / 2, z: (bk.z0 + bk.z1) / 2 }], 20)) && (S.alarmAt[id] || 0) <= S.clock) { S.alarmAt[id] = S.clock + 5; S.sim.addHeat(id, X.GVAULT.HEAT, 'heist'); }
    else if (kind === 'heist' && (S.alarmAt[id] || 0) <= S.clock) { const all = S.heists ? HS.heistList(S.heists.spots()) : [], pick = rq.id ? all.filter(q => q.id === rq.id) : all, hb = pick.find(q => near([HS.centerOf(q.b)], HS.HEIST.ALARM_R)); if (hb) { const hc = HS.centerOf(hb.b); S.alarmAt[id] = S.clock + 5; S.sim.addHeat(id, HS.payoutOf(hb.id).heat, 'heist'); S.sim.addEvent('alarm', hc.x, hc.z); } }   // napad: id z żądania sprawdzone przez cleanRequest, odległość 20 m z widoku hosta
    else if (kind === 'outfit' && OF.hostAccepts({ shop: OF.nearShop(S.shops, g.head.x, g.head.z, 3), cdUntil: S.outCd[id] || 0, now: S.clock, stars: S.sim.starsOf(id), seenT: S.sim.heatOf(id).seenT })) { S.outCd[id] = S.clock + OF.OUTFIT.CD - 3; S.outUntil[id] = S.clock + OF.OUTFIT.FOR; if (S.sim.starsOf(id) > 0) S.sim.heats[id] = OF.dropStar(S.sim.heatOf(id)); }
    else if (kind === 'dis' && near(C.SAFEHOUSES, X.DISGUISE.R + 3)) { S.disUntil[id] = S.clock + X.DISGUISE.FOR; }
    else if (kind === 'power' && near([ps], 4) && S.powerLeft <= 0 && S.powerCd <= S.clock) { S.powerCd = S.clock + X.POWER.COOLDOWN + X.POWER.DARK_FOR; powerZone(X.POWER.DARK_FOR); S.powerOn = true; applyLights(); }
}
export const debugMode = () => S ? { gm: S.gm, ids: modeIds(), myRole: roleOf('me') } : null;
export const debugModeSet = (m, start) => { if (!S) return; setMode(m); if (start) toggleRound(); };
export const debugDismount = () => { if (S) dismountMe(); };
export const debugVeh = () => S ? { fleet: S.fleet, v: S.vehs.debug(), carCount: S.carCount } : null;
export const debugDriveInput = (gas, brake, steer) => { if (S) S.dbgIn = gas === null ? null : { gas, brake, steer }; };   // tylko testy: wejście jazdy zamiast VR i klawiszy
export const debugStartFree = (carId, who) => S ? hostFree(who || 'me', carId, who && who !== 'me' ? null : (camera.getWorldPosition(_p), { x: _p.x, z: _p.z })) : false;
export const debugPunch = (hand) => { if (!S || !S.punch) return null; S.punch.hands = hand ? [hand] : []; if (hand && S.life) { const k = S.life.punch(hand); if (k) S.punch.hits++; return !!k; } return null; };   // test: uderzenie z podanej dłoni
export const debugArm = (id) => { if (!S) return null; armBuy(id); return { arms: getArms(), bucks: getBucks(), weapon: S.gunS.me.weapon, shells: S.gunS.me.shells, gren: S.gunS.me.gren, msg: S.ammuMsg }; };
export const debugLazy = (x, z) => { if (!S) return null; if (x !== undefined) { if (S.lazy) S.lazy.update(0, x, z, true); if (S.gx && S.gx.lazyNow) S.gx.lazyNow(x, z); } return { ammu: S.lazy ? S.lazy.active() : [], gx: S.gx ? S.gx.debug().lazy : [], spots: (S.ammuSpots || []).map(a => ({ id: a.id, x: a.x, z: a.z, panel: a.panel })) }; };   // test (tests/ammus.mjs): wymusza leniwe panele dla pozycji
export const debugShotSpots = () => S ? (S.shotSpots || []).map(q => ({ id: q.id, x: q.x, y: q.y, z: q.z })) : null;
// test (tests/gtahome.mjs): kryjówka gracza; op: 'info' | 'lazy' (x, z) | 'buy' (id, poziom) | 'assign' (id, slot) | 'hidden' (x, y, z) | 'spawn' | 'fresh' (auto)
export const debugHome = (op, a, b, c) => { if (!S || !S.home) return null; if (op === 'lazy') S.home.lazyNow(a, b); else if (op === 'buy') S.home.buy(a, b); else if (op === 'assign') S.home.assign(a, b); else if (op === 'hidden') return S.home.hidden({ x: a, y: b, z: c }); else if (op === 'spawn') return S.home.spawn(); else if (op === 'owns') return S.home.owns(a); return Object.assign(S.home.debug(), { bucks: getBucks() }); };
export const debugAmmu = () => S ? { spot: S.ammuSpot, spots: (S.ammuSpots || []).length, bucks: getBucks(), arms: getArms(), gr: S.gr ? { thrown: S.gr.thrown, blasts: S.gr.blasts, live: S.gr.live.length } : null } : null;
export const debugThrow = () => { if (S) throwGrenade(); return S && S.gr ? S.gr.thrown : null; };
export const debugRequestFree = (carId) => { if (S) requestFree(carId); };   // test: dotknięcie drzwi kierowcy (prośba o kradzież, host rozstrzyga)
export const debugRequestBoard = (carId) => { if (S) requestBoard(carId); };   // test: dotknięcie miejsca pasażera
export const debugCruisers = () => S && S.ccF ? { host: isAuth(), cars: cruisers().map(c => [+c.x.toFixed(2), +c.z.toFixed(2), +c.yaw.toFixed(3), +c.v.toFixed(2)]), fx: S.ccfx.debug(), pins: Object.assign({}, S.ccPins), unloads: S.ccStat.unloads, bustsByPin: S.ccStat.pins, blockers: driveWorld(true).blockers.length } : null;   // dla testów
export const debugSmoke = () => S && S.smoke ? Object.assign(S.smoke.debug(), { sources: smokeList().length }) : null;
export const debugCarHp = (id, hp) => S && S.vehs ? (hp === undefined ? S.vehs.hpOf(id) : S.vehs.setHp(id, hp)) : null;
export const debugCruiserHp = (i, hp) => { if (S && S.ccF && S.ccF.cars[i]) S.ccF.cars[i].hp = hp; };
export const debugCruiserClear = () => { if (S && S.ccF) { S.ccF.cars.length = 0; S.ccPins = {}; } };
export const debugCruiserAdd = (x, z, yaw) => { if (S && S.ccF) { const c = CCl.newCar(S.ccF.nextId++, 0); c.x = x; c.z = z; c.yaw = yaw || 0; S.ccF.cars.push(c); } };
export const debugCarTo = (x, z, yaw) => !!S && S.vehs.teleport(x, z, yaw);
export const debugCarIdle = (id, t) => { if (S) S.vehs.testIdle(id, t); };
export const debugDriveExit = (on) => { if (S) S.dbgExit = !!on; };
export const debugDrive = () => S && S.vehs ? S.vehs.debug() : null;
export const debugDriveWorld = () => S ? driveWorld() : null;
export const debugAddPed = (x, z) => !!S && S.life.add(x, z);   // tylko dla testów: stojący przechodzień w znanym miejscu
export const debugCopMarks = () => S ? S.cmark.debug() : null;
export const debugCorpses = () => S ? Object.assign(S.corp.debug(), { hit: S.hitMark.text, hitT: S.hitMark.t }) : null;   // dla testów
export const debugCorpseAt = (id, x, z, kind, yaw) => { if (S) S.corp.spawn(id, x, z, { kind: kind || 'player', yaw: yaw || 0 }); };
export const debugMission = (ev, dt) => {   // tylko testy: ev = pola zdarzenia (reszta neutralna); bramki mutatora i rundy działają jak w grze
    if (!S) return null; const out = () => ({ run: S.mis.run, info: MSN.missionInfo(getGta()), missions: getGta().missions, targets: S.mis.T, say: S.mis.say.slice(), gated: missionGated() });
    if (!ev || missionGated()) return out();
    const mi = MSN.missionInfo(getGta()); if (S.mis.run.id !== mi.id) S.mis.run = MSN.newRun(getGta().missions);
    const r = missionApply(Object.assign({ stars: 0, x: 1e5, z: 1e5, car: '', bags: [], caseSolved: false, down: 0, busted: false, targets: S.mis.T }, ev), dt === undefined ? 0.1 : dt);
    return Object.assign(out(), { events: r.events });
};
export const debugContract = (ev) => { if (!S) return null; contractTick(0.1, 0, ev || undefined); const g = getGta(); return { picks: CTm.todayContracts(dailyDate()), done: g.contracts.done.slice(), date: g.contracts.date, run: S.ctr.run, info: CTm.contractInfo(g, dailyDate()) }; };
export const debugRequestDrive = (car, idx) => { if (S) requestDrive(car, idx); };
export const debugOut = (id) => { if (!S) return null; if (id) S.gm = Object.assign({}, S.gm, { out: Object.assign({}, S.gm.out, { [id]: true }) }); return { out: Object.keys(S.gm.out || {}), spectating: isSpectating(), busted: S.busted, cand: specCandidates().length }; };   // test: wymusza odpadnięcie gracza z rundy
export const debugGrip = () => S ? { rain: +S.wx.rain.toFixed(2), grip: +GRP.gripFor(S.wx.rain).toFixed(3), traffic: TRF.trafficMul(S.day.k, S.wx.rain), counts: S.life.counts, peds: S.life.debug().peds, cars: S.life.debug().cars } : null;   // test: mokra jezdnia i ruch wg pory dnia
export const debugDay = (t) => { if (!S) return null; if (typeof t === 'number') S.day.t = DAYL.cleanDay(t); return { t: +S.day.t.toFixed(1), k: +S.day.k.toFixed(3), phase: DAYL.phaseOf(S.day.t), fog: scene.fog.color.getHex(), sky: scene.background.getHex(), fogMul: +DREAD.fogMul.toFixed(3), sight: +S.sim.envSight.toFixed(3) }; };
export const debugSpikes = (nodes) => { if (!S) return null; if (Array.isArray(nodes)) S.spk.st = { nodes: SK.cleanSpikes(nodes), quiet: 0 }; return { nodes: S.spk.st.nodes, slow: S.spk.loc.slow, mul: SK.speedMul(S.spk.loc.slow), fx: S.spk.fx.debug() }; };
export const debugBlocks = (nodes) => { if (!S) return null; if (Array.isArray(nodes)) S.blocks = { nodes: BL.cleanBlocks(nodes), quiet: 0 }; return { nodes: S.blocks.nodes, quiet: S.blocks.quiet, fx: S.rbfx.debug() }; };
export const debugDriveAs = (who, car, route, head) => { if (S) hostDrive(who, car, route, head); };
export const debugBoxes = () => S ? S.boxes.length : 0;
export const debugBuildings = () => S ? S.buildings.map(b => ({ id: b.id, interior: b.interior || '', hollow: !!b.hollow, x0: b.x0, x1: b.x1, z0: b.z0, z1: b.z1, door: b.hollow ? b.hollow.door : '' })) : [];
export const debugGta = () => S ? Object.assign(S.gx.debug(), { night: S.nightPh, powerLeft: S.powerLeft, sight: S.sim.sightMul, extra: S.sim.extraCops, lamps: S.lampMesh ? S.lampMesh.visible : null, neonOn: S.neonMeshes.filter(n => n.m.visible).length, neonAll: S.neonMeshes.length, lightI: S.nlights.map(n => +n.l.intensity.toFixed(1)), dark: S.sim.darkZones.length, hear: S.sim.hearMul }) : null;
export const debugPhonePress = (id) => S && S.gx ? S.gx.phone.press(id) : false;   // telefon: to samo co kliknięcie laserem w przycisk
export const debugPhoneButtons = () => S && S.gx ? S.gx.phone.rects() : [];
export const debugGtaTouch = (fn) => import('../core/gtaprops.js').then(m => m.debugTouchProbe(fn));
export const debugGtaNight = (ph, left) => { if (S) { S.night = { ph: ph, left: left || 99 }; setNight(ph, false); } };   // left: czas fazy (testy dają 1e9, żeby noc nie wchodziła w drogę)
export const debugBillboards = () => S && S.bb ? S.bb.debug() : null;
export const debugLife = () => S && S.life ? Object.assign(S.life.debug(), { esc: +S.esc.toFixed(3), fog: +DREAD.fogMul.toFixed(3), dj: S.dj ? S.dj.t : null }) : null;
export const debugLifeStep = (n, dt, c) => { if (!S || !S.life) return null; for (let i = 0; i < n; i++) S.life.update(dt, c); return S.life.debug(); };   // test: krokuje żywe miasto z podanym wejściem (x, y, z, dx, dz)
export const debugLifeSeed = (n) => { if (S && S.life) S.life.seed(n); };
// Testy gangów (tests/gangs.mjs): stan, dodanie członka, krokowanie z podaną pozycją gracza, zdarzenie wrogości, trafienie gracza
export const debugGangs = () => S && S.gangs ? Object.assign(S.gangs.debug(), { gang: S.gangT.gang, state: S.gangT.state, rep: gangRep(), snap: S.gangs.snap(), guestView: S.gangs.debug().view, text: S.radioText ? S.radioText.t : null }) : null;
export const debugGangAdd = (gang, x, z, attack) => S && S.gangs ? S.gangs.add(gang, 'me', x, z, attack) : null;
export const debugGangStep = (n, dt, pos) => { if (!S || !S.gangs) return null; for (let i = 0; i < n; i++) { S.clock += dt; S.gangs.update(dt, { players: [{ id: 'me', x: pos.x, y: pos.y || 1.6, z: pos.z, head: { x: pos.x, y: pos.y || 1.6, z: pos.z }, rep: gangRep(), busted: S.busted >= 0 }], boxes: pos.noBoxes ? [] : S.boxes, cam: { x: pos.x, z: pos.z } }); gangTurfTick(dt); } return S.gangs.debug(); };
export const debugGangRep = (ev) => markRep(ev);
export const debugGangHit = (dmg) => { gangHurt('me', dmg, { x: 0, z: 0 }, 'dockrats'); return S.gunS.me.hp; };
export const debugGangApply = (list) => { if (S && S.gangs) { S.gangSnap = GA.cleanGangs(list); S.gangs.apply(S.gangSnap, 0.5, { x: 0, z: 0 }); return S.gangs.debug(); } return null; };
export const debugDj = (night, stars, busy) => { if (!S) return null; const r = DJM.djStep(Object.assign({}, S.dj, { t: 0 }), 0.1, { night: night || 'calm', storm: false, stars: stars || 0, caseOn: false, busy: !!busy, nick: 'test' }); return r.line; };
export const debugCops = () => S && S.sim ? Object.assign(S.sim.lodInfo(), { active: S.sim.activeCops().length, modes: S.sim.cops.map(c => c.show) }) : null;   // test i diagnostyka: ilu policjantów ma pełny model, sylwetkę i ile wywołań rysowania to kosztuje
export const debugStunts = () => S && S.stunts ? S.stunts.debug() : null;
export const debugStuntSpots = () => S && S.stunts ? S.stunts.spots : null;
export const debugStuntStep = (n, dt, c) => { if (!S || !S.stunts) return null; for (let i = 0; i < n; i++) S.stunts.update(dt, c); return S.stunts.debug(); };   // test: krokuje detektor lotu z podanym wejściem (x, y, z, grounded)
export const debugMystery = () => S && S.mystery ? S.mystery.debug() : null;
export const debugMysterySpots = () => S && S.mystery ? S.mystery.spots : null;
export const debugMysteryStep = (n, dt, c) => { if (!S || !S.mystery) return null; for (let i = 0; i < n; i++) S.mystery.update(dt, c); return S.mystery.debug(); };   // test: krokuje tajemnicę (x, y, z, dx, dz)
export const debugMysteryPress = (booth, k) => { if (S && S.mystery) S.mystery.press(booth, k); };
export const debugEnc = () => S && S.enc ? S.enc.debug() : null;
export const debugEncSpots = () => S && S.enc ? S.enc.spots : null;
export const debugEncStep = (n, dt, c) => { if (!S || !S.enc) return null; for (let i = 0; i < n; i++) S.enc.update(dt, c); return S.enc.debug(); };   // test: krokuje spotkania (x, y, z, dx, dy, dz)
export const debugEncForce = (kind, spot) => { if (S && S.enc) S.enc.force(kind, spot); };
export const debugEggs = () => S && S.eggs ? S.eggs.debug() : null;
export const debugEggSpots = () => S && S.eggs ? S.eggs.spots : null;
export const debugHeists = () => S && S.heists ? S.heists.debug() : null;   // test (tests/heists.mjs)
export const debugHeistStep = (n, dt) => { if (!S || !S.heists) return null; for (let i = 0; i < n; i++) { S.clock += dt; S.heists.update(dt, S.clock); } return S.heists.debug(); };
export const debugHeistSpots = () => S && S.heists ? S.heists.spots() : null;
export const debugEggStep = (n, dt, c) => { if (!S || !S.eggs) return null; for (let i = 0; i < n; i++) S.eggs.update(dt, c); return S.eggs.debug(); };   // test: krokuje jajka deterministycznie z podanym wejściem (x, y, z, speed, dx, dy, dz, mic, stars, ride, night)
export const debugGtaKey = (k, bank) => { if (S && S.gx && S.gx.press) S.gx.press(k, bank); };   // test: klawisz sejfu (opcjonalnie konkretnego banku)
export const debugHeli = () => S ? { mode: S.heli.mode, y: +S.heli.y.toFixed(1), x: +S.heli.x.toFixed(1), z: +S.heli.z.toFixed(1), eye: S.eyeOnMe, vis: S.heliV.root.visible, lx: +S.heli.lx.toFixed(1), lz: +S.heli.lz.toFixed(1) } : null;
export const debugGun = () => S ? { mesh: S.gunMesh ? { pistol: S.gunMesh.g.visible, sg: S.gunMesh.sg.visible } : null, weapon: S.gunS.me.weapon, shells: S.gunS.me.shells, spot: S.shotSpot ? { x: S.shotSpot.x, y: S.shotSpot.y, z: S.shotSpot.z } : null, hp: S.gunS.me.hp, ammo: S.gunS.me.ammo, mode: S.mode, shooters: Object.keys(S.gunS), feed: S.feed.map(f => f.s), hurt: S.hurtT } : null;
export const debugMon = () => S && S.mon ? { host: isAuth(), list: S.mon.list.map(m => Object.assign({}, m)), fx: S.monfx.debug(), d: Object.assign({}, S.mon.d), pend: S.mon.pend.slice() } : null;
export const debugMonFree = (x, z, r) => S ? monFree(x, z, r || 0.6) : false;
export const debugMonBoxes = (x, z, r) => S ? { n: S.boxes.length, hit: S.boxes.filter(q => q.y1 >= 0.6 && q.y0 <= 1.4 && x > q.x0 - r && x < q.x1 + r && z > q.z0 - r && z < q.z1 + r).slice(0, 4), ok: MN.pointFree([], x, z, r) } : null;
export const debugMonFace = () => facingOf('me');
export const debugMonDraw = () => S && S.monfx ? S.monfx.debug() : null;
export const debugMonSpawn = (kind, x, z) => { if (!S || !S.mon) return false; const n = ++S.mon.d.serial, b = kind === 'stalker' ? MN.newStalker(x, z, n) : MN.newBoss(kind, x, z, n); if (!b) return false; S.mon.list = S.mon.list.filter(m => m.id !== kind); S.mon.list.push(b); return true; };   // test: potwór w miejscu x, z
export const debugModeTime = (t) => { if (S) S.gm = Object.assign({}, S.gm, { t: t }); };   // test: ile sekund zostało w rundzie
export const debugPlanSet = (patch) => { if (S && S.plan) S.plan = Object.assign({}, S.plan, patch); return !!(S && S.plan); };   // test: wymusza etap planu
export const debugRace = () => S ? { race: S.race ? JSON.parse(JSON.stringify(S.race)) : null, gm: S.gm, fx: S.planFx.debug() } : null;
export const debugPlan = () => S ? { plan: S.plan ? JSON.parse(JSON.stringify(S.plan)) : null, gm: S.gm, fx: S.planFx.debug() } : null;
export const debugBounty = (id, amt) => { if (!S) return null; if (id !== undefined) S.bty = Object.assign({}, S.bty, { [id]: amt }); return { bty: Object.assign({}, S.bty), h: S.mon && Object.assign({}, S.mon.h), target: S.mon && S.mon.hTarget }; };
export const debugBountyKill = (killer, victim) => { if (!S) return false; bountyKill(killer, victim); return true; };
export const debugBountyPay = (amt, name) => { if (!S) return false; bountyPay(amt, name); return true; };
export const debugMonSet = (kind, patch) => { if (!S || !S.mon) return false; const i = S.mon.list.findIndex(m => m.id === kind); if (i < 0) return false; S.mon.list[i] = Object.assign({}, S.mon.list[i], patch); return true; };
export const debugShoot = (id, o, d) => { if (S) hostShot(id, { o, d }, false); };   // test: strzał jakby oddał go gracz `id` (host sprawdza jak dla prawdziwego)
export function debugRide(i) { if (S) S.forceRail = i; }
export function debugSpawnCop(x, z) { if (!S) return false; const c = S.sim.cops.find(q => !q.active); if (!c) return false; S.sim.spawnCop(c, AI2.nearestNode(S.sim.graph, x, z)); c.bot.x = x; c.bot.z = z; return true; }
export function debugTakeBag(id) { const b = S && S.bags.find(q => q.id === id && !q.got); if (!b) return false; giveBag(b, 'me'); return true; }
export function dispose() {
    stopSpectate(false); N.setSpectatorCheck(null);
    if (S && S.prevBP) { const bp = world.broadphase; world.removeEventListener('addBody', bp._addBodyHandler); world.removeEventListener('removeBody', bp._removeBodyHandler); world.broadphase = S.prevBP; S.prevBP.setWorld(world); }   // z powrotem domyślny SAP (odpina nasłuchiwacze broadphase poziomu)
    N.onLevelMsg(null); L.onTrigger = null;
    if (S && S.stream) S.stream.disposeAll();   // siatki i geometrie załadowanych kwartałów (ciała i przeszkody zwalnia clearLevel)
    if (S && S.heliV) S.heliV.dispose();
    if (S && S.weather) S.weather.dispose();
    if (S && S.bb) S.bb.dispose();
    if (S && S.life) S.life.dispose();
    if (S && S.gangs) S.gangs.dispose();
    if (S && S.rbfx) S.rbfx.dispose();
    if (S && S.spk) S.spk.fx.dispose();
    if (S && S.day && S.day.base) { if (S.day.base.fog !== null) scene.fog.color.setHex(S.day.base.fog); if (S.day.base.sky !== null) scene.background.setHex(S.day.base.sky); }
    if (S && S.ccfx) S.ccfx.dispose();
    if (S && S.monfx) S.monfx.dispose();
    if (S && S.planFx) S.planFx.dispose();
    if (S && S.smoke) S.smoke.dispose();
    if (S && S.cmark) S.cmark.dispose();
    if (S && S.corp) S.corp.dispose();
    N.clearDeadAvatars();
    if (S && S.stunts) S.stunts.dispose();
    if (S && S.mystery) S.mystery.dispose();
    if (S && S.enc) S.enc.dispose();
    if (S && S.heists) S.heists.dispose();
    if (S && S.eggs) S.eggs.dispose();
    if (S && S.gx) S.gx.dispose();
    if (S && S.vehs) S.vehs.dispose();
    if (S && S.callKey) window.removeEventListener('keydown', S.callKey);
    if (S && S.callT) { const i = terminals.indexOf(S.callT); if (i >= 0) terminals.splice(i, 1); S.callT.tex.dispose(); }
    if (S && S.mterm) { const i = terminals.indexOf(S.mterm); if (i >= 0) terminals.splice(i, 1); S.mterm.tex.dispose(); }
    if (S && S.sgCrate) { S.sgCrate.m.removeFromParent(); S.sgCrate.geo.dispose(); S.sgCrate.mat.dispose(); S.sgCrate = null; }
    if (S && S.gr) { for (const q of S.gr.pool) { q.g.removeFromParent(); q.b.removeFromParent(); } for (const g of S.gr.geos) g.dispose(); for (const m of S.gr.mats) m.dispose(); S.gr = null; }
    if (S && S.lazy) { S.lazy.dispose(); S.lazy = null; S.ammuT = null; }
    if (S && S.home) { S.home.dispose(); S.home = null; }   // zwalnia meble i panele, zdejmuje nadpisania miejsc parkowania (stan globalny w vehiclelogic.js)
    if (S && S.gunMesh) { S.gunMesh.g.removeFromParent(); S.gunMesh.sg.removeFromParent(); S.gunMesh.smg.removeFromParent(); S.gunMesh.rifle.removeFromParent(); for (const g of S.gunMesh.geos) g.dispose(); for (const m of S.gunMesh.mats) m.dispose(); }
    if (S) for (const f of S.fx) { f.l.geometry.dispose(); f.l.material.dispose(); }
    if (S) { S.sim.dispose(); S.scare.dispose(); S.hud.dispose(); for (const g of S.geos) g.dispose(); for (const m of S.mats) m.dispose(); for (const x of S.texs) x.dispose(); }
    S = null;
}
export const debugCorpseStep = (dt, n) => { if (S) for (let i = 0; i < (n || 1); i++) S.corp.update(dt); };
export const debugNear = (x, z, t) => { if (!S || !S.near) return null; const m = SECL.nearStep(S.near, x, z, t === undefined ? S.clock : t, secretState(''), S.nearPts); if (m) S.msg = { text: m.text, until: S.clock + SECL.NEAR.SHOW }; return { msg: m, shown: S.msg ? S.msg.text : null, told: Object.keys(S.near.told), points: S.nearPts.length }; };   // test: wywołuje krok bliskości z podanej pozycji (x, z) i czasu
