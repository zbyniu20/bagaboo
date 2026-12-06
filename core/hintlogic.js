// ==========================================
// PODPOWIEDZI INTERAKCJI (czysta logika, bez THREE): co pokazać graczowi, gdy podejdzie do drzwi, auta, panelu albo przedmiotu.
// 3D (płaszczyzna przed oczami, zbieranie kandydatów) jest w core/hints.js. Tu: wybór najlepszego kandydata (zasięg, widok, histereza),
// zmęczenie (ta sama podpowiedź nie powtarza się w nieskończoność), podpowiedzi stanu (jazda, broń) i LISTA ZAKAZANA:
// sekrety, jajka, czaszki, wskazówki zagadek i ukryte drzwi NIGDY nie dostają podpowiedzi (psułoby to odkrywanie).
// ==========================================
export const HINT = {
    HZ: 10,            // ile razy na sekundę wybieramy podpowiedź (pozycje nie zmieniają się szybciej)
    PAD: 0.7,          // o tyle metrów dalej podpowiedź zostaje, gdy już się pokazała (histereza wyjścia)
    VIEW: 0.2,         // cosinus kąta do kierunku patrzenia, od którego obiekt liczy się jako "przed nami"
    VIEW_STAY: 0.05,   // mniejszy próg dla już pokazanej podpowiedzi
    NEAR: 1.3,         // bliżej niż tyle metrów patrzenie nie jest wymagane
    FATIGUE: 45,       // po tylu sekundach pokazywania danej grupy podpowiedź milknie do końca sesji
    STATE_FIRST: 12,   // podpowiedź stanu (jazda, broń) świeci tyle sekund przy pierwszych aktywacjach
    STATE_LATER: 5,    // i tyle przy kolejnych
    PERSIST: { drive: 1, pass: 1 },   // te podpowiedzi stanu świecą przez całą jazdę (nie gasną po kilku sekundach)
    STATE_FULL: 3,     // tyle pierwszych aktywacji jest "pełnych"
    LINE: 40,          // znaków w wierszu
    LINES: 2           // wierszy
};

// Co nigdy nie dostaje podpowiedzi (identyfikator albo grupa pasuje do wzorca = brak). Test w tests/logic.mjs sprawdza też wszystkie zarejestrowane podpowiedzi.
export const BANNED = [/skull/i, /egg/i, /secret/i, /clue/i, /mystery/i, /deep/i, /fake/i, /hidden/i, /^portal:(lab|room000)$/, /gate-?code/i, /key-?code/i, /easter/i, /duck/i, /mouse/i, /note$/i];
export function isBanned(id) { const s = String(id || ''); for (const re of BANNED) if (re.test(s)) return true; return false; }

// Zmęczenie: sekundy pokazywania na grupę
export const newFatigue = () => ({});
export function fatigueAdd(st, group, dt) { st[group] = (st[group] || 0) + dt; }
export function tired(st, group, limit) { return (st[group] || 0) >= (limit === undefined ? HINT.FATIGUE : limit); }

// Wybór kandydata. cands: [{ id, x, y, z, r, pri, group, view }] (pierwsze n); head {x,y,z}; fwd {x,y,z} znormalizowany; prevId: pokazywana teraz podpowiedź (histereza).
// Zwraca indeks najlepszego albo -1: wyższy priorytet wygrywa, potem bliższy.
export function pickHint(cands, n, head, fwd, prevId, fatigue) {
    let best = -1, bestScore = -Infinity;
    for (let i = 0; i < n; i++) {
        const c = cands[i], dx = c.x - head.x, dy = c.y - head.y, dz = c.z - head.z, stay = c.id === prevId;
        const r = c.r + (stay ? HINT.PAD : 0), d2 = dx * dx + dy * dy + dz * dz;
        if (d2 > r * r || isBanned(c.id) || isBanned(c.group)) continue;
        const d = Math.sqrt(d2);
        if (c.view !== false && d > HINT.NEAR) {
            const dot = (dx * fwd.x + dy * fwd.y + dz * fwd.z) / d;
            if (dot < (stay ? HINT.VIEW_STAY : HINT.VIEW)) continue;
        }
        if (fatigue && tired(fatigue, c.group || c.id, c.fatigue)) continue;
        const score = (c.pri || 0) * 1000 - d;
        if (score > bestScore) { bestScore = score; best = i; }
    }
    return best;
}

export const textFor = (h, vr) => (vr ? h.vr : h.pc) || h.text || '';

// Zawijanie do najwyżej LINES wierszy po LINE znaków (słowa nie są dzielone; za długi tekst kończy się wielokropkiem)
export function wrap(text, line, lines) {
    line = line || HINT.LINE; lines = lines || HINT.LINES;
    const words = String(text).split(/\s+/).filter(Boolean), out = [];
    let cur = '';
    for (const w of words) {
        if (cur && (cur + ' ' + w).length > line) { out.push(cur); cur = w; } else cur = cur ? cur + ' ' + w : w;
    }
    if (cur) out.push(cur);
    if (out.length > lines) { const keep = out.slice(0, lines); keep[lines - 1] = keep[lines - 1].slice(0, line - 1) + '…'; return keep; }
    return out;
}

// Podpowiedź stanu (jazda, pasażer, broń, latarka): świeci przez pierwsze sekundy po aktywacji. st = { key, t, counts }.
export function newState() { return { key: null, t: 0, counts: {} }; }
export function stateStep(st, key, dt) {
    if (key !== st.key) { st.key = key; st.t = 0; if (key) st.counts[key] = (st.counts[key] || 0) + 1; }
    if (!key) return false;
    st.t += dt;
    if (HINT.PERSIST[key]) return true;
    return st.t < (st.counts[key] <= HINT.STATE_FULL ? HINT.STATE_FIRST : HINT.STATE_LATER);
}
