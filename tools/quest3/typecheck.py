#!/usr/bin/env python3
"""Sprawdza typy warstwy Unity bez uruchamiania edytora: kompiluje pakiety z instalacji Unity i kod z Assets/BagaBoo w kolejności zależności asmdef.
To nie zastępuje kompilacji w Unity (nie obejmuje shaderów, IL2CPP ani importu). Użycie: python3 tools/quest3/typecheck.py <katalog Editor> <katalog roboczy>"""
import glob, json, os, re, subprocess, sys, tarfile
from concurrent.futures import ThreadPoolExecutor
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '../..')); ED, WORK = os.path.abspath(sys.argv[1]), os.path.abspath(sys.argv[2]); PM = ED + '/Data/Resources/PackageManager'; PROJ = ROOT + '/unity/BagaBooQuest'
def find(name):   # pakiet wbudowany albo archiwum dołączone do edytora
    p = f'{PM}/BuiltInPackages/{name}'
    if os.path.isdir(p): return p
    t = glob.glob(f'{PM}/Editor/{name}-[0-9]*.tgz')
    if not t: return None
    out = f'{WORK}/pk/{name}'
    if not os.path.isdir(out):
        os.makedirs(out)
        with tarfile.open(t[0]) as z: z.extractall(out, filter='data')
    return out + '/package'
asm, todo, done = {}, list(json.load(open(PROJ + '/Packages/manifest.json'))['dependencies']) + ['com.unity.ugui', 'com.unity.ext.nunit'], set(); dlls = []
def scan(base, strict):
    defs = []
    for d, sub, files in os.walk(base):
        sub[:] = [s for s in sub if not s.endswith('~') and not s.startswith('.')]
        for f in files:
            if f.endswith('.asmdef'): defs.append((d, json.load(open(os.path.join(d, f), encoding='utf-8-sig')), os.path.join(d, f)))
            if f.endswith('.dll') and 'Plugins' not in d and b'BSJB' in open(os.path.join(d, f), 'rb').read(): dlls.append(os.path.join(d, f))   # BSJB = biblioteka .NET, nie natywna
    dirs = {d for d, _, _ in defs}
    for d, a, path in defs:
        src = []
        for q, sub, files in os.walk(d): sub[:] = [s for s in sub if not s.endswith('~') and os.path.join(q, s) not in dirs]; src += [os.path.join(q, f) for f in files if f.endswith('.cs')]
        guid = re.search(r'guid: (\w+)', open(path + '.meta').read()).group(1) if os.path.exists(path + '.meta') else a['name']; asm[a['name']] = dict(a, src=src, guid=guid, strict=strict)
while todo:
    n = todo.pop()
    if n in done: continue
    done.add(n); p = find(n)
    if not p: print('brak pakietu w edytorze:', n); continue
    todo += json.load(open(p + '/package.json', encoding='utf-8-sig')).get('dependencies', {}); scan(p, False)
