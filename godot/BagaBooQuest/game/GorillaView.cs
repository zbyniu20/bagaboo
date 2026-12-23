using System.Collections.Generic;
using System.Linq;
using Godot;

namespace BagaBoo.Game
{
    /// <summary>
    /// Goryl bez nóg z art/quest3/gorilla.py: głowa i dłonie dokładnie tam, gdzie śledzenie, tułów pochylony za głową, ramiona z IK, palce z nacisku przycisków, mimika.
    /// Węzeł stoi w głowie i ma skalę gracza, więc całą pozę liczymy w metrach modelu. Kości ustawiane są względem pozy spoczynkowej.
    /// </summary>
    public sealed partial class GorillaView : Node3D
    {
        sealed class Bone { public int Index, Parent; public string Name; public Vector3 P; public Quaternion R; public Vector3 At; public Quaternion Turn; }   // P, R: poza spoczynkowa; At, Turn: bieżąca pozycja i obrót względem spoczynkowego
        static readonly StringName Fur = "fur"; static readonly string[] Fingers = { "Index", "Ring", "Thumb" }, Trunk = { "Root", "Hips", "Spine", "Chest" }; static readonly string[] Sides = { "L", "R" };
        readonly Dictionary<string, Bone> bones = new Dictionary<string, Bone>(); readonly List<Bone> order = new List<Bone>(); readonly List<MeshInstance3D> meshes = new List<MeshInstance3D>(); readonly Dictionary<string, List<(MeshInstance3D, int)>> shapes = new Dictionary<string, List<(MeshInstance3D, int)>>();
        Skeleton3D skeleton; Transform3D toModel; float blinkAt = 2, bodyYaw; bool yawReady; Vector3 lean;
        public float Voice, Fear;   // 0..1: usta z głosu, strach z bliskości potwora

        public static GorillaView Create(Materials mats, Color fur, bool firstPerson)
        {
            var g = new GorillaView { Name = "Gorilla" }; var m = GD.Load<PackedScene>("res://models/gorilla.glb").Instantiate<Node3D>(); g.AddChild(m); g.Init(m, mats, firstPerson); g.SetFur(fur); return g;
        }
        static IEnumerable<T> All<T>(Node n) where T : Node { if (n is T t) yield return t; foreach (var c in n.GetChildren()) foreach (var q in All<T>(c)) yield return q; }
        void Init(Node3D model, Materials mats, bool firstPerson)
        {
            skeleton = All<Skeleton3D>(model).First(); toModel = Transform3D.Identity; for (Node n = skeleton; n != this; n = n.GetParent()) if (n is Node3D q) toModel = q.Transform * toModel;
            for (int i = 0; i < skeleton.GetBoneCount(); i++) { var r = toModel * skeleton.GetBoneGlobalRest(i); var b = new Bone { Index = i, Parent = skeleton.GetBoneParent(i), Name = skeleton.GetBoneName(i), P = r.Origin, R = r.Basis.GetRotationQuaternion() }; bones[b.Name] = b; order.Add(b); }
            foreach (var r in All<MeshInstance3D>(model))
            {
                for (int i = 0; i < r.Mesh.GetSurfaceCount(); i++) r.SetSurfaceOverrideMaterial(i, (r.Mesh.SurfaceGetMaterial(i)?.ResourceName ?? "").StartsWith("Eye") ? mats.Vertex : mats.Gorilla);
                string name = r.Name; int lod = name.EndsWith("LOD1") ? 1 : name.EndsWith("LOD2") ? 2 : 0; r.CastShadow = GeometryInstance3D.ShadowCastingSetting.Off; r.CustomAabb = new Aabb(new Vector3(-1.6f, -1.8f, -1.6f), Vector3.One * 3.2f);
                if (firstPerson && lod > 0) { r.Visible = false; continue; }
                if (firstPerson && name.StartsWith("Head")) r.Layers = Layers.OwnHead; if (!firstPerson) { float[] at = { 0, 5, 14, 0 }; r.VisibilityRangeBegin = at[lod]; r.VisibilityRangeEnd = at[lod + 1]; }
                meshes.Add(r); if (r.Mesh is ArrayMesh m) for (int i = 0; i < m.GetBlendShapeCount(); i++) { string n = m.GetBlendShapeName(i); if (!shapes.TryGetValue(n, out var l)) shapes[n] = l = new List<(MeshInstance3D, int)>(); l.Add((r, i)); }
            }
        }
        public void SetFur(Color c) { foreach (var r in meshes) r.SetInstanceShaderParameter(Fur, c); }
        /// <summary>Inny gracz tuż przy oczach: widać tylko jego dłonie, a nie wnętrze ciała.</summary>
        public void OnlyHands(bool on) { if (on == handsOnly) return; handsOnly = on; foreach (var r in meshes) if (!((string)r.Name).StartsWith("Hand")) r.Visible = !on; }
        bool handsOnly;
        public void Shape(string name, float v) { if (shapes.TryGetValue(name, out var l)) foreach (var (r, i) in l) r.SetBlendShapeValue(i, Mathf.Clamp(v, 0, 1)); }
        static void Place(Bone b, Vector3 at, Quaternion turn) { b.At = at; b.Turn = turn; }

