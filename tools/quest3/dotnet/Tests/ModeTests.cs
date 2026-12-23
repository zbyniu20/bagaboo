using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using BagaBoo.Core.Player;
using BagaBoo.Core.Rules;
using BagaBoo.Core.World;
using Newtonsoft.Json.Linq;
using NUnit.Framework;

namespace BagaBoo.Core.Tests
{
    /// <summary>Tryby rundowe: zgodność z oryginałem, przebieg solo i w pokoju, nieufność wobec gości.</summary>
    public class ModeTests
    {
        static readonly JObject G = (JObject)GoldenFile.Load("rules.json");
        static LevelLayout Layout(string id) => LevelLayout.Read(File.ReadAllText(Path.Combine(GoldenFile.Project, "levels", id + ".json")));

        /// <summary>Pokój w pamięci: miejsce 0 to gospodarz.</summary>
        sealed class Table
        {
            public readonly List<Seat> Seats = new List<Seat>();
            public Seat Add() { var s = new Seat(this, Seats.Count); Seats.Add(s); return s; }
        }
        sealed class Seat : IParty
        {
            readonly Table table; readonly Rng rng; public Round Game; public Vec3d At = new Vec3d(0, 1, 14); public bool Here_ = true;
            public Seat(Table t, int slot) { table = t; Me = slot; rng = new Rng((uint)slot + 5); }
            public int Me { get; } public bool Solo => table.Seats.Count < 2; public int Lead => Here_ ? table.Seats.First(s => s.Here_).Me : Me;
            public IReadOnlyList<int> Here => table.Seats.Where(s => s.Here_).Select(s => s.Me).ToArray(); public Vec3d? Head(int slot) => table.Seats[slot].At; public double Random() => rng.Next();
            public void Send(JObject d) { string j = d.ToString(); foreach (var s in table.Seats) if (s != this && s.Here_ && Here_ && (Lead == Me || s.Me == Lead)) s.Game.Receive(JObject.Parse(j), Me); }
            public void Step(double dt) => Game.Update(dt, At);
        }

        [Test]
        public void TileScheduleIsIdentical()
        {
            var g = new LastTile(new Table().Add(), (_, __) => { }); foreach (var c in G["lastTile"]) { g.Schedule((uint)c["seed"]); for (int i = 0; i < 64; i++) { double want = (double)c["fall"][i]; if (want < 0) Assert.That(double.IsInfinity(g.FallAt[i])); else Assert.That(g.FallAt[i], Is.EqualTo(want).Within(1e-9)); } }
        }
        [Test]
        public void RacePhasesAndOutcomesAreIdentical()
        {
            string ph = "wait"; double t = 2; foreach (var c in G["race"]) { string ev; (ph, t, ev) = RaceLogic.StepPhase(ph, t, .25, "play", 3, 40, 8, 4, (bool)c[0]); Assert.That((ph, t, ev), Is.EqualTo(((string)c[1], (double)c[2], (string)c[3]))); }
            foreach (var c in G["raceEnd"]) { var o = RaceLogic.Outcome(c["order"].Select(v => (int)v).ToList(), (int)c["total"], new Dictionary<int, double> { [0] = (double)c["time"] }, 105, 0); Assert.That((o.kind, o.place, RaceLogic.Reward(o.kind)), Is.EqualTo(((string)c["kind"], (int)c["place"], (int)c["reward"]))); }
            foreach (var c in G["finish"]) Assert.That(RaceLogic.PastFinish(new Vec3d(0, 1, (double)c[0]), -48), Is.EqualTo((int)c[1] == 1));
        }

        static (Table t, List<(int who, LastTile.Event e)> log) Tiles(int n)
        {
            var t = new Table(); var log = new List<(int, LastTile.Event)>(); for (int i = 0; i < n; i++) t.Add(); foreach (var s in t.Seats) { var q = s; s.Game = new LastTile(s, (e, _) => log.Add((q.Me, e))) { Move = p => q.At = p }; } return (t, log);
        }
        static void Run(Table t, double seconds, Action<double> each = null) { for (double k = 0; k < seconds; k += 1 / 60.0) { each?.Invoke(k); foreach (var s in t.Seats) s.Step(1 / 60.0); } }

