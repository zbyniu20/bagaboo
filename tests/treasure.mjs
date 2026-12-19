// Test w przeglądarce: Skarb Upiora-Pirata od czystego zapisu (core/treasureclues.js, levels/cove.js, core/treasurelogic.js): butelka w lobby, drzwi COVE
// zamknięte bez mapy, sześć kawałków mapy tylko po kolei (miejsce na podłodze, poza przeszkodami, podniesienie podejściem), osiągnięcie mapy, wejście
// przez drzwi, kopanie prawdziwym klawiszem E (pusty kopiec, skrzynia), zamek symboli, nagrody, upiór łapie kopiącego, skarb tygodnia (raz na tydzień,
// nowy tydzień z ?coveday), reguły hosta i gościa, drzwi EXIT. Użycie: cd tests && CHROMIUM_PATH=... node treasure.mjs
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
const open = async (q) => {
    const page = await ctx.newPage(), errs = []; page.on('pageerror', (e) => errs.push('PAGEERROR ' + e.message)); page.on('console', (m) => { if (m.type() === 'error' && !/peerjs|favicon|Failed to load resource/i.test(m.text())) errs.push('CONSOLE ' + m.text().slice(0, 200)); });
    await page.goto(`http://localhost:${port}/?three=${V}&${q}`);
    await page.waitForFunction(() => /Ready|Could not/.test(document.getElementById('status').innerText), null, { timeout: 120000 });
    await page.click('#btnSolo', { timeout: 90000 }); await page.waitForTimeout(2500);
    await page.evaluate(async () => { const t = await import('./core/tutorial.js'); if (t.skipTutorial) t.skipTutorial(); });
    return { page, errs };
};
const ev = (page, fn, arg) => page.evaluate(fn, arg);
const wait = (page, ms) => page.waitForTimeout(ms);
const until = async (page, fn, ms) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await fn()) return true; await wait(page, 250); } return false; };
const tr = (page) => ev(page, async () => (await import('./core/economy.js')).getTreasure());
const wallet = (page) => ev(page, async () => (await import('./core/economy.js')).SAVE.wallet);
const owned = (page, key) => ev(page, async (k) => { const E = await import('./core/economy.js'); return E.SAVE.owned.includes(k); }, key);
const ach = (page, id) => ev(page, async (id) => !!(await import('./core/economy.js')).SAVE.achievements[id], id);
const lvl = (page) => ev(page, async () => (await import('./core/engine.js')).L.levelId);
const go = (page, id) => ev(page, async (id) => { const M = await import('./main.js'); await M.loadLevel(id); }, id);
const pos = (page, x, y, z) => ev(page, async ([x, y, z]) => { const P = await import('./core/player.js'); P.setPlayerPosition(x, y, z); }, [x, y, z]);
const cam = (page) => ev(page, async () => { const E = await import('./core/engine.js'); const v = new E.THREE.Vector3(); E.camera.getWorldPosition(v); return [v.x, v.y, v.z]; });
const clue = (page) => ev(page, async () => (await import('./core/treasureclues.js')).debugTreasure());
const cs = (page) => ev(page, async () => { const s = (await import('./levels/cove.js')).testState(); return s && JSON.parse(JSON.stringify(s)); });
const press = (page, id) => ev(page, async (id) => (await import('./levels/cove.js')).debugPress(id), id);
const ghost = (page, x, z) => ev(page, async ([x, z]) => (await import('./levels/cove.js')).debugGhost(x, z), [x, z]);
const net = (page, msg, from) => ev(page, async ([m, f]) => (await import('./levels/cove.js')).debugNet(m, f), [msg, from]);
const LOGIC = await (async () => { const { pathToFileURL } = await import('url'); return import(pathToFileURL(path.join(ROOT, 'core/treasurelogic.js')).href); })();
const M = LOGIC.MOUNDS;
// Kopanie prawdziwym klawiszem E przy kopcu m, upiór trzymany daleko; kończy się, gdy kopiec jest wykopany albo minął czas
async function dig(page, m, ms) {
    await pos(page, M[m].x + 0.3, 1.0, M[m].z + 0.3); await wait(page, 300);
    await page.keyboard.down('KeyE');
    const okDug = await until(page, async () => { await ghost(page, 19, -17); const s = await cs(page); return s && s.dug[m] === 1; }, ms || 90000);
    await page.keyboard.up('KeyE'); return okDug;
}

