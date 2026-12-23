using System;
using System.Collections.Generic;
using System.Threading.Tasks;
using BagaBoo.Core.World;
using Godot;

namespace BagaBoo.Game
{
    /// <summary>Buduje siatki poziomu z danych wypalonych przez tools/quest3/levels. Kolizje liczy rdzeń, więc siatki nie mają kształtów fizyki.</summary>
    public sealed partial class LevelView : Node3D
    {
        static readonly StringName Fog = "baga_fog", Atlas = "atlas", SkyColor = "sky";
        const Mesh.ArrayFormat Custom0Bytes = (Mesh.ArrayFormat)((long)Mesh.ArrayCustomFormat.Rgba8Unorm << (int)Mesh.ArrayFormat.FormatCustom0Shift), Custom0Floats = (Mesh.ArrayFormat)((long)Mesh.ArrayCustomFormat.RgbFloat << (int)Mesh.ArrayFormat.FormatCustom0Shift);
        public LevelLayout Layout { get; private set; }
        /// <summary>Siatki bram (1..99) i ruchomych obiektów (100 + numer z Layout.Movers).</summary>
        public readonly Dictionary<int, MeshInstance3D> Parts = new Dictionary<int, MeshInstance3D>();
        public Color Background { get; private set; }

        public static bool Exists(string id) => FileAccess.FileExists("res://levels/" + id + ".json");
        /// <summary>Czyta i przygotowuje dane poziomu poza wątkiem gry, żeby obraz w goglach nie stanął; siatki powstają partiami w kolejnych klatkach.</summary>
        /// <param name="prepare">Zmiana danych przed budową siatek, np. nowy układ labiryntu.</param>
        public static async Task<LevelView> Load(string id, Materials mats, Func<Task> frame, Action<LevelLayout, LevelGeometry> prepare = null)
        {
            string json = FileAccess.GetFileAsString("res://levels/" + id + ".json"); var bytes = FileAccess.GetFileAsBytes("res://levels/" + id + "_mesh.bytes");
            var work = Task.Run(() => { var l = LevelLayout.Read(json); var g = LevelGeometry.Read(bytes); prepare?.Invoke(l, g); return (l, g); }); while (!work.IsCompleted) await frame();
            var (layout, geometry) = await work; var view = new LevelView { Name = "Level_" + id, Layout = layout }; await view.Build(geometry, mats, frame); return view;
        }
        async Task Build(LevelGeometry g, Materials mats, Func<Task> frame)
        {
            int sent = 0;
            foreach (var c in g.Chunks)
            {
                int n = c.VertexCount; var p = new Vector3[n]; var a = new Color[n]; var t = new int[c.Indices.Length];
                for (int i = 0; i < n; i++) { p[i] = new Vector3(c.Positions[i * 3], c.Positions[i * 3 + 1], c.Positions[i * 3 + 2]); a[i] = Color.Color8(c.Albedo[i * 4], c.Albedo[i * 4 + 1], c.Albedo[i * 4 + 2], c.Albedo[i * 4 + 3]); }
                for (int i = 0; i < t.Length; i++) t[i] = c.Indices[i];
                var o = Add(c.Part == 0 ? "chunk" : "part" + c.Part, Surface(p, t, mats.World, Custom0Bytes, (Mesh.ArrayType.Color, a), (Mesh.ArrayType.Custom0, c.Light))); if (c.Part != 0) Parts[c.Part] = o; if ((sent += n) > 40000) { sent = 0; await frame(); }
            }
            if (g.SignGlow.Length > 0)
            {
                int n = g.SignGlow.Length; var p = new Vector3[n]; var u = new Vector2[n];
                for (int i = 0; i < n; i++) { p[i] = new Vector3(g.SignPositions[i * 3], g.SignPositions[i * 3 + 1], g.SignPositions[i * 3 + 2]); u[i] = new Vector2(g.SignUv[i * 2], 1 - g.SignUv[i * 2 + 1]); }
                var signs = (ShaderMaterial)mats.Sign.Duplicate(); signs.SetShaderParameter(Atlas, GD.Load<Texture2D>("res://levels/" + Layout.Id + "_signs.png")); Add("signs", Surface(p, null, signs, 0, (Mesh.ArrayType.TexUV, u)));
            }
            Halos(mats); Ropes(mats);
            var sky = Vec(Layout.SkyColor ?? Layout.FogColor); var fog = Vec(Layout.FogColor ?? Layout.SkyColor); Background = new Color(sky.X, sky.Y, sky.Z).LinearToSrgb();
            var dome = (ShaderMaterial)mats.Sky.Duplicate(); dome.SetShaderParameter(SkyColor, sky); var so = Add("sky", new SphereMesh { Radius = 1, Height = 2, RadialSegments = 32, Rings = 16, Material = dome }); so.CustomAabb = new Aabb(-Vector3.One * 5000, Vector3.One * 10000);   // kopuła nigdy nie znika z kadru, położenie liczy shader
            fog.W = Layout.FogColor == null ? 0 : (float)(Layout.FogDensity > 0 ? Layout.FogDensity : 1.2 / Math.Max(1, Layout.FogFar)) * .8f; FogDensity = fog.W; RenderingServer.GlobalShaderParameterSet(Fog, fog); SetGlow(Colors.Black, 0); RenderingServer.GlobalShaderParameterSet(Light, 1f); SetLamp(Vector3.Down * 999, Colors.Black, 1);
        }
        static Vector4 Vec(double[] c) => c == null ? new Vector4(0, 0, 0, 1) : new Vector4((float)c[0], (float)c[1], (float)c[2], 1);
        MeshInstance3D Add(string n, Mesh m) { var o = new MeshInstance3D { Name = n, Mesh = m, CastShadow = GeometryInstance3D.ShadowCastingSetting.Off }; AddChild(o); return o; }
        public static ArrayMesh Surface(Vector3[] p, int[] index, Material mat, Mesh.ArrayFormat flags, params (Mesh.ArrayType, Variant)[] more)
        {
            var a = new Godot.Collections.Array(); a.Resize((int)Mesh.ArrayType.Max); a[(int)Mesh.ArrayType.Vertex] = p; if (index != null) a[(int)Mesh.ArrayType.Index] = index; foreach (var (k, v) in more) a[(int)k] = v;
            var m = new ArrayMesh(); m.AddSurfaceFromArrays(Mesh.PrimitiveType.Triangles, a, null, null, flags); m.SurfaceSetMaterial(0, mat); return m;
        }
        /// <summary>Otwiera bramę o podanym numerze: znika kolizja i siatka.</summary>
        public void OpenGate(int number)
        {
            if (Layout.Gates.TryGetValue(number, out var g)) { Layout.Motor.Obstacles.Remove(g); Layout.Motor.Generation++; }
            if (Parts.TryGetValue(number, out var o)) o.Visible = false;
        }
        /// <summary>Przesuwa i obraca część wokół jej środka (siatki są zapisane we współrzędnych świata).</summary>
        public void MovePart(int number, Vector3 pivot, Vector3 offset, Basis turn) => Parts[number].Transform = new Transform3D(turn, pivot + offset - turn * pivot);
        /// <summary>Barwi część poziomu; przezroczystość to siła koloru.</summary>
        public void Tint(int number, Color c) => Parts[number].SetInstanceShaderParameter(TintName, c);
        static readonly StringName TintName = "tint"; public float FogDensity { get; private set; }
        /// <summary>Mutator Pitch black: ciemniejsze światło otoczenia i gęstsza mgła.</summary>
        public void Dim(float light, float fog) { RenderingServer.GlobalShaderParameterSet(Light, light); FogDensity *= fog; var c = Layout.FogColor; if (c != null) SetFog(new Color((float)c[0], (float)c[1], (float)c[2]), FogDensity); }
        public void SetFog(Color c, float density) => RenderingServer.GlobalShaderParameterSet(Fog, new Vector4(c.R, c.G, c.B, density));
        /// <summary>Łuna od świecącej podłogi: rozjaśnia wszystko, co jest nisko nad nią.</summary>
        public static void SetGlow(Color c, float y) => RenderingServer.GlobalShaderParameterSet(Glow, new Vector4(c.R, c.G, c.B, y));
        /// <summary>Jedno ruchome światło w poziomie, np. latarnia potwora.</summary>
        public static void SetLamp(Vector3 at, Color c, float range) { RenderingServer.GlobalShaderParameterSet(LampPos, new Vector4(at.X, at.Y, at.Z, range)); RenderingServer.GlobalShaderParameterSet(LampColor, new Vector4(c.R, c.G, c.B, 0)); }
        /// <summary>Poświata; pair = dwoje oczu.</summary>
        public static MeshInstance3D Shine(Materials mats, Node parent, Vector3 at, Color c, float radius, bool pair = false)
        {
            var o = new MeshInstance3D { Mesh = new QuadMesh { Size = Vector2.One, Material = mats.Glow }, Position = at, CastShadow = GeometryInstance3D.ShadowCastingSetting.Off, CustomAabb = new Aabb(-Vector3.One * radius, Vector3.One * radius * 2) }; parent.AddChild(o); o.SetInstanceShaderParameter("color", c); o.SetInstanceShaderParameter("radius", radius); o.SetInstanceShaderParameter("pair", pair ? 1f : 0f); return o;
        }
        static readonly StringName Light = "baga_light", LampPos = "baga_lamp_pos", LampColor = "baga_lamp_color", Glow = "baga_glow"; Node3D[] ropes;
        void Ropes(Materials mats)
        {
            ropes = new Node3D[Layout.Motor.Ropes.Count]; for (int i = 0; i < ropes.Length; i++)
            {
                float len = (float)Layout.Motor.Ropes[i].Length; ropes[i] = new Node3D { Name = "rope" + i, Position = Layout.Motor.Ropes[i].Anchor.ToGodot() }; AddChild(ropes[i]);
                foreach (var (m, y) in new (Mesh, float)[] { (new CylinderMesh { TopRadius = .055f, BottomRadius = .055f, Height = len, RadialSegments = 7, Rings = 0, Material = mats.Vertex }, -len / 2), (new SphereMesh { Radius = .12f, Height = .24f, RadialSegments = 8, Rings = 5, Material = mats.Vertex }, -len) }) { var o = new MeshInstance3D { Mesh = m, Position = Vector3.Up * y, CastShadow = GeometryInstance3D.ShadowCastingSetting.Off }; ropes[i].AddChild(o); o.SetInstanceShaderParameter(TintName, new Color(.42f, .32f, .22f)); }
            }
        }
        /// <summary>Co klatkę: liny idą za rdzeniem ruchu.</summary>
        public void Step() { for (int i = 0; i < ropes.Length; i++) ropes[i].Quaternion = Convert.Between(Vector3.Down, Layout.Motor.Ropes[i].Dir.ToGodot()); }
        /// <summary>Usuwa poświaty rzeczy, które rysuje skrypt poziomu (przedmioty, brama, potwór).</summary>
        public void DropHalos(Materials mats, System.Predicate<Vector3> gone) { if (Layout.Halos.RemoveAll(h => gone(h.At.ToGodot())) == 0) return; GetNodeOrNull("halos")?.Free(); Halos(mats); }
        void Halos(Materials mats)
        {
            int n = Layout.Halos.Count; if (n == 0) return; var p = new Vector3[n * 4]; var u = new float[n * 12]; var c = new Color[n * 4]; var t = new int[n * 6];
            for (int i = 0; i < n; i++)
            {
                var h = Layout.Halos[i]; for (int k = 0; k < 4; k++) { int v = i * 4 + k; p[v] = h.At.ToGodot(); u[v * 3] = k == 1 || k == 2 ? 1 : -1; u[v * 3 + 1] = k > 1 ? 1 : -1; u[v * 3 + 2] = (float)h.Radius; c[v] = new Color((float)h.Color[0], (float)h.Color[1], (float)h.Color[2]); }
                int[] q = { 0, 2, 1, 0, 3, 2 }; for (int k = 0; k < 6; k++) t[i * 6 + k] = i * 4 + q[k];
            }
            Add("halos", Surface(p, t, mats.Halo, Custom0Floats, (Mesh.ArrayType.Color, c), (Mesh.ArrayType.Custom0, u))).ExtraCullMargin = 2;
        }
    }

    /// <summary>Wspólne materiały gry.</summary>
    public sealed class Materials
    {
        public readonly ShaderMaterial World = M("world"), Sign = M("sign"), Gorilla = M("gorilla"), Vertex = M("vertex_color"), Ui = M("ui"), Sky = M("sky"), Halo = M("halo"), Glow = M("glow"), Fade = M("fade");
        static ShaderMaterial M(string s) => new ShaderMaterial { Shader = GD.Load<Shader>("res://shaders/" + s + ".gdshader") };
        public Materials()
        {
            World.SetShaderParameter("detail", GD.Load<TextureLayered>("res://textures/detail.png")); Gorilla.SetShaderParameter("mask", GD.Load<Texture2D>("res://textures/gorilla_mask.png")); Sky.RenderPriority = -10; Sign.RenderPriority = -5; Ui.RenderPriority = 10; Fade.RenderPriority = 100;
        }
    }
}
