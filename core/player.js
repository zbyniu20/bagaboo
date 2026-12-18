// ==========================================
// GRACZ: ruch rękami, kolizje, anty-ślizg, chwytanie piłek i lin, dłonie
// ==========================================
import * as RC from './recoverlogic.js';
import { warn } from './warn.js';
import { diagNote } from './diag.js';
import { THREE, CANNON, scene, camera, playerRig, renderer, world, L, GROUP, physicsMat, containBall } from './engine.js';
import { SETTINGS } from './settings.js';
import { createRealHand, poseHand } from './avatar.js';
import { track } from './economy.js';
import { initPointers, clickPointer } from './terminal.js';
import { sendObjectMove } from './network.js';
import { buzz } from './haptics.js';
import { handTap } from './audio.js';
import { handMat, tapStrength } from './artlogic.js';
import { MOD, BOOST_MULT, FLY_SPEED, PERSONAL, capMul } from './modstate.js';   // BagaBooModMenu: boost, fly, noclip i size (domyślnie wyłączone)
import { SPEC } from './spectatelogic.js';
import { TUT } from './tutoriallogic.js';
import { newDive, diveStep, slideSpeed, slideVy } from './divelogic.js';
import { glideK, GLIDE, isUpright } from './glidelogic.js';
import * as BL from './bodylogic.js';

const radius = 0.35, gorillaStanceOffset = 0.35;   // widok wyżej, bo długie ręce goryla i tak sięgają podłogi
const POWER = 1.0;            // siła trampolin i limit prędkości (1.0 = normalnie)
// Ruch w stylu Gorilla Tag: dłoń dotykająca powierzchni jest "przyklejona", a ciało przesuwa się
// o tyle, o ile przesuniesz dłoń. Po oderwaniu dłoni ciało leci z prędkością ostatnich ruchów ręki.
const JUMP_MULT = 1.1;        // mnożnik prędkości po oderwaniu dłoni
const MAX_JUMP_SPEED = 7.5;   // maksymalna prędkość wyrzutu (m/s): szybki bieg, skok na ok. 2,5 m
// Długie ręce goryla: dłoń w grze jest 1,55 raza dalej od barku niż kontroler w rzeczywistości.
// Dzięki temu łatwo sięgasz podłogi i robisz dłuższe "kroki" rękami, więc biegasz szybciej.
const ARM_SCALE = 1.55, SHOULDER_DROP = 0.25;
// Ślizg na brzuchu: rozpędź się, przykucnij nisko (głowa blisko podłogi) i jedziesz po podłodze, prawie bez hamowania.
// W trakcie ślizgu możesz "wiosłować" dłońmi po podłodze, żeby przyspieszyć albo skręcić.
const SLIDE_CROUCH = 0.4;     // przykucnięcie: głowa o tyle niżej niż zwykle (m) = pozycja do ślizgu (działa dla niskich i wysokich graczy)
const SLIDE_MIN_SPEED = 2.2;  // minimalna prędkość, żeby zacząć ślizg (m/s)
const SLIDE_STOP_SPEED = 0.7; // poniżej tej prędkości ślizg się kończy
const SLIDE_BOOST = 1.1;      // przyspieszenie na wejściu w ślizg
const SLIDE_PADDLE = 0.25;    // ile ruchu dłoni po podłodze dodaje się w ślizgu
const MIN_JUMP_SPEED = 0.3;   // wolniejsze ruchy nie wyrzucają gracza
const VEL_HISTORY = 3;        // z ilu ostatnich klatek liczona jest prędkość wyrzutu
const SLIDE_SPEED = 1.6;      // jak szybko zjeżdżasz po śliskiej ścianie (przy przyczepności 0)
const WALL_HOLD_RATE = 9;     // jak szybko ruch ręki po ścianie przechodzi na ciało (na sekundę); mniej = słabsze "klejenie"
const WALL_SLIP = 1.2;        // podczas wspinaczki ciało zsuwa się po ścianie (m/s), więc trzeba aktywnie ciągnąć
const HEAD_RADIUS = 0.18;     // kolizja głowy
const FRICTION_IDLE = 0.15;   // hamowanie, gdy stoisz (mniej = mocniej)
const FRICTION_RUN = 0.93;    // krótki rozpęd między machnięciami podczas biegu
const MOMENTUM_TIME = 0.15;   // ile sekund trwa rozpęd po mocnym machnięciu
const RUN_MIN_SPEED = 0.7;    // minimalna prędkość ręki (m/s), żeby liczyć to jako bieg
const HAND_DEADZONE = 0.006;  // drżenie ręki poniżej tej wartości nie popycha gracza

export const playerBody = new CANNON.Body({ mass: 50, shape: new CANNON.Sphere(radius), material: physicsMat, position: new CANNON.Vec3(0, 2, 0), fixedRotation: true, collisionFilterGroup: GROUP.PLAYER, collisionFilterMask: 0 });
world.addBody(playerBody);

export const controllers = [renderer.xr.getController(0), renderer.xr.getController(1)];
controllers.forEach(c => playerRig.add(c));
initPointers(controllers);

