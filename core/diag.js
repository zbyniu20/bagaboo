// Raport sesji (część 3D/przeglądarkowa; logika w core/diaglogic.js): przechwytuje błędy i ostrzeżenia, notuje poziomy, zapisuje wszystko do localStorage
// (co 10 s i przy zamknięciu karty albo zdjęciu gogli) i daje tekst do skopiowania ze strony startowej. Nic nie idzie przez sieć.
import * as DL from './diaglogic.js';
import { camera, renderer, L } from './engine.js';
import { SETTINGS } from './settings.js';
import { warnSummary } from './warn.js';
import * as PP from './perfprobe.js';

const D = DL.newDiag(Date.now()), probe = PP.newProbe({ maxSamples: 900 });
let xrEver = false, lastSave = 0, recent = [];   // recent: czasy ostatnich klatek (ms) do FPS w znaczniku
const save = () => { try { DL.closeSession(D, Date.now()); localStorage.setItem(DL.DIAG.KEY, JSON.stringify(Object.assign({}, D, { perf: PP.summarize(probe) }))); const cur = D.levels[D.levels.length - 1]; if (cur) cur.t1 = null; } catch (e) { /* storage pełny albo niedostępny: raport tylko w pamięci */ } };
const note = (type, msg) => DL.addEvent(D, type, msg, L && L.levelId, Date.now());

// Przy starcie gry zapisana poprzednia sesja idzie do osobnego klucza (odświeżenie strony nie kasuje raportu z gogli); pusta sesja nie wypiera poprzedniej
function rollover() {
    try {
        const raw = localStorage.getItem(DL.DIAG.KEY); if (!raw) return;
        if (DL.isMeaningful(DL.normalizeDiag(JSON.parse(raw)))) localStorage.setItem(DL.DIAG.PREV_KEY, raw);
        localStorage.removeItem(DL.DIAG.KEY);
    } catch (e) { /* storage niedostępny albo uszkodzony zapis */ }
}
const readKey = (k) => { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } };
export function installDiag() {
    rollover();
    D.env = { ua: String(navigator.userAgent).slice(0, 110), ver: String(window.BAGABOO_VERSION || '?'), quality: SETTINGS.quality, mem: navigator.deviceMemory || '?', screen: innerWidth + 'x' + innerHeight };
    window.addEventListener('error', (e) => note('error', (e.message || 'error') + (e.filename ? ' @' + String(e.filename).split('/').slice(-2).join('/') + ':' + e.lineno : '')));
    window.addEventListener('unhandledrejection', (e) => note('reject', e.reason && e.reason.message || (e.reason === undefined ? 'undefined (no reason, page ' + document.visibilityState + ')' : String(e.reason))));
    const orig = console.error; console.error = function () { try { note('error', Array.prototype.map.call(arguments, (a) => (a && a.message) || String(a)).join(' ')); } catch (e) { /* log nie może przerwać gry */ } return orig.apply(console, arguments); };
    const w = console.warn; console.warn = function () { try { const s = Array.prototype.map.call(arguments, (a) => (a && a.message) || String(a)).join(' '); if (/^\[bagaboo\]/.test(s)) note('warn', s); } catch (e) { /* j.w. */ } return w.apply(console, arguments); };
    document.addEventListener('visibilitychange', () => { if (document.hidden) save(); });
    addEventListener('pagehide', save);
}
// Zdarzenie z gry (np. cofnięcie gracza, skok pozycji): każde trafia do raportu osobno, bo warn() zapisuje w konsoli dopiero 1., 10. i 100. wystąpienie kontekstu
export function diagNote(type, msg) { note(type, msg); }
export function diagLevel(id) { DL.enterLevel(D, id, Date.now()); save(); }
// Wołane co klatkę z pętli gry: próbki FPS i okresowy zapis
export function diagFrame(rawDt) {
    if (renderer.xr.isPresenting) xrEver = true;
    const ms = rawDt * 1000;
    if (L && L.levelId) PP.sample(probe, L.levelId, ms, 0, 0);
    recent.push(ms); if (recent.length > 180) recent.shift();
    const now = Date.now(); if (now - lastSave > 10000) { lastSave = now; save(); }
}
const recentFps = () => { const s = recent.reduce((a, b) => a + b, 0); return s > 0 ? Math.round(recent.length / s * 10000) / 10 : 0; };
// Znacznik "tu coś jest nie tak" (przycisk Flag bug w menu pauzy)
export function diagMark() {
    const p = camera.getWorldPosition(camera.position.clone().set(0, 0, 0));
    const m = DL.addMark(D, { level: L && L.levelId, pos: [p.x, p.y, p.z], fps: recentFps(), xr: renderer.xr.isPresenting }, Date.now());
    save(); return m;
}
export const diagCount = () => D.marks.length;
// Tekst raportu: bieżąca sesja, jeśli coś wnosi; w przeciwnym razie poprzednia zapisana (strona startowa po odświeżeniu); do tego wynik Perf Tour
export function lastReport() {
    const now = Date.now(), env = Object.assign({}, D.env, { vr: xrEver ? 'yes' : 'no' });
    let txt = '';
    if (DL.isMeaningful(D)) txt = DL.formatReport(Object.assign(D, { env }), PP.summarize(probe), now);
    else {
        const raw = readKey(DL.DIAG.PREV_KEY) || readKey(DL.DIAG.KEY), d = DL.normalizeDiag(raw);
        if (!DL.isEmpty(d)) txt = 'PREVIOUS SESSION\n' + DL.formatReport(d, raw && raw.perf && typeof raw.perf === 'object' ? raw.perf : null, d.levels.length ? Math.max(...d.levels.map((e) => e.t1 || e.t0)) : d.t0);
        else if (!DL.isEmpty(D)) txt = DL.formatReport(Object.assign(D, { env }), PP.summarize(probe), now);
    }
    const tour = DL.formatTour(readKey(PP.STORE_KEY), now);
    return txt || tour ? [txt, tour].filter(Boolean).join('\n') : '';
}
export const clearReport = () => { try { localStorage.removeItem(DL.DIAG.KEY); localStorage.removeItem(DL.DIAG.PREV_KEY); } catch (e) { /* storage */ } D.events.length = 0; D.levels.length = 0; D.marks.length = 0; };
export { warnSummary };