scan(PROJ + '/Assets/BagaBoo', True)
by = {a['guid']: n for n, a in asm.items()}; CSC = sorted(glob.glob('/usr/l*/dotnet/sdk/*/Roslyn/bincore/csc.dll'))[-1]; NET = ED + '/Data/NetStandard/ref/2.1.0/netstandard.dll'
managed = glob.glob(ED + '/Data/Managed/UnityEngine/*.dll'); base = glob.glob(ED + '/Data/NetStandard/compat/2.1.0/shims/**/*.dll', recursive=True) + [NET]
DEF = ['UNITY_EDITOR', 'UNITY_INCLUDE_TESTS', 'UNITY_ANDROID', 'UNITY_EDITOR_LINUX', 'ENABLE_VR', 'ENABLE_XR_MODULE', 'ENABLE_INPUT_SYSTEM', 'ENABLE_MONO', 'NET_STANDARD_2_1', 'NET_STANDARD', 'CSHARP_7_3_OR_NEWER', 'UNITY_INPUT_SYSTEM_ENABLE_XR', 'UNITY_INPUT_SYSTEM_ENABLE_VR', 'ENABLE_VR_MODULE', 'XR_MANAGEMENT_4_4_1_OR_NEWER', 'UNITY_6000'] + [f'UNITY_{y}_{m}_OR_NEWER' for y in range(2017, 2024) for m in range(1, 5)] + [f'UNITY_6000_{m}_OR_NEWER' for m in range(4)] + ['UNITY_6000_3', 'ENABLE_UNITY_COLLECTIONS_CHECKS', 'DEBUG', 'TRACE', 'UNITY_ASSERTIONS', 'UNITY_5_3_OR_NEWER']
ALIAS = {'Unity.ugui': 'UnityEngine.UI'}; VER = (6000, 3, 31)
def fits(e):   # wyrażenie wersji Unity z versionDefines: "6000.1.0b9" = od tej wersji, "[a,b)" = przedział
    v = [tuple(int(x) for x in re.findall(r'\d+', q)[:3]) for q in e.strip('[]() ').split(',')]
    if len(v) == 1: return v[0] <= VER if not e.startswith('[') else v[0] == VER
    return (not v[0] or v[0] <= VER) and (not v[1] or VER < v[1])
def refs(n): return [r for r in (by.get(q[5:]) if q.startswith('GUID:') else ALIAS.get(q, q) for q in asm[n].get('references', []) + (['UnityEditor.UI'] if n == 'Unity.InputSystem' else [])) if r in asm]
need = []
def visit(n):
    if n in need: return
    for r in refs(n): visit(r)
    need.append(n)
for n in ('BagaBoo.Core', 'BagaBoo.Game', 'BagaBoo.Editor', 'BagaBoo.Core.Tests'): visit(n)
os.makedirs(WORK + '/out', exist_ok=True); bad = {}
for n in need:
    a = asm[n]; out = f'{WORK}/out/{n}.dll'
    if not a['strict'] and os.path.exists(out): continue
    vd = [v['define'] for v in a.get('versionDefines', []) if v['name'] != 'Unity' and v['name'] in done or v['name'].startswith('com.unity.modules') or v['name'] == 'Unity' and fits(v['expression'])]
    r = [] if a.get('noEngineReferences') else managed; r = r + base + [f'{WORK}/out/{q}.dll' for q in need if q != n and os.path.exists(f'{WORK}/out/{q}.dll')] + [d for d in dlls if 'Newtonsoft' not in d or 'AOT' not in d]; seen, uniq = set(), []
    for d in r:
        if os.path.basename(d) not in seen: seen.add(os.path.basename(d)); uniq.append(d)
    rsp = f'{WORK}/out/{n}.rsp'; open(rsp, 'w').write('\n'.join(['-nologo', '-noconfig', '-nostdlib', '-target:library', '-langversion:9.0', '-unsafe', '-nowarn:0169,0649,0618,0612,0414,1701,1702,0436,3021,0672', f'-out:"{out}"', '-define:' + ';'.join(DEF + vd)] + [f'-r:"{d}"' for d in uniq] + [f'"{f}"' for f in a['src']]))
    p = subprocess.run(['dotnet', CSC, '@' + rsp], capture_output=True, text=True); e = sorted(set(l.replace(ROOT + '/', '') for l in p.stdout.splitlines() if re.search(r'\berror CS', l) or (a['strict'] and ': warning ' in l)))
    print(('ok  ' if not p.returncode else 'BŁĄD'), n, len(a['src']), 'plików'); 
    for l in e[:25 if a['strict'] else 6]: print('   ', re.sub(r'^\S*/package/|^\S*/BuiltInPackages/', '', l)[:220])
    if p.returncode: bad[n] = len(e)
sys.exit(1 if any(asm[n]['strict'] for n in bad) else 0)
