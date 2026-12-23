// Statyczne kontrole kodu w czystym Node (bez przeglądarki, ułamek sekundy):
//   - każdy import względny wskazuje istniejący plik, a każda importowana nazwa jest tam wyeksportowana (literówka = błąd dopiero w przeglądarce),
//   - brak cykli importów i martwych plików (nikt ich nie importuje i nie ma ich w rejestrze),
//   - tryby: registry <-> MODES w games.js <-> ARRIVAL_FROM_* <-> import w pliku trybu; poziomy: registry <-> LV w levels.js,
//   - karty poziomów i trybów mają komplet pól, a karty trybów mieszczą się w limitach z nagłówka core/levelcards.js.
// Użycie: cd tests && node static.mjs
import fs from 'fs';
import path from 'path';
import { fileURLToPath, pathToFileURL } from 'url';
import { check, done } from './lib.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const R = await import(pathToFileURL(path.join(ROOT, 'core/registry.js')).href);
const LC = await import(pathToFileURL(path.join(ROOT, 'core/levelcards.js')).href);

// ---------- pliki i ich importy / eksporty ----------
const files = ['main.js', ...['core', 'levels'].flatMap(d => fs.readdirSync(path.join(ROOT, d)).filter(f => f.endsWith('.js')).map(f => d + '/' + f))];
// bez komentarzy całoliniowych i blokowych na początku linii (przykłady "import {...}" w opisach nie są kodem)
const code = (p) => read(p).replace(/^\s*\/\*[\s\S]*?\*\//gm, '').split('\n').filter(l => !/^\s*\/\//.test(l)).join('\n');

// Nazwy eksportowane z pliku. Deklaracje const/let/var mogą mieć kilka nazw po przecinku, więc czytamy je z głębokością nawiasów
function exportsOf(src) {
    const names = new Set();
    for (const m of src.matchAll(/^export\s+(?:async\s+)?(?:function\*?|class)\s+([\w$]+)/gm)) names.add(m[1]);
    for (const m of src.matchAll(/^export\s+\{([^}]*)\}/gm)) for (const part of m[1].split(',')) { const s = part.trim().split(/\s+as\s+/); if (s[0]) names.add((s[1] || s[0]).trim()); }
    for (const m of src.matchAll(/^export\s+(?:const|let|var)\s+/gm)) {
        let i = m.index + m[0].length, depth = 0, expectName = true, str = null;
        for (; i < src.length; i++) {
            const c = src[i];
            if (str) { if (c === '\\') i++; else if (c === str) str = null; continue; }
            if (c === '"' || c === "'" || c === '`') { str = c; continue; }
            if (expectName) {
                if (c === '{' || c === '[') { const end = src.indexOf(c === '{' ? '}' : ']', i); for (const n of src.slice(i + 1, end).split(',')) { const w = n.split(':').pop().split('=')[0].trim(); if (/^[\w$]+$/.test(w)) names.add(w); } i = end; expectName = false; continue; }
                const w = /^[\w$]+/.exec(src.slice(i)); if (w) { names.add(w[0]); i += w[0].length - 1; expectName = false; }
                continue;
            }
            if ('([{'.includes(c)) depth++; else if (')]}'.includes(c)) depth--;
            else if (depth === 0 && c === ',') expectName = true;
            else if (depth === 0 && (c === ';' || (c === '\n' && /[;)}\]'"`\w]\s*$/.test(src.slice(Math.max(0, i - 3), i)) && /^\s*(?:\/\/.*)?\n?\s*(?:export|import|function|const|let|var|class|\/\/|\/\*|$)/.test(src.slice(i + 1, i + 40))))) break;
        }
    }
    return names;
}
const SRC = Object.fromEntries(files.map(f => [f, code(f)])), EXP = Object.fromEntries(files.map(f => [f, exportsOf(SRC[f])]));
const IMPORT_RE = /^\s*import\s+(?:([\w$]+)\s*,?\s*)?(?:\{([^}]*)\}|\*\s+as\s+([\w$]+))?\s*(?:from\s*)?['"]([^'"]+)['"]/gm;
const graph = {}, importedBy = {};
for (const f of files) {
    graph[f] = new Set();
    for (const m of SRC[f].matchAll(IMPORT_RE)) {
        const spec = m[4]; if (!spec.startsWith('.')) continue;   // biblioteki (three, cannon-es) pomijamy
        const target = path.posix.normalize(path.posix.join(path.posix.dirname(f), spec));
        if (!fs.existsSync(path.join(ROOT, target))) { check(f + ': imports a missing file ' + spec, false); continue; }
        graph[f].add(target); (importedBy[target] = importedBy[target] || new Set()).add(f);
        if (m[2] !== undefined && EXP[target]) for (const part of m[2].split(',')) {
            const name = part.trim().split(/\s+as\s+/)[0].trim(); if (!name) continue;
            check(f + ': imports ' + name + ' that ' + target + ' does not export', EXP[target].has(name));
        }
    }
    for (const m of SRC[f].matchAll(/import\(\s*['"](\.[^'"]+)['"]\s*\)/g)) {
        const target = path.posix.normalize(path.posix.join(path.posix.dirname(f), m[1]));
        check(f + ': dynamic import of a missing file ' + m[1], fs.existsSync(path.join(ROOT, target)));
        (importedBy[target] = importedBy[target] || new Set()).add(f);
    }
}
// Cykle importów (algorytm Tarjana): każdy zbiór silnie spójny z więcej niż jednym plikiem to cykl
{
    let idx = 0; const stack = [], on = new Set(), index = {}, low = {}, cycles = [];
    const visit = (v) => {
        index[v] = low[v] = idx++; stack.push(v); on.add(v);
        for (const w of graph[v] || []) { if (!(w in index)) { visit(w); low[v] = Math.min(low[v], low[w]); } else if (on.has(w)) low[v] = Math.min(low[v], index[w]); }
        if (low[v] === index[v]) { const comp = []; let w; do { w = stack.pop(); on.delete(w); comp.push(w); } while (w !== v); if (comp.length > 1) cycles.push(comp); }
    };
    for (const f of files) if (!(f in index)) visit(f);
    check('imports: no cycles', cycles.length === 0, cycles.map(c => c.join(' <-> ')).join(' | '));
}
// Martwe pliki: core/ importowany przez kogoś, poziom wczytywany przez rejestr (levelPath) albo dodatkowo przez extras
const loadedByRegistry = new Set(R.LEVEL_DEFS.filter(d => d.kind !== 'virtual').flatMap(d => [R.levelPath(d), ...(d.extras || [])]).map(p => p.replace(/^\.\//, '')));
for (const f of files) if (f !== 'main.js' && !importedBy[f] && !loadedByRegistry.has(f)) check('dead file: ' + f + ' is not imported anywhere nor loaded by the registry', false);

// ---------- tryby (salon Games) i poziomy (sala Levels) ----------
const gamesSrc = read('levels/games.js');
const modesBlock = (gamesSrc.match(/const MODES = \[([\s\S]*?)\n\];/) || ['', ''])[1];
const modes = [...modesBlock.matchAll(/\{\s*cat:\s*'(\w+)',\s*label:\s*'([^']+)'[^}]*?target:\s*'(\w+)'[^}]*?desc:\s*\[([^\]]*)\]/g)].map(m => ({ cat: m[1], label: m[2], target: m[3], desc: [...m[4].matchAll(/'((?:[^'\\]|\\.)*)'/g)].map(x => x[1]) }));
const gameIds = R.LEVEL_DEFS.filter(d => d.kind === 'game').map(d => d.id);
check('games.js: MODES parsed', modes.length > 0, modes.length);
check('modes: every game in the registry has a door in MODES and vice versa', JSON.stringify(gameIds.filter(i => !modes.some(m => m.target === i))) === '[]' && JSON.stringify(modes.filter(m => !gameIds.includes(m.target)).map(m => m.target)) === '[]',
    'missing in MODES: ' + gameIds.filter(i => !modes.some(m => m.target === i)) + '; unknown in MODES: ' + modes.filter(m => !gameIds.includes(m.target)).map(m => m.target));
check('modes: no mode is listed twice', new Set(modes.map(m => m.target)).size === modes.length);
check('modes: categories exist', modes.every(m => ['race', 'party', 'team'].includes(m.cat)));
for (const m of modes) {
    check('mode ' + m.target + ': description has 3-5 short lines', m.desc.length >= 3 && m.desc.length <= 5 && m.desc.every(l => l.length > 0 && l.length <= 40), JSON.stringify(m.desc));
    const up = m.target.toUpperCase(), file = R.levelPath(R.LEVEL_BY_ID[m.target] || { id: m.target });
    const arrival = new RegExp('export const ARRIVAL_FROM_' + up + '\\s*=\\s*AR\\.' + m.target + '\\b');
    const src = fs.existsSync(path.join(ROOT, file)) ? read(file) : '';
    if (/ARRIVAL_FROM_/.test(src) && !/arrival:\s*ARRIVAL_FROM_/.test(src)) check('mode ' + m.target + ': games.js exports ARRIVAL_FROM_' + up, arrival.test(gamesSrc));
    if (new RegExp('spawn:\\s*ARRIVAL_FROM_' + up + '\\b').test(src)) check('mode ' + m.target + ': imports ARRIVAL_FROM_' + up + ' from games.js', new RegExp('import\\s*\\{[^}]*\\bARRIVAL_FROM_' + up + '\\b[^}]*\\}\\s*from\\s*[\'"]\\./games\\.js[\'"]').test(src));
}
const lvSrc = read('levels/levels.js'), lvBlock = (lvSrc.match(/const LV(?:_ALL)? = \[([\s\S]*?)\n\];/) || ['', ''])[1];
const lvTargets = [...lvBlock.matchAll(/target:\s*'(\w+)'/g)].map(m => m[1]), levelIds = R.LEVEL_DEFS.filter(d => d.kind === 'level' && !d.hidden).map(d => d.id);   // ukryte poziomy (hidden, np. Gabinet Hale) nie stoją na liście
check('levels.js: LV parsed', lvTargets.length > 0);
check('levels: every level in the registry is on the LV list and vice versa', levelIds.every(i => lvTargets.includes(i)) && lvTargets.every(t => levelIds.includes(t) || t === 'lab'),
    'missing in LV: ' + levelIds.filter(i => !lvTargets.includes(i)) + '; unknown in LV: ' + lvTargets.filter(t => !levelIds.includes(t) && t !== 'lab'));

// ---------- karty ----------
const isGame = new Set(gameIds), isLevel = new Set(R.LEVEL_DEFS.filter(d => d.kind === 'level').map(d => d.id));   // karta należy też do ukrytego poziomu
for (const [id, c] of Object.entries(LC.CARDS)) {
    check('card ' + id + ': belongs to a level, a mode or is lab', isGame.has(id) || isLevel.has(id) || id === 'lab');
    for (const k of ['place', 'goal', 'watch']) check('card ' + id + ': ' + k + ' is a non-empty text', typeof c[k] === 'string' && c[k].trim().length > 0);
    check('card ' + id + ': how has 1-3 non-empty points', Array.isArray(c.how) && c.how.length >= 1 && c.how.length <= 3 && c.how.every(h => typeof h === 'string' && h.trim()));
    if (isGame.has(id)) {   // limity z nagłówka core/levelcards.js (karty poziomów mają dłuższe opisy zagrożeń, więc ich nie sprawdzamy)
        for (const k of ['place', 'goal', 'watch']) check('card ' + id + ': ' + k + ' fits ~110 characters', c[k].length <= 110, c[k].length);
        (c.how || []).forEach((h, i) => check('card ' + id + ': how[' + i + '] fits ~60 characters', h.length <= 60, h.length + ': ' + h));
    }
}

// BagaBoo Games (salon Games i wszystkie tryby kind 'game'): bez nametagów i bez jumpscare'ów dla nikogo (flaga GAMES_CALM)
{
    const main = read('main.js'), net = read('core/network.js'), aud = read('core/audio.js'), kit = read('core/levelkit.js');
    check('games calm: main.js turns the flag on for the Games hall and every game mode on each level load', /GAMES_CALM\.on = id === 'games' \|\| cfgKind\(id\) === 'game'/.test(main));
    check('games calm: nametags and role tags are hidden by the flag', /tg\.visible = !TAGS\.hidden && !GAMES_CALM\.on/.test(net));
    check('games calm: pet name tags and the mod menu XRAY tags are hidden by the flag too', /st\.tag !== false && !GAMES_CALM\.on/.test(read('core/petmodel.js')) && /x\.tag\.visible = !GAMES_CALM\.on/.test(read('core/modmenu.js')));
    check('games calm: both the jumpscare face and its sound are suppressed by the flag', /trigger\(arg\) \{ if \(t >= 0 \|\| \(GAMES_CALM\.on && !o\.calmOk\)\) return false;/.test(kit) && /if \(!ctx \|\| \(GAMES_CALM\.on && !calmOk\)\) return;/.test(aud));
}

// ---------- awatar: przekrwione oczy i mięśnie ----------
const avSrc = read('core/avatar.js');
check('avatar: bloodshot eyeballs use tex.eyeBloodshot turned toward -Z', /tex\.eyeBloodshot/.test(avSrc) && /e\.rotation\.y = Math\.PI/.test(avSrc));
check('avatar: blink lid factor goes through the clamped lidFactor', /lidFactor\(f\.blink/.test(avSrc) && /Math\.max\(0\.08, Math\.min\(1,/.test(read('core/avatarfxlogic.js')));
check('avatar: slim Gorilla Tag arm profile (>= 5 points, thin)', (/const ARM_GEO = new THREE\.LatheGeometry\(\[(.*?)\]\.map/.exec(avSrc)?.[1].match(/\[/g) || []).length >= 5);

// ---------- muzyka lobby: plik utworu istnieje, jest mp3, a music.js zapętla go tylko w lobby ----------
{
    const mus = read('core/music.js'), f = path.join(ROOT, 'assets/music/lobby.mp3'), head = fs.existsSync(f) ? fs.readFileSync(f).subarray(0, 3) : Buffer.alloc(0);
    check('music: assets/music/lobby.mp3 is an mp3 file (ID3 tag or frame sync)', head.toString('latin1') === 'ID3' || (head[0] === 0xff && (head[1] & 0xe0) === 0xe0));
    check('music: the file tracks loop, play only in the lobby and Dream Core and replace generative music there', /trackEl\.loop = true/.test(mus) && /TRACKS = \{ lobby: LOBBY_TRACK, dreamcore: DREAM_TRACK \}/.test(mus) && /TRACKS\[levelId\]/.test(mus) && /if \(lobbyTrack\) return/.test(mus));
    const dm = path.join(ROOT, 'assets/music/dreamcore.mp3'), dh = fs.existsSync(dm) ? fs.readFileSync(dm).subarray(0, 3) : Buffer.alloc(0);
    check('music: assets/music/dreamcore.mp3 is an mp3 file and Dream Core plays as loud as the lobby', (dh.toString('latin1') === 'ID3' || (dh[0] === 0xff && (dh[1] & 0xe0) === 0xe0)) && /DREAM_TRACK = \{ gain: LOBBY_TRACK\.gain/.test(mus) && /music\/dreamcore\.mp3/.test(mus));
    check('music: LOBBY_TRACK paths point at the published file', /music\/lobby\.mp3/.test(mus));
}

// ---------- build Vite: extras spoza levels/ muszą być w import.meta.glob w main.js, inaczej paczka na Pages ich nie zawiera ----------
{
    const mainSrc = fs.readFileSync(path.join(ROOT, 'main.js'), 'utf8');
    const outside = [...new Set(R.LEVEL_DEFS.flatMap(d => d.extras || []).filter(p => !p.startsWith('./levels/')))];
    const missing = outside.filter(p => !mainSrc.includes("'" + p + "'"));
    check('bundle: extras outside levels/ are listed in import.meta.glob in main.js', missing.length === 0, missing);
}

// ---------- build Vite: pliki czytane po adresie spoza assets/ (np. obraz Gooby) muszą być w RUNTIME_FILES w vite.config.js ----------
{
    const vc = fs.readFileSync(path.join(ROOT, 'vite.config.js'), 'utf8'), gb = fs.readFileSync(path.join(ROOT, 'core/gooby.js'), 'utf8').match(/GOOBY_IMAGE = '([^']+)'/);
    check('bundle: the Gooby image is copied into dist (RUNTIME_FILES) and exists', !gb || (vc.includes("'" + gb[1] + "'") && fs.existsSync(path.join(ROOT, gb[1]))), gb && gb[1]);
}

// ---------- składnia wszystkich plików JS (moduły z three.js nie ładują się w czystym Node, więc literówka mogła przejść niezauważona do przeglądarki) ----------
{
    const { execFile } = await import('node:child_process'), files = [];
    for (const d of ['core', 'levels']) for (const f of fs.readdirSync(path.join(ROOT, d))) if (f.endsWith('.js')) files.push(path.join(d, f));
    files.push('main.js', 'vite-entry.js', 'vite.config.js');
    const bad = [];
    await Promise.all(files.map(f => new Promise(res => execFile(process.execPath, ['--check', path.join(ROOT, f)], (err, so, se) => { if (err) bad.push(f + ': ' + String(se).split('\n').find(l => /Error/.test(l))); res(); }))));
    check('syntax: every game file parses (node --check): ' + files.length + ' files', bad.length === 0, bad);
}
// ---------- formatowanie w stylu Pythona ('%s' % x) daje w JS NaN zamiast tekstu ----------
{
    const bad = files.filter(f => /['"`]\s%\s*[A-Za-z(]/.test(fs.readFileSync(path.join(ROOT, f), 'utf8').replace(/^\s*\/\/.*$/gm, '')));
    check('strings: no Python-style % formatting', bad.length === 0, bad);
}
done('static');
