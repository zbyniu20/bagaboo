using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using BagaBoo.Core.Rules;
using BagaBoo.Core.World;
using Newtonsoft.Json.Linq;
using NUnit.Framework;

namespace BagaBoo.Core.Tests
{
    /// <summary>Poziomy z potworami: ruch potwora zgodny z oryginałem, każda zasada osobno i pełne przejście przez automatycznego gracza.</summary>
    public class HuntTests
    {
        static readonly JObject G = (JObject)GoldenFile.Load("rules.json"); static readonly string[] Levels = { "hospital", "cemetery", "catacombs", "nursery", "furas", "krampus" };
        static LevelLayout Layout(string id) => LevelLayout.Read(File.ReadAllText(Path.Combine(GoldenFile.Project, "levels", id + ".json")));
        sealed class Run
        {
            public readonly LevelLayout L; public readonly Hunt H; public readonly List<(Hunt.Event e, int n)> Log = new List<(Hunt.Event, int)>(); public Prey P; readonly Walk walk; public bool Dead => Log.Any(q => q.e == Hunt.Event.Restart);
            public Run(string level, string diff = "normal", uint seed = 3, double intro = 0) { L = Layout(level); walk = new Walk(L); H = Hunt.Create(L, Difficulty.Of(diff), new Rng(seed).Next, (e, n, at) => { Log.Add((e, n)); if (e == Hunt.Event.Respawn) P.Body = at; if (e == Hunt.Event.Gate) walk.Build(); }, intro + 1e-9); Stand(L.Spawn); }
            public void Stand(Vec3d at) { P.Body = at; P.Eye = new Vec3d(at.X, at.Y + .4, at.Z); P.Speed = 0; if (P.Look.LengthSq < .1) P.Look = new Vec3d(0, 0, -1); }
            public void Wait(double s, Func<bool> until = null) { for (double t = 0; t < s && until?.Invoke() != true; t += 1 / 60.0) H.Update(1 / 60.0, P); }
            /// <summary>Idzie do celu po siatce; look = kierunek latarki.</summary>
            public bool Go((double x, double z) to, double speed, double limit = 90, Func<Vec3d> look = null)
            {
                for (double t = 0; t < limit; t += 1 / 60.0)
                {
                    if (Dead) return false; if (!H.Held) { var next = walk.Next(P.Body, to); double dx = next.x - P.Body.X, dz = next.z - P.Body.Z, d = JsMath.Hypot(dx, dz), go = Math.Min(d, speed / 60); if (d > 1e-6) { P.Body.X += dx / d * go; P.Body.Z += dz / d * go; if (look == null) P.Look = new Vec3d(dx / d, 0, dz / d); } P.Speed = go * 60; P.Eye = new Vec3d(P.Body.X, 1.4, P.Body.Z); if (look != null) P.Look = look(); }
                    H.Update(1 / 60.0, P); if (JsMath.Hypot(to.x - P.Body.X, to.z - P.Body.Z) < .6) return true;
                }
                return false;
            }
        }
        /// <summary>Droga po podłodze: siatka co 0,5 m, przeszkody poszerzone o promień gracza.</summary>
        sealed class Walk
        {
            const double S = .5; readonly LevelLayout l; readonly int w, h; bool[] wall; int[] dist; (double, double) last = (1e9, 0);
            public Walk(LevelLayout l) { this.l = l; var b = l.Motor.Bounds; w = (int)((b.Max.X - b.Min.X) / S) + 1; h = (int)((b.Max.Z - b.Min.Z) / S) + 1; Build(); }
            public void Build() { wall = new bool[w * h]; last = (1e9, 0); for (int j = 0; j < h; j++) for (int i = 0; i < w; i++) { double x = l.Motor.Bounds.Min.X + i * S, z = l.Motor.Bounds.Min.Z + j * S; wall[j * w + i] = l.Motor.Obstacles.Any(o => o.Box.Max.Y > .3 && o.Box.Min.Y < 1.6 && x > o.Box.Min.X - .33 && x < o.Box.Max.X + .33 && z > o.Box.Min.Z - .33 && z < o.Box.Max.Z + .33) || (l.Id == "catacombs" && Catacombs.Bones.Any(q => JsMath.Hypot(q.x - x, q.z - z) < 1)); } }
            (int, int) Cell(double x, double z) { int ci = (int)Math.Round((x - l.Motor.Bounds.Min.X) / S), cj = (int)Math.Round((z - l.Motor.Bounds.Min.Z) / S); var best = (ci, cj); double bd = 1e9; for (int a = -3; a <= 3; a++) for (int b = -3; b <= 3; b++) { int i = ci + a, j = cj + b; if (i < 0 || j < 0 || i >= w || j >= h || wall[j * w + i]) continue; double d = a * a + b * b; if (d < bd) { bd = d; best = (i, j); } } return best; }
            public (double x, double z) Next(Vec3d at, (double x, double z) to)
            {
                if (last != to) { last = to; dist = Enumerable.Repeat(-1, w * h).ToArray(); var (si, sj) = Cell(to.x, to.z); var q = new Queue<(int, int)>(); q.Enqueue((si, sj)); dist[sj * w + si] = 0; while (q.Count > 0) { var (i, j) = q.Dequeue(); foreach (var (a, b) in new[] { (1, 0), (-1, 0), (0, 1), (0, -1) }) { int x = i + a, y = j + b; if (x < 0 || y < 0 || x >= w || y >= h || wall[y * w + x] || dist[y * w + x] >= 0) continue; dist[y * w + x] = dist[j * w + i] + 1; q.Enqueue((x, y)); } } }
                var (ci, cj) = Cell(at.X, at.Z); int d = dist[cj * w + ci], bi = ci, bj = cj; if (d < 0) return (at.X, at.Z); if (d == 0) return to;
                foreach (var (a, b) in new[] { (1, 0), (-1, 0), (0, 1), (0, -1), (1, 1), (-1, 1), (1, -1), (-1, -1) }) { int x = ci + a, y = cj + b; if (x < 0 || y < 0 || x >= w || y >= h || dist[y * w + x] < 0 || (a != 0 && b != 0 && (wall[cj * w + x] || wall[y * w + ci]))) continue; if (dist[y * w + x] < d) { d = dist[y * w + x]; bi = x; bj = y; } }
                return (l.Motor.Bounds.Min.X + bi * S, l.Motor.Bounds.Min.Z + bj * S);
            }
        }

