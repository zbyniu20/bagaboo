using System;
using System.Collections.Generic;
using System.Linq;
using BagaBoo.Core.Player;

namespace BagaBoo.Core.World
{
    /// <summary>
    /// Wygląd i kolizje The Maze dla dowolnego ziarna. Pokoje startowy i końcowy pochodzą z wypalonego poziomu, a korytarze powstają przy wejściu:
    /// ściany z cokołem, posadzka, lampy z cieniami i światłem odbitym, strzałki, znaki X i krew (levels/maze.js: buildHintsAndLights, buildDecor, buildCage, buildHole).
    /// </summary>
    public sealed class MazeBuild
    {
        /// <summary>Numery ruchomych części w Layout.Movers: drzwi klatki i klapa w podłodze.</summary>
        public const int CageDoor = 0, Hatch = 1; public const double LampY = 4.7, Edge = 50.3;
        public static readonly Vec3d CageAt = new Vec3d(-1.6, 0, 52.6), HatchAt = new Vec3d(-1.6, 0, -55.8);
        const int Stone = 1, WetFloor = 130, Metal = 5, Wood = 4; const double CageHalf = .7, CageTop = 2.4, Ambient = .92;
        struct Lamp { public double X, Z; public Vec3d Color; }
        readonly Maze maze; readonly List<Lamp> lamps = new List<Lamp>(); readonly Vec3d[] bounce = new Vec3d[Maze.N * Maze.N]; readonly MeshSink sink = new MeshSink(14);

        public static void Apply(LevelLayout layout, LevelGeometry geometry, Maze maze, IReadOnlyList<int> path) => new MazeBuild(maze).Run(layout, geometry, path);
        MazeBuild(Maze m) { maze = m; }

        void Run(LevelLayout layout, LevelGeometry g, IReadOnlyList<int> path)
        {
            var junctions = Enumerable.Range(1, path.Count - 2).Where(k => path[k] < Maze.N * Maze.N && maze.Neighbors(path[k]).Count() >= 3).ToList();
            AddLamp(2, 57, 1, .29, .09, 22); AddLamp(2, -55, .12, 1, .28, 30); int step = Math.Max(1, junctions.Count / 7); for (int q = 0; q < junctions.Count && lamps.Count < 9; q += step) { var c = Maze.Center(path[junctions[q]]); AddLamp(c.x, c.z, 1, .43, .16, 28); }
            Bounce(); sink.Light = Light;

            // Kolizje: nowe ściany zamiast tych z wypalonego układu; podłoga, sufit, klatka i wyposażenie pokoi zostają
            var o = layout.Motor.Obstacles; o.RemoveAll(q => (q.Box.Min.Y == 0 && q.Box.Max.Y == Maze.WallHeight) || (q.Box.Min.Y >= -.5 && Math.Max(Math.Abs(q.Box.Min.Z), Math.Abs(q.Box.Max.Z)) < 50)); var walls = maze.WallBoxes(); foreach (var b in walls) o.Add(new Obstacle(b, 1, "stone")); layout.Motor.Generation++;

            var old = g.Chunks.ToArray(); g.Chunks.Clear(); foreach (var c in old) KeepRooms(c); KeepRoomSigns(g);
            foreach (var b in walls) if (Math.Abs((b.Min.Z + b.Max.Z) / 2) <= 50.01) Wall(b); Floor(); foreach (var l in lamps.Skip(2)) LampModel(l); Hints(path, junctions); Blood();
            layout.Movers.Clear(); Cage(); layout.Movers.Add(new LevelLayout.Mover { Name = "cage door", Pivot = new Vec3d(CageAt.X + CageHalf, 0, CageAt.Z - CageHalf) }); HatchLid(); layout.Movers.Add(new LevelLayout.Mover { Name = "hatch", Pivot = new Vec3d(HatchAt.X - 1, .03, HatchAt.Z) });
            layout.Halos.RemoveAll(h => Math.Abs(h.At.Z) < 50); foreach (var l in lamps.Skip(2)) layout.Halos.Add(new LevelLayout.Halo { At = new Vec3d(l.X, 4.95, l.Z), Color = new[] { l.Color.X * .011, l.Color.Y * .011, l.Color.Z * .011 }, Radius = .75 });
            g.Chunks.AddRange(sink.Chunks());
        }
        void AddLamp(double x, double z, double r, double g, double b, double power) => lamps.Add(new Lamp { X = x, Z = z, Color = new Vec3d(r, g, b) * (power * 1.9) });

