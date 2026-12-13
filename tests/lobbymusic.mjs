// Test w przeglądarce: muzyka lobby (core/music.js). W lobby gra zapętlony assets/music/lobby.mp3, w innym poziomie milknie, po powrocie gra dalej
// Użycie: cd tests && CHROMIUM_PATH=... node lobbymusic.mjs
import { chromium } from 'playwright';
import fs from 'fs';
import path from 'path';
import http from 'http';
import { fileURLToPath } from 'url';

const HERE = path.dirname(fileURLToPath(import.meta.url)), ROOT = path.resolve(HERE, '..'), DEPS = path.join(HERE, 'node_modules'), PORT = +process.env.PORT || 8781;
const MIME = { '.js': 'text/javascript', '.html': 'text/html', '.png': 'image/png', '.webp': 'image/webp', '.json': 'application/json', '.mp3': 'audio/mpeg' };
const server = http.createServer((req, res) => {
    let u = decodeURIComponent(req.url.split('?')[0]); if (u === '/') u = '/index.html';
    const f = path.join(ROOT, u);
    if (f.startsWith(ROOT) && fs.existsSync(f) && fs.statSync(f).isFile()) { res.writeHead(200, { 'content-type': MIME[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(res); }
    else { res.writeHead(404); res.end(); }
}).listen(PORT);
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined, args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] });
const ctx = await browser.newContext({ viewport: { width: 800, height: 600 } });
await ctx.route(/unpkg\.com/, (route) => {
    const u = route.request().url(); let f = null; const tm = u.split('?')[0].match(/three@[\d.]+\/(.*)$/);
    if (tm) f = DEPS + '/three/' + tm[1]; else if (u.includes('cannon-es')) f = DEPS + '/cannon-es/dist/cannon-es.js'; else if (u.includes('peerjs')) f = DEPS + '/peerjs/dist/peerjs.min.js';
    if (f && fs.existsSync(f)) route.fulfill({ status: 200, contentType: 'text/javascript', body: fs.readFileSync(f) }); else route.fulfill({ status: 404, body: '' });
});
const page = await ctx.newPage(); const errs = []; page.on('pageerror', (e) => errs.push(e.message));
await page.addInitScript(() => { const A = window.Audio; window.__aud = []; window.Audio = function () { const a = new A(); window.__aud.push(a); return a; }; });
await page.goto('http://localhost:' + PORT + '/?presence=0', { waitUntil: 'load' });
await page.waitForFunction(() => /Ready|Could not/.test(document.getElementById('status').innerText), null, { timeout: 120000 });
let bad = 0; const ok = (n, c) => { console.log((c ? 'ok   ' : 'FAIL ') + n); if (!c) bad++; };
const st = () => page.evaluate(() => { const a = window.__aud.find((x) => /lobby\.mp3/.test(x.src)); return a ? { loop: a.loop, paused: a.paused, vol: a.volume, err: !!a.error, t: a.currentTime, dur: a.duration } : null; });
await page.evaluate(async () => { const M = await import('./main.js'); await M.loadLevel('lobby'); });
await page.waitForTimeout(2500);
let s = await st();
ok('utwór lobby został utworzony i zapętlony', !!s && s.loop === true);
ok('plik się wczytał bez błędu', !!s && !s.err && s.dur > 100);
ok('w lobby utwór gra', !!s && !s.paused && s.t > 0.5);
ok('głośność wynika z suwaka Music', !!s && s.vol > 0 && s.vol <= 1);
await page.evaluate(async () => { const M = await import('./main.js'); await M.loadLevel('hospital'); });
await page.waitForTimeout(800);
s = await st(); ok('w innym poziomie utwór jest zatrzymany', !!s && s.paused);
await page.evaluate(async () => { const M = await import('./main.js'); await M.loadLevel('lobby'); });
await page.waitForTimeout(1500);
s = await st(); ok('po powrocie do lobby gra znowu', !!s && !s.paused);
await page.evaluate(() => { const a = window.__aud.find((x) => /lobby\.mp3/.test(x.src)); a.currentTime = a.duration - 0.3; });
await page.waitForTimeout(1500);
s = await st(); ok('po końcu pliku zaczyna od początku (pętla)', !!s && !s.paused && s.t < 5);
// Dream Core: własny utwór w pętli, tak samo głośny jak w lobby; lobby w tym czasie milknie
const dst = () => page.evaluate(() => { const a = window.__aud.find((x) => /dreamcore\.mp3/.test(x.src)), l = window.__aud.find((x) => /lobby\.mp3/.test(x.src)); return a ? { loop: a.loop, paused: a.paused, vol: a.volume, err: !!a.error, dur: a.duration, lobbyPaused: l.paused } : null; });
const lobbyVol = (await st()).vol;
await page.evaluate(async () => { const M = await import('./main.js'); await M.loadLevel('dreamcore'); });
await page.waitForTimeout(2500);
let d = await dst();
ok('Dream Core: utwór w pętli, wczytany i gra', !!d && d.loop && !d.err && d.dur > 10 && !d.paused);
ok('Dream Core: głośność jak w lobby, a lobby milknie', !!d && Math.abs(d.vol - lobbyVol) < 1e-6 && d.lobbyPaused);
await page.evaluate(async () => { const M = await import('./main.js'); await M.loadLevel('lobby'); });
await page.waitForTimeout(1200);
d = await dst(); ok('po wyjściu z Dream Core jego utwór milknie', !!d && d.paused);
ok('brak błędów strony', errs.length === 0);
if (errs.length) console.log(errs.join('\n'));
await browser.close(); server.close(); process.exit(bad ? 1 : 0);
