// ==========================================
// SCARY GTA: TELEFON Z APLIKACJAMI (3D i rysowanie; reguły w czystym core/gtaphonelogic.js, testy: tests/logic.mjs "telefon" i tests/phone.mjs).
// To klikalny Terminal (laser kontrolera albo celownik na komputerze), więc działa tak samo jak inne ekrany. W VR leży nad lewą dłonią i klika się go prawym laserem
// (kliknięcie w telefon NIE strzela: clickPointer idzie przed spustem broni), na komputerze wisi w dolnej części widoku. Wyjmuje się go i chowa przyciskiem
// (VR lewa gałka, komputer P). Aplikacje: Map (dawny ekran telefonu), Missions, Contacts (kontakty i dzwoniąca osoba), Messages (skrzynka), Stats, Ghost Cam (miernik EMF i zdjęcia niewidzialnych duchów, core/gtaghostcam.js).
// Zamknięty telefon NIE zostaje w liście terminali (inaczej niewidoczny ekran połykałby kliknięcia i strzały).
// ==========================================
import { THREE, scene, camera, renderer } from './engine.js';
import { Terminal, terminals } from './terminal.js';
import { panelBg } from './levelkit.js';
import { hands } from './player.js';
import { onDesktopKey } from './desktop.js';
import * as SFX from './audio.js';
import * as GG from './gtagangs.js';
import * as X from './gtaextras.js';
import * as C from './citylayout.js';
import * as CTm from './gtacontracts.js';
import * as PL from './gtaphonelogic.js';
import { createGhostCam } from './gtaghostcam.js';
import { GHOST } from './gtaghostlogic.js';
import { getGta } from './gtastore.js';
import { dailyDate, SAVE } from './economy.js';
import { formatTime } from './climblogic.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const _p = new THREE.Vector3(), _d = new THREE.Vector3(), _h = new THREE.Vector3();
const W = PL.PH.W, TOP = PL.PH.TOP, CONTENT = PL.PH.CONTENT, NAVY = TOP + CONTENT;
const CYAN = '#20e0ff', DIM = '#6a7a90', LIST_APPS = ['missions', 'contacts', 'messages'];

