// ==========================================
// SCARY GTA: POTWORY ULICZNE I BOSSOWIE (czysta logika, bez THREE i sieci). 3D: core/gtamonsterfx.js, integracja: levels/scarygta.js (`monTick`, `hostShot`, migawka `mn`).
// (1) STALKER: cichy, wysoki, pojawia się w blackoucie i hordzie. Nie goni po grafie ulic: skrada się za graczem (omija budynki ślizgiem po ścianach, więc idzie po chodnikach i ulicach),
//     STAJE, gdy ktoś na niego patrzy (`seenBy` jak manekiny w witrynach), ucieka przed światłem (radiowóz, reflektor helikoptera, latarki policji), a po dotknięciu zadaje 30% obrażeń i się wycofuje.
//     Nie da się go zastrzelić (to zjawa), a gdy noc się kończy, znika, gdy odwrócisz wzrok.
// (2) BOSS NOCY "The Collector": po drugiej hordzie, 300 HP, wolny (3,4 m/s * PACE: nigdy szybszy od biegnącego gracza), cios z telegrafem 1,2 s (znacznik na ziemi w miejscu uderzenia), 40% obrażeń
//     i jumpscare u trafionego. Po serii trafień (stagger) traci równowagę na 1 s. Strzelasz do niego jak do policjanta (hostShot).
// (3) BOSS "Warden of the Pier": stały boss na pirsie (po zamknięciu sprawy detektywa albo po 8 minutach), nie rusza się z miejsca, powolne ataki zasięgowe: telegraf 1,2 s w miejscu, w którym
//     stał gracz, potem 25% obrażeń w promieniu 2 m (poniżej połowy zdrowia dwa znaczniki naraz). W VR nigdy nie ma nagłych ruchów kamery: ostrzega tylko znacznik na ziemi.
// Liczy host albo solo z własnego widoku głów (jak policja); goście dostają migawkę `mn` i przyjmują ją TYLKO przez `cleanBoss`. Nagroda raz na dobę (`claimBoss`, zapis SAVE.gta.boss przez normalizeGta).
// Testy: tests/logic.mjs (blok "potwory GTA"), w przeglądarce tests/gtamonsters.mjs.
// ==========================================
import { CITY } from './citylayout.js';
import { PACE } from './config.js';
import { seenBy } from './statuelogic.js';

const fin = (n) => typeof n === 'number' && Number.isFinite(n);
const clamp = (n, a, b) => Math.max(a, Math.min(b, n));
const dtOf = (dt) => Math.min(Math.max(+dt || 0, 0), 0.5);
export const PLAYER_MAX = 5.5;   // szybki bieg gracza (m/s): żaden potwór nie może być szybszy (test)
export const MON = {
    STALKER: { speed: 3.3 * PACE, flee: 4.2 * PACE, h: 2.6, touchR: 1.1, dmg: 30, cd: 7, see: 80, spawn: [26, 44], gone: 110, leaveT: 4, fleeT: 5, fleeHit: 10 },
    COLLECTOR: { hp: 300, speed: 3.4 * PACE, r: 1.15, h: 3.5, tele: 1.2, rec: 1.4, stag: 1.0, stagDmg: 60, stagWin: 2.5, stagCd: 6, reach: 2.7, slamR: 2.4, slamAt: 1.8, dmg: 40, see: 80, spawn: [40, 60], gone: 170, pause: 0.6 },
    HUNTER: { hp: 120, speed: 3.9 * PACE, r: 0.75, h: 2.4, tele: 1.2, rec: 1.2, stag: 0.8, stagDmg: 40, stagWin: 2.5, stagCd: 8, reach: 1.9, slamR: 1.5, slamAt: 1.3, dmg: 35, see: 900, pause: 0.8, spawn: [45, 70] },
    WARDEN: { hp: 500, r: 1.3, h: 3.8, tele: 1.2, rec: 1.0, cd: 3.2, cd2: 2.3, range: 22, hitR: 2.0, dmg: 25, stag: 1.0, stagDmg: 90, stagWin: 2.5, stagCd: 8 },
    AFTER: 480,   // po tylu sekundach w poziomie Warden pojawia się i bez zamkniętej sprawy detektywa
    DEAD_KEEP: 6, MAX_BOSS: 2, MAX_STALKER: 1, MAX_HUNTER: 1, MAX_ALL: 4, MAX_COORD: 700, HIT_Y: 2.2,
    REWARD: { collector: { bucks: 3000, bones: 150, ach: 'gta_boss' }, warden: { bucks: 2500, bones: 100, ach: null } },
    NAMES: { stalker: 'The Stalker', collector: 'The Collector', warden: 'Warden of the Pier', hunter: 'The Bounty Hunter' }
};
export const KINDS = ['stalker', 'collector', 'warden', 'hunter'];
export const STATES = ['stalk', 'frozen', 'flee', 'leave', 'walk', 'idle', 'tele', 'rec', 'stagger', 'dead'];
const PARAM = { collector: MON.COLLECTOR, warden: MON.WARDEN, stalker: MON.STALKER, hunter: MON.HUNTER };
const isBoss = (k) => k === 'collector' || k === 'warden' || k === 'hunter';
const chases = (k) => k === 'collector' || k === 'hunter';   // ci dwaj idą za graczem (reszta stoi albo skrada się)
export const paramOf = (k) => PARAM[k] || null;

