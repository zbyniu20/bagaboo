using System;
using System.Collections.Generic;
using System.Linq;
using BagaBoo.Core.Player;
using BagaBoo.Core.World;

namespace BagaBoo.Core.Rules
{
    /// <summary>Co potwory wiedzą o graczu w tej klatce. Voice: głośność mikrofonu 0..1.</summary>
    public struct Prey { public Vec3d Body, Eye, Look; public double Speed, Voice; }

    /// <summary>
    /// Wspólny przebieg poziomów „zbierz przedmioty, unikaj potwora, wyjdź” (hospital, cemetery, catacombs, nursery, furas): wstęp, zbieranie, punkty kontrolne, brama, złapanie i powrót.
    /// Każdy gracz ma własny przebieg i własne potwory, tak jak w oryginale.
    /// </summary>
    public abstract class Hunt
    {
        public enum Event { Go, Item, Checkpoint, Wake, Gate, Alert, Caught, Respawn, OutOfRespawns, Restart, Noise, Telegraph, Pounce, WindUp, Silence, Frozen, Lost }
        public sealed class Mob
        {
            public readonly Bot Bot; public string Mode = "patrol"; public bool Active = true, Moving; public double HomeX, HomeZ, Near = 99, Crouch;
            internal double Lost, Smell, SmellR, Investigate, Repath, WatchT, WatchX, WatchZ, T, Cool; internal int Stuck, Node, Before = -1; internal double Wait = 3, Hunting; internal (double x, double z)? Last, Goal; internal List<(int i, int j)> Path = new List<(int i, int j)>(); internal Vec3d Leap;
            public Mob(double x, double z) { Bot = new Bot(HomeX = x, HomeZ = z); WatchX = x; WatchZ = z; }
            internal void Reset(double x, double z) { Bot.Place(x, z); Mode = "patrol"; Goal = Last = null; Path.Clear(); Lost = Smell = SmellR = Investigate = Repath = WatchT = T = Crouch = 0; WatchX = x; WatchZ = z; Stuck = 0; Before = -1; }
        }
        public const double Pace = 1.15, IntroTime = 10, CaughtTime = 1.6;
        public static bool IsHunt(string level) => level == "hospital" || level == "cemetery" || level == "catacombs" || level == "nursery" || level == "furas" || level == "krampus";
        public static Hunt Create(LevelLayout l, Difficulty d, Func<double> random, Action<Event, int, Vec3d> emit, double intro)
        {
            switch (l.Id) { case "hospital": return new Hospital(l, d, random, emit, intro); case "cemetery": return new Cemetery(l, d, random, emit, intro); case "catacombs": return new Catacombs(l, d, random, emit, intro); case "nursery": return new Nursery(l, d, random, emit, intro); case "furas": return new FurDen(l, d, random, emit, intro); case "krampus": return new Krampus(l, d, random, emit, intro); default: throw new ArgumentException(l.Id); }
        }

        public readonly Difficulty Difficulty; public readonly List<Mob> Mobs = new List<Mob>(); public IReadOnlyList<(double x, double z)> Items { get; } public readonly bool[] Got;
        public int Count { get; private set; } public int Checkpoint { get; private set; } = -1; public int RespawnsUsed { get; private set; } public double Clock { get; private set; } public double RunTime { get; private set; } public double Intro { get; private set; }
        public bool Playing => Intro <= 0 && caught < 0 && !over; public bool Held => caught >= 0; public bool Open => Count == Items.Count;
        /// <summary>Bieg z powrotem do punktu kontrolnego nie zapisuje ducha.</summary>
        public bool Carried { get; private set; }
        /// <summary>Odległość najbliższego potwora i liczba tych, które widzą gracza.</summary>
        public double Danger { get; private set; } = 99; public int Seen { get; protected set; }
        public abstract int RewardFirst { get; } public int RewardRepeat => RewardFirst / 10;
        protected readonly LevelLayout Layout; protected readonly IReadOnlyList<Obstacle> Solid; protected readonly Obstacle Gate; protected readonly Func<double> Random; protected readonly Action<Event, int, Vec3d> Emit; double caught = -1; bool over;
        protected virtual double ItemRadius => 1; protected virtual double CatchDist => 1; protected bool Easy => Difficulty == Difficulty.Easy; protected bool Nightmare => Difficulty == Difficulty.Nightmare;

        protected Hunt(LevelLayout l, Difficulty d, Func<double> random, Action<Event, int, Vec3d> emit, double intro, IReadOnlyList<(double, double)> items) { Layout = l; Difficulty = d; Random = random; Emit = emit; Intro = intro; Items = items; Got = new bool[items.Count]; Solid = l.Motor.Obstacles; Gate = l.Gates[1]; }

