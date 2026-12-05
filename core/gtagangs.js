// ==========================================
// SCARY GTA: GANGI I DZIELNICE (czysta logika, bez THREE; 3D i integracja: core/gtagangsfx.js i levels/scarygta.js; testy: tests/logic.mjs (blok "gangi"), w przeglądarce tests/gangs.mjs).
// Cztery frakcje dzielą miasto WEDŁUG ROLI KWARTAŁU (`ROLES` z citylayout.js), więc terytoria pokrywają całą siatkę, także po powiększeniu mapy, i nie zmieniają `buildCity`:
//   Dock Rats (doki, port kontenerowy, marina), Neon Saints (centrum, kasyna, centra handlowe, plac, stadion), Rust Kings (przemysł, magazyny, lotnisko), Hollow Boys (przedmieścia, stare miasto, motele, parki, pola, kampus, szpital).
//   Rola spoza tabeli (nowa) i teren poza siatką (plaża, bulwar, pirs) to 'neutral'. Rywale: Dock Rats - Rust Kings oraz Neon Saints - Hollow Boys.
// WROGOŚĆ (`SAVE.gta.rep { gangId: -100..100 }`, zawsze przez normalizeGta): dodatnia = gang cię nienawidzi, ujemna = sojusznik. Napad w terytorium gangu podnosi jego wrogość i obniża wrogość jego rywala (wypłaty napadu
//   się NIE zmieniają: to tylko zdarzenie `rep`); zabicie członka gangu podnosi wrogość mocniej. Wrogość >= HOSTILE (40): w terytorium gangu patrol 3-6 członków goni gracza i strzela (słabsi od policji: HP 60,
//   pistolet, celność ok. 35%, strzał co 0,8 s, 25 obrażeń w ciało); <= ALLY (-40): sojusznik, tylko radio i spokój (bez zmian w ekonomii). Wrogość powoli maleje (`decayRep`, raz na wejście do poziomu).
// OBRAŻENIA liczy WYŁĄCZNIE host albo solo, z własnego widoku głów graczy (`gangShotStep` + zasłanianie budynkami `lineBlocked`), ścieżką `hurt`/`bust` z powodem `shot`; goście dostają listę
//   gangsterów w migawce (`cleanGangs`) i tylko ją rysują. Policja i gangi się nie biją. Nic tu nie rusza ciepła ani gwiazdek.
// ==========================================
import { CITY, ROLES, blockRect } from './citylayout.js';
import { streetGraph, nearestNode, findPath } from './cityai.js';
import * as HST from './gtaheists.js';
const fin = (n) => typeof n === 'number' && Number.isFinite(n);
const clampN = (v, a, b) => Math.min(b, Math.max(a, v));
const dtOf = (dt) => Math.min(Math.max(+dt || 0, 0), 0.5);

export const NEUTRAL = 'neutral';
export const GANGS = [
    { id: 'dockrats', name: 'Dock Rats', color: '#2fb6d8', hex: 0x2fb6d8, rival: 'rustkings', roles: ['docks', 'container', 'marina'] },
    { id: 'neonsaints', name: 'Neon Saints', color: '#ff3fd0', hex: 0xff3fd0, rival: 'hollowboys', roles: ['downtown', 'casino', 'mall', 'plaza', 'stadium'] },
    { id: 'rustkings', name: 'Rust Kings', color: '#d8782a', hex: 0xd8782a, rival: 'dockrats', roles: ['industrial', 'warehouse', 'airport', 'runway'] },
    { id: 'hollowboys', name: 'Hollow Boys', color: '#9ad84a', hex: 0x9ad84a, rival: 'neonsaints', roles: ['suburb', 'motel', 'old', 'park', 'farm', 'campus', 'hospital'] }
];
export const GANG_IDS = GANGS.map(g => g.id);
export const gangById = (id) => GANGS.find(g => g.id === id) || null;
export const gangIndex = (id) => GANG_IDS.indexOf(id);
export const rivalOf = (id) => { const g = gangById(id); return g ? g.rival : null; };
export const gangName = (id) => { const g = gangById(id); return g ? g.name : 'Nobody'; };
const ROLE_GANG = {}; for (const g of GANGS) for (const r of g.roles) ROLE_GANG[r] = g.id;

