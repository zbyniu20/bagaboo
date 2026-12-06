// Test w przeglądarce: śnieg w salach w sezonie zimowym (core/snow.js): widoczny w lobby, ukryty w poziomie i po wyłączeniu przełącznikiem SETTINGS.snow. Poza sezonem (1 grudnia - 6 stycznia) test sprawdza tylko brak śniegu.
// Użycie:  cd tests && CHROMIUM_PATH=... node snow.mjs [SHOTDIR=katalog na zrzuty]      (wymaga npm ci; nie jest częścią testów szybkich ani smoke)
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
const W = await page.evaluate(async () => (await import('./core/winterlogic.js')).isWinter((await import('./core/economy.js')).dailyDate()));
const snow = () => page.evaluate(async () => { const E = await import('./core/engine.js'); const s = E.scene.getObjectByName('snow'); return s ? { visible: s.visible, n: s.geometry.attributes.position.count } : null; });
await page.evaluate(async () => { const M = await import('./main.js'); await M.loadLevel('lobby'); }); await wait(2500);
let a = await snow();
if (W) {
    ok('in season the lobby has one visible snow mesh with the count for the quality', a && a.visible && (a.n === 160 || a.n === 320), a);
    const y0 = await page.evaluate(async () => { const E = await import('./core/engine.js'); const s = E.scene.getObjectByName('snow'); return s.geometry.attributes.position.array.slice(0, 30).reduce((x, y, i) => i % 3 === 1 ? x + y : x, 0); }); await wait(1500);
    const y1 = await page.evaluate(async () => { const E = await import('./core/engine.js'); const s = E.scene.getObjectByName('snow'); return s.geometry.attributes.position.array.slice(0, 30).reduce((x, y, i) => i % 3 === 1 ? x + y : x, 0); });
    ok('the flakes move (fall) over time', Math.abs(y1 - y0) > 0.01, [y0, y1]);
    if (process.env.SHOTDIR) { await page.screenshot({ path: path.join(process.env.SHOTDIR, 'snow-lobby.png') }); }
    await page.evaluate(async () => { (await import('./core/settings.js')).SETTINGS.snow = false; }); await wait(600);
    a = await snow(); ok('switching Snow off hides it', a && a.visible === false, a);
    await page.evaluate(async () => { (await import('./core/settings.js')).SETTINGS.snow = true; }); await wait(600);
    a = await snow(); ok('switching it back on shows it again', a && a.visible === true, a);
    await page.evaluate(async () => { const M = await import('./main.js'); await M.loadLevel('hospital'); }); await wait(2500);
    a = await snow(); ok('inside a level (not a hall) there is no snow', !a || a.visible === false, a);
} else ok('out of season there is no snow in the lobby', !a || a.visible === false, a);
ok('no page errors', errors.length === 0, errors);
console.log(fails ? fails + ' check(s) failed' : 'snow: all checks passed'); await browser.close(); server.close(); process.exit(fails ? 1 : 0);
