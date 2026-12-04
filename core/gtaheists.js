// ==========================================
// SCARY GTA: NAPADY NA JUBILERA I STACJĘ BENZYNOWĄ (czysta logika, bez THREE i sieci; testy: tests/logic.mjs (blok "napady"), w przeglądarce tests/heists.mjs). Dwa krótkie zadania w budynkach, które i tak mają torbę:
//  (1) JUBILER "smash and grab": trzy gabloty pod tylną ścianą; dotknięcie pierwszej dłonią uruchamia alarm i zegar HEIST.WINDOW s, trzeba dotknąć wszystkich trzech (w dowolnej kolejności), inaczej rozbój się nie udaje.
//  (2) STACJA "kasa": dotknięcie kasy dłonią uruchamia alarm; potem HEIST.HOLD s trzeba stać blisko kasy (głowa w HEIST.NEAR m), odejście przerywa. Oba dają Bagabucksy RAZ NA DOBĘ (data UTC, jak sejf), nic przy mutatorze ani w rundzie trybu.
// Miejsca liczą się z układu budynku przez `frame` z core/interiorlogic.js (nigdy ze stałych współrzędnych; `buildCity(1337)` zostaje bez zmian), a `heistProblems` pilnuje, że nic nie stoi na torbie, w korytarzu drzwi ani
// poza wnętrzem. Zadania wykrywa KAŻDY klient lokalnie (dłonie i głowa z własnego widoku); alarm idzie do hosta jako zwykłe zdarzenie `ev heist`, a host sprawdza odległość od budynku z własnego widoku głowy gościa.
// Zapis: SAVE.gta.heists { date, done: [id] } zawsze przez `normalizeHeists` (pole musi być też w jawnej liście `normalizeGta`).
// ==========================================
import { frame } from './interiorlogic.js';
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const fin = (n) => typeof n === 'number' && Number.isFinite(n);
export const HEIST = { IDS: ['jewelry', 'gas'], BONES: { jewelry: 150, gas: 100 }, HEAT: { jewelry: 35, gas: 30 }, WINDOW: 20, HOLD: 6, NEAR: 2.2, TOUCH: 0.5, COOLDOWN: 10, ALARM_R: 20, NAME: { jewelry: 'Jewelry store', gas: 'Gas station' } };

// Miejsca zadań: jubiler (trzy gabloty 1 x 1 m przy tylnej ścianie) i stacja (lada z kasą). Wysokość dotyku (y) to blat.
export function heistSpots(B) {
    const out = {};
    for (const b of (Array.isArray(B) ? B : [])) {
        if (!b || !b.hollow || (b.name !== 'jewelry' && b.name !== 'gas')) continue;
        if (out[b.name]) continue;   // napad jest tylko w pierwszym (dawnym) budynku danej nazwy; nowe jubilery i stacje w nowych dzielnicach obsłuży faza 2
        const f = frame(b, b.hollow.door), mid = (r) => ({ x: (r.x0 + r.x1) / 2, z: (r.z0 + r.z1) / 2 });
        if (b.name === 'jewelry') {
            const cases = [-2.8, 0, 2.8].map(v => { const r = f.rect(f.D - 1.9, f.D - 0.9, v - 0.5, v + 0.5); return Object.assign({ rect: r, y: 1.05 }, mid(r)); });
            out.jewelry = { id: 'jewelry', door: b.hollow.door, b: b, cases: cases };
        } else {
            const r = f.rect(f.D - 1.7, f.D - 0.7, -1.2, 1.2), c = mid(r);
            out.gas = { id: 'gas', door: b.hollow.door, b: b, counter: r, till: { x: c.x, y: 1.15, z: c.z } };
        }
    }
    return out;
}
// Środek budynku (do sprawdzania odległości alarmu przez hosta)
export const centerOf = (b) => ({ x: (b.x0 + b.x1) / 2, z: (b.z0 + b.z1) / 2 });

// ----- zapis -----
export const newHeists = () => ({ date: '', done: [] });
export function normalizeHeists(raw) {
    const out = newHeists(); if (!raw || typeof raw !== 'object') return out;
    if (typeof raw.date === 'string' && DATE.test(raw.date)) out.date = raw.date;
    if (out.date && Array.isArray(raw.done)) for (const id of raw.done) if (HEIST.IDS.includes(id) && !out.done.includes(id)) out.done.push(id);
    return out;
}
export const doneToday = (gta, today, id) => !!(gta && gta.heists && gta.heists.date === today && gta.heists.done.includes(id));
// Wypłata raz na dobę na napad: { gta, bones, ok }; stary dzień zaczyna się od zera
export function claimHeist(gta, today, id) {
    if (!DATE.test(String(today)) || !HEIST.IDS.includes(id) || doneToday(gta, today, id)) return { gta: gta, bones: 0, ok: false };
    const cur = gta && gta.heists && gta.heists.date === today ? gta.heists.done : [];
    return { gta: Object.assign({}, gta, { heists: { date: today, done: cur.concat([id]) } }), bones: HEIST.BONES[id], ok: true };
}

