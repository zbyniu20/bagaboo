// Test w przeglądarce: Laboratorium potworów (drzwi LAB tylko w lobby głosowania, edytor z zapisem, komora testów, bestiariusz graczy przez sieć, wyjście EXIT,
// bot solo z budową gracza, wygląd gracza-potwora z budową). Użycie: CHROMIUM_PATH=... node monsterlab.mjs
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
const page = await ctx.newPage(), errs = []; page.on('pageerror', (e) => errs.push('PAGEERROR ' + e.message + ' ' + (e.stack || '').split('\n').slice(1, 4).join(' | '))); page.on('console', (m) => { if (m.type() === 'error' && !/peerjs|favicon|Failed to load resource/i.test(m.text())) errs.push('CONSOLE ' + m.text().slice(0, 200)); });
await page.goto(`http://localhost:${port}/?three=${V}`);
await page.waitForFunction(() => /Ready|Could not/.test(document.getElementById('status').innerText), null, { timeout: 120000 });
await page.click('#btnSolo', { timeout: 90000 }); await page.waitForTimeout(1500);
await page.evaluate(async () => { const t = await import('./core/tutorial.js'); if (t.skipTutorial) t.skipTutorial(); });
const ev = (fn, arg) => page.evaluate(fn, arg);
const until = async (f, ms) => { for (let i = 0; i < ms / 100; i++) { if (await f()) return true; await page.waitForTimeout(100); } return false; };
const lvl = () => ev(async () => (await import('./core/engine.js')).L.levelId);
const cam = () => ev(async () => { const E = await import('./core/engine.js'), v = new E.THREE.Vector3(); E.camera.getWorldPosition(v); return v.toArray(); });
const walkInto = (target) => ev(async (target) => { const E = await import('./core/engine.js'), P = await import('./core/player.js'); const q = E.L.portals.find(o => o.target === target); if (!q) return false; const c = q.box3.getCenter(new E.THREE.Vector3()); P.setPlayerPosition(c.x, q.box3.min.y + 1.0, c.z); return true; }, target);
const lab = (start) => ev(async (s) => (await import('./levels/monster.js')).debugLab(s), start);

// 1. Drzwi LAB: w lobby głosowania tak, na mapie rundy nie
await ev(async () => { const M = await import('./main.js'); await M.loadLevel('monster'); });
await until(async () => (await lvl()) === 'monster', 20000);
let d = await lab(); ok('lobby: the LAB door is in the vote lobby', d && d.labDoor, d);
await ev(async () => (await import('./levels/monster.js')).debugMap(0, 7)); d = await lab(); ok('round map: no LAB door (you cannot leave a round through it)', d && !d.labDoor, d);
await ev(async () => (await import('./levels/monster.js')).debugEndRound());
await ev(async () => { const M = await import('./main.js'); await M.loadLevel('monster'); });
await until(async () => (await lvl()) === 'monster', 20000);
// 2. Przejście drzwiami do laboratorium
ok('lobby: walking into the LAB door', await walkInto('monsterlab'));
ok('the door leads to the Monster Lab', await until(async () => (await lvl()) === 'monsterlab' && !!(await ev(async () => (await import('./levels/monsterlab.js')).testState())), 20000), await lvl());
// 3. Edytor: budowa zapisuje się, za drogie części są pomijane
const st0 = await ev(async () => (await import('./core/economy.js')).getMlab());
for (const id of ['p_head_1', 'p_arms_1', 'p_back_1', 'p_back_1', 'p_legs_1', 'color']) await ev(async (id) => (await import('./levels/monsterlab.js')).debugPress('ed', id), id);
const st1 = await ev(async () => { const E = await import('./core/economy.js'), R = await import('./core/mlablogic.js'); const s = E.getMlab(), b = R.activeBuild(s); return { s, cost: R.costOf(b), clean: !!R.cleanBuild(b) }; });
ok('editor: parts change the saved build and stay within the budget', JSON.stringify(st1.s.slots[0]) !== JSON.stringify(st0.slots[0]) && st1.cost <= 10 && st1.clean, st1);
let t = await ev(async () => (await import('./levels/monsterlab.js')).testState());
ok('editor: the pedestal model follows the build', t.model && t.modelKey === JSON.stringify(st1.s.slots[0]), t);
// 4. Komora testów
await ev(async () => (await import('./levels/monsterlab.js')).debugPress('ct', 'start'));
ok('chamber: the monster catches the dummies and the run ends', await until(async () => { const s = await ev(async () => (await import('./levels/monsterlab.js')).testState()); return s.ch && s.ch.done; }, 60000));
t = await ev(async () => (await import('./levels/monsterlab.js')).testState()); ok('chamber: a result is shown', t.ch.caught >= 1 && /caught/.test(t.best || ''), t);
// 5. Bestiariusz graczy: wpis od hosta czyszczony, zły wpis odrzucony
await ev(async () => { const L = await import('./levels/monsterlab.js'); L.debugNet({ k: 'bd', l: { abc: { b: { n: 'Hacker<b>', c: 2, p: [1, 0, 0, 0, 0, 1] }, r: 3, c: 9, w: 5 }, pricey: { b: { n: 'Rich', c: 0, p: [1, 1, 1, 1, 1, 1] }, r: 1, c: 1, w: 0 }, bad: { b: { n: 'X', c: 99, p: [0] } } } }); });
t = await ev(async () => (await import('./levels/monsterlab.js')).testState());
ok('board: entries from the host are cleaned (bad and over-budget builds dropped)', JSON.stringify(t.board) === '["abc"]', t.board);
// 6. Wyjście EXIT wraca do lobby potwora pod drzwi LAB
ok('lab: walking into EXIT', await walkInto('monster'));
ok('EXIT leads back to Become the Monster', await until(async () => (await lvl()) === 'monster', 20000), await lvl());
await page.waitForTimeout(800); let c = await cam();
ok('you arrive next to the LAB door', Math.hypot(c[0] - 12.2, c[2] - 3) < 1.5, c);
// 7. Bot solo to mój potwór: runda rusza prawdziwą ścieżką, zdolności z budowy, model z laboratorium zamiast manekina
await ev(async () => (await import('./levels/monster.js')).debugMap(0, 7)); await lab(true); await until(async () => { const s = await lab(); return s.phase === 'play'; }, 10000); await page.waitForTimeout(500);
d = await lab(); const exp = await ev(async () => { const R = await import('./core/mlablogic.js'), E = await import('./core/economy.js'), b = R.activeBuild(E.getMlab()); return { b, ab: R.abilities(b) }; });
ok('solo round: the bot is my build with its abilities', d.mon === 'bot' && JSON.stringify(d.mb) === JSON.stringify(exp.b) && JSON.stringify(d.ab) === JSON.stringify(exp.ab), { d, exp });
const pace = await ev(async () => (await import('./core/config.js')).PACE);
ok('solo round: the bot runs at the build speed (from start speed up to the build cap)', d.speed >= exp.ab.botSpeed * pace - 1e-6 && d.speed <= exp.ab.botMax * pace + 1e-6, { speed: d.speed, pace, ab: exp.ab });
ok('solo round: the lab model hunts instead of the mannequin', d.lab && !d.mannequin, d);
const m0 = await ev(async () => (await import('./core/economy.js')).getMlab());
await ev(async () => (await import('./levels/monster.js')).debugCatch('me', 4));
ok('round end: my monster build gets the round, the catch and the win in the player bestiary', await until(async () => { const m = await ev(async () => (await import('./core/economy.js')).getMlab()); return m.r === m0.r + 1 && m.c === m0.c + 1 && m.w === m0.w + 1; }, 8000), { m0, m: await ev(async () => (await import('./core/economy.js')).getMlab()) });
// 8. Zasięg łapania gracza-potwora liczy host z budowy: dłoń 0,57 m od głowy łapie przy REACH +3 (0,65 m), a przy domyślnej (0,5 m) nie
const reachTry = (build) => ev(async (build) => { const M = await import('./levels/monster.js'), N = await import('./core/network.js'), E = await import('./core/engine.js'), v = new E.THREE.Vector3(), q = [0, 0, 0, 1];
    M.debugGrab('m1'); const ab = M.debugLab(false, build); E.camera.getWorldPosition(v); const h = [v.x + 0.57, v.y, v.z], far = [v.x + 6, v.y, v.z];
    N.playersState.m1 = { lvl: 'monster', profile: { name: 'M' }, head: { p: [h[0] + 0.6, h[1] + 0.4, h[2]], q }, h1: { p: h, q, g: 0 }, h2: { p: far, q, g: 0 } }; return ab.catchDist; }, build);