        /// <summary>Numer drzwi EXIT na liście drzwi poziomu.</summary>
        public virtual int Exit => 0;
        public virtual Vec3d RespawnAt => new Vec3d(Items[Checkpoint].x, 1, Items[Checkpoint].z + 1.2);
        public void Update(double dt, Prey p)
        {
            if (over) return; Clock += dt; Always(dt, p);
            if (caught >= 0) { caught += dt; if (caught > CaughtTime) AfterCaught(); return; }
            if (Intro > 0) { Intro -= dt; if (Intro <= 0) Emit(Event.Go, 0, p.Body); } if (Intro <= 0) RunTime += dt;
            for (int i = 0; i < Got.Length; i++) if (!Got[i] && JsMath.Hypot(p.Body.X - Items[i].x, p.Body.Z - Items[i].z) < ItemRadius && Math.Abs(p.Body.Y - 1) < 1.5) Take(i, p);
            Danger = 99; if (Intro <= 0) Think(dt, p); foreach (var m in Mobs) if (m.Active) Danger = Math.Min(Danger, m.Near = JsMath.Hypot(p.Body.X - m.Bot.X, p.Body.Z - m.Bot.Z));
        }
        void Take(int i, Prey p)
        {
            Got[i] = true; Count++; var at = new Vec3d(Items[i].x, 1, Items[i].z); Emit(Event.Item, Count, at); if (Difficulty.Checkpoints) { Checkpoint = i; Emit(Event.Checkpoint, i, at); } Taken(i, p);
            if (!Open) return; Layout.Motor.Obstacles.Remove(Gate); Layout.Motor.Generation++; Emit(Event.Gate, 0, (Gate.Box.Min + Gate.Box.Max) * .5);
        }
        void AfterCaught()
        {
            bool can = Difficulty.Checkpoints && Checkpoint >= 0; if (can && Difficulty.Respawns is int max && RespawnsUsed >= max) { can = false; Emit(Event.OutOfRespawns, 0, default); }
            if (!can) { over = true; Emit(Event.Restart, 0, default); return; } RespawnsUsed++; Carried = true; caught = -1; foreach (var m in Mobs) if (m.Active) m.Reset(m.HomeX, m.HomeZ); Returned(); Emit(Event.Respawn, RespawnsUsed, RespawnAt);
        }
        protected void Catch(Mob m) { if (caught >= 0) return; caught = 0; Emit(Event.Caught, 0, m.Bot.At); }
        protected bool Touches(Mob m, Prey p, double reach, double tall = 1.5) => JsMath.Hypot(p.Body.X - m.Bot.X, p.Body.Z - m.Bot.Z) < reach && Math.Abs(p.Body.Y - (m.Bot.Y + 1)) < tall;
        protected Mob Wake(double x, double z, string mode = "patrol") { var m = new Mob(x, z) { Mode = mode }; Mobs.Add(m); Emit(Event.Wake, Mobs.Count - 1, new Vec3d(x, 1.5, z)); return m; }
        protected static (double x, double z) Farthest(IEnumerable<(double x, double z)> spots, Vec3d from) => spots.OrderByDescending(s => JsMath.Hypot(s.x - from.X, s.z - from.Z)).First();
        /// <summary>Zasięg głosu (core/hauntlogic.js): 6 m przy cichej mowie, 20 m przy krzyku.</summary>
        /// <summary>Słuch potworów na głos gracza (mutator Restless: 1,5).</summary>
        public double Ears = 1;
        protected bool HeardVoice(double level, double dist, double mul) => level > 0 && dist < (6 + 14 * Math.Min(1, level)) * mul * Ears;
        public void Leave() => over = true;
        protected virtual void Always(double dt, Prey p) { } protected virtual void Taken(int i, Prey p) { } protected virtual void Returned() { } protected abstract void Think(double dt, Prey p);
    }

    /// <summary>levels/hospital.js: pacjenci stoją, gdy świeci na nich latarka, a w ciemności podchodzą.</summary>
    public sealed class Hospital : Hunt
    {
        const int X0 = -11, Z1 = -52, W = 22, D = 57; const double Walk = 3.6 * Pace, PerCard = .3 * Pace, Lunge = 6; static readonly (int, int)[] Near8 = { (1, 0), (-1, 0), (0, 1), (0, -1), (1, 1), (-1, 1), (1, -1), (-1, -1) };
        static readonly (double, double)[] Cards = { (-6.5, -18), (6.5, -30), (-6.5, -42) }, Statues = { (0, -22), (-5, -16), (5, -33), (-5, -45) };
        readonly bool[] blocked = new bool[W * D]; readonly int[] dist = new int[W * D]; double pathT; public override int RewardFirst => 2200; protected override double ItemRadius => .9;
        public Hospital(LevelLayout l, Difficulty d, Func<double> random, Action<Event, int, Vec3d> emit, double intro) : base(l, d, random, emit, intro, Cards)
        {
            for (int i = 0; i < (Nightmare ? 4 : 3); i++) Mobs.Add(new Mob(Statues[i].Item1, Statues[i].Item2) { Mode = "still" });
            for (int j = 0; j < D; j++) for (int i = 0; i < W; i++) { double x = X0 + i + .5, z = Z1 + j + .5; blocked[j * W + i] = Solid.Any(o => o.Box.Max.Y > .5 && o.Box.Min.Y < 1.5 && x > o.Box.Min.X - .35 && x < o.Box.Max.X + .35 && z > o.Box.Min.Z - .35 && z < o.Box.Max.Z + .35); }
        }
        public override Vec3d RespawnAt => new Vec3d(0, 1, Items[Checkpoint].z - .5);
        protected override void Taken(int i, Prey p) { if (i > 1 || Easy) return; double z = Math.Min(3.5, p.Body.Z + 14); if (Math.Abs(z - p.Body.Z) < 8) z = Math.Max(Z1 + 6, p.Body.Z - 14); Wake(0, z, "still"); }
        static (int, int) Cell(double x, double z) => (Math.Max(0, Math.Min(W - 1, (int)Math.Floor(x - X0))), Math.Max(0, Math.Min(D - 1, (int)Math.Floor(z - Z1))));
        void Flood(double x, double z)
        {
            for (int k = 0; k < dist.Length; k++) dist[k] = -1; var (ci, cj) = Cell(x, z); int s = cj * W + ci; if (blocked[s]) for (int k = 0; k < 4; k++) { int i = ci + Near8[k].Item1, j = cj + Near8[k].Item2; if (i >= 0 && j >= 0 && i < W && j < D && !blocked[j * W + i]) { s = j * W + i; break; } }
            var q = new Queue<int>(); dist[s] = 0; q.Enqueue(s); while (q.Count > 0) { int c = q.Dequeue(); for (int k = 0; k < 4; k++) { int i = c % W + Near8[k].Item1, j = c / W + Near8[k].Item2, n = j * W + i; if (i < 0 || j < 0 || i >= W || j >= D || blocked[n] || dist[n] >= 0) continue; dist[n] = dist[c] + 1; q.Enqueue(n); } }
        }
        /// <summary>Czy latarka oświetla pacjenta: stożek patrzenia i brak ściany po drodze.</summary>
        public bool Lit(Mob m, Prey p)
        {
            var to = new Vec3d(m.Bot.X, 1.3, m.Bot.Z); var d = to - p.Eye; double len = d.Length; if (len > 30) return false; return Vec3d.Dot(p.Look, d) / Math.Max(1e-6, len) >= (Easy ? .82 : Nightmare ? .93 : .9) && Sight.Clear(Solid, p.Eye, to, Gate, 1.6);
        }
        protected override void Think(double dt, Prey p)
        {
            pathT -= dt; if (pathT <= 0) { pathT = .35; Flood(p.Body.X, p.Body.Z); } double speed = (Walk + PerCard * Count) * Difficulty.Speed; Seen = 0;
            foreach (var m in Mobs)
            {
                var b = m.Bot; double far = JsMath.Hypot(p.Body.X - b.X, p.Body.Z - b.Z); m.Moving = !Lit(m, p); if (!m.Moving) continue; Seen++; double tx = p.Body.X, tz = p.Body.Z;
                if (far > 3)
                {
                    var (ci, cj) = Cell(b.X, b.Z); int best = dist[cj * W + ci], bi = ci, bj = cj; if (best < 0) best = 9999;
                    foreach (var (a, c) in Near8) { int i = ci + a, j = cj + c; if (i < 0 || j < 0 || i >= W || j >= D || (a != 0 && c != 0 && (blocked[cj * W + i] || blocked[j * W + ci]))) continue; int n = dist[j * W + i]; if (n >= 0 && n < best) { best = n; bi = i; bj = j; } }
                    tx = X0 + bi + .5; tz = Z1 + bj + .5;
                }
                double dx = tx - b.X, dz = tz - b.Z, d = Math.Max(1e-4, JsMath.Hypot(dx, dz)), go = Math.Min(d, speed * (far < Lunge ? 1.35 : 1) * dt); b.X += dx / d * go; b.Z += dz / d * go; b.Dir = Math.Atan2(p.Body.X - b.X, p.Body.Z - b.Z);
                if (JsMath.Hypot(p.Body.X - b.X, p.Body.Z - b.Z) < CatchDist && p.Body.Y < 2.6) { Catch(m); return; }
            }
        }
    }

