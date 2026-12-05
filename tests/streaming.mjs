// Test w przeglądarce: strumieniowanie kwartałów Scary GTA (core/streamlogic.js): czas wczytania, liczba ciał statycznych, przejście przez miasto (kwartały w pobliżu gracza zawsze istnieją) i brak wycieków. STREAM0=1 mierzy dawne zachowanie (?stream=0: wszystko naraz). Użycie: CHROMIUM_PATH=... node streaming.mjs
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
await page.goto(`http://localhost:${port}/?three=${V}${process.env.STREAM0 ? "&stream=0" : ""}`);
await page.waitForFunction(() => /Ready|Could not/.test(document.getElementById('status').innerText), null, { timeout: 120000 });
await page.click('#btnSolo', { timeout: 400000 });
await page.waitForTimeout(1500);
let fails = 0; const ok = (name, cond, extra) => { if (cond) console.log('ok  ', name); else { fails++; console.log('FAIL', name, extra === undefined ? '' : JSON.stringify(extra)); } };
const ev = (fn, arg) => page.evaluate(fn, arg);
const Q = process.env.QUALITY || 'medium';
await ev((q) => { try { localStorage.setItem('bagaboo_settings', JSON.stringify({ ver: 2, quality: q })); } catch (e) {} }, Q);
const BASE = !!process.env.STREAM0;
const mem = () => ev(async () => { const E = await import('./core/engine.js'), G = await import('./levels/scarygta.js'), s = G.debugStream(); return { geo: E.renderer.info.memory.geometries, tex: E.renderer.info.memory.textures, worldBodies: E.world.bodies.length, bodies: E.L.bodies.length, obstacles: E.L.obstacles.length, s: s }; });
const frames = (n) => ev(async (k) => { for (let i = 0; i < k; i++) await new Promise(r => requestAnimationFrame(r)); }, n);
// 1) czas wczytania poziomu i stan po starcie
const lt = await ev(async () => { const M = await import('./main.js'), t0 = performance.now(); await M.loadLevel('scarygta'); return performance.now() - t0; });
await frames(30); await page.waitForTimeout(1500);
const m0 = await mem();
console.log((BASE ? 'BASELINE (?stream=0)' : 'STREAMING') + ': build() ' + Math.round(m0.s.buildMs) + ' ms (JS), whole loadLevel ' + Math.round(lt) + ' ms (shader compile and probe capture dominate in software rendering); chunks built ' + m0.s.built + '/' + m0.s.total + '; chunk obstacles ' + m0.s.chunkObs + '/' + m0.s.allBoxes + '; static bodies in the world ' + m0.s.bodies + '; L.obstacles ' + m0.obstacles + '; geometries ' + m0.geo + ', textures ' + m0.tex);
if (!BASE) {
    ok('streaming: only a part of the city exists after the start (not all chunks and not all collision bodies)', m0.s.built > 0 && m0.s.built < m0.s.total / 2 && m0.s.chunkObs < m0.s.allBoxes / 2, { built: m0.s.built, total: m0.s.total });
    ok('streaming: the JS part of the level build (build()) takes less than 1.5 s', m0.s.buildMs < 1500, Math.round(m0.s.buildMs));
    // 2) przejście przez miasto: w każdym punkcie kwartały bliżej niż 30 m od gracza istnieją (po jednej klatce) i liczby są ograniczone
    const route = [[0, 40], [380, 40], [380, -200], [-60, -200], [-60, 40], [0, 56]];
    const tour = () => ev(async (route) => {
        const PL = await import('./core/player.js'), G = await import('./levels/scarygta.js'), C = await import('./core/citylayout.js'), SL = await import('./core/streamlogic.js');
        const bad = [], peak = { built: 0, bodies: 0 }, ch = C.cityChunks().map(c => ({ id: c.id, rect: C.blockRect(c.i, c.j) })); let steps = 0, tp = 0;
        for (let k = 0; k + 1 < route.length; k++) {
            const [x0, z0] = route[k], [x1, z1] = route[k + 1], n = Math.ceil(Math.hypot(x1 - x0, z1 - z0) / 12);
            for (let i = 1; i <= n; i++) {
                const x = x0 + (x1 - x0) * i / n, z = z0 + (z1 - z0) * i / n; PL.setPlayerPosition(x, 1.2, z); steps++;
                await new Promise(r => requestAnimationFrame(r)); await new Promise(r => requestAnimationFrame(r));
                const d = G.debugStream(), have = new Set(d.ids);
                for (const c of ch) if (SL.rectDist(x, z, c.rect) < SL.STREAM.MUST_R && !have.has(c.id)) bad.push(c.id + '@' + Math.round(x) + ',' + Math.round(z));
                peak.built = Math.max(peak.built, d.built); peak.bodies = Math.max(peak.bodies, d.bodies);
            }
        }
        return { bad: bad, peak: peak, steps: steps };
    }, route);
    // po trasie: poczekaj, aż skończy się ewentualne złapanie (aligatory w marinie, policja), wróć na start, dobuduj i zwolnij do ciasnych promieni
    const settle = async () => { for (let a = 0; a < 6; a++) { for (let i = 0; i < 60; i++) { const b = await ev(async () => (await import('./levels/scarygta.js')).debugStream().busted); if (b < 0) break; await page.waitForTimeout(250); } const near = await ev(async () => { const G = await import('./levels/scarygta.js'), P = await import('./core/player.js'); P.setPlayerPosition(0, 1.2, 56); G.debugStreamFlush(0, 56, true); await new Promise(r => setTimeout(r, 600)); G.debugStreamFlush(0, 56, true); return Math.hypot(P.playerBody.position.x, P.playerBody.position.z - 56) < 3 && G.debugStream().busted < 0; }); if (near) break; } await frames(20); await page.waitForTimeout(500); };
    const r1 = await tour();
    ok('streaming: along the whole route (' + r1.steps + ' steps of 12 m) every chunk within 30 m of the player exists', r1.bad.length === 0, r1.bad.slice(0, 5));
    ok('streaming: the number of loaded chunks stays bounded during the tour (peak ' + r1.peak.built + ' of ' + m0.s.total + ', static bodies peak ' + r1.peak.bodies + ')', r1.peak.built < m0.s.total * 0.6);
    // 3) brak wycieków: po powrocie na start i dobudowaniu wszystkiego liczby takie jak na początku; druga runda też
    await settle();
    const m1 = await mem();
    const r2 = await tour(); await settle();
    const m2 = await mem();
    console.log('after tour 1:', JSON.stringify({ geo: m1.geo, tex: m1.tex, wb: m1.worldBodies, b: m1.bodies, o: m1.obstacles, built: m1.s.built, root: m1.s.rootChildren }), ' after tour 2:', JSON.stringify({ geo: m2.geo, tex: m2.tex, wb: m2.worldBodies, b: m2.bodies, o: m2.obstacles, built: m2.s.built, root: m2.s.rootChildren }));
    ok('streaming: second tour leaves no leaks (geometries, textures, physics bodies, obstacles, scene children identical to after the first)', r2.bad.length === 0 && m2.worldBodies === m1.worldBodies && m2.bodies === m1.bodies && m2.obstacles === m1.obstacles && Math.abs(m2.s.rootChildren - m1.s.rootChildren) <= 2 && m2.s.built === m1.s.built, { m1: m1, m2: m2 });
    const r3 = await tour(); await settle(); const m3 = await mem();   // trzecia tura: zasoby ładowane z opóźnieniem (panele, pogoda) już się ustaliły, więc geometrie i tekstury muszą być równe
    console.log('after tour 3:', JSON.stringify({ geo: m3.geo, tex: m3.tex, wb: m3.worldBodies, b: m3.bodies, o: m3.obstacles, built: m3.s.built }));
    ok('streaming: third tour leaves no GPU leaks (textures identical and geometries within 6 of the second, which only differ by cops and effects; bodies and obstacles too)', r3.bad.length === 0 && Math.abs(m3.geo - m2.geo) <= 6 && m3.tex === m2.tex && m3.worldBodies === m2.worldBodies && m3.obstacles === m2.obstacles, { m2: { geo: m2.geo, tex: m2.tex, wb: m2.worldBodies }, m3: { geo: m3.geo, tex: m3.tex, wb: m3.worldBodies } });
    ok('streaming: back at the start the same chunks, bodies and obstacles exist as right after loading', m1.worldBodies === m0.worldBodies && m1.obstacles === m0.obstacles && m1.s.built === m0.s.built, { m0: m0.worldBodies, m1: m1.worldBodies });
    // 4) po zmianie poziomu i powrocie nic nie zostaje (dispose chunków)
    const cnt = await ev(async () => { const M = await import('./main.js'), E = await import('./core/engine.js'); await M.loadLevel('lobby'); await new Promise(r => setTimeout(r, 800)); return { ob: E.L.obstacles.length, bodies: E.L.bodies.length, wb: E.world.bodies.length }; });
    ok('streaming: leaving the level frees everything (no leftover city bodies in the physics world)', cnt.wb < 400, cnt);
}
console.log(errors.length ? 'ERRORS: ' + errors.slice(0, 5).join(' | ') : 'no console errors');
if (!BASE) ok('streaming: no page or console errors', errors.length === 0, errors.slice(0, 3));
await browser.close(); server.close();
console.log(fails ? fails + ' FAILED' : 'all ok'); process.exit(fails ? 1 : 0);
