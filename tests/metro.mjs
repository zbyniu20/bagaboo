// Test w przeglądarce: Flooded Metro (poziom metro): start gry, woda i słuch Konduktora (chlapanie kontra ciche brodzenie), bezpieczniki otwierają zaporę, złapanie, budżet rysowania. Użycie: CHROMIUM_PATH=... node metro.mjs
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
await page.waitForTimeout(1500);
let fails = 0; const ok = (name, cond, extra) => { if (cond) console.log('ok  ', name); else { fails++; console.log('FAIL', name, extra === undefined ? '' : JSON.stringify(extra)); } };
await page.evaluate(async () => { const M = await import('./main.js'); await M.loadLevel('metro'); });
await page.waitForTimeout(3000);
const ev = (fn, arg) => page.evaluate(fn, arg);
await ev(async () => {
    const M = await import('./levels/metro.js'), PL = await import('./core/player.js');
    window.__M = M;
    window.__bot = (x, y, z, mode) => { const S = M.testState(), c = S.bots[0]; c.pos.set(x, y, z); c.path = []; c.mode = mode || 'patrol'; c.wait = 999; c.noticeT = 0; c.lostT = 0; c.huntT = 0; c.node = c.last = 0; };
    window.__go = (x, y, z) => PL.setPlayerPosition(x, y, z);
    window.__wait = (cond, ms) => new Promise((res) => { const t0 = performance.now(); const poll = () => { if (cond() || performance.now() - t0 > ms) res(cond()); else setTimeout(poll, 100); }; poll(); });
    const S = M.testState(); S.introT = 0.05;
});
await page.waitForTimeout(1500);
const base = await ev(async () => { const S = window.__M.testState(); const E = await import('./core/engine.js'); E.renderer.render(E.scene, E.camera); return { phase: S.phase, bots: S.bots.length, gate: E.L.obstacles.includes(S.gateOb), calls: E.renderer.info.render.calls, water: !!S.water }; });
ok('the metro starts in play with one Conductor, a closed gate and a water surface', base.phase === 'play' && base.bots === 1 && base.gate === true && base.water === true, base);
ok('the draw-call budget of one view at the start stays under 260', base.calls > 0 && base.calls < 260, base);

// Woda: bot na peronie 10 m, gracz w wodzie biegnie (chlapie): bot idzie sprawdzić; ten sam gracz stoi w wodzie: bot nic nie słyszy
const splash = await ev(async () => {
    const S = window.__M.testState(); const out = {}; window.__M.debugSpeed(0.2);
    window.__go(0, -0.5, 0); window.__bot(10, 0, -7.8, 'patrol'); S.bots[0].wait = 999;
    await new Promise(r => setTimeout(r, 1500)); out.still = S.bots[0].mode;   // gracz stoi w wodzie: bot nie reaguje
    window.__M.debugSpeed(2.5); for (let i = 0; i < 25; i++) { await new Promise(r => setTimeout(r, 100)); if (S.bots[0].mode === 'investigate' || S.bots[0].mode === 'chase') break; } window.__M.debugSpeed(undefined);
    out.moving = S.bots[0].mode; out.wet = S.wet; return out;
});
ok('standing still in the water makes no noise, wading fast within 15 m does', splash.still === 'patrol' && (splash.moving === 'investigate' || splash.moving === 'chase') && splash.wet === true, splash);

// Bezpieczniki: trzy sztuki otwierają zaporę, punkt kontrolny zapisuje się
await ev(async () => { const S = window.__M.testState(); S.caughtT = -1; window.__bot(-30, 0, 9, 'patrol'); });
const fuses = await ev(async () => {
    const E = await import('./core/engine.js'), ML = await import('./core/metrologic.js'), S = window.__M.testState(); const out = [];
    for (let i = 0; i < 3; i++) { S.caughtT = -1; window.__bot(-30, 0, 9, 'patrol'); const f = ML.FUSES[i]; window.__go(f.x, f.y + 0.6, f.z); await window.__wait(() => S.got[i], 8000); out.push(S.fuses); }
    return { counts: out, gateOpen: !E.L.obstacles.includes(S.gateOb), gateVisible: S.gate.visible, cp: S.cp };
});
ok('three fuses are counted, the gate opens and the last wagon is a checkpoint', fuses.counts.join() === '1,2,3' && fuses.gateOpen === true && fuses.gateVisible === false && fuses.cp === 2, fuses);

// Złapanie: potwór na graczu
const hit = await ev(async () => { const S = window.__M.testState(); S.caughtT = -1; window.__go(-10, 1.0, 7.8); window.__bot(-10, 0, 7.4, 'chase'); await window.__wait(() => S.caughtT >= 0, 4000); return { caught: S.caughtT >= 0 }; });
ok('a Conductor on top of the player catches them', hit.caught === true, hit);
ok('no page errors', errors.length === 0, errors);
console.log(fails ? 'FAILED: ' + fails : 'metro: all checks passed'); await browser.close(); server.close(); process.exit(fails ? 1 : 0);
