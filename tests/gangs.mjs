// Test w przeglądarce: Scary GTA: gangi i dzielnice (terytoria, patrole przy wrogości, strzały i obrażenia 25, sojusznik, neutral, poza terytorium, zabicie członka podnosi wrogość, migawka gości, telefon, +2 wywołania rysowania). Użycie: CHROMIUM_PATH=... node gangs.mjs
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
await page.waitForFunction(() => !document.getElementById('btnSolo').disabled, null, { timeout: 900000 });   // lobby ładuje się długo przy obciążonej maszynie
await page.evaluate(() => document.getElementById('btnSolo').click());
await page.waitForTimeout(1500);
let fails = 0; const ok = (name, cond, extra) => { if (cond) console.log('ok  ', name); else { fails++; console.log('FAIL', name, extra === undefined ? '' : JSON.stringify(extra)); } };
const SP = process.env.SHOTDIR || '';
const ev = (fn, arg) => page.evaluate(fn, arg);
await ev(async () => { const M = await import('./main.js'); await M.loadLevel('scarygta'); });
await page.waitForTimeout(6000);

const R = await ev(async () => { try {
    const G = await import('./levels/scarygta.js'), GA = await import('./core/gtagangs.js'), ST = await import('./core/gtastore.js'), P = await import('./core/player.js'), E = await import('./core/engine.js'), CAI = await import('./core/cityai.js');
    const S = G.testState(), out = {}, w = (ms) => new Promise(r => setTimeout(r, ms)), graph = CAI.streetGraph();
    const setRep = (o) => ST.setGta(Object.assign({}, ST.getGta(), { rep: GA.normalizeRep(o) }));
    // ulica wewnątrz terytorium gangu, z której widać pierścień pojawiania (spawnSpot) i sąsiedni węzeł w odległości 22 m
    const nodeIn = (gang) => { for (let i = 0; i < graph.nodes.length; i++) { const n = graph.nodes[i]; if (GA.territoryAt(n.x, n.z) === gang && n.adj.length && GA.spawnSpot(graph, gang, n.x, n.z, () => 0.5)) return { x: n.x, z: n.z, adj: graph.nodes[n.adj[0]] }; } return null; };
    const nd = nodeIn('dockrats'); out.node = !!nd; if (!nd) return out;
    const at = async (n) => { P.setPlayerPosition(n.x, 1.2, n.z); await w(400); };
    const hp = () => S.gunS.me.hp;
    out.base = G.debugGangs(); out.cap = out.base.cap;
    // ----- neutral (wrogość 0): dwóch biernych, nikt nie strzela -----
    setRep({}); await at(nd); S.gangs.clear(); S.gangT.said = ''; S.radioText = null; G.debugGangStep(120, 0.1, { x: nd.x, z: nd.z, noBoxes: true }); out.neutral = G.debugGangs(); out.neutralText = out.neutral.text;
    // ----- sojusznik: nikogo -----
    setRep({ dockrats: -70 }); S.gangs.clear(); G.debugGangStep(120, 0.1, { x: nd.x, z: nd.z, noBoxes: true }); out.ally = G.debugGangs();
    // ----- wrogi (70): 4 napastników (3 + floor(30 * 3.99 / 60)) -----
    setRep({ dockrats: 70 }); S.gangs.clear(); S.gunS.me.hp = 100; S.gunS.me.protectUntil = 0; S.gunS.me.deadUntil = 0; G.debugGangStep(130, 0.1, { x: nd.x, z: nd.z, noBoxes: true }); out.hostile = G.debugGangs();
    const spawned = S.gangs.list().map(m => ({ g: m.gang, d: Math.hypot(m.x - nd.x, m.z - nd.z), inTurf: GA.territoryAt(m.x, m.z) })); out.spawned = spawned;
    // ----- obrażenia: wyłącznie po 25 (i tylko od hosta); serie kroków aż do śmierci albo końca czasu -----
    S.gangs.clear(); S.gunS.me.hp = 100; S.gunS.me.protectUntil = 0; S.gunS.me.deadUntil = 0; S.busted = -1;
    for (let i = 0; i < 3; i++) S.gangs.add('dockrats', 'me', nd.x + 9 + i, nd.z + 2, true);
    const trace = []; let last = hp(); for (let i = 0; i < 160; i++) { G.debugGangStep(1, 0.1, { x: nd.x, z: nd.z, noBoxes: true }); const h = hp(); if (h !== last) { trace.push(last - h); last = h; } if (S.busted >= 0) break; }
    out.dmg = { trace: trace, hp: hp(), busted: S.busted >= 0 };
    // ----- zasłanianie: budynki w linii zatrzymują strzały (nikt nie strzela przez ścianę) -----
    S.busted = -1; S.gangs.clear(); S.gunS.me.hp = 100; S.gunS.me.protectUntil = 0; S.gunS.me.deadUntil = 0;
    const wall = S.boxes.find(b => b.y1 - b.y0 > 5 && Math.abs(b.x1 - b.x0) > 8), wc = wall ? { x: (wall.x0 + wall.x1) / 2, z: wall.z0 - 3 } : null; out.wall = !!wall;
    if (wall) { await at({ x: wc.x, z: wc.z }); S.gangs.clear(); const mem = S.gangs.add('dockrats', 'me', wc.x, wall.z1 + 6, true); const before = S.gangs.debug().shots; G.debugGangStep(40, 0.1, { x: wc.x, z: wc.z }); const m = S.gangs.members().find(q => q.id === mem); out.blocked = { shots: S.gangs.debug().shots - before, hp: hp(), alive: !!m }; }
    // ----- poza terytorium (pirs): wrogi gang nie ma tu nic do roboty, a członkowie odchodzą -----
    setRep({ dockrats: 80 }); S.busted = -1; await at({ x: 0, z: 70 }); S.gangs.clear(); S.gangs.add('dockrats', 'me', 0, 62, true); G.debugGangStep(100, 0.1, { x: 0, z: 70, noBoxes: true }); out.pier = G.debugGangs();
    // ----- zabicie członka: trzy trafienia z pistoletu (HP 60), ciało i wrogość -----
    setRep({}); S.busted = -1; await at(nd); S.gangs.clear(); S.gunS.me.hp = 100;
    const dir = { x: nd.adj.x - nd.x, z: nd.adj.z - nd.z }, L2 = Math.hypot(dir.x, dir.z), gx = nd.x + dir.x / L2 * 8, gz = nd.z + dir.z / L2 * 8; const gid = S.gangs.add('dockrats', 'me', gx, gz, false);
    const camp = new E.THREE.Vector3(); E.camera.getWorldPosition(camp);
    const o = [camp.x, camp.y, camp.z], tgt = [gx, 1.1, gz], dd = [tgt[0] - o[0], tgt[1] - o[1], tgt[2] - o[2]], dl = Math.hypot(...dd), d = dd.map(v => v / dl);
    const rep0 = GA.normalizeRep(ST.getGta().rep), shots = []; for (let i = 0; i < 3; i++) { S.clock += 0.5; G.debugShoot('me', o, d); const m = S.gangs.members().find(q => q.id === gid); shots.push(m ? m.hp : 'dead'); }   // martwy ma hp <= 0 i flagę gone (pętla gry zaraz go usuwa)
    out.kill = { shots: shots, dead: !S.gangs.list().some(q => q.id === gid), rep: GA.normalizeRep(ST.getGta().rep), rep0: rep0, feed: true };
    // ----- migawka dla gości: najwyżej 12, tylko przez clean -----
    S.gangs.clear(); for (let i = 0; i < 8; i++) S.gangs.add(GA.GANG_IDS[i % 4], 'me', nd.x + i, nd.z, true); out.snap = G.debugGangs().snap; out.cleaned = GA.cleanGangs(out.snap).length;
    out.apply = G.debugGangApply([[1, 5, 5, 0, 0, 0], [1, 5, 5, 0, 0, 0], [2, 'x', 5, 0, 0, 0], [3, 9, 9, 3, 1, 1], 'junk']).view;
    // ----- napad podnosi wrogość gangu terytorium (id jubilera) i obniża rywala -----
    setRep({}); const gj = GA.gangOfHeist('jewelry'), rep = G.debugGangRep({ type: 'heist', gang: gj }); out.heist = { gang: gj, own: rep[gj], rival: rep[GA.rivalOf(gj)] };
    // ----- wywołania rysowania: pełna obsada kosztuje najwyżej +2 -----
    setRep({ dockrats: 100 }); S.busted = -1; await at(nd); S.gangs.clear(); await w(300);
    G.debugGangStep(260, 0.1, { x: nd.x, z: nd.z, noBoxes: true }); const mid = S.gangs.debug();
    const callsNow = () => { E.renderer.info.reset(); E.renderer.render(E.scene, E.camera); return E.renderer.info.render.calls; }, sm = E.renderer.shadowMap.enabled; E.renderer.shadowMap.enabled = false;
    S.gangs.show(true); const cWith = callsNow(); S.gangs.show(false); const cWithout = callsNow(); S.gangs.show(true); E.renderer.shadowMap.enabled = sm;
    out.draws = { n: mid.n, with: cWith, without: cWithout, visible: mid.visible };
    return out;
} catch (e) { return { err: String(e && e.stack || e) }; } });
if (R.err) { console.log('ERROR', R.err); fails++; }
ok('a street inside Dock Rats turf with a free spawn ring exists', R.node === true, R.node);
ok('the level builds gangs: cap 8 on High or 6 on Medium and two instanced meshes', R.base && (R.cap === 8 || R.cap === 6) && R.base.draws === 2 && R.base.visible === true, R.base);
ok('neutral (0): two idle members, no shots, radio says "You are in Dock Rats turf"', R.neutral && R.neutral.n === 2 && R.neutral.attack === 0 && R.neutral.shots === 0 && /Dock Rats turf/.test(R.neutralText || ''), R.neutral);
ok('ally (-70): nobody comes at all', R.ally && R.ally.n === 0, R.ally);
ok('hostile (70): exactly 4 attackers in the ring and in the gang turf', R.hostile && R.hostile.attack === 4 && R.spawned.every(m => m.g === 'dockrats' && m.d >= 25 && m.d <= 75 && m.inTurf === 'dockrats'), [R.hostile, R.spawned]);
ok('gang bullets hurt only for 25 damage and everything goes through hurt/bust', R.dmg && R.dmg.trace.length >= 1 && R.dmg.trace.every(v => v % 25 === 0 && v > 0) && (R.dmg.hp < 100 || R.dmg.busted), R.dmg);
ok('a building between the gangster and the player blocks the bullets', !R.wall || (R.blocked && R.blocked.shots === 0 && R.blocked.hp === 100), R.blocked);
ok('outside any turf (pier) attackers leave and nothing new comes', R.pier && R.pier.n === 0, R.pier);
ok('three pistol hits (25 each) kill a 60 HP member and the killer gains hostility (+20, rival -8)', R.kill && R.kill.shots[0] === 35 && R.kill.shots[1] === 10 && R.kill.shots[2] <= 0 && R.kill.dead && R.kill.rep.dockrats === R.kill.rep0.dockrats + 20 && R.kill.rep.rustkings === R.kill.rep0.rustkings - 8, R.kill);
ok('the host snapshot has at most 12 entries and survives clean*, junk is dropped', R.snap && R.snap.length === 8 && R.cleaned === 8 && R.apply === 2, [R.snap && R.snap.length, R.cleaned, R.apply]);
ok('a heist raises the hostility of the building gang and lowers the rival', R.heist && R.heist.own === 14 && R.heist.rival === -7, R.heist);
ok('a full crew costs at most 2 extra draw calls', R.draws && R.draws.n >= 4 && R.draws.visible && R.draws.with - R.draws.without <= 2, R.draws);
ok('no page errors', errors.length === 0, errors);
await browser.close(); server.close();
if (fails) { console.log(fails + ' check(s) failed'); process.exit(1); } console.log('gangs: all checks passed');