const hitNow = () => ev(async () => { const s = (await import('./levels/monster.js')).debugGrabState(); return s.dm > 0 || s.caught; });
let cd = await reachTry(null); await page.waitForTimeout(1500); const hit0 = await hitNow();
ok('host catch reach: the default build (0.5 m) does not catch a hand 0.57 m away', cd === 0.5 && !hit0, { cd, hit0 });
cd = await reachTry({ n: 'Longarm', c: 0, p: [2, 0, 0, 1, 0, 0] });
ok('host catch reach: a REACH +3 build (0.65 m) catches the same hand', Math.abs(cd - 0.65) < 1e-9 && await until(hitNow, 4000), cd);
await ev(async () => { const M = await import('./levels/monster.js'), N = await import('./core/network.js'); delete N.playersState.m1; M.debugEndRound(); });
// 9. Zapis laboratorium przetrwa przeładowanie strony (budowy i liczniki)
const saved = await ev(async () => (await import('./core/economy.js')).getMlab());
await page.reload(); await page.waitForFunction(() => /Ready|Could not/.test(document.getElementById('status').innerText), null, { timeout: 120000 });
await page.click('#btnSolo', { timeout: 90000 }); await page.waitForTimeout(1500);
const after = await ev(async () => (await import('./core/economy.js')).getMlab());
ok('save: the builds and the bestiary counts survive a reload', JSON.stringify(after) === JSON.stringify(saved) && after.r >= 1 && after.slots[0].p.some(v => v > 0), { saved, after });
// 10. Wygląd gracza-potwora u innych
const look = (b) => ev(async (b) => { const A = await import('./core/avatar.js'), a = A.createAvatar({ name: 'M1', color: '#3d2314', skin: 'default', monster: true, mlab: b }), r = { key: a.key, extras: !!a.extras, fur: A.furColor({ monster: true, mlab: b }).getHexString() }; if (a.extras) a.extras.dispose(); return r; }, b);
let r = await look({ n: 'Gnasher', c: 3, p: [2, 1, 0, 0, 0, 1] });
ok('monster look: the build is part of the look key, adds the parts and colours the fur', /\|M3:210001\|/.test(r.key) && r.extras && r.fur === '4a3a2a', r);
r = await look(null); ok('monster look: no build = the plain monster (old key and fur)', /\|M\|/.test(r.key) && !r.extras && r.fur === '3a1815', r);
ok('no page errors', errs.length === 0, errs.slice(0, 5));
await browser.close(); server.close();
console.log(fails ? fails + ' FAILED' : 'all ok'); process.exit(fails ? 1 : 0);
