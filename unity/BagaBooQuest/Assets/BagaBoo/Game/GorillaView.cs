using System.Collections.Generic;
using UnityEngine;

namespace BagaBoo.Game
{
    /// <summary>
    /// Goryl z art/quest3/gorilla.py: głowa i dłonie dokładnie tam, gdzie śledzenie, tułów pochylony za głową, ramiona z IK, palce z nacisku przycisków, mimika.
    /// Kości ustawiane są względem pozy spoczynkowej, więc wynik nie zależy od osi eksportu.
    /// </summary>
    public sealed class GorillaView : MonoBehaviour
    {
        sealed class Rest { public Transform T; public Vector3 P; public Quaternion R; }   // w układzie modelu (głowa w zerze)
        readonly Dictionary<string, Rest> bones = new Dictionary<string, Rest>(); readonly List<Renderer> headRenderers = new List<Renderer>(); readonly Dictionary<string, List<(SkinnedMeshRenderer, int)>> shapes = new Dictionary<string, List<(SkinnedMeshRenderer, int)>>();
        MaterialPropertyBlock block; Transform model; float blinkAt = 2, bodyYaw; bool yawReady; Vector3 lean;
        static readonly int Fur = Shader.PropertyToID("_FurColor");
        static readonly string[] Fingers = { "Index", "Ring", "Thumb" };
        public float Voice, Fear;   // 0..1: usta z głosu, strach z bliskości potwora

        public static GorillaView Create(Materials mats, Color fur, bool firstPerson)
        {
            var root = new GameObject("Gorilla").AddComponent<GorillaView>(); var m = Instantiate(Resources.Load<GameObject>("Gorilla/Gorilla"), root.transform); root.model = m.transform; root.Init(mats, firstPerson); root.SetFur(fur); return root;
        }
        void Init(Materials mats, bool firstPerson)
        {
            foreach (var t in model.GetComponentsInChildren<Transform>()) if (t != model) bones[t.name] = new Rest { T = t };
            // Obrót tak, żeby twarz patrzyła w +Z: kierunek wynika z położenia oczu względem głowy
            var eyes = (bones["Eye_L"].T.position + bones["Eye_R"].T.position) / 2; var f = eyes - bones["Head"].T.position; f.y = 0; model.localRotation = Quaternion.FromToRotation(f.normalized, Vector3.forward) * model.localRotation;
            foreach (var b in bones.Values) { b.P = transform.InverseTransformPoint(b.T.position); b.R = Quaternion.Inverse(transform.rotation) * b.T.rotation; }
            var lods = new[] { new List<Renderer>(), new List<Renderer>(), new List<Renderer>() };
            foreach (var r in model.GetComponentsInChildren<SkinnedMeshRenderer>())
            {
                var ms = r.sharedMaterials; for (int i = 0; i < ms.Length; i++) ms[i] = ms[i] != null && ms[i].name.StartsWith("Eye") ? mats.Vertex : mats.Gorilla; r.sharedMaterials = ms;
                r.updateWhenOffscreen = false; r.localBounds = new Bounds(r.localBounds.center, Vector3.one * 3.2f); r.shadowCastingMode = UnityEngine.Rendering.ShadowCastingMode.Off;
                int lod = r.name.EndsWith("LOD1") ? 1 : r.name.EndsWith("LOD2") ? 2 : 0; if (r.name.StartsWith("Head")) { headRenderers.Add(r); if (firstPerson) r.gameObject.layer = Layers.OwnHead; }
                if (firstPerson && lod > 0) { r.enabled = false; continue; }
                lods[lod].Add(r); var mesh = r.sharedMesh; for (int i = 0; i < mesh.blendShapeCount; i++) { string n = mesh.GetBlendShapeName(i); n = n.Substring(n.LastIndexOf('.') + 1); if (!shapes.TryGetValue(n, out var l)) shapes[n] = l = new List<(SkinnedMeshRenderer, int)>(); l.Add((r, i)); }
            }
            if (!firstPerson) { var g = gameObject.AddComponent<LODGroup>(); g.SetLODs(new[] { new LOD(.35f, lods[0].ToArray()), new LOD(.12f, lods[1].ToArray()), new LOD(.01f, lods[2].ToArray()) }); g.RecalculateBounds(); }
        }
        public void SetFur(Color c) { block ??= new MaterialPropertyBlock(); block.SetColor(Fur, c); foreach (var r in model.GetComponentsInChildren<Renderer>()) r.SetPropertyBlock(block); }
        public void Shape(string name, float v) { if (shapes.TryGetValue(name, out var l)) foreach (var (r, i) in l) r.SetBlendShapeWeight(i, Mathf.Clamp01(v) * 100); }