        [Test]
        public void KrampusGraphIsIdentical()
        {
            var h = (Krampus)new Run("krampus").H; var g = G["krampus"]; Assert.That(h.Nodes.Select(n => new[] { n.x, n.z }), Is.EqualTo(g["nodes"].Select(n => new[] { (double)n[0], (double)n[1] }))); Assert.That(h.Next.Sum(n => n.Count) / 2, Is.EqualTo((int)g["edges"])); Assert.That(h.Far(-33, 0), Is.EqualTo((int)g["home"])); foreach (var p in g["paths"]) Assert.That(h.Path((int)p[0], (int)p[1]).Count, Is.EqualTo((int)p[2]));
        }
        [Test]
        public void KrampusReachesAPlayerWhoStandsStill()
        {
            // Oryginał zawracał do węzła, gdy gracz stał w jego pobliżu; bieg na głos i pościg muszą się kończyć złapaniem.
            foreach (var at in new[] { new Vec3d(-8, 1, 2), new Vec3d(16.5, 1, 1.6), new Vec3d(-26.4, 1, -13.5) }) { var r = new Run("krampus"); r.Stand(at); r.P.Voice = 1; var b = r.H.Mobs[0].Bot; var n = ((Krampus)r.H).Nodes[((Krampus)r.H).Near(at.X + 8, at.Z)]; b.Place(n.x, n.z); r.Wait(30, () => r.H.Held); Assert.That(r.H.Held, "gracz w " + at.X + ", " + at.Z); }
        }
        [Test]
        public void KrampusStandsSilentThenWalksWithBells()
        {
            var r = new Run("krampus"); var m = r.H.Mobs[0]; r.Stand(new Vec3d(m.Bot.X - 12, 1, m.Bot.Z + 4)); r.Wait(1); Assert.That(Krampus.Bells(m), Is.Zero); bool rang = false; r.Wait(20, () => rang |= Krampus.Bells(m) > 0); Assert.That(rang);
        }
        [Test]
        public void BotMovesExactlyLikeTheOriginal()
        {
            foreach (var c in G["bot"])
            {
                var l = Layout((string)c["level"]); double x = (double)c["x"], z = (double)c["z"]; bool chase = (int)c["chase"] == 1; var b = new Bot(x, z) { Listens = !chase }; var r = new Rng((uint)c["seed"]); int k = 0;
                for (int f = 0; f < 1800; f++) { double a = f / 200.0; b.Step(1 / 60.0, x + Math.Cos(a) * 9, z + Math.Sin(a * 1.7) * 9, .65, chase ? 5.75 : 3, chase, !chase, l.Motor.Obstacles, r.Next); if (f % 45 != 0) continue; var w = c["at"][k++]; Assert.That(JsMath.Hypot(b.X - (double)w[0], b.Z - (double)w[2]) + Math.Abs(b.Y - (double)w[1]) + Math.Abs(b.Dir - (double)w[3]), Is.LessThan(1e-6), c["level"] + " klatka " + f); }
            }
        }
        [Test]
        public void ItemsAndBonesAreWhereTheModelsAre()
        {
            int i = 0; foreach (var (x, z) in Catacombs.Bones) { Assert.That(x, Is.EqualTo((double)G["bones"]["bones"][i][0]).Within(1e-9)); Assert.That(z, Is.EqualTo((double)G["bones"]["bones"][i++][1]).Within(1e-9)); } Assert.That(i, Is.EqualTo(G["bones"]["bones"].Count()));
            foreach (var id in Levels) { var r = new Run(id); foreach (var (x, z) in r.H.Items) Assert.That(r.L.Movers.Any(m => JsMath.Hypot(m.Pivot.X - x, m.Pivot.Z - z) < .7), id + $" przedmiot {x},{z}"); if (id == "nursery") foreach (var (x, z) in Nursery.Stations) Assert.That(r.L.Movers.Any(m => JsMath.Hypot(m.Pivot.X - x, m.Pivot.Z - z) < .7), "stacja"); }
        }
        [Test]
        public void EveryLevelCanBeFinished([ValueSource(nameof(Levels))] string level)
        {
            double pace = level == "catacombs" || level == "krampus" ? 3.3 : 6.5;   // w katakumbach bieg słychać, więc gracz idzie cicho i omija kości
            int won = 0; for (uint seed = 1; seed <= 6; seed++)
            {
                var r = new Run(level, "easy", seed); Vec3d Light() { var m = r.H.Mobs.OrderBy(q => q.Near).First().Bot; var d = new Vec3d(m.X, 1.3, m.Z) - r.P.Eye; return d * (1 / Math.Max(1e-6, d.Length)); } var look = level == "hospital" ? Light : (Func<Vec3d>)null; bool ok = true;
                while (ok && !r.H.Open) { var left = Enumerable.Range(0, r.H.Items.Count).Where(i => !r.H.Got[i]).OrderBy(i => JsMath.Hypot(r.H.Items[i].x - r.P.Body.X, r.H.Items[i].z - r.P.Body.Z)).First(); int had = r.H.Count; ok = r.Go(r.H.Items[left], pace, 180, look); if (r.H.Count == had) r.Wait(.1); }
                var exit = r.L.Portals[r.H.Exit].Box; if (ok && r.Go(((exit.Min.X + exit.Max.X) / 2, (exit.Min.Z + exit.Max.Z) / 2), pace, 180, look)) won++;
            }
            Assert.That(won, Is.GreaterThanOrEqualTo(1), "żaden z 6 przebiegów nie doszedł do wyjścia"); TestContext.WriteLine(level + ": " + won + "/6");
        }
        [Test]
        public void GateStaysShutUntilTheLastItem([ValueSource(nameof(Levels))] string level)
        {
            var r = new Run(level, "easy", 1, 1e6); var gate = r.L.Gates[1]; for (int i = 0; i < r.H.Items.Count; i++) { Assert.That(r.L.Motor.Obstacles.Contains(gate)); r.Stand(new Vec3d(r.H.Items[i].x, 1, r.H.Items[i].z)); r.Wait(.05); } Assert.That(r.H.Open && !r.L.Motor.Obstacles.Contains(gate) && r.Log.Contains((Hunt.Event.Gate, 0)));
        }
        [Test]
        public void CaughtPlayerReturnsThreeTimesThenStartsOver([ValueSource(nameof(Levels))] string level)
        {
            var r = new Run(level); int first = 0; r.Stand(new Vec3d(r.H.Items[first].x, 1, r.H.Items[first].z)); r.Wait(.05); Assert.That(r.H.Checkpoint, Is.EqualTo(first));
            for (int k = 1; k <= 4; k++) { var m = r.H.Mobs[0]; for (double t = 0; t < 120 && !r.H.Held && !r.Dead; t += .5) { r.Stand(new Vec3d(m.Bot.X + .3, 1, m.Bot.Z)); r.P.Look = new Vec3d(0, 1, 0); r.Wait(.5, () => r.H.Held); } Assert.That(r.H.Held, "złapanie " + k); r.Wait(2, () => !r.H.Held || r.Dead); Assert.That(r.Dead, Is.EqualTo(k == 4)); if (k < 4) { Assert.That(r.H.RespawnsUsed, Is.EqualTo(k)); Assert.That(JsMath.Hypot(r.P.Body.X - r.H.Items[0].x, r.P.Body.Z - r.H.Items[0].z), Is.LessThan(7)); } }
        }
        [Test]
        public void NightmareHasNoCheckpointsAndMoreMonsters([ValueSource(nameof(Levels))] string level)
        {
            var n = new Run(level, "nightmare"); Assert.That(n.H.Mobs.Count, Is.EqualTo(new Run(level).H.Mobs.Count + (level == "krampus" ? 0 : 1)));   // drugi Krampus budzi się dopiero po trzecim prezencie
            if (level == "krampus") { var k = new Run(level, "nightmare"); for (int i = 0; i < 3; i++) { k.Stand(new Vec3d(k.H.Items[i].x, 1, k.H.Items[i].z)); k.Wait(.05); } Assert.That(k.H.Mobs.Count, Is.EqualTo(2)); }
            n.Stand(new Vec3d(n.H.Items[0].x, 1, n.H.Items[0].z)); n.Wait(.05); Assert.That(n.H.Checkpoint, Is.EqualTo(-1));
        }
        [Test]
        public void MonstersNeverGetStuckOrLeaveTheLevel([Values("cemetery", "catacombs", "furas", "krampus")] string level)
        {
            var r = new Run(level, "nightmare", 9); r.Stand(new Vec3d(0, 60, 0)); var b = r.L.Motor.Bounds; var from = r.H.Mobs.Select(m => m.Bot.At).ToArray(); double still = 0;
            for (int s = 0; s < 300; s++) { r.Wait(1); for (int i = 0; i < from.Length; i++) { var at = r.H.Mobs[i].Bot.At; Assert.That(at.X > b.Min.X - 1 && at.X < b.Max.X + 1 && at.Z > b.Min.Z - 1 && at.Z < b.Max.Z + 1, $"{level} {at.X:0.0},{at.Z:0.0}"); if (i == 0) { still = Vec3d.Distance(at, from[0]) < .3 ? still + 1 : 0; Assert.That(still, Is.LessThan(12), "stoi w " + at.X + "," + at.Z); } from[i] = at; } }
        }
        [Test]
        public void LightStopsPatients()
        {
            var r = new Run("hospital"); r.Stand(new Vec3d(0, 1, -14)); var m = r.H.Mobs[0]; double z = m.Bot.Z; r.P.Look = new Vec3d(0, 0, -1); r.Wait(3); Assert.That(m.Bot.Z, Is.EqualTo(z)); r.P.Look = new Vec3d(0, 0, 1); r.Wait(8, () => r.H.Held); Assert.That(r.H.Held, "w ciemności pacjent dochodzi do gracza");
        }
        [Test]
        public void BonesAndVoiceCallTheWarden()
        {
            var r = new Run("catacombs"); var m = r.H.Mobs[0]; var bone = Catacombs.Bones.First(q => { double d = JsMath.Hypot(q.x - m.Bot.X, q.z - m.Bot.Z); return d > 12 && d < 20; }); r.Stand(new Vec3d(bone.x, 1, bone.z)); r.Wait(.1); Assert.That(m.Mode, Is.EqualTo("patrol")); r.P.Speed = 1; r.Wait(.05); Assert.That(m.Mode, Is.EqualTo("investigate")); Assert.That(r.Log.Any(q => q.e == Hunt.Event.Noise));
            var v = new Run("cemetery"); v.Stand(new Vec3d(-14, 1, -14)); v.P.Voice = 1; v.Wait(.05); Assert.That(v.H.Mobs[0].Mode, Is.Not.EqualTo("patrol"));
        }
        [Test]
        public void MusicHoldsTheDoll()
        {
            var r = new Run("nursery"); var h = (Nursery)r.H; var m = h.Mobs[0]; double x = m.Bot.X; r.Wait(20); Assert.That(m.Bot.X, Is.EqualTo(x)); r.Wait(10); Assert.That(m.Mode, Is.EqualTo("creep")); r.Wait(10); Assert.That(m.Mode, Is.EqualTo("chase")); r.Stand(new Vec3d(Nursery.Stations[4].x, 1, Nursery.Stations[4].z)); r.Wait(.1); Assert.That(h.Music, Is.GreaterThan(37)); Assert.That(m.Mode, Is.EqualTo("asleep")); Assert.That(!h.Ready(4));
        }
        [Test]
        public void SidesteppingSavesFromFuras()
        {
            var r = new Run("furas"); var m = r.H.Mobs[0]; for (double t = 0; t < 60 && m.Mode != "telegraph"; t += .05) { r.Stand(new Vec3d(m.Bot.X, 1, m.Bot.Z + 5)); r.P.Voice = 1; r.Wait(.05); } Assert.That(m.Mode, Is.EqualTo("telegraph")); r.Wait(1, () => m.Mode == "pounce"); var side = new Vec3d(r.P.Body.X + 5, 1, r.P.Body.Z); r.Stand(side); r.Wait(.6, () => m.Mode == "recover"); Assert.That(!r.H.Held && m.Mode == "recover");
            foreach (var (a, b) in FurDen.Links) Assert.That(((FurDen)r.H).Clear(FurDen.Nodes[a].x, FurDen.Nodes[a].z, FurDen.Nodes[b].x, FurDen.Nodes[b].z), $"przejście {a}-{b}");
        }
    }
}
