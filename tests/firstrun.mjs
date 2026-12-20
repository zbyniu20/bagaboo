// Test w przeglądarce: pierwsze minuty nowego gracza od czystego zapisu (ekran startowy, samouczek krok po kroku, lobby, sala Levels, pierwszy poziom i powrót).
// Sprawdza to, co widzi nowy gracz: samouczek startuje sam, kroki da się zaliczyć, panel znika po ukończeniu, zapis to pamięta, a w całym przebiegu nie ma błędów strony.
// Użycie: cd tests && CHROMIUM_PATH=... node firstrun.mjs   (SHOTS=<katalog> zapisuje zrzuty ekranu)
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
const SHOTS = process.env.SHOTS || ''; if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
const page = await ctx.newPage(); page.on('pageerror', (e) => errors.push('PAGEERROR ' + e.message)); page.on('console', (m) => { if (m.type() === 'error' && !/peerjs|favicon|Failed to load resource/i.test(m.text())) errors.push('CONSOLE ' + m.text().slice(0, 200)); });
const shot = async (n) => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, n + '.png') }); };
const ev = (f, a) => page.evaluate(f, a);
const until = async (f, ms) => { for (let i = 0; i < ms / 200; i++) { if (await f()) return true; await page.waitForTimeout(200); } return false; };
const tut = () => ev(async () => (await import('./core/tutorial.js')).debugTutorial());
const move = (dx, dy, dz) => ev(async ([dx, dy, dz]) => { const P = await import('./core/player.js'), p = P.playerBody.position; P.setPlayerPosition(p.x + dx, p.y + dy, p.z + dz); }, [dx, dy, dz]);

await page.goto(`http://localhost:${port}/?three=${V}`);
await page.waitForFunction(() => /Ready|Could not/.test(document.getElementById('status').innerText), null, { timeout: 120000 });
await shot('01_start'); const menu = await ev(() => ({ solo: !!document.getElementById('btnSolo'), text: document.body.innerText.slice(0, 600) }));
ok('the start screen shows a solo button', menu.solo, menu);
await page.click('#btnSolo', { timeout: 90000 });
await until(async () => (await tut()).on, 20000); await page.waitForTimeout(1500); await shot('02_tutorial_welcome');
let t = await tut(); ok('a fresh save lands in the lobby and the tutorial starts by itself on its first step', t.on && t.id === 'welcome' && !t.done, t);
const seen = [t.id]; let pauseHud = null, pauseHint = null;
for (let i = 0; i < 12 && t.on; i++) {
    if (t.id === 'move') await move(5, 0, 0);
    else if (t.id === 'climb') await move(0, 1.4, 0);
    else if (t.id === 'jump') await ev(async () => { (await import('./core/player.js')).playerBody.velocity.y = 4; });
    else if (t.id === 'pause') { await page.keyboard.press('Escape'); await page.waitForTimeout(600); await page.waitForTimeout(600); await shot('04_pause_menu'); pauseHud = (await tut()).hud; pauseHint = await ev(async () => (await import('./core/hints.js')).debugHint().shown); await page.keyboard.press('Escape'); }
    else await page.keyboard.press('Enter');
    const prev = t.step; await until(async () => { const q = await tut(); return !q.on || q.step !== prev; }, 6000); t = await tut();
    if (t.on && !seen.includes(t.id)) { seen.push(t.id); await page.waitForTimeout(400); await shot('03_tutorial_' + seen.length + '_' + t.id); }
}
ok('every tutorial step can be completed the way the panel says (moving, climbing, jumping, the pause menu, Enter) and the panel goes away', !t.on && t.done && seen.join() === 'welcome,move,climb,jump,pause,levels,danger,done', { t, seen });
ok('no interaction hint bubble covers the pause menu', pauseHint === false, pauseHint);
ok('the tutorial panel hides while the pause menu is open, so it does not cover the menu it asks you to open', pauseHud === false, pauseHud);
const saved = await ev(async () => (await import('./core/economy.js')).SAVE.tutorialDone === true);
ok('finishing the tutorial is saved', saved);
await ev(async () => { const P = await import('./core/player.js'); P.setPlayerPosition(0, 2, 0); }); await page.waitForTimeout(1200); await shot('05_lobby_spawn');
for (const [n, yaw] of [['06_lobby_left', 1.57], ['07_lobby_back', 3.14], ['08_lobby_right', -1.57]]) { await ev(async (y) => (await import('./core/desktop.js')).setDesktopFacing(y), yaw); await page.waitForTimeout(800); await shot(n); }
const board = await ev(async () => { const B = (await import('./core/secretboard.js')).debugSecretBoard(); return B && { pos: B.pos, total: B.total }; });
ok('the lobby secrets board starts at zero for a new player', board && board.total.found === 0 && board.total.total > 50, board);
await ev(async () => { await (await import('./main.js')).loadLevel('levels'); }); await until(async () => ev(async () => (await import('./core/engine.js')).L.levelId === 'levels'), 30000); await page.waitForTimeout(2500); await shot('09_levels_hall');
await ev(async () => { await (await import('./main.js')).loadLevel('hospital'); }); const lv = await until(async () => ev(async () => (await import('./core/engine.js')).L.levelId === 'hospital'), 60000); await page.waitForTimeout(3000); await shot('10_first_level');
ok('the first level loads from the Levels hall', lv);
await ev(async () => { await (await import('./main.js')).loadLevel('lobby'); }); await until(async () => ev(async () => (await import('./core/engine.js')).L.levelId === 'lobby'), 30000); await page.waitForTimeout(2000);
t = await tut(); ok('back in the lobby the tutorial does not start again', !t.on, t);
const replay = await ev(async () => { const PZ = await import('./core/pause.js'); PZ.openPause(); PZ.pauseMenu.redraw(); const b = PZ.pauseMenu.buttons.find(x => x.id === 'tut'); if (b) b.action(); const T = await import('./core/tutorial.js'); await new Promise(r => setTimeout(r, 500)); const d = T.debugTutorial(); T.skipTutorial(); return { button: !!b, d, paused: PZ.PAUSE.on }; });
ok('a normal player can replay the tutorial from the pause menu (an accidental skip is not final)', replay.button && replay.d.on && replay.d.id === 'welcome' && !replay.paused, replay);
ok('no page errors in the first minutes', errors.length === 0, errors);
await browser.close(); server.close();
console.log(fails ? 'firstrun: ' + fails + ' FAILED' : 'firstrun: all checks passed'); process.exit(fails ? 1 : 0);
