// ==========================================
// SCARY GTA: PRACE DORYWCZE (czysta logika, bez THREE i sieci): taxi, karetka i dostawa. Spokojna alternatywa dla przestępstw, jak w GTA: kontakt z telefonu (core/gtacontacts.js) daje zlecenie,
// jedziesz SKRADZIONYM autem właściwego rodzaju (taxi: `taxi`; karetka: `van`; dostawa: `truck` albo `hauler`) do punktu odbioru, stoisz chwilę w pierścieniu (ładowanie), jedziesz do punktu dowozu
// przed upływem limitu i wysiadasz w pierścieniu (rozładunek). Wypłata w Bucks GTA: baza + metry, premia za zapas czasu (BONUS) i za doświadczenie u danego kontaktu (TIER_BONUS co TIER_STEP zleceń, najwyżej MAX_TIER).
// Anty-farm: dobowy limit wypłat z prac (DAY_CAP, zapis SAVE.gta.jobs przez normalizeGta), minimalna odległość punktów, zero wypłaty z mutatorem i w rundzie trybu (decyduje wywołujący).
// Wszystko LOKALNE (jak kontrakty): pozycja i prędkość z własnego auta kierowcy, nic nie idzie przez sieć, ciepła ani gwiazdek to nie rusza. Testy: tests/logic.mjs (blok "prace dorywcze"), w przeglądarce tests/jobs.mjs.
// ==========================================
const fin = (n) => typeof n === 'number' && Number.isFinite(n);
const clamp = (n, a, b) => Math.max(a, Math.min(b, n));
const dtOf = (dt) => clamp(+dt || 0, 0, 0.5);
export const JOB = {
    RING: 5.5,          // promień pierścienia odbioru i dowozu
    STOP_V: 1.6,        // wolniej niż tyle m/s = stoi
    LOAD_T: 1.5,        // sekundy postoju przy odbiorze
    DROP_T: 1.2,        // sekundy postoju przy dowozie
    PICK_TIMEOUT: 180,  // tyle sekund na dojazd do odbioru, inaczej zlecenie przepada
    LEAVE_T: 12,        // tyle sekund bez właściwego auta w czasie dowozu kończy zlecenie
    STREET: 1.35,       // przelicznik odległości w linii prostej na drogę ulicami (limit czasu)
    DAY_CAP: 8000,      // najwyżej tyle Bucks GTA na dobę z prac dorywczych
    BONUS_AT: 0.4,      // zapas czasu (ułamek limitu), od którego jest premia
    BONUS: 0.25,
    TIER_STEP: 5,       // co tyle zleceń u kontaktu rośnie premia
    TIER_BONUS: 0.1,
    MAX_TIER: 3,
    FROM: [50, 230]     // punkt odbioru leży w tej odległości od gracza
};
export const JOBS = {
    taxi:      { id: 'taxi',      name: 'TAXI FARE',  kinds: ['taxi'],            min: 70, max: 170, v: 5.5, grace: 20, base: 250, perM: 7, load: 'Pick up the fare', drop: 'Drop off the passenger' },
    ambulance: { id: 'ambulance', name: 'AMBULANCE',  kinds: ['van'],             min: 90, max: 200, v: 7,   grace: 10, base: 400, perM: 9, load: 'Pick up the patient', drop: 'Rush them to the hospital' },
    delivery:  { id: 'delivery',  name: 'DELIVERY',   kinds: ['truck', 'hauler'], min: 100, max: 220, v: 5,  grace: 25, base: 350, perM: 8, load: 'Load the crates', drop: 'Deliver the crates' }
};
export const jobTypes = () => Object.keys(JOBS);
export const isJob = (t) => typeof t === 'string' && Object.prototype.hasOwnProperty.call(JOBS, t);
export const rightCar = (type, kind) => isJob(type) && JOBS[type].kinds.includes(kind);
export const limitFor = (type, dist) => Math.round(dist * JOB.STREET / JOBS[type].v + JOBS[type].grace);

