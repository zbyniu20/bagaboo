// ==========================================
// TABLICA SEKRETÓW W LOBBY (oprawa 3D; liczenie w czystym core/boardlogic.js, testy: tests/logic.mjs i tests/lobbyextras.mjs).
// Stojąca tablica obok skrzyni nocnej: łączny licznik "found X of N" i dla każdej kategorii (czaszki, jajka, głębokie sekrety, GTA, ukryte miejsca)
// licznik z jedną podpowiedzią: najpierw mglistą, dokładną po kilku dniach albo za Bagabucksy (przycisk CLEAR; stan w SAVE.board przez normalizeBoard).
// 2 wywołania rysowania (stojak w jednej geometrii + ekran). Wszystko lokalne, nic nie idzie przez sieć.
// ==========================================
import { THREE, L, addCollider } from './engine.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { Terminal, terminals, toast, AMBER, AMBER_DIM, GOLD, OK_COL } from './terminal.js';
import { SAVE, saveGame, spendBones, dailyDate, getHale, getTreasure } from './economy.js';
import { getSecrets } from './secrets.js';
import { getEggs } from './eggs.js';
import { getDeep } from './deep.js';
import { normalizeGta, TAG_IDS } from './gtaextras.js';
import { boardRows, boardTotal, normalizeBoard, trackRows, daysLeft, shownHint, buyClear, CLEAR } from './boardlogic.js';

let G = null;
// Zapis GTA tylko do odczytu (bez nadpisywania SAVE.gta): te same pola co podpowiedzi w telefonie (levels/scarygta.js secretState)
const gtaState = () => { const g = normalizeGta(SAVE.gta); return { eggs: g.eggs.found, stunts: g.stunts.done, clues: g.mystery.clues, enc: g.encounters.seen, tagsLeft: TAG_IDS.length - g.found.length }; };
export const currentRows = () => boardRows({ secrets: getSecrets(), eggs: getEggs(), deep: getDeep(), gta: gtaState(), hale: getHale(), treasure: getTreasure() });
export function getBoard() { const st = normalizeBoard(SAVE.board); SAVE.board = st; return st; }
// Nowy cel w wierszu zaczyna odliczanie od dziś (zapis tylko przy zmianie)
function track(rows) { const before = JSON.stringify(getBoard()), st = trackRows(SAVE.board, rows, dailyDate()); if (JSON.stringify(st) !== before) { SAVE.board = st; saveGame(); } }
// Kupno dokładnej podpowiedzi wiersza (przycisk CLEAR): płaci przez spendBones, zapisuje cel w SAVE.board
export function revealRow(id) {
    if (!G) return false; const r = G.rows.find(q => q.id === id); if (!r) return false;
    const res = buyClear(getBoard(), r, dailyDate(), SAVE.wallet);
    if (!res.ok) { if (r.target && SAVE.wallet < CLEAR.PRICE) toast('Not enough Bagabucks for a clear hint (' + CLEAR.PRICE + ').', '#ff6a4a'); return false; }
    if (!spendBones(res.cost, 'clear hint')) return false;
    SAVE.board = res.state; saveGame(); G.sig = ''; G.term.dirty = true; return true;
}
// Podział podpowiedzi na najwyżej dwie linie po słowach
const wrap = (s, n) => { if (s.length <= n) return [s]; const i = s.lastIndexOf(' ', n); const k = i > 0 ? i : n; return [s.slice(0, k), s.slice(k).trim().slice(0, n)]; };

function draw(t) {
    const rows = G ? G.rows : currentRows(), tot = boardTotal(rows);
    t.background(); t.header('SECRETS', 'Found ' + tot.found + ' of ' + tot.total, tot.found === tot.total ? OK_COL : GOLD);
    rows.forEach((r, i) => {
        const y = 118 + i * 92, done = r.found >= r.total;
        t.text(r.name, 40, y, 26, done ? OK_COL : AMBER, 'left', true);
        t.text(r.found + ' / ' + r.total, 860, y, 26, done ? OK_COL : GOLD, 'right', true);
        const st = getBoard(), today = dailyDate(), left = daysLeft(st, r, today);
        if (left > 0) {   // zakryta: mgliste zdanie, ile dni do dokładnej i przycisk kupna
            t.text('clear hint in ' + left + (left === 1 ? ' day' : ' days'), 740, y, 18, AMBER_DIM, 'right');
            t.btn('clear_' + r.id, 730, y + 16, 130, 42, 'CLEAR ' + CLEAR.PRICE, () => revealRow(r.id), { tone: 'gold', size: 20 });
        }
        wrap(shownHint(st, r, today), left > 0 ? 48 : 58).forEach((ln, j) => t.text(ln, 56, y + 31 + j * 25, 22, done ? OK_COL : (left > 0 || !r.target ? '#c8b088' : '#ffe0a0'), 'left'));
    });
    t.scanlines();
}
export function buildSecretBoard(x, z) {
    const root = L.root;
    G = { term: new Terminal(draw, 900, 600), geos: [], mats: [], rows: currentRows(), sig: '' };
    track(G.rows); G.sig = sigOf(G.rows);
    const parts = [new THREE.BoxGeometry(0.14, 1.1, 0.14).translate(0, 0.55, 0), new THREE.BoxGeometry(1.56, 1.1, 0.08).translate(0, 1.6, 0)];
    const stand = mergeGeometries(parts); parts.forEach(p => p.dispose()); G.geos.push(stand);
    const iron = new THREE.MeshStandardMaterial({ color: 0x2a2a30, metalness: 0.8, roughness: 0.4 }); G.mats.push(iron);
    const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = Math.PI; root.add(g); G.g = g;   // ekranem na północ: widać go z miejsca startu lobby
    g.add(new THREE.Mesh(stand, iron));
    const screen = G.term.createMesh(1.47, 0.98); screen.position.set(0, 1.6, 0.045); g.add(screen);
    addCollider(x - 0.07, 0, z - 0.07, x + 0.07, 1.1, z + 0.07);
    L.reserved.push([x, z, 2.0]);
}
// Odświeżenie ekranu tylko, gdy zmienił się zapis, stan podpowiedzi albo dzień (sprawdzane co sekundę)
const sigOf = (rows) => JSON.stringify(rows) + JSON.stringify(getBoard()) + dailyDate();
export function updateSecretBoard(dt) {
    if (!G) return; G.t = (G.t || 0) + dt; if (G.t < 1) return; G.t = 0;
    const rows = currentRows(); track(rows); const sig = sigOf(rows); if (sig !== G.sig) { G.sig = sig; G.rows = rows; G.term.dirty = true; }
}
export function disposeSecretBoard() {
    if (!G) return;
    const i = terminals.indexOf(G.term); if (i >= 0) terminals.splice(i, 1);
    for (const g of G.geos) g.dispose(); for (const m of G.mats) m.dispose(); G.term.tex.dispose();
    G = null;
}
export const debugSecretBoard = () => G ? { rows: G.rows.map(r => Object.assign({ shown: shownHint(getBoard(), r, dailyDate()), left: daysLeft(getBoard(), r, dailyDate()) }, r)), total: boardTotal(G.rows), pos: [G.g.position.x, G.g.position.z], board: getBoard() } : null;   // dla testów
export const secretBoardTerm = () => (G ? G.term : null);   // dla testów (przyciski CLEAR)
