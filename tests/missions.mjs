// Test w przeglądarce: Scary GTA: misje fabularne (łańcuch 6 zleceń, detektory z haka debugMission, nagrody raz, bramki mutatora i rundy, zapis, telefon). Użycie: CHROMIUM_PATH=... node missions.mjs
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
await page.waitForFunction(() => { const b = document.getElementById('btnSolo'); return b && !b.disabled; }, null, { timeout: 120000 }); await page.evaluate(() => document.getElementById('btnSolo').click());   // klik z JS: pod dużym obciążeniem (inne testy) Playwright nie doczeka się "stabilnego" przycisku
await page.waitForTimeout(1500);
let fails = 0; const ok = (name, cond, extra) => { if (cond) console.log('ok  ', name); else { fails++; console.log('FAIL', name, extra === undefined ? '' : JSON.stringify(extra)); } };
const SP = process.env.SHOTDIR || '';
const ev = (fn, arg) => page.evaluate(fn, arg);
await ev(async () => { const M = await import('./main.js'); await M.loadLevel('scarygta'); });
await page.waitForTimeout(6000);
const w = (ms) => page.waitForTimeout(ms);
await ev(async () => { (await import('./levels/scarygta.js')).debugGtaNight('calm', 1e9); });

// ----- cały łańcuch: każda misja po kolei, nagrody raz, osiągnięcie na końcu -----
const r1 = await ev(async () => {
    const G = await import('./levels/scarygta.js'), E = await import('./core/economy.js'), GS = await import('./core/gtastore.js'), S = G.testState();
    for (let i = 0; i < 600 && S.busted >= 0; i++) await new Promise(r => setTimeout(r, 100));
    S.gm = Object.assign({}, S.gm, { phase: 'idle' }); GS.setGta(Object.assign({}, GS.getGta(), { missions: { done: [], active: 'delivery', step: 0 }, bucks: 0 }));
    const T = G.debugMission().targets, at = (p, o) => Object.assign({ x: p.x, z: p.z }, o || {});
    const seq = [
        ['delivery', [at(T.pkgA), at(T.pkgB)]],
        ['wheels', [{ car: T.car.id }, at(T.plaza, { car: T.car.id })]],
        ['bank', [{ bags: ['bank'] }, at(T.exit, { bags: ['bank'] })]],
        ['pursuit', Array.from({ length: 10 }, () => ({ stars: 4 }))],
        ['convoy', [{ down: 1 }, { down: 1 }, { down: 1 }]],
        ['finale', [{ caseSolved: true }, at(T.exit)]]
    ];
    const log = [], w0 = E.SAVE.wallet; let first = null;
    for (const [id, evs] of seq) {
        const info0 = G.debugMission().info; if (info0.id !== id) { log.push('wrong active ' + info0.id + ' expected ' + id); break; }
        for (const e of evs) { const dt = id === 'pursuit' ? 10 : 0.1; const r = G.debugMission(e, id === 'pursuit' ? 0.5 : dt); if (id === 'pursuit') for (let k = 0; k < 20; k++) G.debugMission(e, 0.5); if (!first) first = r.info; }
        log.push(id + ':' + G.debugMission().missions.done.length);
    }
    const end = G.debugMission(), bucks = GS.getBucks(), wallet = E.SAVE.wallet - w0;
    const again = G.debugMission(at(T.exit, { caseSolved: true })); const bucks2 = GS.getBucks();
    return { log, end: end.missions, bucks, wallet, again: bucks2 - bucks, ach: !!(E.SAVE.achievements && E.SAVE.achievements.gta_campaign), owned: E.SAVE.owned.includes('hat:campaignhat'), first };
});
ok('six missions complete in order with their detectors', r1.log.join() === 'delivery:1,wheels:2,bank:3,pursuit:4,convoy:5,finale:6', r1);
ok('rewards were paid (Bucks and Bagabucks), the chain is closed, a repeat pays nothing', r1.bucks >= 1500 + 1800 + 2500 + 2200 + 2800 + 5000 + 3000 && r1.wallet >= 50 + 60 + 80 + 70 + 90 + 200 + 150 && r1.end.active === '' && r1.again === 0, r1);
ok('the campaign achievement is unlocked and grants the locked hat', r1.ach && r1.owned, r1);
// ----- porażka kroku, zapis kroku, bramki mutatora i rundy -----
const r2 = await ev(async () => {
    const G = await import('./levels/scarygta.js'), GS = await import('./core/gtastore.js'), M = await import('./core/mutators.js'), S = G.testState();
    GS.setGta(Object.assign({}, GS.getGta(), { missions: { done: [], active: 'delivery', step: 0 }, bucks: 0 }));
    const T = G.debugMission().targets, at = (p, o) => Object.assign({ x: p.x, z: p.z }, o || {});
    const a = G.debugMission(at(T.pkgA)), saved = GS.gtaMissions().step;
    const f = G.debugMission(at(T.pkgB, { stars: 3 })), back = GS.gtaMissions().step;
    S.gm = Object.assign({}, S.gm, { phase: 'run', mode: 'coop' }); const inRound = G.debugMission(at(T.pkgA)); const roundStep = GS.gtaMissions().step;
    S.gm = Object.assign({}, S.gm, { phase: 'idle' }); M.setMutatorChoice('scarygta', 'dark'); M.beginRun('scarygta', false); const mut = G.debugMission(at(T.pkgA)); M.setMutatorChoice('scarygta', 'off'); M.beginRun('scarygta', false);
    const bucks = GS.getBucks();
    return { saved, failWhy: f.events[0] && f.events[0].why, back, gatedRound: inRound.gated, roundStep, gatedMut: mut.gated, bucks };
});
ok('a step is saved when it changes, a failure sends you back, and a round or a mutator pauses the missions', r2.saved === 1 && r2.failWhy === 'heat' && r2.back === 0 && r2.gatedRound && r2.roundStep === 0 && r2.gatedMut && r2.bucks === 0, r2);
// ----- telefon: aktywna misja i cel -----
const r3 = await ev(async () => { const G = await import('./levels/scarygta.js'), GS = await import('./core/gtastore.js'); GS.setGta(Object.assign({}, GS.getGta(), { missions: { done: [], active: 'delivery', step: 0 } })); const d = G.debugMission(); const MS = await import('./core/gtamissions.js'); return { info: d.info, pts: MS.missionPoints(d.info.id, d.info.step, d.targets) }; });
ok('the phone info has the active mission, its step text and a target point', r3.info.id === 'delivery' && r3.info.text.length > 10 && r3.pts.length === 1, r3);
ok('no page errors', errors.length === 0, errors);
console.log(fails ? 'FAILED: ' + fails : 'missions: all checks passed'); await browser.close(); server.close(); process.exit(fails ? 1 : 0);
