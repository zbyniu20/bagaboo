// Test w przeglądarce: raport sesji (core/diag.js). Błąd na stronie i znacznik trafiają do localStorage, a przycisk na stronie startowej pokazuje tekst raportu
// Użycie: cd tests && CHROMIUM_PATH=... node diagreport.mjs
import { chromium } from 'playwright';
import fs from 'fs';
import path from 'path';
import http from 'http';
import { fileURLToPath } from 'url';

const HERE = path.dirname(fileURLToPath(import.meta.url)), ROOT = path.resolve(HERE, '..'), DEPS = path.join(HERE, 'node_modules'), PORT = +process.env.PORT || 8779;
const MIME = { '.js': 'text/javascript', '.html': 'text/html', '.png': 'image/png', '.webp': 'image/webp', '.json': 'application/json' };
const server = http.createServer((req, res) => {
    let u = decodeURIComponent(req.url.split('?')[0]); if (u === '/') u = '/index.html';
    const f = path.join(ROOT, u);
    if (f.startsWith(ROOT) && fs.existsSync(f) && fs.statSync(f).isFile()) { res.writeHead(200, { 'content-type': MIME[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(res); }
    else { res.writeHead(404); res.end(); }
}).listen(PORT);
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined, args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const ctx = await browser.newContext({ viewport: { width: 800, height: 600 } });
await ctx.route(/unpkg\.com/, (route) => {
    const u = route.request().url(); let f = null; const tm = u.split('?')[0].match(/three@[\d.]+\/(.*)$/);
    if (tm) f = DEPS + '/three/' + tm[1]; else if (u.includes('cannon-es')) f = DEPS + '/cannon-es/dist/cannon-es.js'; else if (u.includes('peerjs')) f = DEPS + '/peerjs/dist/peerjs.min.js';
    if (f && fs.existsSync(f)) route.fulfill({ status: 200, contentType: 'text/javascript', body: fs.readFileSync(f) }); else route.fulfill({ status: 404, body: '' });
});
const page = await ctx.newPage(); const errs = []; page.on('pageerror', (e) => errs.push(e.message));
await page.goto('http://localhost:' + PORT + '/?presence=0', { waitUntil: 'load' });
await page.waitForFunction(() => window.BAGABOO_DEBUG && window.BAGABOO_DEBUG.scene, null, { timeout: 60000 });
await page.evaluate(() => { setTimeout(() => { throw new Error('diag-test-boom'); }, 10); console.error('diag-test-console'); });
await page.waitForTimeout(500);
const r = await page.evaluate(async () => {
    const D = await import('/core/diag.js'); D.diagMark();
    window.dispatchEvent(new Event('pagehide'));
    const raw = JSON.parse(localStorage.getItem('bagaboo_diag') || 'null');
    return { saved: !!raw, marks: raw && raw.marks.length, msgs: raw ? raw.events.map((e) => e.msg).join('|') : '', report: D.lastReport(), btn: !!document.getElementById('btnReport') };
});
let bad = 0; const ok = (n, c) => { console.log((c ? 'ok   ' : 'FAIL ') + n); if (!c) bad++; };
ok('zapis w localStorage po pagehide', r.saved && r.marks === 1);
ok('błąd strony i console.error w raporcie', /diag-test-boom/.test(r.msgs) && /diag-test-console/.test(r.msgs));
ok('tekst raportu ma nagłówek, FLAG i błąd', /^BAGABOO REPORT/.test(r.report) && /FLAG/.test(r.report) && /diag-test-boom/.test(r.report));
ok('przycisk raportu jest na stronie startowej', r.btn);
ok('przycisk jest ukryty, dopóki nie otworzysz Options (panel ma display:none)', !(await page.isVisible('#btnReport')));
await page.click('#tabOptions'); ok('po kliknięciu Options przycisk raportu jest WIDOCZNY', await page.isVisible('#btnReport'));
await page.click('#btnReport');
ok('klik pokazuje raport w polu tekstowym', await page.evaluate(() => /BAGABOO REPORT/.test(document.getElementById('reportBox').value)));
// odświeżenie strony (nowa sesja) nie może skasować raportu z poprzedniej sesji
await page.reload({ waitUntil: 'load' }); await page.waitForFunction(() => window.BAGABOO_DEBUG && window.BAGABOO_DEBUG.scene, null, { timeout: 60000 }); await page.waitForTimeout(2500);
await page.click('#tabOptions'); await page.click('#btnReport');
const after = await page.evaluate(() => document.getElementById('reportBox').value);
ok('po odświeżeniu strony raport poprzedniej sesji nadal jest (FLAG i błąd)', /PREVIOUS SESSION/.test(after) && /FLAG/.test(after) && /diag-test-boom/.test(after));
await page.evaluate(() => { localStorage.setItem('bagaboo_perf', JSON.stringify({ at: Date.now(), xr: true, quality: 'medium', levels: { lobby: { fps: 72, p95ms: 14, maxMs: 20, stutters: 0 } } })); });
await page.click('#btnReport'); ok('wynik Perf Tour jest dołączony do raportu', /Perf tour \(VR/.test(await page.evaluate(() => document.getElementById('reportBox').value)));
await browser.close(); server.close();
console.log(bad ? bad + ' failed' : 'All diagreport checks passed'); process.exit(bad ? 1 : 0);
