#!/usr/bin/env python3
"""Buduje podpisany APK na Meta Quest 3 z projektu Godot, bez Android SDK i bez licencji.
Użycie: python3 tools/quest3/build-apk.py --tools KATALOG [--out ../BagaBoo-Builds/Quest3] [--name BagaBoo-Quest3-Preview] [--key KLUCZ] [--pass-file PLIK]
Klucz i hasło leżą poza repozytorium. Skrypt nigdy nie nadpisuje istniejącego klucza i nie wypisuje hasła."""
import argparse, hashlib, os, re, secrets, shutil, subprocess, sys, tempfile, zipfile
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import axml

HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.abspath(os.path.join(HERE, '..', '..')); PROJECT = os.path.join(ROOT, 'godot', 'BagaBooQuest')
a = argparse.ArgumentParser(); a.add_argument('--tools', default=os.path.expanduser('~/.bagaboo-quest3')); a.add_argument('--out', default=os.path.join(ROOT, '..', 'BagaBoo-Builds', 'Quest3')); a.add_argument('--name', default='BagaBoo-Quest3-Preview')
a.add_argument('--key', default=os.path.expanduser('~/.bagaboo-quest3-key/bagaboo-quest3.p12')); a.add_argument('--pass-file', default=os.path.expanduser('~/.bagaboo-quest3-key/password.txt')); a.add_argument('--godot'); a.add_argument('--loader'); o = a.parse_args()
out = os.path.abspath(o.out); assert not out.startswith(ROOT + os.sep), 'APK musi powstać poza repozytorium'; os.makedirs(out, exist_ok=True)
godot = o.godot or next(os.path.join(d, f) for d, _, fs in os.walk(os.path.join(o.tools, 'godot')) for f in fs if f.endswith('_linux.x86_64')); loader = o.loader or os.path.join(o.tools, 'dl', 'loader.aar')


def run(*c, **k): return subprocess.run(c, check=True, text=True, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, **k).stdout


if not os.path.exists(o.key):
    os.makedirs(os.path.dirname(o.key), mode=0o700, exist_ok=True); assert not os.path.exists(o.pass_file), 'jest hasło, a nie ma klucza: sprawdź kopię klucza'
    with open(os.open(o.pass_file, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600), 'w') as f: f.write(secrets.token_urlsafe(32))
    run('keytool', '-genkeypair', '-keystore', o.key, '-storetype', 'PKCS12', '-alias', 'bagaboo', '-keyalg', 'RSA', '-keysize', '4096', '-validity', '12000', '-dname', 'CN=BagaBoo Quest3', '-storepass:file', o.pass_file, '-keypass:file', o.pass_file); os.chmod(o.key, 0o600); print('Utworzono nowy klucz podpisu poza repozytorium. Zrób jego kopię.')

with tempfile.TemporaryDirectory() as t:
    raw, patched, aligned = (os.path.join(t, f) for f in ('raw.apk', 'patched.apk', 'aligned.apk'))
    log = subprocess.run([godot, '--headless', '--path', PROJECT, '--export-release', 'Quest', raw], text=True, stdout=subprocess.PIPE, stderr=subprocess.STDOUT); bad = [l for l in log.stdout.splitlines() if re.search(r'export|dotnet|error CS|Cannot|Fail|SCRIPT|SHADER', l, re.I) and 'ERROR' in l.upper() and 'OpenXR' not in l and 'EditorSettings not instantiated' not in l]
    if log.returncode or bad or not os.path.exists(raw): print(log.stdout[-6000:]); sys.exit('Eksport nie powiódł się: ' + '; '.join(bad[:5]))
    with zipfile.ZipFile(raw) as src, zipfile.ZipFile(patched, 'w') as dst, zipfile.ZipFile(loader) as aar:
        for i in src.infolist():   # assets pakujemy też tekstury (Godot zostawia je luzem), resources.arsc musi zostać bez kompresji
            if i.filename.startswith('META-INF/') and re.search(r'\.(SF|RSA|DSA|EC|MF)$', i.filename): continue
            b = src.read(i)
            if i.filename == 'AndroidManifest.xml': b = axml.write(axml.quest(axml.read(b)))
            dst.writestr(zipfile.ZipInfo(i.filename, (1981, 1, 1, 0, 0, 0)), b, zipfile.ZIP_DEFLATED if i.filename.startswith('assets/') else i.compress_type, 6)
        dst.writestr(zipfile.ZipInfo('lib/arm64-v8a/libopenxr_loader.so', (1981, 1, 1, 0, 0, 0)), aar.read('jni/arm64-v8a/libopenxr_loader.so'), zipfile.ZIP_DEFLATED, 9)
    run('zipalign', '-p', '-f', '4', patched, aligned); apk = os.path.join(out, o.name + '.apk')
    run('apksigner', 'sign', '--ks', o.key, '--ks-type', 'PKCS12', '--ks-key-alias', 'bagaboo', '--ks-pass', 'file:' + o.pass_file, '--v1-signing-enabled', 'false', '--v2-signing-enabled', 'true', '--v3-signing-enabled', 'true', '--out', apk, aligned)

# Kontrola gotowego pliku
sig = run('apksigner', 'verify', '--verbose', '--print-certs', apk); assert 'Verified using v2 scheme (APK Signature Scheme v2): true' in sig and 'v3 scheme (APK Signature Scheme v3): true' in sig, sig
run('zipalign', '-c', '-p', '4', apk); info = run('aapt', 'dump', 'badging', apk); tree = run('aapt', 'dump', 'xmltree', apk, 'AndroidManifest.xml'); names = zipfile.ZipFile(apk).namelist()
for need in ('com.oculus.intent.category.VR', 'org.khronos.openxr.intent.category.IMMERSIVE_HMD', 'org.khronos.openxr.runtime_broker', 'android.hardware.vr.headtracking', 'quest3|quest3s'): assert need in tree, 'brak w manifeście: ' + need
for need in ('libgodot_android.so', 'libopenxr_loader.so', 'libmonosgen-2.0.so', 'libwebrtc_native.android.template_release.arm64.so'): assert 'lib/arm64-v8a/' + need in names, 'brak biblioteki: ' + need
assert any(n.endswith('BagaBoo.dll') or n.endswith('BagaBoo.dll.so') for n in names), 'brak kodu gry'; assert not [n for n in names if re.search(r'\.(keystore|p12|jks)$|password|export_credentials', n)], 'w APK jest plik klucza'
assert {n.split('/')[1] for n in names if n.startswith('lib/')} == {'arm64-v8a'}, 'obce architektury'
sha = hashlib.file_digest(open(apk, 'rb'), 'sha256').hexdigest(); open(apk + '.sha256', 'w').write(f'{sha}  {o.name}.apk\n')
print(re.search(r"package:.*", info)[0]); print(re.search(r'Signer #1 certificate SHA-256.*', sig)[0]); print(f'{apk}\n{os.path.getsize(apk) / 1e6:.1f} MB, SHA-256 {sha}\nPodpis v2 i v3: PASS, manifest VR: PASS, biblioteki: PASS')
