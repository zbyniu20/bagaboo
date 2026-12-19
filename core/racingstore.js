// ==========================================
// WYBÓR TORU I GRAND PRIX (Racing League): stan hosta przeżywa przeładowania poziomu (każdy tor to osobne wczytanie, żeby zmieścić się
// w budżecie rysowania). Moduł ładuje się od startu gry (main.js), bo host dołącza numer toru do sendFollow, zanim poziom 'racing' się wczyta.
// Gość przyjmuje dane tylko przez cleanData (core/racinglogic.js).
// ==========================================
import { register } from './leveldata.js';
import { cleanData, validTrack, TRACKS } from './racinglogic.js';

// t: wybrany tor, gp: runda Grand Prix (-1 = zwykły wyścig), pts: punkty GP (id sieciowe albo 'me' i rywale), last: kolejność ostatniego wyścigu
export const RS = { t: 0, gp: -1, pts: {}, last: [] };
export function chooseTrack(t) { if (validTrack(t)) RS.t = t; }
export function startGrandPrix() { RS.gp = 0; RS.t = 0; RS.pts = {}; RS.last = []; }
export function nextRound() { if (RS.gp < 0 || RS.gp >= TRACKS.length - 1) return false; RS.gp++; RS.t = RS.gp; return true; }
export function endGrandPrix() { RS.gp = -1; }
// Dane dla gości i własne wejście: { t, gp }
export const ownData = () => ({ t: RS.t, gp: RS.gp });
register('racing', () => ownData(), (raw) => cleanData(raw));