    /// <summary>Potwór, który patroluje, widzi, słyszy, węszy i goni (wspólna część cemetery, catacombs i furas).</summary>
    public abstract class Stalkers : Hunt
    {
        protected Stalkers(LevelLayout l, Difficulty d, Func<double> random, Action<Event, int, Vec3d> emit, double intro, IReadOnlyList<(double, double)> items) : base(l, d, random, emit, intro, items) { }
        protected abstract double See { get; } protected abstract double Hear { get; } protected virtual double SeeNightmare => 1.2; protected virtual double Cone => .35; protected virtual double LoseTime => 8; protected virtual double SmellSpread => 6; protected virtual double InvestigateTime => 10;
        protected abstract (double walk, double look, double chase) Speeds { get; } protected abstract double Boost { get; } protected virtual bool Jumps => true; protected virtual double Hunting => Nightmare ? .5 : Easy ? .1 : .35;
        protected abstract (double x, double z) Patrol(Mob m, Prey p); protected abstract (double x, double z) Unstick(Mob m);
        protected virtual (double x, double z) Route(Mob m, (double x, double z) goal, bool sees, double dt) => goal;
        protected virtual (double x, double z) Snap(double x, double z) => (x, z);
        /// <summary>Własne zachowanie (skok Furasa); true = klatka obsłużona.</summary>
        protected virtual bool Special(Mob m, Prey p, bool sees, double d, double mul, double dt) => false;
        protected virtual void Lose(Mob m) { m.Mode = "patrol"; m.Goal = null; m.Path.Clear(); }
        protected void Investigate(Mob m, double x, double z) { m.Mode = "investigate"; m.Goal = Snap(x, z); m.Investigate = 0; m.Path.Clear(); m.Repath = 0; }

