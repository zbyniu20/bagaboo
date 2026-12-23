using System;
using System.Collections.Generic;
using System.Linq;
using System.Text;
using System.Text.RegularExpressions;
using Newtonsoft.Json;
using Newtonsoft.Json.Linq;

namespace BagaBoo.Core.Rules
{
    /// <summary>
    /// core/workshoplogic.js: mapa gracza na siatce 20 x 20, do 80 bloków [x, z, y, szer, głęb, wys], pole startu i mety.
    /// Kod mapy jest zgodny z wersją WWW. Mapa z sieci lub pamięci wchodzi do gry wyłącznie przez Decode.
    /// </summary>
    public sealed class WorkshopMap
    {
        public const int Grid = 20, MaxBlocks = 80, MaxW = 6, MaxD = 6, MaxH = 3, MaxY = 12, NameLength = 16, MaxCode = 6000;
        public const double JumpGap = 1.4, Rise = 1.0;

        public string Name = "My course";
        public List<int[]> Blocks = new List<int[]>();
        public int[] Start, Finish;

        public static WorkshopMap Demo() => new WorkshopMap { Name = "Demo course", Blocks = new List<int[]> { new[] { 8, 16, 0, 4, 3, 1 }, new[] { 8, 13, 0, 4, 2, 1 }, new[] { 8, 10, 0, 4, 2, 1 }, new[] { 8, 7, 1, 4, 2, 1 }, new[] { 8, 4, 2, 4, 2, 1 }, new[] { 8, 1, 2, 4, 3, 1 } }, Start = new[] { 10, 17 }, Finish = new[] { 10, 2 } };
        public static WorkshopMap Empty() => new WorkshopMap { Blocks = new List<int[]> { new[] { 7, 15, 0, 6, 4, 1 }, new[] { 7, 1, 0, 6, 4, 1 } }, Start = new[] { 10, 17 }, Finish = new[] { 10, 2 } };
        public static string SafeName(string n)
        {
            string s = Regex.Replace(n ?? "", "[^A-Za-z0-9 _-]", "").Trim();
            if (s.Length > NameLength) s = s.Substring(0, NameLength);
            return s.Length == 0 ? "My course" : s;
        }

        public static string BlockError(int[] b)
        {
            if (b == null || b.Length != 6) return "block must be 6 whole numbers";
            if (b[3] < 1 || b[3] > MaxW || b[4] < 1 || b[4] > MaxD || b[5] < 1 || b[5] > MaxH) return "block size out of range";
            if (b[0] < 0 || b[1] < 0 || (long)b[0] + b[3] > Grid || (long)b[1] + b[4] > Grid) return "block outside the grid";
            return b[2] < 0 || b[2] > MaxY ? "block height out of range" : null;
        }
        static bool Covers(int[] b, int x, int z) => x >= b[0] && x < b[0] + b[3] && z >= b[1] && z < b[1] + b[4];
        static int Top(int[] b) => b[2] + b[5];
        /// <summary>Wysokość najwyższej powierzchni nad polem; -1 = pusto.</summary>
        public int TopAt(int x, int z) { int t = -1; foreach (var b in Blocks) if (Covers(b, x, z)) t = Math.Max(t, Top(b)); return t; }

        /// <summary>Zwraca błąd albo null, gdy blok postawiono.</summary>
        public string Place(int[] block)
        {
            string e = BlockError(block); if (e != null) return e;
            if (Blocks.Any(b => b.SequenceEqual(block))) return "already there";
            if (Blocks.Count >= MaxBlocks) return "limit of " + MaxBlocks + " blocks";
            Blocks.Add((int[])block.Clone());
            return null;
        }
        public string EraseAt(int x, int z)
        {
            int best = -1, top = -1;
            for (int i = 0; i < Blocks.Count; i++) if (Covers(Blocks[i], x, z) && Top(Blocks[i]) > top) { top = Top(Blocks[i]); best = i; }
            if (best < 0) return "nothing here";
            Blocks.RemoveAt(best);
            if (Start != null && TopAt(Start[0], Start[1]) < 0) Start = null;
            if (Finish != null && TopAt(Finish[0], Finish[1]) < 0) Finish = null;
            return null;
        }
        public string SetMark(bool finish, int x, int z)
        {
            if (x < 0 || z < 0 || x >= Grid || z >= Grid || TopAt(x, z) < 0) return "needs a block under it";
            if (finish) Finish = new[] { x, z }; else Start = new[] { x, z };
            return null;
        }

