// Test w przeglądarce: świąteczne dekoracje (core/xmas.js) w salach, poziomach i grach, znikanie poza sezonem (?xmas=0), przekierowanie poziomu sezonowego i Krampus' Workshop.
// Użycie: CHROMIUM_PATH=... node xmas.mjs [katalog na zrzuty]   (adres ?xmas=1 wymusza sezon, więc test działa o każdej porze roku)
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
const info = (page, id) => page.evaluate(async (lid) => {
    const M = await import('./main.js'), E = await import('./core/engine.js'), X = await import('./core/xmas.js');
    await M.loadLevel(lid);
    await new Promise(r => setTimeout(r, 1200));
    const root = E.L.root.children.find(o => o.name === 'xmas');
    let tris = 0; const calls = []; if (root) root.children.forEach(m => { calls.push(m.name); tris += m.geometry.attributes.position.count / 3; });
    return { level: E.L.levelId, on: X.xmasInfo.on, count: X.xmasInfo.count, meshes: calls, tris: Math.round(tris), nan: root ? root.children.some(m => { const a = m.geometry.attributes.position.array; for (let i = 0; i < a.length; i++) if (!Number.isFinite(a[i])) return true; return false; }) : false };
}, id);

// 1. sezon wymuszony: każda sala, poziom i gra dostaje dekoracje w dwóch siatkach
{
    const { ctx, page, errors } = await session('xmas=1');
    for (const id of ['lobby', 'levels', 'games', 'hospital', 'mine', 'maze', 'lava', 'lasttile', 'hideseek', 'dodgeball', 'redlight', 'scarygta']) {
        const r = await info(page, id);
        ok(id + ': decorations in two merged meshes (body + glow), no NaN', r.on && r.count > 0 && r.meshes.length >= 1 && r.meshes.length <= 2 && !r.nan && r.level.startsWith(id.slice(0, 4)), r);
        if (SHOTS && ['lobby', 'levels', 'games', 'lava'].includes(id)) await page.screenshot({ path: path.join(SHOTS, 'xmas-' + id + '.png') });
    }
    const hub = await info(page, 'games'), game = await info(page, 'lava');
    ok('hubs get more decorations than game arenas', hub.count > game.count, { hub: hub.count, game: game.count });
    const k = await info(page, 'krampus');
    ok("Krampus' Workshop loads in season with decorations and one Krampus", k.level === 'krampus' && k.on, k);
    await page.evaluate(async () => { const M = await import('./levels/krampus.js'); const S = M.testState(); S.introT = 0.05; });
    await page.waitForTimeout(1500);
    const st = await page.evaluate(async () => { const M = await import('./levels/krampus.js'), E = await import('./core/engine.js'), S = M.testState(); return { phase: S.phase, bots: S.bots.length, gate: E.L.obstacles.includes(S.gateOb), gifts: S.giftMesh.length, lamps: S.lamps.length }; });
    ok('the workshop starts in play with one Krampus, a closed gate and 5 gifts', st.phase === 'play' && st.bots === 1 && st.gate === true && st.gifts === 5, st);
    // zbieranie wszystkich prezentów otwiera zaporę
    const open = await page.evaluate(async () => {
        const M = await import('./levels/krampus.js'), E = await import('./core/engine.js'), PL = await import('./core/player.js'), KL = await import('./core/krampuslogic.js'), S = M.testState();
        S.bots[0].mode = 'patrol'; S.bots[0].wait = 999;
        for (let i = 0; i < KL.GIFTS.length; i++) { const g = KL.GIFTS[i]; S.bots[0].pos.set(-22, 0, -12); PL.setPlayerPosition(g.x, 1.0, g.z); await new Promise(r => setTimeout(r, 700)); }
        return { gifts: S.gifts, gate: E.L.obstacles.includes(S.gateOb), got: S.got.filter(Boolean).length };
    });
    ok('taking all 5 gifts opens the gate (collision removed)', open.gifts === 5 && open.got === 5 && open.gate === false, open);
    if (SHOTS) {
        await page.evaluate(async () => { const PL = await import('./core/player.js'), M = await import('./levels/krampus.js'), D = await import('./core/desktop.js'), S = M.testState(); PL.setPlayerPosition(-14, 1.0, 0); S.bots[0].pos.set(-8.5, 0, -2.2); S.bots[0].dir = -2.4; S.bots[0].path = []; S.bots[0].wait = 999; D.setDesktopFacing(-Math.PI / 2); });
        await page.waitForTimeout(900); await page.screenshot({ path: path.join(SHOTS, 'krampus-hall.png') });
    }
    ok('no page errors in season', errors.length === 0, errors.slice(0, 3));
    await ctx.close();
}
// 2. poza sezonem: bez dekoracji, poziom sezonowy odesłany do sali Levels
{
    const { ctx, page, errors } = await session('xmas=0');
    for (const id of ['lobby', 'games', 'hospital', 'lava']) { const r = await info(page, id); ok(id + ': no decorations out of season', r.on === false && r.count === 0 && r.meshes.length === 0, r); }
    const k = await info(page, 'krampus');
    ok("out of season the Krampus' Workshop is not entered (the player lands in the Levels hall)", k.level === 'levels' && k.on === false, k);
    const rows = await page.evaluate(async () => { const M = await import('./main.js'); await M.loadLevel('levels'); await new Promise(r => setTimeout(r, 1200)); const L = await import('./levels/levels.js'); return L.debug(); });
    ok('the Levels terminal has no Krampus row out of season', Array.isArray(rows.levels) && !rows.levels.includes('krampus') && rows.buttons.filter(b => /^row\d+$/.test(b)).length === rows.levels.length, rows);   // liczba wierszy z listy, nie na sztywno (lista LV rośnie)
    ok('no page errors out of season', errors.length === 0, errors.slice(0, 3));
    await ctx.close();
}
// 3. data: o 24 grudnia nie ma dekoracji bez wymuszenia (zegar przeglądarki podstawiony)
{
    const ctx = await browser.newContext({ viewport: { width: 1000, height: 640 } });
    await ctx.addInitScript(() => { const R = Date; const fixed = new R('2026-12-24T10:00:00Z').getTime(); const off = fixed - R.now(); class D extends R { constructor(...a) { if (a.length) super(...a); else super(R.now() + off); } static now() { return R.now() + off; } } window.Date = D; });
    await ctx.route(/unpkg\.com/, (route) => {
        const u = route.request().url().split('?')[0], m = u.match(/three@([\d.]+)\/(.*)$/); let f = null;
        if (m) f = path.join(DEPS, 'three', m[2]); else if (/cannon-es/.test(u)) f = path.join(DEPS, 'cannon-es/dist/cannon-es.js'); else if (/peerjs/.test(u)) f = path.join(DEPS, 'peerjs/dist/peerjs.min.js');
        if (f && fs.existsSync(f) && fs.statSync(f).isFile()) route.fulfill({ status: 200, contentType: 'text/javascript', body: fs.readFileSync(f) }); else route.fulfill({ status: 404, body: '' });
    });
    const page = await ctx.newPage();
    await page.goto(`http://localhost:${port}/?three=${V}&presence=0`);
    await page.waitForFunction(() => /Ready|Could not/.test(document.getElementById('status').innerText), null, { timeout: 120000 });
    await page.click('#btnSolo', { timeout: 90000 }); await page.waitForTimeout(1500);
    const d = await page.evaluate(() => new Date().toISOString().slice(0, 10));
    const r = await info(page, 'lobby'), k = await info(page, 'krampus');
    ok('on 24 December (clock faked) the lobby has no decorations and the seasonal level is gone', d === '2026-12-24' && r.on === false && r.count === 0 && k.level === 'levels', { d, r, k: k.level });
    await ctx.close();
}
await browser.close(); server.close();
console.log(fails ? fails + ' FAILED' : 'all passed');
process.exit(fails ? 1 : 0);
