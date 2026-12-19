// Test w przeglądarce: gra od zera przez wszystkie huby z rejestru (kind 'hub'). Czysty zapis, start solo, potem każdy hub po kolei i powrót do lobby:
// hub się wczytuje (L.levelId), ma przejścia (L.portals), a w całym przebiegu nie ma błędów strony. Uzupełnia smoke.mjs (wyłączony), który testuje poziomy.
// Użycie: cd tests && CHROMIUM_PATH=... node hubs.mjs
// Użycie: cd tests && CHROMIUM_PATH=... node hale.mjs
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
const ev = (page, fn, arg) => page.evaluate(fn, arg);
const R = await import('../core/registry.js'), HUBS = R.LEVEL_DEFS.filter(d => d.kind === 'hub' && d.id !== 'staff').map(d => d.id);   // pokój ekipy: wejście bez roli = CHEATER i przeładowanie (levels/staff.js), więc nie z czystego zapisu
const { page, errs } = await open('');
const state = () => ev(page, async () => { const E = await import('./core/engine.js'); return { id: E.L.levelId, portals: E.L.portals.length }; });
let s = await state();
ok('a fresh save starts in the lobby with ways out', s.id === 'lobby' && s.portals > 0, s);
for (const id of HUBS.concat(['lobby'])) {
    await ev(page, async (id) => { const M = await import('./main.js'); await M.loadLevel(id); }, id); await page.waitForTimeout(1500);
    s = await state();
    ok('hub ' + id + ': loads and has ways out', s.id === id && s.portals > 0, s);
}
ok('no page errors across every hub', errs.length === 0, errs);
await browser.close(); server.close();
console.log(fails ? 'hubs: FAILED ' + fails : 'hubs: all checks passed'); process.exit(fails ? 1 : 0);
