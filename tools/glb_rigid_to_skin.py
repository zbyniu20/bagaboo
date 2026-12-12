#!/usr/bin/env python3
"""Zamienia model GLB z sztywnych segmentów (osobna siatka na kość, animacja po węzłach) w JEDNĄ siatkę ze szkieletem:
po jednej prymitywnej siatce na materiał (3 wywołania rysowania zamiast ~19), każdy wierzchołek z wagą 1 do węzła, który go niósł. Animacje zostają bez zmian
(kanały dalej celują w te same węzły, które są teraz kośćmi). Dodatkowo `--run K` dopisuje klip Run (kopia Stalk_Walk przyspieszona K razy), a `--extras` klipy Scream i Listen (proste pozy na kościach).
Użycie: python3 tools/glb_rigid_to_skin.py wejście.glb wyjście.glb [--run 1.8] [--extras]"""
import json, struct, sys
import numpy as np

CT = {5120: np.int8, 5121: np.uint8, 5122: np.int16, 5123: np.uint16, 5125: np.uint32, 5126: np.float32}
NC = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4, 'MAT4': 16}

def load(p):
    b = open(p, 'rb').read(); jl = struct.unpack('<I', b[12:16])[0]; j = json.loads(b[20:20 + jl]); o = 20 + jl
    bl = struct.unpack('<I', b[o:o + 4])[0]; return j, b[o + 8:o + 8 + bl]

def read(j, bin_, i):
    a = j['accessors'][i]; bv = j['bufferViews'][a['bufferView']]; dt = np.dtype(CT[a['componentType']]); n = NC[a['type']]
    off = bv.get('byteOffset', 0) + a.get('byteOffset', 0); stride = bv.get('byteStride')
    if stride and stride != dt.itemsize * n:
        raw = np.frombuffer(bin_, np.uint8, a['count'] * stride, off).reshape(a['count'], stride)[:, :dt.itemsize * n].copy()
        return raw.view(dt).reshape(a['count'], n)
    return np.frombuffer(bin_, dt, a['count'] * n, off).reshape(a['count'], n).copy()

def trs(n):
    t = np.array(n.get('translation', [0, 0, 0]), float); q = n.get('rotation', [0, 0, 0, 1]); s = np.array(n.get('scale', [1, 1, 1]), float)
    x, y, z, w = q; R = np.array([[1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)], [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)], [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]])
    M = np.eye(4); M[:3, :3] = R * s; M[:3, 3] = t; return M

