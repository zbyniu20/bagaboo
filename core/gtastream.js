// ==========================================
// STREAMER KWARTAŁÓW (warstwa wykonawcza dla czystej logiki z core/streamlogic.js; bez THREE).
// Poziom podaje dwie funkcje: build(chunk) -> rekord (cokolwiek potrzeba do zwolnienia) i free(rekord, ostatni).
// Streamer decyduje KIEDY: pierwszy zestaw synchronicznie (sync), potem co klatkę (update): pilne kwartały od razu,
// reszta najwyżej STREAM.PER_FRAME na klatkę i w budżecie czasu. Zwalnianie ma własny limit na klatkę.
// ==========================================
import { STREAM, chunksWanted, frameQuota } from './streamlogic.js';

export function createStreamer(o) {
    // o: { chunks: [{ id, rect }], build(chunk) -> rec, free(rec, final), now() -> ms (opcjonalnie), opt }
    const defs = new Map(o.chunks.map(c => [c.id, c])), recs = new Map(), ids = new Set(), opt = o.opt || {}, now = o.now || (() => (typeof performance !== 'undefined' ? performance.now() : Date.now()));
    const stats = { builds: 0, frees: 0, lastMs: 0, maxMs: 0, totalMs: 0, queue: 0 };
    const buildOne = (id) => { const t0 = now(); recs.set(id, o.build(defs.get(id))); ids.add(id); const ms = now() - t0; stats.builds++; stats.lastMs = ms; stats.totalMs += ms; if (ms > stats.maxMs) stats.maxMs = ms; };
    const freeOne = (id) => { const rec = recs.get(id); recs.delete(id); ids.delete(id); stats.frees++; o.free(rec, false); };
    return {
        // pierwsze ładowanie: wszystko w promieniu budowy naraz (gracz nigdy nie widzi niezbudowanej okolicy)
        sync(pos) { const res = chunksWanted(pos, o.chunks, ids, opt); for (const id of res.build) buildOne(id); stats.queue = 0; return res.build.length; },
        // co klatkę: zwraca liczbę zbudowanych i zwolnionych kwartałów
        update(pos) {
            const res = chunksWanted(pos, o.chunks, ids, opt); stats.queue = res.build.length;
            const n = frameQuota(res, opt), t0 = now(); let b = 0, f = 0;
            for (let k = 0; k < n; k++) { if (k >= res.urgent && k > 0 && now() - t0 > (opt.BUDGET_MS || STREAM.BUDGET_MS)) break; buildOne(res.build[k]); b++; }
            const fl = opt.FREE_PER_FRAME || STREAM.FREE_PER_FRAME;
            for (let k = 0; k < Math.min(fl, res.free.length); k++) { freeOne(res.free[k]); f++; }
            stats.queue = res.build.length - b; return { built: b, freed: f };
        },
        // test: zbuduj od razu wszystko, co jest w promieniu budowy, i zwolnij wszystko poza promieniem zwolnienia
        flush(pos, opt2) { let n = 0; const op = Object.assign({}, opt, opt2 || {}); for (let g = 0; g < 100; g++) { const res = chunksWanted(pos, o.chunks, ids, op); if (!res.build.length && !res.free.length) break; for (const id of res.build) { buildOne(id); n++; } for (const id of res.free) freeOne(id); } stats.queue = 0; return n; },
        has: (id) => ids.has(id), rec: (id) => recs.get(id), ids: () => Array.from(ids), count: () => ids.size, stats: () => Object.assign({}, stats, { built: ids.size, total: defs.size }),
        disposeAll() { for (const [id, rec] of recs) o.free(rec, true); recs.clear(); ids.clear(); }
    };
}