// ----- plac boju Wardena: pirs (z układu miasta) i kilka metrów plaży przed nim -----
export const wardenSpot = () => ({ x: CITY.PIER.x, z: CITY.PIER.z1 - 6 });
export const arena = () => ({ x0: CITY.PIER.x - CITY.PIER.w / 2 - 4, x1: CITY.PIER.x + CITY.PIER.w / 2 + 4, z0: CITY.PIER.z0 - 10, z1: CITY.PIER.z1 });
export const inArena = (x, z) => { const a = arena(); return x >= a.x0 && x <= a.x1 && z >= a.z0 && z <= a.z1; };
// Granice ruchu potworów lądowych: miasto bez morza (plaża i pirs są jeszcze ok)
const bounds = () => ({ x0: CITY.X0 + 2, x1: CITY.X1 - 2, z0: CITY.Z0 + 2, z1: CITY.PIER.z0 + 4 });
// Punkt wolny od budynków (boxes: { x0,x1,y0,y1,z0,z1 }); r = promień ciała
export function pointFree(boxes, x, z, r) {
    const b = bounds(), m = r || 0.5; if (x < b.x0 || x > b.x1 || z < b.z0 || z > b.z1) return false;
    for (const q of boxes) { if (q.y1 < 0.6 || q.y0 > 1.4) continue; if (x > q.x0 - m && x < q.x1 + m && z > q.z0 - m && z < q.z1 + m) return false; }
    return true;
}
// Krok w stronę (albo od) celu z omijaniem ścian: próbuje kilku odchyleń od prostej, więc potwór ślizga się wzdłuż budynków (chodnik) zamiast przez nie przechodzić
export function stepToward(p, tx, tz, step, free, away) {
    const base = Math.atan2(tx - p.x, tz - p.z) + (away ? Math.PI : 0);
    for (const off of [0, 0.5, -0.5, 1.0, -1.0, 1.6, -1.6, 2.4, -2.4]) {
        const a = base + off, nx = p.x + Math.sin(a) * step, nz = p.z + Math.cos(a) * step;
        if (!free || free(nx, nz)) return { x: nx, z: nz, yaw: base };
    }
    return { x: p.x, z: p.z, yaw: base };
}
// Miejsce pojawienia się w pierścieniu min..max od gracza, poza jego polem widzenia (jeśli podano kierunek patrzenia) i w wolnym miejscu
export function pickSpot(from, rand, free, min, max, facing, tries) {
    const R = rand || Math.random;
    for (let i = 0; i < (tries || 30); i++) {
        const a = R() * Math.PI * 2, d = min + R() * (max - min), x = from.x + Math.sin(a) * d, z = from.z + Math.cos(a) * d;
        if (free && !free(x, z)) continue;
        if (facing && fin(facing.x) && fin(facing.z) && seenBy(from.x, from.z, facing.x, facing.z, x, z)) continue;
        return { x: x, z: z };
    }
    return null;
}