def main():
    src, dst = sys.argv[1], sys.argv[2]; run = float(sys.argv[sys.argv.index('--run') + 1]) if '--run' in sys.argv else 0
    j, bin_ = load(src); nodes = j['nodes']; world = [None] * len(nodes); parent = [-1] * len(nodes)
    for i, n in enumerate(nodes):
        for c in n.get('children', []): parent[c] = i
    def wm(i):
        if world[i] is None: world[i] = (wm(parent[i]) if parent[i] >= 0 else np.eye(4)) @ trs(nodes[i])
        return world[i]
    for i in range(len(nodes)): wm(i)
    joints = list(range(len(nodes))); jidx = {n: k for k, n in enumerate(joints)}
    groups = {}   # materiał -> listy
    for i, n in enumerate(nodes):
        if 'mesh' not in n: continue
        M = world[i]; NM = np.linalg.inv(M[:3, :3]).T
        for pr in j['meshes'][n['mesh']]['primitives']:
            at = pr['attributes']; P = read(j, bin_, at['POSITION']); N = read(j, bin_, at['NORMAL']) if 'NORMAL' in at else None
            C = read(j, bin_, at['COLOR_0']) if 'COLOR_0' in at else None; ca = j['accessors'][at['COLOR_0']] if C is not None else None
            if C is not None and ca['componentType'] != 5126: C = C.astype(np.float32) / (65535.0 if ca['componentType'] == 5123 else 255.0)
            I = read(j, bin_, pr['indices']).reshape(-1) if 'indices' in pr else np.arange(len(P), dtype=np.uint32)
            Pw = (np.c_[P, np.ones(len(P))] @ M.T)[:, :3]; Nw = None
            if N is not None: Nw = N @ NM.T; Nw /= np.maximum(np.linalg.norm(Nw, axis=1, keepdims=True), 1e-9)
            g = groups.setdefault(pr.get('material', 0), {'P': [], 'N': [], 'C': [], 'J': [], 'I': [], 'base': 0})
            g['P'].append(Pw.astype(np.float32)); g['N'].append(Nw.astype(np.float32) if Nw is not None else np.zeros_like(Pw, np.float32))
            if C is not None: g['C'].append(C.astype(np.float32) if C.shape[1] == 4 else np.c_[C, np.ones(len(C))].astype(np.float32))
            else: g['C'].append(np.ones((len(P), 4), np.float32))
            g['J'].append(np.full(len(P), jidx[i], np.uint8)); g['I'].append((I + g['base']).astype(np.uint32)); g['base'] += len(P)
    out = bytearray(); bvs = []; accs = []
    def add(arr, ctype, typ, target=None, minmax=False):
        while len(out) % 4: out.append(0)
        bvs.append({'buffer': 0, 'byteOffset': len(out), 'byteLength': arr.nbytes, **({'target': target} if target else {})}); out.extend(arr.tobytes())
        a = {'bufferView': len(bvs) - 1, 'componentType': ctype, 'count': len(arr), 'type': typ}
        if minmax: a['min'] = arr.min(axis=0).tolist(); a['max'] = arr.max(axis=0).tolist()
        accs.append(a); return len(accs) - 1
    prims = []
    for mat, g in groups.items():
        P = np.concatenate(g['P']); N = np.concatenate(g['N']); C = np.concatenate(g['C']); J = np.concatenate(g['J']); I = np.concatenate(g['I'])
        J4 = np.zeros((len(P), 4), np.uint8); J4[:, 0] = J; W = np.zeros((len(P), 4), np.float32); W[:, 0] = 1
        prims.append({'attributes': {'POSITION': add(P, 5126, 'VEC3', 34962, True), 'NORMAL': add(N, 5126, 'VEC3', 34962), 'COLOR_0': add(C, 5126, 'VEC4', 34962), 'JOINTS_0': add(J4, 5121, 'VEC4', 34962), 'WEIGHTS_0': add(W, 5126, 'VEC4', 34962)},
                      'indices': add(I.reshape(-1, 1)[:, 0:1].reshape(-1), 5125, 'SCALAR', 34963), 'material': mat})
    ibm = np.stack([np.linalg.inv(world[n]).T.reshape(16) for n in joints]).astype(np.float32)   # glTF: kolumnowo
    skin = {'joints': joints, 'inverseBindMatrices': add(ibm, 5126, 'MAT4'), 'skeleton': 0}
    # animacje: przepisujemy tylko dane próbników
    anims = json.loads(json.dumps(j.get('animations', [])))
    if run:
        w = next((a for a in anims if 'walk' in a['name'].lower()), None)
        if w: r = json.loads(json.dumps(w)); r['name'] = 'Run'; r['_speed'] = run; anims.append(r)
    extras = []
    if '--extras' in sys.argv:   # Scream i Listen (gra wymaga ich w każdym modelu, patrz tests/logic.mjs "monsters"): proste pozy na kościach, wyliczone z pozy spoczynkowej
        def qmul(a, b):
            x1, y1, z1, w1 = a; x2, y2, z2, w2 = b
            return [w1 * x2 + x1 * w2 + y1 * z2 - z1 * y2, w1 * y2 - x1 * z2 + y1 * w2 + z1 * x2, w1 * z2 + x1 * y2 - y1 * x2 + z1 * w2, w1 * w2 - x1 * x2 - y1 * y2 - z1 * z2]
        def ax(axis, ang):
            h = ang / 2; sn = np.sin(h); return [axis[0] * sn, axis[1] * sn, axis[2] * sn, float(np.cos(h))]
        byname = {n.get('name'): i for i, n in enumerate(nodes)}
        def clip(name, dur, poses):   # poses: { węzeł: kwaternion delta }, czas 0 -> 0,25 -> 0,75 -> koniec (spoczynek, poza, poza, spoczynek)
            ts = np.array([0, 0.25 * dur, 0.75 * dur, dur], np.float32); samp = []; chans = []
            for nm, d in poses.items():
                i = byname[nm]; rest = nodes[i].get('rotation', [0, 0, 0, 1]); tgt = qmul(rest, d)
                vals = np.array([rest, tgt, tgt, rest], np.float32)
                samp.append({'input': add(ts, 5126, 'SCALAR'), 'output': add(vals, 5126, 'VEC4'), 'interpolation': 'LINEAR'}); accs[samp[-1]['input']]['min'] = [0.0]; accs[samp[-1]['input']]['max'] = [float(dur)]
                chans.append({'sampler': len(samp) - 1, 'target': {'node': i, 'path': 'rotation'}})
            extras.append({'name': name, 'samplers': samp, 'channels': chans})
        clip('Scream', 1.5, {'Neck': ax([1, 0, 0], -0.5), 'Head': ax([1, 0, 0], -0.3), 'LeftShoulder': ax([0, 0, 1], 1.1), 'RightShoulder': ax([0, 0, 1], -1.1), 'Torso': ax([1, 0, 0], -0.15)})
        clip('Listen', 2.4, {'Head': ax([0, 0, 1], 0.45), 'Neck': ax([0, 1, 0], 0.35), 'Torso': ax([0, 0, 1], -0.08)})
    for a in anims:
        sp = a.pop('_speed', 1.0)
        for s in a['samplers']:
            tin = read(j, bin_, s['input']).reshape(-1).astype(np.float32) / sp; vals = read(j, bin_, s['output']).astype(np.float32)
            s['input'] = add(tin, 5126, 'SCALAR'); accs[s['input']]['min'] = [float(tin.min())]; accs[s['input']]['max'] = [float(tin.max())]
            s['output'] = add(vals, 5126, {1: 'SCALAR', 3: 'VEC3', 4: 'VEC4'}[vals.shape[1]])
    nn = [{k: v for k, v in n.items() if k != 'mesh'} for n in nodes]; nn.append({'name': 'MonsterSkinned', 'mesh': 0, 'skin': 0})
    scene = [0, len(nn) - 1]
    new = {'asset': {'version': '2.0', 'generator': 'tools/glb_rigid_to_skin.py'}, 'scene': 0, 'scenes': [{'name': j['scenes'][0].get('name', 'Scene'), 'nodes': scene}], 'nodes': nn,
           'meshes': [{'name': 'mannequin', 'primitives': prims}], 'skins': [skin], 'materials': j['materials'], 'accessors': accs, 'bufferViews': bvs, 'buffers': [{'byteLength': len(out)}], 'animations': anims + extras}
    js = json.dumps(new, separators=(',', ':')).encode(); js += b' ' * (-len(js) % 4); out += b'\0' * (-len(out) % 4)
    open(dst, 'wb').write(struct.pack('<4sII', b'glTF', 2, 12 + 8 + len(js) + 8 + len(out)) + struct.pack('<I4s', len(js), b'JSON') + js + struct.pack('<I4s', len(out), b'BIN\0') + bytes(out))
    print('ok', dst, len(out), 'B bin,', sum(len(g['I'][0]) if False else sum(len(x) for x in g['I']) for g in groups.values()) // 3, 'tris,', len(prims), 'prims')
main()
