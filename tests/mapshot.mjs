// Narzędzie: zrzuty poziomów do oceny wyglądu. Użycie: cd tests && SRC_ROOT=.. TAG=po LEVELS=hospital,lobby CHROMIUM_PATH=... node levelshot.mjs katalog
import { chromium } from 'playwright';
import fs from 'fs'; import path from 'path'; import http from 'http';
import { fileURLToPath } from 'url';
const HERE = path.dirname(fileURLToPath(import.meta.url)), ROOT = process.env.SRC_ROOT ? path.resolve(process.env.SRC_ROOT) : path.resolve(HERE, '..'), DEPS = path.join(HERE, 'node_modules');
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
const OUT = process.argv[2] || '', TAG = process.env.TAG || 'shot', ONLY = (process.env.MAPS || '').split(',').filter(Boolean), YAWS = (process.env.YAWS || '0').split(',').map(Number);
if (!OUT) { console.log('Użycie: node mapshot.mjs katalog_wyjściowy   (SRC_ROOT=ścieżka do źródeł, TAG=przed|po, MAPS=aisles,hedge, YAWS=0,1.57)'); process.exit(1); }
fs.mkdirSync(OUT, { recursive: true });
const page = await ctx.newPage(), errs = [];
page.on('pageerror', (e) => errs.push('PAGEERROR ' + e.message));
page.on('console', (m) => { if (m.type() === 'error' && !/peerjs|favicon|Failed to load resource/i.test(m.text())) errs.push('CONSOLE ' + m.text().slice(0, 300)); });
await page.goto(`http://localhost:${port}/?three=${V}`);
await page.waitForFunction(() => /Ready|Could not/.test(document.getElementById('status').innerText), null, { timeout: 120000 });
await page.click('#btnSolo', { timeout: 90000 });
await page.waitForTimeout(1500);
await page.evaluate(async () => { const M = await import('./main.js'); await M.loadLevel('monster'); });
await page.waitForTimeout(4000);
await page.evaluate(async () => { try { const T = await import('./core/tutorial.js'); T.skipTutorial(); } catch (e) {} });
const list = await page.evaluate(async () => { const MM = await import('./core/monstermaps.js'); return MM.MAPS.map(m => m.id); });
const ids = ['lobby', ...list].filter(id => !ONLY.length || ONLY.includes(id));
for (const id of ids) {
    for (const yaw of YAWS) {
        const info = await page.evaluate(async ([id, yaw]) => {
            const M = await import('./levels/monster.js'), D = await import('./core/desktop.js'), E = await import('./core/engine.js');
            if (id === 'lobby') M.debugLobby && M.debugLobby(); else { const MM = await import('./core/monstermaps.js'); M.debugMap(MM.MAPS.findIndex(m => m.id === id), 1); }
            D.setDesktopFacing(yaw); let n = 0, pbr = 0; E.L.root.traverse(o => { if (o.userData && o.userData.surf) { n++; if (o.material && o.material.roughnessMap) pbr++; } });
            return { n, pbr, calls: E.renderer.info.render.calls };
        }, [id, yaw]);
        await page.waitForTimeout(Number(process.env.WAIT || 3500));
        if (process.env.DEC) {   // DEC=wall:2 albo floor:0 (k-ty dekal tego rodzaju): gracz staje 2,2 m przed nim i patrzy na niego
            const [kind, k] = process.env.DEC.split(':'), w = await page.evaluate(async ([kind, k]) => {
                const E = await import('./core/engine.js'), PL = await import('./core/player.js'), D = await import('./core/desktop.js'); let m = null; E.scene.traverse(o => { if (o.name === 'mapDecals') m = o; });
                if (!m) return null; const p = m.geometry.attributes.position, n = m.geometry.attributes.normal, c = [];
                for (let q = 0; q < p.count / 4; q++) { const cx = (p.getX(q * 4) + p.getX(q * 4 + 2)) / 2, cy = (p.getY(q * 4) + p.getY(q * 4 + 2)) / 2, cz = (p.getZ(q * 4) + p.getZ(q * 4 + 2)) / 2, ny = Math.abs(n.getY(q * 4)); if ((kind === 'floor') === (ny > 0.9)) c.push({ x: cx, y: cy, z: cz, nx: n.getX(q * 4), nz: n.getZ(q * 4) }); }
                const f = c[Number(k) % Math.max(1, c.length)]; if (!f) return { count: 0 };
                let nx = f.nx, nz = f.nz; if (kind === 'floor') { nx = 0; nz = 1; } else if (nx * (E.L.spawn[0] - f.x) + nz * (E.L.spawn[2] - f.z) < 0) { nx = -nx; nz = -nz; }   // normalna (dwustronny dekal) do strony, z której wchodzi gracz
                PL.setPlayerPosition(f.x + nx * Number(window.__ddist || 3.5), (E.L.floorY || 0) + 1.2, f.z + nz * Number(window.__ddist || 3.5)); D.setDesktopFacing(Math.atan2(nx, nz)); return { count: c.length, at: [f.x, f.y, f.z] };
            }, [kind, k]);
            console.log('dekal', process.env.DEC, JSON.stringify(w)); await page.waitForTimeout(1200);
        }
        const after = await page.evaluate(async () => { const E = await import('./core/engine.js'); let n = 0, pbr = 0; E.L.root.traverse(o => { if (o.userData && o.userData.surf) { n++; if (o.material && o.material.roughnessMap) pbr++; } }); return { n, pbr, tex: E.renderer.info.memory.textures, calls: E.renderer.info.render.calls }; });
        console.log(id, 'yaw', yaw, JSON.stringify(after));
        await page.screenshot({ path: path.join(OUT, id + '-' + yaw + '-' + TAG + '.png') });
    }
}
console.log(errs.length ? 'BŁĘDY:\n' + errs.join('\n') : 'bez błędów');
await browser.close(); server.close();