// ----- STALKER -----
export function newStalker(x, z, n) { return { id: 'stalker', kind: 'stalker', x: x, z: z, yaw: 0, hp: 1, max: 1, st: 'stalk', n: n | 0, tt: 0, tx: x, tz: z, tx2: x, tz2: z, cd: 3, fleeT: 0, away: 0 }; }
// players: [{ id, x, y, z, busted, fx, fz }] (fx, fz = kierunek patrzenia); o: { free(x,z), lights: [{x,z,r}], phase, blocked(p, s) }
// Zwraca { s: nowy stalker albo null (zniknął), hits: [{ victim, pct, kind, jump:false }], events }
export function stalkerStep(s0, dt, players, o) {
    const s = Object.assign({}, s0), d = dtOf(dt), P = MON.STALKER, hits = [], events = [], op = o || {}, live = players.filter(p => !p.busted && fin(p.x) && fin(p.z));
    s.tt += d; s.cd = Math.max(0, s.cd - d);
    let near = null, nd = Infinity; for (const p of live) { const k = Math.hypot(p.x - s.x, p.z - s.z); if (k < nd) { nd = k; near = p; } }
    if (!near || nd > P.gone) return { s: null, hits, events };
    const seen = live.some(p => fin(p.fx) && fin(p.fz) && Math.hypot(p.x - s.x, p.z - s.z) < P.see && seenBy(p.x, p.z, p.fx, p.fz, s.x, s.z) && !(op.blocked && op.blocked(p, s)));
    const th = (op.lights || []).find(l => Math.hypot(l.x - s.x, l.z - s.z) < l.r);
    if (th && s.st !== 'flee') { s.st = 'flee'; s.fleeT = P.fleeT; s.tx = th.x; s.tz = th.z; events.push('scared'); }
    const go = (tx, tz, speed, away) => { const m = stepToward(s, tx, tz, speed * d, op.free, away); s.x = m.x; s.z = m.z; s.yaw = m.yaw; };
    if (s.st === 'flee') {
        s.fleeT -= d; go(s.tx, s.tz, P.flee, true);
        if (s.fleeT <= 0) { s.st = op.phase === 'calm' ? 'leave' : 'stalk'; s.away = 0; }
    } else if (op.phase === 'calm') {   // noc się skończyła: znika dopiero, gdy nikt na niego nie patrzy
        s.st = 'leave'; if (!seen) { s.away += d; if (s.away > P.leaveT) return { s: null, hits, events: ['gone'] }; }
    } else if (seen) { s.st = 'frozen'; }
    else { s.st = 'stalk'; if (nd > P.touchR * 0.8) go(near.x, near.z, P.speed, false); s.yaw = Math.atan2(near.x - s.x, near.z - s.z); }
    // dotknięcie: nie zabija od razu (30%), potem wycofanie
    if (nd < P.touchR && s.cd <= 0 && s.st !== 'leave') {
        hits.push({ victim: near.id, pct: P.dmg, kind: 'stalker', jump: false }); s.cd = P.cd; s.st = 'flee'; s.fleeT = P.fleeHit; s.tx = near.x; s.tz = near.z; events.push('touch');
    }
    return { s: s, hits: hits, events: events };
}

