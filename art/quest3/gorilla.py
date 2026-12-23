# Goryl BagaBoo (Quest 3): jeden szkielet, mimika, dłonie z ruchomymi palcami, bez nóg, trzy poziomy szczegółów.
# Użycie: python art/quest3/gorilla.py <katalog wyjściowy> [--draft]   (Python z modułem bpy, numpy i scikit-image)
# Wynik: Gorilla.fbx, Gorilla_M.png (maski: R goła skóra, G malowana faktura i cień, B ciemne miejsca), Gorilla.blend, rig-report.json, podglądy preview_*.png
# Styl: kanciaste bryły (płaskie cieniowanie), żywy kolor futra z malowaną fakturą, jasna twarz i pierś, duże ciemne oczy, masywne ramiona.
# Osie Blendera: twarz +Y, góra +Z, prawa strona modelu +X, metry. Początek układu = środek głowy (jak assets/avatar/avatar.glb), więc kosmetyki pasują bez przeliczania.
import sys, os, math, json
import numpy as np, bpy
from mathutils import Vector, Matrix
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'tools', 'blender'))
import common as C
from sdf import Grid, ell, smin, smax, sub, capsule
OUT = sys.argv[1]; DRAFT = '--draft' in sys.argv; os.makedirs(OUT, exist_ok=True); C.reset()
Q = 1.6 if DRAFT else 1.0

# ---- Szkielet: nazwa -> (rodzic, początek, koniec); lewa strona powstaje z prawej ----
SH, EL, WR = np.array((.225, 0, -.205)), np.array((.425, -.015, -.385)), np.array((.625, .02, -.565))
U = (WR - EL) / np.linalg.norm(WR - EL); FW = np.array((0, 1., 0)); SIDE = np.cross(FW, U); SIDE /= np.linalg.norm(SIDE); FW = np.cross(U, SIDE)   # dłoń: U wzdłuż palców, FW ku kciukowi, SIDE = grzbiet dłoni
def hp(a, b, c): return WR + U * a + FW * b + SIDE * c
FING = {'Index': (.027, (.062, .043, .036), .0165, .10), 'Ring': (-.028, (.060, .041, .035), .0165, -.12)}
BONES = {
    'Root': (None, (0, 0, -.72), (0, 0, -.62)), 'Hips': ('Root', (0, 0, -.62), (0, 0, -.50)), 'Spine': ('Hips', (0, 0, -.50), (0, 0, -.35)), 'Chest': ('Spine', (0, 0, -.35), (0, 0, -.17)),
    'Neck': ('Chest', (0, 0, -.17), (0, 0, -.10)), 'Head': ('Neck', (0, 0, -.10), (0, 0, .13)), 'Jaw': ('Head', (0, .02, -.055), (0, .135, -.10)),
    'Shoulder_R': ('Chest', (.06, 0, -.21), tuple(SH)), 'UpperArm_R': ('Shoulder_R', tuple(SH), tuple(EL)), 'Forearm_R': ('UpperArm_R', tuple(EL), tuple(WR)), 'Hand_R': ('Forearm_R', tuple(WR), tuple(hp(.075, 0, 0))),
    'Eye_R': ('Head', (.046, .098, .020), (.046, .14, .020)), 'Lid_R': ('Head', (.046, .098, .020), (.046, .14, .045)),
}
for n, (x, ln, r, sp) in FING.items():
    d = U * math.cos(sp) + FW * math.sin(sp); p = hp(.084, x, 0)
    for k in range(3): q = p + d * ln[k]; BONES[f'{n}{k}_R'] = ('Hand_R' if k == 0 else f'{n}{k-1}_R', tuple(p), tuple(q)); p = q
d, p = U * .62 + FW * .72 - SIDE * .30, hp(.022, .036, -.006); d /= np.linalg.norm(d)
for k, l in enumerate((.048, .039, .034)): q = p + d * l; BONES[f'Thumb{k}_R'] = ('Hand_R' if k == 0 else f'Thumb{k-1}_R', tuple(p), tuple(q)); p = q
mir = lambda p: (-p[0], p[1], p[2])
for n in [n for n in BONES if n.endswith('_R')]:
    par, a, b = BONES[n]; BONES[n[:-1] + 'L'] = (par[:-1] + 'L' if par.endswith('_R') else par, mir(a), mir(b))

# ---- Kształty ----
def rbox(g, c, h, r):
    x, y, z = np.abs(g.X - c[0]) - (h[0] - r), np.abs(g.Y - c[1]) - (h[1] - r), np.abs(g.Z - c[2]) - (h[2] - r)
    return (np.sqrt(np.maximum(x, 0) ** 2 + np.maximum(y, 0) ** 2 + np.maximum(z, 0) ** 2) + np.minimum(np.maximum(x, np.maximum(y, z)), 0) - r).astype(np.float32)
def both(g, f):   # kształt i jego odbicie
    return np.minimum(f(1), f(-1))
