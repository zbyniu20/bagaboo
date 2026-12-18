// ==========================================
// DREAM CORE (id 'dreamcore'): czysta logika poziomu (bez THREE). Z niej powstaje 3D (levels/dreamcore.js) i na niej działają testy (tests/modes/dreamcore.mjs).
// Pętla: słoneczna łąka z pięcioma domami i miłym Starmanem (garnitur, gwiazda z okiem zamiast głowy). W jednym domu (losowanym co rundę) są schody do piwnicy:
// na ich końcu jest dziura, gracz spada na czarną platformę (ciemno, latarka), idzie schodami w górę na platformę wielkości lobby z czarną trawą i oczami w suficie,
// gdzie goni go Potwór z zamienionymi kończynami (szybszy od gracza, ale skręca wolniej). Po 20 s ucieczki wyrastają 3 x 10 platform w górę, a ostatnia odsyła na łąkę i otwiera wyjście.
// Układ podziemia leży daleko w bok (UG.X) od łąki, żeby bryły się nie nakładały; "spadek" to teleport kilka metrów nad czarną platformę (jak w Last Tile: bez prawdziwego szybu).
// ==========================================
export const PACE = 1.15;   // = PACE z core/config.js (jak w Krampusie i Lava)
export const MOVE = { SCALE: PACE, MAX_UP: 4.2, MAX_SPEED_XZ: 3.8, EXTRA_GRAVITY: 3.0 };   // SCALE = ruch jak w lobby (poziom nie nakłada limitów); MAX_SPEED_XZ to tylko referencyjna prędkość biegu gracza, względem której liczone są potwory i testy
export const TIMES = { CHASE: 20, TRACK_STEP: 0.7, FALL_H: 14, INTRO: 8, LAND_GRACE: 2.5 };

