// ==========================================
// SCARY GTA: MOKRA JEZDNIA (czysta logika, bez THREE). Im mocniejszy deszcz, tym słabsza przyczepność skradzionego auta: mniejsze przyspieszenie boczne (skręt przy tej samej
// prędkości jest szerszy), słabsze hamowanie i lekko mniejsze przyspieszenie. Wszystko to są TYLKO NIŻSZE limity niż na sucho, więc kierowca-gość zawsze przechodzi `poseOk`
// u hosta (host liczy z limitami suchej jazdy) i nic nie idzie przez sieć. Pogoda jest lokalna (każdy klient ma własną), więc przyczepność też: liczy ją kierowca u siebie.
// Komfort VR: `rain` narasta i opada płynnie (core/cityweatherlogic.js), a przyczepność jest jego gładką funkcją, więc limity nie skaczą. Testy: tests/logic.mjs (blok "mokra jezdnia").
// ==========================================
export const GRIP = { WET: 0.65, BRAKE_SHARE: 0.4, ACC_SHARE: 0.3 };
const fin = (n) => typeof n === 'number' && Number.isFinite(n);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
// Przyczepność 0,65..1 z natężenia deszczu 0..1 (1 = sucho)
export const gripFor = (rain) => fin(rain) ? 1 - (1 - GRIP.WET) * clamp(rain, 0, 1) : 1;
// Specyfikacja auta na mokrej jezdni: przy grip >= 1 ten sam obiekt (bez alokacji), inaczej płytka kopia z niższymi ALAT, BRAKE i ACC
export function wetSpec(q, grip) {
    if (!fin(grip) || grip >= 1) return q;
    const g = clamp(grip, GRIP.WET, 1);
    return Object.assign({}, q, { ALAT: q.ALAT * g, BRAKE: q.BRAKE * ((1 - GRIP.BRAKE_SHARE) + GRIP.BRAKE_SHARE * g), ACC: q.ACC * ((1 - GRIP.ACC_SHARE) + GRIP.ACC_SHARE * g) });
}
