// Test w przeglądarce: listy gończe i łowca nagród Scary GTA (core/gtabounty.js, hunter w core/gtamonsters.js). Użycie: CHROMIUM_PATH=... node bounty.mjs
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
const state = () => ev(async () => (await import('./levels/scarygta.js')).debugBounty());
const mon = () => ev(async () => (await import('./levels/scarygta.js')).debugMon());
const wait = async (cond, ms) => { const t0 = Date.now(); while (Date.now() - t0 < (ms || 60000)) { const v = await cond(); if (v) return v; await page.waitForTimeout(200); } return null; };
const me = () => ev(async () => { const { camera } = await import('./core/engine.js'); const v = camera.getWorldPosition(new (camera.position.constructor)()); return { x: v.x, z: v.z }; });
await ev(async () => { (await import('./levels/scarygta.js')).debugGtaNight('calm', 1e9); });
// 1) nagroda poniżej progu nie wypuszcza łowcy
await ev(async () => (await import('./levels/scarygta.js')).debugBounty('me', 1000));
await page.waitForTimeout(2500);
ok('below the hunt threshold no hunter comes out', !(await mon()).list.some(m => m.id === 'hunter'), await state());
// 2) powyżej progu łowca wychodzi i idzie do gracza
await ev(async () => (await import('./levels/scarygta.js')).debugBounty('me', 2600));
const h1 = await wait(async () => (await mon()).list.find(m => m.id === 'hunter'), 90000);
ok('a bounty of 2600 sends a bounty hunter', !!h1, await state());
if (h1) {
    const p0 = await me(), d0 = Math.hypot(h1.x - p0.x, h1.z - p0.z);
    await ev(async () => (await import('./levels/scarygta.js')).debugBounty('me', 2600));   // nagroda bez gwiazdek by opadała: podtrzymujemy ją
    await page.waitForTimeout(6000);
    const h2 = (await mon()).list.find(m => m.id === 'hunter'), p1 = await me();
    ok('the hunter spawns 45-70 m away and closes in on the player', d0 > 40 && d0 < 80 && h2 && Math.hypot(h2.x - p1.x, h2.z - p1.z) < d0 - 3, { d0, d1: h2 && Math.hypot(h2.x - p1.x, h2.z - p1.z) });
}
// 3) gdy nagroda spadnie poniżej GIVE_UP, łowca traci trop po ok. 10 s
await ev(async () => (await import('./levels/scarygta.js')).debugBounty('me', 0));
const gone = await wait(async () => !(await mon()).list.some(m => m.id === 'hunter'), 40000);
ok('the hunter gives up when the bounty is gone', !!gone, await mon());
// 4) wypłata: lokalna, raz na parę, z dobowym limitem
const bucks0 = await ev(async () => (await import('./levels/scarygta.js')).debugGun().bucks ?? null);
await ev(async () => { const G = await import('./levels/scarygta.js'); G.debugBountyPay(2000, 'Bob'); });
const g1 = await ev(async () => { const S = await import('./core/gtastore.js'); return S.getGta().bounty; });
ok('collecting a bounty is recorded in the daily counter', g1.earned === 2000 && /^\d{4}-\d{2}-\d{2}$/.test(g1.date), g1);
await ev(async () => { const G = await import('./levels/scarygta.js'); G.debugBountyPay(2000, 'Bob'); });
const g2 = await ev(async () => { const S = await import('./core/gtastore.js'); return S.getGta().bounty; });
ok('the same target does not pay twice in a row', g2.earned === 2000, g2);
for (const n of ['A', 'B', 'C', 'D', 'E', 'F']) await ev(async (nm) => { const G = await import('./levels/scarygta.js'); G.debugBountyPay(6000, nm); }, n);
const g3 = await ev(async () => { const S = await import('./core/gtastore.js'); return S.getGta().bounty; });
ok('the daily cap limits the total', g3.earned === 10000, g3);
ok('no page errors', errors.length === 0, errors.slice(0, 3));
await browser.close(); server.close();
console.log(fails ? 'bounty: ' + fails + ' check(s) FAILED' : 'bounty: all checks passed'); process.exit(fails ? 1 : 0);
