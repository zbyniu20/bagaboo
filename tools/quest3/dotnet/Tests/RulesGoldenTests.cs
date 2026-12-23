using System;
using System.Collections.Generic;
using System.Linq;
using BagaBoo.Core.Player;
using BagaBoo.Core.Rules;
using BagaBoo.Core.World;
using Newtonsoft.Json.Linq;
using NUnit.Framework;

namespace BagaBoo.Core.Tests
{
    /// <summary>Reguły C# na danych z oryginalnych modułów JS (tools/quest3/golden/rules.mjs).</summary>
    public class RulesGoldenTests
    {
        static readonly JObject G = (JObject)GoldenFile.Load("rules.json");
        static Vec3d Vec(JToken a, int i) => new Vec3d((double)a[i], (double)a[i + 1], (double)a[i + 2]);
        static Func<double> Seeded(uint seed) { var r = new Rng(seed); return r.Next; }

        [Test]
        public void RandomSequenceIsIdentical()
        {
            foreach (var c in G["rng"]) { var r = new Rng((uint)c["seed"]); foreach (var v in c["v"]) Assert.That(r.Next(), Is.EqualTo((double)v)); }
        }

        [Test]
        public void MazeLayoutIsIdentical()
        {
            foreach (var c in G["maze"])
            {
                var m = new Maze((uint)c["seed"]);
                string Rows(bool[,] w) => string.Join("/", Enumerable.Range(0, w.GetLength(0)).Select(j => string.Concat(Enumerable.Range(0, w.GetLength(1)).Select(i => w[j, i] ? '1' : '0'))));
                Assert.That(Rows(m.Horizontal), Is.EqualTo((string)c["h"]));
                Assert.That(Rows(m.Vertical), Is.EqualTo((string)c["v"]));
                Assert.That(m.SolutionPath(), Is.EqualTo(c["path"].Select(x => (int)x)));
                Assert.That(m.Search(Maze.Start).dist.Max(), Is.EqualTo((int)c["far"]));
            }
        }

        [Test]
        public void MazeWallsLeaveTheSolutionOpen()
        {
            var m = new Maze(7); var walls = m.WallBoxes(); var path = m.SolutionPath();
            for (int k = 1; k < path.Count; k++)
            {
                var a = Maze.Center(path[k - 1]); var b = Maze.Center(path[k]);
                for (double t = 0; t <= 1; t += 0.05) { var p = new Vec3d(a.x + (b.x - a.x) * t, 1, a.z + (b.z - a.z) * t); Assert.That(walls.All(w => w.DistanceTo(p) > PlayerMotor.Radius), $"{path[k - 1]} -> {path[k]}"); }
            }
        }

        [Test]
        public void GridMazeIsIdentical()
        {
            foreach (var c in G["grid"])
            {
                int n = (int)c["N"]; var g = new GridMaze(n, (double)c["P"], (uint)c["seed"], (int)c["loops"]);
                var cells = Enumerable.Range(0, n * n).Select(k => (i: k % n, j: k / n)).ToList();
                Assert.That(string.Concat(cells.Select(p => (g.Linked(p, (p.i + 1, p.j)) ? 1 : 0) + (g.Linked(p, (p.i, p.j + 1)) ? 2 : 0))), Is.EqualTo((string)c["links"]));
                var d = g.Distances((0, 0)); Assert.That(cells.Select(p => d[p]), Is.EqualTo(c["dist"].Select(x => (int)x)));
                Assert.That(g.Path((0, 0), (n - 1, n - 1)), Is.EqualTo(c["path"].Select(p => ((int)p[0], (int)p[1]))));
                Assert.That(g.PickDeadEnds(4, (0, 0), new[] { (0, 0) }, 4), Is.EqualTo(c["dead"].Select(p => ((int)p[0], (int)p[1]))));
            }
        }

        [Test]
        public void WorkshopCodesAndRoutesAreIdentical()
        {
            foreach (var c in G["workshop"])
            {
                var m = WorkshopMap.Decode((string)c["code"], out var errors);
                Assert.That(errors, Is.EqualTo(c["errors"].Select(e => (string)e)), (string)c["code"]);
                Assert.That(m?.Encode(), Is.EqualTo((string)c["back"]));
                if (m == null) continue;
                var r = m.Route().Value;
                Assert.That((r.hops, r.length, m.Par()), Is.EqualTo(((int)c["hops"], (double)c["length"], (double)c["par"])));
            }
        }

