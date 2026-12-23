using System;
using System.Collections.Generic;
using System.Linq;
using System.Reflection;
using BagaBoo.Core.Rules;
using BagaBoo.Core.World;
using Newtonsoft.Json.Linq;
using NUnit.Framework;

namespace BagaBoo.Core.Tests
{
    public class MazeRunTests
    {
        static readonly Vec3d North = new Vec3d(0, 0, -1);
        /// <summary>Gracz idzie środkami komórek z podaną prędkością; zwraca false, gdy doszedł do końca drogi.</summary>
        sealed class Walker
        {
            readonly List<(double x, double z)> way; int k = 1; public Vec3d At;
            public Walker(IEnumerable<int> path) { way = path.Select(Maze.Center).ToList(); At = new Vec3d(way[0].x, 1, way[0].z); }
            public void Move(double go)
            {
                while (go > 0 && k < way.Count) { double dx = way[k].x - At.X, dz = way[k].z - At.Z, d = Math.Sqrt(dx * dx + dz * dz); if (d <= go) { At = new Vec3d(way[k].x, 1, way[k].z); go -= d; k++; } else { At = new Vec3d(At.X + dx / d * go, 1, At.Z + dz / d * go); go = 0; } }
            }
            public void Jump(Vec3d to) { At = to; int best = 0; for (int i = 0; i < way.Count; i++) if (Math.Abs(way[i].x - to.X) + Math.Abs(way[i].z - to.Z) < Math.Abs(way[best].x - to.X) + Math.Abs(way[best].z - to.Z)) best = i; k = best + 1; }
        }

        [Test]
        public void ChaseIsIdentical()
        {
            var chase = typeof(MazeRun).GetMethod("Chase", BindingFlags.NonPublic | BindingFlags.Instance);
            foreach (var c in GoldenFile.Load("rules.json")["mazeChase"])
            {
                double df = (double)c["df"]; var d = df == 1 ? Difficulty.Normal : df > 1 ? Difficulty.Nightmare : Difficulty.Easy; var run = new MazeRun((uint)c["seed"], d, () => .5); var q = new MazeRun.Hunter { X = 0, Z = 52.6, Yaw = Math.PI / 2 };
                var w = new Walker(run.Path.Take(40)); double ct = 0; var at = (JArray)c["at"];
                for (int f = 0; f < 2400; f++)
                {
                    double dt = f % 7 != 0 ? 1.0 / 72 : 1.0 / 45; ct += dt; w.Move(2.4 * dt); chase.Invoke(run, new object[] { dt, w.At, q, ct });
                    if (f % 60 == 0) { var e = at[f / 60]; Assert.That(q.X, Is.EqualTo((double)e[0]).Within(1e-9), $"{c["seed"]} klatka {f}"); Assert.That(q.Z, Is.EqualTo((double)e[1]).Within(1e-9)); Assert.That(q.Yaw, Is.EqualTo((double)e[2]).Within(1e-9)); }
                }
            }
        }

        static (MazeRun run, List<MazeRun.Event> log) Play(uint seed, Difficulty df, double speed, bool climbs, double limit = 900)
        {
            var log = new List<MazeRun.Event>(); var rng = new Rng(3); var run = new MazeRun(seed, df, rng.Next, log.Add); var w = new Walker(run.Path); int seen = 0;
            for (double t = 0; t < limit && run.State != MazeRun.Phase.Done && run.State != MazeRun.Phase.Leaving; t += 1.0 / 72)
            {
                if (!run.Frozen) w.Move(speed / 72); var at = climbs && run.Danger < 6 ? new Vec3d(w.At.X, 4, w.At.Z) : w.At;   // manekin łapie tylko poniżej 3,2 m, więc gracz ucieka na ścianę
                run.Update(1.0 / 72, at, at, North);
                for (; seen < log.Count; seen++) if (log[seen] == MazeRun.Event.Respawn) w.Jump(run.RespawnAt);
            }
            return (run, log);
        }

        [Test]
        public void FastPlayerEscapesOnEveryDifficulty([Values(1u, 7u, 99999u, 4242u)] uint seed, [Values("easy", "normal", "nightmare")] string id)
        {
            var (run, log) = Play(seed, Difficulty.Of(id), 6.5, true); Assert.That(run.State, Is.EqualTo(MazeRun.Phase.Done), string.Join(",", log)); Assert.That(log.Last(), Is.EqualTo(MazeRun.Event.Finished));
            Assert.That(run.Checkpoint, Is.EqualTo(id == "nightmare" ? -1 : 2)); double t = run.RunTime; run.Update(1, new Vec3d(2, 1, -55), new Vec3d(2, 1, -55), North); Assert.That(run.RunTime, Is.EqualTo(t), "po finale zegar stoi");
        }