// ----- BOSSOWIE -----
export function newBoss(kind, x, z, n) {
    const P = PARAM[kind]; if (!isBoss(kind) || !P) return null;
    return { id: kind, kind: kind, x: x, z: z, yaw: 0, hp: P.hp, max: P.hp, st: kind === 'warden' ? 'idle' : 'walk', n: n | 0, tt: 0, tx: x, tz: z, tx2: x, tz2: z, cd: 1.5, stgAcc: 0, stgT: 0, stgCd: 0 };
}
// Ile w tej fazie zostało telegrafu (0..1) do rysowania znacznika
export const teleProgress = (b) => b && b.st === 'tele' ? clamp(b.tt / PARAM[b.kind].tele, 0, 1) : 0;
// Trafienie bossa pociskiem: promień kontra pionowy walec (środek b.x, b.z); zwraca { t, zone } albo null. Strefa 'head' to górne 20% wysokości.
export function bossHit(o, d, b) {
    if (!b || b.st === 'dead') return null;
    const P = PARAM[b.kind], ox = o[0] - b.x, oz = o[2] - b.z, a = d[0] * d[0] + d[2] * d[2]; if (a < 1e-9) return null;
    const bq = ox * d[0] + oz * d[2], c = ox * ox + oz * oz - P.r * P.r, disc = bq * bq - a * c; if (disc < 0) return null;
    const sq = Math.sqrt(disc); let t = (-bq - sq) / a; if (t < 0) { if ((-bq + sq) / a < 0) return null; t = 0; }
    const y = o[1] + d[1] * t; if (y < 0 || y > P.h) return null;
    return { t: t, zone: y > P.h * 0.8 ? 'head' : 'body' };
}
// Obrażenia bossa (po stronie hosta): zwraca { b, killed }. Seria trafień w krótkim oknie rzuca go w stagger (przerywa telegraf).
export function bossDamage(b, dmg) {
    if (!b || b.st === 'dead' || !(dmg > 0)) return { b: b, killed: false };
    const P = PARAM[b.kind], n = Object.assign({}, b); n.hp = Math.max(0, n.hp - dmg); n.stgAcc += dmg; n.stgT = P.stagWin;
    if (n.hp <= 0) { n.st = 'dead'; n.tt = 0; return { b: n, killed: true }; }
    if (n.stgAcc >= P.stagDmg && n.stgCd <= 0 && (n.st === 'walk' || n.st === 'idle' || n.st === 'tele')) { n.st = 'stagger'; n.tt = 0; n.stgCd = P.stagCd; n.stgAcc = 0; }
    return { b: n, killed: false };
}
const nearestLive = (b, live, range) => { let best = null, bd = range; for (const p of live) { const k = Math.hypot(p.x - b.x, p.z - b.z); if (k < bd) { bd = k; best = p; } } return best; };
// Krok bossa. players: [{ id, x, y, z, busted }]; o: { free(x,z) }. Zwraca { b: nowy boss albo null (po zniknięciu ciała), hits: [{ victim, pct, kind, jump }], events }
export function bossStep(b0, dt, players, o) {
    const b = Object.assign({}, b0), d = dtOf(dt), P = PARAM[b.kind], hits = [], events = [], op = o || {};
    if (b.st === 'dead') { b.tt += d; return { b: b.tt >= MON.DEAD_KEEP ? null : b, hits, events }; }
    b.cd = Math.max(0, b.cd - d); b.stgCd = Math.max(0, b.stgCd - d); b.stgT = Math.max(0, b.stgT - d); if (b.stgT <= 0) b.stgAcc = 0;
    b.tt += d;
    const live = players.filter(p => !p.busted && fin(p.x) && fin(p.z));
    const strike = (pts, r) => { const got = new Set(); for (const q of pts) for (const p of live) { if (got.has(p.id) || (fin(p.y) && p.y > MON.HIT_Y + (b.kind === 'warden' ? 0.2 : 0))) continue; if (Math.hypot(p.x - q[0], p.z - q[1]) <= r) { got.add(p.id); hits.push({ victim: p.id, pct: P.dmg, kind: b.kind, jump: chases(b.kind) }); } } events.push('strike'); };
    if (b.st === 'stagger') { if (b.tt >= P.stag) { b.st = b.kind === 'warden' ? 'idle' : 'walk'; b.tt = 0; b.cd = Math.max(b.cd, 0.8); } return { b: b, hits: hits, events: events }; }
    if (b.st === 'rec') { if (b.tt >= P.rec) { b.st = b.kind === 'warden' ? 'idle' : 'walk'; b.tt = 0; } return { b: b, hits: hits, events: events }; }
    if (b.st === 'tele') {
        if (b.tt >= P.tele) {
            strike(b.kind === 'warden' ? [[b.tx, b.tz], [b.tx2, b.tz2]] : [[b.tx, b.tz]], b.kind === 'warden' ? P.hitR : P.slamR);
            b.st = 'rec'; b.tt = 0; b.cd = b.kind === 'warden' ? (b.hp < b.max / 2 ? P.cd2 : P.cd) : P.pause;
        }
        return { b: b, hits: hits, events: events };
    }
    if (chases(b.kind)) {
        // łowca idzie za graczem o wskazanym id (op.target), a gdy go nie ma, za najbliższym; z daleka po grafie ulic (op.nav), ostatnie metry prosto
        const pool = b.kind === 'hunter' && op.target && live.some(p => p.id === op.target) ? live.filter(p => p.id === op.target) : live;
        const t = nearestLive(b, pool, P.see); if (!t) return { b: b, hits: hits, events: events };
        const dist = Math.hypot(t.x - b.x, t.z - b.z), yaw = Math.atan2(t.x - b.x, t.z - b.z);
        if (dist > P.reach) { const wp = op.nav && dist > 16 ? op.nav(b, t) : null, m = stepToward(b, wp ? wp.x : t.x, wp ? wp.z : t.z, P.speed * d, op.free ? ((x, z) => op.free(x, z, P.r)) : null, false); b.x = m.x; b.z = m.z; b.yaw = m.yaw; }
        else { b.yaw = yaw; if (b.cd <= 0) { b.st = 'tele'; b.tt = 0; b.tx = b.x + Math.sin(yaw) * P.slamAt; b.tz = b.z + Math.cos(yaw) * P.slamAt; b.tx2 = b.tx; b.tz2 = b.tz; events.push('telegraph'); } }
    } else {
        const t = nearestLive(b, live.filter(p => inArena(p.x, p.z)), P.range); if (!t) return { b: b, hits: hits, events: events };
        b.yaw = Math.atan2(t.x - b.x, t.z - b.z);
        if (b.cd <= 0) {
            const a = arena(), cl = (x, z) => [clamp(x, a.x0, a.x1), clamp(z, a.z0, a.z1)], p1 = cl(t.x, t.z), p2 = b.hp < b.max / 2 ? cl(t.x, t.z + 3.2) : p1;
            b.st = 'tele'; b.tt = 0; b.tx = p1[0]; b.tz = p1[1]; b.tx2 = p2[0]; b.tz2 = p2[1]; events.push('telegraph');
        }
    }
    return { b: b, hits: hits, events: events };
}

