using System;
using System.IO;
using System.Linq;
using BagaBoo.Core.World;
using NUnit.Framework;

namespace BagaBoo.Core.Tests
{
    public class MazeBuildTests
    {
        static (LevelLayout l, LevelGeometry g, Maze m) Build(uint seed)
        {
            string dir = Path.Combine(GoldenFile.Assets, "Resources", "Levels"); var l = LevelLayout.Read(File.ReadAllText(Path.Combine(dir, "maze.json"))); string mesh = Path.Combine(dir, "maze_mesh.bytes"); if (!File.Exists(mesh)) Assert.Ignore("Brak siatek: uruchom tools/quest3/levels/build.sh");
            var g = LevelGeometry.Read(File.ReadAllBytes(mesh)); var m = new Maze(seed); MazeBuild.Apply(l, g, m, m.SolutionPath()); return (l, g, m);
        }
        [Test]
        public void EveryLayoutIsPlayableAndFitsTheBudget([Values(1u, 7u, 99999u)] uint seed)
        {
            var clock = System.Diagnostics.Stopwatch.StartNew(); var (l, g, m) = Build(seed); long ms = clock.ElapsedMilliseconds; TestContext.WriteLine($"{g.TriangleCount} trójkątów, {g.Chunks.Count} sektorów, {ms} ms");
            Assert.That(g.TriangleCount, Is.LessThanOrEqualTo(180000)); Assert.That(g.Chunks.Count, Is.LessThanOrEqualTo(120)); Assert.That(g.Chunks.Select(c => c.Part).Distinct().OrderBy(v => v), Is.EqualTo(new[] { 0, 100, 101 })); Assert.That(l.Movers.Count, Is.EqualTo(2));
            var r = new Reachability(l); foreach (var p in l.Portals) Assert.That(r.Reaches(p.Box), $"drzwi {p.Target} przy z={p.Box.Min.Z}"); Assert.That(l.Motor.Obstacles.Count(q => q.Box.Max.Y == 20 && q.Box.Min.Y == 0), Is.EqualTo(m.WallBoxes().Count));
        }
        [Test]
        public void SightFollowsTheOpenings()
        {
            var m = new Maze(7); for (int n = 0; n < Maze.N * Maze.N; n++) { var c = Maze.Center(n); foreach (int k in m.Neighbors(n).Where(k => k < Maze.N * Maze.N)) { var d = Maze.Center(k); Assert.That(MazeBuild.Sees(m, c.x, c.z, d.x, d.z)); } if (n % Maze.N < Maze.N - 1 && !m.Neighbors(n).Contains(n + 1)) Assert.That(MazeBuild.Sees(m, c.x, c.z, c.x + 4, c.z), Is.False); }
        }
        /// <summary>Zapis do podglądu w tools/quest3/levels/view.mjs (tylko gdy podano katalog).</summary>
        [Test]
        public void WritesPreview()
        {
            string dir = Environment.GetEnvironmentVariable("BAGABOO_PREVIEW"); if (string.IsNullOrEmpty(dir)) Assert.Ignore("Bez BAGABOO_PREVIEW nie ma podglądu"); var (l, g, m) = Build(7); using var w = new BinaryWriter(File.Create(Path.Combine(dir, "maze_mesh.bytes"))); w.Write("BGL2".ToCharArray()); w.Write(g.Chunks.Count);
            foreach (var c in g.Chunks) { w.Write(c.Part); foreach (float v in c.Min.Concat(c.Max)) w.Write(v); w.Write(c.VertexCount); w.Write(c.Indices.Length); for (int i = 0; i < c.VertexCount; i++) { for (int k = 0; k < 3; k++) w.Write((ushort)Math.Round((c.Positions[i * 3 + k] - c.Min[k]) / Math.Max(1e-6f, c.Max[k] - c.Min[k]) * 65535)); w.Write(c.Albedo, i * 4, 4); w.Write(c.Light, i * 4, 4); } foreach (ushort q in c.Indices) w.Write(q); }
            w.Write(g.SignGlow.Length); for (int i = 0; i < g.SignGlow.Length; i++) { for (int k = 0; k < 3; k++) w.Write(g.SignPositions[i * 3 + k]); w.Write(g.SignUv[i * 2]); w.Write(g.SignUv[i * 2 + 1]); w.Write(g.SignGlow[i]); }
            var o = Newtonsoft.Json.Linq.JObject.Parse(File.ReadAllText(Path.Combine(GoldenFile.Assets, "Resources", "Levels", "maze.json"))); o["halos"] = new Newtonsoft.Json.Linq.JArray(l.Halos.Select(h => new Newtonsoft.Json.Linq.JObject { ["p"] = new Newtonsoft.Json.Linq.JArray(h.At.X, h.At.Y, h.At.Z), ["c"] = new Newtonsoft.Json.Linq.JArray(h.Color), ["r"] = h.Radius })); File.WriteAllText(Path.Combine(dir, "maze.json"), o.ToString());
            var path = m.SolutionPath(); foreach (int k in Enumerable.Range(1, path.Count - 2).Where(k => path[k] < Maze.N * Maze.N && m.Neighbors(path[k]).Count() >= 3).Take(8)) { var a = Maze.Center(path[k - 1]); var b = Maze.Center(path[k]); TestContext.WriteLine($"maze:{a.x},1.6,{a.z},{Math.Atan2(-(b.x - a.x), -(b.z - a.z)) * 180 / Math.PI:0}"); }
        }
    }
}
