using System.Collections.Generic;
using UnityEngine;

namespace BagaBoo.Game
{
    /// <summary>Potwór-lalka z osobnych części na stawach (art/quest3/mannequin.py). Chód, bieg i rozglądanie liczy kod, więc krok zawsze pasuje do prędkości.</summary>
    public sealed class Doll : MonoBehaviour
    {
        sealed class Joint { public Transform T; public Vector3 P; public Quaternion R; }
        readonly Dictionary<string, Joint> joints = new Dictionary<string, Joint>(); float phase, speed, reach, twitch; Vector3 last; bool placed; Renderer eyes;
        /// <summary>Obrót głowy względem tułowia w stopniach (dodatni = w prawo).</summary>
        public float Look; public bool Hunting;
        /// <summary>Długość kroku w metrach przypadająca na pół okresu.</summary>
        const float Stride = .82f;

        public static Doll Create(string model, Materials mats, Transform parent)
        {
            var d = new GameObject(model).AddComponent<Doll>(); d.transform.SetParent(parent, false); var m = Instantiate(Resources.Load<GameObject>("Monsters/" + model), d.transform).transform; m.localPosition = Vector3.zero;
            foreach (var t in m.GetComponentsInChildren<Transform>()) if (t != m) d.joints[t.name] = new Joint { T = t };
            var center = d.joints["Eyes"].T.GetComponent<Renderer>().bounds.center - d.joints["Head"].T.position; center.y = 0; m.localRotation = Quaternion.FromToRotation(center.normalized, Vector3.forward) * m.localRotation;   // twarz w +Z niezależnie od osi eksportu
            foreach (var j in d.joints.Values) { j.P = j.T.position - d.transform.position; j.R = j.T.rotation; }
            foreach (var r in m.GetComponentsInChildren<MeshRenderer>()) { r.sharedMaterial = mats.Vertex; r.shadowCastingMode = UnityEngine.Rendering.ShadowCastingMode.Off; }
            var glow = new MaterialPropertyBlock(); glow.SetFloat("_Glow", 3.5f); d.eyes = d.joints["Eyes"].T.GetComponent<Renderer>(); d.eyes.SetPropertyBlock(glow); d.Eyes(false); return d;
        }
        public void Eyes(bool on) => eyes.enabled = on;
        /// <summary>Ustawia lalkę; prędkość kroku wynika z przebytej drogi.</summary>
        public void Move(Vector3 at, Vector3 forward, float dt)
        {
            float go = placed ? Vector3.Distance(at, last) : 0; if (go > 1.5f) go = 0; last = at; placed = true; speed = Mathf.Lerp(speed, dt > 0 ? go / dt : 0, Mathf.Min(1, dt * 8)); phase += go / Stride * Mathf.PI; reach = Mathf.MoveTowards(reach, Hunting ? 1 : 0, dt * 2.5f); twitch -= dt; if (twitch < -.12f) twitch = Random.Range(.6f, 2.6f);
            transform.SetPositionAndRotation(at, Quaternion.LookRotation(forward)); Pose();
        }
        void Pose()
        {
            float walk = Mathf.Clamp01(speed / 1.2f), run = Mathf.Clamp01((speed - 1.5f) / 3), s = Mathf.Sin(phase), c = Mathf.Cos(phase), jerk = twitch < 0 && Hunting ? Mathf.Sin(twitch * 90) * 16 : 0, idle = Mathf.Sin(Time.time * 1.7f); float swing = Mathf.Lerp(24, 42, run) * walk;
            var body = transform.rotation; Set("Hips", null, body * Quaternion.Euler(4 * run, s * 7 * walk, c * 3 * walk), new Vector3(0, (Mathf.Abs(c) - 1) * .045f * walk, 0));
            Set("Torso", "Hips", Quaternion.Euler(Mathf.Lerp(3, 20, run) * walk + idle * .8f, -s * 11 * walk, 0)); Set("Head", "Torso", Quaternion.Euler(-Mathf.Lerp(2, 16, run) * walk + jerk * .3f, Look, jerk)); Set("Eyes", "Head", Quaternion.identity);
            foreach (var (side, k) in new[] { ("L", 1f), ("R", -1f) })
            {
                float leg = s * k, lift = Mathf.Max(0, c * k); Set("Thigh_" + side, "Hips", Quaternion.Euler(-leg * swing - lift * 16 * walk, 0, 0)); Set("Shin_" + side, "Thigh_" + side, Quaternion.Euler(lift * Mathf.Lerp(42, 82, run) * walk + 3, 0, 0)); Set("Foot_" + side, "Shin_" + side, Quaternion.Euler(-lift * 14 * walk, 0, 0));
                float arm = -leg * swing * .9f * (1 - reach) - (62 + 9 * Mathf.Sin(phase * .5f + k)) * reach; Set("UpperArm_" + side, "Torso", Quaternion.Euler(arm, 0, k * 4)); Set("Forearm_" + side, "UpperArm_" + side, Quaternion.Euler(-Mathf.Lerp(12 + 10 * walk, 34 + 10 * s * k, reach), 0, 0)); Set("Hand_" + side, "Forearm_" + side, Quaternion.Euler(28 * reach + idle * 4, 0, 0));
            }
        }
        readonly Dictionary<string, (Vector3 p, Quaternion d)> now = new Dictionary<string, (Vector3, Quaternion)>();
        void Set(string name, string parent, Quaternion turn, Vector3 offset = default)
        {
            var j = joints[name]; Vector3 p; Quaternion d; float k = transform.lossyScale.x; if (parent == null) { d = turn; p = transform.position + transform.rotation * ((j.P + offset) * k); } else { var up = now[parent]; d = up.d * turn; p = up.p + up.d * ((j.P - joints[parent].P) * k); }
            now[name] = (p, d); j.T.SetPositionAndRotation(p, d * j.R);
        }
        public Vector3 Face => now.TryGetValue("Head", out var h) ? h.p + h.d * new Vector3(0, .13f, .1f) : transform.position + Vector3.up * 1.7f;
    }
}
