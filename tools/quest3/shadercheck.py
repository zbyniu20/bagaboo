#!/usr/bin/env python3
"""Kompiluje shadery gry do SPIR-V kompilatorem DXC z instalacji Unity (wariant Vulkan, zwykły i stereo multiview), bez uruchamiania edytora.
Nie sprawdza bloku Properties ani stanów renderowania. Użycie: python3 tools/quest3/shadercheck.py <katalog Editor>"""
import ctypes as C, glob, os, re, subprocess, sys, tempfile, uuid
from concurrent.futures import ThreadPoolExecutor
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '../..')); ED = os.path.abspath(sys.argv[1]); SH = ROOT + '/unity/BagaBooQuest/Assets/BagaBoo/Resources/Shaders'
work = tempfile.mkdtemp(); os.symlink(ED + '/Data/Resources/PackageManager/BuiltInPackages', work + '/Packages')
inc = next(p for p in (ED + '/Data/CGIncludes', ED + '/Data/Resources/CGIncludes') if os.path.isdir(p))
def flat(src, name, defs):
    f = f'{work}/{name}.hlsl'; open(f, 'w').write(src); p = subprocess.run(['cpp', '-P', '-undef', '-nostdinc', '-x', 'assembler-with-cpp', '-I', work, '-I', SH, '-I', inc] + ['-D' + d for d in defs] + [f], capture_output=True, text=True)
    e = [l for l in p.stderr.splitlines() if 'error' in l]; return p.stdout, e
class Buf(C.Structure): _fields_ = [('p', C.c_void_p), ('n', C.c_size_t), ('enc', C.c_uint32)]
lib = C.CDLL(ED + '/Data/Tools/libdxcompiler.so'); G = lambda s: (C.c_char * 16).from_buffer_copy(uuid.UUID(s).bytes_le)
def call(o, i, *a, r=C.c_int32): vt = C.cast(o, C.POINTER(C.POINTER(C.c_void_p)))[0]; return C.CFUNCTYPE(r, C.c_void_p, *[type(x) if not isinstance(x, C._Pointer) else C.c_void_p for x in a])(vt[i])(o, *[C.cast(x, C.c_void_p) if isinstance(x, C._Pointer) else x for x in a])
def dxc(text, stage, entry):
    comp = C.c_void_p(); assert lib.DxcCreateInstance(G('73e22d93-e6ce-47f3-b5bf-f0664f39c1b0'), G('228B4687-5A6A-4730-900C-9702B2203F54'), C.byref(comp)) == 0
    raw = text.encode(); b = Buf(C.cast(C.c_char_p(raw), C.c_void_p), len(raw), 65001); args = ['-E', entry, '-T', stage, '-spirv', '-fspv-target-env=vulkan1.1', '-HV', '2018', '-Wno-conversion', '-Wno-parentheses-equality']
    arr = (C.c_wchar_p * len(args))(*args); res = C.c_void_p(); hr = call(comp, 3, C.pointer(b), C.cast(arr, C.c_void_p), C.c_uint32(len(args)), C.c_void_p(None), C.c_char_p(G('58346CDA-DDE7-4497-9461-6F87AF5E0659').raw), C.pointer(res))
    if hr: return ['Compile zwrócił 0x%08x' % (hr & 0xffffffff)], 0
    st = C.c_int32(); call(res, 3, C.pointer(st)); err = C.c_void_p(); call(res, 5, C.pointer(err)); msg = ''
    if err.value: ptr = call(err, 3, r=C.c_void_p); n = call(err, 4, r=C.c_size_t); msg = C.string_at(ptr, n).decode(errors='replace') if ptr and n else ''
    size = 0
    if st.value == 0: ob = C.c_void_p(); call(res, 4, C.pointer(ob)); size = call(ob, 4, r=C.c_size_t)
    if st.value: return [l for l in msg.splitlines() if 'error' in l] or [msg[:300] or 'błąd bez opisu'], 0
    return [] if size > 400 else ['pusty wynik: ' + msg[:300]], size
assert dxc('float4 vert() : SV_Position { return brak; }', 'vs_6_0', 'vert')[0], 'kompilator nie zgłasza błędów'
BASE = ['SHADER_API_VULKAN=1', 'SHADER_API_MOBILE=1', 'UNITY_COMPILER_DXC=1', 'SHADER_TARGET=45', 'UNITY_VERSION=60000331', 'UNITY_NO_DXT5nm=1', 'UNITY_REVERSED_Z_UNUSED=1', 'SHADER_AVAILABLE_COMPUTE=1', 'UNITY_PASS_FORWARD=1']; STEREO = ['STEREO_MULTIVIEW_ON=1', 'UNITY_STEREO_MULTIVIEW_ENABLED_UNUSED=1']
bad = 0
for path in sorted(glob.glob(SH + '/*.shader')):
    for k, body in enumerate(re.findall(r'HLSLPROGRAM(.*?)ENDHLSL', open(path).read(), re.S)):
        body = re.sub(r'#pragma.*', '', body)
        for name, extra in (('zwykły', []), ('stereo', STEREO)):
            for stage, entry, d in (('vs_6_0', 'vert', 'SHADER_STAGE_VERTEX=1'), ('ps_6_0', 'frag', 'SHADER_STAGE_FRAGMENT=1')):
                t, e = flat(body, f'{os.path.basename(path)}{k}{stage}{len(extra)}', BASE + extra + [d]); size = 0
                if not e: e, size = dxc(t, stage, entry)
                print('ok  ' if not e else 'BŁĄD', os.path.basename(path), name, entry, size, 'B'); bad += bool(e)
                for l in e[:6]: print('    ', l[:260])
sys.exit(bad > 0)
