using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Runtime.CompilerServices;
using BagaBoo.Core.World;
using NUnit.Framework;

namespace BagaBoo.Core.Tests
{
    public class LevelDataTests
    {
        static string Resources([CallerFilePath] string here = "") => Path.Combine(Path.GetDirectoryName(here), "..", "..", "Resources");
        static GameData Data() => new GameData(File.ReadAllText(Path.Combine(Resources(), "game-data.json")));
        static IEnumerable<string> Ids() => Data().Playable.Select(l => l.Id);
        static LevelLayout Layout(string id) => LevelLayout.Read(File.ReadAllText(Path.Combine(Resources(), "Levels", id + ".json")));

        [TestCaseSource(nameof(Ids))]
        public void LevelLoads(string id)
        {
            var l = Layout(id); var g = LevelGeometry.Read(File.ReadAllBytes(Path.Combine(Resources(), "Levels", id + "_mesh.bytes")));
            Assert.That(l.Id, Is.EqualTo(id)); Assert.That(l.Motor.Obstacles, Is.Not.Empty); Assert.That(l.Portals, Is.Not.Empty, "brak drzwi");
            Assert.That(g.TriangleCount, Is.InRange(200, 300000));
            var known = new HashSet<string>(Ids()); foreach (var p in l.Portals) Assert.That(known, Does.Contain(p.Target), "drzwi donikąd");
        }

        /// <summary>Budżet Quest 3S (72 kl./s): z miejsca startu i spod każdych drzwi, w 8 kierunkach, liczone sektory przecinające kadr 100 stopni.</summary>
        [TestCaseSource(nameof(Ids))]
        public void ViewFitsTheQuestBudget(string id)
        {
            var l = Layout(id); var g = LevelGeometry.Read(File.ReadAllBytes(Path.Combine(Resources(), "Levels", id + "_mesh.bytes"))); var eyes = l.Portals.Select(p => (p.Box.Min + p.Box.Max) * .5).Append(l.Spawn); int tris = 0, draws = 0;
            foreach (var e in eyes) for (int k = 0; k < 8; k++)
                {
                    double a = k * System.Math.PI / 4; int t = 0, d = 0;
                    foreach (var c in g.Chunks)
                    {
                        bool seen = true;
                        foreach (double side in new[] { a - 50 * System.Math.PI / 180, a + 50 * System.Math.PI / 180 })
                        {
                            // Normalna płaszczyzny bocznej skierowana do wnętrza kadru; sektor odpada, gdy cały leży po złej stronie
                            double s = side < a ? 1 : -1, nx = -System.Math.Sin(side) * s, nz = System.Math.Cos(side) * s, x = nx > 0 ? c.Max[0] : c.Min[0], z = nz > 0 ? c.Max[2] : c.Min[2];
                            if ((x - e.X) * nx + (z - e.Z) * nz < 0) seen = false;
                        }
                        if (seen) { d++; t += c.Indices.Length / 3; }
                    }
                    tris = System.Math.Max(tris, t); draws = System.Math.Max(draws, d);
                }
            TestContext.Out.WriteLine($"{id}: {tris} trójkątów, {draws} sektorów w kadrze"); Assert.That(draws, Is.LessThanOrEqualTo(120)); Assert.That(tris, Is.LessThanOrEqualTo(180000));
        }

        [TestCaseSource(nameof(Ids))]
        public void EveryDoorIsReachable(string id)
        {
            var l = Layout(id); foreach (var g in l.Gates.Values) l.Motor.Obstacles.Remove(g);   // bramy otwiera cel poziomu
            var r = new Reachability(l);
            var closed = l.Portals.Where(p => !r.Reaches(p.Box)).Select(p => p.Target).ToArray();
            Assert.That(closed, Is.Empty, "niedostępne drzwi; zbadano " + r.Visited + " pól");
        }
    }
}
