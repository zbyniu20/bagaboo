// ==========================================
// SCARY GTA: SKRZYNIA ZE STRZELBĄ (czysta logika układu, bez THREE i sieci; reguły broni w core/gunlogic.js (WEAPONS, grantShotgun, pelletDirs), testy: tests/logic.mjs (blok "strzelba"), w przeglądarce tests/shotgun.mjs).
// Skrzynie stoją w KAŻDYM magazynie z wnętrzem (`SHOTGUN.BUILDINGS`: dawny `3,2,0`, trzy z pierwszej rozbudowy i trzy z drugiej) i są liczone z ich układów: najdalszy od drzwi punkt wolny od mebli (min. SHOTGUN.CLEAR m od brył), poza korytarzem drzwi, na torbie, kryjówce i schronie.
// Podniesienie to dotyk dłonią (po stronie gracza) i żądanie `ev gun` do hosta: host sprawdza odległość z WŁASNEGO widoku głowy (`pickupCheck`) i sam przyznaje broń; klient nigdy nie mówi, jaką ma broń.
// ==========================================
import { frame, furniture } from './interiorlogic.js';
import { INTERIORS } from './citylayout.js';
export const SHOTGUN = { BUILDING: '3,2,0', BUILDINGS: ['3,2,0', '3,5,0', '1,6,2', '8,2,3', '2,8,0', '3,9,2', '16,2,2'], CLEAR: 1.2, TOUCH: 0.7, REACH: 3.4, COOLDOWN: 60, Y: 0.5 };
// Skrzynia w jednym magazynie (id budynku z INTERIORS): najdalszy od drzwi wolny punkt albo null
function spotIn(B, id) {
    const b = (Array.isArray(B) ? B : []).find(q => q && q.id === id), it = INTERIORS[id]; if (!b || !it) return null;
    const f = frame(b, it.door), solid = furniture(b).filter(m => m.solid && m.y0 < 2);
    let best = null;
    for (let u = 2; u <= f.D - 0.8; u += 0.4) for (let v = -f.W / 2 + 0.8; v <= f.W / 2 - 0.8; v += 0.4) {
        if (Math.abs(v) < 1.8) continue;   // korytarz drzwi zostaje wolny
        const r = f.rect(u - 0.01, u + 0.01, v - 0.01, v + 0.01), x = (r.x0 + r.x1) / 2, z = (r.z0 + r.z1) / 2;
        const clear = solid.every(m => x < m.x0 - SHOTGUN.CLEAR || x > m.x1 + SHOTGUN.CLEAR || z < m.z0 - SHOTGUN.CLEAR || z > m.z1 + SHOTGUN.CLEAR);
        if (clear && (!best || u > best.u)) best = { x: x, z: z, u: u };
    }
    return best ? { id: id, x: +best.x.toFixed(2), y: SHOTGUN.Y, z: +best.z.toFixed(2), b: b } : null;
}
// Skrzynie we WSZYSTKICH magazynach z wnętrzem (dawny `3,2,0` pierwszy)
export const shotgunSpots = (B) => SHOTGUN.BUILDINGS.map(id => spotIn(B, id)).filter(Boolean);
// Dawna skrzynia (pierwszy magazyn), dla zgodności
export const shotgunSpot = (B) => spotIn(B, SHOTGUN.BUILDING);
// Kontrola: są wszystkie skrzynie, każda leży we wnętrzu, nie na torbie, kryjówce i schronie, nie w korytarzu drzwi i z dala od mebli
export function weaponProblems(B, bags, hides, safes) {
    const bad = [], all = shotgunSpots(B); if (!all.length) return ['no shotgun crate spot'];
    if (all.length !== SHOTGUN.BUILDINGS.length) bad.push('some warehouse has no shotgun crate spot');
    for (const sp of all) {
        const b = sp.b, nm = 'the crate in ' + sp.id;
        if (!(sp.x > b.x0 + 0.8 && sp.x < b.x1 - 0.8 && sp.z > b.z0 + 0.8 && sp.z < b.z1 - 0.8)) bad.push(nm + ' is not inside the warehouse');
        for (const g of (bags || [])) if (Math.hypot(g.x - sp.x, g.z - sp.z) < 1.5) bad.push(nm + ' is on a bag');
        for (const h of (hides || [])) if (Math.hypot(h.x - sp.x, h.z - sp.z) < 1.5) bad.push(nm + ' is on a hiding spot');
        for (const h of (safes || [])) if (Math.hypot(h.x - sp.x, h.z - sp.z) < 1.5) bad.push(nm + ' is on a safe house');
        const f = frame(b, INTERIORS[sp.id].door), cor = f.rect(0, f.D, -1.6, 1.6);
        if (sp.x > cor.x0 && sp.x < cor.x1 && sp.z > cor.z0 && sp.z < cor.z1) bad.push(nm + ' is in the door corridor');
        for (const m of furniture(b)) if (m.solid && m.y0 < 2 && sp.x > m.x0 - 0.9 && sp.x < m.x1 + 0.9 && sp.z > m.z0 - 0.9 && sp.z < m.z1 + 0.9) bad.push(nm + ' is next to furniture');
    }
    return bad;
}
