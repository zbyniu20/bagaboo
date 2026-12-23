// Pakowanie siatek poziomu: bajty tego samego pola obok siebie, zapisane jako różnice, potem deflate (ok. 5 razy mniej niż BGL2). Odwraca to Core/World/LevelPack.cs.
// Format: "BGZ1", długość BGL2 (int32), deflate z ciągów [długość int32, bajty]: nagłówki sektorów, 14 pól wierzchołka, 2 pola indeksu, napisy.
import fs from 'node:fs'; import zlib from 'node:zlib'; import { pathToFileURL } from 'node:url';
export function pack(d) {
    if (d.toString('latin1', 0, 4) !== 'BGL2') throw new Error('to nie jest BGL2');
    const heads = [d.subarray(0, 8)], cols = Array.from({ length: 16 }, () => []), n = d.readInt32LE(4); let o = 8;
    const words = (at, count, step, c) => { const lo = Buffer.alloc(count), hi = Buffer.alloc(count); for (let i = 0, p = 0; i < count; i++) { const x = d.readUInt16LE(at + i * step), e = (x - p) & 65535; p = x; lo[i] = e & 255; hi[i] = e >> 8; } cols[c].push(lo); cols[c + 1].push(hi); };
    for (let i = 0; i < n; i++) {
        const nv = d.readInt32LE(o + 28), ni = d.readInt32LE(o + 32); heads.push(d.subarray(o, o + 36)); o += 36;
        for (let k = 0; k < 6; k += 2) words(o + k, nv, 14, k); for (let k = 6; k < 14; k++) { const b = Buffer.alloc(nv); for (let v = 0, p = 0; v < nv; v++) { const x = d[o + v * 14 + k]; b[v] = x - p; p = x; } cols[k].push(b); }
        o += nv * 14; words(o, ni, 2, 14); o += ni * 2;
    }
    const parts = [Buffer.concat(heads), ...cols.map(c => Buffer.concat(c)), d.subarray(o)].flatMap(b => { const l = Buffer.alloc(4); l.writeInt32LE(b.length); return [l, b]; }), head = Buffer.alloc(8); head.write('BGZ1', 'latin1'); head.writeInt32LE(d.length, 4);
    return Buffer.concat([head, zlib.deflateRawSync(Buffer.concat(parts), { level: 9 })]);
}
export function unpack(z) {
    if (z.toString('latin1', 0, 4) !== 'BGZ1') return z;
    const r = zlib.inflateRawSync(z.subarray(8)), s = []; for (let o = 0; o < r.length;) { const l = r.readInt32LE(o); s.push(r.subarray(o + 4, o + 4 + l)); o += 4 + l; }
    const d = Buffer.alloc(z.readInt32LE(4)), h = s[0], n = h.readInt32LE(4), c = s.slice(1, 17), at = new Int32Array(16); h.copy(d, 0, 0, 8); let o = 8;
    const words = (to, count, step, k) => { for (let i = 0, p = 0; i < count; i++) { p = (p + c[k][at[k]++] + (c[k + 1][at[k + 1]++] << 8)) & 65535; d.writeUInt16LE(p, to + i * step); } };
    for (let i = 0; i < n; i++) { const q = 8 + i * 36, nv = h.readInt32LE(q + 28), ni = h.readInt32LE(q + 32); h.copy(d, o, q, q + 36); o += 36; for (let k = 0; k < 6; k += 2) words(o + k, nv, 14, k); for (let k = 6; k < 14; k++) for (let v = 0, p = 0; v < nv; v++) { p = (p + c[k][at[k]++]) & 255; d[o + v * 14 + k] = p; } o += nv * 14; words(o, ni, 2, 14); o += ni * 2; }
    s[17].copy(d, o); return d;
}
if (import.meta.url === pathToFileURL(process.argv[1] || '').href) for (const f of process.argv.slice(2)) { const d = fs.readFileSync(f); if (d.toString('latin1', 0, 4) === 'BGZ1') continue; const z = pack(d); if (!unpack(z).equals(d)) throw new Error('niezgodne po rozpakowaniu: ' + f); fs.writeFileSync(f, z); }
