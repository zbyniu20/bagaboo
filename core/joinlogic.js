// Ekran ładowania przy dołączaniu do pokoju (czysta logika: etapy i pasek postępu, bez DOM i sieci; testy: tests/logic.mjs).
// Pasek nigdy nie cofa się, rośnie płynnie do celu bieżącego etapu, a przed ostatnim etapem zatrzymuje się na 95%, więc nie kłamie, że już po wszystkim.
export const JOIN = {
    STAGES: [
        { id: 'find', target: 0.15, text: 'Looking for the host' },
        { id: 'host', target: 0.4, text: 'Reaching the room' },
        { id: 'conn', target: 0.65, text: 'Connecting to the host' },
        { id: 'state', target: 0.9, text: 'Receiving the world' },
        { id: 'done', target: 1, text: 'Ready' }
    ],
    CAP: 0.95,        // bez etapu "done" pasek nie przekracza tej wartości
    RATE: 1.4         // szybkość doganiania celu (na sekundę)
};
const idx = (id) => JOIN.STAGES.findIndex(s => s.id === id);
export const newJoin = () => ({ stage: 'find', value: 0, shown: 0 });
// Etap tylko do przodu (spóźniony komunikat o wcześniejszym etapie nic nie cofa)
export function setStage(st, id) { const i = idx(id); return i < 0 || i <= idx(st.stage) ? st : Object.assign({}, st, { stage: id }); }
export const textOf = (st) => (JOIN.STAGES[idx(st.stage)] || JOIN.STAGES[0]).text;
export function joinStep(st, dt) {
    const d = Number.isFinite(dt) ? Math.max(0, Math.min(0.25, dt)) : 0, s = JOIN.STAGES[Math.max(0, idx(st.stage))];
    const target = s.id === 'done' ? 1 : Math.min(JOIN.CAP, s.target);
    const value = Math.max(st.value, st.value + (target - st.value) * Math.min(1, d * JOIN.RATE));
    return Object.assign({}, st, { value: Math.min(1, value), shown: Math.max(st.shown, Math.round(Math.min(1, value) * 100)) });
}

// Dlaczego dołączenie się nie udało, po tym, dokąd doszło: 'server' (serwer sygnalizacyjny nie odpowiedział), 'nohost' (nikt nie trzyma pokoju),
// 'direct' (host jest, ale sieci obu graczy nie zestawiły połączenia: bez serwera TURN typowe na LTE i w sieciach szkolnych i firmowych). Mieści się w 3 wierszach terminala sieci (62 znaki).
export const JOIN_FAIL_MAX = 186;
export function failText(why, code, relay) {
    const room = 'room ' + String(code || '').toUpperCase();
    if (why === 'nohost') return 'No host is online in ' + room + '. The host has to log in first.';
    if (why === 'server') return 'Could not reach the game server. Check your internet connection and try again.';
    if (why === 'direct') return relay ? 'The host of ' + room + ' is online, but the connection failed even through the relay. Try again in a moment.'
        : 'The host of ' + room + ' is online, but your networks could not connect. Some mobile, school and work networks block this: try another Wi-Fi or let the other player host.';
    return 'Network error. Playing solo.';
}
// Błąd PeerJS przed połączeniem z hostem: brak hosta, brak serwera albo coś innego
export const failOfError = (type) => type === 'peer-unavailable' ? 'nohost' : (['network', 'server-error', 'socket-error', 'socket-closed'].includes(type) ? 'server' : 'other');
