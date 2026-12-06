// ==========================================
// SCARY GTA: LISTY GOŃCZE I ŁOWCA NAGRÓD (czysta logika, bez THREE i sieci). Nagroda za głowę (Bucks GTA) rośnie, gdy gracz ma 3+ gwiazdki i gdy zabija policjantów,
// a maleje w spokoju. Od HUNT_AT wypuszczany jest łowca nagród (potwór `hunter` z core/gtamonsters.js), który tropi gracza z najwyższą nagrodą przez całe miasto.
// Zabicie gracza z nagrodą płaci zabójcy (lokalnie, jak nagroda za bossa), ale tylko w PvP i z limitami przeciw farmieniu przez znajomych: nagroda ofiary zeruje się przy każdej
// śmierci, ta sama para zabójca-ofiara płaci raz na PAIR_CD sekund, a dobowy limit wypłat z listów gończych to DAY_CAP (zapis SAVE.gta.bounty przez normalizeGta).
// Nic nie płaci w rundzie trybu ani z mutatorem (decyduje wywołujący). Liczy host albo solo z własnego widoku graczy; goście dostają mapę `bt` (cleanBounty).
// Testy: tests/logic.mjs (blok "listy gończe"), w przeglądarce tests/bounty.mjs.
// ==========================================
const fin = (n) => typeof n === 'number' && Number.isFinite(n);
const clamp = (n, a, b) => Math.max(a, Math.min(b, n));
const dtOf = (dt) => Math.min(Math.max(+dt || 0, 0), 0.5);
export const BOUNTY = {
    MAX: 6000,                    // najwyższa nagroda
    HUNT_AT: 1500,                // od tej nagrody wychodzi łowca
    GIVE_UP: 800,                 // poniżej tej łowca traci trop (po GIVE_UP_T)
    GIVE_UP_T: 10,
    CLAIM_MIN: 500,               // mniejszej nagrody zabójca nie dostaje
    RATE: [0, 0, 0, 12, 28, 50],  // przyrost na sekundę wg gwiazdek
    KILL_COP: 150,                // za zabitego policjanta
    DECAY: 8,                     // spadek na sekundę, gdy gracz nie ma gwiazdek
    DAY_CAP: 10000,               // najwyżej tyle Bucks z listów gończych na dobę
    PAIR_CD: 600,                 // ta sama para zabójca-ofiara płaci raz na tyle sekund
    RESPAWN: 40,                  // po śmierci albo odejściu łowcy nowy może wyjść najwcześniej po tylu sekundach
    MAX_ENTRIES: 10
};
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const tidy = (id) => { const s = typeof id === 'string' ? id.replace(/[^\w:.-]/g, '').slice(0, 48) : ''; return s || null; };

// ----- nagrody: mapa id -> kwota -----
export const newBounty = () => ({});
export const amtOf = (b, id) => (b && fin(b[id]) ? b[id] : 0);
export function addBounty(b, id, n) { if (!id || !fin(n)) return b; return Object.assign({}, b, { [id]: clamp(Math.round(amtOf(b, id) + n), 0, BOUNTY.MAX) }); }
// Krok czasu: players = [{ id, stars }]; wpisy graczy, których nie ma, znikają
export function bountyStep(b, dt, players) {
    const d = dtOf(dt), out = {};
    for (const p of players) {
        if (!p || !p.id) continue;
        const stars = clamp(Math.floor(+p.stars || 0), 0, 5), v = amtOf(b, p.id) + (stars > 0 ? BOUNTY.RATE[stars] * d : -BOUNTY.DECAY * d);
        const r = clamp(v, 0, BOUNTY.MAX); if (r >= 1 || stars >= 3) out[p.id] = r;
    }
    return out;
}
// Śmierć albo areszt zeruje nagrodę; zwraca { b, amt } (amt = kwota przed zerowaniem)
export function clearBounty(b, id) { const amt = amtOf(b, id), out = Object.assign({}, b); delete out[id]; return { b: out, amt: amt }; }
// Gracz z najwyższą nagrodą co najmniej HUNT_AT (remis: pierwszy), albo null
export function wanted(b) {
    let best = null; for (const id of Object.keys(b || {})) { const a = amtOf(b, id); if (a >= BOUNTY.HUNT_AT && (!best || a > best.amt)) best = { id: id, amt: a }; }
    return best;
}
export const tierOf = (amt) => amt >= 4000 ? 'NOTORIOUS' : amt >= BOUNTY.HUNT_AT ? 'HUNTED' : amt >= BOUNTY.CLAIM_MIN ? 'WANTED' : '';
export const bountyText = (amt) => amt >= BOUNTY.CLAIM_MIN ? tierOf(amt) + ' $' + Math.round(amt) : '';

