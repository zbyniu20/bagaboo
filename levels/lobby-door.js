// ==========================================
// DODATEK DO LOBBY: drzwi do poziomów, lustro, czerwona trasa Parkour King i napis z nazwą gry
// ==========================================
import { THREE, L, tex, camera, addStaticBody, CANNON } from '../core/engine.js';
import { Reflector } from 'three/addons/objects/Reflector.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { LP, GFX, isStaffName } from '../core/config.js';
import * as T from '../core/textures.js';
import { toast } from '../core/terminal.js';
import { createHead, createGorillaTorso, createGorillaArm, createRealHand, poseHand, placeArm, buildHat, addRoleTag, ULTIMATE_SCALE, animateFace } from '../core/avatar.js';
import { emoteState, emotePose } from '../core/emotes.js';
import { myVoice } from '../core/network.js';
import { getLook, onLookChange, unlockItem, recordTime, unlockAchievement } from '../core/economy.js';
import { hands } from '../core/player.js';
import { MOD } from '../core/modstate.js';
import * as SFX from '../core/audio.js';
import { buildDoor as buildDoor3 } from '../core/levelkit.js';

const DOOR_X = 4, SILENCE_X = -5, WELL_X = 9.5, LAVA_X = -10, WALL_Z = 14.97;    // drzwi w południowej ścianie, na podłodze
const STAFF_Z = 8;   // drzwi pokoju szefa w zachodniej ścianie
export const ARRIVAL = [DOOR_X, 1.2, 13.2];          // tu pojawia się gracz po powrocie z labiryntu
export const ARRIVAL_SILENCE = [SILENCE_X, 1.2, 13.2];   // ...po powrocie z trybu Cisza
export const ARRIVAL_WELL = [WELL_X, 1.2, 13.2];         // ...po powrocie ze Studni
export const ARRIVAL_GAMES = [LAVA_X, 1.2, 13.2];        // ...z salonu BagaBoo Games
export const ARRIVAL_STAFF = [-13.2, 1.2, STAFF_Z];      // ...z pokoju szefa
export const ARRIVAL_LEVELS = [DOOR_X, 1.2, 13.2];       // ...z pokoju LEVELS
const WARDROBE_X = -3;                                   // drzwi do szatni w północnej ścianie
export const ARRIVAL_WARDROBE = [WARDROBE_X, 1.2, -13.2];   // ...z szatni
const LAUNDRY_Z = 1.5;   // drzwi do Pralni we wschodniej ścianie
export const ARRIVAL_LAUNDRY = [13.2, 1.2, LAUNDRY_Z];   // ...i z Pralni
const HOME_Z = -7.5;                                     // drzwi do Mojego Pokoju we wschodniej ścianie
export const ARRIVAL_HOME = [13.2, 1.2, HOME_Z];         // ...i z Mojego Pokoju
const MIRROR = { x: -14.93, z: 2.75, w: 1.6, h: 2.3 };   // lustro na zachodniej ścianie, obok sklepu
const MIRROR_LAYER = 5;                          // warstwa widoczna tylko w lustrze (twoja głowa i tułów)
const ENV = LP.envIntensity;
let mirror = null, me = null, lookHooked = false, mirTick = 0, mirDone = -1;   // mirTick: numer klatki (rośnie w update), mirDone: klatka, w której odbicie już narysowano
const _p = new THREE.Vector3(), _q = new THREE.Quaternion(), _e = new THREE.Euler();

// Wołane przed budową lobby: manekiny nie staną przed drzwiami ani przed lustrem
export function prebuild() {
    L.reserved.push([DOOR_X, 13.4, 3.0], [SILENCE_X, 13.4, 3.0], [WELL_X, 13.4, 3.0], [LAVA_X, 13.4, 2.6], [-13.4, STAFF_Z, 2.6], [13.4, LAUNDRY_Z, 2.6], [-13.6, MIRROR.z, 2.6], [12, -13.4, 2.2], [WARDROBE_X, -13.4, 2.8], [13.4, HOME_Z, 2.6]);
}

