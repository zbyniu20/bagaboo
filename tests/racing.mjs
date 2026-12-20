// Test w przeglądarce: Racing League od czystego zapisu (levels/racing.js, core/racinglogic.js, core/racingstore.js): lobby, salon Games i prawdziwe drzwi,
// pełny wyścig solo przez wszystkie bramki, wynik, medal, rekord, duch i nagroda, upadek i odrodzenie, przyspieszacz i błoto, zmiana toru na terminalu,
// Grand Prix na trzech torach, host z fałszywymi graczami (głosy, zmiana toru, postęp z głów, kolejność, teleport), gość (czyszczenie stanu, przejęcie).
// Użycie: cd tests && CHROMIUM_PATH=... node racing.mjs
import { chromium } from 'playwright';
import fs from 'fs'; import path from 'path'; import http from 'http';
import { fileURLToPath } from 'url';
const HERE = path.dirname(fileURLToPath(import.meta.url)), ROOT = path.resolve(HERE, '..'), DEPS = path.join(HERE, 'node_modules');
const V = JSON.parse(fs.readFileSync(path.join(DEPS, 'three/package.json'), 'utf8')).version, MIME = { '.js': 'text/javascript', '.html': 'text/html', '.png': 'image/png', '.json': 'application/json' };
const server = http.createServer((req, res) => {
    let u = decodeURIComponent(req.url.split('?')[0]); if (u === '/') u = '/index.html';
    const f = path.join(ROOT, u);
    if (f.startsWith(ROOT) && fs.existsSync(f) && fs.statSync(f).isFile()) { res.writeHead(200, { 'content-type': MIME[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(res); } else { res.writeHead(404); res.end(); }
}).listen(0);
const port = server.address().port;
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined, args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--no-sandbox'] });
const ctx = await browser.newContext({ viewport: { width: 1000, height: 640 } }), errors = [];
await ctx.route(/unpkg\.com/, (route) => {
    const u = route.request().url().split('?')[0], m = u.match(/three@([\d.]+)\/(.*)$/);
    let f = null;
    if (m) f = path.join(DEPS, 'three', m[2]); else if (/cannon-es/.test(u)) f = path.join(DEPS, 'cannon-es/dist/cannon-es.js'); else if (/peerjs/.test(u)) f = path.join(DEPS, 'peerjs/dist/peerjs.min.js');
    if (f && fs.existsSync(f) && fs.statSync(f).isFile()) route.fulfill({ status: 200, contentType: 'text/javascript', body: fs.readFileSync(f) }); else route.fulfill({ status: 404, body: '' });
});
let fails = 0; const ok = (name, cond, extra) => { if (cond) console.log('ok  ', name); else { fails++; console.log('FAIL', name, extra === undefined ? '' : JSON.stringify(extra)); } };
const open = async (q) => {
    const page = await ctx.newPage(), errs = []; page.on('pageerror', (e) => errs.push('PAGEERROR ' + e.message)); page.on('console', (m) => { if (m.type() === 'error' && !/peerjs|favicon|Failed to load resource/i.test(m.text())) errs.push('CONSOLE ' + m.text().slice(0, 200)); });
    await page.goto(`http://localhost:${port}/?three=${V}&${q}`);
    await page.waitForFunction(() => /Ready|Could not/.test(document.getElementById('status').innerText), null, { timeout: 120000 });
    await page.click('#btnSolo', { timeout: 90000 }); await page.waitForTimeout(2500);
    await page.evaluate(async () => { const t = await import('./core/tutorial.js'); if (t.skipTutorial) t.skipTutorial(); });
    return { page, errs };
};
const ev = (page, fn, arg) => page.evaluate(fn, arg);
const wait = (page, ms) => page.waitForTimeout(ms);
const until = async (page, fn, ms) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await fn()) return true; await wait(page, 250); } return false; };
const lvl = (page) => ev(page, async () => (await import('./core/engine.js')).L.levelId);
const pos = (page, x, y, z) => ev(page, async ([x, y, z]) => { const P = await import('./core/player.js'); P.setPlayerPosition(x, y, z); }, [x, y, z]);
const rs = (page) => ev(page, async () => { const m = await import('./levels/racing.js'); const s = m.testState(); return s && JSON.parse(JSON.stringify(s)); });
const press = (page, id) => ev(page, async (id) => (await import('./levels/racing.js')).debugPress(id), id);
const save = (page) => ev(page, async () => { const E = await import('./core/economy.js'); return { r: E.getRacing(), wallet: E.SAVE.wallet, ach: Object.assign({}, E.SAVE.achievements || {}) }; });
const tracks = await import('../core/racinglogic.js'), TR = tracks.TRACKS;
// Wejście w portal o danym celu (środek jego pudełka), jak gracz przechodzący przez drzwi
const walkInto = (page, target) => ev(page, async (target) => {
    const E = await import('./core/engine.js'), P = await import('./core/player.js'), p = E.L.portals.find(q => q.target === target && q.box3); if (!p) return false;
    const c = p.box3.getCenter(new E.THREE.Vector3()); P.setPlayerPosition(c.x, p.box3.min.y + 1.0, c.z); return true;
}, target);
// Start biegu z terminala i czekanie na fazę wyścigu
// Ekran wyników (RESULTS = 10 s czasu gry) pomijamy tam, gdzie test go nie sprawdza: w renderowaniu programowym to najdłuższe czekanie
const skipResults = (page) => ev(page, async () => (await import('./levels/racing.js')).debugSkipResults());
const toWait = (page, ms) => until(page, async () => { const q = await rs(page); if (q && q.phase === 'results') await skipResults(page); return q && q.phase === 'wait'; }, ms);
async function startRace(page) {
    await toWait(page, 60000);
    await press(page, 'start');
    return until(page, async () => (await rs(page)).phase === 'race', 30000);
}
// Bieg przez wszystkie bramki: punkt metr przed bramką, potem metr za nią, aż postęp (lokalny i liczony z głowy) wzrośnie
async function runGates(page, tr) {
    const T = TR[tr], n = tracks.totalGates(T); let okAll = true;
    for (let i = 0; i < n; i++) {
        const g = T.gates[i % T.gates.length];
        await pos(page, g.x - g.dx, g.y + 1.0, g.z - g.dz); await wait(page, 450);
        await pos(page, g.x + g.dx, g.y + 1.0, g.z + g.dz);
        const ok1 = await until(page, async () => { const s = await rs(page); return s.me.g > i && (s.pg.me || 0) > i; }, 8000);
        if (!ok1) { okAll = false; console.log('  gate', i, 'of', n, JSON.stringify((await rs(page)).me), JSON.stringify((await rs(page)).pg)); break; }
    }
    return okAll;
}