        // ---------- ŚWIATŁO ----------
        /// <summary>Czy odcinek w poziomie nie przecina ściany labiryntu (lampy wiszą niżej niż szczyty ścian).</summary>
        public static bool Sees(Maze m, double x0, double z0, double x1, double z1)
        {
            const double C = Maze.Cell, H = Maze.Half; double dx = x1 - x0, dz = z1 - z0;
            for (int k = (int)Math.Ceiling((Math.Min(x0, x1) + H) / C); k <= (int)Math.Floor((Math.Max(x0, x1) + H) / C); k++) { if (k < 0 || k > Maze.N || dx == 0) continue; int j = (int)Math.Floor((z0 + (k * C - H - x0) / dx * dz + H) / C); if (j >= 0 && j < Maze.N && m.Vertical[j, k]) return false; }
            for (int k = (int)Math.Ceiling((Math.Min(z0, z1) + H) / C); k <= (int)Math.Floor((Math.Max(z0, z1) + H) / C); k++) { if (k < 0 || k > Maze.N || dz == 0) continue; int i = (int)Math.Floor((x0 + (k * C - H - z0) / dz * dx + H) / C); if (i < 0 || i >= Maze.N || m.Horizontal[k, i]) return false; }
            return true;
        }
        Vec3d Direct(Vec3d p, Vec3d n)
        {
            var sum = new Vec3d(0, 0, 0);
            foreach (var l in lamps)
            {
                double dx = l.X - p.X, dy = LampY - p.Y, dz = l.Z - p.Z, d2 = dx * dx + dy * dy + dz * dz; if (d2 > 14 * 14) continue; double d = Math.Sqrt(d2), cos = (dx * n.X + dy * n.Y + dz * n.Z) / d; if (cos <= 0) continue;
                double seen = 0; for (int i = 0; i < 4; i++) if (Sees(maze, p.X + n.X * .02, p.Z + n.Z * .02, l.X + (i < 2 ? -.35 : .35), l.Z + (i % 2 == 0 ? -.35 : .35))) seen += .25; if (seen == 0) continue;
                double fade = d / 14; fade = 1 - fade * fade * fade * fade; sum += l.Color * (seen * cos * fade * fade / Math.Max(1, d2) / Math.PI);
            }
            return sum;
        }
        /// <summary>Światło odbite: każda komórka dostaje swoje średnie światło bezpośrednie, a potem kilka razy oddaje część sąsiadom przez otwarte przejścia.</summary>
        void Bounce()
        {
            for (int k = 0; k < bounce.Length; k++) { var c = Maze.Center(k); bounce[k] = Direct(new Vec3d(c.x, 0, c.z), new Vec3d(0, 1, 0)) * .5; }
            var next = new Vec3d[bounce.Length]; for (int pass = 0; pass < 5; pass++) { for (int k = 0; k < next.Length; k++) { var s = bounce[k]; foreach (int m in maze.Neighbors(k)) if (m < next.Length) s += bounce[m] * .16; next[k] = s * .86; } Array.Copy(next, bounce, next.Length); }
        }
        Vec3d Light(Vec3d p, Vec3d n)
        {
            int k = Maze.NodeAt(p.X + n.X * .4, p.Z + n.Z * .4); var glow = new Vec3d(0, 0, 0); double ao = 1;
            if (k < Maze.N * Maze.N)
            {
                var c = Maze.Center(k); int i = k % Maze.N, j = k / Maze.N; double u = (p.X - c.x) / Maze.Cell, v = (p.Z - c.z) / Maze.Cell; glow = bounce[k];
                void Side(double t, bool wall, int next, double gap) { if (wall) { if (gap > .001) ao *= .52 + .48 * Smooth(gap / 1.1); } else if (t > 0 && next >= 0) glow += (bounce[next] - bounce[k]) * t; }
                double inner = Maze.Cell / 2 - .3, ax = p.X - c.x, az = p.Z - c.z;
                Side(-u, maze.Vertical[j, i], i > 0 ? k - 1 : -1, n.X > .5 ? 0 : ax + inner); Side(u, maze.Vertical[j, i + 1], i < Maze.N - 1 ? k + 1 : -1, n.X < -.5 ? 0 : inner - ax); Side(-v, maze.Horizontal[j, i], j > 0 ? k - Maze.N : -1, n.Z > .5 ? 0 : az + inner); Side(v, maze.Horizontal[j + 1, i], j < Maze.N - 1 ? k + Maze.N : -1, n.Z < -.5 ? 0 : inner - az);
            }
            if (n.Y < .5) ao *= .5 + .5 * Smooth(p.Y / 1.3); double high = Math.Max(.35, 1 - p.Y / 26); return new Vec3d(Ambient * .97, Ambient * .95, Ambient * 1.12) * (ao * high * (n.Y > .5 ? 1.12 : 1)) + (Direct(p, n) + glow * (.55 * ao)) * 1.0;
        }
        static double Smooth(double t) { t = Math.Max(0, Math.Min(1, t)); return t * t * (3 - 2 * t); }

