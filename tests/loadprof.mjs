// Narzędzie: profil CPU ładowania poziomów (CDP Profiler) i obciążenie lobby. Użycie: cd tests && QUALITY=medium LEVELS=lobby,hospital CHROMIUM_PATH=... node loadprof.mjs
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
const Q = process.env.QUALITY || 'medium', LEVELS = (process.env.LEVELS || 'hospital,lobby').split(',');
await page.evaluate((q) => { try { localStorage.setItem('bagaboo_settings', JSON.stringify({ ver: 2, quality: q })); } catch (e) {} }, Q);
await page.reload(); await page.waitForFunction(() => /Ready|Could not/.test(document.getElementById('status').innerText), null, { timeout: 120000 });
await page.click('#btnSolo', { timeout: 90000 }); await page.waitForTimeout(2500);
const cdp = await ctx.newCDPSession(page); await cdp.send('Profiler.enable'); await cdp.send('Profiler.setSamplingInterval', { interval: 500 });
for (const id of LEVELS) {
    await cdp.send('Profiler.start');
    const t = await page.evaluate(async (id) => { const M = await import('./main.js'), t0 = performance.now(); await M.loadLevel(id); return Math.round(performance.now() - t0); }, id);
    const { profile } = await cdp.send('Profiler.stop');
    const dt = profile.timeDeltas, self = new Map(), byId = new Map(profile.nodes.map(n => [n.id, n]));
    profile.samples.forEach((sid, i) => { const n = byId.get(sid), cf = n.callFrame, k = (cf.functionName || '(anon)') + ' ' + cf.url.split('/').slice(-2).join('/') + ':' + cf.lineNumber; self.set(k, (self.get(k) || 0) + (dt[i] || 0)); });
    const top = [...self.entries()].sort((a, b) => b[1] - a[1]).slice(0, 14);
    console.log('== loadLevel(' + id + '): ' + t + ' ms (wall)');
    for (const [k, us] of top) console.log('   ' + (us / 1000).toFixed(0).padStart(5) + ' ms  ' + k);
    // opóźnienia klatek tuż po załadowaniu (jednorazowe zacięcie = kompilacja shaderów w pierwszych klatkach); w trybie headless klatki są wolne, liczy się różnica
    const fr = await page.evaluate(() => new Promise(res => { const d = []; let last = performance.now(); const f = () => { const n = performance.now(); d.push(Math.round(n - last)); last = n; if (d.length < 14) requestAnimationFrame(f); else res(d); }; requestAnimationFrame(f); }));
    console.log('   first frames (ms):', fr.join(' '), '| max', Math.max(...fr), '| median', fr.slice().sort((a, b) => a - b)[fr.length >> 1]);
    await page.waitForTimeout(2500);
    const r = await page.evaluate(async () => {
        const E = await import('./core/engine.js'), R = E.renderer, I = R.info; let lights = 0, shadowLights = 0, meshes = 0, tris = 0;
        const sh = []; E.scene.traverse(o => { if (o.isLight) { lights++; if (o.castShadow) { shadowLights++; sh.push({ type: o.type, visible: o.visible, intensity: +o.intensity.toFixed(2), map: o.shadow.mapSize.x }); } } if (o.isMesh && o.visible) meshes++; });
        const sm = R.shadowMap.enabled; I.reset(); R.render(E.scene, E.camera); const withShadow = I.render.calls; R.shadowMap.enabled = false; I.reset(); R.render(E.scene, E.camera); const noShadow = I.render.calls; tris = I.render.triangles; R.shadowMap.enabled = sm;
        return { shadowDetail: sh, lights, shadowLights, meshes, drawWithShadow: withShadow, drawNoShadow: noShadow, triangles: tris, textures: I.memory.textures, geometries: I.memory.geometries, programs: R.info.programs ? R.info.programs.length : 0 };
    });
    console.log('   scene:', JSON.stringify(r));
    if (process.env.CASTERS) console.log('   casters:', JSON.stringify(await page.evaluate(async () => { const E = await import('./core/engine.js'), T = E.THREE, bins = { '<0.1': 0, '<0.25': 0, '<0.5': 0, '<1': 0, '>=1': 0 }, inst = { n: 0, inst: 0 }, tiny = {}; const sc = new T.Vector3(); E.scene.updateMatrixWorld(true); E.scene.traverse(o => { if (!(o.isMesh && o.castShadow)) return; let a = o, vis = true; while (a) { if (!a.visible) vis = false; a = a.parent; } if (!vis) return; o.geometry.computeBoundingSphere(); o.matrixWorld.decompose(new T.Vector3(), new T.Quaternion(), sc); const r = o.geometry.boundingSphere.radius * Math.max(sc.x, sc.y, sc.z); inst.n++; if (o.isInstancedMesh) inst.inst++; bins[r < 0.1 ? '<0.1' : r < 0.25 ? '<0.25' : r < 0.5 ? '<0.5' : r < 1 ? '<1' : '>=1']++; if (r < 0.25) { const k = (o.name || o.geometry.type) + (o.parent && o.parent.name ? ' in ' + o.parent.name : ''); tiny[k] = (tiny[k] || 0) + 1; } }); return { bins, inst, tiny: Object.entries(tiny).sort((a, b) => b[1] - a[1]).slice(0, 12) }; })));
}
await browser.close(); server.close();
