# Manekin (Quest 3): kanciasta lalka z osobnych części na stawach; ruch liczy kod gry (Game/Monster.cs), więc plik nie ma szkieletu ani animacji.
# Użycie: python art/quest3/mannequin.py <katalog wyjściowy> [mannequin|patient|gravedigger|warden|doll|furas|krampus]   (Python z modułem bpy). Wynik: <nazwa>.glb i podglądy.
# Odmiany mają te same stawy; różnią się barwami, grubością i dodatkami z EXTRA (ubranie, kapelusz, rogi, futro, ogon).
# Osie Blendera: twarz +Y, góra +Z, prawa strona +X, metry, stopy w zerze. Początek każdej części leży w jej stawie. Kolory: atrybut wierzchołków.
import sys, os, math, random
import bpy, bmesh
from mathutils import Vector, Matrix
OUT = sys.argv[1]; KIND = sys.argv[2] if len(sys.argv) > 2 else 'mannequin'; os.makedirs(OUT, exist_ok=True); bpy.ops.wm.read_factory_settings(use_empty=True); random.seed(7)
SKIN, DARK, JOINT, BLOOD, TOOTH, VOID = (.62, .55, .47), (.36, .30, .26), (.10, .085, .08), (.30, .015, .012), (.80, .74, .58), (.012, .008, .008)
EYE, BULK, BODY, HEAD, LIMB = (1, .05, .01), 1, 1, 1, None
if KIND == 'patient': SKIN, DARK, JOINT, LIMB = (.60, .64, .58), (.34, .38, .34), (.16, .15, .13), (.56, .60, .55)
if KIND == 'gravedigger': SKIN, DARK, JOINT, EYE, LIMB, BODY = (.50, .46, .36), (.12, .10, .08), (.09, .07, .05), (1, .42, .03), (.085, .068, .052), 1.12
if KIND == 'warden': SKIN, DARK, JOINT, LIMB, BULK = (.70, .64, .50), (.10, .08, .07), (.045, .038, .034), (.050, .042, .038), .92
if KIND == 'doll': SKIN, DARK, JOINT, LIMB, HEAD = (.84, .74, .68), (.50, .40, .36), (.20, .13, .11), (.80, .70, .64), 1.22
if KIND == 'furas': SKIN, DARK, JOINT, EYE, LIMB, BULK, BODY, HEAD = (.46, .37, .28), (.12, .095, .085), (.70, .64, .50), (.10, 1, .22), (.15, .115, .10), 1.75, 1.55, 1.55
if KIND == 'krampus': SKIN, DARK, JOINT, EYE, LIMB, BULK, BODY, HEAD = (.40, .25, .18), (.62, .56, .44), (.60, .54, .42), (1, .07, .02), (.135, .080, .052), 1.35, 1.28, 1.32
mat = bpy.data.materials.new('Doll'); mat.use_nodes = True; nt = mat.node_tree; a = nt.nodes.new('ShaderNodeAttribute'); a.attribute_name = 'Col'; bsdf = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED'); nt.links.new(a.outputs['Color'], bsdf.inputs['Base Color']); bsdf.inputs['Roughness'].default_value = .45
glow = bpy.data.materials.new('EyeGlow'); glow.use_nodes = True; gb = next(n for n in glow.node_tree.nodes if n.type == 'BSDF_PRINCIPLED'); gb.inputs['Base Color'].default_value = (*EYE, 1); gb.inputs['Emission Color'].default_value = (*EYE, 1); gb.inputs['Emission Strength'].default_value = 6
class Part:
    def __init__(s, name, origin, parent=None): s.name, s.o, s.parent, s.bm, s.cols = name, Vector(origin), parent, bmesh.new(), []; OBJ_P[name] = s; s.ly = s.bm.faces.layers.int.new('c')
    def face(s, vs, c):
        try: f = s.bm.faces.new(vs)
        except ValueError: return
        f[s.ly] = len(s.cols); s.cols.append(c)
    def loft(s, rings, col, sides=8, turn=0, shade=.10, plain=False):   # rings: (środek, promień w poprzek, promień w głąb, oś u, oś v)
        prev = None; k0 = 1 if plain or s.name in ('Head', 'Eyes', 'Lamp', 'Tail') else BODY if s.name in ('Torso', 'Hips') else BULK
        if not plain and col == SKIN and LIMB and s.name != 'Head': col = LIMB
        for c, ru, rv, u, v in rings:
            ring = [s.bm.verts.new(Vector(c) + Vector(u) * math.cos(t) * ru * k0 + Vector(v) * math.sin(t) * rv * k0) for t in (2 * math.pi * (k + .5 * turn) / sides for k in range(sides))]
            if prev:
                for k in range(sides): q = 1 + (random.random() - .5) * 2 * shade; s.face([prev[k], prev[(k + 1) % sides], ring[(k + 1) % sides], ring[k]], tuple(x * q for x in col))
            else: s.face(ring[::-1], col)
            prev = ring
        s.face(prev, col)
    def limb(s, a, b, prof, col, sides=7, plain=False):   # prof: (część długości, promień)
        a, b = Vector(a), Vector(b); d = (b - a).normalized(); u = d.cross(Vector((0, 1, 0))); u = (u if u.length > .1 else Vector((1, 0, 0))).normalized(); v = d.cross(u); s.loft([(a.lerp(b, t), r, r * 1.08, u, v) for t, r in prof], col, sides, plain=plain)
    def ball(s, c, r, col=JOINT, n=7): s.loft([(Vector(c) + Vector((0, 0, r * math.sin(t))), r * math.cos(t), r * math.cos(t), (1, 0, 0), (0, 1, 0)) for t in (-1.35, -.7, 0, .7, 1.35)], col, n, shade=.04)
    def tri(s, pts, c): s.face([s.bm.verts.new(p) for p in pts], c)
    def spike(s, a, b, r, col, sides=3): s.limb(a, b, [(0, r), (.5, r * .62), (1, r * .06)], col, sides, True)
    def skirt(s, rings, col, sides=10, torn=0):   # otwarta suknia lub płaszcz: (z, promień x, promień y, przesunięcie y); torn = postrzępiony dół
        prev = None
        for z, rx, ry, y in rings:
            ring = [s.bm.verts.new((math.cos(t) * rx, y + math.sin(t) * ry, z + (torn * (1 if k % 2 else -.4) * random.uniform(.5, 1) if (z, rx, ry, y) == rings[-1] else 0))) for k in range(sides) for t in [2 * math.pi * k / sides]]
            if prev:
                for k in range(sides):
                    q = 1 + (random.random() - .5) * .24; v = [prev[k], prev[(k + 1) % sides], ring[(k + 1) % sides], ring[k]]; c = tuple(x * q for x in col); s.face(v, c); w = [s.bm.verts.new((x.co.x * .94, y + (x.co.y - y) * .94, x.co.z)) for x in v]; s.face(w[::-1], tuple(x * .35 for x in c))
            prev = ring
    def make(s, m=mat):
        EXTRA(s); K = HEAD if s.name in ('Head', 'Eyes') else 1
        if KIND == 'mannequin': bmesh.ops.recalc_face_normals(s.bm, faces=s.bm.faces)
        else: bmesh.ops.recalc_face_normals(s.bm, faces=[f for f in s.bm.faces if not f.tag])
        me = bpy.data.meshes.new(s.name); cs = {f.index: f[s.ly] for f in s.bm.faces}; s.bm.faces.index_update(); cs = [f[s.ly] for f in s.bm.faces]
        for v in s.bm.verts: v.co = (v.co - s.o) * K
        s.bm.to_mesh(me); me.materials.append(m); at = me.color_attributes.new('Col', 'BYTE_COLOR', 'CORNER')
        for p in me.polygons:
            for l in p.loop_indices: at.data[l].color = (*s.cols[cs[p.index]], 1)
        ob = bpy.data.objects.new(s.name, me); bpy.context.collection.objects.link(ob); OBJ[s.name] = ob
        if s.parent: ob.parent = OBJ[s.parent.name]; ob.location = s.o - s.parent.o
        else: ob.location = s.o
        return ob
