// Test w przeglądarce: Scary GTA: sześć sklepów Ammu-Nation (leniwe panele przy ladzie, zakup w najbliższym sklepie, host sprawdza NAJBLIŻSZĄ ladę, budżet rysowania z panelem). Użycie: CHROMIUM_PATH=... node ammus.mjs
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

const R = await ev(async () => { try {
    const G = await import('./levels/scarygta.js'), P = await import('./core/player.js'), ST = await import('./core/gtastore.js'), N = await import('./core/network.js'), E = await import('./core/engine.js'), SH = await import('./core/gtashops.js');
    const out = {}, S = G.testState(), w = (ms) => new Promise(r => setTimeout(r, ms)), sp = S.ammuSpots;
    out.n = sp.length; out.ids = sp.map(q => q.id);
    out.far = G.debugLazy(0, 0).ammu;
    const pn = sp[0].panel; out.nearOld = G.debugLazy(pn.x, pn.z).ammu; const pn2 = sp[1].panel; out.nearNew = G.debugLazy(pn2.x, pn2.z).ammu;
    // zakup w nowym sklepie (stoi przy ladzie, ma Bucks): broń trafia do ręki; z daleka od każdej lady nic
    ST.setGta(Object.assign({}, ST.getGta(), { bucks: 50000, arms: { owned: [], gren: 0 } })); S.armAt = -99; S.busted = -1;
    P.setPlayerPosition(sp[2].x + 40, 1.2, sp[2].z + 40); await w(500); const far = G.debugArm('smg'); out.farBuy = { owned: far.arms.owned.length, weapon: far.weapon };
    P.setPlayerPosition(sp[2].x, 1.2, sp[2].z); await w(600); G.debugLazy(sp[2].panel.x, sp[2].panel.z); S.armAt = -99; const near = G.debugArm('smg'); out.nearBuy = { owned: near.arms.owned.join(), weapon: near.weapon, bucks: near.bucks };
    // host: fałszywy gość przy ladzie dalekiego sklepu dostaje przedmiot, a przy żadnej ladzie nie
    N.NET.mode = 'host'; const mk = (x, z) => ({ lvl: 'scarygta', head: { p: [x, 1.6, z] }, h1: { p: [0, 0, 0] }, h2: { p: [0, 0, 0] } }), last = sp[sp.length - 1];
    P.setPlayerPosition(-70, 1.2, 40); N.playersState['g1'] = mk(last.x + 0.5, last.z + 0.5); N.playersState['g2'] = mk(last.x + 60, last.z + 60); await w(600);
    G.debugNet({ k: 'ev', kind: 'arm', item: 'shotgun' }, 'g1'); G.debugNet({ k: 'ev', kind: 'arm', item: 'shotgun' }, 'g2'); G.debugNet({ k: 'ev', kind: 'arm', item: 'nuke' }, 'g1');
    out.guests = { near: S.gunS.g1 && S.gunS.g1.weapon, far: S.gunS.g2 && S.gunS.g2.weapon };
    // budżet: panele znikają, gdy odejdziesz (nie zostają w scenie i w `terminals`)
    G.debugLazy(sp[2].panel.x, sp[2].panel.z); out.live = G.debugLazy().ammu.length; out.gone = G.debugLazy(0, 0).ammu.length;
    out.dist = SH.nearestOf(sp, sp[2].x, sp[2].z).spot.id;
    delete N.playersState['g1']; delete N.playersState['g2'];
    return out;
} catch (e) { return { err: String(e && e.stack || e).slice(0, 800) }; } });
if (R.err) { console.log(R.err); process.exit(1); }
ok('there are ten Ammu-Nation counters (the old shop first), all different (the old shop first)', R.n === 10 && R.ids[0] === '4,1,0' && new Set(R.ids).size === R.n, R.ids);
ok('panels are lazy: none at the beach, the old shop panel near it, the new shop panel near the new shop (and the old one is gone by then)', R.far.length === 0 && R.nearOld.join() === 'ammu:4,1,0' && R.nearNew.join() === 'ammu:' + R.ids[1], [R.far, R.nearOld, R.nearNew]);
ok('buying far from every counter does nothing, buying at the counter of a new shop grants the SMG and charges Bucks', R.farBuy.owned === 0 && R.farBuy.weapon === 'pistol' && R.nearBuy.owned === 'smg' && R.nearBuy.weapon === 'smg' && R.nearBuy.bucks === 48200, [R.farBuy, R.nearBuy]);
ok('the host arms a guest standing at the counter of the last shop and ignores a guest far from every counter and an unknown item', R.guests.near === 'shotgun' && R.guests.far !== 'shotgun', R.guests);
ok('a panel is freed when the player walks away (one live near it, none far away)', R.live === 1 && R.gone === 0, [R.live, R.gone]);
ok('no page errors', errors.length === 0, errors);
await browser.close(); server.close();
if (fails) { console.log(fails + ' check(s) failed'); process.exit(1); } console.log('ammus: all checks passed');