export function build() {
    // Wszystkie poziomy mają wejście w pokoju LEVELS
    buildDoor(DOOR_X, 'LEVELS', '#ff6a40', 0xff3010, 'levels', 'Choose your nightmare...');
    buildDoor3({ x: LAVA_X, z: WALL_Z, rotY: Math.PI, label: 'BAGABOO GAMES', font: 'bold 54px serif', color: '#d080ff', glow: 0xa040ff, rust: true, signY: 3.5, signZ: 0.32, hanging: true, collider: true, ao: true,
        portal: { target: 'games', onEnter: () => toast('Welcome to BagaBoo Games', '#d080ff') } });
    // Pokój szefa: wchodzi tylko gracz z nickiem z listy STAFF_NAMES (config.js); inni tylko na zaproszenie
    buildDoor3({ x: -14.97, z: STAFF_Z, rotY: Math.PI / 2, label: 'STAFF ONLY', color: '#ffd27a', glow: 0xffb040, wood: 0x4a3020, signY: 2.7, collider: true, ao: true,
        portal: { target: 'staff', opts: { noFollow: true }, cond: () => isStaffName(getLook().name), deny: 'Staff only. Ask the game owner for an invite.', onEnter: () => toast('Welcome to the staff room', '#ffd27a') } });
    // Szatnia: podgląd i przymierzanie wszystkich kosmetyków, zdjęcia
    buildDoor3({ x: WARDROBE_X, z: -14.97, rotY: 0, label: 'WARDROBE', color: '#ffd27a', glow: 0xffb040, rust: true, signY: 3.5, signZ: 0.32, hanging: true, collider: true, ao: true,
        portal: { target: 'wardrobe', onEnter: () => toast('Welcome to the wardrobe', '#ffd27a') } });
    // Mój Pokój: prywatny pokój z meblami kupowanymi za Bagabucks; gdy host tam wchodzi, goście idą za nim w odwiedziny
    buildDoor3({ x: 14.97, z: HOME_Z, rotY: -Math.PI / 2, label: 'MY ROOM', color: '#9fe8ff', glow: 0x40b0ff, rust: true, signY: 3.5, signZ: 0.32, hanging: true, collider: true, ao: true,
        portal: { target: 'home', onEnter: () => toast('Welcome to your room', '#9fe8ff') } });
    buildMirror();
    buildRoute();
    buildTitle();
}

// Drzwi w południowej ścianie (wspólny klocek z core/levelkit.js)
function buildDoor(DX, label, textCol, glowCol, target, msg) {
    buildDoor3({ x: DX, z: WALL_Z, rotY: Math.PI, label: label, color: textCol, glow: glowCol, rust: true, signY: 3.5, signZ: 0.32, hanging: true, collider: true, ao: true,
        portal: { target: target, onEnter: () => toast(msg, textCol) } });
}

