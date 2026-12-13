// ==========================================
// STARMAN: miły potwór z poziomu Dream Core (levels/dreamcore.js), jego maska w sklepie (core/cosmetics.js) i wspólne narzędzia modeli tego poziomu.
// Człowiek w granatowym garniturze, białej koszuli i czerwonym krawacie, ale zamiast głowy ma złotą gwiazdę, a pośrodku gwiazdy oko (eyeTexture()).
// OKO: eyeTexture() składa teksturę 2:1 ze zdjęcia oka (core/eyephoto.js; źrenica w x = 25% szerokości, tam leży przód kuli w THREE), a do czasu jego załadowania rysuje oko zastępcze.
// Tę teksturę dostają też sufit podziemia (levels/dreamcore.js), stopa-głowa potwora (core/limbsmodel.js) i maska (core/cosmetics.js).
// buildStarman() -> { group, eye, update(dt, speed, o), setMood(angry), dispose() }. Wysokość ok. 2,6 m, przód = +Z. update: o = { wave, look: {x,y,z} (świat) }.
// Koszt: 8 wywołań rysowania (nogi, tułów, ręce, gwiazda, oko). dispose() zwalnia geometrie, materiały i teksturę oka.
// ==========================================
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { EYE_PHOTO, EYE_W, EYE_H, PUPIL } from './eyephoto.js';

export const COLORS = { suit: 0x1c2440, shirt: 0xf4f2ea, tie: 0xc81e2a, skin: 0xe8c4a0, star: 0xffcf3a, shoe: 0x101010, eyeCalm: 0xffffff, eyeAngry: 0xff4a3a };

// Tekstura oka (kula, 2:1): biała twardówka z żyłkami, tęczówka, źrenica i odblask; iris = kolor tęczówki (css). Rysowana raz, zwalnia ją dispose() modelu
export function eyeTexture(iris) {
    const W = 512, H = 256, c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d');
    x.fillStyle = '#f2efe6'; x.fillRect(0, 0, W, H);
    const cx = W * 0.25, cy = H * 0.5;
    x.strokeStyle = 'rgba(190,40,40,0.35)'; x.lineWidth = 1.5;
    for (let i = 0; i < 36; i++) { const a = i * 0.1745, r0 = 46, r1 = 92 + (i % 5) * 14; x.beginPath(); x.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0); x.quadraticCurveTo(cx + Math.cos(a + 0.2) * (r0 + r1) / 2, cy + Math.sin(a + 0.2) * (r0 + r1) / 2, cx + Math.cos(a) * r1, cy + Math.sin(a) * r1); x.stroke(); }
    const g = x.createRadialGradient(cx, cy, 6, cx, cy, 46); g.addColorStop(0, '#101010'); g.addColorStop(0.3, iris || '#d8a020'); g.addColorStop(0.85, iris || '#d8a020'); g.addColorStop(1, '#2a1a08');
    x.fillStyle = g; x.beginPath(); x.arc(cx, cy, 46, 0, 7); x.fill();
    x.fillStyle = '#000'; x.beginPath(); x.arc(cx, cy, 17, 0, 7); x.fill();
    x.fillStyle = 'rgba(255,255,255,0.85)'; x.beginPath(); x.arc(cx - 14, cy - 15, 7, 0, 7); x.fill();
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
    const img = new Image();   // zdjęcie oka (core/eyephoto.js) zastępuje rysunek po załadowaniu: źrenica ląduje na środku przodu kuli, reszta czarna jak tło zdjęcia
    img.onload = () => { const k = 0.62; x.fillStyle = '#000'; x.fillRect(0, 0, W, H); x.drawImage(img, cx - PUPIL[0] * k, cy - PUPIL[1] * k, EYE_W * k, EYE_H * k); t.needsUpdate = true; };
    img.src = EYE_PHOTO;
    return t;
}
// Pięcioramienna gwiazda w płaszczyźnie XY (czubek w górę), do wytłoczenia
export function starShape(outer, inner) {
    const s = new THREE.Shape();
    for (let i = 0; i < 10; i++) { const r = i % 2 ? inner : outer, a = Math.PI / 2 + i * Math.PI / 5, px = Math.cos(a) * r, py = Math.sin(a) * r; if (i) s.lineTo(px, py); else s.moveTo(px, py); }
    s.closePath(); return s;
}
export function starGeometry(outer, inner, depth, bevel) {
    const g = new THREE.ExtrudeGeometry(starShape(outer, inner), { depth: depth, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel * 0.8, bevelSegments: 2 });
    g.translate(0, 0, -depth / 2); return g;
}
// Dodaje bryłę z jednym kolorem do listy (nieindeksowana, bez UV: da się scalić z innymi)
export function part(list, geo, color, x, y, z, rx, ry, rz, sx, sy, sz) {
    const g = geo.index ? geo.toNonIndexed() : geo.clone(); g.deleteAttribute('uv');
    g.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(x || 0, y || 0, z || 0), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx || 0, ry || 0, rz || 0, 'YXZ')), new THREE.Vector3(sx || 1, sy || sx || 1, sz || sx || 1)));
    const c = new THREE.Color(color), n = g.attributes.position.count, col = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b; }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3)); list.push(g); geo.dispose();
}
export const smooth = (cur, target, dt, rate) => cur + (target - cur) * Math.min(1, dt * rate);
export const B = (w, h, d) => new THREE.BoxGeometry(w, h, d), S = (r, ws, hs) => new THREE.SphereGeometry(r, ws || 12, hs || 8), CYL = (r0, r1, h, s) => new THREE.CylinderGeometry(r0, r1, h, s || 10);

