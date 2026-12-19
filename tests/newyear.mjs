// Test w przeglądarce: sylwester w lobby (core/newyear.js): wystrój, zegar, odliczanie, pokaz fajerwerków po północy i brak wystroju poza oknem. Użycie: CHROMIUM_PATH=... [SHOTDIR=katalog] node newyear.mjs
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
let fails = 0; const ok = (name, cond, extra) => { if (cond) console.log('ok  ', name); else { fails++; console.log('FAIL', name, extra === undefined ? '' : JSON.stringify(extra)); } };
const open = async (q) => {
    const page = await ctx.newPage(), errs = []; page.on('pageerror', (e) => errs.push('PAGEERROR ' + e.message)); page.on('console', (m) => { if (m.type() === 'error' && !/peerjs|favicon|Failed to load resource/i.test(m.text())) errs.push('CONSOLE ' + m.text().slice(0, 200)); });
    await page.goto(`http://localhost:${port}/?three=${V}&${q}`);
    await page.waitForFunction(() => /Ready|Could not/.test(document.getElementById('status').innerText), null, { timeout: 120000 });
    await page.click('#btnSolo', { timeout: 90000 }); await page.waitForTimeout(2500);
    await page.evaluate(async () => { const t = await import('./core/tutorial.js'); if (t.skipTutorial) t.skipTutorial(); });
    return { page, errs };
};
const st = (page) => page.evaluate(async () => (await import('./core/newyear.js')).debugNewYear());
let { page, errs } = await open('nyt=2026-12-31T23:59:15');
let s = await st(page);
ok('31 December before midnight: the lobby has the New Year decor and the countdown clock, counting the last minute', s && s.decor >= 8 && s.clock && s.phase === 'count', s);
if (process.env.SHOTDIR) { await page.evaluate(async () => { const P = await import('./core/player.js'); P.setPlayerPosition(4, 1, 7.5); const D = await import('./core/desktop.js'); D.setDesktopFacing(-Math.PI / 2, 0.35); }); await page.waitForTimeout(1500); await page.screenshot({ path: path.join(process.env.SHOTDIR, 'newyear-clock.png') }); }
for (let i = 0; i < 80 && (await st(page)).phase !== 'show'; i++) await page.waitForTimeout(500);
for (let i = 0; i < 20; i++) { await page.waitForTimeout(500); s = await st(page); if (i >= 7 && s.fired >= 4) break; }   // fajerwerki w renderowaniu programowym startują wolniej: do 10 s
ok('after midnight the show starts: phase show and many fireworks fired', s.phase === 'show' && s.fired >= 4 && s.bursts >= 1, s);
if (process.env.SHOTDIR) { await page.evaluate(async () => { const D = await import('./core/desktop.js'); D.setDesktopFacing(0, 1.0); }); await page.waitForTimeout(1200); await page.screenshot({ path: path.join(process.env.SHOTDIR, 'newyear-fireworks.png') }); }
const calls = await page.evaluate(async () => { const E = await import('./core/engine.js'), R = E.renderer, sm = R.shadowMap.enabled; R.shadowMap.enabled = false; R.info.reset(); R.render(E.scene, E.camera); R.info.reset(); R.render(E.scene, E.camera); const n = R.info.render.calls; R.shadowMap.enabled = sm; return n; });
ok('the lobby with the decor and fireworks stays within the 260 draw budget', calls <= 260, calls);
await page.evaluate(async () => { const M = await import('./main.js'); await M.loadLevel('levels'); }); await page.waitForTimeout(1500);
ok('leaving the lobby removes everything', (await st(page)) === null);
ok('no page errors (show)', errs.length === 0, errs);
await page.close();
({ page, errs } = await open('nyt=2026-12-20T12:00:00'));
ok('outside the window (20 December) there is no New Year decor in the lobby', (await st(page)) === null);
ok('no page errors (outside)', errs.length === 0, errs);
await browser.close(); server.close();
console.log(fails ? 'newyear: FAILED ' + fails : 'newyear: all checks passed'); process.exit(fails ? 1 : 0);
