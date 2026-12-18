// Zapis dodatków Scary GTA (SAVE.gta): odczyt i zapis zawsze przez normalizeGta (core/gtaextras.js).
import { SAVE, saveGame, addBones } from './economy.js';
import { normalizeGta } from './gtaextras.js';
import { findGtaEgg } from './gtaeggs.js';
import { findStunt } from './gtastunts.js';
import { addClue } from './gtamystery.js';
import { findEnc } from './gtaencounters.js';
import { withStep, completeMission } from './gtamissions.js';
// Bucks (core/ammulogic.js): właściwy pieniądz w Scary GTA, osobny od Bagabucksów; zapis od razu
import { earn, spend } from './ammulogic.js';
export const getBucks = () => getGta().bucks;
export function earnBucks(n) { const g = getGta(), b = earn(g.bucks, n); if (b !== g.bucks) setGta(Object.assign({}, g, { bucks: b })); return b; }
export function spendBucks(n) { const g = getGta(), r = spend(g.bucks, n); if (r.ok) setGta(Object.assign({}, g, { bucks: r.bucks })); return r.ok; }
export const getArms = () => getGta().arms;
// Własna kryjówka (core/gtahome.js): zakup za Bucks (sink, nic nie zarabia) i przypisanie aut do garażu; zapis od razu, zawsze przez normalizeGta
import { buyHome as buyHomeLogic, assignCar } from './gtahome.js';
export const getHome = () => getGta().home;
export function buyHome(id, level) { const g = getGta(), r = buyHomeLogic(g.home, g.bucks, id, level); if (r.ok) setGta(Object.assign({}, g, { home: r.home, bucks: r.bucks })); return r; }
export function setHomeCar(slot, carId) { const g = getGta(), r = assignCar(g.home, slot, carId); if (r.ok) setGta(Object.assign({}, g, { home: r.home })); return r; }
export function setArms(arms, bucks) { const g = getGta(); setGta(Object.assign({}, g, { arms: arms, bucks: bucks })); return getGta(); }
export function getGta() { const g = normalizeGta(SAVE.gta); SAVE.gta = g; return g; }
export function setGta(g) { SAVE.gta = normalizeGta(g); saveGame(); return SAVE.gta; }
// Brama do Scary GTA (core/gtagate.js): zaliczenie próby (zapis od razu) i odczyt stanu
import { applyStage, openGate } from './gtagate.js';
export const gateState = () => getGta().gate;
export const gateOpen = () => getGta().gate.open;
export function markGate(kind, value) { const g = getGta(), r = applyStage(g.gate, kind, value); if (!r.isNew) return { isNew: false, gate: g.gate }; setGta(Object.assign({}, g, { gate: r.gate })); return { isNew: true, gate: r.gate }; }
export function unlockGate() { const g = getGta(); if (g.gate.open) return false; setGta(Object.assign({}, g, { gate: openGate(g.gate) })); return true; }
// Easter eggi w mieście (core/gtaeggs.js): znalezienie zapisuje się od razu i płaci raz (addBones); zwraca wynik findGtaEgg
export const gtaEggs = () => getGta().eggs;
export function markGtaEgg(id) { const g = getGta(), r = findGtaEgg(g.eggs, id); if (!r.isNew) return r; setGta(Object.assign({}, g, { eggs: r.state })); addBones(r.bones, 'Scary GTA egg'); return r; }
// Skoki kaskaderskie (core/gtastunts.js): zaliczenie zapisuje się od razu i płaci raz (addBones)
export const gtaStunts = () => getGta().stunts;
export function markStunt(id) { const g = getGta(), r = findStunt(g.stunts, id); if (!r.isNew) return r; setGta(Object.assign({}, g, { stunts: r.state })); addBones(r.bones, 'Stunt jump'); return r; }
// Tajemnica "Zaginiony detektyw" (core/gtamystery.js): wskazówka zapisuje się od razu (bez Bagabucksów: nagrodą jest osiągnięcie z kosmetykiem, które odblokowuje wywołujący)
export const gtaMystery = () => getGta().mystery;
export function markClue(id) { const g = getGta(), r = addClue(g.mystery, id); if (!r.isNew) return r; setGta(Object.assign({}, g, { mystery: r.state })); return r; }
// Losowe spotkania (core/gtaencounters.js): jak skoki, płaci raz
export const gtaEncounters = () => getGta().encounters;
export function markEncounter(id) { const g = getGta(), r = findEnc(g.encounters, id); if (!r.isNew) return r; setGta(Object.assign({}, g, { encounters: r.state })); addBones(r.bones, 'Random encounter'); return r; }
// Misje fabularne (core/gtamissions.js): postęp kroku zapisuje się od razu (bez wypłaty), ukończenie płaci raz (Bagabucksy i Bucks); mutator i rundy trybów odcina wywołujący
export const gtaMissions = () => getGta().missions;
export function markMission(id, step) { const g = getGta(), n = withStep(g, id, step); if (n !== g) setGta(n); return getGta().missions; }
export function finishMission(id) { const g = getGta(), r = completeMission(g, id); if (r.gta === g) return r; setGta(r.gta); if (r.bones) addBones(r.bones, 'GTA mission'); if (r.bucks) earnBucks(r.bucks); return r; }
// Gangi (core/gtagangs.js): wrogość wobec frakcji, zapis od razu; zdarzenie { type: 'heist' | 'kill', gang }. Zwraca nową mapę.
import { repAfter, decayRep } from './gtagangs.js';
export const gangRep = () => getGta().rep;
export function markRep(ev) { const g = getGta(), rep = repAfter(g.rep, ev); setGta(Object.assign({}, g, { rep: rep })); return rep; }
export function decayGangRep(n) { const g = getGta(), rep = decayRep(g.rep, n); setGta(Object.assign({}, g, { rep: rep })); return rep; }
// Kamera duchów (core/gtaghostlogic.js): zdjęcie zapisuje się od razu i płaci w Bucks raz na ducha i dzień (komplet dnia z premią). Zwraca wynik snap
import { snap as snapGhost } from './gtaghostlogic.js';
export const gtaGhosts = () => getGta().ghosts;
export function photoGhost(spots, px, pz, dir, iso) { const g = getGta(), r = snapGhost(g.ghosts, spots, px, pz, dir, iso); if (r.hit < 0) return r; setGta(Object.assign({}, g, { ghosts: r.state })); earnBucks(r.bucks); return r; }
