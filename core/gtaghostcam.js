// ==========================================
// SCARY GTA: KAMERA DUCHÓW (3D i dźwięk; reguły w czystym core/gtaghostlogic.js, zapis i wypłata w core/gtastore.js photoGhost, ekran w aplikacji Ghost Cam core/gtaphone.js).
// Duchy są niewidzialne. Przy otwartej aplikacji miernik EMF trzeszczy tym częściej, im bliżej ducha, a z bardzo bliska (poziom 4-5) widać lekkie migotanie postaci.
// Zdjęcie (przycisk SNAP) celuje tam, gdzie patrzy gracz (kamera, w VR głowa): trafiony duch pojawia się na 1,8 s, krzyczy i ulatuje w górę, a gracz dostaje Bucks.
// Jedna siatka ducha (scalona, kolory wierzchołków), widoczna tylko przy migotaniu albo pokazie: najwyżej +1 wywołanie rysowania.
// ==========================================
import { THREE, scene, camera } from './engine.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { toast, GOLD } from './terminal.js';
import * as SFX from './audio.js';
import * as GH from './gtaghostlogic.js';
import { gtaGhosts, photoGhost } from './gtastore.js';
import { dailyDate } from './economy.js';

const _p = new THREE.Vector3(), _d = new THREE.Vector3();
const SHOW_T = 1.8;
const paint = (g, c) => { const n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) a.set(c, i * 3); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g; };

function ghostMesh() {
    const pale = [0.85, 1, 0.95], dark = [0.02, 0.04, 0.05];
    const parts = [
        paint(new THREE.SphereGeometry(0.3, 14, 10).translate(0, 1.72, 0), pale),
        paint(new THREE.CylinderGeometry(0.3, 0.55, 1.4, 14, 1, true).translate(0, 0.98, 0), pale),
        paint(new THREE.SphereGeometry(0.06, 8, 6).translate(-0.1, 1.76, -0.27), dark),
        paint(new THREE.SphereGeometry(0.06, 8, 6).translate(0.1, 1.76, -0.27), dark),
        paint(new THREE.SphereGeometry(0.08, 8, 6).scale(1, 1.5, 0.6).translate(0, 1.56, -0.27), dark)
    ];
    const g = mergeGeometries(parts.map(q => q.toNonIndexed())); parts.forEach(q => q.dispose());
    const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide }));
    m.visible = false; m.renderOrder = 5; return m;
}

export function createGhostCam() {
    const C = { day: '', spots: [], near: null, level: 0, beepT: 0, show: null, flash: 0, mesh: null, snaps: 0, hits: 0, t: 0 };
    const today = () => { const d = dailyDate(); if (d !== C.day) { C.day = d; C.spots = GH.ghostSpots(d); } return d; };
    const got = () => GH.gotToday(gtaGhosts(), today());
    const ensure = () => { if (!C.mesh) { C.mesh = ghostMesh(); scene.add(C.mesh); } return C.mesh; };
    const place = (x, z, y) => { const m = ensure(); camera.getWorldPosition(_p); m.position.set(x, y, z); m.rotation.set(0, Math.atan2(_p.x - x, _p.z - z) + Math.PI, 0); };

    // Co klatkę (także przy schowanym telefonie, żeby dokończyć pokaz): x, z gracza; open = aplikacja Ghost Cam na ekranie
    C.update = (dt, x, z, open) => {
        today(); C.t += dt; C.flash = Math.max(0, C.flash - dt);
        C.near = GH.nearest(C.spots, got(), x, z); C.level = C.near ? GH.emfLevel(C.near.d) : 0;
        if (open && C.level > 0) { C.beepT -= dt; if (C.beepT <= 0) { C.beepT = [0, 1.4, 0.9, 0.55, 0.3, 0.14][C.level]; SFX.beep(500 + C.level * 160, 0.03 + C.level * 0.012, 0.04); if (C.level >= 4) SFX.crackle(); } }
        if (C.show) {
            const s = C.show; s.t += dt; const k = s.t / SHOW_T; place(s.x, s.z, 0.6 + k * 1.6);   // nad telefonem w widoku z komputera
            C.mesh.material.opacity = 0.9 * (1 - k * k * k); C.mesh.visible = true;
            if (s.t >= SHOW_T) { C.show = null; C.mesh.visible = false; }
        } else if (open && C.near && C.level >= 4) {
            const s = C.spots[C.near.id]; place(s.x, s.z, 0.05 * Math.sin(C.t * 2));
            C.mesh.material.opacity = (C.level >= 5 ? 0.14 : 0.06) * (0.6 + 0.4 * Math.sin(C.t * 9)); C.mesh.visible = true;
        } else if (C.mesh) C.mesh.visible = false;
    };

    // Zdjęcie: kierunek patrzenia kamery (w VR głowy); trafienie zapisuje i płaci photoGhost
    C.snap = () => {
        const iso = today(); camera.getWorldPosition(_p); camera.getWorldDirection(_d); C.snaps++; C.flash = 0.18;
        SFX.beep(2400, 0.06, 0.03);
        const r = photoGhost(C.spots, _p.x, _p.z, { x: _d.x, z: _d.z }, iso);
        if (r.hit < 0) { toast(C.level >= 3 ? 'Nothing on the photo. Look straight at the signal, closer.' : 'Nothing on the photo.'); return r; }
        const s = C.spots[r.hit]; C.hits++; C.show = { x: s.x, z: s.z, t: 0 };
        SFX.scream({ x: s.x, y: 1.6, z: s.z });
        toast('Ghost captured! +' + r.bucks + ' Bucks' + (r.all ? ' (all ' + GH.GHOST.COUNT + ' today!)' : ''), GOLD);
        return r;
    };

    // Dla ekranu telefonu i testów
    C.info = () => { const g = got(); return { level: C.level, dir: C.near ? GH.heading(C.near.dx, C.near.dz) : '', far: C.near ? C.near.d : 0, got: g.length, count: C.spots.length, total: gtaGhosts().total, flash: C.flash > 0, done: C.spots.length > 0 && g.length >= C.spots.length }; };
    C.debug = () => Object.assign(C.info(), { spots: C.spots.map(s => ({ id: s.id, x: s.x, z: s.z })), snaps: C.snaps, hits: C.hits, visible: !!(C.mesh && C.mesh.visible), showing: !!C.show });
    C.dispose = () => { if (C.mesh) { scene.remove(C.mesh); C.mesh.geometry.dispose(); C.mesh.material.dispose(); C.mesh = null; } };
    return C;
}
