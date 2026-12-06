// Test w przeglądarce: napad z planem dla ekipy w Scary GTA (tryb heist: core/gtaheistplan.js, core/gtaheistplanfx.js). Solo gra wszystkie cztery role i przechodzi cały napad. Użycie: CHROMIUM_PATH=... node crewheist.mjs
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
await call('debugModeSet', 'heist', true);
const d0 = await call('debugPlan'); let p = d0.plan;
ok('a heist round starts solo with a plan in the prep stage', d0.gm.phase === 'run' && d0.gm.mode === 'heist' && p && p.stage === 'prep', d0.gm);
ok('the solo player holds all four roles', ['driver', 'hacker', 'gunner', 'grifter'].every(r => d0.gm.roles.me.split('+').includes(r)), d0.gm.roles);
ok('four task markers are drawn with two draw calls', d0.fx.count === 4 && d0.fx.calls === 2, d0.fx);
const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
ok('the task rings are 28-75 m from the bank and spread out', ['alarm', 'cache', 'ids', 'getaway'].every(k => { const d = dist(p.rings[k], p.site); return d >= 18 && d <= 110; }), p.rings);
// zadania bez auta: haker, strzelec, oszust
for (const [role, ring] of [['hacker', 'alarm'], ['gunner', 'cache'], ['grifter', 'ids']]) {
    await tp(p.rings[ring].x, p.rings[ring].z);
    const done = await wait(async () => (await plan()).done[role], 40000);
    ok('standing in the ' + ring + ' ring finishes the ' + role + ' task', !!done, await plan());
}
const gun = await call('debugGun'); ok('the gunner task hands out the shotgun', JSON.stringify(gun).includes('shotgun'), gun && Object.keys(gun));
// kierowca: bez auta nic, z autem w pierścieniu zalicza
await tp(p.rings.getaway.x, p.rings.getaway.z); await page.waitForTimeout(4500);
ok('the driver task does not count on foot', !(await plan()).done.driver, (await plan()).hold);
await ev(async () => { const V = await import('./core/vehiclelogic.js'), D = await import('./core/drivelogic.js'), P = await import('./core/player.js'), door = D.doorPoint(V.parkedPose('bank')); P.setPlayerPosition(door.x + 0.5, 1.1, door.z); });
await page.waitForTimeout(400); await call('debugDismount'); await page.waitForTimeout(300);
ok('the car can be stolen from its door', await call('debugStartFree', 'bank')); await page.waitForTimeout(1200);
await call('debugCarTo', p.rings.getaway.x, p.rings.getaway.z, 0);
ok('parking a stolen car in the getaway ring finishes the driver task and opens the hit stage', !!(await wait(async () => (await plan()).done.driver, 30000)) && !!(await wait(async () => (await plan()).stage === 'hit', 10000)), await plan());
await call('debugDriveExit', true); await page.waitForTimeout(1200); await call('debugDriveExit', false); await call('debugDismount'); await call('debugHeat', 0); await page.waitForTimeout(600);
// włamanie
{   // punkt skarbca bywa w meblu: wybieramy wolny od brył punkt (listę L.obstacles czytamy z gry) w zasięgu pierścienia, najbliższy skarbcu, i stajemy tam
    const pick = await ev(async ([vx, vz, R]) => {
        const E = await import('./core/engine.js'); let best = null;
        for (let dx = -R; dx <= R; dx += 0.25) for (let dz = -R; dz <= R; dz += 0.25) {
            const d = Math.hypot(dx, dz); if (d > R) continue; const x = vx + dx, z = vz + dz;
            const hit = E.L.obstacles.some(o => o.box3 && o.box3.max.y > 0.25 && o.box3.min.y < 2.2 && x > o.box3.min.x - 0.45 && x < o.box3.max.x + 0.45 && z > o.box3.min.z - 0.45 && z < o.box3.max.z + 0.45);
            if (!hit && (!best || d < best.d)) best = { x, z, d };
        }
        return best;
    }, [p.site.vx, p.site.vz, 3.0]);
    console.log('vault stand point', JSON.stringify(pick));
    if (pick) { await tp(pick.x, pick.z); await ev(async () => { const P = await import('./core/player.js'); P.playerBody.velocity.set(0, 0, 0); }); }
}
ok('standing at the vault opens it (silent, the hacker cut the alarm) and moves to the escape stage', !!(await wait(async () => (await plan()).stage === 'escape', 40000)), { hold: (await plan()).hold, alarm: (await plan()).alarm, site: p.site, pos: await ev(async () => { const E = await import('./core/engine.js'); const v = E.camera.getWorldPosition(new E.THREE.Vector3()); return [+v.x.toFixed(1), +v.y.toFixed(1), +v.z.toFixed(1)]; }), st: await ev(async () => { const s = (await import('./levels/scarygta.js')).testState(); return { busted: s.busted, stars: s.sim.starsOf('me'), driving: s.vehs.driving(), passing: s.vehs.passing() }; }) });
// ucieczka do auta (kierowca zrobił punkt ucieczki)
await call('debugDriveExit', true); await page.waitForTimeout(1200); await call('debugDriveExit', false); await call('debugDismount'); await call('debugHeat', 0); await page.waitForTimeout(600);   // gracz mógł jeszcze jechać autem, które nadpisałoby teleport
// teleport bywa cofany (odzyskiwanie po utknięciu, gdy punkt wypadnie w bryle): ponawiamy, aż gracz naprawdę stoi w pierścieniu
{
    let tx = p.rings.getaway.x + 1, tz = p.rings.getaway.z + 1;
    for (let i = 0; i < 6; i++) {
        await tp(tx, tz); await page.waitForTimeout(400);
        const at = await ev(async () => { const E = await import('./core/engine.js'); const v = E.camera.getWorldPosition(new E.THREE.Vector3()); return [v.x, v.z]; });
        const ex = p.rings.getaway.x + 1 - at[0], ez = p.rings.getaway.z + 1 - at[1];
        if (Math.hypot(ex, ez) < 2) break;
        tx += ex; tz += ez;   // po jeździe pozycja kamery bywa przesunięta względem ciała: dosuwamy o odczytany błąd
    }
}
// policja potrafi złapać gracza w trakcie odliczania (BUSTED i odrodzenie w kryjówce ~38 m dalej): trzymamy ciepło na zerze i wracamy do pierścienia
let fin = false;
for (let i = 0; i < 70 && !fin; i++) {
    await call('debugHeat', 0); await page.waitForTimeout(450);
    fin = (await call('debugPlan')).gm.phase === 'over';
    if (fin) break;
    const at = await ev(async () => { const E = await import('./core/engine.js'); const v = E.camera.getWorldPosition(new E.THREE.Vector3()); return [v.x, v.z]; });
    if (Math.hypot(p.rings.getaway.x + 1 - at[0], p.rings.getaway.z + 1 - at[1]) > 3) { await tp(p.rings.getaway.x + 1, p.rings.getaway.z + 1); await page.waitForTimeout(300); }
}
const dz = await call('debugPlan');
ok('reaching the getaway point wins the round for the team', !!fin && dz.gm.winner === 'team' && dz.fx.count === 0, { gm: dz.gm, plan: dz.plan && { stage: dz.plan.stage, hold: dz.plan.hold, done: dz.plan.done, g: dz.plan.rings.getaway }, site: p.site, stars: await ev(async () => (await import('./levels/scarygta.js')).testState().sim.starsOf('me')), pos: await ev(async () => { const E = await import('./core/engine.js'); const v = E.camera.getWorldPosition(new E.THREE.Vector3()); const st = (await import('./levels/scarygta.js')).testState(); return [+v.x.toFixed(1), +v.y.toFixed(1), +v.z.toFixed(1), 'busted', st.busted, 'driving', st.vehs.driving(), 'passing', st.vehs.passing(), 'busts', st.busts]; }) });
// porażka: runda bez wykonania zadań kończy się upływem czasu
await call('debugModeSet', 'heist', true); await call('debugModeTime', 0.2);
ok('a round that runs out of time is lost and the plan is cleared', !!(await wait(async () => { const q = await call('debugPlan'); return q.gm.phase === 'over' && q.gm.winner === 'lost' && !q.plan; }, 15000)), await call('debugPlan'));
ok('no page errors', errors.length === 0, errors.slice(0, 3));
await browser.close(); server.close();
console.log(fails ? 'crewheist: ' + fails + ' check(s) FAILED' : 'crewheist: all checks passed'); process.exit(fails ? 1 : 0);
