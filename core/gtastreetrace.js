// ==========================================
// SCARY GTA: WYŚCIG ULICZNY (czysta logika, bez THREE). Tryb `street` w core/gtamodes.js: host losuje trasę z punktów kontrolnych na grafie ulic (SR.COUNT pierścieni, od startu w pobliżu gracza),
// a punkt kontrolny zalicza się WYŁĄCZNIE kierując swobodnie jadącym autem (`inCar`: kierowca skradzionego auta) przez pierścień o promieniu SR.R, w kolejności. Wygrywa pierwszy, kto zaliczy wszystkie;
// po czasie wygrywa ten, kto zaliczył najwięcej. Liczy TYLKO host albo solo z własnego widoku głów (jak pierścienie napadu z planem); postęp idzie do gości w `score` migawki trybu (liczba zaliczonych
// punktów), a sama trasa w polu `sr` migawki (`cleanCourse`: najwyżej SR.COUNT par skończonych liczb w granicach miasta). Nic nie płaci (jak inne rundy). Znaczniki rysuje createPlanMarks (bez nowych wywołań rysowania).
// Testy: tests/logic.mjs (blok "wyścig uliczny"); w przeglądarce tests/gtaupdate.mjs.
// ==========================================
import { CITY } from './citylayout.js';

export const SR = { COUNT: 6, R: 12, MIN_GAP: 70, MAX_GAP: 190, EDGE: 12, MAX_Y: 7, NEXT_PCT: 0.35 };
const fin = (n) => typeof n === 'number' && Number.isFinite(n);
const inCity = (x, z) => fin(x) && fin(z) && x >= CITY.X0 + SR.EDGE && x <= CITY.X1 - SR.EDGE && z >= CITY.Z0 + SR.EDGE && z <= CITY.BLV[0] - SR.EDGE;
const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
// Trasa: węzły grafu ulic (lista { x, z }) od najbliższego startowi, każdy kolejny w odległości MIN_GAP..MAX_GAP od poprzedniego i co najmniej MIN_GAP od wszystkich wcześniejszych; null, gdy się nie da
export function pickCourse(nodes, start, rand) {
    const R = rand || Math.random;
    const ok = (Array.isArray(nodes) ? nodes : []).filter(n => n && inCity(n.x, n.z));
    if (!ok.length || !start || !fin(start.x) || !fin(start.z)) return null;
    const first = ok.slice().sort((a, b) => dist(a, start) - dist(b, start))[0], course = [{ x: first.x, z: first.z }];
    while (course.length < SR.COUNT) {
        const last = course[course.length - 1];
        const pool = ok.filter(n => { const d = dist(n, last); return d >= SR.MIN_GAP && d <= SR.MAX_GAP && course.every(c => dist(c, n) >= SR.MIN_GAP); });
        if (!pool.length) return null;
        const n = pool[Math.floor(R() * pool.length) % pool.length]; course.push({ x: n.x, z: n.z });
    }
    return course;
}
export const newRace = (course) => ({ course: course.map(c => ({ x: c.x, z: c.z })) });
export const lengthOf = (race) => { let m = 0; if (race) for (let i = 1; i < race.course.length; i++) m += dist(race.course[i - 1], race.course[i]); return Math.round(m); };
// Krok hosta: players = [{ id, x, y, z, inCar, busted }], score = { id: zaliczone punkty }; zwraca zdarzenia { id, n } (n = nowa liczba zaliczonych punktów)
export function raceStep(race, score, players) {
    const ev = [];
    if (!race) return ev;
    for (const q of players || []) {
        const n = score[q.id] || 0;
        if (n >= race.course.length || !q.inCar || q.busted || !fin(q.x) || !fin(q.z) || !fin(q.y) || q.y > SR.MAX_Y) continue;
        if (dist(q, race.course[n]) <= SR.R) ev.push({ id: q.id, n: n + 1 });
    }
    return ev;
}
// Znaczniki dla gracza z postępem `done`: następny punkt jasny, kolejny przygaszony (w podglądzie); po mecie nic. Format jak core/gtaheistplan.js (`kind` wybiera kolor w gtaheistplanfx.js)
export function markers(race, done) {
    if (!race) return [];
    const n = Math.max(0, Math.min(race.course.length, Math.floor(+done || 0))), out = [];
    if (n < race.course.length) out.push({ x: race.course[n].x, z: race.course[n].z, r: SR.R, kind: n === race.course.length - 1 ? 'dropoff' : 'pickup', pct: 0 });
    if (n + 1 < race.course.length) out.push({ x: race.course[n + 1].x, z: race.course[n + 1].z, r: SR.R, kind: 'pickup', pct: SR.NEXT_PCT });
    return out;
}
export const progressText = (race, done) => race ? 'CHECKPOINT ' + Math.min(Math.max(0, Math.floor(+done || 0)) + 1, race.course.length) + '/' + race.course.length : '';
// Sieć: trasa jako lista [x, z] (zaokrąglona do 0,1 m); odbiorca zawsze przez cleanCourse (dokładnie SR.COUNT punktów w granicach miasta, inaczej null)
export const snapCourse = (race) => race ? race.course.map(c => [+c.x.toFixed(1), +c.z.toFixed(1)]) : null;
export function cleanCourse(a) {
    if (!Array.isArray(a) || a.length !== SR.COUNT) return null;
    const out = [];
    for (const p of a) { if (!Array.isArray(p) || p.length !== 2 || !fin(p[0]) || !fin(p[1]) || p[0] < CITY.X0 || p[0] > CITY.X1 || p[1] < CITY.Z0 || p[1] > CITY.Z1) return null; out.push({ x: p[0], z: p[1] }); }
    return newRace(out);
}
export function raceProblems(nodes) {
    const bad = [], c = pickCourse(nodes, { x: 0, z: 0 }, () => 0.3);
    if (!c) bad.push('no race course can be built from the street graph');
    else { if (c.length !== SR.COUNT) bad.push('course has ' + c.length + ' checkpoints'); for (let i = 1; i < c.length; i++) if (dist(c[i - 1], c[i]) < SR.MIN_GAP) bad.push('checkpoints ' + (i - 1) + '-' + i + ' are closer than ' + SR.MIN_GAP + ' m'); }
    return bad;
}
