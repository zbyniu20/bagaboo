using System;
using System.Collections.Generic;

namespace BagaBoo.Core.World
{
    /// <summary>Zbiera ściany z kolorem i światłem w wierzchołkach i dzieli je na sektory (do 65 tys. wierzchołków) w formacie LevelGeometry.</summary>
    public sealed class MeshSink
    {
        /// <summary>Światło liniowe w punkcie: (pozycja, normalna) na RGB. Zapis jak w bake.mjs: sqrt(v / 4).</summary>
        public delegate Vec3d LightAt(Vec3d p, Vec3d n);
        sealed class Bin { public readonly List<Vec3d> P = new List<Vec3d>(); public readonly List<byte> A = new List<byte>(), L = new List<byte>(); public readonly List<ushort> I = new List<ushort>(); }
        readonly Dictionary<(int, int, int, int), Bin> bins = new Dictionary<(int, int, int, int), Bin>(); readonly double sector;
        public LightAt Light; public int Part;
        public MeshSink(double sector) { this.sector = sector; }

        Bin For(Vec3d c, int more)
        {
            int x = (int)Math.Floor(c.X / sector), z = (int)Math.Floor(c.Z / sector); for (int k = 0; ; k++) { var key = (Part, x, z, k); if (!bins.TryGetValue(key, out var b)) bins[key] = b = new Bin(); if (b.P.Count + more <= 65000) return b; }
        }
        static byte Byte(double v) => (byte)Math.Max(0, Math.Min(255, Math.Round(v)));
        static void Put(Bin b, Vec3d p, Vec3d color, double emissive, Vec3d light, int material) { b.P.Add(p); b.A.Add(Byte(color.X)); b.A.Add(Byte(color.Y)); b.A.Add(Byte(color.Z)); b.A.Add(Byte(emissive * 255)); foreach (double v in new[] { light.X, light.Y, light.Z }) b.L.Add(Byte(Math.Sqrt(Math.Max(0, v) / 4) * 255)); b.L.Add((byte)material); }

        /// <summary>Wielokąt wypukły; kolejność wierzchołków przeciwna do ruchu wskazówek, patrząc od strony normalnej.</summary>
        public void Polygon(IReadOnlyList<Vec3d> points, Vec3d normal, Func<Vec3d, Vec3d> color, int material, double emissive = 0)
        {
            double x = 0, z = 0; foreach (var p in points) { x += p.X; z += p.Z; } var b = For(new Vec3d(x / points.Count, 0, z / points.Count), points.Count); int o = b.P.Count;
            foreach (var p in points) Put(b, p, color(p), emissive, Light(p, normal), material); for (int i = 2; i < points.Count; i++) { b.I.Add((ushort)o); b.I.Add((ushort)(o + i - 1)); b.I.Add((ushort)(o + i)); }
        }
        /// <summary>Gotowy trójkąt z wypalonym światłem (np. przeniesiony z innego sektora).</summary>
        public void Baked(Vec3d[] p, double[][] albedoAndLight)
        {
            var b = For((p[0] + p[1] + p[2]) * (1 / 3.0), p.Length); int o = b.P.Count; for (int i = 0; i < p.Length; i++) { b.P.Add(p[i]); for (int k = 0; k < 4; k++) { b.A.Add(Byte(albedoAndLight[i][k])); b.L.Add(Byte(albedoAndLight[i][k + 4])); } }
            for (int i = 2; i < p.Length; i++) { b.I.Add((ushort)o); b.I.Add((ushort)(o + i - 1)); b.I.Add((ushort)(o + i)); }
        }
        /// <summary>Prostokąt o z osiami u i v podzielony siatką; wspólne wierzchołki, więc światło jest ciągłe.</summary>
        public void Grid(Vec3d o, Vec3d u, Vec3d v, double[] us, double[] vs, Vec3d normal, Func<Vec3d, Vec3d> color, int material)
        {
            var b = For(o + u * us[us.Length / 2] + v * vs[0], us.Length * vs.Length); int s = b.P.Count, w = us.Length;
            foreach (double q in vs) foreach (double p in us) { var at = o + u * p + v * q; Put(b, at, color(at), 0, Light(at, normal), material); }
            for (int j = 0; j + 1 < vs.Length; j++) for (int i = 0; i + 1 < w; i++) { int a = s + j * w + i; foreach (int k in new[] { a, a + 1, a + w + 1, a, a + w + 1, a + w }) b.I.Add((ushort)k); }
        }
        public void Box(Vec3d min, Vec3d max, Func<Vec3d, Vec3d> color, int material, double emissive = 0)
        {
            double x0 = min.X, y0 = min.Y, z0 = min.Z, x1 = max.X, y1 = max.Y, z1 = max.Z; void Q(double nx, double ny, double nz, params double[] p) => Polygon(new[] { new Vec3d(p[0], p[1], p[2]), new Vec3d(p[3], p[4], p[5]), new Vec3d(p[6], p[7], p[8]), new Vec3d(p[9], p[10], p[11]) }, new Vec3d(nx, ny, nz), color, material, emissive);
            Q(1, 0, 0, x1, y0, z1, x1, y0, z0, x1, y1, z0, x1, y1, z1); Q(-1, 0, 0, x0, y0, z0, x0, y0, z1, x0, y1, z1, x0, y1, z0); Q(0, 0, 1, x0, y0, z1, x1, y0, z1, x1, y1, z1, x0, y1, z1); Q(0, 0, -1, x1, y0, z0, x0, y0, z0, x0, y1, z0, x1, y1, z0); Q(0, 1, 0, x0, y1, z1, x1, y1, z1, x1, y1, z0, x0, y1, z0); Q(0, -1, 0, x0, y0, z0, x1, y0, z0, x1, y0, z1, x0, y0, z1);
        }
        /// <summary>Stożek ścięty bez denek, oś Y.</summary>
        public void Tube(Vec3d foot, double r0, double r1, double height, int sides, Func<Vec3d, Vec3d> color, int material, double emissive = 0)
        {
            for (int i = 0; i < sides; i++) { double a = i * 2 * Math.PI / sides, b = (i + 1) * 2 * Math.PI / sides; Vec3d R(double q, double r, double y) => new Vec3d(foot.X + Math.Sin(q) * r, foot.Y + y, foot.Z + Math.Cos(q) * r); Polygon(new[] { R(a, r0, 0), R(b, r0, 0), R(b, r1, height), R(a, r1, height) }, new Vec3d(Math.Sin((a + b) / 2), 0, Math.Cos((a + b) / 2)), color, material, emissive); }
        }
        public List<LevelGeometry.Chunk> Chunks()
        {
            var list = new List<LevelGeometry.Chunk>();
            foreach (var e in bins)
            {
                var b = e.Value; var c = new LevelGeometry.Chunk { Part = e.Key.Item1, Positions = new float[b.P.Count * 3], Albedo = b.A.ToArray(), Light = b.L.ToArray(), Indices = b.I.ToArray(), Min = new[] { float.MaxValue, float.MaxValue, float.MaxValue }, Max = new[] { float.MinValue, float.MinValue, float.MinValue } };
                for (int i = 0; i < b.P.Count; i++) { var p = b.P[i]; c.Positions[i * 3] = (float)p.X; c.Positions[i * 3 + 1] = (float)p.Y; c.Positions[i * 3 + 2] = (float)p.Z; for (int k = 0; k < 3; k++) { float v = c.Positions[i * 3 + k]; c.Min[k] = Math.Min(c.Min[k], v); c.Max[k] = Math.Max(c.Max[k], v); } }
                list.Add(c);
            }
            return list;
        }
    }
}
