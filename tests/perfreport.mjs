// Raport wydajności na komputerze: ładuje grę z ?perf=1, przechodzi przez poziomy i wypisuje FPS, p95, zacięcia i wywołania rysowania (ta sama sonda co ?perf=tour na Quest).
// Użycie: cd tests && CHROMIUM_PATH=... node perfreport.mjs [poziomy po przecinku] [sekundy na poziom, domyślnie 8]; wynik JSON ląduje w OUT=plik (opcjonalnie).
// UWAGA: render programowy (SwiftShader) jest wielokrotnie wolniejszy niż GPU, więc FPS z kontenera NIE jest miarą Quest: liczą się wywołania rysowania i trójkąty. FPS z Quest daje ?perf=tour.
import { chromium } from 'playwright';
import fs from 'fs';
import path from 'path';
import http from 'http';
import { fileURLToPath } from 'url';

const HERE = path.dirname(fileURLToPath(import.meta.url)), ROOT = path.resolve(HERE, '..'), PORT = +process.env.PORT || 8777;
const LEVELS = (process.argv[2] || 'lobby,hospital,maze,scarygta,metro').split(','), SECS = +process.argv[3] || 8;
const MIME = { '.js': 'text/javascript', '.html': 'text/html', '.png': 'image/png', '.webp': 'image/webp', '.json': 'application/json', '.glb': 'model/gltf-binary' };
const server = http.createServer((req, res) => {
    let u = decodeURIComponent(req.url.split('?')[0]); if (u === '/') u = '/index.html';
    const f = path.join(ROOT, u);
    if (f.startsWith(ROOT) && fs.existsSync(f) && fs.statSync(f).isFile()) { res.writeHead(200, { 'content-type': MIME[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(res); }
    else { res.writeHead(404); res.end(); }
}).listen(PORT);
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined, args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] });
const DEPS = path.join(HERE, 'node_modules'), ctx = await browser.newContext({ viewport: { width: 800, height: 600 } });
await ctx.addInitScript(() => { try { localStorage.setItem('bagaboo_settings', JSON.stringify({ ver: 3, quality: 'medium' })); } catch (e) { /* storage */ } });
await ctx.route(/unpkg\.com/, (route) => {   // zależności z lokalnego node_modules (kontener nie ma dostępu do CDN), tak jak w smoke.mjs
    const u = route.request().url(); let f = null; const tm = u.split('?')[0].match(/three@[\d.]+\/(.*)$/);
    if (tm) f = DEPS + '/three/' + tm[1]; else if (u.includes('cannon-es')) f = DEPS + '/cannon-es/dist/cannon-es.js'; else if (u.includes('peerjs')) f = DEPS + '/peerjs/dist/peerjs.min.js';
    if (f && fs.existsSync(f)) route.fulfill({ status: 200, contentType: 'text/javascript', body: fs.readFileSync(f) }); else route.fulfill({ status: 404, body: '' });
});
const page = await ctx.newPage();
page.on('pageerror', (e) => console.log('pageerror', e.message));
await page.goto('http://localhost:' + PORT + '/?perf=1&presence=0&warn=0', { waitUntil: 'load' });
await page.waitForFunction(() => window.BAGABOO_DEBUG && window.BAGABOO_DEBUG.perf, null, { timeout: 60000 });
for (const id of LEVELS) {
    await page.evaluate((i) => window.BAGABOO_DEBUG.loadLevel(i), id).catch((e) => console.log('load failed', id, e.message));
    await page.waitForTimeout(3000);   // ustalanie: kompilacja shaderów, strumieniowanie
    await page.evaluate(() => { const p = window.BAGABOO_DEBUG.perf(); return p; });
    // czyszczenie próbek z fazy ustalania: sonda zbiera od wejścia, więc liczymy od razu po odczekaniu
    await page.waitForTimeout(SECS * 1000);
}
const out = await page.evaluate(() => window.BAGABOO_DEBUG.perf());
console.log(out.report);
if (process.env.OUT) fs.writeFileSync(process.env.OUT, JSON.stringify(out.summary, null, 2));
await browser.close(); server.close();