        Rest B(string n) => bones[n];
        void Place(Rest b, Vector3 worldPos, Quaternion delta) { b.T.SetPositionAndRotation(worldPos, delta * b.R); }

        /// <summary>Poza w świecie. curl: 0 = palce proste, 1 = zaciśnięte (wskazujący ze spustu, pozostałe z chwytu).</summary>
        public void Pose(Vector3 head, Quaternion headRot, in HandPose left, in HandPose right, float dt)
        {
            float scale = transform.lossyScale.x; var flat = headRot * Vector3.forward; float yaw = Mathf.Atan2(flat.x, flat.z) * Mathf.Rad2Deg;
            // Tułów skręca za głową z opóźnieniem i pochyla się w stronę dłoni oraz ruchu
            if (!yawReady) { bodyYaw = yaw; yawReady = true; } float d = Mathf.DeltaAngle(bodyYaw, yaw), dead = Mathf.Sign(d) * Mathf.Max(0, Mathf.Abs(d) - 12); bodyYaw += dead * Mathf.Min(1, dt * 7); var body = Quaternion.Euler(0, bodyYaw, 0);
            var mid = Quaternion.Inverse(body) * ((left.Position + right.Position) / 2 - head); lean = Vector3.Lerp(lean, new Vector3(Mathf.Clamp(mid.z * 38, -14, 30), 0, Mathf.Clamp(-mid.x * 30, -16, 16)), Mathf.Min(1, dt * 6)); var torso = body * Quaternion.Euler(lean);
            var neck = B("Neck"); var headB = B("Head"); var headBase = head + headRot * (headB.P * scale); var chestPivot = head + headRot * (neck.P * scale * .55f) + torso * (neck.P * scale * .45f);
            Vector3 T(Rest b) => chestPivot + torso * ((b.P - neck.P) * scale);
            foreach (var n in new[] { "Root", "Hips", "Spine", "Chest" }) Place(B(n), T(B(n)), torso); Place(neck, chestPivot, Quaternion.Slerp(torso, headRot, .5f)); Place(headB, headBase, headRot);
            Arm("L", left, torso, T, scale); Arm("R", right, torso, T, scale); Face(headRot, dt);
        }
        void Arm(string s, in HandPose h, Quaternion torso, System.Func<Rest, Vector3> at, float scale)
        {
            Rest clav = B("Shoulder_" + s), up = B("UpperArm_" + s), fore = B("Forearm_" + s), hand = B("Hand_" + s); Vector3 clavPos = at(clav), sh = at(up), wrist = h.Position;
            // Bark wysuwa się za daleką dłonią, a przy zasięgu większym niż ręka kości się wydłużają (dłoń zawsze zgadza się z kontrolerem)
            float a = (fore.P - up.P).magnitude * scale, b = (hand.P - fore.P).magnitude * scale; var to = wrist - sh; float dist = to.magnitude; if (dist > (a + b) * .85f) sh += to / dist * Mathf.Min(.10f * scale, dist - (a + b) * .85f); to = wrist - sh; dist = Mathf.Max(.02f, to.magnitude);
            float k = Mathf.Max(1, dist / ((a + b) * .999f)), la = a * k, lb = b * k, x = Mathf.Clamp((la * la - lb * lb + dist * dist) / (2 * dist), -la, la), y = Mathf.Sqrt(Mathf.Max(0, la * la - x * x)); float side = s == "R" ? 1 : -1; var dir = to / dist;
            var pole = torso * new Vector3(side * .85f, -.35f, -.55f); pole = (pole - dir * Vector3.Dot(pole, dir)).normalized; var elbow = sh + dir * x + pole * y;
            Quaternion Aim(Rest from, Rest next, Vector3 target) => Quaternion.FromToRotation(torso * (next.P - from.P), target) * torso;
            Place(clav, clavPos, torso); Place(up, sh, Aim(up, fore, elbow - sh)); up.T.localScale = Vector3.one; var foreAim = Aim(fore, hand, wrist - elbow);
            // Dłoń: w pozie spoczynkowej palce idą wzdłuż ręki; obrót z kontrolera (przód = palce, góra = grzbiet)
            var restDir = (B("Index0_" + s).P + B("Ring0_" + s).P) / 2 - hand.P; var thumb = B("Thumb0_" + s).P - hand.P; var back = Vector3.Cross(restDir, thumb) * -side; var delta = h.Rotation * Quaternion.Inverse(Quaternion.LookRotation(restDir, back));
            Place(fore, elbow, Quaternion.Slerp(foreAim, Quaternion.FromToRotation(delta * restDir, wrist - elbow) * delta, .35f)); Place(hand, wrist, delta);
            foreach (var f in Fingers) for (int i = 0; i < 3; i++)
                {
                    var j = B(f + i + "_" + s); var parent = i == 0 ? hand : B(f + (i - 1) + "_" + s); var rel = Quaternion.Inverse(parent.R) * (j.P - parent.P); j.T.position = parent.T.position + parent.T.rotation * rel * scale;
                    float c = f == "Index" ? h.Trigger : f == "Ring" ? h.Grip : Mathf.Max(h.Thumb, h.Grip * .8f); var axis = f == "Thumb" ? Vector3.Cross(back, B("Thumb1_" + s).P - B("Thumb0_" + s).P).normalized : Vector3.Cross(back, restDir).normalized;
                    j.T.rotation = delta * Quaternion.AngleAxis((8 + c * (f == "Thumb" ? 34 : 66)) * (i + 1), axis) * j.R;
                }
        }
        void Face(Quaternion headRot, float dt)
        {
            blinkAt -= dt; float blink = blinkAt < 0 ? Mathf.Sin(Mathf.Clamp01(-blinkAt / .16f) * Mathf.PI) : 0; if (blinkAt < -.16f) blinkAt = Random.Range(2f, 5.5f);
            foreach (var s in new[] { "L", "R" }) { var e = B("Eye_" + s); var l = B("Lid_" + s); Keep(e, Quaternion.identity); Keep(l, Quaternion.Euler(Mathf.Lerp(-14 * Fear, 62, blink), 0, 0)); }
            Keep(B("Jaw"), Quaternion.Euler(Mathf.Clamp01(Voice) * 17 + Fear * 8, 0, 0)); Shape("MouthO", Voice * .6f); Shape("BrowSad", Fear); Shape("BrowUp", Fear * .6f);
            void Keep(Rest b, Quaternion local) { var h = B("Head"); b.T.SetPositionAndRotation(h.T.position + headRot * ((b.P - h.P) * transform.lossyScale.x), headRot * local * b.R); }
        }
        public Transform Bone(string n) => B(n).T;
    }
    public struct HandPose { public Vector3 Position; public Quaternion Rotation; public float Trigger, Grip, Thumb; }
    public static class Layers { public const int OwnHead = 8; }   // własna głowa: widoczna tylko w lustrach
}
