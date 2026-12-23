// ==========================================
// POZIOM 3: STUDNIA (The Well)
// Wąski szyb 4,6 x 4,6 m i 64 m wysokości. Od dołu podnosi się czarna maź z rękami.
// Ściany są śliskie, dobrze trzymają tylko kości, rury i półki. Kraty blokują drogę, dopóki nie
// pociągniesz za łańcuchy. Klapa na szczycie otwiera się najwcześniej po ponad 3 minutach.
// Multiplayer: wspólny układ i jedna maź dla całej drużyny (liczy ją host). Kraty i klapa też są wspólne.
// Złapany gracz ogląda resztę z góry; gdy złapani są wszyscy, cała drużyna zaczyna od nowa.
// ==========================================
import { THREE, CANNON, L, tex, camera, lighting, world, addCrispBlock, addStaticBody, scaleBoxUVs } from '../core/engine.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { LIGHT_PRESETS } from '../core/config.js';
import * as T from '../core/textures.js';
import { buildMannequin } from '../core/mannequin.js';
import { levelReward, recordTime, unlockAchievement, diffOf, isDaily, dailyDate } from '../core/economy.js';
import { createGhost } from '../core/runkit.js';
import { makeOozeMaterial } from '../core/liquids.js';
import { toast } from '../core/terminal.js';
import { hands, setPlayerPosition } from '../core/player.js';
import * as SFX from '../core/audio.js';
import { createEvents } from '../core/events.js';
import * as N from '../core/network.js';
import { ARRIVAL_FROM_WELL as ARRIVAL_WELL } from './levels.js';
import { buildDoor, createJumpscare, cameraPanel, panelBg, drawInstructions , introSeen, signTexture, takeRespawn } from '../core/levelkit.js';
import { PACE } from '../core/config.js';   // mnożnik tempa ruchu gracza (core/config.js): prędkości potworów skalowane razem z ruchem

// ---------- USTAWIENIA (trudność) ----------
const NP = LIGHT_PRESETS.night;
const HS = 2.3, TOP = 64;                  // pół szerokości szybu i wysokość wyjścia
const GRATES = [16, 32, 48];               // kraty na tych wysokościach
const PULLS_PER_GRATE = 1, HATCH_PULLS = 1;   // jedno pociągnięcie zielonej dźwigni otwiera kratę / klapę
const MIN_TIME = 190;                      // klapa na szczycie nie otworzy się wcześniej (ponad 3 minuty)
const INTRO_TIME = 10, RESTART_INTRO = 3;
const WALL_GRIP = 0.75, HOLD_GRIP = 1.0, PIPE_GRIP = 1.0;  // przyczepność: śliska ściana / kość / rura
const MOVE_SCALE = PACE;      // siła odepchnięć: jak w lobby
const MAX_UP = 6.5;                        // maks. prędkość w górę (m/s)
const EXTRA_GRAVITY = -3.0;                // ujemne = lżej niż w lobby (grawitacja 9 zamiast 12 m/s²)
const OOZE_SPEED = 0.16 * PACE, OOZE_ACCEL = 0.0004 * PACE;        // maź: prędkość startowa i przyspieszenie (m/s, m/s²); na Normal ok. 42 z 64 m, gdy po 190 s otwiera się klapa
const SURGE_MIN = 40, SURGE_MAX = 60, SURGE_HEIGHT = 1.5;
const SCARE_MIN = 22, SCARE_MAX = 38;      // co ile sekund jumpscare
const CRUMBLE_TIME = 3.0;                  // tyle wytrzyma pękająca kość
const SECOND_CHANCE_DROP = { easy: 12, normal: 4 };   // ułatwienie (tylko Easy i Normal): po złapaniu wracasz nad ostatnią otwartą kratę, a maź opada o tyle metrów
const REWARD_FIRST = 2500, REWARD_REPEAT = 250;
export const info = { id: 'well', name: 'The Well', spawn: [0, 1.0, 0.8] };

let S = null, restartFlag = false;
const _c = new THREE.Vector3(), _d = new THREE.Vector3();

// ---------- BUDOWA ----------
export function build() {
    const quick = restartFlag; restartFlag = false;
    const seed = L.levelSeed !== undefined ? L.levelSeed : (Math.random() * 1e9) | 0, R = T.mkRng(seed);
    L.levelId = 'well-' + seed;   // ten sam układ = ta sama studnia dla całej drużyny
    L.spawn = info.spawn.slice();
    L.bounds = { minX: -HS + 0.2, maxX: HS - 0.2, minZ: -HS + 0.2, maxZ: HS - 0.2, maxY: TOP + 2 };
    L.moveScale = MOVE_SCALE; L.maxUp = MAX_UP; L.noHeightTrack = true;
    S = {
        ghost: createGhost('well', { onlyDaily: true }), ev: createEvents('well'), df: diffOf('well'), clock: 0, playT: 0, introT: quick ? RESTART_INTRO : INTRO_TIME, phase: 'intro', ooze: -1.2, nextSurge: rnd(R, SURGE_MIN, SURGE_MAX), surge: 0,
        nextScare: rnd(R, SCARE_MIN, SCARE_MAX), scareT: -1, faller: null, reach: null, blackout: 0, caughtT: -1, leaving: false,
        grates: [], crumbles: [], hatch: null, hudT: 0, R: R, lastHand: [null, null],
        seed: seed, out: new Set(), spectator: false, lastHostMsg: -10, netT: 0, surgeNet: 0
    };
    N.onLevelMsg(onNet);
    buildShaft();
    buildHolds(R);
    GRATES.forEach((y) => S.grates.push(buildGrate(y)));
    buildHatch();
    buildLobbyDoor();
    buildOoze();
    buildScares();
    buildHud();
    buildIntro(quick);
    if (quick) toast('Again. Climb faster...', '#b8ffcf');
    if (S.df.id !== 'normal') toast('Difficulty: ' + S.df.name, S.df.color);
    if (isDaily('well')) toast('Daily Run ' + dailyDate() + ': same layout for everyone', '#7fe8ff');
}
function rnd(R, a, b) { return a + R() * (b - a); }
function setGrip(g) { L.obstacles[L.obstacles.length - 1].grip = g; return L.obstacles[L.obstacles.length - 1]; }