def EXTRA(s):
    U = random.uniform; n = s.name
    if KIND == 'patient':
        gown, band = (.34, .50, .52), (.66, .62, .52)
        if n == 'Torso':
            s.skirt([(1.545, .115, .080, -.008), (1.47, .200, .128, .0), (1.34, .196, .138, .01), (1.10, .185, .135, .008)], gown); s.limb((-.03, .150, 1.40), (.05, .146, 1.20), [(0, .010), (.3, .040), (.7, .028), (1, .006)], BLOOD, 6, True)
        if n == 'Hips': s.skirt([(1.12, .183, .134, .006), (.95, .215, .165, .0), (.72, .245, .200, .0)], gown, 10, .035)
        if n == 'Head':
            for k in range(3): z = 1.795 + k * .024; s.loft([((0, .004, z), .091 - k * .005, .106 - k * .006, X, Y), ((0, .004, z + .027), .088 - k * .008, .102 - k * .008, X, Y)], tuple(c * U(.85, 1.05) for c in band), 10, 1, .05, True)
            s.limb((-.075, .068, 1.80), (-.05, .108, 1.74), [(0, .012), (.5, .022), (1, .014)], BLOOD, 5, True)
        if n == 'Forearm_L': s.loft([((-.272, -.004, 1.08), .046, .048, X, Y), ((-.276, .008, .99), .043, .045, X, Y)], band, 7, 0, .1, True)
    if KIND == 'gravedigger':
        coat, hat = (.105, .078, .055), (.055, .045, .038)
        if n == 'Torso':
            s.skirt([(1.60, .085, .075, -.012), (1.545, .150, .105, -.008), (1.46, .235, .150, .0), (1.30, .215, .150, .008), (1.08, .200, .145, .006)], coat); s.spike((-.20, -.16, 1.62), (.24, -.17, .78), .017, (.20, .13, .07), 5)   # szpadel na plecach
            s.loft([((-.20, -.16, 1.60), .020, .012, X, Y), ((-.23, -.16, 1.68), .085, .012, X, Y), ((-.27, -.16, 1.80), .080, .010, X, Y), ((-.30, -.16, 1.88), .020, .006, X, Y)], (.20, .20, .20), 6, 0, .1, True); s.loft([((0, -.006, 1.545), .095, .090, X, Y), ((0, -.004, 1.585), .100, .096, X, Y), ((0, -.006, 1.615), .070, .070, X, Y)], (.24, .035, .025), 8, 0, .15, True)
        if n == 'Hips': s.skirt([(1.12, .200, .145, .004), (.92, .235, .185, .0), (.58, .285, .235, -.02)], coat, 10, .05)
        if n == 'Head': s.loft([((0, .0, 1.806), .200, .215, X, Y), ((0, .0, 1.822), .205, .220, X, Y), ((0, .0, 1.830), .108, .122, X, Y), ((0, -.004, 1.950), .096, .108, X, Y), ((0, -.008, 1.968), .060, .070, X, Y)], hat, 10, 0, .15)
        if n == 'Hand_L': s.limb((-.290, .046, .775), (-.290, .050, .690), [(0, .006), (1, .006)], (.10, .09, .08), 4, True); s.loft([((-.290, .050, .690), .052, .052, X, Y), ((-.290, .050, .668), .058, .058, X, Y)], (.10, .09, .08), 6, 0, .1, True); s.loft([((-.290, .050, .560), .058, .058, X, Y), ((-.290, .050, .540), .058, .058, X, Y)], (.10, .09, .08), 6, 0, .1, True)
    if KIND == 'warden':
        rag, bone = (.050, .040, .036), (.62, .54, .40)
        if n == 'Torso':
            s.skirt([(1.62, .100, .100, -.03), (1.55, .185, .125, -.012), (1.45, .255, .150, .0), (1.25, .215, .150, .0), (1.08, .190, .142, .0)], rag)
            for sx in (-1, 1):
                for k in range(3): s.spike((sx * (.16 + k * .03), -.03, 1.52 - k * .02), (sx * (.24 + k * .05), -.06, 1.66 - k * .05), .022, bone, 4)
            for k in range(9): t = math.pi * (k / 8); s.ball((math.cos(t) * .15, .02 + math.sin(t) * .125, 1.49 - math.sin(t) * .09), .019, bone, 5)   # naszyjnik z kości
        if n == 'Hips': s.skirt([(1.12, .190, .142, .0), (.90, .220, .175, -.01), (.50, .270, .225, -.03), (.26, .300, .260, -.05)], rag, 10, .09)
        if n == 'Head':
            for sx in (-1, 1):
                q = [Vector((sx * .060, -.005, 1.835)), Vector((sx * .135, -.020, 1.880)), Vector((sx * .180, -.010, 1.965)), Vector((sx * .165, .030, 2.060)), Vector((sx * .120, .075, 2.120))]
                for k in range(4): s.limb(q[k], q[k + 1], [(0, .030 - k * .0065), (1, .0235 - k * .0065)], tuple(c * (.55 + .12 * k) for c in bone), 6, True)
            s.skirt([(1.895, .040, .050, -.03), (1.865, .095, .105, -.030), (1.74, .118, .100, -.062), (1.60, .125, .095, -.055)], rag, 10, .02)
    if KIND == 'doll':
        dress, hair, trim = (.36, .055, .075), (.13, .060, .030), (.62, .52, .42)
        if n == 'Torso':
            s.skirt([(1.545, .105, .078, -.008), (1.47, .200, .124, .0), (1.32, .172, .124, .008), (1.10, .150, .112, .004)], dress); s.loft([((0, -.006, 1.525), .135, .098, X, Y), ((0, -.006, 1.560), .100, .080, X, Y)], trim, 10, 0, .08, True)
            for sx in (-1, 1): s.ball((sx * .205, -.004, 1.47), .074, dress, 7)
        if n == 'Hips': s.skirt([(1.12, .150, .112, .004), (1.02, .225, .185, .0), (.84, .330, .290, .0), (.70, .375, .335, .0)], dress, 14, .012); s.skirt([(.76, .335, .300, .0), (.665, .385, .345, .0)], trim, 14, .02)
        if n == 'Head':
            s.skirt([(1.895, .030, .036, -.012), (1.872, .078, .084, -.012), (1.80, .102, .110, -.016), (1.70, .098, .072, -.052), (1.60, .080, .050, -.060)], hair, 10, .012)
            for sx in (-1, 1):
                for k in range(3): s.ball((sx * (.128 + k * .012), -.02, 1.785 - k * .066), .046 - k * .008, hair, 6)
                s.spike((sx * .095, -.01, 1.835), (sx * .150, .0, 1.885), .026, dress, 4); s.spike((sx * .095, -.01, 1.835), (sx * .150, .0, 1.800), .026, dress, 4)
                y = fy(sx * .052, 1.71) + .002; s.tri([(sx * .052 + .014 * math.cos(t), y, 1.712 + .014 * math.sin(t)) for t in (0, 1.05, 2.1, 3.14, 4.2, 5.25)], (.62, .16, .14))
    if KIND in ('furas', 'krampus'):
        fur, mid, cream = ((.15, .115, .10), (.27, .21, .165), (.52, .43, .32)) if KIND == 'furas' else ((.125, .075, .050), (.22, .135, .088), (.40, .28, .19))
        def coat(a, b, r, m, ln):
            a, b = Vector(a), Vector(b); d = (b - a).normalized(); u = d.cross(Vector((0, 1, 0))); u = (u if u.length > .1 else Vector((1, 0, 0))).normalized(); v = d.cross(u)
            for k in range(m): t = 2.4 * k; w = u * math.cos(t) + v * math.sin(t); c = a.lerp(b, (k + .5) / m) + w * r * .85; s.spike(c, c + (w * .75 + d * .8).normalized() * ln * U(.7, 1.2), r * .34, tuple(x * U(.8, 1.2) for x in (mid if k % 3 == 0 else fur)))
        sx = -1 if n.endswith('_L') else 1
    if KIND == 'krampus':
        bone, iron, gold, sack = (.70, .62, .46), (.16, .16, .18), (.78, .52, .10), (.34, .22, .12)
        if n == 'Torso':
            coat((0, 0, 1.54), (0, 0, 1.14), .205, 40, .17); s.loft([((0, -.17, 1.10), .10, .08, X, Y), ((0, -.26, 1.18), .20, .16, X, Y), ((0, -.29, 1.34), .23, .18, X, Y), ((0, -.24, 1.50), .15, .12, X, Y), ((0, -.20, 1.58), .055, .05, X, Y), ((0, -.21, 1.66), .10, .085, X, Y)], sack, 9, 0, .16, True)   # worek na plecach
            for k in range(22): t = 2 * math.pi * k / 22; s.ball((math.cos(t) * .225, .012 + math.sin(t) * .165, 1.46 - math.sin(t) * .10 + math.cos(t) * .10), .021, iron, 5)   # łańcuch przez pierś
            s.loft([((0, .185, 1.33), .014, .014, X, Y), ((0, .190, 1.31), .040, .040, X, Y), ((0, .195, 1.26), .052, .052, X, Y), ((0, .195, 1.235), .066, .066, X, Y)], gold, 8, 0, .06, True); s.ball((0, .195, 1.225), .016, iron, 5)
        if n == 'Hips':
            coat((0, 0, 1.10), (0, 0, .90), .185, 20, .16)
            for k in range(20): t = 2 * math.pi * k / 20; s.ball((math.cos(t) * .215, math.sin(t) * .170, 1.075 + .012 * (k % 2)), .024, iron, 5)
            for sx in (-1, 1): s.loft([((sx * .15, .150, 1.05), .012, .012, X, Y), ((sx * .15, .155, 1.03), .030, .030, X, Y), ((sx * .15, .158, .985), .045, .045, X, Y)], gold, 7, 0, .06, True)
        if n.startswith('UpperArm'): coat((sx * .222, -.005, 1.47), (sx * .262, -.015, 1.185), .068, 16, .12)
        if n.startswith('Forearm'): coat((sx * .267, -.012, 1.14), (sx * .285, .03, .87), .052, 16, .12)
        if n.startswith('Thigh'): coat((sx * .09, .002, .90), (sx * .10, .004, .535), .092, 18, .13)
        if n.startswith('Shin'): coat((sx * .102, .004, .48), (sx * .104, -.012, .115), .064, 18, .12)
        if n.startswith('Foot'): s.loft([((sx * .106, .040, .075), .040, .058, X, Y), ((sx * .107, .055, .004), .056, .082, X, Y)], (.045, .036, .030), 7, 0, .1, True)   # kopyto
        if n == 'Head':
            for q in (-1, 1):
                h = [Vector((q * .050, .010, 1.835)), Vector((q * .105, .000, 1.915)), Vector((q * .150, -.045, 1.995)), Vector((q * .160, -.110, 2.065)), Vector((q * .135, -.175, 2.100)), Vector((q * .095, -.215, 2.090))]
                for k in range(5): s.limb(h[k], h[k + 1], [(0, .034 - k * .0062), (.5, .035 - k * .0062), (1, .0278 - k * .0062)], tuple(c * (.42 + .13 * k) for c in bone), 7, True)   # rogi z pierścieniami
                s.spike((q * .078, -.005, 1.765), (q * .175, -.030, 1.800), .030, mid, 4); s.spike((q * .040, .110, 1.655), (q * .052, .150, 1.735), .010, bone, 4); s.spike((q * .020, .118, 1.785), (q * .080, .100, 1.812), .014, fur, 4)
            s.limb((0, .112, 1.665), (.006, .165, 1.600), [(0, .016), (1, .020)], (.52, .03, .03), 6, True); s.limb((.006, .165, 1.602), (.016, .150, 1.475), [(0, .020), (.6, .017), (1, .003)], (.52, .03, .03), 6, True)   # długi język
            for k in range(26): t = math.pi * (1 + 1.5 * (k / 25) - .25); z = 1.64 + .22 * ((k * 7) % 26) / 25; c = Vector((math.cos(t) * .078, math.sin(t) * .088, z)); s.spike(c, c + Vector((math.cos(t) * .7, math.sin(t) * .7 - .1, -.55)) * .15, .028, mid if k % 3 == 0 else fur)
            for k in range(9): x = (k - 4) * .014; s.spike((x, .100 - abs(x) * .5, 1.632), (x * 1.5, .105, 1.52 + abs(x) * .9), .013, mid if k % 2 else fur)   # broda
    if KIND == 'furas':
        if n == 'Torso': coat((0, 0, 1.56), (0, 0, 1.14), .255, 46, .16); s.limb((0, .10, 1.45), (0, .155, 1.18), [(0, .05), (.4, .11), (.8, .10), (1, .03)], cream, 7, True)
        if n == 'Hips': coat((0, 0, 1.10), (0, 0, .90), .21, 20, .15)
        if n.startswith('UpperArm'): coat((sx * .222, -.005, 1.47), (sx * .262, -.015, 1.185), .088, 16, .11)
        if n.startswith('Forearm'): coat((sx * .267, -.012, 1.14), (sx * .285, .03, .87), .068, 16, .11)
        if n.startswith('Thigh'): coat((sx * .09, .002, .90), (sx * .10, .004, .535), .118, 18, .12)
        if n.startswith('Shin'): coat((sx * .102, .004, .48), (sx * .104, -.012, .115), .082, 16, .10)
        if n == 'Head':
            for q in (-1, 1): s.spike((q * .058, -.004, 1.830), (q * .092, .0, 1.952), .040, fur, 4); s.spike((q * .060, .012, 1.836), (q * .088, .012, 1.922), .024, (.45, .16, .17), 4)
            for k in range(22): t = math.pi * (1 + 1.5 * (k / 21) - .25); z = 1.66 + .20 * ((k * 7) % 22) / 21; c = Vector((math.cos(t) * .078, math.sin(t) * .088, z)); s.spike(c, c + Vector((math.cos(t) * .8, math.sin(t) * .7 - .1, -.35)) * .11, .030, mid if k % 3 == 0 else fur)
            for q in (-1, 1):
                for k in range(3): s.spike((q * .062, .062, 1.70 - k * .022), (q * (.135 + .012 * k), .080, 1.665 - k * .040), .020, cream if k == 1 else mid); s.limb((q * .034, .112, 1.700 - k * .008), (q * .165, .128, 1.722 - k * .024), [(0, .0022), (1, .0008)], (.7, .7, .66), 3, True)
            s.spike((0, .118, 1.716), (0, .134, 1.690), .013, (.50, .14, .15), 4)
