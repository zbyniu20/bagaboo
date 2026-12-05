// ==========================================
// SCARY GTA: MISJE FABULARNE OD DYSPOZYTORA (czysta logika, bez THREE). Kampania "Radio Hollow": łańcuch 6 zleceń, każde po kolei (następne odblokowuje poprzednie), spójna z DJ-em i tajemnicą detektywa.
// 1 First Delivery (paczka z budki do kryjówki w limicie czasu, poniżej 3 gwiazdek), 2 Borrowed Wheels (wskazane auto z FREE_CARS na plac), 3 The Bank Job (torba z banku do drzwi EXIT, bez 4 gwiazdek),
// 4 Hot Pursuit (90 s przy 3+ gwiazdkach), 5 Road Rage (zniszcz 3 radiowozy), 6 Unit Nine (sprawa detektywa zamknięta, potem dostawa do drzwi EXIT).
// Misja jest PER GRACZ i LOKALNA (portfel Bucks jest lokalny jak w kontraktach): detektory liczą z danych, które klient zna sam (gwiazdki z migawki, własna pozycja, które torby niesie, auto, którym jedzie,
// liczba wyłączonych radiowozów w migawce, zapis tajemnicy), więc działają u hosta i gościa bez nowej wiadomości sieciowej. Cele liczy `missionTargets` Z UKŁADU MIASTA (nic na sztywno).
// Zapis: SAVE.gta.missions { done: [id], active, step } zawsze przez `normalizeMissions` (pole jest też w jawnej liście `normalizeGta`). Zegary i liczniki kroku NIE są zapisywane (po wczytaniu krok startuje od nowa).
// Nagrody (raz na misję, zapis chroni przed powtórką): Bucks i Bagabucksy; poziom NIE postępuje i NIE płaci przy mutatorze ani w trakcie rundy trybu. Komplet: osiągnięcie `gta_campaign` (czapka `campaignhat`).
// Testy: tests/logic.mjs (blok "misje GTA"), w przeglądarce tests/missions.mjs.
// ==========================================
import { CITY, ROLES, blockRect, isOpenRole, SAFEHOUSES, cityWithInteriors, bagSpots } from './citylayout.js';
import { mysterySpots } from './gtamystery.js';
import { FREE_CARS } from './vehiclelogic.js';

const fin = (n) => typeof n === 'number' && Number.isFinite(n);
const dtOf = (dt) => Math.min(Math.max(+dt || 0, 0), 0.5);

export const MS = { WANTED_SECS: 90, WANTED_MIN: 3, DOWN_N: 3, FAIL_HOLD: 3, PKG_LIMIT: 120, PKG_STARS: 3, BANK_STARS: 4, BANK_BAG: 'bank', ALL_BONES: 150, ALL_BUCKS: 3000, WALK: 5 };

