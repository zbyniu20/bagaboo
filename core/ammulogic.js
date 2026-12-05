// ==========================================
// BUCKS I AMMU-NATION (czysta logika, bez THREE; testy: tests/logic.mjs, blok "ammu"; 3D, panel i sieć: levels/scarygta.js).
// Bucks to WŁAŚCIWY PIENIĄDZ w Scary GTA, osobny od Bagabucksów (te zostają walutą całej gry: sklep z kosmetykami itd.). Bucks wpadają z napadów, toreb, kontraktów i sejfu,
// a wydaje się je tylko tu: na broń i granaty w sklepie AMMU-NATION (wschodnia dzielnica). Zapis: `SAVE.gta.bucks` i `SAVE.gta.arms` zawsze przez `normalizeGta` (core/gtaextras.js).
// Zaufanie: portfel jest LOKALNY (klient nie może udowodnić hostowi stanu konta, jak w sklepie Become the Monster), więc host nie sprawdza ceny, tylko to, co naprawdę rozstrzyga o grze:
// odległość od lady z JEGO widoku głowy, odnowienie, listę znanych przedmiotów i stałe limity (liczba granatów, naboje); broń i granaty przyznaje i trzyma HOST (jak strzelbę ze skrzyni).
// Granat: rzut liczy deterministyczny lot (`flight`: ten sam wynik u każdego klienta z tych samych brył miasta), host rozstrzyga obrażenia po zapłonie (`blastDamage`).
// ==========================================
const fin = (n) => typeof n === 'number' && Number.isFinite(n);
export const BUCKS = { MAX: 9999999 };
export const normalizeBucks = (n) => (fin(n) && n > 0 ? Math.min(BUCKS.MAX, Math.floor(n)) : 0);
export const earn = (have, n) => normalizeBucks(normalizeBucks(have) + (fin(n) && n > 0 ? Math.floor(n) : 0));
export function spend(have, price) { const h = normalizeBucks(have); if (!fin(price) || price < 0 || price > h) return { ok: false, bucks: h }; return { ok: true, bucks: h - Math.floor(price) }; }
// Wypłaty w Bucks (obok dotychczasowych Bagabucksów): torba, napady, sejf, napad dnia i kontrakty
export const PAYOUT = { bag: 1000, bagAgain: 500, jewel: 2500, gas: 1200, vault: 3000, daily: 4000, contract: 800, contractAll: 2000, casino: 3000, shop: 800 };
export const money = (n) => '$' + normalizeBucks(n).toLocaleString('en-US');

