// ==========================================
// SCARY GTA: NAPAD Z PLANEM DLA EKIPY (tryb `heist`, czysta logika bez THREE i sieci). 1-4 graczy dzieli cztery role: KIEROWCA, HAKER, STRZELEC, OSZUST (przy mniejszej ekipie jeden
// gracz ma kilka ról, więc da się grać solo). Trzy etapy: PRZYGOTOWANIE (każda rola ma własne zadanie w innym punkcie miasta), WŁAMANIE (cała ekipa naraz przy skarbcu banku) i UCIECZKA.
//   HAKER: odcina alarm przy skrzynce (bez tego otwarcie skarbca włącza alarm: +ciepło dla ekipy).   STRZELEC: odbiera skrzynię z bronią (dostaje strzelbę).
//   OSZUST: załatwia fałszywe dokumenty (ekipa jest gorzej widziana przez policję w etapach 2 i 3).   KIEROWCA: podstawia auto w punkt ucieczki (bez niego ekipa musi dotrzeć na pirs do drzwi EXIT).
// Zadania to "stań w pierścieniu przez N sekund" (jak ratowanie w Become the Monster): liczy je TYLKO host z własnego widoku głów graczy. Runda nic nie płaci (jak inne tryby).
// Cel (bank) i punkty zadań są wyliczane z układu miasta (bankList/vaultSpot z core/gtashops.js, graf ulic), nic na sztywno. Goście dostają migawkę `hz` przez cleanPlan.
// Testy: tests/logic.mjs (blok "napad z planem"), w przeglądarce tests/crewheist.mjs.
// ==========================================
const fin = (n) => typeof n === 'number' && Number.isFinite(n);
const clamp = (n, a, b) => Math.max(a, Math.min(b, n));
const dtOf = (dt) => Math.min(Math.max(+dt || 0, 0), 0.5);
export const ROLES = ['driver', 'hacker', 'gunner', 'grifter'];
export const ROLE_NAMES = { driver: 'DRIVER', hacker: 'HACKER', gunner: 'GUNNER', grifter: 'GRIFTER' };
export const PLAN = {
    RING_R: 3.5,          // promień pierścienia zadania w przygotowaniu (m)
    VAULT_R: 3.4,         // promień przy skarbcu
    ESC_R: 6,             // promień punktu ucieczki
    MAX_Y: 4,             // wyżej niż tyle (dach, kładka) pierścień nie działa
    NEED: { hacker: 8, gunner: 4, grifter: 5, driver: 3, hit: 10, escape: 3 },   // sekundy w pierścieniu
    DECAY: 2,             // poza pierścieniem postęp spada tyle razy szybciej, niż rósł
    ALARM_HEAT: 35,       // ciepło dla ekipy, gdy otwarcie skarbca włącza alarm
    SIGHT: 0.65,          // mnożnik wzroku policji dla ekipy z fałszywymi dokumentami
    ESC_STARS: 2,         // do ucieczki ekipa musi mieć najwyżej tyle gwiazdek
    SPACING: 24,          // minimalna odległość między pierścieniami przygotowania
    RANGE: [28, 75],      // odległość pierścieni od banku
    MAX_PLAYERS: 4
};
export const STAGES = ['prep', 'hit', 'escape', 'done'];
const KEYS = ['alarm', 'cache', 'ids', 'getaway'], ROLE_RING = { hacker: 'alarm', gunner: 'cache', grifter: 'ids', driver: 'getaway' };
export const ringOf = (role) => ROLE_RING[role] || null;
export const DESC = {
    hacker: 'Cut the alarm at the panel', gunner: 'Pick up the weapons crate', grifter: 'Get the fake IDs', driver: 'Park a car at the getaway point'
};