let { page, errs } = await open('coveday=2026-12-21');
// ---------- lobby od czystego zapisu ----------
let t = await tr(page), c = await clue(page);
ok('a fresh save has no map and the lobby shows the bottle by the barrel', t.step === 0 && !t.done && c && c.id === 'lobby' && c.bottle === true && !c.broken, { t, c });
await pos(page, -14.2, 1.0, LOGIC.DOOR[1]); await wait(page, 1500);
ok('the COVE door stays shut without the whole map', (await lvl(page)) === 'lobby');
await pos(page, LOGIC.BOTTLE[0] + 3, 1.0, LOGIC.BOTTLE[2]); await wait(page, 800);
ok('the bottle is not taken from 3 m away', (await tr(page)).step === 0);
await pos(page, LOGIC.BOTTLE[0] + 0.7, 1.0, LOGIC.BOTTLE[2]); await until(page, async () => (await tr(page)).step === 1, 8000);
t = await tr(page); c = await clue(page);
ok('walking up to the bottle takes it: step 1 and the bottle is gone', t.step === 1 && c.bottle === false, { t, c });

// ---------- kawałki mapy ----------
await go(page, 'nursery'); await wait(page, 800);
c = await clue(page);
ok('out of order: the Nursery has no piece while the Cemetery piece is next', c && c.id === 'nursery' && c.piece === null && !c.broken, c);
for (let i = 0; i < LOGIC.CHAIN.length; i++) {
    const q = LOGIC.CHAIN[i], [x, , z] = q.p;
    await go(page, q.level); await wait(page, 900);
    c = await clue(page);
    const spot = await ev(page, async ([x, z]) => {
        const E = await import('./core/engine.js'), V = E.THREE.Vector3, L = E.L;
        const inside = [0.3, 1.0, 1.6].some(y => L.obstacles.some(o => o.box3 && o.box3.containsPoint(new V(x, y, z))));
        const meshes = []; L.root.traverse(o => { if (o.isMesh && o.visible) meshes.push(o); });
        const rc = new E.THREE.Raycaster(new V(x + 0.4, 0.6, z + 0.4), new V(0, -1, 0), 0, 2), hit = rc.intersectObjects(meshes, false)[0];
        return { inside, floor: hit ? hit.point.y : null, floorY: L.floorY };
    }, [x, z]);
    ok(q.level + ': the piece is shown, on the floor and not inside a wall or prop', c && c.piece === true && !c.broken && !spot.inside && spot.floor !== null && Math.abs(spot.floor) < 0.15, { c, spot });
    await pos(page, x + 2.6, 1.0, z); await wait(page, 600);
    ok(q.level + ': not taken from 2.6 m away', (await tr(page)).step === i + 1);
    await pos(page, x, 1.0, z); await until(page, async () => (await tr(page)).step === i + 2, 8000);
    t = await tr(page); c = await clue(page);
    ok(q.level + ': walking onto it takes piece ' + (i + 1) + ' (' + q.sym + ')', t.step === i + 2 && c.piece === false, { t, c });
}
await wait(page, 1800);
ok('the whole map gives the Map maker achievement and the skull patch', (await ach(page, 'pirate_map')) && (await owned(page, 'glasses:skullpatch')) && !(await ach(page, 'pirate_gold')));

