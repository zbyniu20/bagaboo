// ==========================================
// TABLICA SEKRETÓW W LOBBY: czysta logika (bez THREE i SAVE; oprawa 3D w core/secretboard.js, testy: tests/logic.mjs i tests/lobbyextras.mjs).
// Z przekazanych (znormalizowanych) zapisów liczy wiersze: ile znaleziono z ilu, cel (pierwszy nieznaleziony sekret) i dwie podpowiedzi do niego:
// mglistą (vague: zdanie o całej kategorii albo grupie GTA) i dokładną (hint: podpowiedź z gry). Dokładna odsłania się po CLEAR.DAYS dniach od chwili,
// gdy gracz pierwszy raz zobaczył ten cel na tablicy, albo od razu za CLEAR.PRICE Bagabucksów (stan w SAVE.board, zawsze przez normalizeBoard).
// Ukryte miejsca mają tylko mgliste zdania (nie zdradzają wejść, nie da się ich kupić); pełne kategorie mówią "All found".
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
export const CLEAR = { DAYS: 3, PRICE: 30, MAX_PAID: 200 };
// Mgliste zdania: jedno na kategorię (w GTA na grupę); nie nazywają konkretnego miejsca
export const VAGUE = {
    skulls: 'Seven gold skulls hide in this hall. Look high, look behind things.',
    eggs: 'Odd things hide in the lobby. Some want a sound, some want a long look.',
    deep: 'The annex keeps deeper secrets. Listen to the radio and play with everything.',
    'gta:eggs': 'The city hides strange things. Climb, knock, stare and shout.',
    'gta:mystery': 'A detective went missing. Storms and blackouts bring clues.',
    'gta:encounters': 'Some things only show up at night, in storms or in blackouts.',
    'gta:stunts': 'Some rooftops are close enough to jump between.',
    'gta:tags': 'Graffiti packages hide in alleys and up high.'
};
const arr = (v) => (Array.isArray(v) ? v : []);
const nextOf = (list, found) => list.find(x => !found.includes(x.id)) || null;
const row = (id, name, found, total, target, vague, hint) => found >= total ? { id: id, name: name, found: total, total: total, target: null, vague: 'All found', hint: 'All found' } : { id: id, name: name, found: found, total: total, target: target, vague: vague, hint: hint };
// Ukryty poziom liczy się jako znaleziony, gdy gracz go otworzył (Hale: regał otwarty albo przejście; Zatoka: cała mapa złożona)
export const hiddenFound = (id, s) => id === 'hale' ? !!(s.hale && (s.hale.open || s.hale.runs > 0)) : id === 'cove' ? !!(s.treasure && (s.treasure.step > CHAIN.length || s.treasure.weeks > 0)) : false;
// s: { secrets, eggs, deep, gta: { eggs, stunts, clues, enc, tagsLeft }, hale, treasure } (brak pola = nic nie znaleziono)
export function boardRows(raw) {
    const s = raw && typeof raw === 'object' ? raw : {};
    const sk = arr(s.secrets && s.secrets.found), eg = arr(s.eggs && s.eggs.found), dp = arr(s.deep && s.deep.found), g0 = s.gta && typeof s.gta === 'object' ? s.gta : {};
    const g = Object.assign({}, g0, { tagsLeft: Number.isFinite(g0.tagsLeft) && g0.tagsLeft <= 0 ? 0 : 1 });   // paczki-graffiti liczą się dopiero przy jawnym tagsLeft 0
    const left = gtaCandidates(g), mysteryLeft = left.mystery.length ? GTA_LIST.filter(e => e.group === 'mystery').length - arr(g.clues).length : 0;
    const gtaLeft = GTA_GROUPS.reduce((n, k) => n + (k === 'mystery' ? Math.max(0, mysteryLeft) : left[k].length), 0), gtaNext = GTA_GROUPS.map(k => left[k][0]).find(e => e) || null;
    const hid = HIDDEN.filter(h => hiddenFound(h.id, s)).length, hidNext = HIDDEN.find(h => !hiddenFound(h.id, s)) || null;
    const ns = nextOf(SECRETS, sk), ne = nextOf(EGGS, eg), nd = nextOf(DEEP, dp);
    return [
        row('skulls', 'Golden skulls', SECRETS.filter(x => sk.includes(x.id)).length, SECRETS.length, ns && 'skulls:' + ns.id, VAGUE.skulls, ns ? ns.hint : ''),
        row('eggs', 'Easter eggs', EGGS.filter(x => eg.includes(x.id)).length, EGGS.length, ne && 'eggs:' + ne.id, VAGUE.eggs, ne ? ne.hint : ''),
        row('deep', 'Deep secrets', DEEP.filter(x => dp.includes(x.id)).length, DEEP.length, nd && 'deep:' + nd.id, VAGUE.deep, nd ? nd.hint : ''),
        row('gta', 'Scary GTA secrets', GTA_LIST.length - gtaLeft, GTA_LIST.length, gtaNext && 'gta:' + gtaNext.id, gtaNext ? VAGUE['gta:' + gtaNext.group] : '', gtaNext ? gtaNext.hint : ''),
        row('hidden', 'Hidden places', hid, HIDDEN.length, null, hidNext ? hidNext.hint : '', hidNext ? hidNext.hint : '')   // bez celu: nie ma dokładnej podpowiedzi do kupienia
    ];
}
export const boardTotal = (rows) => rows.reduce((a, r) => ({ found: a.found + r.found, total: a.total + r.total }), { found: 0, total: 0 });

