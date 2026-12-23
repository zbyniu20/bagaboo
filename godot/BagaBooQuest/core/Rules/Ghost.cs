using System;
using System.Collections.Generic;
using System.Linq;
using Newtonsoft.Json.Linq;

namespace BagaBoo.Core.Rules
{
    /// <summary>Duch najlepszego przejścia (core/runkit.js): pozycja co 0,25 s, zapisywana razem z rekordem.</summary>
    public sealed class Ghost
    {
        public const double Step = .25, Q = 20; public const int MaxSamples = 2400;
        readonly int[] best; readonly List<int> rec = new List<int>(); readonly JObject save; readonly string key; double recT, playT; bool saved;
        public double? BestTime { get; }
        public bool Running { get; private set; }
        public Ghost(JObject save, string key)
        {
            this.save = save; this.key = key; if (!(save["ghosts"]?[key] is JObject g) || !(g["d"] is JArray d) || d.Count < 6 || d.Count > MaxSamples * 3 || d.Count % 3 != 0 || d.Any(v => !(v is JValue q && q.Value is long n && Math.Abs(n) < 100000))) return; best = d.Select(v => (int)v).ToArray(); if (g["t"] is JValue { Value: double or long }) BestTime = (double)g["t"];
        }
        /// <summary>Miejsce ducha (środek ciała) albo null, gdy go nie ma lub już dobiegł.</summary>
        public Vec3d? Tick(double dt, Vec3d me, bool active)
        {
            if (saved || !active) return null; Running = true; recT += dt; playT += dt; while (recT >= Step && rec.Count < MaxSamples * 3) { recT -= Step; rec.Add((int)JsMath.Round(me.X * Q)); rec.Add((int)JsMath.Round(me.Y * Q)); rec.Add((int)JsMath.Round(me.Z * Q)); }
            if (best == null) return null; double f = playT / Step; int i = (int)f, n = best.Length / 3; if (i >= n - 1) return null; var a = At(i); return a + (At(i + 1) - a) * (f - i);
        }
        Vec3d At(int i) => new Vec3d(best[i * 3] / Q, best[i * 3 + 1] / Q, best[i * 3 + 2] / Q);
        public void Reset() { rec.Clear(); recT = playT = 0; Running = saved = false; }
        public void Finish(bool record, double seconds)
        {
            if (saved) return; saved = true; if (!record || rec.Count < 6 || rec.Count >= MaxSamples * 3) return; if (!(save["ghosts"] is JObject all)) save["ghosts"] = all = new JObject(); all[key] = new JObject { ["t"] = Math.Round(seconds, 1), ["d"] = new JArray(rec) };
        }
    }
}
