// ==========================================
// SCARY GTA, ETAP 3b (czysta logika, bez THREE): broń, trafienia, życie i tryby PvP. Wszystko rozstrzyga HOST (albo solo) z własnego widoku graczy;
// klient wysyła tylko {o, d} (początek i kierunek strzału), a host sprawdza tempo, magazynek, odległość od głowy strzelca i zasłonięcie przez budynki.
// Tryb: łatwy poziom = CO-OP (bez ognia przyjacielskiego), normalny i koszmar = FFA (wszyscy do wszystkich). Testy: tests/logic.mjs (blok "etap 3b").
// ==========================================
import { lineBlocked } from './cityai.js';
export const GUN = { HP: 100, DMG: 25, HEAD_MUL: 2, RATE: 0.28, MAG: 12, RELOAD: 1.6, RANGE: 60, HEAD_R: 0.2, TORSO_R: 0.34, LEG_R: 0.3, ORIGIN_TOL: 2.5, RESPAWN: 5, PROTECT: 3, COP_EYE: 1.7, COP_HP: 100, MAX_COORD: 700 };
// Bronie: pistolet (domyślny) i strzelba (z skrzyni w magazynie; 8 naboi, 2 w komorze, 6 pocisków na strzał). Parametry czyta host (tempo, magazynek, przeładowanie) i klient (ten sam wzór w lokalnym `shotCheck`).
export const WEAPONS = {
    pistol: { id: 'pistol', rate: GUN.RATE, mag: GUN.MAG, reload: GUN.RELOAD, pellets: 1 },
    shotgun: { id: 'shotgun', rate: 0.9, mag: 2, reload: 2.2, pellets: 6, spread: 0.075, dmgMul: 0.4, near: 6, range: 24, shells: 8, perCar: 1 },
    // Ze sklepu AMMU-NATION (core/ammulogic.js): `shells` to ZAPAS naboi (razem z załadowanymi) dla każdej broni poza pistoletem; `dmg` to obrażenia pocisku w % (głowa x2)
    smg: { id: 'smg', rate: 0.09, mag: 30, reload: 1.8, pellets: 1, dmg: 11, range: 55, shells: 90, perCar: 1 },
    rifle: { id: 'rifle', rate: 0.5, mag: 8, reload: 2.4, pellets: 1, dmg: 48, range: 80, shells: 32, perCar: 2 }
};
export const WEAPON_KINDS = Object.keys(WEAPONS).filter(k => k !== 'pistol');
export const MAX_RESERVE = 120;
const fin = (n) => typeof n === 'number' && Number.isFinite(n);
const vec = (a) => Array.isArray(a) && a.length === 3 && a.every(v => fin(v) && Math.abs(v) < GUN.MAX_COORD) ? a : null;
export const modeFor = (diffId) => diffId === 'easy' ? 'coop' : 'ffa';
export const friendlyFire = (mode) => mode === 'ffa';
export const newShooter = () => ({ ammo: GUN.MAG, last: -9, reloadAt: -1, hp: GUN.HP, deadUntil: 0, protectUntil: 0, weapon: 'pistol', shells: 0, pAmmo: GUN.MAG, gunAt: -999, gren: 0, grAt: -99 });
export const weaponOf = (sh) => (sh && WEAPONS[sh.weapon]) || WEAPONS.pistol;
// Wiadomość strzału od klienta: tylko dwa trzyelementowe wektory ze skończonych liczb
export function cleanShot(m) {
    if (!m || typeof m !== 'object') return null;
    const o = vec(m.o), d = vec(m.d); if (!o || !d) return null;
    const len = Math.hypot(d[0], d[1], d[2]); if (len < 0.9 || len > 1.1) return null;
    return { o: o, d: [d[0] / len, d[1] / len, d[2] / len] };
}
// Czy strzał jest dozwolony (host): żywy strzelec, tempo, magazynek i przeładowanie, początek lufy blisko głowy strzelca. Zużywa nabój, gdy ok.
export function shotCheck(sh, shot, now, head) {
    if (!sh || !shot) return { ok: false, reason: 'bad' };
    if (now < sh.deadUntil) return { ok: false, reason: 'dead' };
    if (!head || !fin(head.x) || !fin(head.y) || !fin(head.z)) return { ok: false, reason: 'nohead' };
    if (Math.hypot(shot.o[0] - head.x, shot.o[1] - head.y, shot.o[2] - head.z) > GUN.ORIGIN_TOL) return { ok: false, reason: 'origin' };
    const wp = weaponOf(sh);
    if (sh.reloadAt >= 0) { if (now >= sh.reloadAt) { sh.ammo = wp.id !== 'pistol' ? Math.min(wp.mag, sh.shells) : wp.mag; sh.reloadAt = -1; } else return { ok: false, reason: 'reloading' }; }
    if (now - sh.last < wp.rate * 0.8) return { ok: false, reason: 'rate' };
    if (sh.ammo <= 0) { sh.reloadAt = now + wp.reload; return { ok: false, reason: 'empty' }; }
    sh.ammo--; sh.last = now;
    if (wp.id !== 'pistol') { sh.shells--; if (sh.shells <= 0) { sh.weapon = 'pistol'; sh.shells = 0; sh.ammo = sh.pAmmo; sh.reloadAt = -1; } else if (sh.ammo === 0) sh.reloadAt = now + wp.reload; }   // ostatni nabój oddany: wracasz do pistoletu z jego magazynkiem
    else if (sh.ammo === 0) sh.reloadAt = now + wp.reload;
    return { ok: true, weapon: wp.id };
}
function raySphere(o, d, c, r) {
    const ox = o[0] - c[0], oy = o[1] - c[1], oz = o[2] - c[2], b = ox * d[0] + oy * d[1] + oz * d[2], cc = ox * ox + oy * oy + oz * oz - r * r, disc = b * b - cc;
    if (disc < 0) return null; const t = -b - Math.sqrt(disc); return t > 0 ? t : (-b + Math.sqrt(disc) > 0 ? 0.0001 : null);
}
// Trafienie w gracza po głowie z widoku hosta: kula głowy (headshot), tors i nogi (ciało)
export function playerHit(o, d, head) {
    const parts = [[[head.x, head.y, head.z], GUN.HEAD_R, 'head'], [[head.x, head.y - 0.5, head.z], GUN.TORSO_R, 'body'], [[head.x, head.y - 0.95, head.z], GUN.LEG_R, 'body']];
    let best = null; for (const [c, r, z] of parts) { const t = raySphere(o, d, c, r); if (t !== null && (!best || t < best.t)) best = { t: t, zone: z }; }
    return best;
}
// Rozstrzygnięcie strzału: najbliższy cel w zasięgu, niezasłonięty budynkiem. targets: [{ id, kind: 'player'|'cop', head:{x,y,z} | pos:{x,z}, ignore }]
export function resolveShot(o, d, targets, boxes, shooterId) {
    let best = null;
    for (const tg of targets) {
        if (tg.id === shooterId || tg.ignore) continue;
        let h = null;
        if (tg.hit) h = tg.hit(o, d);   // cel z własnym walcem trafień (boss)
        else if (tg.kind === 'cop' || tg.kind === 'gang') h = playerHit(o, d, { x: tg.pos.x, y: GUN.COP_EYE, z: tg.pos.z });   // policjant ma te same strefy co gracz (głowa 1,7 m)
        else h = playerHit(o, d, tg.head);
        if (!h || h.t > GUN.RANGE || (best && h.t >= best.t)) continue;
        const e = [o[0] + d[0] * h.t, o[1] + d[1] * h.t, o[2] + d[2] * h.t];
        if (e[1] < -0.2 || lineBlocked(o, e, boxes)) continue;
        best = { id: tg.id, kind: tg.kind, zone: h.zone, t: h.t, e: e };
    }
    return best;
}
export const damageOf = (zone) => GUN.DMG * (zone === 'head' ? GUN.HEAD_MUL : 1);
// Obrażenia: ochrona po odrodzeniu i martwy cel ignorują trafienie
export function hurt(sh, dmg, now) {
    if (now < sh.protectUntil || now < sh.deadUntil) return { hp: sh.hp, dead: false, ignored: true };
    sh.hp = Math.max(0, sh.hp - dmg);
    if (sh.hp <= 0) { sh.deadUntil = now + GUN.RESPAWN; return { hp: 0, dead: true, ignored: false }; }
    return { hp: sh.hp, dead: false, ignored: false };
}
export function revive(sh, now) { sh.hp = GUN.HP; sh.ammo = GUN.MAG; sh.weapon = 'pistol'; sh.shells = 0; sh.gren = 0; sh.pAmmo = GUN.MAG; sh.reloadAt = -1; sh.deadUntil = 0; sh.protectUntil = now + GUN.PROTECT; }
// Efekt strzału od hosta (kreska śladu, trafienie, zabójstwo) i mapa życia: tylko skończone liczby i krótkie identyfikatory
const tidy = (id) => { const s = typeof id === 'string' ? id.replace(/[^\w:.-]/g, '').slice(0, 48) : ''; return s || null; };
export function cleanFx(m) {
    if (!m || typeof m !== 'object') return null;
    const o = vec(m.o), e = vec(m.e), s = tidy(m.s); if (!o || !e || !s) return null;
    const cb = Array.isArray(m.cb) && m.cb.length === 3 && m.cb.every(fin) && Math.abs(m.cb[0]) < GUN.MAX_COORD && Math.abs(m.cb[1]) < GUN.MAX_COORD && Math.abs(m.cb[2]) <= 7 ? [m.cb[0], m.cb[1], m.cb[2]] : null;   // ciało zabitego policjanta: x, z, kierunek upadku
    return { s: s, o: o, e: e, hit: m.h ? tidy(m.h) : null, zone: m.z === 'h' ? 'head' : 'body', kill: !!m.kill, cop: !!m.c, body: cb, dmg: fin(m.p) ? Math.max(0, Math.min(100, Math.round(m.p))) : 0 };
}
export function cleanHp(o) {
    const out = {}; if (!o || typeof o !== 'object' || Array.isArray(o)) return out; let n = 0;
    for (const k of Object.keys(o)) { if (n >= 10) break; const id = tidy(k); if (id && fin(o[k])) { out[id] = Math.max(0, Math.min(GUN.HP, o[k])); n++; } }
    return out;
}
// Wpis w dzienniku zabójstw: tylko bezpieczne nicki (bez nowych linii, znaków sterujących i znaczników)
export const feedLine = (a, v, head, how) => String(a || 'Player').replace(/[^\w-]/g, '').slice(0, 14) + (how === 'run' ? ' ran over ' : head ? ' HEADSHOT ' : ' shot ') + String(v || 'Player').replace(/[^\w-]/g, '').slice(0, 14);
// Trafienie autem od hosta (potrącenie): ofiara (null, gdy to policjant) i sprawca (krótkie identyfikatory), procent obrażeń 0-100, czy zabiło, a przy zabitym policjancie ciało (x, z, kierunek upadku); śmieci odpadają
export function cleanHit(m) {
    if (!m || typeof m !== 'object') return null;
    const v = m.v === null || m.v === undefined ? null : tidy(m.v), by = tidy(m.by); if ((m.v !== null && m.v !== undefined && !v) || !by || !fin(m.p)) return null;
    const cb = Array.isArray(m.cb) && m.cb.length === 3 && m.cb.every(fin) && Math.abs(m.cb[0]) < GUN.MAX_COORD && Math.abs(m.cb[1]) < GUN.MAX_COORD && Math.abs(m.cb[2]) <= 7 ? [m.cb[0], m.cb[1], m.cb[2]] : null;
    return { victim: v, by: by, pct: Math.round(Math.max(0, Math.min(100, m.p))), kill: !!m.kill, body: cb };
}
// ----- strzelba (WSZYSTKO rozstrzyga host: nigdy nie ufamy broni zgłoszonej przez klienta, wiadomość strzału jej nie niesie) -----
// Przyznanie strzelby po podniesieniu skrzyni (host): ponowne podniesienie uzupełnia naboje; magazynek pistoletu jest zapamiętany na powrót
export function grantWeapon(sh, id, now) {
    const w = WEAPONS[id]; if (!sh || !w || id === 'pistol') return false;
    if (sh.weapon === 'pistol') sh.pAmmo = sh.reloadAt >= 0 ? GUN.MAG : Math.max(0, sh.ammo);   // magazynek pistoletu jest zapamiętany na powrót (zmiana jednej broni na drugą go nie rusza)
    sh.weapon = id; sh.shells = w.shells; sh.ammo = Math.min(w.mag, w.shells); sh.reloadAt = -1; sh.gunAt = now; return true;
}
export const grantShotgun = (sh, now) => grantWeapon(sh, 'shotgun', now);
// Czy podniesienie jest dozwolone: żywy, głowa najwyżej `reach` m (poziomo) od skrzyni z WIDOKU HOSTA, nie częściej niż co `cooldown` s
export function pickupCheck(sh, head, spot, now, reach, cooldown) {
    if (!sh || !spot || !head || !fin(head.x) || !fin(head.z) || !fin(spot.x) || !fin(spot.z)) return { ok: false, reason: 'bad' };
    if (now < sh.deadUntil) return { ok: false, reason: 'dead' };
    if (Math.hypot(head.x - spot.x, head.z - spot.z) > (fin(reach) ? reach : 3.4)) return { ok: false, reason: 'far' };
    if (now - sh.gunAt < (fin(cooldown) ? cooldown : 60)) return { ok: false, reason: 'cooldown' };
    return { ok: true };
}
// Pociski strzelby: n jednostkowych kierunków w stożku wokół `d` (promień `spread` rad), deterministycznie z ziarna (mulberry32)
export function pelletDirs(d, n, spread, seed) {
    let a = (fin(seed) ? Math.floor(seed) : 1) >>> 0; const rnd = () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    const len = Math.hypot(d[0], d[1], d[2]) || 1, f = [d[0] / len, d[1] / len, d[2] / len];
    const up = Math.abs(f[1]) > 0.95 ? [1, 0, 0] : [0, 1, 0];
    let e1 = [f[1] * up[2] - f[2] * up[1], f[2] * up[0] - f[0] * up[2], f[0] * up[1] - f[1] * up[0]]; const l1 = Math.hypot(e1[0], e1[1], e1[2]) || 1; e1 = e1.map(v => v / l1);
    const e2 = [f[1] * e1[2] - f[2] * e1[1], f[2] * e1[0] - f[0] * e1[2], f[0] * e1[1] - f[1] * e1[0]], out = [];
    for (let i = 0; i < n; i++) {
        const r = Math.min(Math.max(fin(spread) ? spread : 0, 0), 0.3) * Math.sqrt(rnd()), th = rnd() * Math.PI * 2, c = Math.cos(th) * r, sn = Math.sin(th) * r;
        const v = [f[0] + e1[0] * c + e2[0] * sn, f[1] + e1[1] * c + e2[1] * sn, f[2] + e1[2] * c + e2[2] * sn], l = Math.hypot(v[0], v[1], v[2]) || 1; out.push([v[0] / l, v[1] / l, v[2] / l]);
    }
    return out;
}
// Obrażenia jednego pocisku broni `wp` w strefie `zone` z odległości t: pistolet stały (głowa x2), strzelba bez premii za głowę i maleje liniowo od `near` do `range` m (poza zasięgiem 0)
export function damageFor(wp, zone, t) {
    if (wp && wp.dmg) return fin(t) && t > wp.range ? 0 : Math.round(wp.dmg * (zone === 'head' ? GUN.HEAD_MUL : 1));   // SMG i karabin: stałe obrażenia pocisku, głowa x2, poza zasięgiem nic
    if (!wp || wp.id !== 'shotgun') return damageOf(zone);
    const base = GUN.DMG;   // pociski strzelby nie mają premii za głowę: sześć trafień w głowę z bliska to 120 i zabijałoby jednym strzałem; tak maksymalnie 60 na spust, dwa strzały zabijają
    const k = !fin(t) ? 0 : t <= wp.near ? 1 : t >= wp.range ? 0 : 1 - (t - wp.near) / (wp.range - wp.near);
    return k <= 0 ? 0 : Math.max(1, Math.round(base * wp.dmgMul * k));
}
// Naboje strzelby w migawce hosta: id -> 0..8 (tylko skończone liczby i krótkie identyfikatory, najwyżej 10 wpisów)
export function cleanShells(o) {
    const out = {}; if (!o || typeof o !== 'object' || Array.isArray(o)) return out; let n = 0;
    for (const k of Object.keys(o)) { if (n >= 10) break; const id = tidy(k); if (id && fin(o[k])) { out[id] = Math.max(0, Math.min(MAX_RESERVE, Math.floor(o[k]))); n++; } }
    return out;
}
// Gość: zgodność lokalnej broni z migawką hosta. Naboje hosta (`host`) są prawdą, ale spóźniona migawka (wysłana przed przetworzeniem ostatniego strzału) wciąż pokazuje stare naboje, więc broń przyznaje się DOPIERO przy WZROŚCIE
// liczby naboi względem poprzedniej migawki (`last`): prawdziwe podniesienie to 0 -> 8, uzupełnienie też rośnie. Zwraca { granted, last }; granted = pokaż napis o nowej broni.
export function syncShells(me, host, last, now, kind) {
    const wid = kind && WEAPON_KINDS.includes(kind) ? kind : 'shotgun', h = fin(host) ? Math.max(0, Math.min(WEAPONS[wid].shells, Math.floor(host))) : 0, l = fin(last) ? last : 0, out = { granted: false, last: h, kind: wid };
    if (!me) return out;
    if (h > 0) {
        if (me.weapon === wid) me.shells = h;
        else if (h > l || me.weapon !== 'pistol') { grantWeapon(me, wid, now); me.shells = h; out.granted = true; }
    } else if (me.weapon !== 'pistol') { me.weapon = 'pistol'; me.shells = 0; me.ammo = me.pAmmo; me.reloadAt = -1; }
    return out;
}

// Rodzaje broni z migawki hosta (id -> id broni z WEAPON_KINDS) i liczba granatów (id -> 0..GREN_MAX): tylko krótkie identyfikatory, najwyżej 10 wpisów
export function cleanKinds(o) {
    const out = {}; if (!o || typeof o !== 'object' || Array.isArray(o)) return out; let n = 0;
    for (const k of Object.keys(o)) { if (n >= 10) break; const id = tidy(k); if (id && typeof o[k] === 'string' && WEAPON_KINDS.includes(o[k])) { out[id] = o[k]; n++; } }
    return out;
}
export function cleanGrenCounts(o) {
    const out = {}; if (!o || typeof o !== 'object' || Array.isArray(o)) return out; let n = 0;
    for (const k of Object.keys(o)) { if (n >= 10) break; const id = tidy(k); if (id && fin(o[k])) { out[id] = Math.max(0, Math.min(9, Math.floor(o[k]))); n++; } }
    return out;
}
