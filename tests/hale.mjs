// Test w przeglądarce: Gabinet Profesora Hale od czystego zapisu (core/haleclues.js, levels/hale.js, core/halelogic.js): plakat, złoty tryb, cyfry w Metro, Hotelu
// i Dream Core, kłódka w sali Levels, miedziany tryb, zegar i regał, pokoje 1-6 przez prawdziwe przyciski paneli, gwiazdki, EXIT, nagrody i osiągnięcia, zapis po przeładowaniu,
// bieg dnia, pętla pokoju 5 przez prawdziwe drzwi, pełna maszyna, reguły hosta i gościa (POWER i PULL od 3 graczy, gość przejmujący sam).
// Użycie: cd tests && CHROMIUM_PATH=... node hale.mjs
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
const hale = (page) => ev(page, async () => (await import('./core/economy.js')).getHale());
const lvl = (page) => ev(page, async () => (await import('./core/engine.js')).L.levelId);
const go = (page, id) => ev(page, async (id) => { const M = await import('./main.js'); await M.loadLevel(id); }, id);
const pos = (page, x, y, z) => ev(page, async ([x, y, z]) => { const P = await import('./core/player.js'); P.setPlayerPosition(x, y, z); }, [x, y, z]);
const clues = (page) => ev(page, async () => (await import('./core/haleclues.js')).debugClues());
const press = (page, which, id) => ev(page, async ([w, id]) => (await import('./core/haleclues.js')).debugCluePress(w, id), [which, id]);
const hp = (page, term, id) => ev(page, async ([t, id]) => (await import('./levels/hale.js')).debugPress(t, id), [term, id]);
const hs = (page) => ev(page, async () => { const s = (await import('./levels/hale.js')).testState(); return s && JSON.parse(JSON.stringify(s)); });
const until = async (page, fn, ms) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await fn()) return true; await wait(page, 250); } return false; };