// ----- zadania (maszyny stanów; czas jako dt) -----
export const newJob = () => ({ ph: 'idle', t: 0, hit: [false, false, false] });
// Jubiler: ev { touch: indeks gabloty dotkniętej w tym kroku albo -1 }. Zdarzenia: 'start' (alarm), 'done', 'fail'. Po porażce jest odnowienie COOLDOWN.
export function jewelStep(st, dt, ev) {
    const d = Math.min(Math.max(fin(dt) ? dt : 0, 0), 0.5), s = { ph: st.ph, t: st.t, hit: st.hit.slice() }, e = ev || {}; let event = null;
    if (s.ph === 'cool') { s.t -= d; if (s.t <= 0) { s.ph = 'idle'; s.t = 0; s.hit = [false, false, false]; } return { st: s, event: null }; }
    if (s.ph === 'idle') { if (e.touch >= 0 && e.touch < 3) { s.ph = 'run'; s.t = 0; s.hit = [false, false, false]; s.hit[e.touch] = true; event = 'start'; } return { st: s, event: event }; }
    s.t += d; if (e.touch >= 0 && e.touch < 3) s.hit[e.touch] = true;
    if (s.hit.every(Boolean)) { s.ph = 'cool'; s.t = HEIST.COOLDOWN; return { st: s, event: 'done' }; }
    if (s.t >= HEIST.WINDOW) { s.ph = 'cool'; s.t = HEIST.COOLDOWN; return { st: s, event: 'fail' }; }
    return { st: s, event: null };
}
// Stacja: ev { touch: bool (dłoń na kasie), near: bool (głowa w HEIST.NEAR m od kasy) }. Po alarmie trzeba wytrwać HOLD s blisko; odejście = porażka.
export function tillStep(st, dt, ev) {
    const d = Math.min(Math.max(fin(dt) ? dt : 0, 0), 0.5), s = { ph: st.ph, t: st.t, hit: st.hit.slice() }, e = ev || {};
    if (s.ph === 'cool') { s.t -= d; if (s.t <= 0) { s.ph = 'idle'; s.t = 0; } return { st: s, event: null }; }
    if (s.ph === 'idle') { if (e.touch && e.near) { s.ph = 'run'; s.t = 0; return { st: s, event: 'start' }; } return { st: s, event: null }; }
    if (!e.near) { s.ph = 'cool'; s.t = HEIST.COOLDOWN; return { st: s, event: 'fail' }; }
    s.t += d; if (s.t >= HEIST.HOLD) { s.ph = 'cool'; s.t = HEIST.COOLDOWN; return { st: s, event: 'done' }; }
    return { st: s, event: null };
}
export const progress = (id, st) => st.ph !== 'run' ? 0 : id === 'jewelry' ? st.hit.filter(Boolean).length / 3 : Math.min(1, st.t / HEIST.HOLD);

// Kontrola układu: oba budynki są, miejsca leżą we wnętrzu, nie na torbie, nie na kryjówkach i w korytarzu drzwi (1,2 m po obu stronach osi na całej głębokości), a gabloty nie nachodzą na siebie
export function heistProblems(B, bags, hides, safes) {
    const bad = [], sp = heistSpots(B);
    const inside = (r, b) => r.x0 > b.x0 + 0.5 && r.x1 < b.x1 - 0.5 && r.z0 > b.z0 + 0.5 && r.z1 < b.z1 - 0.5;
    const hit = (r, x, z, pad) => x > r.x0 - pad && x < r.x1 + pad && z > r.z0 - pad && z < r.z1 + pad;
    if (!sp.jewelry) bad.push('no jewelry store'); if (!sp.gas) bad.push('no gas station');
    const rects = [];
    if (sp.jewelry) for (const c of sp.jewelry.cases) { rects.push([c.rect, sp.jewelry.b, 'case']); }
    if (sp.gas) rects.push([sp.gas.counter, sp.gas.b, 'counter']);
    for (const [r, b, nm] of rects) {
        if (!inside(r, b)) bad.push(nm + ' is not inside its building');
        for (const g of (bags || [])) if (hit(r, g.x, g.z, 1.2)) bad.push(nm + ' is on or next to a bag');
        for (const h of (hides || [])) if (hit(r, h.x, h.z, 1.0)) bad.push(nm + ' is on a hiding spot');
        for (const h of (safes || [])) if (hit(r, h.x, h.z, 1.0)) bad.push(nm + ' is on a safe house');
        const f = frame(b, b.hollow.door), cor = f.rect(0, f.D - 2.2, -1.6, 1.6);   // korytarz od drzwi do początku strefy zadania
        if (r.x0 < cor.x1 && r.x1 > cor.x0 && r.z0 < cor.z1 && r.z1 > cor.z0) bad.push(nm + ' blocks the door corridor');
    }
    if (sp.jewelry) for (let i = 0; i < 3; i++) for (let j = i + 1; j < 3; j++) { const a = sp.jewelry.cases[i].rect, c = sp.jewelry.cases[j].rect; if (a.x0 < c.x1 && a.x1 > c.x0 && a.z0 < c.z1 && a.z1 > c.z0) bad.push('display cases overlap'); }
    if (HEIST.WINDOW < 8 || HEIST.HOLD > 12 || HEIST.BONES.jewelry > 300 || HEIST.BONES.gas > 300) bad.push('heist numbers are out of the sane range');
    return bad;
}