def ADD():   # osobne części odmian: świecąca latarnia i ogon
    if KIND == 'gravedigger': p = Part('Lamp', (-.286, .032, .855), OBJ_P['Hand_L']); p.loft([((-.290, .050, .562), .040, .040, X, Y), ((-.290, .050, .615), .047, .047, X, Y), ((-.290, .050, .668), .036, .036, X, Y)], (1, .50, .10), 6); p.make(glow)
    if KIND == 'furas':
        p = Part('Tail', (0, -.13, 1.02), OBJ_P['Hips']); q = [Vector(v) for v in ((0, -.12, 1.02), (0, -.30, .92), (0, -.52, .92), (0, -.70, 1.06), (0, -.78, 1.28), (0, -.74, 1.48))]; r = (.050, .085, .115, .130, .115, .030)
        for k in range(5): p.limb(q[k], q[k + 1], [(0, r[k]), (1, r[k + 1])], (.15, .115, .10) if k % 2 else (.27, .21, .165), 7, True)
        for k in range(44): t = (k + .5) / 44 * 5; i = min(4, int(t)); c = q[i].lerp(q[i + 1], t - i); d = (q[i + 1] - q[i]).normalized(); w = Vector((math.cos(k * 2.4), 0, 0)) + d.cross(Vector((1, 0, 0))) * math.sin(k * 2.4); R0 = r[i] + (r[i + 1] - r[i]) * (t - i); c = c + w * R0 * .8; p.spike(c, c + (w * .8 + d * .7) * .13, R0 * .34, (.27, .21, .165) if k % 3 == 0 else (.14, .105, .09))
        p.make()
