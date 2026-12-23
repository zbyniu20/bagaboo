// Jednorazowy klucz testowy utworzony ORYGINALNYM kodem gry WWW (core/staffkey.js), żeby sprawdzić, że Quest czyta taki sam eksport i te same dowody.
//   node tools/quest3/golden/staffkey.mjs plik.json                 nowy klucz, PIN i dowód
//   node tools/quest3/golden/staffkey.mjs plik.json --check DOWÓD   dowód podpisany w C# sprawdza oryginalny kod i dopiero wtedy trafia do pliku
// To nie jest klucz nikogo z ekipy: powstaje w pamięci tego skryptu.
import { readFileSync, writeFileSync } from 'node:fs';
import '../../../tests/node-setup.mjs';
const box = {}; globalThis.localStorage = { getItem: (k) => box[k] ?? null, setItem: (k, v) => { box[k] = String(v); }, removeItem: (k) => { delete box[k]; } };
const { STAFF_KEYS } = await import('../../../core/config.js'); const K = await import('../../../core/staffkey.js');
const [file, flag, proof] = process.argv.slice(2); const b64 = (s) => Buffer.from(s, 'base64url').toString();
const parse = (t) => { const p = t.split('.'); return { head: p[0], body: p[1], sig: p[2], claims: JSON.parse(b64(p[1])) }; };
if (flag === '--check') {
    const g = JSON.parse(readFileSync(file, 'utf8')); STAFF_KEYS.boyisgamer = JSON.parse(g.exported).pub; const nick = await K.verifyLocal(parse(proof), g.audience, g.nonce);
    if (nick !== g.nick) { console.error('Oryginał odrzucił dowód z C#'); process.exit(1); } g.csharpProof = proof; writeFileSync(file, JSON.stringify(g, null, 1) + '\n'); console.log('Oryginał przyjął dowód z C#');
} else {
    const nick = 'BoyIsGamer', pin = '482615', audience = 'bagaboo-q3-test', nonce = '0123456789abcdef', made = await K.createKey(nick, pin); STAFF_KEYS.boyisgamer = made.pub;
    writeFileSync(file, JSON.stringify({ note: 'klucz testowy, niczyj', nick, pin, audience, nonce, exported: K.exportKey(), webProof: await K.signProof(audience, nonce, 100 * 365 * 24 * 3600) }, null, 1) + '\n');
}