        [Test]
        public void SlowPlayerIsCaughtAndRunsOutOfRespawns()
        {
            var (run, log) = Play(7, Difficulty.Normal, 2.2, false); Assert.That(run.State, Is.EqualTo(MazeRun.Phase.Leaving)); int respawns = log.Count(e => e == MazeRun.Event.Respawn);
            Assert.That(respawns, Is.EqualTo(run.RespawnsUsed)); Assert.That(respawns, Is.LessThanOrEqualTo(3)); Assert.That(log.Count(e => e == MazeRun.Event.Caught), Is.EqualTo(respawns + 1));
            var order = new[] { MazeRun.Event.Intro, MazeRun.Event.CageShakes, MazeRun.Event.LockBreaks, MazeRun.Event.Scream, MazeRun.Event.Run }; Assert.That(log.Where(order.Contains), Is.EqualTo(order));
        }

        [Test]
        public void TwinAppearsOnlyAfterItsDelay()
        {
            foreach (var (df, delay) in new[] { (Difficulty.Normal, 120.0), (Difficulty.Nightmare, 45.0), (Difficulty.Easy, double.PositiveInfinity) })
            {
                double at = -1, chase = -1, now = 0; MazeRun run = null; run = new MazeRun(7, df, new Rng(1).Next, e => { if (e == MazeRun.Event.Twin) at = now; if (e == MazeRun.Event.Run) chase = now; }); var high = new Vec3d(2, 8, 0);   // wysoko nad podłogą manekin nie sięga
                for (; now < 200; now += .05) run.Update(.05, high, high, North);
                if (double.IsInfinity(delay)) Assert.That(at, Is.EqualTo(-1)); else Assert.That(at - chase, Is.EqualTo(delay).Within(.2));
            }
        }

        [Test]
        public void RewardFollowsTheOriginalRules()
        {
            var s = new JObject { ["wallet"] = 100, ["earned"] = 100 };
            Assert.That(LevelReward.Give(s, "maze", 2000, 200, "2026-12-23", 1).Amount, Is.EqualTo(2000));
            for (int i = 0; i < 3; i++) Assert.That(LevelReward.Give(s, "maze", 2000, 200, "2026-12-23", 1).Amount, Is.EqualTo(200));
            Assert.That(LevelReward.Give(s, "maze", 2000, 200, "2026-12-23", 1).LimitReached, Is.True); Assert.That(LevelReward.Give(s, "maze", 2000, 200, "2026-12-24", 1).Amount, Is.EqualTo(200));
            Assert.That((int)s["wallet"], Is.EqualTo(100 + 2000 + 800)); Assert.That((int)s["mazeWins"], Is.EqualTo(6));
            s["diff"] = new JObject { ["maze"] = "nightmare" }; var r = LevelReward.Give(s, "maze", 2000, 200, "2026-12-24", 5); Assert.That((r.Amount, r.NightmareBonus), Is.EqualTo((300, 1000))); Assert.That(LevelReward.Give(s, "maze", 2000, 200, "2026-12-24", 6).NightmareBonus, Is.Zero);
        }

        [Test]
        public void AchievementGivesItsRewardOnce()
        {
            var data = new GameData(System.IO.File.ReadAllText(System.IO.Path.Combine(GoldenFile.Assets, "Resources", "game-data.json"))); var s = new JObject(); Assert.That(Achievements.Unlock(s, data, "maze_runner", 5), Is.EqualTo("Achievement: Maze runner! Unlocked Neon hands"));
            Assert.That(Achievements.Unlock(s, data, "maze_runner", 6), Is.Null); Assert.That(Achievements.Unlock(s, data, "nope", 6), Is.Null); Assert.That(s["owned"].Select(v => (string)v), Is.EqualTo(new[] { "gloves:neon" })); Assert.That((int)s["achievements"]["maze_runner"], Is.EqualTo(5));
        }

        [Test]
        public void RecordsKeepTheFiveBestTimes()
        {
            var s = new JObject(); foreach (double t in new[] { 90.04, 80.0, 85, 100, 70.26, 95, 71 }) LevelReward.Record(s, "maze", t);
            Assert.That((double)s["records"]["maze"], Is.EqualTo(70.3)); Assert.That(s["top"]["maze"].Select(v => (double)v), Is.EqualTo(new[] { 70.3, 71, 80, 85, 90 })); Assert.That(LevelReward.Record(s, "maze", 75), Is.False);
            s["diff"] = new JObject { ["maze"] = "easy" }; Assert.That(LevelReward.Record(s, "maze", 10), Is.False); Assert.That((double)s["records"]["maze"], Is.EqualTo(70.3));
        }
    }
}
