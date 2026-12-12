// Odzyskiwanie po utknięciu (czysta logika; używa core/player.js): ostatnie bezpieczne miejsce gracza i decyzja, co zrobić, gdy ciało nie daje się wypchnąć z bryły.
// Blisko zapisanego miejsca (do NEAR) gracz wraca tam po STUCK_AFTER, jak dotąd. Daleko (np. po długim locie z rąk, gdy nie dotykał ziemi) wraca dopiero po FAR_AFTER ciągłego zaklinowania:
// krótkie dotknięcie ściany lub bryły (ułamek sekundy) nigdy nie wywołuje skoku na odległe miejsce, a tylko prawdziwe, długie utknięcie. Płynne wysuwanie nie działa (pushOut cofa ciało szybciej).
export const RECOVER = { SAVE_AFTER: 0.5, STUCK_AFTER: 1.0, FAR_AFTER: 2.0, NEAR: 2.5, LIFT: 0.05, DECAY: 0.5 };   // raport z Quest (grudzień): 0,4 s cofało gracza o 2,2 m po zwykłym dotknięciu i 10 razy o 0,1 m w pralni, więc czekamy dłużej
export const newSafe = () => ({ x: 0, y: 0, z: 0, ok: false, gen: -1, t: 0, stuck: 0 });
const fin = (v) => typeof v === 'number' && Number.isFinite(v);
// Teleport (portal, odrodzenie): stare bezpieczne miejsce jest nieaktualne
export function invalidate(s) { s.ok = false; s.stuck = 0; s.t = 0; }
// o = { gen, x, y, z, unresolved, grounded, skip, dt }; zwraca null (nic) albo { x, y, z, snap: true }: miejsce, na które wraca ciało (trzeba wyzerować prędkość)
export function step(s, o) {
    if (!o || !fin(o.x) || !fin(o.y) || !fin(o.z) || !fin(o.dt) || o.dt <= 0) return null;
    if (s.gen !== o.gen) { s.gen = o.gen; invalidate(s); }
    if (o.skip) { s.stuck = 0; return null; }
    if (o.unresolved) {
        s.stuck += o.dt;
        if (s.stuck <= RECOVER.STUCK_AFTER || !s.ok) return null;
        const d = Math.hypot(s.x - o.x, s.y + RECOVER.LIFT - o.y, s.z - o.z);
        if (d > RECOVER.NEAR && s.stuck <= RECOVER.FAR_AFTER) return null;
        s.stuck = 0; return { x: s.x, y: s.y + RECOVER.LIFT, z: s.z, snap: true };
    }
    s.stuck = Math.max(0, s.stuck - o.dt * RECOVER.DECAY); s.t += o.dt;   // opada wolno: drgające zaklinowanie (na przemian wypchnięte i nie) nadal się kumuluje, a krótkie dotknięcie znika
    if (o.grounded && s.t > RECOVER.SAVE_AFTER) { s.t = 0; s.x = o.x; s.y = o.y; s.z = o.z; s.ok = true; }
    return null;
}

// ----- wykrywacz nagłych skoków pozycji (do raportu sesji): ruch o więcej niż JUMP.MIN w jednym kroku fizyki (1/90 s = ok. 70 m/s) to nie chodzenie, tylko teleport.
// Znane przeniesienia (setPlayerPosition, cofnięcie po zaklinowaniu) wołają expectJump i nie są zgłaszane; zgłaszane jest reszta, więc raport pokazuje, kto jeszcze przenosi gracza.
export const JUMP = { MIN: 0.8 };
export const newJump = () => ({ x: 0, y: 0, z: 0, ok: false, gen: -1 });
export function expectJump(j) { j.ok = false; }
// Zwraca długość skoku (m), gdy był nieoczekiwany, inaczej 0
export function jumpStep(j, o) {
    if (!o || !fin(o.x) || !fin(o.y) || !fin(o.z)) return 0;
    let d = 0;
    if (j.ok && j.gen === o.gen) { const m = Math.hypot(o.x - j.x, o.y - j.y, o.z - j.z); if (m > JUMP.MIN) d = m; }
    j.x = o.x; j.y = o.y; j.z = o.z; j.gen = o.gen; j.ok = true;
    return d;
}
