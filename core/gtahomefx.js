// ==========================================
// SCARY GTA: WŁASNA KRYJÓWKA, CZĘŚĆ 3D I INTERAKCJE (reguły w czystym core/gtahome.js; testy: tests/gtahome.mjs, tests/logic.mjs blok "kryjówka GTA").
// (1) PANELE ZAKUPU (Terminal) przy wejściu każdej nieruchomości: leniwe (core/gtalazy.js: powstają bliżej niż LAZY.ON m, znikają dalej niż LAZY.OFF m), więc nie kosztują wywołań rysowania z daleka.
// (2) MEBLE właściciela: JEDNA scalona siatka (+1 wywołanie rysowania), bez kolizji (dekoracja), powstaje przy głowie bliżej niż LAZY.ON m i znika dalej niż LAZY.OFF m; przebudowa po zmianie poziomu.
// (3) GARAŻ: auta przypisane do garaży WSZYSTKICH graczy z listy `homes()` mają lokalnie nadpisane miejsce parkowania (`setParkOverride`; każdy klient liczy to samo z tej samej listy: `garageMap`);
//     własne auto ma od początku wybitą szybę i start z garażu nie jest kradzieżą (bez alarmu: `owns`, patrz hostFree).
// (4) UKRYCIE: `hidden(p)` mówi, że gracz jest głęboko we własnej kryjówce (hak `homeHide` w citysim.js). (5) ODRODZENIE: `spawn()` to kandydat dla `pickSafehouse`.
// Zakup lokalny; kryjówkę gościa host poznaje przez `ev home` (patrz core/gtahome.js, sekcja SIEĆ), nic nie daje Bucks (zakup to wydatek).
// ==========================================
import { THREE, L } from './engine.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { Terminal, AMBER, AMBER_DIM, OK_COL } from './terminal.js';
import { createLazyPanels } from './gtalazy.js';
import { lazyOn, directionText } from './gtashops.js';
import * as HM from './gtahome.js';
import * as VL from './vehiclelogic.js';
import { getHome, buyHome, setHomeCar, getBucks } from './gtastore.js';
import { money } from './ammulogic.js';