function buildShaft() {
    const root = L.root;
    addCrispBlock(0, -2.5, 0, 10, 5, 10, 0x8a8478, 0x0a0a08, tex.floor, { rough: tex.floorWet });
    // Śliskie ściany: mokry kamień
    const wallC = 0x6a705e;
    addCrispBlock(0, TOP / 2 + 1, -HS - 0.5, HS * 2 + 2, TOP + 6, 1, wallC, 0x0a120a); setGrip(WALL_GRIP);
    addCrispBlock(0, TOP / 2 + 1, HS + 0.5, HS * 2 + 2, TOP + 6, 1, wallC, 0x0a120a); setGrip(WALL_GRIP);
    addCrispBlock(-HS - 0.5, TOP / 2 + 1, 0, 1, TOP + 6, HS * 2, wallC, 0x0a120a); setGrip(WALL_GRIP);
    addCrispBlock(HS + 0.5, TOP / 2 + 1, 0, 1, TOP + 6, HS * 2, wallC, 0x0a120a); setGrip(WALL_GRIP);
    // Mokre zacieki na ścianach (połysk)
    const slime = new THREE.MeshStandardMaterial({ color: 0x1a2a14, roughness: 0.05, metalness: 0.2, transparent: true, opacity: 0.55, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    const R = T.mkRng(31), sl = [];
    for (let i = 0; i < 40; i++) {
        const side = (R() * 4) | 0, len = 2 + R() * 8, y = R() * TOP, t = (R() * 2 - 1) * (HS - 0.3), w = 0.15 + R() * 0.4;
        const g = new THREE.PlaneGeometry(w, len);
        if (side === 0) g.translate(t, y, -HS + 0.01);
        else if (side === 1) { g.rotateY(Math.PI); g.translate(t, y, HS - 0.01); }
        else if (side === 2) { g.rotateY(Math.PI / 2); g.translate(-HS + 0.01, y, t); }
        else { g.rotateY(-Math.PI / 2); g.translate(HS - 0.01, y, t); }
        sl.push(g);
    }
    root.add(new THREE.Mesh(mergeGeometries(sl), slime));
    // Świecące grzyby dla orientacji (bez dodatkowych świateł)
    const fung = [];
    for (let i = 0; i < 70; i++) {
        const side = (R() * 4) | 0, y = 1 + R() * (TOP - 2), t = (R() * 2 - 1) * (HS - 0.2), s = 0.04 + R() * 0.06;
        const p = side === 0 ? [t, y, -HS + 0.03] : side === 1 ? [t, y, HS - 0.03] : side === 2 ? [-HS + 0.03, y, t] : [HS - 0.03, y, t];
        fung.push(new THREE.SphereGeometry(s, 8, 6).translate(p[0], p[1], p[2]));
    }
    root.add(new THREE.Mesh(mergeGeometries(fung), new THREE.MeshBasicMaterial({ color: 0x5aff8a })));
    // Księżycowe światło z góry i lampy pod kratami
    const moon = new THREE.PointLight(0xa8c8ff, 40, 34, 1.6); moon.position.set(0, TOP + 1.5, 0); root.add(moon);
    for (const y of GRATES) { const l = new THREE.PointLight(0xffa860, 9, 9, 2); l.position.set(0, y - 0.8, 0); root.add(l); }
}

// Uchwyty: kości (dobre), rury, półki do odpoczynku i pękające kości
function buildHolds(R) {
    const boneMat = new THREE.MeshStandardMaterial({ color: 0xcfc2a8, roughness: 0.75, bumpMap: tex.plaster, bumpScale: 1 });
    const crackMat = new THREE.MeshStandardMaterial({ color: 0xa89a7c, roughness: 0.9, bumpMap: tex.plaster, bumpScale: 3 });
    const pipeMat = new THREE.MeshStandardMaterial({ map: tex.wall, color: 0x7a4a2a, metalness: 0.7, roughness: 0.45 });
    const wallPos = (side, t, y, out) => side === 0 ? [t, y, -HS + out] : side === 1 ? [t, y, HS - out] : side === 2 ? [-HS + out, y, t] : [HS - out, y, t];
    const sections = [0].concat(GRATES);
    for (let s = 0; s < sections.length; s++) {
        // Sekcja zaczyna się tuż pod poprzednią kratą, żeby po jej otwarciu było się czego chwycić
        const y0 = s === 0 ? 1.0 : sections[s] - 1.4, y1 = (s < GRATES.length ? GRATES[s] - 3.4 : TOP - 3.2);
        let y = y0 + 0.4, lastSide = -1;
        while (y < y1) {
            const n = 1 + (R() < 0.35 ? 1 : 0);
            for (let k = 0; k < n; k++) {
                let side = (R() * 4) | 0; if (side === lastSide) side = (side + 1 + ((R() * 3) | 0)) % 4;
                if (y < 3 && side === 1) side = 0;   // nie zasłaniaj drzwi do lobby na dole
                lastSide = side;
                const t = (R() * 2 - 1) * (HS - 0.6), roll = R();
                if (roll < 0.3) {   // półka
                    const p = wallPos(side, t, y, 0.45), horiz = side < 2;
                    addCrispBlock(p[0], p[1], p[2], horiz ? 1.8 : 0.9, 0.2, horiz ? 0.9 : 1.8, 0x5a5a52, 0x0a0a08); setGrip(HOLD_GRIP);
                } else if (roll < 0.28) {   // rura w poprzek szybu
                    const pz = (R() * 2 - 1) * (HS - 0.8), alongX = R() < 0.5;
                    const m = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, HS * 2, 10), pipeMat); m.castShadow = true;
                    if (alongX) { m.rotation.z = Math.PI / 2; m.position.set(0, y, pz); } else { m.rotation.x = Math.PI / 2; m.position.set(pz, y, 0); }
                    L.root.add(m);
                    addStaticBody(alongX ? 0 : pz, y, alongX ? pz : 0, new CANNON.Box(new CANNON.Vec3(alongX ? HS : 0.09, 0.09, alongX ? 0.09 : HS)), m, false); setGrip(PIPE_GRIP);
                } else {   // kość (co czwarta pęka)
                    const crumbly = R() < 0.08, p = wallPos(side, t, y, 0.3), horiz = side < 2;
                    const w = 0.9, d = 0.6;   // większe kości
                    const geo = new THREE.BoxGeometry(horiz ? w : d, 0.22, horiz ? d : w); scaleBoxUVs(geo, w, 0.22, d, 1);
                    const m = new THREE.Mesh(geo, crumbly ? crackMat : boneMat); m.position.set(p[0], p[1], p[2]); m.castShadow = true; L.root.add(m);
                    addStaticBody(p[0], p[1], p[2], new CANNON.Box(new CANNON.Vec3((horiz ? w : d) / 2, 0.11, (horiz ? d : w) / 2)), m, false);
                    const ob = setGrip(HOLD_GRIP);
                    if (crumbly) S.crumbles.push({ ob: ob, mesh: m, t: 0, falling: false, vy: 0 });
                }
            }
            y += 0.85 + R() * 0.35;   // gęsto rozmieszczone uchwyty
        }
    }
}

