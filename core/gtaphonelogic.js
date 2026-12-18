// ==========================================
// SCARY GTA: TELEFON Z APLIKACJAMI (czysta logika, bez THREE i bez sieci; rysowanie i ręka w core/gtaphone.js, testy: tests/logic.mjs, blok "telefon").
// Telefon wyjmuje się i chowa przyciskiem (VR lewa gałka, komputer P). Po wyjęciu widać ekran główny z sześcioma aplikacjami: Map (mapa miasta), Missions (misja i zlecenie dnia),
// Contacts (kontakty ze zleceniami i dzwoniąca osoba), Messages (skrzynka wiadomości "jesteś blisko" i podpowiedź), Stats (portfel, gwiazdki, rekordy) oraz Ghost Cam (miernik EMF i zdjęcia duchów, core/gtaghostcam.js).
// Stan telefonu: { on, app ('home' albo id aplikacji), scroll (pierwszy widoczny wiersz listy) }. Nic tu nie jest zapisywane: skrzynka wiadomości żyje do wyjścia z poziomu.
// ==========================================
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const fin = (v) => typeof v === 'number' && isFinite(v);

export const PH = { W: 512, H: 704, TOP: 56, CONTENT: 512, NAV: 136, INBOX_MAX: 8, WRAP: 40, ROWS: 12 };
export const APPS = [
    { id: 'map', name: 'Map', col: '#20c0ff', icon: 'M' },
    { id: 'missions', name: 'Missions', col: '#ff9a30', icon: '!' },
    { id: 'contacts', name: 'Contacts', col: '#7fff90', icon: 'C' },
    { id: 'messages', name: 'Messages', col: '#ffd27a', icon: '@' },
    { id: 'stats', name: 'Stats', col: '#d09aff', icon: '#' },
    { id: 'ghostcam', name: 'Ghost Cam', col: '#9affd8', icon: 'G' }
];
export const appById = (id) => APPS.find(a => a.id === id) || null;

export const newPhone = () => ({ on: false, app: 'home', scroll: 0 });
// Wyjęcie zawsze zaczyna od ekranu głównego; schowanie zeruje ekran
export const toggle = (st) => st.on ? newPhone() : { on: true, app: 'home', scroll: 0 };
export const openApp = (st, id) => st.on && appById(id) ? { on: true, app: id, scroll: 0 } : st;
export const goHome = (st) => st.on ? { on: true, app: 'home', scroll: 0 } : st;
// Przewijanie listy o d wierszy w granicach 0..max (max z pageLines)
export const scrollBy = (st, d, max) => st.on && st.app !== 'home' ? Object.assign({}, st, { scroll: clamp((st.scroll | 0) + (d | 0), 0, Math.max(0, max | 0)) }) : st;
// Klawisze na komputerze (tylko przy wyjętym telefonie): Backspace wraca do ekranu głównego, PageUp / PageDown przewijają. Cyfry i strzałki są zajęte (emotki, ruch),
// aplikacje otwiera się celownikiem i kliknięciem. null = klawisz nie dla telefonu
export function keyAction(st, code, max) {
    if (!st.on) return null;
    if (code === 'Backspace') return goHome(st);
    if (code === 'PageDown') return scrollBy(st, 3, max);
    if (code === 'PageUp') return scrollBy(st, -3, max);
    return null;
}

// ----- zawijanie tekstu -----
export function wrap(text, max) {
    const out = []; let cur = '';
    for (const w of String(text == null ? '' : text).split(/\s+/).filter(Boolean)) {
        let word = w; while (word.length > max) { if (cur) { out.push(cur); cur = ''; } out.push(word.slice(0, max)); word = word.slice(max); }
        if (!cur) cur = word; else if ((cur + ' ' + word).length <= max) cur += ' ' + word; else { out.push(cur); cur = word; }
    }
    if (cur) out.push(cur);
    return out;
}
// Wiersze listy (każdy: { text, head }) -> jedna strona: pierwsze `scroll`, potem `rows` wierszy; max = największy sensowny scroll
export function pageLines(lines, scroll, rows) {
    const per = Math.max(1, rows | 0), max = Math.max(0, lines.length - per), s = clamp(scroll | 0, 0, max);
    return { lines: lines.slice(s, s + per), scroll: s, max: max, more: s < max };
}

// ----- skrzynka wiadomości -----
// inbox: najnowsze pierwsze, { id, text }. Ta sama treść pod rząd nie dubluje się; id rośnie, więc "nieprzeczytane" to id > seenId
export const newInbox = () => [];
export function inboxAdd(inbox, text) {
    const t = String(text == null ? '' : text).trim().slice(0, 220); if (!t) return inbox;
    if (inbox.length && inbox[0].text === t) return inbox;
    const id = inbox.length ? inbox[0].id + 1 : 1;
    return [{ id: id, text: t }].concat(inbox).slice(0, PH.INBOX_MAX);
}
export const newestId = (inbox) => inbox.length ? inbox[0].id : 0;
export const unreadCount = (inbox, seenId) => inbox.filter(m => m.id > (seenId | 0)).length;
// Dioda powiadomień na modelu telefonu (assets/gtaphone/phone.glb): połączenie przychodzące > nieprzeczytana wiadomość > przygaszona
export const LED = { CALL: 0xff8a1e, MSG: 0x5cff9a, IDLE: 0x2a3a30 };
export const ledColor = (unread, ringing) => ringing ? LED.CALL : (unread | 0) > 0 ? LED.MSG : LED.IDLE;
// Wiersze aplikacji Messages: wiadomości (najnowsza pierwsza, nagłówek "Tip #id"), a pod nimi podpowiedź do następnego sekretu
export function messageLines(inbox, hint, seenId) {
    const out = [];
    for (const m of inbox) { out.push({ text: (m.id > (seenId | 0) ? 'NEW  ' : '') + 'Tip #' + m.id, head: true }); for (const l of wrap(m.text, PH.WRAP)) out.push({ text: l, head: false }); }
    if (!inbox.length) out.push({ text: 'No messages yet. Explore: tips arrive when you are near a secret.', head: false });
    if (hint) { out.push({ text: 'Next secret', head: true }); for (const l of wrap(hint, PH.WRAP)) out.push({ text: l, head: false }); }
    return out;
}

// ----- Stats: pary etykieta / wartość z surowych liczb (puste albo niepoprawne dane dają kreski, nigdy NaN) -----
const num = (v, d) => fin(v) ? String(Math.round(v * (d || 1)) / (d || 1)) : '--';
export function statRows(d) {
    d = d || {};
    const time = (s) => fin(s) && s > 0 ? Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0') : '--';
    return [
        ['Wallet', fin(d.wallet) ? num(d.wallet) + ' Bagabucks' : '--'],
        ['Wanted', fin(d.stars) && d.stars > 0 ? '*'.repeat(clamp(d.stars | 0, 0, 5)) : 'none'],
        ['Neon tags', num(d.tags) + '/' + num(d.tagsTotal)],
        ['Daily heist', d.daily || '--'],
        ['Climb casino', time(d.climbCasino)],
        ['Climb radio', time(d.climbRadio)],
        ['Pay n Spray', num(d.sprayed)],
        ['Secrets', d.eggs || '--']
    ];
}

// ----- Contacts: wiersze z listy kontaktów; dzwoniący kontakt ma znacznik (ringing) i sekundy do końca -----
export function contactRows(list, ringing) {
    return (Array.isArray(list) ? list : []).map(c => ({ id: c.id, name: String(c.name || '?'), job: String(c.job || ''), kind: String(c.kind || ''), ringing: !!(ringing && ringing.id === c.id) }));
}