// Katalog sklepu. kind 'weapon': kupuje się raz (potem EQUIP za `refill`: naboje), 'gren': paczka granatów (do GREN_MAX w kieszeni)
export const AMMU = {
    REACH: 4, COOLDOWN: 15, GREN_MAX: 9,
    ITEMS: {
        shotgun: { id: 'shotgun', name: 'Shotgun', kind: 'weapon', price: 1200, refill: 200, blurb: '6 pellets, 8 shells' },
        smg: { id: 'smg', name: 'SMG', kind: 'weapon', price: 1800, refill: 300, blurb: 'full auto, 30 round mag' },
        rifle: { id: 'rifle', name: 'Rifle', kind: 'weapon', price: 3600, refill: 500, blurb: '48 dmg, 8 round mag' },
        gren: { id: 'gren', name: 'Grenades x3', kind: 'gren', price: 600, qty: 3, blurb: 'throw with left trigger' }
    }
};
export const ITEM_IDS = Object.keys(AMMU.ITEMS);
export const isItem = (id) => typeof id === 'string' && Object.prototype.hasOwnProperty.call(AMMU.ITEMS, id);
export const WEAPON_IDS = ITEM_IDS.filter(k => AMMU.ITEMS[k].kind === 'weapon');
export const normalizeArms = (raw) => {
    const out = { owned: [], gren: 0 };
    if (!raw || typeof raw !== 'object') return out;
    if (Array.isArray(raw.owned)) for (const id of raw.owned) if (WEAPON_IDS.includes(id) && !out.owned.includes(id)) out.owned.push(id);
    if (fin(raw.gren) && raw.gren > 0) out.gren = Math.min(AMMU.GREN_MAX, Math.floor(raw.gren));
    return out;
};
// Zakup po stronie klienta: zwraca { ok, reason, arms, bucks, paid, refill }. Broń już posiadana kosztuje tylko `refill` (naboje) i nie dubluje się na liście.
export function buyItem(armsRaw, bucks, id) {
    const arms = normalizeArms(armsRaw), have = normalizeBucks(bucks), it = isItem(id) ? AMMU.ITEMS[id] : null;
    if (!it) return { ok: false, reason: 'unknown', arms: arms, bucks: have, paid: 0 };
    if (it.kind === 'gren') {
        if (arms.gren + it.qty > AMMU.GREN_MAX) return { ok: false, reason: 'full', arms: arms, bucks: have, paid: 0 };
        const s = spend(have, it.price); if (!s.ok) return { ok: false, reason: 'poor', arms: arms, bucks: have, paid: 0 };
        return { ok: true, reason: 'bought', arms: { owned: arms.owned.slice(), gren: arms.gren + it.qty }, bucks: s.bucks, paid: it.price };
    }
    const owned = arms.owned.includes(id), price = owned ? it.refill : it.price, s = spend(have, price);
    if (!s.ok) return { ok: false, reason: 'poor', arms: arms, bucks: have, paid: 0 };
    return { ok: true, reason: owned ? 'refill' : 'bought', arms: { owned: owned ? arms.owned.slice() : arms.owned.concat([id]), gren: arms.gren }, bucks: s.bucks, paid: price };
}
// Host: czy gracz może teraz odebrać przedmiot przy ladzie: żywy, głowa najwyżej REACH m (poziomo) od lady z WIDOKU HOSTA, nie częściej niż co COOLDOWN s, znany przedmiot
export function claimCheck(at, id, head, spot, now, deadUntil) {
    if (!isItem(id)) return { ok: false, reason: 'unknown' };
    if (!spot || !head || !fin(head.x) || !fin(head.z) || !fin(spot.x) || !fin(spot.z)) return { ok: false, reason: 'bad' };
    if (fin(deadUntil) && now < deadUntil) return { ok: false, reason: 'dead' };
    if (Math.hypot(head.x - spot.x, head.z - spot.z) > AMMU.REACH) return { ok: false, reason: 'far' };
    if (fin(at) && now - at < AMMU.COOLDOWN) return { ok: false, reason: 'cooldown' };
    return { ok: true };
}