export const REP = { MIN: -100, MAX: 100, HOSTILE: 40, ALLY: -40, HEIST: 14, HEIST_RIVAL: -7, KILL: 20, KILL_RIVAL: -8, DECAY: 4 };
export const MEMBER = { HP: 60, DMG: 25, RATE: 0.8, AIM: 0.8, ACC: 0.35, ACC_FAR: 0.2, ACC_NEAR_R: 18, RANGE: 26, STOP: 7, WALK: 1.1, CHASE: 3.4, MAX: 8, PER_OWNER: 6, SNAP_MAX: 12,
    RING: [30, 62], DESPAWN: 90, DROP_FAR: 40, LEAVE_T: 6, PLAN_T: 1.5, HOP: [2, 5], DIRECT_R: 16, IDLE_COUNT: 2, TURF_PAD: 7, HEAD_Y: 1.7 };

// ----- terytoria -----
// Terytorium wg roli: tekst (rola), obiekt z `role` albo kwartał { i, j }; nieznana rola to 'neutral'
export function territoryOf(x) {
    let role = null;
    if (typeof x === 'string') role = x;
    else if (x && typeof x === 'object') { if (typeof x.role === 'string') role = x.role; else if (Number.isInteger(x.i) && Number.isInteger(x.j) && ROLES[x.j] && ROLES[x.j][x.i]) role = ROLES[x.j][x.i]; }
    return role && ROLE_GANG[role] ? ROLE_GANG[role] : NEUTRAL;
}
/** @type {{ i: number, j: number, role: string, x0: number, x1: number, z0: number, z1: number }[] | null} */
let BLOCKS = null;
// Kwartały z rozszerzeniem o pół ulicy (ulice należą do sąsiada), liczone z blockRect, więc działa po zmianie wymiarów miasta
export function gangBlocks() {
    if (BLOCKS) return BLOCKS;
    const pad = CITY.STREET / 2; BLOCKS = [];
    for (let j = 0; j < ROLES.length; j++) for (let i = 0; i < ROLES[j].length; i++) { const r = blockRect(i, j); BLOCKS.push({ i: i, j: j, role: ROLES[j][i], x0: r.x0 - pad, x1: r.x1 + pad, z0: r.z0 - pad, z1: r.z1 + pad }); }
    return BLOCKS;
}
export function blockAt(x, z) { if (!fin(x) || !fin(z)) return null; for (const b of gangBlocks()) if (x >= b.x0 && x < b.x1 && z >= b.z0 && z < b.z1) return b; return null; }
export function territoryAt(x, z) { const b = blockAt(x, z); return b ? territoryOf(b.role) : NEUTRAL; }
// Kwartały z gangiem do tintu mapy (telefon): [{ x0, x1, z0, z1, gang }] w granicach samego kwartału (bez ulic)
let TINTS = null;
export function blockTints() { return TINTS || (TINTS = gangBlocks().map(b => { const r = blockRect(b.i, b.j); return { x0: r.x0, x1: r.x1, z0: r.z0, z1: r.z1, gang: territoryOf(b.role) }; }).filter(t => t.gang !== NEUTRAL)); }
// Napad (id z gtaheists.js) -> gang terytorium budynku albo 'neutral'
export function gangOfHeist(id) { const p = HST.parseId(id); if (!p || !p.bid) return NEUTRAL; const [i, j] = p.bid.split(',').map(Number); return territoryOf({ i: i, j: j }); }