// ----- role: każda z czterech ról ma dokładnie jednego właściciela; w małej ekipie jeden gracz ma kilka. Zapis w gm.roles jako 'driver+hacker' -----
export function assignCrew(ids, rand) {
    const R = rand || Math.random, list = ids.slice(0, PLAN.MAX_PLAYERS), owner = {}, roles = {}; if (!list.length) return { owner: owner, roles: roles };
    const order = list.slice(); for (let i = order.length - 1; i > 0; i--) { const j = Math.floor(R() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
    ROLES.forEach((r, i) => { owner[r] = order[i % order.length]; });
    for (const id of list) roles[id] = ROLES.filter(r => owner[r] === id).join('+');
    return { owner: owner, roles: roles };
}
export const rolesOf = (str) => typeof str === 'string' ? str.split('+').filter(r => ROLES.includes(r)) : [];
// Właściciele ról z mapy gm.roles (id -> 'driver+hacker'); rola bez właściciela zostaje pusta
export function ownersFrom(roles) { const owner = {}; for (const id of Object.keys(roles || {})) for (const r of rolesOf(roles[id])) owner[r] = id; return owner; }
export const isCrewRoles = (str) => typeof str === 'string' && /^(driver|hacker|gunner|grifter)(\+(driver|hacker|gunner|grifter)){0,3}$/.test(str);

// ----- punkty zadań: cztery pierścienie na ulicach 28-75 m od banku, co najmniej SPACING od siebie; getaway najbliżej banku -----
// nodes: [{ x, z }] (węzły grafu ulic), site: { x, z }; zwraca { alarm, cache, ids, getaway } (każdy { x, z }) albo null
export function pickRings(nodes, site, rand) {
    const R = rand || Math.random, dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
    for (const lim of [PLAN.RANGE, [18, 110], [10, 200]]) {
        const pool = nodes.filter(n => fin(n.x) && fin(n.z) && dist(n, site) >= lim[0] && dist(n, site) <= lim[1]); if (pool.length < 4) continue;
        const out = {}, taken = [];
        const pick = (key, sorted) => {   // przechodzi po wszystkich kandydatach (getaway: od najbliższego, reszta: od losowego miejsca), więc zawsze znajdzie pierścień, jeśli istnieje
            const src = sorted ? pool.slice().sort((a, b) => dist(a, site) - dist(b, site)) : pool, start = sorted ? 0 : Math.floor(R() * src.length);
            for (let i = 0; i < src.length; i++) {
                const n = src[(start + i) % src.length];
                if (taken.every(t => dist(t, n) >= PLAN.SPACING)) { taken.push(n); out[key] = { x: n.x, z: n.z }; return true; }
            }
            return false;
        };
        if (pick('getaway', true) && pick('alarm') && pick('cache') && pick('ids')) return out;
    }
    return null;
}

// ----- stan planu -----
export function newPlan(site, rings, owner, exit) {
    return { stage: 'prep', site: { x: site.x, z: site.z, vx: site.vx, vz: site.vz }, rings: rings, exit: exit, owner: owner, done: { hacker: false, gunner: false, grifter: false, driver: false }, hold: { hacker: 0, gunner: 0, grifter: 0, driver: 0, hit: 0, escape: 0 }, alarm: false, win: false, t: 0 };
}
const near = (p, q, r) => !!p && Math.hypot(p.x - q.x, p.z - q.z) <= r && !(fin(p.y) && p.y > PLAN.MAX_Y);
const grow = (h, inside, dt, need) => inside ? Math.min(need, h + dt) : Math.max(0, h - dt * PLAN.DECAY);
export const silentOf = (plan) => !!plan.done.hacker;
export const disguisedOf = (plan) => !!plan.done.grifter && (plan.stage === 'hit' || plan.stage === 'escape');
export const escapeRing = (plan) => plan.done.driver ? plan.rings.getaway : plan.exit;
// players: [{ id, x, y, z, stars, busted, inCar }]. Zwraca { plan, events } (zdarzenia: 'prep:<rola>', 'stage:hit', 'alarm', 'stage:escape', 'escaped')
export function planStep(plan0, dt, players) {
    if (!plan0 || plan0.stage === 'done') return { plan: plan0, events: [] };
    const d = dtOf(dt), plan = Object.assign({}, plan0, { done: Object.assign({}, plan0.done), hold: Object.assign({}, plan0.hold) }), events = [], N = PLAN.NEED;
    plan.t += d; const live = players.filter(p => p && !p.busted && fin(p.x) && fin(p.z)), byId = (id) => live.find(p => p.id === id);
    if (plan.stage === 'prep') {
        for (const r of ROLES) {
            if (plan.done[r]) continue;
            const p = byId(plan.owner[r]), inside = near(p, plan.rings[ROLE_RING[r]], PLAN.RING_R) && (r !== 'driver' || !!p.inCar);
            plan.hold[r] = grow(plan.hold[r], inside, d, N[r]);
            if (plan.hold[r] >= N[r] - 1e-9) { plan.done[r] = true; events.push('prep:' + r); }
        }
        if (ROLES.every(r => plan.done[r])) { plan.stage = 'hit'; events.push('stage:hit'); }
    } else if (plan.stage === 'hit') {
        const vault = { x: plan.site.vx, z: plan.site.vz }, here = live.filter(p => near(p, vault, PLAN.VAULT_R)), all = live.length > 0 && here.length === live.length;
        if (here.length && !plan.alarm) { plan.alarm = true; if (!silentOf(plan)) events.push('alarm'); }
        plan.hold.hit = grow(plan.hold.hit, all, d, N.hit);
        if (plan.hold.hit >= N.hit - 1e-9) { plan.stage = 'escape'; events.push('stage:escape'); }
    } else if (plan.stage === 'escape') {
        const ring = escapeRing(plan), all = live.length > 0 && live.every(p => near(p, ring, PLAN.ESC_R) && (p.stars || 0) <= PLAN.ESC_STARS);
        plan.hold.escape = grow(plan.hold.escape, all, d, N.escape);
        if (plan.hold.escape >= N.escape - 1e-9) { plan.stage = 'done'; plan.win = true; events.push('escaped'); }
    }
    return { plan: plan, events: events };
}
// Znaczniki do narysowania (pierścienie na ziemi): [{ x, z, r, kind, pct, role }]; w przygotowaniu tylko niewykonane zadania
export function markers(plan) {
    if (!plan) return [];
    if (plan.stage === 'prep') return ROLES.filter(r => !plan.done[r]).map(r => { const q = plan.rings[ROLE_RING[r]]; return { x: q.x, z: q.z, r: PLAN.RING_R, kind: ROLE_RING[r], role: r, pct: plan.hold[r] / PLAN.NEED[r] }; });
    if (plan.stage === 'hit') return [{ x: plan.site.vx, z: plan.site.vz, r: PLAN.VAULT_R, kind: 'vault', role: '', pct: plan.hold.hit / PLAN.NEED.hit }];
    if (plan.stage === 'escape') { const q = escapeRing(plan); return [{ x: q.x, z: q.z, r: PLAN.ESC_R, kind: plan.done.driver ? 'getaway' : 'exit', role: '', pct: plan.hold.escape / PLAN.NEED.escape }]; }
    return [];
}
// Napis zadania dla gracza z rolami `mine` (tablica)
export function taskText(plan, mine) {
    if (!plan) return '';
    const hold = (k) => Math.floor(plan.hold[k]) + '/' + PLAN.NEED[k] + ' s';
    if (plan.stage === 'prep') {
        const todo = mine.filter(r => !plan.done[r]);
        if (!todo.length) return 'Your part is done. Wait for the crew.';
        const r = todo[0]; return ROLE_NAMES[r] + ': ' + DESC[r] + (plan.hold[r] > 0 ? ' ' + hold(r) : '');
    }
    if (plan.stage === 'hit') return 'ALL: stand at the vault ' + hold('hit') + (plan.alarm && !silentOf(plan) ? ' ALARM!' : '');
    if (plan.stage === 'escape') return plan.done.driver ? 'ALL: get to the getaway car ' + hold('escape') : 'ALL: reach the pier exit ' + hold('escape');
    return plan.win ? 'HEIST COMPLETE' : '';
}

// ----- sieć: migawka `hz` { s: etap, o: właściciele ról, rg: [[x, z] x4 + exit], v: [vx, vz], d: bity wykonanych, h: postępy (6 liczb), a: alarm }; goście przyjmują ją TYLKO przez cleanPlan -----
const r1 = (v) => Math.round(v * 10) / 10;
export function snapPlan(plan) {
    if (!plan) return null;
    return { s: plan.stage, o: ROLES.map(r => plan.owner[r]), rg: KEYS.map(k => [r1(plan.rings[k].x), r1(plan.rings[k].z)]).concat([[r1(plan.exit.x), r1(plan.exit.z)]]), v: [r1(plan.site.vx), r1(plan.site.vz), r1(plan.site.x), r1(plan.site.z)], d: ROLES.map(r => plan.done[r] ? 1 : 0), h: ['hacker', 'gunner', 'grifter', 'driver', 'hit', 'escape'].map(k => r1(plan.hold[k])), a: plan.alarm ? 1 : 0 };
}
const tidy = (id) => { const s = typeof id === 'string' ? id.replace(/[^\w:.-]/g, '').slice(0, 48) : ''; return s || null; };
export function cleanPlan(m) {
    if (!m || typeof m !== 'object' || !STAGES.includes(m.s) || !Array.isArray(m.o) || m.o.length !== 4 || !Array.isArray(m.rg) || m.rg.length !== 5 || !Array.isArray(m.v) || m.v.length !== 4 || !Array.isArray(m.d) || m.d.length !== 4 || !Array.isArray(m.h) || m.h.length !== 6) return null;
    const C = 800, pt = (a) => Array.isArray(a) && a.length === 2 && fin(a[0]) && fin(a[1]) ? { x: clamp(a[0], -C, C), z: clamp(a[1], -C, C) } : null;
    const owner = {}; for (let i = 0; i < 4; i++) { const id = tidy(m.o[i]); if (!id) return null; owner[ROLES[i]] = id; }
    const pts = m.rg.map(pt); if (pts.some(q => !q) || !m.v.every(fin)) return null;
    const rings = {}; KEYS.forEach((k, i) => { rings[k] = pts[i]; });
    const N = PLAN.NEED, keys = ['hacker', 'gunner', 'grifter', 'driver', 'hit', 'escape'], hold = /** @type {any} */ ({}); if (!m.h.every(fin)) return null;
    keys.forEach((k, i) => { hold[k] = clamp(m.h[i], 0, N[k]); });
    const done = /** @type {any} */ ({}); ROLES.forEach((r, i) => { done[r] = m.d[i] === 1; });
    const plan = newPlan({ x: clamp(m.v[2], -C, C), z: clamp(m.v[3], -C, C), vx: clamp(m.v[0], -C, C), vz: clamp(m.v[1], -C, C) }, rings, owner, pts[4]);
    plan.stage = m.s; plan.done = done; plan.hold = hold; plan.alarm = m.a === 1; plan.win = m.s === 'done';
    return plan;
}

// ----- kontrola spójności (test) -----
export function planProblems() {
    const bad = [], N = PLAN.NEED;
    if (ROLES.length !== 4 || Object.keys(ROLE_RING).length !== 4) bad.push('there must be four roles with their own rings');
    if (!(PLAN.RING_R >= 2 && PLAN.VAULT_R >= 2 && PLAN.ESC_R >= PLAN.RING_R)) bad.push('rings are too small for the VR hand-held play');
    for (const k of Object.keys(N)) if (!(N[k] >= 3 && N[k] <= 15)) bad.push('hold time out of 3-15 s: ' + k);
    // symulacja: cztery pierścienie na prostej siatce, solo gra wszystkie role po kolei i kończy napad
    const nodes = []; for (let x = -200; x <= 200; x += 22) for (let z = -200; z <= 200; z += 22) nodes.push({ x: x, z: z });
    const site = { x: 0, z: 0, vx: 1, vz: 1 }, rings = pickRings(nodes, site, () => 0.37); if (!rings) { bad.push('pickRings found no rings on a grid'); return bad; }
    for (const k of KEYS) { const q = rings[k], d = Math.hypot(q.x - site.x, q.z - site.z); if (d < 18 || d > 110) bad.push('ring ' + k + ' is ' + d + ' m from the bank'); }
    const ks = KEYS.map(k => rings[k]); for (let i = 0; i < 4; i++) for (let j = i + 1; j < 4; j++) if (Math.hypot(ks[i].x - ks[j].x, ks[i].z - ks[j].z) < PLAN.SPACING - 1e-6) bad.push('rings are too close');
    const a = assignCrew(['solo'], () => 0.5); if (!ROLES.every(r => a.owner[r] === 'solo') || rolesOf(a.roles.solo).length !== 4) bad.push('a solo player does not get all roles');
    let pl = newPlan(site, rings, a.owner, { x: 300, z: 300 }), me = { id: 'solo', x: 500, y: 0, z: 500, stars: 0, busted: false, inCar: false }, evs = [];
    const go = (q, secs, car) => { me = Object.assign({}, me, { x: q.x, z: q.z, inCar: !!car }); for (let i = 0; i < secs * 4; i++) { const r = planStep(pl, 0.25, [me]); pl = r.plan; evs = evs.concat(r.events); } };
    go(rings.alarm, 9); go(rings.cache, 5); go(rings.ids, 6); go(rings.getaway, 4, true);
    if (pl.stage !== 'hit') bad.push('prep did not finish');
    go({ x: site.vx, z: site.vz }, 11); if (pl.stage !== 'escape') bad.push('the vault did not open'); if (evs.includes('alarm')) bad.push('the alarm went off although the hacker cut it');
    go(rings.getaway, 4); if (pl.stage !== 'done' || !pl.win) bad.push('the escape did not finish');
    return bad;
}