// Lustro: odbija lobby, twoje dłonie oraz twoją głowę z czapką i okularami
function buildMirror() {
    const g = new THREE.Group(); g.position.set(MIRROR.x, 0, MIRROR.z); g.rotation.y = Math.PI / 2; L.root.add(g);
    const gold = new THREE.MeshStandardMaterial({ color: 0x8a6a2a, metalness: 0.9, roughness: 0.35, envMapIntensity: Math.max(0.6, ENV) });
    const y0 = 0.25, W = MIRROR.w, H = MIRROR.h, b = 0.1;
    const add = (geo, x, y) => { const m = new THREE.Mesh(geo, gold); m.position.set(x, y, 0.05); m.castShadow = true; g.add(m); };
    add(new THREE.BoxGeometry(W + 2 * b, b, 0.08), 0, y0 - b / 2);
    add(new THREE.BoxGeometry(W + 2 * b, b, 0.08), 0, y0 + H + b / 2);
    add(new THREE.BoxGeometry(b, H, 0.08), -W / 2 - b / 2, y0 + H / 2);
    add(new THREE.BoxGeometry(b, H, 0.08), W / 2 + b / 2, y0 + H / 2);
    const back = new THREE.Mesh(new THREE.PlaneGeometry(W, H), new THREE.MeshStandardMaterial({ color: 0x1a1c1e, metalness: 0.9, roughness: 0.15 }));
    back.position.set(0, y0 + H / 2, 0.02); g.add(back);
    mirror = new Reflector(new THREE.PlaneGeometry(W, H), { textureWidth: GFX.mirror, textureHeight: Math.round(GFX.mirror * 1.44), color: 0xb0b0b0, clipBias: 0.003, multisample: 0 });
    mirror.position.set(0, y0 + H / 2, 0.03); g.add(mirror);
    // Warstwa lustra (twoja postać) musi być włączona na kamerze odbicia. Od three.js r16x Reflector nie ma już mirror.camera: kamera odbicia to klon kamery renderu,
    // tworzony przy pierwszym użyciu (getReflectionCamera), więc włączamy warstwę na każdym takim klonie (także na starszych wersjach: mirror.camera).
    if (mirror.camera) mirror.camera.layers.enable(MIRROR_LAYER);
    if (mirror.getReflectionCamera) { const grc = mirror.getReflectionCamera; mirror.getReflectionCamera = function (cam) { const rc = grc.call(this, cam); rc.layers.enable(MIRROR_LAYER); return rc; }; }
    // Twoje prawdziwe dłonie znikają tylko na czas renderu lustra (zamiast nich widać kopie, które potrafią wykonywać emotki)
    const mirrorRender = mirror.onBeforeRender;
    // KOSZT lustra: Reflector rysuje CAŁĄ scenę jeszcze raz, a w VR (ArrayCamera) osobno dla każdego oka i z MSAA 4x, więc lustro mocno laggowało. Teraz: bez MSAA, jedno odbicie na klatkę (drugie oko używa
    // tej samej tekstury: różnica to kilka centymetrów rozstawu oczu przy lustrze oddalonym o metry) i w VR odświeżane co drugą klatkę (w pozostałych klatkach zostaje poprzednie odbicie z jego macierzą).
    mirror.onBeforeRender = function (renderer) {
        if (mirDone === mirTick) return;
        if (renderer && renderer.xr && renderer.xr.isPresenting && (mirTick & 1)) return;
        mirDone = mirTick;
        const hv = [hands.L && hands.L.visible, hands.R && hands.R.visible];
        if (hands.L) hands.L.visible = false; if (hands.R) hands.R.visible = false;
        try { mirrorRender.apply(this, arguments); }
        catch (e) { mirror.visible = false; console.warn('Mirror disabled after a render error:', e && e.message); }   // błąd w VR nie może przerywać całej klatki
        finally { if (hands.L) hands.L.visible = hv[0]; if (hands.R) hands.R.visible = hv[1]; }
    };
    addStaticBody(MIRROR.x + 0.05, 1.4, MIRROR.z, new CANNON.Box(new CANNON.Vec3(0.06, 1.4, W / 2 + b)), g, false);
    buildMe(getLook());
    if (!lookHooked) { lookHooked = true; onLookChange((look) => { if (me) buildMe(look); }); }
}
// Twoja postać goryla: niewidoczna dla ciebie, widoczna tylko w lustrze
function buildMe(look) {
    if (me) for (const o of [me.head, me.torso, me.armL, me.armR, me.handL, me.handR]) L.root.remove(o);
    const head = createHead(look, false), torso = createGorillaTorso(look), armL = createGorillaArm(look), armR = createGorillaArm(look);
    const sc = look.skin === 'ultimate' ? ULTIMATE_SCALE : 1;   // ultimate admin w lustrze też jest 2 razy większy
    head.scale.setScalar(sc); torso.scale.setScalar(sc);
    if (sc > 1) for (const a of [armL, armR]) a.geometry = a.geometry.clone().scale(sc, 1, sc);
    addRoleTag(head, look);   // napis z rolą widać też w lustrze
    // Dłonie w lustrze to osobne kopie (warstwa lustra): pokazują te same ruchy co twoje, a podczas emotki wykonują ją, więc widzisz ją w lustrze
    const handL = createRealHand(true, look), handR = createRealHand(false, look); handL.scale.setScalar(sc); handR.scale.setScalar(sc);
    for (const o of [head, torso, armL, armR, handL, handR]) { o.traverse(c => c.layers.set(MIRROR_LAYER)); L.root.add(o); }
    me = { head: head, torso: torso, armL: armL, armR: armR, handL: handL, handR: handR, drop: 0.35 * sc, sc: sc, sz: 1 };
}