// Krata nad sekcją. Otwiera ją zielona dźwignia na ścianie pod kratą (nad półką).
function buildGrate(y) {
    const bars = [];
    for (let i = -5; i <= 5; i++) { bars.push(new THREE.BoxGeometry(0.06, 0.12, HS * 2).translate(i * 0.42, 0, 0)); bars.push(new THREE.BoxGeometry(HS * 2, 0.12, 0.06).translate(0, 0, i * 0.42)); }
    const g = new THREE.Group(); g.position.set(0, y, 0); L.root.add(g);
    const mesh = new THREE.Mesh(mergeGeometries(bars), new THREE.MeshStandardMaterial({ color: 0x3a2a20, metalness: 0.8, roughness: 0.55 })); mesh.castShadow = true; g.add(mesh);
    addStaticBody(0, y, 0, new CANNON.Box(new CANNON.Vec3(HS, 0.08, HS)), g, false);
    const ob = setGrip(0.6), body = ob.body;
    // Półki pod kratą (w dwóch rogach) i dźwignia nad pierwszą z nich
    for (const c of [[-(HS - 0.6), -(HS - 0.6)], [HS - 0.6, HS - 0.6]]) { addCrispBlock(c[0], y - 3.0, c[1] + Math.sign(c[1]) * 0.35, 1.2, 0.2, 1.0, 0x5a5a52, 0x0a0a08); setGrip(HOLD_GRIP); }
    const lever = makeLever(-(HS - 0.6), y - 1.75, -HS, 0);
    return { y: y, g: g, ob: ob, body: body, chains: [lever], pulls: 0, open: false, lift: 0 };
}
// Dźwignia na ścianie: zielona, podświetlona tabliczka "PULL". Złap kulkę (grip) i pociągnij w dół.
// rotY: 0 = ściana północna (dźwignia wystaje na +Z), -PI/2 = ściana wschodnia (wystaje na -X)
function makeLever(x, y, z, rotY) {
    const wall = new THREE.Group(); wall.position.set(x, y, z); wall.rotation.y = rotY; L.root.add(wall);
    const green = new THREE.MeshStandardMaterial({ color: 0x20c040, emissive: 0x10ff40, emissiveIntensity: 0.9, roughness: 0.4 });
    const plate = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.6, 0.06), new THREE.MeshStandardMaterial({ color: 0x1a1a1a, metalness: 0.7, roughness: 0.4 })); plate.position.z = 0.03; wall.add(plate);
    const frame = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.66, 0.03), green); frame.position.z = 0.015; wall.add(frame);
    const pivot = new THREE.Group(); pivot.position.set(0, 0, 0.07); pivot.rotation.x = -0.7; wall.add(pivot);
    const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.03, 0.5, 10), new THREE.MeshStandardMaterial({ color: 0x8a8a8a, metalness: 0.9, roughness: 0.3 }));
    arm.rotation.x = Math.PI / 2; arm.position.z = 0.25; pivot.add(arm);
    const knob = new THREE.Mesh(new THREE.SphereGeometry(0.07, 14, 10), green); knob.position.z = 0.5; pivot.add(knob);
    // Tabliczka PULL ze strzałką i pulsująca poświata
    const c = T.makeCanvas(256, 128), sx = c.getContext('2d');
    sx.fillStyle = '#041a08'; sx.fillRect(0, 0, 256, 128); sx.strokeStyle = '#40ff60'; sx.lineWidth = 6; sx.strokeRect(4, 4, 248, 120);
    sx.font = 'bold 64px sans-serif'; sx.textAlign = 'center'; sx.textBaseline = 'middle'; sx.fillStyle = '#60ff80'; sx.fillText('PULL \u2193', 128, 66);
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.25), new THREE.MeshBasicMaterial({ map: T.toTex(c, false), toneMapped: false })); sign.position.set(0, 0.55, 0.05); wall.add(sign);
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex.dot, color: 0x40ff60, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.7 }));
    glow.scale.set(1.4, 1.4, 1); glow.position.set(0, 0.2, 0.3); wall.add(glow);
    wall.updateMatrixWorld(true);
    const pos = new THREE.Vector3(0, Math.sin(0.7) * 0.5, 0.07 + Math.cos(0.7) * 0.5); wall.localToWorld(pos);
    return { handle: pivot, pos: pos, cool: 0, armed: [true, true], startY: [null, null], lever: true, glow: glow, done: false };
}
// Klapa na szczycie: zamknięta do MIN_TIME, potem trzy pociągnięcia łańcucha
function buildHatch() {
    const root = L.root, c = 0x4a4a44;
    // Strop wokół otworu 1.6 x 1.6
    addCrispBlock(0, TOP + 0.6, -(HS + 0.8) / 2 - 0.4, HS * 2, 1.2, HS - 0.8 + 0.8, c, 0x0a0a08);
    addCrispBlock(0, TOP + 0.6, (HS + 0.8) / 2 + 0.4, HS * 2, 1.2, HS - 0.8 + 0.8, c, 0x0a0a08);
    addCrispBlock(-(HS + 0.8) / 2 - 0.4, TOP + 0.6, 0, HS - 0.8 + 0.8, 1.2, 1.6, c, 0x0a0a08);
    addCrispBlock((HS + 0.8) / 2 + 0.4, TOP + 0.6, 0, HS - 0.8 + 0.8, 1.2, 1.6, c, 0x0a0a08);
    addCrispBlock(0, TOP + 4, 0, 6, 1, 6, c, 0x0a0a08);   // dach nad wyjściem
    const lid = new THREE.Group(); lid.position.set(-0.8, TOP + 0.05, 0); root.add(lid);
    const plate = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.1, 1.6), new THREE.MeshStandardMaterial({ map: tex.wall, color: 0x6a5a4a, metalness: 0.6, roughness: 0.5 }));
    plate.position.set(0.8, 0, 0); lid.add(plate);
    addStaticBody(0, TOP + 0.05, 0, new CANNON.Box(new CANNON.Vec3(0.8, 0.06, 0.8)), lid, false);
    const ob = setGrip(0.6);
    addCrispBlock(HS - 0.5, TOP - 2.6, 0, 1.0, 0.2, 1.6, 0x5a5a52, 0x0a0a08); setGrip(HOLD_GRIP);   // półka pod dźwignią klapy
    const lever = makeLever(HS, TOP - 1.4, 0.4, -Math.PI / 2); lever.glow.material.opacity = 0.15;
    S.hatch = { lid: lid, ob: ob, pulls: 0, open: false, lift: 0, chain: lever };
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex.dot, color: 0xa8c8ff, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.5 }));
    glow.scale.set(3, 3, 1); glow.position.set(0, TOP + 1.2, 0); root.add(glow);
    // Znak EXIT na ścianie szybu tuż pod klapą: wyjście na końcu wspinaczki
    const exitSign = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 0.375), new THREE.MeshBasicMaterial({ map: signTexture('EXIT', '#70ff90'), toneMapped: false }));
    exitSign.position.set(0, TOP - 0.3, -HS + 0.03); root.add(exitSign);
    const exitGlow = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex.dot, color: 0x60ff90, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.45 }));
    exitGlow.scale.set(2.6, 1.3, 1); exitGlow.position.set(0, TOP - 0.3, -HS + 0.1); root.add(exitGlow);
}
function buildLobbyDoor() {
    buildDoor({ x: 0, z: HS - 0.02, rotY: Math.PI, label: 'LOBBY', color: '#70ff90', wood: 0x6a7a6a, signY: 2.5,
        portal: { target: 'levels', spawn: ARRIVAL_WELL, onEnter: () => toast('Back to the levels') } });
}

