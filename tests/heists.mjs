// Test w przeglądarce: Scary GTA: napady na jubilera i stację (gabloty, kasa, alarm, wypłata raz na dobę, blokada wypłaty w rundzie, żądanie gościa ev heist). Użycie: CHROMIUM_PATH=... node heists.mjs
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
    const G = await import('./levels/scarygta.js'), E = await import('./core/economy.js'), P = await import('./core/player.js'), ST = await import('./core/gtastore.js'), HS = await import('./core/gtaheists.js'), N = await import('./core/network.js');
    const out = {}, S = G.testState(), sp = G.debugHeistSpots(), nowDate = E.dailyDate();
    const reset = () => { ST.setGta(Object.assign({}, ST.getGta(), { heists: HS.newHeists() })); S.sim.reset(); S.gm.phase = 'free'; };
    const w = (ms) => new Promise(r => setTimeout(r, ms));
    let cur = [];
    await G.debugGtaTouch(() => cur);   // dłonie podstawiane przez test
    // ----- jubiler -----
    reset(); const jc = HS.centerOf(sp.jewelry.b), cs = sp.jewelry.cases; P.setPlayerPosition(jc.x, 1.2, jc.z); await w(300);
    out.idle = G.debugHeists(); const w0 = E.SAVE.wallet; E.SAVE.wallet = w0;
    cur = [[cs[0].x, cs[0].y, cs[0].z]]; G.debugHeistStep(2, 0.1); cur = []; const started = G.debugHeists(); out.heat1 = S.sim.heats.me ? S.sim.heats.me.v : 0;
    G.debugHeistStep(30, 0.1); out.mid = G.debugHeists();
    cur = [[cs[1].x, cs[1].y, cs[1].z]]; G.debugHeistStep(2, 0.1); cur = []; out.two = G.debugHeists();
    const before = E.SAVE.wallet; cur = [[cs[2].x, cs[2].y, cs[2].z]]; G.debugHeistStep(2, 0.1); cur = []; out.done = { gain: E.SAVE.wallet - before, saved: ST.getGta().heists.done.slice(), state: G.debugHeists().jewelry.ph };
    out.started = { ph: started.jewelry.ph, bar: started.bar, mesh: started.mesh };
    // drugi raz tego samego dnia: dotyk niczego nie wypłaca
    G.debugHeistStep(120, 0.1); const b2 = E.SAVE.wallet; cur = [[cs[0].x, cs[0].y, cs[0].z]]; G.debugHeistStep(5, 0.1); cur = []; G.debugHeistStep(250, 0.1); out.again = { gain: E.SAVE.wallet - b2, ph: G.debugHeists().jewelry.ph };
    // ----- jubiler: czas mija, porażka -----
    reset(); cur = [[cs[0].x, cs[0].y, cs[0].z]]; G.debugHeistStep(2, 0.1); cur = []; G.debugHeistStep(250, 0.1); out.fail = { ph: G.debugHeists().jewelry.ph, saved: ST.getGta().heists.done.length };
    // ----- stacja -----
    reset(); const gcn = HS.centerOf(sp.gas.b), t = sp.gas.till; P.setPlayerPosition(t.x, 1.2, t.z - 1); await w(300); G.debugHeistStep(130, 0.1);
    const g0 = E.SAVE.wallet; cur = [[t.x, t.y, t.z]]; G.debugHeistStep(2, 0.1); cur = []; out.gstart = { ph: G.debugHeists().gas.ph, bar: G.debugHeists().bar };
    P.setPlayerPosition(t.x + 6, 1.2, t.z); await w(200); G.debugHeistStep(2, 0.1); out.gfail = G.debugHeists().gas.ph;
    G.debugHeistStep(130, 0.1); P.setPlayerPosition(t.x, 1.2, t.z - 1); await w(200); cur = [[t.x, t.y, t.z]]; G.debugHeistStep(2, 0.1); cur = []; G.debugHeistStep(30, 0.1); out.gmid = Math.round(G.debugHeists().barScale * 100) / 100; G.debugHeistStep(50, 0.1);
    out.gdone = { gain: E.SAVE.wallet - g0, saved: ST.getGta().heists.done.slice() };
    // ----- w rundzie trybu wypłaty nie ma -----
    reset(); G.debugHeistStep(130, 0.1); S.gm.phase = 'run'; const r0 = E.SAVE.wallet; cur = [[t.x, t.y, t.z]]; G.debugHeistStep(2, 0.1); cur = []; G.debugHeistStep(80, 0.1); out.round = { gain: E.SAVE.wallet - r0, saved: ST.getGta().heists.done.length }; S.gm.phase = 'free';
    // ----- gość prosi hosta o alarm: tylko z bliska i z limitem 5 s -----
    N.NET.mode = 'host'; P.setPlayerPosition(-70, 1.2, 40);
    N.playersState['g1'] = { lvl: 'scarygta', head: { p: [jc.x + 1, 1.6, jc.z] }, h1: { p: [0, 0, 0] }, h2: { p: [0, 0, 0] } }; await w(500);
    S.sim.heats['g1'] = { v: 0, seenT: 99 }; G.debugNet({ k: 'ev', kind: 'heist' }, 'g1'); const h1 = S.sim.heats['g1'].v; G.debugNet({ k: 'ev', kind: 'heist' }, 'g1'); const h2 = S.sim.heats['g1'].v;
    N.playersState['g1'].head.p = [0, 1.6, 0]; S.alarmAt['g1'] = 0; S.sim.heats['g2x'] = { v: 0, seenT: 99 }; G.debugNet({ k: 'ev', kind: 'heist' }, 'g1'); const h3 = S.sim.heats['g1'].v;
    out.guest = { near: h1, again: h2, far: h3 };
    // ----- nowe dzielnice: jubiler x0,8, kasyno (8 s), sklep (5 s), osobne dziennie per budynek, limit łączny, żądanie gościa z id -----
    G.debugHeistStep(260, 0.1); out.count = G.debugHeists().count;
    reset(); const nj = sp['jewelry@6,0,1'], njc = HS.centerOf(nj.b), nc = nj.cases; P.setPlayerPosition(njc.x, 1.2, njc.z); await w(300); G.debugHeistStep(130, 0.1);
    const nw0 = E.SAVE.wallet, nb0 = ST.getBucks(); for (const c of nc) { cur = [[c.x, c.y, c.z]]; G.debugHeistStep(2, 0.1); } cur = [];
    out.newJewel = { gain: E.SAVE.wallet - nw0, bucks: ST.getBucks() - nb0, saved: ST.getGta().heists.done.slice(), ph: G.debugHeists()['jewelry@6,0,1'].ph };
    const till = (id, secs, key) => { const t = sp[id].till, c = HS.centerOf(sp[id].b); return { t, c }; };
    reset(); const cg = sp['casino@4,4,1'], ct = cg.till; P.setPlayerPosition(ct.x, 1.2, ct.z); await w(300); G.debugHeistStep(130, 0.1);
    S.sim.heats.me = { v: 0, seenT: 99 }; const cw0 = E.SAVE.wallet, cb0 = ST.getBucks(), ch0 = S.sim.heats.me ? S.sim.heats.me.v : 0; cur = [[ct.x, ct.y, ct.z]]; G.debugHeistStep(2, 0.1); cur = []; out.casStart = G.debugHeists()['casino@4,4,1'].ph; out.casHeat = (S.sim.heats.me ? S.sim.heats.me.v : 0) - ch0; out.casRaw = [ch0, S.sim.heats.me && S.sim.heats.me.v];
    G.debugHeistStep(70, 0.1); out.casMid = { ph: G.debugHeists()['casino@4,4,1'].ph, gain: E.SAVE.wallet - cw0 }; G.debugHeistStep(15, 0.1);
    out.casDone = { gain: E.SAVE.wallet - cw0, bucks: ST.getBucks() - cb0, saved: ST.getGta().heists.done.slice() };
    reset(); const sh = sp['shop@8,0,1'], st2 = sh.till; P.setPlayerPosition(st2.x, 1.2, st2.z); await w(300); G.debugHeistStep(130, 0.1);
    const sw0 = E.SAVE.wallet, sb0 = ST.getBucks(); cur = [[st2.x, st2.y, st2.z]]; G.debugHeistStep(2, 0.1); cur = []; G.debugHeistStep(35, 0.1); out.shopMid = G.debugHeists()['shop@8,0,1'].ph; G.debugHeistStep(20, 0.1);
    out.shopDone = { gain: E.SAVE.wallet - sw0, bucks: ST.getBucks() - sb0, saved: ST.getGta().heists.done.slice() };
    // limit dzienny: osiem innych napadów zrobionych dziś = dziewiąty nie płaci
    reset(); const others = Object.keys(sp).filter(k => k !== 'shop@8,3,1').slice(0, 8); ST.setGta(Object.assign({}, ST.getGta(), { heists: { date: nowDate, done: others } }));
    const sl = sp['shop@8,3,1'], slt = sl.till; P.setPlayerPosition(slt.x, 1.2, slt.z); await w(300); G.debugHeistStep(130, 0.1);
    const lw0 = E.SAVE.wallet, lb0 = ST.getBucks(); cur = [[slt.x, slt.y, slt.z]]; G.debugHeistStep(2, 0.1); cur = []; G.debugHeistStep(70, 0.1);
    out.limit = { ph: G.debugHeists()['shop@8,3,1'].ph, gain: E.SAVE.wallet - lw0, bucks: ST.getBucks() - lb0, saved: ST.getGta().heists.done.length };
    // żądanie gościa z id: tylko dla budynku, przy którym stoi
    reset(); N.NET.mode = 'host'; P.setPlayerPosition(-70, 1.2, 40); const cc = HS.centerOf(cg.b), jc2 = HS.centerOf(nj.b);
    N.playersState['g2'] = { lvl: 'scarygta', head: { p: [cc.x + 1, 1.6, cc.z] }, h1: { p: [0, 0, 0] }, h2: { p: [0, 0, 0] } }; await w(500);
    S.sim.heats['g2'] = { v: 0, seenT: 99 }; G.debugNet({ k: 'ev', kind: 'heist', id: 'jewelry@6,0,1' }, 'g2'); const w1 = S.sim.heats['g2'].v;
    G.debugNet({ k: 'ev', kind: 'heist', id: 'casino@4,4,1' }, 'g2'); const w2 = S.sim.heats['g2'].v; S.alarmAt['g2'] = 0; G.debugNet({ k: 'ev', kind: 'heist', id: 'casino@9,9,9' }, 'g2'); const w3 = S.sim.heats['g2'].v;
    out.guestId = { wrongBuilding: w1, right: w2, junk: w3 };
    delete N.playersState['g2'];
    out.draw = G.debugHeists().draw;
    await G.debugGtaTouch(null);
    return out;
} catch (e) { return { err: String(e && e.stack || e).slice(0, 800) }; } });
if (R.err) { console.log(R.err); process.exit(1); }
ok('both jobs are idle at the start and the static mesh is in the level', R.idle && R.idle.jewelry.ph === 'idle' && R.idle.gas.ph === 'idle' && R.idle.mesh && R.draw === 2, [R.idle, R.draw]);
ok('touching the first case starts the jewelry job: alarm heat, a progress bar, the job is running', R.started.ph === 'run' && R.started.bar && R.heat1 >= 30, [R.started, R.heat1]);
ok('the job keeps running while you hesitate, and all three cases pay 150 once and save the day', R.mid.jewelry.ph === 'run' && R.two.jewelry.hit.filter(Boolean).length === 2 && R.done.gain === 150 && R.done.saved.join() === 'jewelry' && R.done.state === 'cool', [R.mid, R.two, R.done]);
ok('robbing the same place again the same day pays nothing', R.again.gain === 0 && R.again.ph === 'idle', R.again);
ok('letting the 20 s window run out fails the jewelry job and saves nothing', R.fail.ph === 'cool' && R.fail.saved === 0, R.fail);
ok('the gas station job needs a hand on the till and you near it; walking away fails it', R.gstart.ph === 'run' && R.gstart.bar && R.gfail === 'cool', [R.gstart, R.gfail]);
ok('staying by the till for 6 s fills the bar and pays 100', R.gmid > 0.1 && R.gmid < 1.5 && R.gdone.gain === 100 && R.gdone.saved.includes('gas'), [R.gmid, R.gdone]);
ok('during a mode round the job can be finished but nothing is paid or saved', R.round.gain === 0 && R.round.saved === 0, R.round);
ok('a guest request for the alarm heats only near the building and only once per 5 s', R.guest.near >= 30 && R.guest.again === R.guest.near && R.guest.far === R.guest.near, R.guest);
ok('at least 20 heist places exist in the level (6 jewelers, 7 stations, 2 casinos, 5 shops) with one merged mesh', R.count >= 20, R.count);
ok('a new jewelry store pays x0.8 (120 + 2000 Bucks) and is saved under its own building id', R.newJewel.gain === 120 && R.newJewel.bucks === 2000 && R.newJewel.saved.join() === 'jewelry@6,0,1' && R.newJewel.ph === 'cool', R.newJewel);
ok('the casino cage needs 8 s by the till (still running at 7 s), then pays 200 + 3000 Bucks and the alarm adds 40 heat', R.casStart === 'run' && R.casMid.ph === 'run' && R.casMid.gain === 0 && R.casDone.gain === 200 && R.casDone.bucks === 3000 && R.casDone.saved.join() === 'casino@4,4,1' && R.casHeat >= 38, [R.casStart, R.casMid, R.casDone, R.casHeat, R.casRaw]);
ok('a corner shop register needs 5 s and pays 50 + 800 Bucks', R.shopMid === 'run' && R.shopDone.gain === 50 && R.shopDone.bucks === 800 && R.shopDone.saved.join() === 'shop@8,0,1', [R.shopMid, R.shopDone]);
ok('after 8 paid jobs in one day the ninth place pays nothing and saves nothing', R.limit.gain === 0 && R.limit.bucks === 0 && R.limit.saved === 8, R.limit);
ok('a guest alarm request with a heist id heats only for the building the guest stands in', R.guestId.wrongBuilding === 0 && R.guestId.right >= 38 && R.guestId.junk === R.guestId.right, R.guestId);
ok('no page errors', errors.length === 0, errors);
await browser.close(); server.close();
if (fails) { console.log(fails + ' check(s) failed'); process.exit(1); } console.log('heists: all checks passed');