        public bool Sees(Mob m, Vec3d p)
        {
            var b = m.Bot; double dx = p.X - b.X, dz = p.Z - b.Z, d = JsMath.Hypot(dx, dz); if (d > See * (Nightmare ? SeeNightmare : Easy ? .8 : 1)) return false;
            if (m.Mode != "chase" && d > 2 && (dx * Math.Sin(b.Dir) + dz * Math.Cos(b.Dir)) / d < Cone) return false; return Sight.Clear(Solid, new Vec3d(b.X, b.Y + 1.6, b.Z), p, Gate);
        }
        protected override void Think(double dt, Prey p)
        {
            double mul = Difficulty.Speed * Boost; int seen = 0; var (walk, look, chase) = Speeds; double ear = Nightmare ? 1.3 : 1;
            for (int k = 0; k < Mobs.Count; k++)
            {
                var m = Mobs[k]; if (!m.Active) continue; var b = m.Bot; double px = p.Body.X, pz = p.Body.Z, d = JsMath.Hypot(px - b.X, pz - b.Z); bool sees = Sees(m, p.Body); Watch(m, dt);
                if (Special(m, p, sees, d, mul, dt)) { seen++; if (Held) return; continue; }
                if (sees) { if (m.Mode != "chase") Emit(Event.Alert, k, new Vec3d(b.X, 1.5, b.Z)); m.Mode = "chase"; m.Lost = m.Smell = 0; m.Last = (px, pz); seen++; }
                else if (m.Mode == "chase")
                {
                    m.Lost += dt; m.Smell += dt; if (m.Smell < 4) { m.SmellR -= dt; if (m.SmellR <= 0) { m.SmellR = 1.2; m.Last = (px + (Random() - .5) * SmellSpread, pz + (Random() - .5) * SmellSpread); } } if (m.Lost > LoseTime) Lose(m);
                }
                else if ((p.Speed > 3.4 && d < Hear * ear) || HeardVoice(p.Voice, d, ear)) Investigate(m, px, pz);
                (double x, double z) to; double speed = walk;
                if (m.Mode == "chase") { speed = chase; to = Route(m, sees || m.Last == null ? (px, pz) : m.Last.Value, sees, dt); }
                else if (m.Mode == "investigate") { speed = look; m.Investigate += dt; var goal = m.Goal ?? (px, pz); to = Route(m, goal, false, dt); if (JsMath.Hypot(goal.x - b.X, goal.z - b.Z) < 1.5 || m.Investigate > InvestigateTime) Lose(m); }
                else { if (m.Goal == null || JsMath.Hypot(m.Goal.Value.x - b.X, m.Goal.Value.z - b.Z) < 1.4) m.Goal = Patrol(m, p); to = Route(m, m.Goal.Value, false, dt); }
                b.Step(dt, to.x, to.z, p.Body.Y - .35, speed * mul, Jumps && m.Mode == "chase", m.Mode == "patrol", Solid, Random); if (Touches(m, p, CatchDist)) { Catch(m); return; }
            }
            Seen = seen;
        }
        /// <summary>Co 2,5 s sprawdza, czy potwór w ogóle się przesunął; po drugim zaklinowaniu wraca na najbliższy punkt trasy.</summary>
        void Watch(Mob m, double dt)
        {
            var b = m.Bot; if (b.Listening || (m.Mode != "patrol" && m.Mode != "investigate" && m.Mode != "chase")) { m.WatchT = 0; m.WatchX = b.X; m.WatchZ = b.Z; return; } m.WatchT += dt; if (m.WatchT < 2.5) return;
            bool moved = JsMath.Hypot(b.X - m.WatchX, b.Z - m.WatchZ) >= .5; m.WatchT = 0; m.WatchX = b.X; m.WatchZ = b.Z; if (moved) { m.Stuck = 0; return; } if (m.Mode == "chase") { b.Side = Random() < .5 ? -1 : 1; b.SideT = 1.2; return; }
            if (++m.Stuck >= 2) { var (x, z) = Unstick(m); b.Place(x, z); m.Stuck = 0; } b.Side = 0; Lose(m);
        }
    }

    /// <summary>levels/cemetery.js: Grabarze z latarniami patrolują alejki.</summary>
    public sealed class Cemetery : Stalkers
    {
        static readonly double[] AislesX = { -21, 0, 21 }, AislesZ = { -4, -12, -20, -28, -36, -44, -52 }; static readonly (double, double)[] Relics = { (-13, -12), (14, -20), (-12, -36), (13, -44), (-14, -52) }, Starts = { (-14, -26), (14, -50) }, Wakes = { (-21, -4), (21, -4), (-21, -52), (21, -52), (0, -28) };
        public override int RewardFirst => 2400; protected override double See => 16; protected override double SeeNightmare => 1.25; protected override double Hear => 9; protected override (double, double, double) Speeds => (2.6 * Pace, 3.4 * Pace, 5 * Pace); protected override double Boost => 1 + .07 * Count;
        public Cemetery(LevelLayout l, Difficulty d, Func<double> random, Action<Event, int, Vec3d> emit, double intro) : base(l, d, random, emit, intro, Relics) { for (int i = 0; i < (Nightmare ? 2 : 1); i++) { var m = new Mob(Starts[i].Item1, Starts[i].Item2); m.Bot.Listens = true; Mobs.Add(m); } }
        protected override void Taken(int i, Prey p) { if (Count != 3 || Easy) return; var (x, z) = Farthest(Wakes, p.Body); Wake(x, z).Bot.Listens = true; }
        static double Nearest(double v, double[] list) => list.OrderBy(a => Math.Abs(a - v)).First();
        protected override (double, double) Unstick(Mob m) => (Nearest(m.Bot.X, AislesX), Nearest(m.Bot.Z, AislesZ));
        protected override (double, double) Patrol(Mob m, Prey p)
        {
            var (ax, az) = ((double, double))Unstick(m); var o = new[] { (x: ax + 21, z: az), (x: ax - 21, z: az), (x: ax, z: az + 8), (x: ax, z: az - 8) }.Where(q => AislesX.Contains(q.x) && AislesZ.Contains(q.z)).ToArray(); var pick = o[(int)(Random() * o.Length)];
            return Random() < Hunting ? o.OrderBy(q => JsMath.Hypot(q.x - p.Body.X, q.z - p.Body.Z)).First() : pick;
        }
    }

