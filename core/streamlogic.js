// ==========================================
// STRUMIENIOWANIE KWARTAŁÓW (czysta logika, bez THREE; testy: tests/logic.mjs, blok "streaming"; 3D w core/gtastream.js).
// Duże miasto (Scary GTA) nie buduje wszystkich kwartałów naraz: siatka, ciała fizyki i meble wnętrz powstają dopiero blisko gracza i są
// zwalniane, gdy ten odejdzie daleko. Dwa promienie z histerezą (budowa < BUILD_R, zwolnienie > FREE_R) zapobiegają budowaniu i zwalnianiu
// w kółko na granicy. Budowa jest rozłożona w czasie (najwyżej PER_FRAME kwartałów na klatkę, kolejka po odległości), żeby w VR nic nie szarpało,
// z JEDNYM wyjątkiem: kwartał bliżej niż MUST_R (gracz może już na nim stać albo w niego wejść) buduje się od razu, niezależnie od limitu.
// Odległość to odległość do PROSTOKĄTA kwartału (nie do środka), więc duży kwartał nie jest zbyt późno uznany za bliski.
// ==========================================
export const STREAM = {
    BUILD_R: 130,     // buduj kwartały bliższe niż tyle (m; w rzeczywistości widoczne jest 105 m: VIS_R 85 + 20)
    FREE_R: 170,      // zwalniaj dopiero dalsze niż tyle (histereza 40 m: ponad 4 s jazdy 10 m/s zanim kwartał zniknie po zawróceniu)
    MUST_R: 30,       // blisko gracza buduj od razu, bez limitu na klatkę
    PER_FRAME: 1,     // zwykłe budowanie: najwyżej tyle kwartałów na klatkę
    FREE_PER_FRAME: 2,
    BUDGET_MS: 6      // po tylu ms budowy w jednej klatce przerwij (poza pilnymi); zmierzone: kwartał to ok. 1-6 ms
};

// Odległość punktu (x, z) do prostokąta { x0, x1, z0, z1 } (0 wewnątrz)
export function rectDist(x, z, r) {
    const dx = Math.max(r.x0 - x, 0, x - r.x1), dz = Math.max(r.z0 - z, 0, z - r.z1);
    return Math.hypot(dx, dz);
}
// Najmniejsza odległość od któregokolwiek obserwatora (pojedynczy punkt albo lista punktów { x, z })
export function viewDist(pos, r) {
    if (Array.isArray(pos)) { let m = Infinity; for (const p of pos) m = Math.min(m, rectDist(p.x, p.z, r)); return m; }
    return rectDist(pos.x, pos.z, r);
}
// chunks: [{ id, rect: { x0, x1, z0, z1 } }], built: Set id. Zwraca:
//   build  - id kwartałów do zbudowania, od najbliższego (wszystkie, które wpadły w BUILD_R),
//   urgent - ile pierwszych z `build` jest bliżej niż MUST_R (budować natychmiast),
//   free   - id kwartałów do zwolnienia (dalej niż FREE_R), od najdalszego.
export function chunksWanted(pos, chunks, built, opt) {
    const o = Object.assign({}, STREAM, opt || {}), build = [], free = [];
    for (const c of chunks) {
        const d = viewDist(pos, c.rect);
        if (built.has(c.id)) { if (d > o.FREE_R) free.push({ id: c.id, d: d }); }
        else if (d < o.BUILD_R) build.push({ id: c.id, d: d });
    }
    build.sort((a, b) => a.d - b.d || (a.id < b.id ? -1 : 1)); free.sort((a, b) => b.d - a.d || (a.id < b.id ? -1 : 1));
    let urgent = 0; while (urgent < build.length && build[urgent].d < o.MUST_R) urgent++;
    return { build: build.map(q => q.id), urgent: urgent, free: free.map(q => q.id) };
}
// Ile z listy `build` wolno zbudować w tej klatce (pilne zawsze, reszta do PER_FRAME łącznie)
export function frameQuota(res, opt) {
    const o = Object.assign({}, STREAM, opt || {});
    return Math.min(res.build.length, Math.max(res.urgent, o.PER_FRAME));
}
// Początkowy zestaw (synchroniczny, w build() poziomu): kwartały w promieniu BUILD_R od punktu startu
export function initialSet(pos, chunks, opt) { return chunksWanted(pos, chunks, new Set(), opt).build; }
// Test bezpieczeństwa: czy gracz poruszający się po ścieżce (jedna pozycja na klatkę) zdąży zobaczyć zbudowany kwartał, zanim do niego dotrze?
// Zwraca margines (m): odległość do najbliższego NIEZBUDOWANEGO kwartału w najgorszym momencie symulacji (po budowie danej klatki; musi być większa od 0).
export function worstMargin(path, chunks, opt) {
    const built = new Set(initialSet(path[0], chunks, opt)); let worst = Infinity;
    for (let i = 0; i < path.length; i++) {
        const res = chunksWanted(path[i], chunks, built, opt), n = frameQuota(res, opt);
        for (let k = 0; k < n; k++) built.add(res.build[k]);
        for (const id of res.free.slice(0, (opt && opt.FREE_PER_FRAME) || STREAM.FREE_PER_FRAME)) built.delete(id);
        for (const c of chunks) if (!built.has(c.id)) worst = Math.min(worst, viewDist(path[i], c.rect));
    }
    return worst;
}