// ----- reżyser łowcy: kiedy wypuścić, kiedy zrezygnować (o: { wanted, has, targetAmt }); zwraca { st, spawn, target, despawn } -----
export const newHunter = () => ({ respawn: 0, low: 0, had: false });
export function hunterStep(st0, dt, o) {
    const st = Object.assign({}, st0), d = dtOf(dt); let spawn = false, despawn = false, target = null;
    if (st.had && !o.has) st.respawn = BOUNTY.RESPAWN;   // łowca zniknął (zabity albo zrezygnował)
    st.had = !!o.has;
    if (!o.has) {
        st.low = 0; st.respawn = Math.max(0, st.respawn - d);
        if (o.wanted && st.respawn <= 0) { spawn = true; target = o.wanted.id; }
    } else {
        if (o.targetAmt < BOUNTY.GIVE_UP) { st.low += d; if (st.low >= BOUNTY.GIVE_UP_T) { despawn = true; st.low = 0; } } else st.low = 0;
    }
    return { st: st, spawn: spawn, target: target, despawn: despawn };
}

// ----- wypłata dla zabójcy: lokalna u niego (jak nagroda za bossa), zapis SAVE.gta.bounty { date, earned } -----
export const newBountySave = () => ({ date: '', earned: 0 });
export function normalizeBountySave(raw) {
    const out = newBountySave(); if (!raw || typeof raw !== 'object') return out;
    if (typeof raw.date === 'string' && DATE.test(raw.date) && fin(raw.earned)) { out.date = raw.date; out.earned = clamp(Math.round(raw.earned), 0, BOUNTY.DAY_CAP); }
    return out;
}
// c: { killer, victim, amt, ffa, now, today, save, ledger }. Zwraca { paid, bucks, why, save, ledger }
export function claim(c) {
    let save = normalizeBountySave(c.save); const ledger = Object.assign({}, c.ledger || {});
    const no = (why) => ({ paid: false, bucks: 0, why: why, save: save, ledger: ledger });
    if (!c.killer || !c.victim || c.killer === c.victim) return no('self');
    if (!c.ffa) return no('mode');
    if (!(c.amt >= BOUNTY.CLAIM_MIN)) return no('low');
    if (typeof c.today !== 'string' || !DATE.test(c.today)) return no('date');
    if (save.date !== c.today) save = { date: c.today, earned: 0 };
    const key = c.killer + '>' + c.victim; if (fin(ledger[key]) && c.now - ledger[key] < BOUNTY.PAIR_CD) return no('cooldown');
    const bucks = Math.min(Math.round(clamp(c.amt, 0, BOUNTY.MAX)), BOUNTY.DAY_CAP - save.earned); if (bucks <= 0) return no('cap');
    ledger[key] = c.now;
    return { paid: true, bucks: bucks, why: '', save: { date: save.date, earned: save.earned + bucks }, ledger: ledger };
}

// ----- sieć: mapa id -> kwota; gość przyjmuje ją TYLKO przez cleanBounty (najwyżej MAX_ENTRIES, krótkie id, skończone kwoty) -----
export const snapBounty = (b) => { const out = {}; let n = 0; for (const id of Object.keys(b || {})) { if (n++ >= BOUNTY.MAX_ENTRIES) break; const a = Math.round(amtOf(b, id)); if (a >= 1) out[id] = a; } return out; };
export function cleanBounty(m) {
    const out = {}; if (!m || typeof m !== 'object' || Array.isArray(m)) return out; let n = 0;
    for (const k of Object.keys(m)) { if (n++ >= BOUNTY.MAX_ENTRIES) break; const id = tidy(k); if (id && fin(m[k])) out[id] = clamp(Math.round(m[k]), 0, BOUNTY.MAX); }
    return out;
}
// Wiadomość o wypłacie dla gościa-zabójcy: { a: kwota, v: nazwa ofiary }; kwota przycięta, nazwa tylko litery i cyfry
export function cleanPayout(m) {
    if (!m || typeof m !== 'object' || !fin(m.a)) return null;
    const a = clamp(Math.round(m.a), 0, BOUNTY.MAX); if (a < BOUNTY.CLAIM_MIN) return null;
    return { a: a, v: typeof m.v === 'string' ? m.v.replace(/[^\w .-]/g, '').slice(0, 16) : '' };
}

// ----- kontrola spójności (test) -----
export function bountyProblems() {
    const bad = [], B = BOUNTY;
    if (!(B.GIVE_UP < B.HUNT_AT && B.CLAIM_MIN <= B.GIVE_UP && B.HUNT_AT < B.MAX)) bad.push('bounty thresholds are not ordered');
    if (B.RATE.length !== 6 || B.RATE[0] || B.RATE[1] || B.RATE[2]) bad.push('bounty grows below 3 stars');
    if (B.DAY_CAP < B.MAX) bad.push('the daily cap is below a single bounty');
    // symulacja: pięć gwiazdek rośnie do łowcy w rozsądnym czasie, spokój zmniejsza
    let b = newBounty(), t = 0; while (!wanted(b) && t < 600) { b = bountyStep(b, 0.5, [{ id: 'a', stars: 5 }]); t += 0.5; }
    if (t < 20 || t >= 600) bad.push('hunter timing is off (' + t + ' s)');
    for (let i = 0; i < 400; i++) b = bountyStep(b, 0.5, [{ id: 'a', stars: 0 }]);
    if (amtOf(b, 'a') !== 0) bad.push('the bounty does not decay');
    return bad;
}