export const hands = { L: null, R: null };
export function buildHands(look) {
    if (hands.L) scene.remove(hands.L);
    if (hands.R) scene.remove(hands.R);
    hands.L = createRealHand(true, look); hands.R = createRealHand(false, look);
    scene.add(hands.L); scene.add(hands.R);
}
// Wysokość ciała (środka kuli), przy której oczy gracza są na wysokości `eyeY` nad podłogą: siedzenie w aucie zamiast stania na pokładzie (ten sam wzór co obserwator w updatePlayer).
// W VR kamera jest śledzona fizycznie, więc to przesuwa całą platformę w dół; gracz siedzi, jeśli i fizycznie się ugnie, a jeśli stoi, to jego głowa i tak jest na tej wysokości względem fotela.
export function seatBodyY(eyeY) { return eyeY - camera.position.y * MOD.size + radius + gorillaStanceOffset * MOD.size - BL.HEIGHT.lift; }
export function setPlayerPosition(x, y, z) {
    playerBody.position.set(x, y, z); playerBody.velocity.set(0, 0, 0); RC.invalidate(SAFE); RC.expectJump(JUMP);   // teleport (portal, odrodzenie): stare bezpieczne miejsce jest nieaktualne, a skok nie jest zgłaszany
    prevLocal[0].set(0, 0, 0); prevLocal[1].set(0, 0, 0);
}

const anchorVel = [null, null], anchorWall = [false, false], velHist = [];   // prędkości od "przyklejonych" dłoni i historia do wyrzutu
let wasAnchored = false, lastDt = 1 / 72;
// Wektory robocze lokomocji: nic nie jest alokowane w pętli klatki (mniej pauz GC, a w VR każda pauza to szarpnięcie rąk)
const _cur = new THREE.Vector3(), _delta = new THREE.Vector3(), _avg = new THREE.Vector3(), _out = new THREE.Vector3(), _anch = [new THREE.Vector3(), new THREE.Vector3()], _act = [];
let sliding = false, slideAir = 0, slideBuzz = 0, standRef = 0, dive = newDive();   // dive: rzut na brzuch w locie (core/divelogic.js)
export function isSliding() { return sliding; }
// Ślizg: start, gdy gracz jest na podłodze, szybki i nisko przykucnięty; koniec, gdy wstanie, zwolni albo spadnie
function updateSlide(p, v) {
    if (!renderer.xr.isPresenting || ropeConstraint || MOD.fly || L.noSlide) { sliding = false; playerRig.userData.sliding = false; dive = newDive(); return; }   // brak ślizgu: podczas FLY (hamowałby lot) i na poziomach z L.noSlide (Hotel)
    // Zwykła wysokość głowy gracza (najwyższa ostatnio, powoli maleje, więc dopasowuje się też do gry na siedząco)
    const head = camera.position.y;
    standRef = Math.max(standRef - 0.03 / 90, head);
    const low = head < standRef - SLIDE_CROUCH;
    const sp = Math.hypot(v.x, v.z);
    const dv = diveStep(dive, { grounded: grounded, low: low, vx: v.x, vz: v.z, dt: 1 / 90 }); dive = dv.st;   // lot z głową nisko i lądowanie na brzuchu
    if (!sliding) {
        if (dv.start) {   // rzut na brzuch: ślizg do przodu z prędkością sprzed lądowania (limit komfortu w divelogic.js)
            sliding = true; slideAir = 0; v.x = dv.vx; v.z = dv.vz;
            buzz('both', 0.6, 160);
        } else if (grounded && low && sp > SLIDE_MIN_SPEED) {
            sliding = true; slideAir = 0;
            const k = Math.min(SLIDE_BOOST, (MAX_JUMP_SPEED * 1.1) / sp); v.x *= k; v.z *= k;
            buzz('both', 0.5, 120);
        }
    } else {
        slideAir = grounded ? 0 : slideAir + 1 / 90;
        if (head > standRef - SLIDE_CROUCH + 0.12 || sp < SLIDE_STOP_SPEED || slideAir > 0.2) sliding = false;
        else if (simTime - slideBuzz > 0.15) { slideBuzz = simTime; buzz('both', 0.12 + Math.min(0.3, sp * 0.04), 60); }   // drżenie podłogi pod brzuchem
    }
    playerRig.userData.sliding = sliding;   // inni gracze widzą, że leżysz na brzuchu
}
// Odzyskiwanie po utknięciu (logika w core/recoverlogic.js): zapamiętujemy ostatnie bezpieczne miejsce (na ziemi, bez nakładania się na bryłę); gdy wypychanie nie daje rady przez ok. 0,4 s,
// wracamy tam (blisko) albo wysuwamy się ku niemu płynnie (daleko), bez skoku przez pół poziomu
const SAFE = RC.newSafe(), JUMP = RC.newJump();
const at = (p) => '(' + p.x.toFixed(1) + ', ' + p.y.toFixed(1) + ', ' + p.z.toFixed(1) + ') in ' + (L.levelId || '?');
// Nieoczekiwany skok pozycji (nie setPlayerPosition ani cofnięcie): do raportu sesji z miejscem, żeby było widać, co jeszcze przenosi gracza
function jumpCheck(p) { const d = RC.jumpStep(JUMP, { gen: L.gen, x: p.x, y: p.y, z: p.z }); if (d > 0) diagNote('warn', '[bagaboo] jump ' + d.toFixed(1) + ' m to ' + at(p)); }
function recoverStep(p, v, unresolved) {
    const r = RC.step(SAFE, { gen: L.gen, x: p.x, y: p.y, z: p.z, unresolved, grounded, skip: MOD.noclip || MOD.fly || SPEC.on || !!ropeConstraint || !!grabbed, dt: 1 / 90 });
    if (!r) return;
    const d = Math.hypot(r.x - p.x, r.y - p.y, r.z - p.z);
    p.set(r.x, r.y, r.z);
    if (r.snap) { v.set(0, 0, 0); buzz('both', 0.4, 60); RC.expectJump(JUMP); const k = d > RC.RECOVER.NEAR ? 'far' : 'near'; warn('recover-' + k, 'moved back ' + d.toFixed(1) + ' m in ' + (L.levelId || '?')); diagNote('warn', '[bagaboo] recover-' + k + ' ' + d.toFixed(1) + ' m, now ' + at(p)); }   // każde cofnięcie trafia do raportu sesji (core/diag.js)
}
let grounded = false, handPushing = false, stepped = false, simTime = 0, lastPushTime = -10, lastTrampTime = -10;
let grabbed = null, grabbingIndex = -1, ropeConstraint = null, ropeHand = -1;
const wasTouch = [false, false], lastSpd = [0, 0], lastScrape = [0, 0];
const prevLocal = [new THREE.Vector3(), new THREE.Vector3()];
const ctrlInput = [{ squeeze: false, select: false }, { squeeze: false, select: false }];
const hit = { nx: 0, ny: 0, nz: 0, depth: 0 };