// Kroki: k = rodzaj detektora (reach: strefa celu `at` o promieniu `r`; drive: jedziesz wskazanym autem; bag: niesiesz torbę; wanted: sekundy przy gwiazdkach; down: wyłączone radiowozy; case: tajemnica zamknięta).
// Modyfikatory kroku: limit (sekundy, po nich porażka), failStars (porażka od tylu gwiazdek), needBag (porażka po utracie torby), car (reach wymaga jazdy tym autem), back (do którego kroku wraca porażka).
export const MISSIONS = [
    { id: 'delivery', title: 'First Delivery', bucks: 1500, bones: 50,
      brief: 'Dispatch to the new girl. First job. A package waits in the phone booth. Take it to the safe house, quietly.',
      steps: [
        { k: 'reach', at: 'pkgA', r: 3, text: 'Pick up the package at the phone booth', say: 'Got it. Now run it to the marked safe house. Stay under three stars, and be quick.' },
        { k: 'reach', at: 'pkgB', r: 4, limit: MS.PKG_LIMIT, failStars: MS.PKG_STARS, text: 'Deliver it to the safe house, under 3 stars', back: 0, failSay: 'The package is cold. Go back to the booth and start again.' }
      ] },
    { id: 'wheels', title: 'Borrowed Wheels', bucks: 1800, bones: 60,
      brief: 'Nice work. Next, we need wheels. Somebody parked a car we like. Borrow it and bring it to the plaza.',
      steps: [
        { k: 'drive', text: 'Steal the marked car (smash the window first)', say: 'That is the one. Now drive it to the plaza.' },
        { k: 'reach', at: 'plaza', r: 7, car: true, text: 'Drive the stolen car into the plaza' }
      ] },
    { id: 'bank', title: 'The Bank Job', bucks: 2500, bones: 80,
      brief: 'The bank is quiet tonight. Too quiet. Take the bag, and leave through the pier door. Keep the heat low.',
      steps: [
        { k: 'bag', bag: MS.BANK_BAG, text: 'Take the bag from the bank', say: 'You have the bag. Get to the pier door. Four stars and the deal is off.' },
        { k: 'reach', at: 'exit', r: 4, needBag: MS.BANK_BAG, failStars: MS.BANK_STARS, text: 'Carry the bag to the EXIT door, under 4 stars', back: 0, failSay: 'Too loud. Get the bag again, and keep it down.' }
      ] },
    { id: 'pursuit', title: 'Hot Pursuit', bucks: 2200, bones: 70,
      brief: 'The boss wants to know how good you are. Get three stars, then stay alive for ninety seconds. Do not get caught.',
      steps: [
        { k: 'wanted', secs: MS.WANTED_SECS, min: MS.WANTED_MIN, text: 'Survive 90 s at 3+ stars (do not get caught)' }
      ] },
    { id: 'convoy', title: 'Road Rage', bucks: 2800, bones: 90,
      brief: 'They have been hunting us in cruisers. Time to answer. Disable three police cars. Four stars brings them out.',
      steps: [
        { k: 'down', n: MS.DOWN_N, text: 'Disable 3 police cruisers (they come at 4 stars)' }
      ] },
    { id: 'finale', title: 'Unit Nine', bucks: 5000, bones: 200,
      brief: 'One last thing. Unit nine and his briefcase. Close the case, then bring it to the pier door.',
      steps: [
        { k: 'case', text: 'Close the missing detective case', say: 'The case is closed. Now bring it to the pier door.' },
        { k: 'reach', at: 'exit', r: 4, text: 'Take the briefcase to the EXIT door' }
      ] }
];
export const IDS = MISSIONS.map(m => m.id);
export const defOf = (id) => MISSIONS.find(m => m.id === id) || null;
const KINDS = ['reach', 'drive', 'bag', 'wanted', 'down', 'case'];

// ----- zapis -----
export const newMissions = () => ({ done: [], active: IDS[0], step: 0 });
export function normalizeMissions(raw) {
    const out = newMissions(); if (!raw || typeof raw !== 'object') return out;
    const had = Array.isArray(raw.done) ? raw.done : [], done = [];
    for (const id of IDS) { if (!had.includes(id)) break; done.push(id); }   // łańcuch: tylko ciągły początek listy
    out.done = done; out.active = done.length >= IDS.length ? '' : IDS[done.length];
    const def = defOf(out.active);
    if (def && raw.active === out.active && fin(raw.step) && raw.step >= 0) out.step = Math.min(def.steps.length - 1, Math.floor(raw.step));
    return out;
}
export const isDone = (ms, id) => !!ms && ms.done.includes(id);
export const allDone = (ms) => !!ms && ms.done.length >= IDS.length;
// Zapis postępu kroku (bez wypłaty); stan bez zmian, gdy to nie bieżąca misja
export function withStep(gta, id, step) {
    const ms = normalizeMissions(gta && gta.missions); if (ms.active !== id || ms.step === step) return gta;
    return Object.assign({}, gta, { missions: normalizeMissions({ done: ms.done, active: id, step: step }) });
}
// Wypłata: tylko bieżąca misja łańcucha i tylko raz; zwraca { gta, bucks, bones, all }
export function completeMission(gta, id) {
    const none = { gta: gta, bucks: 0, bones: 0, all: false }, ms = normalizeMissions(gta && gta.missions), def = defOf(id);
    if (!def || ms.active !== id || ms.done.includes(id)) return none;
    const missions = normalizeMissions({ done: ms.done.concat([id]), active: '', step: 0 }), all = missions.done.length >= IDS.length;
    return { gta: Object.assign({}, gta, { missions: missions }), bucks: def.bucks + (all ? MS.ALL_BUCKS : 0), bones: def.bones + (all ? MS.ALL_BONES : 0), all: all };
}
// Do telefonu i radia: { n, total, title, text, step, steps, id }
export function missionInfo(gta) {
    const ms = normalizeMissions(gta && gta.missions), def = defOf(ms.active);
    if (!def) return { n: ms.done.length, total: IDS.length, id: '', title: '', text: '', step: 0, steps: 0 };
    return { n: ms.done.length, total: IDS.length, id: def.id, title: def.title, text: def.steps[ms.step].text, step: ms.step, steps: def.steps.length };
}