// Maź z rękami
function buildOoze() {
    const geo = new THREE.PlaneGeometry(HS * 2, HS * 2, 24, 24); geo.rotateX(-Math.PI / 2);
    const mesh = new THREE.Mesh(geo, makeOozeMaterial());
    L.root.add(mesh);
    const armMat = new THREE.MeshStandardMaterial({ color: 0x050505, roughness: 0.08, metalness: 0.3 }), arms = [];
    for (let i = 0; i < 4; i++) {
        const a = new THREE.Group(), parts = [];
        const pts = [new THREE.Vector3(0, -0.5, 0), new THREE.Vector3(0.05, 0.4, 0.05), new THREE.Vector3(0, 1.1, 0.2), new THREE.Vector3(0.02, 1.5, 0.35)];
        for (let k = 0; k < 3; k++) { const d = new THREE.Vector3().subVectors(pts[k + 1], pts[k]); const c = new THREE.CylinderGeometry(0.06 - k * 0.012, 0.08 - k * 0.012, d.length(), 8); c.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize())); c.translate((pts[k].x + pts[k + 1].x) / 2, (pts[k].y + pts[k + 1].y) / 2, (pts[k].z + pts[k + 1].z) / 2); parts.push(c); }
        for (let f = 0; f < 4; f++) parts.push(new THREE.CylinderGeometry(0.006, 0.014, 0.28, 5).translate(0, 0.14, 0).rotateZ((f - 1.5) * 0.25).rotateX(0.4).translate(0.02, 1.5, 0.35));
        a.add(new THREE.Mesh(mergeGeometries(parts), armMat)); L.root.add(a); arms.push({ g: a, ph: Math.random() * 6, x: (Math.random() * 2 - 1) * (HS - 0.6), z: (Math.random() * 2 - 1) * (HS - 0.6) });
    }
    const light = new THREE.PointLight(0xff1a10, 6, 6, 2); L.root.add(light);
    S.oozeMesh = { mesh: mesh, geo: geo, arms: arms, light: light, base: geo.attributes.position.array.slice() };
}

