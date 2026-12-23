using System;
using System.Collections.Generic;
using BagaBoo.Core.Player;
using BagaBoo.Core.World;

namespace BagaBoo.Core.Rules
{
    /// <summary>Floor is Lava (levels/lava.js): zapadające się płyty, ruchome platformy, punkty kontrolne i wzbierająca lawa. Rusza kolizjami poziomu, siatki idą za nimi.</summary>
    public sealed class LavaRun
    {
        public enum Event { Go, Rises, Checkpoint, Burned }
        public const double LavaY = .25, SurgeUp = .55, SurgeMin = 40, SurgeMax = 60, SurgeTime = 7, SinkDelay = .8, SinkSpeed = .7, SinkReset = 4, MoveAmp = 3, MoveSpeed = .6, Intro = 10, Gravity = 3; public const int RewardFirst = 1500, RewardRepeat = 150, Sinkers = 4, Movers = 3;
        static readonly double[] MoverPhase = { 0, 2.1, 4.2 };
        public sealed class Plate { public int Part; public Obstacle Ob; public Vec3d Home; public double Offset; public bool Shaking; internal double T; internal string State = "idle"; internal double Phase; }
        public readonly List<Plate> Plates = new List<Plate>(); public readonly List<Vec3d> Checkpoints;
        public double Clock { get; private set; } public double RunTime { get; private set; } public double Level { get; private set; } = LavaY; public bool Playing { get; private set; } public bool Rising => surge > 0; public int Checkpoint { get; private set; } public int Burns { get; private set; }
        readonly Func<double> random; readonly Action<Event, int> emit; double surge, nextSurge = 45, grace, intro;

        public LavaRun(LevelLayout l, Func<double> random, Action<Event, int> emit, double intro = Intro)
        {
            this.random = random; this.emit = emit; this.intro = intro; Checkpoints = new List<Vec3d> { l.Spawn, new Vec3d(0, 2.6, -25), new Vec3d(0, 3, -53.6) }; l.Motor.ExtraGravity = Gravity;
            for (int n = 1; n <= Sinkers + Movers; n++) { var ob = l.Parts[n]; var c = (ob.Box.Min + ob.Box.Max) * .5; Plates.Add(new Plate { Part = n, Ob = ob, Home = c, Phase = n > Sinkers ? MoverPhase[n - 1 - Sinkers] : 0 }); if (n > Sinkers) Slide(Plates[n - 1], new Vec3d(-c.X, 0, 0)); if (n > Sinkers) Plates[n - 1].Offset = -c.X; }
        }
        static void Slide(Plate p, Vec3d d) { var b = p.Ob.Box; p.Ob.Box = new Box(b.Min + d, b.Max + d); }
        static bool Over(in Box b, Vec3d p, double side) => p.X > b.Min.X - side && p.X < b.Max.X + side && p.Z > b.Min.Z - side && p.Z < b.Max.Z + side;

        /// <summary>Zwraca przesunięcie gracza z ruchomą platformą. Dłonie są potrzebne, bo lawa parzy też ręce.</summary>
        public double Update(double dt, Vec3d me, Vec3d left, Vec3d right)
        {
            Clock += dt; if (!Playing && (intro -= dt) <= 0) { Playing = true; emit(Event.Go, 0); } if (Playing) RunTime += dt;
            nextSurge -= dt; if (nextSurge <= 0) { nextSurge = SurgeMin + random() * (SurgeMax - SurgeMin); surge = SurgeTime; emit(Event.Rises, 0); }
            Level = LavaY; if (surge > 0) { surge -= dt; Level += SurgeUp * Math.Max(0, Math.Min(1, Math.Min(SurgeTime - surge, surge) / 1.5)); }
            double carry = 0;
            for (int i = 0; i < Plates.Count; i++)
            {
                var p = Plates[i]; var b = p.Ob.Box; double feet = me.Y - PlayerMotor.Radius - b.Max.Y;
                if (i >= Sinkers) { double x = Math.Sin(Clock * MoveSpeed + p.Phase) * MoveAmp - p.Home.X, d = x - p.Offset; p.Offset = x; Slide(p, new Vec3d(d, 0, 0)); if (Over(b, me, .1) && Math.Abs(feet) < .2) carry = d; continue; }
                double y = p.Offset, home = p.Home.Y;
                if (p.State == "sinking") { y -= SinkSpeed * dt; if (home + y <= -1) { y = -1 - home; p.State = "gone"; p.T = SinkReset; } }
                else if (p.State == "gone") { p.T -= dt; if (p.T <= 0) p.State = "rising"; }
                else if (p.State == "rising") { y = Math.Min(0, y + 2 * dt); if (y >= 0) { p.State = "idle"; p.T = 0; } }
                else { p.T = Over(b, me, .2) && Math.Abs(feet) < .25 ? p.T + dt : 0; if (p.T > SinkDelay) p.State = "sinking"; }
                p.Shaking = p.State == "idle" && p.T > 0; Slide(p, new Vec3d(0, y - p.Offset, 0)); p.Offset = y;
            }
            for (int i = Checkpoint + 1; i < Checkpoints.Count; i++) { var c = Checkpoints[i]; if (Math.Abs(me.X - c.X) < 2 && Math.Abs(me.Z - c.Z) < 1.5 && Math.Abs(me.Y - c.Y) < .6) { Checkpoint = i; emit(Event.Checkpoint, i); } }
            if (grace > 0) grace -= dt; else if (me.Y - PlayerMotor.Radius < Level + .12 || left.Y < Level + .1 || right.Y < Level + .1) { Burns++; grace = 1.2; emit(Event.Burned, Checkpoint); }
            return carry;
        }
        public Vec3d RespawnAt => Checkpoints[Checkpoint] + new Vec3d(0, .3, 0);
    }
}
