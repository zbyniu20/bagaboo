// Konfiguracja połączeń PeerJS (czysta logika): własny serwer sygnalizacyjny i lista serwerów ICE (STUN/TURN).
// Domyślnie NIC się nie zmienia (publiczny PeerJS Cloud i jego STUN). Bez TURN gracze za symetrycznym NAT (sieci komórkowe, część routerów) nie połączą się,
// więc operator może wpisać własny serwer do NET_CONFIG poniżej albo do localStorage pod kluczem `bagaboo_net` (JSON w tym samym formacie, bez przebudowy gry).
// UWAGA: dane logowania TURN w kodzie strony są jawne dla każdego gracza: używaj poświadczeń czasowych (TURN REST API) albo konta o ograniczonym budżecie.
export const NET_CONFIG = {
    signal: null,   // np. { host: 'peer.example.com', port: 443, path: '/', secure: true, key: 'peerjs' }; null = publiczny PeerJS Cloud
    ice: [],        // np. [{ urls: 'turn:turn.example.com:3478', username: 'u', credential: 'p' }]; puste = tylko domyślny STUN
};
export const STORE_KEY = 'bagaboo_net';
export const DEFAULT_ICE = [{ urls: 'stun:stun.l.google.com:19302' }, { urls: 'stun:global.stun.twilio.com:3478' }];
const HOST_RE = /^(?=.{1,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)*[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$/i;
const URL_RE = /^(stun|stuns|turn|turns):[a-z0-9.\-\[\]:]+(\?transport=(udp|tcp))?$/i;
const str = (v, n) => (typeof v === 'string' && v.length <= n ? v : '');

// Jeden wpis ICE albo null. Tylko schematy stun/turn, bez spacji i śmieci; turn wymaga nazwy i hasła.
export function cleanIce(e) {
    if (!e || typeof e !== 'object') return null;
    const raw = Array.isArray(e.urls) ? e.urls : [e.urls];
    const urls = raw.filter((u) => typeof u === 'string' && URL_RE.test(u)).slice(0, 4);
    if (!urls.length) return null;
    const out = { urls: urls.length === 1 ? urls[0] : urls };
    const needs = urls.some((u) => /^turns?:/i.test(u));
    const user = str(e.username, 200), cred = str(e.credential, 400);
    if (needs && (!user || !cred)) return null;
    if (user) out.username = user;
    if (cred) out.credential = cred;
    return out;
}
export function cleanSignal(s) {
    if (!s || typeof s !== 'object' || typeof s.host !== 'string' || !HOST_RE.test(s.host)) return null;
    const port = Number.isInteger(s.port) && s.port > 0 && s.port < 65536 ? s.port : 443;
    const path = typeof s.path === 'string' && /^\/[A-Za-z0-9\-_\/]{0,60}$/.test(s.path) ? s.path : '/';
    const out = { host: s.host, port: port, path: path, secure: s.secure !== false };
    if (typeof s.key === 'string' && /^[A-Za-z0-9\-_]{1,40}$/.test(s.key)) out.key = s.key;
    return out;
}
// Łączy konfigurację z kodu i z localStorage (lokalna wygrywa) i zwraca opcje dla `new Peer(id, opcje)`. Bez konfiguracji: pusty obiekt (zachowanie jak dotąd).
export function peerOptions(base, local) {
    const b = base || {}, l = local || {};
    const sig = cleanSignal(l.signal) || cleanSignal(b.signal);
    const extra = [].concat(Array.isArray(l.ice) ? l.ice : [], Array.isArray(b.ice) ? b.ice : []).map(cleanIce).filter(Boolean).slice(0, 8);
    const opts = {};
    if (sig) Object.assign(opts, sig);
    if (extra.length) opts.config = { iceServers: DEFAULT_ICE.concat(extra) };
    return opts;
}
export function hasRelay(opts) { return !!(opts && opts.config && opts.config.iceServers.some((s) => [].concat(s.urls).some((u) => /^turns?:/i.test(u)))); }
export function readLocal(storage) { try { const t = storage && storage.getItem(STORE_KEY); const v = t ? JSON.parse(t) : null; return v && typeof v === 'object' ? v : null; } catch (e) { return null; } }
