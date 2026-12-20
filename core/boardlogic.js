// ==========================================
// TABLICA SEKRETÓW W LOBBY: czysta logika (bez THREE i SAVE; oprawa 3D w core/secretboard.js, testy: tests/logic.mjs i tests/lobbyextras.mjs).
// Z przekazanych (znormalizowanych) zapisów liczy wiersze: ile znaleziono z ilu i JEDNĄ mglistą podpowiedź do pierwszego nieznalezionego sekretu.
// Ukryte poziomy mają własne, celowo niejasne zdania (nie zdradzają wejść); znalezione kategorie zamiast podpowiedzi mówią "All found".
// ==========================================
import { SECRETS } from './secretlogic.js';
import { EGGS } from './egglogic.js';
import { DEEP } from './puzzlelogic.js';
import { LIST as GTA_LIST, GROUPS as GTA_GROUPS, candidates as gtaCandidates } from './gtasecrets.js';
import { CHAIN } from './treasurelogic.js';

export const HIDDEN = [
    { id: 'hale', name: 'The missing professor', hint: 'Someone left rhymes on an easel. Time is the key.' },
    { id: 'cove', name: 'A pirate map', hint: 'Torn paper turns up where the dead sleep. Collect every piece.' }
];
const arr = (v) => (Array.isArray(v) ? v : []);
const firstHint = (list, found) => { const e = list.find(x => !found.includes(x.id)); return e ? e.hint : ''; };
const row = (id, name, found, total, hint) => ({ id: id, name: name, found: Math.min(found, total), total: total, hint: found >= total ? 'All found' : hint });
// Ukryty poziom liczy się jako znaleziony, gdy gracz go otworzył (Hale: regał otwarty albo przejście; Zatoka: cała mapa złożona)
export const hiddenFound = (id, s) => id === 'hale' ? !!(s.hale && (s.hale.open || s.hale.runs > 0)) : id === 'cove' ? !!(s.treasure && (s.treasure.step > CHAIN.length || s.treasure.weeks > 0)) : false;
// s: { secrets, eggs, deep, gta: { eggs, stunts, clues, enc, tagsLeft }, hale, treasure } (brak pola = nic nie znaleziono)
export function boardRows(raw) {
    const s = raw && typeof raw === 'object' ? raw : {};
    const sk = arr(s.secrets && s.secrets.found), eg = arr(s.eggs && s.eggs.found), dp = arr(s.deep && s.deep.found), g0 = s.gta && typeof s.gta === 'object' ? s.gta : {};
    const g = Object.assign({}, g0, { tagsLeft: Number.isFinite(g0.tagsLeft) && g0.tagsLeft <= 0 ? 0 : 1 });   // paczki-graffiti liczą się dopiero przy jawnym tagsLeft 0
    const left = gtaCandidates(g), mysteryLeft = left.mystery.length ? GTA_LIST.filter(e => e.group === 'mystery').length - arr(g.clues).length : 0;
    const gtaLeft = GTA_GROUPS.reduce((n, k) => n + (k === 'mystery' ? Math.max(0, mysteryLeft) : left[k].length), 0), gtaNext = GTA_GROUPS.map(k => left[k][0]).find(e => e);
    const hid = HIDDEN.filter(h => hiddenFound(h.id, s)).length, hidNext = HIDDEN.find(h => !hiddenFound(h.id, s));
    return [
        row('skulls', 'Golden skulls', SECRETS.filter(x => sk.includes(x.id)).length, SECRETS.length, firstHint(SECRETS, sk)),
        row('eggs', 'Easter eggs', EGGS.filter(x => eg.includes(x.id)).length, EGGS.length, firstHint(EGGS, eg)),
        row('deep', 'Deep secrets', DEEP.filter(x => dp.includes(x.id)).length, DEEP.length, firstHint(DEEP, dp)),
        row('gta', 'Scary GTA secrets', GTA_LIST.length - gtaLeft, GTA_LIST.length, gtaNext ? gtaNext.hint : ''),
        row('hidden', 'Hidden places', hid, HIDDEN.length, hidNext ? hidNext.hint : '')
    ];
}
export const boardTotal = (rows) => rows.reduce((a, r) => ({ found: a.found + r.found, total: a.total + r.total }), { found: 0, total: 0 });
