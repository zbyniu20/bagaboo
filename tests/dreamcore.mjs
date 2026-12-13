// Test w przeglądarce: Dream Core (levels/dreamcore.js): łąka, drzwi domów, gniew Starmana, spadek z piwnicy, ciemna arena z potworem, tor platform i powrót na łąkę z otwartym wyjściem.
// Użycie: CHROMIUM_PATH=... node dreamcore.mjs [katalog na zrzuty]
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
const S = () => page.evaluate(async () => { const M = await import('./levels/dreamcore.js'), s = M.testState(); return s ? { phase: s.phase, won: s.won, exit: s.exitOpen, chase: s.chaseT, track: s.trackShown, angry: s.star.mood.angry, a: s.star.mood.a, cellar: s.cellar, limbs: s.limbs.active, caught: s.caughtT } : null; });
const tp = (x, y, z) => page.evaluate(async ([x, y, z]) => { const PL = await import('./core/player.js'); PL.setPlayerPosition(x, y, z); }, [x, y, z]);
const shot = async (n) => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'dream-' + n + '.png') }); };
const look = (x, y, z, tx, ty, tz) => page.evaluate(async ([x, y, z, tx, ty, tz]) => { const E = await import('./core/engine.js'); E.camera.updateWorldMatrix(true, false); const r = E.playerRig; r.position.set(x, y - 1.6, z); r.updateMatrixWorld(true); E.camera.position.set(0, 1.6, 0); E.camera.lookAt(tx, ty, tz); }, [x, y, z, tx, ty, tz]);
await page.evaluate(async () => { const M = await import('./main.js'); await M.loadLevel('dreamcore'); });
await page.waitForTimeout(2000);
let s = await S();
ok('the level loads on the meadow with a cellar house picked', s && s.phase === 'surface' && s.cellar >= 0 && s.cellar < 5, s);
const info = await page.evaluate(async () => {
    const E = await import('./core/engine.js'), M = await import('./levels/dreamcore.js'), s = M.testState(); let calls = 0, tris = 0;
    E.scene.traverse(o => { if (o.isMesh && o.visible) { let v = true, p = o; while (p) { if (!p.visible) v = false; p = p.parent; } if (v) { calls++; tris += (o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3 * (o.isInstancedMesh ? o.count : 1); } } });
    return { level: E.L.levelId, calls, tris: Math.round(tris), bg: E.scene.background.getHexString(), sun: E.lighting.sun.intensity, lamp: E.lighting.headLamp.visible, ug: s.ug.visible, surf: s.surf.visible, houses: s.houses.length };
});
ok('daylight: blue sky, sun on, no head lamp, five houses, the underground is hidden', /^6[ad]b[89]f[ef]$/.test(info.bg) && info.sun > 3 && !info.lamp && info.houses === 5 && info.surf && !info.ug, info);
ok('visible meshes stay in budget on the meadow (below 160 calls)', info.calls < 160, info);
console.log('     meadow calls', info.calls, 'tris', info.tris);
await tp(0, 1, 58); await page.waitForTimeout(600);
await look(0, 1.6, 58, 0, 6, 20); await shot('meadow');
// drzwi: otwierają się po podejściu
const door = await page.evaluate(async () => { const DL = await import('./core/dreamlogic.js'), M = await import('./levels/dreamcore.js'), PL = await import('./core/player.js'); const h = DL.HOUSES[4], d = DL.doorOf(h); PL.setPlayerPosition(d.cx + d.nx * 6, 1, d.cz + d.nz * 6); return { x: d.cx + d.nx * 1.2, z: d.cz + d.nz * 1.2 }; });
await page.waitForTimeout(500);
const closed = await page.evaluate(async () => { const s = (await import('./levels/dreamcore.js')).testState(); return { angle: s.houses[4].angle, solid: s.houses[4].solid }; });
ok('a door far away stays closed and solid', closed.angle === 0 && closed.solid, closed);
await tp(door.x, 1, door.z); await page.waitForTimeout(1500);
const open = await page.evaluate(async () => { const s = (await import('./levels/dreamcore.js')).testState(); return { angle: s.houses[4].angle, solid: s.houses[4].solid }; });
ok('walking up opens the door and removes its collision', open.angle > 1.4 && !open.solid, open);
await look(door.x, 1.6, door.z, door.x, 1.2, door.z - 6); await shot('door');
await tp(door.x * 0.5 + 0, 1, door.z); await tp(-60, 1, -60); await page.waitForTimeout(1500);
const shut = await page.evaluate(async () => { const s = (await import('./levels/dreamcore.js')).testState(); return { angle: s.houses[4].angle, solid: s.houses[4].solid }; });
ok('walking away closes the door again', shut.angle < 0.1 && shut.solid, shut);
// Starman: miły, a dotyk go denerwuje
await page.evaluate(async () => { const s = (await import('./levels/dreamcore.js')).testState(); s.star.pos.x = -20; s.star.pos.z = 30; });
await tp(-14, 1, 30); await page.waitForTimeout(800); s = await S();
ok('the Starman is friendly at first (not angry)', s && !s.angry, s);
await look(-14, 1.6, 30, -20, 1.5, 30); await shot('starman');
await page.evaluate(async () => { const s = (await import('./levels/dreamcore.js')).testState(), DL = await import('./core/dreamlogic.js'); for (let i = 0; i < 4; i++) { DL.moodStep(s.star.mood, 0.1, { d: 0.5, poke: true, loud: false, hidden: false }); s.star.mood.cd = 0; } });
await page.waitForTimeout(400); s = await S();
ok('after being poked the Starman is angry', s && s.angry, s);
await page.evaluate(async () => { const st = (await import('./levels/dreamcore.js')).testState().star; st.pos.x = -34; st.pos.z = 30; });
await look(-14, 1.6, 30, -34, 1.5, 30); await shot('starman-angry'); await tp(60, 1, -60);
// ucieczka do domu uspokaja go
await page.evaluate(async () => { const s = (await import('./levels/dreamcore.js')).testState(), DL = await import('./core/dreamlogic.js'); for (let i = 0; i < 90; i++) DL.moodStep(s.star.mood, 0.1, { d: 20, poke: false, loud: false, hidden: true }); });
s = await S(); ok('hiding in a house calms him down', s && !s.angry, s);
// piwnica: schodami w dół do dziury
const cell = await page.evaluate(async () => { const DL = await import('./core/dreamlogic.js'), s = (await import('./levels/dreamcore.js')).testState(), h = DL.HOUSES[s.cellar], w = DL.stairwell(h), d = DL.doorOf(h); const top = DL.toWorld(h, (DL.STAIRS.x0 + DL.STAIRS.x1) / 2, DL.STAIRS.z0 + 1); const bot = DL.toWorld(h, (DL.STAIRS.x0 + DL.STAIRS.x1) / 2, -DL.HOUSE.D / 2 + 0.8); return { id: h.id, top: top, bot: bot, door: [d.cx + d.nx * 1.5, d.cz + d.nz * 1.5] }; });
await tp(cell.door[0], 1, cell.door[1]); await page.waitForTimeout(1200);
await tp(cell.top[0], 1.2, cell.top[1]); await page.waitForTimeout(600);
await look(cell.top[0], 1.6, cell.top[1], cell.bot[0], -2, cell.bot[1]); await shot('stairs');
const pos = () => page.evaluate(async () => { const PL = await import('./core/player.js'); const p = PL.playerBody.position; return [p.x.toFixed(1), p.y.toFixed(2), p.z.toFixed(1)].join(','); });
await tp(cell.bot[0], 0.4, cell.bot[1]); await page.waitForTimeout(700); await page.waitForTimeout(1500);
s = await S(); ok('the player falls through the cellar and lands on the black platform in the dark', s && (s.phase === 'fall' || s.phase === 'dark'), s);
await page.waitForTimeout(4500); s = await S();
ok('after landing the phase is dark and no monster is active yet', s && s.phase === 'dark' && !s.limbs, s);
const dark = await page.evaluate(async () => { const E = await import('./core/engine.js'), s = (await import('./levels/dreamcore.js')).testState(); return { bg: E.scene.background.getHexString(), lamp: E.lighting.headLamp.visible, ug: s.ug.visible, surf: s.surf.visible, y: E.playerRig.position.y }; });
ok('underground: black, head lamp on, meadow hidden', dark.bg === '000000' && dark.lamp && dark.ug && !dark.surf, dark);
await look(300, 1.6, 0, 300, 3, -12); await shot('platform-a');
// arena i potwór
await tp(300, 8.2, -20); await page.waitForTimeout(2500); s = await S();
ok('stepping onto the arena wakes the monster and starts the escape timer', s && s.limbs && s.chase > 1, s);
await look(300, 8.4, -20, 300, 12, -45); await shot('arena');
await page.evaluate(async () => { const s = (await import('./levels/dreamcore.js')).testState(); await new Promise(r => setTimeout(r, 100)); s.limbs.pos.x = 300; s.limbs.pos.z = -28; });
await look(300, 8.4, -20, 300, 9, -28); await page.waitForTimeout(300); await shot('monster');
// złapanie: powrót na czarną platformę bez końca poziomu
await page.evaluate(async () => { const s = (await import('./levels/dreamcore.js')).testState(); s.limbs.pos.x = 300; s.limbs.pos.z = -20.5; });
await page.waitForTimeout(2800); s = await S();
ok('being caught sends you back to the black platform and resets the timer', s && s.phase === 'dark' && !s.limbs && s.chase === 0, s);
// tor: po 20 s ucieczki
await tp(300, 8.2, -20); await page.waitForTimeout(800);
await page.evaluate(async () => { const s = (await import('./levels/dreamcore.js')).testState(); s.chaseT = 19.9; s.limbs.pos.x = 312; s.limbs.pos.z = -44; });
await page.waitForTimeout(9500); s = await S();
ok('after 20 s the whole track of 10 platforms has grown', s && s.track === 10, s);
await look(300, 8.4, -46, 300, 12, -80); await shot('track');
const stuck = await page.evaluate(async () => { const DL = await import('./core/dreamlogic.js'), PL = await import('./core/player.js'), p = DL.trackPlatforms()[9]; PL.setPlayerPosition(p.x, p.y + 1.2, p.z); return p.y; });
await page.waitForTimeout(3500); s = await S();
ok('the last platform takes you back to the meadow and opens the exit', s && s.won && s.exit && s.phase === 'won', s);
const back = await page.evaluate(async () => { const E = await import('./core/engine.js'), s = (await import('./levels/dreamcore.js')).testState(); return { bg: E.scene.background.getHexString(), surf: s.surf.visible, ug: s.ug.visible, lock: s.exitLock.visible }; });
ok('back on the meadow in daylight with the exit unlocked', /^6[ad]b[89]f[ef]$/.test(back.bg) && back.surf && !back.ug && !back.lock, back);
await tp(8, 1, 70); await look(8, 1.6, 70, 8, 1.4, 76); await page.waitForTimeout(600); await shot('exit');
ok('no page errors', errors.length === 0, errors.slice(0, 5));
await browser.close(); server.close();
console.log(fails ? fails + ' FAILED' : 'dreamcore: all ok'); process.exit(fails ? 1 : 0);