        [Test]
        public void SoloTileRoundEndsWithTheFall()
        {
            var (t, log) = Tiles(1); var g = (LastTile)t.Seats[0].Game; Run(t, 4.1); Assert.That(g.Phase, Is.EqualTo("play")); Assert.That(t.Seats[0].At.Z, Is.InRange(-9, 6)); Run(t, 70); Assert.That(g.Left, Is.LessThan(40)); t.Seats[0].At = new Vec3d(0, -3, 0); Run(t, .1);
            Assert.That(t.Seats[0].At.Y, Is.GreaterThan(6), "balkon"); Assert.That(g.Phase, Is.EqualTo("results")); Assert.That(g.Seconds, Is.InRange(69, 71)); Run(t, 8.1); Assert.That(log.Last().e, Is.EqualTo(LastTile.Event.Cleared)); Assert.That(g.Left, Is.EqualTo(64));
        }
        [Test]
        public void LastPlayerStandingWinsEverywhere()
        {
            var (t, log) = Tiles(3); Run(t, 16); Assert.That(t.Seats.All(s => s.Game.Phase == "play")); Assert.That(t.Seats.Select(s => ((LastTile)s.Game).Seed).Distinct().Count(), Is.EqualTo(1), "wspólny układ"); var h = (LastTile)t.Seats[0].Game;
            t.Seats[1].At = new Vec3d(0, -3, 0); Run(t, .5); Assert.That(h.Alive, Is.EqualTo(new[] { 0, 2 })); t.Seats[0].At = new Vec3d(0, -3, 0); Run(t, .5);
            Assert.That(t.Seats.All(s => s.Game.Phase == "results")); Assert.That(t.Seats.Select(s => ((LastTile)s.Game).Won), Is.EqualTo(new[] { false, false, true })); Assert.That(log.Count(l => l.e == LastTile.Event.Over), Is.EqualTo(3));
        }
        [Test]
        public void HostSeesAFallTheGuestDidNotReport()
        {
            var (t, _) = Tiles(2); Run(t, 18); var g = t.Seats[1]; g.Game.Move = __ => { }; var h = (LastTile)t.Seats[0].Game; Assert.That(h.Phase, Is.EqualTo("play")); g.At = new Vec3d(0, -1.5, 0); Run(t, .3); Assert.That(h.Phase, Is.EqualTo("results")); Assert.That(h.Won);
        }
        [Test]
        public void PlayerWhoLeavesDoesNotBlockTheRound() { var (t, _) = Tiles(2); Run(t, 18); t.Seats[1].Here_ = false; Run(t, .3); Assert.That(t.Seats[0].Game.Phase, Is.EqualTo("results")); }
        [Test]
        public void GuestPlaysAloneWhenTheHostIsElsewhere() { var (t, _) = Tiles(2); t.Seats[0].Here_ = false; Run(t, 16); Assert.That(t.Seats[1].Game.Authority); Assert.That(t.Seats[1].Game.Phase, Is.EqualTo("play")); Assert.That(t.Seats[1].Game.Alone); }
        [Test]
        public void GarbageDoesNotBreakTheRound()
        {
            var (t, _) = Tiles(2); Run(t, 1); foreach (string j in new[] { "{}", "{\"k\":5}", "{\"k\":\"st\",\"ph\":\"play\",\"t\":\"x\",\"rt\":1e400,\"sd\":-5,\"al\":[99999999999999999999,\"a\",-1]}", "{\"k\":\"st\",\"ph\":[],\"al\":{}}", "{\"k\":\"out\"}" }) foreach (var s in t.Seats) { JObject m; try { m = JObject.Parse(j); } catch (Newtonsoft.Json.JsonReaderException) { continue; } s.Game.Receive(m, 0); s.Game.Receive(m, 1); s.Game.Receive(m, 7); }
            Run(t, 1); Assert.That(t.Seats[0].Game.Phase, Is.EqualTo("wait"));
        }

        static (Table t, List<(int who, RedLight.Event e)> log) Lights(int n)
        {
            var t = new Table(); var log = new List<(int, RedLight.Event)>(); for (int i = 0; i < n; i++) t.Add(); foreach (var s in t.Seats) { var q = s; s.Game = new RedLight(s, (e, _) => log.Add((q.Me, e))) { Move = p => q.At = p }; } return (t, log);
        }
        static void Walk(Seat s, double speed) { var g = (RedLight)s.Game; if (g.Phase != "play") { g.Speed = 0; return; } bool go = !g.Red && !g.Frozen; g.Speed = go ? speed : 0; if (go) s.At.Z -= speed / 60; }