// ---------- CZERWONA TRASA "PARKOUR KING" ----------
// Bardzo trudna: małe uchwyty, duże odstępy, śliskie ściany obok. Trzeba dotknąć 3 punktów kontrolnych
// w jednym podejściu (dotknięcie podłogi = od nowa), a na końcu korony. Nagroda: skórka Parkour King.
const ROUTE = [
    [12.0, 1.4, -14.6, 1], [10.8, 2.3, -14.6], [9.4, 3.1, -14.6], [8.0, 4.0, -14.6], [6.4, 4.6, -14.6], [5.0, 5.6, -14.6],
    [3.4, 6.3, -14.6], [1.8, 7.3, -14.6], [0.4, 8.0, -14.6, 1], [-1.2, 8.9, -14.6], [-2.9, 9.6, -14.6], [-4.4, 10.6, -13.4],
    [-6.2, 11.4, -14.6], [-7.6, 12.5, -13.0], [-9.4, 13.2, -14.6], [-10.6, 14.4, -13.4, 1], [-14.6, 15.3, -12.0], [-13.0, 16.2, -10.8], [-14.6, 17.0, -12.4]
];
const FINAL = [-12.9, 17.9, -13.7];
const SLIPPERY_WALL = 0.45;   // ściany przy trasie (północna i zachodnia) są śliskie
let route = null;
function buildRoute() {
    // Śliskie ściany: bez uchwytów trudno się po nich wspinać
    for (const o of L.obstacles) { const b = o.box3; if ((b.max.z <= -14.9 && b.min.z < -19) || (b.max.x <= -14.9 && b.min.x < -19 && b.min.z < 0)) o.grip = SLIPPERY_WALL; }
    const red = new THREE.MeshStandardMaterial({ color: 0xc01010, emissive: 0xff1a0a, emissiveIntensity: 0.55, roughness: 0.4 });
    const holds = [], dots = [], ropes = [], redG = [];
    ROUTE.forEach((r, i) => {
        const [x, y, z, cp] = r, onX = x <= -14.5, floating = !onX && z > -14;
        // Większe platformy: na ścianie 0.9 x 0.8 m, wiszące 1 x 1 m, punkty kontrolne 1.1 x 1.1 m
        const sx = cp ? 1.1 : (onX ? 0.8 : (floating ? 1.0 : 0.9)), sz = cp ? 1.1 : (onX ? 0.9 : (floating ? 1.0 : 0.8));
        const mat = cp ? new THREE.MeshStandardMaterial({ color: 0xff2a10, emissive: 0xff2a10, emissiveIntensity: 1.0, roughness: 0.3 }) : red;
        let m = null;   // zwykłe stopnie łączymy w jedną siatkę (jedno wywołanie rysowania); punkty kontrolne zostają osobno, bo zmieniają kolor
        if (cp) { m = new THREE.Mesh(new THREE.BoxGeometry(sx, 0.25, sz), mat); m.position.set(x, y, z); m.castShadow = true; L.root.add(m); } else redG.push(new THREE.BoxGeometry(sx, 0.25, sz).translate(x, y, z));
        addStaticBody(x, y, z, new CANNON.Box(new CANNON.Vec3(sx / 2, 0.125, sz / 2)), m, false);
        holds.push({ mesh: m, ob: L.obstacles[L.obstacles.length - 1], cp: !!cp, mat: mat });
        if (floating) ropes.push(new THREE.CylinderGeometry(0.008, 0.008, 19.9 - y, 4).translate(x, (19.9 + y) / 2, z));
        if (i > 0) { const p = ROUTE[i - 1]; for (let k = 1; k < 5; k++) { const t = k / 5; dots.push(new THREE.SphereGeometry(0.035, 6, 4).translate(p[0] + (x - p[0]) * t, p[1] + (y - p[1]) * t, p[2] + (z - p[2]) * t)); } }
    });
    const redM = new THREE.Mesh(mergeGeometries(redG), red); redM.castShadow = true; L.root.add(redM); redG.forEach(g => g.dispose());
    const last = ROUTE[ROUTE.length - 1];
    for (let k = 1; k < 5; k++) { const t = k / 5; dots.push(new THREE.SphereGeometry(0.035, 6, 4).translate(last[0] + (FINAL[0] - last[0]) * t, last[1] + (FINAL[1] - last[1]) * t, last[2] + (FINAL[2] - last[2]) * t)); }
    L.root.add(new THREE.Mesh(mergeGeometries(dots), new THREE.MeshBasicMaterial({ color: 0xff3020 })));
    if (ropes.length) L.root.add(new THREE.Mesh(mergeGeometries(ropes), new THREE.MeshStandardMaterial({ color: 0x1a1a1a, metalness: 0.8 })));
    // Platforma z koroną
    const plat = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.25, 1.9), new THREE.MeshStandardMaterial({ color: 0x8a1010, emissive: 0x400000, metalness: 0.4, roughness: 0.4 }));
    plat.position.set(FINAL[0], FINAL[1], FINAL[2]); plat.castShadow = true; L.root.add(plat);
    addStaticBody(FINAL[0], FINAL[1], FINAL[2], new CANNON.Box(new CANNON.Vec3(0.95, 0.125, 0.95)), plat, false);
    const ped = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.16, 0.4, 16), new THREE.MeshStandardMaterial({ color: 0x1a1a1a, metalness: 0.8, roughness: 0.3 }));
    ped.position.set(FINAL[0], FINAL[1] + 0.32, FINAL[2]); L.root.add(ped);
    const crown = buildHat('crown'); crown.scale.setScalar(2.6); crown.position.set(FINAL[0], FINAL[1] + 0.12, FINAL[2]); L.root.add(crown);
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex.dot, color: 0xffc840, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.7 }));
    glow.scale.set(2, 2, 1); glow.position.set(FINAL[0], FINAL[1] + 0.9, FINAL[2]); L.root.add(glow);
    const light = new THREE.PointLight(0xffc840, 5, 5, 2); light.position.set(FINAL[0], FINAL[1] + 1.2, FINAL[2]); L.root.add(light);
    // Tabliczka przy starcie
    const sc = T.makeCanvas(1024, 384), x = sc.getContext('2d');
    x.fillStyle = '#120404'; x.fillRect(0, 0, 1024, 384);
    x.strokeStyle = '#ff2a10'; x.lineWidth = 8; x.strokeRect(10, 10, 1004, 364);
    x.textAlign = 'center'; x.textBaseline = 'middle';
    x.font = 'bold 92px serif'; x.fillStyle = '#ff3a20'; x.shadowColor = '#ff2a10'; x.shadowBlur = 20; x.fillText('PARKOUR KING ROUTE', 512, 110); x.shadowBlur = 0;
    x.font = '38px sans-serif'; x.fillStyle = '#f0d8d0';
    x.fillText('Follow the red holds to the crown.', 512, 210);
    x.fillText('Touch all 3 bright checkpoints in one climb.', 512, 262);
    x.fillText('Touch the floor and you start over.', 512, 314);
    const st = new THREE.CanvasTexture(sc); st.colorSpace = THREE.SRGBColorSpace;
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(2.0, 0.75), new THREE.MeshBasicMaterial({ map: st, toneMapped: false })); sign.position.set(12.2, 0.75, -14.88); L.root.add(sign);
    route = { holds: holds, cps: holds.filter(h => h.cp), next: 0, crown: crown, glow: glow, msgT: 0 };
}
function resetRoute() {
    route.next = 0;
    for (const h of route.cps) { h.mat.color.set(0xff2a10); h.mat.emissive.set(0xff2a10); }
}
function updateRoute(dt, t, p) {
    if (!route || !hands.L) return;
    route.msgT = Math.max(0, route.msgT - dt);
    route.crown.rotation.y = t * 0.8;
    route.glow.material.opacity = 0.5 + 0.25 * Math.sin(t * 3);
    for (let i = 0; i < route.cps.length; i++) if (i >= route.next) route.cps[i].mat.emissiveIntensity = 0.7 + 0.4 * Math.sin(t * 5 + i);
    if (route.next > 0 && p.y < 0.6) { resetRoute(); toast('You touched the floor. Back to the start!', '#ff6a4a'); }
    const near = (b) => b.distanceToPoint(hands.L.position) < 0.3 || b.distanceToPoint(hands.R.position) < 0.3;
    const cp = route.cps[route.next];
    route.clock = (route.clock || 0) + dt;
    if (cp && near(cp.ob.box3)) {
        if (route.next === 0) route.startT = route.clock;   // czas liczony od pierwszego punktu kontrolnego
        route.next++; cp.mat.color.set(0x30ff60); cp.mat.emissive.set(0x20c040);
        SFX.fuse(); toast('Checkpoint ' + route.next + '/' + route.cps.length, '#7fc47f');
    }
    _p.set(FINAL[0], FINAL[1] + 0.5, FINAL[2]);
    if (hands.L.position.distanceTo(_p) < 0.55 || hands.R.position.distanceTo(_p) < 0.55) {
        if (route.next >= route.cps.length) {
            const time = route.clock - route.startT;
            recordTime('route', time);
            if (time < 90) unlockAchievement('route_rush');
            unlockItem('badge', 'crown');
            if (unlockItem('skin', 'king')) { SFX.fuse(); toast('PARKOUR KING unlocked! Skin and badge are on you now.', '#ffd27a'); }
            else if (route.msgT <= 0) toast('Route done in ' + Math.floor(time / 60) + ':' + String(Math.floor(time % 60)).padStart(2, '0'), '#ffd27a');
            route.msgT = 4; resetRoute();
        } else if (route.msgT <= 0) { toast('Touch all 3 red checkpoints in one climb first', '#ff6a4a'); route.msgT = 4; }
    }
}

