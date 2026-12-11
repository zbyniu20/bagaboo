// ==========================================
// KRAMPUS: potwór z poziomu Krampus' Workshop (levels/krampus.js) i figurka w bestiariuszu. Cały z prymitywów, bez plików.
// Gładkie, ciemne ciało (elipsoidy i kapsuły zamiast pudełek), wychudzony tułów z żebrami, zakrzywione rogi, świecące czerwone oczy, rozdziawiona paszcza z ruchomą szczęką, kłami i długim językiem, łańcuchy, worek i dzwonek.
// Ręce i nogi mają stawy (bark-łokieć, biodro-kolano), a ruch jest wygładzany: prędkość, pochylenie tułowia, oddech i szczęka dochodzą do celu płynnie (bez szarpnięć).
// buildKrampus() -> { group, head, update(dt, speed) -> true w chwili kroku, dispose() }. Wysokość ok. 2,5 m, przód = +Z.
// Koszt: 11 wywołań rysowania (tułów, głowa, szczęka, oczy, cztery człony rąk, cztery człony nóg). dispose() zwalnia geometrie i materiały.
// ==========================================
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const FUR = 0x2a1a12, FUR2 = 0x3a241a, BONE = 0xd8cfb8, RED = 0x8a0808, IRON = 0x4a4a52, GOLD = 0xd8a830, SACK = 0x5a4026;
// Dodaje bryłę z jednym kolorem do listy (nieindeksowana, bez UV: da się scalić)
function part(list, geo, color, x, y, z, rx, ry, rz, sx, sy, sz) {
    const g = geo.index ? geo.toNonIndexed() : geo.clone(); g.deleteAttribute('uv');
    const m = new THREE.Matrix4().compose(new THREE.Vector3(x || 0, y || 0, z || 0), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx || 0, ry || 0, rz || 0, 'YXZ')), new THREE.Vector3(sx || 1, sy || sx || 1, sz || sx || 1));
    g.applyMatrix4(m);
    const c = new THREE.Color(color), n = g.attributes.position.count, col = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b; }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3)); list.push(g); geo.dispose();
}
const B = (w, h, d) => new THREE.BoxGeometry(w, h, d);
const S = (r, ws, hs) => new THREE.SphereGeometry(r, ws || 14, hs || 10), CAP = (r, len, seg) => new THREE.CapsuleGeometry(r, len, seg || 6, 14), K = (r, h, s) => new THREE.ConeGeometry(r, h, s || 8), T = (r, t, s) => new THREE.TorusGeometry(r, t, 6, s || 14);
const smooth = (cur, target, dt, rate) => cur + (target - cur) * Math.min(1, dt * rate);   // wygładzanie wykładnicze

