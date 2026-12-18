// Test w przeglądarce: przejście całego Dream Core ruchem ciała (bez teleportów, z fizyką i kolizjami gracza): drzwi, schody do piwnicy, spadek, schody na arenę,
// po 20 s pościgu tor 10 platform ze skokami i powrót na łąkę (otwarte wyjście). Potwór jest odsuwany od trasy, żeby sprawdzać samą geometrię. Użycie: cd tests && CHROMIUM_PATH=... node dreamwalk.mjs
import { chromium } from 'playwright';
import fs from 'fs'; import path from 'path'; import http from 'http';
import { fileURLToPath } from 'url';
const HERE = path.dirname(fileURLToPath(import.meta.url)), ROOT = path.resolve(HERE, '..'), DEPS = path.join(HERE, 'node_modules'), SHOTS = process.argv[2] || null;
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
const V = JSON.parse(fs.readFileSync(path.join(DEPS, 'three/package.json'), 'utf8')).version, MIME = { '.js': 'text/javascript', '.html': 'text/html', '.png': 'image/png', '.json': 'application/json', '.glb': 'model/gltf-binary' };
const server = http.createServer((req, res) => {
    let u = decodeURIComponent(req.url.split('?')[0]); if (u === '/') u = '/index.html';
    const f = path.join(ROOT, u);
    if (f.startsWith(ROOT) && fs.existsSync(f) && fs.statSync(f).isFile()) { res.writeHead(200, { 'content-type': MIME[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(res); } else { res.writeHead(404); res.end(); }
}).listen(0);
const port = server.address().port;
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined, args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
let fails = 0; const ok = (name, cond, extra) => { if (cond) console.log('ok  ', name); else { fails++; console.log('FAIL', name, extra === undefined ? '' : JSON.stringify(extra)); } };
async function session(query) {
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
    await page.goto(`http://localhost:${port}/?three=${V}&presence=0&${query}`);
    await page.waitForFunction(() => /Ready|Could not/.test(document.getElementById('status').innerText), null, { timeout: 120000 });
    await page.click('#btnSolo', { timeout: 90000 });
    await page.waitForTimeout(1500);
    return { ctx, page, errors };
}

const { ctx, page, errors } = await session('');
const S = () => page.evaluate(async () => { const s = (await import('./levels/dreamcore.js')).testState(); return s ? { phase: s.phase, won: s.won, exit: s.exitOpen, chase: +s.chaseT.toFixed(1), track: s.trackShown, cellar: s.cellar } : null; });
await page.evaluate(async () => { const M = await import('./main.js'); await M.loadLevel('dreamcore'); });
await page.waitForTimeout(2500);
// Marsz po punktach: prędkość pozioma w stronę punktu, pion liczy fizyka. Punkt { x, z, jump } skacze, gdy ciało stoi i cel jest wyżej. stop(phase) kończy marsz.
const walk = (pts, o) => page.evaluate(async ([pts, o]) => {
    const PL = await import('./core/player.js'), M = await import('./levels/dreamcore.js'), DL = await import('./core/dreamlogic.js'), b = PL.playerBody;
    let k = 0, last = null, still = 0, gnd = 0; const t0 = performance.now(), out = { reached: false, path: [] };
    await new Promise(res => { const step = () => {
        const s = M.testState(), t = (performance.now() - t0) / 1000, p = b.position;
        if (s && s.limbs && s.limbs.active && o.freeze) { const A = DL.ARENA; s.limbs.pos.x = A.x + (p.x > A.x ? -13 : 13); s.limbs.pos.z = p.z < A.z ? A.zSouth - 1 : A.zNorth + 1; }
        if (s && o.chase !== undefined && s.chaseT < o.chase) s.chaseT = o.chase;
        if (t > o.secs || (o.until && s && s.phase === o.until) || k >= pts.length) { out.reached = k >= pts.length; out.k = k; out.t = +t.toFixed(1); out.end = [p.x, p.y, p.z].map(v => +v.toFixed(2)); return res(); }
        if (s && s.phase !== out.lastPh) { out.lastPh = s.phase; (out.ph = out.ph || []).push(s.phase + '@' + t.toFixed(1)); }
        if (s && s.caughtT >= 0 && !out.caught) out.caught = +t.toFixed(1);
        gnd = Math.abs(b.velocity.y) < 0.05 && last && Math.abs(p.y - last.y) < 0.003 ? gnd + 1 : 0;   // stoi na podłożu (w szczycie skoku tylko klatka albo dwie)
        const g = pts[k], dx = g.x - p.x, dz = g.z - p.z, d = Math.hypot(dx, dz);
        if (d < (g.r || 0.35) && (g.y === undefined || (p.y > g.y + 0.2 && gnd >= 3))) { (out.hits = out.hits || []).push([k, +t.toFixed(1), +p.y.toFixed(2)]); k++; requestAnimationFrame(step); return; }
        if (k > 0 && pts[k - 1].y !== undefined && p.y < pts[k - 1].y - 1) { (out.falls = out.falls || []).push([k, +t.toFixed(1)]); k = 0; }
        b.velocity.x = dx / d * o.speed; b.velocity.z = dz / d * o.speed;
        if (g.jump && gnd >= 3 && d < 4.2) { b.velocity.y = 6.2; gnd = 0; }
        if (last && Math.hypot(p.x - last.x, p.z - last.z) < 0.004 && Math.abs(p.y - last.y) < 0.004) still += 1; else still = 0;
        if (still > 120) { out.stuckAt = [p.x, p.y, p.z].map(v => +v.toFixed(2)); out.k = k; out.t = +t.toFixed(1); return res(); }
        (out.trace = out.trace || []).push([+t.toFixed(2), +p.y.toFixed(3), +p.z.toFixed(3), +b.velocity.y.toFixed(2), +b.velocity.z.toFixed(2)]); if (out.trace.length > 24) out.trace.shift();
        last = { x: p.x, y: p.y, z: p.z }; requestAnimationFrame(step); }; step(); });
    out.warns = window.BAGABOO_DEBUG.warns ? window.BAGABOO_DEBUG.warns().counts : null;
    if (!out.reached) { const E = await import('./core/engine.js'), p = b.position; out.near = E.L.obstacles.filter(o => { const q = o.box3; return p.x > q.min.x - 0.6 && p.x < q.max.x + 0.6 && p.y > q.min.y - 0.6 && p.y < q.max.y + 0.6 && p.z > q.min.z - 0.6 && p.z < q.max.z + 0.6; }).map(o => [o.box3.min.toArray(), o.box3.max.toArray()].map(a => a.map(v => +v.toFixed(2)))); }
    return out;
}, [pts, o]);
const R = await page.evaluate(async () => {
    const DL = await import('./core/dreamlogic.js'), s = (await import('./levels/dreamcore.js')).testState(), h = DL.HOUSES[s.cellar], d = DL.doorOf(h), cx = (DL.STAIRS.x0 + DL.STAIRS.x1) / 2, W = (x, z) => { const w = DL.toWorld(h, x, z); return { x: w[0], z: w[1] }; };
    const ascent = DL.ascentSteps(), A = DL.ARENA, tr = DL.trackPlatforms();
    return {
        start: [d.cx + d.nx * 4, d.cz + d.nz * 4],
        house: [{ x: d.cx + d.nx * 1.2, z: d.cz + d.nz * 1.2 }, { x: d.cx - d.nx * 1.5, z: d.cz - d.nz * 1.5 }, W(cx, DL.STAIRS.z0 + 0.8), W(cx, DL.STAIRS.z0 - 0.3), W(cx, -DL.HOUSE.D / 2 + 0.9)],
        up: [{ x: DL.UG.X, z: DL.PLAT_A.z }, { x: DL.UG.X, z: ascent[0].z1 + 0.2 }, { x: DL.UG.X, z: ascent[ascent.length - 1].z0 - 1.5 }, { x: DL.UG.X, z: A.zNorth + 1.2 }],
        track: tr.map(p => ({ x: p.x, y: p.y, z: p.z, jump: true, r: 0.6 }))
    };
});
await page.evaluate(async ([x, z]) => { (await import('./core/player.js')).setPlayerPosition(x, 1, z); }, R.start); await page.waitForTimeout(800);
let w = await walk(R.house, { speed: 2.5, secs: 60, until: 'falling' }); let s = await S();
ok('łąka: od drzwi przez dom i schody w dół gracz wpada do piwnicy (bez zaklinowania)', s.phase !== 'surface' && !w.stuckAt, { w, s });
for (let i = 0; i < 40 && (await S()).phase !== 'dark'; i++) await page.waitForTimeout(250);
s = await S(); ok('po spadku gracz stoi na czarnej platformie (faza dark)', s.phase === 'dark', s);
w = await walk(R.up, { speed: 2.5, secs: 240, freeze: true }); s = await S();
ok('podziemie: z platformy schodami na arenę aż pod północną krawędź (bez zaklinowania)', w.reached && !w.stuckAt && w.end[1] > 6.5, { w, s });
w = await walk([R.up[3]], { speed: 1, secs: 30, freeze: true, chase: 20 });
for (let i = 0; i < 40 && (await S()).track < 10; i++) await page.waitForTimeout(250);
s = await S(); ok('po 20 s pościgu pojawia się 10 platform', s.track >= 10, s);
w = await walk(R.track, { speed: 3.2, secs: 300, freeze: true, until: 'won' });
for (let i = 0; i < 40 && !(await S()).exit; i++) await page.waitForTimeout(250);   // wyjście otwiera się po zaciemnieniu ekranu
s = await S();
ok('tor: skokami po 10 platformach do pola na końcu, wygrana i powrót na łąkę z otwartym wyjściem', s.won && s.exit && s.phase === 'won', { w, s });
ok('żadnego cofania po zaklinowaniu (recover) na całej trasie', !w.warns || !Object.keys(w.warns).some(k => /recover/.test(k)), w.warns);
ok('bez błędów strony', !errors.length, errors.slice(0, 3));
await ctx.close(); await browser.close(); server.close();
console.log(fails ? fails + ' FAILED' : 'all ok'); process.exit(fails ? 1 : 0);