// ---------- ŁĄKA ----------
export const SURFACE = { HALF: 80, START: { x: 0, z: 62 }, EXIT: { x: 8, z: 74 }, CLOUDS: 26 };
export const HOUSE = { W: 12, D: 10, H: 3.4, T: 0.3, DOOR_W: 1.7, DOOR_H: 2.4, ROOF_T: 0.3 };
// face: dokąd patrzą drzwi (0 = +z, 1 = +x, 2 = -z, 3 = -x); kolor ścian i dachu
export const HOUSES = [
    { id: 'red', name: 'Red house', x: -46, z: 18, face: 1, wall: 0xd05a48, roof: 0x7a2c24, door: 0x5a3a28 },
    { id: 'blue', name: 'Blue house', x: 40, z: 26, face: 3, wall: 0x5a86d0, roof: 0x2c3e7a, door: 0xe8d8a0 },
    { id: 'yellow', name: 'Yellow house', x: -20, z: -40, face: 0, wall: 0xe8c84a, roof: 0x9a5a22, door: 0x7a3a2a },
    { id: 'green', name: 'Green house', x: 34, z: -34, face: 3, wall: 0x6cc070, roof: 0x2a6a3a, door: 0xf0e8d0 },
    { id: 'white', name: 'White house', x: -2, z: 4, face: 0, wall: 0xf0ece0, roof: 0x6a6a7a, door: 0xc04a4a }
];
// Lokalny układ domu: środek (0,0), W wzdłuż x, D wzdłuż z, drzwi w ścianie z = +D/2. Obrót o face * 90 stopni (zgodny z THREE rotation.y = face * PI / 2)
const ROT = [(x, z) => [x, z], (x, z) => [z, -x], (x, z) => [-x, -z], (x, z) => [-z, x]];
export const toWorld = (h, lx, lz) => { const r = ROT[h.face](lx, lz); return [h.x + r[0], h.z + r[1]]; };
const hb = (h, k, lx0, lx1, y0, y1, lz0, lz1) => {   // pudełko lokalne -> osiowe pudełko w świecie
    const a = toWorld(h, lx0, lz0), b = toWorld(h, lx1, lz1);
    return { k: k, x0: Math.min(a[0], b[0]), x1: Math.max(a[0], b[0]), y0: y0, y1: y1, z0: Math.min(a[1], b[1]), z1: Math.max(a[1], b[1]) };
};
// Piwnica: studnia schodów przy lewej ścianie, wejście od strony drzwi, w dół ku tylnej ścianie; ostatni stopień kończy się dziurą (spadek)
export const STAIRS = { x0: -5.5, x1: -3.5, z0: 3.0, n: 11, run: 0.5, rise: 0.25, depth: 9 };   // stopień i: z od z0 - run * i, wierzch na -rise * (i + 1); 11 stopni zostawia za ostatnim dziurę 2,2 m (przy 14 była szczelina 0,7 m = średnica ciała i gracz się klinował)
export const pitLength = () => (STAIRS.z0 - STAIRS.run * STAIRS.n) - (-HOUSE.D / 2 + HOUSE.T);   // długość dziury za ostatnim stopniem (do ściany domu)
export const stairsBottom = () => -STAIRS.rise * STAIRS.n;   // wierzch ostatniego stopnia (-2,75)
export const BODY_Y = 0.35;   // środek kuli ciała gracza nad podłogą (promień w core/player.js)
export const PIT_Y = stairsBottom() - 0.5;   // ciało stoi na ostatnim stopniu na stairsBottom() + BODY_Y; niżej, nad dziurą, zaczyna się spadek
export function houseBoxes(h, cellar) {
    const W = HOUSE.W / 2, D = HOUSE.D / 2, T = HOUSE.T, H = HOUSE.H, dw = HOUSE.DOOR_W / 2, dh = HOUSE.DOOR_H, S = [];
    S.push(hb(h, 'wall', -W, W, 0, H, -D, -D + T));                       // tył
    S.push(hb(h, 'wall', -W, -W + T, 0, H, -D + T, D - T));               // lewa
    S.push(hb(h, 'wall', W - T, W, 0, H, -D + T, D - T));                 // prawa
    S.push(hb(h, 'wall', -W, -dw, 0, H, D - T, D), hb(h, 'wall', dw, W, 0, H, D - T, D), hb(h, 'wall', -dw, dw, dh, H, D - T, D));   // przód z otworem na drzwi
    S.push(hb(h, 'roof', -W - 0.2, W + 0.2, H, H + HOUSE.ROOF_T, -D - 0.2, D + 0.2));
    if (cellar) {
        const sx0 = STAIRS.x0, sx1 = STAIRS.x1;
        for (let i = 0; i < STAIRS.n; i++) S.push(hb(h, 'step', sx0, sx1, -STAIRS.depth, -STAIRS.rise * (i + 1), STAIRS.z0 - STAIRS.run * (i + 1), STAIRS.z0 - STAIRS.run * i));
        S.push(hb(h, 'shaft', sx1, sx1 + 0.3, -STAIRS.depth, 0, -D + T, STAIRS.z0 + 0.3));   // prawa ściana studni
        S.push(hb(h, 'shaft', sx0, sx1, -STAIRS.depth, 0, STAIRS.z0, STAIRS.z0 + 0.3));      // ściana od strony wejścia, żeby nie wpaść z boku
    }
    return S;
}
export function stairwell(h) {   // prostokąt otworu w podłodze (świat) i jego wnętrze (do spadku)
    const a = toWorld(h, STAIRS.x0, STAIRS.z0 + 0.3), b = toWorld(h, STAIRS.x1, -HOUSE.D / 2 + HOUSE.T);
    return { x0: Math.min(a[0], b[0]), x1: Math.max(a[0], b[0]), z0: Math.min(a[1], b[1]), z1: Math.max(a[1], b[1]) };
}
// Podłoga łąki z otworem: lista prostokątów (4 pasy wokół otworu, a bez otworu jeden)
export function rectsAround(o, hole) {   // prostokąt o bez otworu hole: do czterech pasów
    if (!hole) return [o];
    return [
        { x0: o.x0, x1: o.x1, z0: o.z0, z1: hole.z0 }, { x0: o.x0, x1: o.x1, z0: hole.z1, z1: o.z1 },
        { x0: o.x0, x1: hole.x0, z0: hole.z0, z1: hole.z1 }, { x0: hole.x1, x1: o.x1, z0: hole.z0, z1: hole.z1 }
    ].filter(r => r.x1 - r.x0 > 0.01 && r.z1 - r.z0 > 0.01);
}
export const groundRects = (half, hole) => rectsAround({ x0: -half, x1: half, z0: -half, z1: half }, hole);
export const inRect = (r, x, z) => x >= r.x0 && x <= r.x1 && z >= r.z0 && z <= r.z1;
export const houseRect = (h, pad) => { const a = toWorld(h, -HOUSE.W / 2 - (pad || 0), -HOUSE.D / 2 - (pad || 0)), b = toWorld(h, HOUSE.W / 2 + (pad || 0), HOUSE.D / 2 + (pad || 0)); return { x0: Math.min(a[0], b[0]), x1: Math.max(a[0], b[0]), z0: Math.min(a[1], b[1]), z1: Math.max(a[1], b[1]) }; };
export const insideHouse = (x, z) => HOUSES.findIndex(h => inRect(houseRect(h, -HOUSE.T), x, z));   // -1 = poza domami
// Drzwi: zawias na lewym brzegu otworu (patrząc z zewnątrz), skrzydło w płaszczyźnie przedniej ściany; otwarte skrzydło odchyla się do wnętrza
export function doorOf(h) {
    const hinge = toWorld(h, -HOUSE.DOOR_W / 2, HOUSE.D / 2 - HOUSE.T / 2), c = toWorld(h, 0, HOUSE.D / 2 + 0.6), n = toWorld(h, 0, 1);
    return { hx: hinge[0], hz: hinge[1], cx: c[0], cz: c[1], nx: n[0] - h.x, nz: n[1] - h.z, rotY: h.face * Math.PI / 2, w: HOUSE.DOOR_W, h: HOUSE.DOOR_H };
}
export const DOOR = { OPEN_R: 2.2, CLOSE_R: 3.6, SPEED: 2.6 };   // otwiera się, gdy gracz jest bliżej niż OPEN_R, zamyka powyżej CLOSE_R; SPEED = obrót skrzydła w rad/s
export function doorStep(angle, near, dt) {   // kąt skrzydła 0 (zamknięte) .. PI/2 (otwarte)
    const t = near ? Math.PI / 2 : 0, d = Math.max(0, Math.min(0.1, dt)) * DOOR.SPEED;
    return angle < t ? Math.min(t, angle + d) : Math.max(t, angle - d);
}
export const doorPassable = (angle) => angle > 1.2;   // skrzydło odchylone prawie do ściany nie blokuje otworu (kolizję zdejmuje poziom)
// Wybór domu z piwnicą: deterministycznie z ziarna (inna runda = inny dom)
export function pickCellar(seed) { let h = (Math.imul((seed | 0) ^ 0x9e3779b9, 2654435761) >>> 0); h = (Math.imul(h ^ (h >>> 15), 2246822519) >>> 0); return h % HOUSES.length; }
export function fellIn(h, x, y, z) { const w = stairwell(h); return y < PIT_Y && inRect(w, x, z); }
// Meble w domach (lokalnie, środek + rozmiar); piwniczna studnia zostaje wolna (x < -3)
export function houseProps(h) {
    const P = [[2.6, 0.4, -2.6, 1.6, 0.8, 1.0, 0x7a5030], [2.6, 0.2, -3.8, 1.4, 0.4, 0.5, 0x5a3a22], [3.8, 0.45, -1.0, 0.9, 0.9, 2.0, 0x4a5a8a], [-1.2, 0.35, -3.6, 0.8, 0.7, 0.8, 0x8a6a40], [0.8, 0.3, 1.2, 1.0, 0.6, 1.0, 0x9a3a3a]];
    return P.map(p => { const w = toWorld(h, p[0], p[2]); return { x: w[0], y: p[1], z: w[1], w: p[3], h: p[4], d: p[5], rotY: h.face * Math.PI / 2, color: p[6] }; });
}