// ---------- poziomy podpowiedzi (SAVE.board) ----------
// st: { seen: { wierszId: { t: cel, d: 'RRRR-MM-DD' } }, paid: [cele kupione] }
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/, TARGET_RE = /^[a-z]+:[A-Za-z0-9:_-]{1,60}$/, ROWS = ['skulls', 'eggs', 'deep', 'gta'];
export const dayNum = (d) => (typeof d === 'string' && DAY_RE.test(d) && Number.isFinite(Date.parse(d + 'T00:00:00Z')) ? Math.floor(Date.parse(d + 'T00:00:00Z') / 864e5) : NaN);
export function normalizeBoard(raw) {
    const out = { seen: {}, paid: [] }; if (!raw || typeof raw !== 'object') return out;
    const sn = raw.seen && typeof raw.seen === 'object' ? raw.seen : {};
    for (const k of ROWS) { const e = sn[k]; if (e && typeof e === 'object' && typeof e.t === 'string' && TARGET_RE.test(e.t) && Number.isFinite(dayNum(e.d))) out.seen[k] = { t: e.t, d: e.d }; }
    for (const t of arr(raw.paid)) if (typeof t === 'string' && TARGET_RE.test(t) && !out.paid.includes(t) && out.paid.length < CLEAR.MAX_PAID) out.paid.push(t);
    return out;
}
// Zapamiętuje dzień, w którym gracz pierwszy raz zobaczył obecny cel wiersza (nowy cel = nowe odliczanie); zwraca nowy stan
export function trackRows(raw, rows, today) {
    const st = normalizeBoard(raw); if (!Number.isFinite(dayNum(today))) return st;
    for (const r of arr(rows)) if (r && ROWS.includes(r.id) && r.target && TARGET_RE.test(r.target) && (!st.seen[r.id] || st.seen[r.id].t !== r.target)) st.seen[r.id] = { t: r.target, d: today };
    return st;
}
// Ile dni zostało do dokładnej podpowiedzi (0 = odsłonięta); wiersz bez celu (pełny albo ukryte miejsca) nie ma dokładnej podpowiedzi
export function daysLeft(raw, r, today) {
    if (!r || !r.target) return 0;
    const st = normalizeBoard(raw); if (st.paid.includes(r.target)) return 0;
    const e = st.seen[r.id], now = dayNum(today); if (!e || e.t !== r.target || !Number.isFinite(now)) return CLEAR.DAYS;
    return Math.max(0, Math.min(CLEAR.DAYS, CLEAR.DAYS - (now - dayNum(e.d))));
}
export const isClear = (raw, r, today) => !r || !r.target ? true : daysLeft(raw, r, today) === 0;
export const shownHint = (raw, r, today) => (isClear(raw, r, today) ? r.hint : r.vague);
// Kupno dokładnej podpowiedzi: tylko dla wiersza z celem, jeszcze zakrytego, i gdy stać gracza; zwraca { ok, state, cost }
export function buyClear(raw, r, today, wallet) {
    const st = normalizeBoard(raw);
    if (!r || !r.target || !ROWS.includes(r.id) || isClear(st, r, today) || !(Number(wallet) >= CLEAR.PRICE)) return { ok: false, state: st, cost: 0 };
    st.paid.push(r.target); if (st.paid.length > CLEAR.MAX_PAID) st.paid.shift();
    return { ok: true, state: st, cost: CLEAR.PRICE };
}
