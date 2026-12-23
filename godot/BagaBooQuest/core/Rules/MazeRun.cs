using System;
using System.Collections.Generic;
using System.Linq;
using BagaBoo.Core.World;

namespace BagaBoo.Core.Rules
{
    /// <summary>
    /// Przebieg The Maze (levels/maze.js) bez silnika: klatka, scenka, pościg, bliźniak, punkty kontrolne, zjawa, straszenie i finał.
    /// Warstwa Unity czyta stan i zdarzenia; losowość pochodzi z podanego źródła, więc testy są powtarzalne.
    /// </summary>
    public sealed class MazeRun
    {
        public enum Phase { Intro, Cutscene, Chase, Caught, Leaving, Done }
        public enum Event { Intro, CageShakes, LockBreaks, Scream, Run, Twin, Checkpoint, Respawn, Jumpscare, PhantomAppears, PhantomGone, Caught, Finished }
        public const double CageTime = 15, Pace = 1.15, SpeedStart = 3.0 * Pace, SpeedMax = 5.0 * Pace, SpeedRamp = 90, LostTime = 10, ScareCooldown = 15, DeadEndChance = .6, PhantomMin = 22, PhantomMax = 45, CageX = -1.6, CageZ = 52.6;
        public const int RewardFirst = 2000, RewardRepeat = 200;

        public sealed class Hunter
        {
            public double X, Z, Yaw; internal (double x, double z)? Target; internal int PlayerNode = -1; internal int[] Dist;
        }
        public readonly Maze Maze; public readonly Difficulty Difficulty; public readonly IReadOnlyList<int> Path; public readonly List<(double x, double z)> Checkpoints = new List<(double x, double z)>();
        public readonly Hunter Mannequin = new Hunter { X = CageX, Z = CageZ, Yaw = Math.PI / 2 }; public Hunter Twin { get; private set; }
        public Phase State { get; private set; } = Phase.Intro;
        public double Time { get; private set; } public double PhaseTime { get; private set; } public double RunTime { get; private set; } public double Blackout { get; private set; }
        public int Checkpoint { get; private set; } = -1; public int Scares { get; private set; } public int RespawnsUsed { get; private set; }
        public (double x, double z)? Phantom { get; private set; }
        /// <summary>Gracz stoi w miejscu podczas scenki i po złapaniu.</summary>
        public bool Frozen => State == Phase.Cutscene || State == Phase.Caught;
        /// <summary>Punkt, do którego trzeba przenieść gracza po zdarzeniu Respawn.</summary>
        public Vec3d RespawnAt => new Vec3d(Checkpoints[Checkpoint].x, 1, Checkpoints[Checkpoint].z);
        /// <summary>Odległość najbliższego manekina; steruje biciem serca.</summary>
        public double Danger { get; private set; } = double.PositiveInfinity;

        readonly HashSet<int> onPath; readonly Func<double> random; readonly Action<Event> emit; double chaseTime, lost, lastScare = -99, nextPhantom, phantomTime, phantomSeen; int lastNode = -1; bool introShown;

        public MazeRun(uint seed, Difficulty difficulty, Func<double> random, Action<Event> emit = null)
        {
            Maze = new Maze(seed); Difficulty = difficulty; this.random = random; this.emit = emit ?? (_ => { }); Path = Maze.SolutionPath(); onPath = new HashSet<int>(Path); nextPhantom = PhantomMin + random() * (PhantomMax - PhantomMin);
            if (difficulty.Checkpoints) foreach (double f in new[] { .25, .5, .75 }) { int k = (int)JsMath.Round((Path.Count - 1) * f); while (k > 1 && Path[k] >= Maze.N * Maze.N) k--; Checkpoints.Add(Maze.Center(Path[k])); }
        }

