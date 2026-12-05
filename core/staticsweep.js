// ==========================================
// FIZYKA: broadphase, który nie porównuje ze sobą ciał statycznych (czysta fabryka, bez THREE; testy: tests/logic.mjs, blok "static sweep").
// SAPBroadphase z Cannona sortuje WSZYSTKIE ciała wzdłuż jednej osi, więc przy setkach statycznych brył (duże miasto w Scary GTA: ok. 800) przeglądał dziesiątki tysięcy
// par statyczny-statyczny w każdym kroku (1,35 ms zamiast 0,09 ms w pomiarze). Tu pary szuka się tylko dla ciał ruchomych: ruchome kontra statyczne (test sfer ograniczających jak w Cannonie) i ruchome
// kontra ruchome. Wynik jest ten sam co w SAP (te same pary, ten sam filtr kolizji i test przecięcia), zmienia się tylko koszt.
// ==========================================
export function makeStaticSweep(CANNON) {
    const STATIC = CANNON.Body.STATIC;
    return class StaticSweepBroadphase extends CANNON.SAPBroadphase {
        collisionPairs(world, p1, p2) {
            const bodies = world.bodies, dyn = [], sta = [];
            for (let i = 0; i < bodies.length; i++) (bodies[i].type === STATIC ? sta : dyn).push(bodies[i]);
            const sph = !this.useBoundingBoxes;   // domyślnie (jak w grze) Cannon sprawdza sfery ograniczające z prawdziwych pozycji; AABB ciał bywają nieaktualne (liczone w konstruktorze przy pozycji 0)
            const near = (a, b) => { const dx = a.position.x - b.position.x, dy = a.position.y - b.position.y, dz = a.position.z - b.position.z, r = a.boundingRadius + b.boundingRadius; return dx * dx + dy * dy + dz * dz <= r * r; };
            for (let i = 0; i < dyn.length; i++) {
                const a = dyn[i];
                for (let j = 0; j < sta.length; j++) { const s = sta[j]; if (sph && !near(a, s)) continue; if (this.needBroadphaseCollision(a, s)) this.intersectionTest(a, s, p1, p2); }
                for (let j = i + 1; j < dyn.length; j++) { const o = dyn[j]; if (sph && !near(a, o)) continue; if (this.needBroadphaseCollision(a, o)) this.intersectionTest(a, o, p1, p2); }
            }
        }
    };
}