    /// <summary>levels/catacombs.js: Strażnik bez lampy słyszy bieg, kości na posadzce i krzyk czaszki.</summary>
    public sealed class Catacombs : Stalkers
    {
        const int N = 8; public static readonly GridMaze Maze = new GridMaze(N, 5.5, 8888, 9); static readonly List<(int i, int j)> Keys = Maze.PickDeadEnds(4, (0, 0), new[] { (0, 0), (N - 1, N - 1) }, 4); public static readonly IReadOnlyList<(double x, double z)> Bones = PickBones(); readonly double[] crunched = new double[Bones.Count];
        static readonly (int, int)[] Starts = { (N - 3, N - 3), (N - 2, 1), (2, N - 3) }, Wakes = { (N - 2, N - 2), (N - 2, 1), (2, N - 3), (N - 3, N - 3), (3, 3) };
        public override int RewardFirst => 3000; protected override double See => 14; protected override double Hear => 10; protected override double SmellSpread => 8; protected override double InvestigateTime => 40; protected override (double, double, double) Speeds => (2.2 * Pace, 3.3 * Pace, 4.8 * Pace); protected override double Boost => 1 + .08 * Count; protected override bool Jumps => false;
        public Catacombs(LevelLayout l, Difficulty d, Func<double> random, Action<Event, int, Vec3d> emit, double intro) : base(l, d, random, emit, intro, Keys.Select(Maze.Center).ToArray()) { for (int i = 0; i < (Nightmare ? 2 : 1); i++) { var (x, z) = Maze.Center(Starts[i]); var m = new Mob(x, z); m.Bot.Listens = true; Mobs.Add(m); } }
        static List<(double, double)> PickBones()
        {
            var r = new Rng(4141); var o = new List<(double, double)>(); for (int j = 0; j < N; j++) for (int i = 0; i < N; i++) { if (i + j < 2 || (i == N - 1 && j == N - 1) || Keys.Contains((i, j)) || r.Next() >= .34) continue; var (x, z) = Maze.Center((i, j)); x += (r.Next() - .5) * 1.2; o.Add((x, z + (r.Next() - .5) * 1.2)); } return o;
        }
        void Noise(double x, double z, double range) { foreach (var m in Mobs) if (m.Mode != "chase" && JsMath.Hypot(x - m.Bot.X, z - m.Bot.Z) < range * (Nightmare ? 1.25 : 1)) Investigate(m, x, z); }
        protected override void Taken(int i, Prey p) { Noise(Items[i].x, Items[i].z, 40); if (Count != 3 || Easy || Mobs.Count >= (Nightmare ? 3 : 2)) return; var (x, z) = Farthest(Wakes.Select(Maze.Center), p.Body); Wake(x, z).Bot.Listens = true; }
        protected override void Think(double dt, Prey p)
        {
            for (int i = 0; i < Bones.Count; i++) { if (crunched[i] > 0) { crunched[i] -= dt; continue; } var (x, z) = Bones[i]; if (p.Speed <= .4 || p.Body.Y >= 1.6 || JsMath.Hypot(p.Body.X - x, p.Body.Z - z) >= .75) continue; crunched[i] = 3; Emit(Event.Noise, i, new Vec3d(x, .2, z)); Noise(x, z, 22); } base.Think(dt, p);
        }
        protected override (double, double) Snap(double x, double z) => Maze.Center(Maze.CellOf(x, z)); protected override (double, double) Unstick(Mob m) => Snap(m.Bot.X, m.Bot.Z);
        protected override (double, double) Patrol(Mob m, Prey p) { int At(int v) => Math.Max(0, Math.Min(N - 1, v + (int)(Random() * 5) - 2)); var c = Maze.CellOf(p.Body.X, p.Body.Z); return Maze.Center(Random() < Hunting ? (At(c.i), At(c.j)) : ((int)(Random() * N), (int)(Random() * N))); }
        protected override (double x, double z) Route(Mob m, (double x, double z) goal, bool sees, double dt) => Waypoint(Maze, m, goal, dt);
        /// <summary>Następny środek komórki na trasie; w komórce celu prosto do niego.</summary>
        internal static (double x, double z) Waypoint(GridMaze g, Mob m, (double x, double z) goal, double dt)
        {
            var b = m.Bot; var cur = g.CellOf(b.X, b.Z); var to = g.CellOf(goal.x, goal.z); if (cur == to) return goal; m.Repath -= dt; if (m.Repath <= 0 || m.Path.Count == 0) { m.Path = g.Path(cur, to); m.Repath = .4; }
            while (m.Path.Count > 0) { var c = g.Center(m.Path[0]); if (JsMath.Hypot(c.x - b.X, c.z - b.Z) >= .9) return c; m.Path.RemoveAt(0); } return goal;
        }
    }

    /// <summary>levels/nursery.js: Lalka stoi, dopóki gra pozytywka; poniżej 30% skrada się, w ciszy biegnie.</summary>
    public sealed class Nursery : Hunt
    {
        const int N = 7; public static readonly GridMaze Maze = new GridMaze(N, 6.5, 6060, 7); static readonly (int, int)[] Cells = { (2, 1), (5, 2), (1, 4), (4, 5), (6, 3) }, Starts = { (3, 3), (5, 1), (1, 5) };
        public static readonly IReadOnlyList<(double x, double z)> Stations = Cells.Select(Maze.Center).Select(c => (c.x + 1.7, c.z + 1.7)).ToArray(); public const double CreepBelow = .3; readonly double[] rest = new double[Cells.Length]; bool silent;
        public double Full { get; } public double Music { get; private set; } readonly double cool; public override int RewardFirst => 3200; protected override double CatchDist => .95; public bool Ready(int station) => rest[station] <= 0;
        public Nursery(LevelLayout l, Difficulty d, Func<double> random, Action<Event, int, Vec3d> emit, double intro) : base(l, d, random, emit, intro, Maze.PickDeadEnds(4, (0, 0), new[] { (0, 0), (N - 1, N - 1) }, 4).Select(Maze.Center).ToArray()) { Music = Full = Easy ? 60 : Nightmare ? 28 : 38; cool = Easy ? 14 : Nightmare ? 32 : 26; for (int i = 0; i < (Nightmare ? 2 : 1); i++) { var (x, z) = Maze.Center(Starts[i]); Mobs.Add(new Mob(x, z) { Mode = "asleep" }); } }
        protected override void Taken(int i, Prey p) { Music = Math.Max(0, Music - Full * .2); if (Easy || Mobs.Count >= (Nightmare ? (Count >= 3 ? 3 : 2) : Count >= 2 ? 2 : 1)) return; var (x, z) = Maze.Center(Starts[Mobs.Count]); Wake(x, z, "asleep"); }
        protected override void Returned() { Music = Full; silent = false; foreach (var m in Mobs) m.Mode = "asleep"; }
        protected override void Think(double dt, Prey p)
        {
            for (int i = 0; i < rest.Length; i++) { rest[i] = Math.Max(0, rest[i] - dt); if (rest[i] > 0 || JsMath.Hypot(p.Body.X - Stations[i].x, p.Body.Z - Stations[i].z) >= 1.2 || Math.Abs(p.Body.Y - 1) >= 1.5) continue; rest[i] = cool; Music = Full; Emit(Event.WindUp, i, new Vec3d(Stations[i].x, 1.2, Stations[i].z)); }
            Music = Math.Max(0, Music - dt); if (Music <= 0 != silent) { silent = !silent; Emit(silent ? Event.Silence : Event.Frozen, 0, p.Body); } Seen = 0;
            foreach (var m in Mobs)
            {
                var b = m.Bot; m.Mode = Music / Full > CreepBelow ? "asleep" : Music > 0 ? "creep" : "chase"; if (m.Moving = m.Mode != "asleep") Seen++; else { b.Dir = Math.Atan2(p.Body.X - b.X, p.Body.Z - b.Z); continue; }
                var (x, z) = Catacombs.Waypoint(Maze, m, (p.Body.X, p.Body.Z), dt); b.Step(dt, x, z, p.Body.Y - .35, (m.Mode == "chase" ? 5 : 1.6) * Pace * Difficulty.Speed, false, false, Solid, Random); if (Touches(m, p, CatchDist)) { Catch(m); return; }
            }
        }
    }