controllers.forEach((c, i) => {
    c.addEventListener('selectstart', () => { ctrlInput[i].select = true; if (SPEC.on) { if (SPEC.next) SPEC.next(1); return; } if (TUT.on && TUT.next) TUT.next('trigger'); if (!clickPointer(i) && L.onTrigger) L.onTrigger(i); });   // spust: ekran albo akcja poziomu (np. strzał)
    c.addEventListener('selectend', () => { ctrlInput[i].select = false; });
    c.addEventListener('squeezestart', () => { ctrlInput[i].squeeze = true; onSqueezeStart(i); });
    c.addEventListener('squeezeend', () => { ctrlInput[i].squeeze = false; onSqueezeEnd(i); });
});

// Sterowanie z zewnątrz (tryb testowy na komputerze): chwyt dłonią i ruch bez hamowania
export const external = { move: false };
// Czy chwyt (squeeze) kontrolera i jest wciśnięty (na komputerze: klawisz E to chwyt prawej ręki)
export const gripDown = (i) => !!ctrlInput[i].squeeze;
export function squeeze(i, down) {
    if (down) { ctrlInput[i].squeeze = true; onSqueezeStart(i); }
    else { ctrlInput[i].squeeze = false; onSqueezeEnd(i); }
}
function onSqueezeStart(i) {
    const hand = i === 0 ? hands.L : hands.R; if (!hand) return;
    const pos = new THREE.Vector3(); hand.getWorldPosition(pos);
    for (const ball of L.throwables) {
        if (ball.position.distanceTo(pos) < 0.3) {
            grabbed = ball; grabbingIndex = i; L.heldId = ball.userData.id; buzz(i, 0.3, 40);
            const b = ball.userData.body; b.type = CANNON.Body.KINEMATIC; b.velocity.set(0, 0, 0); b.angularVelocity.set(0, 0, 0);
            return;
        }
    }
    // Lina: chwyt drugą ręką wyżej przenosi uchwyt, ciągnięcie ręki w dół podciąga gracza (wspinanie)
    for (const rope of L.ropes) {
        const localY = pos.y - rope.body.position.y;
        if (localY < rope.halfHeight && localY > -rope.halfHeight && Math.hypot(pos.x - rope.body.position.x, pos.z - rope.body.position.z) < 0.8) {
            const first = !ropeConstraint;
            if (ropeConstraint) world.removeConstraint(ropeConstraint);
            ropeConstraint = new CANNON.PointToPointConstraint(playerBody, ropePivot(i), rope.body, new CANNON.Vec3(0, localY, 0));
            world.addConstraint(ropeConstraint); ropeHand = i; buzz(i, 0.4, 60);
            if (first) track('rope');
            return;
        }
    }
}
// Punkt chwytu względem środka gracza, liczony z pozycji kontrolera
function ropePivot(i) {
    // Punkt chwytu liny = miejsce dłoni w grze (uwzględnia dłuższe ręce goryla)
    { const h = i === 0 ? hands.L : hands.R, b = playerBody.position; if (h) return new CANNON.Vec3(h.position.x - b.x, h.position.y - b.y, h.position.z - b.z); }
    const c = controllers[i].position, cam = camera.position;
    return new CANNON.Vec3(c.x - cam.x, c.y - radius - gorillaStanceOffset, c.z - cam.z);
}
function onSqueezeEnd(i) {
    if (ropeConstraint && i === ropeHand) { world.removeConstraint(ropeConstraint); ropeConstraint = null; ropeHand = -1; }
    if (grabbed && grabbingIndex === i) {
        const b = grabbed.userData.body;
        b.type = CANNON.Body.DYNAMIC;
        const dir = new THREE.Vector3(0, 0, -1).applyQuaternion(controllers[i].quaternion).multiplyScalar(15);
        b.velocity.set(dir.x, dir.y + 5, dir.z); containBall(b);
        sendObjectMove(grabbed.userData.id, b);
        track('throw');
        grabbed = null; grabbingIndex = -1; L.heldId = null;
    }
}
// Po zmianie poziomu liny i piłki znikają, więc puszczamy wszystko
export function releaseAll() {
    releaseRope();
    grabbed = null; grabbingIndex = -1; L.heldId = null;
}
export function releaseRope() { if (ropeConstraint) { world.removeConstraint(ropeConstraint); ropeConstraint = null; ropeHand = -1; } }
export function isOnRope() { return !!ropeConstraint; }

