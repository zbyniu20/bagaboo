using BagaBoo.Core.World;
using UnityEngine;
using UnityEngine.Rendering;

namespace BagaBoo.Game
{
    /// <summary>Buduje siatki poziomu z danych wypalonych przez tools/quest3/levels. Kolizje liczy rdzeń, więc siatki nie mają colliderów.</summary>
    public sealed class LevelView : MonoBehaviour
    {
        public LevelLayout Layout { get; private set; }
        static readonly int FogColor = Shader.PropertyToID("_BagaFogColor"), FogDensity = Shader.PropertyToID("_BagaFogDensity"), MainTex = Shader.PropertyToID("_MainTex");
        /// <summary>Siatki bram (1..99) i ruchomych obiektów (100 + numer z Layout.Movers).</summary>
        public readonly System.Collections.Generic.Dictionary<int, GameObject> Parts = new System.Collections.Generic.Dictionary<int, GameObject>();
        Material signs, sky;

        public static bool Exists(string id) => Resources.Load<TextAsset>("Levels/" + id) != null;
        /// <param name="prepare">Zmiana danych przed budową siatek, np. nowy układ labiryntu.</param>
        public static LevelView Load(string id, Materials mats, System.Action<LevelLayout, LevelGeometry> prepare = null)
        {
            var json = Resources.Load<TextAsset>("Levels/" + id); var bytes = Resources.Load<TextAsset>("Levels/" + id + "_mesh");
            var go = new GameObject("Level " + id); var view = go.AddComponent<LevelView>(); view.Layout = LevelLayout.Read(json.text); var g = LevelGeometry.Read(bytes.bytes); prepare?.Invoke(view.Layout, g); view.Build(g, mats);
            Resources.UnloadAsset(json); Resources.UnloadAsset(bytes); return view;
        }
        void Build(LevelGeometry g, Materials mats)
        {
            foreach (var c in g.Chunks)
            {
                int n = c.VertexCount; var p = new Vector3[n]; var a = new Color32[n]; var l = new Vector4[n]; var t = new ushort[c.Indices.Length];
                for (int i = 0; i < n; i++)
                {
                    p[i] = new Vector3(c.Positions[i * 3], c.Positions[i * 3 + 1], -c.Positions[i * 3 + 2]); a[i] = new Color32(c.Albedo[i * 4], c.Albedo[i * 4 + 1], c.Albedo[i * 4 + 2], c.Albedo[i * 4 + 3]);
                    l[i] = new Vector4(c.Light[i * 4], c.Light[i * 4 + 1], c.Light[i * 4 + 2], c.Light[i * 4 + 3]) / 255f;
                }
                for (int i = 0; i < t.Length; i += 3) { t[i] = c.Indices[i]; t[i + 1] = c.Indices[i + 2]; t[i + 2] = c.Indices[i + 1]; }   // odbicie osi Z odwraca kolejność ścian
                var m = new Mesh { name = "chunk" }; m.vertices = p; m.colors32 = a; m.SetUVs(0, l); m.SetIndices(t, MeshTopology.Triangles, 0); m.UploadMeshData(true); var o = Add(c.Part == 0 ? "chunk" : "part " + c.Part, m, mats.World); if (c.Part != 0) { o.isStatic = false; Parts[c.Part] = o; }
            }
            if (g.SignGlow.Length > 0)
            {
                int n = g.SignGlow.Length; var p = new Vector3[n]; var u = new Vector2[n]; var t = new int[n];
                for (int i = 0; i < n; i++) { p[i] = new Vector3(g.SignPositions[i * 3], g.SignPositions[i * 3 + 1], -g.SignPositions[i * 3 + 2]); u[i] = new Vector2(g.SignUv[i * 2], g.SignUv[i * 2 + 1]); t[i] = i; }
                var m = new Mesh { name = "signs", indexFormat = n > 65000 ? IndexFormat.UInt32 : IndexFormat.UInt16 }; m.vertices = p; m.uv = u; m.triangles = t; m.UploadMeshData(true);
                signs = new Material(mats.Sign); signs.SetTexture(MainTex, Resources.Load<Texture2D>("Levels/" + Layout.Id + "_signs")); Add("signs", m, signs);
            }
            Halos(mats);
            var ball = GameObject.CreatePrimitive(PrimitiveType.Sphere); Destroy(ball.GetComponent<Collider>()); var dome = ball.GetComponent<MeshFilter>().sharedMesh; Destroy(ball); sky = new Material(mats.Sky); var sc = Layout.SkyColor ?? Layout.FogColor ?? new double[] { 0, 0, 0 }; sky.SetVector("_SkyColor", new Vector4((float)sc[0], (float)sc[1], (float)sc[2], 1));
            var so = Add("sky", dome, sky); so.transform.localScale = Vector3.one * 900;   // granice ogromne: kopuła nigdy nie znika z kadru, położenie liczy shader
            var fog = Layout.FogColor ?? Layout.SkyColor ?? new double[] { 0, 0, 0 }; Shader.SetGlobalVector(FogColor, new Vector4((float)fog[0], (float)fog[1], (float)fog[2], 1));
            Shader.SetGlobalFloat(FogDensity, Layout.FogColor == null ? 0 : (float)(Layout.FogDensity > 0 ? Layout.FogDensity : 1.2 / System.Math.Max(1, Layout.FogFar)) * .8f);
        }
        public Color Background { get { var c = Layout.SkyColor ?? Layout.FogColor ?? new double[] { 0, 0, 0 }; return new Color((float)c[0], (float)c[1], (float)c[2]).gamma; } }
        GameObject Add(string n, Mesh m, Material mat)
        {
            var o = new GameObject(n) { isStatic = true }; o.transform.SetParent(transform, false); o.AddComponent<MeshFilter>().sharedMesh = m; var r = o.AddComponent<MeshRenderer>(); r.sharedMaterial = mat;
            r.shadowCastingMode = ShadowCastingMode.Off; r.receiveShadows = false; r.lightProbeUsage = LightProbeUsage.Off; r.reflectionProbeUsage = ReflectionProbeUsage.Off; return o;
        }
        /// <summary>Otwiera bramę o podanym numerze: znika kolizja i siatka.</summary>
        public void OpenGate(int number)
        {
            if (Layout.Gates.TryGetValue(number, out var g)) { Layout.Motor.Obstacles.Remove(g); Layout.Motor.Generation++; }
            if (Parts.TryGetValue(number, out var o)) o.SetActive(false);
        }
        void Halos(Materials mats)
        {
            int n = Layout.Halos.Count; if (n == 0) return; var p = new Vector3[n * 4]; var u = new Vector3[n * 4]; var c = new Color[n * 4]; var t = new int[n * 6];
            for (int i = 0; i < n; i++)
            {
                var h = Layout.Halos[i]; for (int k = 0; k < 4; k++) { p[i * 4 + k] = h.At.ToUnity(); u[i * 4 + k] = new Vector3(k == 1 || k == 2 ? 1 : -1, k > 1 ? 1 : -1, (float)h.Radius); c[i * 4 + k] = new Color((float)h.Color[0], (float)h.Color[1], (float)h.Color[2]); }
                int q = i * 6, v = i * 4; t[q] = v; t[q + 1] = v + 2; t[q + 2] = v + 1; t[q + 3] = v; t[q + 4] = v + 3; t[q + 5] = v + 2;
            }
            var m = new Mesh { name = "halos", vertices = p, colors = c, triangles = t }; m.SetUVs(0, u); var b = m.bounds; b.Expand(4); m.bounds = b; Add("halos", m, mats.Halo);
        }
        void OnDestroy() { foreach (var f in GetComponentsInChildren<MeshFilter>(true)) if (f.name != "sky") Destroy(f.sharedMesh); Destroy(sky); if (signs != null) Destroy(signs); }
    }

    /// <summary>Wspólne materiały; shadery są w Resources, żeby build ich nie usunął.</summary>
    public sealed class Materials
    {
        public readonly Material World, Sign, Gorilla, Vertex, Ui, Sky, Halo;
        static readonly int Mask = Shader.PropertyToID("_MaskTex");
        public Materials()
        {
            Material M(string s) => new Material(Resources.Load<Shader>("Shaders/" + s)) { enableInstancing = true };
            World = M("World"); World.SetTexture("_Detail", Resources.Load<Texture2DArray>("World/Detail")); Sign = M("Sign"); Gorilla = M("Gorilla"); Vertex = M("VertexColor"); Ui = M("Ui"); Sky = M("Sky"); Halo = M("Halo"); Gorilla.SetTexture(Mask, Resources.Load<Texture2D>("Gorilla/Gorilla_M"));
        }
    }
}