    /// <summary>levels/furas.js: Furas patroluje po grafie przejść, a z bliska przykuca i skacze; po komplecie ryb wpada w szał.</summary>
    public sealed class FurDen : Stalkers
    {
        static readonly (double, double)[] Fish = { (-15, -8), (15, -26), (16, -43), (-14, -58) }; public static readonly (double x, double z)[] Nodes = { (0, -8), (0, -16), (-10, -25), (10, -25), (-17, -34), (17, -34), (-10, -42), (10, -42), (0, -50), (0, -54), (-12, -57), (12, -57) };
        public static readonly (int a, int b)[] Links = { (0, 1), (1, 2), (1, 3), (2, 4), (3, 5), (4, 6), (5, 7), (6, 8), (7, 8), (8, 9), (9, 10), (9, 11) }; static readonly int[][] Next = Enumerable.Range(0, Nodes.Length).Select(n => Links.Where(l => l.a == n || l.b == n).Select(l => l.a == n ? l.b : l.a).ToArray()).ToArray(); static readonly int[] Starts = { 6, 11 };
        const double Telegraph = .7, PounceTime = .55, Recover = 1, PounceRest = 3.5, PounceRange = 7.5 * Pace, PounceMin = 2.2;
        public override int RewardFirst => 3000; protected override double See => 18; protected override double Hear => 10; protected override double Cone => .3; protected override double LoseTime => 9; protected override double CatchDist => 1.1; protected override double Hunting => Nightmare ? .55 : Easy ? .1 : .4;
        protected override (double, double, double) Speeds => (2.6 * Pace, 3.7 * Pace, 5.4 * Pace); protected override double Boost => Open ? 1.3 : 1 + .07 * Count; double Mul => Difficulty.Speed * Boost;
        public FurDen(LevelLayout l, Difficulty d, Func<double> random, Action<Event, int, Vec3d> emit, double intro) : base(l, d, random, emit, intro, Fish) { for (int i = 0; i < (Nightmare ? 2 : 1); i++) Mobs.Add(Set(new Mob(Nodes[Starts[i]].x, Nodes[Starts[i]].z), Starts[i], 2.5)); }
        static Mob Set(Mob m, int node, double rest) { m.Bot.Listens = true; m.Node = node; m.Cool = rest; return m; }
        protected override void Returned() { foreach (var m in Mobs) { m.Cool = 3; m.Node = Nearest(m.HomeX, m.HomeZ, false); } }
        protected override void Taken(int i, Prey p)
        {
            foreach (var m in Mobs) if (m.Mode == "patrol" || m.Mode == "investigate") Investigate(m, Items[i].x, Items[i].z);
            int need = Nightmare ? (Count >= 3 ? 3 : 2) : Easy ? 1 : Count >= 2 ? 2 : 1; if (Mobs.Count < need) { var (x, z) = Farthest(Nodes, p.Body); Set(Wake(x, z), Nearest(x, z, false), 4); }
            if (Open) foreach (var m in Mobs) if (m.Mode != "telegraph" && m.Mode != "pounce") { m.Mode = "chase"; m.Lost = 0; m.Last = (p.Body.X, p.Body.Z); }
        }
        public bool Clear(double x0, double z0, double x1, double z1) => Sight.Clear(Solid, new Vec3d(x0, .9, z0), new Vec3d(x1, .9, z1));
        int Nearest(double x, double z, bool clear) { var by = Enumerable.Range(0, Nodes.Length).OrderBy(i => JsMath.Hypot(Nodes[i].x - x, Nodes[i].z - z)).ToArray(); if (clear) foreach (int i in by) if (Clear(x, z, Nodes[i].x, Nodes[i].z)) return i; return by[0]; }
        protected override void Lose(Mob m) { base.Lose(m); m.Before = -1; m.Node = Nearest(m.Bot.X, m.Bot.Z, true); }
        protected override (double, double) Unstick(Mob m) => Nodes[Nearest(m.Bot.X, m.Bot.Z, false)];
        protected override (double, double) Patrol(Mob m, Prey p)
        {
            var all = Next[m.Node]; var pool = all.Where(n => n != m.Before).ToArray(); if (pool.Length == 0) pool = all; int pick = pool[(int)(Random() * pool.Length)]; if (Random() < Hunting) pick = all.OrderBy(n => JsMath.Hypot(Nodes[n].x - p.Body.X, Nodes[n].z - p.Body.Z)).First(); m.Before = m.Node; m.Node = pick; return Nodes[pick];
        }
        /// <summary>Prosto, gdy nic nie zasłania; inaczej do najdalszego widocznego węzła na drodze przez przejścia.</summary>
        protected override (double x, double z) Route(Mob m, (double x, double z) goal, bool sees, double dt)
        {
            double x = m.Bot.X, z = m.Bot.Z; if (sees || m.Mode == "patrol" || Clear(x, z, goal.x, goal.z)) return goal; int a = Nearest(x, z, true), b = Nearest(goal.x, goal.z, true); var prev = Enumerable.Repeat(-2, Nodes.Length).ToArray(); prev[b] = -1; var q = new Queue<int>(); q.Enqueue(b);
            while (q.Count > 0) { int u = q.Dequeue(); foreach (int v in Next[u]) if (prev[v] == -2) { prev[v] = u; q.Enqueue(v); } } int pick = a; for (int u = prev[a]; u >= 0; u = prev[u]) if (Clear(x, z, Nodes[u].x, Nodes[u].z)) pick = u; else break; return Nodes[pick];
        }
        protected override bool Special(Mob m, Prey p, bool sees, double d, double mul, double dt)
        {
            var b = m.Bot; double px = p.Body.X, pz = p.Body.Z; m.Cool = Math.Max(0, m.Cool - dt); var at = new Vec3d(b.X, 1.4, b.Z); int k = Mobs.IndexOf(m);
            switch (m.Mode)
            {
                case "telegraph": m.T += dt; m.Crouch = Math.Min(1, m.T / .25); b.Dir += Bot.Wrap(Math.Atan2(px - b.X, pz - b.Z) - b.Dir) * Math.Min(1, dt * 9); if (m.T >= Telegraph * Difficulty.Grace) { m.Mode = "pounce"; m.T = 0; m.Leap = new Vec3d(Math.Sin(b.Dir), 0, Math.Cos(b.Dir)); Emit(Event.Pounce, k, at); } break;
                case "pounce": m.T += dt; m.Crouch = 0; b.Step(dt, b.X + m.Leap.X * 10, b.Z + m.Leap.Z * 10, p.Body.Y - .35, 11.5 * Pace * mul, true, false, Solid, Random); if (Touches(m, p, 1.6, 1.6)) { Catch(m); return true; } if (m.T >= PounceTime) { m.Mode = "recover"; m.T = 0; m.Cool = PounceRest; } return true;
                case "recover": m.T += dt; b.Step(dt, px, pz, p.Body.Y - .35, Speeds.Item3 * .4 * mul, true, false, Solid, Random); if (m.T >= Recover) { m.Mode = "chase"; m.Lost = m.Smell = 0; m.Last = (px, pz); } break;
                default: if (m.Mode != "chase" || !sees || m.Cool > 0 || d >= PounceRange || d <= PounceMin) return false; m.Mode = "telegraph"; m.T = 0; Emit(Event.Telegraph, k, at); return true;
            }
            if (Touches(m, p, CatchDist, 1.6)) Catch(m); return true;
        }
    }

