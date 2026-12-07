// Generuje docs/gta-secrets.html: spis wszystkich sekretów i ciekawostek Scary GTA (jeden plik HTML, działa offline na telefonie).
// Źródło: core/gtasecrets.js (to samo, z czego korzysta telefon w grze), więc plik nigdy nie rozjeżdża się z grą. Uruchom: node tools/gtasecrets-doc.mjs
import fs from 'fs';
import path from 'path';
import { fileURLToPath, pathToFileURL } from 'url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const S = await import(pathToFileURL(path.join(ROOT, 'core/gtasecrets.js')).href);
const esc = (t) => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const sections = S.GROUPS.map(g => {
    const items = S.LIST.filter(e => e.group === g);
    const rows = items.map(e => '<details><summary>' + esc(e.name) + '</summary><p class="hint">Podpowiedź w grze: ' + esc(e.hint) + '</p><p class="ans"><b>Rozwiązanie:</b> ' + esc(e.answer) + '</p></details>').join('\n');
    return '<h2>' + esc(S.GROUP_NAMES[g]) + ' <span>' + items.length + '</span></h2>\n' + rows;
});
const trivia = '<h2>' + esc(S.GROUP_NAMES.trivia) + ' <span>' + S.TRIVIA.length + '</span></h2>\n' + S.TRIVIA.map(q => '<details><summary>' + esc(q.name) + '</summary><p class="ans">' + esc(q.answer) + '</p></details>').join('\n');
const total = S.LIST.length + S.TRIVIA.length;

const html = '<!DOCTYPE html>\n<html lang="pl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Scary GTA: sekrety i ciekawostki</title>\n' +
'<style>body{background:#10090d;color:#e8d8dc;font:16px/1.5 system-ui,sans-serif;margin:0;padding:16px;max-width:720px;margin-inline:auto}h1{color:#ff6a6a;font-size:24px;margin:8px 0}h2{color:#ffb0b0;font-size:19px;margin:28px 0 8px;border-bottom:1px solid #3a1a22;padding-bottom:4px}h2 span{color:#8a6a70;font-size:14px;font-weight:400}' +
'details{background:#1a0e13;border:1px solid #2e1820;border-radius:8px;margin:6px 0;padding:0}summary{padding:12px 14px;cursor:pointer;font-weight:600}details[open] summary{color:#ffd27a}p{margin:0;padding:0 14px 12px}.hint{color:#9ad0ff}.ans{color:#e8d8dc}.top{color:#a89098;font-size:14px}</style></head><body>\n' +
'<h1>Scary GTA: sekrety i ciekawostki</h1><p class="top" style="padding:0">' + total + ' pozycji. Dotknij nazwę, żeby zobaczyć podpowiedź i rozwiązanie. Uwaga: spoilery. W grze podpowiedzi pokazuje telefon (spójrz w dół): kolejne co kilka sekund. Gdy podejdziesz blisko sekretu, telefon dostanie też wiadomość (krótka wibracja i dźwięk) z lekką wskazówką, jak go zaliczyć.</p>\n' +
sections.concat([trivia]).join('\n') + '\n</body></html>\n';

fs.mkdirSync(path.join(ROOT, 'docs'), { recursive: true });
const out = path.join(ROOT, 'docs', 'gta-secrets.html');
fs.writeFileSync(out, html);
console.log('wrote ' + out + ' (' + total + ' entries, ' + html.length + ' bytes)');