// ----- wrogość -----
export const newRep = () => { const o = {}; for (const id of GANG_IDS) o[id] = 0; return o; };
export function normalizeRep(raw) {
    const out = newRep(); if (!raw || typeof raw !== 'object') return out;
    for (const id of GANG_IDS) { const v = raw[id]; if (fin(v)) out[id] = clampN(Math.round(v), REP.MIN, REP.MAX); }
    return out;
}
export const repState = (v) => !fin(v) ? 'neutral' : v >= REP.HOSTILE ? 'hostile' : v <= REP.ALLY ? 'ally' : 'neutral';
// Zdarzenie { type: 'heist' | 'kill', gang }: własny gang +, rywal -; zwraca nową mapę (niezmienną)
export function repAfter(rep, ev) {
    const out = normalizeRep(rep); if (!ev || !gangById(ev.gang)) return out;
    const up = ev.type === 'kill' ? REP.KILL : ev.type === 'heist' ? REP.HEIST : 0, dn = ev.type === 'kill' ? REP.KILL_RIVAL : ev.type === 'heist' ? REP.HEIST_RIVAL : 0;
    out[ev.gang] = clampN(out[ev.gang] + up, REP.MIN, REP.MAX); const r = rivalOf(ev.gang); if (r) out[r] = clampN(out[r] + dn, REP.MIN, REP.MAX);
    return out;
}
// Powolne wygasanie: każdy wpis przesuwa się o n w stronę zera (wołane raz na wejście do poziomu)
export function decayRep(rep, n) { const out = normalizeRep(rep), d = fin(n) ? Math.max(0, Math.floor(n)) : REP.DECAY; for (const id of GANG_IDS) { const v = out[id]; out[id] = v > 0 ? Math.max(0, v - d) : Math.min(0, v + d); } return out; }
// Ile członków chce mieć gracz stojący w terytorium `gang` przy wrogości `v`: { attack, idle }
export function wantedCount(gang, v) {
    if (!gangById(gang)) return { attack: 0, idle: 0 };
    const st = repState(v);
    if (st === 'hostile') return { attack: clampN(3 + Math.floor((v - REP.HOSTILE) * 3.99 / (REP.MAX - REP.HOSTILE)), 3, MEMBER.PER_OWNER), idle: 0 };
    if (st === 'ally') return { attack: 0, idle: 0 };
    return { attack: 0, idle: MEMBER.IDLE_COUNT };
}
// Napisy do radia i telefonu
export function turfLine(gang, v) {
    const n = gangName(gang), st = repState(v);
    if (!gangById(gang)) return null;
    return st === 'hostile' ? "You're in " + n + ' turf. They want you dead.' : st === 'ally' ? "You're in " + n + " turf. They know you, keep it quiet." : "You're in " + n + ' turf.';
}
export function phoneLine(gang, rep) {
    if (!gangById(gang)) return 'TURF: neutral ground';
    const v = normalizeRep(rep)[gang]; return 'TURF: ' + gangName(gang) + '  ' + repState(v).toUpperCase() + ' (' + (v > 0 ? '+' : '') + v + ')';
}
export const tintRgba = (gang, a) => { const g = gangById(gang); if (!g) return 'rgba(0,0,0,0)'; return 'rgba(' + ((g.hex >> 16) & 255) + ',' + ((g.hex >> 8) & 255) + ',' + (g.hex & 255) + ',' + a + ')'; };

