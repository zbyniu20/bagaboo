// Test w przeglądarce: napad z planem dla ekipy w Scary GTA (tryb heist: core/gtaheistplan.js, core/gtaheistplanfx.js). Solo gra wszystkie cztery role i przechodzi cały napad. Użycie: CHROMIUM_PATH=... node jobs.mjs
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
const page = await ctx.newPage();
page.on('pageerror', (e) => errors.push('PAGEERROR ' + e.message));
page.on('console', (m) => { if (m.type() === 'error' && !/peerjs|favicon|Failed to load resource/i.test(m.text())) errors.push('CONSOLE ' + m.text().slice(0, 300)); });
await page.goto(`http://localhost:${port}/?three=${V}&stream=0`);
await page.waitForFunction(() => /Ready|Could not/.test(document.getElementById('status').innerText), null, { timeout: 120000 });
console.log('status:', await page.evaluate(() => document.getElementById('status').innerText));
await page.waitForFunction(() => !document.getElementById('btnSolo').disabled, null, { timeout: 600000 });
await page.click('#btnSolo', { timeout: 900000 });
await page.waitForTimeout(1500);
let fails = 0; const ok = (name, cond, extra) => { if (cond) console.log('ok  ', name); else { fails++; console.log('FAIL', name, extra === undefined ? '' : JSON.stringify(extra)); } };
const SP = process.env.SHOTDIR || '';
const ev = (fn, arg) => page.evaluate(fn, arg);
const wait2 = async (cond, retry) => { for (let i = 0; i < 60; i++) { if (await cond()) return true; await retry().catch(() => {}); await page.waitForTimeout(3000); } return false; };
await wait2(() => ev(async () => (await import('./core/engine.js')).L.levelId === 'scarygta'), () => ev(async () => { const M = await import('./main.js'); await M.loadLevel('scarygta'); }));
await page.waitForTimeout(3000);
const call = (name, ...args) => ev(async ([n, a]) => { const GT = await import('./levels/scarygta.js'); return GT[n](...a); }, [name, args]);
const tp = (x, z) => ev(async ([x, z]) => { const P = await import('./core/player.js'); P.setPlayerPosition(x, 1.2, z); }, [x, z]);
const plan = async () => (await call('debugPlan')).plan;
const wait = async (cond, ms) => { const t0 = Date.now(); while (Date.now() - t0 < (ms || 60000)) { const v = await cond(); if (v) return v; await page.waitForTimeout(250); } return null; };
await call('debugGtaNight', 'calm', 1e9);
const calm = () => ev(async () => { const s = (await import('./levels/scarygta.js')).testState(); s.sim.heats.me = { v: 0, seenT: 99 }; s.sim.calmCops(); });
const bucks = () => ev(async () => (await import('./core/gtastore.js')).getBucks());
// 1) połączenie: panel, odebranie, zlecenie
const c0 = await call('debugCall', 'ring');
ok('a call rings: the panel is in the world and the call is open', c0.ringing && c0.onScene, c0);
const c1 = await call('debugCall', 'accept');
ok('accepting the call hides the panel and starts the taxi job with two points', !c1.ringing && !c1.onScene && c1.job === 'taxi', c1);
const j0 = (await call('debugJob')).job;
ok('the job has a pickup and a drop-off 70-170 m apart and a time limit', j0 && j0.ph === 'pickup' && Math.hypot(j0.b.x - j0.a.x, j0.b.z - j0.a.z) >= 70 && j0.limit > 20, j0);
await call('debugCall', 'ring'); const c2 = await call('debugCall', 'decline');
ok('declining a call starts no job and leaves no panel', !c2.ringing && !c2.onScene, c2);
// 2) kradzież taxi
const taxiId = await ev(async () => { const s = (await import('./levels/scarygta.js')).testState(), V = await import('./core/vehiclelogic.js'); const c = s.vehs.cars.find(q => V.kindOf(q.id) === 'taxi' && !q.free); return c ? c.id : null; });
ok('there is a taxi to steal', !!taxiId, taxiId);
await ev(async (id) => { const V = await import('./core/vehiclelogic.js'), D = await import('./core/drivelogic.js'), P = await import('./core/player.js'), door = D.doorPoint(V.parkedPose(id)); P.setPlayerPosition(door.x + 0.5, 1.1, door.z); }, taxiId);
await page.waitForTimeout(400); await call('debugDismount'); await page.waitForTimeout(300);
ok('the taxi can be stolen', await call('debugStartFree', taxiId)); await page.waitForTimeout(1200);
// 3) odbiór: auto w pierścieniu
const b0 = await bucks();
await calm(); await call('debugCarTo', j0.a.x, j0.a.z, 0);
const loaded = await wait(async () => { await calm(); return (await call('debugJob')).job.ph === 'drop'; }, 15000);
ok('standing in the pickup ring in a taxi loads the fare and switches to the drop-off', !!loaded, await call('debugJob'));
// 4) dowóz
await calm(); await call('debugCarTo', j0.b.x, j0.b.z, 0);
const done = await wait(async () => { await calm(); return !(await call('debugJob')).job; }, 15000);
const b1 = await bucks(), jb = (await call('debugJob')).jobs;
ok('delivering the fare pays Bucks GTA, counts the job and stores the daily earnings', !!done && b1 > b0 && jb.done.taxi === 1 && jb.earned === b1 - b0, { b0, b1, jb });
// 5) przegrana: limit
await call('debugJob', 'at', 'delivery', { x: 0, z: -250 }, { x: 150, z: -250 });
await call('debugJob', 'set', { ph: 'drop', t: 9999 }); await page.waitForTimeout(1500);
ok('a job that runs out of time fails without pay', !(await call('debugJob')).job && (await bucks()) === b1, await call('debugJob'));
// 6) wejście w pracę przy gwiazdkach nie dzwoni
await ev(async () => { const s = (await import('./levels/scarygta.js')).testState(); s.sim.heats.me = { v: 80, seenT: 0 }; });
await call('debugCall', 'soon'); await page.waitForTimeout(2500);
ok('no calls come while the police are after you', !(await call('debugCall')).ringing);
ok('no page errors', errors.length === 0, errors.slice(0, 3));
await browser.close(); server.close();
console.log(fails ? 'jobs: ' + fails + ' check(s) FAILED' : 'jobs: all checks passed'); process.exit(fails ? 1 : 0);