export function buildKrampus() {
    const geos = [], mats = [], group = new THREE.Group();
    const furMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, metalness: 0 }); mats.push(furMat);
    const eyeMat = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false, fog: false }); mats.push(eyeMat);
    const addMesh = (list, mat, parent) => { const g = mergeGeometries(list, false); geos.push(g); const m = new THREE.Mesh(g, mat); m.castShadow = true; parent.add(m); return m; };
    // tułów: wychudzony, z grzbietem, żebrami, workiem, łańcuchami i dzwonkiem
    const body = [], torso = new THREE.Group(); torso.position.y = 1.2; group.add(torso);
    part(body, S(0.42), FUR, 0, 0.55, 0, 0, 0, 0, 0.95, 1.25, 0.7); part(body, S(0.3), FUR2, 0, 0.05, 0, 0, 0, 0, 0.95, 1, 0.8);   // klatka piersiowa i brzuch
    for (let k = 0; k < 4; k++) part(body, T(0.3 - k * 0.012, 0.014, 18), BONE, 0, 0.78 - k * 0.12, 0.1, Math.PI / 2 - 0.25, 0, 0, 1, 1, 0.55);   // żebra przebijające futro
    part(body, S(0.2), FUR, 0, 0.98, -0.28, 0, 0, 0, 1, 1.2, 0.9);   // garb
    for (let i = 0; i < 14; i++) { const a = i * 0.9, y = 0.95 - (i % 5) * 0.2; part(body, K(0.06, 0.3 + (i % 3) * 0.06, 6), i % 2 ? FUR : FUR2, Math.cos(a) * 0.36, y, Math.sin(a) * 0.26, Math.PI + Math.cos(a) * 0.3, a, 0.15); }   // kudły
    part(body, S(0.3), SACK, 0, 0.45, -0.42, 0.15, 0, 0, 1, 1.3, 0.8); part(body, S(0.16), SACK, 0, 0.98, -0.42, 0, 0, 0, 1, 0.7, 0.8);   // worek na plecach
    part(body, T(0.36, 0.03, 18), IRON, 0, 0.0, 0, Math.PI / 2, 0, 0.1); part(body, T(0.3, 0.026, 18), IRON, 0, 0.1, 0, Math.PI / 2 + 0.2, 0, -0.1);   // łańcuchy na pasie
    part(body, T(0.2, 0.022, 14), IRON, 0, 0.9, 0.03, 1.2, 0, 0); part(body, S(0.07, 12, 8), GOLD, 0, 0.74, 0.27, 0, 0, 0); part(body, K(0.02, 0.05, 6), IRON, 0, 0.68, 0.27, Math.PI, 0, 0);   // dzwonek
    addMesh(body, furMat, torso);
    // głowa: wydłużona czaszka, pysk, nozdrza, rogi (trzy zakrzywione segmenty), uszy; szczęka osobno
    const head = new THREE.Group(); head.position.set(0, 1.1, 0.06); torso.add(head);
    const hl = [];
    part(hl, S(0.24, 16, 12), FUR2, 0, 0.2, 0, 0, 0, 0, 1, 1.1, 1.05); part(hl, S(0.16, 14, 10), FUR, 0, 0.1, 0.22, 0, 0, 0, 0.95, 0.75, 1.35);   // czaszka i wydłużony pysk
    for (const sx of [-1, 1]) {
        part(hl, S(0.03, 8, 6), 0x050000, sx * 0.045, 0.14, 0.4);   // nozdrza
        part(hl, K(0.07, 0.34, 10), BONE, sx * 0.17, 0.46, -0.04, 0.35, 0, -sx * 0.4); part(hl, K(0.052, 0.3, 10), BONE, sx * 0.3, 0.68, 0.0, 0.6, 0, -sx * 0.1); part(hl, K(0.034, 0.26, 10), BONE, sx * 0.34, 0.9, 0.12, 0.95, 0, sx * 0.25);   // róg: trzy zakrzywione segmenty
        part(hl, K(0.06, 0.2, 6), FUR, sx * 0.22, 0.36, 0.0, 0.3, 0, -sx * 0.7);   // uszy
        for (let k = 0; k < 4; k++) part(hl, K(0.018, 0.075, 6), BONE, sx * (0.03 + k * 0.04), 0.05, 0.39 - k * 0.04, Math.PI, 0, 0);   // kły górne
    }
    addMesh(hl, furMat, head);
    const jawG = new THREE.Group(); jawG.position.set(0, 0.06, 0.12); head.add(jawG);
    const jl = [];
    part(jl, S(0.14, 14, 8), FUR, 0, -0.04, 0.14, 0, 0, 0, 0.9, 0.45, 1.35); part(jl, B(0.07, 0.3, 0.012), RED, 0, -0.17, 0.27, 0.12, 0, 0);   // żuchwa i długi język
    for (const sx of [-1, 1]) for (let k = 0; k < 4; k++) part(jl, K(0.018, 0.08, 6), BONE, sx * (0.03 + k * 0.04), 0.0, 0.27 - k * 0.045, 0, 0, 0);   // kły dolne
    addMesh(jl, furMat, jawG);
    const eyes = []; for (const sx of [-1, 1]) { part(eyes, S(0.045, 10, 8), 0xff2010, sx * 0.1, 0.27, 0.2, 0, 0, 0, 1.3, 0.7, 0.5); part(eyes, S(0.016, 8, 6), 0xffe0a0, sx * 0.1, 0.27, 0.225); }
    addMesh(eyes, eyeMat, head);
    // kończyny dwuczłonowe (bark-łokieć, biodro-kolano): człon górny w pivocie, dolny w pivocie potomnym
    const mkLimb = (isArm, sx) => {
        const up = new THREE.Group(), lo = new THREE.Group(), a = [], b = [], L1 = isArm ? 0.62 : 0.6, L2 = isArm ? 0.72 : 0.62, r = isArm ? 0.075 : 0.1;
        part(a, CAP(r, L1 - 2 * r), FUR, 0, -L1 / 2, 0); part(a, S(r * 1.2), FUR2, 0, 0, 0);
        part(b, CAP(r * 0.82, L2 - 2 * r), FUR, 0, -L2 / 2, 0);
        if (isArm) { part(b, T(0.075, 0.018, 12), IRON, 0, -L2 * 0.8, 0, Math.PI / 2, 0, 0); for (let k = -1; k <= 1; k++) part(b, K(0.016, 0.17, 6), BONE, k * 0.045, -L2 - 0.07, 0.03, Math.PI - 0.25, 0, 0); }   // kajdany i pazury
        else { part(b, S(0.11, 10, 8), 0x120a08, 0, -L2 - 0.02, 0.07, 0, 0, 0, 1, 0.55, 1.6); part(b, K(0.06, 0.14, 6), 0x120a08, 0, -L2 - 0.02, 0.24, Math.PI / 2, 0, 0); }   // kopyto
        lo.position.y = -L1; up.add(lo);
        addMesh(a, furMat, up); addMesh(b, furMat, lo);
        up.position.set(sx * (isArm ? 0.42 : 0.2), isArm ? 0.98 : 0.0, 0); (isArm ? torso : group).add(up);
        if (!isArm) up.position.y = 1.2 + 0.0;
        return { up, lo, L1, L2 };
    };
    const armL = mkLimb(true, -1), armR = mkLimb(true, 1), legL = mkLimb(false, -1), legR = mkLimb(false, 1);
    group.traverse(o => { if (o.isMesh) o.frustumCulled = true; });
    let phase = 0, lastSide = 0, sm = 0, lean = 0, jaw = 0.15, breath = 0;
    return {
        group, head,
        // speed: poziomy (m/s). Zwraca true w chwili kroku (do dźwięku)
        update(dt, speed) {
            const d = Math.min(0.1, dt || 0.016); sm = smooth(sm, Math.max(0, speed || 0), d, 5);   // gładka prędkość: bez skoków animacji przy zmianie trybu
            phase += d * (1.8 + sm * 1.5); breath += d * 1.7;
            const s = Math.sin(phase), c = Math.cos(phase), k = Math.min(1, sm / 1.6), run = Math.min(1, Math.max(0, (sm - 2.6) / 2));
            lean = smooth(lean, 0.08 + run * 0.34, d, 4); torso.rotation.x = lean; torso.rotation.z = s * 0.05 * k;
            const sw = 0.55 * k + 0.25 * run;
            legL.up.rotation.x = s * sw; legR.up.rotation.x = -s * sw;
            legL.lo.rotation.x = Math.max(0, -c) * 0.9 * k; legR.lo.rotation.x = Math.max(0, c) * 0.9 * k;   // kolano zgina się w fazie przenoszenia nogi
            armL.up.rotation.x = -s * sw * 0.9 - 0.1 - run * 0.4; armR.up.rotation.x = s * sw * 0.9 - 0.1 - run * 0.4;
            armL.lo.rotation.x = -0.25 - run * 0.9 - Math.max(0, s) * 0.3 * k; armR.lo.rotation.x = -0.25 - run * 0.9 - Math.max(0, -s) * 0.3 * k;
            armL.up.rotation.z = 0.12; armR.up.rotation.z = -0.12;
            torso.position.y = 1.2 + Math.abs(c) * 0.05 * k + Math.sin(breath) * 0.012 * (1 - k);
            head.rotation.y = Math.sin(phase * 0.5) * 0.12 * (sm < 0.3 ? 1.8 : 0.4); head.rotation.x = -lean * 0.8 + Math.sin(breath * 0.7) * 0.03;
            jaw = smooth(jaw, 0.12 + run * 0.5 + (1 - k) * Math.max(0, Math.sin(breath * 0.9)) * 0.12, d, 6); jawG.rotation.x = jaw;   // w pościgu szczęka otwarta, w bezruchu lekko oddycha
            const side = s > 0 ? 1 : -1, step = sm > 0.3 && side !== lastSide; lastSide = side;
            return step;
        },
        dispose() { for (const g of geos) g.dispose(); for (const m of mats) m.dispose(); }
    };
}