// ----- granaty -----
export const GREN = { FUSE: 2.4, G: 9.8, VMIN: 2.5, VMAX: 15, R: 6, DMG: 90, MIN_DMG: 10, BOUNCE: 0.4, FRICTION: 0.55, STEP: 1 / 30, COOLDOWN: 1.2, ORIGIN_TOL: 2.5, MAX_COORD: 700, FLOOR: 0.08 };
const vec = (a) => Array.isArray(a) && a.length === 3 && a.every(v => fin(v) && Math.abs(v) < GREN.MAX_COORD) ? a : null;
// Rzut z sieci: początek i prędkość; prędkość jest przycinana do [VMIN, VMAX] (siła rzutu nie może być większa niż ręka), kierunek zachowany
export function cleanThrow(m) {
    if (!m || typeof m !== 'object') return null; const o = vec(m.o), v = vec(m.v); if (!o || !v) return null;
    const l = Math.hypot(v[0], v[1], v[2]); if (l < 0.5) return null; const k = Math.min(GREN.VMAX, Math.max(GREN.VMIN, l)) / l;
    return { o: o.map(x => +x.toFixed(3)), v: v.map(x => +(x * k).toFixed(3)) };
}
// Lot: punkty co STEP s przez FUSE s; odbicia od podłogi i ścian brył { x0, x1, y0, y1, z0, z1 }. Czysty i deterministyczny (każdy klient liczy to samo).
export function flight(oIn, vIn, boxes) {
    let p = [oIn[0], oIn[1], oIn[2]], v = [vIn[0], vIn[1], vIn[2]]; const list = Array.isArray(boxes) ? boxes : [], pts = [p.slice()], n = Math.ceil(GREN.FUSE / GREN.STEP), dt = GREN.STEP;
    const inBox = (q, b) => q[0] >= b.x0 && q[0] <= b.x1 && q[2] >= b.z0 && q[2] <= b.z1 && q[1] >= (b.y0 || 0) && q[1] <= b.y1;
    for (let i = 0; i < n; i++) {
        v[1] -= GREN.G * dt; const q = [p[0] + v[0] * dt, p[1] + v[1] * dt, p[2] + v[2] * dt];
        for (const b of list) {
            if (!inBox(q, b)) continue;
            const outX = p[0] < b.x0 || p[0] > b.x1, outZ = p[2] < b.z0 || p[2] > b.z1, above = p[1] > b.y1;
            if (above && !outX && !outZ) { q[1] = b.y1 + 0.02; v[1] = Math.abs(v[1]) * GREN.BOUNCE; v[0] *= GREN.FRICTION; v[2] *= GREN.FRICTION; }
            else { if (outX) { q[0] = p[0]; v[0] = -v[0] * GREN.BOUNCE; } if (outZ) { q[2] = p[2]; v[2] = -v[2] * GREN.BOUNCE; } if (!outX && !outZ) { q[0] = p[0]; q[2] = p[2]; v[0] = -v[0] * GREN.BOUNCE; v[2] = -v[2] * GREN.BOUNCE; } }
            break;
        }
        if (q[1] < GREN.FLOOR) { q[1] = GREN.FLOOR; if (v[1] < 0) v[1] = -v[1] * GREN.BOUNCE; if (Math.abs(v[1]) < 0.8) v[1] = 0; v[0] *= GREN.FRICTION; v[2] *= GREN.FRICTION; }
        p = q; pts.push(p.slice());
    }
    return { pts: pts, end: p.slice(), dt: dt, fuse: GREN.FUSE };
}
// Pozycja granatu po t sekundach od rzutu (liniowa interpolacja punktów lotu; po zapłonie ostatni punkt)
export function posAt(f, t) {
    if (!f || !Array.isArray(f.pts) || !f.pts.length) return null; const k = Math.max(0, Math.min(f.pts.length - 1, (fin(t) ? t : 0) / f.dt)), i = Math.floor(k), j = Math.min(f.pts.length - 1, i + 1), a = f.pts[i], b = f.pts[j], u = k - i;
    return [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u];
}
// Obrażenia wybuchu w procentach: liniowo od DMG przy zerze do 0 na promieniu R (poza R nic; w zasięgu co najmniej MIN_DMG)
export function blastDamage(dist) { if (!fin(dist) || dist < 0 || dist >= GREN.R) return 0; return Math.max(GREN.MIN_DMG, Math.round(GREN.DMG * (1 - dist / GREN.R))); }
// Host: czy rzut jest dozwolony: żywy, ma granaty, początek blisko głowy z jego widoku, odstęp COOLDOWN
export function throwCheck(sh, thr, head, now) {
    if (!sh || !thr) return { ok: false, reason: 'bad' };
    if (fin(sh.deadUntil) && now < sh.deadUntil) return { ok: false, reason: 'dead' };
    if (!head || !fin(head.x) || !fin(head.y) || !fin(head.z)) return { ok: false, reason: 'nohead' };
    if (Math.hypot(thr.o[0] - head.x, thr.o[1] - head.y, thr.o[2] - head.z) > GREN.ORIGIN_TOL) return { ok: false, reason: 'origin' };
    if (!(sh.gren > 0)) return { ok: false, reason: 'none' };
    if (fin(sh.grAt) && now - sh.grAt < GREN.COOLDOWN) return { ok: false, reason: 'rate' };
    sh.gren--; sh.grAt = now; return { ok: true };
}
// Prędkość rzutu z ruchu dłoni (m/s): kierunek ruchu dłoni zwiększony o 1,25 i przycięty; gdy dłoń prawie stoi, rzut przed siebie z łukiem do góry
export function throwVelocity(handV, look) {
    const hv = Array.isArray(handV) && handV.length === 3 && handV.every(fin) ? handV : [0, 0, 0], sp = Math.hypot(hv[0], hv[1], hv[2]);
    if (sp >= 2) { const k = Math.min(GREN.VMAX, sp * 1.25) / sp; return [hv[0] * k, hv[1] * k, hv[2] * k]; }
    const l = Array.isArray(look) && look.length === 3 && look.every(fin) ? look : [0, 0, -1], ll = Math.hypot(l[0], l[1], l[2]) || 1;
    return [l[0] / ll * 8, l[1] / ll * 8 + 3, l[2] / ll * 8];
}
