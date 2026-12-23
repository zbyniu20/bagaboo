// Zamienia surowe dane z capture.mjs na poziomy dla gry na Questa: uproszczone kanciaste bryły, wypalone światło i cień, sektory, atlas napisów.
// Użycie: node tools/quest3/levels/bake.mjs <katalog surowych danych> <katalog wyjściowy> [id,id...]
// Wynik: <id>.json (kolizje, drzwi, światła, granice) i <id>_mesh.bytes (siatki; opis formatu w Core/World/LevelGeometry.cs), <id>_signs.png (napisy i obrazy)
import fs from 'node:fs'; import path from 'node:path'; import { MeshoptSimplifier } from 'meshoptimizer'; import { PNG } from 'pngjs'; import { pack } from './pack.mjs';
await MeshoptSimplifier.ready;
const [RAW, OUT, only] = process.argv.slice(2); fs.mkdirSync(OUT, { recursive: true });
const CELL = 14, MAX_TRIS = 165000, BRIGHTER = { custom: 2.2 }, GATES = JSON.parse(fs.readFileSync(new URL('./gates.json', import.meta.url))), LOOSE = JSON.parse(fs.readFileSync(new URL('./loose.json', import.meta.url))), KIND = Object.fromEntries(JSON.parse(fs.readFileSync(new URL('../../../godot/BagaBooQuest/game-data.json', import.meta.url))).levels.map(l => [l.id, l.kind])), MATS = { wall: 1, floor: 2, floorWet: 2, plaster: 3, wood: 4, skin: 6, bandage: 6, camo: 6, wallRust: 7 }, sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], norm = (a) => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const srgb = (c) => Math.round(255 * Math.min(1, Math.max(0, c <= .0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - .055)));

// Drzewo pudełek kolizji: szybkie promienie cienia
function bvh(boxes) {
    const make = (list) => {
        const b = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9]; for (const q of list) for (let k = 0; k < 3; k++) { b[k] = Math.min(b[k], q[k]); b[k + 3] = Math.max(b[k + 3], q[k + 3]); }
        if (list.length <= 4) return { b, list }; const ax = [0, 1, 2].reduce((m, k) => b[k + 3] - b[k] > b[m + 3] - b[m] ? k : m, 0); list.sort((p, q) => p[ax] + p[ax + 3] - q[ax] - q[ax + 3]); const h = list.length >> 1; return { b, l: make(list.slice(0, h)), r: make(list.slice(h)) };
    };
    const root = make(boxes.slice()), hit = (b, o, inv, len) => { let t0 = 0, t1 = len; for (let k = 0; k < 3; k++) { let a = (b[k] - o[k]) * inv[k], c = (b[k + 3] - o[k]) * inv[k]; if (a > c) [a, c] = [c, a]; if (a > t0) t0 = a; if (c < t1) t1 = c; if (t0 > t1) return false; } return true; };
    const any = (o, d, len) => { const inv = [1 / (d[0] || 1e-9), 1 / (d[1] || 1e-9), 1 / (d[2] || 1e-9)], st = [root]; while (st.length) { const n = st.pop(); if (!hit(n.b, o, inv, len)) continue; if (n.list) { for (const q of n.list) if (hit(q, o, inv, len)) return true; } else st.push(n.l, n.r); } return false; };
    any.near = (o, d, len) => {   // najbliższe trafienie: odległość i oś ściany (0..5 = +x, -x, +y, -y, +z, -z)
        const inv = [1 / (d[0] || 1e-9), 1 / (d[1] || 1e-9), 1 / (d[2] || 1e-9)], st = [root]; let best = len, face = -1; while (st.length) { const n = st.pop(); if (!hit(n.b, o, inv, best)) continue; if (!n.list) { st.push(n.l, n.r); continue; } for (const b of n.list) { let t0 = -1e9, t1 = 1e9, f = -1; for (let k = 0; k < 3; k++) { let a = (b[k] - o[k]) * inv[k], c = (b[k + 3] - o[k]) * inv[k], g = k * 2 + 1; if (a > c) { const q = a; a = c; c = q; g = k * 2; } if (a > t0) { t0 = a; f = g; } if (c < t1) t1 = c; } if (t0 < t1 && t0 > .01 && t0 < best) { best = t0; face = f; } } } return face < 0 ? null : [best, face];
    }; return any;
}
const DIRS = Array.from({ length: 18 }, (_, i) => { const u = (i + .5) / 18, r = Math.sqrt(u), a = i * 2.399963; return [r * Math.cos(a), r * Math.sin(a), Math.sqrt(1 - u)]; }), JIT = [[.55, .3, -.4], [-.45, .5, .35], [.2, -.55, .5], [-.35, -.3, -.55]];   // półkula ważona kosinusem i próbki miękkiego cienia

