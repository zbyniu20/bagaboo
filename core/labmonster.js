// ==========================================
// OKAZ: czerwony, kanciasty potwór z LAB (levels/biolab.js), w stylu Gorilla Tag / Minecraft.
// Kwadratowa czerwona głowa (zaokrąglony sześcian), duże czarne oczy z gniewnymi brwiami, szeroka czarna paszcza z białymi zębami,
// prostopadłościenny tułów z BIAŁYMI ŻEBRAMI i kręgosłupem, dwie ręce z pięściami (prawa uniesiona do ciosu), nogi ze stopami. Cały z prymitywów, bez plików.
// buildLabMonster() -> { group, head, update(dt, speed) -> true w chwili kroku, dispose() }; buildLabHead() -> mała głowa do jumpscare'a (createJumpscare({ head })).
// Koszt: 8 wywołań rysowania na potwora (głowa, twarz, tułów, żebra, dwie ręce, dwie nogi). dispose() zwalnia geometrie, materiały i tekstury.
// ==========================================
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const RED = 0xa00808, RED_DARK = 0x6e0505;
function canvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
function tex(c) { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; }

// Twarz (z rysunku): dwa duże czarne oczy z gniewnymi brwiami, czarna paszcza z dużymi białymi zębami
function faceTexture() {
    const c = canvas(256, 256), x = c.getContext('2d');
    x.fillStyle = '#a00808'; x.fillRect(0, 0, 256, 256);
    x.fillStyle = '#080000';
    for (const [ex, flip] of [[74, 1], [182, -1]]) {   // oczy: kwadraty o ściętych rogach
        x.beginPath(); x.moveTo(ex - 34, 66); x.lineTo(ex + 28, 66); x.lineTo(ex + 36, 76); x.lineTo(ex + 36, 120); x.lineTo(ex + 24, 134); x.lineTo(ex - 28, 134); x.lineTo(ex - 40, 122); x.lineTo(ex - 40, 78); x.closePath(); x.fill();
        x.strokeStyle = '#2a0000'; x.lineWidth = 15; x.lineCap = 'round';   // gniewna brew: opada ku środkowi twarzy
        x.beginPath(); x.moveTo(ex - flip * 44, 48); x.lineTo(ex + flip * 38, 70); x.stroke();
    }
    x.fillStyle = '#050000'; x.beginPath(); x.ellipse(128, 190, 52, 50, 0, 0, Math.PI * 2); x.fill();   // paszcza
    x.fillStyle = '#f4f0e6';
    for (const [tx, ty, w, h] of [[84, 154, 11, 30], [172, 154, 11, 30], [128, 158, 13, 13], [104, 218, 11, 30], [152, 218, 13, 13], [128, 224, 10, 10]]) { x.beginPath(); x.roundRect(tx - w / 2, ty - h / 2, w, h, 5); x.fill(); }
    return tex(c);
}
// Żebra i kręgosłup na klatce piersiowej (przezroczyste tło: reszta tułowia jest czerwona)
function ribTexture() {
    const c = canvas(128, 256), x = c.getContext('2d');
    x.strokeStyle = '#f2eee2'; x.lineCap = 'round'; x.lineJoin = 'round';
    x.lineWidth = 11; x.beginPath(); x.moveTo(64, 8); x.lineTo(64, 248); x.stroke();   // kręgosłup
    x.lineWidth = 9;
    for (let i = 0; i < 5; i++) {
        const y = 46 + i * 40, w = 50 - i * 5;
        x.beginPath(); x.moveTo(64, y); x.quadraticCurveTo(64 - w * 0.55, y - 16, 64 - w, y + 6 + i * 2); x.stroke();
        x.beginPath(); x.moveTo(64, y); x.quadraticCurveTo(64 + w * 0.55, y - 16, 64 + w, y + 6 + i * 2); x.stroke();
    }
    return tex(c);
}

