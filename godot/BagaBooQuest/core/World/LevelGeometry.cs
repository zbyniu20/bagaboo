using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using BagaBoo.Core.Player;
using BagaBoo.Core.Save;
using Newtonsoft.Json.Linq;

namespace BagaBoo.Core.World
{
    /// <summary>
    /// Siatki poziomu z tools/quest3/levels/bake.mjs. Osie jak w oryginale (prawoskrętne, przód = -Z); zamianę na Unity robi warstwa silnika.
    /// Format: "BGL2", liczba sektorów, a w każdym: część (0 = nieruchome tło, 1..99 = numer bramy, 100 + n = ruchomy obiekt n z pola moving), granice (6 x float), liczba wierzchołków i indeksów, wierzchołki po 14 bajtów
    /// (pozycja 3 x uint16 w granicach, kolor RGBA z A = świecenie, wypalone światło RGB = sqrt(v / 4) i rodzaj materiału, +128 = mokry), indeksy uint16.
    /// Na końcu napisy: liczba wierzchołków, potem pozycja, uv i świecenie (6 x float).
    /// </summary>
    public sealed class LevelGeometry
    {
        public sealed class Chunk { public float[] Min, Max; public float[] Positions; public byte[] Albedo, Light; public ushort[] Indices; public int Part; public bool Gate => Part > 0 && Part < 100; public int VertexCount => Positions.Length / 3; }
        public readonly List<Chunk> Chunks = new List<Chunk>();
        public float[] SignPositions, SignUv, SignGlow;
        public int TriangleCount => Chunks.Sum(c => c.Indices.Length / 3);

        public static LevelGeometry Read(byte[] data)
        {
            data = LevelPack.Unpack(data); var g = new LevelGeometry();
            using (var r = new BinaryReader(new MemoryStream(data)))
            {
                if (new string(r.ReadChars(4)) != "BGL2") throw new InvalidDataException("Nieznany format poziomu");
                int n = r.ReadInt32();
                for (int i = 0; i < n; i++)
                {
                    var c = new Chunk { Part = r.ReadInt32(), Min = Floats(r, 3), Max = Floats(r, 3) };
                    int nv = r.ReadInt32(), ni = r.ReadInt32();
                    c.Positions = new float[nv * 3]; c.Albedo = new byte[nv * 4]; c.Light = new byte[nv * 4]; c.Indices = new ushort[ni];
                    for (int v = 0; v < nv; v++)
                    {
                        for (int k = 0; k < 3; k++) c.Positions[v * 3 + k] = c.Min[k] + r.ReadUInt16() / 65535f * (c.Max[k] - c.Min[k]);
                        r.Read(c.Albedo, v * 4, 4); r.Read(c.Light, v * 4, 4);
                    }
                    for (int k = 0; k < ni; k++) { c.Indices[k] = r.ReadUInt16(); if (c.Indices[k] >= nv) throw new InvalidDataException("Indeks poza siatką"); }
                    g.Chunks.Add(c);
                }
                int ns = r.ReadInt32();
                g.SignPositions = new float[ns * 3]; g.SignUv = new float[ns * 2]; g.SignGlow = new float[ns];
                for (int i = 0; i < ns; i++) { for (int k = 0; k < 3; k++) g.SignPositions[i * 3 + k] = r.ReadSingle(); g.SignUv[i * 2] = r.ReadSingle(); g.SignUv[i * 2 + 1] = r.ReadSingle(); g.SignGlow[i] = r.ReadSingle(); }
            }
            return g;
        }
        static float[] Floats(BinaryReader r, int n) { var a = new float[n]; for (int i = 0; i < n; i++) a[i] = r.ReadSingle(); return a; }
    }

