// Test w przeglądarce: policja w Scary GTA nie goni i nie łapi bez gwiazdek, goni z JEDNĄ prędkością (bez premii za gwiazdki), a śmierć gracza zeruje gwiazdki i kończy pościg. Użycie: CHROMIUM_PATH=... node policecalm.mjs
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
const T0 = Date.now(); const page = await ctx.newPage();
page.on('crash', () => console.log('PAGE CRASHED')); page.on('close', () => console.log('PAGE CLOSED at ' + ((Date.now() - T0) / 1000).toFixed(0) + ' s')); page.on('pageerror', (e) => errors.push('PAGEERROR ' + e.message));
page.on('console', (m) => { if (m.type() === 'error' && !/peerjs|favicon|Failed to load resource/i.test(m.text())) errors.push('CONSOLE ' + m.text().slice(0, 300)); });
await page.goto(`http://localhost:${port}/?three=${V}`);
await page.waitForFunction(() => /Ready|Could not/.test(document.getElementById('status').innerText), null, { timeout: 120000 });
await page.click('#btnSolo', { timeout: 90000 });
await page.waitForTimeout(1500);
let fails = 0; const ok = (name, cond, extra) => { if (cond) console.log('ok  ', name); else { fails++; console.log('FAIL', name, extra === undefined ? '' : JSON.stringify(extra)); } };
const ev = (fn, arg) => page.evaluate(fn, arg);
await ev(async () => { const M = await import('./main.js'); await M.loadLevel('scarygta'); });
await page.waitForTimeout(6000);