        /// <param name="player">Środek ciała gracza.</param><param name="eye">Oczy.</param><param name="look">Kierunek patrzenia (jednostkowy).</param>
        public void Update(double dt, Vec3d player, Vec3d eye, Vec3d look)
        {
            Time += dt; PhaseTime += dt; if (State != Phase.Done && State != Phase.Leaving) RunTime += dt;
            if (State == Phase.Chase || State == Phase.Intro || State == Phase.Cutscene) ReachCheckpoints(player);
            if (Blackout > 0) Blackout -= dt;
            if (State == Phase.Intro || State == Phase.Chase) { UpdatePhantom(dt, player, eye, look); if (player.Z < -50.6) { State = Phase.Done; PhaseTime = 0; Phantom = null; Twin = null; Danger = double.PositiveInfinity; emit(Event.Finished); return; } }
            switch (State)
            {
                case Phase.Intro:
                    if (!introShown && Time > 1) { introShown = true; emit(Event.Intro); }
                    if (Time >= CageTime * Difficulty.Grace) { State = Phase.Cutscene; PhaseTime = 0; emit(Event.CageShakes); return; }
                    break;
                case Phase.Cutscene: Cutscene(dt); return;
                case Phase.Chase:
                    chaseTime += dt; Chase(dt, player, Mannequin, chaseTime); Danger = Flat(player, Mannequin.X, Mannequin.Z);
                    double twinAt = Difficulty == Difficulty.Nightmare ? 45 : Difficulty == Difficulty.Normal ? 120 : double.PositiveInfinity;
                    if (Twin == null && chaseTime > twinAt) SpawnTwin(player);
                    if (Twin != null) { Chase(dt, player, Twin, chaseTime - twinAt); Danger = Math.Min(Danger, Flat(player, Twin.X, Twin.Z)); }
                    if (Danger < .85 && player.Y < 3.2) { State = Phase.Caught; PhaseTime = 0; emit(Event.Caught); Scare(); return; }
                    break;
                case Phase.Caught:
                    if (PhaseTime <= 1.5) return;
                    if (Checkpoint >= 0 && Difficulty.Checkpoints && (Difficulty.Respawns == null || RespawnsUsed < Difficulty.Respawns))
                    {
                        RespawnsUsed++; Mannequin.X = CageX + 1.6; Mannequin.Z = CageZ; Mannequin.Target = null; Mannequin.PlayerNode = -1; chaseTime = 0; lost = 0; State = Phase.Chase; PhaseTime = 0; emit(Event.Respawn);
                    }
                    else { State = Phase.Leaving; PhaseTime = 0; }
                    return;
                default: return;
            }
            WrongWay(dt, player, look);
        }
        static double Flat(Vec3d p, double x, double z) => JsMath.Hypot(p.X - x, p.Z - z);
        void ReachCheckpoints(Vec3d p) { for (int i = Checkpoint + 1; i < Checkpoints.Count; i++) if (Flat(p, Checkpoints[i].x, Checkpoints[i].z) < 1.7) { Checkpoint = i; emit(Event.Checkpoint); } }
        void Scare() { Scares++; lastScare = Time; emit(Event.Jumpscare); }

        void Cutscene(double dt)
        {
            double k = PhaseTime, before = k - dt; if (k >= 1.6 && before < 1.6) emit(Event.LockBreaks); if (k >= 2.3 && before < 2.3) emit(Event.Scream);
            if (k >= 2.4) Mannequin.X = CageX + Math.Min(1, (k - 2.4) / 1.6) * 1.6;
            if (k >= 4.3) { State = Phase.Chase; PhaseTime = 0; emit(Event.Run); }
        }

        void WrongWay(double dt, Vec3d p, Vec3d look)
        {
            int node = Maze.NodeAt(p.X, p.Z); bool can = Time - lastScare > ScareCooldown && Phantom == null, off = !onPath.Contains(node);
            if (node != lastNode) { lastNode = node; if (node < Maze.N * Maze.N && off && Maze.Neighbors(node).Count() == 1 && can && random() < DeadEndChance) Scare(); }
            lost = off ? lost + dt : Math.Max(0, lost - dt * 2);
            if (lost > LostTime && can) { Scare(); lost = 0; }
            nextPhantom -= dt; if (nextPhantom <= 0 && can) nextPhantom = SpawnPhantom(p, look) ? PhantomMin + random() * (PhantomMax - PhantomMin) : 3;
        }

