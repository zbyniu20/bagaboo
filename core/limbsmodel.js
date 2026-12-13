// ==========================================
// POTWÓR Z ZAMIENIONYMI KOŃCZYNAMI (Dream Core, podziemie; levels/dreamcore.js): na miejscu głowy ma nogę (stopa podeszwą do przodu, z dwojgiem oczu na podeszwie),
// na miejscu nóg ręce (chodzi na dłoniach z palcami), a na miejscu rąk nogi w butach. Blada, połatana skóra, cały z prymitywów, bez plików. Przód = +Z, wysokość ok. 3 m.
// buildLimbs() -> { group, update(dt, speed), dispose() }. Koszt: 9 wywołań rysowania (tułów, noga-głowa, podeszwa, dwoje oczu, dwie ręce-nogi, dwie nogi-ręce). dispose() zwalnia wszystko.
// ==========================================
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { part, smooth, B, S, CYL, eyeTexture } from './starmanmodel.js';

const SKIN = 0x9a7a6c, SKIN2 = 0x76564c, PALE = 0xcdb8a8, SHOE = 0x2a1010, RAG = 0x3a3a48, STITCH = 0x1a0a0a;

export function buildLimbs() {
    const geos = [], mats = [], group = new THREE.Group();
    const skin = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, metalness: 0 }); mats.push(skin);
    const addMesh = (list, parent, x, y, z) => { const g = mergeGeometries(list, false); geos.push(g); const m = new THREE.Mesh(g, skin); m.position.set(x || 0, y || 0, z || 0); m.castShadow = true; parent.add(m); return m; };
    const ARM = 1.5;   // długość ręki-nogi: dłoń dotyka ziemi
    // tułów: szeroki, ze szwami, w łachmanach
    const torso = new THREE.Group(); torso.position.y = ARM + 0.15; group.add(torso);
    { const L = []; part(L, B(0.95, 1.05, 0.5), SKIN, 0, 0.5, 0); part(L, B(1.0, 0.45, 0.54), RAG, 0, 0.12, 0);
        for (let i = 0; i < 5; i++) part(L, B(0.2, 0.025, 0.02), STITCH, -0.2 + (i % 2) * 0.35, 0.55 + i * 0.09, 0.262, 0, 0, i % 2 ? 0.4 : -0.4);
        part(L, S(0.22, 10, 8), SKIN2, 0.28, 0.95, 0.05, 0, 0, 0, 1, 0.7, 0.9); part(L, CYL(0.13, 0.16, 0.18, 8), SKIN2, 0, 1.08, 0);   // garb i podstawa szyi
        addMesh(L, torso); }
    // ręce-nogi (chodzi na nich): pivot w biodrze, dłoń z palcami na dole
    const walkers = [-1, 1].map(s => { const pv = new THREE.Group(); pv.position.set(s * 0.3, ARM + 0.15, 0.05); group.add(pv); const L = [];
        part(L, CYL(0.12, 0.1, 0.75, 8), SKIN, 0, -0.38, 0); part(L, CYL(0.1, 0.085, 0.7, 8), SKIN2, 0, -0.95, 0.02); part(L, S(0.1, 8, 6), SKIN, 0, -0.75, 0.01);   // ramię, przedramię, łokieć
        part(L, B(0.28, 0.07, 0.3), PALE, 0, -1.47, 0.1);   // dłoń na ziemi
        for (let f = 0; f < 5; f++) part(L, B(0.045, 0.045, 0.2 + (f === 0 || f === 4 ? -0.06 : 0)), PALE, -0.11 + f * 0.055, -1.47, 0.3 + (f === 2 ? 0.03 : 0));
        addMesh(L, pv); return pv; });
    // nogi-ręce (dyndają po bokach): pivot w barku, but na dole
    const danglers = [-1, 1].map(s => { const pv = new THREE.Group(); pv.position.set(s * 0.62, 1.05, 0); torso.add(pv); const L = [];
        part(L, CYL(0.15, 0.12, 0.6, 8), RAG, 0, -0.3, 0); part(L, CYL(0.11, 0.1, 0.55, 8), SKIN, 0, -0.85, 0); part(L, B(0.17, 0.1, 0.36), SHOE, 0, -1.18, 0.08);
        addMesh(L, pv); return pv; });
    // głowa-noga: uda i łydka w górę, stopa podeszwą do przodu, palce na szczycie, oczy na podeszwie
    const neck = new THREE.Group(); neck.position.set(0, 1.12, 0); torso.add(neck);
    { const L = []; part(L, CYL(0.16, 0.14, 0.5, 8), SKIN, 0, 0.25, 0); part(L, S(0.15, 8, 6), SKIN2, 0, 0.52, 0); part(L, CYL(0.13, 0.1, 0.45, 8), SKIN, 0, 0.78, 0); part(L, CYL(0.09, 0.09, 0.1, 8), PALE, 0, 1.04, 0);
        addMesh(L, neck); }
    const foot = new THREE.Group(); foot.position.set(0, 1.28, 0.02); neck.add(foot);
    { const L = []; part(L, B(0.34, 0.5, 0.16), PALE, 0, 0.1, 0.0); for (let t = 0; t < 5; t++) part(L, S(0.045 + (t === 0 ? 0.015 : 0), 8, 6), SKIN2, -0.13 + t * 0.065, 0.39 - Math.abs(t - 1.5) * 0.01, 0.0);
        part(L, B(0.3, 0.025, 0.02), STITCH, 0, -0.1, 0.085);   // szew w miejscu ust
        addMesh(L, foot); }
    const eyeTex = eyeTexture('#8a2a2a'), eyeMat = new THREE.MeshBasicMaterial({ map: eyeTex, toneMapped: false }); mats.push(eyeMat);
    const eg = new THREE.SphereGeometry(0.075, 14, 10); geos.push(eg);
    const eyes = [-1, 1].map(s => { const m = new THREE.Mesh(eg, eyeMat); m.position.set(s * 0.085, 0.2, 0.085); foot.add(m); return m; });
    let phase = 0, sm = 0, sway = 0;
    return {
        group: group, foot: foot, eyes: eyes,
        // speed: poziomy (m/s). Zwraca true w chwili stąpnięcia (do dźwięku)
        update(dt, speed) {
            const d = Math.min(0.1, dt || 0.016); sm = smooth(sm, Math.max(0, speed || 0), d, 4); phase += d * (1.4 + sm * 1.3); sway += d * 1.7;
            const s = Math.sin(phase), k = Math.min(1, sm / 1.5), run = Math.min(1, sm / 4.8);
            walkers[0].rotation.x = s * 0.55 * k; walkers[1].rotation.x = -s * 0.55 * k;
            danglers[0].rotation.x = -s * 0.8 * k - 0.1; danglers[1].rotation.x = s * 0.8 * k - 0.1; danglers[0].rotation.z = 0.1 + run * 0.25; danglers[1].rotation.z = -0.1 - run * 0.25;
            torso.rotation.x = 0.1 + run * 0.35; torso.rotation.z = s * 0.06 * k; torso.position.y = ARM + 0.15 + Math.abs(Math.cos(phase)) * 0.05 * k;
            neck.rotation.z = Math.sin(sway) * 0.18 + s * 0.1 * k; neck.rotation.x = -run * 0.4 + Math.sin(sway * 0.7) * 0.06; foot.rotation.z = Math.sin(sway * 1.3) * 0.15;
            return sm > 0.3 && Math.sin(phase) > 0.97;
        },
        dispose() { for (const g of geos) g.dispose(); for (const m of mats) m.dispose(); eyeTex.dispose(); }
    };
}
