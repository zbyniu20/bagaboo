// ==========================================
// SKLEP BECOME THE MONSTER: stan w SAVE.mshop (podpisany zapis gry), zakup i odliczanie rund. Odczyt zawsze przez normalizeShop (core/mshoplogic.js), zakup przez canBuy i spendBones (portfel nigdy nie spada poniżej zera).
// Licznik rund zapisuje się OD RAZU (saveGame), więc odświeżenie strony nie cofa zużytej rundy. Reguły i opisy przedmiotów: core/mshoplogic.js.
// ==========================================
import { SAVE, saveGame, spendBones } from './economy.js';
import { normalizeShop, canBuy, buy, canBuyBundle, buyBundle, bundleOf, consumeRound, isActive, itemOf } from './mshoplogic.js';
export function getShop() { const s = normalizeShop(SAVE.mshop); SAVE.mshop = s; return s; }
export const hasItem = (id) => isActive(getShop(), id);
export function buyItem(id) {
    const s = getShop(), r = canBuy(s, SAVE.wallet, id); if (!r.ok) return r;
    SAVE.mshop = buy(s, id);
    if (!spendBones(r.price, itemOf(id).name)) { SAVE.mshop = s; return { ok: false, reason: 'poor', price: r.price }; }   // spendBones zapisuje portfel i sklep razem
    return { ok: true, price: r.price };
}
// Pakiet: jedna wpłata, potem wszystkie przedmioty naraz; gdy wpłata się nie uda, stan wraca (jak buyItem)
export function buyPack(id) {
    const s = getShop(), r = canBuyBundle(s, SAVE.wallet, id); if (!r.ok) return r;
    SAVE.mshop = buyBundle(s, id);
    if (!spendBones(r.price, bundleOf(id).name)) { SAVE.mshop = s; return { ok: false, reason: 'poor', price: r.price }; }
    return { ok: true, price: r.price };
}
// Jedna rozegrana runda: zużywa po jednej rundzie z każdego aktywnego przedmiotu; zwraca nazwy tych, które wygasły (do komunikatu)
export function useRound(ctx) { const r = consumeRound(getShop(), ctx); if (!r.used.length) return []; SAVE.mshop = r.shop; saveGame(); return r.expired.map(id => itemOf(id).name); }
