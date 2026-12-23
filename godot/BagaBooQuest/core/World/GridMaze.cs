using System;
using System.Collections.Generic;
using System.Linq;

namespace BagaBoo.Core.World
{
    /// <summary>core/gridmaze.js: wspólny generator Catacombs i Nursery. Komórka (i, j): i w +X, j w -Z.</summary>
    public sealed class GridMaze
    {
        static readonly (int i, int j)[] Dirs = { (1, 0), (-1, 0), (0, 1), (0, -1) };
        public readonly int N;
        public readonly double P, X;
        readonly HashSet<(int, int)> open = new HashSet<(int, int)>();

        public GridMaze(int n, double cellSize, uint seed, int loops)
        {
            N = n; P = cellSize; X = n * cellSize / 2;
            var r = new Rng(seed);
            var seen = new HashSet<int> { 0 };
            var stack = new Stack<(int i, int j)>(); stack.Push((0, 0));
            while (stack.Count > 0)
            {
                var c = stack.Peek();
                var nb = Dirs.Select(d => (i: c.i + d.i, j: c.j + d.j)).Where(q => Inside(q) && !seen.Contains(Id(q))).ToList();
                if (nb.Count == 0) { stack.Pop(); continue; }
                var next = nb[r.Int(nb.Count)];
                open.Add(Key(c, next)); seen.Add(Id(next)); stack.Push(next);
            }
            for (int k = 0; k < loops; k++)
            {
                int i = r.Int(N - 1), j = r.Int(N - 1); bool right = r.Next() < 0.5;
                open.Add(Key((i, j), right ? (i + 1, j) : (i, j + 1)));
            }
        }
        bool Inside((int i, int j) c) => c.i >= 0 && c.j >= 0 && c.i < N && c.j < N;
        (int, int) Key((int, int) a, (int, int) b) { int x = Id(a), y = Id(b); return x < y ? (x, y) : (y, x); }
        public int Id((int i, int j) c) => c.j * N + c.i;
        public (double x, double z) Center((int i, int j) c) => (-X + (c.i + 0.5) * P, -(c.j + 0.5) * P);
        public (int i, int j) CellOf(double x, double z) => (Math.Max(0, Math.Min(N - 1, (int)Math.Floor((x + X) / P))), Math.Max(0, Math.Min(N - 1, (int)Math.Floor(-z / P))));
        public bool Linked((int i, int j) a, (int i, int j) b) => Inside(a) && Inside(b) && open.Contains(Key(a, b));
        IEnumerable<(int i, int j)> Next((int i, int j) c) => Dirs.Select(d => (c.i + d.i, c.j + d.j)).Where(n => Linked(c, n));
        public int Degree((int i, int j) c) => Next(c).Count();

        /// <summary>Komórki od następnej po from do to włącznie; pusta lista = brak drogi.</summary>
        public List<(int i, int j)> Path((int i, int j) from, (int i, int j) to)
        {
            var prev = new Dictionary<(int i, int j), (int i, int j)> { [from] = from };
            var q = new Queue<(int i, int j)>(); q.Enqueue(from);
            while (q.Count > 0) { var c = q.Dequeue(); if (c == to) break; foreach (var n in Next(c)) if (!prev.ContainsKey(n)) { prev[n] = c; q.Enqueue(n); } }
            var path = new List<(int i, int j)>();
            if (!prev.ContainsKey(to)) return path;
            for (var c = to; c != from; c = prev[c]) path.Add(c);
            path.Reverse();
            return path;
        }
        public Dictionary<(int i, int j), int> Distances((int i, int j) from)
        {
            var dist = new Dictionary<(int i, int j), int> { [from] = 0 };
            var q = new Queue<(int i, int j)>(); q.Enqueue(from);
            while (q.Count > 0) { var c = q.Dequeue(); foreach (var n in Next(c)) if (!dist.ContainsKey(n)) { dist[n] = dist[c] + 1; q.Enqueue(n); } }
            return dist;
        }
        /// <summary>Ślepe zaułki na klucze: pierwszy najdalej od startu, kolejne jak najdalej od już wybranych.</summary>
        public List<(int i, int j)> PickDeadEnds(int n, (int i, int j) start, ICollection<(int i, int j)> skip, int minDist)
        {
            var dm = Distances(start); var ends = new List<(int i, int j)>();
            for (int j = 0; j < N; j++) for (int i = 0; i < N; i++) if (!skip.Contains((i, j)) && Degree((i, j)) == 1 && dm[(i, j)] >= minDist) ends.Add((i, j));
            if (ends.Count < n) for (int j = 0; j < N; j++) for (int i = 0; i < N; i++) if (!skip.Contains((i, j)) && !ends.Contains((i, j)) && dm[(i, j)] >= minDist + 2) ends.Add((i, j));
            ends = ends.OrderByDescending(e => dm[e]).ToList();   // sortowanie stabilne jak w JS
            var picked = new List<(int i, int j)>();
            if (ends.Count > 0) picked.Add(ends[0]);
            while (picked.Count < n && picked.Count < ends.Count)
            {
                (int i, int j) best = default; double bd = -1;
                foreach (var e in ends)
                {
                    if (picked.Contains(e)) continue;
                    double d = picked.Min(p => JsMath.Hypot(p.i - e.i, p.j - e.j));
                    if (d > bd) { bd = d; best = e; }
                }
                picked.Add(best);
            }
            return picked;
        }
    }
}
