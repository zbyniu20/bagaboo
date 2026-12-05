// Test w przeglądarce: potwory i bossowie Scary GTA (Stalker, The Collector, Warden of the Pier; core/gtamonsters.js, core/gtamonsterfx.js). Użycie: CHROMIUM_PATH=... node gtamonsters.mjs [SHOTDIR=katalog]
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
console.log('status:', await page.evaluate(() => document.getElementById('status').innerText));
await page.waitForFunction(() => !document.getElementById('btnSolo').disabled, null, { timeout: 600000 });
await page.click('#btnSolo', { timeout: 900000 });
await page.waitForTimeout(1500);
let fails = 0; const ok = (name, cond, extra) => { if (cond) console.log('ok  ', name); else { fails++; console.log('FAIL', name, extra === undefined ? '' : JSON.stringify(extra)); } };
const SP = process.env.SHOTDIR || '';
const ev = (fn, arg) => page.evaluate(fn, arg);
const wait2 = async (cond, retry) => { for (let i = 0; i < 60; i++) { if (await cond()) return true; await retry().catch(() => {}); await page.waitForTimeout(3000); } return false; };
await wait2(() => ev(async () => (await import('./core/engine.js')).L.levelId === 'scarygta'), () => ev(async () => { const M = await import('./main.js'); await M.loadLevel('scarygta'); }));
await page.waitForTimeout(3000);
const mon = () => ev(async () => (await import('./levels/scarygta.js')).debugMon());
const gun = () => ev(async () => (await import('./levels/scarygta.js')).debugGun());
const wait = async (cond, ms) => { const t0 = Date.now(); while (Date.now() - t0 < (ms || 60000)) { const v = await cond(); if (v) return v; await page.waitForTimeout(150); } return null; };
const at = (id) => mon().then(m => m && m.list.find(q => q.id === id));
await ev(async () => { (await import('./levels/scarygta.js')).debugGtaNight('blackout', 1e9); });   // blackout: Stalker zostaje (w dzień znika), a horda policji nie miesza się w testy
await page.waitForTimeout(500);
// plaża przy starcie (z 50-56) jest wolna od budynków: tam stoi gracz, a potwory pojawiają się kilka metrów dalej
const SC = await ev(async () => { const GT = await import('./levels/scarygta.js'); for (const bz of [53, 51, 55, 52, 54]) for (let bx = -30; bx <= 20; bx += 2) { let ok = true; for (let k = 0; k <= 12; k += 2) if (!GT.debugMonFree(bx + k, bz, 1.4)) ok = false; if (ok) return { BX: bx, BZ: bz }; } return null; });
if (!SC) console.log('errors', JSON.stringify(errors).slice(0, 1500), 'level', await ev(async () => (await import('./core/engine.js')).L.levelId));
if (!SC) console.log('diag', JSON.stringify(await ev(async () => { const GT = await import('./levels/scarygta.js'); return GT.debugMonBoxes(0, 53, 1.4); })));
ok('there is a free 12 m strip on the beach for the monsters', !!SC, SC);
const BX = SC.BX, BZ = SC.BZ;
const P = await ev(async ([bx, bz]) => { const GT = await import('./levels/scarygta.js'), PL = await import('./core/player.js'), D = await import('./core/desktop.js'); PL.setPlayerPosition(bx, 1.2, bz); let best = 0;
    for (let k = 0; k < 64; k++) { D.setDesktopFacing(k * Math.PI / 32); await new Promise(r => setTimeout(r, 30)); const f = GT.debugMonFace(); if (f.fx / Math.hypot(f.fx, f.fz) > 0.98) { best = 1; break; } }
    return { free: true, faced: best, face: GT.debugMonFace() }; }, [BX, BZ]);