OBJ_P = {}
OBJ = {}; X, Y = (1, 0, 0), (0, 1, 0)
hips = Part('Hips', (0, 0, 1.0)); hips.loft([((0, 0, .90), .085, .075, X, Y), ((0, 0, .96), .155, .105, X, Y), ((0, 0, 1.03), .150, .10, X, Y), ((0, 0, 1.09), .115, .082, X, Y)], SKIN); hips.ball((0, 0, 1.11), .075); hips.make()
torso = Part('Torso', (0, 0, 1.12), hips); torso.loft([((0, 0, 1.12), .105, .078, X, Y), ((0, .005, 1.22), .128, .092, X, Y), ((0, .012, 1.36), .172, .115, X, Y), ((0, .004, 1.46), .185, .108, X, Y), ((0, -.008, 1.53), .125, .078, X, Y), ((0, -.01, 1.56), .055, .05, X, Y)], SKIN)
for k in range(4):   # wystające żebra i ciemna szczelina w piersi
    z = 1.25 + k * .055
    for sx in (-1, 1): torso.limb((sx * .035, .108 - abs(k - 2) * .004, z), (sx * .135, .070, z - .022), [(0, .009), (.5, .012), (1, .006)], DARK, 5)
torso.limb((0, .122, 1.25), (.012, .124, 1.44), [(0, .004), (.4, .012), (.7, .009), (1, .003)], BLOOD, 5); torso.ball((0, -.008, 1.585), .046); torso.make()
head = Part('Head', (0, -.005, 1.60), torso)
head.loft([((0, .030, 1.600), .040, .048, X, Y), ((0, .036, 1.635), .064, .074, X, Y), ((0, .024, 1.700), .080, .094, X, Y), ((0, .010, 1.770), .088, .102, X, Y), ((0, -.004, 1.830), .076, .090, X, Y), ((0, -.012, 1.868), .040, .048, X, Y)], SKIN, 10, 1, .05)
fy = lambda x, z: .024 + (.100 - (z - 1.70) * .06) * math.sqrt(max(.05, 1 - (x / .086) ** 2)) + .004
for sx in (-1, 1):
    c = (sx * .036, fy(sx * .036, 1.752) - .012, 1.752); head.loft([((c[0], c[1] + d, c[2]), r, r * 1.15, X, (0, 0, 1)) for d, r in ((-.004, .026), (.010, .024))], VOID, 8, shade=0)
    x = sx * .038; w = .006   # czarne zacieki spod oczu
    for q in range(3): z0, z1 = 1.728 - q * .026, 1.702 - q * .026; y0, y1 = fy(x, z0) + .003, fy(x, z1) + .003; head.tri([(x - w, y0, z0), (x + w, y0, z0), (x + w * .8, y1, z1), (x - w * .8, y1, z1)], BLOOD); w *= .8