function sphereVsBox(px, py, pz, r, b) {
    const cx = Math.max(b.min.x, Math.min(px, b.max.x)), cy = Math.max(b.min.y, Math.min(py, b.max.y)), cz = Math.max(b.min.z, Math.min(pz, b.max.z));
    const dx = px - cx, dy = py - cy, dz = pz - cz, d2 = dx * dx + dy * dy + dz * dz;
    if (d2 >= r * r - 1e-6) return false;   // tolerancja ok. 1 mikrometra: kula oparta na bryle wysoko nad zerem (np. arena Dream Core na y = 7) po zaokrągleniach wyglądała na wciąż wbitą po trzech przebiegach, liczyło się to jako zaklinowanie i co sekundę cofało gracza
    if (d2 > 1e-12) { const d = Math.sqrt(d2); hit.nx = dx / d; hit.ny = dy / d; hit.nz = dz / d; hit.depth = r - d; }
    else {
        const c = [px - b.min.x, b.max.x - px, py - b.min.y, b.max.y - py, pz - b.min.z, b.max.z - pz];
        let i = 0; for (let k = 1; k < 6; k++) if (c[k] < c[i]) i = k;
        hit.nx = hit.ny = hit.nz = 0;
        if (i === 0) hit.nx = -1; else if (i === 1) hit.nx = 1; else if (i === 2) hit.ny = -1; else if (i === 3) hit.ny = 1; else if (i === 4) hit.nz = -1; else hit.nz = 1;
        hit.depth = c[i] + r;
    }
    return true;
}
function pushOut(p, v) {
    p.x += hit.nx * hit.depth; p.y += hit.ny * hit.depth; p.z += hit.nz * hit.depth;
    const vn = v.x * hit.nx + v.y * hit.ny + v.z * hit.nz;
    if (vn < 0) { v.x -= vn * hit.nx; v.y -= vn * hit.ny; v.z -= vn * hit.nz; }
}

// Kolizje gracza liczone po każdym pod-kroku fizyki
world.addEventListener('postStep', () => {
    stepped = true;
    const p = playerBody.position, v = playerBody.velocity;
    let unresolved = false;   // po trzech przebiegach wypychania nadal wewnątrz bryły (ściśnięcie między bryłami, bryła pojawiona na graczu)
    for (let pass = 0; pass < 3 && !MOD.noclip; pass++) {   // noclip: przechodzisz przez przeszkody
        let any = false;
        for (const o of L.obstacles) if (sphereVsBox(p.x, p.y, p.z, radius, o.box3)) { pushOut(p, v); any = true; }
        if (!any) break;
        if (pass === 2) unresolved = true;
    }
    if (renderer.xr.isPresenting && !MOD.noclip) {
        const headY = camera.position.y * MOD.size - radius - gorillaStanceOffset * MOD.size + BL.HEIGHT.lift;
        if (headY > 0.1) for (const o of L.obstacles) if (sphereVsBox(p.x, p.y + headY, p.z, HEAD_RADIUS * MOD.size, o.box3)) pushOut(p, v);
    }
    grounded = false;
    for (const o of L.obstacles) if (sphereVsBox(p.x, p.y, p.z, radius + 0.03, o.box3) && hit.ny > 0.5) { grounded = true; break; }
    recoverStep(p, v, unresolved); jumpCheck(p);
    updateSlide(p, v);
    if (sliding) { const sp0 = Math.hypot(v.x, v.z), sp1 = slideSpeed(sp0, 1 / 90); if (sp0 > 1e-6) { const k = sp1 / sp0; v.x *= k; v.z *= k; } v.y = slideVy(v.y); }   // ślizg: tarcie o podłogę (core/divelogic.js) i brak wybicia w górę
    else if (grounded && !ropeConstraint && !external.move && !handPushing) {   // dłoń na powierzchni steruje ruchem sama, bez tarcia
        const running = simTime - lastPushTime < MOMENTUM_TIME;
        const glide = !running && renderer.xr.isPresenting && SETTINGS.glide !== false && !L.noGlide && !L.noSlide && !MOD.fly && isUpright(camera.position.y, standRef);   // wyprostowany: delikatny poślizg (core/glidelogic.js), kucanie i dłoń na powierzchni bez zmian
        const k = running ? FRICTION_RUN : (glide ? glideK(1 / 90) : FRICTION_IDLE);   // krótki poślizg po biegu, potem łagodne wytracanie (wyprostowany) albo hamowanie
        v.x *= k; v.z *= k;
        if (glide) { if (Math.hypot(v.x, v.z) < GLIDE.STOP_V) { v.x = 0; v.z = 0; } }
        else if (k === FRICTION_IDLE) { if (Math.abs(v.x) < 0.08) v.x = 0; if (Math.abs(v.z) < 0.08) v.z = 0; }
    }
    const cm = capMul();   // boost i duży goryl (BagaBooModMenu) podnoszą limity prędkości, normalnie 1
    const maxUp = (L.maxUp || 99) * cm; if (v.y > maxUp && simTime - lastTrampTime > 0.5) v.y = maxUp;   // limit prędkości w górę (trampoliny nadal wybijają wysoko)
    if (L.maxSpeedXZ) { const h2 = v.x * v.x + v.z * v.z, m = L.maxSpeedXZ * cm; if (h2 > m * m) { const k = m / Math.sqrt(h2); v.x *= k; v.z *= k; } }   // limit prędkości poziomej
    const maxV = 11 * POWER * cm, s2 = v.lengthSquared();
    if (s2 > maxV * maxV) v.scale(maxV / Math.sqrt(s2), v);
    for (const ball of L.throwables) if (ball.userData.body.type === CANNON.Body.DYNAMIC) containBall(ball.userData.body);
});