        // ---------- BUDOWA ----------
        static double Noise(double x, double y, double z) { double h = Math.Sin(x * 12.9898 + y * 78.233 + z * 37.719) * 43758.5453; return h - Math.Floor(h); }
        static double Cloud(Vec3d p, double s) { double x = p.X * s, y = p.Y * s, z = p.Z * s, a = Math.Floor(x), b = Math.Floor(y), c = Math.Floor(z), v = 0; for (int i = 0; i < 8; i++) { int q = i & 1, r = (i >> 1) & 1, t = i >> 2; v += Noise(a + q, b + r, c + t) * (q == 1 ? Smooth(x - a) : 1 - Smooth(x - a)) * (r == 1 ? Smooth(y - b) : 1 - Smooth(y - b)) * (t == 1 ? Smooth(z - c) : 1 - Smooth(z - c)); } return v; }
        static Vec3d WallColor(Vec3d p) { double k = .72 + Cloud(p, .33) * .62, damp = Smooth(1 - p.Y / 2.4) * Cloud(new Vec3d(p.X, 0, p.Z), .7); return new Vec3d(64 - damp * 22, 58 - damp * 12, 56 - damp * 20) * k; }
        static Vec3d FloorColor(Vec3d p) => new Vec3d(66, 61, 54) * (.66 + Cloud(p, .45) * .7);
        static double[] Steps(double length, double size) { int n = Math.Max(1, (int)Math.Round(length / size)); return Enumerable.Range(0, n + 1).Select(i => length * i / n).ToArray(); }