# Usta: za szeroki, rozcięty uśmiech z długimi zębami
M = [(t, 1.672 + .030 * (t / .062) ** 2) for t in (-.062, -.045, -.026, -.008, .008, .026, .045, .062)]
for (x0, z0), (x1, z1) in zip(M, M[1:]):
    h0, h1 = (.021 * math.sqrt(max(0, 1 - (t / .064) ** 2)) + .002 for t in (x0, x1)); y0, y1 = fy(x0, z0) + .003, fy(x1, z1) + .003
    head.tri([(x0, y0, z0 - h0), (x1, y1, z1 - h1), (x1, y1, z1 + h1), (x0, y0, z0 + h0)], VOID); xm, ym, zm, hm = (x0 + x1) / 2, (y0 + y1) / 2 + .003, (z0 + z1) / 2, (h0 + h1) / 2; wt = abs(x1 - x0) * .42
    head.tri([(xm - wt, ym, zm + hm), (xm, ym + .004, zm - hm * .25), (xm + wt, ym, zm + hm)][::-1], TOOTH); head.tri([(xm - wt * .8, ym, zm - hm), (xm + wt * .8, ym, zm - hm), (xm + wt * .1, ym + .004, zm + hm * .15)], TOOTH)
for p, q in (((.02, 1.80), (.055, 1.845)), ((.02, 1.80), (-.012, 1.838)), ((.02, 1.80), (.032, 1.772))):   # pęknięcie na czole
    head.tri([(p[0] - .002, fy(*p) + .003, p[1]), (p[0] + .002, fy(*p) + .003, p[1]), (q[0], fy(*q) + .002, q[1])], JOINT)
