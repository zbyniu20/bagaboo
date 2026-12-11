// Wejście buildu Vite (zastępuje loader z index.html): peerjs z npm jako globalny Peer (tak go używa core/network.js i core/presence.js), potem start gry.
import Peer from 'peerjs';
window.Peer = Peer;
window.BAGABOO_VERSION = typeof __BAGABOO_BUILD__ !== 'undefined' ? __BAGABOO_BUILD__ : 'dev';
window.addEventListener('DOMContentLoaded', () => {
    const boot = document.getElementById('boot'); if (boot) boot.classList.add('indef');   // paczka to kilka dużych plików: pasek bez końca zamiast licznika
    import('./main.js').catch((e) => {
        if (boot) boot.remove();
        const s = document.getElementById('status');
        if (s) { s.style.color = '#ff6a4a'; s.innerText = 'Could not start the game: ' + e.message; }
    });
});