const R = await ev(async () => { try {
    const G = await import('./levels/scarygta.js'), P = await import('./core/player.js'), CFG = await import('./core/config.js'), AIm = await import('./core/cityai.js');
    const S = G.testState(), w = (ms) => new Promise(r => setTimeout(r, ms)), out = {};
    for (let i = 0; i < 300 && S.busted >= 0; i++) await w(100);
    S.sim.reset(); S.sim.heats = {}; G.debugBlocks && G.debugBlocks([]); S.gunS.me.protectUntil = 0;
    P.setPlayerPosition(-38, 1.2, -56); await w(500);
    const dirTo = (x, z) => Math.atan2(-38 - x, -56 - z);
    const cop = (dx, dz) => G.debugCopAt(-38 + dx, -56 + dz, dirTo(-38 + dx, -56 + dz));
    const stay = async (sec, f) => { const c0 = S.sim.clock; let n = 0; while (S.sim.clock - c0 < sec && n++ < 600) { f && f(); await w(100); } };
    // 1) 0 gwiazdek: policjant 6 m przed graczem patrzący na niego (w zasięgu wzroku i dotyku) nie goni i nie łapie przez 12 s symulacji
    S.sim.heats = {}; const i0 = cop(0, 6); const c0 = S.sim.cops[i0]; let chased = false;
    await stay(12, () => { S.sim.heats = {}; if (c0.st.mode === 'chase') chased = true; for (const c of S.sim.activeCops()) if (c.st.mode === 'chase') chased = true; });
    out.zero = { chased, busted: S.busted, stars: S.sim.starsOf('me') };
    // 2) jedna gwiazdka: ten sam policjant (15 m, w polu widzenia) zauważa i goni; mierzymy jego prędkość w pościgu
    S.sim.reset(); S.sim.heats = {}; P.setPlayerPosition(-38, 1.2, -56); await w(300); const i1 = cop(0, 15); const c1 = S.sim.cops[i1]; G.debugHeat(15); c1.st.mode = 'chase'; c1.st.last = { x: -38, z: -56 };   // wymuszony pościg: patrolujący policjant potrafi zejść z pola widzenia przed upływem 3 s zauważania
    let prev = null, vmax = 0, chaseSeen = false; const speeds = [];
    let over = false;   /* po areszcie przestajemy zbierać próbki */
    await stay(20, () => { if (over) return; G.debugHeat(0.0001); if (c1.active && c1.st.mode === 'chase') { chaseSeen = true; if (prev) { const d = Math.hypot(c1.bot.x - prev.x, c1.bot.z - prev.z), dt = (S.sim.clock - prev.t); if (dt > 0.05) { speeds.push(d / dt); } } prev = { x: c1.bot.x, z: c1.bot.z, t: S.sim.clock }; } else prev = null; if (S.busted >= 0) over = true; });
    out.one = { chaseSeen, speeds: speeds.length, vmaxS: Math.max(0, ...speeds), vavg: speeds.length ? speeds.reduce((a, b) => a + b, 0) / speeds.length : 0, expect: AIm.AI.CHASE * CFG.LOBBY_MOVE_SCALE };
    // 3) 5 gwiazdek: prędkość pościgu ta sama co przy jednej (żadnej premii za gwiazdki)
    for (let i = 0; i < 300 && S.busted >= 0; i++) await w(100);
    S.sim.reset(); S.sim.heats = {}; P.setPlayerPosition(-38, 1.2, -56); await w(300); G.debugHeat(100); const i5 = cop(0, 14); const c5 = S.sim.cops[i5]; prev = null; const sp5 = [];
    over = false; await stay(12, () => { if (over) return; G.debugHeat(100); if (c5.active && c5.st.mode === 'chase') { if (prev) { const d = Math.hypot(c5.bot.x - prev.x, c5.bot.z - prev.z), dt = (S.sim.clock - prev.t); if (dt > 0.05) sp5.push(d / dt); } prev = { x: c5.bot.x, z: c5.bot.z, t: S.sim.clock }; } else prev = null; });
    out.five = { n: sp5.length, vmaxS: Math.max(0, ...sp5), vavg: sp5.length ? sp5.reduce((a, b) => a + b, 0) / sp5.length : 0 };
    // 4) śmierć od strzału: gwiazdki 0, policjanci wracają do patrolu od razu; areszt zdejmuje tylko jedną gwiazdkę
    for (let i = 0; i < 300 && S.busted >= 0; i++) await w(100);
    S.sim.reset(); S.sim.heats = {}; G.debugHeat(100); cop(0, 10); cop(5, 8); await w(500); const before = { stars: S.sim.starsOf('me'), cops: S.sim.activeCops().length };
    G.debugBustAs('shot'); const after = { stars: S.sim.starsOf('me'), heat: S.sim.heatOf('me').v, modes: S.sim.activeCops().map(c => c.st.mode) };
    for (let i = 0; i < 300 && S.busted >= 0; i++) await w(100);
    S.sim.reset(); S.sim.heats = {}; G.debugHeat(100); await w(300); G.debugBustAs('cop'); const arrest = { stars: S.sim.starsOf('me') };
    out.death = { before, after, arrest };
    return out;
} catch (e) { return { err: String(e && e.stack || e).slice(0, 700) }; } });
if (R.err) { console.log(R.err); process.exit(1); }
ok('with 0 stars a cop standing 6 m away and looking at the player neither chases nor arrests him', R.zero.chased === false && R.zero.busted < 0 && R.zero.stars === 0, R.zero);
ok('with 1 star a chasing cop (seeing the player) runs at about the pace of a fast run (no faster than 6 m/s, no slower than 4.4 m/s)', R.one.chaseSeen && R.one.speeds >= 2 && R.one.vavg > 4.4 && R.one.vavg < R.one.expect + 0.5, R.one);
ok('with 5 stars the chase speed is the same as with 1 star (no bonus for stars)', R.five.n >= 2 && Math.abs(R.five.vavg - R.one.vavg) < 0.8 && R.five.vmaxS < R.one.expect + 1.2, [R.one, R.five]);
ok('dying from a shot clears the stars and sends every cop back to patrol at once, while an arrest clears the stars too (bust() clears all stars, only the bags differ)', R.death.before.stars === 5 && R.death.after.stars === 0 && R.death.after.heat === 0 && R.death.after.modes.length >= 2 && R.death.after.modes.every(m => m === 'patrol') && R.death.arrest.stars === 0, R.death);
ok('no page errors', errors.length === 0, errors);
await browser.close(); server.close();
if (fails) { console.log(fails + ' check(s) failed'); process.exit(1); } console.log('policecalm: all checks passed');