head.make()
eyes = Part('Eyes', (0, -.005, 1.60), head)
for sx in (-1, 1): eyes.ball((sx * .036, fy(sx * .036, 1.752) + .003, 1.752), .0085, EYE, 6)
eyes.make(glow)
for s, sx in (('R', 1), ('L', -1)):
    P = lambda x, y, z: (sx * x, y, z)
    ua = Part('UpperArm_' + s, P(.215, -.005, 1.475), torso); ua.ball(P(.215, -.005, 1.475), .058); ua.limb(P(.222, -.005, 1.445), P(.262, -.015, 1.185), [(0, .044), (.25, .050), (.7, .038), (1, .030)], SKIN); ua.make()
    fa = Part('Forearm_' + s, P(.265, -.016, 1.165), ua); fa.ball(P(.265, -.016, 1.165), .038); fa.limb(P(.267, -.012, 1.140), P(.285, .030, .870), [(0, .032), (.25, .040), (.75, .027), (1, .022)], SKIN); fa.make()
    ha = Part('Hand_' + s, P(.286, .032, .855), fa); ha.ball(P(.286, .032, .855), .026); ha.limb(P(.287, .034, .838), P(.290, .046, .765), [(0, .020), (.5, .034), (1, .028)], SKIN, 6)
    for k in range(4):   # długie palce zakończone szponami
        a = P(.290, .018 + k * .019, .768); b = P(.294 + .004 * k, .030 + k * .024, .690); c = P(.284, .050 + k * .026, .600 - (k in (1, 2)) * .022); ha.limb(a, b, [(0, .0095), (1, .0085)], SKIN, 5); ha.limb(b, c, [(0, .0085), (.55, .007), (1, .0015)], JOINT, 5)
    ha.limb(P(.278, .068, .815), P(.262, .110, .735), [(0, .011), (.6, .008), (1, .002)], JOINT, 5); ha.make()
    th = Part('Thigh_' + s, P(.088, 0, .925), hips); th.ball(P(.088, 0, .925), .068); th.limb(P(.090, .002, .885), P(.100, .004, .535), [(0, .066), (.25, .070), (.75, .050), (1, .040)], SKIN); th.make()
    sh = Part('Shin_' + s, P(.101, .004, .510), th); sh.ball(P(.101, .004, .510), .046); sh.limb(P(.102, .004, .480), P(.104, -.012, .115), [(0, .040), (.28, .050), (.75, .032), (1, .025)], SKIN); sh.make()
    fo = Part('Foot_' + s, P(.104, -.014, .095), sh); fo.ball(P(.104, -.014, .095), .032); fo.loft([(P(.104, -.055, .035), .026, .034, X, (0, 0, 1)), (P(.104, .000, .042), .036, .042, X, (0, 0, 1)), (P(.106, .080, .030), .044, .028, X, (0, 0, 1)), (P(.107, .150, .018), .030, .016, X, (0, 0, 1))], SKIN, 7); fo.make()