// o: { api, buildings, spots, G } (G: licznik paczek tagsGot i wspinaczki climbs z core/gtaprops.js)
export function createPhone(o) {
    const api = o.api, B = o.buildings, spots = o.spots, G = o.G;
    const P = { st: PL.newPhone(), inbox: PL.newInbox(), seen: 0, shown: 0, max: 0, t: 0, pos: { x: 0, z: 0, yaw: 0 }, open: false, term: null, mesh: null, tick: 0, gc: createGhostCam() };

    // ----- przyciski: rysowane we współrzędnych treści (y od 0), rejestrowane w pikselach płótna -----
    const set = (st) => { if (st.app === 'messages' && P.st.app !== 'messages') P.shown = P.seen; P.st = st; if (st.app === 'messages') P.seen = PL.newestId(P.inbox); if (P.term) P.term.dirty = true; };
    const act = (fn) => () => { SFX.beep(700, 0.04, 0.04); fn(); };
    function tile(t, id, x, y, w, h, fn, col, fill) {
        const c = t.ctx, hov = t.hover.has(id); t.rrect(x, y, w, h, 18);
        c.fillStyle = hov ? col : (fill || '#141c2c'); c.fill(); c.lineWidth = hov ? 5 : 2; c.strokeStyle = col; c.stroke();
        t.buttons.push({ id: id, x: x, y: y + TOP, w: w, h: h, action: act(fn) });
        return hov;
    }
    function label(t, txt, x, y, size, col, align, bold) { t.text(txt, x, y, size, col, align || 'left', bold); }

    // ----- aplikacja Map: dawny ekran telefonu (mapa miasta, kropki, zlecenia, misja, wiadomość "jesteś blisko") -----
    function drawMap(t) {
        const x = t.ctx, S = X.PHONE.SIZE, me = P.pos; x.fillStyle = '#0a0e18'; x.fillRect(0, 0, W, CONTENT);
        if (api.gangs) for (const q of GG.blockTints()) { const a = X.mapXY(q.x0, q.z0), z = X.mapXY(q.x1, q.z1); x.fillStyle = GG.tintRgba(q.gang, 0.2); x.fillRect(a[0], a[1], z[0] - a[0], z[1] - a[1]); }
        for (const b of B) { const a = X.mapXY(b.x0, b.z0), z = X.mapXY(b.x1, b.z1); x.fillStyle = b.name ? '#4a5368' : '#262c3a'; x.fillRect(a[0], a[1], z[0] - a[0], z[1] - a[1]); }
        x.textAlign = 'left'; x.textBaseline = 'alphabetic';
        if (api.gangs) { const gi = api.gangs(); if (gi) { const gd = gi.gang !== GG.NEUTRAL && GG.gangById(gi.gang); x.font = 'bold 14px monospace'; x.fillStyle = gd ? gd.color : '#8a93a6'; x.fillText(GG.phoneLine(gi.gang, gi.rep), 14, 94); } }
        const dot = (px, pz, col, r, ch) => { const p = X.mapXY(px, pz); x.fillStyle = col; x.beginPath(); x.arc(p[0], p[1], r, 0, 7); x.fill(); if (ch) { x.fillStyle = '#000'; x.font = 'bold 12px monospace'; x.textAlign = 'center'; x.fillText(ch, p[0], p[1] + 4); } };
        for (const s of C.SAFEHOUSES) dot(s.x, s.z, '#4a9aff', 6, 'S');
        for (const s of X.SPRAY.SPOTS) dot(s.x, s.z, '#40ff80', 6, 'P');
        dot(spots.power.x, spots.power.z, '#ffe040', 5, '!');
        for (const cr of C.CRANES) dot(cr.x, cr.z, '#ffb020', 6, 'C');
        if (api.stations) for (const st of api.stations()) dot(st.x, st.z, '#ff8a30', 6, 'F');
        for (const b of api.bags()) if (!b.got) dot(b.x, b.z, '#ffd060', 7, '$');
        if (api.vehicles) for (const v of api.vehicles()) dot(v.x, v.z, '#7ad0ff', 6, 'V');
        const deal = api.deal && api.deal();
        if (deal) {
            const tg = CTm.contractTargets(deal.id, { climbs: spots.climb.map(q => ({ x: q.pad[0], z: q.pad[2] })).concat(C.CRANES.map(cr => ({ x: cr.x, z: cr.z }))), pickups: api.pickups ? api.pickups() : [], bags: api.bags() });
            x.strokeStyle = '#00ffd0'; x.lineWidth = 2; for (const q of tg) { const p = X.mapXY(q.x, q.z); x.beginPath(); x.arc(p[0], p[1], 12, 0, 7); x.stroke(); x.beginPath(); x.arc(p[0], p[1], 17, 0, 7); x.stroke(); }
            x.textAlign = 'left'; x.fillStyle = '#00ffd0'; x.font = '13px monospace'; x.fillText('DEAL: ' + deal.text.slice(0, 54), 14, 74);
        }
        const ms = api.mission && api.mission();
        if (ms) {
            x.strokeStyle = '#ff9a30'; x.lineWidth = 3; for (const q of ms.points) { const p = X.mapXY(q.x, q.z); x.beginPath(); x.arc(p[0], p[1], 10, 0, 7); x.stroke(); x.beginPath(); x.arc(p[0], p[1], 16, 0, 7); x.stroke(); }
            x.textAlign = 'left'; x.fillStyle = '#ff9a30'; x.font = 'bold 13px monospace'; x.fillText('MISSION ' + (ms.n + 1) + '/' + ms.total + ': ' + ms.title.toUpperCase() + ' (' + ms.step + '/' + ms.steps + ')', 14, 44); x.font = '13px monospace'; x.fillText(ms.text.slice(0, 54), 14, 59);
        }
        const jb = api.job && api.job();
        if (jb) {
            for (const q of (api.jobCars ? api.jobCars() : [])) dot(q.x, q.z, '#ffd040', 5, 'J');
            const pj = X.mapXY(jb.t.x, jb.t.z); x.strokeStyle = jb.ph === 'pickup' ? '#ffd040' : '#40ff90'; x.lineWidth = 3; x.beginPath(); x.arc(pj[0], pj[1], 11, 0, 7); x.stroke(); x.beginPath(); x.arc(pj[0], pj[1], 16, 0, 7); x.stroke();
            x.textAlign = 'left'; x.fillStyle = '#ffd27a'; x.font = '13px monospace'; x.fillText('JOB: ' + jb.text.slice(0, 52), 14, 94);
        }
        const sc = api.search && api.search();
        if (sc) { const p0 = X.mapXY(sc.x, sc.z), p1 = X.mapXY(sc.x + sc.r, sc.z); x.fillStyle = 'rgba(255,200,40,0.14)'; x.strokeStyle = '#ffd040'; x.lineWidth = 2; x.beginPath(); x.arc(p0[0], p0[1], Math.abs(p1[0] - p0[0]), 0, 7); x.fill(); x.stroke(); }
        for (const q of api.cops()) if (Math.hypot(q.x - me.x, q.z - me.z) < 45) dot(q.x, q.z, '#ff3a3a', 4);
        const h = api.heli(); if (h) dot(h.x, h.z, '#ff3a3a', 8, 'H');
        const pp = X.mapXY(me.x, me.z); x.save(); x.translate(pp[0], pp[1]); x.rotate(Math.PI - me.yaw); x.fillStyle = '#ffffff'; x.beginPath(); x.moveTo(0, -11); x.lineTo(7, 8); x.lineTo(-7, 8); x.closePath(); x.fill(); x.restore();
        const dh = X.dailyHeist(dailyDate()), g = getGta(); x.textAlign = 'left';
        x.fillStyle = '#ffd27a'; x.font = 'bold 18px monospace'; x.fillText('DAILY: ' + dh.target.toUpperCase() + ' under ' + formatTime(dh.par) + (g.daily.date === dailyDate() ? '  (best ' + formatTime(g.daily.best) + ')' : ''), 14, 24);
        x.fillStyle = '#9ad0ff'; x.font = '15px monospace'; x.fillText('TAGS ' + G.tagsGot + '/' + spots.tags.length + '  CLIMB casino ' + (g.climbBest.casino ? formatTime(g.climbBest.casino) : '--') + ' radio ' + (g.climbBest.radio ? formatTime(g.climbBest.radio) : '--'), 14, S - 14);
        const ei = api.eggs && api.eggs();
        if (ei) {
            x.fillStyle = '#ffb0b0'; x.font = '14px monospace'; x.fillText(ei.line, 14, S - 34);
            if (ei.hint) { const ls = PL.wrap(ei.hint, 56); x.fillStyle = '#d8a0a0'; x.fillText(ls[0] || '', 14, S - 66); if (ls[1]) x.fillText(ls.slice(1).join(' ').slice(0, 56), 14, S - 50); }
        }
        const mm = api.msg && api.msg();
        if (mm) {
            const ls = PL.wrap(mm, 54).slice(0, 3);
            x.fillStyle = 'rgba(40,24,6,0.9)'; x.fillRect(8, S - 142, S - 16, 18 + ls.length * 17); x.strokeStyle = '#ffd27a'; x.lineWidth = 1; x.strokeRect(8, S - 142, S - 16, 18 + ls.length * 17);
            x.fillStyle = '#ffd27a'; x.font = 'bold 13px monospace'; x.fillText('MESSAGE', 14, S - 128); x.font = '14px monospace'; ls.forEach((l, i) => x.fillText(l, 14, S - 111 + i * 17));
        }
        const run = Object.keys(G.climbs).find(k => G.climbs[k].st.ph === 'run');
        if (run) { x.fillStyle = '#7fff90'; x.font = 'bold 22px monospace'; x.fillText('CLIMB ' + run + ': ' + formatTime(G.climbs[run].st.t), 14, 52); }
    }

    // ----- lista wierszy z przewijaniem (Missions, Messages): nagłówki jasne, treść ciemniejsza -----
    function drawLines(t, lines, title, col) {
        label(t, title, 24, 30, 26, col, 'left', true);
        const pg = PL.pageLines(lines, P.st.scroll, PL.PH.ROWS); P.max = pg.max;
        pg.lines.forEach((l, i) => label(t, l.text, 24, 74 + i * 34, 20, l.head ? col : '#c8d4e4', 'left', l.head));
        if (pg.max > 0) label(t, (pg.scroll + 1) + '-' + (pg.scroll + pg.lines.length) + '/' + lines.length, W - 24, 30, 16, DIM, 'right');
    }
    function missionLines() {
        const out = [], ms = api.mission && api.mission(), jb = api.job && api.job(), deal = api.deal && api.deal(), dh = X.dailyHeist(dailyDate());
        const add = (head, txt) => { out.push({ text: head, head: true }); for (const l of PL.wrap(txt, PL.PH.WRAP)) out.push({ text: l, head: false }); };
        if (ms) add('Mission ' + (ms.n + 1) + '/' + ms.total + ': ' + ms.title + ' (step ' + ms.step + '/' + ms.steps + ')', ms.text); else add('Mission', 'No active mission.');
        if (jb) add('Job', jb.text);
        if (deal) add('Contract', deal.text);
        add('Daily heist', dh.target + ' bag under ' + formatTime(dh.par));
        return out;
    }
    function drawMissions(t) { drawLines(t, missionLines(), 'MISSIONS', '#ff9a30'); }
    function drawMessages(t) { drawLines(t, PL.messageLines(P.inbox, (api.eggs && api.eggs() || {}).hint, P.shown), 'MESSAGES', '#ffd27a'); }

    // ----- Contacts: lista z zadaniami; dzwoniąca osoba ma baner z ACCEPT / DECLINE (te same funkcje co panel w świecie) -----
    function drawContacts(t) {
        const ct = api.contacts ? api.contacts() : { list: [], ringing: null }, rows = PL.contactRows(ct.list, ct.ringing); let y = 56;
        label(t, 'CONTACTS', 24, 30, 26, '#7fff90', 'left', true);
        if (ct.ringing) {
            t.rrect(16, y, W - 32, 118, 14); t.ctx.fillStyle = '#10301a'; t.ctx.fill(); t.ctx.strokeStyle = '#7fff90'; t.ctx.lineWidth = 3; t.ctx.stroke();
            label(t, ct.ringing.name + ' is calling (' + Math.ceil(ct.ringing.left) + ' s)', 32, y + 24, 22, '#ffffff', 'left', true);
            tile(t, 'accept', 32, y + 50, 210, 56, () => api.answer && api.answer(true), '#7fff90', '#143a20'); label(t, 'ACCEPT', 137, y + 80, 26, '#ffffff', 'center', true);
            tile(t, 'decline', 270, y + 50, 210, 56, () => api.answer && api.answer(false), '#ff6a6a', '#3a1414'); label(t, 'DECLINE', 375, y + 80, 26, '#ffffff', 'center', true);
            y += 132;
        }
        const room = Math.floor((CONTENT - y - 70) / 96); P.max = Math.max(0, rows.length - room);
        rows.slice(P.st.scroll, P.st.scroll + room).forEach((r, i) => {
            const yy = y + i * 96; t.rrect(16, yy, W - 32, 86, 14); t.ctx.fillStyle = '#141c2c'; t.ctx.fill(); t.ctx.strokeStyle = r.ringing ? '#7fff90' : '#2a3a50'; t.ctx.lineWidth = 2; t.ctx.stroke();
            label(t, r.name, 32, yy + 26, 26, '#ffffff', 'left', true); label(t, r.job + (r.kind ? ' (needs a ' + r.kind.toUpperCase() + ')' : ''), 32, yy + 56, 18, '#9ad0ff');
        });
        label(t, 'They call when you are calm: no stars, no job.', 24, CONTENT - 22, 16, DIM);
    }

    function drawStats(t) {
        const g = getGta(), dh = X.dailyHeist(dailyDate()), ei = api.eggs && api.eggs();
        const rows = PL.statRows({ wallet: SAVE.wallet, stars: api.stars(), tags: G.tagsGot, tagsTotal: spots.tags.length, daily: dh.target + ' < ' + formatTime(dh.par) + (g.daily.date === dailyDate() ? ' (best ' + formatTime(g.daily.best) + ')' : ''), climbCasino: g.climbBest.casino, climbRadio: g.climbBest.radio, sprayed: g.sprayed, eggs: ei ? ei.line : '' });
        label(t, 'STATS', 24, 30, 26, '#d09aff', 'left', true);
        rows.forEach((r, i) => { const y = 82 + i * 52; label(t, r[0], 24, y, 20, DIM); label(t, String(r[1]).slice(0, 34), W - 24, y, 20, '#ffffff', 'right', true); t.ctx.fillStyle = '#1c2638'; t.ctx.fillRect(24, y + 22, W - 48, 1); });
    }

    // ----- Ghost Cam: miernik EMF (5 kresek), kierunek sygnału, licznik dnia i przycisk SNAP (zdjęcie tam, gdzie patrzysz) -----
    const EMF_COL = ['#2a3a50', '#40ff80', '#b0ff40', '#ffe040', '#ff9a30', '#ff3a3a'];
    function drawGhostCam(t) {
        const c = t.ctx, g = P.gc.info();
        label(t, 'GHOST CAM', 24, 30, 26, '#9affd8', 'left', true); label(t, 'today ' + g.got + '/' + g.count, W - 24, 30, 20, '#ffffff', 'right', true);
        label(t, 'EMF', 24, 84, 22, DIM, 'left', true);
        for (let i = 0; i < 5; i++) { c.fillStyle = i < g.level ? EMF_COL[g.level] : '#1c2638'; c.fillRect(90 + i * 80, 104 - (i + 1) * 14, 66, (i + 1) * 14 + 30); }
        label(t, g.done ? 'All ghosts caught today. New ones at midnight.' : g.level ? 'Signal ' + g.level + '/5 from the ' + g.dir : 'No signal. Faint trace to the ' + (g.dir || '?'), 24, 176, 20, g.level ? EMF_COL[g.level] : DIM);
        PL.wrap('Follow the EMF to a crossroads. At 4/5 or more, look straight at the spot and press SNAP. Range ' + GHOST.PHOTO_R + ' m.', PL.PH.WRAP).forEach((l, i) => label(t, l, 24, 214 + i * 26, 18, '#c8d4e4'));
        const hov = tile(t, 'snap', 106, 300, 300, 120, () => P.gc.snap(), '#9affd8', '#10302a');
        label(t, 'SNAP', 256, 372, 48, hov ? '#08101c' : '#9affd8', 'center', true);
        label(t, 'Photographed in total: ' + g.total, 24, CONTENT - 22, 16, DIM);
        if (g.flash) { c.fillStyle = 'rgba(255,255,255,0.85)'; c.fillRect(0, 0, W, CONTENT); }
    }

    function drawHome(t) {
        PL.APPS.forEach((a, i) => {
            const x = 34 + (i % 3) * 157, y = 60 + Math.floor(i / 3) * 200;
            const hov = tile(t, 'app-' + a.id, x, y, 130, 130, () => set(PL.openApp(P.st, a.id)), a.col);
            label(t, a.icon, x + 65, y + 68, 72, hov ? '#08101c' : a.col, 'center', true); label(t, a.name, x + 65, y + 160, 22, '#ffffff', 'center', true);
            if (a.id === 'messages') { const n = PL.unreadCount(P.inbox, P.seen); if (n > 0) { t.ctx.fillStyle = '#ff3a3a'; t.ctx.beginPath(); t.ctx.arc(x + 118, y + 12, 18, 0, 7); t.ctx.fill(); label(t, String(n), x + 118, y + 13, 22, '#ffffff', 'center', true); } }
        });
        label(t, renderer.xr.isPresenting ? 'Point the laser and pull the trigger.' : 'Aim the crosshair and click.', W / 2, CONTENT - 40, 18, DIM, 'center');
    }

    const DRAW = { home: drawHome, map: drawMap, missions: drawMissions, contacts: drawContacts, messages: drawMessages, stats: drawStats, ghostcam: drawGhostCam };

    function draw(t) {
        const x = t.ctx, st = P.st, app = PL.appById(st.app); P.max = 0;
        panelBg(t, 'rgba(8,10,18,0.97)', CYAN);
        label(t, 'BAGAPHONE', 28, 30, 20, CYAN, 'left', true); label(t, app ? app.name.toUpperCase() : 'HOME', W - 28, 30, 18, DIM, 'right', true);
        x.save(); x.translate(0, TOP); x.beginPath(); x.rect(0, 0, W, CONTENT); x.clip();
        (DRAW[st.app] || drawHome)(t);
        x.restore();
        if (st.app !== 'home') {
            t.buttons.push({ id: 'home', x: 156, y: NAVY + 28, w: 200, h: 72, action: act(() => set(PL.goHome(P.st))) });
            const hv = t.hover.has('home'); t.rrect(156, NAVY + 28, 200, 72, 18); x.fillStyle = hv ? CYAN : '#141c2c'; x.fill(); x.lineWidth = 3; x.strokeStyle = CYAN; x.stroke();
            label(t, 'HOME', 256, NAVY + 65, 28, hv ? '#08101c' : CYAN, 'center', true);
            if (LIST_APPS.includes(st.app) && P.max > 0) for (const [id, lx, txt, d] of [['up', 24, 'UP', -3], ['down', 378, 'DOWN', 3]]) {
                const hh = t.hover.has(id); t.rrect(lx, NAVY + 28, 110, 72, 18); x.fillStyle = hh ? '#ffd27a' : '#141c2c'; x.fill(); x.lineWidth = 3; x.strokeStyle = '#ffd27a'; x.stroke();
                label(t, txt, lx + 55, NAVY + 65, 24, hh ? '#08101c' : '#ffd27a', 'center', true);
                t.buttons.push({ id: id, x: lx, y: NAVY + 28, w: 110, h: 72, action: act(() => set(PL.scrollBy(P.st, d, P.max))) });
            }
        } else label(t, renderer.xr.isPresenting ? 'Left stick: put the phone away' : 'P: put the phone away', W / 2, NAVY + 64, 20, DIM, 'center');
        x.textBaseline = 'alphabetic';
    }

    // ----- ręka / widok -----
    // Do czasu wczytania modelu (assets/gtaphone/phone.glb) telefon to płaski ekran jak dawniej; potem ekran z pliku dostaje to samo płótno,
    // a obudowa, dioda (Led) i animacje (PullOut przy wyjęciu, Ring przy połączeniu) dochodzą wokół niego. Klikanie idzie po UV ekranu, bez zmian.
    let phoneBuf = null;
    async function fetchPhone() {
        if (phoneBuf) return phoneBuf;
        const bundled = typeof __BAGABOO_BUNDLED__ !== 'undefined' && __BAGABOO_BUNDLED__;
        for (const url of (bundled ? ['gtaphone/phone.glb', 'assets/gtaphone/phone.glb'] : ['assets/gtaphone/phone.glb', 'gtaphone/phone.glb'])) {
            try { const r = await fetch(url); if (r.ok) { phoneBuf = await r.arrayBuffer(); return phoneBuf; } } catch (e) { /* następny adres */ }
        }
        return null;
    }
    function freeModel(o) {
        o.traverse(n => { if (!n.isMesh) return; n.geometry.dispose(); for (const mt of [].concat(n.material)) { for (const k in mt) if (mt[k] && mt[k].isTexture) mt[k].dispose(); mt.dispose(); } });
    }
    async function loadModel() {
        const buf = await fetchPhone(); if (!buf || !P.term || P.model) return;
        let gltf = null; try { gltf = await new GLTFLoader().parseAsync(buf.slice(0), ''); } catch (e) { return; }
        const scr = gltf.scene.getObjectByName('Screen');
        if (!P.term || P.model || !scr) { freeModel(gltf.scene); return; }
        scr.material.dispose(); scr.material = P.mesh.material; scr.material.depthTest = true; scr.material.transparent = false;
        P.root.remove(P.mesh); P.mesh.geometry.dispose(); P.mesh = scr; scr.userData.terminal = P.term; P.term.mesh = scr; P.term.meshes = [scr];
        P.root.add(gltf.scene); P.model = gltf.scene; P.term.dirty = true;
        P.led = gltf.scene.getObjectByName('Led'); if (P.led) P.led.material = P.led.material.clone();
        P.mixer = new THREE.AnimationMixer(gltf.scene); P.mixer.addEventListener('finished', (e) => e.action.stop());   // stop = z powrotem w pozie spoczynkowej
        P.pull = P.mixer.clipAction(THREE.AnimationClip.findByName(gltf.animations, 'PullOut')); P.pull.setLoop(THREE.LoopOnce, 1);
        P.ring = P.mixer.clipAction(THREE.AnimationClip.findByName(gltf.animations, 'Ring'));
        if (P.open) P.pull.reset().play();
    }
    function ensure() {
        if (P.term) return;
        P.term = new Terminal(draw, W, PL.PH.H); P.mesh = P.term.createMesh(1.0, PL.PH.H / W);
        P.mesh.material.depthTest = false; P.mesh.material.transparent = true; P.mesh.renderOrder = 992;   // zastępczy płaski ekran jak HUD: nie chowa się za ścianą
        P.root = new THREE.Group(); P.root.add(P.mesh); loadModel();
    }
    // VR: nad lewą dłonią (0,24 m), zwrócony do oczu, klika się go prawym laserem; komputer: w dolnej części widoku
    function place() {
        camera.getWorldPosition(_p); const hl = renderer.xr.isPresenting && hands.L ? hands.L : null, m = P.root;
        if (hl) {
            hl.getWorldPosition(_h); _d.copy(_p).sub(_h); _d.y = 0; if (_d.lengthSq() < 0.01) _d.set(0, 0, -1); _d.normalize();
            m.scale.setScalar(0.24); m.position.copy(_h).addScaledVector(_d, 0.06); m.position.y += 0.16; m.lookAt(_p.x, _p.y - 0.1, _p.z);
        } else {
            camera.getWorldDirection(_d); _d.y = 0; if (_d.lengthSq() < 0.01) _d.set(0, 0, -1); _d.normalize();
            m.scale.setScalar(0.4); m.position.copy(_p).addScaledVector(_d, 0.75); m.position.y -= 0.28; m.lookAt(_p.x, m.position.y, _p.z);
        }
    }
    function show() { ensure(); place(); scene.add(P.root); if (P.pull) P.pull.reset().play(); if (!terminals.includes(P.term)) terminals.push(P.term); P.term.mesh = P.mesh; P.term.meshes = [P.mesh]; P.open = true; P.term.dirty = true; }
    function hide() { if (!P.term) return; scene.remove(P.root); if (P.ring) P.ring.stop(); const i = terminals.indexOf(P.term); if (i >= 0) terminals.splice(i, 1); P.open = false; }

    P.toggle = () => { P.st = PL.toggle(P.st); SFX.beep(P.st.on ? 880 : 520, 0.06, 0.05); if (P.st.on) show(); else hide(); };
    P.isOn = () => P.st.on;
    onDesktopKey('KeyP', () => P.toggle());
    const onKey = (e) => {
        if (!P.st.on || renderer.xr.isPresenting || e.target.tagName === 'INPUT') return;
        const n = PL.keyAction(P.st, e.code, P.max); if (n) { e.preventDefault(); set(n); }
    };
    window.addEventListener('keydown', onKey);

    // Co klatkę: pozycja gracza, nowa wiadomość "jesteś blisko" do skrzynki (także przy schowanym telefonie), odświeżanie ekranu co 0,25 s
    P.update = (dt, c) => {
        P.pos.x = c.x; P.pos.z = c.z; P.pos.yaw = c.yaw || 0;
        const m = api.msg && api.msg(); if (m) { const n = PL.inboxAdd(P.inbox, m); if (n !== P.inbox) { P.inbox = n; if (P.term) P.term.dirty = true; } }
        const cam = P.st.on && P.st.app === 'ghostcam'; P.gc.update(dt, c.x, c.z, cam);
        if (!P.st.on || !P.term) return;
        if (cam && P.gc.info().flash) P.term.dirty = true;
        if (P.st.app === 'messages') P.seen = PL.newestId(P.inbox);
        place(); P.t -= dt; if (P.t <= 0) { P.t = 0.25; P.term.dirty = true; P.ringing = !!(api.contacts && api.contacts().ringing); }
        if (P.led) P.led.material.color.setHex(PL.ledColor(PL.unreadCount(P.inbox, P.seen), P.ringing));
        if (P.mixer) { if (P.ring) { if (P.ringing && !P.pull.isRunning()) { if (!P.ring.isRunning()) P.ring.reset().play(); } else if (P.ring.isRunning()) P.ring.stop(); } P.mixer.update(dt); }
    };
    P.press = (id) => { const b = P.term && P.term.buttons.find(q => q.id === id); if (!b) return false; b.action(); return true; };   // test: to samo co kliknięcie laserem
    P.rects = () => P.term ? P.term.buttons.map(b => ({ id: b.id, x: b.x, y: b.y, w: b.w, h: b.h })) : [];
    P.debug = () => ({ model: !!P.model, ring: !!(P.ring && P.ring.isRunning()), on: P.st.on, app: P.st.app, scroll: P.st.scroll, open: P.open, listed: !!P.term && terminals.includes(P.term), buttons: P.term ? P.term.buttons.map(b => b.id) : [], inbox: P.inbox.length, unread: PL.unreadCount(P.inbox, P.seen), ghost: P.gc.debug() });
    P.dispose = () => {
        window.removeEventListener('keydown', onKey); hide(); P.gc.dispose();
        if (P.term) { const i = terminals.indexOf(P.term); if (i >= 0) terminals.splice(i, 1); P.term.tex.dispose(); if (P.model) { P.mixer.stopAllAction(); freeModel(P.model); } else { P.mesh.material.dispose(); P.mesh.geometry.dispose(); } P.model = null; P.mixer = null; P.term = null; }
    };
    return P;
}
