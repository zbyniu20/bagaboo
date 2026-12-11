// Zapadka kształtu kodu (część testów szybkich): linie dłuższe niż LONG znaków utrudniają recenzję i diffy (levels/scarygta.js ma linie po 1750 znaków).
// Zasada: ŻADEN plik nie może mieć więcej długich linii ani dłuższej najdłuższej linii niż w `shape-baseline.json`, a nowy plik nie może mieć ich wcale.
// Poprawiasz formatowanie (krótsze linie)? Uruchom `node shape.mjs --update`, żeby zapadka się zacisnęła (baseline może się tylko zmniejszać; --update odmawia podniesienia).
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const HERE = path.dirname(fileURLToPath(import.meta.url)), ROOT = path.resolve(HERE, '..'), BASE = path.join(HERE, 'shape-baseline.json');
export const LONG = 400;
const DIRS = ['core', 'levels'], TOP = ['main.js', 'vite-entry.js'];
function files() { const out = [...TOP]; for (const d of DIRS) for (const f of fs.readdirSync(path.join(ROOT, d))) if (f.endsWith('.js')) out.push(d + '/' + f); return out; }
export function measure() {
    const res = {};
    for (const f of files()) {
        if (!fs.existsSync(path.join(ROOT, f))) continue;
        const lines = fs.readFileSync(path.join(ROOT, f), 'utf8').split('\n'); let count = 0, max = 0;
        for (const l of lines) { if (l.length > LONG) count++; if (l.length > max) max = l.length; }
        if (count) res[f] = { long: count, max: max };
    }
    return res;
}
const cur = measure(), update = process.argv.includes('--update');
const base = fs.existsSync(BASE) ? JSON.parse(fs.readFileSync(BASE, 'utf8')) : null;
let bad = 0;
if (!base || update) {
    if (base) for (const f in cur) if (!base[f] || cur[f].long > base[f].long || cur[f].max > base[f].max) { console.log('FAIL --update nie podnosi baseline:', f, JSON.stringify(cur[f]), 'baseline', JSON.stringify(base[f] || null)); bad++; }
    if (!bad) { fs.writeFileSync(BASE, JSON.stringify(cur, null, 1) + '\n'); console.log('ok   shape: baseline zapisany (' + Object.keys(cur).length + ' plików z długimi liniami)'); }
} else {
    for (const f in cur) { const b = base[f]; if (!b) { console.log('FAIL shape:', f, 'ma ' + cur[f].long + ' linii > ' + LONG + ' znaków (nowy plik albo nowe długie linie; łam linie, Prettier: .prettierrc)'); bad++; } else if (cur[f].long > b.long || cur[f].max > b.max) { console.log('FAIL shape:', f, 'długie linie rosną: ' + cur[f].long + ' (było ' + b.long + '), najdłuższa ' + cur[f].max + ' (było ' + b.max + ')'); bad++; } }
    if (!bad) { const better = Object.keys(base).filter((f) => !cur[f] || cur[f].long < base[f].long || cur[f].max < base[f].max).length; console.log('ok   shape: ' + Object.keys(cur).length + ' plików z długimi liniami, żaden nie urósł' + (better ? ' (' + better + ' poprawionych: `node shape.mjs --update` zaciśnie zapadkę)' : '')); }
}
process.exit(bad ? 1 : 0);