ok('the player stands on the free beach and faces east', P.free === true && P.faced === 1, P);
const sp = { x: BX + 6, z: BZ };
// ----- STALKER: patrzysz = stoi; odwracasz się = się skrada; dotknięcie = 30% -----
await ev(async ([x, z]) => { const GT = await import('./levels/scarygta.js'), D = await import('./core/desktop.js'); GT.debugMonSpawn('stalker', x, z); }, [sp.x, sp.z]);
await page.waitForTimeout(300);
const face = await ev(async () => (await import('./levels/scarygta.js')).debugMonFace());
// ustaw gracza tak, by patrzył na stalkera: kierunek patrzenia (fx, fz) -> stalker na tym promieniu
const s0 = await ev(async ([fx, fz, BXX, BZZ]) => { const GT = await import('./levels/scarygta.js'); GT.debugMonSpawn('stalker', BXX + fx * 10, BZZ + fz * 10); await new Promise(r => setTimeout(r, 1500)); const m = GT.debugMon().list.find(q => q.id === 'stalker'); return m ? { x: m.x, z: m.z, st: m.st } : null; }, [face.fx / Math.hypot(face.fx, face.fz), face.fz / Math.hypot(face.fx, face.fz), BX, BZ]);
ok('the Stalker stands still (frozen) while the player looks at it', s0 && s0.st === 'frozen' && Math.abs(s0.x - (BX + face.fx / Math.hypot(face.fx, face.fz) * 10)) < 0.05, s0);
await ev(async () => { const D = await import('./core/desktop.js'); D.setDesktopFacing(Math.PI); });
const s1 = await wait(async () => { const m = await at('stalker'); return m && m.st === 'stalk' && Math.hypot(m.x - BX, m.z - BZ) < 9.5 ? m : null; }, 30000);
ok('the Stalker creeps closer once the player looks away', !!s1, s1);
const hp0 = (await gun()).hp;
await ev(async ([bx, bz]) => { const GT = await import('./levels/scarygta.js'); GT.debugMonSpawn('stalker', bx - 0.6, bz + 0.3); GT.debugMonSet('stalker', { cd: 0 }); }, [BX, BZ]);
const hit1 = await wait(async () => { const g = await gun(); return g.hp < hp0 ? g.hp : null; }, 20000);
ok('touching the Stalker costs exactly 30% and does not kill', hit1 === hp0 - 30, [hp0, hit1]);
const sf = await at('stalker'); ok('after the touch the Stalker retreats (flee)', sf && sf.st === 'flee', sf);
await ev(async () => { (await import('./levels/scarygta.js')).debugMonSet('stalker', { cd: 999 }); });   // dalej nie bije, żeby nie zabił gracza w teście
// ----- THE COLLECTOR -----
await ev(async ([x, z, bx, bz]) => { const GT = await import('./levels/scarygta.js'), PL = await import('./core/player.js'); PL.setPlayerPosition(bx, 1.2, bz); GT.debugMonSpawn('collector', x, z); GT.debugMonSet('collector', { cd: 0 }); }, [sp.x, sp.z, BX, BZ]);
// obserwacja w stronie (bez opóźnień zapytań): kiedy zaczyna się telegraf, czy jest znacznik, kiedy spada HP; po pierwszym trafieniu bossowi blokujemy kolejne ciosy
const SEQ = (id) => ev(async (id) => { const GT = await import('./levels/scarygta.js'), sl = (ms) => new Promise(r => setTimeout(r, ms)); const hp0 = GT.debugGun().hp, t0 = Date.now(); let tele = null, maxTt = 0, fxd = null;
    while (Date.now() - t0 < 90000) { const m = GT.debugMon().list.find(q => q.id === id), g = GT.debugGun(); if (m && m.st === 'tele') { if (!tele) tele = { tx: m.tx, tz: m.tz }; maxTt = Math.max(maxTt, m.tt); if (!fxd || fxd.rings < 1) fxd = GT.debugMonDraw(); }
        if (g.hp < hp0) { GT.debugMonSet(id, { cd: 999 }); return { tele, maxTt, fxd, hp0, hp: g.hp }; } await sl(15); } return { timeout: true, m: GT.debugMon().list.find(q => q.id === id) || null, g: GT.debugGun() }; }, id);