        [Test]
        public void CarefulRunnerFinishesUnderPar()
        {
            var (t, log) = Lights(1); var g = (RedLight)t.Seats[0].Game; Run(t, 120, _ => { if (g.Phase == "play" && !g.Done) Walk(t.Seats[0], 1.6); }); Assert.That(log.Any(l => l.e == RedLight.Event.Finished)); Assert.That(log.Any(l => l.e == RedLight.Event.Caught), Is.False); Assert.That(g.Outcome.kind == "par" || log.Any(l => l.e == RedLight.Event.Cleared));
        }
        [Test]
        public void MovingOnRedSendsBack()
        {
            var (t, log) = Lights(1); var g = (RedLight)t.Seats[0].Game; Run(t, 30, _ => { if (g.Phase == "play" && !g.Frozen) { t.Seats[0].At.Z -= 1 / 60.0; g.Speed = 1; } else g.Speed = 0; }); Assert.That(g.Caught, Is.GreaterThan(0)); Assert.That(t.Seats[0].At.Z, Is.GreaterThan(5));
        }
        [Test]
        public void HostDoesNotTrustAFakeFinish()
        {
            var (t, _) = Lights(2); Run(t, 16); var h = (RedLight)t.Seats[0].Game; Assert.That(h.Phase, Is.EqualTo("play")); h.Receive(new JObject { ["k"] = "fin", ["t"] = 1 }, 1); Assert.That(h.Order, Is.Empty);
            t.Seats[1].At.Z = -49; Run(t, .5); Assert.That(h.Order, Is.EqualTo(new[] { 1 })); Assert.That(h.Times[1], Is.EqualTo(h.MyTime).Within(1)); Run(t, 15.5); Assert.That(((RedLight)t.Seats[1].Game).Outcome.kind, Is.EqualTo("won")); Assert.That(h.Outcome.kind, Is.EqualTo("dnf"));
        }

        [Test]
        public void SinkingPlatesComeBack()
        {
            var l = Layout("lava"); var log = new List<LavaRun.Event>(); var r = new LavaRun(l, () => .5, (e, _) => log.Add(e), 0); var far = new Vec3d(0, 5, 0); var on = new Vec3d(.2, 2.15 + .35, -14.6); double top = l.Parts[1].Box.Max.Y;
            for (int i = 0; i < 60; i++) r.Update(1 / 60.0, on, far, far); Assert.That(l.Parts[1].Box.Max.Y, Is.LessThan(top - .1)); for (int i = 0; i < 60 * 14; i++) r.Update(1 / 60.0, far, far, far); Assert.That(l.Parts[1].Box.Max.Y, Is.EqualTo(top).Within(1e-6)); Assert.That(log, Does.Not.Contain(LavaRun.Event.Burned));
        }
        [Test]
        public void TouchingLavaWithAHandBurns() { var l = Layout("lava"); int burned = 0; var r = new LavaRun(l, () => .5, (e, _) => { if (e == LavaRun.Event.Burned) burned++; }, 0); var up = new Vec3d(0, 5, 0); r.Update(.01, up, up, new Vec3d(0, .3, 0)); r.Update(.01, up, up, new Vec3d(0, .3, 0)); Assert.That(burned, Is.EqualTo(1)); }
        [Test]
        public void MovingPlatformsCarryThePlayer()
        {
            var l = Layout("lava"); var r = new LavaRun(l, () => .5, (_, __) => { }, 0); var up = new Vec3d(0, 9, 0); r.Update(.01, up, up, up); double cx() => (l.Parts[5].Box.Min.X + l.Parts[5].Box.Max.X) / 2; var me = new Vec3d(cx(), 2.45 + .35, -28.6); for (int i = 0; i < 600; i++) me.X += r.Update(1 / 60.0, me, up, up); Assert.That(me.X, Is.EqualTo(cx()).Within(.01)); Assert.That(l.Parts[6].Box.Max.X - l.Parts[6].Box.Min.X, Is.EqualTo(2).Within(1e-9));
        }