function bakeLevel(id) {
    const { info, objs, images } = JSON.parse(fs.readFileSync(path.join(RAW, id + '.json'), 'utf8')), raw = fs.readFileSync(path.join(RAW, id + '.bin')), bin = raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length), F = (r) => new Float32Array(bin, r.off, r.n);
    const solid = info.obstacles.map(o => o.b).filter(b => b.every(v => Math.abs(v) < 1e6) && b[3] - b[0] > .05 && b[5] - b[2] > .05), ray = bvh(solid.length ? solid : [[0, -99, 0, 0, -98, 0]]), lights = info.lights.filter(l => !l.rig);
    const hemi = info.lights.filter(l => l.type === 'HemisphereLight'), amb = info.lights.filter(l => l.type === 'AmbientLight'), sun = info.lights.filter(l => l.type === 'DirectionalLight'), pts = lights.filter(l => l.type === 'PointLight' || l.type === 'SpotLight');
    // Światło bezpośrednie z miękkim cieniem (4 próbki tarczy lampy lub słońca)
    const lift = (p, n, k) => [p[0] + n[0] * k, p[1] + n[1] * k, p[2] + n[2] * k];
    const direct = (p, n) => {
        const o = lift(p, n, .06), out = [0, 0, 0], add = (c, k) => { for (let i = 0; i < 3; i++) out[i] += c[i] * k; };
        for (const s of sun) { const d = norm(sub(s.p, s.to || [0, 0, 0])), c = dot(d, n); if (c <= 0) continue; let v = 0; for (const j of JIT) if (!ray(o, norm([d[0] + j[0] * .05, d[1] + j[1] * .05, d[2] + j[2] * .05]), 140)) v += .25; add(s.c, s.i * c * v); }
        for (const l of pts) {
            const v = sub(l.p, o), dist = Math.hypot(...v); if (l.d && dist > l.d) continue; const d = [v[0] / dist, v[1] / dist, v[2] / dist], c = Math.max(0, dot(d, n) * .8 + .2);
            let k = l.i / Math.max(.6, dist ** l.k); if (l.d) k *= Math.max(0, 1 - (dist / l.d) ** 4) ** 2; if (l.type === 'SpotLight') { const a = Math.acos(Math.max(-1, Math.min(1, dot(norm(sub(o, l.p)), norm(sub(l.to || [l.p[0], l.p[1] - 1, l.p[2]], l.p)))))); k *= Math.max(0, Math.min(1, ((l.angle || 1) - a) / .15 + 1)); }
            if (k * c < .004) continue; let s = 0; for (const j of JIT) { const q = [v[0] + j[0] * .5, v[1] + j[1] * .5, v[2] + j[2] * .5], m = Math.hypot(...q); if (!ray(o, [q[0] / m, q[1] / m, q[2] / m], Math.max(0, m - .4))) s += .25; } add(l.c, k * c * s);
        }
        return out;
    };
    const sky = (d) => { const o = [0, 0, 0], k = .5 + .5 * d[1]; for (const h of hemi) for (let i = 0; i < 3; i++) o[i] += (h.g[i] * (1 - k) + h.c[i] * k) * h.i; for (const a of amb) for (let i = 0; i < 3; i++) o[i] += a.c[i] * a.i; return o; };
    // Światło odbite: średnia jasność oświetlonych ścian w kostkach 1 m, osobno dla sześciu kierunków
    const cache = new Map(), GC = 1.0, face = (n) => { const a = n.map(Math.abs), k = a.indexOf(Math.max(...a)); return k * 2 + (n[k] < 0 ? 1 : 0); }, ck3 = (p, f) => (Math.floor(p[0] / GC) + 4096) * 16777216 * 2 + (Math.floor(p[1] / GC) + 512) * 98304 + (Math.floor(p[2] / GC) + 4096) * 6 + f;
    const store = (p, n, rgb) => { const k = ck3(lift(p, n, -.05), face(n)); let q = cache.get(k); if (!q) cache.set(k, q = [0, 0, 0, 0]); q[0] += rgb[0]; q[1] += rgb[1]; q[2] += rgb[2]; q[3]++; };
    const gather = (p, n) => {
        const o = lift(p, n, .08), t = Math.abs(n[1]) > .9 ? [1, 0, 0] : [0, 1, 0], x = norm(cross(t, n)), y = cross(n, x), out = [0, 0, 0]; let ao = 0;
        for (const q of DIRS) { const d = [x[0] * q[0] + y[0] * q[1] + n[0] * q[2], x[1] * q[0] + y[1] * q[1] + n[1] * q[2], x[2] * q[0] + y[2] * q[1] + n[2] * q[2]], h = ray.near(o, d, 24); let c; if (!h) { c = sky(d); ao += 1; } else { ao += Math.min(1, h[0] / 1.4); const e = cache.get(ck3([o[0] + d[0] * h[0] * 1.002 + d[0] * .03, o[1] + d[1] * h[0] * 1.002 + d[1] * .03, o[2] + d[2] * h[0] * 1.002 + d[2] * .03], h[1])); const s = sky(d); c = e ? [e[0] / e[3] * 1.5 + s[0] * .12, e[1] / e[3] * 1.5 + s[1] * .12, e[2] / e[3] * 1.5 + s[2] * .12] : s.map(v => v * .12); } for (let i = 0; i < 3; i++) out[i] += c[i] / DIRS.length; }
        return [out, ao / DIRS.length];
    };

    // 1. Wybór i uproszczenie obiektów
    const tris = [], signs = [], movers = [], loose = LOOSE[id] || {}, tiles = loose.tiles ? Array.from({ length: loose.tiles.n * loose.tiles.n }, (_, i) => [((i % loose.tiles.n) - (loose.tiles.n - 1) / 2) * loose.tiles.pitch, loose.tiles.y, (Math.floor(i / loose.tiles.n) - (loose.tiles.n - 1) / 2) * loose.tiles.pitch + loose.tiles.z]) : [],
        gates = GATES[id] || loose.solid || tiles, isGate = (b) => gates.findIndex(g => [0, 1, 2].every(k => g[k] === null || Math.abs((b[k] + b[k + 3]) / 2 - g[k]) < .15)) + 1, near = (l, at) => (l || []).some(q => Math.hypot(at[0] - q[0], at[2] - q[1]) < q[2]), mover = (n, at) => { const p = at.map(v => Math.round(v * 1000) / 1000), k = movers.findIndex(m => m.p.join() === p.join()); return 100 + (k >= 0 ? k : movers.push({ n, p }) - 1); }, skip = { ruch: 0, blask: 0, przezr: 0 }; let before = 0;
    for (const o of objs) {
        let dyn = o.ob >= 0 ? isGate(info.obstacles[o.ob].b) : 0; if (!dyn && o.ob < 0 && near(loose.drop, o.at)) dyn = -1; else if (!dyn && (o.moving || (o.ob < 0 && near(loose.part, o.at)))) { skip.ruch++; dyn = mover(o.name, o.at); } if (o.add) { skip.blask++; continue; }
        if (o.img >= 0) { if (dyn >= 0) signs.push(o); continue; } if (o.trans && (o.alphaTex || o.op < .3)) { skip.przezr++; continue; }
        const mat = (o.tex ? MATS[o.tex] || 0 : o.metal > .5 ? 5 : 0) + (o.wet || o.rough < .4 ? 128 : 0), P = F(o.P), C = F(o.C), n = P.length / 3; for (const [from, to] of loose.paint || []) if (from.every((v, k) => Math.abs(C[k] - v) < .004)) for (let i = 0; i < C.length; i += 6) for (let k = 0; k < 3; k++) C[i + k] *= to[k] / from[k];
        before += n / 3; const map = new Map(), pos = [], src = [], ix = new Uint32Array(n);
        for (let i = 0; i < n; i++) { const k = Math.round(P[i * 3] * 2000) + ',' + Math.round(P[i * 3 + 1] * 2000) + ',' + Math.round(P[i * 3 + 2] * 2000); let j = map.get(k); if (j === undefined) { j = pos.length / 3; map.set(k, j); pos.push(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]); src.push(i); } ix[i] = j; }
        let out = ix; if (n / 3 > 120) out = MeshoptSimplifier.simplify(ix, new Float32Array(pos), 3, Math.max(120, Math.round(n * (n / 3 > 2000 ? .16 : .34) / 3) * 3), .018, ['ErrorAbsolute'])[0];
        const same = out === ix;
        for (let t = 0; t < out.length; t += 3) { const a = [], c = [0, 0, 0, 0, 0, 0]; for (let q = 0; q < 3; q++) { const j = out[t + q], i = same ? t + q : src[j]; a.push([pos[j * 3], pos[j * 3 + 1], pos[j * 3 + 2]]); for (let k = 0; k < 6; k++) c[k] += C[i * 6 + k] / 3; } if (a[0].some(Number.isNaN)) continue; tris.push([a, c, mat, dyn]); }   // jeden kolor na ścianę: kanciasty styl
    }
    const added = (loose.add || []).flatMap(q => Array.from({ length: q.n || 1 }, (_, i) => ({ ...q, b: q.b.map((v, k) => v + i * (q.step || [0, 0, 0])[k % 3]) })));
    for (const { b, c, glow, part } of added) {   // bryły, których brakowało w oryginale, i nowe elementy świetlne
        const dyn = part ? mover(part, [0, 1, 2].map(k => (b[k] + b[k + 3]) / 2)) : 0, col = glow ? [0, 0, 0, ...c] : [...c, 0, 0, 0], v = (i) => [b[i & 1 ? 3 : 0], b[i & 2 ? 4 : 1], b[i & 4 ? 5 : 2]];
        for (const [i, j, k, l] of [[0, 4, 6, 2], [1, 3, 7, 5], [0, 1, 5, 4], [2, 6, 7, 3], [0, 2, 3, 1], [4, 5, 7, 6]]) tris.push([[v(i), v(j), v(k)], col, 0, dyn], [[v(i), v(k), v(l)], col, 0, dyn]);
    }
    // 2. Podział dużych ścian, żeby światło miało gdzie się ułożyć
    let edge = 1.0, list; const split = (E2) => { const r = [], st = tris.map(t => t); while (st.length) { const t = st.pop(), a = t[0], L = [0, 1, 2].map(i => { const d = sub(a[i], a[(i + 1) % 3]); return dot(d, d); }), m = L.indexOf(Math.max(...L)); if (L[m] <= E2 || r.length + st.length > MAX_TRIS * 2) { r.push(t); continue; } const p = a[m], q = a[(m + 1) % 3], s = a[(m + 2) % 3], h = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2, (p[2] + q[2]) / 2]; st.push([[p, h, s], t[1], t[2], t[3]], [[h, q, s], t[1], t[2], t[3]]); } return r; };
    for (;;) { list = split(edge * edge); if (list.length <= MAX_TRIS || edge > 40) break; edge *= 1.35; }
    // 3. Światło: przebieg bezpośredni (zapisuje odbicia), potem zebranie odbić, na końcu wspólna ekspozycja poziomu
    const cells = new Map(), memo = new Map(), faces = [], q5 = (v) => Math.round(v * 500), albedo = (c) => { const em = Math.max(c[3], c[4], c[5]), glow = em > Math.max(c[0], c[1], c[2]) * .6 && em > .02; return [glow ? [c[3] + c[0] * .2, c[4] + c[1] * .2, c[5] + c[2] * .2] : c.slice(0, 3), glow]; };
    for (const [a, c, mat, dyn] of list) {
        const n = norm(cross(sub(a[1], a[0]), sub(a[2], a[0]))), [alb, glow] = albedo(c), nk = n.map(v => Math.round(v * 20)).join(), keys = a.map(p => q5(p[0]) + ',' + q5(p[1]) + ',' + q5(p[2]) + ',' + nk), size = Math.hypot(...cross(sub(a[1], a[0]), sub(a[2], a[0])));
        if (glow) { if (size > .02) store(a[0], n, alb.map(v => Math.min(6, v * 3))); } else for (let q = 0; q < 3; q++) { let L = memo.get(keys[q]); if (!L) memo.set(keys[q], L = { p: a[q], n, d: direct(a[q], n) }); if (size > .02) store(a[q], n, alb.map((v, i) => v * L.d[i])); }
        faces.push([a, alb, glow, mat, dyn, keys]);
    }
    const lum = (c) => c[0] * .3 + c[1] * .59 + c[2] * .11, all = []; for (const L of memo.values()) { const [g, ao] = gather(L.p, L.n); L.v = L.d.map((v, i) => v + g[i] * (.55 + .45 * ao)); L.ao = ao; }
    for (const [a, alb, glow, , , keys] of faces) if (!glow && a[0][0] > info.bounds[0] - 4 && a[0][0] < info.bounds[3] + 4 && a[0][2] > info.bounds[2] - 4 && a[0][2] < info.bounds[5] + 4) { const A = Math.hypot(...cross(sub(a[1], a[0]), sub(a[2], a[0]))); for (const k of keys) all.push([lum(memo.get(k).v) * lum(alb), A]); }   // jasność widziana przez oko, ważona powierzchnią
    all.sort((a, b) => a[0] - b[0]); const total = all.reduce((q, a) => q + a[1], 0), pct = (k) => { let q = 0; for (const [v, A] of all) if ((q += A) >= total * k) return v; return 1; };
    const shade = (e) => { const k = 1.12 / (1 + Math.max(...e) / 2.6); return e.map(v => Math.round(Math.sqrt(Math.min(4, v * k) / 4) * 255)); };   // miękkie ograniczenie jasności z zachowaniem barwy lampy
    const horror = KIND[id] === 'level', med = pct(.5) || 1, hi9 = pct(.97) || 1, ex = (BRIGHTER[id] || 1) * Math.max(.1, Math.min(60, (horror ? .07 : .12) / med, (horror ? 1.6 : 1.1) / hi9)), floor = horror ? .12 : .18;   // horror ciemniejszy niż gry, ale zawsze czytelny
    for (const [a, alb, glow, mat, dyn, keys] of faces) {
        if (dyn < 0) continue;   // tylko rzuca cień i odbija światło; w grze rysuje to skrypt poziomu
        const mid = [(a[0][0] + a[1][0] + a[2][0]) / 3, 0, (a[0][2] + a[1][2] + a[2][2]) / 3], big = Math.max(CELL, Math.sqrt((info.bounds[3] - info.bounds[0]) * (info.bounds[5] - info.bounds[2]) / 64)), far = mid[0] < info.bounds[0] - 10 || mid[0] > info.bounds[3] + 10 || mid[2] < info.bounds[2] - 10 || mid[2] > info.bounds[5] + 10, ck = dyn ? 'd' + dyn : far ? 'tło' + (mid[0] < info.spawn[0] ? 0 : 1) + (mid[2] < info.spawn[2] ? 0 : 1) : Math.floor(mid[0] / big) + ',' + Math.floor(mid[2] / big); let cell = cells.get(ck); if (!cell) cells.set(ck, cell = { ix: new Map(), v: [], t: [], gate: dyn });
        const al = [srgb(alb[0]), srgb(alb[1]), srgb(alb[2]), glow ? 255 : 0];
        a.forEach((p, q) => { const L = glow ? null : memo.get(keys[q]), li = L ? shade(L.v.map(v => v * ex + floor * (.4 + .6 * L.ao))) : [128, 128, 128], vk = keys[q].slice(0, keys[q].length) + '|' + al + '|' + li + '|' + mat; let j = cell.ix.get(vk); if (j === undefined) { j = cell.v.length; cell.ix.set(vk, j); cell.v.push([p, al, li, mat]); } cell.t.push(j); });
    }
    // Poświaty: tylko przy lampach, które mają świecącą obudowę
    const lamps = faces.filter(f => f[2] && f[4] < 100).map(f => [0, 1, 2].map(k => (f[0][0][k] + f[0][1][k] + f[0][2][k]) / 3)), r2 = (v) => Math.round(v * 1000) / 1000, halos = pts.filter(l => lamps.some(p => Math.hypot(p[0] - l.p[0], p[1] - l.p[1], p[2] - l.p[2]) < .9)).map(l => ({ p: l.p.map(r2), c: l.c.map(r2), r: Math.round(Math.min(1.6, .5 + l.i * .02) * 100) / 100 }));
    for (const g of info.glows || []) if (!halos.some(h => Math.hypot(h.p[0] - g.p[0], h.p[1] - g.p[1], h.p[2] - g.p[2]) < .5)) halos.push({ p: g.p.map(r2), c: g.c.map(v => r2(Math.min(2, v * 1.6))), r: r2(Math.max(.25, g.r * 1.3)) }); halos.splice(96);
    // 4. Zapis siatek: sektor = granice, wierzchołki (3 x int16 w granicach, kolor RGBA, światło RGBA), indeksy
    const parts = [], w32 = (v) => { const b = Buffer.alloc(4); b.writeInt32LE(v); parts.push(b); }, wf = (v) => { const b = Buffer.alloc(4); b.writeFloatLE(v); parts.push(b); }; parts.push(Buffer.from('BGL2')); let nt = 0, nv = 0; const chunks = [];
    for (const c of cells.values()) for (let s = 0; s < c.t.length;) { const m = new Map(), v = [], t = []; while (s < c.t.length && v.length < 65000) { for (let q = 0; q < 3; q++) { const j = c.t[s + q]; let k = m.get(j); if (k === undefined) { k = v.length; m.set(j, k); v.push(c.v[j]); } t.push(k); } s += 3; } chunks.push({ v, t, gate: c.gate }); }
    w32(chunks.length);
    for (const { v, t, gate } of chunks) { w32(gate);
        const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (const [p] of v) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], p[k]); hi[k] = Math.max(hi[k], p[k]); } for (let k = 0; k < 3; k++) hi[k] = Math.max(hi[k], lo[k] + .001); [...lo, ...hi].forEach(wf); w32(v.length); w32(t.length);
        const b = Buffer.alloc(v.length * 14); v.forEach(([p, al, li, mat], i) => { for (let k = 0; k < 3; k++) b.writeUInt16LE(Math.round((p[k] - lo[k]) / (hi[k] - lo[k]) * 65535), i * 14 + k * 2); for (let k = 0; k < 4; k++) { b[i * 14 + 6 + k] = al[k]; b[i * 14 + 10 + k] = k < 3 ? li[k] : mat; } }); parts.push(b); const x = Buffer.alloc(t.length * 2); t.forEach((q, i) => x.writeUInt16LE(q, i * 2)); parts.push(x); nt += t.length / 3; nv += v.length;
    }
    // 5. Napisy i obrazy w jednym atlasie
    const used = [...new Set(signs.map(s => s.img))], pics = used.map(i => ({ i, png: PNG.sync.read(fs.readFileSync(path.join(RAW, id, i + '.png'))) })).sort((a, b) => b.png.height - a.png.height); let atlas = null; const at = new Map();
    if (pics.length) { let S = 256, ok = false; while (!ok && S < 4096) { S *= 2; let x = 0, y = 0, h = 0; ok = true; at.clear(); for (const { i, png } of pics) { if (x + png.width + 2 > S) { x = 0; y += h; h = 0; } if (y + png.height + 2 > S || png.width + 2 > S) { ok = false; break; } at.set(i, [x + 1, y + 1, png.width, png.height, S]); x += png.width + 2; h = Math.max(h, png.height + 2); } } atlas = new PNG({ width: S, height: S }); for (const { i, png } of pics) { const [x, y] = at.get(i); PNG.bitblt(png, atlas, 0, 0, png.width, png.height, x, y); } fs.writeFileSync(path.join(OUT, id + '_signs.png'), PNG.sync.write(atlas)); }
    const sv = [], st = []; for (const o of signs) { const P = F(o.P), U = F(o.U), C = F(o.C), [x, y, w, h, S] = at.get(o.img), fl = images[o.img].flipY; for (let i = 0; i < P.length / 3; i++) { const u = Math.min(1, Math.max(0, U[i * 2])), v0 = Math.min(1, Math.max(0, U[i * 2 + 1])), v = fl ? 1 - v0 : v0; sv.push([P[i * 3], P[i * 3 + 1], P[i * 3 + 2], (x + u * w) / S, 1 - (y + v * h) / S, o.basic ? 1 : 0]); st.push(st.length); } }
    w32(sv.length); { const b = Buffer.alloc(sv.length * 24); sv.forEach((q, i) => q.forEach((v, k) => b.writeFloatLE(v, i * 24 + k * 4))); parts.push(b); }
    const buf = Buffer.concat(parts); fs.writeFileSync(path.join(OUT, id + '_mesh.bytes'), pack(buf)); const r3 = (a) => a.map(v => Math.round(v * 1000) / 1000);
    const doc = { id, spawn: r3(info.spawn), bounds: info.bounds, floorY: info.floorY ?? null, moveScale: info.moveScale ?? 1, maxUp: info.maxUp ?? null, maxSpeedXZ: info.maxSpeedXZ ?? null, noSlide: info.noSlide, noGlide: info.noGlide, obstacles: info.obstacles.map(o => { const q = { b: r3(o.b) }; if (o.grip) q.g = o.grip; if (o.mat) q.m = o.mat; const gt = isGate(o.b); if (gt) q[GATES[id] ? 'gate' : 'part'] = gt; return q; }).concat(added.filter(q => q.solid).map(q => ({ b: q.b }))), trampolines: info.trampolines.map(r3), ropes: Array.isArray(info.ropes) ? info.ropes : [], portals: info.portals.map(p => ({ b: r3(p.b), target: p.target, spawn: p.spawn })), fog: info.fog, sky: info.bg, moving: movers, halos, lights: pts.map(l => ({ p: r3(l.p), c: r3(l.c), i: r3([l.i])[0], d: l.d })) };
    fs.writeFileSync(path.join(OUT, id + '.json'), JSON.stringify(doc).replace(/\{"b"/g, '\n{"b"')); return `${id.padEnd(11)} trójkąty ${Math.round(before)} -> ${nt}, wierzchołki ${nv}, sektory ${chunks.length}, krawędź ${edge.toFixed(1)} m, ekspozycja ${ex.toFixed(2)}, napisy ${pics.length}${atlas ? ' (atlas ' + atlas.width + ')' : ''}, ${(buf.length / 1048576).toFixed(1)} MB, pominięte ${JSON.stringify(skip)}`;
}
for (const f of fs.readdirSync(RAW).filter(f => f.endsWith('.json') && (!only || only.split(',').includes(f.slice(0, -5))))) { const t = Date.now(); console.log(bakeLevel(f.slice(0, -5)), ((Date.now() - t) / 1000).toFixed(1) + ' s'); }