const _shoulder = new THREE.Vector3(), _ctrl = new THREE.Vector3();
function clampHand(controller, hand) {
    controller.getWorldPosition(_ctrl); controller.getWorldQuaternion(hand.quaternion);
    camera.getWorldPosition(_shoulder); _shoulder.y -= SHOULDER_DROP;   // przybliżony środek barków
    hand.position.copy(_ctrl).sub(_shoulder).multiplyScalar(ARM_SCALE).add(_shoulder);
    const r = 0.08, hp = hand.position;
    for (const o of (MOD.noclip ? [] : L.obstacles)) {
        const b = o.box3;
        if (hp.x > b.min.x - r && hp.x < b.max.x + r && hp.y > b.min.y - r && hp.y < b.max.y + r && hp.z > b.min.z - r && hp.z < b.max.z + r) {
            const d = [hp.x - (b.min.x - r), (b.max.x + r) - hp.x, hp.y - (b.min.y - r), (b.max.y + r) - hp.y, hp.z - (b.min.z - r), (b.max.z + r) - hp.z];
            let i = 0; for (let k = 1; k < 6; k++) if (d[k] < d[i]) i = k;
            if (i === 0) hp.x = b.min.x - r; else if (i === 1) hp.x = b.max.x + r; else if (i === 2) hp.y = b.min.y - r; else if (i === 3) hp.y = b.max.y + r; else if (i === 4) hp.z = b.min.z - r; else hp.z = b.max.z + r;
        }
    }
}