export function buildLabMonster() {
    const g = new THREE.Group(), owned = { geo: [], mat: [], tex: [] };
    const G = (geo) => { owned.geo.push(geo); return geo; }, M = (m) => { owned.mat.push(m); return m; }, TX = (t) => { owned.tex.push(t); return t; };
    const red = M(new THREE.MeshStandardMaterial({ color: RED, roughness: 0.85, metalness: 0.05, emissive: 0x2a0000, emissiveIntensity: 0.5 }));
    const dark = M(new THREE.MeshStandardMaterial({ color: RED_DARK, roughness: 0.9, emissive: 0x1a0000, emissiveIntensity: 0.5 }));
    const faceTex = TX(faceTexture()), ribTex = TX(ribTexture());
    // Nogi: pivot w biodrze (y = 1.0), stopa to wystający klocek
    const legs = [];
    for (const sx of [-1, 1]) {
        const pv = new THREE.Group(); pv.position.set(sx * 0.22, 1.0, 0);
        const leg = G(mergeGeometries([new THREE.BoxGeometry(0.3, 1.0, 0.3).translate(0, -0.5, 0), new THREE.BoxGeometry(0.34, 0.12, 0.5).translate(0, -0.94, 0.1)]));
        pv.add(new THREE.Mesh(leg, dark)); g.add(pv); legs.push(pv);
    }
    // Tułów: klatka 0,8 x 1,1 x 0,45 z nakładką żeber na przedzie (+Z)
    const torso = new THREE.Mesh(G(new THREE.BoxGeometry(0.82, 1.1, 0.46)), red); torso.position.set(0, 1.55, 0); g.add(torso);
    const ribs = new THREE.Mesh(G(new THREE.PlaneGeometry(0.62, 1.0)), M(new THREE.MeshStandardMaterial({ map: ribTex, transparent: true, roughness: 0.7, emissive: 0xffffff, emissiveMap: ribTex, emissiveIntensity: 0.22, depthWrite: false })));
    ribs.position.set(0, 1.55, 0.232); ribs.renderOrder = 2; g.add(ribs);
    // Głowa: zaokrąglony sześcian 0,7 z twarzą na przodzie
    const head = new THREE.Group(); head.position.set(0, 2.5, 0); g.add(head);
    head.add(new THREE.Mesh(G(new RoundedBoxGeometry(0.7, 0.7, 0.66, 3, 0.07)), red));
    const face = new THREE.Mesh(G(new THREE.PlaneGeometry(0.66, 0.66)), M(new THREE.MeshStandardMaterial({ map: faceTex, emissiveMap: faceTex, emissive: 0xffffff, emissiveIntensity: 0.4, roughness: 0.8 })));
    face.position.set(0, 0, 0.334); head.add(face);
    // Ręce: pivot w barku (y = 2.0), pięść na końcu (scalona z ramieniem); lewa wisi, prawa jest uniesiona do ciosu
    const arms = [];
    for (const sx of [-1, 1]) {
        const pv = new THREE.Group(); pv.position.set(sx * 0.58, 2.02, 0);
        const arm = G(mergeGeometries([new THREE.BoxGeometry(0.28, 1.05, 0.28).translate(0, -0.5, 0), new THREE.BoxGeometry(0.38, 0.34, 0.38).translate(0, -1.12, 0)]));
        pv.add(new THREE.Mesh(arm, red)); g.add(pv); arms.push(pv);
    }
    g.scale.setScalar(0.95);   // wysokość ok. 2,7 m
    let ph = 0, last = 0;
    return {
        group: g, head: head,
        // speed: prędkość pozioma (m/s); zwraca true w chwili stawiania stopy (do dźwięku kroku)
        update(dt, speed) {
            const walk = Math.min(1, speed / 1.6), run = Math.max(0, Math.min(1, (speed - 2.2) / 2.2));
            ph += dt * (2.4 + speed * 1.7) * (speed > 0.05 ? 1 : 0);
            const s = Math.sin(ph), amp = walk * (0.55 + run * 0.35), t = performance.now() / 1000;
            legs[0].rotation.x = s * amp; legs[1].rotation.x = -s * amp;
            // prawa ręka uniesiona (cios), przy biegu wymachuje; lewa kołysze się przeciwnie do nóg
            arms[1].rotation.x = -2.2 + Math.sin(t * 2.0) * 0.08 + (speed > 0.05 ? -s * 0.35 * (0.4 + run) : 0); arms[1].rotation.z = -0.15;
            arms[0].rotation.x = s * (0.3 + run * 0.7) * walk + Math.sin(t * 1.5) * 0.05; arms[0].rotation.z = 0.12;
            head.rotation.z = Math.sin(t * 1.1) * 0.04 * (1 - run); head.position.y = 2.5 + Math.abs(s) * 0.04 * walk;
            torso.rotation.y = s * 0.1 * walk;
            const cyc = Math.floor(ph / Math.PI);   // krok co pół okresu
            if (cyc !== last) { last = cyc; return speed > 0.4; }
            return false;
        },
        dispose() {
            if (g.parent) g.parent.remove(g);
            for (const o of owned.geo) o.dispose(); for (const o of owned.mat) o.dispose(); for (const o of owned.tex) o.dispose();
            owned.geo.length = owned.mat.length = owned.tex.length = 0;
        }
    };
}

// Mała głowa (ok. 0,3 m, jak głowa manekina) do createJumpscare({ head, eyes: false }): ta sama twarz, rozdziawiona paszcza jest na teksturze
export function buildLabHead() {
    const g = new THREE.Group(), ft = faceTexture();
    g.add(new THREE.Mesh(new RoundedBoxGeometry(0.3, 0.3, 0.28, 3, 0.03), new THREE.MeshStandardMaterial({ color: RED, roughness: 0.85 })));
    const face = new THREE.Mesh(new THREE.PlaneGeometry(0.285, 0.285), new THREE.MeshBasicMaterial({ map: ft, toneMapped: false }));
    face.position.set(0, 0, 0.1425); g.add(face);
    g.userData.owned = true;
    return g;
}
// Zwalnia głowę z buildLabHead() (po createJumpscare materiały są podmienione na klony: zwalniamy to, co jest w drzewie)
export function disposeLabHead(head) {
    if (!head) return;
    const seen = new Set();
    head.traverse((o) => { if (o.geometry) o.geometry.dispose(); const ms = o.material ? (Array.isArray(o.material) ? o.material : [o.material]) : []; for (const m of ms) { if (m.map && !seen.has(m.map)) { seen.add(m.map); m.map.dispose(); } m.dispose(); } });
}