// Zrzut na każdą płytę toru (bez ruchomych): gracz ma na niej stanąć (kolizja istnieje), a nie spaść i odrodzić się
async function landAll(page, tr) {
    const bad = [];
    for (const pc of TR[tr].pieces) {
        if (pc.k === 'mover') continue;
        // Jedno wywołanie na płytę: zrzut i czekanie, aż gracz stoi (prędkość ~0 przez 3 klatki), najwyżej 700 ms
        const { y, fell } = await ev(page, async ([x, y, z]) => {
            const P = await import('./core/player.js'), R = await import('./levels/racing.js');
            const f0 = R.testState().me.falls, t0 = performance.now();
            P.setPlayerPosition(x, y, z);
            for (let still = 0; performance.now() - t0 < 700 && still < 3;) {
                await new Promise(r => requestAnimationFrame(r));
                still = performance.now() - t0 > 200 && Math.abs(P.playerBody.velocity.y) < 0.05 ? still + 1 : 0;
            }
            return { y: P.playerBody.position.y, fell: R.testState().me.falls !== f0 };
        }, [pc.x, pc.top + 1.0, pc.z]);
        if (!(y > pc.top - 0.1 && y < pc.top + 1.2) || fell) bad.push([pc.k, pc.x, pc.z, pc.top, +y.toFixed(2)]);
    }
    return bad;
}
// Ruchoma platforma: stojący na niej gracz jedzie razem z nią
async function rideMover(page, tr) {
    const mv = TR[tr].pieces.find(p => p.k === 'mover'), ax = mv.ax === 'x' ? 0 : 2;
    const at = await ev(page, async () => { const E = await import('./core/engine.js'); const o = E.L.obstacles.filter(q => q.box3).map(q => q.box3); return o.map(b => [(b.min.x + b.max.x) / 2, b.max.y, (b.min.z + b.max.z) / 2]); });
    const cur = at.filter(b => Math.abs(b[1] - mv.top) < 0.05 && Math.hypot(b[0] - mv.x, b[2] - mv.z) <= mv.amp + 0.01).sort((a, b) => Math.hypot(a[0] - mv.x, a[2] - mv.z) - Math.hypot(b[0] - mv.x, b[2] - mv.z))[0];
    if (!cur) return { err: 'no mover box' };
    await pos(page, cur[0], mv.top + 1.0, cur[2]); await wait(page, 500);
    // Próbki co 100 ms: platforma jedzie po sinusoidzie, więc dwa odczyty mogą trafić na punkt zwrotny (gracz "stoi", choć jedzie). Liczy się zakres ruchu gracza i platformy.
    const smp = async () => ev(page, async ([ax, top, cx, cz]) => { const E = await import('./core/engine.js'), b = (await import('./core/player.js')).playerBody.position, k = ax === 0 ? 'x' : 'z';
        const o = E.L.obstacles.filter(q => q.box3 && Math.abs(q.box3.max.y - top) < 0.05).map(q => q.box3).sort((p, q) => Math.hypot((p.min.x + p.max.x) / 2 - cx, (p.min.z + p.max.z) / 2 - cz) - Math.hypot((q.min.x + q.max.x) / 2 - cx, (q.min.z + q.max.z) / 2 - cz))[0];
        return [b[k], b.y, o ? (o.min[k] + o.max[k]) / 2 : NaN]; }, [ax, mv.top, mv.x, mv.z]);
    const pl = [], pf = []; let y = 0;
    for (let i = 0; i < 60; i++) { const q = await smp(); pl.push(q[0]); pf.push(q[2]); y = q[1]; if (Math.max(...pf) - Math.min(...pf) > 0.6 && i >= 15) break; await wait(page, 100); }
    const range = (a) => Math.max(...a) - Math.min(...a);
    return { moved: +range(pl).toFixed(2), platform: +range(pf).toFixed(2), y: y, top: mv.top };
}