    /// <summary>Opis poziomu: kolizje, granice, drzwi, trampoliny i światła przeniesione z oryginału.</summary>
    public sealed class LevelLayout
    {
        public sealed class Portal { public Box Box; public string Target; public Vec3d? Spawn; }
        public string Id; public Vec3d Spawn; public MotorLevel Motor; public readonly List<Portal> Portals = new List<Portal>(); public readonly SortedDictionary<int, Obstacle> Gates = new SortedDictionary<int, Obstacle>();
        /// <summary>Kolizje, które porusza skrypt poziomu (płytki, platformy); numer jest też numerem części siatki.</summary>
        public readonly SortedDictionary<int, Obstacle> Parts = new SortedDictionary<int, Obstacle>();
        public sealed class Mover { public string Name; public Vec3d Pivot; } public readonly List<Mover> Movers = new List<Mover>();
        public sealed class Halo { public Vec3d At; public double[] Color; public double Radius; } public readonly List<Halo> Halos = new List<Halo>();
        public double[] FogColor, SkyColor; public double FogNear, FogFar, FogDensity;

        public static LevelLayout Read(string json)
        {
            var o = (JObject)WebSave.Parse(json); var l = new LevelLayout { Id = (string)o["id"], Spawn = Vec(o["spawn"]) };
            var m = new MotorLevel { Bounds = ToBox(o["bounds"]), MoveScale = (double)o["moveScale"], NoSlide = (bool)o["noSlide"], NoGlide = (bool)o["noGlide"] };
            if (Has(o["floorY"])) m.FloorY = (double)o["floorY"]; if (Has(o["maxUp"])) m.MaxUp = (double)o["maxUp"]; if (Has(o["maxSpeedXZ"])) m.MaxSpeedXZ = (double)o["maxSpeedXZ"];
            foreach (var q in o["obstacles"]) { var ob = new Obstacle(ToBox(q["b"]), Has(q["g"]) ? (double)q["g"] : 1, (string)q["m"]); m.Obstacles.Add(ob); if (Has(q["gate"])) l.Gates.Add((int)q["gate"], ob); if (Has(q["part"])) l.Parts.Add((int)q["part"], ob); }
            if (Has(o["ropes"])) foreach (var q in o["ropes"]) m.Ropes.Add(new Rope(Vec(q["a"]), (double)q["l"]));
            foreach (var q in o["moving"]) l.Movers.Add(new Mover { Name = (string)q["n"], Pivot = Vec(q["p"]) });
            foreach (var q in o["halos"]) l.Halos.Add(new Halo { At = Vec(q["p"]), Color = q["c"].Select(v => (double)v).ToArray(), Radius = (double)q["r"] });
            foreach (var q in o["trampolines"]) m.Trampolines.Add(ToBox(q));
            foreach (var p in o["portals"]) l.Portals.Add(new Portal { Box = ToBox(p["b"]), Target = (string)p["target"], Spawn = Has(p["spawn"]) ? Vec(p["spawn"]) : (Vec3d?)null });
            if (Has(o["sky"])) l.SkyColor = o["sky"].Select(v => (double)v).ToArray();
            if (Has(o["fog"])) { var f = o["fog"]; l.FogColor = f["c"].Select(v => (double)v).ToArray(); l.FogNear = Num(f["near"]); l.FogFar = Num(f["far"]); l.FogDensity = Num(f["density"]); }
            l.Motor = m; return l;
        }
        static bool Has(JToken t) => t != null && t.Type != JTokenType.Null;
        static double Num(JToken t) => Has(t) ? (double)t : 0;
        static Vec3d Vec(JToken t) => new Vec3d((double)t[0], (double)t[1], (double)t[2]);
        static Box ToBox(JToken t) => new Box((double)t[0], (double)t[1], (double)t[2], (double)t[3], (double)t[4], (double)t[5]);
    }

    /// <summary>
    /// Sprawdza, czy gracz może dojść z miejsca startu do celu. Ostrożne przybliżenie ruchu: kula ciała na siatce co 0,5 m,
    /// krok w górę do wysokości zwykłego skoku lub wspinaczka przy ścianie, spadanie w dół.
    /// </summary>
    public sealed class Reachability
    {
        const double Cell = 0.5, BodyR = 0.30;
        readonly LevelLayout level; readonly HashSet<long> seen = new HashSet<long>(); readonly Dictionary<long, List<Box>> grid = new Dictionary<long, List<Box>>();
        public int Visited => seen.Count;