// ---------- drzwi COVE i pierwszy skarb ----------
await go(page, 'lobby'); await wait(page, 800);
await pos(page, -14.2, 1.0, LOGIC.DOOR[1]);
ok('with the whole map, walking into the COVE door loads the cove', await until(page, async () => (await lvl(page)) === 'cove', 20000));
await wait(page, 1500);
let s = await cs(page);
ok('the cove starts in first-treasure mode for week 2973 with the first-clue mound', s && s.mode === 'first' && s.week === 2973 && s.target === LOGIC.FIRST_MOUND && s.ph === 'hunt', s);
await pos(page, 0, 1.0, 12); await page.keyboard.down('KeyE'); await wait(page, 1500); await page.keyboard.up('KeyE');
ok('holding E far from every mound digs nothing', (await cs(page)).work.every(w => w === 0));
const w0 = await wallet(page);
ok('a wrong mound dug with E is only junk', await dig(page, 1) && (s = await cs(page)).ph === 'hunt' && !s.chest, s);
ok('the right mound dug with E brings up the chest with its lock', await dig(page, LOGIC.FIRST_MOUND) && (s = await cs(page)).ph === 'lock' && s.chest, s);
await wait(page, 600);
// Host: symbol od gościa liczy się tylko przy skrzyni
const hostSym = await ev(page, async ([tx, tz]) => {
    const N = await import('./core/network.js'), Cv = await import('./levels/cove.js'), prev = N.NET.mode, out = {};
    N.NET.mode = 'host'; N.playersState.peerFar = { lvl: 'cove', head: { p: [0, 1.6, 12] } }; N.playersState.peerNear = { lvl: 'cove', head: { p: [tx + 1, 1.6, tz] } };
    Cv.debugNet({ k: 'a', a: { k: 'sym', v: 'skull' } }, 'peerFar'); out.far = Cv.testState().code;
    Cv.debugNet({ k: 'a', a: { k: 'sym', v: 'skull' } }, 'peerNear'); out.near = Cv.testState().code;
    Cv.debugNet({ k: 'a', a: { k: 'sym', v: 'gold' } }, 'peerNear'); out.junk = Cv.testState().code;
    Cv.debugNet({ k: 'a', a: { k: 'sym', v: 'moon' } }, 'peerNear'); out.wrong = Cv.testState().code; out.chase = Cv.testState().ghost.chase;
    N.NET.mode = prev; delete N.playersState.peerFar; delete N.playersState.peerNear; return out;
}, [M[LOGIC.FIRST_MOUND].x, M[LOGIC.FIRST_MOUND].z]);
ok('host: a lock symbol counts only from a player at the chest, junk symbols are dropped', hostSym.far === 0 && hostSym.near === 1 && hostSym.junk === 1, hostSym);
ok('host: a wrong symbol from a guest resets the lock and sends the ghost after that guest, not the host', hostSym.wrong === 0 && hostSym.chase === 'peerNear', hostSym);
await press(page, 's_moon');
ok('a wrong symbol resets the lock', (await cs(page)).code === 0);
for (const q of LOGIC.CHAIN.slice(0, 5)) await press(page, 's_' + q.sym);
ok('five right symbols in map order: 5 / 6 and still locked', (s = await cs(page)).code === 5 && s.ph === 'lock', s);
await press(page, 's_' + LOGIC.CHAIN[5].sym);
ok('the sixth symbol opens the chest', await until(page, async () => { const q = await cs(page); return q.ph === 'open' && q.rewarded; }, 10000));
await wait(page, 1800);
t = await tr(page);
ok('first treasure: +1500 bones, done in the save, Blackbones\' gold and the ghost captain hat', (await wallet(page)) === w0 + 1500 && t.done && (await ach(page, 'pirate_gold')) && (await owned(page, 'hat:ghostcaptain')), { w: await wallet(page), w0, t });

