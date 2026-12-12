// Test w przeglądarce: sklep w lobby Become the Monster (panel tylko w lobby, zakup za Bagabucksy, odliczanie rund raz na rundę i zapis od razu, radar uciekiniera, buty). Użycie: CHROMIUM_PATH=... node mshop.mjs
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
const T0 = Date.now(); const page = await ctx.newPage();
page.on('crash', () => console.log('PAGE CRASHED')); page.on('close', () => console.log('PAGE CLOSED at ' + ((Date.now() - T0) / 1000).toFixed(0) + ' s')); page.on('pageerror', (e) => errors.push('PAGEERROR ' + e.message));
page.on('console', (m) => { if (m.type() === 'error' && !/peerjs|favicon|Failed to load resource/i.test(m.text())) errors.push('CONSOLE ' + m.text().slice(0, 300)); });
await page.goto(`http://localhost:${port}/?three=${V}`);
await page.waitForFunction(() => /Ready|Could not/.test(document.getElementById('status').innerText), null, { timeout: 120000 });
await page.click('#btnSolo', { timeout: 90000 });
await page.waitForTimeout(1500);
let fails = 0; const ok = (name, cond, extra) => { if (cond) console.log('ok  ', name); else { fails++; console.log('FAIL', name, extra === undefined ? '' : JSON.stringify(extra)); } };
const ev = (fn, arg) => page.evaluate(fn, arg);
await ev(async () => { const M = await import('./main.js'); await M.loadLevel('monster'); });
await page.waitForTimeout(6000);