def head_vol(g):
    v = ell(g, (0, -.012, .022), (.132, .134, .132))                                                               # wysoka, zaokrąglona czaszka
    v = smin(v, ell(g, (0, -.030, .095), (.062, .098, .058)), .045)                                                # grzebień czaszki
    v = smin(v, rbox(g, (0, .038, -.050), (.088, .078, .074), .045), .040)                                         # policzki i żuchwa
    v = smin(v, ell(g, (0, .100, -.064), (.066, .058, .050)), .018)                                                # pysk
    v = smin(v, smin(capsule(g, (-.092, .100, .050), (0, .122, .050), .023, .027), capsule(g, (0, .122, .050), (.092, .100, .050), .027, .023), .01), .014)   # wał brwiowy
    v = smin(v, ell(g, (0, .146, -.022), (.031, .018, .016)), .010)                                                # nos
    v = both(g, lambda s: smin(v, sub(ell(g, (s * .134, -.022, .004), (.018, .029, .035)), ell(g, (s * .150, -.006, .004), (.012, .018, .022)), .006), .008))   # uszy
    v = sub(v, both(g, lambda s: ell(g, (s * .046, .132, .014), (.036, .036, .030))), .010)                        # oczodoły
    v = sub(v, both(g, lambda s: ell(g, (s * .0135, .166, -.026), (.0085, .012, .0065))), .003)                    # nozdrza
    mz = -.074 + 1.3 * g.X ** 2
    slit = np.maximum(np.abs(g.Z - mz) - .0030, np.maximum(np.abs(g.X) - .046, np.maximum(.062 - g.Y, g.Y - .22)))
    return sub(v, np.minimum(slit, ell(g, (0, .086, -.074), (.044, .052, .021)) + 0 * slit).astype(np.float32), .002)
def body_vol(g):
    v = ell(g, (0, -.012, -.345), (.222, .166, .205))                                                              # beczkowaty tułów
    v = smin(v, ell(g, (0, .002, -.520), (.190, .162, .170)), .080)                                                 # brzuch, zaokrąglony dół (awatar nie ma nóg)
    v = smin(v, ell(g, (0, -.045, -.165), (.135, .100, .075)), .050)                                                # kark: głowa osadzona nisko
    def limb(s):
        m = lambda p: (s * p[0], p[1], p[2]); a = smin(v, ell(g, m((.236, -.008, -.215)), (.104, .100, .100)), .060)  # bark
        mid = SH * .45 + EL * .55; fm = EL * .62 + WR * .38
        a = smin(a, capsule(g, m(SH), m(EL), .088, .076), .045); a = smin(a, ell(g, m(mid + (.0, .012, .012)), (.088, .082, .088)), .050)
        a = smin(a, capsule(g, m(EL), m(WR), .080, .056), .045); a = smin(a, ell(g, m(fm), (.094, .088, .094)), .050); a = smin(a, ell(g, m(WR - U * .008), (.056, .056, .050)), .016)
        return a
    return both(g, limb)
def hand_vol(g):
    v = capsule(g, hp(-.030, 0, 0), hp(.02, 0, 0), .044, .042)
    for b in (-.026, .0, .025): v = smin(v, capsule(g, hp(.018, b * .85, .002), hp(.082, b * 1.05, .003), .032, .0265), .012)
    v = smin(v, ell(g, hp(.034, .024, -.012), (.027, .026, .026)), .014)
    for n, rr in (('Index', .0245), ('Ring', .0245), ('Thumb', .0245)):
        f = None
        for k in range(3):
            a, b = BONES[f'{n}{k}_R'][1:]; c = capsule(g, a, b, rr * (1.08 - .05 * k), rr * (1.03 - .05 * k)); f = c if f is None else smin(f, c, .004)
        f = smin(f, ell(g, np.array(BONES[f'{n}2_R'][2]) - SIDE * .003, (rr * .98,) * 3), .004); v = smin(v, f, .009)
    return v

def build(name, fn, lo, hi, step, tris):
    g = Grid(lo, hi, step); v, f = g.mesh(fn(g)); print(name, 'gęsta', len(f)); ob = C.add_mesh(name + '_HI', v, f); return ob
def low(hi, name, tris):
    ob = hi.copy(); ob.data = hi.data.copy(); ob.name = ob.data.name = name; bpy.context.collection.objects.link(ob); bpy.context.view_layer.objects.active = ob
    m = ob.modifiers.new('d', 'DECIMATE'); m.ratio = tris / len(ob.data.polygons); bpy.ops.object.modifier_apply(modifier='d')
    for q in ob.data.polygons: q.use_smooth = False   # kanty bryły mają być widoczne
    return ob
def mirror(ob, name):
    o = ob.copy(); o.data = ob.data.copy(); o.name = o.data.name = name; bpy.context.collection.objects.link(o); o.data.transform(Matrix.Scale(-1, 4, (1, 0, 0))); o.data.flip_normals(); return o
