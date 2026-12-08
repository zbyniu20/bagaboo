// ==========================================
// SCARY GTA: DODATKI (3D i interakcje; reguły w czystym core/gtaextras.js, zapis w core/gtastore.js, testy: tests/gtaextras.mjs).
// Kabiny Pay 'n' Spray, przebranie w kryjówkach, wspinaczki na czas (casino i wieża), 13 paczek-graffiti, manekiny w witrynach, sejf w banku z kodem z paragonu na stacji, dźwignia prądu
// przy kasynie, wspinaczkowy dźwig oraz telefon z mapą (wyjmuje się i chowa przyciskiem: VR lewa gałka, komputer klawisz P). Statyczne elementy to JEDNA scalona siatka, paczki to jedna InstancedMesh.
// Dłonie liczy hands (core/player.js); testy podstawiają własne punkty przez debugTouchProbe.
// ==========================================
import * as GG from './gtagangs.js';
import { THREE, CANNON, L, camera, addStaticBody } from './engine.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { Terminal, toast, AMBER, AMBER_DIM, GOLD, OK_COL, BAD_COL } from './terminal.js';
import { addBones, spendBones, dailyDate, SAVE } from './economy.js';
import { hands } from './player.js';
import { onDesktopKey } from './desktop.js';
import { cameraPanel, panelBg } from './levelkit.js';
import * as SFX from './audio.js';
import * as X from './gtaextras.js';
import * as C from './citylayout.js';
import { climbStep, formatTime } from './climblogic.js';
import { getGta, setGta, earnBucks } from './gtastore.js';
import * as CTm from './gtacontracts.js';
import * as SH from './gtashops.js';
import { createLazyPanels } from './gtalazy.js';

const _w = new THREE.Vector3(), _d = new THREE.Vector3();
let probe = null;
export const debugTouchProbe = (fn) => { probe = fn; };
const paint = (g, r, gr, b) => { const n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) { a[i * 3] = r; a[i * 3 + 1] = gr; a[i * 3 + 2] = b; } g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g; };
const box = (w, h, d, x, y, z, c) => paint(new THREE.BoxGeometry(w, h, d).translate(x, y, z), c[0], c[1], c[2]);
export const handPoints = () => { if (probe) return probe(); const out = []; for (const h of [hands.L, hands.R]) { if (!h) continue; h.getWorldPosition(_w); out.push([_w.x, _w.y, _w.z]); } return out; };
export const touching = (x, y, z, r) => handPoints().some(p => Math.hypot(p[0] - x, p[1] - y, p[2] - z) < r);