// Jumpscare'y: twarz przed oczami, spadający manekin, ręka ze ściany w ciemności
function buildScares() {
    S.face = createJumpscare({});   // wspólny klocek z core/levelkit.js
    const fm = buildMannequin(T.mkRng(999)); fm.group.visible = false; L.root.add(fm.group); S.fallerMesh = fm.group;
    const arm = new THREE.Group(), parts = [];
    parts.push(new THREE.CylinderGeometry(0.05, 0.07, 1.2, 8).rotateX(Math.PI / 2).translate(0, 0, 0.6));
    for (let f = 0; f < 5; f++) parts.push(new THREE.CylinderGeometry(0.008, 0.015, 0.22, 5).rotateX(Math.PI / 2).translate((f - 2) * 0.025, 0, 1.3));
    arm.add(new THREE.Mesh(mergeGeometries(parts), new THREE.MeshStandardMaterial({ color: 0xd8d0c2, map: tex.plaster, roughness: 0.6 })));
    arm.visible = false; L.root.add(arm); S.reachMesh = arm;
}
function faceScare() { S.face.trigger(); }
function randomScare(p) {
    const r = S.R();
    if (r < 0.34) faceScare();
    else if (r < 0.67) {   // manekin spada obok gracza z wrzaskiem
        camera.getWorldDirection(_d);
        const x = Math.max(-HS + 0.5, Math.min(HS - 0.5, p.x + _d.x * 1.4)), z = Math.max(-HS + 0.5, Math.min(HS - 0.5, p.z + _d.z * 1.4));
        S.faller = { x: x, z: z, y: p.y + 10, v: 0, screamed: false };
        S.fallerMesh.visible = true; S.fallerMesh.rotation.set(Math.PI, S.R() * 6, 0.3);
    } else {               // ciemność, szept i ręka ze ściany tuż przy twarzy
        S.blackout = 1.4;
        camera.getWorldPosition(_c); camera.getWorldDirection(_d);
        SFX.whisper({ x: _c.x - _d.x * 0.6, y: _c.y, z: _c.z - _d.z * 0.6 });   // szept tuż za plecami
        const dists = [_c.z + HS, HS - _c.z, _c.x + HS, HS - _c.x], side = dists.indexOf(Math.min(...dists));
        const pos = side === 0 ? [_c.x, _c.y, -HS] : side === 1 ? [_c.x, _c.y, HS] : side === 2 ? [-HS, _c.y, _c.z] : [HS, _c.y, _c.z];
        const yaw = side === 0 ? 0 : side === 1 ? Math.PI : side === 2 ? Math.PI / 2 : -Math.PI / 2;
        S.reach = { t: 0, pos: pos, yaw: yaw };
    }
}

// HUD i instrukcja
function buildHud() { S.hud = cameraPanel(1024, 200, 0.42, 0.082, 0.2, -0.75, 990); }
function fmt(t) { t = Math.max(0, Math.ceil(t)); const m = Math.floor(t / 60), s = t % 60; return m + ':' + (s < 10 ? '0' : '') + s; }
function drawHud(p) {
    const x = S.hud.ctx;
    panelBg(S.hud, 'rgba(4,10,6,0.72)');
    x.textBaseline = 'middle'; x.textAlign = 'left';
    const h = Math.max(0, p.y - 0.35);
    x.font = 'bold 76px "Courier New", monospace'; x.fillStyle = '#d8ffe4'; x.fillText(Math.floor(h) + ' / ' + TOP + ' m', 30, 70);
    const gap = h - S.ooze;
    x.font = 'bold 36px "Courier New", monospace';
    x.fillStyle = gap < 3 ? '#ff4a2a' : (gap < 7 ? '#ffb030' : '#9fb3a8');
    x.fillText(S.phase === 'intro' ? 'Ooze: waiting' : 'Ooze ' + gap.toFixed(1) + ' m below', 560, 50);
    x.fillStyle = '#9fb3a8'; x.fillText('Time ' + fmt(S.playT), 560, 100);
    // Najbliższa przeszkoda nad graczem
    let msg = '', col = '#b8ffcf';
    const g = S.grates.find(gr => !gr.open && gr.y > h);
    if (S.spectator) { msg = 'You are out. Watch your team climb.'; col = '#ff6a4a'; }
    else if (S.surge > 0) { msg = 'The ooze surges!'; col = '#ff4a2a'; }
    else if (g && g.y - h < 6) { msg = 'Grate above! Grab the green PULL lever on the wall and pull it down'; col = '#60ff80'; }
    else if (!g && h > TOP - 6) {
        const left = MIN_TIME - S.playT;
        if (left > 0) { msg = 'The hatch is jammed. It loosens in ' + fmt(left); col = '#ffb030'; }
        else if (!S.hatch.open) { msg = 'Pull the green lever under the hatch'; col = '#60ff80'; }
        else msg = 'The hatch is open! Climb out!';
    }
    x.font = 'bold 28px "Courier New", monospace'; x.fillStyle = col; x.fillText(msg, 30, 162);
    S.hud.update();
}
const INTRO_LINES = [
    'Climb out of the well before the black ooze swallows you.',
    'The walls are slimy. Bones, pipes and ledges grip much better. Cracked bones crumble.',
    'Grates block the way. Find the glowing green PULL lever under each grate, grab it and pull it down.',
    'The hatch at the top stays jammed for a while. Keep climbing.',
    'Do not look down. Something is down there.',
    'The LOBBY door down here takes you back, until the ooze covers it.'
];
function buildIntro(quick) { S.intro = cameraPanel(1280, 760, 1.0, 0.594, -0.04, -1.05, 995); S.intro.last = -1; S.intro.quick = quick; }
function drawIntro(sec) {
    drawInstructions(S.intro, 'The Well', INTRO_LINES, 'The ooze starts rising in ' + sec + ' s',
        { bg: 'rgba(4,10,6,0.9)', border: '#3a8a5a', title: '#d8ffe4', text: '#dceee2', footer: '#ffb030', size: 32 });
}