HI = {'Head': build('Head', head_vol, (-.17, -.17, -.15), (.17, .19, .16), .0030 * Q, 0), 'Body': build('Body', body_vol, (-.76, -.23, -.75), (.76, .23, -.06), .0055 * Q, 0),
      'Hand_R': build('Hand_R', hand_vol, hp(.09, 0, 0) - .185, hp(.09, 0, 0) + .185, .0021 * Q, 0)}
LOW = {k: low(h, k, t) for (k, h), t in zip(HI.items(), (1350, 900, 460))}

# ---- Maski w kolorach wierzchołków: R = goła skóra, G = zagłębienie (cień), B = ciemne (wnętrze ust, nozdrza, paznokcie), A = długość futra ----
ss = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))
def pts(ob): a = np.empty(len(ob.data.vertices) * 3, np.float32); ob.data.vertices.foreach_get('co', a); return a.reshape(-1, 3)
def nrm(ob): a = np.empty(len(ob.data.vertices) * 3, np.float32); ob.data.vertices.foreach_get('normal', a); return a.reshape(-1, 3)
def head_mask(p):
    x, y, z = p.T; ax = np.abs(x); d = lambda cx, cz, a, b: np.sqrt(((ax - cx) / a) ** 2 + ((z - cz) / b) ** 2); mz = -.074 + 1.3 * x ** 2
    plate = np.minimum(d(.043, .016, .050, .046), np.minimum(d(0, -.020, .040, .050), d(0, -.072, .070, .052)))    # jasna płytka: oczodoły, grzbiet nosa, pysk
    skin = ss(1.05, .97, plate) * ss(.03, .06, y); ear = ss(.139, .145, ax) * ss(-.035, -.015, y)
    rim = ss(1.20, 1.10, plate) * ss(1.0, 1.06, plate) * ss(.03, .06, y) * .75; eye = ss(1.0, .90, d(.046, .014, .0345, .0300)) * ss(.05, .08, y)
    dark = ss(.004, .010, .150 - 6.5 * x ** 2 - y) * (np.abs(z - mz) < .022) * (ax < .045) * (y > .03); nos = ss(1.25, .95, d(.0135, -.026, .0095, .0075)) * (y > .135); lip = ss(.0050, .0025, np.abs(z - mz)) * ss(.056, .048, ax) * (y > .08); dark = np.maximum.reduce([dark, rim, eye * .85])
    return np.maximum(skin, ear * .9), np.clip(np.maximum.reduce([dark, nos, lip * .55]), 0, 1)
def body_mask(p):
    x, y, z = p.T; r = (np.abs(x / (.140 - .16 * (z + .42))) ** 2.6 + np.abs((z + .420) / .180) ** 2.6) ** .5
    return ss(1.04, .97, r) * ss(.04, .07, y), np.zeros(len(p))
def hand_mask(p):
    q = p * (np.sign(p[:, :1]) * [1, 0, 0] + [0, 1, 1]); a, c = (q - WR) @ U, (q - WR) @ SIDE; palm = ss(-.004, -.012, c) * ss(-.004, .014, a) * .75
    tip = np.zeros(len(p)); nail = np.zeros(len(p))
    for n in ('Index', 'Ring', 'Thumb'):
        e, s0 = np.array(BONES[f'{n}2_R'][2]), np.array(BONES[f'{n}2_R'][1]); dr = (e - s0) / np.linalg.norm(e - s0); al = (q - e) @ dr; ra = np.linalg.norm((q - e) - al[:, None] * dr, axis=1); cc = (q - e) @ SIDE
        near = (np.abs(al) < .035) & (ra < .030); tip = np.maximum(tip, near * ss(-.022, -.008, al)); nail = np.maximum(nail, near * ss(-.012, -.005, al) * ss(.018, .012, al) * ss(.0105, .014, cc))
    return np.maximum(np.maximum(palm, tip), nail), nail * .6
def paint(ob, fn, cav=None):
    p, n = pts(ob), nrm(ob); sk, dk = fn(p); e = np.empty(len(ob.data.edges) * 2, np.int32); ob.data.edges.foreach_get('vertices', e); e = e.reshape(-1, 2); d = p[e[:, 1]] - p[e[:, 0]]; L = np.linalg.norm(d, axis=1) + 1e-9
    cv = np.zeros(len(p)); w = np.zeros(len(p))
    for a, b, s in ((0, 1, 1), (1, 0, -1)): np.add.at(cv, e[:, a], (d * s * n[e[:, a]]).sum(1) / L); np.add.at(w, e[:, a], 1)
    ao = np.clip(1 - 1.6 * np.clip(cv / np.maximum(w, 1), 0, 1), .35, 1); col = np.stack([sk, ao, dk, 1 - np.clip(sk * 1.2, 0, 1)], 1).astype(np.float32)
    at = ob.data.color_attributes.new('Col', 'BYTE_COLOR', 'POINT'); at.data.foreach_set('color', col.ravel()); return ob