ADD(); tris = sum(len(p.vertices) - 2 for o in OBJ.values() for p in o.data.polygons); print('części', len(OBJ), 'trójkąty', tris)
bpy.ops.export_scene.gltf(filepath=os.path.join(OUT, KIND + '.glb'), export_format='GLB', export_animations=False, export_vertex_color='ACTIVE', export_all_vertex_colors=False, export_image_format='NONE', export_cameras=False, export_lights=False)
# ---- Podgląd: poza marszu i zbliżenie twarzy ----
R = lambda n, x=0, y=0, z=0: setattr(OBJ[n], 'rotation_euler', tuple(math.radians(v) for v in (x, y, z)))
R('Torso', -14); R('Head', 10, 8, 14); R('UpperArm_R', 62, 0, -8); R('Forearm_R', 38); R('Hand_R', -20); R('UpperArm_L', 34, 0, 12); R('Forearm_L', 62); R('Hand_L', -12); R('Thigh_R', 26); R('Shin_R', -20); R('Thigh_L', -20); R('Shin_L', -26); R('Foot_L', -14)
sc = bpy.context.scene; sc.render.engine = 'CYCLES'; sc.cycles.samples = 24; sc.cycles.use_denoising = False; sc.render.resolution_x, sc.render.resolution_y = 520, 760; sc.view_settings.view_transform = 'Standard'; w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True; w.node_tree.nodes['Background'].inputs[0].default_value = (.045, .04, .055, 1)
def light(p, e, c, r=.4): l = bpy.data.lights.new('l', 'POINT'); l.energy = e; l.color = c; l.shadow_soft_size = r; o = bpy.data.objects.new('l', l); o.location = p; bpy.context.collection.objects.link(o)
light((1.4, 1.8, 2.6), 90, (1, .72, .45)); light((-1.8, -1.2, 2.2), 60, (.5, .55, 1))
cam = bpy.data.objects.new('c', bpy.data.cameras.new('c')); bpy.context.collection.objects.link(cam); sc.camera = cam
for n, loc, tgt, lens in (('body', (1.25, 2.9, 1.35), (0, .1, .98), 42), ('face', (.28, .95, 1.72), (-.02, .16, 1.66), 58)):
    cam.location = loc; cam.data.lens = lens; cam.rotation_euler = (Vector(tgt) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler(); sc.render.filepath = os.path.join(OUT, f'preview_{KIND}_{n}.png'); bpy.ops.render.render(write_still=True)