// api: { head() -> { x, y, z } | null, homes() -> lista kryjówek wszystkich graczy (host: rozstrzygnięta lista, gość: `hm` z migawki), cars() -> lista aut z core/vehicles.js, toast(tekst, kolor), buzz() }
export function createGtaHome({ buildings, api }) {
    const spots = HM.homeSpots(buildings), panels = createLazyPanels();
    let homesKey = '', msg = '', furn = null, furnKey = '', t = 0, applied = [];
    const say = (s) => { msg = s; panels.dirtyAll(); };
    const spotOf = (id) => spots.find(s => s.id === id) || null;
    const carName = (id) => (id ? VL.carName(id) : '-');
    const centerOf = (b) => ({ x: (b.x0 + b.x1) / 2, z: (b.z0 + b.z1) / 2 });

    // ----- garaż -----
    function sync() {
        const home = getHome(), map = HM.garageMap(buildings, api.homes()), want = {};
        for (const id of Object.keys(map)) want[id] = map[id].pose;
        for (const id of applied) if (!want[id]) VL.setParkOverride(id, null);
        for (const id of Object.keys(want)) VL.setParkOverride(id, want[id]);
        applied = Object.keys(want);
        for (const id of HM.ownCars(home)) { if (!map[id] || map[id].id !== home.id) continue; const c = api.cars().find(q => q.id === id); if (c && c.pane && !c.broken && !c.free) { c.broken = true; c.pane.visible = false; } }   // własne auto: szyba od początku wybita
    }
    const ownsBy = (home, carId) => { const h = HM.normalizeHome(home), m = HM.garageMap(buildings, api.homes())[carId]; return !!m && h.level > 0 && m.id === h.id && HM.ownCars(h).includes(carId); };
    // ----- meble -----
    function freeFurn() { if (!furn) return; furn.removeFromParent(); furn.geometry.dispose(); furn.material.dispose(); furn = null; furnKey = ''; }
    function buildFurn(home) {
        freeFurn(); const boxes = HM.furnitureBoxes(buildings, home); if (!boxes.length) return;
        const parts = boxes.map(b => {
            const g = new THREE.BoxGeometry(b.x1 - b.x0, b.y1 - b.y0, b.z1 - b.z0).translate((b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2, (b.z0 + b.z1) / 2), n = g.attributes.position.count, col = new Float32Array(n * 3);
            for (let i = 0; i < n; i++) { col[i * 3] = b.c[0]; col[i * 3 + 1] = b.c[1]; col[i * 3 + 2] = b.c[2]; }
            g.setAttribute('color', new THREE.BufferAttribute(col, 3)); return g;
        });
        const merged = mergeGeometries(parts); for (const g of parts) g.dispose();
        furn = new THREE.Mesh(merged, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, metalness: 0.05 })); furn.name = 'homeFurniture'; L.root.add(furn); furnKey = home.id + ':' + home.level;
    }
    function furnTick(head) {
        const home = getHome(), sp = home.level > 0 ? spotOf(home.id) : null;
        const want = !!sp && !!head && lazyOn(!!furn, Math.hypot(head.x - sp.panel.x, head.z - sp.panel.z));
        if (want && furnKey !== home.id + ':' + home.level) buildFurn(home); else if (!want && furn) freeFurn();
    }
    // ----- panel zakupu -----
    function buy(sp, level) {
        if (HM.takenByOther(api.homes(), sp.id, getHome())) { say('Taken by another player.'); return; }
        const r = buyHome(sp.id, level);
        if (!r.ok) { say(r.reason === 'poor' ? 'Not enough Bucks.' : r.reason === 'moved' ? 'You already own a place elsewhere.' : 'Not available.'); return; }
        say('Bought: ' + HM.levelInfo(level).name + ' (-' + money(r.paid) + ')'); api.toast(HM.levelInfo(level).name + ' is yours. You respawn here and the police lose you inside.', '#9ad0ff'); api.buzz(); sync(); furnTick(api.head());
    }
    function assign(sp, slot) {
        const head = api.head(), list = api.cars().map(c => { const q = c.free ? (c.free.target || c.free.pose) : c.m.position; return { id: c.id, x: q.x, z: q.z }; });
        const car = head ? HM.nearestHomeCar(list, head.x, head.z) : null;
        if (!car) { say('Park a car next to you first.'); return; }
        const r = setHomeCar(slot, car.id); if (!r.ok) { say('That car is already in your garage.'); return; }
        say(carName(car.id) + ' now lives in garage slot ' + slot + '.'); api.buzz(); sync();
    }
    function draw(tm, sp) {
        tm.background(); const home = getHome(), offer = HM.offerFor(home, sp.id, getBucks());
        tm.header(offer.kind === 'own' ? 'YOUR PLACE' : offer.kind === 'sale' ? 'FOR SALE' : 'SOLD', money(getBucks()), OK_COL);
        if (offer.kind === 'sale' && HM.takenByOther(api.homes(), sp.id, home)) { tm.text('TAKEN', 24, 120, 30, AMBER, 'left'); tm.text('Another player owns this place.', 24, 168, 22, AMBER_DIM, 'left'); }
        else if (offer.kind === 'sale') {
            offer.options.forEach((o, i) => { tm.btn('b' + o.level, 24, 80 + i * 70, 380, 60, o.name + '  ' + money(o.price), () => buy(sp, o.level), { size: 26, disabled: !o.enabled }); tm.text(o.furniture + ' furniture, garage for ' + o.cars + (o.cars > 1 ? ' cars' : ' car'), 420, 110 + i * 70, 17, AMBER_DIM, 'left'); });
            tm.text('Respawn here. Hide from the police inside.', 24, 310, 18, AMBER, 'left');
        } else if (offer.kind === 'other') {
            const own = spotOf(offer.owned), d = own ? directionText(centerOf(sp.b), centerOf(own.b)) : '';
            tm.text('You already own a place.', 24, 120, 26, AMBER, 'left'); tm.text(d ? 'It is ' + d + ' from here.' : '', 24, 164, 22, AMBER_DIM, 'left');
        } else {
            tm.text(offer.name + ': ' + offer.furniture + ' furniture', 24, 100, 24, AMBER, 'left');
            for (let s = 1; s <= offer.slots; s++) { tm.btn('c' + s, 24, 120 + (s - 1) * 62, 380, 54, 'PARK NEAREST CAR HERE', () => assign(sp, s), { size: 22 }); tm.text('Garage ' + s + ': ' + carName(offer.cars[s - 1]), 420, 148 + (s - 1) * 62, 19, AMBER_DIM, 'left'); }
            if (offer.upgrade) { const u = offer.upgrade; tm.btn('up', 24, 250, 380, 54, 'UPGRADE ' + u.name + '  ' + money(u.price), () => buy(sp, u.level), { size: 20, disabled: !u.enabled }); }
        }
        tm.text(msg, 24, 346, 19, AMBER, 'left'); tm.scanlines();
    }
    for (const sp of spots) panels.add({ key: 'home:' + sp.id, x: sp.panel.x, z: sp.panel.z, make: () => {
        const tm = new Terminal((q) => draw(q, sp), 640, 420), scr = tm.createMesh(sp.panel.w, sp.panel.h); scr.position.set(sp.panel.x, sp.panel.y, sp.panel.z); scr.rotation.y = sp.panel.rot; tm.dirty = true; return tm;
    } });
    sync();
    return {
        update(dt) {
            const head = api.head(); if (head) { panels.update(dt, head.x, head.z); }
            t -= dt; if (t <= 0) { t = 0.25; const k = JSON.stringify(api.homes()); if (k !== homesKey) { homesKey = k; panels.dirtyAll(); } furnTick(head); sync(); }
        },
        hidden: (p) => HM.homeHidden(buildings, getHome(), p),
        spawn: () => HM.spawnOf(buildings, getHome()),
        owns: (carId) => ownsBy(getHome(), carId),
        ownsBy: ownsBy,
        sync: sync,
        // test: wymusza leniwe panele i meble dla pozycji
        lazyNow(x, z) { panels.update(0, x, z, true); furnTick({ x: x, z: z }); },
        debug: () => ({ spots: spots.map(s => ({ id: s.id, panel: s.panel, customer: s.customer, spawn: s.spawn, garage: s.garage })), panels: panels.active(), furn: !!furn, furnKey: furnKey, overrides: applied.slice(), home: getHome(), msg: msg }),
        buy: (id, level) => { const sp = spotOf(id); if (sp) buy(sp, level); },
        assign: (id, slot) => { const sp = spotOf(id); if (sp) assign(sp, slot); },
        dispose() { panels.dispose(); freeFurn(); VL.clearParkOverrides(); applied = []; }
    };
}