const tapMatNow = [undefined, undefined];   // materiał ostatnio dotkniętej przeszkody (pole `mat`) dla dźwięku dotyku
// Zwraca true, gdy dłoń dotyka podłoża albo ściany
function handleMovement(i, dt) {
    const controller = controllers[i], hand = i === 0 ? hands.L : hands.R, prev = prevLocal[i];
    const current = _cur.copy(controller.position);
    const spd = prev.lengthSq() > 0 ? current.distanceTo(prev) / Math.max(dt, 1 / 120) : 0;   // prędkość dłoni względem ciała
    let touching = false;
    if (prev.lengthSq() > 0 && !ropeConstraint) {
        const delta = _delta.subVectors(current, prev);
        const hw = hand.position;
        let ground = false, wall = false, grip = 1;
        tapMatNow[i] = undefined;
        if (hw.y <= 0.1) ground = true;   // podłoga: tylko gdy dłoń naprawdę jej dotyka (opuszczone ręce nie łapią podłogi)
        else {
            // Najlepszy chwyt spośród dotykanych powierzchni (śliskie ściany mają grip < 1)
            let best = null, bestGrip = -1;
            for (const o of L.obstacles) if (o.box3.distanceToPoint(hw) <= 0.3) { const g = o.grip === undefined ? 1 : o.grip; if (g > bestGrip) { best = o; bestGrip = g; } }
            // Górna ścianka przeszkody (podłoga, półka, kamień) to podłoże; bok i spód to ściana
            if (best) { if (hw.y >= best.box3.max.y - 0.06) { if (hw.y - best.box3.max.y <= 0.12) ground = true; } else wall = true; grip = bestGrip; tapMatNow[i] = best.mat; }
        }
        for (const t of L.trampolines) {
            if (t.box3.distanceToPoint(hw) <= 0.25) {
                playerBody.velocity.y = 11 * POWER; ground = false; wall = false; velHist.length = 0; wasAnchored = false;
                if (simTime - lastTrampTime > 0.6) { lastTrampTime = simTime; track('tramp'); if (L.tramp) L.tramp.k = 1; buzz('both', 0.5, 90); }
                break;
            }
        }
        touching = ground || wall;
        const dl = delta.length();
        if (touching && dl > HAND_DEADZONE) {
            const handSpeed = dl / Math.max(dt, 1 / 120);
            delta.multiplyScalar((dl - HAND_DEADZONE) / dl * ARM_SCALE * MOD.size);   // dłuższe ręce = dłuższy ruch dłoni w grze (duży goryl robi większe kroki)
            const dw = delta.applyQuaternion(playerRig.quaternion);
            const cap = 0.32 * MOD.size; if (dw.length() > cap) dw.normalize().multiplyScalar(cap);   // ochrona przed skokiem śledzenia
            // Dłoń "przyklejona" do powierzchni: ciało porusza się przeciwnie do ruchu dłoni (śliska powierzchnia oddaje mniej)
            const k = grip * (L.moveScale || 1) * (MOD.boost ? BOOST_MULT : 1) * PERSONAL.speed;   // PERSONAL.speed: 2 dla ultimate admina (limity prędkości rosną razem z nim przez capMul)
            anchorVel[i] = _anch[i].set(-dw.x, -dw.y, -dw.z).multiplyScalar(k / Math.max(dt, 1 / 120));
            if (ground && grounded && anchorVel[i].y < 0) anchorVel[i].y = 0;   // dłoń na podłodze nie wciska ciała w podłogę
            if (wall && grip < 1) anchorVel[i].y -= (1 - grip) * SLIDE_SPEED;   // zjeżdżanie po śliskiej ścianie
            anchorWall[i] = wall;
            handPushing = true;
            if (handSpeed > RUN_MIN_SPEED) lastPushTime = simTime;
        } else anchorVel[i] = null;   // dłoń tylko leży na podłożu albo opiera się o ścianę bez ruchu: nie trzyma ciała
        if (!touching) anchorVel[i] = null;
    }
    // Wibracja przy dotknięciu powierzchni: mocniejsza przy mocniejszym uderzeniu
    if (touching && !wasTouch[i]) handTap(handMat(tapMatNow[i], L.levelId), tapStrength(Math.max(spd, lastSpd[i])), hand.position);
    if (touching && !wasTouch[i]) buzz(i, 0.12 + Math.min(0.6, Math.max(spd, lastSpd[i]) * 0.15), 30);
    // Hałas rąk dla poziomów, które go słuchają (L.onNoise): uderzenie przy dotknięciu i mocne szuranie
    if (L.onNoise) {
        if (touching && !wasTouch[i]) L.onNoise(Math.max(spd, lastSpd[i]), hand.position);
        else if (touching && spd > 2.0 && simTime - lastScrape[i] > 0.25) { lastScrape[i] = simTime; L.onNoise(spd * 0.7, hand.position); }
    }
    wasTouch[i] = touching; lastSpd[i] = spd;
    prev.copy(current);
    return touching;
}
function handTarget(rig, i, touching) {
    if (touching) rig.target = 0.04;
    else if (ctrlInput[i].squeeze) rig.target = 1.0;
    else if (ctrlInput[i].select) rig.target = 0.55;
    else rig.target = 0.22;
}

