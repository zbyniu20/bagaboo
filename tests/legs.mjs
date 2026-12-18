// Test w przeglądarce: (1) wygląd z prawdziwego getLook() przechodzi przez cleanProfile bez utraty pól (host nie może po cichu wycinać np. ról), (2) awatar gracza jest tylko od pasa w górę: nie ma nóg, a najniższy punkt siatek to dół tułowia.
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
    out.hasLegs = 'legs' in av || typeof A.updateLegs === 'function';
    av.group.updateMatrixWorld(true); const tb = new (await import('/core/engine.js')).THREE.Box3().setFromObject(av.torso), gb = new (await import('/core/engine.js')).THREE.Box3().setFromObject(av.group);
    out.lowest = gb.min.y >= tb.min.y - 0.25;   /* dłonie i ręce mogą zwisać, ale nic nie sięga daleko pod tułów */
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
const checks = { 'profil: getLook() przechodzi przez cleanProfile bez zmian (także profil ekipy z rolami i skórką)': rt.length === 0, 'legs: awatar nie ma nóg': !r.hasLegs, 'legs: nic nie wystaje daleko pod tułów': r.lowest, 'legs: brak błędów strony': errs.length === 0 };
let bad = 0; for (const k in checks) { console.log(checks[k] ? 'ok  ' : 'FAIL', k); if (!checks[k]) bad++; }
if (bad) console.log(JSON.stringify(r), JSON.stringify(rt), errs.slice(0, 3));
await browser.close(); server.close(); process.exit(bad ? 1 : 0);
