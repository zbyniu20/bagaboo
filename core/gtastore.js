// Zapis dodatków Scary GTA (SAVE.gta): odczyt i zapis zawsze przez normalizeGta (core/gtaextras.js).
import { SAVE, saveGame, addBones } from './economy.js';
import { normalizeGta } from './gtaextras.js';
import { findGtaEgg } from './gtaeggs.js';
import { findStunt } from './gtastunts.js';
import { addClue } from './gtamystery.js';
import { findEnc } from './gtaencounters.js';
// Bucks (core/ammulogic.js): właściwy pieniądz w Scary GTA, osobny od Bagabucksów; zapis od razu
import { earn, spend } from './ammulogic.js';
export const getBucks = () => getGta().bucks;
export function earnBucks(n) { const g = getGta(), b = earn(g.bucks, n); if (b !== g.bucks) setGta(Object.assign({}, g, { bucks: b })); return b; }
export function spendBucks(n) { const g = getGta(), r = spend(g.bucks, n); if (r.ok) setGta(Object.assign({}, g, { bucks: r.bucks })); return r.ok; }
export const getArms = () => getGta().arms;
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
