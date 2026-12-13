// Test w przeglądarce: kosmetyki z plików GLB (assets/cosmetics): wczytanie, podmiana modelu z kodu, wymiary względem głowy, wirnik, pulsowanie młotka i zrzuty ekranu.
// Użycie:  cd tests && CHROMIUM_PATH=... node cosmetics.mjs [katalog-zrzutów]   (nie jest częścią testów szybkich ani smoke)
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
await page.evaluate(async () => { const M = await import('./main.js'); await M.loadLevel('lobby'); });
await page.waitForTimeout(2000);

const shotDir = process.argv[2] || null; if (shotDir) fs.mkdirSync(shotDir, { recursive: true });
const G = await import('../core/cosmeticglb.js');
const res = await page.evaluate(async (items) => {
    const A = await import('./core/avatar.js'), M = await import('./core/cosmeticmodel.js'), E = await import('./core/engine.js'), T = E.THREE, out = { bad: [], tris: {}, n: 0 };
    items = Object.fromEntries(Object.entries(items).filter(([k]) => k !== 'skinx'));
    const build = { hat: A.buildHat, glasses: A.buildGlasses, mask: A.buildMask, badge: A.buildBadge, tool: A.buildHammer };
    const tris = (g) => { let t = 0; g.traverse(o => { if (o.isMesh) { const gm = o.geometry; t += (gm.index ? gm.index.count : gm.attributes.position.count) / 3; } }); return t; };
    const kinds = {};
    for (const [slot, ids] of Object.entries(items)) for (const id of ids) {
        const g = build[slot](id); kinds[slot + ':' + id] = g;   // zaraz po zbudowaniu: wersja z kodu (albo pusta grupa)
    }
    for (let i = 0; i < 400; i++) { await new Promise(r => setTimeout(r, 50)); if (Object.keys(items).every(s => items[s].every(id => M.glbClone(s, id)))) break; }
    for (const [slot, ids] of Object.entries(items)) for (const id of ids) {
        const g = kinds[slot + ':' + id], c = M.glbClone(slot, id);
        if (!c) { out.bad.push(slot + ':' + id + ' nie wczytał się'); continue; }
        const b = new T.Box3().setFromObject(g), sz = new T.Vector3(); b.getSize(sz); out.n++;
        const meshes = []; g.traverse(o => { if (o.isMesh) meshes.push(o); });
        const lim = { hat: [0.62, 0.6], glasses: [0.34, 0.18], mask: [0.36, 0.36], badge: [0.1, 0.02], tool: [0.4, 0.6] }[slot];
        if (!meshes.length) out.bad.push(slot + ':' + id + ' pusta grupa po podmianie');
        else if (sz.x > lim[0] + 1e-3 || !isFinite(sz.x) || sz.y > (slot === 'tool' ? 0.3 : 0.6)) out.bad.push(slot + ':' + id + ' rozmiar ' + sz.toArray().map(v => v.toFixed(3)).join('x'));
        out.tris[slot] = Math.max(out.tris[slot] || 0, tris(g));
        if (slot === 'tool' && !(g.userData.headOffset && g.userData.headOffset.z === -0.44)) out.bad.push(id + ' bez headOffset');
    }
    // wirnik: czapka rotorhat kręci się (węzeł Spin)
    const rh = build.hat('rotorhat'); const spin = rh.getObjectByName('Spin'); out.spin = !!spin;
    if (spin) { let m = null; spin.traverse(o => { if (o.isMesh && !m) m = o; }); const a = spin.rotation.y; m.onBeforeRender(); const a2 = spin.rotation.y; out.spinMoves = a !== a2 || a2 !== 0; }
    // młotek: materiał Glow pulsuje, a kopie nie dzielą materiału
    const h1 = build.tool('kick'), h2 = build.tool('kick'); const gl = (h) => { let m = null; h.traverse(o => { if (o.isMesh && o.material.name === 'Glow') m = o; }); return m; };
    const g1 = gl(h1), g2 = gl(h2); out.glow = !!g1 && g1.material !== g2.material && g1.material.emissiveIntensity >= 0;
    // brak pliku (Dream Core) zostaje w kodzie
    out.dream = build.hat('dreamhouse').children.length > 0 && build.mask('starface').children.length > 0;
    // dodatki skórek (Furas, Therian, król z peleryną): ogon zostaje na dawnym pivocie merdania, a w środku jest model z pliku
    const mats = (root) => { const n = []; root.traverse(o => { if (o.isMesh) n.push(o.material.name); }); return n; };
    const skin = async (id) => { const av = A.createAvatar({ name: 'T', hideTag: true, skin: id, sleeve: 'none', gloves: 'none' }); for (let i = 0; i < 200 && !M.glbClone('skinx', { furas: 'tail_furas', therian: 'bunnytail', king: 'cape' }[id]); i++) await new Promise(r => setTimeout(r, 50)); await new Promise(r => setTimeout(r, 100)); return av; };
    const f = await skin('furas'), th = await skin('therian'), kg = await skin('king');
    out.tailFuras = !!f.torso.userData.tail && mats(f.torso.userData.tail).includes('tip') && f.torso.userData.tail.position.y === -0.23;
    out.tailBunny = !!th.torso.userData.tail && mats(th.torso.userData.tail).length > 0 && !mats(th.torso.userData.tail).includes('') && th.torso.userData.tail.position.z === 0.16;
    out.cape = mats(kg.torso).includes('velvet'); 
    return out;
}, G.GLB_ITEMS);
ok('wszystkie ' + res.n + ' modeli GLB wczytane i podmienione w grupie z kodu', res.n === Object.entries(G.GLB_ITEMS).filter(([k]) => k !== 'skinx').flatMap(([, v]) => v).length && !res.bad.length, res.bad.slice(0, 8));
ok('trójkąty: czapka <= 3000, okulary <= 2000, maska <= 4000, odznaka <= 1200, młotek <= 6000', res.tris.hat <= 3000 && res.tris.glasses <= 2000 && res.tris.mask <= 4000 && res.tris.badge <= 1200 && res.tris.tool <= 6000, res.tris);
ok('rotorhat: węzeł Spin kręci się', res.spin && res.spinMoves, res);
ok('młotek: pasy Glow pulsują na własnym materiale', res.glow);
ok('dreamhouse i starface zostają w kodzie', res.dream);
ok('skórki: ogon Furasa, ogonek Therian i peleryna króla pochodzą z plików', res.tailFuras && res.tailBunny && res.cape, res);
if (shotDir) {
    const looks = [['hatmask', { hat: 'cowboy', mask: 'hockey', glasses: 'none', badge: 'skull' }], ['crown', { hat: 'crown', glasses: 'monocle', badge: 'heart', mask: 'none' }], ['rotor', { hat: 'rotorhat', glasses: 'visor', badge: 'bolt', mask: 'none' }], ['oni', { hat: 'none', mask: 'oni', glasses: 'none', badge: 'flame' }], ['plague', { hat: 'witch', mask: 'plague', glasses: 'none', badge: 'moon' }], ['tool', { hat: 'miner', mask: 'none', glasses: 'goldshades', badge: 'ultimate', tool: 'ban' }], ['pig', { hat: 'bunny', mask: 'pig', glasses: 'none', badge: 'sun' }], ['neon', { hat: 'headphones', mask: 'none', glasses: 'neonshades', badge: 'paw' }]];
    for (const [name, lk] of looks) {
        const url = await page.evaluate(async (lk) => {
            const A = await import('./core/avatar.js'), E = await import('./core/engine.js'), M = await import('./core/cosmeticmodel.js'), T = E.THREE;
            const look = Object.assign({ name: 'T', hideTag: true, skin: 'default', sleeve: 'none', gloves: 'none' }, lk);
            for (let i = 0; i < 100 && !(M.glbClone('hat', look.hat) || look.hat === 'none') ; i++) await new Promise(r => setTimeout(r, 50));
            const av = A.createAvatar(look); await new Promise(r => setTimeout(r, 1500));
            const sc = new T.Scene(); sc.background = new T.Color(0x39404c); sc.add(new T.AmbientLight(0xffffff, 1.6)); const dl = new T.DirectionalLight(0xffffff, 2.2); dl.position.set(0.5, 1, -1); sc.add(dl);
            sc.add(av.group); av.group.position.set(0, 0, 0); av.group.rotation.set(0, 0, 0); av.group.updateMatrixWorld(true);
            const W = 360, H = 360, cam = new T.PerspectiveCamera(32, 1, 0.05, 10), rt = new T.WebGLRenderTarget(W, H, { samples: 4 });
            sc.add(new T.HemisphereLight(0xffffff, 0x887766, 2.2));
            const hp = new T.Vector3(), tp = new T.Vector3(); av.head.getWorldPosition(hp); av.torso.getWorldPosition(tp);
            const px = new Uint8Array(W * H * 4), c = document.createElement('canvas'); c.width = W * 3; c.height = H; const x = c.getContext('2d');
            const shoot = (pos, at, ox) => {
                cam.position.copy(pos); cam.lookAt(at); cam.updateMatrixWorld(true); E.renderer.setRenderTarget(rt); E.renderer.render(sc, cam); E.renderer.setRenderTarget(null);
                E.renderer.readRenderTargetPixels(rt, 0, 0, W, H, px);
                const id = x.createImageData(W, H); for (let r = 0; r < H; r++) id.data.set(px.subarray((H - 1 - r) * W * 4, (H - r) * W * 4), r * W * 4);
                x.putImageData(id, ox, 0);
            };
            const up = new T.Vector3(0, 0.04, 0);
            shoot(hp.clone().add(new T.Vector3(0, 0.05, -1.3)), hp.clone().add(up), 0);
            shoot(hp.clone().add(new T.Vector3(1.3, 0.05, 0)), hp.clone().add(up), W);
            shoot(tp.clone().add(new T.Vector3(0.1, 0.1, -0.45)), tp.clone().add(new T.Vector3(0.1, 0.08, 0)), W * 2);
            sc.remove(av.group); rt.dispose();
            return c.toDataURL('image/png');
        }, lk);
        fs.writeFileSync(path.join(shotDir, name + '.png'), Buffer.from(url.split(',')[1], 'base64'));
    }
}
ok('bez błędów strony', !errors.length, errors.slice(0, 4));
await browser.close(); server.close();
console.log(fails ? fails + ' FAILED' : 'all ok'); process.exit(fails ? 1 : 0);
