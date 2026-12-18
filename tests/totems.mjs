// Test w przeglądarce: totemy ucieczki w Become the Monster (core/totemlogic.js, levels/monster.js): zapalenie totemu stojąc przy nim, bot słyszy i przyspiesza, brama otwiera się po 3 totemach, ucieczka kończy rundę z premią. Użycie: CHROMIUM_PATH=... [SHOTDIR=...] node totems.mjs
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
const SP = process.env.SHOTDIR || '';
const shot = async (n) => { if (SP) await page.screenshot({ path: path.join(SP, n + '.png') }); };
const T = () => page.evaluate(async () => (await import('./levels/monster.js')).debugTotems());
const goto = (q, yaw, back) => page.evaluate(async ([q, yaw, back]) => { const P = await import('./core/player.js'), D = await import('./core/desktop.js'); P.setPlayerPosition(q[0] + Math.sin(yaw) * back, q[2] + 1.2, q[1] + Math.cos(yaw) * back); D.setDesktopFacing(yaw, -0.1); }, [q, yaw, back]);
const until = async (f, ms) => { for (let i = 0; i < ms / 200; i++) { if (await f()) return true; await page.waitForTimeout(200); } return false; };
let s = await T();
ok('the vote lobby has no totems', s && s.tpl === null && s.built === false, s);
await page.evaluate(async () => { const M = await import('./levels/monster.js'); M.debugMap(1, 4242); M.debugPlay(100, 300); });   // bot 300 m dalej: nie zdąży dojść w czasie testu
s = await T();
ok('a round map gets 3 totems and a gate, built and visible during the round', s.tpl && s.tpl.totems.length === 3 && s.tpl.gate && s.built && s.visible && s.p.every(v => v === 0) && !s.open, s);
const sp0 = s.botSpeed, q0 = s.tpl.totems[0];
await goto(q0, 0, 0.6);
const lit = await until(async () => (await T()).p[0] >= 4, 20000); s = await T();
ok('standing at a totem lights it (progress reaches 4 s)', lit && s.p[0] >= 4, s);
ok('the bot hears the lit totem and gets faster', s.botSpeed > sp0, { sp0, now: s.botSpeed });
await goto(q0, 0, 5); await page.waitForTimeout(2600); await shot('totem-lit');
await page.evaluate(async () => { const M = await import('./levels/monster.js'); M.debugTotems('light', 1); M.debugTotems('light', 2); });
const opened = await until(async () => (await T()).open, 5000); s = await T();
ok('with all 3 totems lit the gate opens and its portal shows', opened && s.open && s.portal, s);
const g = s.tpl.gate; await goto(g, 0, 6); await page.waitForTimeout(1200); await shot('totem-gate');
const w0 = await page.evaluate(async () => (await import('./core/economy.js')).SAVE.wallet);
await goto(g, 0, 0.3);
const esc = await until(async () => (await T()).esc.includes('me'), 8000);
const ended = await until(async () => (await T()).phase === 'results', 5000);
const w1 = await page.evaluate(async () => (await import('./core/economy.js')).SAVE.wallet);
ok('walking through the open gate escapes and, alone, ends the round at once', esc && ended, await T());
ok('the escape pays the round reward plus the gate bonus (200 + 150)', w1 - w0 >= 350, { w0, w1 });
// budżet rysowania: najcięższa mapa (stacja) z totemami i bramą, widok wzdłuż mapy z wejścia i od totemu
const calls = async () => page.evaluate(async () => { const E = await import('./core/engine.js'), R = E.renderer, sm = R.shadowMap.enabled; R.shadowMap.enabled = false; R.info.reset(); R.render(E.scene, E.camera); R.info.reset(); R.render(E.scene, E.camera); const n = R.info.render.calls; R.shadowMap.enabled = sm; return n; });
const budget = [];
for (const [mi, sd] of [[0, 77], [2, 5], [6, 9]]) {
    await page.evaluate(async ([mi, sd]) => { const M = await import('./levels/monster.js'); M.debugMap(mi, sd); M.debugPlay(100, 300); }, [mi, sd]);
    const tp = (await T()).tpl; await page.waitForTimeout(600);
    for (const q of [tp.totems[0], tp.gate]) { await goto(q, Math.PI, 8); await page.waitForTimeout(400); budget.push(await calls()); }
}
ok('maps with totems and the gate stay within the 260 draw budget (station, container yard, carnival)', budget.every(n => n <= 260), budget);
console.log('     draw calls:', budget.join(', '));
ok('no page errors', errs.length === 0, errs);
await browser.close(); server.close();
console.log(fails ? fails + ' FAILED' : 'totems: all checks passed'); process.exit(fails ? 1 : 0);
