// Test w przeglądarce: podpowiedzi interakcji (core/hints.js): drzwi poziomu, auto w Scary GTA (szyba/drzwi), stan jazdy, latarka w kopalni, przełącznik SETTINGS.hints.
// Użycie:  cd tests && CHROMIUM_PATH=... node hints.mjs      (wymaga npm ci; nie jest częścią testów szybkich ani smoke)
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
let fails = 0; const ok = (name, cond, extra) => { if (cond) console.log('ok  ', name); else { fails++; console.log('FAIL', name, extra === undefined ? '' : JSON.stringify(extra)); } };
const wait = (ms) => page.waitForTimeout(ms);
const hint = () => page.evaluate(() => window.BAGABOO_DEBUG.hints());
const until = async (pred, ms = 8000) => { const t0 = Date.now(); for (;;) { const h = await hint(); if (pred(h)) return h; if (Date.now() - t0 > ms) return h; await wait(150); } };
const placeFacing = (x, z, tx, tz) => page.evaluate(async ([x, z, tx, tz]) => { const P = await import('./core/player.js'), D = await import('./core/desktop.js'); P.setPlayerPosition(x, 1.6, z); D.setDesktopFacing(Math.atan2(-(tx - x), -(tz - z)), 0); }, [x, z, tx, tz]);

// 1) drzwi poziomu w lobby: napis z nazwą poziomu
await page.evaluate(async () => { const M = await import('./main.js'); await M.loadLevel('lobby'); }); await wait(2500);
const portal = await page.evaluate(async () => {
    const E = await import('./core/engine.js'), R = await import('./core/registry.js'), HL = await import('./core/hintlogic.js');
    for (const p of E.L.portals) { if (!R.LEVEL_BY_ID[p.target] || HL.isBanned('portal:' + p.target) || p.cond) continue; const c = p.box3.getCenter(new E.THREE.Vector3()); return { x: c.x, y: c.y, z: c.z, name: R.LEVEL_BY_ID[p.target].name }; }
    return null;
});
ok('the lobby has a regular door to test', !!portal, portal);
if (portal) {
    let placed = false;
    for (const [dx, dz] of [[0, 2.4], [0, -2.4], [2.4, 0], [-2.4, 0]]) {
        await placeFacing(portal.x + dx, portal.z + dz, portal.x, portal.z); await wait(500);
        const h = await until(x => /Walk through the door/.test(x.text), 1800);
        if (/Walk through the door/.test(h.text)) { placed = true; ok('near a door the hint names the level it leads to', h.text.includes(portal.name) && h.visible, { h: h.text, want: portal.name }); break; }
    }
    ok('a door hint appeared from some side of the door', placed);
    await page.evaluate(async () => { (await import('./core/settings.js')).SETTINGS.hints = false; });
    const off = await until(x => x.text === '', 2500); ok('switching Hints off hides the hint', off.text === '', off);
    await page.evaluate(async () => { (await import('./core/settings.js')).SETTINGS.hints = true; });
}
// 2) kopalnia: latarka jako podpowiedź stanu i zasilacze
await page.evaluate(async () => { const M = await import('./main.js'); await M.loadLevel('mine'); }); await wait(3000);
{ const h = await until(x => /lamp/.test(x.text), 3000); ok('in the mine the lamp control is shown as a state hint (trigger on VR, G on keyboard)', /G: lamp/.test(h.text) && h.state === 'lamp', h); }
// 3) Scary GTA: auto: szyba, potem jazda
await page.goto(`http://localhost:${port}/?three=${V}&stream=0`);
await page.waitForFunction(() => /Ready|Could not/.test(document.getElementById('status').innerText), null, { timeout: 120000 });
await page.click('#btnSolo', { timeout: 90000 });
await page.evaluate(async () => { const M = await import('./main.js'); await M.loadLevel('scarygta'); }); await wait(5000);
const car = await page.evaluate(async () => { const G = await import('./levels/scarygta.js'); const v = G.debugVeh(); const c = v && v.v.cars.find(q => q[0] === 'sedan1') || v.v.cars[0]; return c ? { id: c[0], x: c[1], z: c[2] } : null; });
ok('there is a car to test', !!car, car);
if (car) {
    let got = null;
    for (const [dx, dz] of [[0, 3.5], [0, -3.5], [3.5, 0], [-3.5, 0]]) {
        await placeFacing(car.x + dx, car.z + dz, car.x, car.z); await wait(600);
        const h = await until(x => /car:/.test(x.id || ''), 2500);
        if (/car:/.test(h.id || '')) { got = h; break; }
    }
    if (process.env.SHOTDIR) await page.screenshot({ path: path.join(process.env.SHOTDIR, 'hint-car.png') });
    ok('walking up to a car shows what to do with it (smash the window, or touch the door)', !!got && /window|door|seat|handle/i.test(got.text), got);
    await placeFacing(car.x, car.z + 2.2, car.x, car.z); await wait(500);
    const drove = await page.evaluate(async (id) => { const G = await import('./levels/scarygta.js'); G.debugDismount(); return G.debugStartFree(id); }, car.id);
    await wait(1200);
    const hh = await until(x => x.state === 'drive', 4000);
    if (process.env.SHOTDIR) await page.screenshot({ path: path.join(process.env.SHOTDIR, 'hint-drive.png') });
    ok('while driving, the hint alternates controls and how to get out (grips on VR, X on keyboard, never B)', hh.state === 'drive' && /get out|gas|steer/i.test(hh.text) && !/\bB\b/.test(hh.text), { drove, hh });
}
ok('no page errors', errors.length === 0, errors);
console.log(fails ? fails + ' check(s) failed' : 'hints: all checks passed'); await browser.close(); server.close(); process.exit(fails ? 1 : 0);
