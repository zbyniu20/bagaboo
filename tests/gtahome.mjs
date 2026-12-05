// Test w przeglądarce: Scary GTA: własna kryjówka gracza (leniwe panele zakupu, zakup za Bucks, meble, garaż z autem i bez alarmu, powrót auta do garażu, ukrycie przed policją, odrodzenie w domu, sprzątanie po wyjściu). Użycie: CHROMIUM_PATH=... node gtahome.mjs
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
    const G = await import('./levels/scarygta.js'), P = await import('./core/player.js'), ST = await import('./core/gtastore.js'), E = await import('./core/engine.js'), VL = await import('./core/vehiclelogic.js'), DRV = await import('./core/drivelogic.js');
    const out = {}, S = G.testState(), w = (ms) => new Promise(r => setTimeout(r, ms)), until = async (f, ms) => { const t0 = Date.now(); while (Date.now() - t0 < (ms || 20000)) { if (f()) return true; await w(150); } return false; };
    const info = G.debugHome('info'), sp = info.spots[0], id = sp.id, bld = S.buildings.find(b => b.id === id), car0 = 'sedan1';
    out.ids = info.spots.map(s => s.id); out.far = G.debugHome('lazy', 0, 0).panels;
    const pn = sp.panel; P.setPlayerPosition(sp.customer.x, 1.2, sp.customer.z); await w(800); out.near = G.debugHome('lazy', pn.x, pn.z).panels; out.nearBefore = G.debugHome('info').furn;
    // za mało Bucks: nic się nie dzieje; potem zakup Studio
    ST.setGta(Object.assign({}, ST.getGta(), { bucks: 1000 })); G.debugHome('buy', id, 1); out.poor = { level: ST.getHome().level, bucks: ST.getBucks() };
    ST.setGta(Object.assign({}, ST.getGta(), { bucks: 100000 })); G.debugHome('buy', id, 1); G.debugHome('lazy', pn.x, pn.z);
    out.bought = { level: ST.getHome().level, id: ST.getHome().id, bucks: ST.getBucks(), furn: G.debugHome('info').furn, mesh: !!E.scene.getObjectByName('homeFurniture') || !!E.L.root.getObjectByName('homeFurniture') };
    // przeprowadzki nie ma, upgrade kosztuje różnicę, a drugi dom jest odrzucony
    G.debugHome('buy', info.spots[1].id, 2); out.moved = ST.getHome().id; G.debugHome('buy', id, 2); out.up = { level: ST.getHome().level, bucks: ST.getBucks() };
    // garaż: auto w pobliżu trafia do garażu (nadpisane miejsce parkowania, szyba wybita), a nie stojące obok zostaje
    const car = S.vehs.cars.find(c => c.id === car0), cp = car.m.position; P.setPlayerPosition(cp.x + 3, 1.2, cp.z + 3); await w(500);
    G.debugHome('assign', id, 1); await w(900); const g = sp.garage[0], now = car.m.position;
    out.garage = { override: G.debugHome('info').overrides.join(), parked: VL.parkedPose(car0), g: g, mesh: [now.x, now.z], broken: !!car.broken, home: ST.getHome().car };
    // wsiadanie do własnego auta z garażu nie jest kradzieżą (bez alarmu i ciepła): dotyk drzwi sam startuje jazdę
    G.debugDismount(); await w(300); S.sim.heats.me = { v: 0, seenT: 99 }; const door = DRV.doorPoint(g, car.spec); P.setPlayerPosition(door.x, 1.2, door.z);
    out.driving = await until(() => S.vehs.driving(), 8000); out.heat = S.sim.heatOf('me').v;
    G.debugDriveExit(true); out.out = await until(() => !S.vehs.driving(), 8000); G.debugDriveExit(false); await w(300);
    // porzucone auto wraca do GARAŻU (nie na dawny parking), gdy gracz jest daleko
    P.setPlayerPosition(g.x + 150, 1.2, g.z); await w(300); out.hadFree = !!car.free; if (car.free) { car.free.pose.x = g.x + 10; car.free.pose.z = g.z + 10; car.free.idle = 44.9; }
    await until(() => !car.free, 15000); await w(300); out.returned = { free: !!car.free, at: [car.m.position.x, car.m.position.z], g: [g.x, g.z], driver: car.free && car.free.driver };
    // ukrycie: głęboko w środku policja traci gracza, przy drzwiach nie
    const cx = (bld.x0 + bld.x1) / 2, cz = (bld.z0 + bld.z1) / 2; P.setPlayerPosition(cx, 1.2, cz); await w(1500); const c1 = new E.THREE.Vector3(); E.camera.getWorldPosition(c1);
    out.hiddenDeep = S.sim.hiddenNow.me === true; out.dbg = { cam: [c1.x, c1.y, c1.z], c: [cx, cz], pure: G.debugHome('hidden', cx, 1.2, cz), hid: S.hidden, busted: S.busted };
    P.setPlayerPosition(sp.customer.x, 1.2, sp.customer.z); await w(1200); out.hiddenDoor = S.sim.hiddenNow.me === true;
    // śmierć: odrodzenie we własnym domu
    P.setPlayerPosition(g.x + 150, 1.2, g.z); await w(500); G.debugBustAs('shot'); out.respawned = await until(() => S.busted < 0, 25000); await w(300);
    const cam = new E.THREE.Vector3(); E.camera.getWorldPosition(cam); out.spawn = { x: cam.x, z: cam.z, inside: cam.x > bld.x0 && cam.x < bld.x1 && cam.z > bld.z0 && cam.z < bld.z1 };
    // wyjście z poziomu: meble i nadpisanie parkingu znikają
    const M = await import('./main.js'); await M.loadLevel('lobby'); await w(1500); out.after = { furn: !!E.L.root.getObjectByName('homeFurniture') || !!E.scene.getObjectByName('homeFurniture'), parked: VL.parkedPose(car0) };
    out.origPark = VL.FREE_CARS.find(c => c.id === car0).park;
    return out;
} catch (e) { return { err: String(e && e.stack || e).slice(0, 900) }; } });
if (R.err) { console.log(R.err); process.exit(1); }
ok('there are at least four homes for sale, all motels', R.ids.length >= 4, R.ids);
ok('panels are lazy: none far away, the home panel near the entrance', R.far.length === 0 && R.near.join() === 'home:' + R.ids[0], [R.far, R.near]);
ok('too few Bucks: nothing is bought and nothing is charged', R.poor.level === 0 && R.poor.bucks === 1000, R.poor);
ok('the Studio costs 15 000 and gives one merged furniture mesh', R.bought.level === 1 && R.bought.id === R.ids[0] && R.bought.bucks === 85000 && R.bought.furn && R.bought.mesh, R.bought);
ok('no moving to another property; the upgrade costs the difference (25 000)', R.moved === R.ids[0] && R.up.level === 2 && R.up.bucks === 60000, [R.moved, R.up]);
ok('the assigned car lives in the garage: park override, mesh moved there, window already broken, saved', R.garage.override === 'sedan1' && Math.abs(R.garage.parked.x - R.garage.g.x) < 0.01 && Math.hypot(R.garage.mesh[0] - R.garage.g.x, R.garage.mesh[1] - R.garage.g.z) < 0.5 && R.garage.broken && R.garage.home === 'sedan1', R.garage);
ok('taking the own garage car is not a theft: it starts by touching the door and adds no heat', R.driving && R.heat < 1 && R.out, [R.driving, R.heat, R.out]);
ok('an abandoned garage car goes back to the GARAGE, not the old parking spot', R.hadFree && !R.returned.free && Math.hypot(R.returned.at[0] - R.returned.g[0], R.returned.at[1] - R.returned.g[1]) < 0.6, R.returned);
ok('deep inside the home the police lose the player; at the door they do not', R.hiddenDeep === true && R.hiddenDoor === false, [R.hiddenDeep, R.hiddenDoor, R.dbg]);
ok('after dying the player respawns inside the own home', R.respawned && R.spawn.inside, R.spawn);
ok('leaving the level frees the furniture and the garage override (the car parks at its old spot again)', !R.after.furn && R.after.parked.x === R.origPark.x && R.after.parked.z === R.origPark.z, [R.after, R.origPark]);
ok('no page errors', errors.length === 0, errors);
await browser.close(); server.close();
if (fails) { console.log(fails + ' check(s) failed'); process.exit(1); } console.log('gtahome: all checks passed');
