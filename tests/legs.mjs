// Test w przeglądarce: (1) wygląd z prawdziwego getLook() przechodzi przez cleanProfile bez utraty pól (host nie może po cichu wycinać np. ról), (2) nogi awatara to dwie siatki instancjonowane (a nie 6 osobnych), poruszają się z tułowiem, a dispose sprząta wszystko.
// Użycie: cd tests && CHROMIUM_PATH=... node legs.mjs
import { chromium } from 'playwright';
import fs from 'fs';
import path from 'path';
import http from 'http';
import { fileURLToPath } from 'url';

const HERE = path.dirname(fileURLToPath(import.meta.url)), ROOT = path.resolve(HERE, '..'), DEPS = path.join(HERE, 'node_modules'), PORT = +process.env.PORT || 8778;
const MIME = { '.js': 'text/javascript', '.html': 'text/html', '.png': 'image/png', '.webp': 'image/webp', '.json': 'application/json' };
const server = http.createServer((req, res) => {
    let u = decodeURIComponent(req.url.split('?')[0]); if (u === '/') u = '/index.html';
    const f = path.join(ROOT, u);
    if (f.startsWith(ROOT) && fs.existsSync(f) && fs.statSync(f).isFile()) { res.writeHead(200, { 'content-type': MIME[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(res); }
    else { res.writeHead(404); res.end(); }
}).listen(PORT);
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined, args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const ctx = await browser.newContext({ viewport: { width: 800, height: 600 } });
await ctx.route(/unpkg\.com/, (route) => {
    const u = route.request().url(); let f = null; const tm = u.split('?')[0].match(/three@[\d.]+\/(.*)$/);
    if (tm) f = DEPS + '/three/' + tm[1]; else if (u.includes('cannon-es')) f = DEPS + '/cannon-es/dist/cannon-es.js'; else if (u.includes('peerjs')) f = DEPS + '/peerjs/dist/peerjs.min.js';
    if (f && fs.existsSync(f)) route.fulfill({ status: 200, contentType: 'text/javascript', body: fs.readFileSync(f) }); else route.fulfill({ status: 404, body: '' });
});
const page = await ctx.newPage(); const errs = []; page.on('pageerror', (e) => errs.push(e.message));
await page.goto('http://localhost:' + PORT + '/?presence=0', { waitUntil: 'load' });
await page.waitForFunction(() => window.BAGABOO_DEBUG && window.BAGABOO_DEBUG.scene, null, { timeout: 60000 });
const r = await page.evaluate(async () => {
    const A = await import('/core/avatar.js'), scene = window.BAGABOO_DEBUG.scene, out = {};
    const av = A.createAvatar({ name: 'T', color: '#3d2314', skin: 'default', hat: 'none', glasses: 'none', mask: 'none' }); scene.add(av.group);
    out.hasLegs = !!av.legs; out.meshes = av.legs.group.children.length; out.inst = av.legs.group.children.every((c) => c.isInstancedMesh); out.counts = av.legs.group.children.map((c) => c.count);
    av.torso.position.set(0, 1.0, 0); A.updateLegs(av, 0.016, 0, false);
    const m0 = Array.from(av.legs.inst[0].instanceMatrix.array.slice(0, 16)), m1 = Array.from(av.legs.inst[1].instanceMatrix.array.slice(0, 16));
    out.visible = av.legs.group.visible; out.moved = m0.some((v, i) => Math.abs(v - (i % 5 === 0 ? 1 : 0)) > 1e-6) && m1.some((v, i) => Math.abs(v - (i % 5 === 0 ? 1 : 0)) > 1e-6);
    av.torso.position.set(0, 1.0, 1.5); for (let i = 0; i < 20; i++) A.updateLegs(av, 0.05, 0, false);
    out.walked = Array.from(av.legs.inst[0].instanceMatrix.array.slice(0, 16)).some((v, i) => Math.abs(v - m0[i]) > 1e-4);
    out.finite = Array.from(av.legs.inst[0].instanceMatrix.array).every(Number.isFinite) && Array.from(av.legs.inst[1].instanceMatrix.array).every(Number.isFinite);
    A.updateLegs(av, 0.016, NaN, false); out.hiddenUnknown = av.legs.group.visible === false;
    A.disposeLegs(av); out.disposed = av.legs === null;
    scene.remove(av.group); return out;
});
const rt = await page.evaluate(async () => {
    const E = await import('/core/economy.js'), S = await import('/core/statelogic.js'), res = [];
    const same = () => { const a = E.getLook(); return JSON.stringify(S.cleanProfile(a)) === JSON.stringify(a) ? null : { got: JSON.stringify(S.cleanProfile(a)), want: JSON.stringify(a) }; };
    res.push(same());
    E.SAVE.profile.name = 'BoyIsGamer'; E.SAVE.profile.roleTagsOff = ['mod', 'admin']; E.SAVE.equipped.hat = 'crown'; E.SAVE.equipped.skin = 'therian'; E.SAVE.profile.hideTag = true;
    res.push(same());
    const st = { profile: E.getLook(), head: { p: [0, 1.6, 0], q: [0, 0, 0, 1] }, h1: { p: [0.2, 1, 0], q: [0, 0, 0, 1], g: 0.22 }, h2: { p: [-0.2, 1, 0], q: [0, 0, 0, 1], g: 0.22 } };
    const c = S.cleanState(st, Date.now()); res.push(c && c.h1.g === 0.22 && JSON.stringify(c.profile) === JSON.stringify(st.profile) ? null : { state: 'cleanState zmienił profil albo chwyt' });
    return res.filter(Boolean);
});
const checks = { 'profil: getLook() przechodzi przez cleanProfile bez zmian (także profil ekipy z rolami i skórką)': rt.length === 0, 'legs: dwie siatki zamiast sześciu': r.hasLegs && r.meshes === 2, 'legs: obie są instancjonowane (4 walce, 2 stopy)': r.inst && r.counts.join() === '4,2', 'legs: macierze instancji są ustawiane': r.moved && r.visible, 'legs: nogi idą za tułowiem': r.walked, 'legs: macierze skończone': r.finite, 'legs: nieznana podłoga chowa nogi': r.hiddenUnknown, 'legs: dispose sprząta': r.disposed, 'legs: brak błędów strony': errs.length === 0 };
let bad = 0; for (const k in checks) { console.log(checks[k] ? 'ok  ' : 'FAIL', k); if (!checks[k]) bad++; }
if (bad) console.log(JSON.stringify(r), JSON.stringify(rt), errs.slice(0, 3));
await browser.close(); server.close(); process.exit(bad ? 1 : 0);