        static bool CanGo(int[] a, int[] b)
        {
            double dx = Math.Max(0, Math.Max(b[0] - (a[0] + a[3]), a[0] - (b[0] + b[3]))), dz = Math.Max(0, Math.Max(b[1] - (a[1] + a[4]), a[1] - (b[1] + b[4])));
            return JsMath.Hypot(dx, dz) <= JumpGap && Top(b) - Top(a) <= Rise;
        }
        /// <summary>Najkrótsza droga skokami od startu do mety; null = meta nieosiągalna.</summary>
        public (int hops, double length)? Route()
        {
            if (Start == null || Finish == null) return null;
            int n = Blocks.Count, ts = TopAt(Start[0], Start[1]), tf = TopAt(Finish[0], Finish[1]);
            var dist = new double[n]; var hops = new int[n]; var done = new bool[n];
            for (int i = 0; i < n; i++) dist[i] = Covers(Blocks[i], Start[0], Start[1]) && Top(Blocks[i]) == ts ? 0 : double.PositiveInfinity;
            for (int k = 0; k < n; k++)
            {
                int u = -1;
                for (int i = 0; i < n; i++) if (!done[i] && dist[i] < double.PositiveInfinity && (u < 0 || dist[i] < dist[u])) u = i;
                if (u < 0) break;
                done[u] = true; var a = Blocks[u];
                for (int v = 0; v < n; v++)
                {
                    var b = Blocks[v];
                    if (done[v] || !CanGo(a, b)) continue;
                    double w = JsMath.Hypot(a[0] + a[3] / 2.0 - (b[0] + b[3] / 2.0), a[1] + a[4] / 2.0 - (b[1] + b[4] / 2.0)) + Math.Abs(Top(a) - Top(b));
                    if (dist[u] + w < dist[v]) { dist[v] = dist[u] + w; hops[v] = hops[u] + 1; }
                }
            }
            int best = -1;
            for (int i = 0; i < n; i++) if (Covers(Blocks[i], Finish[0], Finish[1]) && Top(Blocks[i]) == tf && dist[i] < double.PositiveInfinity && (best < 0 || dist[i] < dist[best])) best = i;
            return best < 0 ? ((int, double)?)null : (hops[best], JsMath.Round(dist[best] * 10) / 10);
        }
        /// <summary>Czas wzorcowy w sekundach.</summary>
        public double Par() { var r = Route(); return r == null ? 60 : Math.Max(20, JsMath.Round(r.Value.length / 2.5 + 15)); }

        public List<string> Validate()
        {
            var errors = new List<string>();
            if (Blocks.Count < 2) errors.Add("needs at least 2 blocks");
            if (Blocks.Count > MaxBlocks) errors.Add("too many blocks (max " + MaxBlocks + ")");
            for (int i = 0; i < Blocks.Count; i++) { string e = BlockError(Blocks[i]); if (e != null) errors.Add("block " + (i + 1) + ": " + e); }
            CheckMark(Start, "START", errors); CheckMark(Finish, "FINISH", errors);
            if (errors.Count == 0 && Start.SequenceEqual(Finish)) errors.Add("START and FINISH are on the same cell");
            if (errors.Count == 0 && Route() == null) errors.Add("no way from START to FINISH (gaps over 1.4 m or steps over 1 m)");
            return errors;
        }
        void CheckMark(int[] m, string name, List<string> errors)
        {
            if (m == null || m.Length != 2 || m[0] < 0 || m[1] < 0 || m[0] >= Grid || m[1] >= Grid) errors.Add("set the " + name);
            else if (errors.Count == 0 && TopAt(m[0], m[1]) < 0) errors.Add(name + " needs a block under it");
        }

        public string Encode()
        {
            var o = new JObject { ["v"] = 1, ["n"] = Name, ["b"] = new JArray(Blocks.Select(b => new JArray(b))), ["s"] = Start == null ? JValue.CreateNull() : (JToken)new JArray(Start), ["f"] = Finish == null ? JValue.CreateNull() : (JToken)new JArray(Finish) };
            return Convert.ToBase64String(Encoding.UTF8.GetBytes(o.ToString(Formatting.None))).Replace('+', '-').Replace('/', '_').TrimEnd('=');
        }
        public static WorkshopMap Decode(string code, out List<string> errors)
        {
            errors = new List<string>();
            if (string.IsNullOrEmpty(code) || code.Length > MaxCode || !Regex.IsMatch(code, @"\A[A-Za-z0-9_-]+\z")) { errors.Add("bad code"); return null; }
            JToken raw;
            try
            {
                string s = code.Replace('-', '+').Replace('_', '/');
                raw = JToken.Parse(Encoding.UTF8.GetString(Convert.FromBase64String(s.PadRight((s.Length + 3) / 4 * 4, '='))));
            }
            catch (Exception e) when (e is FormatException || e is JsonException) { errors.Add("unreadable code"); return null; }
            if (!(raw is JObject o) || !(o["b"] is JArray blocks) || blocks.Count > MaxBlocks) { errors.Add("not a map"); return null; }
            var map = new WorkshopMap { Name = SafeName(o["n"] is JValue name && name.Value != null ? Convert.ToString(name.Value, System.Globalization.CultureInfo.InvariantCulture) : null), Start = Ints(o["s"], 2, false), Finish = Ints(o["f"], 2, false) };
            foreach (var b in blocks) if (b is JArray) map.Blocks.Add(Ints(b, 6, true));   // zły blok zostaje jako null i zgłasza go Validate
            errors = map.Validate();
            return errors.Count == 0 ? map : null;
        }
        static int[] Ints(JToken t, int count, bool trim)
        {
            if (!(t is JArray a) || (trim ? a.Count < count : a.Count != count)) return null;
            var r = new int[count];
            for (int i = 0; i < count; i++)
            {
                if (a[i].Type != JTokenType.Integer && a[i].Type != JTokenType.Float) return null;
                double d = (double)a[i];
                if (d != Math.Floor(d) || Math.Abs(d) > int.MaxValue) return null;
                r[i] = (int)d;
            }
            return r;
        }
    }
}