// Kolory bramek (siatka instancji: 3 części na bramkę): [r, g, b] pierwszej części każdej bramki
const gateCols = (page) => ev(page, async () => {
    const E = await import('./core/engine.js'), n = (await import('./core/racinglogic.js')).TRACKS[(await import('./levels/racing.js')).testState().tr].gates.length; let m = null;
    E.L.root.traverse(o => { if (o.isInstancedMesh && o.count === n * 3 && o.instanceColor) m = o; });
    if (!m) return null; const c = new E.THREE.Color(), out = []; for (let i = 0; i < n; i++) { m.getColorAt(i * 3, c); out.push([+c.r.toFixed(2), +c.g.toFixed(2), +c.b.toFixed(2)]); } return out;
});
const gold = (c) => c && c[0] > 0.9 && c[1] > 0.5 && c[2] < 0.4, green = (c) => c && c[1] > 0.9 && c[0] < 0.5 && c[2] < 0.6;

let { page, errs } = await open('');
// ---------- od czystego zapisu przez prawdziwe drzwi ----------
let sv = await save(page);
ok('a fresh save has no racing records', Object.keys(sv.r.best).length === 0 && sv.r.races === 0, sv.r);
ok('the lobby has a way to the Games hall', await walkInto(page, 'games'));
ok('walking through it loads BagaBoo Games', await until(page, async () => (await lvl(page)) === 'games', 30000));
await wait(page, 800);
ok('the Games hall has the RACING LEAGUE door', await walkInto(page, 'racing'));
ok('walking through it loads the Racing League', await until(page, async () => (await lvl(page)) === 'racing', 30000));
let s = await rs(page);
ok('the first visit is Sunny Circuit, waiting, with the run speed limit', s && s.tr === 0 && s.gp === -1 && s.phase === 'wait' && Math.abs(s.maxSpeed - 3.8) < 0.01, s);
ok('the track has a GAMES door back to the hall', await ev(page, async () => (await import('./core/engine.js')).L.portals.some(p => p.target === 'games')));
{ const c = await gateCols(page); ok('before the race the finish gate glows gold and no gate is green', c && gold(c[c.length - 1]) && !c.some(green), c); }
ok('the solo wait counts down by itself', await until(page, async () => (await rs(page)).t < 7.5, 20000));
// ---------- solo: pełny wyścig ----------
const w0 = (await save(page)).wallet;
ok('START NOW starts the countdown and then the race', await startRace(page));
ok('someone who just stands still makes no progress', (await rs(page)).me.g === 0);
{ const c = await gateCols(page); ok('in the race the next gate (the first) glows green', c && green(c[0]) && gold(c[c.length - 1]), c); }
// bramka poza kolejnością: druga bramka nie liczy się przed pierwszą
{ const g = TR[0].gates[1]; await pos(page, g.x - g.dx, g.y + 1, g.z - g.dz); await wait(page, 450); await pos(page, g.x + g.dx, g.y + 1, g.z + g.dz); await wait(page, 900); }
ok('crossing the second gate first counts for nothing', (await rs(page)).me.g === 0 && ((await rs(page)).pg.me || 0) === 0);
ok('running through every gate of all 3 laps counts each one (local and authority)', await runGates(page, 0));
ok('the finish ends the solo race and shows the results', await until(page, async () => (await rs(page)).phase === 'results', 15000));
s = await rs(page); sv = await save(page);
ok('the finish is shown to the player too (FINISHED, all gates), even when the same frame ends the round', s.me.finished === true && s.me.g === tracks.totalGates(TR[0]), s.me);
ok('the result has a time and a place against the three rivals', s.result && s.result.time > 0 && s.result.place >= 1 && s.result.place <= 4 && s.times.me > 0, s.result);
ok('the run is saved: best time, gold medal (teleport run is fast), one race', sv.r.best.sunny === s.result.time && sv.r.medal.sunny === 3 && sv.r.races === 1, sv.r);
ok('a new gold medal pays bronze + silver + gold bonuses (525)', sv.wallet - w0 >= 525, sv.wallet - w0);
ok('the record run is kept as a ghost for this track', await ev(page, () => Object.keys(localStorage).some(k => /ghost/i.test(k) && /racing_sunny/.test(localStorage.getItem(k) || ''))));
ok('the terminal shows the result table and the track buttons', await ev(page, async () => { const m = await import('./levels/racing.js'); return m.debugPress('tk0') === true; }));
// ---------- upadek i przyspieszacz ----------
ok('the next race starts after the results', await startRace(page));
{ const bad = await landAll(page, 0); ok('Sunny Circuit: the player lands and stands on every piece', bad.length === 0, bad); }
{ const g = TR[0].gates[0]; await pos(page, g.x - g.dx, g.y + 1, g.z - g.dz); await wait(page, 450); await pos(page, g.x + g.dx, g.y + 1, g.z + g.dz); }
await until(page, async () => (await rs(page)).me.g >= 1, 8000);
await pos(page, 0, TR[0].fallY - 3, 0);
ok('falling off sends you back to the corner before the last gate you passed', await until(page, async () => (await rs(page)).me.falls >= 1, 15000));
const pAfter = await ev(page, async () => { const b = (await import('./core/player.js')).playerBody.position; return [b.x, b.y, b.z]; });
const gNow = (await rs(page)).me.g, want = tracks.respawnOf(TR[0], gNow);
ok('the respawn point is that corner (with progress kept)', gNow >= 1 && Math.hypot(pAfter[0] - want[0], pAfter[2] - want[2]) < 2.5 && pAfter[1] > want[1] - 1.5, { pAfter, want, gNow });
const bp = TR[0].pieces.find(p => p.k === 'boost');
await pos(page, bp.x, bp.top + 1.0, bp.z);
ok('standing on a blue pad gives the boost speed', await until(page, async () => { const q = await rs(page); return q.maxSpeed > 6 && q.me.boost > 0; }, 10000));
const mp = TR[1].pieces.find(p => p.k === 'mud');
// ---------- zmiana toru ----------
// Koniec bieżącego biegu: przebiegnij resztę bramek, żeby wrócić do czekania
{ const T = TR[0]; for (let i = 1; i < tracks.totalGates(T); i++) { const g = T.gates[i % T.gates.length]; await pos(page, g.x - g.dx, g.y + 1, g.z - g.dz); await wait(page, 450); await pos(page, g.x + g.dx, g.y + 1, g.z + g.dz); await until(page, async () => (await rs(page)).me.g > i, 8000); } }
ok('a second finish is saved as another race', await until(page, async () => (await save(page)).r.races === 2, 15000));
await toWait(page, 60000);
await press(page, 'tk1');
ok('picking Bounce Canyon on the terminal reloads the track', await until(page, async () => { const q = await rs(page); return q && q.tr === 1; }, 30000));
s = await rs(page);
ok('Bounce Canyon has moving platforms and a trampoline', s.movers >= 2 && s.tramps >= 1, s);
ok('Bounce Canyon: the race starts by itself after the solo wait', await until(page, async () => (await rs(page)).phase === 'race', 60000));
{ const bad = await landAll(page, 1); ok('Bounce Canyon: the player lands and stands on every piece', bad.length === 0, bad); }
{ const r = await rideMover(page, 1); ok('Bounce Canyon: a moving platform carries the player standing on it (the player covers most of the platform travel)', r.platform > 0.3 && r.moved > 0.7 * r.platform && r.y > r.top - 0.1, r); }
if (mp) { await pos(page, mp.x, mp.top + 1.0, mp.z); ok('mud slows you down', await until(page, async () => { const q = await rs(page); return q.maxSpeed < 2.5 && q.me.surface === 'mud'; }, 10000)); }
ok('Bounce Canyon: a full run finishes', await runGates(page, 1) && await until(page, async () => (await rs(page)).phase === 'results', 15000));
await toWait(page, 60000);
await press(page, 'tk2');
ok('picking Jungle Run reloads with its two rope shortcuts', await until(page, async () => { const q = await rs(page); return q && q.tr === 2 && q.ropes === 2; }, 30000));
ok('Jungle Run: the race starts by itself after the solo wait', await until(page, async () => (await rs(page)).phase === 'race', 60000));
{ const bad = await landAll(page, 2); ok('Jungle Run: the player lands and stands on every piece', bad.length === 0, bad); }
{ const r = await rideMover(page, 2); ok('Jungle Run: a moving platform carries the player standing on it (the player covers most of the platform travel)', r.platform > 0.3 && r.moved > 0.7 * r.platform && r.y > r.top - 0.1, r); }
ok('Jungle Run: a full run finishes', await runGates(page, 2) && await until(page, async () => (await rs(page)).phase === 'results', 15000));
// ---------- Grand Prix ----------
await toWait(page, 60000);
await press(page, 'gp');
ok('GRAND PRIX starts on the first track, race 1', await until(page, async () => { const q = await rs(page); return q && q.gp === 0 && q.tr === 0; }, 30000));
for (let r = 0; r < 3; r++) {
    await until(page, async () => { const q = await rs(page); if (q && q.phase === 'results') await skipResults(page); return q && q.gp === r && q.tr === r; }, 60000);
    ok('GP race ' + (r + 1) + ': starts', await startRace(page));
    ok('GP race ' + (r + 1) + ': every gate counts', await runGates(page, r));
    ok('GP race ' + (r + 1) + ': results with points', await until(page, async () => { const q = await rs(page); return q.phase === 'results' && (q.gpPts.me || 0) >= 10 * (r + 1); }, 20000));
}
sv = await save(page);
ok('winning all three GP races makes you champion: cup counted, Champion achievement', sv.r.cups === 1 && !!sv.ach.race_cup, { cups: sv.r.cups, ach: Object.keys(sv.ach) });
ok('gold on every track unlocks the Racing League helmet achievement', !!sv.ach.race_gold && ['sunny', 'canyon', 'jungle'].every(k => sv.r.medal[k] === 3), sv.r.medal);
ok('after the last GP race the cup ends and the track stays', await until(page, async () => { const q = await rs(page); if (q && q.phase === 'results') await skipResults(page); return q.phase === 'wait' && q.gp === -1; }, 60000));
// ---------- host z fałszywymi graczami ----------
const tr0 = (await rs(page)).tr;
const net1 = await ev(page, async () => {
    const N = await import('./core/network.js'), m = await import('./levels/racing.js'), out = {};
    N.NET.mode = 'host'; N.playersState.pA = { lvl: 'racing', head: { p: [0, 5, 0] } }; N.playersState.pB = { lvl: 'racing', head: { p: [0, 5, 0] } }; N.playersState.pOut = { lvl: 'lobby', head: { p: [0, 1, 0] } };
    m.debugNet({ k: 'a', a: { k: 'vote', v: 9 } }, 'pA'); m.debugNet({ k: 'a', a: { k: 'vote', v: '0' } }, 'pA'); m.debugNet({ k: 'st', s: { ph: 'race', t: 1, tr: 0 } }, 'pA');
    out.junk = m.testState().vt.every(v => v === 0) && m.testState().phase === 'wait';
    m.debugNet({ k: 'a', a: { k: 'vote', v: 0 } }, 'pOut'); out.outside = m.testState().vt.every(v => v === 0);
    m.debugNet({ k: 'a', a: { k: 'vote', v: 0 } }, 'pA'); m.debugNet({ k: 'a', a: { k: 'vote', v: 0 } }, 'pB'); out.votes = m.testState().vt[0] === 2;
    return out;
});
ok('host: junk votes, wrong types and state sent by a guest are ignored', net1.junk, net1);
ok('host: a player outside the track cannot vote', net1.outside, net1);
ok('host: votes from players on the track are counted', net1.votes, net1);
await press(page, 'start');
ok('host: the voted track wins when the countdown starts (everyone reloads)', tr0 === 0 || await until(page, async () => { const q = await rs(page); return q && q.tr === 0; }, 30000), tr0);
ok('host: the race starts with the guests in it', await until(page, async () => { const q = await rs(page); if (q && q.phase === 'wait') await press(page, 'start'); return q && q.phase === 'race'; }, 40000));
// pA biegnie przez wszystkie bramki (głowa widziana przez hosta), pB stoi
const T0 = TR[0], nG = tracks.totalGates(T0);
let hostOk = true;
for (let i = 0; i < nG; i++) {
    const g = T0.gates[i % T0.gates.length];
    await ev(page, async (p) => { (await import('./core/network.js')).playersState.pA.head.p = p; }, [g.x - g.dx, g.y + 1.6, g.z - g.dz]); await wait(page, 450);
    await ev(page, async (p) => { (await import('./core/network.js')).playersState.pA.head.p = p; }, [g.x + g.dx, g.y + 1.6, g.z + g.dz]);
    if (!(await until(page, async () => ((await rs(page)).pg.pA || 0) > i, 8000))) { hostOk = false; break; }
    if (i === 2) { await ev(page, async (p) => { (await import('./core/network.js')).playersState.pB.head.p = p; }, [T0.gates[3].x, 50, T0.gates[3].z]); }
}
ok('host: a guest moving through the gates is counted gate by gate from the host view', hostOk);
s = await rs(page);
ok('host: the guest is first at the finish with a host-clock time, the others get the grace time', s.order[0] === 'pA' && s.times.pA > 0 && s.t <= 25.5 && !s.pg.pB, s);
// teleport po bramce (np. po pokazanej pozycji) nie liczy się
const tele = await ev(page, async () => { const N = await import('./core/network.js'), m = await import('./levels/racing.js'); N.playersState.pB.head.p = [0, 1, 40]; return true; });
await wait(page, 600);
await ev(page, async (p) => { (await import('./core/network.js')).playersState.pB.head.p = p; }, [T0.gates[0].x + T0.gates[0].dx, T0.gates[0].y + 1.6, T0.gates[0].z + T0.gates[0].dz]);
await wait(page, 900);
ok('host: a guest jumping 12+ m across a gate gets no progress', tele && !((await rs(page)).pg.pB), (await rs(page)).pg);
// ---------- gość ----------
const net2 = await ev(page, async () => {
    const N = await import('./core/network.js'), m = await import('./levels/racing.js'), out = {}, tr = m.testState().tr;
    delete N.playersState.pA; delete N.playersState.pB; delete N.playersState.pOut;
    N.NET.mode = 'guest';
    m.debugNet({ k: 'st', s: { ph: 'fly', t: 1, tr: tr } }, 'host'); m.debugNet({ k: 'st', s: { ph: 'race', t: 1, tr: (tr + 1) % 3, ord: ['zz'], tm: {}, pg: {}, gp: {}, rd: -1, vt: [0, 0, 0], n: 2 } }, 'host');
    out.junk = !m.testState().order.includes('zz');
    m.debugNet({ k: 'st', s: { ph: 'race', t: 40, tr: tr, ord: ['h1'], tm: { h1: 33.3 }, pg: { h1: 12, 'bad id': 3 }, gp: {}, rd: -1, vt: [0, 0, 0], n: 2 } }, 'host');
    const q = m.testState(); out.good = q.order[0] === 'h1' && q.times.h1 === 33.3 && q.pg.h1 === 12 && !('bad id' in q.pg);
    out.t1 = q.t;
    return out;
});
ok('guest: a broken state or one for another track is refused', net2.junk, net2);
ok('guest: a clean host state is applied (order, times, progress)', net2.good, net2);
await wait(page, 3000);
ok('guest: when the host goes quiet the guest runs the round clock itself', (await rs(page)).t < net2.t1, { now: (await rs(page)).t, was: net2.t1 });
await ev(page, async () => { (await import('./core/network.js')).NET.mode = 'solo'; });
// ---------- powrót ----------
ok('the GAMES door takes you back to the hall', await walkInto(page, 'games') && await until(page, async () => (await lvl(page)) === 'games', 30000));
ok('after leaving, the run limits are reset', await ev(page, async () => { const E = await import('./core/engine.js'); return E.L.maxSpeedXZ === 0 && E.L.maxUp === 99; }), await ev(page, async () => { const E = await import('./core/engine.js'); return [E.L.maxSpeedXZ, E.L.moveScale, E.L.maxUp, E.L.levelId]; }));
ok('no page errors', errs.length === 0, errs.slice(0, 5));
await browser.close(); server.close();
console.log(fails ? 'racing: FAILED ' + fails : 'racing: all checks passed'); process.exit(fails ? 1 : 0);
