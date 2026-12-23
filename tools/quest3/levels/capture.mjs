// Uruchamia oryginalną grę w przeglądarce bez okna i zapisuje z każdego poziomu: kolizje, granice, drzwi, trampoliny, liny, światła i geometrię z kolorami.
// Użycie: node tools/quest3/levels/capture.mjs <katalog surowych danych> [id,id...]   (z katalogu głównego, po npm ci w tests/)
// Losowość ma stałe ziarno, więc ponowne uruchomienie daje te same poziomy. Wynik czyta tools/quest3/levels/bake.mjs.
import fs from 'node:fs'; import path from 'node:path'; import http from 'node:http'; import { createRequire } from 'node:module'; import { fileURLToPath } from 'node:url';
const ROOT = fileURLToPath(new URL('../../../', import.meta.url)), DEPS = path.join(ROOT, 'tests/node_modules'), OUT = process.argv[2];
const { chromium } = createRequire(path.join(ROOT, 'tests/x.js'))('playwright');
const { LEVELS } = JSON.parse('{"LEVELS":' + JSON.stringify(JSON.parse(fs.readFileSync(path.join(ROOT, 'godot/BagaBooQuest/game-data.json'), 'utf8')).levels) + '}');
const ids = process.argv[3] ? process.argv[3].split(',') : LEVELS.filter(l => l.kind !== 'virtual').map(l => l.id), V = JSON.parse(fs.readFileSync(path.join(DEPS, 'three/package.json'), 'utf8')).version;
fs.mkdirSync(OUT, { recursive: true });
const MIME = { '.js': 'text/javascript', '.html': 'text/html', '.png': 'image/png', '.json': 'application/json' };
const server = http.createServer((req, res) => {
    let u = decodeURIComponent(req.url.split('?')[0]); if (u === '/') u = '/index.html'; const f = path.join(ROOT, u);
    if (f.startsWith(ROOT) && fs.existsSync(f) && fs.statSync(f).isFile()) { res.writeHead(200, { 'content-type': MIME[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(res); } else { res.writeHead(404); res.end(); }
}).listen(0);
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined, args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--no-sandbox', '--mute-audio', '--no-proxy-server', '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost'] });
const ctx = await browser.newContext({ viewport: { width: 160, height: 120 } });
await ctx.route((u) => !/localhost/.test(u.hostname), (route) => {   // żadnych połączeń z siecią: biblioteki z dysku, reszta odrzucona
    const u = route.request().url().split('?')[0], m = u.match(/three@([\d.]+)\/(.*)$/), f = m ? path.join(DEPS, 'three', m[2]) : /cannon-es/.test(u) ? path.join(DEPS, 'cannon-es/dist/cannon-es.js') : /peerjs/.test(u) ? path.join(DEPS, 'peerjs/dist/peerjs.min.js') : null;
    if (f && fs.existsSync(f)) route.fulfill({ status: 200, contentType: 'text/javascript', body: fs.readFileSync(f) }); else route.abort();
});
await ctx.addInitScript(() => { const st = window.setTimeout; window.setTimeout = (f, ...a) => /location\.reload/.test(String(f)) ? 0 : st(f, ...a);   // Staff wyrzuca gości przeładowaniem strony, tu potrzebna jest sama scena
    const RD = Date; let off = RD.UTC(2026, 8, 10, 12) - RD.now(); window.__month = (m) => { off = RD.UTC(2026, m, 10, 12) - RD.now(); }; window.Date = class extends RD { constructor(...a) { if (a.length) super(...a); else super(RD.now() + off); } static now() { return RD.now() + off; } };   // stała data poza sezonami: ozdoby świąteczne nie wchodzą do stałej sceny (krampus istnieje tylko w grudniu)
    let s = 12345; window.__seed = (v) => { s = v >>> 0; }; Math.random = () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; });

async function capture(id) {   // działa w przeglądarce
    const E = await import('./core/engine.js'), M = await import('./main.js'), T = E.THREE, L = E.L;
    window.__month(id === 'krampus' ? 11 : 8); window.__seed(777); await M.loadLevel(id); await new Promise(r => setTimeout(r, 1800));
    const meshes = []; const key = (o) => Array.from(o.matrixWorld.elements, v => Math.round(v * 500)).join();
    L.root.updateMatrixWorld(true); L.root.traverse(o => { if (o.isMesh) meshes.push([o, key(o)]); });
    const lampAt = new Map(); L.root.traverse(o => { if (o.isPointLight || o.isSpotLight || o.isSprite) lampAt.set(o, o.getWorldPosition(new T.Vector3())); });
    await new Promise(r => setTimeout(r, 1500)); L.root.updateMatrixWorld(true);
    const shown = (o) => { for (let p = o; p; p = p.parent) if (!p.visible) return false; return true; };
    const lin = (c) => c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4, cvs = document.createElement('canvas'), g2 = cvs.getContext('2d', { willReadFrequently: true }), cache = new Map(), N = 32;
    const small = (t) => {   // tekstura zmniejszona do 32 x 32 w kolorach liniowych
        if (cache.has(t)) return cache.get(t); let out = null; const im = t.image;
        try {
            if (im && im.data) { out = new Float32Array(N * N * 4); const ch = im.data.length / (im.width * im.height); for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const i = (Math.floor(y * im.height / N) * im.width + Math.floor(x * im.width / N)) * ch; for (let k = 0; k < 4; k++) out[(y * N + x) * 4 + k] = k < ch ? im.data[i + k] / 255 : 1; } }
            else if (im && im.width) { cvs.width = cvs.height = N; g2.clearRect(0, 0, N, N); g2.imageSmoothingQuality = 'high'; g2.drawImage(im, 0, 0, N, N); const d = g2.getImageData(0, 0, N, N).data; out = Float32Array.from(d, (v, i) => i % 4 === 3 ? v / 255 : lin(v / 255)); }
        } catch (e) { /* niedostępny obraz */ }
        cache.set(t, out); return out;
    };
    // Powtarzalna faktura materiału: liczy się średni kolor (szczegóły daje tablica faktur w goglach), inaczej próbki w wierzchołkach robią trójkątne łaty
    const tiled = (t) => names.has(t) || names.has(t.image) || t.wrapS === T.RepeatWrapping, means = new Map(), mean = (t, d) => { let a = means.get(d); if (!a) { a = [0, 0, 0, 0]; for (let i = 0; i < d.length; i++) a[i % 4] += d[i] / (N * N); means.set(d, a); } return a; };
    const samp = (t, u, v, o) => { const d = t && small(t); if (!d) { o[0] = o[1] = o[2] = o[3] = 1; return; } if (tiled(t)) { const a = mean(t, d); for (let k = 0; k < 4; k++) o[k] = a[k]; return; } u = u * t.repeat.x + t.offset.x; v = v * t.repeat.y + t.offset.y; u -= Math.floor(u); v -= Math.floor(v); if (t.flipY) v = 1 - v; const i = (Math.min(N - 1, Math.floor(v * N)) * N + Math.min(N - 1, Math.floor(u * N))) * 4; for (let k = 0; k < 4; k++) o[k] = d[i + k]; };
    const names = new Map(); for (const k of ['wall', 'wallRust', 'floor', 'floorWet', 'plaster', 'wood', 'skin', 'bandage', 'camo']) { const t = E.tex[k]; if (t) { names.set(t, k); if (t.image) names.set(t.image, k); } }
    const shared = new Set(Object.values(E.tex)), images = [], imageIx = new Map(), objs = [], stats = { moving: 0, skinned: 0, hidden: 0, textured: 0 }, blobs = []; let off = 0;
    const b64 = (a) => { const u = new Uint8Array(a.buffer, a.byteOffset, a.byteLength); let s = ''; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode.apply(null, u.subarray(i, i + 32768)); return btoa(s); };
    const push = (a) => { const o = { off, n: a.length }; blobs.push(b64(a)); off += a.byteLength; return o; }, tm = [1, 1, 1, 1], te = [1, 1, 1, 1], v = new T.Vector3(), im = new T.Matrix4(), mw = new T.Matrix4(), ic = new T.Color();
    const picture = (t) => { if (imageIx.has(t)) return imageIx.get(t); const s = t.image, k = Math.min(1, 512 / Math.max(s.width, s.height)); cvs.width = Math.max(4, Math.round(s.width * k)); cvs.height = Math.max(4, Math.round(s.height * k)); g2.clearRect(0, 0, cvs.width, cvs.height); g2.drawImage(s, 0, 0, cvs.width, cvs.height); const i = images.length; images.push({ w: cvs.width, h: cvs.height, flipY: t.flipY, png: cvs.toDataURL('image/png').slice(22) }); imageIx.set(t, i); return i; };
    const roped = new Set(); for (const r of L.ropes) r.mesh.traverse(o => roped.add(o));
    for (const [o, k0] of meshes) {
        if (roped.has(o)) continue;   // liny rysuje gra, bo się bujają
        if (o.isSkinnedMesh) { stats.skinned++; continue; } if (!shown(o) || !o.parent) { stats.hidden++; continue; }
        const g = o.geometry, pos = g.attributes.position; if (!pos) continue; const moving = key(o) !== k0; if (moving) stats.moving++;
        const mats = Array.isArray(o.material) ? o.material : [o.material], groups = Array.isArray(o.material) && g.groups.length ? g.groups : [{ start: 0, count: Infinity, materialIndex: 0 }], total = g.index ? g.index.count : pos.count, inst = o.isInstancedMesh ? o.count : 1;
        for (const gr of groups) {
            const m = mats[gr.materialIndex || 0]; if (!m || m.visible === false || m.colorWrite === false) continue; const end = Math.min(total, gr.start + gr.count), n = end - gr.start; if (n <= 0) continue;
            const basic = m.isMeshBasicMaterial, uv = g.attributes.uv, vc = m.vertexColors && g.attributes.color, map = m.map && m.map.image ? m.map : null, em = m.emissive ? m.emissive.clone().multiplyScalar(m.emissiveIntensity || 0) : null, emMap = m.emissiveMap && m.emissiveMap.image ? m.emissiveMap : null;
            const uniq = map && uv && !shared.has(map) && !o.isInstancedMesh && map.image.getContext && total <= 600 && map.repeat.x === 1 && map.repeat.y === 1 && map.wrapS === T.ClampToEdgeWrapping, img = uniq ? picture(map) : -1; if (uniq) stats.textured++;
            const P = new Float32Array(n * inst * 3), C = new Float32Array(n * inst * 6), U = uniq ? new Float32Array(n * 2) : null;
            for (let q = 0; q < inst; q++) {
                mw.copy(o.matrixWorld); if (o.isInstancedMesh) { o.getMatrixAt(q, im); mw.multiply(im); if (o.instanceColor) o.getColorAt(q, ic); else ic.set(0xffffff); } else ic.set(0xffffff);
                for (let i = 0; i < n; i++) {
                    const vi = g.index ? g.index.getX(gr.start + i) : gr.start + i, j = (q * n + i); v.fromBufferAttribute(pos, vi).applyMatrix4(mw); P.set([v.x, v.y, v.z], j * 3);
                    if (map && uv && !uniq) samp(map, uv.getX(vi), uv.getY(vi), tm); else tm.fill(1); if (emMap && uv) samp(emMap, uv.getX(vi), uv.getY(vi), te); else te.fill(1); if (U) U.set([uv.getX(vi), uv.getY(vi)], i * 2);
                    const c = m.color || { r: 1, g: 1, b: 1 }, r = [c.r * tm[0] * ic.r * (vc ? vc.getX(vi) : 1), c.g * tm[1] * ic.g * (vc ? vc.getY(vi) : 1), c.b * tm[2] * ic.b * (vc ? vc.getZ(vi) : 1)];
                    C.set(basic ? [0, 0, 0, r[0], r[1], r[2]] : [r[0], r[1], r[2], em ? em.r * te[0] : 0, em ? em.g * te[1] : 0, em ? em.b * te[2] : 0], j * 6);
                }
            }
            objs.push({ name: o.name || '', ob: L.obstacles.findIndex(q => q.obj === o), at: o.getWorldPosition(new T.Vector3()).toArray(), moving, geo: g.type, tris: n * inst / 3, basic, op: m.transparent ? m.opacity : 1, trans: !!m.transparent, add: m.blending === T.AdditiveBlending, cut: m.alphaTest || 0, side: m.side, img, tex: map ? names.get(map) || names.get(map.image) || '' : null, wet: !!(m.roughnessMap || m.clearcoat > .2), alphaTex: !!(m.transparent && map), rough: m.roughness ?? 1, metal: m.metalness ?? 0, P: push(P), C: push(C), U: U ? push(U) : null });
        }
    }
    const f = (x) => Number.isFinite(x) ? Math.round(x * 1e4) / 1e4 : x > 0 ? 1e9 : -1e9, box = (b) => [b.min.x, b.min.y, b.min.z, b.max.x, b.max.y, b.max.z].map(f), lights = [], bo = L.bounds, fog = E.scene.fog;
    // Pula świateł (core/lightpool.js) gasi oryginalne lampy i świeci kopiami kilku najbliższych: bierzemy oryginały, a kopie pomijamy. Lampy ruchome i noszone przez potwory nie należą do stałej sceny.
    const carried = (o) => { for (let p = o.parent; p && p !== L.root && p !== E.scene; p = p.parent) { let sk = false; p.traverse(q => { if (q.isSkinnedMesh) sk = true; }); if (sk) return true; } return false; }, lit = (o) => (o.visible || o.userData.pooledSrc) && (!o.parent || shown(o.parent));
    E.scene.traverse(o => { if (!o.isLight || o.userData.pooled || !lit(o) || !(o.intensity > 0)) return; const p = o.getWorldPosition(new T.Vector3()), t = o.target ? o.target.getWorldPosition(new T.Vector3()) : null, was = lampAt.get(o); if (was && was.distanceTo(p) > .02 || carried(o)) return; lights.push({ type: o.type, p: p.toArray().map(f), to: t && t.toArray().map(f), c: o.color.toArray().map(f), i: f(o.intensity), d: f(o.distance || 0), k: f(o.decay || 2), g: o.groundColor && o.groundColor.toArray().map(f), rig: !L.root.getObjectById(o.id), angle: o.angle && f(o.angle), pen: o.penumbra }); });
    // Płomienie i poświaty lamp: sprite'y dodawane do obrazu, bez ruchomych, noszonych i drobnych (oczy)
    const glows = []; L.root.traverse(o => { if (!o.isSprite || o.material.blending !== T.AdditiveBlending || !shown(o) || carried(o)) return; const p = o.getWorldPosition(new T.Vector3()), k = o.getWorldScale(new T.Vector3()).x, a = o.material.opacity; if (k < .2 || k > 4 || a < .05 || !lampAt.has(o) || lampAt.get(o).distanceTo(p) > .02) return; glows.push({ p: p.toArray().map(f), c: o.material.color.toArray().map(q => f(q * a)), r: f(k / 2) }); });
    return { info: { glows, id, spawn: L.spawn, bounds: [bo.minX, bo.minY ?? -1e9, bo.minZ, bo.maxX, bo.maxY ?? 1e9, bo.maxZ].map(f), floorY: L.floorY, moveScale: L.moveScale, maxUp: L.maxUp, maxSpeedXZ: L.maxSpeedXZ, noSlide: !!L.noSlide, noGlide: !!L.noGlide,
        obstacles: L.obstacles.map(o => ({ b: box(o.box3), grip: o.grip, mat: o.material || o.mat || (o.obj && o.obj.userData && o.obj.userData.surface), keys: Object.keys(o).filter(k => !['obj', 'body', 'box3'].includes(k)) })), trampolines: L.trampolines.map(o => box(o.box3)),
        portals: L.portals.map(p => ({ b: box(p.box3), target: p.target, spawn: p.spawn, enter: !!p.onEnter, keys: Object.keys(p) })), ropes: L.ropes.map(r => ({ a: [r.body.position.x, r.body.position.y + r.halfHeight, r.body.position.z].map(f), l: f(r.halfHeight * 2) })), throwables: L.throwables.length, hints: L.hints.map(h => ({ id: h.id, p: [h.x, h.y, h.z].map(x => f(x ?? 0)), r: h.r })),
        fog: fog ? { c: fog.color.toArray().map(f), near: fog.near, far: fog.far, density: fog.density } : null, bg: E.scene.background && E.scene.background.isColor ? E.scene.background.toArray().map(f) : null, exposure: E.renderer.toneMappingExposure, lights }, objs, images, stats, blobs };
}
const page = await ctx.newPage(), errs = []; page.on('pageerror', (e) => errs.push(e.message));
await page.goto(`http://localhost:${server.address().port}/?three=${V}`); await page.waitForFunction(() => /Ready|Could not/.test(document.getElementById('status').innerText), null, { timeout: 120000 });
await page.evaluate(() => { try { localStorage.setItem('bagaboo_settings', JSON.stringify({ ver: 2, quality: 'medium' })); } catch (e) { /* brak zapisu */ } }); await page.click('#btnSolo', { timeout: 90000 }); await page.waitForTimeout(800);
await page.evaluate(async () => { const R = (await import('./core/engine.js')).renderer; R.render = () => {}; });   // obraz jest zbędny: logika i sceny działają dalej
let bad = 0;
for (const id of ids) {
    try {
        const r = await page.evaluate(capture, id), t = (q) => Math.round(r.objs.filter(q).reduce((a, o) => a + o.tris, 0)), bin = Buffer.concat(r.blobs.map(b => Buffer.from(b, 'base64'))); delete r.blobs;
        r.images.forEach((im, i) => { fs.mkdirSync(path.join(OUT, id), { recursive: true }); fs.writeFileSync(path.join(OUT, id, i + '.png'), Buffer.from(im.png, 'base64')); delete im.png; });
        fs.writeFileSync(path.join(OUT, id + '.json'), JSON.stringify(r)); fs.writeFileSync(path.join(OUT, id + '.bin'), bin);
        console.log(id.padEnd(11), 'obj', String(r.objs.length).padStart(4), 'tris', String(t(() => 1)).padStart(7), 'przezr.', t(o => o.trans), 'ruch', r.stats.moving, 'skin', r.stats.skinned, 'obrazy', r.images.length, 'kol', r.info.obstacles.length, 'drzwi', r.info.portals.map(p => p.target).join('/').slice(0, 60), 'św', r.info.lights.filter(l => !l.rig).length, 'poświaty', r.info.glows.length);
    } catch (e) { bad++; console.log(id, 'BŁĄD', String(e.message).slice(0, 300)); }
}
await browser.close(); server.close(); if (errs.length) console.log('błędy strony:', [...new Set(errs)].slice(0, 5)); process.exit(bad ? 1 : 0);