MASK = {'Head': head_mask, 'Body': body_mask, 'Hand_R': hand_mask}
for k in LOW: paint(LOW[k], MASK[k]); paint(HI[k], MASK[k])

# ---- UV i wypalenie normalnych z gęstej siatki z kępami futra i zmarszczkami skóry ----
def select(obs, act=None):
    bpy.ops.object.select_all(action='DESELECT')
    for o in obs: o.select_set(True)
    bpy.context.view_layer.objects.active = act or obs[0]
def hi_material():
    m = bpy.data.materials.new('hi'); m.use_nodes = True; N, L = m.node_tree.nodes, m.node_tree.links; b = N['Principled BSDF']; tc = N.new('ShaderNodeTexCoord'); at = N.new('ShaderNodeAttribute'); at.attribute_name = 'Col'; sp = N.new('ShaderNodeSeparateColor'); L.new(at.outputs['Color'], sp.inputs[0])
    def noise(scale, sc3, det):
        mp = N.new('ShaderNodeMapping'); mp.inputs['Scale'].default_value = sc3; L.new(tc.outputs['Object'], mp.inputs['Vector']); n = N.new('ShaderNodeTexNoise'); n.inputs['Scale'].default_value = scale; n.inputs['Detail'].default_value = det; n.inputs['Distortion'].default_value = .5; L.new(mp.outputs['Vector'], n.inputs['Vector']); return n.outputs['Fac']
    def math(op, a, c):
        n = N.new('ShaderNodeMath'); n.operation = op
        for i, v in enumerate((a, c)):
            if isinstance(v, (int, float)): n.inputs[i].default_value = v
            else: L.new(v, n.inputs[i])
        return n.outputs[0]
    blot = noise(17, (1, 1, .55), 2); strand = math('ADD', math('MULTIPLY', noise(64, (1, 1, .20), 3), .62), math('MULTIPLY', blot, .75)); skin = math('ADD', math('MULTIPLY', noise(85, (1, 1, 1), 5), .55), math('MULTIPLY', noise(260, (1, 1, 1), 1), .45))
    mx = N.new('ShaderNodeMix'); L.new(sp.outputs[0], mx.inputs['Factor']); L.new(strand, mx.inputs['A']); L.new(skin, mx.inputs['B']); mr = N.new('ShaderNodeMapRange'); L.new(mx.outputs['Result'], mr.inputs['Value'])
    for k, q in (('From Min', .46), ('From Max', .84), ('To Min', .22), ('To Max', 1.0)): mr.inputs[k].default_value = q
    cb = N.new('ShaderNodeCombineColor'); L.new(sp.outputs[0], cb.inputs[0]); L.new(math('MULTIPLY', mr.outputs[0], sp.outputs[1]), cb.inputs[1]); L.new(sp.outputs[2], cb.inputs[2]); em = N.new('ShaderNodeEmission'); L.new(cb.outputs[0], em.inputs['Color']); L.new(em.outputs[0], N['Material Output'].inputs['Surface']); return m
SIZE = 512 if DRAFT else 1024; img = bpy.data.images.new('Gorilla_M', SIZE, SIZE, alpha=False); img.colorspace_settings.name = 'Non-Color'
def low_material():   # podgląd zgodny z shaderem w Unity: kolor futra i skóry z masek; kolor futra zależy od gracza
    m = bpy.data.materials.new('Gorilla'); m.use_nodes = True; N, L = m.node_tree.nodes, m.node_tree.links; b = N['Principled BSDF']; t = N.new('ShaderNodeTexImage'); t.image = img; t.interpolation = 'Linear'; sp = N.new('ShaderNodeSeparateColor'); L.new(t.outputs['Color'], sp.inputs[0])
    def mix(f, a, c, mode='MIX'):
        n = N.new('ShaderNodeMix'); n.data_type = 'RGBA'; n.blend_type = mode
        for s, v in ((n.inputs[0], f), (n.inputs[6], a), (n.inputs[7], c)):
            if isinstance(v, (tuple, float)): s.default_value = v
            else: L.new(v, s)
        return n
    fur = mix(sp.outputs[0], FUR, (.56, .54, .51, 1)); c = mix(1.0, fur.outputs[2], sp.outputs[1], 'MULTIPLY'); c = mix(sp.outputs[2], c.outputs[2], (.010, .008, .009, 1)); L.new(c.outputs[2], b.inputs['Base Color']); b.inputs['Roughness'].default_value = .9; N.active = t; return m, fur.inputs[6]
