// Ekran ładowania przy dołączaniu do pokoju (czysta logika: etapy i pasek postępu, bez DOM i sieci; testy: tests/logic.mjs).
// Pasek nigdy nie cofa się, rośnie płynnie do celu bieżącego etapu, a przed ostatnim etapem zatrzymuje się na 95%, więc nie kłamie, że już po wszystkim.
export const JOIN = {
    STAGES: [
        { id: 'find', target: 0.15, text: 'Looking for the host' },
        { id: 'host', target: 0.4, text: 'Reaching the room' },
        { id: 'conn', target: 0.65, text: 'Connecting to the host' },
        { id: 'state', target: 0.9, text: 'Receiving the world' },
        { id: 'done', target: 1, text: 'Ready' }
    ],
    CAP: 0.95,        // bez etapu "done" pasek nie przekracza tej wartości
    RATE: 1.4         // szybkość doganiania celu (na sekundę)
};
const idx = (id) => JOIN.STAGES.findIndex(s => s.id === id);
export const newJoin = () => ({ stage: 'find', value: 0, shown: 0 });
// Etap tylko do przodu (spóźniony komunikat o wcześniejszym etapie nic nie cofa)
export function setStage(st, id) { const i = idx(id); return i < 0 || i <= idx(st.stage) ? st : Object.assign({}, st, { stage: id }); }
export const textOf = (st) => (JOIN.STAGES[idx(st.stage)] || JOIN.STAGES[0]).text;
export function joinStep(st, dt) {
    const d = Number.isFinite(dt) ? Math.max(0, Math.min(0.25, dt)) : 0, s = JOIN.STAGES[Math.max(0, idx(st.stage))];
    const target = s.id === 'done' ? 1 : Math.min(JOIN.CAP, s.target);
    const value = Math.max(st.value, st.value + (target - st.value) * Math.min(1, d * JOIN.RATE));
    return Object.assign({}, st, { value: Math.min(1, value), shown: Math.max(st.shown, Math.round(Math.min(1, value) * 100)) });
}