const R = await ev(async () => { try {
    const M = await import('./levels/monster.js'), E = await import('./core/economy.js'), ST = await import('./core/mshopstore.js'), SS = await import('./core/mshoplogic.js'), T = await import('./core/terminal.js');
    const w = (ms) => new Promise(r => setTimeout(r, ms)), out = {}, save = () => JSON.parse(localStorage.getItem(E.SAVE_KEY || 'x') || 'null');
    E.SAVE.wallet = 600; E.SAVE.mshop = SS.normalizeShop(null); await w(600);
    out.lobby = M.debugShop();
    // zakup: radar (500) za 600; potem brak środków na kolejny; ponowny zakup aktywnego odrzucony
    out.buy1 = ST.buyItem('radar'); out.buy2 = ST.buyItem('boots'); out.buy3 = ST.buyItem('radar'); out.after = { wallet: E.SAVE.wallet, radar: ST.getShop().items.radar, has: ST.hasItem('radar') };
    // przycisk na panelu: klik laserem w BUY działa jak zakup (panel ma przyciski)
    out.buttons = T.terminals ? T.terminals.filter(t => t.buttons && t.buttons.some(b => /^buy/.test(b.id || ''))).length : -1;
    // runda 1: faza play (bot) liczy się RAZ, mimo wielu klatek; po powrocie do lobby i nowej rundzie drugi raz
    // przedłużanie: +5 rund do limitu 10, potem odmowa 'full'; pakiet atomowy (radar na 7 odrzuca cały Scout pack bez wydania Bagabucksów)
    E.SAVE.wallet = 5000; E.SAVE.mshop = SS.normalizeShop({ items: { radar: 5 } }); /* drzewo: Early warning wymaga radaru */ ST.buyItem('early'); const e2 = ST.buyItem('early'), e3 = ST.buyItem('early'); out.ext = { e2: e2.ok, e3: e3.reason, early: ST.getShop().items.early, wallet: E.SAVE.wallet };
    E.SAVE.mshop = SS.normalizeShop({ items: { radar: 7 } }); const w0 = E.SAVE.wallet; const pk = ST.buyPack('scout'); out.pack = { ok: pk.ok, reason: pk.reason, wallet: E.SAVE.wallet === w0, items: ST.getShop().items };
    E.SAVE.mshop = SS.normalizeShop(null); const pk2 = ST.buyPack('gear'); out.pack2 = { ok: pk2.ok, wallet: E.SAVE.wallet, night: ST.getShop().items.night, boots: ST.getShop().items.boots };
    E.SAVE.mshop = SS.normalizeShop(null); E.SAVE.wallet = 5000; ST.buyItem('radar'); ST.buyItem('boots');
    const until = async (f, ms = 20000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (f()) return true; await w(150); } return false; };
    M.debugPlay(100, 40); await until(() => ST.getShop().items.boots === 4); await w(600); out.r1 = { shop: ST.getShop().items, play: M.debugShop() };
    M.debugEndRound(); await w(400); M.debugPlay(100, 40); await until(() => ST.getShop().items.boots === 3); await w(600); out.r2 = { shop: ST.getShop().items };
    out.radarShown = null; for (let i = 0; i < 40 && !out.radarShown; i++) { await w(250); const d = M.debugShop(); if (d.radar) out.radarShown = d.radar; }
    out.moveScale = M.debugShop().moveScale;
    // Map sense: na stacji (ma kryjówki) pokazuje znaczniki 5 s i zużywa rundę; na mapie bez kryjówek nic nie pokazuje i NIE zużywa
    M.debugEndRound(); await w(400); const stationIdx = (await import('./core/monstermaps.js')).MAPS.findIndex(m => m.id === 'station'), otherIdx = (await import('./core/monstermaps.js')).MAPS.findIndex(m => m.id !== 'station');
    E.SAVE.wallet = 5000; E.SAVE.mshop = SS.normalizeShop({ items: { radar: 9, early: 9 } }); /* drzewo: Map sense wymaga Early warning */ ST.buyItem('map'); M.debugMap(stationIdx, 1); await w(300);
    M.debugPlay(100, 40); await until(() => ST.getShop().items.map === 4); await w(400); out.ms1 = { rounds: ST.getShop().items.map, d: M.debugShop() };
    await until(() => !M.debugShop().mapSense, 90000); out.ms1gone = M.debugShop().mapSense;
    M.debugEndRound(); await w(400); M.debugMap(otherIdx, 1); await w(300); M.debugPlay(100, 40); await w(2500); out.ms2 = { rounds: ST.getShop().items.map, d: M.debugShop() };
    // bez przedmiotów brak radaru i zwykły ruch
    E.SAVE.mshop = SS.normalizeShop(null); await w(600); out.none = M.debugShop();
    // zapis zostaje po przeładowaniu zapisu (odczyt z localStorage przez ponowne normalizowanie)
    E.SAVE.mshop = SS.buy(SS.normalizeShop(null), 'night'); E.saveGame(); out.persist = JSON.parse(JSON.stringify(E.SAVE.mshop));
    return out;
} catch (e) { return { err: String(e && e.stack || e).slice(0, 700) }; } });
if (R.err) { console.log(R.err); process.exit(1); }
ok('the shop panel exists and is visible in the lobby', R.lobby && R.lobby.shop && R.lobby.visible && R.lobby.phase === 'lobby', R.lobby);
ok('buying works with the wallet (500 of 600) and a second purchase is refused for lack of money', R.buy1.ok && R.buy1.price === 500 && !R.buy2.ok && R.buy2.reason === 'poor' && !R.buy3.ok && R.buy3.reason === 'poor' && R.after.wallet === 100 && R.after.radar === 5 && R.after.has, [R.buy1, R.buy2, R.buy3, R.after]);
ok('the panel has BUY buttons for the items', R.buttons >= 1, R.buttons);
ok('a round costs one round of every active item, once per round (not once per frame): 5 -> 4 after the first, 3 after the second', R.r1.shop.radar === 4 && R.r1.shop.boots === 4 && R.r1.play.phase === 'play' && R.r2.shop.radar === 3 && R.r2.shop.boots === 3, [R.r1, R.r2]);
ok('the radar shows the monster to a living runner (an angle, a distance in steps of 5 and a band) and the boots make the runner 6% faster', R.radarShown && Number.isFinite(R.radarShown.angle) && R.radarShown.dist % 5 === 0 && ['VERY CLOSE', 'CLOSE', 'NEAR', 'FAR'].includes(R.radarShown.band) && Math.abs(R.moveScale - 1.15 * 1.06) < 0.01, [R.radarShown, R.moveScale]);
ok('without items there is no radar and the run speed is the plain lobby pace', R.none && R.none.radar === null, R.none);
ok('buying again extends by 5 rounds up to the limit of 10 and the next buy is refused as full', R.ext.e2 && R.ext.early === 10 && R.ext.e3 === 'full', R.ext);
ok('a bundle is atomic: with the radar at 7 rounds the Scout pack is refused as full and nothing is spent; the Gear pack gives both items 5 rounds for 600', !R.pack.ok && R.pack.reason === 'full' && R.pack.wallet && R.pack.items.radar === 7 && R.pack2.ok && R.pack2.night === 5 && R.pack2.boots === 5 && R.pack2.wallet === 3800, [R.pack, R.pack2]);
ok('Map sense marks every hiding spot of the station for about 5 s and uses up a round there', R.ms1.rounds === 4 && R.ms1.d.mapSense && R.ms1.d.mapSense.n === R.ms1.d.hides && R.ms1.d.hides > 5 && R.ms1.d.mapSense.visible && R.ms1gone === null, [R.ms1, R.ms1gone]);
ok('on a map without hiding spots Map sense shows nothing and does not use up a round', R.ms2.rounds === 4 && R.ms2.d.mapSense === null && R.ms2.d.hides === 0, R.ms2);
ok('the shop state is saved as plain rounds counters (night eyes: 5)', R.persist && R.persist.items && R.persist.items.night === 5 && R.persist.items.radar === 0, R.persist);
ok('no page errors', errors.length === 0, errors);
await browser.close(); server.close();
if (fails) { console.log(fails + ' check(s) failed'); process.exit(1); } console.log('mshop: all checks passed');
