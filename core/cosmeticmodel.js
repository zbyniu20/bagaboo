// Modele kosmetyków z plików assets/cosmetics/<slot>_<id>.glb (tabela w core/cosmeticglb.js; w paczce Vite: cosmetics/<slot>_<id>.glb).
// Pliki ładują się leniwie, po jednym, gdy awatar po raz pierwszy potrzebuje przedmiotu; sparsowana scena trafia do pamięci i każdy awatar dostaje jej klon (geometria i tekstury wspólne).
// Do czasu wczytania (albo gdy pliku nie ma) awatar ma dawny model z kodu; po wczytaniu withGlb podmienia dzieci tej samej grupy, więc awatarów nie trzeba budować od nowa.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { hasGlb, glbUrls, GLB_ANCHOR } from './cosmeticglb.js';

const cache = {}, waiting = {};   // klucz slot:id -> scena (null = brak pliku), czekający na wczytanie
const key = (slot, id) => slot + ':' + id;
async function fetchBuf(slot, id) {
    const bundled = typeof __BAGABOO_BUNDLED__ !== 'undefined' && __BAGABOO_BUNDLED__;
    for (const url of glbUrls(slot, id, bundled)) { try { const r = await fetch(url); if (r.ok) return await r.arrayBuffer(); } catch (e) { /* następny adres */ } }
    return null;
}
function load(slot, id) {
    const k = key(slot, id);
    if (k in cache || waiting[k]) return;
    waiting[k] = [];
    (async () => {
        let root = null;
        try { const buf = await fetchBuf(slot, id); if (buf) root = (await new GLTFLoader().parseAsync(buf, '')).scene; } catch (e) { root = null; }
        cache[k] = root;
        for (const cb of waiting[k]) cb();
        delete waiting[k];
    })();
}
// Wirnik czapki rotorhat (węzeł "Spin") kręci się sam; pasy energii narzędzi (materiał "Glow") pulsują; cienie rzuca każda siatka
function prepare(g, slot, id) {
    g.traverse(o => { if (o.isMesh) o.castShadow = true; });
    const an = GLB_ANCHOR[slot] && GLB_ANCHOR[slot][id];
    if (an) { const inner = new THREE.Group(); inner.position.set(-an[0], -an[1], -an[2]); for (const c of g.children.slice()) inner.add(c); g.add(inner); }   // ogon w układzie tułowia: pivot merdania zostaje w punkcie zaczepienia
    const spin = g.getObjectByName('Spin');
    if (spin) { let hooked = false; spin.traverse(o => { if (o.isMesh && !hooked) { hooked = true; o.onBeforeRender = () => { spin.rotation.y = performance.now() / 1000 * 9; }; } }); }
    if (slot === 'tool') {
        g.userData.headOffset = new THREE.Vector3(0, 0, -0.44);   // środek główki młotka (core/hammer.js liczy od niego trafienia)
        const glow = []; g.traverse(o => { if (o.isMesh && o.material && o.material.name === 'Glow') { o.material = o.material.clone(); glow.push(o); } });
        if (glow.length) glow[0].onBeforeRender = () => { const p = 0.5 + 0.5 * Math.sin(performance.now() / 1000 * 6); for (const o of glow) o.material.emissiveIntensity = 1.4 + p * 1.8; };
    }
    return g;
}
// Klon wczytanego modelu albo null (jeszcze się ładuje, brak pliku lub przedmiot bez modelu); pierwsze wywołanie uruchamia ładowanie
export function glbClone(slot, id) {
    if (!hasGlb(slot, id)) return null;
    const k = key(slot, id), root = cache[k];
    if (root) return prepare(root.clone(true), slot, id);
    if (!(k in cache)) load(slot, id);
    return null;
}
// Przedmiot awatara: od razu model z pliku (gdy już wczytany) albo build(id) z kodu, który po wczytaniu pliku zostaje podmieniony w tej samej grupie.
// finish(grupa) dokłada to, co dotyczy każdego modelu (np. scaryify), więc działa tak samo na obu wersjach.
export function withGlb(slot, id, build, finish) {
    const fin = finish || ((g) => g), done = glbClone(slot, id);
    if (done) return fin(done);
    const g = build(id) || (hasGlb(slot, id) ? new THREE.Group() : null);
    if (!g) return null;
    const out = fin(g), k = key(slot, id);
    if (hasGlb(slot, id) && k in waiting) waiting[k].push(() => {
        const c = glbClone(slot, id); if (!c) return;
        const f = fin(c);
        for (const o of out.children.slice()) out.remove(o);
        for (const o of f.children.slice()) out.add(o);
        if (f.userData.headOffset) out.userData.headOffset = f.userData.headOffset;
    });
    return out;
}
