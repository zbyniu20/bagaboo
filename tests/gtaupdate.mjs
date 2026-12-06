// Test w przeglądarce: Scary GTA: pora dnia, kolczatki i wyścig uliczny (kolor mgły, trafienie pasa i limit prędkości, trasa i zaliczenie punktu). Użycie: CHROMIUM_PATH=... node gtaupdate.mjs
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
const SP = process.env.SHOTDIR || '';
const ev = (fn, arg) => page.evaluate(fn, arg);
await ev(async () => { const M = await import('./main.js'); await M.loadLevel('scarygta'); });
await page.waitForTimeout(6000);
const w = (ms) => page.waitForTimeout(ms);
await ev(async () => { (await import('./levels/scarygta.js')).debugGtaNight('calm', 1e9); });
// ----- pora dnia: w środku cyklu mgła jaśnieje (powoli), blackout ją wygasza, bez błędów -----
const day = await ev(async () => {
    const G = await import('./levels/scarygta.js'), w = (ms) => new Promise(r => setTimeout(r, ms)), lum = (h) => ((h >> 16) & 255) + ((h >> 8) & 255) + (h & 255);
    const n0 = G.debugDay(0); await w(500); const night = G.debugDay(0), k0 = night.k;
    G.debugDay(420); await w(5000); const noon = G.debugDay();
    G.debugGtaNight('blackout', 1e9); await w(5000); const dark = G.debugDay(); G.debugGtaNight('calm', 1e9);
    return { phase0: n0.phase, k0, noonK: noon.k, noonPhase: noon.phase, lumNight: lum(night.fog), lumNoon: lum(noon.fog), darkK: dark.k, sightNight: night.sight, sightNoon: noon.sight, skyChanged: noon.sky !== night.sky, fogMulNoon: noon.fogMul };
});
ok('the day cycle starts at night with no tint, and mid-cycle the fog and sky get lighter (slowly: a few seconds, not a jump)', day.phase0 === 'night' && day.k0 < 0.01 && day.noonPhase === 'day' && day.noonK > 0.1 && day.noonK < 0.62 && day.lumNoon > day.lumNight && day.skyChanged, day);
ok('the fog density factor stays bounded at noon (weather resets it every frame, so the day factor cannot compound)', day.fogMulNoon >= 1 && day.fogMulNoon < 2.6, day);
ok('a blackout takes the daylight away again', day.darkK < day.noonK, day);
ok('police sight is higher by day than at night (0.9 -> up to 1.15) and stays in range', day.sightNight > 0.85 && day.sightNight <= 0.95 && day.sightNoon > day.sightNight && day.sightNoon <= 1.16, day);
// ----- kolczatki: pas na ulicy, wjazd w niego zwalnia limit prędkości, po czasie wraca -----
const sp = await ev(async () => {
    const G = await import('./levels/scarygta.js'), SK = await import('./core/gtaspikes.js'), P = await import('./core/player.js'), VL = await import('./core/vehiclelogic.js'), DR = await import('./core/drivelogic.js'), w = (ms) => new Promise(r => setTimeout(r, ms));
    const S = G.testState(); S.sim.reset(); for (let i = 0; i < 600 && S.busted >= 0; i++) await w(100);
    const node = SK.candidates()[Math.floor(SK.candidates().length / 3)], np = SK.nodePos(node);
    const placed = G.debugSpikes([node]); await w(300); const fx = G.debugSpikes().fx;
    { const car = S.vehs.cars.find(c => c.id === 'bank'), door = DR.doorPoint(car.free ? car.free.pose : VL.parkedPose('bank'), car.spec); P.setPlayerPosition(door.x + 0.5, 1.1, door.z); await w(500); }
    G.debugDismount(); await w(300); G.debugStartFree('bank'); await w(1500);
    G.debugCarTo(np.x, np.z, 0); await w(600); const hit = G.debugSpikes();
    G.debugDriveInput(1, 0, 0); await w(3500); const v = S.vehs.driveCar() ? S.vehs.driveCar().v : null; G.debugDriveInput(null);
    G.debugDriveInput(0, 1, 0); await w(2500); G.debugDriveInput(null); await w(4500); const after = G.debugSpikes();
    return { placed: placed.nodes.length, fx, hitSlow: hit.slow, hitMul: hit.mul, v, afterSlow: after.slow, afterMul: after.mul };
});
ok('a spike strip is ONE instanced mesh on the street', sp.placed === 1 && sp.fx.count === 1 && sp.fx.visible && sp.fx.parent, sp);
ok('driving over it slows the car (limit 0,3 of top speed), and the effect wears off by itself', sp.hitSlow > 0 && sp.hitMul < 0.5 && sp.v !== null && sp.v <= 3.8 && sp.v > 0.3 && sp.afterSlow === 0 && sp.afterMul === 1, sp);
// ----- wyścig uliczny: runda solo, trasa 6 punktów, znaczniki w istniejącym planFx, zaliczenie punktu tylko za kierownicą -----
const race = await ev(async () => {
    const G = await import('./levels/scarygta.js'), P = await import('./core/player.js'), VL = await import('./core/vehiclelogic.js'), DR = await import('./core/drivelogic.js'), w = (ms) => new Promise(r => setTimeout(r, ms));
    const S = G.testState(); S.sim.reset(); G.debugDriveInput(null); G.debugDriveExit(true); await w(1200); G.debugDriveExit(false); G.debugDismount(); await w(400);
    const drv = () => S.vehs.cars.some(c => c.free && c.free.driver === 'me'); const drvBefore = drv(); G.debugModeSet('street', true); await w(600); const r0 = G.debugRace();
    const c0 = r0.race ? r0.race.course[0] : null; let walking = null, driving = null;
    if (c0) { P.setPlayerPosition(c0.x, 1.2, c0.z); await w(800); walking = G.debugRace().gm.score.me; var drvAtWalk = drv();
        { const car = S.vehs.cars.find(c => c.id === 'bank'), door = DR.doorPoint(car.free ? car.free.pose : VL.parkedPose('bank'), car.spec); P.setPlayerPosition(door.x + 0.5, 1.1, door.z); await w(500); }
        G.debugStartFree('bank'); await w(1500); G.debugCarTo(c0.x, c0.z, 0); await w(1200); driving = G.debugRace().gm.score.me; }
    const r1 = G.debugRace(); G.debugModeSet('street', false); G.debugDismount(); await w(300);
    return { drvBefore, drvAtWalk, mode: r0.gm.mode, phase: r0.gm.phase, len: r0.race ? r0.race.course.length : 0, marks: r0.fx.count, walking, driving, after: r1.gm.score.me };
});
ok('a solo street race starts with a 6-point course and rings drawn by the existing marker mesh (no new meshes)', race.mode === 'street' && race.phase === 'run' && race.len === 6 && race.marks === 2, race);
ok('a checkpoint counts only for the driver of a stolen car, in order', race.walking === 0 && race.driving === 1, race);
// ----- mokra jezdnia i ruch wg pory dnia -----
const wet = await ev(async () => {
    const G = await import('./levels/scarygta.js'), w = (ms) => new Promise(r => setTimeout(r, ms));
    G.debugWx('clear'); G.testState().wx.rain = 0; G.debugDay(0); await w(500); const dry = G.debugGrip();
    G.debugWx('storm'); G.testState().wx.rain = 1; await w(600); const storm = G.debugGrip();
    G.debugWx('clear'); return { dry, storm };
});
ok('the storm lowers the grip of stolen cars to the wet value and fewer pedestrians walk in the rain; a dry night has fewer cars than the day cap', wet.dry.grip === 1 && wet.storm.grip < 0.8 && wet.storm.grip >= 0.65 && wet.storm.traffic.ped < wet.dry.traffic.ped && wet.dry.traffic.cars < 1 && wet.dry.cars <= Math.max(1, Math.round(wet.dry.counts.cars * 0.6)) + 2, wet);
ok('no page errors', errors.length === 0, errors);
console.log(fails ? 'FAILED: ' + fails : 'gtaupdate: all checks passed'); await browser.close(); server.close(); process.exit(fails ? 1 : 0);