        [Test]
        public void WorkshopEditorKeepsItsLimits()
        {
            var m = WorkshopMap.Empty();
            Assert.That(m.Route(), Is.Null, "pusty kurs nie ma jeszcze drogi");
            Assert.That(m.Place(new[] { 7, 15, 0, 6, 4, 1 }), Is.EqualTo("already there"));
            Assert.That(m.Place(new[] { 18, 0, 0, 3, 1, 1 }), Is.EqualTo("block outside the grid"));
            for (int k = 0; m.Blocks.Count < WorkshopMap.MaxBlocks; k++) Assert.That(m.Place(new[] { k % 20, k / 20, 5, 1, 1, 1 }), Is.Null);
            Assert.That(m.Place(new[] { 0, 19, 0, 1, 1, 1 }), Is.EqualTo("limit of 80 blocks"));
            m = WorkshopMap.Demo(); Assert.That(m.EraseAt(10, 17), Is.Null); Assert.That(m.Start, Is.Null, "start bez podparcia znika");
        }

        [Test]
        public void VisitMoodsAndMutatorsAreIdentical()
        {
            foreach (var c in G["moods"]) Assert.That(Visit.RollMood((double)c[0]).Id, Is.EqualTo((string)c[1]));
            foreach (var c in G["visits"])
            {
                var v = new Visit((string)c["l"], (bool)c["d"], (string)c["id"], () => 0.9);
                Assert.That(v.Mutator?.Id, Is.EqualTo((string)c["mut"])); Assert.That(v.Mood.Id, Is.EqualTo((string)c["mood"]));
                Assert.That(v.GivesRewards, Is.EqualTo(v.Mutator == null));
                var f = new[] { v.Factor(m => m.Events), v.Factor(m => m.Whisper), v.Factor(m => m.Hear), v.Factor(m => m.Hemi), v.Factor(m => m.Fog) };
                Assert.That(f, Is.EqualTo(c["f"].Select(x => (double)x)));
            }
        }

        [Test]
        public void LobbyGamesScoreIdentically()
        {
            foreach (var c in G["hoop"]) Assert.That(LobbyGames.HoopScored(Vec(c, 0), Vec(c, 3)), Is.EqualTo((int)c[6] == 1));
            foreach (var c in G["target"]) Assert.That(LobbyGames.TargetPoints(Vec(c, 0), Vec(c, 3)), Is.EqualTo((int)c[6]));
            var g = new LobbyGames();
            foreach (var c in G["hoopSeries"]) { g.AddHoop((double)c[0]); Assert.That(new[] { g.Hoops, g.Streak, g.BestStreak }, Is.EqualTo(new[] { (int)c[1], (int)c[2], (int)c[3] })); }
        }

        [Test]
        public void SilenceWindowsAreIdentical()
        {
            foreach (var c in G["silence"])
            {
                var s = new SilenceWindows(); var rnd = Seeded(5); double b = (double)c["base"];
                var expected = c["steps"].ToDictionary(x => (int)x[0]);
                for (int i = 0; i < 1800; i++)
                {
                    double t = i * 0.1; string ev = s.Step(0.1, t > 90 && t < 100 ? 0.6 : t > 140 ? 0.4 : b, i % 400 == 399, t < 160, rnd);
                    if (expected.TryGetValue(i, out var e)) { Assert.That(s.Gain, Is.EqualTo((double)e[1]).Within(1e-12)); Assert.That(ev, Is.EqualTo((string)e[2])); }
                    else Assert.That(ev, Is.Null);
                }
            }
            Assert.That(SilenceWindows.Allowed("silence_2", false), Is.False);
            Assert.That(SilenceWindows.Allowed("maze-77", false), Is.True);
        }

