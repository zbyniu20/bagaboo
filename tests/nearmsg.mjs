// Test w przeglądarce: Scary GTA: wiadomość "jesteś blisko" na telefonie (nearTick, api.msg). Użycie: CHROMIUM_PATH=... node nearmsg.mjs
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
const near = await ev(async () => {
    const G = await import('./levels/scarygta.js'), S0 = await import('./core/gtasecrets.js'), pts = S0.nearPoints(), d = pts.find(q => q.id === 'egg:duck');
    const far = G.debugNear(5000, 5000, 100);
    const hit = G.debugNear(d.x + 5, d.z, 100);
    const again = G.debugNear(d.x, d.z, 400);
    return { far: far.msg, hit: hit.msg && hit.msg.id, shown: hit.shown, again: again.msg, points: hit.points };
});
ok('far away nothing happens, near the radio tower the phone gets one message about the golden duck', near.far === null && near.hit === 'egg:duck' && /^Something is close! /.test(near.shown || '') && (near.again === null || near.again.id !== 'egg:duck') && near.points > 30, near);
// prawdziwa pętla: ustaw gracza przy innym punkcie i poczekaj na nearTick (co 0,5 s), potem odczytaj wiadomość z api telefonu (przez debug)
const live = await ev(async () => {
    const G = await import('./levels/scarygta.js'), S0 = await import('./core/gtasecrets.js'), P = await import('./core/player.js'), pts = S0.nearPoints(), p = pts.find(q => q.id === 'egg:kraken');
    P.setPlayerPosition(p.x, 1.2, p.z); await new Promise(r => setTimeout(r, 2500));
    const r = G.debugNear(p.x + 300, p.z, 1e6); return { told: r.told, shown: r.shown };
});
ok('the live loop tells about a point once (kraken is remembered as told by nearTick, not only by the test hook)', live.told.includes('egg:kraken'), live);
ok('no page or console errors', errors.length === 0, errors.slice(0, 3));
await browser.close(); server.close();
if (fails) { console.log(fails + ' check(s) failed'); process.exit(1); } console.log('ok   nearmsg');