// ----- członkowie gangu -----
export function newMember(id, gang, owner, x, z, attack) { return { id: id, gang: gang, owner: owner, x: x, z: z, yaw: 0, hp: MEMBER.HP, attack: !!attack, mode: attack ? 'chase' : 'idle', path: [], pi: 0, planT: 0, wait: 1, ttl: -1, sh: { cd: MEMBER.AIM }, flash: 0, gone: false }; }
export function hitMember(m, dmg) { if (!m || !fin(dmg) || dmg <= 0) return { dead: !!(m && m.hp <= 0) }; m.hp -= dmg; return { dead: m.hp <= 0 }; }
// Strzał członka: { fire, hit }; czas celowania liczy się tylko przy widoku i w zasięgu, odnowienie RATE. R: generator 0..1
export function gangShotStep(sh, dt, ctx, R) {
    const d = dtOf(dt), rnd = R || Math.random, ok = ctx && ctx.los && fin(ctx.dist) && ctx.dist <= MEMBER.RANGE;
    if (!ok) { sh.cd = Math.max(sh.cd, MEMBER.AIM); return { fire: false, hit: false }; }
    sh.cd -= d; if (sh.cd > 0) return { fire: false, hit: false };
    sh.cd = MEMBER.RATE;
    const far = clampN((ctx.dist - MEMBER.ACC_NEAR_R) / (MEMBER.RANGE - MEMBER.ACC_NEAR_R), 0, 1), acc = MEMBER.ACC + (MEMBER.ACC_FAR - MEMBER.ACC) * far;
    return { fire: true, hit: rnd() < acc };
}
const stepTo = (m, tx, tz, sp, d) => { const dx = tx - m.x, dz = tz - m.z, l = Math.hypot(dx, dz); if (l < 1e-6) return 0; const s = Math.min(sp * d, l); m.x += dx / l * s; m.z += dz / l * s; m.yaw = Math.atan2(dx, dz); return l - s; };
// ctx: { graph, tx, tz (cel), dist, los, leave, rnd }; zmienia m (m.gone = true: usuń)
export function memberStep(m, dt, ctx) {
    const d = dtOf(dt), g = ctx && ctx.graph, rnd = (ctx && ctx.rnd) || Math.random; m.flash = Math.max(0, m.flash - d);
    if (ctx && ctx.leave) { if (m.ttl < 0) m.ttl = MEMBER.LEAVE_T; m.ttl -= d; if (m.ttl <= 0) { m.gone = true; return m; } } else m.ttl = -1;
    if (!g) return m;
    if (m.attack && ctx && fin(ctx.tx) && fin(ctx.tz)) {
        const dist = ctx.dist === undefined ? Math.hypot(ctx.tx - m.x, ctx.tz - m.z) : ctx.dist;
        if (dist <= MEMBER.STOP && ctx.los) { m.yaw = Math.atan2(ctx.tx - m.x, ctx.tz - m.z); return m; }   // stoi i strzela
        if (ctx.los && dist < MEMBER.DIRECT_R) { stepTo(m, ctx.tx, ctx.tz, MEMBER.CHASE, d); return m; }
        m.planT -= d;
        if (m.planT <= 0 || !m.path.length) { m.planT = MEMBER.PLAN_T; m.path = findPath(g, nearestNode(g, m.x, m.z), nearestNode(g, ctx.tx, ctx.tz)); m.pi = 0; }
        if (m.pi < m.path.length) { const n = g.nodes[m.path[m.pi]]; if (stepTo(m, n.x, n.z, MEMBER.CHASE, d) < 0.4) m.pi++; }
        else stepTo(m, ctx.tx, ctx.tz, MEMBER.CHASE, d);
        return m;
    }
    // luzak: postój, potem przejście do sąsiedniego węzła ulicy
    if (m.path.length && m.pi < m.path.length) { const n = g.nodes[m.path[m.pi]]; if (stepTo(m, n.x, n.z, MEMBER.WALK, d) < 0.4) m.pi++; return m; }
    m.wait -= d;
    if (m.wait <= 0) { const nd = nearestNode(g, m.x, m.z), adj = g.nodes[nd].adj; m.wait = MEMBER.HOP[0] + rnd() * (MEMBER.HOP[1] - MEMBER.HOP[0]); if (adj.length) { const to = adj[Math.floor(rnd() * adj.length) % adj.length]; m.path = [to]; m.pi = 0; } }
    return m;
}
// Węzeł ulicy w pierścieniu wokół gracza i w terytorium gangu: { x, z } albo null
export function spawnSpot(g, gang, px, pz, R) {
    const rnd = R || Math.random, ok = [];
    g.nodes.forEach((n) => { const d = Math.hypot(n.x - px, n.z - pz); if (d >= MEMBER.RING[0] && d <= MEMBER.RING[1] && territoryAt(n.x, n.z) === gang) ok.push(n); });
    if (!ok.length) return null; const n = ok[Math.floor(rnd() * ok.length) % ok.length]; return { x: n.x, z: n.z };
}
// Plan obsady (czysty): players [{ id, x, z, rep, busted }], members -> { spawn: [{ owner, gang, attack }] (najwyżej 1), drop: [id] }
export function planRoster(members, players, graphOk, cap) {
    const out = { spawn: [], drop: [], leave: {} }; let total = members.filter(m => !m.gone).length, best = null;
    const wants = {};
    for (const p of players) {
        const gang = p.busted ? NEUTRAL : territoryAt(p.x, p.z), w = wantedCount(gang, normalizeRep(p.rep)[gang]), mine = members.filter(m => m.owner === p.id && !m.gone);
        wants[p.id] = { gang: gang, w: w };
        for (const m of mine) if (m.gang !== gang || (m.attack ? w.attack : w.idle) === 0) out.leave[m.id] = true;   // gracz wyszedł z terytorium albo gniew minął: odchodzą
        const have = mine.filter(m => m.attack && !out.leave[m.id]).length, haveI = mine.filter(m => !m.attack && !out.leave[m.id]).length;
        const defA = w.attack - have, defI = w.idle - haveI;
        if (defA > 0 && graphOk && (!best || best.def < defA + 100)) best = { owner: p.id, gang: gang, attack: true, def: defA + 100 };   // wrogi gang ma pierwszeństwo
        else if (defI > 0 && graphOk && !best) best = { owner: p.id, gang: gang, attack: false, def: defI };
        if (have > w.attack) { const far = mine.filter(m => m.attack && Math.hypot(m.x - p.x, m.z - p.z) > MEMBER.DROP_FAR).sort((a, b) => Math.hypot(b.x - p.x, b.z - p.z) - Math.hypot(a.x - p.x, a.z - p.z)); if (far.length) out.drop.push(far[0].id); }
    }
    for (const m of members) if (!m.gone && !wants[m.owner]) out.drop.push(m.id);   // właściciel wyszedł z poziomu
    if (best && total - out.drop.length < Math.min(MEMBER.MAX, fin(cap) ? cap : MEMBER.MAX)) out.spawn.push({ owner: best.owner, gang: best.gang, attack: best.attack });
    return out;
}

