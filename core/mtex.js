// ==========================================
// MATERIAŁY PBR MAP BECOME THE MONSTER (3D): zestawy z assets/mtex (<id>.jpg albedo, <id>_n.jpg normalna, <id>_r.jpg roughness) zamiast 4 tekstur proceduralnych.
// Wybór zestawu na powierzchnię: SURF_SETS w core/monstermaps.js. Mapa buduje się od razu z teksturami proceduralnymi (bez czekania na sieć i dysk), a gdy zestaw się wczyta,
// materiały są podmieniane w miejscu (applySurfaces). Brak pliku = zostaje wygląd proceduralny. Opis i limity: docs/systemy.md (Materiały PBR map).
// ==========================================
import { THREE } from './engine.js';
import { IS_QUEST } from './device.js';
import { surfSet, setsForMap } from './monstermaps.js';

const BUNDLED = typeof __BAGABOO_BUNDLED__ !== 'undefined' && __BAGABOO_BUNDLED__;   // w paczce z Vite pliki z assets/ leżą w korzeniu (jak modele .glb)
const ANISO = IS_QUEST ? 2 : 8;
const cache = new Map();   // id zestawu -> Promise<{ albedo, normal, rough } | null>
// Wygląd zestawu: n = siła normalnych (silne reliefy z paczki, np. cegła i liście, przy słabym świetle łatwo robią szum), g = mnożnik koloru bryły (albedo z paczki jest jasne i neutralne,
// a horror ma być ciemny: bez przyciemnienia podłoga supermarketu wychodzi jak pastelowa szachownica), r = mnożnik roughness (podłogi mają być mokre i błyszczące)
const DEF_LOOK = { n: 1, g: 0.62, r: 1 };
const LOOK = { wall_brick: { n: 0.7 }, wall_hedge: { n: 0.8, g: 1.3 }, wall_stone: { g: 0.5 }, floor_supermarket: { g: 0.5 }, ceiling_concrete: { g: 0.9 }, ceiling_tiles: { g: 0.8 } };
const lookOf = (id) => Object.assign({}, DEF_LOOK, id.startsWith('floor_') ? { g: 0.7, r: 0.6 } : null, LOOK[id]);

function loadTexture(file, srgb) {
    const urls = BUNDLED ? ['mtex/' + file, 'assets/mtex/' + file] : ['assets/mtex/' + file, 'mtex/' + file];
    return new Promise((resolve) => {
        const at = (i) => {
            if (i >= urls.length) { resolve(null); return; }
            new THREE.TextureLoader().load(urls[i], (t) => {
                t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = ANISO;
                if (srgb) t.colorSpace = THREE.SRGBColorSpace;
                resolve(t);
            }, undefined, () => at(i + 1));
        };
        at(0);
    });
}
export function loadSet(id) {
    if (!cache.has(id)) cache.set(id, Promise.all([loadTexture(id + '.jpg', true), loadTexture(id + '_n.jpg', false), loadTexture(id + '_r.jpg', false)]).then(([albedo, normal, rough]) => albedo ? { id: id, albedo: albedo, normal: normal, rough: rough } : null));
    return cache.get(id);
}
// Atlas dekali map (assets/mtex/decals.png, 4 x 4 po 256 px: core/monstermaps.js MON_DECALS), jedna tekstura na wszystkie mapy
let atlasP = null;
export function loadDecalAtlas() { return atlasP || (atlasP = loadTexture('decals.png', true)); }
// Wczytuje zestawy mapy z wyprzedzeniem (np. mapy z głosowania w lobby), żeby po starcie rundy nie było widać podmiany
export function prefetchMap(mapId) { for (const id of setsForMap(mapId)) loadSet(id); }

// Podmienia materiały obiektów grupy oznaczonych userData.surf (floor, ceil, edge albo rodzaj k) na zestawy PBR mapy mapId.
// Grupa usunięta z sceny w międzyczasie (zmiana mapy przed końcem wczytywania) jest pomijana.
export function applySurfaces(group, mapId) {
    const need = new Map();
    group.traverse((o) => {
        const s = o.userData && o.userData.surf; if (!s || !o.material) return;
        const id = surfSet(mapId, s); if (!id) return;
        if (!need.has(id)) need.set(id, []);
        need.get(id).push(o);
    });
    for (const [id, objs] of need) loadSet(id).then((set) => {
        if (!set || !group.parent) return;
        const lk = lookOf(id);
        for (const o of objs) {
            const m = o.material;
            if (!m.userData.c0) m.userData.c0 = m.color.clone();   // kolor z palety mapy (po gradeColor): mnożnik liczony zawsze od niego, nie narastająco
            m.color.copy(m.userData.c0).multiplyScalar(lk.g);
            m.map = set.albedo; m.normalMap = set.normal; m.roughnessMap = set.rough; m.roughness = lk.r; m.normalScale.set(lk.n, lk.n); m.needsUpdate = true;
        }
    });
}