    /// <summary>levels/krampus.js: Krampus chodzi po grafie hali, idzie na dźwięk, a gdy jego dzwonki milkną, stoi i nasłuchuje.</summary>
    public sealed class Krampus : Hunt
    {
        static readonly (double, double)[] Gifts = { (-29, -15.5), (-18, 16), (1.5, 16.5), (18, -16), (30, 15) }, Points = { (-30, -9), (-18, 9), (0, 7), (18, -9), (30, 9) };
        const double Breath = 3.2, HearRun = 10, RunSpeed = 3.8 * Pace, GiftNoise = 30, LoseTime = 6, BellRange = 24;
        public readonly List<(double x, double z)> Nodes = new List<(double x, double z)>(); public readonly List<int>[] Next; public override int RewardFirst => 3200; protected override double CatchDist => 1.15; public override int Exit => 1; double Mul => Easy ? .8 : Nightmare ? 1.25 : 1;
        public Krampus(LevelLayout l, Difficulty d, Func<double> random, Action<Event, int, Vec3d> emit, double intro) : base(l, d, random, emit, intro, Gifts)
        {
            bool Free(double x, double z, double r) => !Solid.Any(o => o != Gate && o.Box.Min.Y < 1.7 && o.Box.Max.Y > .35 && x > o.Box.Min.X - r && x < o.Box.Max.X + r && z > o.Box.Min.Z - r && z < o.Box.Max.Z + r); for (int x = -34; x <= 34; x += 4) for (int z = -16; z <= 16; z += 4) if (Free(x, z, .5)) Nodes.Add((x, z));
            Next = Nodes.Select(_ => new List<int>()).ToArray(); for (int a = 0; a < Nodes.Count; a++) foreach (var (dx, dz) in new[] { (4, 0), (0, 4) }) { var (x, z) = Nodes[a]; int b = Nodes.IndexOf((x + dx, z + dz)); if (b < 0 || !Enumerable.Range(0, 17).All(i => Free(x + dx * i / 16.0, z + dz * i / 16.0, .4))) continue; Next[a].Add(b); Next[b].Add(a); }
            var home = Nodes[Far(l.Spawn.X, l.Spawn.Z)]; Mobs.Add(new Mob(home.x, home.z));
        }
        public int Near(double x, double z) => Enumerable.Range(0, Nodes.Count).OrderBy(i => JsMath.Hypot(Nodes[i].x - x, Nodes[i].z - z)).First();
        public int Far(double x, double z, int skip = -1) => Enumerable.Range(0, Nodes.Count).Where(i => i != skip).OrderByDescending(i => JsMath.Hypot(Nodes[i].x - x, Nodes[i].z - z)).First();
        public List<int> Path(int from, int to)
        {
            var prev = Enumerable.Repeat(-1, Nodes.Count).ToArray(); prev[from] = from; var q = new Queue<int>(); q.Enqueue(from); while (q.Count > 0 && prev[to] < 0) { int c = q.Dequeue(); foreach (int n in Next[c]) if (prev[n] < 0) { prev[n] = c; q.Enqueue(n); } } var r = new List<int>(); if (prev[to] < 0) return r; for (int c = to; ; c = prev[c]) { r.Insert(0, c); if (c == from) return r; }
        }
        /// <summary>Głośność dzwonków: rośnie z bliskością, a gdy Krampus stoi, milkną.</summary>
        public static double Bells(Mob m) => !m.Moving || m.Near >= BellRange ? 0 : 1 - m.Near / BellRange;
        public override Vec3d RespawnAt => new Vec3d(Points[Checkpoint].Item1, 1, Points[Checkpoint].Item2);
        protected override void Returned() { int first = -1; foreach (var m in Mobs) { int n = Far(RespawnAt.X, RespawnAt.Z, first); first = n; m.Bot.Place(Nodes[n].x, Nodes[n].z); m.Wait = 3; m.Hunting = 0; m.Moving = false; } }
        protected override void Taken(int i, Prey p)
        {
            foreach (var m in Mobs) if (m.Mode != "chase" && JsMath.Hypot(Items[i].x - m.Bot.X, Items[i].z - m.Bot.Z) < GiftNoise * Mul) Search(m, Near(Items[i].x, Items[i].z)); if (Count != 3 || !Nightmare || Mobs.Count > 1) return; var (x, z) = Nodes[Far(p.Body.X, p.Body.Z)]; Wake(x, z);
        }
        void Search(Mob m, int node) { m.Mode = "investigate"; m.Node = node; m.Wait = 0; Plan(m, node); }
        void Plan(Mob m, int goal)
        {
            var b = m.Bot; var r = Path(Near(b.X, b.Z), goal); if (r.Count > 1) { var (ax, az) = Nodes[r[0]]; var (bx, bz) = Nodes[r[1]]; if (JsMath.Hypot(b.X - bx, b.Z - bz) < JsMath.Hypot(ax - bx, az - bz) || JsMath.Hypot(b.X - ax, b.Z - az) < .05) r.RemoveAt(0); } m.Path = r.Select(n => (n, 0)).ToList();
        }
        void Walk(Mob m, double step)
        {
            var b = m.Bot; var (x, z) = Nodes[m.Path[0].i]; double dx = x - b.X, dz = z - b.Z, d = JsMath.Hypot(dx, dz); m.Moving = true; if (d <= step) { b.X = x; b.Z = z; m.Path.RemoveAt(0); return; } b.X += dx / d * step; b.Z += dz / d * step; if (d > .05) b.Dir = Math.Atan2(dx, dz);
        }
        protected override void Think(double dt, Prey p)
        {
            Seen = 0; int here = Near(p.Body.X, p.Body.Z); double speed = Pace * (Easy ? .8 : Nightmare ? 1.2 : 1); for (int k = 0; k < Mobs.Count; k++)
            {
                var m = Mobs[k]; var b = m.Bot; double d = JsMath.Hypot(p.Body.X - b.X, p.Body.Z - b.Z); bool breath = d < Breath * Mul, noise = HeardVoice(p.Voice, d, Nightmare ? 1.3 : 1) || (p.Speed > RunSpeed && d < HearRun * Mul);
                if (breath) { if (m.Mode != "chase") { m.Mode = "chase"; m.Repath = m.Wait = 0; Emit(Event.Alert, k, new Vec3d(b.X, 1.8, b.Z)); } m.Lost = 0; }
                else if (noise) { if (m.Mode == "chase") m.Lost = 0; else if (m.Mode != "investigate" || m.Node != here) Search(m, here); }
                else if (m.Mode == "chase" && (m.Lost += dt) > LoseTime) { m.Mode = "patrol"; m.Hunting = 14; m.Wait = 1.5; m.Path.Clear(); Emit(Event.Lost, k, b.At); }
                if (m.Mode == "chase")
                {
                    // Oryginał przy graczu obok węzła zawracał do węzła co 0,35 s i mógł go nigdy nie dosięgnąć; tu z tego samego węzła idzie prosto na gracza.
                    Seen++; m.Repath -= dt; if (m.Repath <= 0) { m.Repath = .35; if (Near(b.X, b.Z) == here) m.Path.Clear(); else Plan(m, here); } if (m.Path.Count > 0) Walk(m, 3.6 * speed * dt); else { m.Moving = true; b.Step(dt, p.Body.X, p.Body.Z, p.Body.Y - .35, 3.6 * speed, false, false, Solid, Random); }
                }
                else if (m.Path.Count > 0) Walk(m, (m.Mode == "investigate" ? 2.7 : 1.8) * speed * dt);
                else if (m.Wait > 0) { m.Moving = false; m.Wait -= dt; b.Dir += Math.Sin(Clock * 2) * dt * .8; }
                else if (m.Mode == "investigate") { m.Moving = false; m.Mode = "patrol"; m.Hunting = 10; m.Wait = 2.2; }
                else { m.Moving = false; int go; if (m.Hunting > 0) { var by = Next[here].Append(here).ToArray(); go = by[(int)(Random() * by.Length)]; } else go = (int)(Random() * Nodes.Count); m.Hunting = Math.Max(0, m.Hunting - 5); m.Wait = 1.2 + Random() * 2.5; Plan(m, go); }
                if (Touches(m, p, CatchDist, 1.6)) { Catch(m); return; }
            }
        }
    }
}