// ---------- CO KLATKĘ ----------
function squeezing(h) { return h.userData.rig.target === 1.0; }
// Dźwignia: ściśnij zieloną kulkę (grip) i pociągnij dłoń w dół o 30 cm
function pullCheck(ch, dt) {
    ch.cool = Math.max(0, ch.cool - dt);
    if (ch.done) return false;
    ch.glow.material.opacity = 0.45 + 0.35 * Math.sin(S.clock * 5);
    let pulled = false;
    [hands.L, hands.R].forEach((h, i) => {
        if (!h || pulled) return;
        const near = h.position.distanceTo(ch.pos) < 0.45;
        if (squeezing(h) && (near || ch.startY[i] !== null)) {
            if (ch.startY[i] === null && near && ch.armed[i]) ch.startY[i] = h.position.y;
            if (ch.startY[i] !== null) {
                const drop = ch.startY[i] - h.position.y;
                ch.handle.rotation.x = -0.7 + Math.max(0, Math.min(1, drop / 0.3)) * 1.4;
                if (drop > 0.3 && ch.cool <= 0) { pulled = true; ch.cool = 0.8; ch.armed[i] = false; ch.startY[i] = null; }
            }
        } else { ch.startY[i] = null; ch.armed[i] = true; ch.handle.rotation.x += (-0.7 - ch.handle.rotation.x) * Math.min(1, dt * 6); }
    });
    if (pulled) { ch.done = true; ch.handle.rotation.x = 0.7; ch.glow.visible = false; }   // dźwignia zostaje na dole
    return pulled;
}
function caught() {
    if (S.caughtT >= 0 || S.spectator) return;
    S.caughtT = 0; faceScare();
    toast('The ooze dragged you down...', '#ff4a2a');
}

// ---------- DRUŻYNA (wspólna maź, kraty i klapa) ----------
function teammates() {
    const out = [];
    for (const id in N.playersState) { if (id === N.myId()) continue; const st = N.playersState[id]; if (st && st.lvl === L.levelId) out.push(id); }
    return out;
}
function isAuthority() {
    if (N.NET.mode !== 'guest') return true;
    const hs = N.hostState();
    return !(hs && hs.lvl === L.levelId && S.clock - S.lastHostMsg < 1.5);
}
function onNet(msg, from) {
    if (!S || !msg) return;
    if (N.NET.mode === 'host') {
        if (msg.k === 'pull') applyPull(msg.g);
        else if (msg.k === 'out') { S.out.add(from); checkAllOut(); }
        return;
    }
    if (msg.k === 'restart') { restartTeam(); return; }
    if (msg.k !== 'st') return;
    S.lastHostMsg = S.clock;
    S.oozeNet = msg.y; S.playT = msg.pt;
    if (msg.sg && !S.surgeNet) SFX.roar(1.0, { x: 0, y: msg.y, z: 0 });
    S.surgeNet = msg.sg; S.surge = msg.sg ? 1 : 0;
    if (S.phase === 'intro' && msg.pt > 0) { S.phase = 'play'; S.introT = Math.min(S.introT, 0.01); }
    (msg.gp || []).forEach((n, i) => { const g = S.grates[i]; if (g) while (g.pulls < n) applyPull(i); });
    while (S.hatch.pulls < (msg.hp || 0)) applyPull(-1);
}
// Pociągnięcie łańcucha kraty (g = numer kraty) albo klapy (g = -1)
function applyPull(gi) {
    if (gi === -1) {
        const H = S.hatch; if (H.open) return;
        H.chain.done = true; H.chain.handle.rotation.x = 0.7; H.chain.glow.visible = false;
        H.pulls++; SFX.creak(0.6, { x: 0, y: TOP, z: 0 });
        if (H.pulls >= HATCH_PULLS) {
            H.open = true; SFX.bang({ x: 0, y: TOP, z: 0 }); toast('The hatch is open!', '#b8ffcf');
            const i = L.obstacles.indexOf(H.ob); if (i >= 0) L.obstacles.splice(i, 1);
            if (H.ob.body) world.removeBody(H.ob.body);
        }
        return;
    }
    const g = S.grates[gi]; if (!g || g.open) return;
    for (const lv of g.chains) { lv.done = true; lv.handle.rotation.x = 0.7; lv.glow.visible = false; }
    g.pulls++; SFX.creak(0.6, { x: 0, y: g.y, z: 0 }); g.g.position.y = g.y + g.pulls * 0.03;
    if (g.pulls >= PULLS_PER_GRATE) {
        g.open = true; SFX.bang({ x: 0, y: g.y, z: 0 }); toast('The grate slides open!', '#b8ffcf'); if (S.df.checkpoints) toast('Checkpoint saved', '#7fc47f');
        const i = L.obstacles.indexOf(g.ob); if (i >= 0) L.obstacles.splice(i, 1);
        world.removeBody(g.body);
    }
}
function localPull(gi) { if (isAuthority()) applyPull(gi); else { SFX.creak(0.4, hands.R ? hands.R.position : null); N.sendLevelMsg({ k: 'pull', g: gi }); } }
function checkAllOut() {
    if (N.NET.mode !== 'host') return;
    const team = ['me'].concat(teammates());
    if (team.every(id => S.out.has(id))) { N.sendLevelMsg({ k: 'restart' }); setTimeout(restartTeam, 1200); }
}
function restartTeam() {
    if (!S || S.leaving) return;
    S.leaving = true; restartFlag = true;
    toast('Everyone was taken. The well resets...', '#ff4a2a');
    S.ctx.goto('well', null, { seed: S.seed, noFollow: true });
}
function broadcast() {
    const me = N.myId();
    N.sendLevelMsg({ k: 'st', y: S.ooze, pt: S.playT, sg: S.surge > 0 ? 1 : 0, gp: S.grates.map(g => g.pulls), hp: S.hatch.pulls, out: [...S.out].map(id => id === 'me' ? me : id) });
}
function win() {
    if (S.leaving) return;
    S.leaving = true;
    toast('You climbed out!', '#7fc47f');
    levelReward('well', REWARD_FIRST, REWARD_REPEAT, 'escape from the well');
    S.ghost.finish(recordTime('well', S.playT), S.playT);
    if (S.playT < 270) unlockAchievement('well_climber');
    S.ctx.goto('levels', ARRIVAL_WELL);
}