const sq = await SEQ('collector'), tele = sq && sq.tele, fxd = sq && sq.fxd, hit2 = sq && sq.hp, hp1 = sq && sq.hp0;
ok('the Collector walks up and telegraphs its swing', !!tele, sq);
ok('a red ground marker is drawn during the telegraph and the draw calls stay within 8', fxd && fxd.rings >= 1 && fxd.calls <= 8, fxd);
ok('the swing lands only after the telegraph (it ran about 1.2 s) and costs 40%', hit2 === hp1 - 40 && sq.maxTt >= 1.0, sq);
await ev(async () => { (await import('./levels/scarygta.js')).debugMonSet('collector', { cd: 999 }); });
const col = await at('collector'), hp300 = col.hp;
const shot = await ev(async () => { const GT = await import('./levels/scarygta.js'), E = await import('./core/engine.js'), V = new E.THREE.Vector3(); E.camera.getWorldPosition(V); const m = GT.debugMon().list.find(q => q.id === 'collector'); const o = [V.x, V.y, V.z], t = [m.x, 1.4, m.z], d = [t[0] - o[0], t[1] - o[1], t[2] - o[2]], l = Math.hypot(...d); GT.debugShoot('me', o, d.map(v => v / l)); return { dist: Math.hypot(m.x - V.x, m.z - V.z) }; });
const col2 = await wait(async () => { const m = await at('collector'); return m && m.hp < hp300 ? m : null; }, 15000);
ok('a pistol shot takes 25 HP off the Collector (host line of sight)', col2 && col2.hp === hp300 - 25, [shot, col2 && col2.hp]);
// zabicie: nagroda raz
const rew0 = await ev(async () => { const S = await import('./core/gtastore.js'), E = await import('./core/economy.js'); return { b: S.getBucks(), bones: E.SAVE.bones || 0, boss: S.getGta().boss }; });
await ev(async () => { const GT = await import('./levels/scarygta.js'); GT.debugMonSet('collector', { hp: 10, cd: 999, st: 'walk' }); });
await page.waitForTimeout(400);
await ev(async () => { const GT = await import('./levels/scarygta.js'), E = await import('./core/engine.js'), V = new E.THREE.Vector3(); E.camera.getWorldPosition(V); const m = GT.debugMon().list.find(q => q.id === 'collector'); const o = [V.x, V.y, V.z], t = [m.x, 1.4, m.z], d = [t[0] - o[0], t[1] - o[1], t[2] - o[2]], l = Math.hypot(...d); await new Promise(r => setTimeout(r, 400)); GT.debugShoot('me', o, d.map(v => v / l)); });
const dead = await wait(async () => { const m = await at('collector'); return m && m.st === 'dead' ? m : null; }, 15000);
ok('the Collector dies at 0 HP', !!dead, dead);
const rew1 = await wait(async () => { const r = await ev(async () => { const S = await import('./core/gtastore.js'); return { b: S.getBucks(), boss: S.getGta().boss, ach: (await import('./core/economy.js')).SAVE.achievements }; }); return r.boss.c === 1 ? r : null; }, 10000);
ok('the kill pays 3000 Bucks once and records the day', rew1 && rew1.b - rew0.b === 3000 && rew1.boss.c === 1 && rew1.boss.date.length === 10, [rew0, rew1 && rew1.b]);
const ach = await ev(async () => { const E = await import('./core/economy.js'); return JSON.stringify(E.SAVE.achievements || E.SAVE.ach || {}).includes('gta_boss'); });
ok('the gta_boss achievement is unlocked', ach === true);
// ten sam dzień: drugie zabicie nic nie płaci
await ev(async ([BX, BZ]) => { const GT = await import('./levels/scarygta.js'); GT.debugMonSpawn('collector', BX + 2, BZ + 2); GT.debugMonSet('collector', { cd: 999, hp: 0, st: 'dead', tt: 0, n: 77 }); }, [BX, BZ]);
await page.waitForTimeout(1500);
const rew2 = await ev(async () => (await import('./core/gtastore.js')).getBucks());
ok('a second Collector kill the same day pays nothing', rew2 === rew1.b, [rew2, rew1.b]);
// ----- WARDEN OF THE PIER -----
await ev(async () => { const GT = await import('./levels/scarygta.js'), w0 = (ms) => new Promise(r => setTimeout(r, ms)); for (let i = 0; i < 300 && GT.testState().busted >= 0; i++) await w0(100); });   // po Zbieraczu gracz może jeszcze czekać na odrodzenie: teleport w tym czasie kończyłby się odrodzeniem poza areną
await ev(async () => { const GT = await import('./levels/scarygta.js'), PL = await import('./core/player.js'), M = await import('./core/gtamonsters.js'); PL.setPlayerPosition(0.5, 1.2, 56); const w = M.wardenSpot(); GT.debugMonSpawn('warden', w.x, w.z); GT.debugMonSet('warden', { cd: 0 }); });
const sw = await SEQ('warden'), wt = sw && sw.tele;
ok('the Warden telegraphs on the pier where the player stands', wt && Math.hypot(wt.tx - 0.5, wt.tz - 56) < 1.5, sw);
ok('the Warden strike costs 25% only after the telegraph', sw && sw.hp === sw.hp0 - 25 && sw.maxTt >= 1.0 && sw.fxd && sw.fxd.rings >= 1, sw);
const wd = await at('warden'); ok('the Warden stays on its spot (it never walks)', wd && Math.abs(wd.z - 66) < 0.01, wd);
// ----- wszystkie trzy naraz: koszt rysowania -----
await ev(async ([BX, BZ]) => { const GT = await import('./levels/scarygta.js'); GT.debugMonSpawn('stalker', BX, BZ + 2); GT.debugMonSpawn('collector', BX + 4, BZ - 2); GT.debugMonSet('collector', { cd: 999, hp: 300, st: 'walk', n: 90 }); GT.debugMonSet('stalker', { cd: 999 }); }, [BX, BZ]);
await page.waitForTimeout(1200);
const all = await ev(async () => (await import('./levels/scarygta.js')).debugMonDraw());
ok('three monsters at once stay within 8 draw calls', all && all.calls <= 8, all);
// ----- gość: migawka (przez cleanBoss) odtwarza potwory u gościa; śmieci są ignorowane -----
const gu = await ev(async () => { const GT = await import('./levels/scarygta.js'), N = await import('./core/network.js'), MN = await import('./core/gtamonsters.js'); const snap = MN.snapMon([MN.newBoss('collector', -8, 60, 5), MN.newStalker(-6, 58, 6)]);
    N.NET.mode = 'guest'; GT.debugNet({ k: 'st', cops: [], bags: [], heats: {}, mn: snap }, 'host'); await new Promise(r => setTimeout(r, 800)); const a = GT.debugMon(); GT.debugNet({ k: 'st', cops: [], bags: [], heats: {}, mn: [['dragon', 1, 2, 3, 4, 'walk', 1, 0, 0, 0, 0, 0], 'x', null] }, 'host'); await new Promise(r => setTimeout(r, 300)); const b = GT.debugMon(); N.NET.mode = 'solo'; return { a: a.list.map(q => q.id), b: b.list.length, calls: a.fx.calls }; });
ok('a guest draws the monsters from the host snapshot and junk removes them', gu.a.join() === 'collector,stalker' && gu.b === 0, gu);
ok('no page errors', errors.length === 0, errors);
console.log(fails ? 'FAILED: ' + fails : 'gtamonsters: all checks passed'); await browser.close(); server.close(); process.exit(fails ? 1 : 0);