        static readonly double[] Heights = { .34, 1, 1.8, 2.8, 4, 5.4, 8, 20 };
        void Wall(Box b)
        {
            double w = b.Max.X - b.Min.X, d = b.Max.Z - b.Min.Z; var up = new Vec3d(0, 1, 0);
            void Face(Vec3d o, Vec3d u, double len, Vec3d n)
            {
                double[] us = Steps(len, len < 1 ? .6 : 1); const double e = .05; sink.Grid(o, u, up, us, Heights, n, WallColor, Stone);
                // Cokół: ściana wysunięta o 5 cm i skośna półka; zatrzymuje wzrok przy podłodze i chowa styk z posadzką
                double[] ps = us.Select((q, i) => i == 0 ? -e : i == us.Length - 1 ? len + e : q).ToArray(); Vec3d Dark(Vec3d p) => WallColor(p) * .8; sink.Grid(o + n * e, u, up, ps, new[] { 0, .28 }, n, Dark, Stone); var slope = up * .06 - n * e; sink.Grid(o + n * e + up * .28, u, slope, ps, new[] { 0.0, 1 }, new Vec3d(n.X * .77, .64, n.Z * .77), Dark, Stone);
            }
            Face(new Vec3d(b.Min.X, 0, b.Max.Z), new Vec3d(1, 0, 0), w, new Vec3d(0, 0, 1)); Face(new Vec3d(b.Max.X, 0, b.Min.Z), new Vec3d(-1, 0, 0), w, new Vec3d(0, 0, -1)); Face(new Vec3d(b.Max.X, 0, b.Max.Z), new Vec3d(0, 0, -1), d, new Vec3d(1, 0, 0)); Face(new Vec3d(b.Min.X, 0, b.Min.Z), new Vec3d(0, 0, 1), d, new Vec3d(-1, 0, 0));
        }
        void Floor()
        {
            var u = new Vec3d(1, 0, 0); var v = new Vec3d(0, 0, -1); double[] a = { 0, .8, 1.6, 2.4, 3.2, 4 };
            for (int k = 0; k < Maze.N * Maze.N; k++) { var c = Maze.Center(k); sink.Grid(new Vec3d(c.x - 2, 0, c.z + 2), u, v, a, a, new Vec3d(0, 1, 0), FloorColor, WetFloor); }
            foreach (double z in new[] { 50.3, -50.0 }) sink.Grid(new Vec3d(-4, 0, z), u, v, Steps(12, 1), new[] { 0, .3 }, new Vec3d(0, 1, 0), FloorColor, WetFloor);   // wąskie progi między siatką a pokojami
            for (int j = 0; j < 5; j++) for (int i = 0; i < 5; i++) sink.Polygon(new[] { new Vec3d(-50 + i * 20, 20, -50 + j * 20), new Vec3d(-30 + i * 20, 20, -50 + j * 20), new Vec3d(-30 + i * 20, 20, -30 + j * 20), new Vec3d(-50 + i * 20, 20, -30 + j * 20) }, new Vec3d(0, -1, 0), _ => new Vec3d(18, 17, 18), Stone);
        }
        void LampModel(Lamp l)
        {
            var glow = new Vec3d(255, 176, 112); Vec3d Dark(Vec3d _) => new Vec3d(26, 25, 25); sink.Tube(new Vec3d(l.X, 5.2, l.Z), .012, .012, 14.8, 4, Dark, Metal); sink.Tube(new Vec3d(l.X, 4.95, l.Z), .36, .06, .3, 12, Dark, Metal);
            sink.Tube(new Vec3d(l.X, 4.86, l.Z), .05, .09, .07, 8, _ => glow, 0, 1); sink.Tube(new Vec3d(l.X, 4.93, l.Z), .09, .03, .1, 8, _ => glow, 0, 1); sink.Polygon(Ring(l.X, 4.86, l.Z, .05, 8, true), new Vec3d(0, -1, 0), _ => glow, 0, 1);
        }
        static Vec3d[] Ring(double x, double y, double z, double r, int n, bool down = false) => Enumerable.Range(0, n).Select(i => { double a = (down ? -i : i) * 2 * Math.PI / n; return new Vec3d(x + Math.Sin(a) * r, y, z + Math.Cos(a) * r); }).ToArray();
        void Flat(double x, double z, double angle, double size, double y, Vec3d color, double emissive, params double[] shape)
        {
            // Kształt w układzie płytki 0..1 (y rośnie w dół jak w canvasie), obrót jak rotation.z płaszczyzny leżącej na podłodze
            double c = Math.Cos(angle), s = Math.Sin(angle); var p = new Vec3d[shape.Length / 2]; for (int i = 0; i < p.Length; i++) { double u = (shape[i * 2] - .5) * size, v = (shape[i * 2 + 1] - .5) * size; p[i] = new Vec3d(x + u * c + v * s, y, z - u * s + v * c); }
            double area = 0; for (int i = 0; i < p.Length; i++) { var a = p[i]; var b = p[(i + 1) % p.Length]; area += a.Z * b.X - b.Z * a.X; } if (area < 0) Array.Reverse(p); sink.Polygon(p, new Vec3d(0, 1, 0), _ => color, 0, emissive);
        }
        void Hints(IReadOnlyList<int> path, List<int> junctions)
        {
            var red = new Vec3d(168, 26, 12);
            for (int q = 0; q < junctions.Count; q++)
            {
                int k = junctions[q], n = path[k], next = path[k + 1]; var c = Maze.Center(n); var t = Maze.Center(next); double dx = Math.Sign(t.x - c.x), dz = Math.Sign(t.z - c.z), a = Math.Atan2(-dx, -dz);
                if (q % 2 == 0) { Flat(c.x, c.z, a, 1.8, .012, red, .55, .45, .9, .55, .9, .55, .2, .45, .2); Flat(c.x, c.z, a, 1.8, .014, red, .55, .5, .06, .8, .4, .72, .48, .5, .2); Flat(c.x, c.z, a, 1.8, .014, red, .55, .5, .06, .5, .2, .28, .48, .2, .4); }
                if (q % 3 == 1) foreach (int m in maze.Neighbors(n)) { if (m == path[k - 1] || m == next || m >= Maze.N * Maze.N) continue; var w = Maze.Center(m); double ex = c.x + Math.Sign(w.x - c.x) * 1.5, ez = c.z + Math.Sign(w.z - c.z) * 1.5; Flat(ex, ez, 0, 1.2, .012, red, .55, .16, .24, .24, .16, .84, .76, .76, .84); Flat(ex, ez, 0, 1.2, .014, red, .55, .76, .16, .84, .24, .24, .84, .16, .76); }
            }
        }
        void Blood()
        {
            var r = new Rng(909);
            for (int k = 0; k < 40; k++)
            {
                var c = Maze.Center((int)(r.Next() * Maze.N) + (int)(r.Next() * Maze.N) * Maze.N); double s = (1 + r.Next() * 1.8) / 2, turn = r.Next() * 6.28, x = c.x + (r.Next() - .5) * 2, z = c.z + (r.Next() - .5) * 2, room = Math.Min(1.62 - Math.Abs(x - c.x), 1.62 - Math.Abs(z - c.z)); s = Math.Min(s, room); if (s < .25) continue;
                var p = Enumerable.Range(0, 14).Select(i => { double a = i * 2 * Math.PI / 14, q = s * (.72 + .28 * Noise(k, i, 3)); return new Vec3d(x + Math.Sin(a + turn) * q, .008, z + Math.Cos(a + turn) * q); }).ToArray(); sink.Polygon(p, new Vec3d(0, 1, 0), _ => new Vec3d(74, 8, 6), 128);
            }
        }
        void Bar(double x, double z, double h) => sink.Tube(new Vec3d(CageAt.X + x, 0, CageAt.Z + z), .025, .025, h, 6, _ => new Vec3d(70, 62, 58), Metal);
        void Cage()
        {
            const double s = CageHalf, h = CageTop; Vec3d Iron(Vec3d _) => new Vec3d(70, 62, 58); for (int k = -3; k <= 3; k++) { double t = k / 3.0 * s; Bar(t, -s, h); Bar(-s, t, h); Bar(t, s, h); }
            foreach (double y in new[] { 0.0, h - .04 }) sink.Box(new Vec3d(CageAt.X - s - .05, y, CageAt.Z - s - .05), new Vec3d(CageAt.X + s + .05, y + .08, CageAt.Z + s + .05), Iron, Metal);
            sink.Part = 100 + CageDoor; for (int k = 0; k <= 6; k++) Bar(s, -s + k / 6.0 * 2 * s, h); foreach (double y in new[] { .3, 1.2, 2.1 }) sink.Box(new Vec3d(CageAt.X + s - .02, y - .02, CageAt.Z - s), new Vec3d(CageAt.X + s + .02, y + .02, CageAt.Z + s), Iron, Metal);
            sink.Box(new Vec3d(CageAt.X + s, 1.14, CageAt.Z + s * .7 - .04), new Vec3d(CageAt.X + s + .08, 1.27, CageAt.Z + s * .7 + .04), _ => new Vec3d(170, 128, 50), Metal); sink.Part = 0;
        }
        void HatchLid()
        {
            sink.Polygon(Ring(HatchAt.X, .012, HatchAt.Z, .95, 28), new Vec3d(0, 1, 0), _ => new Vec3d(0, 0, 0), 0); sink.Part = 100 + Hatch;
            for (int i = 0; i < 5; i++) { double z = HatchAt.Z - 1 + i * .4, shade = .8 + Noise(i, 1, 2) * .4; sink.Box(new Vec3d(HatchAt.X - 1, .03, z + .008), new Vec3d(HatchAt.X + 1, .085, z + .392), _ => new Vec3d(92, 66, 48) * shade, Wood); }
            foreach (double x in new[] { -.7, .7 }) sink.Box(new Vec3d(HatchAt.X + x - .05, .085, HatchAt.Z - .97), new Vec3d(HatchAt.X + x + .05, .1, HatchAt.Z + .97), _ => new Vec3d(60, 56, 54), Metal); sink.Part = 0;
        }