// ----- cele z układu miasta -----
// Zwraca { pkgA, pkgB, car: { id, x, z }, plaza, bank, exit } (punkty { x, z }); null przy braku elementu układu
export function missionTargets(B) {
    B = B || cityWithInteriors(1337);
    const t = /** @type {any} */ ({}), sp = /** @type {any} */ (mysterySpots(B));
    t.pkgA = { x: sp.boothA.x, z: sp.boothA.z };
    // kryjówka najbliżej 100 m od budki (60-180 m), żeby trasa była sensowna, ale nie przez pół mapy
    let best = null, bd = 1e9; for (const s of SAFEHOUSES) { const d = Math.hypot(s.x - t.pkgA.x, s.z - t.pkgA.z); if (d < 60 || d > 180) continue; if (Math.abs(d - 100) < bd) { bd = Math.abs(d - 100); best = s; } }
    t.pkgB = best ? { x: best.x, z: best.z } : null;
    const car = FREE_CARS.find(c => c.kind === 'sport' && !c.police) || FREE_CARS.find(c => !c.police && c.kind !== 'moto');
    t.car = car ? { id: car.id, x: car.park.x, z: car.park.z } : null;
    t.plaza = null;   // pierwszy plac (otwarty kwartał z dźwigiem): punkt przesunięty od środka (tam stoi dźwig) ku rogowi
    for (let j = 0; j < CITY.ROWS && !t.plaza; j++) for (let i = 0; i < CITY.COLS; i++) if (ROLES[j] && ROLES[j][i] === 'plaza') { const r = blockRect(i, j); t.plaza = { x: (r.x0 + r.x1) / 2 + 7, z: (r.z0 + r.z1) / 2 + 7, rect: r }; break; }
    const bag = bagSpots(B).find(b => b.id === MS.BANK_BAG); t.bank = bag ? { x: bag.x, z: bag.z } : null;
    t.exit = { x: CITY.EXIT[0], z: CITY.EXIT[2] - 2 };   // przed drzwiami EXIT na pirsie
    return t;
}
// Punkty do pokazania na mapie telefonu dla bieżącego kroku (pusta lista, gdy cel jest zagadką albo licznikiem)
export function missionPoints(id, step, T) {
    const def = defOf(id), st = def && def.steps[step]; if (!st || !T) return [];
    const pts = [];
    if (st.k === 'reach' && T[st.at]) pts.push(T[st.at]);
    if (st.k === 'drive' && T.car) pts.push(T.car);
    if (st.k === 'bag' && T.bank) pts.push(T.bank);
    return pts.filter(p => p && fin(p.x) && fin(p.z)).map(p => ({ x: p.x, z: p.z }));
}

// ----- maszyna stanów -----
// Stan biegu (nie zapisywany): { id, step, t (s w kroku), n (licznik kroku), cd (blokada po porażce) }
export const newRun = (ms) => { const m = normalizeMissions(ms); return { id: m.active, step: m.step, t: 0, n: 0, cd: 0 }; };
// ev: { stars, x, z, car (id auta, którym jedzie jako kierowca, albo ''), bags: [id toreb niesionych], caseSolved, down (nowo wyłączone radiowozy w tym kroku), busted, targets (missionTargets) }
// Zwraca { run, events: [{ t: 'step'|'fail'|'done', id, step, say, why }] }. Czysta: bez efektów ubocznych.
export function missionStep(run, ev, dt) {
    const s = Object.assign({}, run), out = [], e = ev || {}, def = defOf(s.id);
    if (!def) return { run: s, events: out };
    const st = def.steps[s.step]; if (!st) return { run: s, events: out };
    const d = dtOf(dt), stars = fin(e.stars) ? e.stars : 0, T = e.targets || {}, bags = Array.isArray(e.bags) ? e.bags : [];
    s.cd = Math.max(0, s.cd - d);
    if (e.busted && st.k === 'wanted') s.n = 0;   // złapanie zeruje licznik pościgu
    const fail = (why) => { s.step = st.back || 0; s.t = 0; s.n = 0; s.cd = MS.FAIL_HOLD; out.push({ t: 'fail', id: def.id, step: s.step, why: why, say: st.failSay || '' }); return { run: s, events: out }; };
    if (s.cd > 0) return { run: s, events: out };
    s.t += d;
    if (st.limit && s.t >= st.limit) return fail('time');
    if (st.failStars && stars >= st.failStars) return fail('heat');
    if (st.needBag && !bags.includes(st.needBag)) return fail('bag');
    let ok = false;
    if (st.k === 'reach') { const p = T[st.at]; ok = !!p && fin(e.x) && fin(e.z) && Math.hypot(e.x - p.x, e.z - p.z) <= st.r && (!st.car || (!!T.car && e.car === T.car.id)); }
    else if (st.k === 'drive') ok = !!T.car && e.car === T.car.id;
    else if (st.k === 'bag') ok = bags.includes(st.bag);
    else if (st.k === 'wanted') { if (stars >= st.min) s.n += d; ok = s.n >= st.secs; }
    else if (st.k === 'down') { s.n += fin(e.down) && e.down > 0 ? Math.min(3, Math.floor(e.down)) : 0; ok = s.n >= st.n; }
    else if (st.k === 'case') ok = !!e.caseSolved;
    if (!ok) return { run: s, events: out };
    s.step++; s.t = 0; s.n = 0;
    if (s.step >= def.steps.length) { s.step = def.steps.length - 1; out.push({ t: 'done', id: def.id, step: s.step, say: st.say || '' }); }
    else out.push({ t: 'step', id: def.id, step: s.step, say: st.say || '' });
    return { run: s, events: out };
}