        /// <summary>Przepaść z trzema linami w Lava: prawdziwy silnik ruchu, rozbieg z platformy, chwyt, bujanie i lądowanie na drugim punkcie kontrolnym.</summary>
        [Test]
        public void RopesCarryThePlayerOverTheLavaPit()
        {
            var l = Layout("lava"); l.Motor.ExtraGravity = LavaRun.Gravity; var m = new PlayerMotor(l.Motor); m.Teleport(new Vec3d(.3, 3.1, -41.9)); double time = 0; Vec3d head = new Vec3d(0, 1.3, 0), left = new Vec3d(-.2, 1.35, -.35), right = new Vec3d(.2, 1.35, -.35); bool gl = false, gr = false;
            void Step()
            {
                double Reach(double z, bool grip) => grip ? Math.Min(.15, z + 1.6 / 90) : Math.Max(-.5, z - 2.0 / 90);   // wolna ręka sięga do przodu, trzymająca przyciąga ciało
                left.Z = Reach(left.Z, gl); right.Z = Reach(right.Z, gr); time += 1 / 90.0; m.Update(1 / 90.0, time, new MotorInput { Presenting = true, Head = head, HeadRotation = Quatd.Identity, LeftHand = left, RightHand = right, LeftGrip = gl, RightGrip = gr });
            }
            for (int i = 0; i < 20; i++) Step(); m.Velocity = new Vec3d(0, 3, -3.8); double low = 9; int hand = 1; string path = "";
            for (int rope = 0; rope < 3; rope++)
            {
                double z = l.Motor.Ropes[rope].Anchor.Z; int n = 0; while (l.Motor.Ropes[rope].Hold(m.HandPosition(hand)) == null && n++ < 200) Step(); if (hand == 1) { gl = false; gr = true; } else { gr = false; gl = true; } Step(); Assert.That(m.RopeHand, Is.EqualTo(hand), $"lina {rope}: gracz {m.Position.X:0.00} {m.Position.Y:0.00} {m.Position.Z:0.00}{path}"); path += $" | {m.Position.Y:0.0} {m.Position.Z:0.0}";
                hand = 1 - hand; double next = rope < 2 ? 0 : 1; for (int i = 0; i < 400 && (rope < 2 ? l.Motor.Ropes[rope + 1].Hold(m.HandPosition(hand)) == null : m.Position.Z > -52.3); i++) { Step(); low = Math.Min(low, m.Position.Y); if (i % 20 == 0) path += $" {m.Position.Z:0.0}/{m.Velocity.Z:0.0}"; }
            }
            gl = gr = false; for (int i = 0; i < 120; i++) { Step(); low = Math.Min(low, m.Position.Y); } Assert.That(low, Is.GreaterThan(.8), "gracz dotknął lawy" + path); Assert.That(m.Position.Z, Is.LessThan(-52), path); Assert.That(m.Position.Y, Is.EqualTo(2.55 + .35).Within(.1), path);
        }
        [Test]
        public void FreeRopeComesToRest() { var r = new Rope(new Vec3d(0, 10, 0), 5); r.Follow(new Vec3d(3, 6, 0), new Vec3d(2, 0, 1)); for (int i = 0; i < 90 * 40; i++) r.Swing(1 / 90.0, 9.81); Assert.That(r.Dir.HorizontalLength, Is.LessThan(.01)); }

        [Test]
        public void GhostRepeatsTheBestRun()
        {
            var save = new JObject(); var g = new Ghost(save, "redlight"); for (int i = 0; i <= 400; i++) Assert.That(g.Tick(.05, new Vec3d(0, 1, -i * .1), true), Is.Null); g.Finish(true, 20); var again = new Ghost(JObject.Parse(save.ToString()), "redlight"); Assert.That(again.BestTime, Is.EqualTo(20)); Vec3d? p = null; for (int i = 0; i < 200; i++) p = again.Tick(.05, Vec3d.Zero, true); Assert.That(p.Value.Z, Is.EqualTo(-20).Within(.6));
            Assert.That(new Ghost(JObject.Parse("{\"ghosts\":{\"a\":{\"d\":[1,\"x\",3,4,5,6]}}}"), "a").BestTime, Is.Null);
        }
    }
}
