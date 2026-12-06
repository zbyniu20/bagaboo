// ==========================================
// Śnieg w salach w sezonie zimowym (1 grudnia - 6 stycznia): jedna siatka punktów wokół gracza (core/winterlogic.js). Tylko sale (kind 'hub'),
// nie w BagaBoo Games (tryb spokojny) i nie na jakości Low; wyłączany przyciskiem Snow w menu pauzy (SETTINGS.snow). Lokalne i wizualne.
// ==========================================
import * as THREE from 'three';
import { scene, camera, L } from './engine.js';
import { SETTINGS, GAMES_CALM } from './settings.js';
import { LEVEL_BY_ID } from './registry.js';
import { dailyDate } from './economy.js';
import { WINTER, isWinter, snowCount, snowStep } from './winterlogic.js';

let pts = null, pos = null, count = 0, clock = 0, dayKey = '', winter = false;
const _c = new THREE.Vector3();
function flake() {
    const c = document.createElement('canvas'); c.width = c.height = 32;
    const x = c.getContext('2d'), g = x.createRadialGradient(16, 16, 0, 16, 16, 15);
    g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.5, 'rgba(255,255,255,0.7)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = g; x.fillRect(0, 0, 32, 32);
    return new THREE.CanvasTexture(c);
}
function build(n) {
    pos = new Float32Array(n * 3); camera.getWorldPosition(_c);
    for (let i = 0; i < n; i++) { pos[i * 3] = _c.x + (Math.random() * 2 - 1) * WINTER.R; pos[i * 3 + 1] = _c.y - 1.2 + Math.random() * (WINTER.H + 1.2); pos[i * 3 + 2] = _c.z + (Math.random() * 2 - 1) * WINTER.R; }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const m = new THREE.PointsMaterial({ size: WINTER.size, map: flake(), color: 0xf4f8ff, transparent: true, opacity: WINTER.opacity, depthWrite: false, sizeAttenuation: true });
    pts = new THREE.Points(g, m); pts.frustumCulled = false; pts.renderOrder = 5; pts.name = 'snow';
    scene.add(pts); count = n;
}
export function disposeSnow() {
    if (!pts) return;
    scene.remove(pts); pts.geometry.dispose(); if (pts.material.map) pts.material.map.dispose(); pts.material.dispose();
    pts = null; pos = null; count = 0;
}
export function updateSnow(dt) {
    const day = dailyDate(); if (day !== dayKey) { dayKey = day; winter = isWinter(day); }
    const def = LEVEL_BY_ID[L.levelId], n = snowCount(SETTINGS.quality, { winter, enabled: SETTINGS.snow !== false, calm: GAMES_CALM.on, hub: !!def && def.kind === 'hub' });
    if (n === 0) { if (pts) pts.visible = false; return; }
    if (!pts || count !== n) { disposeSnow(); build(n); }
    pts.visible = true; clock += dt; camera.getWorldPosition(_c);
    for (let i = 0; i < count; i++) {
        const q = snowStep({ x: pos[i * 3], y: pos[i * 3 + 1], z: pos[i * 3 + 2] }, i, clock, dt, _c);
        pos[i * 3] = q.x; pos[i * 3 + 1] = q.y; pos[i * 3 + 2] = q.z;
    }
    pts.geometry.attributes.position.needsUpdate = true;
}