let { page, errs } = await open('');
// ---------- lobby od czystego zapisu ----------
let h = await hale(page), c = await clues(page);
ok('a fresh save has no gears, no digits and a closed study', h.gears.length === 0 && h.digits.length === 0 && !h.open, h);
ok('the lobby shows the poster, the clock, the shelf and the gold gear under the trunk', c && c.id === 'lobby' && c.gold === true && c.open === false && !c.broken, c);
ok('the clock has no buttons while you have fewer than three gears', (await press(page, 'clock', 'set')) === false);
await pos(page, 8.6, 1.0, -14.3); await wait(page, 1500);
ok('the bookshelf refuses entry while the study is closed', (await lvl(page)) === 'lobby');
await pos(page, -6.2, 1.0, -13.1); await wait(page, 800);
h = await hale(page); c = await clues(page);
ok('walking right up to the trunk picks up the gold gear (desktop reach)', h.gears.includes('gold') && c.gold === false, { h, c });
// ---------- cyfry w poziomach i srebrna skrzynka ----------
await go(page, 'levels'); await wait(page, 800);
ok('the Levels hall has the silver box with its padlock panel', (await clues(page)).box === true);
for (const k of ['k0', 'k0', 'k0', 'kOK']) await press(page, 'box', k);
ok('a wrong code does not open the box', !(await hale(page)).gears.includes('silver') && (await clues(page)).box === true);
const signs = await ev(page, async () => (await import('./core/haleclues.js')).SIGN_SPOTS);
for (const id of ['metro', 'hotel', 'dreamcore']) {
    await go(page, id); await wait(page, 600);
    const p = signs[id].p; await pos(page, p[0] - (id === 'metro' ? 2 : 0), 1.0, p[2] + (id === 'metro' ? 0 : 2)); await wait(page, 600);
}
h = await hale(page);
ok('walking past the three silver signs writes all three digits into the notebook', ['metro', 'hotel', 'dreamcore'].every(d => h.digits.includes(d)), h);
const code = await ev(page, async () => (await import('./core/halelogic.js')).padlockCode());
await go(page, 'levels'); await wait(page, 800);
for (const k of code.split('').map(d => 'k' + d).concat(['kOK'])) await press(page, 'box', k);
ok('the right code opens the silver box and the silver gear rises out of it', await until(page, async () => (await hale(page)).gears.includes('silver'), 4000));
// ---------- miedziany tryb: przejście dowolnego poziomu ----------
await ev(page, async () => { const E = await import('./core/economy.js'); E.levelReward('maze', 0, 0, 'test'); });
ok('clearing a level gives the copper gear (three gears now)', (await hale(page)).gears.length === 3);
// ---------- zegar i regał ----------
await go(page, 'lobby'); await wait(page, 800);
ok('with three gears the clock shows its buttons', (await press(page, 'clock', 'm+')) === true);
await press(page, 'clock', 'm-');
for (let i = 0; i < 9; i++) await press(page, 'clock', 'h+');
await press(page, 'clock', 'set');
ok('a wrong time (9:00) does not open the shelf', !(await hale(page)).open);
for (let i = 0; i < 6; i++) await press(page, 'clock', 'm+');
await press(page, 'clock', 'set');
ok('half past nine opens the study and saves it', (await hale(page)).open === true && (await clues(page)).open === true);
await wait(page, 2400); await pos(page, 8.6, 1.0, -14.3);
ok('walking into the bookshelf opening loads the study', await until(page, async () => (await lvl(page)) === 'hale' && !!(await hs(page)), 15000));
// ---------- pokoje ----------
let s = await hs(page);
ok('the study starts in room 1 with every door closed', s.st.room === 0 && s.doors.every(d => !d), s.doors);
const today = await ev(page, async () => { const E = await import('./core/economy.js'), H = await import('./core/halelogic.js'); return { d: E.dailyDate(), seed: H.dailySeed(E.dailyDate()) }; });
await hp(page, 'letter', 'daily'); s = await hs(page);
ok('the DAILY RUN button on the letter switches to today\'s rooms (seed from the date)', s.st.dy === 1 && s.run.seed === today.seed && s.st.room === 0, { dy: s.st.dy, seed: s.run.seed, today });
await ev(page, async () => { const P = await import('./core/player.js'); P.setPlayerPosition(-3, 1, -4); });
await hp(page, 'wheel', 'hint0'); s = await hs(page);
ok('asking the parrot gives a hint and adds 30 s', s.st.hints[0] === 1 && s.st.pen === 30, s.st);
const wrong = (s.run.word[0] + 1) % 16;
await hp(page, 'cab', 'd' + wrong); s = await hs(page);
ok('a wrong drawer counts as a mistake', s.st.bad === 1 && s.st.step === 0, s.st);
for (let i = 0; i < s.run.shift; i++) await hp(page, 'wheel', 'wr');
for (const d of s.run.word) await hp(page, 'cab', 'd' + d);
s = await hs(page);
ok('turning the wheel by the key and opening the right drawers solves room 1', s.st.wheel === s.run.shift && s.st.room === 1, s.st);
ok('the first door slides open', await until(page, async () => (await hs(page)).doors[0] === true, 3000));
for (let i = 0; i < 5; i++) if (s.run.sol & (1 << i)) await hp(page, 'scaleT', 'it' + i);
await hp(page, 'scaleT', 'weigh'); s = await hs(page);
ok('the right things on the scale weigh exactly 37 and solve room 2', s.st.room === 2 && s.st.wres === 'ok', s.st);
const L3 = await ev(page, async () => { const H = await import('./core/halelogic.js'); return { sol: H.LIGHT_SOL, fil: null }; });
const fsol = await ev(page, async (need) => (await import('./core/halelogic.js')).filterSolution(need), s.run.need);
for (let i = 0; i < 4; i++) { for (let k = 0; k < 3 && (await hs(page)).st.mir[i] !== L3.sol[i]; k++) await ev(page, async (i) => (await import('./levels/hale.js')).debugMirror(i), i); }
for (let i = 0; i < 2; i++) { for (let k = 0; k < 4 && (await hs(page)).st.fil[i] !== fsol[i]; k++) await ev(page, async (i) => (await import('./levels/hale.js')).debugFilter(i), i); }
s = await hs(page);
ok('the mirror and filter panels set the solution', s.st.mir.join() === L3.sol.join() && s.st.fil.join() === fsol.join(), s.st);
ok('holding the right light on the crystal for 5 s solves room 3 and opens the third door', await until(page, async () => { const q = await hs(page); return q.st.room === 3 && q.doors[2] && !q.doors[3]; }, 9000));
await hp(page, 'radio', 'play'); s = await hs(page);
ok('room 4: off the right frequency the radio gives only noise (no signal)', !s.playing && s.tape === '', s);
for (let i = 0; i < s.run.fq; i++) await hp(page, 'radio', 'tr');
await hp(page, 'radio', 'play'); await wait(page, 1500); s = await hs(page);
ok('room 4: tuned in, PLAY makes the radio blink and writes dots and dashes on the tape', s.playing && /[.-]/.test(s.tape), { tape: s.tape, playing: s.playing });
await hp(page, 'radio', 'send'); s = await hs(page);
ok('room 4: a wrong word counts as a mistake', s.st.bad === 1 && s.st.room === 3, s.st);
for (let i = 0; i < 4; i++) for (let k = 0; k < s.run.mw.charCodeAt(i) - 65; k++) await hp(page, 'radio', 'mu' + i);
await hp(page, 'radio', 'send'); s = await hs(page);
ok('room 4: the decoded word on the dials solves the radio', s.st.room === 4 && s.st.ml.map(x => String.fromCharCode(65 + x)).join('') === s.run.mw, s.st);
// pokój 5: prawdziwe wejście w drzwi pętli (strefa przy wschodniej ścianie) przenosi na początek pokoju
const body = (page) => ev(page, async () => { const P = await import('./core/player.js'); const p = P.playerBody.position; return [p.x, p.z]; });
const loopWalk = async () => { await pos(page, 5.9, 1.0, -38.6); await wait(page, 500); };
await loopWalk(); s = await hs(page); let b = await body(page);
ok('room 5: walking into the LOOP door takes you back to the start of the room and changes one thing', s.st.ls === 1 && s.st.la === 0 && Math.abs(b[1] + 33.3) < 1 && b[0] < 0, { ls: s.st.ls, b });
await wait(page, 1600); await loopWalk(); s = await hs(page);
ok('room 5: the LOOP door stays shut until you name what changed', s.st.ls === 1, s.st);
await hp(page, 'loopT', 'f' + ((s.run.ch[0] + 1) % 8)); s = await hs(page);
ok('room 5: naming the wrong thing counts as a mistake', s.st.bad === 1 && s.st.la === 0, s.st);
for (let i = 0; i < 4; i++) {
    if (i > 0) { await wait(page, 1600); await loopWalk(); }
    await hp(page, 'loopT', 'f' + s.run.ch[i]); s = await hs(page);
}
ok('room 5: four loops, four right answers solve the loop room', s.st.room === 5 && s.st.la === 4, s.st);
const msol = await ev(page, async (sd) => { const H = await import('./core/halelogic.js'); return H.machineSol(H.genRun(sd)); }, s.run.seed);
await hp(page, 'mach', 'pull'); s = await hs(page);
ok('room 6: a wrong PULL is a mistake and the machine shifts one dial', s.st.bad === 1 && s.st.dial.some(x => x > 0), s.st.dial);
await hp(page, 'mach', 'lv0'); const up = (await hs(page)).st.lev === 1;   // zegar gry przy renderowaniu programowym bywa wolniejszy niż ścienny
ok('room 6: a raised lever falls down again after 4 s', up && await until(page, async () => (await hs(page)).st.lev === 0, 12000), (await hs(page)).st.lt);
s = await hs(page);
for (let k = 0; k < 5; k++) for (let n = (msol.dial[k] - s.st.dial[k] + 21) % 21; n > 0; n--) await hp(page, 'mach', 'dp' + k);
for (let i = 0; i < 5; i++) if (msol.lev & (1 << i)) await hp(page, 'mach', 'lv' + i);
await hp(page, 'mach', 'pull'); s = await hs(page);
ok('room 6: five dials and the levers set from the blueprint make the machine work and every door opens', s.st.room === 6 && s.st.sp.every(x => x > 0) && await until(page, async () => (await hs(page)).doors.every(Boolean), 4000), { st: s.st, msol });
const before = await ev(page, async () => { const E = await import('./core/economy.js'); return { w: E.SAVE.wallet, wins: E.SAVE.haleWins || 0 }; });
const stars = await ev(page, async () => { const H = await import('./core/halelogic.js'), L = await import('./levels/hale.js'); return H.roomStars(L.testState().st); });
ok('stars: room 1 used a hint (silver at best), the other rooms were quick and gold', stars[0] <= 2 && stars.slice(1).every(n => n === 3), stars);
await pos(page, 3.5, 1.0, -51.3);
ok('the EXIT at the end takes you back to the lobby', await until(page, async () => (await lvl(page)) === 'lobby', 15000));
const after = await ev(page, async () => { const E = await import('./core/economy.js'); return { w: E.SAVE.wallet, wins: E.SAVE.haleWins || 0, h: E.getHale() }; });
ok('the first clear pays the reward, counts the run and keeps the team time', after.wins === before.wins + 1 && after.w - before.w >= 300 && after.h.runs === 1 && after.h.best > 0 && after.h.top.length === 1, { before, after });
ok('the daily run keeps today\'s best time', after.h.daily && after.h.daily.d === today.d && after.h.daily.t === after.h.best, after.h.daily);
const ach = await ev(page, async () => { const E = await import('./core/economy.js'); return { a: Object.keys(E.SAVE.achievements), o: E.SAVE.owned.filter(k => /hale/.test(k)), st: E.getHale().stars }; });
ok("rewards: professor's glasses for six rooms, the top hat under 30 min, no all-gold badge with a hint used", ach.a.includes('hale_done') && ach.a.includes('hale_fast') && !ach.a.includes('hale_gold') && ach.o.includes('glasses:halespecs') && ach.o.includes('hat:haletophat'), ach);
ok('no page errors during the whole run', errs.length === 0, errs);
// ---------- zapis po przeładowaniu ----------
await wait(page, 600); await page.close();
({ page, errs } = await open(''));
h = await hale(page); c = await clues(page);
ok('after reloading the page the gears, the notebook, the open study, the team time and the stars are still there', h.gears.length === 3 && h.digits.length === 3 && h.open && h.runs === 1 && h.top.length === 1 && h.stars.some(x => x > 0) && c.open === true, { h, c });
// ---------- sieć: host przyjmuje akcje tylko od gracza w gabinecie, gość tylko czysty stan ----------
await go(page, 'hale'); await wait(page, 800);
const net = await ev(page, async () => {
    const N = await import('./core/network.js'), Hl = await import('./levels/hale.js'), prev = N.NET.mode, out = {};
    N.NET.mode = 'host'; N.playersState.peerIn = { lvl: 'hale' }; N.playersState.peerOut = { lvl: 'lobby' };
    const r0 = Hl.testState().st.wheel;
    Hl.debugNet({ k: 'a', a: { k: 'wheel', v: 1 } }, 'peerOut'); out.out = Hl.testState().st.wheel === r0;
    Hl.debugNet({ k: 'a', a: { k: 'wheel', v: 7 } }, 'peerIn'); Hl.debugNet({ k: 'a', a: { k: 'room', v: 3 } }, 'peerIn'); out.junk = Hl.testState().st.wheel === r0 && Hl.testState().st.room === 0;
    Hl.debugNet({ k: 'a', a: { k: 'wheel', v: 1 } }, 'peerIn'); out.in = Hl.testState().st.wheel === (r0 + 1) % 26;
    Hl.debugNet({ k: 'st', s: { room: 3 } }, 'host'); out.hostIgnoresSt = Hl.testState().st.room === 0;
    N.NET.mode = 'guest'; const good = Object.assign({}, Hl.testState().st, { room: 2, step: 0 });
    Hl.debugNet({ k: 'st', s: Object.assign({}, good, { room: 99 }) }, 'host'); out.guestJunk = Hl.testState().st.room === 0;
    Hl.debugNet({ k: 'st', s: good, ev: 'solved' }, 'host'); out.guestGood = Hl.testState().st.room === 2;
    const H = await import('./core/halelogic.js'), m = H.machineSol(Hl.testState().run);
    const set = { room: 5, dial: m.dial, lev: m.lev, np: 3, pw: 0, bad: 0 };
    Hl.debugNet({ k: 'st', s: Object.assign({}, Hl.testState().st, set) }, 'host');
    N.NET.mode = 'host'; N.playersState.peerA = { lvl: 'hale' }; N.playersState.peerB = { lvl: 'hale' };
    Hl.debugNet({ k: 'a', a: { k: 'pull', v: 0 } }, 'peerA'); out.noPower = Hl.testState().st.room === 5;
    Hl.debugNet({ k: 'a', a: { k: 'power', v: 0 } }, 'peerB'); Hl.debugNet({ k: 'a', a: { k: 'pull', v: 0 } }, 'peerB'); out.holderCannotPull = Hl.testState().st.room === 5 && Hl.testState().st.pw > 0;
    Hl.debugNet({ k: 'a', a: { k: 'pull', v: 0 } }, 'peerA'); Hl.debugNet({ k: 'a', a: { k: 'pull', v: 0 } }, 'peerA'); out.onePuller = Hl.testState().st.room === 5;
    Hl.debugNet({ k: 'a', a: { k: 'pull', v: 0 } }, 'peerIn'); out.twoPullers = Hl.testState().st.room === 6;
    N.NET.mode = 'guest'; Hl.debugNet({ k: 'st', s: Object.assign({}, Hl.testState().st, set) }, 'host');
    await new Promise(r => setTimeout(r, 2500));   // host milczy dłużej niż 1,5 s: gość przejmuje i sam ma dać radę z maszyną
    const pull = (await import('./levels/hale.js')).debugPress('mach', 'pull'); out.guestAlone = pull && Hl.testState().st.room === 6 && Hl.testState().st.np === 1;
    N.NET.mode = prev; delete N.playersState.peerIn; delete N.playersState.peerOut; delete N.playersState.peerA; delete N.playersState.peerB;
    return out;
});
ok('host: a player outside the study cannot touch the puzzles', net.out, net);
ok('host: junk actions are dropped, a clean action from a player in the study works', net.junk && net.in, net);
ok('host: ignores puzzle state sent by others', net.hostIgnoresSt, net);
ok('guest: refuses a broken state and applies a clean one from the host', net.guestJunk && net.guestGood, net);
ok('3+ players: PULL does nothing without POWER, and the one holding POWER cannot PULL', net.noPower && net.holderCannotPull, net);
ok('3+ players: with POWER held the machine needs PULL from the two others, one player pressing twice is not enough', net.onePuller && net.twoPullers, net);
ok('guest taking over from a silent host solves the machine alone (no stuck two-player PULL)', net.guestAlone, net);
ok('no page errors after reload', errs.length === 0, errs);
await browser.close(); server.close();
console.log(fails ? 'hale: FAILED ' + fails : 'hale: all checks passed'); process.exit(fails ? 1 : 0);
