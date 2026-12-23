// Spis funkcji: buduje docs/quest3/PARITY.csv z kodu oryginału i stanu w docs/quest3/parity-status.json.
// Użycie: node tools/quest3/parity.mjs           zapisuje spis
//         node tools/quest3/parity.mjs --check   sprawdza: aktualność, duplikaty, zerwane odwołania, PASS bez testu, puste implementacje
import { DATA } from './export-data.mjs';
import { readFileSync, writeFileSync, existsSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
const root = fileURLToPath(new URL('../../', import.meta.url)), at = (p) => root + p, UNITY = 'unity/BagaBooQuest/Assets/BagaBoo/';
const status = JSON.parse(readFileSync(at('docs/quest3/parity-status.json'), 'utf8')); delete status._opis;
const rows = [], add = (id, src, symbol, behavior, scenario, expected) => rows.push({ id, src, symbol, behavior, scenario, expected });

// 1. Miejsca z rejestru: każde ID ma osobne scenariusze
for (const l of DATA.levels) {
    const file = l.path ? l.path.replace('./', '') : 'levels/' + l.id + '.js', card = DATA.cards[l.id];
    if (l.kind === 'virtual') { add('place:' + l.id + ':record', 'core/registry.js', l.id, 'Rekord "' + l.rec + '" bez własnej sceny', 'Ukończenie czerwonej trasy w lobby', 'Czas zapisany w rekordach, brak fikcyjnej sceny'); continue; }
    const S = [['enter', 'Wejście i start: światło ' + l.light + ', motyw ' + l.theme, 'Wejście z sali, blokada drzwi 5 s', 'Gracz w punkcie startu, drzwi powrotne czekają'], ['return', 'Powrót i sprzątanie', 'Trzy cykle wejścia i wyjścia', 'Brak pozostałych obiektów, dźwięków i zdarzeń'], ['net', 'Zachowanie w pokoju wieloosobowym', 'Host i gość', 'Ten sam stan u obu, host rozstrzyga']];
    if (l.kind !== 'hub') S.push(['goal', card ? card.goal : 'Cel', 'Pełne przejście', 'Zaliczenie celu'], ['fail', card ? card.watch : 'Porażka', 'Celowa porażka i powtórzenie', 'Porażka i czysty restart']);
    if (l.rec) S.push(['record', 'Rekord "' + l.rec + '"' + (l.score ? ' (wynik)' : ' (czas)'), 'Dwa przejścia i restart gry', 'Zostaje lepsza wartość']);
    if (l.diff) S.push(['difficulty', 'Easy, Normal, Nightmare', 'Przejście na każdym poziomie trudności', 'Mnożniki, punkty kontrolne i osobne rekordy']);
    for (const [k, b, s, e] of S) add('place:' + l.id + ':' + k, file, l.id, b, s, e);
}
// 2. Katalogi: każdy przedmiot, osiągnięcie, mapa, aplikacja
for (const i of DATA.catalog) add('item:' + i.slot + ':' + i.id, 'core/economy.js', 'CATALOG', i.name + (i.price ? ', ' + i.price : '') + (i.season ? ', sezon ' + i.season : '') + (i.weekly ? ', tygodniowy' : '') + (i.locked ? ', blokada: ' + i.hint : ''), 'Zdobycie, założenie, restart', i.staff ? 'Tylko z potwierdzonych uprawnień' : 'Widoczny w lustrze i u innych, trwały');
for (const a of DATA.achievements) add('achievement:' + a.id, 'core/economy.js', 'ACHIEVEMENTS', a.name + ': ' + a.desc, 'Spełnienie warunku dwa razy', 'Nagroda ' + a.reward.join(':') + ' raz');
for (const q of DATA.quests) add('quest:' + q.id, 'core/economy.js', 'QUEST_POOL', q.text, 'Ukończenie zadania dnia', 'Nagroda ' + q.reward + ' raz dziennie');
for (const [k, a] of Object.entries(DATA.activity)) add('activity:' + k, 'core/economy.js', 'ACTIVITY', a.label, 'Przekroczenie dziennego limitu', 'Najwyżej ' + a.cap + ' dziennie');
for (const m of DATA.monsterMaps) add('monstermap:' + m.id, 'core/monstermaps.js', 'MAPS', m.name + ': ' + m.blurb, 'Runda na mapie', 'Trasy, totemy i brama osiągalne');
for (const m of DATA.cityModes) add('citymode:' + m, 'core/gtamodes.js', 'MODES', 'Tryb Scary GTA ' + m, 'Runda od startu do wyniku', 'Wynik i nagroda zgodne');
for (const a of DATA.phoneApps) add('phoneapp:' + a.id, 'core/gtaphonelogic.js', 'APPS', 'Aplikacja ' + a.name, 'Otwarcie laserem, użycie, powrót', 'Ekran główny po powrocie');
for (const t of DATA.raceTracks) add('track:' + t.id, 'core/racinglogic.js', 'TRACKS', t.name, 'Okrążenie i próba skrótu', 'Bramki po kolei, teleport nie zalicza');
for (const f of DATA.furniture) add('furniture:' + f.id, 'core/homelogic.js', 'FURNITURE', f.name, 'Kupno i ustawienie', 'Trwałe po restarcie, widoczne dla gości');
for (const [g, list] of Object.entries(DATA.monsterParts)) for (const p of list) add('monsterpart:' + g + ':' + p[0], 'core/mlablogic.js', 'PARTS', p[1] + ', koszt ' + p[2], 'Budowa w limicie 10', 'Statystyki jak w oryginale');
for (const m of Object.values(DATA.mutators).filter(Boolean)) add('mutator:' + m.id, 'core/mutators.js', 'MUTATORS', m.name + ': ' + m.info, 'Wizyta z mutatorem', 'Bez nagród i rekordów');
// 3. Systemy spoza rejestru
add('system:doorlock', 'main.js', 'doorLock', 'Blokada drzwi powrotnych i bliskich (2 m) przez 5 s i do wyjścia ze strefy', 'Wejście tuż przy drzwiach', 'Reszta drzwi działa od razu');
add('system:save', 'core/economy.js', 'saveGame', 'Trwały zapis z kopią', 'Przerwanie zapisu w każdym kroku', 'Postęp nie znika');
add('system:webimport', 'core/economy.js', 'load', 'Import postępu z przeglądarki', 'Zapis poprawny, zmieniony, uszkodzony, stary', 'Bez podwójnych nagród i uprawnień');
add('system:lab-secret', 'core/levelcards.js', 'lab', 'Ukryta interakcja lab, osobna od biolab i monsterlab', 'Pukanie do drzwi spoza listy', 'Zachowanie jak w oryginale');
// 4. Każdy moduł kodu
for (const d of ['core', 'levels']) for (const f of readdirSync(at(d)).filter(f => f.endsWith('.js')).sort()) {
    const t = readFileSync(at(d + '/' + f), 'utf8'), title = (t.split('\n').map(x => x.replace(/^\/\/\s*/, '')).find(x => /[A-Za-zŻ]{3}/.test(x) && !/^=+$/.test(x)) || '').split(/[:.(]/)[0].trim(), names = [...t.matchAll(/^export (?:async )?(?:function|const|let|class) (\w+)/gm)].map(m => m[1]);
    add(d + '/' + f, d + '/' + f, names.slice(0, 6).join(' ') + (names.length > 6 ? ' +' + (names.length - 6) : ''), title.slice(0, 120), 'Testy modułu', 'Zgodność z oryginałem');
}

const q = (v) => /[",\n]/.test(v) ? '"' + String(v).replace(/"/g, '""') + '"' : String(v);
const csv = ['id,js,symbol,zachowanie,cs,scenariusz,oczekiwane,test,wynik,dowod,brak'].concat(rows.map(r => {
    const s = status[r.id] || {}, res = s.result || 'NOT RUN';
    return [r.id, r.src, r.symbol, r.behavior, s.cs || '', r.scenario, r.expected, s.test || '', res, res === 'PASS' ? 'dotnet test (Linux x64)' : '', s.gap === undefined ? 'Nieprzeniesione' : s.gap].map(q).join(',');
})).join('\n') + '\n';
const out = at('docs/quest3/PARITY.csv'), count = (f) => rows.filter(f).length;
console.log('PARITY: ' + rows.length + ' pozycji, PASS ' + count(r => (status[r.id] || {}).result === 'PASS') + ', częściowo ' + count(r => status[r.id] && status[r.id].result !== 'PASS') + ', nieprzeniesione ' + count(r => !status[r.id]));
if (!process.argv.includes('--check')) writeFileSync(out, csv);
else {
    const bad = [], ids = new Set(), tests = readdirSync(at(UNITY + 'Tests/EditMode')).filter(f => f.endsWith('.cs')).map(f => readFileSync(at(UNITY + 'Tests/EditMode/' + f), 'utf8')).join('\n');
    for (const r of rows) { if (ids.has(r.id)) bad.push('duplikat ' + r.id); ids.add(r.id); if (!existsSync(at(r.src))) bad.push('brak źródła ' + r.src); }
    for (const [id, s] of Object.entries(status)) {
        if (!ids.has(id)) bad.push('stan nieznanej funkcji ' + id);
        if (!['PASS', 'FAIL', 'BLOCKED', 'NOT RUN', 'PENDING_DEVICE'].includes(s.result)) bad.push(id + ': zły wynik ' + s.result);
        if (!s.cs || !existsSync(at(UNITY + s.cs))) bad.push(id + ': brak pliku C# ' + s.cs);
        const m = /^(\w+)\.(\w+)$/.exec(s.test || ''); if (!m || !new RegExp('class ' + m[1] + '\\b').test(tests) || !new RegExp('public void ' + m[2] + '\\(').test(tests)) bad.push(id + ': brak testu ' + s.test);
        if (s.result === 'PASS' ? s.gap !== '' : !s.gap) bad.push(id + ': PASS wymaga pustego "gap", inny wynik wymaga opisu');
    }
    const scan = (dir) => readdirSync(at(dir), { withFileTypes: true }).flatMap(e => e.isDirectory() ? scan(dir + '/' + e.name) : e.name.endsWith('.cs') ? [dir + '/' + e.name] : []);
    for (const f of scan(UNITY + 'Core')) if (/NotImplementedException|\bTODO\b/.test(readFileSync(at(f), 'utf8'))) bad.push('pusta implementacja: ' + f);
    if (!existsSync(out) || readFileSync(out, 'utf8') !== csv) bad.push('PARITY.csv jest nieaktualny: uruchom node tools/quest3/parity.mjs');
    if (bad.length) { console.error(bad.join('\n')); process.exit(1); }
    console.log('PARITY: kontrola OK');
}
