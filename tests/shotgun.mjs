// Test w przeglądarce: Scary GTA: strzelba (skrzynia w magazynie, podniesienie z walidacją hosta, pociski, sumowanie obrażeń, brak obrażeń w CO-OP, strzelec bez broni przyznanej przez hosta). Użycie: CHROMIUM_PATH=... node shotgun.mjs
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
await page.waitForFunction(() => /Ready|Could not/.test(document.getElementById('status').innerText), null, { timeout: 120000 });
await page.click('#btnSolo', { timeout: 90000 });
await page.waitForTimeout(1500);
let fails = 0; const ok = (name, cond, extra) => { if (cond) console.log('ok  ', name); else { fails++; console.log('FAIL', name, extra === undefined ? '' : JSON.stringify(extra)); } };
const SP = process.env.SHOTDIR || '';
const ev = (fn, arg) => page.evaluate(fn, arg);
await ev(async () => { const M = await import('./main.js'); await M.loadLevel('scarygta'); });
await page.waitForTimeout(6000);

const R = await ev(async () => { try {
    const G = await import('./levels/scarygta.js'), P = await import('./core/player.js'), N = await import('./core/network.js'), GUm = await import('./core/gunlogic.js'), E = await import('./core/engine.js');
    const out = {}, S = G.testState(), w = (ms) => new Promise(r => setTimeout(r, ms));
    const until = async (f, ms = 30000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (f()) return true; await w(100); } return false; };
    const clockTo = (t) => until(() => S.clock >= t, 60000);
    const d0 = G.debugGun(); out.spot = d0.spot; out.w0 = d0.weapon;
    const sp = d0.spot; let cur = []; await G.debugGtaTouch(() => cur);
    // ----- 1. z daleka host odmawia (dotyk jest, głowa za daleko) -----
    P.setPlayerPosition(sp.x + 30, 1.2, sp.z + 10); await w(400); cur = [[sp.x, sp.y, sp.z]]; await w(3000); cur = []; out.far = G.debugGun().weapon;
    // ----- 2. z bliska dostajesz strzelbę (model w ręku, 8 naboi) -----
    P.setPlayerPosition(sp.x, 1.2, sp.z - 1.6); await w(500); cur = [[sp.x, sp.y, sp.z]];
    out.got = await until(() => G.debugGun().weapon === 'shotgun', 20000); cur = []; const d1 = G.debugGun(); out.near = { weapon: d1.weapon, shells: d1.shells, ammo: d1.ammo, mesh: d1.mesh };
    // ----- 3. fałszywy gość g1 dostaje strzelbę od hosta, g2 nie -----
    N.NET.mode = 'host'; P.setPlayerPosition(-70, 1.2, 40); await w(600);
    const me = new E.THREE.Vector3(); E.camera.getWorldPosition(me);
    const place = (id, dz) => { N.playersState[id] = { lvl: 'scarygta', head: { p: [me.x, 1.6, me.z - dz] }, h1: { p: [0, 0, 0] }, h2: { p: [0, 0, 0] } }; };
    N.playersState['g1'] = { lvl: 'scarygta', head: { p: [sp.x + 1, 1.6, sp.z + 1] }, h1: { p: [0, 0, 0] }, h2: { p: [0, 0, 0] } };
    await w(500); G.debugNet({ k: 'ev', kind: 'gun' }, 'g1'); out.g1 = { weapon: S.gunS.g1 && S.gunS.g1.weapon, shells: S.gunS.g1 && S.gunS.g1.shells };
    place('g1', 2); N.playersState['g2'] = { lvl: 'scarygta', head: { p: [me.x + 2.5, 1.6, me.z - 1.5] }, h1: { p: [0, 0, 0] }, h2: { p: [0, 0, 0] } }; await w(500); S.gunS.g2 = GUm.newShooter(); S.gunS.me.protectUntil = 0; S.gunS.me.deadUntil = 0; S.busted = -1;
    const aim = (id) => { const h = N.playersState[id].head.p; const mh = new E.THREE.Vector3(); E.camera.getWorldPosition(mh); const v = [mh.x - h[0], mh.y - h[1], mh.z - h[2]], l = Math.hypot(...v); return { o: [h[0], h[1], h[2]], d: v.map(q => q / l) }; };
    // ----- 4. CO-OP: strzelba nikogo nie rani -----
    S.mode = 'coop'; const hp0 = G.debugGun().hp; { const a = aim('g1'); G.debugShoot('g1', a.o, a.d); } out.coop = [hp0, G.debugGun().hp];
    // ----- 5. g2 nie dostał strzelby od hosta: strzał to zwykły pistolet (25 albo 50) -----
    S.mode = 'ffa'; S.gunS.me.protectUntil = 0; const hp1 = G.debugGun().hp; { const a = aim('g2'); G.debugShoot('g2', a.o, a.d); } const hp2 = G.debugGun().hp; out.forged = { weapon: S.gunS.g2.weapon, drop: hp1 - hp2 };
    S.gunS.me.hp = 100; S.gunS.me.protectUntil = 0;
    // ----- 6. strzelba z 2 m: jeden strzał rani (najwyżej 60), drugi dobija -----
    await clockTo(Math.max(S.gunS.g1.last + 1.0, S.gunS.g1.reloadAt + 0.1)); const hs0 = G.debugGun().hp; { const a = aim('g1'); G.debugShoot('g1', a.o, a.d); } const hs1 = G.debugGun().hp; S.gunS.me.protectUntil = 0;
    await clockTo(Math.max(S.gunS.g1.last + 1.0, S.gunS.g1.reloadAt + 0.1)); { const a = aim('g1'); G.debugShoot('g1', a.o, a.d); } const hs2 = G.debugGun().hp;
    out.sg = { hs0, hs1, hs2, shells: S.gunS.g1.shells, ammo: S.gunS.g1.ammo };
    out.shots = G.debugOutbox().filter(m => m.k === 'fx').length;
    // ----- 4. skrzynie w każdym magazynie: gość przy czwartej dostaje strzelbę (host mierzy NAJBLIŻSZĄ skrzynię), daleko od wszystkich nie -----
    const all = G.debugShotSpots(); out.nSpots = all.length; const c3 = all[all.length - 1], mk = (x, z) => ({ lvl: 'scarygta', head: { p: [x, 1.6, z] }, h1: { p: [0, 0, 0] }, h2: { p: [0, 0, 0] } });
    N.playersState['g3'] = mk(c3.x + 1, c3.z + 1); N.playersState['g4'] = mk(c3.x + 40, c3.z + 40); await w(500);
    G.debugNet({ k: 'ev', kind: 'gun' }, 'g3'); G.debugNet({ k: 'ev', kind: 'gun' }, 'g4'); out.g3 = S.gunS.g3 && S.gunS.g3.weapon; out.g4 = S.gunS.g4 && S.gunS.g4.weapon;
    await G.debugGtaTouch(null);
    return out;
} catch (e) { return { err: String(e && e.stack || e).slice(0, 800) }; } });
if (R.err) { console.log(R.err); process.exit(1); }
ok('the crate stands in the warehouse and the player starts with the pistol', R.spot && Number.isFinite(R.spot.x) && R.w0 === 'pistol', [R.spot, R.w0]);
ok('touching the crate from far away gives nothing: the host checks the head, not the touch', R.far === 'pistol', R.far);
ok('touching the crate from close up gives the shotgun with 8 shells and the model replaces the pistol in the hand', R.got && R.near.weapon === 'shotgun' && R.near.shells === 8 && R.near.ammo === 2 && R.near.mesh && R.near.mesh.sg && !R.near.mesh.pistol, R.near);
ok('a guest asking from near the crate gets the shotgun from the host', R.g1.weapon === 'shotgun' && R.g1.shells === 8, R.g1);
ok('in co-op the shotgun hurts nobody', R.coop[0] === 100 && R.coop[1] === 100, R.coop);
ok('a guest the host never armed fires pistol shots whatever it does: one hit takes exactly 25 or 50', R.forged.weapon === 'pistol' && (R.forged.drop === 25 || R.forged.drop === 50), R.forged);
ok('at 2 m one shotgun shot hurts (at most 60, no headshot bonus) and the second one kills', R.sg.hs1 < R.sg.hs0 && R.sg.hs0 - R.sg.hs1 <= 60 && R.sg.hs2 <= 0 && R.sg.shells === 5 && R.sg.ammo === 1, R.sg);
ok('there is a crate in each of the warehouses (at least four)', R.nSpots >= 4, R.nSpots);
ok('a guest at the crate of another warehouse gets the shotgun, a guest far from every crate does not', R.g3 === 'shotgun' && R.g4 !== 'shotgun', [R.g3, R.g4]);
ok('every pellet leaves a tracer message (more messages than shots)', R.shots >= 6, R.shots);
ok('no page errors', errors.length === 0, errors);
await browser.close(); server.close();
if (fails) { console.log(fails + ' check(s) failed'); process.exit(1); } console.log('shotgun: all checks passed');
