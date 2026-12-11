// Wspólne logowanie połkniętych błędów. Zamiast `catch (e) {}` w miejscach, gdzie awaria jest realna (dźwięk, haptyka, nasłuchiwacze),
// wołamy warn('kontekst', e): błąd nie przerywa gry, ale jest liczony i widoczny (konsola, `BAGABOO_DEBUG.warns()`).
// Celowo ciche zostają tylko zapis do localStorage, close i send na zamykanym połączeniu: tam błąd jest oczekiwany.
export const WARNS = { counts: Object.create(null), last: null, total: 0 };
const MAX_CTX = 60;
export function warn(ctx, e) {
    const k = String(ctx || '?').slice(0, 40);
    WARNS.total++;
    if (!(k in WARNS.counts) && Object.keys(WARNS.counts).length >= MAX_CTX) return;   // nie rośnie bez końca przy zalewie różnych kontekstów
    const n = WARNS.counts[k] = (WARNS.counts[k] || 0) + 1;
    WARNS.last = { ctx: k, msg: String(e && e.message || e).slice(0, 160) };
    if (n === 1 || n === 10 || n === 100) { try { console.warn('[bagaboo] ' + k + (n > 1 ? ' x' + n : ''), e); } catch (_) { /* konsola niedostępna */ } }
}
export const warnSummary = () => ({ total: WARNS.total, counts: Object.assign({}, WARNS.counts), last: WARNS.last });