FUR = (.030, .029, .033, 1)
MAT, FURSOCK = low_material(); HM = hi_material()
for o in LOW.values(): o.data.materials.append(MAT)
for o in HI.values(): o.data.materials.append(HM)
select(list(LOW.values())); bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.uv.smart_project(angle_limit=math.radians(62), island_margin=.004, correct_aspect=True); bpy.ops.uv.average_islands_scale(); bpy.ops.uv.pack_islands(margin=.008); bpy.ops.object.mode_set(mode='OBJECT')
sc = bpy.context.scene; sc.render.engine = 'CYCLES'; sc.cycles.samples = 4
for i, k in enumerate(LOW):
    select([HI[k], LOW[k]], LOW[k]); bpy.ops.object.bake(type='EMIT', use_selected_to_active=True, cage_extrusion=.012, max_ray_distance=.03, use_clear=(i == 0), margin=max(1, SIZE // 340))
img.filepath_raw = os.path.join(OUT, 'Gorilla_M.png'); img.file_format = 'PNG'; img.save()
for o in HI.values(): bpy.data.objects.remove(o)

LOW['Hand_L'] = mirror(LOW['Hand_R'], 'Hand_L')

# ---- Oczy (kolory pierścieniami, bez tekstury), powieki, zęby, język ----
def lathe(name, c, r, rings, seg, colf, axis=1, cut=None):
    v, f, cc = [], [], []
    for i, a in enumerate(rings):
        for j in range(seg): t = 2 * math.pi * j / seg; v.append((c[0] + r * math.sin(a) * math.cos(t), c[1] + r * math.cos(a), c[2] + r * math.sin(a) * math.sin(t))); cc.append(colf(i, a, t))
    for i in range(len(rings) - 1):
        for j in range(seg): a, b = i * seg + j, i * seg + (j + 1) % seg; f += [(a, a + seg, b + seg), (a, b + seg, b)]
    o = C.add_mesh(name, v, f); o.data.color_attributes.new('Col', 'BYTE_COLOR', 'POINT').data.foreach_set('color', np.array(cc, np.float32).ravel()); return o
def plain(name, color, rough):
    m = bpy.data.materials.new(name); m.use_nodes = True; b = m.node_tree.nodes['Principled BSDF']; b.inputs['Roughness'].default_value = rough
    a = m.node_tree.nodes.new('ShaderNodeAttribute'); a.attribute_name = 'Col'; m.node_tree.links.new(a.outputs['Color'], b.inputs['Base Color']); return m
EYEM = plain('Eye', None, .30); R_EYE = .0275; rg = [0.02, .44, .45, .60, .61, .70, .71, 1.05, 1.7]; W, IR, IR2, PU, RM = (.80, .78, .72, 1), (.20, .085, .022, 1), (.10, .036, .010, 1), (.004, .003, .003, 1), (.045, .02, .012, 1)
def eyecol(i, a, t): return PU if i < 2 else IR if i == 2 else IR2 if i == 3 else RM if i < 6 else W
def box(name, c, h, col, mat, bev=.0015):
    bpy.ops.mesh.primitive_cube_add(size=1, location=c); o = bpy.context.object; o.name = o.data.name = name; o.scale = [2 * x for x in h]; bpy.ops.object.transform_apply(location=True, scale=True); m = o.modifiers.new('b', 'BEVEL'); m.width = bev; m.segments = 1; bpy.ops.object.modifier_apply(modifier='b')
    m = o.modifiers.new('t', 'TRIANGULATE'); bpy.ops.object.modifier_apply(modifier='t'); o.data.color_attributes.new('Col', 'BYTE_COLOR', 'POINT').data.foreach_set('color', np.tile(np.array(col, np.float32), len(o.data.vertices))); o.data.materials.append(mat); return o
lp = pts(LOW['Head']); lv = int(np.argmin(np.linalg.norm(lp - (0, .13, .0), axis=1))); LIDUV = next(tuple(LOW['Head'].data.uv_layers.active.data[l.index].uv) for l in LOW['Head'].data.loops if l.vertex_index == lv)   # powieka bierze kolor jasnej skóry z nasady nosa
RIGID = {}   # obiekt -> kość
for s, S_ in ((1, 'R'), (-1, 'L')):
    c = (s * .046, .098, .020); e = lathe('e' + S_, c, R_EYE, rg, 14, eyecol); e.data.materials.append(EYEM); RIGID[e] = 'Eye_' + S_
    l = lathe('l' + S_, c, R_EYE + .0024, np.linspace(.0, math.pi / 2, 5), 10, lambda i, a, t: (1, .7, .0, 0)); l.data.transform(Matrix.Translation(Vector(c)) @ Matrix.Rotation(s * math.radians(-16), 4, 'Y') @ Matrix.Rotation(math.radians(92), 4, 'X') @ Matrix.Translation(-Vector(c))); l.data.materials.append(MAT); u = l.data.uv_layers.new(name=LOW['Head'].data.uv_layers.active.name); u.data.foreach_set('uv', np.tile(np.array(LIDUV, np.float32), len(l.data.loops))); RIGID[l] = 'Lid_' + S_
TE = (.80, .72, .55, 1)
for i in range(6):
    x = (i - 2.5) * .0117; y = .134 - 5.5 * x * x; fang = i in (0, 5)
    RIGID[box(f'tu{i}', (x, y, -.0665 + 1.3 * x * x - (.004 if fang else 0)), (.0052, .0042, .0058 + (.0035 if fang else 0)), TE, EYEM)] = 'Head'; RIGID[box(f'td{i}', (x, y - .005, -.0830 + 1.3 * x * x), (.0050, .0038, .0054), TE, EYEM)] = 'Jaw'
RIGID[box('tongue', (0, .100, -.0875), (.022, .026, .0045), (.30, .045, .045, 1), EYEM, .004)] = 'Jaw'

# ---- Wagi: odległość od kości w obrębie obszaru, żuchwa osobną maską ----
def seg_dist(p, a, b): a, b = np.array(a), np.array(b); ab = b - a; t = np.clip(((p - a) @ ab) / (ab @ ab), 0, 1); return np.linalg.norm(p - a - t[:, None] * ab, axis=1)
def set_weights(ob, names, W_):
    idx = np.argsort(-W_, 1)[:, :4]; keep = np.zeros_like(W_); np.put_along_axis(keep, idx, np.take_along_axis(W_, idx, 1), 1); keep[keep < .02] = 0; keep /= keep.sum(1, keepdims=True)
    for j, n in enumerate(names):
        g = ob.vertex_groups.new(name=n)
        for i in np.nonzero(keep[:, j])[0]: g.add([int(i)], float(keep[i, j]), 'REPLACE')
def dist_weights(ob, names, power, bias={}):
    p = pts(ob); D = np.stack([seg_dist(p, *BONES[n][1:]) + bias.get(n, 0) for n in names], 1); w = (D + .012) ** -power; return p, w / w.sum(1, keepdims=True)
bn = ['Hips', 'Spine', 'Chest'] + [f'{b}_{s}' for s in 'RL' for b in ('Shoulder', 'UpperArm', 'Forearm')]
p, w = dist_weights(LOW['Body'], bn, 7, {'Hips': -.03, 'Spine': -.045, 'Chest': -.05, 'Shoulder_R': .02, 'Shoulder_L': .02})
for j, n in enumerate(bn):   # strona lewa nie ciągnie prawej, kończyny nie ciągną drugich
    if n.endswith('_R'): w[:, j] *= ss(-.03, .03, p[:, 0])
    if n.endswith('_L'): w[:, j] *= ss(.03, -.03, p[:, 0])
set_weights(LOW['Body'], bn, w / w.sum(1, keepdims=True))
for s in 'RL':
    hn = [f'Hand_{s}'] + [f'{f}{k}_{s}' for f in ('Index', 'Ring', 'Thumb') for k in range(3)]; p, w = dist_weights(LOW[f'Hand_{s}'], hn, 9, {f'Hand_{s}': -.012}); set_weights(LOW[f'Hand_{s}'], hn, w)
def jaw_w(p):
    x, y, z = p.T; mz = -.074 + 1.3 * x ** 2; near = ss(.050, .070, y); c = .5 * ss(.030, .055, np.abs(x)) * np.exp(-((z - mz) / .022) ** 2); lo = ss(.003, -.003, z - mz)
    return np.clip((lo * (1 - c) + (1 - lo) * c) * near + ss(-.055, -.110, z) * ss(.0, .06, y) * (1 - near), 0, 1) * ss(.128, .085, np.abs(x))   # kącik ust = zawias (waga 0,5 po obu stronach)
p = pts(LOW['Head']); j = jaw_w(p); set_weights(LOW['Head'], ['Head', 'Jaw'], np.stack([1 - j, j], 1))
for o, b in RIGID.items(): o.vertex_groups.new(name=b).add(list(range(len(o.data.vertices))), 1, 'REPLACE')
select([LOW['Head']] + list(RIGID), LOW['Head']); bpy.ops.object.join()

# ---- Mimika (blendshapes); MaskFit chowa pysk, brwi i uszy pod maski, gogle i czapki z dawnego katalogu ----
hd = LOW['Head']; p = pts(hd); x, y, z = p.T; ax, sg = np.abs(x), np.tanh(x / .014); front = ss(.05, .10, y); mz = -.074 + 1.3 * x ** 2
hard = np.zeros(len(p), bool); gi = {g.index: g.name for g in hd.vertex_groups}
for v in hd.data.vertices:
    hard[v.index] = any(gi[g.group][:3] in ('Eye', 'Lid') for g in v.groups)
tooth = np.zeros(len(p), bool)
for q in hd.data.polygons:
    if hd.data.materials[q.material_index].name == 'Eye': tooth[list(q.vertices)] = True
soft = ~(hard | tooth); B = lambda cx, cz, r: np.exp(-(((ax - cx) ** 2 + (z - cz) ** 2) / (r * r))) * front * soft
corner, brow, cheek = B(.044, -.070, .022), np.exp(-((z - .052) / .020) ** 2) * front * soft * ss(.105, .085, ax), B(.066, -.035, .026); lips = np.exp(-((z - mz) / .013) ** 2) * front * soft * ss(.070, .050, ax)
inner, outer = ss(.055, .010, ax), ss(.030, .080, ax); O = 0 * x
KEYS = {'BrowUp': (O, O, .013 * brow), 'BrowAngry': (-sg * .006 * brow * inner, .003 * brow * inner, (-.013 * inner + .007 * outer) * brow), 'BrowSad': (O, O, (.012 * inner - .008 * outer) * brow),
        'Smile': (sg * .012 * corner + sg * .004 * cheek, -.005 * corner + .004 * cheek, .013 * corner + .006 * cheek), 'Frown': (sg * .003 * corner, O, -.014 * corner), 'MouthO': (-x * .38 * lips, .010 * lips, O),
        'Snarl': (O, .002 * cheek, (.009 * cheek + .007 * lips * (z > mz))), 'Puff': (sg * .012 * cheek, .006 * cheek, O), 'MaskFit': (-sg * np.clip(ax - .128, 0, None) * soft, -np.clip(y - .128, 0, None) * soft, O)}
hd.shape_key_add(name='Basis')
for n, d in KEYS.items(): k = hd.shape_key_add(name=n); k.data.foreach_set('co', (p + np.stack(d, 1)).astype(np.float32).ravel()); k.value = 0

# ---- Szkielet i poziomy szczegółów ----
ad = bpy.data.armatures.new('Rig'); rig = bpy.data.objects.new('Gorilla', ad); bpy.context.collection.objects.link(rig); select([rig]); bpy.ops.object.mode_set(mode='EDIT')
for n, (par, a, b) in BONES.items():
    e = ad.edit_bones.new(n); e.head, e.tail = a, b
    if par: e.parent = ad.edit_bones[par]
    e.align_roll(Vector(SIDE if n.endswith('_R') else mir(SIDE)) if n[:4] in ('Hand', 'Inde', 'Ring', 'Thum') else Vector((0, 1, 0)))
bpy.ops.object.mode_set(mode='OBJECT')
LODS = {}
for k, o in LOW.items(): o.name = o.data.name = k + '_LOD0'; LODS[k] = [o]
for lvl, ratio in ((1, .5), (2, .22)):
    for k, l in LODS.items():
        o = l[0].copy(); o.data = l[0].data.copy(); o.name = o.data.name = f'{k}_LOD{lvl}'; bpy.context.collection.objects.link(o); select([o])
        if o.data.shape_keys: o.shape_key_clear()
        m = o.modifiers.new('d', 'DECIMATE'); m.ratio = ratio; bpy.ops.object.modifier_apply(modifier='d'); bpy.ops.object.vertex_group_limit_total(group_select_mode='ALL', limit=4); bpy.ops.object.vertex_group_normalize_all(group_select_mode='ALL', lock_active=False); l.append(o)
for l in LODS.values():
    for o in l: o.parent = rig; m = o.modifiers.new('Armature', 'ARMATURE'); m.object = rig

# ---- Kontrola rigu ----
rep = {'bones': len(BONES), 'lods': {}, 'checks': {}}
tri = lambda o: sum(len(q.vertices) - 2 for q in o.data.polygons)
for i in range(3): rep['lods'][f'LOD{i}'] = {k: tri(l[i]) for k, l in LODS.items()}; rep['lods'][f'LOD{i}']['total'] = sum(tri(l[i]) for l in LODS.values())
bad = [o.name for l in LODS.values() for o in l if any(not v.groups or len([g for g in v.groups if g.weight > 0]) > 4 or abs(sum(g.weight for g in v.groups) - 1) > .02 for v in o.data.vertices)]
rep['checks']['weightsNormalizedMax4'] = bad or 'OK'
def evaluated(o): dg = bpy.context.evaluated_depsgraph_get(); m = o.evaluated_get(dg).data; a = np.empty(len(m.vertices) * 3, np.float32); m.vertices.foreach_get('co', a); return a.reshape(-1, 3)
def pose(d):
    for b in rig.pose.bones: b.rotation_mode = 'XYZ'; b.rotation_euler = [math.radians(v) for v in d.get(b.name, (0, 0, 0))]
    bpy.context.view_layer.update()
def curl(s, a, t=30): return {f'{f}{k}_{s}': (-a, 0, 0) for f in ('Index', 'Ring') for k in range(3)} | {f'Thumb{k}_{s}': (-t, 0, 0) for k in range(3)}
rest = {k: evaluated(l[0]) for k, l in LODS.items()}
pose(curl('R', 60)); fist = evaluated(LODS['Hand_R'][0]); tipi = int(np.argmax((rest['Hand_R'] - WR) @ U)); rep['checks']['fistTipTravel_m'] = round(float(np.linalg.norm(fist[tipi] - rest['Hand_R'][tipi])), 4); rep['checks']['fistTowardPalm'] = bool((fist[tipi] - rest['Hand_R'][tipi]) @ SIDE < -.02)
rep['checks']['fistMovesOnlyRightHand'] = bool(np.abs(evaluated(LODS['Hand_L'][0]) - rest['Hand_L']).max() < 1e-5)
pose({'Jaw': (-16, 0, 0)}); op = evaluated(LODS['Head'][0]); dz = op[:, 2] - rest['Head'][:, 2]; rep['checks']['jawOpens_m'] = round(float(-dz.min()), 4); pose({})
rep['checks']['headFitsCosmetics'] = {'halfWidth': round(float(np.abs(rest['Head'][:, 0]).max()), 4), 'front': round(float(rest['Head'][:, 1].max()), 4), 'top': round(float(rest['Head'][:, 2].max()), 4)}
json.dump(rep, open(os.path.join(OUT, 'rig-report.json'), 'w'), indent=1); print(json.dumps(rep))

# ---- Podglądy ----
for l in LODS.values():
    for o in l[1:]: o.hide_render = True
C.stage((560, 640), 12 if DRAFT else 24); sc.world.node_tree.nodes['Background'].inputs['Color'].default_value = (.30, .48, .80, 1); sc.view_settings.view_transform = 'Standard'; sc.view_settings.exposure = 0
def sun(rot, e): l = bpy.data.lights.new('s', 'SUN'); l.energy = e; o = bpy.data.objects.new('s', l); o.rotation_euler = rot; bpy.context.collection.objects.link(o)
sun((math.radians(-55), 0, math.radians(150)), 2.6); sun((math.radians(-60), 0, math.radians(-30)), 1.0)
def shot(n, loc, tgt, lens, ps={}, keys={}):
    pose(ps)
    for k in KEYS: hd.data.shape_keys.key_blocks[k].value = keys.get(k, 0)
    C.camera(loc, tgt, lens); C.render(os.path.join(OUT, f'preview_{n}.png'))
stand = {'UpperArm_R': (0, 0, 38), 'UpperArm_L': (0, 0, -38)}
shot('front', (0, 3.6, -.45), (0, 0, -.36), 92); shot('side', (3.4, 1.0, -.4), (0, 0, -.36), 92); shot('back', (-1.4, -3.3, -.2), (0, 0, -.36), 92); shot('face', (.45, 1.0, .06), (0, .03, -.01), 78)
shot('scared', (-.25, 1.05, .0), (0, .03, -.02), 78, {'Jaw': (-16, 0, 0)}, {'BrowSad': 1, 'BrowUp': .6, 'MouthO': .7}); shot('angry', (.0, 1.05, .03), (0, .03, -.01), 78, {'Jaw': (-9, 0, 0), 'Lid_R': (-16, 0, 0), 'Lid_L': (-16, 0, 0)}, {'BrowAngry': 1, 'Snarl': 1})
h = Vector(hp(.07, 0, 0)); shot('eye', (.10, .55, .03), (.04, .1, .015), 90); shot('hand', h + Vector(SIDE) * .5 + Vector(FW) * .25, h, 62); shot('fist', h - Vector(SIDE) * .42 + Vector(FW) * .32, h, 62, curl('R', 62)); pose({})
for n, c in (('violet', (.17, .02, .62, 1)), ('red', (.62, .012, .012, 1)), ('lime', (.28, .58, .04, 1)), ('black', FUR)): FURSOCK.default_value = c; shot(n, (.55, 1.9, -.05), (0, 0, -.26), 62, {'UpperArm_R': (-55, 0, 10), 'Index0_L': (-40, 0, 0)}, {'BrowAngry': .5})
pose({})
for k in KEYS: hd.data.shape_keys.key_blocks[k].value = 0
for l in LODS.values():
    for o in l: o.hide_render = False
for o in list(bpy.data.objects):
    if o.type in ('CAMERA', 'LIGHT'): bpy.data.objects.remove(o)
def volume(me): me.calc_loop_triangles(); v = [x.co for x in me.vertices]; return sum(v[t.vertices[0]].dot(v[t.vertices[1]].cross(v[t.vertices[2]])) for t in me.loop_triangles)
for l in LODS.values():
    for o in l:
        if volume(o.data) < 0: o.data.flip_normals()   # ściany na zewnątrz: silnik rysuje tylko przednią stronę
        assert volume(o.data) > 0, o.name
bpy.ops.export_scene.gltf(filepath=os.path.join(OUT, 'gorilla.glb'), export_format='GLB', use_selection=False, export_animations=False, export_morph=True, export_morph_normal=False, export_skins=True, export_def_bones=False, export_vertex_color='ACTIVE', export_all_vertex_colors=False, export_image_format='NONE', export_cameras=False, export_lights=False, export_apply=False)
img.pack(); bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, 'Gorilla.blend'), compress=True)   # po eksporcie, żeby model nie zapisał ścieżki pliku roboczego
