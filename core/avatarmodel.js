// Model awatara gracza z pliku assets/avatar/avatar.glb (w paczce Vite: avatar/avatar.glb): głowa, tułów, ramię, dłonie z zawiasami palców i nogi.
// Plik pobiera się raz od razu po zaimportowaniu modułu; do czasu wczytania (albo gdy pliku nie ma) core/avatar.js buduje dawny, proceduralny awatar.
// Moduł tylko wczytuje i klonuje części; materiały (kolor futra, skórki, rękawiczki) nakłada core/avatar.js.
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

let root = null, promise = null;
const waiting = [];
export const modelReady = () => !!root;
// Nazwy węzłów i materiałów, na które powołuje się avatar.js (pilnuje ich test w tests/logic.mjs)
export const NODES = ['Head_Root', 'Eye_L', 'Eye_R', 'Brow', 'Mouth', 'Chest', 'Arm', 'Hand_L_Root', 'Hand_R_Root', 'Thigh', 'Shin', 'Foot'];
export const MATS = ['Fur', 'SkinPatch', 'Eye', 'Dark', 'Cuff'];

async function fetchBuf() {
    const bundled = typeof __BAGABOO_BUNDLED__ !== 'undefined' && __BAGABOO_BUNDLED__;
    for (const url of (bundled ? ['avatar/avatar.glb', 'assets/avatar/avatar.glb'] : ['assets/avatar/avatar.glb', 'avatar/avatar.glb'])) {
        try { const r = await fetch(url); if (r.ok) return await r.arrayBuffer(); } catch (e) { /* następny adres */ }
    }
    return null;
}
export function loadAvatarModel() {
    if (promise) return promise;
    promise = (async () => {
        const buf = await fetchBuf(); if (!buf) return false;
        try { root = (await new GLTFLoader().parseAsync(buf, '')).scene; } catch (e) { return false; }
        root.updateMatrixWorld(true);
        for (const cb of waiting.splice(0)) cb();
        return true;
    })();
    return promise;
}
// Wywołane raz, gdy model dopiero się wczytał (awatary zbudowane wcześniej były proceduralne); gdy jest już wczytany, nic nie robi
export const whenLoaded = (cb) => { if (!root) waiting.push(cb); };
export const node = (name) => root ? root.getObjectByName(name) : null;
// Kopia poddrzewa (geometria wspólna dla wszystkich awatarów, materiały do podmiany); poza ze sceny złożonej jest zerowana, chyba że keepPos (położenie węzła w jego rodzicu)
export function part(name, keepPos) {
    const n = node(name); if (!n) return null;
    const c = n.clone(true); if (!keepPos) c.position.set(0, 0, 0); c.quaternion.identity(); c.scale.set(1, 1, 1); return c;
}
export const material = (name) => { let m = null; if (root) root.traverse(o => { if (!m && o.isMesh && o.material && o.material.name === name) m = o.material; }); return m; };
export function geometry(name) { const n = node(name); let g = null; if (n) n.traverse(o => { if (!g && o.isMesh) g = o.geometry; }); return g; }
loadAvatarModel();