        void Chase(double dt, Vec3d p, Hunter q, double time)
        {
            int pn = Maze.NodeAt(p.X, p.Z); if (pn != q.PlayerNode) { q.PlayerNode = pn; q.Dist = Maze.Search(pn).dist; q.Target = null; }
            int qn = Maze.NodeAt(q.X, q.Z); double tx = p.X, tz = p.Z;
            if (qn != pn)
            {
                if (q.Target == null || JsMath.Hypot(q.Target.Value.x - q.X, q.Target.Value.z - q.Z) < .12)
                {
                    int best = -1; foreach (int m in Maze.Neighbors(qn)) if (q.Dist[m] >= 0 && (best < 0 || q.Dist[m] < q.Dist[best])) best = m;
                    if (best < 0) return; bool cell = best < Maze.N * Maze.N;
                    if ((qn == Maze.Start && cell) || best == Maze.Start) q.Target = (0, best == Maze.Start ? 50.5 : 49.6); else if ((qn == Maze.End && cell) || best == Maze.End) q.Target = (0, best == Maze.End ? -50.5 : -49.6); else q.Target = Maze.Center(best);
                }
                (tx, tz) = q.Target.Value;
            }
            double speed = (SpeedStart + (SpeedMax - SpeedStart) * Math.Min(1, time / SpeedRamp)) * Difficulty.Speed, dx = tx - q.X, dz = tz - q.Z, d = JsMath.Hypot(dx, dz);
            if (d > .001) { double s = Math.Min(d, speed * dt); q.X += dx / d * s; q.Z += dz / d * s; }
            q.Yaw += JsMath.WrapAngle(Math.Atan2(dx, dz) - q.Yaw) * Math.Min(1, dt * 6);
        }

        void SpawnTwin(Vec3d p)
        {
            var dist = Maze.Search(Maze.NodeAt(p.X, p.Z)).dist; var far = Enumerable.Range(0, Maze.N * Maze.N).Where(n => dist[n] >= 14 && dist[n] <= 24).ToArray();
            if (far.Length == 0) { chaseTime -= 5; return; }
            var c = Maze.Center(far[(int)(random() * far.Length)]); Twin = new Hunter { X = c.x, Z = c.z }; emit(Event.Twin);
        }

        bool Open(int i, int j, int d) => d == 0 ? j > 0 && !Maze.Horizontal[j, i] : d == 1 ? j < Maze.N - 1 && !Maze.Horizontal[j + 1, i] : d == 2 ? i > 0 && !Maze.Vertical[j, i] : i < Maze.N - 1 && !Maze.Vertical[j, i + 1];
        bool SpawnPhantom(Vec3d p, Vec3d look)
        {
            int n = Maze.NodeAt(p.X, p.Z); if (n >= Maze.N * Maze.N) return false;
            int d = Math.Abs(look.Z) >= Math.Abs(look.X) ? look.Z < 0 ? 0 : 1 : look.X < 0 ? 2 : 3, di = d == 2 ? -1 : d == 3 ? 1 : 0, dj = d == 0 ? -1 : d == 1 ? 1 : 0, i = n % Maze.N, j = n / Maze.N, last = -1;
            for (int s = 1; s <= 5 && Open(i, j, d); s++) { i += di; j += dj; if (s >= 2) last = j * Maze.N + i; }
            if (last < 0) return false; Phantom = Maze.Center(last); phantomTime = phantomSeen = 0; emit(Event.PhantomAppears); return true;
        }
        void UpdatePhantom(double dt, Vec3d p, Vec3d eye, Vec3d look)
        {
            if (Phantom == null) return; var f = Phantom.Value; phantomTime += dt; double dx = f.x - eye.X, dy = 1.5 - eye.Y, dz = f.z - eye.Z, len = Math.Sqrt(dx * dx + dy * dy + dz * dz);
            if ((dx * look.X + dy * look.Y + dz * look.Z) / len > .92) phantomSeen += dt;
            if (Flat(p, f.x, f.z) < 2.2) { Phantom = null; Scare(); }
            else if (phantomSeen > .35) { emit(Event.PhantomGone); Phantom = null; Blackout = .45; lastScare = Time; }
            else if (phantomTime > 5) Phantom = null;
        }
    }
}
