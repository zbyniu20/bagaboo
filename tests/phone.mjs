// Test w przeglądarce: telefon z aplikacjami w Scary GTA (core/gtaphone.js): wyjęcie klawiszem P, ekran główny, aplikacje, skrzynka wiadomości, kontakty z dzwonieniem, schowany telefon nie połyka kliknięć. Użycie: CHROMIUM_PATH=... node phone.mjs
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
const SP = process.env.SHOTDIR || '';
const ev = (fn, arg) => page.evaluate(fn, arg);
await ev(async () => { const M = await import('./main.js'); await M.loadLevel('scarygta'); });
await page.waitForTimeout(6000);
const w = (ms) => page.waitForTimeout(ms);
const gx = () => ev(async () => (await import('./levels/scarygta.js')).debugGta().phoneInfo);
const key = (code) => ev((c) => { window.dispatchEvent(new KeyboardEvent('keydown', { code: c, bubbles: true })); window.dispatchEvent(new KeyboardEvent('keyup', { code: c, bubbles: true })); }, code);
const press = (id) => ev(async (i) => { const G = await import('./levels/scarygta.js'); return G.debugPhonePress(i); }, id);
const shot = async (name) => { if (SP) await page.screenshot({ path: path.join(SP, name + '.png') }); };
let p = await gx();
ok('the phone starts put away: not on, not in the terminal list (an invisible screen would swallow clicks and shots)', p && p.on === false && p.listed === false && p.open === false, p);
const clickShoots = await ev(async () => { const T = await import('./core/terminal.js'); return T.clickPointer(0); });
ok('with the phone away a desktop click is not taken by any screen (it shoots as before)', clickShoots === false);
await key('KeyP'); await w(700); p = await gx();
ok('P takes the phone out on the home screen with the five apps', p.on && p.app === 'home' && p.listed && ['map', 'missions', 'contacts', 'messages', 'stats'].every(a => p.buttons.includes('app-' + a)), p);
await w(1500);
ok('the phone model (assets/gtaphone/phone.glb) loaded and its screen shows the canvas', p.model === true || (await gx()).model === true, p);
await shot('phone-home');
const rects = await ev(async () => { const G = await import('./levels/scarygta.js'); return G.debugPhoneButtons(); });
ok('every button lies inside the screen (512 x 704)', rects.length >= 5 && rects.every(b => b.x >= 0 && b.y >= 0 && b.x + b.w <= 512 && b.y + b.h <= 704), rects.filter(b => !(b.x >= 0 && b.y >= 0 && b.x + b.w <= 512 && b.y + b.h <= 704)));
for (const app of ['map', 'missions', 'contacts', 'messages', 'stats']) {
    ok('a tap on ' + app + ' opens it and a HOME button appears', (await press('app-' + app)) && (await w(500), true) && (await gx()).app === app && (await gx()).buttons.includes('home'));
    await shot('phone-' + app);
    ok('HOME returns to the home screen from ' + app, (await press('home')) && (await w(400), true) && (await gx()).app === 'home');
}
// skrzynka wiadomości: "jesteś blisko" trafia do skrzynki, plakietka nieprzeczytanych znika po otwarciu Messages
const before = await gx();
await ev(async () => { const G = await import('./levels/scarygta.js'), S = G.testState(); S.msg = { text: 'Something is hidden near the old bridge.', until: S.clock + 6 }; });
await w(900); p = await gx();
ok('a "you are near" message lands in the inbox as unread', p.inbox === before.inbox + 1 && p.unread === before.unread + 1, { before, p });
await press('app-messages'); await w(500); p = await gx();
ok('opening Messages marks the inbox as read', p.app === 'messages' && p.unread === 0, p);
await shot('phone-messages-1');
await press('home'); await w(300);
// kontakty: dzwoniąca osoba ma przyciski ACCEPT i DECLINE, które robią to samo co panel w świecie
await ev(async () => { const G = await import('./levels/scarygta.js'), S = G.testState(); S.calls.open = { id: 'dan', left: 12 }; });
await press('app-contacts'); await w(700); p = await gx();
ok('an incoming call shows ACCEPT and DECLINE in Contacts', p.app === 'contacts' && p.buttons.includes('accept') && p.buttons.includes('decline'), p);
await shot('phone-contacts-ring');
await press('decline'); await w(500);
const after = await ev(async () => { const G = await import('./levels/scarygta.js'), S = G.testState(); return { open: !!S.calls.open, job: !!S.job }; });
p = await gx();
ok('DECLINE on the phone ends the call without a job and the buttons disappear', after.open === false && after.job === false && !p.buttons.includes('accept'), { after, p });
// schowanie
await key('KeyP'); await w(500); p = await gx();
ok('P puts the phone away: off, back on the home screen and out of the terminal list', p.on === false && p.listed === false && p.app === 'home', p);
await key('KeyP'); await w(500); await press('app-stats'); await w(400);
await key('Backspace'); await w(300); p = await gx();
ok('Backspace goes back to the home screen on desktop', p.on && p.app === 'home', p);
await key('KeyP'); await w(300);
ok('no page errors', errors.length === 0, errors);
await browser.close(); server.close();
console.log(fails ? fails + ' FAILED' : 'all passed'); process.exit(fails ? 1 : 0);