        public Reachability(LevelLayout l, int limit = 3000000)
        {
            level = l;
            foreach (var o in l.Motor.Obstacles)
            {
                int x1 = Bucket(o.Box.Max.X + 1), z1 = Bucket(o.Box.Max.Z + 1);
                if (x1 - Bucket(o.Box.Min.X - 1) > 400) continue;
                for (int x = Bucket(o.Box.Min.X - 1); x <= x1; x++) for (int z = Bucket(o.Box.Min.Z - 1); z <= z1; z++) { long k = ((long)x << 32) ^ (uint)z; if (!grid.TryGetValue(k, out var g)) grid[k] = g = new List<Box>(); g.Add(o.Box); }
            }
            var q = new Queue<(int, int, int)>(); var s = (I(l.Spawn.X), I(l.Spawn.Y), I(l.Spawn.Z));
            for (int up = 0; up < 6 && !Free(s); up++) s.Item2++;
            Push(q, s);
            while (q.Count > 0 && seen.Count < limit)
            {
                var c = q.Dequeue();
                Push(q, (c.Item1, c.Item2 - 1, c.Item3));
                // Dłonie zaczepiają się o każdą powierzchnię: wspinać się można tylko przy ścianie, słupie lub stojąc na podłożu (skok ok. 2 m)
                bool hold = Near(c);
                for (int dx = -1; dx <= 1; dx++) for (int dz = -1; dz <= 1; dz++) if (dx != 0 || dz != 0) Push(q, (c.Item1 + dx, c.Item2, c.Item3 + dz));
                if (hold) Push(q, (c.Item1, c.Item2 + 1, c.Item3));
            }
        }
        static int I(double v) => (int)Math.Floor(v / Cell);
        static int Bucket(double v) => (int)Math.Floor(v / 4);
        static long Key((int, int, int) c) => ((long)(c.Item1 + 100000) << 42) | ((long)(c.Item2 + 100000) << 21) | (long)(c.Item3 + 100000);
        static Vec3d Center((int, int, int) c) => new Vec3d((c.Item1 + .5) * Cell, (c.Item2 + .5) * Cell, (c.Item3 + .5) * Cell);
        void Push(Queue<(int, int, int)> q, (int, int, int) c) { if (!seen.Contains(Key(c)) && Free(c)) { seen.Add(Key(c)); q.Enqueue(c); } }
        bool Free((int, int, int) c)
        {
            var p = Center(c); var b = level.Motor.Bounds;
            if (p.X < b.Min.X || p.X > b.Max.X || p.Z < b.Min.Z || p.Z > b.Max.Z || p.Y > Math.Min(b.Max.Y, 60) || p.Y < level.Motor.FloorY - Cell) return false;
            return !Touches(p, BodyR);
        }
        bool Near((int, int, int) c) { var p = Center(c); return p.Y < level.Motor.FloorY + 1.6 || Touches(p, 1.1) || Touches(new Vec3d(p.X, p.Y - 1.2, p.Z), .6); }
        bool Touches(Vec3d p, double r) { if (!grid.TryGetValue(((long)Bucket(p.X) << 32) ^ (uint)Bucket(p.Z), out var g)) return false; foreach (var o in g) if (o.DistanceTo(p) < r) return true; return false; }

        /// <summary>Czy gracz może dotknąć pudełka (np. strefy drzwi); reach = zasięg dłoni i ciała.</summary>
        public bool Reaches(Box t, double reach = 0.9)
        {
            int e = (int)Math.Ceiling(reach / Cell);
            for (int x = I(t.Min.X) - e; x <= I(t.Max.X) + e; x++) for (int y = I(t.Min.Y) - e; y <= I(t.Max.Y) + e; y++) for (int z = I(t.Min.Z) - e; z <= I(t.Max.Z) + e; z++)
                if (seen.Contains(Key((x, y, z))) && t.DistanceTo(Center((x, y, z))) <= reach) return true;
            return false;
        }
    }
}
