"""Odczyt i zapis binarnego AndroidManifest.xml (AXML): tylko tyle, ile trzeba, by dodać wpisy Questa bez Android SDK."""
import struct

ANDROID = 'http://schemas.android.com/apk/res/android'
IDS = {'name': 0x01010003, 'value': 0x01010024, 'required': 0x0101028e, 'version': 0x01010519, 'authorities': 0x01010018}
NONE = 0xffffffff


class Node:
    def __init__(self, name, attrs=None, children=None, ns=None):
        self.name, self.attrs, self.children, self.ns = name, attrs or [], children or [], ns   # attrs: (ns, nazwa, resid, typ, wartość)

    def get(self, name): return next((a[4] for a in self.attrs if a[1] == name), None)
    def all(self, name): return [c for c in self.children if c.name == name]


def element(tag, children=None, **attrs):
    out = []
    for k, v in attrs.items():
        t, d = (0x12, NONE if v else 0) if isinstance(v, bool) else (0x10, v) if isinstance(v, int) else (3, v)
        out.append((ANDROID, k, IDS[k], t, d))
    return Node(tag, out, children)


def _strings(b):
    n, _, flags, start, _ = struct.unpack_from('<5I', b, 8); out = []
    for i in range(n):
        o = start + struct.unpack_from('<I', b, 28 + i * 4)[0]
        if flags & 256:
            def size(o): return (((b[o] & 127) << 8) | b[o + 1], o + 2) if b[o] & 128 else (b[o], o + 1)
            _, o = size(o); k, o = size(o); out.append(b[o:o + k].decode('utf-8'))
        else:
            k, = struct.unpack_from('<H', b, o); o += 2
            if k & 0x8000: k = ((k & 0x7fff) << 16) | struct.unpack_from('<H', b, o)[0]; o += 2
            out.append(b[o:o + k * 2].decode('utf-16-le'))
    return out


def read(b):
    assert struct.unpack_from('<H', b, 0)[0] == 3, 'to nie jest binarny XML'
    pos, st, ids, root, stack = 8, [], [], None, []
    while pos < len(b):
        t, head, size = struct.unpack_from('<HHI', b, pos); c = b[pos:pos + size]; pos += size
        if t == 1: st = _strings(c)
        elif t == 0x180: ids = list(struct.unpack_from('<%dI' % ((size - 8) // 4), c, 8))
        elif t == 0x102:
            ns, name, astart, asize, count = struct.unpack_from('<IIHHH', c, 16); node = Node(st[name], ns=None if ns == NONE else st[ns])
            for i in range(count):
                ns, nm, raw, _, _, typ, data = struct.unpack_from('<IIIHBBI', c, 16 + astart + i * asize)
                node.attrs.append((None if ns == NONE else st[ns], st[nm], ids[nm] if nm < len(ids) else 0, typ, st[data] if typ == 3 else data))
            if stack: stack[-1].children.append(node)
            else: root = node
            stack.append(node)
        elif t == 0x103: stack.pop()
    return root


def write(root):
    named, plain = [], []

    def visit(n):
        n.attrs.sort(key=lambda a: a[2] or NONE)   # system szuka atrybutów po rosnących numerach zasobów
        for s in (n.name, n.ns): s is not None and s not in plain and plain.append(s)
        for ns, name, rid, typ, v in n.attrs:
            if rid: (name, rid) in named or named.append((name, rid))
            elif name not in plain: plain.append(name)
            if typ == 3 and v not in plain: plain.append(v)
        for c in n.children: visit(c)
    plain += ['android', ANDROID]; visit(root); named.sort(key=lambda a: a[1])
    text = [n for n, _ in named] + plain; at = {n: i for i, n in reversed(list(enumerate(plain, len(named))))}; rid = {k: i for i, k in enumerate(named)}
    data, off = b'', []
    for s in text: off.append(len(data)); u = s.encode('utf-16-le'); assert len(u) < 0xffff; data += struct.pack('<H', len(u) // 2) + u + b'\0\0'
    data += b'\0' * (-len(data) % 4); start = 28 + 4 * len(text)
    out = struct.pack('<HHI5I', 1, 28, start + len(data), len(text), 0, 0, start, 0) + struct.pack('<%dI' % len(off), *off) + data
    out += struct.pack('<HHI', 0x180, 8, 8 + 4 * len(named)) + struct.pack('<%dI' % len(named), *[r for _, r in named])
    def chunk(t, body): return struct.pack('<HHIII', t, 16, 16 + len(body), 1, NONE) + body
    def ref(s): return NONE if s is None else at[s]

    def emit(n):
        b = struct.pack('<IIHHHHHH', ref(n.ns), at[n.name], 20, 20, len(n.attrs), 0, 0, 0)
        for ns, name, r, typ, v in n.attrs: d = at[v] if typ == 3 else v; b += struct.pack('<IIIHBBI', ref(ns), rid[name, r] if r else at[name], d if typ == 3 else NONE, 8, 0, typ, d)
        return chunk(0x102, b) + b''.join(emit(c) for c in n.children) + chunk(0x103, struct.pack('<II', ref(n.ns), at[n.name]))
    ns = struct.pack('<II', at['android'], at[ANDROID]); out += chunk(0x100, ns) + emit(root) + chunk(0x101, ns)
    return struct.pack('<HHI', 3, 8, 8 + len(out)) + out


def quest(root):
    """Dopisuje do manifestu to samo, co wtyczki OpenXR i Meta dla Godota przy budowaniu przez Gradle."""
    app = root.all('application')[0]; have = {p.get('name') for p in root.all('uses-permission')}; xr = 'org.khronos.openxr.'
    front = [element('uses-permission', name=p) for p in (xr + 'permission.OPENXR', xr + 'permission.OPENXR_SYSTEM') if p not in have]
    front += [element('uses-feature', name='android.hardware.vr.headtracking', required=True, version=1), element('uses-feature', name='android.hardware.microphone', required=False)]
    front += [Node('queries', children=[element('provider', authorities=xr + 'runtime_broker;' + xr + 'system_runtime_broker')] + [Node('intent', children=[element('action', name=xr + s)]) for s in ('OpenXRRuntimeService', 'OpenXRApiLayerService')])]
    i = root.children.index(app); root.children[i:i] = front
    app.children += [element('meta-data', name='com.oculus.supportedDevices', value='quest3|quest3s'), element('meta-data', name='com.oculus.vr.focusaware', value=True)]
    for f in root.all('uses-feature'):   # Godot zapisuje wartości swoich cech jako tekst
        f.attrs = [(n, k, r, 0x12, NONE if v == 'true' else 0) if k == 'required' and t == 3 else (n, k, r, 0x10, int(v, 0)) if k == 'version' and t == 3 else (n, k, r, t, v) for n, k, r, t, v in f.attrs]
    launch = [f for a in app.children if a.name in ('activity', 'activity-alias') for f in a.all('intent-filter') if any(c.get('name') == 'android.intent.category.LAUNCHER' for c in f.all('category'))]
    assert len(launch) == 1, 'oczekiwany jeden filtr LAUNCHER'
    launch[0].children += [element('category', name='com.oculus.intent.category.VR'), element('category', name=xr + 'intent.category.IMMERSIVE_HMD')]
    return root
