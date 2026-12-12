// Test w przeglądarce: odzyskiwanie po utknięciu (recoverStep w core/player.js): ciało wciśnięte między dwie bryły wraca po ok. 0,4 s na ostatnie bezpieczne miejsce, a stojący gracz nie jest cofany.
// Użycie:  cd tests && CHROMIUM_PATH=... node recover.mjs      (wymaga npm ci; nie jest częścią testów szybkich ani smoke)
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

let fails = 0; const ok = (name, cond, extra) => { if (cond) console.log('ok  ', name); else { fails++; console.log('FAIL', name, extra === undefined ? '' : JSON.stringify(extra)); } };
const wait = (ms) => page.waitForTimeout(ms);
await page.evaluate(async () => { const M = await import('./main.js'); await M.loadLevel('lobby'); }); await wait(2500);
const pos = () => page.evaluate(async () => { const P = await import('./core/player.js'); const b = P.playerBody.position; return { x: b.x, y: b.y, z: b.z }; });
await page.evaluate(async () => { const P = await import('./core/player.js'); P.setPlayerPosition(0, 1.0, 6); }); await wait(2500);   // stoi na podłodze dłużej niż 0,5 s: zapisuje bezpieczne miejsce
const A = await pos();
await wait(1500); const A2 = await pos();
ok('standing still on the floor: not moved back by the recovery', Math.hypot(A2.x - A.x, A2.z - A.z) < 0.15, [A, A2]);
// Dwie wysokie bryły 0,3 m od siebie (węższe niż 0,7 m ciała) 4 m dalej; ciało wsunięte dokładnie między nie (bezpośrednio, bez teleportu, żeby nie kasować bezpiecznego miejsca)
const B = await page.evaluate(async ([ax, az]) => { const E = await import('./core/engine.js'), P = await import('./core/player.js'); const bx = ax + 4, bz = az; E.addCollider(bx - 1.0, 0, bz - 1, bx - 0.15, 3, bz + 1); E.addCollider(bx + 0.15, 0, bz - 1, bx + 1.0, 3, bz + 1); P.playerBody.position.set(bx, 1.0, bz); P.playerBody.velocity.set(0, 0, 0); return { x: bx, z: bz }; }, [A.x, A.z]);
await wait(150); const mid = await pos();
let after = await pos(); for (let k = 0; k < 40 && Math.hypot(after.x - B.x, after.z - B.z) < 2; k++) { await wait(500); after = await pos(); }   // zapisane miejsce jest 4 m dalej (> NEAR): powrót dopiero po FAR_AFTER (2,0 s czasu symulacji, nie zegara); czekamy do skutku, najdłużej 20 s
ok('squeezed between two walls the body is returned to the last safe spot', Math.hypot(after.x - A.x, after.z - A.z) < 0.9 && Math.hypot(after.x - B.x, after.z - B.z) > 2, { A, B, mid, after });
await page.evaluate(async () => { const P = await import('./core/player.js'); P.setPlayerPosition(0, 1.0, 6); }); await wait(1200);
const C = await pos();
await wait(1500); const C2 = await pos();
ok('after a teleport the recovery does not pull the player to an old spot', Math.hypot(C2.x - C.x, C2.z - C.z) < 0.3, [C, C2]);
ok('no page errors', errors.length === 0, errors);
console.log(fails ? fails + ' check(s) failed' : 'recover: all checks passed'); await browser.close(); server.close(); process.exit(fails ? 1 : 0);
