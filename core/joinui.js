// Ekran ładowania przy dołączaniu do pokoju: nakładka DOM z paskiem postępu (reguły: core/joinlogic.js). Wołane z core/network.js (startJoin).
import { newJoin, setStage, textOf, joinStep } from './joinlogic.js';
let el = null, bar = null, label = null, pct = null, st = null, raf = 0, last = 0, hideT = 0;
function build() {
    el = document.createElement('div');
    el.style.cssText = 'position:fixed;inset:0;z-index:3000;display:none;align-items:center;justify-content:center;flex-direction:column;background:rgba(6,4,10,0.94);color:#ffd8d0;font-family:"Courier New",monospace';
    el.innerHTML = '<div id="jlTitle" style="font-size:28px;letter-spacing:3px;margin-bottom:22px"></div><div style="width:min(420px,80vw);height:16px;border:2px solid #ff8a4a;border-radius:9px;overflow:hidden;background:#1a0c10"><div id="jlBar" style="height:100%;width:0;background:linear-gradient(90deg,#ff5a2a,#ffb030)"></div></div><div id="jlLabel" style="margin-top:16px;font-size:18px;color:#ffb030"></div><div id="jlPct" style="margin-top:6px;font-size:14px;color:#a88"></div>';
    document.body.appendChild(el); bar = el.querySelector('#jlBar'); label = el.querySelector('#jlLabel'); pct = el.querySelector('#jlPct');
}
function tick(now) {
    if (!st) return;
    const dt = Math.min(0.25, (now - last) / 1000); last = now; st = joinStep(st, dt);
    bar.style.width = (st.value * 100).toFixed(1) + '%'; label.textContent = textOf(st) + '...'; pct.textContent = st.shown + '%';
    raf = requestAnimationFrame(tick);
}
export function joinShow(code) {
    if (typeof document === 'undefined') return;
    if (!el) build(); clearTimeout(hideT);
    st = newJoin(); el.querySelector('#jlTitle').textContent = 'JOINING ROOM ' + String(code || '').toUpperCase();
    el.style.display = 'flex'; hideT = setTimeout(() => joinHide(false), 20000); last = performance.now();   // bezpiecznik: ekran nie zostaje na zawsze
     cancelAnimationFrame(raf); raf = requestAnimationFrame(tick);
}
export function joinStage(id) { if (st) st = setStage(st, id); }
// Koniec: po sukcesie pasek dobiega do 100% i znika, po błędzie znika od razu
export function joinHide(ok) {
    if (!el || !st) return;
    clearTimeout(hideT);
    if (ok) { st = setStage(st, 'done'); hideT = setTimeout(() => joinHide(false), 450); return; }
    st = null; cancelAnimationFrame(raf); el.style.display = 'none';
}
