// ==========================================
// LOBBY: ŁĄCZNOŚĆ SIECIOWA (Ściana Graffiti i kącik gier). Nocna Zmiana (zapowiedź, ciemność, potwór i bezpieczniki) została USUNIĘTA po uwagach graczy: laggowała.
// (Głosowanie na mapę jest w lobby trybu Become the Monster, levels/monster.js.)
//
// ŚCIANA GRAFFITI: wspólny mural, konkurs i Galeria na wschodniej ścianie (core/graffiti.js, reguły w core/graffitilogic.js i core/graffitiround.js); lobbyplay tylko buduje ją, sprząta i przekazuje jej wiadomości sieciowe.
// KĄCIK GIER: kosz i tarcza (core/lobbygames.js): punkty liczy host (albo solo), goście dostają liczniki w wiadomości `lb` (`mg`) i przyjmują je przez `acceptLobbyGames`.
// ==========================================
import { SETTINGS } from './settings.js';
import * as N from './network.js';
import { isAuthority } from './roundkit.js';
import { buildGraffiti, disposeGraffiti, updateGraffiti, onGraffitiMsg } from './graffiti.js';
import { buildLobbyGames, disposeLobbyGames, updateLobbyGames, lobbyGamesNet, acceptLobbyGames } from './lobbygames.js';   // kącik gier: kosz i tarcza

let S = null;

export function buildLobbyPlay() {
    S = { clock: 0, lastHostMsg: -10, netT: 0 };   // lastHostMsg czyta isAuthority (gość przejmuje liczenie, gdy host milczy)
    buildGraffiti(); buildLobbyGames();
    N.onLevelMsg(onMsg);
}
export function disposeLobbyPlay() {
    disposeGraffiti(); disposeLobbyGames(); N.onLevelMsg(null); S = null;
}

// ---------- SIEĆ ----------
function onMsg(msg, from) {
    if (!S || !msg) return;
    if (onGraffitiMsg(msg, from)) return;   // Ściana Graffiti ma własne wiadomości (gp, gd, gs)
    if (N.NET.mode === 'host' || msg.k !== 'lb') return;
    S.lastHostMsg = S.clock;
    if (msg.mg) acceptLobbyGames(msg.mg);   // liczniki kącika gier od hosta
}
const broadcast = () => N.sendLevelMsg({ k: 'lb', mg: lobbyGamesNet() });

// ---------- CO KLATKĘ ----------
export function updateLobbyPlay(dt) {
    if (!S) return;
    S.clock += dt;
    const auth = isAuthority('lobby', S);
    if (auth && N.NET.mode === 'host') { S.netT -= dt; if (S.netT <= 0) { S.netT = 0.25; broadcast(); } }
    updateLobbyGames(dt, auth);   // kącik gier: host (albo solo) liczy punkty z pozycji piłek
    updateGraffiti(dt, auth, { enabled: SETTINGS.lobbyEvents !== false });   // Ściana Graffiti: konkurs wyłączany razem z wydarzeniami lobby (przycisk Haunt)
}