        // ---------- POKOJE Z WYPALONEGO POZIOMU ----------
        static bool Replaced(double x, double y, double z) => (Math.Abs(x - CageAt.X) < .95 && Math.Abs(z - CageAt.Z) < .95 && y > .006 && y < 2.7) || (Math.Abs(x - HatchAt.X) < 1.12 && Math.Abs(z - HatchAt.Z) < 1.12 && y > .006 && y < .5);
        void KeepRooms(LevelGeometry.Chunk c)
        {
            if (c.Part != 0) return; if (Math.Max(Math.Abs(c.Min[2]), Math.Abs(c.Max[2])) < Edge) return;
            for (int i = 0; i < c.Indices.Length; i += 3)
            {
                var p = new Vec3d[3]; var a = new double[3][]; for (int k = 0; k < 3; k++) { int v = c.Indices[i + k]; p[k] = new Vec3d(c.Positions[v * 3], c.Positions[v * 3 + 1], c.Positions[v * 3 + 2]); a[k] = new double[8]; for (int q = 0; q < 4; q++) { a[k][q] = c.Albedo[v * 4 + q]; a[k][q + 4] = c.Light[v * 4 + q]; } }
                var m = (p[0] + p[1] + p[2]) * (1 / 3.0); if (Math.Abs(m.X - 2) > 7.5 && m.Y < 19) continue; if (Replaced(m.X, m.Y, m.Z)) continue; Relight(p, a);
                foreach (int side in new[] { 1, -1 }) Clip(p, a, side);
            }
        }
        /// <summary>Wypalone pokoje mają tylko światło otoczenia: dokładamy im te same lampy, co w korytarzach.</summary>
        void Relight(Vec3d[] p, double[][] a)
        {
            var u = p[1] - p[0]; var v = p[2] - p[0]; var n = new Vec3d(u.Y * v.Z - u.Z * v.Y, u.Z * v.X - u.X * v.Z, u.X * v.Y - u.Y * v.X); double len = n.Length; if (len < 1e-9) return; n = n * (1 / len);
            for (int k = 0; k < 3; k++) { var add = Direct(p[k], n); double[] d = { add.X, add.Y, add.Z }; for (int q = 0; q < 3; q++) { double old = a[k][q + 4] / 255; a[k][q + 4] = Math.Sqrt(Math.Min(4, old * old * 4 * .55 + d[q]) / 4) * 255; } }
        }
        void Clip(Vec3d[] p, double[][] a, int side)   // część trójkąta za linią pokoju: side * z >= Edge
        {
            var op = new List<Vec3d>(); var oa = new List<double[]>();
            for (int i = 0; i < 3; i++) { int j = (i + 1) % 3; double d = side * p[i].Z - Edge, e = side * p[j].Z - Edge; if (d >= 0) { op.Add(p[i]); oa.Add(a[i]); } if ((d > 0 && e < 0) || (d < 0 && e > 0)) { double t = d / (d - e); op.Add(p[i] + (p[j] - p[i]) * t); oa.Add(a[i].Select((v, k) => k == 7 ? v : v + (a[j][k] - v) * t).ToArray()); } }
            if (op.Count >= 3) sink.Baked(op.ToArray(), oa.ToArray());
        }
        static void KeepRoomSigns(LevelGeometry g)
        {
            var keep = new List<int>(); for (int i = 0; i + 2 < g.SignGlow.Length; i += 3) if (Math.Abs(g.SignPositions[i * 3 + 2]) > Edge) { keep.Add(i); keep.Add(i + 1); keep.Add(i + 2); }
            g.SignPositions = keep.SelectMany(i => new[] { g.SignPositions[i * 3], g.SignPositions[i * 3 + 1], g.SignPositions[i * 3 + 2] }).ToArray(); g.SignUv = keep.SelectMany(i => new[] { g.SignUv[i * 2], g.SignUv[i * 2 + 1] }).ToArray(); g.SignGlow = keep.Select(i => g.SignGlow[i]).ToArray();
        }
    }
}