// o: { buildings, api }; api: { stars, seenT, clearHeat, addHeat, setSight, setPower(on), bags() -> [{id,x,z,got}], cops() -> [{x,z}], heli() -> {x,z}|null }
export function createGtaProps(o) {
    const api = o.api, B = o.buildings, root = L.root, G = { geos: [], mats: [], terms: [], spray: X.newSpray(), dis: X.newDisguise(), power: X.newPower(), climbs: {}, lock: X.newLock(), typed: '', msg: '', phoneT: 0, mans: [], tagsGot: 0, lastClimb: '' };
    const geo = (g) => { G.geos.push(g); return g; }, mat = (m) => { G.mats.push(m); return m; };
    const spots = { climb: X.climbSpots(B), tags: X.tagSpots(B), win: X.windowSpots(), power: X.powerSpot() };
    // ----- statyczna siatka: kabiny, pola startu, dzwony, podstacja, dźwig -----
    const parts = [], green = [0.2, 2, 0.5], pink = [2.2, 0.3, 1.2], steel = [0.3, 0.32, 0.36], gold = [2, 1.5, 0.3];
    for (const s of X.SPRAY.SPOTS) {
        parts.push(paint(new THREE.CylinderGeometry(X.SPRAY.R, X.SPRAY.R, 0.04, 28).translate(s.x, 0.06, s.z), green[0], green[1], green[2]));
        for (const sx of [-1.4, 1.4]) parts.push(box(0.15, 3, 0.15, s.x + sx, 1.5, s.z, steel));
        parts.push(box(3.2, 0.16, 1.4, s.x, 3.05, s.z, steel)); parts.push(box(2.6, 0.5, 0.06, s.x, 2.6, s.z + 0.7, pink));
    }
    for (const c of spots.climb) {
        parts.push(paint(new THREE.CylinderGeometry(1.1, 1.1, 0.04, 20).translate(c.pad[0], 0.06, c.pad[2]), 0.3, 1.8, 2));
        parts.push(paint(new THREE.SphereGeometry(0.28, 12, 9).translate(c.bell[0], c.bell[1], c.bell[2]), gold[0], gold[1], gold[2]));
        parts.push(box(0.06, 0.6, 0.06, c.bell[0], c.bell[1] + 0.5, c.bell[2], steel));
    }
    const ps = spots.power; parts.push(box(1.0, 1.9, 0.9, ps.x + 0.9, 0.95, ps.z, [0.22, 0.24, 0.27])); parts.push(box(0.16, 0.34, 0.16, ps.x, ps.y, ps.z, [2.2, 0.3, 0.2]));
    for (const CR of C.CRANES) { parts.push(box(CR.w, CR.h, CR.w, CR.x, CR.h / 2, CR.z, [0.9, 0.72, 0.1])); parts.push(box(14, 0.7, 0.7, CR.x + 6, CR.h + 1.2, CR.z, [0.9, 0.72, 0.1])); parts.push(box(2.4, 1.6, 1.6, CR.x - 2.2, CR.h + 0.8, CR.z, [0.35, 0.34, 0.3])); }   // wszystkie dźwigi (dawny na placu i nowe w parkach), jedna scalona siatka
    G.stat = new THREE.Mesh(geo(mergeGeometries(parts)), mat(new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }))); root.add(G.stat);
    for (const CR of C.CRANES) addStaticBody(CR.x, CR.h / 2, CR.z, new CANNON.Box(new CANNON.Vec3(CR.w / 2, CR.h / 2, CR.w / 2)), G.stat, false);   // dźwig: lita wieża, chwytna jak rusztowanie
    // ----- podpowiedzi interakcji (core/hints.js): jedno `dyn` wybiera najbliższy punkt z listy; kryjówki z kryjówkami-śmietnikami, kabiny, wspinaczki, rozdzielnia, dźwigi -----
    {
        const poi = [], one = (id, group, x, y, z, r, text) => poi.push({ id: id, group: group, x: x, y: y, z: z, r: r, pri: 3, vr: text, pc: text });
        for (const sp of X.SPRAY.SPOTS) one('gta:spray', 'gta-spray', sp.x, 1.4, sp.z, 6, "Pay 'n' Spray: stand still 2 s to clear your wanted level (costs 100 Bucks)");
        for (const c of spots.climb) one('gta:climb', 'gta-climb', c.pad[0], 1.2, c.pad[2], 6, 'Stand on the pad and climb the scaffold to the bell for a time');
        one('gta:power', 'gta-power', ps.x, ps.y, ps.z, 6, 'Touch the red lever to cut the casino power for a while');
        for (const sh of C.SAFEHOUSES) one('gta:safehouse', 'gta-safehouse', sh.x, 1.2, sh.z, 6, 'Safehouse: stand still 2.5 s to put on a disguise');
        for (const hs of C.hideSpots()) one('gta:hide', 'gta-hide', hs.x, 1.0, hs.z, 5, 'Stay still behind the dumpster to hide from the police');
        for (const CR of C.CRANES) one('gta:crane', 'gta-crane', CR.x, 1.6, CR.z, 9, 'Climb the crane with your hands, then ride the rope down');
        const hv = new THREE.Vector3();
        L.hints.push({ dyn: () => { camera.getWorldPosition(hv); let b = null, bd = 1e9; for (const q of poi) { const d = (q.x - hv.x) ** 2 + (q.z - hv.z) ** 2; if (d < q.r * q.r && d < bd) { bd = d; b = q; } } return b; } });
    }
    // ----- paczki-graffiti -----
    G.tagM = new THREE.InstancedMesh(geo(new THREE.OctahedronGeometry(0.2)), mat(new THREE.MeshBasicMaterial({ toneMapped: false })), spots.tags.length); G.tagM.frustumCulled = false; root.add(G.tagM);
    const found = getGta().found, dummy = new THREE.Object3D(), col = new THREE.Color();
    spots.tags.forEach((t, i) => { dummy.position.set(t.x, t.y, t.z); dummy.scale.setScalar(found.includes(t.id) ? 0 : 1); dummy.updateMatrix(); G.tagM.setMatrixAt(i, dummy.matrix); G.tagM.setColorAt(i, col.setHex(i % 2 ? 0xff2a9a : 0x20e0ff)); }); G.tagM.instanceMatrix.needsUpdate = true; G.tagsGot = found.length;
    // ----- manekiny w witrynach (4 siatki) -----
    const mp = [box(0.5, 0.7, 0.26, 0, 1.15, 0, [0.82, 0.8, 0.76]), paint(new THREE.SphereGeometry(0.14, 10, 8).translate(0, 1.67, 0), 0.85, 0.83, 0.8), box(0.16, 0.8, 0.16, -0.14, 0.4, 0, [0.8, 0.78, 0.74]), box(0.16, 0.8, 0.16, 0.14, 0.4, 0, [0.8, 0.78, 0.74]), box(0.12, 0.7, 0.12, -0.34, 1.12, 0, [0.8, 0.78, 0.74]), box(0.12, 0.7, 0.12, 0.34, 1.12, 0, [0.8, 0.78, 0.74])];
    const manG = geo(mergeGeometries(mp)), manMat = mat(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55 }));
    spots.win.forEach((w) => { const m = new THREE.Mesh(manG, manMat); m.position.set(w.x, 0, w.z); root.add(m); G.mans.push({ m: m, x: w.x, z: w.z, hx: w.x, hz: w.z }); });
    // ----- sejfy we WSZYSTKICH bankach i paragony na stacjach (panele leniwe: core/gtalazy.js; układ i kody: core/gtashops.js, core/gtaextras.js) -----
    const banks = SH.bankList(B), rmap = SH.receiptMap(B), gasById = {}, bankById = {}; for (const g of SH.gasList(B)) gasById[g.id] = g; for (const b of banks) bankById[b.id] = b;
    G.lazy = createLazyPanels(); G.curBank = null; G.head = { x: 0, z: 0 };
    const nearestBank = () => { const n = SH.nearestOf(banks.map(b => SH.vaultSpot(b)), G.head.x, G.head.z); return n ? n.spot.id : SH.LEGACY_BANK; };
    const press = (k, bankId) => {
        const now = performance.now() / 1000; if (now < G.lock.until) return;
        const bid = bankId || nearestBank(); if (bid !== G.curBank) { G.curBank = bid; G.typed = ''; G.msg = ''; }
        SFX.beep && SFX.beep(700 + (k.length === 1 ? +k * 40 : 0), 0.04, 0.05);
        if (k === 'CLR') G.typed = ''; else if (k === 'ENT') enter(); else if (G.typed.length < 4) G.typed += k;
        G.lazy.dirtyAll();
    };
    const enter = () => {
        const today = dailyDate(), gta = getGta(), bid = G.curBank || SH.LEGACY_BANK, res = X.gtaVaultCheck(gta, G.typed, today, bid), lk = X.lockStep(G.lock, res, performance.now() / 1000), pay = X.vaultPay(bid);
        G.lock = lk.lock; G.lazy.dirtyAll();
        if (res === 'ok') { setGta(X.claimVault(gta, today, bid)); addBones(pay.bones, 'Bank vault'); earnBucks(pay.bucks); api.addHeat(pay.heat); G.msg = 'OPEN! +' + pay.bones; toast('The bank vault opens: +' + pay.bones + ' Bagabucks. The alarm is ringing!', '#ffd27a'); SFX.bell && SFX.bell(); G.vaultOpened = (G.vaultOpened || 0) + 1; G.vaultLast = bid; }
        else if (res === 'done') G.msg = 'Already emptied today.';
        else if (res === 'limit') G.msg = 'No more vaults today.';
        else { G.msg = lk.locked ? 'Too many tries. Alarm!' : 'Wrong code.'; if (lk.locked) api.addHeat(X.GVAULT.HEAT); SFX.beep && SFX.beep(150, 0.06, 0.3); }
        G.typed = '';
    };
    G.press = press; G.lazyNow = (x, z) => G.lazy.update(0, x, z, true);
    for (const b of banks) {
        const gb = gasById[rmap[b.id]], hint = gb ? SH.directionText(SH.centerOf(b), SH.centerOf(gb)) : '', sp = SH.vaultSpot(b);
        G.lazy.add({ key: 'vault:' + b.id, x: sp.x, z: sp.z, make: () => {
            const t = new Terminal((t) => {
                const gta = getGta(), today = dailyDate(), done = X.vaultDone(gta, today, b.id), locked = performance.now() / 1000 < G.lock.until, mine = G.curBank === b.id, typed = mine ? G.typed : '';
                t.background(); t.header('BANK VAULT', done ? 'EMPTY TODAY' : '', done ? OK_COL : AMBER_DIM);
                t.text((typed + '----').slice(0, 4).split('').join(' '), 240, 118, 64, locked ? BAD_COL : GOLD, 'center', true);
                t.text(locked ? 'LOCKED' : ((mine && G.msg) || (done ? 'Come back tomorrow.' : 'Fuel receipt: ' + (hint || 'a gas station'))), 240, 168, 22, locked ? BAD_COL : AMBER, 'center');
                ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'CLR', '0', 'ENT'].forEach((k, i) => t.btn('k' + k, 40 + (i % 3) * 140, 200 + Math.floor(i / 3) * 90, 120, 78, k, () => press(k, b.id), { size: 34, tone: k === 'ENT' ? 'ok' : (k === 'CLR' ? 'bad' : undefined) }));
                t.scanlines();
            }, 480, 600);
            const scr = t.createMesh(1.0, 1.25); scr.position.set(sp.x, sp.y, sp.z); scr.rotation.y = sp.rot; t.dirty = true; return t;
        } });
    }
    for (const gid of new Set(Object.values(rmap))) {
        const g = gasById[gid], bid = Object.keys(rmap).find(k => rmap[k] === gid), sp = SH.receiptSpot(g);
        G.lazy.add({ key: 'receipt:' + gid, x: sp.x, z: sp.z, make: () => {
            const t = new Terminal((t) => { const code = X.gtaCode(dailyDate(), bid); t.background(); t.header('FUEL RECEIPT', dailyDate(), AMBER_DIM); t.text('TOTAL', 240, 150, 30, AMBER, 'center'); t.text(code, 240, 260, 110, GOLD, 'center', true); t.text('No. ' + code + '  THANK YOU', 240, 360, 20, AMBER_DIM, 'center'); t.scanlines(); }, 480, 420);
            const scr = t.createMesh(0.9, 0.79); scr.position.set(sp.x, sp.y, sp.z); scr.rotation.y = sp.rot; t.dirty = true; return t;
        } });
    }
    // ----- telefon (mapa) -----
    G.phone = cameraPanel(X.PHONE.SIZE, X.PHONE.SIZE, 0.34, 0.34, -0.14, -0.55, 992); G.phone.mesh.visible = false;
    // Telefon wyjmuje się i chowa przyciskiem: VR lewa gałka (pauza zostaje na Y, B i prawej gałce, patrz pause.js), komputer klawisz P
    G.phoneOn = false; G.phoneT = 0;
    G.togglePhone = () => { G.phoneOn = !G.phoneOn; G.phoneT = 0; SFX.beep(G.phoneOn ? 880 : 520, 0.06, 0.05); };
    L.onPhoneBtn = G.togglePhone;
    onDesktopKey('KeyP', () => { if (L.onPhoneBtn === G.togglePhone) G.togglePhone(); });
    function drawPhone(c) {
        const x = G.phone.ctx, S = X.PHONE.SIZE; panelBg(G.phone, 'rgba(8,10,18,0.9)', '#20e0ff');
        if (api.gangs) for (const t of GG.blockTints()) { const a = X.mapXY(t.x0, t.z0), z = X.mapXY(t.x1, t.z1); x.fillStyle = GG.tintRgba(t.gang, 0.2); x.fillRect(a[0], a[1], z[0] - a[0], z[1] - a[1]); }   // terytoria gangów: kolorowa tinta kwartałów
        for (const b of B) { const a = X.mapXY(b.x0, b.z0), z = X.mapXY(b.x1, b.z1); x.fillStyle = b.name ? '#4a5368' : '#262c3a'; x.fillRect(a[0], a[1], z[0] - a[0], z[1] - a[1]); }
        if (api.gangs) { const gi = api.gangs(); if (gi) { x.textAlign = 'left'; x.font = 'bold 14px monospace'; x.fillStyle = gi.gang !== GG.NEUTRAL && GG.gangById(gi.gang) ? GG.gangById(gi.gang).color : '#8a93a6'; x.fillText(GG.phoneLine(gi.gang, gi.rep), 14, 94); } }
        const dot = (px, pz, col, r, ch) => { const p = X.mapXY(px, pz); x.fillStyle = col; x.beginPath(); x.arc(p[0], p[1], r, 0, 7); x.fill(); if (ch) { x.fillStyle = '#000'; x.font = 'bold 12px monospace'; x.textAlign = 'center'; x.fillText(ch, p[0], p[1] + 4); } };
        for (const s of C.SAFEHOUSES) dot(s.x, s.z, '#4a9aff', 6, 'S');
        for (const s of X.SPRAY.SPOTS) dot(s.x, s.z, '#40ff80', 6, 'P');
        dot(spots.power.x, spots.power.z, '#ffe040', 5, '!');
        for (const cr of C.CRANES) dot(cr.x, cr.z, '#ffb020', 6, 'C');
        if (api.stations) for (const st of api.stations()) dot(st.x, st.z, '#ff8a30', 6, 'F');   // stacje benzynowe (tankowanie, core/gtafuel.js)
        for (const b of api.bags()) if (!b.got) dot(b.x, b.z, '#ffd060', 7, '$');
        if (api.vehicles) for (const v of api.vehicles()) dot(v.x, v.z, '#7ad0ff', 6, 'V');
        const deal = api.deal && api.deal();   // cele najbliższego niezaliczonego zlecenia: dwa jasne pierścienie na mapie i skrót zlecenia
        if (deal) {
            const tg = CTm.contractTargets(deal.id, { climbs: spots.climb.map(q => ({ x: q.pad[0], z: q.pad[2] })).concat(C.CRANES.map(cr => ({ x: cr.x, z: cr.z }))), pickups: api.pickups ? api.pickups() : [], bags: api.bags() });
            x.strokeStyle = '#00ffd0'; x.lineWidth = 2; for (const t of tg) { const p = X.mapXY(t.x, t.z); x.beginPath(); x.arc(p[0], p[1], 12, 0, 7); x.stroke(); x.beginPath(); x.arc(p[0], p[1], 17, 0, 7); x.stroke(); }
            x.textAlign = 'left'; x.fillStyle = '#00ffd0'; x.font = '13px monospace'; x.fillText('DEAL: ' + deal.text.slice(0, 54), 14, 74);
        }
        const ms = api.mission && api.mission();   // aktywna misja fabularna: pomarańczowe pierścienie na celu i dwie linie opisu (tytuł i krok)
        if (ms) {
            x.strokeStyle = '#ff9a30'; x.lineWidth = 3; for (const t of ms.points) { const p = X.mapXY(t.x, t.z); x.beginPath(); x.arc(p[0], p[1], 10, 0, 7); x.stroke(); x.beginPath(); x.arc(p[0], p[1], 16, 0, 7); x.stroke(); }
            x.textAlign = 'left'; x.fillStyle = '#ff9a30'; x.font = 'bold 13px monospace'; x.fillText('MISSION ' + (ms.n + 1) + '/' + ms.total + ': ' + ms.title.toUpperCase() + ' (' + ms.step + '/' + ms.steps + ')', 14, 44); x.font = '13px monospace'; x.fillText(ms.text.slice(0, 54), 14, 59);
        }
        const me = c;
        const jb = api.job && api.job(); if (jb) { for (const q of (api.jobCars ? api.jobCars() : [])) dot(q.x, q.z, '#ffd040', 5, 'J'); const pj = X.mapXY(jb.t.x, jb.t.z); x.strokeStyle = jb.ph === 'pickup' ? '#ffd040' : '#40ff90'; x.lineWidth = 3; x.beginPath(); x.arc(pj[0], pj[1], 11, 0, 7); x.stroke(); x.beginPath(); x.arc(pj[0], pj[1], 16, 0, 7); x.stroke(); x.textAlign = 'left'; x.fillStyle = '#ffd27a'; x.font = '13px monospace'; x.fillText('JOB: ' + jb.text.slice(0, 52), 14, 94); }   // praca dorywcza (core/gtajobs.js)
        const sc = api.search && api.search(); if (sc) { const p0 = X.mapXY(sc.x, sc.z), p1 = X.mapXY(sc.x + sc.r, sc.z); x.fillStyle = 'rgba(255,200,40,0.14)'; x.strokeStyle = '#ffd040'; x.lineWidth = 2; x.beginPath(); x.arc(p0[0], p0[1], Math.abs(p1[0] - p0[0]), 0, 7); x.fill(); x.stroke(); }   // okrąg poszukiwań (core/gtasearch.js)
        for (const q of api.cops()) if (Math.hypot(q.x - me.x, q.z - me.z) < 45) dot(q.x, q.z, '#ff3a3a', 4);
        const h = api.heli(); if (h) dot(h.x, h.z, '#ff3a3a', 8, 'H');
        const pp = X.mapXY(me.x, me.z); x.save(); x.translate(pp[0], pp[1]); x.rotate(Math.PI - me.yaw); x.fillStyle = '#ffffff'; x.beginPath(); x.moveTo(0, -11); x.lineTo(7, 8); x.lineTo(-7, 8); x.closePath(); x.fill(); x.restore();
        const dh = X.dailyHeist(dailyDate()), g = getGta();
        x.textAlign = 'left'; x.fillStyle = '#ffd27a'; x.font = 'bold 18px monospace'; x.fillText('DAILY: ' + dh.target.toUpperCase() + ' under ' + formatTime(dh.par) + (g.daily.date === dailyDate() ? '  (best ' + formatTime(g.daily.best) + ')' : ''), 14, 24);
        x.fillStyle = '#9ad0ff'; x.font = '15px monospace'; x.fillText('TAGS ' + G.tagsGot + '/' + spots.tags.length + '  CLIMB casino ' + (g.climbBest.casino ? formatTime(g.climbBest.casino) : '--') + ' radio ' + (g.climbBest.radio ? formatTime(g.climbBest.radio) : '--'), 14, S - 14);
        const ei = api.eggs && api.eggs(); if (ei) {   // licznik jajek i podpowiedź do następnego (zawinięta na dwie linie nad linią TAGS)
            x.fillStyle = '#ffb0b0'; x.font = '14px monospace'; x.fillText(ei.line, 14, S - 34);
            if (ei.hint) { const cut = ei.hint.length <= 56 ? ei.hint.length : (ei.hint.lastIndexOf(' ', 56) > 0 ? ei.hint.lastIndexOf(' ', 56) : 56); x.fillStyle = '#d8a0a0'; x.fillText(ei.hint.slice(0, cut), 14, S - 66); if (ei.hint.length > cut) x.fillText(ei.hint.slice(cut + 1), 14, S - 50); }
        }
        const mm = api.msg && api.msg(); if (mm) {   // wiadomość "jesteś blisko": ramka nad podpowiedzią, do trzech linii po 54 znaki
            const ls = []; let rest = String(mm); while (rest.length && ls.length < 3) { let cut = rest.length <= 54 ? rest.length : (rest.lastIndexOf(' ', 54) > 0 ? rest.lastIndexOf(' ', 54) : 54); ls.push(rest.slice(0, cut)); rest = rest.slice(cut).trim(); }
            x.fillStyle = 'rgba(40,24,6,0.9)'; x.fillRect(8, S - 142 - (3 - ls.length) * 0, S - 16, 18 + ls.length * 17); x.strokeStyle = '#ffd27a'; x.lineWidth = 1; x.strokeRect(8, S - 142, S - 16, 18 + ls.length * 17);
            x.fillStyle = '#ffd27a'; x.font = 'bold 13px monospace'; x.fillText('MESSAGE', 14, S - 128); x.font = '14px monospace'; ls.forEach((l, i) => x.fillText(l, 14, S - 111 + i * 17));
        }
        const run = Object.keys(G.climbs).find(k => G.climbs[k].st.ph === 'run'); if (run) { x.fillStyle = '#7fff90'; x.font = 'bold 22px monospace'; x.fillText('CLIMB ' + run + ': ' + formatTime(G.climbs[run].st.t), 14, 52); }
        G.phone.update();
    }
    for (const c of spots.climb) G.climbs[c.id] = { st: { ph: 'idle', t: 0, last: 0, shown: 0 }, spot: c };
    // ----- aktualizacja: c = { x, y, z, speed, yaw, pitchDown, now } -----
    G.update = (dt, c) => {
        G.head.x = c.x; G.head.z = c.z; G.lazy.update(dt, c.x, c.z);
        // lakiernia
        const near = X.SPRAY.SPOTS.some(s => Math.hypot(c.x - s.x, c.z - s.z) < X.SPRAY.R) && c.y < 3.2, stars = api.stars();
        let r = X.sprayStep(G.spray, dt, { near: near, speed: c.speed, seenT: api.seenT(), stars: stars, wallet: SAVE.wallet }); G.spray = r.st;
        if (r.event === 'paid') { if (spendBones(X.SPRAY.COST, 'Pay n Spray')) { api.clearHeat(); const g = getGta(); setGta(Object.assign({}, g, { sprayed: g.sprayed + 1 })); toast('New paint job: the cops lost track of you.', '#7fff90'); SFX.bell && SFX.bell(); } else G.spray.done--; }
        else if (r.event === 'poor') toast('Pay n Spray costs ' + X.SPRAY.COST + ' Bagabucks.', '#ff9a6a');
        else if (r.event === 'seen') toast('Too hot: the cops saw you a moment ago.', '#ff9a6a');
        else if (r.event === 'cooldown') toast('The booth is busy. Try again soon.', '#9ad0ff');
        else if (r.event === 'clean') toast('You are not wanted. Save your money.', '#9ad0ff');
        // przebranie
        const nearSafe = C.SAFEHOUSES.some(s => Math.hypot(c.x - s.x, c.z - s.z) < X.DISGUISE.R) && c.y < 3.2;
        const dr = X.disguiseStep(G.dis, dt, { near: nearSafe, speed: c.speed }); G.dis = dr.st; if (dr.event === 'on') toast('Disguised for 60 s: cops see you less.', '#9ad0ff'); api.setSight(X.sightMul(G.dis));
        // wspinaczki
        for (const k of Object.keys(G.climbs)) {
            const cl = G.climbs[k], sp = cl.spot, startT = Math.hypot(c.x - sp.pad[0], c.z - sp.pad[2]) < 1.2 && c.y < 2.4, endT = touching(sp.bell[0], sp.bell[1], sp.bell[2], 0.6), best = getGta().climbBest[k];
            const cr = climbStep(cl.st, startT, endT, dt, best); cl.st = cr.st;
            if (cr.event === 'start') toast('Climb ' + k + ': GO!', '#7fff90');
            else if (cr.event === 'record' || cr.event === 'finish') { const g = getGta(); if (cr.event === 'record') setGta(Object.assign({}, g, { climbBest: Object.assign({}, g.climbBest, { [k]: cl.st.last }) })); toast('Climb ' + k + ': ' + formatTime(cl.st.last) + (cr.event === 'record' ? ' NEW BEST' : ''), cr.event === 'record' ? '#ffd27a' : '#9ad0ff'); G.lastClimb = k + ':' + cr.event; SFX.bell && SFX.bell(); }
        }
        // paczki
        spots.tags.forEach((t, i) => {
            if (G.tagM.userData.gone && G.tagM.userData.gone[i]) return;
            if (!touching(t.x, t.y, t.z, X.TAG.TOUCH)) return;
            const res = X.findTag(getGta(), t.id); if (!res.isNew) return;
            setGta(res.gta); addBones(res.bones, 'Neon tag ' + res.gta.found.length + '/' + spots.tags.length); G.tagsGot = res.gta.found.length; SFX.bell && SFX.bell();
            dummy.position.set(t.x, t.y, t.z); dummy.scale.setScalar(0); dummy.updateMatrix(); G.tagM.setMatrixAt(i, dummy.matrix); G.tagM.instanceMatrix.needsUpdate = true;
        });
        // dźwignia prądu
        const pw = X.powerStep(G.power, dt, touching(spots.power.x, spots.power.y, spots.power.z, X.POWER.R)); G.power = pw.st;
        if (pw.event === 'cut') { toast('Power cut at the casino! Dark for 45 s.', '#ffe040'); SFX.beep && SFX.beep(120, 0.08, 0.5); } else if (pw.event === 'back') toast('The casino power is back.', '#9ad0ff');
        api.setPower(G.power.left > 0);
        // manekiny w witrynach: tylko gdy na nie nie patrzysz
        camera.getWorldDirection(_d);
        for (const m of G.mans) {
            const near2 = Math.hypot(m.m.position.x - c.x, m.m.position.z - c.z) < 70; m.m.visible = near2; if (!near2) continue;
            const w = X.wmanStep({ x: m.m.position.x, z: m.m.position.z }, dt, { x: c.x, z: c.z }, { fx: _d.x, fz: _d.z });
            if (w.moved) { m.m.position.x = w.x; m.m.position.z = w.z; m.m.rotation.y = Math.atan2(c.x - w.x, c.z - w.z); G.moved = (G.moved || 0) + 1; }
        }
        // telefon: widoczny po wyjęciu przyciskiem (G.phoneOn), niezależnie od kierunku patrzenia
        const vis = G.phoneOn; G.phone.mesh.visible = vis; G.phoneT -= dt;
        if (vis && G.phoneT <= 0) { G.phoneT = 0.25; drawPhone(c); }
    };
    G.dispose = () => {
        if (L.onPhoneBtn === G.togglePhone) L.onPhoneBtn = null;
        G.lazy.dispose();
        G.phone.dispose(); G.stat.removeFromParent(); G.tagM.removeFromParent(); G.tagM.dispose(); for (const m of G.mans) m.m.removeFromParent();
        for (const g of G.geos) g.dispose(); for (const m of G.mats) m.dispose();
    };
    G.debug = () => ({ sprayDone: G.spray.done, dis: G.dis.left, power: G.power.left, tags: G.tagsGot, climb: G.lastClimb, run: Object.keys(G.climbs).filter(k => G.climbs[k].st.ph === 'run'), vault: getGta().vault, vaults: getGta().vaults, lazy: G.lazy.active(), vaultLast: G.vaultLast || null, curBank: G.curBank, vaultOpened: G.vaultOpened || 0, moved: G.moved || 0, phone: G.phone.mesh.visible, typed: G.typed, mans: G.mans.map(m => [+m.m.position.x.toFixed(1), +m.m.position.z.toFixed(1)]), spots: { tags: spots.tags, climb: spots.climb, win: spots.win, power: spots.power } });
    return G;
}