        [Test]
        public void MonsterMemoryIsIdentical()
        {
            foreach (var c in G["memory"])
            {
                var rnd = Seeded(9); var m = new HideMemory((string)c["diff"], rnd); var ev = new List<(int, int)>();
                for (int i = 0; i < 6000; i++)
                {
                    int p = i % 700; int? spot = p < 60 ? 3 : p > 200 && p < 260 ? 1 : p > 400 && p < 430 ? 7 : (int?)null;
                    m.Hide(0.1, spot); var k = m.Tick(0.1, spot == null); if (k != null) ev.Add((i, k.Value));
                }
                Assert.That(ev, Is.EqualTo(c["ev"].Select(e => ((int)e[0], (int)e[1]))));
                Assert.That((m.Visits, m.Favorite()), Is.EqualTo(((int)c["visits"], (int?)c["fav"])));
            }
        }

        [Test]
        public void SecretsClimbAndRailsAreIdentical()
        {
            var s = new LobbySecrets();
            foreach (var c in G["secrets"]) { Assert.That(s.Find((string)c[0]), Is.EqualTo((int)c[1])); Assert.That(s.Found.Count, Is.EqualTo((int)c[2])); }
            Assert.That(LobbySecrets.Normalize(new[] { "rope", "rope", "x" }, new[] { 3, 7 }).Paid, Is.Empty);

            var climb = new ClimbTimer(); double best = 0; var got = new List<(int, string)>();
            for (int i = 0; i < 900; i++) { string e = climb.Step(i == 5 || i == 80 || i == 200 || i == 330, i == 12 || i == 60 || i == 180 || i == 300 || i == 380, 0.1, best); if (e == "") continue; if (e == "record") best = climb.Last; got.Add((i, e)); }
            Assert.That(got, Is.EqualTo(G["climb"].Select(c => ((int)c[0], (string)c[1]))));

            var rails = new[] { Rail.Zipline(), Rail.Slide() };
            for (int r = 0; r < 2; r++)
            {
                var expected = G["rail"][r].ToDictionary(x => (int)x[0]);
                for (int i = 0; i < 400; i++)
                {
                    string e = rails[r].Step(i % 90 > 80, 1.0 / 30);
                    if (!expected.TryGetValue(i, out var c)) { Assert.That(e, Is.Empty); continue; }
                    Assert.That(e, Is.EqualTo((string)c[1]));
                    if (rails[r].Riding) Assert.That(Vec3d.Distance(rails[r].Body, Vec(c, 2)), Is.LessThan(1e-9));
                }
            }
        }

        [Test]
        public void TorsoTiltIsIdentical()
        {
            (double x, double z) t = (0, 0);
            foreach (var c in G["tilt"]) { t = BodyLogic.TiltStep(t, (double)c[0], (double)c[1], (double)c[2]); Assert.That(t.x, Is.EqualTo((double)c[3]).Within(1e-12)); Assert.That(t.z, Is.EqualTo((double)c[4]).Within(1e-12)); }
        }

        [Test]
        public void DoorsLockForFiveSecondsAndUntilThePlayerLeaves()
        {
            var back = new Portal("lobby", new Box(-1, 0, -1, 1, 3, 1)); var near = new Portal("games", new Box(2, 0, 0, 3, 3, 1)); var far = new Portal("maze", new Box(20, 0, 0, 22, 3, 1));
            var all = new[] { back, near, far }; var spawn = new Vec3d(0.5, 1, 0);
            DoorLock Fresh() => new DoorLock("levels", "lobby", spawn, all);
            var l = Fresh();
            Assert.That(l.Blocks("lobby", 1000), "przed pierwszą klatką zegar jeszcze nie ruszył");
            foreach (var c in G["lock"]) { if (l.SecondsLeft(12.5) == 0) l.Tick(12.5, spawn, all); Assert.That(l.SecondsLeft((double)c[0]), Is.EqualTo((int)c[2])); }
            Assert.That(l.Blocks("lobby", 30), "nadal stoi w strefie");
            Assert.That(l.Message(30), Is.EqualTo("Step away from the door first"));
            l.Tick(31, new Vec3d(10, 1, 10), all);
            Assert.That(l.Blocks("lobby", 31), Is.False);
            l = Fresh(); l.Tick(0, new Vec3d(10, 1, 10), all);
            Assert.That(l.Blocks("lobby", 4.9)); Assert.That(l.Blocks("games", 4.9), "drzwi do 2 m od startu"); Assert.That(l.Blocks("maze", 0), Is.False, "reszta działa od razu");
            Assert.That(l.Blocks("lobby", 5), Is.False);
        }
    }
}