// ---------- STARMAN (miły do czasu) ----------
export const STARMAN = { SPEED_WALK: 1.3, SPEED_RUN: 3.4, CATCH_R: 1.0, TURN: 3.0, R: 0.5 };   // bieg 3,4 < limit gracza 3,8: da się uciec; nie wchodzi do domów
export const ANGER = { POKE_R: 0.75, POKE: 0.55, POKE_CD: 1.0, SHOUT_R: 16, SHOUT: 0.5, BUMP_R: 1.0, DECAY: 0.04, HIDE_CALM: 8, FAR_CALM: 80, FAR_T: 12, LOOK_R: 9 };
export const newMood = () => ({ a: 0, angry: false, cd: 0, hideT: 0, farT: 0 });
// o: { d (odległość od Starmana), poke (dłoń dotyka go teraz), loud (gracz krzyczy w zasięgu), hidden (gracz w domu) }
export function moodStep(m, dt, o) {
    dt = Math.max(0, Math.min(0.25, dt || 0)); const d = Number.isFinite(o.d) ? o.d : 999;
    m.cd = Math.max(0, m.cd - dt);
    if (!m.angry) {
        if (o.poke && m.cd <= 0) { m.a += ANGER.POKE; m.cd = ANGER.POKE_CD; }
        if (d < ANGER.BUMP_R && m.cd <= 0) { m.a += ANGER.POKE * 0.6; m.cd = ANGER.POKE_CD; }   // wpadnięcie na niego bez dotykania dłonią też go denerwuje
        if (o.loud && d < ANGER.SHOUT_R) m.a += ANGER.SHOUT * dt;
        else m.a = Math.max(0, m.a - ANGER.DECAY * dt);
        if (m.a >= 1) { m.angry = true; m.a = 1; m.hideT = 0; m.farT = 0; }
    } else {
        m.hideT = o.hidden ? m.hideT + dt : 0; m.farT = d > ANGER.FAR_CALM ? m.farT + dt : 0;
        if (m.hideT > ANGER.HIDE_CALM || m.farT > ANGER.FAR_T) { m.angry = false; m.a = 0; m.hideT = 0; m.farT = 0; }   // schował się w domu albo uciekł daleko: Starman wraca do dobrego humoru
    }
    return m;
}
// Trasa spacerowa Starmana: punkty na otwartej przestrzeni (testy pilnują, że leżą poza domami z zapasem)
export const WAYPOINTS = [[-24, 34], [14, 36], [24, 8], [14, -14], [-8, -22], [-34, -12], [-26, 4], [8, 20]];
// Ruch ze ślizganiem po ścianach domów (prostokąty). Zwraca nową pozycję; m = { x, z, h }
export function walkStep(m, tx, tz, speed, dt, turn) {
    const want = Math.atan2(tx - m.x, tz - m.z); let diff = want - m.h; diff = Math.atan2(Math.sin(diff), Math.cos(diff));
    const lim = (turn || STARMAN.TURN) * dt; m.h += Math.max(-lim, Math.min(lim, diff));
    m.x += Math.sin(m.h) * speed * dt; m.z += Math.cos(m.h) * speed * dt;
    for (const h of HOUSES) pushOutRect(m, houseRect(h, 0.5));
    const B = SURFACE.HALF - 1; m.x = Math.max(-B, Math.min(B, m.x)); m.z = Math.max(-B, Math.min(B, m.z));
    return m;
}
export function pushOutRect(m, r) {
    if (!inRect(r, m.x, m.z)) return;
    const l = m.x - r.x0, rr = r.x1 - m.x, t = m.z - r.z0, b = r.z1 - m.z, k = Math.min(l, rr, t, b);
    if (k === l) m.x = r.x0; else if (k === rr) m.x = r.x1; else if (k === t) m.z = r.z0; else m.z = r.z1;
}

