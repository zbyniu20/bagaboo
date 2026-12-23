using System.Collections.Generic;
using Godot;

namespace BagaBoo.Game
{
    /// <summary>Potwór-lalka z osobnych części na stawach (art/quest3/mannequin.py). Chód, bieg i rozglądanie liczy kod, więc krok zawsze pasuje do prędkości.</summary>
    public sealed partial class Doll : Node3D
    {
        sealed class Joint { public MeshInstance3D T; public Vector3 P; public Quaternion R; }
        readonly Dictionary<string, Joint> joints = new Dictionary<string, Joint>(); readonly Dictionary<string, (Vector3 p, Quaternion d)> now = new Dictionary<string, (Vector3, Quaternion)>(); float phase, speed, reach, twitch, clock; Vector3 last; bool placed;
        static readonly (string, float)[] Sides = { ("L", 1f), ("R", -1f) }; const float Stride = .82f;   // droga na pół okresu kroku
        /// <summary>Obrót głowy względem tułowia w stopniach (dodatni = w prawo).</summary>
        public float Look, Size = 1, Crouch; public bool Hunting;

        public static Doll Create(string model, Materials mats, Node parent)
        {
            var d = new Doll { Name = model }; parent.AddChild(d); d.TopLevel = true; var m = GD.Load<PackedScene>("res://models/" + model + ".glb").Instantiate<Node3D>(); d.AddChild(m);
            foreach (var (t, at) in Parts(m, Transform3D.Identity))
            {
                d.joints[t.Name] = new Joint { T = t, P = at.Origin, R = at.Basis.GetRotationQuaternion() }; t.Owner = null; t.GetParent().RemoveChild(t); d.AddChild(t); t.CastShadow = GeometryInstance3D.ShadowCastingSetting.Off; for (int i = 0; i < t.Mesh.GetSurfaceCount(); i++) t.SetSurfaceOverrideMaterial(i, mats.Vertex);
            }
            m.QueueFree();
            foreach (var n in new[] { "Eyes", "Lamp" }) if (d.joints.TryGetValue(n, out var g)) g.T.SetInstanceShaderParameter("glow", 3.5f); d.Eyes(false); return d;
        }
        /// <summary>Części modelu od najgłębszych, z położeniem względem całej lalki.</summary>
        static List<(MeshInstance3D, Transform3D)> Parts(Node n, Transform3D at)
        {
            var l = new List<(MeshInstance3D, Transform3D)>(); foreach (var c in n.GetChildren()) if (c is Node3D q) { l.AddRange(Parts(q, at * q.Transform)); if (q is MeshInstance3D m) l.Add((m, at * q.Transform)); } return l;
        }
        public void Tint(Color c) { foreach (var (n, j) in joints) if (n != "Eyes") j.T.SetInstanceShaderParameter("tint", c); }
        public void Eyes(bool on) => joints["Eyes"].T.Visible = on;
        /// <summary>Ustawia lalkę; prędkość kroku wynika z przebytej drogi.</summary>
        public void Move(Vector3 at, Vector3 forward, float dt)
        {
            float go = placed ? at.DistanceTo(last) : 0; if (go > 1.5f) go = 0; last = at; placed = true; clock += dt; speed = Mathf.Lerp(speed, dt > 0 ? go / dt : 0, Mathf.Min(1, dt * 8)); phase += go / Stride * Mathf.Pi; reach = Mathf.MoveToward(reach, Hunting ? 1 : 0, dt * 2.5f); twitch -= dt; if (twitch < -.12f) twitch = (float)GD.RandRange(.6, 2.6);
            GlobalTransform = new Transform3D(new Basis(Convert.Look(forward, Vector3.Up)).Scaled(Vector3.One * Size), at); Pose();
        }
        void Pose()
        {
            float walk = Mathf.Clamp(speed / 1.2f, 0, 1), run = Mathf.Clamp((speed - 1.5f) / 3, 0, 1), s = Mathf.Sin(phase), c = Mathf.Cos(phase), jerk = twitch < 0 && Hunting ? Mathf.Sin(twitch * 90) * 16 : 0, idle = Mathf.Sin(clock * 1.7f), swing = Mathf.Lerp(24, 42, run) * walk;
            Set("Hips", null, Convert.Turn(4 * run, s * 7 * walk, c * 3 * walk), (Mathf.Abs(c) - 1) * .045f * walk - Crouch * .34f);
            Set("Torso", "Hips", Convert.Turn(Mathf.Lerp(3, 20, run) * walk + idle * .8f + Crouch * 34, -s * 11 * walk, 0)); Set("Head", "Torso", Convert.Turn(-Mathf.Lerp(2, 16, run) * walk + jerk * .3f - Crouch * 26, Look, jerk)); Set("Eyes", "Head", Quaternion.Identity);
            foreach (var (side, k) in Sides)
            {
                float leg = s * k, lift = Mathf.Max(0, c * k); Set("Thigh_" + side, "Hips", Convert.Turn(-leg * swing - lift * 16 * walk - Crouch * 58, 0, 0)); Set("Shin_" + side, "Thigh_" + side, Convert.Turn(lift * Mathf.Lerp(42, 82, run) * walk + 3 + Crouch * 96, 0, 0)); Set("Foot_" + side, "Shin_" + side, Convert.Turn(-lift * 14 * walk - Crouch * 38, 0, 0));
                float arm = -leg * swing * .9f * (1 - reach) - (62 + 9 * Mathf.Sin(phase * .5f + k)) * reach; Set("UpperArm_" + side, "Torso", Convert.Turn(arm, 0, k * 4)); Set("Forearm_" + side, "UpperArm_" + side, Convert.Turn(-Mathf.Lerp(12 + 10 * walk, 34 + 10 * s * k, reach), 0, 0)); Set("Hand_" + side, "Forearm_" + side, Convert.Turn(28 * reach + idle * 4, 0, 0));
            }
            if (joints.ContainsKey("Lamp")) Set("Lamp", "Hand_L", Quaternion.Identity); if (joints.ContainsKey("Tail")) Set("Tail", "Hips", Convert.Turn(idle * 5 - run * 24, Mathf.Sin(clock * (Crouch > .1f ? 38 : 2 + 3 * run)) * (Crouch > .1f ? 12 : 20), 0));
        }
        void Set(string name, string parent, Quaternion turn, float lift = 0)
        {
            var j = joints[name]; Vector3 p; if (parent == null) p = j.P + Vector3.Up * lift; else { var up = now[parent]; turn = (up.d * turn).Normalized(); p = up.p + up.d * (j.P - joints[parent].P); }
            now[name] = (p, turn); j.T.Position = p; j.T.Quaternion = (turn * j.R).Normalized();
        }
        /// <summary>Świecąca latarnia odmiany z lampą.</summary>
        public Node3D Lamp => joints.TryGetValue("Lamp", out var l) ? l.T : null;
        public Vector3 Face => GlobalTransform * (now.TryGetValue("Head", out var h) ? h.p + h.d * new Vector3(0, .13f, -.1f) : Vector3.Up * 1.7f);
    }
}