// ---------- NAPIS NA ŚCIANIE ----------
function buildTitle() {
    const c = T.makeCanvas(2048, 360), tx = new THREE.CanvasTexture(c); tx.colorSpace = THREE.SRGBColorSpace;
    const draw = () => {
        const x = c.getContext('2d');
        x.clearRect(0, 0, 2048, 360);
        x.textAlign = 'center'; x.textBaseline = 'middle';
        x.font = '210px Creepster, "Chiller", serif'; x.fillStyle = '#b00000'; x.shadowColor = 'rgba(255,60,0,0.9)'; x.shadowBlur = 40;
        x.fillText('BagaBoo VR', 1024, 140); x.shadowBlur = 0;
        const w = x.measureText('BagaBoo VR').width, R = T.mkRng(7);
        for (let i = 0; i < 26; i++) { const dx = 1024 - w / 2 + R() * w, len = 20 + R() * 70; x.fillStyle = 'rgba(150,0,0,0.9)'; x.fillRect(dx, 200, 5 + R() * 6, len); x.beginPath(); x.arc(dx + 4, 200 + len, 6, 0, 7); x.fill(); }
        x.font = 'italic 64px Georgia, serif'; x.fillStyle = '#e8dcc8'; x.shadowColor = 'rgba(0,0,0,0.8)'; x.shadowBlur = 10;
        x.fillText('made by BoyIsGamer', 1024, 318); x.shadowBlur = 0;
        tx.needsUpdate = true;
    };
    draw();
    if (document.fonts && document.fonts.load) document.fonts.load('210px Creepster').then(draw).catch(() => {});
    const m = new THREE.Mesh(new THREE.PlaneGeometry(14.5, 2.55), new THREE.MeshBasicMaterial({ map: tx, transparent: true, toneMapped: false, depthWrite: false }));
    m.position.set(0, 17.9, -14.9); L.root.add(m);
    for (const gx of [-4.5, 0, 4.5]) {
        const g = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex.dot, color: 0xff2a10, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.25 }));
        g.scale.set(7, 3, 1); g.position.set(gx, 17.9, -14.7); L.root.add(g);
    }
}