// Dłoń na powierzchni ustala prędkość ciała; po oderwaniu wszystkich dłoni gracz leci z prędkością ostatnich ruchów
function applyAnchors() {
    if (ropeConstraint) { velHist.length = 0; wasAnchored = false; return; }
    const a = _act; a.length = 0; for (let i = 0; i < 2; i++) if (anchorVel[i]) a.push(anchorVel[i]);
    const v = playerBody.velocity;
    if (a.length && sliding) {   // w ślizgu dłonie tylko dokładają prędkość (wiosłowanie), nie zatrzymują ciała
        const avg = _avg.set(0, 0, 0); for (let i = 0; i < a.length; i++) avg.add(a[i]); avg.multiplyScalar(1 / a.length);
        v.x += avg.x * SLIDE_PADDLE * lastDt * 10; v.z += avg.z * SLIDE_PADDLE * lastDt * 10;
        velHist.length = 0; wasAnchored = false;
        return;
    }
    if (a.length) {
        const avg = _avg.set(0, 0, 0); for (let i = 0; i < a.length; i++) avg.add(a[i]); avg.multiplyScalar(1 / a.length);
        // Ściana i bok przeszkody trzymają słabiej niż podłoga: ruch ręki działa, ale ciało nie "przykleja się" i lekko zsuwa
        const onWall = (!anchorVel[0] || anchorWall[0]) && (!anchorVel[1] || anchorWall[1]);
        if (onWall) {
            const k = 1 - Math.exp(-WALL_HOLD_RATE * lastDt);   // płynne przejęcie ruchu ręki, niezależne od liczby klatek
            v.set(v.x + (avg.x - v.x) * k, v.y + (avg.y - WALL_SLIP - v.y) * k, v.z + (avg.z - v.z) * k);
            avg.set(v.x, v.y, v.z);
        } else v.set(avg.x, avg.y, avg.z);
        { const hv = velHist.length >= VEL_HISTORY ? velHist.shift() : new THREE.Vector3(); velHist.push(hv.copy(avg)); }   // pełna historia zużywa najstarszy wektor ponownie
        wasAnchored = true;
    } else if (wasAnchored) {
        // Wyrzut: średnia z ostatnich klatek razy mnożnik, z limitem prędkości
        const out = _out.set(0, 0, 0); for (let i = 0; i < velHist.length; i++) out.add(velHist[i]); if (velHist.length) out.multiplyScalar(JUMP_MULT / velHist.length);
        const sp = out.length(), maxJ = MAX_JUMP_SPEED * (L.moveScale || 1) * capMul();
        if (sp > MIN_JUMP_SPEED) { if (sp > maxJ) out.multiplyScalar(maxJ / sp); v.set(out.x, out.y, out.z); }
        velHist.length = 0; wasAnchored = false;
    }
}
// Wywoływane co klatkę z main.js
export function updatePlayer(dt, t) {
    simTime = t; lastDt = Math.min(dt, 0.05);
    world.step(1 / 90, dt, 10);
    if (MOD.fly && !ropeConstraint) {   // BagaBooModMenu: prawy chwyt = lecisz tam, gdzie patrzysz, lewy = do tyłu, bez chwytu zawisasz (grawitacja nie działa)
        const dir = ctrlInput[1].squeeze ? 1 : (ctrlInput[0].squeeze ? -1 : 0), fv = playerBody.velocity;
        if (dir) { camera.getWorldDirection(_flyDir); fv.set(_flyDir.x * dir * FLY_SPEED * capMul(), _flyDir.y * dir * FLY_SPEED * capMul(), _flyDir.z * dir * FLY_SPEED * capMul()); }
        else fv.set(0, 0, 0);
    }
    if (stepped) { handPushing = false; stepped = false; }
    const bp = playerBody.position, bv = playerBody.velocity, B = L.bounds;   // granice ustawia poziom
    if (SPEC.on) { bp.x = SPEC.x; bp.z = SPEC.z; bp.y = SPEC.y - camera.position.y * MOD.size + radius + gorillaStanceOffset * MOD.size - BL.HEIGHT.lift; bv.set(SPEC.vx, SPEC.vy, SPEC.vz); }   // obserwator: kamera podąża za wybranym graczem (core/spectate.js)
    if (bp.x < B.minX) { bp.x = B.minX; bv.x = 0; } if (bp.x > B.maxX) { bp.x = B.maxX; bv.x = 0; }
    if (bp.z < B.minZ) { bp.z = B.minZ; bv.z = 0; } if (bp.z > B.maxZ) { bp.z = B.maxZ; bv.z = 0; }
    const floorY = L.floorY !== undefined ? L.floorY : radius;   // poziomy z przepaścią (Last Tile) wyłączają twardą podłogę
    if (bp.y < floorY) { bp.y = floorY; if (bv.y < 0) bv.y = 0; }
    if (bp.y > B.maxY) { bp.y = B.maxY; if (bv.y > 0) bv.y = 0; }
    if (!L.noHeightTrack) track('height', bp.y - radius);

    if (hands.L && renderer.xr.isPresenting && !SPEC.on) {
        clampHand(controllers[0], hands.L); clampHand(controllers[1], hands.R);
        handTarget(hands.L.userData.rig, 0, handleMovement(0, dt));
        handTarget(hands.R.userData.rig, 1, handleMovement(1, dt));
        if (MOD.fly) { anchorVel[0] = anchorVel[1] = null; velHist.length = 0; wasAnchored = false; }   // FLY steruje prędkością sam: dłonie na powierzchni (zwłaszcza przy NO CLIP) nie mogą jej nadpisywać ani wyrzucać gracza
        else applyAnchors();
    }
    if (hands.L) { poseHand(hands.L.userData.rig, dt); poseHand(hands.R.userData.rig, dt); hands.L.scale.setScalar(MOD.size); hands.R.scale.setScalar(MOD.size); }
    if (ropeConstraint && ropeHand >= 0) { ropeConstraint.pivotA.copy(ropePivot(ropeHand)); hands[ropeHand === 0 ? 'L' : 'R'].userData.rig.target = 1.0; }
    if (grabbed) {
        const hm = grabbingIndex === 0 ? hands.L : hands.R, b = grabbed.userData.body;
        b.position.set(hm.position.x, hm.position.y, hm.position.z); containBall(b);
    }
    for (const ball of L.throwables) { ball.position.copy(ball.userData.body.position); ball.quaternion.copy(ball.userData.body.quaternion); }
    for (const rope of L.ropes) { rope.mesh.position.copy(rope.body.position); rope.mesh.quaternion.copy(rope.body.quaternion); }

    // Obrót głowy prawą gałką: pełne wychylenie w prawo = 90° w prawo, w lewo = 90° w lewo, puszczona gałka wraca na wprost
    if (SETTINGS.snapTurn) headYaw = readHeadStick() * HEAD_TURN_MAX;   // bez płynnego dojazdu: nagły skok o 30° nie powoduje choroby lokomocyjnej
    else headYaw += (readHeadStick() * HEAD_TURN_MAX - headYaw) * Math.min(1, lastDt * HEAD_TURN_SMOOTH);
    if (Math.abs(headYaw) < 1e-4) headYaw = 0;
    playerRig.quaternion.setFromAxisAngle(_yAxis, baseYaw - headYaw);   // obrót wokół głowy gracza, więc głowa nie przesuwa się w bok
    playerRig.scale.setScalar(MOD.size);   // BagaBooModMenu: size (1 = normalnie); przy skali 1 wzory są takie same jak wcześniej
    const cl = _headLocal.copy(camera.position).multiplyScalar(MOD.size).applyQuaternion(playerRig.quaternion);
    BL.HEIGHT.lift += (BL.liftFor(standRef) - BL.HEIGHT.lift) * Math.min(1, (lastDt || 0.016) * 2);   // niski gracz płynnie podnoszony do wzorcowej wysokości głowy
    playerRig.position.set(bp.x - cl.x, bp.y - radius - gorillaStanceOffset * MOD.size + BL.HEIGHT.lift, bp.z - cl.z);
    playerRig.updateMatrixWorld(true);
}
const HEAD_TURN_MAX = Math.PI / 2, HEAD_TURN_SMOOTH = 14, HEAD_STICK_DEADZONE = 0.12;
let headYaw = 0, baseYaw = 0;
// Ustawia, w którą stronę świata patrzy gracz w VR (0 = wprost na -z): obraca platformę o różnicę między tym, gdzie patrzy teraz, a celem.
// Bez argumentu (null) kasuje obrót i wraca do zwykłego zachowania (kierunek wyznacza ustawienie fizyczne gracza).
// Obraca platformę gracza o `delta` radianów (skok widoku kierowcy za autem, core/alignlogic.js): ten sam znak co kurs auta; obrót wokół głowy, więc pozycja gracza się nie zmienia
export function turnRig(delta) { if (Number.isFinite(delta)) baseYaw = Math.atan2(Math.sin(baseYaw + delta), Math.cos(baseYaw + delta)); }
export function faceWorldYaw(target) {
    if (target === null || target === undefined) { baseYaw = 0; return; }
    playerRig.updateMatrixWorld(true); camera.updateWorldMatrix(true, false);
    const d = camera.getWorldDirection(_headLocal.set(0, 0, 0)), cur = Math.atan2(-d.x, -d.z);
    baseYaw = Math.atan2(Math.sin(baseYaw + target - cur), Math.cos(baseYaw + target - cur));
}
const _yAxis = new THREE.Vector3(0, 1, 0), _headLocal = new THREE.Vector3(), _flyDir = new THREE.Vector3();
// Czy spust kontrolera (0 = lewy, 1 = prawy) jest wciśnięty: BagaBooModMenu zmienia nim rozmiar goryla
export const triggerDown = (i) => !!ctrlInput[i].select;
// Wychylenie gałki podanej ręki ('left' | 'right') w poziomie, od -1 do 1 (z martwą strefą); poza VR i bez kontrolera 0. Prawa gałka obraca głowę, więc kierownica auta używa LEWEJ (core/drivelogic.js).
export function stickX(hand) {
    if (!renderer.xr.isPresenting) return 0;
    const session = renderer.xr.getSession && renderer.xr.getSession(); if (!session) return 0;
    for (const src of session.inputSources) {
        if (src.handedness !== hand || !src.gamepad) continue;
        const ax = src.gamepad.axes, v = ax.length >= 4 ? ax[2] : (ax[0] || 0);
        if (Math.abs(v) < HEAD_STICK_DEADZONE) return 0;
        return Math.max(-1, Math.min(1, (v - Math.sign(v) * HEAD_STICK_DEADZONE) / (1 - HEAD_STICK_DEADZONE)));
    }
    return 0;
}
// Wychylenie prawej gałki w poziomie, od -1 (lewo) do 1 (prawo), z martwą strefą
function readHeadStick() {
    if (!renderer.xr.isPresenting) return 0;
    const session = renderer.xr.getSession && renderer.xr.getSession();
    if (!session) return 0;
    for (const src of session.inputSources) {
        if (src.handedness !== 'right' || !src.gamepad) continue;
        const ax = src.gamepad.axes, v = ax.length >= 4 ? ax[2] : (ax[0] || 0);
        if (Math.abs(v) < HEAD_STICK_DEADZONE) return 0;
        const k = Math.max(-1, Math.min(1, (v - Math.sign(v) * HEAD_STICK_DEADZONE) / (1 - HEAD_STICK_DEADZONE)));
        return SETTINGS.snapTurn ? Math.sign(k) * Math.round(Math.abs(k) * 3) / 3 : k;   // komfort: obrót krokami co 30°
    }
    return 0;
}
export function isGrounded() { return grounded; }
