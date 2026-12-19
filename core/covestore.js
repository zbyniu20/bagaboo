// ==========================================
// ZATOKA UPIORA: dane wejścia dla gości (tryb i numer tygodnia). Moduł ładuje się od startu gry (main.js), bo host dołącza dane do sendFollow,
// zanim poziom 'cove' się wczyta. Tydzień z zegara UTC albo z adresu ?coveday=RRRR-MM-DD (testy). Gość przyjmuje dane tylko przez cleanData.
// ==========================================
import { register } from './leveldata.js';
import { cleanData, weekOf } from './treasurelogic.js';
import { getTreasure } from './economy.js';

export function nowMs() {
    const q = typeof location !== 'undefined' ? new URLSearchParams(location.search).get('coveday') : null;
    const t = q && /^\d{4}-\d{2}-\d{2}$/.test(q) ? Date.parse(q + 'T12:00:00Z') : NaN;
    return Number.isFinite(t) ? t : Date.now();
}
export const currentWeek = () => weekOf(nowMs());
// Własne wejście: pierwszy skarb (f: 1), dopóki nie otwarto pierwszej skrzyni, potem skarb tygodnia (f: 0)
export const ownData = () => ({ w: currentWeek(), f: getTreasure().done ? 0 : 1 });
register('cove', () => ownData(), (raw) => cleanData(raw));
