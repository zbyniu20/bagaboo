// Opcjonalny build produkcyjny (npm run build): bundluje grę razem z three, cannon-es i peerjs z npm, hashuje pliki i usuwa zależność od CDN (unpkg).
// Strona z repozytorium (index.html z ładowarką i modułami ESM) nadal działa bez budowania; ten plik jej nie zmienia.
// W buildzie loader z index.html jest podmieniany na vite-entry.js, a main.js dostaje mapę poziomów z import.meta.glob (stała __BAGABOO_BUNDLED__).
import { defineConfig } from 'vite';
import fs from 'node:fs';

// Pliki spoza assets/ czytane po adresie w czasie gry (publicDir kopiuje tylko assets/): po buildzie trafiają do dist pod tą samą ścieżką
const RUNTIME_FILES = ['core/gooby.webp'];
function bagabooRuntimeFiles() {
    return { name: 'bagaboo-runtime-files', closeBundle() { for (const f of RUNTIME_FILES) { fs.mkdirSync('dist/' + f.slice(0, f.lastIndexOf('/')), { recursive: true }); fs.copyFileSync(f, 'dist/' + f); } } };
}

function bagabooHtml() {
    return {
        name: 'bagaboo-html',
        transformIndexHtml: {
            order: 'pre',   // przed przetwarzaniem HTML przez Vite, żeby wstrzyknięty vite-entry.js trafił do bundla
            handler(html) {
                return html
                    .replace(/<script src="https:\/\/unpkg\.com\/peerjs[^>]*><\/script>\s*/, '')   // peerjs idzie z npm (vite-entry.js)
                    .replace(/<script>\s*\/\/ Ładowanie gry z automatycznym numerem wersji[\s\S]*?<\/script>/, '<script type="module" src="/vite-entry.js"></script>');
            }
        }
    };
}
export default defineConfig({
    base: './',
    publicDir: 'assets',   // modele .glb (assets/monsters/*.glb) trafiają do dist/monsters/ (patrz core/glblogic.js: candidateUrls)
    plugins: [bagabooHtml(), bagabooRuntimeFiles()],
    define: { __BAGABOO_BUNDLED__: true, __BAGABOO_BUILD__: JSON.stringify(String(Math.floor(Date.now() / 300000))) },
    build: { outDir: 'dist', target: 'es2022', sourcemap: false, chunkSizeWarningLimit: 2500 }
});
