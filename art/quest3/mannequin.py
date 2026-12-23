# Manekin (Quest 3): kanciasta lalka z osobnych części na stawach; ruch liczy kod gry (Game/Monster.cs), więc plik nie ma szkieletu ani animacji.
# Użycie: python art/quest3/mannequin.py <katalog wyjściowy>   (Python z modułem bpy). Wynik: Mannequin.fbx, preview_mannequin.png
# Osie Blendera: twarz +Y, góra +Z, prawa strona +X, metry, stopy w zerze. Początek każdej części leży w jej stawie. Kolory: atrybut wierzchołków.
import sys, os, math, random
import bpy, bmesh
from mathutils import Vector, Matrix
OUT = sys.argv[1]; os.makedirs(OUT, exist_ok=True); bpy.ops.wm.read_factory_settings(use_empty=True); random.seed(7)
SKIN, DARK, JOINT, BLOOD, TOOTH, VOID = (.62, .55, .47), (.36, .30, .26), (.10, .085, .08), (.30, .015, .012), (.80, .74, .58), (.012, .008, .008)
mat = bpy.data.materials.new('Doll'); mat.use_nodes = True; nt = mat.node_tree; a = nt.nodes.new('ShaderNodeAttribute'); a.attribute_name = 'Col'; bsdf = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED'); nt.links.new(a.outputs['Color'], bsdf.inputs['Base Color']); bsdf.inputs['Roughness'].default_value = .45
glow = bpy.data.materials.new('EyeGlow'); glow.use_nodes = True; gb = next(n for n in glow.node_tree.nodes if n.type == 'BSDF_PRINCIPLED'); gb.inputs['Base Color'].default_value = (1, .05, .01, 1); gb.inputs['Emission Color'].default_value = (1, .05, .01, 1); gb.inputs['Emission Strength'].default_value = 6
class Part:
    def __init__(s, name, origin, parent=None): s.name, s.o, s.parent, s.bm, s.cols = name, Vector(origin), parent, bmesh.new(), []; s.ly = s.bm.faces.layers.int.new('c')
    def face(s, vs, c):
        try: f = s.bm.faces.new(vs)
        except ValueError: return
        f[s.ly] = len(s.cols); s.cols.append(c)
    def loft(s, rings, col, sides=8, turn=0, shade=.10):   # rings: (środek, promień w poprzek, promień w głąb, oś u, oś v)
        prev = None
        for c, ru, rv, u, v in rings:
            ring = [s.bm.verts.new(Vector(c) + Vector(u) * math.cos(t) * ru + Vector(v) * math.sin(t) * rv) for t in (2 * math.pi * (k + .5 * turn) / sides for k in range(sides))]
            if prev:
                for k in range(sides): q = 1 + (random.random() - .5) * 2 * shade; s.face([prev[k], prev[(k + 1) % sides], ring[(k + 1) % sides], ring[k]], tuple(x * q for x in col))
            else: s.face(ring[::-1], col)
            prev = ring
        s.face(prev, col)
    def limb(s, a, b, prof, col, sides=7):   # prof: (część długości, promień)
        a, b = Vector(a), Vector(b); d = (b - a).normalized(); u = d.cross(Vector((0, 1, 0))); u = (u if u.length > .1 else Vector((1, 0, 0))).normalized(); v = d.cross(u); s.loft([(a.lerp(b, t), r, r * 1.08, u, v) for t, r in prof], col, sides)
    def ball(s, c, r, col=JOINT, n=7): s.loft([(Vector(c) + Vector((0, 0, r * math.sin(t))), r * math.cos(t), r * math.cos(t), (1, 0, 0), (0, 1, 0)) for t in (-1.35, -.7, 0, .7, 1.35)], col, n, shade=.04)
    def tri(s, pts, c): s.face([s.bm.verts.new(p) for p in pts], c)
    def make(s, m=mat):
        bmesh.ops.recalc_face_normals(s.bm, faces=s.bm.faces); me = bpy.data.meshes.new(s.name); cs = {f.index: f[s.ly] for f in s.bm.faces}; s.bm.faces.index_update(); cs = [f[s.ly] for f in s.bm.faces]
        for v in s.bm.verts: v.co -= s.o
        s.bm.to_mesh(me); me.materials.append(m); at = me.color_attributes.new('Col', 'BYTE_COLOR', 'CORNER')
        for p in me.polygons:
            for l in p.loop_indices: at.data[l].color = (*s.cols[cs[p.index]], 1)
        ob = bpy.data.objects.new(s.name, me); bpy.context.collection.objects.link(ob); OBJ[s.name] = ob
        if s.parent: ob.parent = OBJ[s.parent.name]; ob.location = s.o - s.parent.o
        else: ob.location = s.o
        return ob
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
for sx in (-1, 1): eyes.ball((sx * .036, fy(sx * .036, 1.752) + .003, 1.752), .0085, (1, .05, .01), 6)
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
tris = sum(len(p.vertices) - 2 for o in OBJ.values() for p in o.data.polygons); print('części', len(OBJ), 'trójkąty', tris)
bpy.ops.export_scene.gltf(filepath=os.path.join(OUT, 'mannequin.glb'), export_format='GLB', export_animations=False, export_vertex_color='ACTIVE', export_all_vertex_colors=False, export_image_format='NONE', export_cameras=False, export_lights=False)
# ---- Podgląd: poza marszu i zbliżenie twarzy ----
R = lambda n, x=0, y=0, z=0: setattr(OBJ[n], 'rotation_euler', tuple(math.radians(v) for v in (x, y, z)))
R('Torso', -14); R('Head', 10, 8, 14); R('UpperArm_R', 62, 0, -8); R('Forearm_R', 38); R('Hand_R', -20); R('UpperArm_L', 34, 0, 12); R('Forearm_L', 62); R('Hand_L', -12); R('Thigh_R', 26); R('Shin_R', -20); R('Thigh_L', -20); R('Shin_L', -26); R('Foot_L', -14)
sc = bpy.context.scene; sc.render.engine = 'CYCLES'; sc.cycles.samples = 24; sc.cycles.use_denoising = False; sc.render.resolution_x, sc.render.resolution_y = 520, 760; sc.view_settings.view_transform = 'Standard'; w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True; w.node_tree.nodes['Background'].inputs[0].default_value = (.045, .04, .055, 1)
def light(p, e, c, r=.4): l = bpy.data.lights.new('l', 'POINT'); l.energy = e; l.color = c; l.shadow_soft_size = r; o = bpy.data.objects.new('l', l); o.location = p; bpy.context.collection.objects.link(o)
light((1.4, 1.8, 2.6), 90, (1, .72, .45)); light((-1.8, -1.2, 2.2), 60, (.5, .55, 1))
cam = bpy.data.objects.new('c', bpy.data.cameras.new('c')); bpy.context.collection.objects.link(cam); sc.camera = cam
for n, loc, tgt, lens in (('body', (1.25, 2.9, 1.35), (0, .1, .98), 42), ('face', (.28, .95, 1.72), (-.02, .16, 1.66), 58)):
    cam.location = loc; cam.data.lens = lens; cam.rotation_euler = (Vector(tgt) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler(); sc.render.filepath = os.path.join(OUT, f'preview_mannequin_{n}.png'); bpy.ops.render.render(write_still=True)
