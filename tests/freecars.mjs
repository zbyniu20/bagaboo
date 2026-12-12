// Test w przeglądarce: kradzież i jazda KAŻDYM z nowych aut (Cargo hauler, Dune buggy, motocykle): drzwi wg parametrów auta, wysokość pokładu, limit prędkości, kolizja z budynkiem, wysiadanie, ciało przy właściwej osi. Użycie: CHROMIUM_PATH=... node freecars.mjs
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
await page.click('#btnSolo', { timeout: 90000 });
await page.waitForTimeout(1500);
let fails = 0; const ok = (name, cond, extra) => { if (cond) console.log('ok  ', name); else { fails++; console.log('FAIL', name, extra === undefined ? '' : JSON.stringify(extra)); } };
const ev = (fn, arg) => page.evaluate(fn, arg);
await ev(async () => { const M = await import('./main.js'); await M.loadLevel('scarygta'); });
await page.waitForTimeout(6000);

const R = await ev(async () => { try {
    const G = await import('./levels/scarygta.js'), P = await import('./core/player.js'), VL = await import('./core/vehiclelogic.js'), DR = await import('./core/drivelogic.js');
    const S = G.testState(), w = (ms) => new Promise(r => setTimeout(r, ms)), st = () => G.debugDrive(), out = {};
    const until = async (f, ms) => { for (let t = 0; t < ms && !f(); t += 100) { S.sim.reset(); S.sim.heats = {}; await w(100); } return f(); };
    for (let i = 0; i < 300 && S.busted >= 0; i++) await w(100);
    S.sim.reset(); S.sim.heats = {}; G.debugHeat(0); G.debugBlocks && G.debugBlocks([]);
    out.cars = {};
    for (const fc of VL.FREE_CARS) {
        if (fc.police) continue;   // patrolowe pickupy tylko dla policji: osobny scenariusz niżej
        const q = DR.specOf(fc.kind), pp = VL.parkedPose(fc.id), door = DR.doorPoint(pp, q), o = {};
        const mesh = st().cars.find(c => c[0] === fc.id); o.mesh = !!mesh && Math.abs(mesh[1] - fc.park.x) < 0.2 && Math.abs(mesh[2] - fc.park.z) < 0.2;
        for (let tr = 0; tr < 3; tr++) {   // do 3 prób: przypadkowy ruch uliczny (pieszy, auto) potrafi aresztować albo odepchnąć gracza tuż przed startem
            for (let i = 0; i < 300 && S.busted >= 0; i++) await w(100);
            P.setPlayerPosition(door.x + 0.4, 1.1, door.z); await w(500);
            G.debugDismount(); await w(300); G.debugStartFree(fc.id); for (let i = 0; i < 60 && !(st().driving && st().drive && st().drive.car === fc.id); i++) await w(100); await w(400);   /* start bywa wolny przy małym FPS */
            o.driving = st().driving && st().drive && st().drive.car === fc.id; o.heat = S.sim.heatOf('me').v; if (o.driving) break;
            S.sim.reset(); S.sim.heats = {};
        }
        S.sim.reset(); S.sim.heats = {};
        if (o.driving) {
            const pb = P.playerBody.position, b = DR.bodyPos(st().drive, q); o.body = { dist: Math.hypot(pb.x - b.x, pb.z - b.z), y: pb.y, deck: q.DECK };
            G.debugDriveInput(1, 0, 0); let vmax = 0; await until(() => { const d = st().drive; if (!d) return true; vmax = Math.max(vmax, d.v); return d.v >= q.VMAX - 0.15 || st().bumps > 0; }, 25000);
            for (let i = 0; i < 15 && st().drive; i++) { vmax = Math.max(vmax, st().drive.v); await w(100); } o.vmax = vmax; o.limit = q.VMAX; o.still = !!st().drive;
            S.dbgAlign = true; G.debugDriveInput(1, 0, 1); await until(() => !st().drive || st().turns > 0, 25000); o.turns = st().turns; S.dbgAlign = false;
            if (fc.id === 'moto2') {   // uszkodzenia: spadek mocy, dym, uszkodzenia zostają po wysiadce
                G.debugCarHp('moto2', 20); G.debugDriveInput(1, 0, 0); await until(() => !st().drive || st().drive.v < 4.1, 40000);
                o.dmg = { v: st().drive ? st().drive.v : -1, hp: G.debugCarHp('moto2'), smoke: G.debugSmoke() }; o.cap = 7 * (0.3 + 0.7 * 20 / 60);
            }
            G.debugDriveInput(0, 0, 0); G.debugDriveExit(true); await w(700); G.debugDriveExit(false); o.out = !st().driving;
        }
        if (fc.id === 'moto2') { o.hpAfter = G.debugCarHp('moto2'); }
        out.cars[fc.id] = o; G.debugDriveInput(null);
        P.setPlayerPosition(60, 1.2, 0); await w(300);
    }
    // patrolowy pickup: tylko policjant-gracz w rundzie Policja kontra złodzieje; po końcu rundy traci auto
    { const pq = DR.specOf('patrol'), pk = VL.parkedPose('patrol1'), pd = DR.doorPoint(pk, pq); out.police = {}; S.sim.reset(); S.sim.heats = {};
      const touch = async () => { P.setPlayerPosition(pd.x + 0.4, 1.1, pd.z); await w(500); G.debugDismount(); await w(300); G.debugStartFree('patrol1'); await w(1500); S.sim.reset(); S.sim.heats = {}; };
      S.gm = { mode: 'free', phase: 'idle', t: 0, roles: {}, score: {}, delivered: 0, winner: '' }; await touch(); out.police.free = st().driving;
      S.gm = { mode: 'cops', phase: 'run', t: 900, roles: { me: 'robber' }, score: {}, delivered: 0, winner: '' }; await touch(); out.police.robber = st().driving;
      S.gm.roles.me = 'cop'; await w(1200); await touch(); out.police.cop = !!(st().driving && st().drive && st().drive.car === 'patrol1');
      S.gm = Object.assign({}, S.gm, { phase: 'idle', roles: {} }); await until(() => !st().driving, 15000); out.police.after = st().driving; }
    return out;
} catch (e) { return { err: String(e.stack).slice(0, 600) }; } });
if (R.err) { console.log(R.err); process.exit(1); }
for (const id of Object.keys(R.cars)) {
    const o = R.cars[id];
    ok(id + ': the mesh stands on its parking spot, a hand on the driver door steals it (alarm heat), the body is carried seated and at the rear axis', o.mesh && o.driving && o.heat >= 25 && o.body && o.body.dist < 0.3 && o.body.y >= 0.3 && o.body.y < 1.3, o);
    ok(id + ': full gas never exceeds the speed limit of that car, a long turn makes the driver view snap (30 degree steps) and getting out works', o.still && o.vmax > 2 && o.vmax <= o.limit + 0.05 && o.out === true && o.turns > 0, o);
}
const m2 = R.cars.moto2;
ok('moto2: with 20 hp the top speed falls to the damage cap (about 3.7 m/s) without a jerk, the car smokes (one smoke mesh) and the damage stays after getting out', m2 && m2.dmg && m2.dmg.v > 0 && m2.dmg.v <= m2.cap + 0.4 && m2.dmg.hp === 20 && m2.dmg.smoke && m2.dmg.smoke.visible && m2.dmg.smoke.sources >= 1 && m2.dmg.smoke.draw === 1 && m2.hpAfter === 20, m2);
ok('patrol pickup: nobody steals it outside a round and a thief cannot, a cop can, and when the round ends the driver loses the car', R.police && R.police.free === false && R.police.robber === false && R.police.cop === true && R.police.after === false, R.police);
ok('no page errors', errors.length === 0, errors);
await browser.close(); server.close();
if (fails) { console.log(fails + ' check(s) failed'); process.exit(1); } console.log('freecars: all checks passed');