// ----- sieć: lista aktywnych gangsterów w migawce hosta (id, x, z, gang, kierunek, błysk) -----
export function snapMembers(members) { return members.filter(m => !m.gone).slice(0, MEMBER.SNAP_MAX).map(m => [m.id | 0, +m.x.toFixed(1), +m.z.toFixed(1), gangIndex(m.gang), +m.yaw.toFixed(2), m.flash > 0 ? 1 : 0]); }
export function cleanGangs(a) {
    if (!Array.isArray(a)) return [];
    const out = [], seen = new Set(), hx = (v) => clampN(v, CITY.X0 - 60, CITY.X1 + 60), hz = (v) => clampN(v, CITY.Z0 - 60, CITY.Z1 + 60);
    for (const e of a.slice(0, MEMBER.SNAP_MAX)) {
        if (!Array.isArray(e) || e.length < 6 || !Number.isInteger(e[0]) || e[0] < 0 || e[0] > 1e7 || seen.has(e[0]) || !fin(e[1]) || !fin(e[2]) || !Number.isInteger(e[3]) || e[3] < 0 || e[3] >= GANGS.length || !fin(e[4])) continue;
        seen.add(e[0]); out.push({ id: e[0], x: hx(e[1]), z: hz(e[2]), gang: GANG_IDS[e[3]], yaw: clampN(e[4], -7, 7), flash: e[5] ? 1 : 0 });
    }
    return out;
}
// Zdarzenie śmierci członka od hosta: { g, x, z, a, by }
export function cleanGangKill(m) {
    if (!m || typeof m !== 'object' || !gangById(m.g) || !fin(m.x) || !fin(m.z) || !fin(m.a)) return null;
    return { gang: m.g, x: clampN(m.x, CITY.X0 - 60, CITY.X1 + 60), z: clampN(m.z, CITY.Z0 - 60, CITY.Z1 + 60), yaw: clampN(m.a, -7, 7), by: typeof m.by === 'string' ? m.by.replace(/[^\w:.-]/g, '').slice(0, 48) : '' };
}
// Gość zgłasza hostowi własną wrogość (zapis jest lokalny); host i tak używa jej tylko do liczby gangsterów wokół TEGO gracza
export function cleanRepMsg(m) { return m && typeof m === 'object' && m.k === 'ev' && m.kind === 'rep' && m.r && typeof m.r === 'object' ? { k: 'ev', kind: 'rep', r: normalizeRep(m.r) } : null; }
export const graphOf = () => streetGraph();
