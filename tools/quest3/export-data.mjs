// Eksport danych gry z modułów JS do JSON-a czytanego przez wersję na Questa (rejestr, karty, katalog, osiągnięcia, światło).
// Użycie: node tools/quest3/export-data.mjs [--check]   (--check: tylko sprawdza, czy plik jest aktualny)
import '../../tests/node-setup.mjs';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
const core = (f) => import('../../core/' + f + '.js');
const R = await core('registry'), K = await core('levelcards'), E = await core('economy'), C = await core('config'), M = await core('monstermaps'), P = await core('gtaphonelogic'), G = await core('gtamodes'), H = await core('homelogic'), S = await core('secretlogic'), MU = await core('mutators'), ML = await core('mlablogic'), RL = await core('racinglogic'), PL = await core('petlogic');
const plain = (v) => JSON.parse(JSON.stringify(v));   // funkcje (np. val osiągnięcia) znikają: progi liczy C#
// Przedmioty nadawane z uprawnień konta (refreshStaffItems w core/economy.js): import zapisu nigdy ich nie przenosi
const STAFF_HINTS = new Set(['Owner', 'Ultimate Admin', 'Co-admin', 'Admin', 'Moderator', 'Furas', 'Therian', 'Staff', 'For hackers']);
// Listy terminali są zwykłymi tablicami w salach Levels i Games (moduły sal wymagają przeglądarki, więc czytamy sam tekst tablicy)
const table = (file, name, open = '[', close = '];') => { const t = readFileSync(new URL('../../levels/' + file, import.meta.url), 'utf8'), a = t.indexOf('const ' + name + ' = ' + open); if (a < 0) throw Error('Brak ' + name + ' w ' + file); const b = t.indexOf('\n' + close, a); return new Function('return ' + t.slice(t.indexOf(open, a), b + 2))(); };
export const DATA = plain({
    halls: { levels: table('levels.js', 'LV_ALL'), modes: table('games.js', 'MODES'), wings: table('games.js', 'CATS', '{', '};'), mutable: MU.MUT_LEVELS },
    levels: R.LEVEL_DEFS, cards: K.CARDS, records: R.RECORD_DEFS,
    catalog: E.CATALOG.map(i => Object.assign({}, i, STAFF_HINTS.has(i.hint) ? { staff: true } : {})),
    achievements: E.ACHIEVEMENTS, quests: E.QUEST_POOL, activity: E.ACTIVITY, difficulties: E.DIFFS, dailyLevels: E.DAILY_LEVELS,
    reservedNicks: [...C.RESERVED_NICKS], light: C.LIGHT_PRESETS, monsterMaps: M.MAPS, phoneApps: P.APPS, cityModes: G.MODES, furniture: H.FURNITURE, secrets: S.SECRETS, mutators: MU.MUTATORS,
    monsterParts: ML.PARTS, raceTracks: (RL.TRACKS || []).map(t => ({ id: t.id, name: t.name })), pet: { hats: PL.PET.HATS, necks: PL.PET.NECKS }
});
export const FILE = fileURLToPath(new URL('../../godot/BagaBooQuest/game-data.json', import.meta.url));
if (process.argv[1] === fileURLToPath(import.meta.url)) {
    const text = JSON.stringify(DATA, null, 1) + '\n';
    if (process.argv.includes('--check')) { if (!existsSync(FILE) || readFileSync(FILE, 'utf8') !== text) { console.error('game-data.json jest nieaktualny: uruchom node tools/quest3/export-data.mjs'); process.exit(1); } }
    else writeFileSync(FILE, text);
    console.log('game-data: ' + Object.entries(DATA).map(([k, v]) => k + ' ' + (Array.isArray(v) ? v.length : Object.keys(v).length)).join(', '));
}