// ----- kontrola układu (używa jej test) -----
export function missionProblems() {
    const bad = [], B = cityWithInteriors(1337), T = /** @type {any} */ (missionTargets(B));
    if (MISSIONS.length !== 6 || new Set(IDS).size !== 6) bad.push('the campaign must have six unique missions');
    const plain = /^[A-Za-z ,.'!?:()0-9+-]+$/, speech = /^[A-Za-z ,.'!?]+$/;
    for (const m of MISSIONS) {
        if (!m.steps.length || m.title.length > 24 || !plain.test(m.title)) bad.push('bad mission title: ' + m.id);
        if (!speech.test(m.brief) || m.brief.length > 130) bad.push('bad mission brief: ' + m.id);
        if (m.bucks < 500 || m.bucks > 6000 || m.bones < 10 || m.bones > 300) bad.push('mission reward out of range: ' + m.id);
        for (const st of m.steps) {
            if (!KINDS.includes(st.k)) bad.push('unknown step kind in ' + m.id);
            if (!plain.test(st.text) || st.text.length > 54) bad.push('step text too long or malformed in ' + m.id + ': ' + st.text);
            for (const line of [st.say, st.failSay]) if (line && (!speech.test(line) || line.length > 130)) bad.push('bad radio line in ' + m.id);
            if (st.k === 'reach' && !T[st.at]) bad.push('no target ' + st.at + ' for ' + m.id);
            if (st.k === 'reach' && (st.r < 2 || st.r > 10)) bad.push('target radius out of range in ' + m.id);
            if (st.back !== undefined && !(st.back >= 0 && st.back < m.steps.length)) bad.push('bad back step in ' + m.id);
        }
    }
    const inside = (p, m) => B.some(b => p.x > b.x0 - m && p.x < b.x1 + m && p.z > b.z0 - m && p.z < b.z1 + m);
    const inMap = (p) => fin(p.x) && fin(p.z) && p.x > CITY.X0 + 1 && p.x < CITY.X1 - 1 && p.z > CITY.Z0 + 1 && p.z < CITY.Z1 - 1;
    for (const k of ['pkgA', 'pkgB', 'car', 'plaza', 'bank', 'exit']) {
        const p = T[k]; if (!p) { bad.push('missing target: ' + k); continue; }
        if (!inMap(p)) bad.push('target outside the map: ' + k);
        if (k !== 'bank' && inside(p, 0.5)) bad.push('target inside a building: ' + k);   // torba w banku leży w budynku z definicji
    }
    if (T.pkgA && T.pkgB) {
        const d = Math.hypot(T.pkgA.x - T.pkgB.x, T.pkgA.z - T.pkgB.z), lim = defOf('delivery').steps[1].limit;
        if (d < 60 || d > 180) bad.push('package route is ' + Math.round(d) + ' m (60-180 m expected)');
        if (d / MS.WALK * 2.5 > lim) bad.push('the package time limit is too tight for ' + Math.round(d) + ' m');
        if (d / MS.WALK > lim / 3) bad.push('the package route needs more than a third of the time limit');
    }
    if (T.car && T.plaza && Math.hypot(T.car.x - T.plaza.x, T.car.z - T.plaza.z) < 30) bad.push('the stolen car is too close to the plaza');
    if (T.plaza) { const r = T.plaza.rect, z = defOf('wheels').steps[1].r; if (T.plaza.x - z < r.x0 - 8 || T.plaza.x + z > r.x1 + 8 || T.plaza.z - z < r.z0 - 8 || T.plaza.z + z > r.z1 + 8) bad.push('the plaza zone leaves the plaza'); }
    if (T.car && !FREE_CARS.some(c => c.id === T.car.id && !c.police)) bad.push('the target car is not a civilian car from FREE_CARS');
    if (!isOpenRole('plaza')) bad.push('plaza is not an open role');
    return bad;
}