export function update(dt, t, ctx) {
    if (!S || S.leaving) return;
    S.ctx = ctx; S.clock += dt;
    S.ev.update(dt, S.phase === 'play' && S.caughtT < 0);
    S.ghost.tick(dt, ctx.body.position, S.phase === 'play' && S.caughtT < 0 && !S.spectator);
    const body = ctx.body, p = body.position, h = p.y - 0.35;
    body.velocity.y -= EXTRA_GRAVITY * dt;   // studnia ciągnie w dół

    if (S.introSkip === undefined) { S.introSkip = introSeen('well'); if (S.introSkip) S.introT = Math.min(S.introT, 3); }   // samouczek tylko za pierwszym razem
    if (S.introT > 0) {
        S.introT -= dt;
        const sec = Math.max(0, Math.ceil(S.introT));
        if (sec !== S.intro.last) { S.intro.last = sec; drawIntro(sec); }
        S.intro.mesh.visible = S.introT > 0 && !S.introSkip;
        if (S.introT <= 0) { S.phase = 'play'; SFX.roar(0.6, { x: 0, y: S.ooze, z: 0 }); toast('Climb!', '#b8ffcf'); }
    }

    const auth = isAuthority();
    if (S.phase === 'play') {
        if (auth) {
            S.playT += dt;
            // Maź: stały przyrost + nagłe skoki (liczy host albo gracz solo)
            let rise = (OOZE_SPEED + OOZE_ACCEL * S.playT) * S.df.speed * dt;
            S.nextSurge -= dt;
            if (S.nextSurge <= 0) { S.nextSurge = rnd(S.R, SURGE_MIN, SURGE_MAX) * (S.df.id === 'nightmare' ? 0.55 : 1); S.surge = 2.5; SFX.roar(1.0, { x: 0, y: S.ooze, z: 0 }); }   // ryk spod nóg
            if (S.surge > 0) { S.surge -= dt; rise += SURGE_HEIGHT * (S.df.id === 'nightmare' ? 1.5 : 1) / 2.5 * dt; }   // Nightmare: fale częstsze (x0,55 czasu) i wyższe (x1,5)
            S.ooze = Math.min(TOP - 2, S.ooze + rise);
            if (N.NET.mode === 'host') { S.netT -= dt; if (S.netT <= 0) { S.netT = 0.2; broadcast(); } }
        } else if (S.oozeNet !== undefined) S.ooze += (S.oozeNet - S.ooze) * Math.min(1, dt * 6);   // maź od hosta
        if (!S.spectator && h < S.ooze + 0.1) caught();
        // Jumpscare'y co jakiś czas
        S.nextScare -= dt;
        if (S.nextScare <= 0 && S.caughtT < 0 && !S.spectator) { S.nextScare = rnd(S.R, SCARE_MIN, SCARE_MAX); randomScare(p); }
    }

    // Kraty i klapa
    for (const g of S.grates) {
        if (g.open) { if (g.lift < 1) { g.lift = Math.min(1, g.lift + dt * 0.7); g.g.position.x = g.lift * (HS * 2 + 0.3); } continue; }
        for (const ch of g.chains) if (!S.spectator && pullCheck(ch, dt)) localPull(S.grates.indexOf(g));
    }
    const H = S.hatch;
    if (!H.open && !S.spectator && S.playT >= MIN_TIME && pullCheck(H.chain, dt)) localPull(-1);
    if (H.open && H.lift < 1) { H.lift = Math.min(1, H.lift + dt); H.lid.rotation.z = H.lift * 1.8; }
    if (H.open && !S.spectator && h > TOP + 0.1) { win(); return; }

    // Pękające kości: dotyk dłonią albo stanie na nich
    for (const c of S.crumbles) {
        if (c.falling) { c.vy -= 12 * dt; c.mesh.position.y += c.vy * dt; c.mesh.rotation.x += dt * 3; if (c.mesh.position.y < S.ooze - 1) c.mesh.visible = false; continue; }
        const b = c.ob.box3;
        let load = (hands.L && b.distanceToPoint(hands.L.position) < 0.3) || (hands.R && b.distanceToPoint(hands.R.position) < 0.3);
        if (!load && Math.abs(p.y - 0.35 - b.max.y) < 0.15 && p.x > b.min.x - 0.3 && p.x < b.max.x + 0.3 && p.z > b.min.z - 0.3 && p.z < b.max.z + 0.3) load = true;
        if (load) {
            c.t += dt; c.mesh.position.x += (Math.random() - 0.5) * 0.01;
            if (c.t > CRUMBLE_TIME) {
                c.falling = true; SFX.ballHit(0.6, c.mesh.position);
                const i = L.obstacles.indexOf(c.ob); if (i >= 0) L.obstacles.splice(i, 1);
                if (c.ob.body) world.removeBody(c.ob.body);
            }
        }
    }

    // Maź: falowanie powierzchni i ręce
    const O = S.oozeMesh, pa = O.geo.attributes.position, base = O.base;
    for (let i = 0; i < pa.count; i++) { const bx = base[i * 3], bz = base[i * 3 + 2]; pa.setY(i, S.ooze + Math.sin(bx * 3 + t * 2) * 0.06 + Math.cos(bz * 2.6 + t * 1.7) * 0.06); }
    pa.needsUpdate = true; O.geo.computeVertexNormals();
    O.light.position.set(0, S.ooze + 0.5, 0); O.light.intensity = 4 + Math.sin(t * 3) * 1.5;
    for (const a of O.arms) {
        const reach = Math.max(0, Math.min(1, 1 - (h - S.ooze) / 6));   // ręce wyciągają się, gdy jesteś blisko
        a.g.position.set(a.x + Math.sin(t * 0.7 + a.ph) * 0.3, S.ooze - 0.4 + reach * 0.9 + Math.sin(t * 2 + a.ph) * 0.1, a.z);
        a.g.rotation.set(Math.sin(t * 1.3 + a.ph) * 0.3, t * 0.2 + a.ph, Math.cos(t * 1.1 + a.ph) * 0.3);
    }

    // Spadający manekin
    if (S.faller) {
        const f = S.faller; f.v += 18 * dt; f.y -= f.v * dt;
        S.fallerMesh.position.set(f.x, f.y, f.z); S.fallerMesh.rotation.y += dt * 4;
        if (!f.screamed && f.y < p.y + 2.5) { f.screamed = true; SFX.stinger({ x: f.x, y: f.y, z: f.z }); }
        if (f.y < S.ooze - 3) { S.fallerMesh.visible = false; S.faller = null; }
    }
    // Ręka ze ściany w ciemności
    if (S.blackout > 0) S.blackout -= dt;
    if (S.reach) {
        const r = S.reach; r.t += dt;
        if (r.t > 0.9 && !S.reachMesh.visible) { S.reachMesh.visible = true; SFX.scare(); }
        const k = Math.max(0, Math.min(1, (r.t - 0.9) / 0.15));
        S.reachMesh.position.set(r.pos[0], r.pos[1] - 0.1, r.pos[2]); S.reachMesh.rotation.y = r.yaw;
        S.reachMesh.scale.set(1, 1, 0.1 + k * 0.6);
        if (r.t > 1.9) { S.reachMesh.visible = false; S.reach = null; }
    }
    lighting.headLamp.intensity = S.blackout > 0 ? 0 : NP.flashlight.intensity;

    S.face.update(dt);
    if (S.caughtT >= 0) {
        S.caughtT += dt;
        body.velocity.set(0, -1, 0);
        if (S.caughtT > 1.5) {
            S.caughtT = -1;
            if (teammates().length > 0) {
                // Drużyna gra dalej: złapany ogląda z góry, aż ktoś wygra albo złapią wszystkich
                S.spectator = true; toast('You are out. Watch your team...', '#ff6a4a');
                if (N.NET.mode === 'host') { S.out.add('me'); checkAllOut(); } else N.sendLevelMsg({ k: 'out' });
            } else {
                // Ułatwienie: jeśli otwarłeś już jakąś kratę, wracasz nad nią, a maź opada
                const last = S.grates.filter(g => g.open).pop();
                if (last && isAuthority() && takeRespawn(S)) {
                    setPlayerPosition(-(HS - 0.6), last.y - 2.4, -(HS - 0.6) - 0.2);   // na półce pod łańcuchem tej kraty
                    S.ooze = Math.max(-1.2, Math.min(S.ooze, last.y - 3) - (SECOND_CHANCE_DROP[S.df.id] || SECOND_CHANCE_DROP.normal));
                    toast('The well spits you back out... Climb!', '#b8ffcf');
                } else { S.leaving = true; restartFlag = true; ctx.goto('well', null, N.NET.mode === 'solo' ? undefined : { seed: S.seed, noFollow: true }); return; }
            }
        }
    }
    if (S.spectator) { body.position.set(0, Math.min(TOP - 1, Math.max(2, S.ooze + 6)), 0); body.velocity.set(0, 0, 0); }
    S.hudT -= dt; if (S.hudT <= 0) { S.hudT = 0.12; drawHud(p); }
}

export const testState = () => S;   // dla testów: dostęp do stanu poziomu
export function dispose() {
    if (S && S.ghost) S.ghost.dispose();
    if (S && S.ev) S.ev.dispose();
    if (S) for (const o of [S.face, S.hud, S.intro]) if (o) o.dispose();
    L.moveScale = 1; L.maxUp = 99; L.noHeightTrack = false;
    N.onLevelMsg(null);
    S = null;
}
