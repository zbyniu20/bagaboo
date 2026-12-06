// ==========================================
// SCARY GTA: KONTAKTY W TELEFONIE (czysta logika, bez THREE i sieci). Jak w GTA: w spokojnej chwili dzwoni kontakt ze zleceniem. Dziś trzy kontakty dają prace dorywcze (core/gtajobs.js):
// Taxi Dan (taxi), Doc Mercy (karetka) i Freight Fred (dostawa). Połączenie przychodzi, gdy gracz nie ma gwiazdek, nie trwa praca, runda trybu ani mutator i nikt nie jest BUSTED (CALM_MIN sekund spokoju);
// pierwsze po FIRST sekund, kolejne co GAP. Odebranie (ACCEPT na panelu laserem albo klawisz Y) zaczyna zlecenie, odrzucenie (DECLINE albo N) albo brak odpowiedzi w RING_T sekund wydłuża przerwę.
// Ten sam kontakt nie dzwoni dwa razy z rzędu. Lokalne (każdy klient ma własne połączenia), nic nie idzie przez sieć i nic nie płaci samo z siebie. Testy: tests/logic.mjs (blok "kontakty").
// ==========================================
const fin = (n) => typeof n === 'number' && Number.isFinite(n);
const clamp = (n, a, b) => Math.max(a, Math.min(b, n));
export const CONTACTS = [
    { id: 'dan',  name: 'Taxi Dan',     job: 'taxi',      line: 'Got a fare waiting, kid. Grab a taxi and be quick about it.' },
    { id: 'doc',  name: 'Doc Mercy',    job: 'ambulance', line: 'Emergency! A patient needs a ride. Take a van and do not stop.' },
    { id: 'fred', name: 'Freight Fred', job: 'delivery',  line: 'Crates to move across town. A truck, a clean run, good money.' }
];
export const CALL = {
    FIRST: [45, 90],      // sekundy spokoju do pierwszego połączenia
    GAP: [150, 300],      // przerwa między połączeniami
    DECLINE_GAP: 120,     // po odrzuceniu najwcześniej za tyle
    RING_T: 15,           // tyle sekund dzwoni
    CALM_MIN: 8           // tyle sekund bez gwiazdek, zanim zacznie się liczyć czas do połączenia
};
export const contactById = (id) => CONTACTS.find(c => c.id === id) || null;
export const contactForJob = (job) => CONTACTS.find(c => c.job === job) || null;
export const newCalls = (rand) => { const R = rand || Math.random; return { t: CALL.FIRST[0] + R() * (CALL.FIRST[1] - CALL.FIRST[0]), calm: 0, last: '', open: null, missed: 0 }; };
// Krok czasu: o = { busy (praca, runda, mutator, BUSTED, otwarty panel), stars }. Zwraca { st, call } (call = kontakt, gdy właśnie zadzwonił)
export function callStep(st0, dt, o, rand) {
    const R = rand || Math.random, d = clamp(+dt || 0, 0, 0.5), st = Object.assign({}, st0);
    if (st.open) {   // dzwoni: czas ucieka, bez odpowiedzi połączenie przepada
        st.open = Object.assign({}, st.open, { left: st.open.left - d });
        if (st.open.left <= 0) { st.open = null; st.missed++; st.t = CALL.DECLINE_GAP; st.calm = 0; return { st: st, call: null, ended: 'missed' }; }
        return { st: st, call: null };
    }
    if (o.busy || (o.stars | 0) > 0) { st.calm = 0; return { st: st, call: null }; }   // czas do połączenia stoi, gdy coś się dzieje
    st.calm += d; if (st.calm < CALL.CALM_MIN) return { st: st, call: null };
    st.t -= d; if (st.t > 0) return { st: st, call: null };
    const pool = CONTACTS.filter(c => c.id !== st.last), c = pool[Math.floor(R() * pool.length) % pool.length];
    st.open = { id: c.id, left: CALL.RING_T }; st.last = c.id; st.t = CALL.GAP[0] + R() * (CALL.GAP[1] - CALL.GAP[0]);
    return { st: st, call: c };
}
// Odpowiedź: accept = true zaczyna zlecenie (kontakt zwrócony), false wydłuża przerwę
export function answerCall(st0, accept) {
    if (!st0.open) return { st: st0, contact: null };
    const c = contactById(st0.open.id), st = Object.assign({}, st0, { open: null });
    if (!accept) { st.t = Math.max(st.t, CALL.DECLINE_GAP); st.calm = 0; }
    return { st: st, contact: accept ? c : null };
}
export const isRinging = (st) => !!(st && st.open);
export const ringFraction = (st) => st && st.open ? clamp(st.open.left / CALL.RING_T, 0, 1) : 0;
// Treść wyświetlana na panelu
export function callText(contact, job) { return { title: contact.name + ' is calling', line: contact.line, job: job ? job.name : '' }; }

// ----- kontrola spójności (test) -----
export function contactProblems(jobs) {
    const bad = [], ids = new Set();
    for (const c of CONTACTS) {
        if (ids.has(c.id)) bad.push('duplicate contact ' + c.id); ids.add(c.id);
        if (!jobs[c.job]) bad.push(c.id + ' offers an unknown job ' + c.job);
        if (!c.name || c.line.length > 90) bad.push(c.id + ' has a bad name or a line longer than 90 characters');
    }
    for (const t of Object.keys(jobs)) if (!CONTACTS.some(c => c.job === t)) bad.push('job ' + t + ' has no contact');
    if (!(CALL.FIRST[0] <= CALL.FIRST[1] && CALL.GAP[0] <= CALL.GAP[1])) bad.push('call timing ranges are reversed');
    // symulacja: w spokoju połączenie dzwoni w rozsądnym czasie i nie powtarza kontaktu
    let st = newCalls(() => 0.5), t = 0, last = '', calls = 0, same = 0;
    while (t < 3000) { const r = callStep(st, 0.5, { busy: false, stars: 0 }, () => 0.5); st = r.st; if (r.call) { calls++; if (r.call.id === last) same++; last = r.call.id; st = answerCall(st, false).st; } t += 0.5; }
    if (calls < 5 || calls > 40) bad.push('unexpected number of calls in 50 minutes: ' + calls);
    if (same) bad.push('the same contact called twice in a row');
    return bad;
}