export function buildStarman() {
    const geos = [], mats = [], group = new THREE.Group();
    const cloth = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, metalness: 0 }); mats.push(cloth);
    const gold = new THREE.MeshStandardMaterial({ color: COLORS.star, roughness: 0.35, metalness: 0.5, emissive: 0x6a4a00, emissiveIntensity: 0.55 }); mats.push(gold);
    const addMesh = (list, mat, parent, x, y, z) => { const g = mergeGeometries(list, false); geos.push(g); const m = new THREE.Mesh(g, mat); m.position.set(x || 0, y || 0, z || 0); m.castShadow = true; parent.add(m); return m; };
    const HIP = 0.95, TOP = 0.72;
    // nogi: spodnie i buty (pivot w biodrze)
    const legs = [-1, 1].map(s => { const pv = new THREE.Group(); pv.position.set(s * 0.13, HIP, 0); group.add(pv); const L = []; part(L, B(0.17, 0.9, 0.19), COLORS.suit, 0, -0.45, 0); part(L, B(0.19, 0.1, 0.34), COLORS.shoe, 0, -0.92, 0.07); addMesh(L, cloth, pv); return pv; });
    // tułów: marynarka, koszula, krawat, klapy (pivot w biodrach)
    const torso = new THREE.Group(); torso.position.y = HIP; group.add(torso);
    { const L = []; part(L, B(0.56, 0.74, 0.3), COLORS.suit, 0, TOP / 2, 0); part(L, B(0.17, 0.56, 0.02), COLORS.shirt, 0, 0.42, 0.152);
        part(L, B(0.065, 0.07, 0.03), COLORS.tie, 0, 0.62, 0.16); part(L, B(0.085, 0.4, 0.03), COLORS.tie, 0, 0.4, 0.162); part(L, new THREE.ConeGeometry(0.06, 0.1, 4), COLORS.tie, 0, 0.17, 0.162, Math.PI, 0, 0.78);
        part(L, B(0.06, 0.4, 0.02), 0x10162a, -0.12, 0.45, 0.154, 0, 0, 0.18); part(L, B(0.06, 0.4, 0.02), 0x10162a, 0.12, 0.45, 0.154, 0, 0, -0.18); part(L, CYL(0.06, 0.07, 0.12, 8), COLORS.skin, 0, TOP + 0.05, 0);
        addMesh(L, cloth, torso); }
    // ręce: rękaw i dłoń (pivot w barku)
    const arms = [-1, 1].map(s => { const pv = new THREE.Group(); pv.position.set(s * 0.36, TOP - 0.06, 0); torso.add(pv); const L = []; part(L, B(0.13, 0.64, 0.14), COLORS.suit, 0, -0.32, 0); part(L, S(0.075, 10, 8), COLORS.skin, 0, -0.69, 0); part(L, B(0.1, 0.03, 0.1), COLORS.shirt, 0, -0.62, 0); addMesh(L, cloth, pv); return pv; });
    // głowa: złota gwiazda i oko pośrodku (pivot na szyi)
    const head = new THREE.Group(); head.position.set(0, TOP + 0.5, 0); torso.add(head);
    const sg = starGeometry(0.46, 0.2, 0.14, 0.03), star = new THREE.Mesh(sg, gold); geos.push(sg); star.castShadow = true; head.add(star);
    const eyeTex = eyeTexture('#d8a020'), eyeMat = new THREE.MeshBasicMaterial({ map: eyeTex, color: COLORS.eyeCalm, toneMapped: false }); mats.push(eyeMat);
    const eg = new THREE.SphereGeometry(0.16, 20, 14); geos.push(eg); const eye = new THREE.Mesh(eg, eyeMat); eye.position.set(0, -0.015, 0.09); head.add(eye);
    let phase = 0, sm = 0, wave = 0, anger = 0, angry = false, shake = 0; const _v = new THREE.Vector3();
    return {
        group: group, eye: eye, head: head,
        setMood(a) { angry = !!a; },
        // speed: poziomy (m/s); o.wave: macha; o.look: punkt w świecie, na który patrzy oko
        update(dt, speed, o) {
            const d = Math.min(0.1, dt || 0.016); sm = smooth(sm, Math.max(0, speed || 0), d, 5); anger = smooth(anger, angry ? 1 : 0, d, 4); wave = smooth(wave, o && o.wave && !angry ? 1 : 0, d, 5);
            phase += d * (2.2 + sm * 1.6); shake += d * (angry ? 38 : 2);
            const s = Math.sin(phase), k = Math.min(1, sm / 1.2), run = Math.min(1, sm / 3.2);
            legs[0].rotation.x = s * 0.6 * k; legs[1].rotation.x = -s * 0.6 * k;
            torso.rotation.x = run * 0.22; torso.position.y = HIP + Math.abs(Math.cos(phase)) * 0.04 * k;
            arms[0].rotation.x = -s * 0.7 * k - run * 0.5; arms[1].rotation.x = s * 0.7 * k - run * 0.5;
            arms[0].rotation.z = 0.08 + anger * 0.35; arms[1].rotation.z = -0.08 - anger * 0.35;
            if (wave > 0.01) { arms[1].rotation.x = -3.0 * wave + arms[1].rotation.x * (1 - wave); arms[1].rotation.z = -0.25 + Math.sin(shake * 3.5) * 0.35 * wave; }
            head.rotation.z = Math.sin(shake) * (angry ? 0.08 : 0.025); head.rotation.x = -run * 0.15;
            const sc = 1 + anger * 0.12; star.scale.setScalar(sc);
            eyeMat.color.setHex(angry ? COLORS.eyeAngry : COLORS.eyeCalm); gold.emissive.setHex(angry ? 0x8a1a08 : 0x6a4a00);
            if (o && o.look) { group.updateWorldMatrix(true, false); eye.getWorldPosition(_v); eye.lookAt(o.look.x, o.look.y, o.look.z); }
            return sm > 0.3 && Math.sin(phase) > 0.97;
        },
        dispose() { for (const g of geos) g.dispose(); for (const m of mats) m.dispose(); eyeTex.dispose(); }
    };
}
