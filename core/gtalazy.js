// ==========================================
// SCARY GTA: LENIWE PANELE (3D; reguły histerezy w czystym core/gtashops.js: `lazyOn`, `LAZY`; testy: tests/ammus.mjs, tests/gtaextras.mjs).
// Sejfy w bankach, paragony na stacjach i lady Ammu-Nation to Terminale (po jednym wywołaniu rysowania i jednym płótnie). W mieście jest ich czternaście, więc powstają dopiero, gdy głowa gracza jest bliżej niż LAZY.ON m,
// a znikają (tekstura, geometria, materiał, wpis w `terminals`, więc laser ich nie widzi) dalej niż LAZY.OFF m. Sprawdzanie co LAZY.EVERY s. Panel poza zasięgiem nie kosztuje nic.
// ==========================================
import { L } from './engine.js';
import { terminals } from './terminal.js';
import { LAZY, lazyOn } from './gtashops.js';

// make(item) -> Terminal z już utworzoną siatką (`createMesh`) ustawioną na miejscu; manager dodaje ją do sceny i sprząta po niej.
export function createLazyPanels() {
    const items = []; let t = 0;
    function free(it) {
        const term = it.term; if (!term) return;
        const i = terminals.indexOf(term); if (i >= 0) terminals.splice(i, 1);
        if (term.tex) term.tex.dispose();
        for (const m of (term.meshes || (term.mesh ? [term.mesh] : []))) { m.removeFromParent(); if (m.geometry) m.geometry.dispose(); }
        if (term.mesh && term.mesh.material) term.mesh.material.dispose();
        it.term = null; it.on = false;
    }
    function tick(px, pz) {
        for (const it of items) {
            const want = lazyOn(it.on, Math.hypot(px - it.x, pz - it.z));
            if (want && !it.on) { const term = it.make(it); if (term && term.mesh) { L.root.add(term.mesh); it.term = term; it.on = true; } }
            else if (!want && it.on) free(it);
        }
    }
    return {
        // item: { key, x, z, make }
        add(item) { const it = Object.assign({ on: false, term: null }, item); items.push(it); return it; },
        // dt, głowa; `force` odświeża od razu (testy i pierwsza klatka po teleporcie)
        update(dt, px, pz, force) { t -= dt; if (force || t <= 0) { t = LAZY.EVERY; tick(px, pz); } },
        active: () => items.filter(i => i.on).map(i => i.key),
        terms: () => items.filter(i => i.on && i.term).map(i => i.term),
        itemOf: (key) => items.find(i => i.key === key) || null,
        dirtyAll() { for (const it of items) if (it.term) it.term.dirty = true; },
        dispose() { for (const it of items) free(it); items.length = 0; }
    };
}
