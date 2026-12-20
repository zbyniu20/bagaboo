// Test w przeglądarce: złapanie w Become the Monster (jedna ręka = żyje, dwie ręce albo głowa = odpada, ochrona po przeżyciu). Użycie: CHROMIUM_PATH=... node catch.mjs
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
await page.evaluate(async () => { const M = await import('./main.js'); await M.loadLevel('monster'); await import('./core/tutorial.js').then(t => t.skipTutorial && t.skipTutorial()); });
await page.waitForTimeout(2500);
const fresh = () => page.evaluate(async () => { const M = await import('./levels/monster.js'); return M.debugPlay(100, 40); });   // bot daleko: sami wymuszamy złapania
const hit = (id, pick) => page.evaluate(async ([id, pick]) => { const M = await import('./levels/monster.js'); return M.debugCatch(id, pick); }, [id, pick]);
await fresh(); let r = await hit('me', 1);
ok('the first torn hand (left) leaves the player alive and with the code of that hand', r.dm === 1 && r.caught === false, r);
ok('a surviving player gets protection time', r.grace === true, r);
await page.waitForTimeout(900);
r = await page.evaluate(async () => (await import('./levels/monster.js')).debugCatch('me', 2));
ok('a second grab (the other hand) kills: both hands gone, the player is out', r.dm === 3 && r.caught === true, r);
await fresh(); r = await hit('me', 2); ok('a right hand alone is survivable too', r.dm === 2 && r.caught === false, r);
r = await hit('me', 2); ok('losing the same hand again takes the other one and kills', r.dm === 3 && r.caught === true, r);
await fresh(); r = await hit('me', 3); ok('both hands at once kill', r.dm === 3 && r.caught === true, r);
await fresh(); r = await hit('me', 4); ok('the head kills', r.dm === 4 && r.caught === true, r);
await fresh(); r = await hit('me', 1);
for (let i = 0; i < 60 && !(await page.evaluate(async () => { const P = await import('./core/player.js'); return P.hands.L.visible === false; })); i++) await page.waitForTimeout(250);   /* animacja liczy klatki, w headless jest ich mało */
const hands = await page.evaluate(async () => { const P = await import('./core/player.js'); return [P.hands.L.visible, P.hands.R.visible]; });
ok('after one torn hand only that hand is hidden and the player keeps the other', hands[0] === false && hands[1] === true, hands);
await page.evaluate(async () => (await import('./levels/monster.js')).debugCatch('me', 2));
for (let i = 0; i < 60 && !(await page.evaluate(async () => { const P = await import('./core/player.js'); return P.hands.R.visible === false; })); i++) await page.waitForTimeout(250);   /* animacja liczy klatki, w headless jest ich mało */
const hands2 = await page.evaluate(async () => { const P = await import('./core/player.js'); return [P.hands.L.visible, P.hands.R.visible]; });
ok('the second tear is animated too and then both hands are gone', hands2[0] === false && hands2[1] === false, hands2);
// Chwyt, rzut i urywanie: udawany gracz-potwór m1 (jego stan wpisany w N.playersState); host (tu gracz solo) liczy wszystko z jego dłoni i zacisku
const mon = (h1, g1, h2, g2) => page.evaluate(async ([h1, g1, h2, g2]) => { const N = await import('./core/network.js'), q = [0, 0, 0, 1]; N.playersState.m1 = { lvl: 'monster', profile: { name: 'M' }, head: { p: [h1[0], h1[1] + 0.4, h1[2] + 0.7], q }, h1: { p: h1, q, g: g1 }, h2: { p: h2, q, g: g2 } }; }, [h1, g1, h2, g2]);
const cam = () => page.evaluate(async () => { const E = await import('./core/engine.js'), v = new E.THREE.Vector3(); E.camera.getWorldPosition(v); return v.toArray(); });
const gs = () => page.evaluate(async () => (await import('./levels/monster.js')).debugGrabState());
const until = async (f, ms) => { for (let i = 0; i < ms / 100; i++) { if (await f()) return true; await page.waitForTimeout(100); } return false; };
const near = (a, b, d) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) < d;
await page.evaluate(async () => (await import('./levels/monster.js')).debugGrab('m1'));
let c = await cam(); const far = [c[0] + 6, c[1], c[2]];
await mon(c, 1, far, 0.2); await until(async () => (await gs()).carried, 4000); let g = await gs();
ok('grab: a monster squeezing its hand at your head holds you (host state) and you are carried', g.grab && g.grab.id === 'me' && g.grab.hand === 0 && g.carried && g.dm === 0 && !g.caught, g);
const to = [c[0] + 2, c[1] + 1, c[2]]; await mon(to, 1, far, 0.2);
await until(async () => near(await cam(), [to[0], to[1] - 0.15, to[2]], 0.3), 5000); c = await cam();
ok('grab: you hang in its hand and move with it', near(c, [to[0], to[1] - 0.15, to[2]], 0.3), { c, to });
const thr = await page.evaluate(async (s) => {
    const N = await import('./core/network.js'), P = await import('./core/player.js'), M = await import('./levels/monster.js'), st = N.playersState.m1, t0 = performance.now();
    await new Promise(r => { const f = () => { const t = (performance.now() - t0) / 1000; st.h1.p = [s[0] + 5 * t, s[1], s[2]]; if (t < 0.5) requestAnimationFrame(f); else r(); }; f(); });
    st.h1.g = 0; let out = null; await new Promise(r => { const f = () => { const g = M.debugGrabState(); if (!g.grab || performance.now() - t0 > 3000) { out = { gs: g, v: P.playerBody.velocity.toArray() }; r(); } else requestAnimationFrame(f); }; f(); });
    return out;
}, to);
ok('throw: opening the hand throws you forward and up with its speed and nobody holds you any more', !thr.gs.grab && thr.gs.tw && thr.gs.tw[1] > 2 && thr.gs.tw[2] > 0 && thr.v[0] > 1 && !thr.gs.hold, thr);
c = await cam(); await mon(c, 1, far, 0.2); await page.waitForTimeout(600);
ok('throw: a thrown player is protected for a moment and cannot be grabbed again at once', !(await gs()).grab, await gs());
await page.waitForTimeout(3200); c = await cam(); await mon(c, 1, far, 0.2); await until(async () => (await gs()).carried, 4000);
const lh = await page.evaluate(async () => { const P = await import('./core/player.js'), E = await import('./core/engine.js'), v = new E.THREE.Vector3(); P.hands.L.getWorldPosition(v); return v.toArray(); });
c = await cam(); await mon(c, 1, lh, 1); await until(async () => ((await gs()).grab || {}).pinch, 3000); const pin = ((await gs()).grab || {}).pinch;
const away = (p, from, d) => { const l = Math.hypot(p[0] - from[0], p[1] - from[1], p[2] - from[2]) || 1; return p.map((v, i) => v + (v - from[i]) / l * d); };
await mon(c, 1, away(lh, c, 0.7), 1); await until(async () => (await gs()).dm === 1, 3000); g = await gs();
ok('tear: the other hand grabs your left hand and pulling the hands apart rips it off, you live and stay in its hand', pin === 1 && g.dm === 1 && !g.caught && g.grab && g.grab.id === 'me', { pin, g });
await mon(c, 1, far, 0.2); let pc = await cam(), calm = 0; await until(async () => { const q = await cam(); calm = near(q, pc, 0.01) ? calm + 1 : 0; pc = q; return calm >= 2; }, 3000);   // kamera wisi pod dłonią: czekamy, aż się uspokoi
const hh = await page.evaluate(async () => { const N = await import('./core/network.js'); return N.playersState.m1.h1.p; });
await until(async () => { c = await cam(); await mon(hh, 1, [c[0], c[1] + 0.05, c[2]], 1); return ((await gs()).grab || {}).pinch; }, 3000);   // dłoń przy aktualnej głowie przy każdej próbie
await mon(hh, 1, [c[0], c[1] + 0.8, c[2]], 1); await until(async () => (await gs()).caught, 3000); g = await gs();
ok('tear: then the head: the player is out (code 5 = left hand and head) and drops out of the hand', g.dm === 5 && g.caught && !g.grab, g);
await page.evaluate(async () => (await import('./levels/monster.js')).debugGrab('m1', 1.2));   // krótki MAX_HOLD: ofiara wypada sama, choć potwór dalej zaciska dłoń przy niej
c = await cam(); await mon(c, 1, far, 0.2); await until(async () => (await gs()).carried, 4000);
await until(async () => !(await gs()).grab, 5000); const drop = await gs(); await page.waitForTimeout(900); const later = await gs();
ok('hold: after MAX_HOLD the player drops out alive and untouched, and the still squeezing hand does not catch or grab them again at once', drop.tw && drop.tw[1] === 0 && drop.dm === 0 && !drop.caught && !later.grab && later.dm === 0 && !later.caught, { drop, later });
ok('no page errors', errs.length === 0, errs);
await browser.close(); server.close();
console.log(fails ? 'catch: FAILED ' + fails : 'catch: all checks passed'); process.exit(fails ? 1 : 0);