// ----- zlecenie -----
export function newJob(type, a, b) {
    if (!isJob(type) || !a || !b || ![a.x, a.z, b.x, b.z].every(fin)) return null;
    const dist = Math.hypot(b.x - a.x, b.z - a.z);
    return { type: type, a: { x: a.x, z: a.z }, b: { x: b.x, z: b.z }, ph: 'pickup', t: 0, load: 0, away: 0, car: null, dist: dist, limit: limitFor(type, dist), need: false };
}
// Pieniądze za udane zlecenie (przed limitem dobowym)
export function payFor(job, tier) {
    const J = JOBS[job.type], left = Math.max(0, job.limit - job.t) / job.limit, k = (left >= JOB.BONUS_AT ? 1 + JOB.BONUS : 1) * (1 + JOB.TIER_BONUS * clamp(tier | 0, 0, JOB.MAX_TIER));
    return Math.round((J.base + J.perM * job.dist) * k);
}
// Krok czasu: o = { x, z, v, kind, carId, driving }. Zwraca { job, event: '' | 'loaded' | 'done' | 'fail', why }
export function jobStep(j0, dt, o) {
    const d = dtOf(dt), j = Object.assign({}, j0), ring = JOB.RING;
    const driving = !!o.driving && rightCar(j.type, o.kind), slow = Math.abs(+o.v || 0) <= JOB.STOP_V;
    j.t += d; j.need = false;
    if (j.ph === 'pickup') {
        if (j.t > JOB.PICK_TIMEOUT) return { job: j, event: 'fail', why: 'late' };
        const inRing = Math.hypot(o.x - j.a.x, o.z - j.a.z) <= ring;
        if (inRing && slow) { if (driving) j.load += d; else { j.load = 0; j.need = true; } } else j.load = Math.max(0, j.load - d);
        if (j.load >= JOB.LOAD_T) { j.ph = 'drop'; j.t = 0; j.load = 0; j.away = 0; j.car = o.carId; return { job: j, event: 'loaded', why: '' }; }
        return { job: j, event: '', why: '' };
    }
    if (j.t > j.limit) return { job: j, event: 'fail', why: 'late' };
    if (!driving || o.carId !== j.car) { j.away += d; if (j.away >= JOB.LEAVE_T) return { job: j, event: 'fail', why: 'left' }; } else j.away = 0;
    const inRing = Math.hypot(o.x - j.b.x, o.z - j.b.z) <= ring;
    if (inRing && slow && driving && o.carId === j.car) j.load += d; else j.load = Math.max(0, j.load - d);
    if (j.load >= JOB.DROP_T) return { job: j, event: 'done', why: '' };
    return { job: j, event: '', why: '' };
}
export const secondsLeft = (j) => j.ph === 'drop' ? Math.max(0, j.limit - j.t) : Math.max(0, JOB.PICK_TIMEOUT - j.t);
export const target = (j) => j.ph === 'pickup' ? j.a : j.b;
export const markerOf = (j) => { if (!j) return []; const t = target(j); return [{ x: t.x, z: t.z, r: JOB.RING, kind: j.ph === 'pickup' ? 'pickup' : 'dropoff', pct: j.ph === 'pickup' ? j.load / JOB.LOAD_T : j.load / JOB.DROP_T }]; };
export function jobText(j) {
    if (!j) return '';
    const J = JOBS[j.type], s = Math.ceil(secondsLeft(j));
    if (j.ph === 'pickup') return J.name + ': ' + (j.need ? 'come back in a ' + J.kinds[0].toUpperCase() : J.load + ' (needs a ' + J.kinds[0].toUpperCase() + ')') + '  ' + s + ' s';
    return J.name + ': ' + J.drop + '  ' + s + ' s';
}