// ---------- skarb tygodnia: sieć, upiór, rekord ----------
await go(page, 'cove'); await wait(page, 1500);
s = await cs(page);
const tgt = LOGIC.weekMound(2973), other = [0, 1, 2, 3, 4, 5, 6, 7].filter(m => m !== tgt), mA = other[0], mB = other[1];
ok('after the first chest the cove gives the treasure of the week (2973)', s.mode === 'week' && s.week === 2973 && s.target === tgt && s.ph === 'hunt' && !s.chest, s);
const host = await ev(page, async ([a, ax, az]) => {
    const N = await import('./core/network.js'), Cv = await import('./levels/cove.js'), prev = N.NET.mode, out = {}, W = () => Cv.testState().work[a];
    N.NET.mode = 'host';
    N.playersState.pFar = { lvl: 'cove', head: { p: [0, 1.6, 12] } }; N.playersState.pNear = { lvl: 'cove', head: { p: [ax + 0.5, 1.6, az] } }; N.playersState.pLobby = { lvl: 'lobby', head: { p: [ax, 1.6, az] } };
    Cv.debugNet({ k: 'a', a: { k: 'dig', m: a, w: 0.8 } }, 'pFar'); out.far = W();
    Cv.debugNet({ k: 'a', a: { k: 'dig', m: a, w: 0.8 } }, 'pLobby'); out.lobby = W();
    for (const bad of [null, { k: 'a', a: { k: 'dig', m: 99, w: 1 } }, { k: 'a', a: { k: 'dig', m: a, w: -1 } }, { k: 'a', a: 'x' }, { k: 'zz' }, 5]) Cv.debugNet(bad, 'pNear');
    out.junk = W(); out.unknown = (Cv.debugNet({ k: 'a', a: { k: 'dig', m: a, w: 0.8 } }, 'nobody'), W());
    for (let i = 0; i < 10; i++) Cv.debugNet({ k: 'a', a: { k: 'dig', m: a, w: 5 } }, 'pNear');
    out.burst = W();
    N.NET.mode = prev; for (const k of ['pFar', 'pNear', 'pLobby']) delete N.playersState[k]; return out;
}, [mA, M[mA].x, M[mA].z]);
ok('host: digging from far away, from another level, by unknown peers or with junk actions does nothing', host.far === 0 && host.lobby === 0 && host.junk === 0 && host.unknown === 0, host);
ok('host: ten instant dig actions add at most one action of work (rate cap)', host.burst > 0 && host.burst <= LOGIC.TREASURE.MAX_ACT + 1e-9, host);
const guest = await ev(page, async () => {
    const N = await import('./core/network.js'), Cv = await import('./levels/cove.js'), prev = N.NET.mode, out = {};
    const good = { ph: 'hunt', t: 12, work: [0, 0, 0, 0, 0, 0, 0, 0.5], dug: [0, 0, 0, 0, 0, 0, 0, 0], code: 0, g: { x: 5, z: 5, c: '' } };
    N.NET.mode = 'guest'; Cv.debugNet({ k: 'st', s: good }, 'host'); const a = Cv.testState(); out.good = a.work[7] === 0.5 && a.ghost.x === 5;
    Cv.debugNet({ k: 'st', s: { ...good, ph: 'win', work: [9] } }, 'host'); out.bad = Cv.testState().work[7] === 0.5 && Cv.testState().ph === 'hunt';
    Cv.debugNet({ k: 'st', s: { ...good, work: [0, 0, 0, 0, 0, 0, 0, 0] } }, 'host');
    N.NET.mode = prev; return out;
});
ok('guest: a clean host state is applied, a bad one is ignored', guest.good && guest.bad, guest);
// Upiór łapie kopiącego: wraca do łodzi, kopiec traci połowę pracy
await pos(page, M[mB].x + 0.3, 1.0, M[mB].z + 0.3); await wait(page, 300);
await page.keyboard.down('KeyE');
await until(page, async () => { await ghost(page, 19, -17); return (await cs(page)).work[mB] >= 2; }, 60000);
await page.keyboard.up('KeyE');
const before = (await cs(page)).work[mB];
await ghost(page, M[mB].x + 0.5, M[mB].z + 0.3);
await until(page, async () => { const p = await cam(page); return Math.hypot(p[0] - 0, p[2] - 12) < 2; }, 10000);
s = await cs(page); const p1 = await cam(page);
ok('the ghost catches a digger: back to the boat and the mound loses half its work', Math.hypot(p1[0], p1[2] - 12) < 2 && s.work[mB] < before * 0.6 && s.work[mB] > 0, { before, s: s.work[mB], p1 });
const w1 = await wallet(page);
ok('the weekly mound dug with E opens the chest at once', await dig(page, tgt) && await until(page, async () => { const q = await cs(page); return q.ph === 'open' && q.rewarded; }, 10000));
await wait(page, 800);
t = await tr(page);
ok('treasure of the week: +300 bones, week 2973 in the save, a best time', (await wallet(page)) === w1 + 300 && t.wk === 2973 && t.weeks === 1 && t.best > 0, { t, w: await wallet(page), w1 });
await go(page, 'cove'); await wait(page, 1200);
const w2 = await wallet(page);
ok('the same week again: same mound, chest opens but no second reward', await dig(page, tgt) && await until(page, async () => (await cs(page)).rewarded, 10000) && (await wallet(page)) === w2 && (await tr(page)).weeks === 1);
// ---------- EXIT ----------
const exit = await ev(page, async () => { const E = await import('./core/engine.js'); const p = E.L.portals.find(q => q.target === 'lobby'); if (!p) return null; const c = new E.THREE.Vector3(); p.box3.getCenter(c); return [c.x, c.z]; });
await pos(page, exit[0], 1.0, exit[1]);
ok('the EXIT door takes you back to the lobby next to the COVE door', await until(page, async () => (await lvl(page)) === 'lobby', 20000) && await until(page, async () => { const p = await cam(page); return Math.hypot(p[0] + 12.4, p[2] - LOGIC.DOOR[1]) < 2; }, 5000));
ok('no page errors (week 2973)', errs.length === 0, errs.slice(0, 5));
await page.close();

// ---------- nowy tydzień ----------
({ page, errs } = await open('coveday=2026-12-28'));
t = await tr(page);
ok('the save survives a reload (map whole, first chest done, week 2973 found)', t.done && t.wk === 2973 && t.weeks === 1, t);
await go(page, 'cove'); await wait(page, 1500);
s = await cs(page);
ok('a new Monday: week 2974 with its own mound', s.mode === 'week' && s.week === 2974 && s.target === LOGIC.weekMound(2974), s);
const w3 = await wallet(page);
ok('the new week pays again (+300, two weeks found)', await dig(page, s.target) && await until(page, async () => (await cs(page)).rewarded, 10000) && (await wallet(page)) === w3 + 300 && (await tr(page)).weeks === 2);
ok('no page errors (week 2974)', errs.length === 0, errs.slice(0, 5));
console.log(fails ? fails + ' FAILED' : 'treasure: all ok');
await browser.close(); server.close(); process.exit(fails ? 1 : 0);
