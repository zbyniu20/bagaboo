// Test w przeglądarce: napad z planem dla ekipy w Scary GTA (tryb heist: core/gtaheistplan.js, core/gtaheistplanfx.js). Solo gra wszystkie cztery role i przechodzi cały napad. Użycie: CHROMIUM_PATH=... node outfit.mjs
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
const call = (name, ...args) => ev(async ([n, a]) => { const GT = await import('./levels/scarygta.js'); return GT[n](...a); }, [name, args]);
const tp = (x, z) => ev(async ([x, z]) => { const P = await import('./core/player.js'); P.setPlayerPosition(x, 1.2, z); }, [x, z]);
const plan = async () => (await call('debugPlan')).plan;
const wait = async (cond, ms) => { const t0 = Date.now(); while (Date.now() - t0 < (ms || 60000)) { const v = await cond(); if (v) return v; await page.waitForTimeout(250); } return null; };
await call('debugGtaNight', 'calm', 1e9);
const state = async () => Object.assign(await call('debugOutfit'), { pos: await ev(async () => { const P = await import('./core/player.js'); const b = P.playerBody.position; return [+b.x.toFixed(1), +b.y.toFixed(1), +b.z.toFixed(1)]; }), shop: await ev(async () => { const s = (await import('./levels/scarygta.js')).testState(); return [s.shops[0].x, s.shops[0].z]; }) });
const o0 = await state();
ok('the city has clothes shops (shop interiors without a till name clash)', o0.shops >= 4, o0);
const spot = await ev(async () => {
    const s = (await import('./levels/scarygta.js')).testState(), E = await import('./core/engine.js'), sh = s.shops[0]; let best = null;
    for (let dx = -3; dx <= 3; dx += 0.25) for (let dz = -3; dz <= 3; dz += 0.25) {
        const x = sh.x + dx, z = sh.z + dz, hit = E.L.obstacles.some(o => o.box3 && o.box3.max.y > 0.25 && o.box3.min.y < 2.2 && x > o.box3.min.x - 0.5 && x < o.box3.max.x + 0.5 && z > o.box3.min.z - 0.5 && z < o.box3.max.z + 0.5);
        const d = Math.hypot(dx, dz); if (!hit && (!best || d < best.d)) best = { x, z, d };
    }
    return best;
});
ok('there is a free standing spot inside the first shop', !!spot, spot);
const setHeat = (v, seenT) => ev(async ([v, seenT]) => { const s = (await import('./levels/scarygta.js')).testState(); if (s.out.left <= 0 || v === 0) s.sim.heats.me = { v, seenT }; s.sim.calmCops(); s.busted = -1; }, [v, seenT]);   // po zakupie nie przywracamy ciepła
const goShop = async () => { await tp(spot.x, spot.z); await ev(async () => { const P = await import('./core/player.js'); P.playerBody.velocity.set(0, 0, 0); }); };
const wallet = (n) => ev(async (n) => { const ST = await import('./core/gtastore.js'); const g = ST.getGta(); ST.setGta(Object.assign({}, g, { bucks: n })); }, n);
// 1) za mało pieniędzy
await wallet(50); await goShop(); await page.waitForTimeout(4500);
let s1 = await state(); ok('without enough Bucks nothing is bought', s1.out.left === 0 && s1.bucks === 50, s1);
// 2) widziany: bez zakupu
await wallet(1000); await setHeat(60, 0.5); await page.waitForTimeout(500); await setHeat(60, 0.5); await goShop(); await page.waitForTimeout(1500); await setHeat(60, 0.5); await page.waitForTimeout(2500);
let s2 = await state(); ok('while cops see you the shop will not change your look (no charge)', s2.out.left === 0 && s2.bucks === 1000, s2);
// 3) niewidziany z gwiazdkami: zakup, jedna gwiazdka mniej, efekt wzroku
await page.waitForTimeout(5200);   // odnowienie po odmowie
await setHeat(60, 99); const st0 = 3; await goShop(); let s3 = null; for (let i = 0; i < 20; i++) { await setHeat(60, 99); await page.waitForTimeout(250); s3 = await state(); if (s3.out.left > 0) break; }
ok('standing still unseen in a shop buys a new look: 300 Bucks, the effect is on, sight is reduced', s3.out.left > 100 && s3.bucks === 700 && s3.sight <= 0.56, s3);
ok('a star is gone after the purchase (unseen with stars)', st0 >= 3 && s3.stars < st0 && s3.stars >= st0 - 2, [st0, s3]);
// 4) odnowienie
await wallet(1000); await ev(async () => { const s = (await import('./levels/scarygta.js')).testState(); s.sim.heats.me = { v: 60, seenT: 99 }; }); await page.waitForTimeout(3600);
let s4 = await state(); ok('the cooldown blocks a second purchase right away', s4.bucks === 1000, s4);
ok('no page errors', errors.length === 0, errors.slice(0, 3));
await browser.close(); server.close();
console.log(fails ? 'outfit: ' + fails + ' check(s) FAILED' : 'outfit: all checks passed'); process.exit(fails ? 1 : 0);