// ----- reżyser: kiedy wypuścić którego potwora (host albo solo). phase: 'calm' | 'blackout' | 'horde' -----
export const newDirector = () => ({ prev: 'calm', hordes: 0, stalkPh: '', collectorDone: false, wardenDone: false, serial: 0 });
// o: { phase, has: { stalker, collector, warden }, clock, caseSolved }. Zwraca { d, spawn: ['stalker' | 'collector' | 'warden', ...] }
export function directorStep(d0, o) {
    const d = Object.assign({}, d0), spawn = [], ph = o.phase;
    if (ph !== d.prev) {
        if (ph === 'horde') d.hordes++;
        if (d.prev === 'horde' && ph === 'calm' && d.hordes >= 2 && !d.collectorDone && !o.has.collector) { d.collectorDone = true; spawn.push('collector'); }   // raz na noc: po DRUGIEJ hordzie
        d.prev = ph;
    }
    if ((ph === 'blackout' || ph === 'horde') && d.stalkPh !== ph && !o.has.stalker) { d.stalkPh = ph; spawn.push('stalker'); }
    if (ph === 'calm') d.stalkPh = '';
    if (!d.wardenDone && !o.has.warden && (o.caseSolved || o.clock >= MON.AFTER)) { d.wardenDone = true; spawn.push('warden'); }
    return { d: d, spawn: spawn };
}

// ----- nagroda: raz na dobę na bossa (zapis SAVE.gta.boss: { date, c, w }) -----
const DATE = /^\d{4}-\d{2}-\d{2}$/;
export const newBossSave = () => ({ date: '', c: 0, w: 0 });
export function normalizeBoss(raw) {
    const out = newBossSave(); if (!raw || typeof raw !== 'object') return out;
    if (typeof raw.date === 'string' && DATE.test(raw.date)) { out.date = raw.date; out.c = raw.c === 1 ? 1 : 0; out.w = raw.w === 1 ? 1 : 0; }
    return out;
}
// Zwraca { save, paid, bucks, bones, ach }; zabity drugi raz tego samego dnia nic nie płaci
export function claimBoss(save, kind, today) {
    const key = kind === 'collector' ? 'c' : kind === 'warden' ? 'w' : null, R = MON.REWARD[kind];
    let s = normalizeBoss(save); if (!key || !R || typeof today !== 'string' || !DATE.test(today)) return { save: s, paid: false, bucks: 0, bones: 0, ach: null };
    if (s.date !== today) s = { date: today, c: 0, w: 0 };
    if (s[key] === 1) return { save: s, paid: false, bucks: 0, bones: 0, ach: null };
    s = Object.assign({}, s, { [key]: 1 });
    return { save: s, paid: true, bucks: R.bucks, bones: R.bones, ach: R.ach };
}