// ----- punkty: z grafu ulic (nodes: [{x,z}]) -----
export function pickPoints(nodes, from, type, rand) {
    const J = JOBS[type], R = rand || Math.random; if (!J || !Array.isArray(nodes) || !from) return null;
    const as = nodes.filter(n => fin(n.x) && fin(n.z) && Math.hypot(n.x - from.x, n.z - from.z) >= JOB.FROM[0] && Math.hypot(n.x - from.x, n.z - from.z) <= JOB.FROM[1]);
    if (!as.length) return null;
    const a = as[Math.floor(R() * as.length) % as.length];
    const bs = nodes.filter(n => fin(n.x) && fin(n.z) && Math.hypot(n.x - a.x, n.z - a.z) >= J.min && Math.hypot(n.x - a.x, n.z - a.z) <= J.max);
    if (!bs.length) return null;
    const b = bs[Math.floor(R() * bs.length) % bs.length];
    return { a: { x: a.x, z: a.z }, b: { x: b.x, z: b.z } };
}

// ----- zapis: SAVE.gta.jobs { date, earned, done: { taxi, ambulance, delivery } } -----
const DATE = /^\d{4}-\d{2}-\d{2}$/;
export const newJobsSave = () => ({ date: '', earned: 0, done: { taxi: 0, ambulance: 0, delivery: 0 } });
export function normalizeJobs(raw) {
    const out = newJobsSave(); if (!raw || typeof raw !== 'object') return out;
    if (typeof raw.date === 'string' && DATE.test(raw.date) && fin(raw.earned)) { out.date = raw.date; out.earned = clamp(Math.round(raw.earned), 0, JOB.DAY_CAP); }
    if (raw.done && typeof raw.done === 'object') for (const k of jobTypes()) if (fin(raw.done[k])) out.done[k] = clamp(Math.floor(raw.done[k]), 0, 1e6);
    return out;
}
export const tierOf = (save, type) => isJob(type) ? clamp(Math.floor(((save && save.done && save.done[type]) || 0) / JOB.TIER_STEP), 0, JOB.MAX_TIER) : 0;
// Zaliczenie: zwraca { save, pay, capped } (pay po limicie dobowym; 0 gdy limit wyczerpany, ale zlecenie i tak liczy się do doświadczenia)
export function finishJob(save0, job, today) {
    let save = normalizeJobs(save0); const tier = tierOf(save, job.type), want = payFor(job, tier);
    if (typeof today !== 'string' || !DATE.test(today)) return { save: save, pay: 0, capped: false };
    if (save.date !== today) save = { date: today, earned: 0, done: save.done };
    const pay = Math.max(0, Math.min(want, JOB.DAY_CAP - save.earned)), done = Object.assign({}, save.done, { [job.type]: save.done[job.type] + 1 });
    return { save: { date: today, earned: save.earned + pay, done: done }, pay: pay, capped: pay < want };
}

// ----- kontrola spójności (test) -----
export function jobProblems() {
    const bad = [];
    for (const t of jobTypes()) {
        const J = JOBS[t];
        if (!(J.min >= 60 && J.max > J.min)) bad.push(t + ' distances');
        // limit dla najdłuższej trasy nie może wymagać więcej niż ok. 85% prędkości typowej jazdy (10 m/s limit gry) i musi być przejezdny
        if (J.v * 1.0 > 8) bad.push(t + ' assumes a speed too close to the game limit');
        const j = newJob(t, { x: 0, z: 0 }, { x: J.max, z: 0 }), p = payFor(Object.assign({}, j, { t: 1 }), 0);
        if (p < 400 || p > 4500) bad.push(t + ' pays ' + p + ' for the longest route');
        // idealny przebieg: odbiór, dowóz
        let st = j, ev = '', n = 0;
        while (ev !== 'loaded' && n++ < 100) { const r = jobStep(st, 0.25, { x: 0, z: 0, v: 0, kind: J.kinds[0], carId: 'c', driving: true }); st = r.job; ev = r.event; }
        if (ev !== 'loaded') bad.push(t + ' cannot be loaded');
        n = 0; while (ev !== 'done' && n++ < 100) { const r = jobStep(st, 0.25, { x: J.max, z: 0, v: 0, kind: J.kinds[0], carId: 'c', driving: true }); st = r.job; ev = r.event; }
        if (ev !== 'done') bad.push(t + ' cannot be delivered');
    }
    if (JOB.DAY_CAP < 4500) bad.push('the daily cap is below one top job');
    return bad;
}