        /// <summary>Poza w świecie. Palce: 0 = proste, 1 = zaciśnięte (wskazujący ze spustu, pozostałe z chwytu).</summary>
        public void Pose(Vector3 head, Quaternion headRot, float size, HandPose left, HandPose right, float dt)
        {
            GlobalTransform = new Transform3D(Basis.FromScale(Vector3.One * size), head); left.Position = (left.Position - head) / size; right.Position = (right.Position - head) / size;
            // Tułów skręca za głową z opóźnieniem i pochyla się w stronę dłoni oraz ruchu
            var flat = headRot * Vector3.Forward; float yaw = Mathf.Atan2(-flat.X, -flat.Z); if (!yawReady) { bodyYaw = yaw; yawReady = true; } float d = Mathf.AngleDifference(bodyYaw, yaw), dead = Mathf.Sign(d) * Mathf.Max(0, Mathf.Abs(d) - .21f); bodyYaw += dead * Mathf.Min(1, dt * 7); var body = new Quaternion(Vector3.Up, bodyYaw);
            var mid = body.Inverse() * ((left.Position + right.Position) / 2); lean = lean.Lerp(new Vector3(Mathf.Clamp(-mid.Z * 38, -14, 30), 0, Mathf.Clamp(-mid.X * 30, -16, 16)), Mathf.Min(1, dt * 6)); var torso = (body * Convert.Turn(lean.X, 0, lean.Z)).Normalized();
            Bone neck = bones["Neck"], hb = bones["Head"]; var pivot = headRot * (neck.P * .55f) + torso * (neck.P * .45f);
            foreach (var n in Trunk) if (bones.TryGetValue(n, out var b)) Place(b, pivot + torso * (b.P - neck.P), torso); Place(neck, pivot, torso.Slerp(headRot, .5f)); Place(hb, headRot * hb.P, headRot);
            Arm("L", left, torso, pivot, neck.P); Arm("R", right, torso, pivot, neck.P); Face(headRot, dt); Apply();
        }
        void Arm(string s, in HandPose h, Quaternion torso, Vector3 pivot, Vector3 neck)
        {
            Bone clav = bones["Shoulder_" + s], up = bones["UpperArm_" + s], fore = bones["Forearm_" + s], hand = bones["Hand_" + s]; Vector3 sh = pivot + torso * (up.P - neck), wrist = h.Position;
            // Bark wysuwa się za daleką dłonią, a przy zasięgu większym niż ręka kości się wydłużają (dłoń zawsze zgadza się z kontrolerem)
            float a = (fore.P - up.P).Length(), b = (hand.P - fore.P).Length(); var to = wrist - sh; float dist = to.Length(); if (dist > (a + b) * .85f) sh += to / dist * Mathf.Min(.10f, dist - (a + b) * .85f); to = wrist - sh; dist = Mathf.Max(.02f, to.Length());
            float k = Mathf.Max(1, dist / ((a + b) * .999f)), la = a * k, lb = b * k, x = Mathf.Clamp((la * la - lb * lb + dist * dist) / (2 * dist), -la, la), y = Mathf.Sqrt(Mathf.Max(0, la * la - x * x)); float side = s == "R" ? 1 : -1; var dir = to / dist;
            var pole = torso * new Vector3(side * .85f, -.35f, .55f); pole = (pole - dir * pole.Dot(dir)).Normalized(); var elbow = sh + dir * x + pole * y;
            Place(clav, pivot + torso * (clav.P - neck), torso); Place(up, sh, Convert.Between(torso * (fore.P - up.P), elbow - sh) * torso); var foreAim = Convert.Between(torso * (hand.P - fore.P), wrist - elbow) * torso;
            // Dłoń: w pozie spoczynkowej palce idą wzdłuż ręki; obrót z kontrolera (przód = palce, góra = grzbiet)
            var rest = (bones["Index0_" + s].P + bones["Ring0_" + s].P) / 2 - hand.P; var thumb = bones["Thumb0_" + s].P - hand.P; var back = rest.Cross(thumb) * side; var turn = (h.Rotation * Convert.Look(rest, back).Inverse()).Normalized();
            Place(fore, elbow, foreAim.Normalized().Slerp((Convert.Between(turn * rest, wrist - elbow) * turn).Normalized(), .35f)); Place(hand, wrist, turn);
            foreach (var f in Fingers) for (int i = 0; i < 3; i++)
                {
                    var j = bones[f + i + "_" + s]; var parent = i == 0 ? hand : bones[f + (i - 1) + "_" + s]; float c = f == "Index" ? h.Trigger : f == "Ring" ? h.Grip : Mathf.Max(h.Thumb, h.Grip * .8f); var axis = back.Cross(f == "Thumb" ? bones["Thumb1_" + s].P - bones["Thumb0_" + s].P : rest).Normalized();
                    Place(j, parent.At + parent.Turn * (j.P - parent.P), turn * new Quaternion(axis, Mathf.DegToRad((8 + c * (f == "Thumb" ? 34 : 66)) * (i + 1))));
                }
        }
        void Face(Quaternion headRot, float dt)
        {
            blinkAt -= dt; float blink = blinkAt < 0 ? Mathf.Sin(Mathf.Clamp(-blinkAt / .16f, 0, 1) * Mathf.Pi) : 0; if (blinkAt < -.16f) blinkAt = (float)GD.RandRange(2.0, 5.5);
            foreach (var s in Sides) { Keep(bones["Eye_" + s], Quaternion.Identity); Keep(bones["Lid_" + s], Convert.Turn(Mathf.Lerp(-14 * Fear, 62, blink), 0, 0)); }
            Keep(bones["Jaw"], Convert.Turn(Mathf.Clamp(Voice, 0, 1) * 17 + Fear * 8, 0, 0)); Shape("MouthO", Voice * .6f); Shape("BrowSad", Fear); Shape("BrowUp", Fear * .6f);
            void Keep(Bone b, Quaternion local) => Place(b, headRot * b.P, headRot * local);
        }
        void Apply()
        {
            var inv = toModel.AffineInverse(); var root = toModel.Basis.GetRotationQuaternion();
            foreach (var b in order)
            {
                var (pp, pr) = b.Parent < 0 ? (toModel.Origin, root) : (order[b.Parent].At, order[b.Parent].Turn * order[b.Parent].R); var back = pr.Normalized().Inverse();
                skeleton.SetBonePosePosition(b.Index, back * (b.At - pp)); skeleton.SetBonePoseRotation(b.Index, (back * b.Turn * b.R).Normalized());
            }
        }
        public Vector3 BoneAt(string n) => GlobalTransform * bones[n].At;
    }
    public struct HandPose { public Vector3 Position; public Quaternion Rotation; public float Trigger, Grip, Thumb; }
}
