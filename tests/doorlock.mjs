// Test w przeglądarce: blokada drzwi powrotnych (jak ponowne wsiadanie do auta w GTA): po wejściu na poziom drzwi z powrotem nie działają przez 5 s
// i dopóki gracz z nich nie wyjdzie (start w sali Levels tuż przy drzwiach LOBBY nie cofa do lobby). Użycie: CHROMIUM_PATH=... node doorlock.mjs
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
const page = await ctx.newPage(), errs = []; page.on('pageerror', (e) => errs.push('PAGEERROR ' + e.message)); page.on('console', (m) => { if (m.type() === 'error' && !/peerjs|favicon|Failed to load resource/i.test(m.text())) errs.push('CONSOLE ' + m.text().slice(0, 200)); });
await page.goto(`http://localhost:${port}/?three=${V}`);
await page.waitForFunction(() => /Ready|Could not/.test(document.getElementById('status').innerText), null, { timeout: 120000 });
await page.click('#btnSolo', { timeout: 90000 }); await page.waitForTimeout(1500);
await page.evaluate(async () => { const t = await import('./core/tutorial.js'); if (t.skipTutorial) t.skipTutorial(); });
const ev = (fn, arg) => page.evaluate(fn, arg);
const lvl = () => ev(async () => (await import('./core/engine.js')).L.levelId);
const until = async (f, ms) => { for (let i = 0; i < ms / 100; i++) { if (await f()) return true; await page.waitForTimeout(100); } return false; };
const door = (target) => ev(async (target) => { const E = await import('./core/engine.js'), q = E.L.portals.find(o => o.target === target); if (!q) return null; const c = q.box3.getCenter(new E.THREE.Vector3()); return [c.x, q.box3.min.y + 1.0, c.z]; }, target);
const put = (p) => ev(async (p) => { (await import('./core/player.js')).setPlayerPosition(p[0], p[1], p[2]); }, p);
const clk = () => ev(() => performance.now() / 1000);
await ev(async () => { const M = await import('./main.js'); await M.loadLevel('lobby'); });
// 1. Sala Levels ze startem w strefie drzwi LOBBY (jak dawniej przy starcie przesuniętym w grze wieloosobowej)
await ev(async () => { const M = await import('./main.js'); await M.loadLevel('levels', [0, 1.0, 6.5]); });
const t0 = await clk(); let d = await door('lobby');
ok('levels: you start inside the LOBBY door zone', d && Math.abs(d[2] - 6.5) < 0.6, d);
await page.waitForTimeout(2500); ok('levels: the LOBBY door does not send you back right after arrival', (await lvl()) === 'levels', await lvl());
while ((await clk()) - t0 < 6.5) await page.waitForTimeout(250);
ok('levels: after 5 s, still standing in the door, you stay (step out first)', (await lvl()) === 'levels', await lvl());
await put([0, 1.0, 3.5]); await page.waitForTimeout(600); await put(d);
ok('levels: step out and back in: the LOBBY door works', await until(async () => (await lvl()) === 'lobby', 20000), await lvl());
// 2. Lobby: drzwi LEVELS (z powrotem) zablokowane przez 5 s, potem działają; inne drzwi działają od razu
await until(async () => !!(await door('levels')), 20000); await page.waitForTimeout(500);
d = await door('levels'); const t1 = await clk(); await put([d[0], d[1], d[2] - 2.5]); await page.waitForTimeout(400); await put(d);
await page.waitForTimeout(1500); ok('lobby: the LEVELS door is locked for a moment after you came back', (await lvl()) === 'lobby', await lvl());
while ((await clk()) - t1 < 6) await page.waitForTimeout(250);
await put([d[0], d[1], d[2] - 2.5]); await page.waitForTimeout(400); await put(d);
ok('lobby: after 5 s the LEVELS door works again', await until(async () => (await lvl()) === 'levels', 20000), await lvl());
await until(async () => !!(await door('lobby')), 20000); await page.waitForTimeout(300);
await ev(async () => { const M = await import('./main.js'); await M.loadLevel('lobby'); });
await until(async () => !!(await door('wardrobe')), 20000); await put(await door('wardrobe'));
ok('lobby: a door that is not the way back works at once', await until(async () => (await lvl()) === 'wardrobe', 20000), await lvl());
// 3. Tryb z Games prosto z lobby (jak gość idący za hostem): start tuż przy drzwiach GAMES, które nie są drogą powrotną, też chwilę nie działają
await ev(async () => { const M = await import('./main.js'); await M.loadLevel('lobby'); await M.loadLevel('hideseek'); });
const t2 = await clk(); d = await door('games'); await put(d);
await page.waitForTimeout(1500); ok('mode entered from the lobby: the GAMES door next to the start is locked for a moment', (await lvl()) === 'hideseek', await lvl());
while ((await clk()) - t2 < 6) await page.waitForTimeout(250);
await put([d[0], d[1], d[2] - 3]); await page.waitForTimeout(400); await put(d);
ok('mode: after 5 s and a step away the GAMES door works', await until(async () => (await lvl()) === 'games', 20000), await lvl());
ok('no page errors', errs.length === 0, errs.slice(0, 5));
await browser.close(); server.close();
console.log(fails ? 'doorlock: FAILED ' + fails : 'doorlock: all checks passed'); process.exit(fails ? 1 : 0);
