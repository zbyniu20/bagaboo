using System;
using System.Collections.Generic;
using System.Linq;

namespace BagaBoo.Core.Rules
{
    /// <summary>core/minigames.js: kosz i tarcza w lobby. Punkty liczy host albo gracz solo, bez nagród.</summary>
    public sealed class LobbyGames
    {
        public const double HoopX = -14.35, HoopY = 3.05, HoopZ = 10.9, HoopR = 0.32, TargetY = 1.9, TargetZ = 9.35, WallHit = -14.62, MinStep = 0.012, StreakWindow = 15;
        public const int MaxScore = 99999;
        static readonly (double r, int points)[] Rings = { (0.09, 50), (0.22, 20), (0.38, 10), (0.55, 5) };
        public int Hoops, Streak, BestStreak, LastTarget, BestTarget, Target;
        double lastHoop = -1;

        public static bool HoopScored(Vec3d prev, Vec3d cur)
        {
            if (!(prev.Y > HoopY && cur.Y <= HoopY)) return false;
            double k = (prev.Y - HoopY) / (prev.Y - cur.Y);
            return JsMath.Hypot(prev.X + (cur.X - prev.X) * k - HoopX, prev.Z + (cur.Z - prev.Z) * k - HoopZ) <= HoopR - 0.05;
        }
        public static int TargetPoints(Vec3d prev, Vec3d cur)
        {
            if (!(cur.X < WallHit && prev.X - cur.X > MinStep)) return 0;
            double r = JsMath.Hypot(cur.Y - TargetY, cur.Z - TargetZ);
            foreach (var ring in Rings) if (r <= ring.r) return ring.points;
            return 0;
        }
        public void AddHoop(double now)
        {
            Streak = lastHoop >= 0 && now - lastHoop <= StreakWindow ? Streak + 1 : 1;
            BestStreak = Math.Max(BestStreak, Streak); Hoops = Math.Min(MaxScore, Hoops + 1); lastHoop = now;
        }
        public void AddTarget(int points)
        {
            if (points <= 0) return;
            LastTarget = points; BestTarget = Math.Max(BestTarget, points); Target = Math.Min(MaxScore, Target + points);
        }
    }

    /// <summary>core/secretlogic.js: siedem złotych czaszek w lobby, każda i każdy próg płacą raz.</summary>
    public sealed class LobbySecrets
    {
        public const int Bones = 40;
        public static readonly string[] Ids = { "plush", "stairs", "beam", "crates", "barrels", "rope", "nest" };
        public static int Milestone(int found) => found == 3 ? 100 : found == 5 ? 150 : found == 7 ? 400 : 0;
        public readonly List<string> Found = new List<string>();
        public readonly List<int> Paid = new List<int>();

        public static LobbySecrets Normalize(IEnumerable<string> found, IEnumerable<int> paid)
        {
            var s = new LobbySecrets();
            foreach (var id in found) if (Ids.Contains(id) && !s.Found.Contains(id)) s.Found.Add(id);
            foreach (int m in paid) if (Milestone(m) > 0 && s.Found.Count >= m && !s.Paid.Contains(m)) s.Paid.Add(m);
            return s;
        }
        /// <summary>Zwraca Bagabucksy do wypłaty; 0 = nic nowego.</summary>
        public int Find(string id)
        {
            if (!Ids.Contains(id) || Found.Contains(id)) return 0;
            Found.Add(id);
            int n = Found.Count, extra = Milestone(n);
            if (extra == 0 || Paid.Contains(n)) return Bones;
            Paid.Add(n);
            return Bones + extra;
        }
    }

    /// <summary>core/climblogic.js: stoper toru Climb Rush.</summary>
    public sealed class ClimbTimer
    {
        public const double Min = 2, Max = 180, RestartAfter = 5, ShowDone = 6;
        public string Phase = "idle";
        public double Time, Last, Shown;
        public string Step(bool startTouch, bool endTouch, double dt, double best)
        {
            double d = Math.Min(Math.Max(dt, 0), 0.5);
            if (Phase == "idle") { if (!startTouch) return ""; Phase = "run"; Time = 0; return "start"; }
            if (Phase == "done") { Shown += d; if (Shown >= ShowDone) { Phase = "idle"; Shown = 0; } return ""; }
            Time += d;
            if (Time > Max) { Phase = "idle"; Time = 0; return "timeout"; }
            if (endTouch && Time >= Min) { Phase = "done"; Last = Time; Shown = 0; return best == 0 || Time < best ? "record" : "finish"; }
            if (startTouch && Time > RestartAfter) { Time = 0; return "restart"; }
            return "";
        }
    }

    /// <summary>core/ziplogic.js i slidelogic.js: jazda po szynie ze stałą prędkością (tyrolka i zjeżdżalnia aneksu).</summary>
    public sealed class Rail
    {
        public static Rail Zipline() => new Rail(new Vec3d(-12.8, 9.7, 35.4), new Vec3d(-12.8, 2.9, 25.6), 4, 0.8);
        public static Rail Slide() => new Rail(new Vec3d(12.6, 11.9, 38.4), new Vec3d(10.6, 1.1, 22.6), 5, -0.35);
        public const double Reach = 0.45, Cooldown = 2.5, MaxDt = 0.1;
        public readonly Vec3d A, B; public readonly double Speed, Hang;
        public bool Riding; public double S, Wait;
        Rail(Vec3d a, Vec3d b, double speed, double hang) { A = a; B = b; Speed = speed; Hang = hang; }
        public double Length => (B - A).Length;
        public Vec3d Velocity => (B - A) * (Speed / Length);
        public Vec3d Point(double s) => A + (B - A) * JsMath.Clamp(s / Length, 0, 1);
        public Vec3d Body => Point(S) - new Vec3d(0, Hang, 0);
        /// <summary>Zwraca "start", "end" albo "". W czasie jazdy ciało gracza ma być w Body.</summary>
        public string Step(bool near, double dt)
        {
            if (!Riding)
            {
                Wait = Math.Max(0, Wait - Math.Min(Math.Max(dt, 0), 0.5));
                if (!near || Wait > 0) return "";
                Riding = true; S = 0;
                return "start";
            }
            S += Speed * Math.Min(Math.Max(dt, 0), MaxDt);
            if (S < Length) return "";
            Riding = false; S = 0; Wait = Cooldown;
            return "end";
        }
    }
}