// ----- sieć: migawka [id, x, z, yaw, hp, st, n, tt, tx, tz, tx2, tz2]; goście przyjmują ją TYLKO przez cleanBoss -----
const r2 = (v) => Math.round(v * 100) / 100;
export const snapMon = (list) => list.filter(Boolean).slice(0, MON.MAX_ALL).map(b => [b.id, r2(b.x), r2(b.z), r2(b.yaw), Math.round(b.hp), b.st, b.n | 0, r2(Math.min(b.tt, 9)), r2(b.tx), r2(b.tz), r2(b.tx2), r2(b.tz2)]);
export function cleanBoss(a) {
    if (!Array.isArray(a) || a.length > MON.MAX_ALL) return [];
    const out = [];
    for (const e of a) {
        if (!Array.isArray(e) || e.length !== 12 || !KINDS.includes(e[0]) || !STATES.includes(e[5]) || out.some(q => q.id === e[0])) continue;
        if (![1, 2, 3, 4, 6, 7, 8, 9, 10, 11].every(i => fin(e[i]))) continue;
        const P = PARAM[e[0]], c = (v) => clamp(v, -MON.MAX_COORD, MON.MAX_COORD), mx = isBoss(e[0]) ? P.hp : 1;
        out.push({ id: e[0], kind: e[0], x: c(e[1]), z: c(e[2]), yaw: clamp(e[3], -7, 7), hp: clamp(Math.round(e[4]), 0, mx), max: mx, st: e[5], n: clamp(Math.round(e[6]), 0, 9999), tt: clamp(e[7], 0, 9), tx: c(e[8]), tz: c(e[9]), tx2: c(e[10]), tz2: c(e[11]) });
    }
    if (out.filter(q => q.id === 'collector' || q.id === 'warden').length > MON.MAX_BOSS || out.filter(q => q.id === 'stalker').length > MON.MAX_STALKER || out.filter(q => q.id === 'hunter').length > MON.MAX_HUNTER) return [];
    return out;
}

// ----- kontrola spójności (test) -----
export function monsterProblems() {
    const bad = [], a = arena(), w = wardenSpot();
    if (!(MON.STALKER.speed < PLAYER_MAX && MON.STALKER.flee < PLAYER_MAX && MON.COLLECTOR.speed < PLAYER_MAX)) bad.push('a monster is as fast as the player');
    if (Math.abs(MON.COLLECTOR.speed - 3.4 * PACE) > 1e-9) bad.push('the Collector speed is not 3.4 * PACE');
    if (MON.COLLECTOR.hp !== 300) bad.push('the Collector should have 300 HP');
    if (!(MON.HUNTER.speed < PLAYER_MAX) || MON.HUNTER.tele < 1.2 || MON.HUNTER.dmg > 40 || MON.HUNTER.reach <= MON.HUNTER.slamAt || MON.HUNTER.slamR < MON.HUNTER.r) bad.push('the Bounty Hunter is too fast, too strong or inconsistent');
    if (MON.COLLECTOR.tele < 1.2 || MON.WARDEN.tele < 1.2) bad.push('the telegraph is shorter than 1.2 s');
    if (MON.COLLECTOR.dmg !== 40 || MON.STALKER.dmg !== 30 || MON.WARDEN.dmg >= 100) bad.push('damage values are off');
    if (w.z < CITY.PIER.z0 || w.z > CITY.PIER.z1 || Math.abs(w.x - CITY.PIER.x) > CITY.PIER.w / 2) bad.push('the Warden is not on the pier');
    if (a.z1 + 0.01 < CITY.PIER.z1 || a.z1 > CITY.Z1) bad.push('the arena does not fit the map');
    if (Math.abs(w.z - CITY.EXIT[2]) < MON.WARDEN.r + 1.5) bad.push('the Warden stands in the exit door');
    if (MON.COLLECTOR.reach <= MON.COLLECTOR.slamAt || MON.COLLECTOR.slamR < MON.COLLECTOR.r) bad.push('the Collector reach is inconsistent');
    // symulacja: telegraf zawsze poprzedza cios, a stojący w miejscu gracz dostaje dokładnie jedno trafienie na cykl
    let b = newBoss('collector', 0, 0, 1), first = -1, t = 0; const pl = [{ id: 'p', x: 1.5, y: 0, z: 1.0, busted: false }];
    for (let i = 0; i < 600 && first < 0; i++) { const r = bossStep(b, 0.05, pl, {}); b = r.b; t += 0.05; if (r.hits.length) first = t; if (!fin(b.x) || !fin(b.z)) { bad.push('NaN in the boss step'); break; } }
    if (first >= 0 && first < MON.COLLECTOR.tele) bad.push('the Collector strikes before the telegraph ends');
    if (first < 0) bad.push('the Collector never strikes a standing player');
    return bad;
}