// ---------- PODZIEMIE ----------
export const UG = { X: 300, Z: 0 };   // środek czarnej platformy; całe podziemie leży w pasie x = UG.X +- 17
export const PLAT_A = { x: UG.X, z: UG.Z, w: 10, d: 10, top: 0, thick: 1 };
export const ASCENT = { n: 28, run: 0.5, rise: 0.25, w: 3.2 };   // schody z platformy A (północna krawędź) na platformę B: 28 * 0,25 = 7 m
export const ceilingY = () => ARENA.top + 21;
export const ARENA = { w: 29.2, d: 29.2, top: ASCENT.n * ASCENT.rise, thick: 1 };   // rozmiar lobby (granice 14,6 w każdą stronę)
ARENA.x = UG.X; ARENA.zSouth = PLAT_A.z - PLAT_A.d / 2 - ASCENT.n * ASCENT.run; ARENA.z = ARENA.zSouth - ARENA.d / 2; ARENA.zNorth = ARENA.zSouth - ARENA.d;
export const PILLARS = [[-8, -6], [7, -9], [-3, -14], [9, -19], [-9, -23], [3, -26]].map(p => ({ x: UG.X + p[0], z: ARENA.zSouth + p[1], r: 1.2 }));   // kolumny od podłogi do sufitu: osłona do okrążania
export function ascentSteps() {
    const S = [], x0 = UG.X - ASCENT.w / 2, x1 = UG.X + ASCENT.w / 2, zs = PLAT_A.z - PLAT_A.d / 2;
    for (let i = 0; i < ASCENT.n; i++) S.push({ x0: x0, x1: x1, y0: -1, y1: ASCENT.rise * (i + 1), z0: zs - ASCENT.run * (i + 1), z1: zs - ASCENT.run * i });
    return S;
}
export const TRACK = { N: 10, size: 3.2, gap: 1.6, rise: 0.9, edge: 1.4, zig: 2.4, thick: 0.6, padSize: 4.2 };
export function trackPlatforms() {   // 10 platform: pierwsza tuż za północną krawędzią areny, każda następna wyżej i dalej, na zmianę przesunięta w bok
    const P = [];
    for (let i = 0; i < TRACK.N; i++) {
        const z = ARENA.zNorth - TRACK.edge - TRACK.size / 2 - i * (TRACK.size + TRACK.gap), x = UG.X + [0, 1, 0, -1][i % 4] * TRACK.zig, last = i === TRACK.N - 1;
        P.push({ x: x, z: z, y: ARENA.top + TRACK.rise * (i + 1), w: last ? TRACK.padSize : TRACK.size, d: last ? TRACK.padSize : TRACK.size, last: last });
    }
    return P;
}
export const UG_BOUNDS = () => { const t = trackPlatforms(), lz = t[t.length - 1].z - TRACK.padSize / 2 - 2; return { minX: UG.X - 17, maxX: UG.X + 17, minZ: lz, maxZ: PLAT_A.z + PLAT_A.d / 2 + 1, maxY: ceilingY() - 2 }; };
export const SPAWN_A = () => ({ x: PLAT_A.x, y: PLAT_A.top + 1.0, z: PLAT_A.z });
export const FALL_TO = () => ({ x: PLAT_A.x, y: PLAT_A.top + 1.0 + TIMES.FALL_H, z: PLAT_A.z });
export const landed = (y) => y <= PLAT_A.top + BODY_Y + 0.3;
export const onArena = (x, y, z) => Math.abs(x - ARENA.x) <= ARENA.w / 2 && z <= ARENA.zSouth && z >= ARENA.zNorth && y > ARENA.top - 0.5;
export const ABYSS_Y = -25;   // spadek poza platformy: wrócisz na czarną platformę A
// Oczy w suficie i czarna trawa: deterministyczne rozmieszczenie (ziarno), liczby dobrane pod budżet rysowania (po jednym InstancedMesh)
export function rng(seed) { let s = (seed >>> 0) || 1; return () => { s ^= s << 13; s >>>= 0; s ^= s >> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; }
export function ceilingEyes(seed, n) {
    const R = rng(seed), b = UG_BOUNDS(), out = [];
    for (let i = 0; i < n; i++) out.push({ x: b.minX + 1 + R() * (b.maxX - b.minX - 2), z: b.minZ + R() * (b.maxZ - b.minZ), r: 0.7 + R() * 1.1 });
    return out;
}
export function blackGrass(seed, n) {
    const R = rng(seed), out = [];
    for (let i = 0; i < n; i++) {
        const x = ARENA.x + (R() - 0.5) * (ARENA.w - 1), z = ARENA.zSouth - 0.5 - R() * (ARENA.d - 1);
        if (PILLARS.some(p => Math.hypot(p.x - x, p.z - z) < p.r + 0.4)) continue;
        out.push({ x: x, z: z, h: 0.35 + R() * 0.5, rot: R() * 6.28 });
    }
    return out;
}

// ---------- POTWÓR Z ZAMIENIONYMI KOŃCZYNAMI ----------
// Szybszy od gracza (limit gracza = MOVE.MAX_SPEED_XZ), ale skręca wolno i zwalnia na ostrych zakrętach: da się go okrążyć wokół kolumn. Stoi tylko na arenie (nie wchodzi na schody ani tor).
export const LIMBS = { SPEED: 4.8, TURN: 2.2, TURN_SLOW: 0.5, CATCH_R: 1.3, CATCH_DY: 3.2, R: 0.9 };
export function chaseStep(m, tx, tz, dt, circles, box) {
    dt = Math.max(0, Math.min(0.1, dt || 0));
    const want = Math.atan2(tx - m.x, tz - m.z); let diff = want - m.h; diff = Math.atan2(Math.sin(diff), Math.cos(diff));
    const lim = LIMBS.TURN * dt; m.h += Math.max(-lim, Math.min(lim, diff));
    const v = LIMBS.SPEED * (1 - LIMBS.TURN_SLOW * Math.min(1, Math.abs(diff) / Math.PI));
    m.x += Math.sin(m.h) * v * dt; m.z += Math.cos(m.h) * v * dt;
    for (const c of circles || []) { const dx = m.x - c.x, dz = m.z - c.z, d = Math.hypot(dx, dz), min = c.r + LIMBS.R; if (d < min && d > 1e-6) { m.x = c.x + dx / d * min; m.z = c.z + dz / d * min; } }
    if (box) { m.x = Math.max(box.minX, Math.min(box.maxX, m.x)); m.z = Math.max(box.minZ, Math.min(box.maxZ, m.z)); }
    return m;
}
export const arenaBox = () => ({ minX: ARENA.x - ARENA.w / 2 + 1, maxX: ARENA.x + ARENA.w / 2 - 1, minZ: ARENA.zNorth + 1, maxZ: ARENA.zSouth - 1 });
export const limbsStart = (px, pz) => ({ x: ARENA.x + (px > ARENA.x ? -8 : 8), z: ARENA.zNorth + 4, h: 0 });   // po przeciwnej stronie areny niż wchodzący gracz
export const caught = (m, px, py, pz, floorY) => Math.hypot(px - m.x, pz - m.z) < LIMBS.CATCH_R && Math.abs(py - floorY) < LIMBS.CATCH_DY;
// Pasek ucieczki: liczy czas na arenie, gdy gracz nie został złapany; po CHASE sekundach wyrasta tor
export function chaseTimer(t, dt, onArenaNow) { return onArenaNow ? t + Math.max(0, Math.min(0.25, dt)) : t; }
export const trackReady = (t) => t >= TIMES.CHASE;
export const onPad = (x, y, z) => { const p = trackPlatforms()[TRACK.N - 1]; return Math.hypot(x - p.x, z - p.z) < 1.4 && Math.abs(y - (p.y + BODY_Y)) < 2.2; };

// Samokontrola układu: osiągalność skoków, brak nakładania brył, rozstaw domów
export function problems() {
    const e = [], tr = trackPlatforms();
    if (pitLength() < 6 * BODY_Y) e.push('the hole after the last cellar step is too short: the player body jams instead of falling');
    const edge = (a, b) => { const dx = Math.max(0, Math.abs(a.x - b.x) - (a.w + b.w) / 2), dz = Math.max(0, Math.abs(a.z - b.z) - (a.d + b.d) / 2); return Math.hypot(dx, dz); };
    const arenaP = { x: ARENA.x, z: ARENA.z, w: ARENA.w, d: ARENA.d };
    tr.forEach((p, i) => {
        const prev = i === 0 ? arenaP : tr[i - 1], rise = p.y - (i === 0 ? ARENA.top : prev.y), g = edge(prev, p);
        if (rise > 0.95) e.push('track ' + i + ' rise ' + rise);
        if (g > 2.3 || g < 0.5) e.push('track ' + i + ' gap ' + g.toFixed(2));
    });
    for (let i = 0; i < HOUSES.length; i++) {
        const h = HOUSES[i];
        if (Math.hypot(h.x - SURFACE.START.x, h.z - SURFACE.START.z) < 25) e.push(h.id + ' too close to the start');
        if (Math.abs(h.x) > SURFACE.HALF - 12 || Math.abs(h.z) > SURFACE.HALF - 12) e.push(h.id + ' too close to the edge');
        for (let j = i + 1; j < HOUSES.length; j++) if (Math.hypot(h.x - HOUSES[j].x, h.z - HOUSES[j].z) < 28) e.push(h.id + ' / ' + HOUSES[j].id + ' too close');
        const d = doorOf(h), out = { x: d.cx + d.nx * 2, z: d.cz + d.nz * 2 };
        if (HOUSES.some(o => inRect(houseRect(o, 0.5), out.x, out.z))) e.push(h.id + ' door is blocked');
        if (Math.abs(out.x) > SURFACE.HALF - 3 || Math.abs(out.z) > SURFACE.HALF - 3) e.push(h.id + ' door faces the edge');
    }
    for (const w of WAYPOINTS) if (HOUSES.some(h => inRect(houseRect(h, 3), w[0], w[1]))) e.push('waypoint ' + w + ' is inside a house');
    if (ARENA.top - ASCENT.n * ASCENT.rise > 1e-6) e.push('the ascent does not reach the arena');
    if (Math.abs(ARENA.w - 29.2) > 0.01 || Math.abs(ARENA.d - 29.2) > 0.01) e.push('the arena is not lobby-sized');
    if (PILLARS.some(p => Math.abs(p.x - ARENA.x) > ARENA.w / 2 - 2 || p.z > ARENA.zSouth - 2 || p.z < ARENA.zNorth + 2)) e.push('a pillar is outside the arena');
    if (LIMBS.SPEED <= MOVE.MAX_SPEED_XZ) e.push('the monster is not faster than the player');
    if (STARMAN.SPEED_RUN >= MOVE.MAX_SPEED_XZ) e.push('the angry Starman is not slower than the player cap');
    return e;
}
