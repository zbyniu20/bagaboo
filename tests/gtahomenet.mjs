// Test w przeglądarce: Scary GTA: kryjówka GOŚCIA (host z fałszywym gościem w playersState: ev home, konflikt nieruchomości, ukrycie przed policją, garaż i brak alarmu, lista hm w migawce; gość przyjmuje hm przez cleanHomes). Użycie: CHROMIUM_PATH=... node gtahomenet.mjs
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
await page.goto(`http://localhost:${port}/?three=${V}`);
await page.waitForFunction(() => /Ready|Could not/.test(document.getElementById('status').innerText), null, { timeout: 400000 });
await page.click('#btnSolo', { timeout: 400000 });
await page.waitForTimeout(1500);
let fails = 0; const ok = (name, cond, extra) => { if (cond) console.log('ok  ', name); else { fails++; console.log('FAIL', name, extra === undefined ? '' : JSON.stringify(extra)); } };
const SP = process.env.SHOTDIR || '';
const ev = (fn, arg) => page.evaluate(fn, arg);
await ev(async () => { const M = await import('./main.js'); await M.loadLevel('scarygta'); });
await ev(async () => { const M = await import('./main.js'); await M.loadLevel('scarygta'); });
await page.waitForTimeout(6000);

const R = await ev(async () => { try {
    const G = await import('./levels/scarygta.js'), N = await import('./core/network.js'), HM = await import('./core/gtahome.js'), VL = await import('./core/vehiclelogic.js');
    const out = {}, S = G.testState(), w = (ms) => new Promise(r => setTimeout(r, ms)), ids = G.debugHome('info').spots.map(s => s.id), bld = (id) => S.buildings.find(b => b.id === id);
    N.NET.mode = 'host'; const b0 = bld(ids[0]), cx = (b0.x0 + b0.x1) / 2, cz = (b0.z0 + b0.z1) / 2;
    N.playersState['g1'] = { lvl: 'scarygta', head: { p: [cx, 1.6, cz] }, h1: { p: [0, 0, 0] }, h2: { p: [0, 0, 0] } };
    N.playersState['g2'] = { lvl: 'scarygta', head: { p: [0, 1.6, 0] }, h1: { p: [0, 0, 0] }, h2: { p: [0, 0, 0] } };
    await w(800);
    out.ids = ids; out.before = { hidden: S.sim.homeHide({ id: 'g1', x: cx, y: 1.0, z: cz }) };
    G.debugNet({ k: 'ev', kind: 'home', h: [ids[0], 2, 'sedan1', ''] }, 'g1'); G.debugNet({ k: 'ev', kind: 'home', h: [ids[0], 3, 'sedan2', ''] }, 'g2'); G.debugNet({ k: 'ev', kind: 'home', h: ['bogus', 9, 'x', 1] }, 'ghost'); await w(900);
    out.stored = { g1: S.homeOf.g1 && S.homeOf.g1.level, g2: S.homeOf.g2 && S.homeOf.g2.level, ghost: !!S.homeOf.ghost };
    out.hidden = { g1in: S.sim.homeHide({ id: 'g1', x: cx, y: 1.0, z: cz }), g1out: S.sim.homeHide({ id: 'g1', x: b0.x0 - 6, y: 1.0, z: cz }), g2: S.sim.homeHide({ id: 'g2', x: cx, y: 1.0, z: cz }) };
    const list = (S.sent.filter(m => m.k === 'st').pop() || {}).hm; G.debugOutbox().length = 0; await w(1200);
    const st = G.debugOutbox().filter(m => m.k === 'st').pop(); out.hm = st && st.hm;
    out.garage = { override: VL.parkedPose('sedan1'), gpose: HM.garageMap(S.buildings, [{ id: ids[0], level: 2, car: 'sedan1' }])['sedan1'].pose, lose: VL.parkedPose('sedan2') };
    out.owns = { g1: S.home.ownsBy(S.homeOf.g1, 'sedan1'), g2: S.home.ownsBy(S.homeOf.g2, 'sedan2'), other: S.home.ownsBy(S.homeOf.g1, 'sedan2') };
    delete N.playersState['g1']; delete N.playersState['g2']; await w(1500); out.gone = Object.keys(S.homeOf);
    N.NET.mode = 'guest'; S.homeSnap = HM.cleanHomes(st ? st.hm : []); out.guestList = S.homeSnap.length;
    N.NET.mode = 'solo';
    return out;
} catch (e) { return { err: String(e && e.stack || e) }; } });
if (R.err) { console.log(R.err); process.exit(1); }
ok('before the guest declares a home he is not hidden', R.before.hidden === false, R.before);
ok('the host stores the guests homes (cleaned): g1 level 2, g2 level 3, the unknown sender nothing', R.stored.g1 === 2 && R.stored.g2 === 3 && R.stored.ghost === false, R.stored);
ok('the guest is hidden from the police deep inside the own home, not outside; the loser of the same property is not hidden', R.hidden.g1in === true && R.hidden.g1out === false && R.hidden.g2 === false, R.hidden);
ok('the snapshot carries the resolved list (one entry: the first claim wins)', Array.isArray(R.hm) && R.hm.length === 1 && R.hm[0][0] === R.ids[0] && R.hm[0][1] === 2, R.hm);
ok('the guest car lives in his garage on the host (park override); the losers car stays where it was', Math.hypot(R.garage.override.x - R.garage.gpose.x, R.garage.override.z - R.garage.gpose.z) < 0.01 && Math.hypot(R.garage.lose.x - R.garage.gpose.x, R.garage.lose.z - R.garage.gpose.z) > 1, R.garage);
ok('only the owner of a garaged car starts it without an alarm', R.owns.g1 === true && R.owns.g2 === false && R.owns.other === false, R.owns);
ok('a guest who leaves loses his home entry; a guest applies the list from the snapshot', R.gone.length === 0 && R.guestList === 1, [R.gone, R.guestList]);
ok('no page errors', errors.length === 0, errors);
await browser.close(); server.close();
if (fails) { console.log(fails + ' check(s) failed'); process.exit(1); } console.log('gtahomenet: all checks passed');
