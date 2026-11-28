// ==========================================
// SCARY GTA: WYRÓWNANIE WIDOKU KIEROWCY DO KURSU AUTA (czysta logika, bez THREE; testy: tests/logic.mjs (blok "align")). Kamera w VR nie obraca się płynnie z autem (płynny obrót to choroba lokomocyjna),
// więc po skręcie o 90 stopni kierowca patrzyłby w bok auta. Tu cała platforma gracza obraca się SKOKOWO o 30 stopni (jak `snapTurn`), gdy kurs auta oddali się od "kursu zerowego" o co najmniej jeden krok.
// WAŻNE: nie porównujemy kursu auta z kierunkiem patrzenia kamery (w VR gracz fizycznie patrzy w bok, na pasażera albo celuje; taki błąd szarpałby widokiem). Pamiętamy kurs auta z początku jazdy (`yaw0`)
// i sumę już wykonanych skoków (`applied`): obracamy platformę o dokładnie tyle, o ile obróciło się auto, więc położenie auta względem platformy zostaje stałe bez względu na to, gdzie patrzy gracz.
// Konwencja: kurs auta to atan2(dx, dz) (obrót wokół +Y), a platforma obraca się o `baseYaw - headYaw` wokół +Y (core/player.js), więc skok o +STEP oznacza `turnRig(+STEP)`: ten sam znak.
// Skok najwyżej co COOLDOWN sekund i tylko przy prędkości co najmniej MIN_SPEED (stojące auto nie szarpie widokiem), tylko w VR i gdy gracz tego chce (SETTINGS.driveAlign).
// ==========================================
export const ALIGN = { STEP: Math.PI / 6, COOLDOWN: 0.5, MIN_SPEED: 1.0 };
const fin = (n) => typeof n === 'number' && Number.isFinite(n);
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
export const newAlign = (yaw0) => ({ yaw0: fin(yaw0) ? yaw0 : 0, applied: 0, cd: 0 });
// Krok: st (mutowany), carYaw, speed (m/s), dt, enabled. Zwraca kąt obrotu platformy (+/- STEP) albo 0
export function alignStep(st, carYaw, speed, dt, enabled) {
    st.cd = Math.max(0, st.cd - (fin(dt) ? Math.min(Math.max(dt, 0), 0.5) : 0));
    if (!enabled || !fin(carYaw) || !fin(speed) || Math.abs(speed) < ALIGN.MIN_SPEED || st.cd > 0) return 0;
    const err = wrap(carYaw - st.yaw0 - st.applied);
    if (Math.abs(err) < ALIGN.STEP) return 0;
    const turn = Math.sign(err) * ALIGN.STEP; st.applied += turn; st.cd = ALIGN.COOLDOWN; return turn;
}