export function update(dt, t, ctx) {
    if (ctx && ctx.pos) updateRoute(dt, t, ctx.pos);
    if (!mirror) return;
    camera.getWorldPosition(_p); camera.getWorldQuaternion(_q);
    // Lustro liczy odbicie tylko, gdy stoisz blisko i przed nim (oszczędza wydajność)
    mirTick++;
    mirror.visible = _p.x > MIRROR.x + 0.2 && Math.hypot(_p.x - MIRROR.x, _p.z - MIRROR.z) < 8;
    if (me && mirror.visible) {
        me.head.position.copy(_p); me.head.quaternion.copy(_q);
        // Dłonie: kopie twoich, a gdy trwa emotka, układane przez emotePose (to samo, co widzą inni gracze)
        const em = emoteState();
        if (hands.L && hands.R) {
            for (const [m, h] of [[me.handL, hands.L], [me.handR, hands.R]]) { m.position.copy(h.position); m.quaternion.copy(h.quaternion); if (m.userData.rig && h.userData.rig) m.userData.rig.target = h.userData.rig.target; }
        }
        if (em) emotePose(me, em.id, em.t);
        poseHand(me.handL.userData.rig, 1 / 60); poseHand(me.handR.userData.rig, 1 / 60);
        _e.setFromQuaternion(me.head.quaternion, 'YXZ');
        const sz = MOD.size;   // BagaBooModMenu SIZE: lustro pokazuje większego / mniejszego goryla (głowa, tułów, dłonie i grubość ramion), nie tylko inną długość rąk
        if (me.sz !== sz) { me.sz = sz; for (const o of [me.head, me.torso]) o.scale.setScalar(me.sc * sz); me.armL.userData.thick = me.armR.userData.thick = sz; }
        for (const m of [me.handL, me.handR]) m.scale.setScalar(me.sc * sz);
        me.torso.position.set(me.head.position.x, me.head.position.y - me.drop * sz, me.head.position.z); me.torso.rotation.set(0, _e.y, 0);
        const v = myVoice(); animateFace(me.head, v.level, v.pitch, 1 / 60);   // w lustrze usta ruszają się, gdy mówisz
        me.torso.updateMatrixWorld(true);
        placeArm(me.armL, me.torso, -1, me.handL); placeArm(me.armR, me.torso, 1, me.handR);
    }
}
export function dispose() {
    if (mirror) { mirror.dispose(); mirror = null; }
    me = null; route = null;
}
