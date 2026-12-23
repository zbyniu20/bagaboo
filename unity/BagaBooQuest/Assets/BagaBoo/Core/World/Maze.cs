using System;
using System.Collections.Generic;

namespace BagaBoo.Core.World
{
    /// <summary>Układ poziomu The Maze (levels/maze.js): 25 x 25 komórek po 4 m, ten sam dla tego samego ziarna co w wersji WWW.</summary>
    public sealed class Maze
    {
        public const int N = 25, StartColumn = 12, Start = N * N, End = N * N + 1;
        public const double Cell = 4, Half = 50, WallThickness = 0.6, WallHeight = 20;
        static readonly int[,] Dirs = { { 0, -1 }, { 0, 1 }, { -1, 0 }, { 1, 0 } };

        public readonly uint Seed;
        /// <summary>[j, i]: ściana nad komórką (i, j) / po jej lewej stronie.</summary>
        public readonly bool[,] Horizontal = new bool[N + 1, N], Vertical = new bool[N, N + 1];

        public Maze(uint seed)
        {
            Seed = seed;
            for (int j = 0; j <= N; j++) for (int i = 0; i < N; i++) { Horizontal[j, i] = true; Vertical[i, j] = true; }
            var r = new Rng(seed);
            var seen = new bool[N * N];
            var stack = new Stack<(int i, int j)>();
            stack.Push((StartColumn, N - 1)); seen[(N - 1) * N + StartColumn] = true;
            var options = new int[4];
            while (stack.Count > 0)
            {
                var c = stack.Peek(); int count = 0;
                for (int d = 0; d < 4; d++) { int ni = c.i + Dirs[d, 0], nj = c.j + Dirs[d, 1]; if (ni >= 0 && nj >= 0 && ni < N && nj < N && !seen[nj * N + ni]) options[count++] = d; }
                if (count == 0) { stack.Pop(); continue; }
                int dir = options[r.Int(count)], i = c.i + Dirs[dir, 0], j = c.j + Dirs[dir, 1];
                Open(c.i, c.j, dir); seen[j * N + i] = true; stack.Push((i, j));
            }
            for (int k = 0; k < 24; k++) { int i = 1 + r.Int(N - 2), j = 1 + r.Int(N - 2); Open(i, j, r.Int(4)); }
            Horizontal[N, StartColumn] = false;
            Horizontal[0, StartColumn] = false;
        }
        void Open(int i, int j, int dir)
        {
            if (dir == 0) Horizontal[j, i] = false; else if (dir == 1) Horizontal[j + 1, i] = false; else if (dir == 2) Vertical[j, i] = false; else Vertical[j, i + 1] = false;
        }

        public static (double x, double z) Center(int node)
        {
            if (node == Start) return (2, 55);
            if (node == End) return (2, -55);
            return (-Half + node % N * Cell + Cell / 2, -Half + node / N * Cell + Cell / 2);
        }
        public static int NodeAt(double x, double z)
        {
            if (z > Half) return Start;
            if (z < -Half) return End;
            int i = Math.Max(0, Math.Min(N - 1, (int)Math.Floor((x + Half) / Cell))), j = Math.Max(0, Math.Min(N - 1, (int)Math.Floor((z + Half) / Cell)));
            return j * N + i;
        }
        public IEnumerable<int> Neighbors(int n)
        {
            if (n == Start) { yield return (N - 1) * N + StartColumn; yield break; }
            if (n == End) { yield return StartColumn; yield break; }
            int i = n % N, j = n / N;
            if (!Horizontal[j, i]) yield return j > 0 ? n - N : End;
            if (!Horizontal[j + 1, i]) yield return j < N - 1 ? n + N : Start;
            if (i > 0 && !Vertical[j, i]) yield return n - 1;
            if (i < N - 1 && !Vertical[j, i + 1]) yield return n + 1;
        }
        /// <summary>Odległości (w komórkach) i poprzednicy od węzła; -1 = nieosiągalny.</summary>
        public (int[] dist, int[] prev) Search(int from)
        {
            var dist = new int[N * N + 2]; var prev = new int[N * N + 2];
            for (int k = 0; k < dist.Length; k++) dist[k] = prev[k] = -1;
            var q = new Queue<int>(); q.Enqueue(from); dist[from] = 0;
            while (q.Count > 0) { int n = q.Dequeue(); foreach (int m in Neighbors(n)) if (dist[m] < 0) { dist[m] = dist[n] + 1; prev[m] = n; q.Enqueue(m); } }
            return (dist, prev);
        }
        public List<int> SolutionPath()
        {
            var prev = Search(Start).prev; var path = new List<int>();
            for (int n = End; n >= 0; n = prev[n]) path.Add(n);
            path.Reverse();
            return path;
        }

        /// <summary>Bryły kolizji ścian scalone w ciągi, razem z pokojem startowym i końcowym.</summary>
        public List<Box> WallBoxes()
        {
            var o = new List<Box>();
            void Wall(double x0, double z0, double x1, double z1) { const double t = WallThickness / 2; o.Add(new Box(Math.Min(x0, x1) - t, 0, Math.Min(z0, z1) - t, Math.Max(x0, x1) + t, WallHeight, Math.Max(z0, z1) + t)); }
            for (int j = 0; j <= N; j++) for (int i = 0, s = -1; i <= N; i++)
                {
                    bool on = i < N && Horizontal[j, i];
                    if (on && s < 0) s = i;
                    if (!on && s >= 0) { Wall(-Half + s * Cell, -Half + j * Cell, -Half + i * Cell, -Half + j * Cell); s = -1; }
                }
            for (int i = 0; i <= N; i++) for (int j = 0, s = -1; j <= N; j++)
                {
                    bool on = j < N && Vertical[j, i];
                    if (on && s < 0) s = j;
                    if (!on && s >= 0) { Wall(-Half + i * Cell, -Half + s * Cell, -Half + i * Cell, -Half + j * Cell); s = -1; }
                }
            foreach (double sign in new[] { 1.0, -1.0 }) { Wall(-4, 50 * sign, -4, 60 * sign); Wall(8, 50 * sign, 8, 60 * sign); Wall(-4, 60 * sign, 8, 60 * sign); }
            return o;
        }
    }
}
